import { Box, Text, Window, mount, notify, share, styles, useEffect, useState } from "longshot/ui";
import type { Mounted, UiNode } from "longshot/ui";
import { Button, Checkbox, Choice, Column, Grid, Note, Page, PageBody, Section, Tabs, TextInput } from "longshot/ui/kit";
import { action } from "longshot/input";
import { every } from "longshot/time";
import { destinations } from "longshot/world";
import { cancelPending, execute, getView, setDamageDealt, setDamageTaken, setRupeeGain, setToggle } from "./cheats.ts";
import { GRANTS, GRANT_CATEGORIES } from "./catalog.ts";

type View = ReturnType<typeof getView>;

const s = styles({
  page: { flexDirection: "column", gap: 12, size: { width: "100%", height: "100%" }, background: "#1c1b19" },
  header: { flexDirection: "column", gap: 6, flexShrink: 0,
    padding: { left: 24, right: 24, top: 16, bottom: 8 } },
  title: { fontSize: 25, fontWeight: 700 },
  subtitle: { fontSize: 16, color: "$muted" },
  tabs: { flexGrow: 1, minSize: { height: 0 } },
  body: { padding: { left: 24, right: 24, top: 12, bottom: 20 } },
  summary: { display: "grid", gridTemplateColumns: ["1fr", "1fr", "1fr"], gap: 12, flexShrink: 0 },
  stat: { flexDirection: "column", gap: 6, padding: 16, minSize: { width: 240, height: 100 },
    background: "#2b2823", border: 1, borderColor: "#524a3c", borderRadius: 8 },
  statLabel: { fontSize: 18, color: "$muted", textWrapMode: "noWrap" },
  statValue: { fontSize: 26, fontWeight: 700, color: "$inkBright", textWrapMode: "noWrap", fontVariantNumeric: "tabular" },
  button: { minSize: { height: 46 } },
  confirmation: { flexDirection: "column", gap: 18, padding: 24,
    background: "#2b2823", border: 1, borderColor: "#9b7a35", borderRadius: 8 },
  detail: { flexDirection: "column", gap: 8, padding: 18,
    background: "#2b2823", border: 1, borderColor: "#524a3c", borderRadius: 8 },
  footer: { flexDirection: "column", gap: 4, flexShrink: 0,
    padding: { left: 24, right: 24, top: 8, bottom: 12 } },
});

const PAGES = ["Resources", "Player", "Travel", "Inventory", "Extras", "Rewind", "More cheats"];
const TAKEN = [0.25, 0.5, 1, 2, 4];
const DEALT = [0.5, 1, 2, 4, 8, 16];
const GAINS = [1, 2, 5, 10];

interface Confirmation {
  kind: "hearts" | "grant" | "restore";
  action: string;
  label: string;
  detail: string;
}

function hearts(value: number | null): string {
  return value === null ? "—" : String(value / 4);
}

