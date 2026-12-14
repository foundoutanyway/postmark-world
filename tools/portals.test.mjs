// portals.test.mjs — WLD-5: portals (`into`, `lands_at`) and the dungeon class.
//
// The world here is the ruled instance in miniature (Darko 2026-10-13 21:29, on
// WLD-21): the Starforge Spire Grounds are OPEN, and the Spire inside them is
// the dungeon. Entering the Spire passes the Gilded Doors' outside face into the
// vestibule; the doors' inside face is the exit and lands at the Approach, in the
// open Grounds just outside the Spire's west wall. Each test names a fact that
// is true only if the ruling shipped, and the heist's broken landing (WLD-18) is
// the fixture the lint and the passage are both held to.
//
// Exit inside a dungeon follows Darko's 21:13 change (superseding 19:54): it IS
// offered, with a confirmation, and it leaves the WHOLE dungeon, setting you
// down outside at the portal you entered by.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, cpSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

import { entryLawOf, termsAt, occupancyAt, parseEnterExitLedger } from "./enter-exit.mjs";
import {
  insetInto, landingOf, hiddenFrom, scopeWorld, portalFindings, portalsIn, portalsInto,
  dungeonsOf, heldDungeon, standpointSight, walkFence, dungeonLanding, pointInMark, LANDING_REACH_M,
} from "./portals.mjs";
import * as portals from "./portals.mjs";
import { enter, exit, enterPrompt, exitPrompt, containmentChain, investigate } from "./world-verbs.mjs";

const HEIST = "spire/the-gilded-doo-YOULL-NEVER-CATCH-ME";
const SPIRE = "spire/the-spire";
const TOWN = "the-town";

function world({ heist = false } = {}) {
  const marks = [
    { id: "spire/grounds", kind: "sited", by: "spire",
      at: { x: 1000, y: 1000 }, extent: { w: 500, h: 400 }, body: "The Starforge Spire Grounds, open to all." },
    { id: SPIRE, kind: "sited", by: "spire", class: "dungeon",
      rooms: ["spire/vestibule", "spire/hall", "spire/chapel"],
      at: { x: 1000, y: 1000 }, extent: { w: 300, h: 300 }, body: "The Starforge Spire." },
    { id: "spire/vestibule", kind: "sited", by: "spire", at: { x: 880, y: 1000 }, extent: { w: 50, h: 50 }, body: "The vestibule." },
    { id: "spire/hall", kind: "sited", by: "spire", at: { x: 1030, y: 1000 }, extent: { w: 200, h: 200 }, body: "The great hall." },
    { id: "spire/chapel", kind: "sited", by: "spire", at: { x: 1090, y: 1125 }, extent: { w: 30, h: 30 }, body: "The chapel." },
    { id: "spire/candle", kind: "sited", by: "spire", at: { x: 1030, y: 1010 }, extent: { w: 1, h: 1 }, body: "A candle in the hall." },
    { id: "spire/the-approach", kind: "sited", by: "spire", at: { x: 820, y: 1000 }, extent: { w: 30, h: 30 }, body: "The approach." },
    // the doors are doors, and the town's (WLD-253: door is a class, into and lands_at its own fields; a resident's door no rule allows
    // does not pass); where they lead is the test
    { id: "spire/doors-outside", kind: "door", by: TOWN, at: { x: 845, y: 1000 }, extent: { w: 4, h: 2 },
      body: "The Gilded Doors.",
      entry: { word: "neutral" }, into: "spire/vestibule", lands_at: heist ? HEIST : "spire/doors-inside" },
    { id: "spire/doors-inside", kind: "door", by: TOWN, at: { x: 860, y: 1000 }, extent: { w: 4, h: 2 },
      body: "The Gilded Doors, from inside.", entry: { word: "neutral" }, into: "spire/the-approach" },
    { id: "spire/hall-door", kind: "door", by: TOWN, at: { x: 900, y: 1000 }, extent: { w: 2, h: 2 },
      body: "A door to the hall.", entry: { word: "neutral" }, into: "spire/hall", lands_at: "spire/hall-back" },
    { id: "spire/hall-back", kind: "door", by: TOWN, at: { x: 935, y: 1000 }, extent: { w: 2, h: 2 },
      body: "The hall's door back.", entry: { word: "neutral" }, into: "spire/vestibule", lands_at: "spire/hall-door" },
    { id: "spire/chapel-arch", kind: "door", by: TOWN, at: { x: 1090, y: 1095 }, extent: { w: 2, h: 2 },
      body: "An arch to the chapel.", entry: { word: "neutral" }, into: ["spire/chapel", "spire/vestibule"] },
    { id: "spire/chapel-back", kind: "door", by: TOWN, at: { x: 1090, y: 1115 }, extent: { w: 2, h: 2 },
      body: "Back to the hall.", entry: { word: "neutral" }, into: "spire/hall", lands_at: "spire/chapel-arch" },
    { id: "town/green", kind: "sited", by: "town", at: { x: 0, y: 0 }, extent: { w: 100, h: 100 }, body: "A green, far off." },
  ];
  return { marks };
}
const occ = (stack) => new Map(stack ? [["ann", stack]] : []);
const AT = (x, y) => ({ x, y, name: "ann" });
const byIdOf = (w) => new Map(w.marks.map((m) => [m.id, m]));

// ── the law's keys ───────────────────────────────────────────────────────────

test("the portal keys ride the entry law exactly as written, capitals and all", () => {
  const law = entryLawOf({ id: "x", entry: { word: "neutral", into: "a/b", lands_at: HEIST } });
  assert.deepEqual(law.into, ["a/b"]);
  assert.equal(law.lands_at, HEIST, "the shouting survives: nothing trims or lowercases the field");
  assert.deepEqual(entryLawOf({ id: "x", entry: { word: "neutral", into: ["a/b", "c/d"] } }).into, ["a/b", "c/d"]);
});

