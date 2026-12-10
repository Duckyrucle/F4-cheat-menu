# F4 Cheat Menu 1.1.0 for Longshot 4.0

A launcher-managed TypeScript mod using Longshot API 0.1. Press **F4** to open or
close it; use the mouse or arrow keys and Enter. Escape closes it too. The hotkey
is rebindable in the mod's settings. The game compiles the scripts as it loads them.

## Installation

Use **Mods > Add mods > Add a file** in Longshot Launcher and select
`F4CheatMenu-1.1.0.lsmod`. Enable the mod and review its game permissions.
The new storage permission keeps this mod's checkpoints and location bookmarks.
Install one copy of `duckyrucle/f4-cheat-menu`; replace the older version when asked.

The source folder can also be imported using **Add a folder**. No standalone
cheat executable or native game rebuild is required.

## Resources

- Fill the current wallet, refill existing hearts, unlocked magic and owned ammo.
- Refill all resources with one button.
- Keep rupees full, infinite magic, infinite ammo and automatic healing.
- Grow to 20 hearts through the game's own heart-piece grants. This needs explicit
  confirmation, with Cancel selected first. Closing F4 stops future upgrade
  requests; an item Longshot has already accepted may still finish.

Magic refill requires an acquired meter. Ammo respects owned bags and does not
create Bombchus from an empty pouch. The public API caps rupee writes at 999.

## Player and Extras

- Heart protection and one-hit damage for Link's attacks.
- Damage taken: 0.25x, 0.5x, 1x, 2x or 4x.
- Damage dealt: 0.5x, 1x, 2x, 4x, 8x or 16x.
- When the running build exposes the API: no fall damage, free shopping in the
  current map, and rupees gained at 1x, 2x, 5x or 10x. Spending is unchanged.
  Unavailable controls are disabled. Close and reopen a shop to refresh offers.
- Child/adult Link controls.
- Stop all session cheats and reset multipliers with one button.

Boss phases and invulnerability still apply. The SDK labels price, fall and rupee
gain rules as Preview. Runtime capability checks determine whether they can be
enabled. Some native sites and rule-inspection helpers are absent in the fake
host, so tests cover controller behavior and unavailable controls rather than
claiming physics or shop-behavior coverage. This release does
not claim a fresh real-game verification. Switches and multipliers start
off/default on a new mod instance.

## Inventory: 69 grant choices

Five categories contain 24 equipment/tools/arrows/spells, 12 upgrades, all 12 songs,
20 dungeon items and an empty bottle. The names come from the official SDK source.
Choose a category and item, then explicitly confirm the grant. Already-owned unique
items are not duplicated. Small keys and bottles can be requested again; the game's
own capacity rules still apply. Only one inventory request is in flight at a time.

Inventory, songs, key grants and heart-container growth can change saved progress.
**Resource rewind cannot undo those permanent grants.** This limit is displayed in
the confirmation. No grants run simply because the menu opens or a choice changes.

## Travel

The built-in selector searches and groups the SDK's complete destination list,
with Link's age availability shown. It uses real SDK destinations, rather than
invented map names. Some SDK entries alias the same warp, so they are deduplicated.

**My saved locations** adds up to 20 named position bookmarks per save slot. Save
any visited point, choose it later, then travel back. A bookmark for another age
requires switching age first. A map not reachable through the SDK must be entered
normally before using its saved position. Removing a bookmark removes only this
mod's metadata. The original single Mark/Return controls are also retained.

## Rewind and checkpoints

These tools restore only the public API's reversible fields: position, map/age,
health, rupees, magic and this mod's temporary switches/multipliers.

- **Undo:** up to 20 recent reversible cheat actions in this loaded save.
- **5/15/30-second rewind:** recorded while playing, with a bounded two-minute history.
- **Before opening F4:** captured automatically before any menu action is processed.
  Opening F4 again refreshes this point.
- **Manual checkpoint:** stored separately; opening F4 does not overwrite it.
- **Return to before rewind:** a recovery point captured before a restore starts.

Checkpoint and recovery restore controls show a confirmation with Cancel focused
first. Saved points are
validated and scoped to the save slot. Loading another save clears session undo,
history and recovery. A point is refused when heart capacity or magic capacity has
changed, its rupees cannot fit the current wallet, or the SDK cannot reach the
target map at the saved age. An unsaved new game must be
saved once before checkpoint storage is available.

**These are position/resource checkpoints, not full game-save backups.** They do
not restore ammunition, inventory, quests, heart containers or the game's saved files. Already
accepted item grants cannot be cancelled by the mod. For a complete progress rollback,
use an actual backup of the game's saves while the game is closed.

## Other built-in cheats

Longshot's native inventory editor, invincibility, no-clip flight, free camera,
movement speed and clock remain available through **F1 / Insert > Debug > Cheats**.
The More cheats tab explains the handoff. Ordinary mods cannot directly change
another system mod's settings.

## Development and testing

Source: [controller](./src/cheats.ts), [menu](./src/menu.tsx),
[catalog](./src/catalog.ts), [rewind](./src/rewind.ts),
[bookmarks](./src/bookmarks.ts), and [SDK tests](./test/).
Generic API/editor types are in [types](./types/). No extracted game assets,
saves, user settings, credentials or item-grant journals are distributed.

The default `Longshot.exe mod test <folder>` uses the fake game. Version 1.1.0 was
developed with fake-game tests and static/type checks, without launching a real game.

Any future real-game test must isolate **both** `--profile` and the game `--user`
directory. A copied profile alone still shares the normal user folder's item-grant
journal in Longshot 4.0, and test gifts can replay into normal gameplay. Verify the
actual process arguments and user/save paths before giving any items.

```text
Longshot.exe --profile "<isolated-profile>" mod run "<test-mod-folder>" --eval -- --user "<isolated-user-folder>"
```

Do not use an actual game's save or user directory for tests. Regenerate generic
types with `mod types`; use `mod check --types` for the full TypeScript check and
`mod pack` for an installable .lsmod. No network, raw memory or custom-hook
permissions are used. State-changing cheats are host-side in multiplayer.

Official guide: [Longshot mods](https://longshot.magicbean.dev/mods/).
