// These checks run ONLY on the SDK's fake game. Never add --game to this suite.
import type { FakeGame, Tests } from "longshot/testing";
import { GRANTS, GRANT_CATEGORIES } from "../src/catalog.ts";

async function open(game: FakeGame, slot = 2): Promise<void> {
  game.enterMap("KokiriForest", { age: "child" }).setPlayer({ life: 40, maxLife: 40, rupees: 7, maxRupees: 200,
    position: { x: 1, y: 2, z: 3 } });
  game.setFlag("PlayerStatus.MP", 20).setFlag("PlayerStatus.MPMax", 240);
  game.saveGame(slot);
  await game.frames(2);
  game.input.tapKey("F4");
  await game.waitFor(() => game.ui.window("F4 Cheat Menu")?.open === true && !game.ui.pending, 120);
}

async function tab(game: FakeGame, index: number): Promise<void> {
  game.ui.change(game.ui.find({ kind: "Tabs" }), index);
  await game.frames(3);
}

async function use(game: FakeGame, id: string): Promise<void> {
  game.ui.activate(game.ui.find({ focusKey: id }));
  // The controller executes actions at update's serial point; the UI polls
  // state every 0.2 seconds. Wait through both, not just the button event.
  await game.frames(20);
}

async function choice(game: FakeGame, id: string, index: number): Promise<void> {
  game.ui.change(game.ui.find({ focusKey: id }), index);
  await game.frames(3);
}

async function chooseGrant(game: FakeGame, id: string): Promise<void> {
  const entry = GRANTS.find((item) => item.id === id);
  if (!entry) throw new Error("Missing test catalogue entry: " + id);
  await tab(game, 3);
  await choice(game, "category", GRANT_CATEGORIES.indexOf(entry.category));
  const entries = GRANTS.filter((item) => item.category === entry.category);
  await choice(game, "grant_item", entries.findIndex((item) => item.id === id));
}

async function confirmRestore(game: FakeGame, id: string): Promise<void> {
  await use(game, id);
  await use(game, "confirm_restore");
  await game.frames(20);
}

