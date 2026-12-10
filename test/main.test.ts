// Run with the installed builder: Longshot.exe mod test <this mod's folder>.
// UI activations call the running entry's backend, rather than importing another instance into the test realm.
import type { FakeGame, Tests } from "longshot/testing";
import log from "longshot/log";

const TITLE = "F4 Cheat Menu";
const MP = "PlayerStatus.MP";
const MP_MAX = "PlayerStatus.MPMax";

function playing(game: FakeGame, wallet = 99): void {
  game.enterMap("test-field").setPlayer({ life: 5, maxLife: 28, rupees: 7, maxRupees: wallet });
  game.setFlag(MP, 0).setFlag(MP_MAX, 0);
}

async function open(game: FakeGame): Promise<void> {
  await game.frames(2);
  game.input.tapKey("F4");
  await game.waitFor(() => game.ui.window(TITLE)?.open === true, 120);
  await game.waitFor(() => !game.ui.pending && game.ui.query({ focusKey: "rupees" }) !== null, 120);
}

async function use(game: FakeGame, id: string): Promise<void> {
  game.ui.activate(game.ui.find({ focusKey: id }));
  await game.frames(3);
}

export default {
  "visible copied-save verification through the F4 menu": { game: true, timeout: 18000,
    skip: "Manual resource verification needs BOTH an isolated copied profile and an isolated game --user directory, plus an operator to set up depleted resources and press the menu buttons.",
    run: async (game, assert) => {
    // This test deliberately requires visible keyboard navigation: the real-game SDK does not expose FakeUi.
    await game.start();
    const initial = game.player();
    assert.ok(initial, "a copied save is in normal gameplay");
    const wallet = Math.max(0, Math.min(999, initial!.maxRupees ?? 0));
    assert.ok(wallet > 1, "the loaded save has a wallet to test");
    // The official real runner's temporary setup grants cannot commit queued writes in 4.0.0.
    // The verifier depletes these values through dev eval in the already-running mod's own realm instead.
    log.info(`F4_VERIFY fixture_ready wallet=${wallet} life=${initial!.life} maxLife=${initial!.maxLife}`);
    await game.waitFor(() => {
      const p = game.player();
      return p !== null && p.rupees === 1 && p.life === 1;
    }, 6000);
    assert.equal(game.player()?.rupees, 1, "depleted copied wallet is a real precondition");
    assert.equal(game.player()?.life, 1, "depleted copied health is a real precondition");
    log.info("F4_VERIFY rupees_ready");
    await game.waitFor(() => game.player()?.rupees === wallet, 6000);
    assert.equal(game.player()?.maxRupees, initial!.maxRupees, "refill preserves the wallet upgrade");
    log.info("F4_VERIFY hearts_ready");
    await game.waitFor(() => {
      const p = game.player();
      return p !== null && p.life === p.maxLife;
    }, 6000);
    assert.equal(game.player()?.maxLife, initial!.maxLife, "ordinary refill preserves heart capacity");
    log.info("F4_VERIFY twenty_hearts_ready");
    await game.waitFor(() => (game.player()?.maxLife ?? 0) >= 80, 9000);
    await game.waitFor(() => game.player()?.life === 80, 600);
    assert.equal(game.player()?.maxLife, 80);
    assert.equal(game.player()?.life, 80);
    log.info("F4_VERIFY reopen_ready");
    await game.frames(180);
    assert.equal(game.faults.length, 0, "the running mod had no API or callback fault");
    log.info("F4_VERIFY complete");
  } },

  "visible F4 window preview": { game: true, timeout: 9000, run: async (game, assert) => {
    await game.start();
    log.info("F4_PREVIEW ready");
    await game.waitFor(() => game.logs.some(({ text }) => text === "F4_PREVIEW complete"), 6000);
    assert.equal(game.faults.length, 0);
  } },

  "F4 opens, closes and reopens without changing resources": { fake: true, run: async (game, assert) => {
    playing(game);
    await game.frames(2);
    const before = game.writes.length;
    const grants = game.grants.length;
    await open(game);
    assert.ok(game.ui.window(TITLE)?.open, "F4 opens the supported mod window");
    assert.equal(game.writes.length, before, "opening a menu applies no cheat");
    assert.equal(game.grants.length, grants, "opening a menu grants no item");
    game.input.tapKey("F4");
    await game.frames(3);
    assert.ok(!game.ui.window(TITLE)?.open, "the same physical key closes the focused window");
    await open(game);
    assert.ok(game.ui.window(TITLE)?.open, "F4 opens it again after closing");
    assert.equal(game.writes.length, before);
    assert.equal(game.faults.length, 0);
  } },

  "wallet refill follows owned capacity and never exceeds the API's rupee bound": { fake: true, run: async (game, assert) => {
    playing(game);
    await open(game);
    for (const [capacity, expected] of [[99, 99], [200, 200], [500, 500], [1500, 999]]) {
      game.setPlayer({ rupees: 7, maxRupees: capacity });
      await game.frames(2);
      await use(game, "rupees");
      assert.equal(game.player()?.rupees, expected, `wallet capacity ${capacity}`);
      assert.equal(game.player()?.maxRupees, capacity, "the wallet upgrade is unchanged");
    }
    assert.equal(game.grants.length, 0, "a refill does not grant upgrades");
    assert.equal(game.faults.length, 0);
  } },

  "healing fills existing containers without granting more": { fake: true, run: async (game, assert) => {
    playing(game);
    await open(game);
    await use(game, "hearts");
    assert.equal(game.player()?.life, 28);
    assert.equal(game.player()?.maxLife, 28);
    assert.equal(game.grants.length, 0);
    assert.ok(!game.writes.some((write) => write.flag === "PlayerStatus.MaxLife"), "capacity stays with the item API");
    assert.equal(game.faults.length, 0);
  } },

  "locked magic stays locked and its refill is unavailable": { fake: true, run: async (game, assert) => {
    playing(game);
    await open(game);
    assert.equal(game.ui.find({ focusKey: "magic" }).props?.disabled, true);
    assert.equal(game.flag(MP_MAX), 0);
    assert.ok(!game.writes.some((write) => write.flag === MP || write.flag === MP_MAX));
    assert.equal(game.grants.length, 0);
    assert.equal(game.faults.length, 0);
  } },

  "magic refill uses the unlocked meter without upgrading it": { fake: true, run: async (game, assert) => {
    playing(game);
    game.setFlag(MP, 13).setFlag(MP_MAX, 240);
    await open(game);
    await use(game, "magic");
    assert.equal(game.flag(MP), 240);
    assert.equal(game.flag(MP_MAX), 240);
    assert.equal(game.grants.length, 0);
    assert.equal(game.faults.length, 0);
  } },

  "ammo refill respects owned bags and does not unlock Bombchus or duplicate refills": { fake: true, run: async (game, assert) => {
    playing(game);
    game.setHeld("Item_BulletBag_Medium", 1).setHeld("Item_DekuSeed", 3);
    game.setHeld("Item_Quiver_Small", 1).setHeld("Item_Arrow_Normal", 5);
    game.setHeld("Item_BombBag_Large", 1).setHeld("Item_Bomb", 8).setHeld("Item_Bombchu", 0);
    game.setHeld("Item_StickBag_Large", 1).setHeld("Item_DekuStick", 4);
    game.setHeld("Item_NutBag_Small", 1).setHeld("Item_DekuNut", 6);
    await open(game);
    game.ui.activate(game.ui.find({ focusKey: "ammo" }));
    game.ui.activate(game.ui.find({ focusKey: "ammo" }));
    await game.frames(6);
    const grants = game.grants.map(({ item, count }) => [item, count]).sort();
    assert.deepEqual(grants, [
      ["Item_DekuSeed", 37], ["Item_Arrow_Normal", 25], ["Item_Bomb", 32],
      ["Item_DekuStick", 26], ["Item_DekuNut", 14],
    ].sort());
    assert.ok(!game.grants.some(({ item }) => item === "Item_Bombchu"), "an empty unowned Bombchu pouch stays empty");
    const before = game.grants.length;
    await use(game, "ammo");
    assert.equal(game.grants.length, before, "another refill on full bags queues nothing");
    assert.equal(game.faults.length, 0);
  } },

  "ammo refill without a bag grants no items": { fake: true, run: async (game, assert) => {
    playing(game);
    game.setHeld("Item_DekuSeed", 0).setHeld("Item_Arrow_Normal", 0).setHeld("Item_Bomb", 0);
    game.setHeld("Item_Bombchu", 0).setHeld("Item_DekuStick", 0).setHeld("Item_DekuNut", 0);
    await open(game);
    await use(game, "ammo");
    assert.equal(game.grants.length, 0);
    assert.equal(game.faults.length, 0);
  } },

  "20 hearts uses individual real pieces and stops once capacity is reached": { fake: true, run: async (game, assert) => {
    playing(game);
    await open(game);
    await use(game, "20hearts");
    assert.equal(game.grants.length, 0, "capacity changes wait for explicit confirmation");
    await use(game, "confirm_20hearts");
    assert.equal(game.grants.length, 1, "only one piece is in flight at a time");
    assert.equal(game.grants[0].item, "Obj_Heart_Piece");
    assert.equal(game.grants[0].count, 1);
    assert.ok(!game.writes.some(({ flag }) => flag === "PlayerStatus.MaxLife"), "no direct write to protected progress");
    // The fake game does not convert heart-piece pouch contents. Simulate the game's next conversion to the target.
    game.setPlayer({ maxLife: 80 });
    await game.frames(30);
    assert.equal(game.grants.length, 1, "the target capacity stops any further queued pieces");
    assert.equal(game.player()?.life, 80, "the completed target receives a final heal");
    assert.equal(game.faults.length, 0);
  } },

  "continuous rupees refill in play, stop when disabled, and reset on hot reload": { fake: true, run: async (game, assert) => {
    playing(game);
    await open(game);
    await use(game, "keep_rupees");
    game.setPlayer({ rupees: 3 });
    await game.frames(90);
    assert.equal(game.player()?.rupees, 99, "the enabled cheat repairs a later change");
    await use(game, "keep_rupees");
    game.setPlayer({ rupees: 8 });
    await game.frames(90);
    assert.equal(game.player()?.rupees, 8, "turning it off stops later refills");
    await use(game, "keep_rupees");
    await game.hotReload();
    game.setPlayer({ rupees: 9 });
    await game.frames(90);
    assert.equal(game.player()?.rupees, 9, "a fresh instance starts with continuous cheats off");
    assert.equal(game.faults.length, 0);
  } },

  "disabling the mod ends continuous resource callbacks": { fake: true, run: async (game, assert) => {
    playing(game);
    await open(game);
    await use(game, "keep_rupees");
    await game.turnOff();
    game.setPlayer({ rupees: 11 });
    await game.frames(90);
    assert.equal(game.player()?.rupees, 11);
    assert.ok(!game.ui.window(TITLE)?.open, "disabling a mod releases its window");
    await game.turnOn();
    game.setPlayer({ rupees: 12 });
    await game.frames(90);
    assert.equal(game.player()?.rupees, 12, "turning it on starts with toggles off");
    assert.equal(game.faults.length, 0);
  } },

  "heart protection prevents damage only while switched on": { fake: true, run: async (game, assert) => {
    playing(game);
    game.setPlayer({ life: 28 });
    await open(game);
    game.ui.change(game.ui.find({ kind: "Tabs" }), 1);
    await game.frames(3);
    assert.equal(game.damage({ hit: 4 }).life, 24, "ordinary hits work before protection");
    await use(game, "heart_protection");
    assert.equal(game.damage({ hit: 4 }).life, 24, "the active rule prevents heart loss");
    await use(game, "heart_protection");
    assert.equal(game.damage({ hit: 4 }).life, 20, "removing the rule restores ordinary hits");
    assert.equal(game.faults.length, 0);
  } },

  "return to mark refuses to move Link across maps": { fake: true, run: async (game, assert) => {
    playing(game);
    game.setPlayer({ position: { x: 1, y: 2, z: 3 } });
    await open(game);
    game.ui.change(game.ui.find({ kind: "Tabs" }), 2);
    await game.frames(3);
    await use(game, "mark");
    game.enterMap("other-test-field").setPlayer({ position: { x: 9, y: 8, z: 7 } });
    await game.frames(2);
    await use(game, "return");
    await game.frames(20);
    assert.deepEqual(game.player()?.position, { x: 9, y: 8, z: 7 }, "a mark never moves Link across maps");
    assert.match(game.ui.text(), /Mark a position in this map and age first/);
    assert.equal(game.faults.length, 0);
  } },
} satisfies Tests;
