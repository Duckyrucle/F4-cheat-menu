// All changes use Longshot 4's named, permission-checked API. No memory addresses,
// custom hook sites, binary patches, networking or filesystem access.
import { state as gameState, flags, mapLoaded, update } from "longshot/game";
import * as player from "longshot/player";
import * as items from "longshot/items";
import { damageTaken as takenRules, damageDealt as dealtRules, prices, falls, rupees as gainRules } from "longshot/rules";
import * as world from "longshot/world";
import log from "longshot/log";
import { save } from "longshot/storage";
import { has } from "longshot";
import type { Rule, Vec3, Value } from "longshot";
import { GRANTS } from "./catalog.ts";
import { configureRewind, getRewindView, recordUndo, undoLast, rewindSeconds, saveCheckpoint,
  loadCheckpoint, saveOpenCheckpoint, restoreOpenCheckpoint, restoreBeforeRewind } from "./rewind.ts";
import { configureBookmarks, getBookmarks, getBookmarksBusy, saveBookmark, removeBookmark, goBookmark } from "./bookmarks.ts";

export interface CheatView {
  status: string;
  ready: boolean;
  rupees: number | null;
  maxRupees: number | null;
  life: number | null;
  maxLife: number | null;
  magic: number | null;
  maxMagic: number | null;
  toggles: { [id: string]: boolean };
  damageTaken: number;
  damageDealt: number;
  rupeeGain: number;
  pending: boolean;
  grantsBusy: boolean;
  undoCount: number;
  historySeconds: number;
  checkpointLabel: string | null;
  openCheckpointLabel: string | null;
  recoveryLabel: string | null;
  rewindBusy: boolean;
  bookmarks: readonly { id: string; label: string; map: string; age: string }[];
  supported: { fallProtection: boolean; freeShopping: boolean; rupeeGain: boolean };
}

const toggles: { [id: string]: boolean } = {
  keep_rupees: false, infinite_magic: false, infinite_ammo: false, heart_protection: false,
  auto_heal: false, no_fall_damage: false, one_hit_kills: false, free_shopping: false,
};
let status = "Load a save and return to normal gameplay before using a cheat.";
let current: ReturnType<typeof player.state> = null;
let magic: number | null = null;
let maxMagic: number | null = null;
let elapsed = 0;
let nextPoll = 0;
let nextFill = 0;
let nextAmmo = 0;
let nextPiece = 0;
let heartTarget = false;
let heartMap: string | null = null;
let piecePending = false;
let piecesGiven = 0;
const rules = new Map<string, Rule>();
const inventoryPending = new Set<string>();
let damageTaken = 1;
let damageDealt = 1;
let rupeeGain = 1;
let restoringModes = false;
let freeShopMap: string | null = null;
let mark: { map: string | null; age: string | null; position: Vec3 } | null = null;
const actions: string[] = [];
const pendingAmmo = new Set<string>();
let installed = false;
interface NativeMove {
  token: number;
  slot: number | null;
  age: "child" | "adult";
  startMap: string | null;
  startAge: "child" | "adult" | null;
  map: string | null;
  accepted: boolean;
  transitioned: boolean;
  deadline: number;
  label: string;
}
let nativeMove: NativeMove | null = null;
let moveSerial = 0;
let moveClock = 0;
let movementSlot: number | null = null;

function moving(): boolean { return nativeMove !== null || getRewindView().rewindBusy || getBookmarksBusy(); }

function forgetMovement(reason: string): void {
  const hadMove = nativeMove !== null;
  nativeMove = null;
  moveSerial++;
  cancelPending(false);
  if (hadMove) status = `${reason} An already accepted game movement request cannot be recalled by this mod.`;
}

