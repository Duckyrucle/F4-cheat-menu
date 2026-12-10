/**
 * Supported grant names, taken from the official Longshot 4.0 source cache
 * (9136ddcb1603869d), not guessed actor names or arbitrary save flags:
 *
 * game/crates/game-core/src/travel.rs:1291 INVENTORY_ITEMS
 * game/crates/game-core/src/travel.rs:1570 native empty-bottle grant behavior
 * game/crates/game-core/src/items.rs:303 DUNGEON_KINDS and dungeon()
 * game/crates/game-core/src/travel.rs:272 five adult-temple destination IDs
 * game/modapi/schema/items.toml items.grant dungeon-name contract
 *
 * This file is data only. Importing the catalog never grants an item.
 * All grants change the save permanently and must be confirmed by the UI.
 */
export interface GrantEntry {
  id: string;
  label: string;
  item: string;
  count: number;
  category: string;
  description?: string;
  /** Unique by default; keys and native empty bottles can be requested again. */
  repeatable?: boolean;
}

export const GRANT_CATEGORIES: readonly string[] = [
  "Equipment", "Upgrades", "Songs", "Dungeons", "Bottles",
];

const equipment: readonly GrantEntry[] = [
  { id: "kokiri_sword", label: "Kokiri Sword", item: "Weapon_Sword_Kokiri", count: 1, category: "Equipment" },
  { id: "master_sword", label: "Master Sword", item: "Weapon_Sword_Master", count: 1, category: "Equipment" },
  { id: "biggoron_sword", label: "Biggoron's Sword", item: "Weapon_Sword_Biggoron", count: 1, category: "Equipment", description: "The permanent two-handed sword, not the breakable Giant's Knife." },
  { id: "deku_shield", label: "Deku Shield", item: "Weapon_Shield_Deku", count: 1, category: "Equipment" },
  { id: "hylian_shield", label: "Hylian Shield", item: "Weapon_Shield_Hylian", count: 1, category: "Equipment" },
  { id: "mirror_shield", label: "Mirror Shield", item: "Weapon_Shield_Mirror", count: 1, category: "Equipment" },
  { id: "goron_tunic", label: "Goron Tunic", item: "Armor_Adult_Goron", count: 1, category: "Equipment" },
  { id: "zora_tunic", label: "Zora Tunic", item: "Armor_Adult_Zora", count: 1, category: "Equipment" },
  { id: "iron_boots", label: "Iron Boots", item: "Armor_Adult_HeavyBoot", count: 1, category: "Equipment" },
  { id: "hover_boots", label: "Hover Boots", item: "Armor_Adult_HoverBoot", count: 1, category: "Equipment" },
  { id: "fairy_slingshot", label: "Fairy Slingshot", item: "Weapon_Range_SlingShot", count: 1, category: "Equipment" },
  { id: "fairy_bow", label: "Fairy Bow", item: "Weapon_Range_Bow", count: 1, category: "Equipment" },
  { id: "hookshot", label: "Hookshot", item: "Item_Hookshot", count: 1, category: "Equipment" },
  { id: "longshot", label: "Longshot", item: "Item_Longshot", count: 1, category: "Equipment" },
  { id: "boomerang", label: "Boomerang", item: "Item_Boomerang", count: 1, category: "Equipment" },
  { id: "lens_of_truth", label: "Lens of Truth", item: "Item_GlassTruth", count: 1, category: "Equipment" },
  { id: "megaton_hammer", label: "Megaton Hammer", item: "Item_Hammer", count: 1, category: "Equipment" },
  { id: "ocarina_of_time", label: "Ocarina of Time", item: "Item_Ocarina_Time", count: 1, category: "Equipment" },
  { id: "fire_arrows", label: "Fire Arrows", item: "Item_Arrow_Fire", count: 1, category: "Equipment" },
  { id: "ice_arrows", label: "Ice Arrows", item: "Item_Arrow_Ice", count: 1, category: "Equipment" },
  { id: "light_arrows", label: "Light Arrows", item: "Item_Arrow_Light", count: 1, category: "Equipment" },
  { id: "dins_fire", label: "Din's Fire", item: "Item_DinFire", count: 1, category: "Equipment" },
  { id: "farores_wind", label: "Farore's Wind", item: "Item_FaroreWind", count: 1, category: "Equipment" },
  { id: "nayrus_love", label: "Nayru's Love", item: "Item_NayruLove", count: 1, category: "Equipment" },
];

