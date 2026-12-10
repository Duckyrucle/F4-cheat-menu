// Limited rewind through the supported API: position, resources and this mod's
// session modes. This never restores game files, inventory, quests or MaxLife.
import { state as gameState, flags, update } from "longshot/game";
import * as player from "longshot/player";
import * as world from "longshot/world";
import { profile, save } from "longshot/storage";
import { has, type Value, type Vec3 } from "longshot";

export interface Snapshot {
  version: 1;
  slot: number;
  epoch: number;
  time: number;
  map: string;
  age: "child" | "adult";
  position: Vec3;
  life: number;
  maxLife: number;
  rupees: number;
  maxRupees: number;
  magic: number | null;
  maxMagic: number | null;
  modes: Value;
  label: string;
}

interface Hooks {
  message: (text: string) => void;
  readModes: () => Value;
  restoreModes: (modes: Value) => void;
  cancelPending: () => void;
}

const HISTORY_SECONDS = 120;
const MAX_UNDO = 20;
const SNAPSHOT_KEYS = ["version", "slot", "epoch", "time", "map", "age", "position", "life", "maxLife",
  "rupees", "maxRupees", "magic", "maxMagic", "modes", "label"];
let hooks: Hooks = { message: () => {}, readModes: () => null, restoreModes: () => {}, cancelPending: () => {} };
let installed = false;
let epoch = 0;
let clock = 0;
let wallClock = 0;
let nextSample = 0;
let lastSlot: number | null = null;
let history: Snapshot[] = [];
let undos: Snapshot[] = [];
let recovery: Snapshot | null = null;
let nextToken = 0;
interface Restore {
  token: number;
  target: Snapshot;
  before: Snapshot;
  phase: "age" | "map" | "apply";
  deadline: number;
  rememberRecovery: boolean;
  done?: () => void;
}
let restoring: Restore | null = null;

function say(text: string): void { hooks.message(text); }
function fail(error: unknown): void {
  restoring = null;
  say(error instanceof Error ? error.message : String(error));
}
function integer(value: unknown, lo: number, hi: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= lo && value <= hi;
}
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function safeValue(value: unknown, depth = 0, budget = { nodes: 0 }): value is Value {
  if (depth > 6 || ++budget.nodes > 512) return false;
  if (value === null || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value) && Math.abs(value) <= 1_000_000;
  if (typeof value === "string") return value.length <= 1024;
  if (Array.isArray(value)) return value.length <= 64 && value.every((v) => safeValue(v, depth + 1, budget));
  return object(value) && Object.keys(value).length <= 64
    && Object.entries(value).every(([key, v]) => key.length <= 128 && key !== "__proto__" && safeValue(v, depth + 1, budget));
}
function copyValue<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }

function validSnapshot(value: unknown): value is Snapshot {
  if (!object(value) || Object.keys(value).length !== SNAPSHOT_KEYS.length
    || !SNAPSHOT_KEYS.every((key) => Object.prototype.hasOwnProperty.call(value, key))) return false;
  const p = value.position;
  if (value.version !== 1 || !integer(value.slot, 0, 9999) || !integer(value.epoch, 0, 1_000_000_000)
    || typeof value.time !== "number" || !Number.isFinite(value.time) || value.time < 0
    || typeof value.map !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(value.map)
    || (value.age !== "child" && value.age !== "adult") || !object(p)
    || Object.keys(p).sort().join(",") !== "x,y,z"
    || ![p.x, p.y, p.z].every((v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1_000_000)
    || !integer(value.maxLife, 4, 80) || value.maxLife % 4 !== 0
    || !integer(value.life, 1, value.maxLife) || !integer(value.maxRupees, 0, 9999)
    || !integer(value.rupees, 0, Math.min(999, value.maxRupees))
    || typeof value.label !== "string" || value.label.length > 160 || !safeValue(value.modes)) return false;
  if (value.magic === null || value.maxMagic === null) return value.magic === null && value.maxMagic === null;
  return integer(value.maxMagic, 0, 480) && integer(value.magic, 0, value.maxMagic);
}

function compatibleModes(value: Value, template: Value, key = ""): boolean {
  if (typeof template === "number") {
    if (typeof value !== "number" || !Number.isFinite(value)) return false;
    const normalized = key.replace(/_/g, "").toLowerCase();
    if (normalized === "damagetaken") return [0.25, 0.5, 1, 2, 4].includes(value);
    if (normalized === "damagedealt") return [0.5, 1, 2, 4, 8, 16].includes(value);
    if (normalized === "rupeegain") return [1, 2, 5, 10].includes(value);
    return value === template;
  }
  if (template === null || typeof template !== "object") return typeof value === typeof template && (template !== null || value === null);
  if (Array.isArray(template)) return Array.isArray(value) && value.length === template.length
    && template.every((t, i) => compatibleModes(value[i], t, key));
  if (!object(value)) return false;
  const record = template as { readonly [key: string]: Value };
  const keys = Object.keys(record);
  return Object.keys(value).sort().join("\0") === keys.sort().join("\0")
    && keys.every((k) => compatibleModes(value[k] as Value, record[k], k));
}

export function snapshotNow(): Snapshot | null {
  try {
    const state = gameState(), p = player.state(), slot = save.slot();
    if (state.mode !== "play" || !state.map || !state.age || !p || !p.position || slot === null
      || p.life === null || p.maxLife === null || p.rupees === null || p.maxRupees === null) return null;
    const mpKnown = flags.has("PlayerStatus.MP") && flags.has("PlayerStatus.MPMax");
    const snapshot: Snapshot = { version: 1, slot, epoch, time: clock, map: state.map, age: state.age,
      position: { ...p.position }, life: p.life, maxLife: p.maxLife, rupees: p.rupees, maxRupees: p.maxRupees,
      magic: mpKnown ? flags.get("PlayerStatus.MP") : null,
      maxMagic: mpKnown ? flags.get("PlayerStatus.MPMax") : null, modes: copyValue(hooks.readModes()), label: "Snapshot" };
    return validSnapshot(snapshot) ? snapshot : null;
  } catch { return null; }
}

function preflight(target: Snapshot): string | null {
  const now = snapshotNow();
  if (!now) return "Load a saved game and return to normal gameplay before restoring.";
  if (!validSnapshot(target) || target.slot !== now.slot || target.epoch !== epoch)
    return "That rewind point belongs to another loaded save. Nothing restored.";
  if (target.maxLife !== now.maxLife)
    return "Heart capacity changed. Rewind cannot undo heart containers; nothing restored.";
  if (target.maxMagic !== now.maxMagic)
    return "Magic capacity changed. Rewind cannot undo meter upgrades; nothing restored.";
  if (target.rupees > Math.min(999, now.maxRupees))
    return "The saved rupees do not fit the current wallet; nothing restored.";
  if (!compatibleModes(target.modes, hooks.readModes()))
    return "The saved cheat modes are incompatible with this mod version; nothing restored.";
  if (object(target.modes) && ((target.modes.no_fall_damage === true && !has("rules.falls.add"))
    || (target.modes.free_shopping === true && !has("rules.prices.add"))
    || (typeof target.modes.rupeeGain === "number" && target.modes.rupeeGain !== 1 && !has("rules.rupees.add"))))
    return "This build cannot restore one of the checkpoint's cheat modes. Nothing restored.";
  // Age changes reload Link's map. Verify the target-age route before either
  // mutation, including when the saved map has the same name at both ages.
  if ((target.map !== now.map || target.age !== now.age)
    && !world.destinations().some((d) => (target.age === "child" ? d.child : d.adult) === target.map))
    return "The SDK cannot reach this checkpoint's map at its saved age. Nothing restored.";
  return null;
}

function completeRestore(request: Restore): boolean {
  const reason = preflight(request.target);
  if (reason) { restoring = null; say(reason); return false; }
  const target = request.target;
  if (!player.setPosition(target.position)) { restoring = null; say("Link cannot move to that point now. Resources were not restored; use Return to before rewind if the map or age changed."); return false; }
  if (!player.set({ life: target.life, rupees: target.rupees })) { restoring = null; say("The game refused the resource restore. Position may have moved; use Return to before rewind to recover."); return false; }
  if (target.magic !== null && target.maxMagic !== null && target.maxMagic > 0) flags.set("PlayerStatus.MP", target.magic);
  hooks.restoreModes(copyValue(target.modes));
  restoring = null;
  request.done?.();
  say("Restored position, resources and cheat switches. Inventory, heart capacity and quest progress are kept.");
  return true;
}

function travelFor(request: Restore): void {
  if (restoring?.token !== request.token) return;
  if (gameState().map === request.target.map) { request.phase = "apply"; return; }
  request.phase = "map";
  world.travel(request.target.map).then((result) => {
    if (restoring?.token !== request.token) return;
    if (!result.done) { restoring = null; say(result.why ?? "The checkpoint's map could not be loaded."); }
    else request.phase = "apply";
  }).catch((error: unknown) => { if (restoring?.token === request.token) fail(error); });
}

function requestRestore(target: Snapshot, rememberRecovery = true, done?: () => void): boolean {
  if (restoring) { say("A rewind is already in progress."); return false; }
  const reason = preflight(target);
  if (reason) { say(reason); return false; }
  const before = snapshotNow();
  if (!before) return false;
  hooks.cancelPending();
  // Preserve the escape point before the first mutation, including a map/age
  // request. A later API refusal must not strand a partially restored player.
  if (rememberRecovery) { before.label = `Before restoring ${target.label}`.slice(0, 160); recovery = copyValue(before); }
  const request: Restore = { token: ++nextToken, target: copyValue(target), before, phase: "apply",
    deadline: wallClock + 90, rememberRecovery, done };
  restoring = request;
  try { if (gameState().age !== target.age) {
    request.phase = "age";
    player.setAge(target.age).then((result) => {
      if (restoring?.token !== request.token) return;
      if (!result.done) { restoring = null; say(result.why ?? "Link's age could not be restored."); }
      else travelFor(request);
    }).catch((error: unknown) => { if (restoring?.token === request.token) fail(error); });
    say("Restoring the checkpoint's age and map, then its position and resources.");
  } else if (gameState().map !== target.map) {
    travelFor(request);
    say("Loading the checkpoint's map, then restoring its position and resources.");
  } else return completeRestore(request);
  return true;
  } catch (error) { fail(error); return false; }
}

export function recordUndo(label: string): void {
  if (restoring) return;
  const point = snapshotNow();
  if (!point) return;
  point.label = label.slice(0, 160);
  undos.push(point);
  if (undos.length > MAX_UNDO) undos.shift();
}

export function undoLast(): boolean {
  const point = undos.at(-1);
  if (!point) { say("There is no reversible cheat to undo in this loaded save."); return false; }
  return requestRestore(point, true, () => { if (undos.at(-1) === point) undos.pop(); });
}

export function rewindSeconds(seconds: number): boolean {
  if (![5, 15, 30].includes(seconds)) { say("Choose a 5, 15 or 30 second rewind."); return false; }
  const point = history.filter((p) => p.epoch === epoch && p.time <= clock - seconds).at(-1);
  if (!point) { say(`Play for at least ${seconds} seconds in this loaded save before rewinding.`); return false; }
  return requestRestore(point);
}

function checkpointKey(kind: "manual" | "open", slot: number): string { return `rewind.v1.${kind}.slot.${slot}`; }
function readCheckpoint(kind: "manual" | "open"): Snapshot | null {
  const slot = save.slot();
  if (slot === null) return null;
  const value = profile.get(checkpointKey(kind, slot));
  if (!validSnapshot(value) || value.slot !== slot) return null;
  // Persistent checkpoints are scoped to this profile and save slot; session-only
  // undo/history keep their original epoch and are cleared whenever a save loads.
  const point = value as unknown as Snapshot;
  return { ...copyValue(point), epoch };
}
function writeCheckpoint(kind: "manual" | "open"): boolean {
  try {
    const point = snapshotNow();
    if (!point) { say("Save the game and return to normal gameplay before creating a checkpoint."); return false; }
    point.label = `${kind === "open" ? "Before opening F4" : "Manual checkpoint"}: ${point.map}`;
    profile.set(checkpointKey(kind, point.slot), copyValue(point) as unknown as Value);
    if (kind === "manual") say("Manual position/resource checkpoint saved. This is not a backup of game progress.");
    return true;
  } catch (error) { fail(error); return false; }
}
function restoreCheckpoint(kind: "manual" | "open"): boolean {
  try {
    const point = readCheckpoint(kind);
    if (!point) { say("There is no valid checkpoint of that kind for this save slot."); return false; }
    return requestRestore(point);
  } catch (error) { fail(error); return false; }
}
export function saveCheckpoint(): boolean { return writeCheckpoint("manual"); }
export function loadCheckpoint(): boolean { return restoreCheckpoint("manual"); }
export function saveOpenCheckpoint(): boolean { return writeCheckpoint("open"); }
export function restoreOpenCheckpoint(): boolean { return restoreCheckpoint("open"); }
export function restoreBeforeRewind(): boolean {
  const point = recovery;
  if (!point) { say("There is no before-rewind recovery point in this loaded save."); return false; }
  return requestRestore(point, false, () => { recovery = null; });
}

export function getRewindView(): { undoCount: number; historySeconds: number; checkpointLabel: string | null;
  openCheckpointLabel: string | null; recoveryLabel: string | null; rewindBusy: boolean } {
  let checkpointLabel: string | null = null, openCheckpointLabel: string | null = null;
  try { checkpointLabel = readCheckpoint("manual")?.label ?? null; openCheckpointLabel = readCheckpoint("open")?.label ?? null; }
  catch { /* A missing grant or unsupported stored version never enables a restore. */ }
  return { undoCount: undos.length, historySeconds: history.length ? Math.max(0, Math.floor(clock - history[0].time)) : 0,
    checkpointLabel, openCheckpointLabel, recoveryLabel: recovery?.label ?? null, rewindBusy: restoring !== null };
}

export function configureRewind(next: Hooks): void {
  hooks = next;
  if (installed) return;
  installed = true;
  save.loaded.on(() => { epoch++; history = []; undos = []; recovery = null; restoring = null; lastSlot = save.slot(); });
  update.on(({ dt }) => {
    const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    wallClock += delta;
    const state = gameState();
    if (state.mode === "play") clock += delta;
    const slot = save.slot();
    if (slot !== lastSlot) { epoch++; history = []; undos = []; recovery = null; restoring = null; lastSlot = slot; }
    if (restoring) {
      const request = restoring;
      if (request.target.slot !== slot || request.target.epoch !== epoch) { restoring = null; say("Restore cancelled because the loaded save changed."); return; }
      if (wallClock > request.deadline) { restoring = null; say("Restore timed out; the game did not finish loading its target."); return; }
      if (request.phase === "apply" && state.mode === "play" && state.map === request.target.map && state.age === request.target.age) {
        try { completeRestore(request); } catch (error) { fail(error); }
      }
      return;
    }
    if (clock < nextSample) return;
    nextSample = clock + 1;
    const point = snapshotNow();
    if (!point) return;
    history.push(point);
    history = history.filter((p) => p.epoch === epoch && p.slot === slot && p.time >= clock - HISTORY_SECONDS).slice(-121);
  });
}