function startMovement(kind: "travel" | "age", target: string): void {
  if (moving()) { status = "Wait for the current movement or restore to finish."; return; }
  const state = gameState();
  const age = kind === "age" ? target : state.age;
  if (age !== "child" && age !== "adult") { status = "Link's age is not available; no movement requested."; return; }
  if (kind === "age" && state.age === age) { status = `Link is already ${age}; no movement requested.`; return; }
  remember(kind === "age" ? "Change Link's age" : "Teleport");
  cancelPending(false);
  const request: NativeMove = { token: ++moveSerial, slot: save.slot(), age, startMap: state.map,
    startAge: state.age, map: null, accepted: false, transitioned: false, deadline: moveClock + 90,
    label: kind === "age" ? "Age change" : "Travel" };
  nativeMove = request;
  status = `${request.label} requested; wait for the destination to load.`;
  try {
    const result = kind === "age" ? player.setAge(age) : world.travel(target);
    result.then((answer) => {
      if (nativeMove?.token !== request.token || save.slot() !== request.slot) return;
      if (!answer.done) { nativeMove = null; status = answer.why ?? `${request.label} was not available.`; return; }
      request.accepted = true;
      request.map = answer.map;
      status = `${request.label} accepted; waiting for the destination to finish loading.`;
    }).catch((error: unknown) => {
      if (nativeMove?.token !== request.token || save.slot() !== request.slot) return;
      nativeMove = null;
      failure(error);
    });
  } catch (error) { if (nativeMove?.token === request.token) { nativeMove = null; failure(error); } }
}

function pollMovement(state: ReturnType<typeof gameState>): void {
  const request = nativeMove;
  if (!request) return;
  if (moveClock > request.deadline) { forgetMovement("Movement tracking timed out."); return; }
  if (state.loading || state.mode !== "play" || state.map !== request.startMap || state.age !== request.startAge)
    request.transitioned = true;
  if (request.accepted && request.map && state.mode === "play" && !state.loading && current
    && state.map === request.map && state.age === request.age
    && (request.transitioned || request.startMap !== request.map || request.startAge !== request.age)) {
    nativeMove = null;
    status = `${request.label} complete.`;
  }
}

export function getView(): CheatView {
  const rewind = getRewindView();
  const busy = nativeMove !== null || rewind.rewindBusy || getBookmarksBusy();
  return { status, ready: current !== null && !busy, life: current?.life ?? null, maxLife: current?.maxLife ?? null,
    rupees: current?.rupees ?? null, maxRupees: current?.maxRupees ?? null,
    magic, maxMagic, toggles: { ...toggles }, damageTaken, damageDealt, rupeeGain,
    pending: heartTarget || actions.length > 0,
    grantsBusy: inventoryPending.size > 0 || piecePending || actions.some((id) => id.startsWith("grant_")),
    ...rewind, rewindBusy: busy, bookmarks: getBookmarks(),
    supported: { fallProtection: has("rules.falls.add"), freeShopping: has("rules.prices.add"), rupeeGain: has("rules.rupees.add") } };
}

function remember(label: string): void {
  if (!restoringModes) recordUndo(label);
}

function replaceRule(id: string, make?: () => Rule): void {
  rules.get(id)?.remove();
  rules.delete(id);
  if (make) rules.set(id, make());
}

/** Stops local queued actions, not travel or item grants already accepted by Longshot. */
export function cancelPending(announce = true): void {
  const hadPending = heartTarget || actions.length > 0;
  heartTarget = false;
  actions.length = 0;
  if (announce && (hadPending || nativeMove)) status = "Future cheat requests stopped. Accepted travel and item grants may still finish.";
}

function stopAll(announce = true): void {
  if (announce) remember("Stop all cheats");
  cancelPending(false);
  for (const rule of rules.values()) rule.remove();
  rules.clear();
  for (const id of Object.keys(toggles)) toggles[id] = false;
  damageTaken = damageDealt = rupeeGain = 1;
  freeShopMap = null;
  if (announce) status = "All session cheats stopped; damage and rupee gain reset. Accepted items cannot be taken back here.";
}