export default {
  "damage-taken choices scale actual hits on Link": { fake: true, run: async (game, assert) => {
    await open(game);
    await tab(game, 1);
    for (const [index, expected] of [2, 4, 8, 16, 32].entries()) {
      await choice(game, "damage_taken", index);
      game.setPlayer({ life: 40 });
      assert.equal(game.damage({ hit: 8, sourceKind: "other" }).life, 40 - expected);
    }
    assert.equal(game.grants.length, 0, "damage settings grant no items or progress");
    assert.equal(game.faults.length, 0);
  } },

  "damage-dealt choices affect Link's hits rather than other attackers": { fake: true, run: async (game, assert) => {
    await open(game);
    await tab(game, 1);
    for (const [index, expected] of [1, 2, 4, 8, 16, 32].entries()) {
      await choice(game, "damage_dealt", index);
      game.setActor("enemy", { type: "Enemy", life: 100, maxLife: 100 });
      await game.frames(2);
      assert.equal(game.damage({ target: "enemy", hit: 2, sourceKind: "player" }).life, 100 - expected);
    }
    game.setActor("enemy", { type: "Enemy", life: 100, maxLife: 100 });
    await game.frames(2);
    assert.equal(game.damage({ target: "enemy", hit: 2, sourceKind: "other" }).life, 98,
      "an enemy's damage is not multiplied by Link's attack setting");
    assert.equal(game.faults.length, 0);
  } },

  "one-hit kills end when switched off and leave non-player hits alone": { fake: true, run: async (game, assert) => {
    await open(game);
    await tab(game, 1);
    await use(game, "one_hit_kills");
    game.setActor("enemy", { type: "Enemy", life: 200, maxLife: 200 });
    await game.frames(2);
    assert.equal(game.damage({ target: "enemy", hit: 1, sourceKind: "other" }).life, 199);
    assert.equal(game.damage({ target: "enemy", hit: 1, sourceKind: "player" }).life, 0);
    await use(game, "one_hit_kills");
    game.setActor("enemy", { type: "Enemy", life: 200, maxLife: 200 });
    await game.frames(2);
    assert.equal(game.damage({ target: "enemy", hit: 1, sourceKind: "player" }).life, 199);
    assert.equal(game.faults.length, 0);
  } },

  "fall-protection respects build capabilities and never grants progress": { fake: true, run: async (game, assert) => {
    await open(game);
    await tab(game, 1);
    // This SDK build declares scaleFor but has no fake evaluator for it. We
    // verify the runtime feature gate; this is not a native fall-physics test.
    if (game.hasFeature("rules.falls.add")) {
      await use(game, "no_fall_damage");
      assert.match(game.ui.text(), /Switch on for this session/);
      await use(game, "no_fall_damage");
      assert.match(game.ui.text(), /Switch off/);
    } else {
      assert.equal(game.ui.find({ focusKey: "no_fall_damage" }).props?.disabled, true);
      assert.throws(() => game.ui.activate(game.ui.find({ focusKey: "no_fall_damage" })), /disabled/);
    }
    assert.equal(game.player()?.maxLife, 40);
    assert.equal(game.grants.length, 0);
    assert.equal(game.faults.length, 0);
  } },

  "auto-heal fills existing capacity and stops after being turned off": { fake: true, run: async (game, assert) => {
    await open(game);
    await tab(game, 1);
    await use(game, "auto_heal");
    game.setPlayer({ life: 5 });
    await game.frames(90);
    assert.equal(game.player()?.life, 40);
    assert.equal(game.player()?.maxLife, 40);
    assert.equal(game.grants.length, 0, "automatic healing never grants heart pieces");
    await use(game, "auto_heal");
    game.setPlayer({ life: 5 });
    await game.frames(90);
    assert.equal(game.player()?.life, 5);
    assert.equal(game.faults.length, 0);
  } },

  "shop and rupee rule controls respect runtime capabilities": { fake: true, run: async (game, assert) => {
    await open(game);
    await tab(game, 4);
    // priceFor/scaleFor are missing from this release's fake adapter. The
    // engine's actual exclusive pricing claim is still observable here.
    assert.ok(!game.claims["items.prices"]);
    if (game.hasFeature("rules.prices.add")) {
      await use(game, "free_shopping");
      assert.equal(game.claims["items.prices"], "duckyrucle/f4-cheat-menu", game.ui.text());
      await use(game, "free_shopping");
    } else {
      assert.equal(game.ui.find({ focusKey: "free_shopping" }).props?.disabled, true);
      assert.throws(() => game.ui.activate(game.ui.find({ focusKey: "free_shopping" })), /disabled/);
    }
    assert.ok(!game.claims["items.prices"]);
    if (game.hasFeature("rules.rupees.add")) {
      for (const index of [0, 1, 2, 3]) {
        await choice(game, "rupee_gain", index);
        await game.frames(20); // Wait for the menu's 0.2-second backend-view poll.
        assert.equal(game.ui.find({ focusKey: "rupee_gain" }).value, index, game.ui.text());
      }
    } else {
      assert.equal(game.ui.find({ focusKey: "rupee_gain" }).props?.disabled, true);
      assert.throws(() => game.ui.change(game.ui.find({ focusKey: "rupee_gain" }), 3), /disabled/);
      assert.equal(game.ui.find({ focusKey: "rupee_gain" }).value, 0);
    }
    assert.equal(game.faults.length, 0);
  } },

  "Stop all releases rules, multipliers and automatic healing": { fake: true, run: async (game, assert) => {
    await open(game);
    await tab(game, 1);
    await use(game, "auto_heal");
    if (game.hasFeature("rules.falls.add")) await use(game, "no_fall_damage");
    await use(game, "one_hit_kills");
    await choice(game, "damage_taken", 4);
    await choice(game, "damage_dealt", 5);
    await tab(game, 4);
    if (game.hasFeature("rules.prices.add")) await use(game, "free_shopping");
    if (game.hasFeature("rules.rupees.add")) await choice(game, "rupee_gain", 3);
    await use(game, "stop_all");
    await game.frames(20);
    game.setPlayer({ life: 40 });
    assert.equal(game.damage({ hit: 4 }).life, 36);
    assert.ok(!game.claims["items.prices"], "Stop all releases exclusive pricing");
    assert.equal(game.ui.find({ focusKey: "rupee_gain" }).value, 0);
    game.setActor("enemy", { type: "Enemy", life: 100, maxLife: 100 });
    await game.frames(2);
    assert.equal(game.damage({ target: "enemy", hit: 2, sourceKind: "player" }).life, 98);
    game.setPlayer({ life: 5 });
    await game.frames(90);
    assert.equal(game.player()?.life, 5, "Stop all ends later auto-heals too");
    assert.equal(game.faults.length, 0);
  } },

  "new instance and disabling the mod both release its rules": { fake: true, run: async (game, assert) => {
    await open(game);
    await tab(game, 1);
    if (game.hasFeature("rules.falls.add")) await use(game, "no_fall_damage");
    await tab(game, 4);
    if (game.hasFeature("rules.prices.add")) await use(game, "free_shopping");
    if (game.hasFeature("rules.rupees.add")) await choice(game, "rupee_gain", 3);
    await game.hotReload();
    await game.frames(3);
    assert.ok(!game.claims["items.prices"]);
    game.input.tapKey("F4");
    await game.frames(3);
    await tab(game, 4);
    assert.equal(game.ui.find({ focusKey: "rupee_gain" }).value, 0);
    if (game.hasFeature("rules.prices.add")) await use(game, "free_shopping");
    if (game.hasFeature("rules.rupees.add")) await choice(game, "rupee_gain", 2);
    await game.turnOff();
    await game.frames(3);
    assert.ok(!game.claims["items.prices"]);
    assert.equal(game.faults.length, 0);
  } },

  "inventory selection and Cancel never grant or change saved progress": { fake: true, run: async (game, assert) => {
    const entry = GRANTS.find((item) => item.id === "empty_bottle")!;
    assert.ok(entry, "the catalogue includes an explicit empty-bottle grant");
    await open(game);
    const beforeWrites = game.writes.length;
    await chooseGrant(game, entry.id);
    await use(game, "grant_selected");
    assert.equal(game.grants.length, 0, "opening the confirmation gives nothing");
    assert.equal(game.ui.focused().control, game.ui.find({ focusKey: "cancel_grant" }).id,
      "the explicit default is Cancel rather than a permanent grant");
    await use(game, "cancel_grant");
    await game.frames(30);
    assert.equal(game.grants.length, 0);
    assert.equal(game.writes.length, beforeWrites);
    assert.equal(game.player()?.maxLife, 40);
    assert.equal(game.faults.length, 0);
  } },

  "confirmed inventory grant is delivered once without duplicate button requests": { fake: true, run: async (game, assert) => {
    const entry = GRANTS.find((item) => item.id === "empty_bottle")!;
    assert.ok(entry);
    await open(game);
    await chooseGrant(game, entry.id);
    await use(game, "grant_selected");
    const confirm = game.ui.find({ focusKey: "confirm_grant" });
    game.ui.activate(confirm);
    // Two confirmations arriving before the next UI frame must still queue one grant.
    game.ui.activate(confirm);
    await game.frames(30);
    assert.equal(game.grants.length, 1);
    assert.equal(game.grants[0].item, entry.item);
    assert.equal(game.grants[0].count, entry.count);
    await use(game, "grant_selected");
    assert.equal(game.ui.focused().control, game.ui.find({ focusKey: "cancel_grant" }).id,
      "reopening after a previous confirmation returns the default focus to Cancel");
    await use(game, "cancel_grant");
    assert.equal(game.grants.length, 1);
    assert.equal(game.faults.length, 0);
  } },

  "closing an unconfirmed inventory request never delivers it later": { fake: true, run: async (game, assert) => {
    const entry = GRANTS.find((item) => item.id === "empty_bottle")!;
    assert.ok(entry);
    await open(game);
    await chooseGrant(game, entry.id);
    await use(game, "grant_selected");
    game.input.tapKey("F4");
    await game.frames(5);
    assert.ok(!game.ui.window("F4 Cheat Menu")?.open);
    assert.equal(game.grants.length, 0);
    game.input.tapKey("F4");
    await game.frames(5);
    assert.ok(game.ui.window("F4 Cheat Menu")?.open);
    assert.equal(game.ui.query({ focusKey: "confirm_grant" }), null,
      "a new window has no stale permanent-action confirmation");
    await game.frames(90);
    assert.equal(game.grants.length, 0);
    assert.equal(game.player()?.maxLife, 40);
    assert.equal(game.faults.length, 0);
  } },

  "owned unique upgrades are not granted again": { fake: true, run: async (game, assert) => {
    const entry = GRANTS.find((item) => item.repeatable !== true && /(?:Bag|Quiver|Wallet)/.test(item.item))!;
    assert.ok(entry, "a unique bag or wallet upgrade is in the catalogue");
    await open(game);
    game.setHeld(entry.item, 1);
    await chooseGrant(game, entry.id);
    const grant = game.ui.find({ focusKey: "grant_selected" });
    if (grant.props?.disabled !== true) await use(game, "grant_selected");
    const confirm = game.ui.query({ focusKey: "confirm_grant" });
    if (confirm && confirm.props?.disabled !== true) await use(game, "confirm_grant");
    await game.frames(20);
    assert.equal(game.grants.length, 0, "a unique owned upgrade is preserved rather than queued again");
    assert.equal(game.faults.length, 0);
  } },

  "Undo preserves a recovery point before the fake player's movement API refuses": { fake: true, run: async (game, assert) => {
    await open(game, 2);
    game.setPlayer({ life: 5 });
    await game.frames(3);
    await use(game, "hearts");
    assert.equal(game.player()?.life, 40);
    await tab(game, 5);
    await use(game, "undo");
    await game.frames(20);
    // This fake build refuses Player's controller movement. It must refuse the
    // resource batch too, while retaining the before-rewind escape point.
    assert.equal(game.player()?.life, 40);
    assert.equal(game.player()?.maxLife, 40);
    assert.ok(!game.writes.some(({ flag }) => flag === "PlayerStatus.MaxLife"));
    assert.match(game.ui.text(), /Link cannot move/);
    assert.ok(game.ui.find({ focusKey: "restore_before_rewind" }).props?.disabled !== true,
      "recovery exists even when the first mutating API refused");
    assert.equal(game.grants.length, 0);
    assert.equal(game.faults.length, 0);
  } },

  "rewind waits for history and preserves resources when movement is refused": { fake: true, run: async (game, assert) => {
    await open(game, 2);
    await tab(game, 5);
    assert.equal(game.ui.find({ focusKey: "rewind_5" }).props?.disabled, true);
    await game.frames(330);
    game.setPlayer({ life: 5, rupees: 19 });
    await game.frames(30);
    await tab(game, 5);
    await use(game, "rewind_5");
    await game.frames(20);
    assert.equal(game.player()?.life, 5);
    assert.equal(game.player()?.rupees, 19);
    assert.equal(game.player()?.maxLife, 40);
    assert.match(game.ui.text(), /Link cannot move/);
    assert.ok(game.ui.find({ focusKey: "restore_before_rewind" }).props?.disabled !== true);
    assert.equal(game.grants.length, 0);
    assert.equal(game.faults.length, 0);
  } },

  "manual checkpoint persists across reload without bypassing movement refusal": { fake: true, run: async (game, assert) => {
    await open(game, 2);
    await tab(game, 5);
    await use(game, "checkpoint_save");
    assert.ok(game.storedData("profile")?.["rewind.v1.manual.slot.2"], "manual checkpoint reached the memory-backed profile store");
    await game.hotReload();
    // The fake host's newly created storage service has no slot until another
    // save/load notification, unlike the still-in-play world fixture.
    game.loadSlot(2);
    game.setPlayer({ life: 5, rupees: 30 });
    game.setFlag("PlayerStatus.MP", 10);
    await game.frames(20);
    game.input.tapKey("F4");
    await game.frames(20);
    await tab(game, 5);
    await game.frames(20);
    assert.ok(game.ui.find({ focusKey: "checkpoint_load" }).props?.disabled !== true,
      "persisted checkpoint is hydrated after a fresh mod instance: " + game.ui.text());
    await confirmRestore(game, "checkpoint_load");
    assert.equal(game.player()?.life, 5);
    assert.equal(game.player()?.rupees, 30);
    assert.equal(game.flag("PlayerStatus.MP"), 10);
    assert.match(game.ui.text(), /Link cannot move/);
    const saved = game.storedData("profile")?.["rewind.v1.manual.slot.2"] as { life: number; rupees: number };
    assert.deepEqual([saved.life, saved.rupees], [40, 7]);
    assert.equal(game.player()?.maxLife, 40);
    assert.equal(game.grants.length, 0);
    assert.equal(game.faults.length, 0);
  } },

  "latest F4-open checkpoint never overwrites the separate manual checkpoint": { fake: true, run: async (game, assert) => {
    await open(game, 2);
    game.setPlayer({ life: 32, rupees: 8 });
    await game.frames(3);
    await tab(game, 5);
    await use(game, "checkpoint_save");
    game.input.tapKey("F4");
    await game.frames(3);
    game.setPlayer({ life: 12, rupees: 20 });
    await game.frames(3);
    game.input.tapKey("F4");
    await game.frames(3);
    await tab(game, 5);
    await game.frames(20);
    const stored = game.storedData("profile")!;
    const manual = stored["rewind.v1.manual.slot.2"] as { life: number; rupees: number };
    const automatic = stored["rewind.v1.open.slot.2"] as { life: number; rupees: number };
    assert.deepEqual([manual.life, manual.rupees], [32, 8]);
    assert.deepEqual([automatic.life, automatic.rupees], [12, 20]);
    assert.ok(game.ui.find({ focusKey: "checkpoint_load" }).props?.disabled !== true);
    assert.ok(game.ui.find({ focusKey: "open_checkpoint_restore" }).props?.disabled !== true);
    assert.equal(game.faults.length, 0);
  } },

  "Cancel is the default for checkpoint restoration and performs no writes": { fake: true, run: async (game, assert) => {
    await open(game, 2);
    await tab(game, 5);
    await use(game, "checkpoint_save");
    game.setPlayer({ life: 5, rupees: 30 });
    await game.frames(3);
    const before = game.writes.length;
    await use(game, "checkpoint_load");
    assert.equal(game.ui.focused().control, game.ui.find({ focusKey: "cancel_restore" }).id);
    await use(game, "cancel_restore");
    await game.frames(30);
    assert.equal(game.writes.length, before);
    assert.equal(game.player()?.life, 5);
    assert.equal(game.player()?.rupees, 30);
    assert.equal(game.faults.length, 0);
  } },

  "capacity mismatch refuses the entire checkpoint before any resource write": { fake: true, run: async (game, assert) => {
    await open(game, 2);
    await tab(game, 5);
    await use(game, "checkpoint_save");
    game.setPlayer({ life: 30, maxLife: 44, rupees: 19 });
    await game.frames(3);
    const before = game.writes.length;
    await confirmRestore(game, "checkpoint_load");
    assert.equal(game.writes.length, before);
    assert.equal(game.player()?.life, 30);
    assert.equal(game.player()?.maxLife, 44);
    assert.equal(game.player()?.rupees, 19);
    assert.match(game.ui.text(), /Heart capacity changed/);
    assert.equal(game.faults.length, 0);
  } },

  "loaded save slots cannot use another slot's checkpoint or undo history": { fake: true, run: async (game, assert) => {
    await open(game, 2);
    await tab(game, 5);
    await use(game, "checkpoint_save");
    await game.frames(20);
    assert.ok(game.ui.find({ focusKey: "checkpoint_load" }).props?.disabled !== true);
    game.loadSlot(3);
    await game.frames(20);
    assert.equal(game.ui.find({ focusKey: "checkpoint_load" }).props?.disabled, true);
    assert.equal(game.ui.find({ focusKey: "undo" }).props?.disabled, true);
    assert.equal(game.grants.length, 0);
    assert.equal(game.faults.length, 0);
  } },

  "checkpoint route is validated before an age change or other game write": { fake: true, run: async (game, assert) => {
    await open(game, 2);
    game.enterMap("UnsupportedInterior", { age: "child" });
    await game.frames(20);
    await tab(game, 5);
    await use(game, "checkpoint_save");
    const saved = game.storedData("profile")?.["rewind.v1.manual.slot.2"] as { map: string; age: string };
    assert.deepEqual([saved.map, saved.age], ["UnsupportedInterior", "child"]);
    game.enterMap("KokiriForest", { age: "adult" }).setPlayer({ life: 12, rupees: 19 });
    await game.frames(20);
    const before = game.writes.length;
    await confirmRestore(game, "checkpoint_load");
    assert.match(game.ui.text(), /cannot reach this checkpoint's map at its saved age/);
    assert.equal(game.state().age, "adult");
    assert.equal(game.state().map, "KokiriForest");
    assert.equal(game.writes.length, before);
    assert.equal(game.player()?.life, 12);
    assert.equal(game.player()?.rupees, 19);
    assert.equal(game.ui.find({ focusKey: "restore_before_rewind" }).props?.disabled, true,
      "route refusal occurs before even starting the restore request");
    assert.equal(game.grants.length, 0);
    assert.equal(game.faults.length, 0);
  } },

  "magic-capacity mismatch refuses checkpoint before any position or resource write": { fake: true, run: async (game, assert) => {
    await open(game, 2);
    await tab(game, 5);
    await use(game, "checkpoint_save");
    game.setFlag("PlayerStatus.MPMax", 480).setFlag("PlayerStatus.MP", 35).setPlayer({ life: 12, rupees: 19 });
    await game.frames(20);
    const before = game.writes.length;
    await confirmRestore(game, "checkpoint_load");
    assert.match(game.ui.text(), /Magic capacity changed/);
    assert.equal(game.writes.length, before);
    assert.equal(game.player()?.life, 12);
    assert.equal(game.player()?.rupees, 19);
    assert.equal(game.flag("PlayerStatus.MP"), 35);
    assert.equal(game.flag("PlayerStatus.MPMax"), 480);
    assert.equal(game.grants.length, 0);
    assert.equal(game.faults.length, 0);
  } },
} satisfies Tests;
