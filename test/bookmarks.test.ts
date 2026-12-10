// Fake SDK only: these tests use memory-backed stores and never open a game.
// Exercise the running entry through UI callbacks, not a second imported realm.
import type { FakeGame, Tests } from "longshot/testing";

interface Entry { id: string; label: string; map: string; age: string; position: { x: number; y: number; z: number } }
interface Collection { version: number; slot: number; next: number; entries: Entry[] }
const key = (slot: number): string => `bookmarks.v1.slot.${slot}`;
function stored(game: FakeGame, slot = 2): Collection | undefined {
  return game.storedData("profile")?.[key(slot)] as unknown as Collection | undefined;
}
async function settle(game: FakeGame): Promise<void> {
  await game.frames(20); // The menu refreshes its backend view every 0.2 seconds.
  await game.waitFor(() => !game.ui.pending, 120);
}
async function open(game: FakeGame): Promise<void> {
  game.enterMap("test-field", { age: "child" })
    .setPlayer({ life: 28, maxLife: 40, rupees: 7, maxRupees: 200, position: { x: 1, y: 2, z: 3 } });
  game.setFlag("PlayerStatus.MP", 0).setFlag("PlayerStatus.MPMax", 0).saveGame(2);
  await game.frames(2);
  game.input.tapKey("F4");
  await game.waitFor(() => game.ui.window("F4 Cheat Menu")?.open === true && !game.ui.pending, 120);
  game.ui.change(game.ui.find({ kind: "Tabs" }), 2);
  await settle(game);
}
async function use(game: FakeGame, id: string): Promise<void> {
  game.ui.activate(game.ui.find({ focusKey: id }));
  await settle(game);
}
async function name(game: FakeGame, text: string): Promise<void> {
  game.ui.change(game.ui.find({ focusKey: "bookmark_name" }), text);
  await game.frames(3);
}
function options(game: FakeGame): unknown { return game.ui.find({ focusKey: "bookmark_selected" }).props?.options; }

