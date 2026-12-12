// creature-byline.test.mjs — a creature that's gone opens its column as gone, saying how it left (WLD-106).
//
// The 2D column's byline said "out of the Mists, alive in the record" for every creature, the gone ones too
// (WLD-106; found reviewing 3D's column views, postmark-world-3d#2, 2026-10-21). Since POS-781 the office keeps
// a gone creature readable while its record shows something, and says where it is in `presence.now`
// (postmark-office src/creatures-read.mjs § investigateCreature):
//   · still in the fold: `now.state` is "gone back into the Mists (<why>)", "ended at its settlement", "faded",
//     or, living, "out of the Mists" / "here until it is finished" / "here until its fight ends";
//   · out of the fold, its reactions still on record: `now` is `{ unavailable: "<why>" }`, with no state row;
//   · no record at all: a bounce, `{ error: "bounce", code: 404, … }`.
// The byline now reads that answer: the office's own words for how it left, and "alive" only while it is.
//
// The readings below are shaped as that writer shapes them (invented creatures, never a real one).
// The view test runs creatureColumnView's own body (lifted from spectator/viewer.mjs, as home-column.test.mjs
// does) with the real exports it calls: that is the column the page opens.
//
// Flip: in creatureColumnView, put back `byline: "out of the Mists, alive in the record",` and the view test
// reds on the fled, ended and dropped-from-the-fold readings; in creatureByline, drop the `now?.unavailable`
// arm and the dropped-from-the-fold case reds.
//
//   node --test tools/creature-byline.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import * as viewer from "../spectator/viewer.mjs";

const { isCreatureId, creatureColumnFields } = viewer;
const SOURCE = readFileSync(new URL("../spectator/viewer.mjs", import.meta.url), "utf8");
function bodyOf(name) {
  const found = SOURCE.match(new RegExp(`^  function ${name}\\([^\\n]*\\) \\{[\\s\\S]*?^  \\}`, "gm")) ?? [];
  assert.equal(found.length, 1, `source extraction: exactly one ${name}`);
  return found[0];
}

const ID = "creature:wolf-270-1";
const ROW = { id: ID, kind: "wolf", name: "a wolf", x: 10, y: 20 };   // a live token on the page (find: "creature")
const ALIVE = "out of the Mists, alive in the record";
const DROPPED = "it is no longer held in this office's fold (it ended over an hour ago)";
// one investigate answer, shaped as investigateCreature writes it
const reading = (now, extra = {}) => ({ at: 5, inv: { kind: "creature", id: ID, name: "wolf", what_it_is: "a grey wolf",
  presence: { now, last_crossing: { unavailable: "no crossing save holds this creature" } },
  reactions: { shown: 1, rows: [{ to: "inv-kai", verb: "approach", reaction: "snarl", line: "it snarls at inv-kai", at: "2026-10-20T12:00:00.000Z" }] }, ...extra } });
const living = (state) => reading({ at: { x: 10, y: 20 }, state, moods: { nerve: "2 of 3" }, conditions: [], out_since: "2026-10-20T11:00:00.000Z", answered_by: "the record, as of now" });

const CASES = [
  // [what, live row on the page, the reading, the byline]
  ["fled, still in the fold", null, living("gone back into the Mists (fled)"), "gone back into the Mists (fled)"],
  ["fled, the page's token not yet refreshed", ROW, living("gone back into the Mists (fled)"), "gone back into the Mists (fled)"],
  ["ended at its settlement", null, living("ended at its settlement"), "ended at its settlement"],
  ["faded", null, living("faded"), "faded"],
  ["out of the fold, its reactions on record", null, reading({ unavailable: DROPPED }), `gone: ${DROPPED}`],
  ["no record at all (a bounce)", null, { at: 5, inv: { error: "bounce", code: 404, defect: `no creature "${ID}"` } }, "gone from the record"],
  ["living", ROW, living("out of the Mists"), ALIVE],
  ["living, until it is finished", ROW, living("here until it is finished"), ALIVE],
  ["living, until its fight ends", ROW, living("here until its fight ends"), ALIVE],
  ["a live token, its reading not back yet", ROW, null, ALIVE],
  ["a live token, its reading pending", ROW, { at: 0, inv: null, pending: true }, ALIVE],
];

/** creatureColumnView's own body, run against stand-ins: one live row (or none) and one reading. */
function columnFor(row, read) {
  const context = vm.createContext({
    isCreatureId, creatureColumnFields, creatureByline: viewer.creatureByline,
    liveCreatures: new Map(row ? [[row.id, row]] : []), creatureReads: new Map(read ? [[ID, read]] : []), loadCreatureReading: () => {},
    sceneRoomId: null, byId: new Map(), pointInRect: () => false, rect: () => null,
    markIdentity: (m) => m.id, isSpectating: () => true, walkState: { walkers: [] }, state: { cam: { x: 0, y: 0 }, handle: null },
  });
  vm.runInContext(bodyOf("creatureColumnView"), context);
  return context.creatureColumnView(ID);
}

test("THE PAGE: a creature's column says gone, and how, when the office says so; alive only while it is", () => {
  for (const [what, row, read, byline] of CASES) {
    const view = columnFor(row, read);
    assert.ok(view, `the page opens a column (${what})`);
    assert.equal(view.byline, byline, `${what}: the byline is the office's answer, not "${ALIVE}" for a creature that's gone`);
  }
});

test("creatureByline: the office's words for how it left, and alive only for a living state or a live token not yet read", () => {
  assert.equal(typeof viewer.creatureByline, "function", "creatureByline is exported, for 3D to take at reconvergence (WLD-105)");
  for (const [what, row, read, byline] of CASES) assert.equal(viewer.creatureByline(row, read), byline, what);
  // a gone state is the office's word, never one guessed: a state it doesn't name as gone stays alive
  assert.equal(viewer.creatureByline(ROW, living("somewhere new")), ALIVE, "an unknown living word is not turned into gone");
  assert.equal(viewer.creatureByline(ROW, { at: 5, inv: { error: "bounce" } }), ALIVE, "a bounce beside a live token is not called gone (the token is the fresher word)");
});