export function setDamageTaken(scale: number): void {
  if (!restoringModes && moving()) { status = "Wait for the current movement or restore to finish."; return; }
  if (![0.25, 0.5, 1, 2, 4].includes(scale)) { status = "Choose a listed damage-taken multiplier."; return; }
  if (scale === damageTaken) return;
  remember("Damage taken");
  damageTaken = 1;
  try {
    replaceRule("damage_taken", scale === 1 ? undefined : () => takenRules.add({ scale }));
    damageTaken = scale;
    status = `Damage taken: ${scale}x. Heart protection overrides damage while enabled.`;
  } catch (error) { failure(error); }
}

export function setDamageDealt(scale: number): void {
  if (!restoringModes && moving()) { status = "Wait for the current movement or restore to finish."; return; }
  if (![0.5, 1, 2, 4, 8, 16].includes(scale)) { status = "Choose a listed damage-dealt multiplier."; return; }
  if (scale === damageDealt) return;
  remember("Damage dealt");
  damageDealt = 1;
  try {
    replaceRule("damage_dealt", scale === 1 ? undefined : () => dealtRules.add({ scale, where: { sourceKind: "player" } }));
    damageDealt = scale;
    status = `Link's damage: ${scale}x. Boss phases and invulnerability still apply.`;
  } catch (error) { failure(error); }
}

export function setRupeeGain(scale: number): void {
  if (!restoringModes && moving()) { status = "Wait for the current movement or restore to finish."; return; }
  if (![1, 2, 5, 10].includes(scale)) { status = "Choose a listed rupee-gain multiplier."; return; }
  if (scale !== 1 && !has("rules.rupees.add")) { status = "This Longshot build does not expose rupee reward rules."; return; }
  if (scale === rupeeGain) return;
  remember("Rupee gain");
  rupeeGain = 1;
  try {
    replaceRule("rupee_gain", scale === 1 ? undefined : () => gainRules.add({ scale }));
    rupeeGain = scale;
    status = `Rupees gained: ${scale}x. Spending is unchanged.`;
  } catch (error) { failure(error); }
}

function failure(error: unknown) {
  status = error instanceof Error ? error.message : String(error);
  log.warn("F4 menu: " + status);
}

export function setToggle(id: string, on: boolean): void {
  if (!restoringModes && moving()) { status = "Wait for the current movement or restore to finish."; return; }
  if (!(id in toggles)) { status = "Unknown resource switch."; return; }
  if (on && id === "no_fall_damage" && !has("rules.falls.add")) { status = "This Longshot build does not expose fall protection."; return; }
  if (on && id === "free_shopping" && !has("rules.prices.add")) { status = "This Longshot build does not expose free shopping."; return; }
  if (toggles[id] === on) return;
  remember(id.replace(/_/g, " "));
  try {
    toggles[id] = false;
    if (id === "heart_protection") replaceRule(id, on ? () => takenRules.add({ scale: 0, max: 0, last: true }) : undefined);
    if (id === "one_hit_kills") replaceRule(id, on ? () => dealtRules.add({ min: 1000, last: true, where: { sourceKind: "player" } }) : undefined);
    if (id === "free_shopping") {
      const map = gameState().map;
      if (on && !map) { status = "Enter a map before changing shop prices."; return; }
      replaceRule(id, on ? () => prices.add({ where: { map: map! }, price: 0 }) : undefined);
      freeShopMap = on ? map : null;
    }
    if (id === "no_fall_damage") replaceRule(id, on ? () => falls.add({ scale: 0 }) : undefined);
    toggles[id] = on;
    status = on ? (id === "free_shopping" ? "Free shopping on. Close and reopen a shop to refresh its offers." : "Switch on for this session. It also stops when this mod is disabled.") : "Switch off.";
  } catch (error) { failure(error); }
}

