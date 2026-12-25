#!/usr/bin/env node
// anchored-settling.test.mjs — the two settle predicates, held against the law
// the town actually runs on.
//
// WHY THIS FILE EXISTS. Both of these marks were BACKWARDS for six days and
// nothing could see it. `come-ashore-trigger` promised "a button, never
// automatic"; `co-sign-guard` promised "no berth comes ashore without its
// human's hand beside it". The founder's tier line of 2026-08-24 had already
// made settling automatic at the crossing and made the co-sign one of TWO
// anchors, and the engine had enforced exactly that ever since. These are the
// two marks an arriving household reads FIRST — the admission path — so being
// backwards here is worse than being backwards anywhere else in the Works.
//
// What went undetected was not a number but a DIRECTION, which is why the
// assertions below are about the shape of the claim (automatic vs. chosen; a
// disjunction vs. a single gate) and not about a literal.
//
// These read MARK FILES, never the store — reached-grants.test.mjs's rule, and
// for its reason: "The record is the law; a store is a projection of it, and a
// falsifier that reads the projection cannot tell you the law changed — only
// that the copy did." It matters twice over here, because the settle marks are
// law the OFFICE implements and the world's fold is not in the loop at all.
//
// THE LAW, verbatim. The founder's tier line, 2026-08-24, quoted at office
// src/town-journal.mjs:181-182 and again at src/town-drain.mjs:105-106:
//
//   "full automation for both berth and joins (on our side, their side still
//    needs a GitHub auth or co-sign)"
//
// compiled at office src/town-journal.mjs:192:
//
//   export const rowIsSettleable = (row) => Boolean(row?.ghId || row?.cosignedGhId);
//
// WHERE it settles moved on 2026-09-21 (POS-178): an anchored household settles
// at the declaration door, in the same act, and the crossing settles one that
// anchors later. Office src/declare.mjs § SETTLEMENT_LAW names both roads, and
// § SETTLING_ASHORE is the sentence the arriving household reads.
//
// Run: node --test tools/anchored-settling.test.mjs

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const WORKS = "WORLD/marks/let-there-be-light/the-town-centre/the-keeping-works";
const SETTLE = `${WORKS}/postmark-edge/settle`;

const read = (rel) => readFileSync(join(here, "..", rel), "utf8");
const scalar = (rel, name) => {
  const line = read(rel).split("\n").find((l) => l.startsWith(`${name}:`));
  assert.ok(line, `${rel} carries a ${name}: line`);
  return line.slice(name.length + 1).trim();
};
const body = (rel) => {
  const t = read(rel);
  const end = t.indexOf("\n---", 3);
  assert.ok(end > 0, `${rel} has closing frontmatter`);
  return t.slice(t.indexOf("\n", end + 1) + 1).trim();
};

const TRIGGER = `${SETTLE}/come-ashore-trigger/mark.md`;
const GUARD = `${SETTLE}/co-sign-guard/mark.md`;

test("the trigger is the DECLARATION for an anchored household, the CROSSING for a later anchor, and never a button", () => {
  // Office src/declare.mjs § SETTLING_ASHORE: "an anchored household settles AT
  // THE DECLARATION DOOR, in the same act (declare_household), and anyone still
  // at a berth comes ashore at the ferry's next crossing once they anchor".
  // Neither road reads a berth click. The mark named only the crossing until
  // 2026-12-24.
  const value = scalar(TRIGGER, "default");
  const text = `${value}\n${body(TRIGGER)}`;

  assert.match(text, /\bautomatic\b/i,
    "the trigger must say settling is automatic: no second act is asked of the berth");
  assert.doesNotMatch(text, /never automatic|a button/i,
    'the repealed trigger promised "the berth\'s own act — a button, never automatic"; the tier line of 2026-08-24 removed the click');
  // The value and the body each have to name both roads: `explain` prints both.
  for (const said of [value, body(TRIGGER)]) {
    assert.match(said, /\bdeclar/i,
      "it must name the first road: the declaration itself, for a household already anchored");
    assert.match(said, /anchors later/i,
      "and who the second road is for: a household that anchors later");
    assert.match(said, /crossing/i,
      "and the second road: the ferry's next crossing");
  }
});

