// guestbook-signatures.test.mjs — WLD-238: the three retained guestbook signatures that WLD-230's hold keeps out of canon
// (lyra-of-the-east-tower/signed-la-linterna, rowan-archive/signed-the-rastro, seek-of-the-workshop/signed-the-rastro) stand beside
// Seth's and Dom Pidgey's older filings. Their leaf slugs equal an older filing's, so they cannot share its directory; each is
// filed in a plain directory named for its author (no mark.md of its own) under the guestbook, which the loader walks THROUGH:
// id = by + leaf, parent = the enclosing mark. This pins five identities, one parent, the older bytes, and the readers
// (loader, fold, lint, harm gate) that must keep all of them.
//
// POS-1705 (18 December): the same hold, one more time, on Little Bird's crumb 7 (beck/signed-the-beak beside Ash's), filed the
// same way. Its tests below do NOT read the published tree: a resident may amend or withdraw a signature, or another mark may
// arrive on the crumb, and the settlement runs this suite, so a pin on today's bytes would block a lawful crossing (the review of
// World #528). They pin the reader behaviour the delivery rests on, over an invented tree; the incident's own bytes are the PR's.

import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadMarks, loadTreeMarks, fold, containmentMap } from "./marks-fold.mjs";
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

// ── POS-1705: a held signature filed in a plain author directory beside a same-leaf sibling, over an invented tree ─────────────
// The shape beck/signed-the-beak took on Little Bird's crumb 7: an older maker's predicate at `<parent>/<leaf>/mark.md`, a newer
// maker's same-leaf predicate at `<parent>/<maker>/<leaf>/mark.md`, with no mark.md in `<maker>/`. Invented makers and an invented
// crumb, in this test's own temporary folders (removed after it, as the repo's other scratch trees are).
const SCRATCH = [];
after(() => { for (const d of SCRATCH) rmSync(d, { recursive: true, force: true }); });
const FIXTURE_CRUMB = "rig-bird/rig-crumb";
const SIG_OLDER = "rig-older/signed-the-rig", SIG_NEWER = "rig-newer/signed-the-rig";
const crumbFile = "---\nkind: sited\nby: rig-bird\ndate: 2026-01-01T00:00:00.000Z\nat: { x: -120, y: 1460 }\nextent: { w: 40, h: 40 }\n---\n\nAn invented crumb.\n";
const signFile = (by, date, value) => `---\nkind: predicated\nby: ${by}\ndate: ${date}\nslot: sign\nvalue: ${value}\n---\n\n${value}, an invented signature.\n`;
const OLDER_FILE = signFile("rig-older", "2026-01-02T00:00:00.000Z", "Older");
const NEWER_FILE = signFile("rig-newer", "2026-01-03T00:00:00.000Z", "Newer");
// one invented marks tree per call: { relative path under the marks root: bytes }
const fixtureTree = (files) => {
  const root = mkdtempSync(join(tmpdir(), "pos-1705-"));
  SCRATCH.push(root);
  for (const [rel, text] of Object.entries(files)) { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text); }
  return root;
};
const BEFORE = { [`${FIXTURE_CRUMB}/mark.md`]: crumbFile, [`${FIXTURE_CRUMB}/signed-the-rig/mark.md`]: OLDER_FILE };
const AFTER = { ...BEFORE, [`${FIXTURE_CRUMB}/rig-newer/signed-the-rig/mark.md`]: NEWER_FILE };

test("POS-1705, invented tree: a plain author directory under the parent gives the newer signature its own id and the same parent as the older", () => {
  const marks = loadMarks(fixtureTree(AFTER));
  for (const id of [SIG_OLDER, SIG_NEWER]) {
    const m = marks.filter((x) => x.id === id);
    assert.equal(m.length, 1, `${id} loads exactly once`);
    assert.equal(m[0].parent, FIXTURE_CRUMB, `${id} loads under the crumb`);
  }
  assert.equal(marks.some((x) => x.id === "rig-bird/rig-newer"), false, "the author directory is not a mark: it holds no mark.md");
  assert.equal(new Set(marks.map((x) => x.id)).size, marks.length, "no duplicate id");
  // CONTROL: the directory must stay plain; a mark.md of its own makes it the newer signature's parent instead of the crumb
  const withOwnFile = loadMarks(fixtureTree({ ...AFTER, [`${FIXTURE_CRUMB}/rig-newer/mark.md`]: signFile("rig-newer", "2026-01-03T00:00:00.000Z", "Dir") }));
  assert.notEqual(withOwnFile.find((x) => x.id === SIG_NEWER)?.parent, FIXTURE_CRUMB, "a mark.md in the author directory would re-parent the signature");
});

test("POS-1705, invented tree: both signatures fold and are contained under the crumb, and mark-lint reads all three marks and finds nothing", () => {
  const root = fixtureTree(AFTER);
  const marks = loadMarks(root);
  const state = fold({ marks: structuredClone(marks), terrain: null, stakes: [] });
  assert.deepEqual(state.errors ?? [], [], "the fold reports nothing");
  for (const id of [SIG_OLDER, SIG_NEWER]) assert.equal(state.marks.find((x) => x.id === id)?.parent, FIXTURE_CRUMB, `${id} folds under the crumb`);
  const rows = containmentMap(marks).marks;
  for (const id of [SIG_OLDER, SIG_NEWER]) assert.equal(rows.find((x) => x.id === id)?.parent, FIXTURE_CRUMB, `${id} is contained by the crumb`);
  const r = spawnSync(process.execPath, [join(ROOT, "tools/mark-lint.mjs"), "--marks-dir", root, "--json"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
  const lint = JSON.parse(r.stdout);
  assert.equal(lint.marks, 3, `mark-lint read the crumb and both signatures (${r.stdout.slice(0, 200)})`);
  assert.equal(lint.errors, 0, r.stdout.slice(0, 400));
});

test("POS-1705, invented tree: the harm gate sees the newer signature arrive and nothing lost; filed over the older one instead, it names the loss", () => {
  const before = loadTreeMarks(fixtureTree(BEFORE));
  const lostOf = (tree) => harmGateOnSnapshots({ repo: ROOT, before, after: tree, acts: {}, lint: false }).checks.find((c) => c.name === "lost");
  const beside = lostOf(loadTreeMarks(fixtureTree(AFTER)));
  assert.deepEqual([beside.ok, beside.rows], [true, []], "filed beside: nothing lost");
  // CONTROL, WLD-230's own failure: the newer signature written at the older one's path
  const over = lostOf(loadTreeMarks(fixtureTree({ ...BEFORE, [`${FIXTURE_CRUMB}/signed-the-rig/mark.md`]: NEWER_FILE })));
  assert.equal(over.ok, false, "filed over: the gate refuses");
  assert.ok(over.rows.some((row) => String(row).startsWith(`${SIG_OLDER}:`)), `the gate names the older signature as lost: ${JSON.stringify(over.rows)}`);
});