function amount(value: number | null): string {
  return value === null ? "—" : String(value);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface Controls {
  view: View;
  run: (id: string) => void;
  toggle: (id: string, on: boolean) => void;
  confirm: (request: Confirmation) => void;
}

function Stat({ label, value }: { label: string; value: string }): UiNode {
  return <Box style={s.stat}>
    <Text style={s.statLabel} maxLines={1}>{label}</Text>
    <Text style={s.statValue} maxLines={1}>{value}</Text>
  </Box>;
}

function ResourcePage({ view, run, toggle, confirm }: Controls): UiNode {
  const unlockedMagic = view.maxMagic !== null && view.maxMagic > 0;
  const continuous = [
    { id: "keep_rupees", label: "Keep rupees full", help: "Keep your current wallet full while playing." },
    { id: "infinite_magic", label: "Infinite magic", help: "Keep your unlocked magic meter full." },
    { id: "infinite_ammo", label: "Infinite ammo", help: "Keep owned consumables filled to their current capacities." },
  ];
  return (
    <PageBody page="f4-resources" style={s.body}>
      <Column gap={16}>
        <Box style={s.summary}>
          <Stat label="Rupees" value={`${amount(view.rupees)} / ${amount(view.maxRupees)}`} />
          <Stat label="Hearts" value={`${hearts(view.life)} / ${hearts(view.maxLife)}`} />
          <Stat label="Magic" value={unlockedMagic ? `${amount(view.magic)} / ${amount(view.maxMagic)}` : "Not unlocked"} />
        </Box>
        {!view.ready ? <Note>Load a save and return to normal gameplay to use these cheats.</Note> : null}
        <Section title="Refill" collapsible={false} gap={10}>
          <Grid columns={["1fr", "1fr"]} gap={10}>
            <Button style={s.button} label="Max rupees" focusKey="rupees" autoFocus
              help="Fill your current wallet without changing its upgrade."
              disabled={!view.ready} onPress={() => run("rupees")}>Max rupees</Button>
            <Button style={s.button} label="Refill hearts" focusKey="hearts"
              help="Refill all the heart containers you currently have."
              disabled={!view.ready} onPress={() => run("hearts")}>Refill hearts</Button>
            <Button style={s.button} label="Refill magic" focusKey="magic"
              help="Refill your current magic meter. Unlock magic in the game first."
              disabled={!view.ready || !unlockedMagic} onPress={() => run("magic")}>Refill magic</Button>
            <Button style={s.button} label="Refill ammo" focusKey="ammo"
              help="Refill owned consumables to their current capacities."
              disabled={!view.ready} onPress={() => run("ammo")}>Refill ammo</Button>
          </Grid>
          <Button label="Refill everything" focusKey="refill_all" style={s.button}
            help="Fill existing hearts, wallet, unlocked magic and owned ammunition. Does not add heart containers or equipment."
            disabled={!view.ready} onPress={() => run("refill_all")}>Refill everything</Button>
        </Section>
        <Section title="Heart containers" collapsible={false}>
          <Button label="20 hearts" focusKey="20hearts" style={s.button}
            help="Give enough Pieces of Heart to reach 20 heart containers. Save in the game to keep the extra hearts."
            disabled={!view.ready || (view.maxLife !== null && view.maxLife >= 80)}
            onPress={() => confirm({ kind: "hearts", action: "20hearts", label: "20 heart containers",
              detail: "Grant real Pieces of Heart until your capacity reaches 20 hearts, then heal Link. This changes your save's progress; it is not a temporary switch." })}>20 hearts</Button>
          <Button label="Cancel pending actions" focusKey="cancel_pending" style={s.button}
            help="Stop this mod's pending actions and further 20-heart requests. Items already accepted by Longshot cannot be recalled."
            disabled={!view.pending} onPress={() => run("cancel_pending")}>Cancel pending actions</Button>
        </Section>
        <Section title="Continuous cheats" collapsible={false} gap={8}>
          {continuous.map(({ id, label, help }) => {
            const on = view.toggles[id] === true;
            return <Checkbox key={id} label={label} help={help} focusKey={id} value={on}
              disabled={!on && (!view.ready || (id === "infinite_magic" && !unlockedMagic))}
              onChange={(enabled) => toggle(id, enabled)} />;
          })}
          <Note tone="muted" small>Continuous cheats start off each time Longshot starts.</Note>
        </Section>
      </Column>
    </PageBody>
  );
}

function PlayerPage({ view, run, toggle, taken, dealt }: Controls & {
  taken: (scale: number) => void;
  dealt: (scale: number) => void;
}): UiNode {
  return (
    <PageBody page="f4-player" style={s.body}>
      <Column gap={16}>
        <Section title="Protection" collapsible={false} gap={8}>
          <Switch view={view} toggle={toggle} id="heart_protection" label="Heart protection"
            help="Prevent damage to Link's hearts. Hits can still knock him back." />
          <Switch view={view} toggle={toggle} id="auto_heal" label="Auto-heal"
            help="Keep your current heart containers filled during gameplay." />
          <Switch view={view} toggle={toggle} id="no_fall_damage" label="No fall damage"
            available={view.supported.fallProtection}
            help="Set fall damage to zero. This does not prevent void falls or scripted resets." />
          {!view.supported.fallProtection ? <Note tone="muted" small>This Longshot build does not expose fall protection.</Note> : null}
        </Section>
        <Section title="Combat" collapsible={false} gap={8}>
          <Switch view={view} toggle={toggle} id="one_hit_kills" label="One-hit kills"
            help="Apply the supported high-damage rule to Link's attacks. Scripted and invulnerable enemies can still refuse damage." />
          <Choice label="Damage taken" focusKey="damage_taken" options={TAKEN.map((n) => `${n}x`)}
            help="Scale incoming damage. Heart protection overrides this while enabled. 1x is normal."
            value={Math.max(0, TAKEN.indexOf(view.damageTaken))} onChange={(index) => taken(TAKEN[index]!)}
            disabled={!view.ready} />
          <Choice label="Damage dealt" focusKey="damage_dealt" options={DEALT.map((n) => `${n}x`)}
            help="Scale Link's attack damage. One-hit kills overrides this while enabled. 1x is normal."
            value={Math.max(0, DEALT.indexOf(view.damageDealt))} onChange={(index) => dealt(DEALT[index]!)}
            disabled={!view.ready} />
        </Section>
        <Section title="Link's age" collapsible={false} gap={10}>
          <Note>Changing age reloads the area for child or adult Link.</Note>
          <Grid columns={["1fr", "1fr"]} gap={10}>
            <Button label="Child Link" focusKey="age_child" style={s.button}
              disabled={!view.ready} onPress={() => run("age_child")}>Child Link</Button>
            <Button label="Adult Link" focusKey="age_adult" style={s.button}
              disabled={!view.ready} onPress={() => run("age_adult")}>Adult Link</Button>
          </Grid>
        </Section>
        <Note tone="muted">For invincibility without knockback, no-clip flight, or movement speed, use Longshot's built-in Cheats page.</Note>
      </Column>
    </PageBody>
  );
}

function Switch({ view, toggle, id, label, help, available = true }: Pick<Controls, "view" | "toggle"> & {
  id: string; label: string; help: string; available?: boolean;
}): UiNode {
  const on = view.toggles[id] === true;
  return <Checkbox label={label} focusKey={id} value={on} help={help}
    disabled={!available || (!view.ready && !on)} onChange={(enabled) => toggle(id, enabled)} />;
}

function mapLabel(map: string): string {
  return map.replace(/_(?:Child|Adult)$/i, "").replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2");
}

function mapGroup(map: string): string {
  if (/temple|dungeon|cavern|deku.?tree|jabu|ganon|trial|boss/i.test(map)) return "Dungeons and temples";
  if (/village|market|town|house|shop|ranch|laboratory|fishing|stable/i.test(map)) return "Towns and interiors";
  if (/forest|field|lake|mountain|river|fountain|valley|grave|wasteland|colossus|woods|meadow|crater|fortress|ground|trail/i.test(map)) return "Overworld and landmarks";
  return "Other locations";
}

function TravelPage({ view, run }: Controls): UiNode {
  const [places] = useState(() => {
    const seen = new Set<string>();
    return destinations().flatMap((place) => {
      const map = place.child ?? place.adult;
      const key = `${place.child ?? ""}|${place.adult ?? ""}`;
      if (!map || seen.has(key)) return [];
      seen.add(key);
      return [{ ...place, map, label: mapLabel(map), group: mapGroup(map) }];
    });
  });
  const [query, search] = useState("");
  const [group, selectGroup] = useState(0);
  const [selected, select] = useState(0);
  const [bookmarkName, nameBookmark] = useState("");
  const [bookmark, selectBookmark] = useState(0);
  const bookmarks = view.bookmarks;
  const bookmarkIndex = Math.min(bookmark, Math.max(0, bookmarks.length - 1));
  const saved = bookmarks[bookmarkIndex];
  const groups = ["All locations", ...Array.from(new Set(places.map((place) => place.group))).sort()];
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = places.filter((place) => {
    const name = `${place.label} ${place.child ?? ""} ${place.adult ?? ""}`.toLowerCase();
    return (group === 0 || place.group === groups[group]) && words.every((word) => name.includes(word));
  });
  const chosen = shown[selected];
  return (
    <PageBody page="f4-travel" style={s.body}>
      <Column gap={16}>
        <Section title="Saved position" collapsible={false} gap={10}>
          <Grid columns={["1fr", "1fr"]} gap={10}>
            <Button label="Mark position" focusKey="mark" style={s.button}
              help="Remember where Link stands in this area."
              disabled={!view.ready} onPress={() => run("mark")}>Mark position</Button>
            <Button label="Return to mark" focusKey="return" style={s.button}
              help="Return to the marked position in the same area."
              disabled={!view.ready} onPress={() => run("return")}>Return to mark</Button>
          </Grid>
        </Section>
        <Section title="My saved locations" collapsible={false} gap={10}>
          <TextInput label="Location name" focusKey="bookmark_name" value={bookmarkName} maxLength={40}
            placeholder="Name this spot..." onChange={nameBookmark}
            help="Save Link's current position as one of up to 20 named locations for this save." />
          <Button label="Save current location" focusKey="bookmark_save" style={s.button}
            disabled={!view.ready || !bookmarkName.trim() || bookmarks.length >= 20}
            onPress={() => run(`bookmark_save_${bookmarkName.trim()}`)}>Save current location</Button>
          <Choice label="Saved location" focusKey="bookmark_selected"
            options={bookmarks.length ? bookmarks.map((entry) => entry.label) : ["No saved locations yet"]}
            value={bookmarkIndex} onChange={selectBookmark} disabled={bookmarks.length === 0} />
          {saved ? <Box style={s.detail}>
            <Text style={s.statLabel}>{saved.label}</Text>
            <Note>{mapLabel(saved.map)} - {saved.age} Link</Note>
          </Box> : null}
          <Grid columns={["1fr", "1fr"]} gap={10}>
            <Button label="Go to saved location" focusKey="bookmark_go" style={s.button}
              disabled={!view.ready || !saved} onPress={() => { if (saved) run(`bookmark_go_${saved.id}`); }}>
              Go to saved location
            </Button>
            <Button label="Remove saved location" focusKey="bookmark_remove" style={s.button}
              help="Delete this named location, not any game progress or inventory."
              disabled={!view.ready || !saved} onPress={() => { if (saved) run(`bookmark_remove_${saved.id}`); }}>
              Remove saved location
            </Button>
          </Grid>
          <Note tone="muted">{bookmarks.length} / 20 saved locations. Return with the same age of Link. Some interiors can only be revisited while you are already in that area.</Note>
        </Section>
        <Section title="Explore Hyrule" collapsible={false} gap={10}>
          <TextInput label="Search locations" focusKey="destination_search" value={query} maxLength={80}
            placeholder="Search by place name..." help="Search the destination names supplied by this Longshot build."
            onChange={(text) => { search(text); select(0); }} />
          <Choice label="Region or type" focusKey="destination_group" options={groups} value={group}
            onChange={(index) => { selectGroup(index); select(0); }} disabled={places.length === 0} />
          <Choice label="Destination" focusKey="destination" options={shown.length ? shown.map((place) => place.label) : ["No matching destinations"]}
            value={selected} onChange={select} disabled={!view.ready || shown.length === 0} />
          {chosen ? <Box style={s.detail}>
            <Text style={s.statLabel}>{chosen.group}</Text>
            <Text style={s.statValue}>{chosen.label}</Text>
            <Note>{chosen.child && chosen.adult ? "Available as child and adult Link." : chosen.child ? "Available as child Link only." : "Available as adult Link only."}</Note>
          </Box> : null}
          <Button label="Travel to destination" focusKey="travel" style={s.button}
            disabled={!view.ready || !chosen}
            onPress={() => { if (chosen) run(`travel_${chosen.map}`); }}>
            Travel to destination
          </Button>
          <Note tone="muted">{shown.length} of {places.length} destinations. Travel uses Link's current age and the area's standard entrance. Places for another age require changing Link's age first.</Note>
        </Section>
      </Column>
    </PageBody>
  );
}

function InventoryPage({ view, confirm }: Controls): UiNode {
  const [category, selectCategory] = useState(0);
  const [selected, selectItem] = useState(0);
  const rows = GRANTS.filter((entry) => entry.category === GRANT_CATEGORIES[category]);
  const chosen = rows[selected];
  return (
    <PageBody page="f4-inventory" style={s.body}>
      <Column gap={16}>
        <Note>Give Link equipment, upgrades, songs and other inventory items. Every grant asks for confirmation first.</Note>
        <Section title="Choose an item" collapsible={false} gap={12}>
          <Choice label="Category" focusKey="category" options={GRANT_CATEGORIES} value={category}
            onChange={(index) => { selectCategory(index); selectItem(0); }} disabled={GRANT_CATEGORIES.length === 0} />
          <Choice label="Item" focusKey="grant_item" options={rows.length ? rows.map((entry) => entry.label) : ["No items available"]}
            value={selected} onChange={selectItem} disabled={rows.length === 0} />
          {chosen ? <Note>{chosen.description ?? `Give ${chosen.count} ${chosen.label}.`}</Note> : null}
          <Button label="Grant selected item" focusKey="grant_selected" style={s.button}
            help="Review and confirm this permanent inventory change. Nothing is given by choosing an item."
            disabled={!view.ready || view.grantsBusy || !chosen}
            onPress={() => { if (chosen) confirm({ kind: "grant", action: `grant_${chosen.id}`,
              label: chosen.label, detail: chosen.description ?? `Give ${chosen.count} ${chosen.label}.` }); }}>
            Grant selected item
          </Button>
        </Section>
        {view.grantsBusy ? <Note>An item grant is already being delivered by Longshot. Wait before requesting another.</Note> : null}
        <Note tone="danger">Inventory grants can change saved progress. Longshot can finish delivering an accepted item after this window closes; closing the mod is not an undo.</Note>
        <Note tone="muted">These are individual grants, not a progression-safe complete-save editor. Some items have age, bag or quest prerequisites.</Note>
      </Column>
    </PageBody>
  );
}

function ExtrasPage({ view, run, toggle, gain }: Controls & { gain: (scale: number) => void }): UiNode {
  return (
    <PageBody page="f4-extras" style={s.body}>
      <Column gap={16}>
        <Section title="Shops and rupee rewards" collapsible={false} gap={10}>
          <Switch view={view} toggle={toggle} id="free_shopping" label="Free shopping"
            available={view.supported.freeShopping}
            help="Set supported shop prices to zero. Item prerequisites and stock limits still apply." />
          {!view.supported.freeShopping ? <Note tone="muted" small>This Longshot build does not expose free shopping.</Note> : null}
          <Choice label="Rupee reward multiplier" focusKey="rupee_gain" options={GAINS.map((n) => `${n}x`)}
            value={Math.max(0, GAINS.indexOf(view.rupeeGain))} onChange={(index) => gain(GAINS[index]!)}
            help="Multiply rupees earned through the supported reward rule. Your wallet's capacity still applies. 1x is normal."
            disabled={!view.ready || !view.supported.rupeeGain} />
          {!view.supported.rupeeGain ? <Note tone="muted" small>This Longshot build does not expose rupee reward rules.</Note> : null}
        </Section>
        <Section title="Session controls" collapsible={false} gap={10}>
          <Button label="Stop all session cheats" focusKey="stop_all" style={s.button}
            help="Disable this mod's continuous cheats and rules, reset multipliers to 1x and cancel its locally pending actions."
            onPress={() => run("stop_all")}>Stop all session cheats</Button>
          <Note>These switches and multipliers reset when the mod reloads or Longshot restarts. Closing the F4 window leaves session switches on.</Note>
          <Note tone="muted">Stop all does not remove items, reverse saved changes, or recall grants that Longshot has already accepted. It does not change the built-in Cheats page's settings.</Note>
        </Section>
      </Column>
    </PageBody>
  );
}

function RewindPage({ view, run, confirm }: Controls): UiNode {
  const busy = !view.ready || view.rewindBusy;
  return (
    <PageBody page="f4-rewind" style={s.body}>
      <Column gap={16}>
        <Note>Rewind Link's position, health, rupees, magic and this mod's temporary cheat modes. Ammunition counts, inventory and quest progress are not restored. Restored session cheats may resume refills. This is not a full save backup.</Note>
        <Section title="Before opening F4" collapsible={false} gap={10}>
          <Box style={s.detail}>
            <Text style={s.statLabel}>Automatic checkpoint</Text>
            <Note>{view.openCheckpointLabel ?? "Open F4 during normal gameplay to capture an automatic checkpoint."}</Note>
          </Box>
          <Button label="Restore before F4 opened" focusKey="open_checkpoint_restore" style={s.button}
            disabled={busy || view.openCheckpointLabel === null}
            onPress={() => confirm({ kind: "restore", action: "open_checkpoint_restore", label: "Before F4 opened",
              detail: "Restore the position, resources and temporary cheat modes captured when you last opened this F4 menu. This does not undo inventory or saved progression." })}>
            Restore before F4 opened
          </Button>
        </Section>
        <Section title="Undo and recent history" collapsible={false} gap={10}>
          <Note>{view.undoCount} undo points; {Math.floor(view.historySeconds)} seconds of recent history available.</Note>
          <Button label="Undo last change" focusKey="undo" style={s.button}
            disabled={busy || view.undoCount <= 0} onPress={() => run("undo")}>Undo last change</Button>
          <Grid columns={["1fr", "1fr", "1fr"]} gap={10}>
            {[5, 15, 30].map((seconds) => <Button key={seconds} label={`Rewind ${seconds} seconds`}
              focusKey={`rewind_${seconds}`} style={s.button}
              disabled={busy || view.historySeconds < seconds} onPress={() => run(`rewind_${seconds}`)}>
              {seconds} seconds back
            </Button>)}
          </Grid>
        </Section>
        <Section title="Manual checkpoint" collapsible={false} gap={10}>
          <Note>{view.checkpointLabel ?? "No manual checkpoint saved for this save slot."}</Note>
          <Grid columns={["1fr", "1fr"]} gap={10}>
            <Button label="Save checkpoint" focusKey="checkpoint_save" style={s.button}
              disabled={busy} onPress={() => run("checkpoint_save")}>Save checkpoint</Button>
            <Button label="Restore checkpoint" focusKey="checkpoint_load" style={s.button}
              disabled={busy || view.checkpointLabel === null}
              onPress={() => confirm({ kind: "restore", action: "checkpoint_load", label: "Manual checkpoint",
                detail: "Restore your manually saved position, resources and temporary cheat modes. This does not undo inventory or saved progression." })}>
              Restore checkpoint
            </Button>
          </Grid>
        </Section>
        <Section title="Return after a rewind" collapsible={false} gap={10}>
          <Note>{view.recoveryLabel ?? "A recovery point is captured before you restore or rewind."}</Note>
          <Button label="Return to before rewind" focusKey="restore_before_rewind" style={s.button}
            help="Return the supported position, resources and temporary modes to their state just before the last rewind or restore. Does not reverse inventory or quest changes."
            disabled={busy || view.recoveryLabel === null}
            onPress={() => confirm({ kind: "restore", action: "restore_before_rewind", label: "Before the last rewind",
              detail: "Return to the recovery point captured immediately before your last rewind or restore. Only supported position, resources and temporary cheat modes are restored." })}>
            Return to before rewind
          </Button>
        </Section>
        <Note tone="danger">Rewind cannot remove granted items, reverse quests, reduce heart-container upgrades or recall Longshot's accepted item grants. It does not reload a previous save.</Note>
        <Note tone="muted">Manual and pre-F4 checkpoints are stored for this save slot. History and before-rewind recovery last for this loaded session. These points do not back up game progress.</Note>
      </Column>
    </PageBody>
  );
}

function ConfirmationPage({ view, request, cancel, apply }: {
  view: View; request: Confirmation; cancel: () => void; apply: () => void;
}): UiNode {
  const hearts = request.kind === "hearts";
  const restore = request.kind === "restore";
  return (
    <PageBody page={`f4-confirm-${request.kind}`} style={s.body}>
      <Column gap={16}>
        <Box style={s.confirmation}>
          <Text style={s.title}>{restore ? "Restore checkpoint?" : "Confirm permanent change"}</Text>
          <Text style={s.statValue}>{request.label}</Text>
          <Note>{request.detail}</Note>
          <Note tone="danger">{restore ? "This moves Link and restores captured resources and temporary cheat modes. Inventory, heart-container upgrades and quest progress are not restored." : "This is a real item grant, not a temporary cheat. It can change saved progress. Accepted grants cannot be recalled by this mod."}</Note>
          <Note>{restore ? "Choose Cancel to keep playing without restoring." : "Choose Cancel to leave your inventory unchanged."}</Note>
          <Grid columns={["1fr", "1fr"]} gap={12}>
            <Button label="Cancel" focusKey={restore ? "cancel_restore" : hearts ? "cancel_20hearts" : "cancel_grant"} autoFocus
              style={s.button} onPress={cancel}>Cancel</Button>
            <Button label={restore ? "Confirm restore" : hearts ? "Confirm 20 hearts" : "Confirm item grant"}
              focusKey={restore ? "confirm_restore" : hearts ? "confirm_20hearts" : "confirm_grant"} style={s.button}
              disabled={!view.ready || (restore ? view.rewindBusy : view.grantsBusy)} onPress={apply}>
              {restore ? "Confirm restore" : hearts ? "Confirm 20 hearts" : "Confirm item grant"}
            </Button>
          </Grid>
        </Box>
      </Column>
    </PageBody>
  );
}

function BuiltinPage(): UiNode {
  const native = () => {
    closeWindow();
    notify("Press Insert or F1, then open Debug > Cheats.", { key: "built-in-cheats", seconds: 6 });
  };
  return (
    <PageBody page="f4-built-in" style={s.body}>
      <Column gap={16}>
        <Note>Longshot’s built-in Cheats page has the rest of your game tools.</Note>
        <Section title="Player" collapsible={false}>
          <Note>Heart protection, invincibility, movement speed, and switching between child and adult Link.</Note>
        </Section>
        <Section title="Movement and world" collapsible={false}>
          <Note>No-clip flight, double-tap to fly, free camera, mark and return to a position, time of day, and teleport destinations.</Note>
        </Section>
        <Section title="Inventory" collapsible={false}>
          <Note>Equipment, weapons, consumables, wallet and bag upgrades, songs, masks, and quest items.</Note>
        </Section>
        <Button label="Close and use built-in cheats" focusKey="built-in" onPress={native} style={s.button}>
          Close and use built-in cheats
        </Button>
        <Note tone="muted">Press Insert or F1, then open Debug &gt; Cheats. Longshot keeps its own cheat switches and autosave controls there.</Note>
      </Column>
    </PageBody>
  );
}

function CheatWindow(): UiNode {
  const [view, update] = useState<View>(() => getView());
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  useEffect(() => {
    const timer = every(0.2, () => {
      try {
        update((previous) => share(previous, getView()));
      } catch (problem) {
        setError(message(problem));
      }
    });
    return () => timer.off();
  }, []);
  const change = (fn: () => void): void => {
    try {
      setError(null);
      fn();
      update(getView());
    } catch (problem) {
      setError(message(problem));
    }
  };
  const run = (id: string) => change(() => execute(id));
  const toggle = (id: string, on: boolean) => change(() => setToggle(id, on));
  const controls: Controls = { view, run, toggle, confirm: setConfirmation };
  const confirm = (): void => {
    if (!confirmation || !view.ready || (confirmation.kind === "restore" ? view.rewindBusy : view.grantsBusy)) return;
    const requested = confirmation.action;
    setConfirmation(null);
    run(requested);
  };
  return (
    <Window title="F4 Cheat Menu" fullscreen closeOn="open" onClose={closeWindow}>
      <Page style={s.page} hints={[
        { action: "updown", label: "Choose" }, { action: "confirm", label: "Apply" },
        { action: "key", keyName: "F4", label: "Close" },
      ]}>
        <Box style={s.header}>
          <Text style={s.title}>Ocarina of Time cheats</Text>
          <Text style={s.subtitle}>Resources, combat, inventory and travel for your current save.</Text>
        </Box>
        {confirmation ? <ConfirmationPage key={confirmation.action} view={view} request={confirmation}
          cancel={() => setConfirmation(null)} apply={confirm} /> :
          <Tabs titles={PAGES} selected={page} onChange={setPage} style={s.tabs}>
            <ResourcePage {...controls} />
            <PlayerPage {...controls} taken={(scale) => change(() => setDamageTaken(scale))}
              dealt={(scale) => change(() => setDamageDealt(scale))} />
            <TravelPage {...controls} />
            <InventoryPage {...controls} />
            <ExtrasPage {...controls} gain={(scale) => change(() => setRupeeGain(scale))} />
            <RewindPage {...controls} />
            <BuiltinPage />
          </Tabs>}
        <Box style={s.footer}>
          <Note tone={error ? "danger" : "plain"}>{error ?? view.status}</Note>
          <Note tone="muted" small>F4 or Esc closes the menu and cancels local pending actions. Session switches stay on. Already accepted item grants cannot be undone.</Note>
        </Box>
      </Page>
    </Window>
  );
}

let window: Mounted | null = null;
let installed = false;

function closeWindow(): void {
  cancelPending();
  window?.unmount();
  window = null;
}

/** Install once; the manifest's "open" keybind defaults to F4. */
export function installMenu(): void {
  if (installed) return;
  installed = true;
  action("open").pressed.on(() => {
    if (window?.isMounted) closeWindow();
    else {
      execute("checkpoint_open");
      window = mount(<CheatWindow />, { open: true, focus: true });
    }
  });
}