export function execute(action: string): void {
  // UI callbacks only enqueue. Reads and writes happen at update's serial point.
  if (!current) { status = "Load a save, close the game's pause/menu and return to gameplay first."; return; }
  if (moving() && action !== "cancel_pending" && action !== "stop_all") { status = "Wait for the current checkpoint restore or travel to finish."; return; }
  if (actions.length >= 8 || actions.includes(action)) return;
  actions.push(action);
}

function readMagic(): void {
  if (flags.has("PlayerStatus.MPMax") && flags.has("PlayerStatus.MP")) {
    maxMagic = flags.get("PlayerStatus.MPMax");
    magic = flags.get("PlayerStatus.MP");
  } else { magic = maxMagic = null; }
}

function fillRupees(announce: boolean): void {
  if (!current || current.maxRupees === null) return;
  // The API's explicit range is 0..999 even for a modded larger wallet.
  const amount = Math.max(0, Math.min(999, current.maxRupees));
  if (announce && current.rupees !== amount) remember("Max rupees");
  if (current.rupees !== amount && !player.set({ rupees: amount })) return;
  if (announce) status = `Wallet filled to ${amount} rupees.`;
}

function fillHearts(announce = true): void {
  if (!current || current.maxLife === null) return;
  if (announce && current.life !== current.maxLife) remember("Refill hearts");
  if (player.set({ life: current.maxLife }) && announce) status = "Hearts refilled.";
}

function fillMagic(announce: boolean): void {
  readMagic();
  if (maxMagic === null || maxMagic <= 0) {
    if (announce) status = "Acquire a magic meter first; this cheat does not unlock one.";
    return;
  }
  if (announce && magic !== maxMagic) remember("Refill magic");
  if (magic !== maxMagic) flags.set("PlayerStatus.MP", maxMagic);
  if (announce) status = "Unlocked magic meter refilled.";
}

const ammo = [
  { item: "Item_DekuSeed", bags: ["Item_BulletBag_Small", "Item_BulletBag_Medium", "Item_BulletBag_Large"], caps: [30, 40, 50] },
  { item: "Item_Arrow_Normal", bags: ["Item_Quiver_Small", "Item_Quiver_Medium", "Item_Quiver_Large"], caps: [30, 40, 50] },
  { item: "Item_Bomb", bags: ["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large"], caps: [20, 30, 40] },
  { item: "Item_Bombchu", bags: ["Item_BombBag_Small", "Item_BombBag_Medium", "Item_BombBag_Large"], caps: [20, 30, 40] },
  { item: "Item_DekuStick", bags: ["Item_StickBag_Small", "Item_StickBag_Medium", "Item_StickBag_Large"], caps: [10, 20, 30] },
  { item: "Item_DekuNut", bags: ["Item_NutBag_Small", "Item_NutBag_Medium", "Item_NutBag_Large"], caps: [20, 30, 40] },
] as const;

function fillAmmo(announce: boolean): void {
  let added = 0;
  for (const row of ammo) {
    const held = items.held(row.item);
    if (held === null || pendingAmmo.has(row.item)) continue;
    // Do not unlock Bombchus by creating them from an empty/unowned pouch.
    if (row.item === "Item_Bombchu" && held <= 0) continue;
    let capacity = 0;
    for (let i = 0; i < row.bags.length; ++i)
      if ((items.held(row.bags[i]) ?? 0) > 0) capacity = row.caps[i];
    if (capacity <= held || capacity === 0) continue;
    pendingAmmo.add(row.item);
    added++;
    try {
      items.grant(row.item, { count: capacity - held }).then((result) => {
        pendingAmmo.delete(row.item);
        if (result === "dropped") status = "The game could not give one of the ammunition types.";
      }).catch((error: unknown) => { pendingAmmo.delete(row.item); failure(error); });
    } catch (error) { pendingAmmo.delete(row.item); failure(error); }
  }
  if (announce) status = added ? `Refilling ${added} owned ammunition bags through the game.` : "Owned ammo is full, unavailable or already being refilled.";
}