export default {
  "bookmark keyboard naming, selection, safe same-map refusal and removal preserve resources": { fake: true, run: async (game, assert) => {
    await open(game);
    const resources = { life: game.player()?.life, maxLife: game.player()?.maxLife, rupees: game.player()?.rupees };
    game.ui.click(game.ui.find({ focusKey: "bookmark_name" }));
    game.ui.type("Meadow ledge");
    await game.frames(3);
    assert.equal(game.ui.find({ focusKey: "bookmark_name" }).value, "Meadow ledge", "keyboard text reaches the actual TextInput");
    await use(game, "bookmark_save");
    assert.deepEqual(stored(game)?.entries[0], { id: "b1", label: "Meadow ledge", map: "test-field", age: "child", position: { x: 1, y: 2, z: 3 } });
    game.setPlayer({ position: { x: 9, y: 8, z: 7 } });
    await name(game, "River bank"); await use(game, "bookmark_save");
    assert.deepEqual(options(game), ["Meadow ledge", "River bank"]);
    game.ui.change(game.ui.find({ focusKey: "bookmark_selected" }), 0);
    await settle(game); await use(game, "bookmark_go");
    assert.match(game.ui.text(), /The game cannot move Link now/);
    // The 4.0 fake host has no native player controller and setPosition returns
    // false. Verify its safe refusal; native acceptance/movement is unclaimed.
    game.ui.change(game.ui.find({ focusKey: "bookmark_selected" }), 1);
    await settle(game); await use(game, "bookmark_remove");
    assert.deepEqual(options(game), ["Meadow ledge"]);
    assert.equal(stored(game)?.entries[0].id, "b1", "removing the selected second bookmark preserves the first ID");
    assert.deepEqual({ life: game.player()?.life, maxLife: game.player()?.maxLife, rupees: game.player()?.rupees }, resources);
    assert.equal(game.grants.length, 0, "locations never grant items");
    assert.equal(game.faults.length, 0);
  } },

  "bookmark names, twenty-location bound and stable non-reused IDs fail safely": { fake: true, run: async (game, assert) => {
    await open(game);
    assert.equal(game.ui.find({ focusKey: "bookmark_save" }).props?.disabled, true, "empty names cannot be submitted");
    await name(game, "../not-a-location"); await use(game, "bookmark_save");
    assert.match(game.ui.text(), /without slashes or control characters/);
    assert.equal(stored(game), undefined, "an invalid name creates no stored collection");
    for (let index = 1; index <= 20; index++) { await name(game, `Spot ${index}`); await use(game, "bookmark_save"); }
    assert.equal(stored(game)?.entries.length, 20);
    assert.equal(stored(game)?.entries[19].id, "b20");
    assert.equal(game.ui.find({ focusKey: "bookmark_save" }).props?.disabled, true, "UI stops a twenty-first location");
    game.ui.change(game.ui.find({ focusKey: "bookmark_selected" }), 19);
    await settle(game); await use(game, "bookmark_remove");
    await name(game, "Replacement spot"); await use(game, "bookmark_save");
    assert.equal(stored(game)?.entries[19].id, "b21", "deleted IDs are not reused");
    assert.equal(game.grants.length, 0);
    assert.equal(game.faults.length, 0);
  } },

  "bookmark age guard and per-slot UI prevent another playthrough's locations leaking": { fake: true, run: async (game, assert) => {
    await open(game); await name(game, "Child meadow"); await use(game, "bookmark_save");
    game.setState({ age: "adult" }).setPlayer({ position: { x: 9, y: 8, z: 7 } });
    await settle(game); await use(game, "bookmark_go");
    assert.match(game.ui.text(), /for child Link\. Switch age first; nothing moved/);
    assert.deepEqual(game.player()?.position, { x: 9, y: 8, z: 7 });
    game.loadSlot(3).enterMap("adult-test-field", { age: "adult" });
    await settle(game);
    assert.deepEqual(options(game), ["No saved locations yet"], "slot three does not show slot two's bookmarks");
    assert.equal(game.ui.find({ focusKey: "bookmark_go" }).props?.disabled, true);
    await name(game, "Adult temple"); await use(game, "bookmark_save");
    assert.equal(stored(game, 3)?.entries[0].label, "Adult temple");
    assert.equal(stored(game, 2)?.entries[0].label, "Child meadow", "saving in another slot leaves the first collection intact");
    game.loadSlot(2).enterMap("test-field", { age: "child" }); await settle(game);
    assert.deepEqual(options(game), ["Child meadow"]);
    assert.equal(game.grants.length, 0);
    assert.equal(game.faults.length, 0);
  } },

  "bookmark cross-map pending state blocks duplicate Go and cancels on save load": { fake: true, run: async (game, assert) => {
    await open(game);
    game.enterMap("HyruleField_Child", { age: "child" }).setPlayer({ position: { x: 10, y: 2, z: 30 } });
    await settle(game); await name(game, "Field entrance"); await use(game, "bookmark_save");
    game.enterMap("test-field", { age: "child" }); await settle(game); await use(game, "bookmark_go");
    assert.match(game.ui.text(), /Travelling to Field entrance/);
    assert.equal(game.ui.find({ focusKey: "bookmark_go" }).props?.disabled, true, "pending travel locks the Go control");
    assert.throws(() => game.ui.activate(game.ui.find({ focusKey: "bookmark_go" })), /disabled/);
    await settle(game);
    assert.match(game.ui.text(), /Travelling to Field entrance/, "disabled duplicate activation does not restart the request");
    assert.equal(game.player()?.rupees, 7);
    assert.equal(game.player()?.life, 28);
    game.loadSlot(3).enterMap("other-test-field", { age: "child" }); await settle(game);
    assert.match(game.ui.text(), /Bookmark trip cancelled because a save was loaded/);
    assert.deepEqual(options(game), ["No saved locations yet"]);
    assert.equal(game.grants.length, 0);
    assert.equal(game.faults.length, 0);
  } },

} satisfies Tests;
