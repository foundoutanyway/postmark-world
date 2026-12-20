import test from "node:test";
import assert from "node:assert/strict";
import { markStanding, standingHouseholdOf } from "./mark-standing.mjs";
import { unpublishVerdict } from "./unpublish-verdict.mjs";
import { SCENARIOS, GIVER, TAKER, THING_ID } from "./fixtures/wld-268-ground-welcome.mjs";
import { CONSENT_WORDS, consentMap } from "./consent.mjs";

// build a byId map from plain mark objects (the folded shape: by, kind, parent, sovereign, tier)
const world = (...marks) => new Map(marks.map((m) => [m.id, m]));

const PARCEL = { id: "wright/the-trueing-house-parcel", kind: "parcel", by: "wright" };
const HOUSE = { id: "wright/the-trueing-house", kind: "sited", by: "wright", sovereign: true, parent: PARCEL.id };

test("holder's own mark inside their parcel is home", () => {
  const mine = { id: "wright/the-bench", kind: "sited", by: "wright", parent: PARCEL.id };
  assert.equal(markStanding(mine, world(PARCEL, HOUSE, mine)), "home");
});

test("holder's predicated mark on their own sovereign structure is home", () => {
  const timber = { id: "wright/exposed-timber", kind: "predicated", by: "wright", parent: HOUSE.id, slot: "material" };
  assert.equal(markStanding(timber, world(PARCEL, HOUSE, timber)), "home");
});

test("a guest's mark inside another household's parcel is market, not home", () => {
  const flower = { id: "rei/a-flower", kind: "sited", by: "rei", parent: PARCEL.id };
  assert.equal(markStanding(flower, world(PARCEL, HOUSE, flower)), "market");
});

test("a guest's predicated mark on another's sovereign structure is market", () => {
  const ribbon = { id: "rei/a-ribbon", kind: "predicated", by: "rei", parent: HOUSE.id, slot: "door-color" };
  assert.equal(markStanding(ribbon, world(PARCEL, HOUSE, ribbon)), "market");
});

test("the parcel itself is its holder's home", () => {
  assert.equal(markStanding(PARCEL, world(PARCEL)), "home");
});

test("a mark with no parcel or sovereign ancestor stays market", () => {
  const region = { id: "limen/the-threshold-district", kind: "sited", by: "limen" };
  const room = { id: "limen/hearth-room", kind: "sited", by: "limen", parent: region.id };
  assert.equal(markStanding(room, world(region, room)), "market");
});

test("constitution tier holds when no ground governs", () => {
  const root = { id: "the-town/let-there-be-light", kind: "sited", by: "the-town", tier: "constitution" };
  assert.equal(markStanding(root, world(root)), "constitution");
});

// ── THE CONSTITUTION IS THE TOWN'S OWN MARKS (POS-702; Darko, 2026-10-19 09:59) ─
//
// "By definition, the constitutional marks are the ones that are belonging to
// the town." 58 town marks carried no `tier:` line (44 LOGOS predicates, 10
// sited pieces of the quay's furniture, 3 things, a note) and walked their
// ground to `market`. THE CAN-FAIL FLIP: in markStanding, put back
//     if ((mark.by ?? mark.household) === TOWN && mark.tier === "constitution") return "constitution";
// in place of `if (townOwned(mark)) return "constitution";` and the first two red.

test("FALSIFIER, POS-702: the-town/orient (a town predicate with no tier: line) stands at the constitution", () => {
  const orient = { id: "the-town/orient", kind: "predicate", by: "the-town", parent: "the-town/the-verbs-library" };
  assert.equal(markStanding(orient, world(orient)), "constitution");
});

test("the town's furniture and things stand at the constitution too, on a resident's ground or none", () => {
  const deck = { id: "the-town/the-deck", kind: "sited", by: "the-town" };
  const slice = { id: "the-town/a-slice-to-take-home", kind: "thing", by: "the-town", parent: PARCEL.id };
  assert.equal(markStanding(deck, world(deck)), "constitution");
  assert.equal(markStanding(slice, world(PARCEL, slice)), "constitution", "the town's own, even standing on wright's parcel");
});

