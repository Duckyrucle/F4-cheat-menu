// Written by Longshot.exe mod types (and mod check --types) from its manifest's "requires" and "settings": do
// not edit; it is written again each time. The features the mod cannot run without (API 0.1): the types drop
// their null. Its settings: each id with its value's type.
export {};
declare module "longshot" {
  interface RequiredFeatures {
    "player.state.life": true;
    "player.state.maxLife": true;
    "player.state.maxRupees": true;
    "player.state.position": true;
    "player.state.rupees": true;
  }
  interface ModSettings {
    "open": import("longshot").KeybindValue;
  }
}
