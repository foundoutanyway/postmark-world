// holder-carriage.test.mjs — POS-1558: the fold carries a holder's declared `accepts`, `keeps` and `accepts_shown`.
//   node --test tools/holder-carriage.test.mjs
//
// LOGOS/classes.md (on `thing`): "So do `accepts` and `keeps` … `accepts` (sovereign, default none) lists by id the
// marks it takes in, and a give of anything else into it is refused at the door; `keeps` (sovereign, default false)
// means what goes in stays, and nothing is taken back out, by anyone. And `accepts_shown` (sovereign, default true …)".
// The office's give and take doors read them off this fold's rows (postmark-office src/holding-law.mjs § holdingOf:
// a mark's own field counts only where it is present). At S226 the fold emitted none of the three, so every holder
// that declared them published as the defaults: four `accepts`, three `keeps` and three `accepts_shown` declarations
// across four marks were gone from the compiled state.
//
// THE BEFORE-FIXTURE is the S226 pair itself (tools/pos-1558-wolf-knight-fixture.mjs, copied from git objects): the
// wolf knight's record and S226's compiled row for it. Its `keeps: true` is the record's word, never edited here; the
// explicit-false and unwritten cases below are their own invented marks, labelled as controls.
//
// THE FALSIFIER: the fold-carriage tests fail on the pre-fix fold (the row grows no `accepts`/`keeps`/`accepts_shown`
// key), and the controls fail if the repair invents a key a record never wrote or loses an explicit false.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fold, parseRecord } from "./marks-fold.mjs";
import { S226, WOLF_KNIGHT_ID, WOLF_KNIGHT_KEY, WOLF_KNIGHT_RAW, WOLF_KNIGHT_S226_ROW } from "./pos-1558-wolf-knight-fixture.mjs";

const FIELDS = ["accepts", "keeps", "accepts_shown"];
const ROOT = { id: "the-town/let-there-be-light", kind: "sited", by: "the-town", tier: "constitution", at: { x: 0, y: 0 }, extent: { w: 320000, h: 320000 }, body: "light" };
const rec = (text, id, at) => ({ ...parseRecord(text, id), id, household: id.split("/")[0], ...(at ? { at, extent: { w: 1, h: 1 } } : {}) });
const folded = (marks) => {
  const s = fold({ marks: [ROOT, ...marks], terrain: { features: [] }, stakes: [], tick: 1 });
  // the published form: what JSON.stringify writes into world-state.json (an undefined field is no key at all)
  return Object.fromEntries(s.marks.map((m) => [m.id, JSON.parse(JSON.stringify(m))]));
};
const wolf = () => rec(WOLF_KNIGHT_RAW, WOLF_KNIGHT_ID);

test(`the before-fixture (${S226.tag} ${S226.sha.slice(0, 8)}): the wolf knight's record declares all three, and the compiled row carries none of them`, () => {
  const r = wolf();
  assert.deepEqual(r.accepts, [WOLF_KNIGHT_KEY], "the record's accepts list, parsed whole");
  assert.equal(r.keeps, "true", "the record's keeps, in the parser's own spelling");
  assert.equal(r.accepts_shown, "false", "and its explicit accepts_shown: false");
  for (const f of FIELDS) assert.ok(!(f in WOLF_KNIGHT_S226_ROW), `${S226.tag}'s compiled row has no ${f}: the omission this repairs`);
  // the omission is these three alone: the row does carry the holding words the fold already knew
  assert.deepEqual([WOLF_KNIGHT_S226_ROW.holder, WOLF_KNIGHT_S226_ROW.capacity, WOLF_KNIGHT_S226_ROW.portable], ["true", 1, "false"]);
});

test("the fold carries them as the record says them: the accepts list, keeps: true and the explicit accepts_shown: false", () => {
  const row = folded([wolf()])[WOLF_KNIGHT_ID];
  assert.ok(row, "the wolf knight publishes");
  assert.deepEqual(row.accepts, [WOLF_KNIGHT_KEY], "accepts: only the hall of keepers' key");
  assert.equal(row.keeps, "true", "keeps: what goes in stays");
  assert.equal(row.accepts_shown, "false", "accepts_shown: an explicit false survives, not dropped for the default");
  // and every field S226 did carry for it comes out as S226 had it (the fold's own derived fields aside)
  for (const k of ["kind", "by", "date", "at", "extent", "body", "holder", "capacity", "portable"])
    assert.deepEqual(row[k], WOLF_KNIGHT_S226_ROW[k], `${k} unchanged from ${S226.tag}`);
});

test("CONTROLS (invented marks, not the fixture): an explicit keeps: false and an empty accepts list are carried; a field nobody wrote never appears", () => {
  const open = rec("---\nkind: thing\nby: sb-ash\nholder: true\ncapacity: 3\naccepts: []\nkeeps: false\naccepts_shown: true\n---\nAn open bowl that takes nothing in.", "sb-ash/an-open-bowl", { x: 206, y: -352 });
  const box = rec("---\nkind: thing\nby: sb-ash\nholder: true\ncapacity: 4\n---\nA tin box.", "sb-ash/a-tin-box", { x: 208, y: -352 });
  const pebble = rec("---\nkind: thing\nby: sb-ash\n---\nA pebble.", "sb-ash/a-pebble", { x: 210, y: -352 });
  const out = folded([open, box, pebble]);
  assert.deepEqual(out["sb-ash/an-open-bowl"].accepts, [], "an empty allow-list is a list, kept as []");
  assert.equal(out["sb-ash/an-open-bowl"].keeps, "false", "an explicit keeps: false is carried, not left to the default");
  assert.equal(out["sb-ash/an-open-bowl"].accepts_shown, "true");
  for (const id of ["sb-ash/a-tin-box", "sb-ash/a-pebble", ROOT.id])
    for (const f of FIELDS) assert.ok(!(f in out[id]), `${id} wrote no ${f}, and its row grows no ${f} key (the default stays the law's)`);
  // the holding words the fold already carried are untouched by the repair
  assert.deepEqual([out["sb-ash/a-tin-box"].holder, out["sb-ash/a-tin-box"].capacity], ["true", 4]);
});

test("a world whose records declare none of them serializes exactly as before: no key, anywhere", () => {
  const box = rec("---\nkind: thing\nby: sb-ash\nholder: true\ncapacity: 4\nopen: false\nportable: false\n---\nA tin box.", "sb-ash/a-tin-box", { x: 208, y: -352 });
  const text = JSON.stringify(fold({ marks: [ROOT, box], terrain: { features: [] }, stakes: [], tick: 1 }).marks);
  for (const f of FIELDS) assert.ok(!text.includes(`"${f}"`), `no "${f}" key in a fold whose records wrote none`);
});
