# Changelog

## 1.1.1

- Corrected the mod ID owner and author to Duckyrucle for Longshot index submission.
- No gameplay code changes; the existing 1.1.0 verification still describes the code release.

## 1.1.0

- Added 69 confirmed-name item grants with category selection and Cancel-first confirmation.
- Added combat multipliers, one-hit damage, automatic healing, fall protection,
  free shopping, rupee-gain multipliers, refill-all and stop-all controls.
- Added searchable/grouped SDK destinations and 20 named location bookmarks per save slot.
- Added scoped undo, 5/15/30-second resource/position rewind, automatic pre-F4 and
  manual checkpoints, and a return-to-before-rewind recovery point.
- Added permanent-upgrade confirmations and local request cancellation on menu close.
- Checkpoints preserve only public reversible state, never full saves, inventory,
  quest progress or heart-container upgrades.
- New verification uses fake-game tests only; normal saves and item queues stay untouched.

## 1.0.0

- Replaced the Longshot 3.x native binary patch with a Longshot 4.0 API 0.1 script mod.
- Added a rebindable F4 window with mouse and keyboard controls.
- Added wallet, health, magic and owned-ammo refills, session resource switches,
  heart protection, mark/return, age changes and the game's teleport destinations.
- The 20-heart action grants genuine heart pieces instead of changing the
  protected MaxLife flag or writing game memory.
- Uses the launcher's normal installation, enable/disable, permissions and package format.
- Development documentation includes the corrected requirement to isolate both
  profile and user-data directories when testing against a real game.