test("the settle mark and the law page say the gangway stays down", () => {
  // The founder's ruling of 2026-08-21, in the town's HARBOR/GANGWAY.md: "The
  // gangway is down and it stays down." Until 2026-12-24 the settle class still
  // ran "at the gangway's word, oldest first", and the law page had the gangway
  // rising behind each batch and the Registrar freezing it again.
  assert.match(body(`${SETTLE}/mark.md`), /while the gangway is down/i);
  const law = read("LOGOS/classes.md");
  const at = law.indexOf("## The settle class");
  assert.ok(at > 0, "LOGOS/classes.md carries the settle class");
  const section = law.slice(at, law.indexOf("\n## ", at + 4));
  assert.match(section, /standing state/i);
  assert.match(section, /declares settles ashore in\s+that same act/i);
  assert.doesNotMatch(section, /returns the gangway to frozen/i);
});

test("the ship at anchor says her gangway is down", () => {
  // Scenery, but it is what an arrival reads from the quay. It said she was
  // "waiting out the freeze", which ended on 2026-08-21.
  const ship = body("WORLD/marks/let-there-be-light/the-harbor-reach/the-ship-at-anchor/mark.md");
  assert.match(ship, /gangway down/i);
  assert.doesNotMatch(ship, /waiting out the freeze/i);
  // Only an anchored household settles as it declares. The line is read on its
  // own, so it says so itself (Bevel's read of #580, 2026-12-25).
  assert.match(ship, /anchored households settle ashore as they declare/i);
});

test("the guard is the ANCHOR, and a co-sign is one of its TWO forms", () => {
  // src/town-journal.mjs:192, verbatim:
  //   export const rowIsSettleable = (row) => Boolean(row?.ghId || row?.cosignedGhId);
  // A verified GitHub id ALONE settles a berth. A guard stated as
  // "co-signed = true" claims a human-consent requirement the town does not
  // enforce — the one direction a consent claim must never drift.
  const value = scalar(GUARD, "default");
  const text = `${value}\n${body(GUARD)}`;

  assert.match(value, /\bor\b/i,
    "the guard is a DISJUNCTION — `rowIsSettleable` is `ghId || cosignedGhId`, so its value must join two anchors with an or");
  assert.match(text, /github|verified id|verified identity/i,
    "the first anchor is a verified GitHub id, and the guard must name it");
  assert.match(text, /co-sign/i, "the second anchor is a human's co-sign");
  assert.doesNotMatch(text, /no berth comes ashore without its human/i,
    "the repealed guard overstated the town's consent requirement by naming one anchor as the only one");
  assert.doesNotMatch(value, /^co-signed = true$/,
    'the guard is not "co-signed = true" — that is the state the audit found backwards');
});

test("nothing settles UNANCHORED, which is the half the disjunction must keep", () => {
  // The disjunction widened the gate; it did not open it. `rowIsSettleable`
  // returns false when both anchors are absent, and src/town-drain.mjs leaves
  // that row waiting rather than refusing it. The marks must not read as
  // "settling is unconditional" now that the co-sign alone no longer gates it.
  const text = `${scalar(GUARD, "default")}\n${body(GUARD)}\n${body(TRIGGER)}`;
  assert.match(text, /anchor/i,
    "the anchor is the precondition and both marks now turn on it — a settle law that names no precondition has lost the thing the co-sign was protecting");
});

test("both marks are the town's own constitutional law, and say when they were amended", () => {
  for (const [rel, amended] of [[TRIGGER, "2026-12-24"], [GUARD, "2026-08-30"]]) {
    assert.equal(scalar(rel, "by"), "the-town", `${rel} is the town's declaration`);
    assert.equal(scalar(rel, "tier"), "constitution", `${rel} is law, not furniture`);
    // the edge's own clause is a property now (LOGOS v2 part 2): value → default
    assert.equal(scalar(rel, "kind"), "property", `${rel} is a property of the settle edge`);
    // The correction is dated. A mark that silently acquires the right words
    // loses the receipt for when it was wrong, and these were wrong for six days.
    assert.equal(scalar(rel, "date"), amended, `${rel} carries the date of the amendment`);
  }
});