function growHearts(): void {
  if (!current || !heartTarget || current.maxLife === null || piecePending || elapsed < nextPiece) return;
  if (current.maxLife >= 80) { heartTarget = false; fillHearts(); status = "20-heart capacity reached; hearts refilled."; return; }
  // MaxLife is deliberately protected by the API. Let the game convert actual
  // pieces, one at a time, keeping its heart-piece/progress bookkeeping consistent.
  if (piecesGiven >= 80) { heartTarget = false; status = "Stopped heart upgrade: the game did not reach 20 hearts. No further pieces queued."; return; }
  piecePending = true;
  try {
    items.grant("Obj_Heart_Piece", { count: 1 }).then((result) => {
      piecePending = false;
      nextPiece = elapsed + 0.25;
      if (result === "dropped") { heartTarget = false; status = "The game could not grant a heart piece."; }
      else { piecesGiven++; status = heartTarget ? "Adding heart pieces toward 20 hearts. Progress is permanent when saved." : "The last accepted heart piece finished. Further upgrades are stopped."; }
    }).catch((error: unknown) => { piecePending = false; heartTarget = false; failure(error); });
  } catch (error) { piecePending = false; heartTarget = false; failure(error); }
}

function grantSelected(id: string): void {
  const entry = GRANTS.find((row) => row.id === id);
  if (!entry) { status = "Choose an item from the catalog."; return; }
  if (inventoryPending.size || heartTarget || piecePending) { status = "Wait for the current item or heart upgrade to finish."; return; }
  const held = items.held(entry.item);
  if (held === null) { status = "The loaded save's inventory is not available yet."; return; }
  if (!entry.repeatable && held > 0) { status = `${entry.label} is already owned; no duplicate was queued.`; return; }
  inventoryPending.add(entry.id);
  status = `${entry.label} requested. Item grants can change saved progress and are not covered by resource rewind.`;
  try {
    items.grant(entry.item, { count: entry.count }).then((result) => {
      inventoryPending.delete(entry.id);
      status = result === "dropped" ? `The game could not give ${entry.label}.` : `${entry.label} delivered. Inventory and progress grants cannot be undone by resource rewind.`;
    }).catch((error: unknown) => { inventoryPending.delete(entry.id); failure(error); });
  } catch (error) { inventoryPending.delete(entry.id); failure(error); }
}

function perform(action: string): void {
  switch (action) {
    case "rupees": fillRupees(true); break;
    case "hearts": fillHearts(); break;
    case "magic": fillMagic(true); break;
    case "ammo": fillAmmo(true); break;
    case "refill_all":
      remember("Refill all resources");
      fillRupees(false); fillHearts(false); fillMagic(false); fillAmmo(false);
      status = "Hearts, wallet and unlocked magic refilled; owned ammo requested.";
      break;
    case "cancel_pending": cancelPending(); break;
    case "stop_all": stopAll(); break;
    case "undo": undoLast(); break;
    case "rewind_5": case "rewind_15": case "rewind_30": rewindSeconds(Number(action.slice(7))); break;
    case "checkpoint_save": saveCheckpoint(); break;
    case "checkpoint_open": saveOpenCheckpoint(); break;
    case "checkpoint_load": loadCheckpoint(); break;
    case "open_checkpoint_restore": restoreOpenCheckpoint(); break;
    case "restore_before_rewind": restoreBeforeRewind(); break;
    case "20hearts":
      if (!heartTarget) { heartTarget = true; heartMap = gameState().map; piecesGiven = 0; }
      status = "Adding genuine heart pieces toward 20 hearts; this can change saved progress.";
      break;
    case "mark": {
      const position = current?.position;
      if (!position) { status = "Link's position is not available."; break; }
      const state = gameState();
      mark = { map: state.map, age: state.age, position: { ...position } };
      status = "Position marked for this map and age.";
      break;
    }
    case "return": {
      const state = gameState();
      if (!mark || mark.map !== state.map || mark.age !== state.age) { status = "Mark a position in this map and age first."; break; }
      remember("Return to marked position");
      if (player.setPosition(mark.position)) status = "Returning to the marked position.";
      break;
    }
    case "age_child": case "age_adult":
      heartTarget = false;
      startMovement("age", action === "age_child" ? "child" : "adult");
      break;
    default:
      if (action.startsWith("grant_")) grantSelected(action.slice(6));
      else if (action.startsWith("bookmark_save_")) saveBookmark(action.slice(14));
      else if (action.startsWith("bookmark_go_")) { remember("Travel to saved location"); cancelPending(false); goBookmark(action.slice(12)); }
      else if (action.startsWith("bookmark_remove_")) removeBookmark(action.slice(16));
      else if (action.startsWith("travel_")) {
        heartTarget = false;
        startMovement("travel", action.slice(7));
      } else status = "Unknown cheat action.";
  }
}