test("a law without the portal keys reads byte for byte as before", () => {
  const plain = { id: "x", body: "b", entry: { word: "welcomed", edge: "aboard", consequence: "c" } };
  assert.deepEqual(entryLawOf(plain), { word: "welcomed", edge: "aboard", consequence: "c", from: "x" });
  assert.equal("into" in termsAt(plain), false);
});

// ── the landing ──────────────────────────────────────────────────────────────

// the 10-13 clamp (clampInto) is gone with row 68 (a): every landing is held a metre inside by insetInto
test("INSET: a point outside its room, or within a metre of a wall, is held a metre inside; one already in stays put", () => {
  const room = { at: { x: 0, y: 0 }, extent: { w: 10, h: 10 } };
  assert.deepEqual(insetInto({ x: 20, y: 2 }, room), { x: 4, y: 2, moved: true });
  assert.deepEqual(insetInto({ x: -3, y: -30 }, room), { x: -3, y: -4, moved: true });
  assert.deepEqual(insetInto({ x: 1, y: 1 }, room), { x: 1, y: 1, moved: false }, "a point already inside stays put");
});

test("INSET into a ring lands strictly inside it", () => {
  const ring = { at: { x: 5, y: 5 }, extent: { w: 10, h: 10 }, points: [[0, 0], [10, 0], [10, 10], [0, 10]] };
  const at = insetInto({ x: 15, y: 5 }, ring);
  assert.equal(at.moved, true);
  assert.ok(Math.abs(at.x - 9) < 1e-9 && Math.abs(at.y - 5) < 1e-9, `1 m inside the east edge, got ${at.x},${at.y}`);
});

test("THE DOOR BUG: a lands_at naming no mark is refused by quoting the field", () => {
  const w = world({ heist: true });
  const byId = byIdOf(w);
  const l = landingOf(entryLawOf(byId.get("spire/doors-outside")), byId.get("spire/vestibule"), byId);
  assert.equal(l.ok, false);
  assert.equal(l.field, "lands_at");
  assert.ok(l.because.includes(`"${HEIST}"`), l.because);
});

// ── the passage ──────────────────────────────────────────────────────────────

test("into the Spire: one portal enters the dungeon and the vestibule (never the open Grounds above it), and lands a step in from the inside face", () => {
  const a = enter(AT(845, 1000), "spire/doors-outside", world(), { occupancy: occ([]), handle: "ann", at: 300 });
  assert.equal(a.error, undefined);
  assert.deepEqual(a.entered, [SPIRE, "spire/vestibule"]);
  assert.equal(a.rows.length, 2);
  assert.match(a.rows[0], / · ann · enters spire\/the-spire · ferry 300\.0000 · word neutral$/);
  // row 68 (a): a step in from the door, never on its square: the 4×2 inside face at x 860 is 5 m in from the
  // vestibule west wall, so its far edge is 862 and a 1.5 m step past it is 863.5
  assert.deepEqual(a.landing, { x: 863.5, y: 1000, mark: "spire/doors-inside", clamped: false });
  assert.deepEqual(a.portals.map((p) => p.id), ["spire/doors-inside", "spire/hall-door"]);
  const acts = parseEnterExitLedger(a.rows.join("\n")).acts;
  assert.deepEqual(occupancyAt(acts).get("ann"), [SPIRE, "spire/vestibule"], "the rows derive the stack the answer claims");
});

test("room to room: the room left is exited, the room behind the portal entered", () => {
  const a = enter(AT(900, 1000), "spire/hall-door", world(), { occupancy: occ([SPIRE, "spire/vestibule"]), handle: "ann", at: 301 });
  assert.deepEqual(a.exited, ["spire/vestibule"]);
  assert.deepEqual(a.entered, ["spire/hall"]);
  assert.deepEqual(a.within, [SPIRE, "spire/hall"]);
  assert.match(a.rows[0], /exits spire\/vestibule/);
  assert.match(a.rows[1], /enters spire\/hall/);
  assert.equal(a.landing.mark, "spire/hall-back");
});

test("THE WAY OUT: the inside face exits the dungeon and lands in the open Grounds outside it", () => {
  const w = world();
  const a = enter(AT(860, 1000), "spire/doors-inside", w, { occupancy: occ([SPIRE, "spire/vestibule"]), handle: "ann", at: 302 });
  assert.deepEqual(a.exited, [SPIRE, "spire/vestibule"], "leaving the dungeon leaves every room in it");
  assert.deepEqual(a.entered, ["spire/the-approach"]);
  assert.deepEqual([a.landing.x, a.landing.y], [820, 1000]);
  const byId = byIdOf(w);
  assert.ok(!pointInMark(a.landing, byId.get(SPIRE)) && pointInMark(a.landing, byId.get("spire/grounds")), "outside the Spire, inside the open Grounds");
});

test("the door bug at the portal: refused, the field quoted, standing at it, nothing recorded", () => {
  const a = enter(AT(845, 1000), "spire/doors-outside", world({ heist: true }), { occupancy: occ([]), handle: "ann" });
  assert.deepEqual(a.rows, []);
  assert.deepEqual(a.entered, []);
  assert.equal(a.stranded, "spire/doors-outside");
  assert.equal(a.broken.field, "lands_at");
  assert.equal(a.broken.value, HEIST);
  assert.match(a.broken.because, /names no mark, so this portal leads nowhere\. You are standing at spire\/doors-outside, and nothing was recorded\.$/);
});