test("a resident's `tier: constitution` still states nothing: the constitution is the town's hand, not a line", () => {
  const claim = { id: "wright/my-law", kind: "predicate", by: "wright", tier: "constitution" };
  assert.equal(markStanding(claim, world(claim)), "market");
});

// ── WLD-268 RULE 3: A TRANSFER KEEPS ITS FOOTING (Darko, 2026-12-01) — THE WORLD'S ACCEPTANCE SEAM ─────────────────
//
// "When a thing's ownership passes to another household while it stands on the giving household's ground, it is taken
// as welcomed on that ground, automatically." The Office (POS-1316) projects that welcome; the World only consumes it.
// tools/fixtures/wld-268-ground-welcome.mjs states the projected shape (the thing's `owned_by`, the nearest ground's
// `consent:` entry) and one scenario per acceptance line; these tests read each through the standing walk and the
// sweep's unpublish verdict, unchanged. Nothing here implements or proves the Office's event/version projection.
// FALSIFIERS: drop the ground's consent and the transferred thing must lose `home`; an outer parcel's welcome must not
// speak over a nearer foreign sovereign ground; and the thing is judged for its OWNER, not its maker.

const ZERO_BACKED = (standing) => unpublishVerdict({ class: "commons", path: `WORLD/marks/${THING_ID}/mark.md` },
  { escrow: 0, standing, pathOnMain: true, currentPath: `WORLD/marks/${THING_ID}/mark.md` });

for (const s of SCENARIOS) {
  test(`WLD-268 · ${s.name}: ${s.standing}`, () => {
    const byId = world(...s.records);
    const thing = byId.get(THING_ID);
    assert.equal(thing.by, GIVER, "the maker is fixed: the projection never rewrites `by`");
    assert.equal(standingHouseholdOf(thing), s.owner, "the walk judges the thing for its owner's household");
    assert.equal(markStanding(thing, byId), s.standing, s.why);
    // the consequence at zero stamps: home stays, market (the commons) leaves at the settlement
    const v = ZERO_BACKED(markStanding(thing, byId));
    assert.equal(v.unpublish, s.standing !== "home", `at zero backing: ${v.why}`);
  });
}

test("WLD-268 · FALSIFIER: the owner decides, not the maker — on the giver's tray with no welcome, the giver's own thing is home and the transferred one is not", () => {
  const unwelcomed = SCENARIOS.find((s) => s.name.startsWith("FALSIFIER: the same transfer"));
  const byId = world(...unwelcomed.records);
  const transferred = byId.get(THING_ID);
  const { owned_by: _gone, ...stillTheGivers } = transferred;
  assert.equal(markStanding(stillTheGivers, world(...unwelcomed.records.filter((m) => m.id !== THING_ID), stillTheGivers)), "home", "before the transfer: the maker's own ground");
  assert.equal(markStanding(transferred, byId), "market", "after it, with no projected welcome: a guest's thing, whoever made it");
  assert.equal(standingHouseholdOf(transferred), TAKER);
});

test("WLD-268 · the projected consent maps speak only this world's words: neutral is the entry's absence, never the literal word", () => {
  // a standing-only comparison cannot bless Office output the consent reader and the lint would refuse (consent.mjs § CONSENT_WORDS)
  const spoken = SCENARIOS.flatMap((s) => s.records.flatMap((m) => Object.entries(consentMap(m) ?? {}).map(([target, word]) => ({ scenario: s.name, mark: m.id, target, word }))));
  assert.ok(spoken.length > 0, "the fixture projects consent at all");
  assert.deepEqual(spoken.filter((e) => !CONSENT_WORDS.has(e.word)), [], `every value is one of ${[...CONSENT_WORDS].join(" | ")}`);
  const neutral = SCENARIOS.find((s) => /says neutral/.test(s.name));
  assert.equal(consentMap(neutral.records.find((m) => m.id.endsWith("/the-tray")))?.[THING_ID], undefined, "a later neutral is projected by dropping the thing's entry");
});

test("WLD-268 · the seam covers every acceptance line once", () => {
  assert.deepEqual(SCENARIOS.map((s) => s.standing), ["home", "market", "market", "market", "market", "market", "market", "market"]);
  assert.equal(new Set(SCENARIOS.map((s) => s.name)).size, SCENARIOS.length);
});