const upgrades: readonly GrantEntry[] = [
  { id: "goron_bracelet", label: "Goron's Bracelet", item: "Item_Gauntlet_Goron", count: 1, category: "Upgrades" },
  { id: "silver_gauntlets", label: "Silver Gauntlets", item: "Armor_Adult_Gauntlet_Silver", count: 1, category: "Upgrades" },
  { id: "golden_gauntlets", label: "Golden Gauntlets", item: "Armor_Adult_Gauntlet_Gold", count: 1, category: "Upgrades" },
  { id: "silver_scale", label: "Silver Scale", item: "Item_Scale_Silver", count: 1, category: "Upgrades" },
  { id: "golden_scale", label: "Golden Scale", item: "Item_Scale_Gold", count: 1, category: "Upgrades" },
  { id: "adult_wallet", label: "Adult's Wallet", item: "Item_Wallet_Medium", count: 1, category: "Upgrades" },
  { id: "giant_wallet", label: "Giant's Wallet", item: "Item_Wallet_Large", count: 1, category: "Upgrades" },
  { id: "largest_bomb_bag", label: "Largest Bomb Bag", item: "Item_BombBag_Large", count: 1, category: "Upgrades" },
  { id: "largest_quiver", label: "Largest Quiver", item: "Item_Quiver_Large", count: 1, category: "Upgrades" },
  { id: "largest_bullet_bag", label: "Largest Deku Seed Bag", item: "Item_BulletBag_Large", count: 1, category: "Upgrades" },
  { id: "double_magic", label: "Double magic meter", item: "Item_FairyBless_MPDouble", count: 1, category: "Upgrades" },
  { id: "double_defense", label: "Double defense", item: "Item_FairyBless_DefenseDouble", count: 1, category: "Upgrades", description: "Permanently grants the game's defense upgrade." },
];

const songs: readonly GrantEntry[] = [
  { id: "zeldas_lullaby", label: "Zelda's Lullaby", item: "Item_Melody_ZeldaLullaby", count: 1, category: "Songs" },
  { id: "eponas_song", label: "Epona's Song", item: "Item_Melody_EponaSong", count: 1, category: "Songs" },
  { id: "sarias_song", label: "Saria's Song", item: "Item_Melody_SariaSong", count: 1, category: "Songs" },
  { id: "suns_song", label: "Sun's Song", item: "Item_Melody_SunSong", count: 1, category: "Songs" },
  { id: "song_of_time", label: "Song of Time", item: "Item_Melody_TimeSong", count: 1, category: "Songs" },
  { id: "song_of_storms", label: "Song of Storms", item: "Item_Melody_StormSong", count: 1, category: "Songs" },
  { id: "minuet_of_forest", label: "Minuet of Forest", item: "Item_Melody_ForestMinuet", count: 1, category: "Songs" },
  { id: "bolero_of_fire", label: "Bolero of Fire", item: "Item_Melody_FireBolero", count: 1, category: "Songs" },
  { id: "serenade_of_water", label: "Serenade of Water", item: "Item_Melody_WaterSerenade", count: 1, category: "Songs" },
  { id: "nocturne_of_shadow", label: "Nocturne of Shadow", item: "Item_Melody_ShadowNocturne", count: 1, category: "Songs" },
  { id: "requiem_of_spirit", label: "Requiem of Spirit", item: "Item_Melody_SpiritRequiem", count: 1, category: "Songs" },
  { id: "prelude_of_light", label: "Prelude of Light", item: "Item_Melody_LightPrelude", count: 1, category: "Songs" },
];

// The public SDK derives each dungeon item's flag from this documented name.
// It refuses an item when that flag does not exist in the current game.
const temples = [
  ["forest", "Forest Temple", "ForestTemple"],
  ["fire", "Fire Temple", "FireTemple"],
  ["water", "Water Temple", "WaterTemple"],
  ["shadow", "Shadow Temple", "ShadowTemple"],
  ["spirit", "Spirit Temple", "SpiritTemple"],
] as const;

const dungeons: readonly GrantEntry[] = temples.flatMap(([id, label, dungeon]) => [
  { id: `${id}_map`, label: `${label}: map`, item: `Item_Dungeon_Map_${dungeon}`, count: 1, category: "Dungeons" },
  { id: `${id}_compass`, label: `${label}: compass`, item: `Item_Dungeon_Compass_${dungeon}`, count: 1, category: "Dungeons" },
  { id: `${id}_boss_key`, label: `${label}: boss key`, item: `Item_Dungeon_BossKey_${dungeon}`, count: 1, category: "Dungeons" },
  { id: `${id}_small_key`, label: `${label}: one small key`, item: `Item_Dungeon_SmallKey_${dungeon}`, count: 1, category: "Dungeons", repeatable: true, description: "Adds one small key for this dungeon. This can be requested again." },
]);

export const GRANTS: readonly GrantEntry[] = [
  ...equipment,
  ...upgrades,
  ...songs,
  ...dungeons,
  { id: "empty_bottle", label: "Empty bottle", item: "Item_Bottle", count: 1, category: "Bottles", repeatable: true, description: "Asks the game to add one empty bottle if a bottle slot is available. Does not replace existing contents." },
];