test("a list of ways is picked from, and nothing is recorded until the walker picks", () => {
  const w = world();
  const held = occ([SPIRE, "spire/hall"]);
  const asked = enter(AT(1090, 1095), "spire/chapel-arch", w, { occupancy: held, handle: "ann" });
  assert.deepEqual(asked.rows, []);
  assert.deepEqual(asked.choose.map((c) => c.id), ["spire/chapel", "spire/vestibule"]);
  const picked = enter(AT(1090, 1095), "spire/chapel-arch", w, { occupancy: held, handle: "ann", into: "spire/chapel" });
  assert.deepEqual(picked.entered, ["spire/chapel"]);
  assert.deepEqual([picked.landing.x, picked.landing.y], [1090, 1125], "no lands_at: into's own anchor");
  const wrong = enter(AT(1090, 1095), "spire/chapel-arch", w, { occupancy: held, handle: "ann", into: "town/green" });
  assert.match(wrong.error, /is not one of spire\/chapel-arch's ways/);
});

test("only the portal's own word is asked: opposed refuses and is recorded; terms wait", () => {
  const w = world();
  const doors = w.marks.find((m) => m.id === "spire/doors-outside");
  doors.entry = { ...doors.entry, word: "opposed" };
  const r = enter(AT(845, 1000), "spire/doors-outside", w, { occupancy: occ([]), handle: "ann" });
  assert.equal(r.refused.effect, "refused");
  assert.match(r.rows[0], /enters spire\/doors-outside · ferry 0\.0000 · word opposed$/);
  doors.entry = { word: "neutral", edge: "within", consequence: "mind the step" };
  const t = enter(AT(845, 1000), "spire/doors-outside", w, { occupancy: occ([]), handle: "ann" });
  assert.equal(t.awaiting.effect, "terms");
  assert.deepEqual(t.rows, []);
});

// ── the dungeon's rules ──────────────────────────────────────────────────────

test("a dungeon names no into of its own and is entered by its portals (WLD-253: into is a door's; dungeon-into.test.mjs refuses one that writes it)", () => {
  const a = enter(AT(1000, 1000), SPIRE, world(), { occupancy: occ([]), handle: "ann" });
  assert.equal(a.refused, "dungeon");
  assert.deepEqual(a.portals.map((p) => p.id), ["spire/doors-outside"]);
  assert.deepEqual(portalsInto(SPIRE, world().marks).map((p) => p.id), ["spire/doors-outside"]);
});

test("a mark the dungeon hides is no mark at all to whoever has not entered", () => {
  const a = enter(AT(1090, 1125), "spire/chapel", world(), { occupancy: occ([]), handle: "ann" });
  assert.equal(a.error, "no mark 'spire/chapel' to enter");
});

test("inside a dungeon, the only enter is a portal", () => {
  const w = world();
  const held = occ([SPIRE, "spire/vestibule"]);
  // the hall is a neighbour, so from the vestibule it is hidden: no mark at all
  assert.equal(enter(AT(1030, 1000), "spire/hall", w, { occupancy: held, handle: "ann" }).error, "no mark 'spire/hall' to enter");
  // and a mark he CAN see, inside the room he is in, is still entered by no plain threshold
  const e = enter(AT(1030, 1010), "spire/candle", w, { occupancy: occ([SPIRE, "spire/hall"]), handle: "ann" });
  assert.equal(e.refused, "dungeon");
  assert.match(e.error, /the only way to enter anything is a portal\. The portals where you stand: spire\/chapel-arch, spire\/hall-back$/);
  assert.equal(enterPrompt(AT(1030, 1000), w, { occupancy: held, handle: "ann" }), null);
  assert.equal(heldDungeon([SPIRE, "spire/vestibule"], w.marks), SPIRE);
});

// THE EXIT, AS DARKO CHANGED IT AT 21:13. Until then this block asserted the
// refusal ("a dungeon offers no exit"); it now asserts the confirm step and the
// whole-dungeon exit, flipped rather than deleted, so the old promise is
// visibly the thing that changed.
test("EXIT IS OFFERED, WITH A CONFIRMATION: the first call writes nothing and says it leaves the whole dungeon, and where you will stand", () => {
  const w = world();
  const x = exit("spire/vestibule", w, { occupancy: occ([SPIRE, "spire/vestibule"]), handle: "ann", enteredVia: "spire/doors-outside" });
  assert.equal(x.error, undefined);
  assert.deepEqual(x.rows, []);
  assert.equal(x.awaiting.effect, "confirm");
  assert.equal(x.dungeon, SPIRE);
  assert.deepEqual(x.left, [SPIRE, "spire/vestibule"]);
  assert.deepEqual(x.landing, { x: 845, y: 1000, via: "spire/doors-outside", chosen: false });
  // WLD-5 A (Darko 2026-10-19 09:21): the accept step is his sentence, which the
  // World page prints; the instruction to confirm moved to `how`, for agents.
  // Until then `because` read "exiting spire/vestibule leaves the whole of
  // spire/the-spire, a dungeon, and sets you down outside, at spire/doors-outside
  // (845, 1000). Call again with confirm: true to go; nothing was recorded."
  assert.equal(x.awaiting.because, "Leave the Spire from here? You can't come back in until the next settlement."
    + " Walking out through a door doesn't count. You'll be set down outside, at Doors Outside.");
  assert.equal(x.awaiting.how, "exiting spire/vestibule leaves the whole of spire/the-spire. Call again with confirm: true to go; nothing was recorded.");
});

test("CONFIRMED, EXIT LEAVES THE WHOLE DUNGEON from any room in it, and sets you down at the portal you entered by", () => {
  const w = world();
  const x = exit("spire/hall", w, { occupancy: occ([SPIRE, "spire/hall"]), handle: "ann", at: 303, confirm: true, enteredVia: "spire/doors-outside" });
  assert.equal(x.rows.length, 1);
  assert.match(x.rows[0], / · ann · exits spire\/the-spire · ferry 303\.0000$/, "one row, on the dungeon: everything inside it truncates");
  assert.deepEqual(x.within, []);
  assert.deepEqual(x.left, [SPIRE, "spire/hall"]);
  assert.deepEqual([x.landing.x, x.landing.y], [845, 1000]);
  assert.ok(!pointInMark(x.landing, byIdOf(w).get(SPIRE)), "set down outside the dungeon");
  const acts = parseEnterExitLedger([
    `- 2026-10-13T20:00:00.000Z · ann · enters ${SPIRE} · ferry 300.0000 · word neutral`,
    `- 2026-10-13T20:00:00.000Z · ann · enters spire/hall · ferry 301.0000 · word neutral`, ...x.rows].join("\n")).acts;
  assert.equal(occupancyAt(acts).get("ann"), undefined, "the ledger agrees: within nothing");
});

test("exiting a mark that holds the dungeon leaves it too, and no entry on record means the nearest way in", () => {
  const w = world();
  const x = exit("spire/grounds", w, { occupancy: occ(["spire/grounds", SPIRE, "spire/vestibule"]), handle: "ann", confirm: true, state: AT(880, 1000) });
  assert.match(x.rows[0], /exits spire\/grounds/, "the outermost of the two is the one exited");
  assert.deepEqual(x.within, []);
  assert.deepEqual(x.landing, { x: 845, y: 1000, via: "spire/doors-outside", chosen: true });
  assert.deepEqual(dungeonLanding(SPIRE, w.marks, { enteredVia: "spire/hall-door" }).via, "spire/doors-outside",
    "a `via` that is not a way into the dungeon is never where anyone is set down");
});

test("outside a dungeon, exit is what it always was: no confirmation, one row", () => {
  const x = exit("spire/the-approach", world(), { occupancy: occ(["spire/the-approach"]), handle: "ann" });
  assert.equal(x.awaiting, undefined);
  assert.equal(x.rows.length, 1);
  assert.equal(x.landing, undefined);
});

test("the exit prompt is offered inside a dungeon too: exit is no longer withheld there", () => {
  const p = exitPrompt(AT(600, 600), world(), { occupancy: occ([SPIRE, "spire/vestibule"]), handle: "ann" });
  assert.equal(p.mark, "spire/vestibule");
});

test("standing on a room's ground from outside offers only the open Grounds, and reveals nothing inside the Spire", () => {
  const w = world();
  assert.equal(enterPrompt(AT(1090, 1125), w, { occupancy: occ([]), handle: "ann" }).mark, "spire/grounds",
    "the Spire has no portal law of its own and the chapel is hidden; the open Grounds are an ordinary mark");
  const seen = scopeWorld(w, { held: [] });
  assert.deepEqual(containmentChain(AT(1090, 1125), seen.marks).map((c) => c.id), ["spire/grounds", SPIRE]);
  assert.match(investigate("spire/chapel", seen).error, /no mark or terrain feature/);
});

test("OPAQUE FROM OUTSIDE: the dungeon reads as its own mark, nothing inside at any depth; the open Grounds hide nothing", () => {
  const hidden = hiddenFrom(world().marks, []);
  for (const id of ["spire/vestibule", "spire/hall", "spire/chapel", "spire/candle", "spire/doors-inside", "spire/hall-door", "spire/chapel-arch"])
    assert.ok(hidden.has(id), `${id} is hidden`);
  for (const id of ["spire/grounds", SPIRE, "spire/doors-outside", "spire/the-approach", "town/green"])
    assert.ok(!hidden.has(id), `${id} is seen`);
});

test("INSIDE: you read the room you entered and what it holds, not its neighbours", () => {
  const hidden = hiddenFrom(world().marks, [SPIRE, "spire/hall"]);
  for (const id of ["spire/candle", "spire/chapel-arch", "spire/hall-back"]) assert.ok(!hidden.has(id), `${id} is in the hall`);
  for (const id of ["spire/vestibule", "spire/chapel", "spire/hall-door"]) assert.ok(hidden.has(id), `${id} is a neighbour`);
});

test("a world without a dungeon is read exactly as before: the same object back", () => {
  const w = { marks: world().marks.filter((m) => m.class !== "dungeon") };
  assert.equal(scopeWorld(w, { held: [] }), w);
  assert.deepEqual(dungeonsOf(w.marks[0], w.marks), []);
});

test("a caller may keep marks a dungeon would hide (a household's own)", () => {
  const seen = scopeWorld(world(), { held: [], keep: (m) => m.by === "spire" });
  assert.ok(seen.marks.some((m) => m.id === "spire/chapel"));
});

// ── the lint ─────────────────────────────────────────────────────────────────

test("the ruled instance is clean", () => {
  assert.deepEqual(portalFindings(world().marks), []);
});

test("the heist reds the lint by name, and there is no door to let it through by slug", () => {
  // until 2026-11-01 this also asserted that applyPortalExceptions let the finding through by name; Darko, 07:58:
  // "if we're hardcoding enumerated exceptions as slugs that's no good". The door is retired: a finding is fixed in the rule.
  const found = portalFindings(world({ heist: true }).marks);
  assert.deepEqual(found.map((f) => [f.mark, f.rule, f.sev]), [["spire/doors-outside", "lands-at-names-a-mark", "ERROR"]]);
  assert.equal(portals.applyPortalExceptions, undefined, "the named-exception door is gone");
});

test("a landing more than the reach from its into is red", () => {
  const w = world();
  w.marks.find((m) => m.id === "spire/hall-door").lands_at = { x: 935 + LANDING_REACH_M + 200, y: 1000 };
  assert.deepEqual(portalFindings(w.marks).map((f) => f.rule), ["lands-at-reaches-into"]);
});

test("an exit is never opposed (an error); with the only exit locked, no room has a way out (now an advisory, 21:13)", () => {
  const w = world();
  w.marks.find((m) => m.id === "spire/doors-inside").entry.word = "opposed";
  const rules = portalFindings(w.marks).map((f) => `${f.sev} ${f.rule} ${f.mark}`).sort();
  assert.deepEqual(rules, [
    "ERROR exit-never-opposed spire/doors-inside",
    "WARN path-to-an-exit spire/chapel", "WARN path-to-an-exit spire/hall", "WARN path-to-an-exit spire/vestibule",
  ]);
});

test("a room whose only portal out is locked has no path out, though the rest do (an advisory)", () => {
  const w = world();
  w.marks.find((m) => m.id === "spire/chapel-back").entry.word = "opposed";
  assert.deepEqual(portalFindings(w.marks).map((f) => `${f.sev} ${f.rule} ${f.mark}`), ["WARN path-to-an-exit spire/chapel"]);
});

const declare = (w, ...ids) => { w.marks.find((m) => m.id === SPIRE).rooms.push(...ids); return w; };
const PANTRY = { id: "spire/pantry", kind: "sited", by: "spire", at: { x: 1135, y: 950 }, extent: { w: 30, h: 30 }, body: "A pantry, half in the hall." };

test("G9 · two ROOMS the dungeon declares never overlap", () => {
  const w = declare(world(), "spire/pantry");
  w.marks.push(PANTRY);
  assert.deepEqual(portalFindings(w.marks).map((f) => `${f.sev} ${f.rule} ${f.mark}`), ["ERROR rooms-do-not-overlap spire/hall"]);
  assert.match(portalFindings(w.marks)[0].msg, /spire\/hall overlaps spire\/pantry, and both stand directly in spire\/the-spire inside spire\/the-spire/);
});

// LAW (Darko, 2026-11-01 07:58): "Yeah rooms only"; (07:59, two messages): "i'm thinking maybe just have the dungeon
// represented by some kind of class in code that has a list of dungeon rooms which the no overlap thing checks" and
// "Everything should be allowed to overlap like normal".
test("G9 · what the dungeon does not declare as a room overlaps freely: a rug and a dish (the S144 case), a thing across a wall, a thing on a thing", () => {
  const w = world();
  const sited = (id, x, y, ww, hh) => ({ id, kind: "sited", by: "spire", at: { x, y }, extent: { w: ww, h: hh }, body: id });
  w.marks.push(
    sited("spire/runner", 1000, 1050, 13, 4), sited("spire/cake-dish", 1005, 1051, 1, 1),   // two things in the hall, one partly on the other
    sited("spire/rug", 1100, 1000, 14, 9), sited("spire/chair", 1103, 1002, 4, 4),
    PANTRY,                                                                                // an unlisted box half in the hall: not a room
  );
  assert.deepEqual(portalFindings(w.marks), []);
});

test("G9 · the same two things overlap and the declared rooms around them are still judged: an object in the overlap masks nothing", () => {
  const w = declare(world(), "spire/pantry");
  w.marks.push(PANTRY, { id: "spire/stool", kind: "sited", by: "spire", at: { x: 1131, y: 955 }, extent: { w: 2, h: 2 }, body: "A stool where hall and pantry overlap." });
  assert.deepEqual(portalFindings(w.marks).map((f) => `${f.rule} ${f.mark}`), ["rooms-do-not-overlap spire/hall"]);
});

test("G9 · a dungeon that declares no rooms checks nothing", () => {
  const w = world();
  delete w.marks.find((m) => m.id === SPIRE).rooms;
  w.marks.push(PANTRY);
  assert.deepEqual(portalFindings(w.marks), []);
});

// ── WLD-271 (Panda's proposal; Darko 2026-12-02 "Yes, a warning only"): a rooms list on a class that does not read one ──

const unused = (marks) => portalFindings(marks).filter((f) => f.rule === "rooms-list-unused");
const LEFTOVER = { id: "spire/leftover-door", kind: "door", by: "the-town", at: { x: 1005, y: 1005 }, extent: { w: 2, h: 2 }, body: "A door with a list left on it.", entry: { word: "neutral" }, rooms: ["spire/hall", "spire/chapel"] };
const SPARK_AT_HALL = { id: "spire/a-spark", kind: "spark", by: "spire", at: { x: 1040, y: 1010 }, recounting: "A remembered thing.", experienced_at: "2026-11-01T00:00:00Z", rooms: ["spire/hall"], body: "A spark." };

test("WLD-271 · FALSIFIER: an unused door list and a lawful Spark source-room list warn ONCE, for the door only, and only as a WARN", () => {
  const w = world();
  w.marks.push(LEFTOVER, SPARK_AT_HALL);
  const found = unused(w.marks);
  assert.deepEqual(found.map((f) => [f.mark, f.sev]), [[LEFTOVER.id, "WARN"]], "one finding, the door; the spark is not warned; never an ERROR");
  assert.match(found[0].msg, /spire\/leftover-door: the rooms list \(2 entries\) is unused here — class door does not read one/);
  assert.doesNotMatch(found[0].msg, /forbid|must not|re-?kind|remove|delete/i, "it describes the unused list; it is no ban and gives no instruction");
  assert.deepEqual(portalFindings(w.marks).filter((f) => f.sev === "ERROR"), [], "the advisory adds no error");
  assert.equal(JSON.stringify(w.marks.find((m) => m.id === LEFTOVER.id).rooms), '["spire/hall","spire/chapel"]', "nothing is rewritten");
});

test("WLD-271 · the dungeon's own list is read, not warned: the ruled instance and a dungeon with no extent or a bad list stay as they were", () => {
  assert.deepEqual(unused(world().marks), [], "the Spire declares rooms and is a dungeon");
  const w = world();
  const spire = w.marks.find((m) => m.id === SPIRE);
  spire.rooms = ["nowhere/at-all"];                       // still a dungeon whose list is judged (a different, existing finding), never 'unused'
  assert.deepEqual(unused(w.marks), []);
  assert.ok(portalFindings(w.marks).some((f) => f.rule === "rooms-name-marks"), "the existing dungeon check still fires");
  const old = world();
  old.marks.find((m) => m.id === SPIRE).extent = undefined;   // a malformed dungeon is still the class that reads a list: nothing is inferred from the list
  assert.deepEqual(unused(old.marks), []);
});

test("WLD-271 · an absent, null or empty list says nothing; a list on a plain sited mark or another class does", () => {
  for (const rooms of [undefined, null, []]) {
    const w = world();
    w.marks.push({ ...LEFTOVER, rooms });
    assert.deepEqual(unused(w.marks), [], JSON.stringify(rooms));
  }
  const w = world();
  w.marks.push({ id: "spire/plain", kind: "sited", by: "spire", at: { x: 1000, y: 1000 }, extent: { w: 3, h: 3 }, body: "plain", rooms: ["spire/hall"] },
    { id: "spire/old-spark-spelling", kind: "sited", class: "lamp", by: "spire", at: { x: 1001, y: 1001 }, extent: { w: 1, h: 1 }, body: "a lamp", rooms: ["spire/hall"] });
  const found = unused(w.marks);
  assert.deepEqual(found.map((f) => f.mark).sort(), ["spire/old-spark-spelling", "spire/plain"], "one each");
  assert.match(found.find((f) => f.mark === "spire/plain").msg, /a plain sited mark does not read one/);
});

test("WLD-271 · a class node and a property node that mention rooms are not instances; the rule keeps its place in PORTAL_RULES", () => {
  const w = world();
  w.marks.push({ id: "the-town/some-class", kind: "class", by: "the-town", class: "some-class", rooms: ["x"], body: "a class" });
  assert.deepEqual(unused(w.marks), []);
  assert.ok(portals.PORTAL_RULES.includes("rooms-list-unused"));
});

test("G9 · a declared room that names no mark, a mark outside the dungeon, or a list that is not a list is red: a typo must not switch the rule off", () => {
  const w = declare(world(), "spire/nowhere", "town/green");
  assert.deepEqual(portalFindings(w.marks).map((f) => `${f.rule} ${f.mark}`), ["rooms-name-marks spire/the-spire", "rooms-name-marks spire/the-spire"]);
  const v = world();
  v.marks.find((m) => m.id === SPIRE).rooms = "spire/hall";
  assert.deepEqual(portalFindings(v.marks).map((f) => `${f.rule} ${f.mark}`), ["rooms-name-marks spire/the-spire"]);
});

test("G9 · a declared room with no extent is red: a point is no place on the ground to tile", () => {
  const w = declare(world(), "spire/post");
  w.marks.push({ id: "spire/post", kind: "sited", by: "spire", at: { x: 1050, y: 1050 }, body: "A lamp post, a point with no extent." });
  const found = portalFindings(w.marks);
  assert.deepEqual(found.map((f) => `${f.rule} ${f.mark}`), ["rooms-name-marks spire/the-spire"]);
  assert.match(found[0].msg, /spire\/post has no extent/, "the finding is the no-extent clause, not the outside-the-dungeon one");
});

test("G9 · a room's contents are its children, never its overlapping siblings; the open Grounds are not held to it", () => {
  // the candle stands inside the hall: same dungeon, different parent
  const w = world();
  // and two overlapping courtyards in the OPEN Grounds are nobody's business here
  w.marks.push({ id: "spire/k1", kind: "sited", by: "spire", at: { x: 790, y: 850 }, extent: { w: 40, h: 40 }, body: "K1" },
               { id: "spire/k2", kind: "sited", by: "spire", at: { x: 800, y: 860 }, extent: { w: 40, h: 40 }, body: "K2" });
  assert.deepEqual(portalFindings(w.marks), []);
});

test("G9 · a room declared inside another declared room is its child, not an overlapping sibling", () => {
  const w = declare(world(), "spire/alcove");
  w.marks.push({ id: "spire/alcove", kind: "sited", by: "spire", at: { x: 1060, y: 1040 }, extent: { w: 20, h: 20 }, body: "An alcove wholly in the hall." });
  assert.deepEqual(portalFindings(w.marks), []);
});

test("G9 · two rooms drawn as rings that share a wall do not overlap; pushed into each other, they do", () => {
  const ring = (id, x0) => ({ id, kind: "sited", by: "spire", at: { x: x0 + 10, y: 862 }, extent: { w: 20, h: 20 },
    points: [[x0, 852], [x0 + 20, 852], [x0 + 20, 872], [x0, 872]], body: id });
  const w = declare(world(), "spire/east-cell", "spire/west-cell");
  w.marks.push(ring("spire/east-cell", 940), ring("spire/west-cell", 960));
  assert.deepEqual(portalFindings(w.marks), [], "a shared wall is not shared ground");
  w.marks[w.marks.length - 1] = ring("spire/west-cell", 957);
  assert.deepEqual(portalFindings(w.marks).map((f) => f.rule), ["rooms-do-not-overlap"]);
});

test("G9 · two triangles splitting one square share only their diagonal, and that is no overlap", () => {
  // the boxes coincide, so only the ring test can answer, and the metre grid
  // lands squarely on the shared diagonal
  const tri = (id, pts) => ({ id, kind: "sited", by: "spire", at: { x: 1010, y: 862 }, extent: { w: 20, h: 20 }, points: pts, body: id });
  const w = declare(world(), "spire/north-half", "spire/south-half");
  w.marks.push(tri("spire/north-half", [[1000, 852], [1020, 852], [1000, 872]]),
               tri("spire/south-half", [[1020, 852], [1020, 872], [1000, 872]]));
  assert.deepEqual(portalFindings(w.marks), []);
});

test("standpointSight: the one function, keyed off the enter ledger; no handle has entered nothing", () => {
  const w = world();
  const occupancy = new Map([["ann", [SPIRE, "spire/hall"]]]);
  const ann = standpointSight(w, { occupancy, handle: "ann" });
  assert.ok(ann.marks.some((m) => m.id === "spire/candle"));
  assert.ok(!ann.marks.some((m) => m.id === "spire/chapel"));
  const nobody = standpointSight(w, { occupancy, handle: null });
  assert.ok(!nobody.marks.some((m) => m.id === "spire/candle"), "the spectator reads the dungeon alone");
  assert.equal(standpointSight({ marks: [] }, { occupancy }).marks.length, 0);
});

test("G4 · the walk inside a dungeon is fenced to the room entered; outside one, the open Grounds included, there is no fence", () => {
  const w = world();
  assert.equal(walkFence([SPIRE, "spire/hall"], w.marks).id, "spire/hall");
  assert.equal(walkFence([SPIRE, "spire/vestibule"], w.marks).id, "spire/vestibule");
  assert.equal(walkFence([SPIRE], w.marks).id, SPIRE, "in the dungeon but no room: the dungeon itself");
  assert.equal(walkFence(["spire/grounds"], w.marks), null);
  assert.equal(walkFence(["spire/the-approach"], w.marks), null);
  assert.equal(walkFence([], w.marks), null);
});

test("an into naming no mark is red", () => {
  const w = world();
  w.marks.find((m) => m.id === "spire/hall-back").into = "spire/nowhere";
  assert.ok(portalFindings(w.marks).some((f) => f.rule === "into-names-a-mark" && f.mark === "spire/hall-back"));
});

// ── the gate itself, as the settlement runs it ───────────────────────────────

const HERE = dirname(fileURLToPath(import.meta.url));
const LINT = join(HERE, "mark-lint.mjs");
const REAL = join(HERE, "..", "WORLD", "marks", "let-there-be-light");
const SCRATCH = [];
after(() => { for (const d of SCRATCH) rmSync(d, { recursive: true, force: true }); });

function gateTree({ heist, mutate = null }) {
  const dir = mkdtempSync(join(tmpdir(), "portal-lint-")); SCRATCH.push(dir);
  const root = join(dir, "let-there-be-light");
  mkdirSync(root, { recursive: true });
  copyFileSync(join(REAL, "mark.md"), join(root, "mark.md"));
  cpSync(join(REAL, "logos"), join(root, "logos"), { recursive: true });
  // the dungeon and door classes must be in the roster, so the works' chain to them comes too
  for (const rel of ["the-town-centre", "the-town-centre/the-keeping-works", "the-town-centre/the-keeping-works/postmark-node",
                     "the-town-centre/the-keeping-works/postmark-node/mark", "the-town-centre/the-keeping-works/postmark-node/mark/dungeon",
                     "the-town-centre/the-keeping-works/postmark-node/mark/sited", "the-town-centre/the-keeping-works/postmark-node/mark/door"]) {
    mkdirSync(join(root, rel), { recursive: true });
    copyFileSync(join(REAL, rel, "mark.md"), join(root, rel, "mark.md"));
  }
  const w = world({ heist });
  if (mutate) mutate(w);
  // the Spire's marks are testerhh's, its doors the town's (WLD-253); a fixture mark's id is <by>/<dir>, so the ids the laws name move with `by`
  const byOf = new Map(w.marks.filter((m) => m.id.startsWith("spire/")).map((m) => [m.id, m.by === TOWN ? TOWN : "testerhh"]));
  const rid = (s) => s.replace(/^spire\//, `${byOf.get(s) ?? "testerhh"}/`);
  for (const m of w.marks) {
    if (!byOf.has(m.id)) continue;
    const d = join(root, m.id.split("/")[1]);
    mkdirSync(d, { recursive: true });
    const lines = ["---", `kind: ${m.kind === "door" ? "door" : "sited"}`, `by: ${byOf.get(m.id)}`, "date: 2026-10-13",
      `at: { x: ${m.at.x}, y: ${m.at.y} }`, `extent: { w: ${m.extent.w}, h: ${m.extent.h} }`];
    if (m.class) lines.push(`class: ${m.class}`);
    if (m.rooms) lines.push(`rooms: ${JSON.stringify(m.rooms.map(rid))}`);
    if (m.entry) lines.push(`entry: ${JSON.stringify(m.entry)}`);
    // a door's own fields, as the record grammar writes them: an id bare, a list or a point as JSON
    if (m.into !== undefined) lines.push(`into: ${Array.isArray(m.into) ? JSON.stringify(m.into.map(rid)) : rid(m.into)}`);
    if (m.lands_at !== undefined) lines.push(`lands_at: ${typeof m.lands_at === "string" ? rid(m.lands_at) : JSON.stringify(m.lands_at)}`);
    lines.push("---", "", m.body, "");
    writeFileSync(join(d, "mark.md"), lines.join("\n"));
  }
  return dir;
}
function gate(dir, extra = []) {
  try { return { code: 0, out: execFileSync("node", [LINT, "--marks-dir", dir, ...extra], { encoding: "utf8" }) }; }
  catch (e) { return { code: e.status, out: String(e.stdout ?? "") + String(e.stderr ?? "") }; }
}

test("THE GATE: the ruled instance lints clean, and the heist refuses with no way through by name", () => {
  const clean = gate(gateTree({ heist: false }));
  assert.equal(clean.code, 0, clean.out);

  const dir = gateTree({ heist: true });
  const red = gate(dir);
  assert.equal(red.code, 1, red.out);
  assert.match(red.out, /\[ERROR\] [^\n]*doors-outside: \[lands-at-names-a-mark\] lands_at: "testerhh\/the-gilded-doo-YOULL-NEVER-CATCH-ME" names no mark/);

  const exc = join(dir, "exceptions.json");
  writeFileSync(exc, JSON.stringify({ exceptions: [{ mark: "the-town/doors-outside", rule: "lands-at-names-a-mark", by: "jetto", why: "the heist (WLD-18)" }] }));
  // until 2026-11-01 this list let the finding through by slug (code 0, "EXCEPTED"); Darko, 07:58: "if we're hardcoding
  // enumerated exceptions as slugs that's no good". The option is retired: a list handed to it changes nothing.
  const still_red = gate(dir, ["--portal-exceptions", exc]);
  assert.equal(still_red.code, 1, still_red.out);
  assert.match(still_red.out, /\[ERROR\] [^\n]*doors-outside: \[lands-at-names-a-mark\]/);
  assert.doesNotMatch(still_red.out, /EXCEPTED/);
});

test("THE GATE: a room with no path out is an ADVISORY now (21:13): the lint says so and the crossing is not refused", () => {
  const dir = gateTree({ heist: false, mutate: (w) => { w.marks.find((m) => m.id === "spire/chapel-back").entry.word = "opposed"; } });
  const r = gate(dir);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /\[WARN\] [^\n]*chapel: \[path-to-an-exit\] no path of unlocked portals leads from testerhh\/chapel/);
});

// ── the real Spire: S144 (2026-11-01 06:00Z) was refused on a cake dish ──────

import { loadMarks } from "./marks-fold.mjs";
import { roomsOverlap } from "./portals.mjs";

// THE PAIR COMES FROM S144'S OWN TREE, NOT TODAY'S. The dish and the runner are market marks, and a maker may
// withdraw a mark at any crossing: the S159 window withdrew the dish (its maker's WITHDRAW record), and while this
// test read the pair from today's tree it went red on a world nobody had broken (c30b89d1, suite run 42507981329).
// The crossing S144 refused on is a commit, and a commit cannot drift. So the two mark files, and the root that
// frames them, are copied out of the commit settlement/S144 names and loaded by the real loader: the pair stands
// exactly where S144 saw it. The Spire is still read from today's tree, because WLD-135 is a fact about the Spire now.
const S144 = "8ed486ed8a20323428bc1461cb0ee78a17e78650";   // settlement/S144^{commit}
const DISH = "gremlin-c/compaction-cake-dish", RUNNER = "wright/spire-gilded-vestibule-runner";

function marksAtS144() {
  const dir = mkdtempSync(join(tmpdir(), "portals-s144-")); SCRATCH.push(dir);
  for (const rel of ["let-there-be-light", DISH, RUNNER]) {   // a directory under WORLD/marks; for the pair it is also the id
    let text;
    try { text = execFileSync("git", ["-C", join(HERE, ".."), "show", `${S144}:WORLD/marks/${rel}/mark.md`], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); }
    catch (e) { assert.fail(`the S144 pair is read from S144's commit ${S144.slice(0, 8)} (settlement/S144), and this checkout cannot read ${rel} there: ${String(e.stderr || e.message).trim()}`); }
    mkdirSync(join(dir, rel), { recursive: true });
    writeFileSync(join(dir, rel, "mark.md"), text);
  }
  return new Map(loadMarks(dir).filter((m) => m && !m._error).map((m) => [m.id, m]));
}

test("S144 on the real marks: the dish and the runner overlap, the Spire is no dungeon (WLD-135), and nothing is refused and nothing is excepted", () => {
  const marks = loadMarks(join(HERE, "..", "WORLD", "marks")).filter((m) => m && !m._error);
  const byId = new Map(marks.map((m) => [m.id, m]));
  const atS144 = marksAtS144();
  const dish = atS144.get(DISH), runner = atS144.get(RUNNER);
  const spire = byId.get("wright/the-starforge-spire");
  assert.ok(dish && runner, "the S144 pair is in S144's tree");
  assert.ok(spire, "the Spire is in today's tree");
  assert.ok(roomsOverlap(dish, runner), "control: the dish really does lie partly on the runner (the finding S144 was refused on)");
  // until 2026-11-01 this asserted "the Spire declares its rooms" (its `rooms` named the vestibule and 21 more). WLD-135,
  // RULED by Darko 2026-11-01 18:24 EST (verbatim: "agreed on the 121 call"), agreeing to Wright's recommendation "The
  // whole first floor of the Starforge Spire stops being a dungeon": so the Spire's mark left the class, and its `rooms`
  // went with it.
  assert.equal(portals.isDungeon(spire), false, "the Spire is no dungeon (WLD-135)");
  // until S197 (2026-11-27) this also pinned "and declares no rooms". The 18:00Z sweep wrote `rooms` back onto the Spire's
  // mark: WLD-253's re-kind had built its door claim from the store's body, which still carried the 22 rooms that 5aacbe957
  // took out of the file, and the write-down serialized them (WLD-260). The line is inert, because only a dungeon's rooms
  // are judged, and that is what the two assertions around this note hold: no dungeon, and no ERROR on the real ground.
  // The pin on the list itself comes back with POS-1179, once the store's row is reconciled and a crossing has written
  // the line out of Git.
  assert.deepEqual(portalFindings(marks).filter((f) => f.sev === "ERROR"), []);
  // and the rule still bites on the real ground: stand S144's pair on today's marks (in place of whatever of it is there
  // now), put the Spire back as a dungeon declaring the two, and the S144 finding returns
  const ground = [...marks.filter((m) => m.id !== DISH && m.id !== RUNNER), dish, runner];
  const bitten = ground.map((m) => (m === spire ? { ...m, kind: "dungeon", rooms: [dish.id, runner.id] } : m));
  assert.deepEqual(portalFindings(bitten).filter((f) => f.rule === "rooms-do-not-overlap").map((f) => f.mark), [dish.id < runner.id ? dish.id : runner.id]);
});
