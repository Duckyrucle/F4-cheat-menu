// Named positions belong to this mod's profile and save slot. No inventory,
// resource, story or game-save writes; movement uses only the public SDK.
import { state as gameState, update } from "longshot/game";
import * as player from "longshot/player";
import * as world from "longshot/world";
import { profile, save } from "longshot/storage";
import type { Value, Vec3 } from "longshot";

interface Bookmark { id: string; label: string; map: string; age: "child" | "adult"; position: Vec3 }
interface Collection { version: 1; slot: number; next: number; entries: Bookmark[] }
interface Trip { token: number; slot: number; target: Bookmark; deadline: number; arrived: boolean }
const MAX_BOOKMARKS = 20;
let message: (s: string) => void = () => {};
let installed = false, clock = 0, serial = 0;
let pending: Trip | null = null;

function object(v: unknown): v is Record<string, unknown> { return v !== null && typeof v === "object" && !Array.isArray(v); }
function keys(v: Record<string, unknown>, expected: string): boolean { return Object.keys(v).sort().join(",") === expected; }
function integer(v: unknown, min: number, max: number): v is number { return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max; }
function labelOk(v: unknown): v is string {
  return typeof v === "string" && v === v.trim() && v.length >= 1 && v.length <= 40
    && !/[\\/\u0000-\u001f\u007f]/.test(v) && v !== "." && v !== "..";
}
function positionOk(v: unknown): v is Vec3 {
  return object(v) && keys(v, "x,y,z") && [v.x, v.y, v.z].every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 1_000_000);
}
function bookmarkOk(v: unknown): v is Bookmark {
  return object(v) && keys(v, "age,id,label,map,position") && typeof v.id === "string" && /^b[1-9][0-9]{0,8}$/.test(v.id)
    && labelOk(v.label) && typeof v.map === "string" && /^[A-Za-z][A-Za-z0-9_-]{0,159}$/.test(v.map)
    && (v.age === "child" || v.age === "adult") && positionOk(v.position);
}
function collectionOk(v: unknown, slot: number): v is Collection {
  if (!object(v) || !keys(v, "entries,next,slot,version") || v.version !== 1 || v.slot !== slot
    || !integer(v.next, 1, 1_000_000_000) || !Array.isArray(v.entries) || v.entries.length > MAX_BOOKMARKS
    || !v.entries.every(bookmarkOk)) return false;
  const ids = v.entries.map((b) => b.id);
  const next = v.next;
  return new Set(ids).size === ids.length && ids.every((id) => Number(id.slice(1)) < next);
}
function slotNow(): number {
  const slot = save.slot();
  if (!integer(slot, 0, 9999)) throw new Error("Load a saved game before using location bookmarks.");
  return slot;
}
function key(slot: number): string { return `bookmarks.v1.slot.${slot}`; }
function read(slot: number): Collection {
  const value = profile.get(key(slot));
  if (value === null) return { version: 1, slot, next: 1, entries: [] };
  if (!collectionOk(value, slot)) throw new Error("Stored bookmarks are invalid or from an unsupported version; nothing changed.");
  return JSON.parse(JSON.stringify(value)) as Collection;
}
function write(value: Collection): void {
  if (!collectionOk(value, value.slot)) throw new Error("The bookmark could not be validated; nothing saved.");
  profile.set(key(value.slot), value as unknown as Value);
}
function failure(error: unknown): false { message(error instanceof Error ? error.message : String(error)); return false; }
function playable(): { map: string; age: "child" | "adult"; position: Vec3 } {
  const state = gameState(), p = player.state();
  if (state.mode !== "play" || !state.map || !state.age || !p?.position || !positionOk(p.position))
    throw new Error("Return to normal gameplay before saving or visiting a bookmark.");
  return { map: state.map, age: state.age, position: { ...p.position } };
}

export function getBookmarks(): readonly { id: string; label: string; map: string; age: string }[] {
  try { return read(slotNow()).entries.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)))
    .map(({ id, label, map, age }) => ({ id, label, map, age })); }
  catch { return []; }
}

export function getBookmarksBusy(): boolean { return pending !== null; }

