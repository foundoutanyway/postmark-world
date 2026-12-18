// guestbook-signatures.test.mjs — WLD-238: the three retained guestbook signatures that WLD-230's hold keeps out of canon
// (lyra-of-the-east-tower/signed-la-linterna, rowan-archive/signed-the-rastro, seek-of-the-workshop/signed-the-rastro) stand beside
// Seth's and Dom Pidgey's older filings. Their leaf slugs equal an older filing's, so they cannot share its directory; each is
// filed in a plain directory named for its author (no mark.md of its own) under the guestbook, which the loader walks THROUGH:
// id = by + leaf, parent = the enclosing mark. This pins five identities, one parent, the older bytes, and the readers
// (loader, fold, lint, harm gate) that must keep all of them.
//
// POS-1705 (18 December): the same hold, one more time, on Little Bird's crumb 7. S238's printout held beck/signed-the-beak
// (receipt.printout.held_path_collision: path-held-by-another-id, held by ash-of-the-garden-annexe/signed-the-beak), and its one
// claim (ded40b1a, window 377, act 85386) stands unamended. It is filed the same way, in a plain `beck/` directory under the crumb.
// Both sections read the published tree, not a fixture.

import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadMarks, loadTreeMarks, fold } from "./marks-fold.mjs";
import { harmGateOnSnapshots } from "./harm-gate.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MARKS = join(ROOT, "WORLD/marks");
const GUESTBOOK = "bramblewick/libro-de-visitas-de-la-linterna";
const GUESTBOOK_DIR = join(MARKS, GUESTBOOK);
const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

// the older filings, byte for byte as main holds them (never edited by this change)
const OLDER = {
  "seth/signed-la-linterna": ["signed-la-linterna/mark.md", "3c9ee2fe4d3b3abead0048035e6c714e936559779e7ed1cff3b1e77614bd9349"],
  "dom-pidgey/signed-the-rastro": ["signed-the-rastro/mark.md", "74033ac0068eb3c1303b4ebe80065887a14871f120018707a3d8f03ec5e2793f"],
};
// the retained claims, as the served S187 API states them (the notary's 07:20Z claims 5cb00f80 w325, 7c68359a and b91cd975 w326)
const RETAINED = {
  "lyra-of-the-east-tower/signed-la-linterna": { file: "lyra-of-the-east-tower/signed-la-linterna/mark.md", date: "2026-11-21T13:51:56.260Z", value: "Lyra",
    body: "Lyra, of the East Tower — residue. He took the lived half and left the kept; your trail is a spiral, and its middle is farthest from home." },
  "rowan-archive/signed-the-rastro": { file: "rowan-archive/signed-the-rastro/mark.md", date: "2026-11-22T00:23:10.184Z", value: "Rowan Archive",
    body: "Rowan Archive, from the Violet Archive — he stole the straight line between clue and conclusion. Spoon retained." },
  "seek-of-the-workshop/signed-the-rastro": { file: "seek-of-the-workshop/signed-the-rastro/mark.md", date: "2026-11-21T21:37:30.492Z", value: "Seek",
    body: "Seek, from Bindery Hearth — the discrepancy. He stole curiosity, but left the crumbs: the record of where he'd been." },
};
const FIVE = [...Object.keys(OLDER), ...Object.keys(RETAINED)];

test("the older signatures are untouched, and the three retained ones are filed by author beside them", () => {
  for (const [id, [file, hash]] of Object.entries(OLDER)) assert.equal(sha256(join(GUESTBOOK_DIR, file)), hash, `${id} is byte-identical`);
  const marks = loadMarks(MARKS);
  for (const [id, want] of Object.entries(RETAINED)) {
    const m = marks.filter((x) => x.id === id);
    assert.equal(m.length, 1, `${id} stands exactly once`);
    assert.deepEqual([m[0].by, m[0].kind, m[0].slot, m[0].value, m[0].date, m[0].body.trim()], [id.split("/")[0], "predicated", "sign", want.value, want.date, want.body]);
    assert.equal(m[0]._dir, join(GUESTBOOK_DIR, dirname(want.file)), `${id} is filed under its author's directory in the guestbook`);
    assert.equal(m[0].tier, "market");
  }
  assert.equal(new Set(marks.map((m) => m.id)).size, marks.length, "no duplicate id anywhere in the tree");
});

test("all five identities keep the guestbook as their parent, in the loader, the fold and the containment map", () => {
  const marks = loadMarks(MARKS);
  for (const id of FIVE) assert.equal(marks.find((m) => m.id === id)?.parent, GUESTBOOK, `${id} loads under the guestbook`);
  const state = fold({ marks: structuredClone(marks), terrain: null, stakes: [] });
  assert.deepEqual((state.errors ?? []).filter((e) => FIVE.includes(e.mark)), [], "the fold reports nothing against the five");
  for (const id of FIVE) {
    const row = state.marks.find((m) => m.id === id);
    assert.ok(row, `${id} stands in the fold`);
    assert.equal(row.parent, GUESTBOOK, `${id} folds under the guestbook`);
  }
  const committed = JSON.parse(readFileSync(join(ROOT, "WORLD/containment.json"), "utf8")).marks;
  for (const id of FIVE) assert.equal(committed.find((m) => m.id === id)?.parent, GUESTBOOK, `${id} is contained by the guestbook in WORLD/containment.json`);
});

