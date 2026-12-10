// SDK fake game only. No game executable, normal profile or live save is opened.
import type { FakeGame, Tests } from "longshot/testing";

async function settle(game: FakeGame): Promise<void> {
  await game.frames(20);
  await game.waitFor(() => !game.ui.pending, 120);
}

async function tab(game: FakeGame, index: number): Promise<void> {
  game.ui.change(game.ui.find({ kind: "Tabs" }), index);
  await settle(game);
}

export default {
  "ordinary teleport and age requests lock conflicting controls until a save load releases tracking": {
    fake: true,
    run: async (game, assert) => {
      game.enterMap("test-field", { age: "child" }).setPlayer({ life: 12, maxLife: 40, rupees: 7,
        maxRupees: 200, position: { x: 1, y: 2, z: 3 } });
      game.setFlag("PlayerStatus.MP", 0).setFlag("PlayerStatus.MPMax", 0).saveGame(2);
      await game.frames(2);
      game.input.tapKey("F4");
      await game.waitFor(() => game.ui.window("F4 Cheat Menu")?.open === true && !game.ui.pending, 120);
      await tab(game, 2);
      game.ui.activate(game.ui.find({ focusKey: "travel" }));
      await settle(game);
      assert.match(game.ui.text(), /Travel requested; wait for the destination to load/);
      assert.equal(game.ui.find({ focusKey: "travel" }).props?.disabled, true, "an ordinary pending teleport locks duplicate travel");
      assert.throws(() => game.ui.activate(game.ui.find({ focusKey: "travel" })), /disabled/);
      await tab(game, 1);
      assert.equal(game.ui.find({ focusKey: "age_adult" }).props?.disabled, true, "a conflicting age request is locked");
      await tab(game, 5);
      assert.equal(game.ui.find({ focusKey: "checkpoint_save" }).props?.disabled, true, "checkpoint actions cannot race the accepted trip");
      await tab(game, 0);
      assert.equal(game.ui.find({ focusKey: "rupees" }).props?.disabled, true, "resource changes wait for movement");
      assert.equal(game.player()?.rupees, 7);
      assert.equal(game.player()?.life, 12);
      game.loadSlot(3).enterMap("other-test-field", { age: "child" });
      await settle(game);
      assert.match(game.ui.text(), /Movement tracking stopped because a save was loaded/);
      assert.match(game.ui.text(), /already accepted game movement request cannot be recalled/);
      assert.ok(game.ui.find({ focusKey: "rupees" }).props?.disabled !== true, "save load releases the old trip's lock");
      game.ui.activate(game.ui.find({ focusKey: "rupees" }));
      await settle(game);
      assert.equal(game.player()?.rupees, 200, "a new command actually runs after the old movement is invalidated");
      await tab(game, 1);
      game.ui.activate(game.ui.find({ focusKey: "age_adult" }));
      await settle(game);
      assert.match(game.ui.text(), /Age change requested; wait for the destination to load/);
      assert.equal(game.ui.find({ focusKey: "age_adult" }).props?.disabled, true);
      assert.equal(game.ui.find({ focusKey: "age_child" }).props?.disabled, true, "opposite age commands cannot replace an in-flight request");
      game.loadSlot(3).enterMap("other-test-field", { age: "child" });
      await settle(game);
      assert.ok(game.ui.find({ focusKey: "age_adult" }).props?.disabled !== true, "loading the same slot also invalidates pending movement");
      game.ui.activate(game.ui.find({ focusKey: "age_child" }));
      await settle(game);
      assert.match(game.ui.text(), /Link is already child; no movement requested/);
      assert.ok(game.ui.find({ focusKey: "age_adult" }).props?.disabled !== true, "a same-age request does not create a null-map pending trip");
      assert.equal(game.grants.length, 0);
      assert.equal(game.faults.length, 0);
      // The 4.0 fake host leaves travel/age promises pending; their completion
      // callbacks cannot be injected here. Production callbacks additionally
      // check both a unique request token and the current save slot.
    },
  },
} satisfies Tests;
