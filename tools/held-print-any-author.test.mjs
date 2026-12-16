// held-print-any-author.test.mjs — what a hand-off is (mark-kind.mjs § handOffOnly): a held thing changes hands, or is set down with a fresh
// place, and nothing else about it changes. The settlement reads this one predicate wherever a hold prints.
//
// WLD-234: the sweep this file once drove is retired; this file whole, its sweep-driven tests included, is kept at
// _archived/tools/held-print-any-author.test.mjs. What the settlement prints for a held thing is now the notary's printout (POS-1025).

import test from "node:test";
import assert from "node:assert/strict";
import { handOffOnly } from "./mark-kind.mjs";

test("4. handOffOnly: a hand-off, and nothing wider", () => {
  const placed = { kind: "sited", by: "the-town", date: "2026-10-01", class: "thing", at: { x: 1, y: 2 }, extent: { w: 1, h: 1 }, body: "x" };
  const held = { kind: "sited", by: "the-town", date: "2026-10-01", class: "thing", held_by: "sb-ash", body: "x" };
  assert.equal(handOffOnly(placed, held), true, "into hands: the place leaves");
  assert.equal(handOffOnly(held, { ...held, held_by: "sb-bram" }), true, "hand to hand");
  assert.equal(handOffOnly(held, { ...placed, at: { x: 5, y: 6 } }), true, "out of hands: a fresh place");
  assert.equal(handOffOnly(placed, { ...placed, owned_by: "sb-ash" }), true, "an owner stamped on, the place untouched");
  assert.equal(handOffOnly(placed, { ...placed, owned_by: "sb-ash", at: { x: 9, y: 9 } }), false, "an owner stamped on with the place moved");
  assert.equal(handOffOnly(placed, { ...placed, at: { x: 9, y: 9 } }), false, "a move on the ground");
  assert.equal(handOffOnly(placed, { ...held, body: "y" }), false, "new words");
  assert.equal(handOffOnly(placed, { ...held, date: "2026-10-02" }), false, "any other field");
  assert.equal(handOffOnly(null, held), false, "a mark main does not hold");
  const facts = { claimed_at: "2026-09-01", footprints: [{ since: "2026-09-01", at: { x: 1, y: 2 }, extent: { w: 1, h: 1 } }] };
  assert.equal(handOffOnly(placed, { ...held, ...facts }), true, "into hands, printed with the store's facts (POS-571)");
  assert.equal(handOffOnly(placed, { ...placed, ...facts }), false, "the facts alone move no hand");
  assert.equal(handOffOnly(placed, { ...held, ...facts, body: "y" }), false, "and excuse no new words");
});