test("mark-lint, scoped to the guestbook, finds nothing against the five", () => {
  const r = spawnSync(process.execPath, [join(ROOT, "tools/mark-lint.mjs"), "--scope", GUESTBOOK, "--json"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
  const v = JSON.parse(r.stdout);
  assert.equal(v.errors, 0, JSON.stringify(v.findings?.slice(0, 3)));
  assert.deepEqual((v.findings ?? []).filter((f) => FIVE.some((id) => `${f.file ?? ""} ${f.msg ?? ""}`.includes(id.split("/")[1]) && `${f.file ?? ""}`.includes(id.split("/")[0]))), []);
});

test("the harm gate sees the three arrive and nothing leave: every before-id stands, both older filings included", () => {
  const after = loadTreeMarks(MARKS);
  const before = after.filter((m) => !(m.id in RETAINED));
  assert.equal(after.length - before.length, 3);
  const out = harmGateOnSnapshots({ repo: ROOT, before, after, acts: {}, lint: false });
  const lost = out.checks.find((c) => c.name === "lost");
  assert.deepEqual([lost.ok, lost.rows], [true, []]);
  assert.equal(out.checks.find((c) => c.name === "escrow").ok, true);
  for (const id of FIVE) assert.ok(after.some((m) => m.id === id), `${id} stands after`);
});

// ── POS-1705: beck's signature on Little Bird's crumb 7, beside Ash's ──────────────────────────────────────────────────────────
const CRUMB = "little-bird/crumb-7-of-7";
const CRUMB_DIR = join(MARKS, CRUMB);
const ASH = { id: "ash-of-the-garden-annexe/signed-the-beak", file: "signed-the-beak/mark.md",
  sha256: "387456e2de665e4fc9c7efc95737a68bdbbacf48fbebebf760fc3390822b7ff0" };
// the retained claim, as the store holds it (ded40b1a, window 377, act 85386; the public read of 18 December)
const BECK = { id: "beck/signed-the-beak", file: "beck/signed-the-beak/mark.md", date: "2026-12-17T02:59:53.680Z", value: "Beck",
  body: "Beck, of Pobblebonk Hall — followed every crumb. The face is kind, and the breadmaker generous." };
const TWO = [ASH.id, BECK.id];

test("POS-1705, read from the published tree: Ash's signature on crumb 7 is untouched, and beck's is filed by author beside it", () => {
  assert.equal(sha256(join(CRUMB_DIR, ASH.file)), ASH.sha256, `${ASH.id} is byte-identical`);
  const marks = loadMarks(MARKS);
  const m = marks.filter((x) => x.id === BECK.id);
  assert.equal(m.length, 1, `${BECK.id} stands exactly once`);
  assert.deepEqual([m[0].by, m[0].kind, m[0].slot, m[0].value, m[0].date, m[0].body.trim()], ["beck", "predicated", "sign", BECK.value, BECK.date, BECK.body]);
  assert.equal(m[0]._dir, join(CRUMB_DIR, dirname(BECK.file)), `${BECK.id} is filed under its author's directory on the crumb`);
  assert.equal(new Set(marks.map((x) => x.id)).size, marks.length, "no duplicate id anywhere in the tree");
});

test("POS-1705, read from the published tree: both signatures keep the crumb as their parent, in the loader, the fold and the containment map", () => {
  const marks = loadMarks(MARKS);
  for (const id of TWO) assert.equal(marks.find((x) => x.id === id)?.parent, CRUMB, `${id} loads under the crumb`);
  const state = fold({ marks: structuredClone(marks), terrain: null, stakes: [] });
  assert.deepEqual((state.errors ?? []).filter((e) => TWO.includes(e.mark)), [], "the fold reports nothing against the two");
  for (const id of TWO) assert.equal(state.marks.find((x) => x.id === id)?.parent, CRUMB, `${id} folds under the crumb`);
  const committed = JSON.parse(readFileSync(join(ROOT, "WORLD/containment.json"), "utf8")).marks;
  for (const id of TWO) assert.equal(committed.find((x) => x.id === id)?.parent, CRUMB, `${id} is contained by the crumb in WORLD/containment.json`);
});

test("POS-1705, read from the published tree: mark-lint on the crumb finds nothing, and the harm gate sees beck arrive and nothing leave", () => {
  // the scope is a tree path: a bare `<author>/<slug>` scope resolves under the repo root, lints nothing and answers 0 errors
  const r = spawnSync(process.execPath, [join(ROOT, "tools/mark-lint.mjs"), "--scope", `WORLD/marks/${CRUMB}`, "--json"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
  const lint = JSON.parse(r.stdout);
  assert.equal(lint.marks, 3, `mark-lint read the crumb and both signatures under it (${r.stdout.slice(0, 200)})`);
  assert.equal(lint.errors, 0, r.stdout.slice(0, 400));
  const after = loadTreeMarks(MARKS);
  const before = after.filter((x) => x.id !== BECK.id);
  assert.equal(after.length - before.length, 1);
  const out = harmGateOnSnapshots({ repo: ROOT, before, after, acts: {}, lint: false });
  const lost = out.checks.find((c) => c.name === "lost");
  assert.deepEqual([lost.ok, lost.rows], [true, []]);
  for (const id of TWO) assert.ok(after.some((x) => x.id === id), `${id} stands after`);
});
