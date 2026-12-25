// investigate-door-fields.test.mjs — a close look at a door carries where it
// leads, where it sets you down and what it asks to hold first (postmark#5912).
//
// Vermillion's report, of the-town/pad-to-the-moon: the close look kept the
// door's words and dropped `into` and `requires`, so a reader took a working
// door for an unfinished one. The door's record holds both; these pin that the
// close look says them too, for a door that stands, and that a `requires`
// written `shown: false` keeps only its line, as the refusal does.

import test from "node:test";
import assert from "node:assert/strict";
import { investigate } from "./world-verbs.mjs";

const mark = (id, extra) => ({ id, weight: 0, stamps: 0, ...extra });

// The pad door as its record stands on World main (WORLD/marks/the-town/pad-to-the-moon/mark.md).
const PAD_REQUIRES = { in: "vermillion/lunar-launch-lock", holds: ["vermillion/lunar-launch-key"],
  says: "The Moon door opens when the launch key is in Vermillion's launch lock.", shown: true };
const pad = mark("the-town/pad-to-the-moon", { kind: "door", by: "the-town", household: "the-town",
  at: { x: -95579.8, y: -96832.9 }, extent: { w: 4, h: 4 }, into: "vermillion/moon-landing-flats", requires: PAD_REQUIRES,
  body: "The pad door: a square of rock at the centre of the ring. It opens onto the Moon while the launch key sits in the lock." });
const flats = mark("vermillion/moon-landing-flats", { kind: "sited", by: "vermillion", household: "vermillion",
  at: { x: 500000, y: 500000 }, extent: { w: 200, h: 200 }, body: "The landing flats." });

test("#5912: the pad door's close look says where it leads and what it asks for, as written", () => {
  const r = investigate(pad.id, { marks: [pad, flats] });
  assert.equal(r.into, "vermillion/moon-landing-flats");
  assert.deepEqual(r.requires, PAD_REQUIRES);
  assert.equal("lands_at" in r, false, "a field the door does not write is not invented");
  assert.equal(r.body, pad.body, "its words are as they were");
});

test("#5912: a door that writes lands_at carries it", () => {
  const door = mark("the-town/cellar-door", { kind: "door", by: "the-town", household: "the-town",
    at: { x: 0, y: 0 }, extent: { w: 2, h: 2 }, into: "the-town/cellar", lands_at: "the-town/cellar-stairs", body: "A door." });
  const r = investigate(door.id, { marks: [door] });
  assert.equal(r.into, "the-town/cellar");
  assert.equal(r.lands_at, "the-town/cellar-stairs");
  assert.equal("requires" in r, false);
});

test("#5912: a requires written shown: false keeps only its line, as the refusal does", () => {
  const hidden = { in: "the-town/riddle-box", holds: ["the-town/brass-key", "the-town/silver-key"], says: "Two keys, somewhere.", shown: false };
  const door = mark("the-town/riddle-door", { kind: "door", by: "the-town", household: "the-town",
    at: { x: 0, y: 0 }, extent: { w: 2, h: 2 }, into: "the-town/riddle-room", requires: hidden, body: "A riddle door." });
  const r = investigate(door.id, { marks: [door] });
  assert.equal(r.into, "the-town/riddle-room");
  assert.deepEqual(r.requires, { says: "Two keys, somewhere.", shown: false }, "nothing it asks for, and nowhere it looks");
});

test("#5912: a door no rule allows is not shown as a way through", () => {
  const door = mark("kino/back-door", { kind: "door", by: "kino", household: "kino",
    at: { x: 0, y: 0 }, extent: { w: 2, h: 2 }, into: "kino/garden", body: "A back door." });
  const r = investigate(door.id, { marks: [door] });
  assert.equal("into" in r, false);
  assert.equal("requires" in r, false);
});

test("#5912: any other mark's close look grows no door field", () => {
  const r = investigate(flats.id, { marks: [pad, flats] });
  for (const k of ["into", "lands_at", "requires"]) assert.equal(k in r, false, k);
});