export function saveBookmark(name: string): boolean {
  try {
    if (pending) throw new Error("Wait for the current bookmark trip to finish.");
    const label = typeof name === "string" ? name.trim() : "";
    if (!labelOk(label)) throw new Error("Use a name of 1–40 characters without slashes or control characters.");
    const slot = slotNow(), point = playable(), collection = read(slot);
    if (collection.entries.length >= MAX_BOOKMARKS) throw new Error("There are already 20 bookmarks for this save; remove one first.");
    if (collection.next >= 1_000_000_000) throw new Error("Bookmark IDs are exhausted for this save.");
    const bookmark: Bookmark = { id: `b${collection.next++}`, label, ...point };
    if (!bookmarkOk(bookmark)) throw new Error("The current map or position cannot be stored as a bookmark.");
    collection.entries.push(bookmark); write(collection);
    message(`Saved location: ${label}. This is a position bookmark, not a game-save backup.`); return true;
  } catch (error) { return failure(error); }
}

export function removeBookmark(id: string): boolean {
  try {
    if (pending) throw new Error("Wait for the current bookmark trip to finish.");
    const collection = read(slotNow()), index = collection.entries.findIndex((b) => b.id === id);
    if (index < 0) throw new Error("That bookmark does not exist in this save slot.");
    const label = collection.entries[index].label;
    collection.entries.splice(index, 1); write(collection); message(`Removed location: ${label}.`); return true;
  } catch (error) { return failure(error); }
}

export function goBookmark(id: string): boolean {
  let started: Trip | null = null;
  try {
    if (pending) throw new Error("A bookmark trip is already in progress.");
    const slot = slotNow(), current = playable(), target = read(slot).entries.find((b) => b.id === id);
    if (!target) throw new Error("That bookmark does not exist in this save slot.");
    if (target.age !== current.age) throw new Error(`This bookmark is for ${target.age} Link. Switch age first; nothing moved.`);
    if (target.map === current.map) {
      if (!player.setPosition({ ...target.position })) throw new Error("The game cannot move Link now. Try again in normal gameplay.");
      message(`Move requested: ${target.label}.`); return true;
    }
    if (!world.destinations().some((d) => (target.age === "child" ? d.child : d.adult) === target.map))
      throw new Error("The SDK cannot travel to this bookmark's map. Enter that map normally, then use the bookmark.");
    const trip: Trip = { token: ++serial, slot, target, deadline: clock + 35, arrived: false };
    pending = trip; started = trip;
    world.travel(target.map).then((result) => {
      if (pending?.token !== trip.token) return;
      if (!result.done || result.map !== target.map) { pending = null; message(result.why ?? "The game could not load this bookmark's map."); }
      else trip.arrived = true;
    }).catch((error: unknown) => { if (pending?.token === trip.token) { pending = null; failure(error); } });
    message(`Travelling to ${target.label}…`); return true;
  } catch (error) { if (started && pending?.token === started.token) pending = null; return failure(error); }
}

export function configureBookmarks(next: (s: string) => void): void {
  message = next;
  if (installed) return;
  installed = true;
  save.loaded.on(() => { if (pending) message("Bookmark trip cancelled because a save was loaded."); pending = null; });
  update.on(({ dt }) => {
    clock += typeof dt === "number" && Number.isFinite(dt) ? Math.max(0, Math.min(dt, 1)) : 0;
    const trip = pending;
    if (!trip) return;
    try {
      if (save.slot() !== trip.slot) { pending = null; message("Bookmark trip cancelled because the save slot changed."); return; }
      if (clock > trip.deadline) { pending = null; message("Bookmark trip timed out; the saved position was not applied."); return; }
      const state = gameState();
      if (state.age && state.age !== trip.target.age) { pending = null; message("Bookmark trip cancelled because Link's age changed."); return; }
      if (!trip.arrived || state.mode !== "play" || state.map !== trip.target.map || state.age !== trip.target.age || !player.state()) return;
      pending = null;
      if (!player.setPosition({ ...trip.target.position })) { message("The map loaded, but Link could not move to the bookmark. Try again in normal gameplay."); return; }
      message(`Move requested: ${trip.target.label}.`);
    } catch (error) { pending = null; failure(error); }
  });
}