export function installCheats(): void {
  if (installed) return;
  installed = true;
  movementSlot = save.slot();
  save.loaded.on(() => {
    forgetMovement("Movement tracking stopped because a save was loaded.");
    movementSlot = save.slot();
    current = null;
  });
  mapLoaded.on(() => { if (nativeMove && save.slot() === nativeMove.slot) nativeMove.transitioned = true; });
  configureBookmarks((text: string) => { status = text; });
  configureRewind({
    message: (text: string) => { status = text; },
    cancelPending: () => cancelPending(false),
    readModes: () => ({ ...toggles, damageTaken, damageDealt, rupeeGain }),
    restoreModes: (value: Value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return;
      const modes = value as { [id: string]: Value };
      restoringModes = true;
      try {
        stopAll(false);
        for (const id of Object.keys(toggles)) if (modes[id] === true) setToggle(id, true);
        if (typeof modes.damageTaken === "number") setDamageTaken(modes.damageTaken);
        if (typeof modes.damageDealt === "number") setDamageDealt(modes.damageDealt);
        if (typeof modes.rupeeGain === "number") setRupeeGain(modes.rupeeGain);
      } finally { restoringModes = false; }
    },
  });
  update.on(({ dt }) => {
    elapsed += Math.max(0, dt);
    moveClock += Number.isFinite(dt) ? Math.max(0, Math.min(dt, 1)) : 0;
    try {
      const slot = save.slot();
      if (slot !== movementSlot) { forgetMovement("Movement tracking stopped because the save slot changed."); movementSlot = slot; }
      const state = gameState();
      current = state.mode === "play" ? player.state() : null;
      pollMovement(state);
      if (!current) {
        if (actions.length) { actions.length = 0; status = "Cheat cancelled: return to normal gameplay first."; }
        if (state.mode === "title" || state.loading) heartTarget = false;
        return;
      }
      if (status === "Load a save and return to normal gameplay before using a cheat.") status = "Ready. Choose a cheat; permanent upgrades ask for confirmation.";
      if (heartTarget && state.map !== heartMap) heartTarget = false;
      if (toggles.free_shopping && state.map && state.map !== freeShopMap) {
        replaceRule("free_shopping", () => prices.add({ where: { map: state.map! }, price: 0 }));
        freeShopMap = state.map;
      }
      if (elapsed >= nextPoll) { nextPoll = elapsed + 0.25; readMagic(); }
      const action = actions.shift();
      if (action) perform(action);
      if (moving()) return;
      growHearts();
      if (elapsed >= nextFill) {
        nextFill = elapsed + 0.25;
        if (toggles.keep_rupees) fillRupees(false);
        if (toggles.infinite_magic) fillMagic(false);
        if (toggles.auto_heal && current.life !== current.maxLife) fillHearts(false);
      }
      if (elapsed >= nextAmmo) { nextAmmo = elapsed + 1; if (toggles.infinite_ammo) fillAmmo(false); }
    } catch (error) {
      heartTarget = false;
      failure(error);
    }
  });
}
