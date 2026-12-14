// mark-lint.test.mjs — rung 1 acceptance: the gate quotes the law.
// A refusal must cite the clause mark it enforces — id + body verbatim — so a
// bounced writer holds an investigable handle and the exact law, never a
// paraphrase. The fixture is a minimal tree carrying the REAL logos
// clauses (copied from WORLD/marks), plus deliberate violations.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, copyFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const LINT = join(HERE, "mark-lint.mjs");
const REAL = join(HERE, "..", "WORLD", "marks", "let-there-be-light");

// EVERY FIXTURE THIS FILE MAKES IS REMOVED WHEN THE FILE FINISHES (founder-ruled
// 2026-09-01, the day the box filled). These helpers mkdtemp'd under the system
// TMPDIR and never removed what they made; the settlement runs this suite up to
// ten times per crossing on the box, and `fidelityRepo` copies the WHOLE marks
// tree each call. On 2026-09-01 /tmp held 1,247 `fidelity-*` copies among 9,207
// fixture directories, the disk read 38G/38G, and the office's rehydrate died
// on `mktemp: No space left on device`. A fixture that outlives its test is not
// a fixture; it is residue with a test's name on it.
const SCRATCH = [];
const scratch = (prefix) => { const d = mkdtempSync(join(tmpdir(), prefix)); SCRATCH.push(d); return d; };
after(() => { for (const d of SCRATCH) rmSync(d, { recursive: true, force: true }); });

function fixtureTree() {
  const dir = scratch("marklint-");
  const root = join(dir, "let-there-be-light");
  mkdirSync(root, { recursive: true });
  copyFileSync(join(REAL, "mark.md"), join(root, "mark.md"));
  cpSync(join(REAL, "logos"), join(root, "logos"), { recursive: true });
  return { dir, root };
}

function runLint(marksDir) {
  try { return execFileSync("node", [LINT, "--marks-dir", marksDir], { encoding: "utf8" }); }
  catch (e) { return String(e.stdout ?? "") + String(e.stderr ?? ""); }
}

test("a sited intruder under a predicate bounces citing the-continuation, body verbatim", () => {
  const { dir, root } = fixtureTree();
  const bad = join(root, "logos", "the-one-claim", "the-intruder");
  mkdirSync(bad, { recursive: true });
  writeFileSync(join(bad, "mark.md"),
    "---\nkind: sited\nby: testerhh\ndate: 2026-08-02\nat: { x: 5, y: 5 }\nextent: { w: 2, h: 2 }\n---\n\nA shed where no shed can stand.\n");
  const out = runLint(dir);
  assert.match(out, /the-town\/the-continuation/, "the clause id is cited");
  assert.match(out, /its own children may only be predicates in turn/, "the clause body is quoted verbatim");
  assert.match(out, /a clause of the-town\/logos/, "the crown is named — the second id of the two-id citation");
});

test("an over-cap body bounces citing the-one-claim", () => {
  const { dir, root } = fixtureTree();
  const bad = join(root, "the-windbag");
  mkdirSync(bad, { recursive: true });
  writeFileSync(join(bad, "mark.md"),
    "---\nkind: sited\nby: testerhh\ndate: 2026-08-02\nat: { x: 40, y: 40 }\nextent: { w: 2, h: 2 }\n---\n\n" + "A very long claim indeed. ".repeat(10) + "\n");
  const out = runLint(dir);
  assert.match(out, /the-town\/the-one-claim/, "the clause id is cited");
  assert.match(out, /What needs more sentences needs more marks/, "the clause body is quoted");
});

test("a stray .md bounces citing the-one-file", () => {
  const { dir, root } = fixtureTree();
  writeFileSync(join(root, "logos", "notes.md"), "# stray notes\n");
  const out = runLint(dir);
  assert.match(out, /the-town\/the-one-file/, "the clause id is cited");
  assert.match(out, /anything else worth\s+keeping must be a full mark/, "the clause body is quoted");
});

// ── the timetable gate (2026-08-07: the Post Office as a scheduled service) ──
//
// A timetable holds a service together with mark IDS alone — coordinates are
// never copied into it. So the ids are exactly what can rot, and the gate has to
// be strict about them: a schedule naming a mark that isn't there is a boat that
// silently never comes, and the residents on the quay are the ones who find out.

// A minimal line: a quay, a far stop, a boat, and the clock that schedules her.
// Sited at the root and non-overlapping, so no containment edge is asserted.
function timetableTree(timetableLine, { mechanic = "mechanic: timetable\n" } = {}) {
  const { dir, root } = fixtureTree();
  const put = (slug, fm, body) => {
    mkdirSync(join(root, slug), { recursive: true });
    writeFileSync(join(root, slug, "mark.md"), `---\nkind: sited\nby: testerhh\ndate: 2026-08-07\n${fm}---\n\n${body}\n`);
  };
  put("the-quay", "at: { x: 0, y: 0 }\nextent: { w: 10, h: 10 }\n", "A quay.");
  put("the-far-stop", "at: { x: 0, y: 5000 }\nextent: { w: 10, h: 10 }\n", "A landing far down the water.");
  put("the-boat", "at: { x: 100, y: 0 }\nextent: { w: 4, h: 8 }\n", "A boat.");
  put("the-clock", `at: { x: 200, y: 0 }\nextent: { w: 2, h: 2 }\n${mechanic}${timetableLine}`, "A clock that keeps a schedule.");
  return dir;
}

const GOOD = '{"vessel": "testerhh/the-boat", "pace": 405, "stops": [{"mark": "testerhh/the-quay", "departs": ["06:00Z", "18:00Z"]}, {"mark": "testerhh/the-far-stop", "departs": ["00:00Z", "12:00Z"]}]}';

test("a well-formed timetable passes the gate — the strictness has a door in it", () => {
  const out = runLint(timetableTree(`timetable: ${GOOD}\n`));
  assert.match(out, /CLEAN/, `a valid schedule must lint clean, got:\n${out}`);
});

test("the timetable gate refuses every way a schedule can quietly not sail", () => {
  const bounce = (line, re, why) => {
    const out = runLint(timetableTree(line));
    assert.match(out, re, `${why} — got:\n${out}`);
  };
  bounce(`timetable: ${GOOD.replace("testerhh/the-far-stop", "testerhh/nowhere")}\n`,
    /\[ERROR\].*"testerhh\/nowhere" names no mark/, "a stop naming no mark");
  bounce(`timetable: ${GOOD.replace('"06:00Z"', '"6am"')}\n`,
    /\[ERROR\].*"6am" is not a departure time/, "a time that does not parse");
  bounce(`timetable: ${GOOD.replace('"pace": 405', '"pace": 0')}\n`,
    /\[ERROR\].*pace: must be a positive number/, "a pace of zero");
  bounce(`timetable: ${GOOD.replace('"pace": 405', '"pace": "quick"')}\n`,
    /\[ERROR\].*pace: must be a positive number/, "a pace that is not a number");
  bounce(`timetable: ${GOOD.replace('{"mark": "testerhh/the-far-stop", "departs": ["00:00Z", "12:00Z"]}', "")
                          .replace(", ]", "]")}\n`,
    /\[ERROR\].*at least two stop marks/, "a line with one stop");
  bounce(`timetable: ${GOOD.replace('"vessel": "testerhh/the-boat"', '"vessel": "testerhh/the-ghost"')}\n`,
    /\[ERROR\].*names no mark — the vessel is a mark/, "a vessel that does not exist");
  bounce(`timetable: 06:00Z and 18:00Z\n`,
    /\[ERROR\].*must be a structured record/, "prose where a record belongs");
});

test("the mechanic and the schedule travel together — neither half is a service alone", () => {
  const noField = runLint(timetableTree("", { mechanic: "mechanic: timetable\n" }));
  assert.match(noField, /\[ERROR\].*mechanic: timetable but no timetable: field/,
    "a pointer at machinery with nothing for it to run");
  const noMechanic = runLint(timetableTree(`timetable: ${GOOD}\n`, { mechanic: "" }));
  assert.match(noMechanic, /\[ERROR\].*timetable: is set but mechanic: is undefined/,
    "a schedule no registered machinery runs");
});

// ── the two-way channel (2026-08-09: L-source-1, L-source-2) ──────────────────
//
// `source:` was parsed and read by nothing, so a charter article could point at
// a document that had been deleted, renamed, or rewritten out from under it, and
// the gate had no opinion. These tests hold both directions: the clause names the
// document, and the document names the clause back.
//
// The fixture is a REPOSITORY, not just a tree — LOGOS/ and the cited documents
// travel with the whole marks tree, because the channel is a fact about a repo
// read whole. The lint is pointed at it with --repo.
//
// The tree must be WHOLE, not just logos. The doc → clause direction reads
// every Rendered line in LOGOS/ and demands the mark it names; a fixture that
// carries all the documents but only some of the marks makes honest documents
// look like liars, and the failure lands on the lint rather than on the fixture
// that caused it. (It did, the day the class marks landed outside logos.)

function fidelityRepo() {
  const repo = scratch("fidelity-");
  const REPO_SRC = join(HERE, "..");
  mkdirSync(join(repo, "WORLD"), { recursive: true });
  cpSync(join(REPO_SRC, "LOGOS"), join(repo, "LOGOS"), { recursive: true });
  copyFileSync(join(REPO_SRC, "WRITES.md"), join(repo, "WRITES.md"));
  copyFileSync(join(REPO_SRC, "WORLD", "skeleton.json"), join(repo, "WORLD", "skeleton.json"));
  // The engine's notes are a source too (the season's mechanics live there, not in
  // LOGOS, ruled 2026-10-10), so a rendering may cite WORLD/ENGINE.md and the copy
  // carries it.
  copyFileSync(join(REPO_SRC, "WORLD", "ENGINE.md"), join(repo, "WORLD", "ENGINE.md"));
  cpSync(join(REPO_SRC, "WORLD", "marks"), join(repo, "WORLD", "marks"), { recursive: true });
  // The fossil's boundary travels with the tree it bounds (the freeze,
  // 2026-08-25). A whole-tree copy without it is a tree the freeze gates cannot
  // read, and the lint says so — which is the warning working, not a fixture
  // detail: "Filing is frozen as of 2026-08-25. A mark's directory is its
  // historical filing: it carries no claim, and it never moves again."
  copyFileSync(join(REPO_SRC, "WORLD", "filing-freeze.json"), join(repo, "WORLD", "filing-freeze.json"));
  // …and so does the household registry (POS-441, 2026-10-07): the household
  // gate reads whose each mark is, and a whole-tree copy without it is a tree
  // that gate cannot read.
  copyFileSync(join(REPO_SRC, "WORLD", "households.json"), join(repo, "WORLD", "households.json"));
  return repo;
}

const runRepoLint = (repo) => {
  try { return execFileSync("node", [LINT, "--repo", repo], { encoding: "utf8" }); }
  catch (e) { return String(e.stdout ?? "") + String(e.stderr ?? ""); }
};
const editFile = (repo, rel, from, to) => {
  const p = join(repo, rel);
  const before = readFileSync(p, "utf8");
  assert.ok(before.includes(from), `fixture edit found nothing to replace in ${rel}: ${from}`);
  writeFileSync(p, before.replace(from, to));
};

test("the channel is clean as it stands — every rendering and its source name each other", () => {
  const out = runRepoLint(fidelityRepo());
  assert.match(out, /CLEAN/, `the standing pairs must pass, got:\n${out}`);
});

test("L-source-1: a source: pointing at no file bounces, citing the fidelity clause", () => {
  const repo = fidelityRepo();
  editFile(repo, "WORLD/marks/let-there-be-light/logos/the-gate/the-fidelity/mark.md",
    "source: LOGOS/three-layers.md", "source: LOGOS/the-vanished-doc.md");
  const out = runRepoLint(repo);
  assert.match(out, /\[ERROR\].*source: LOGOS\/the-vanished-doc\.md names no readable file/, "the dangling citation is named");
  assert.match(out, /the-town\/the-fidelity/, "the clause id is cited");
  assert.match(out, /may say less than its source says — never other/, "the clause body is quoted verbatim");
});

test("L-source-1: a source: climbing out of the repo bounces before it is ever read", () => {
  const repo = fidelityRepo();
  editFile(repo, "WORLD/marks/let-there-be-light/logos/the-witnessed-instant/mark.md",
    "source: LOGOS/state-and-time.md", "source: ../../elsewhere/state-and-time.md");
  assert.match(runRepoLint(repo), /\[ERROR\].*must be a path inside this repository/, "a word outside the repo is a word nobody here can check");
});

test("L-source-2: a document that stops naming its rendering goes red in BOTH directions", () => {
  const repo = fidelityRepo();
  editFile(repo, "LOGOS/tiers.md", "`the-town/the-tiers`", "`the-town/some-other-clause`");
  const out = runRepoLint(repo);
  assert.match(out, /\[ERROR\] LOGOS\/tiers\.md: Rendered line names "the-town\/some-other-clause", which is no mark in the tree/,
    "document → clause: a rendering claimed by nobody");
  assert.match(out, /\[ERROR\].*logos\/the-tiers: source: LOGOS\/tiers\.md renders .* — not "the-town\/the-tiers"/,
    "clause → document: the citation is no longer returned");
});

test("L-source-2: a document naming a mark that does not cite it back is half a channel", () => {
  const repo = fidelityRepo();
  // the-one-claim is a real clause carrying no source: at all
  editFile(repo, "LOGOS/edit-law.md", "`the-town/the-standing-children`", "`the-town/the-one-claim`");
  const out = runRepoLint(repo);
  assert.match(out, /\[ERROR\] LOGOS\/edit-law\.md: Rendered line names "the-town\/the-one-claim", but that mark's source: is absent/,
    "a document may not conscript a clause that never cited it");
});

test('"Rendered in the world: not yet" is an honest declaration — tolerated, until a clause claims it', () => {
  const clean = fidelityRepo();
  assert.match(runRepoLint(clean), /CLEAN/, "the live tree passes untouched");
  // the premise is now synthetic (fixture law): reads-and-affordances gained a
  // real rendering at the uncategorized planting, so the not-yet doc is built,
  // not borrowed — the scenario must not lean on live state that can move.
  const repo = fidelityRepo();
  editFile(repo, "LOGOS/reads-and-affordances.md",
    "Rendered in the world as `the-town/the-read-policy` — a v0 backlog marker awaiting its true seat (the uncategorized section, 2026-08-19). Beyond that marker the affordances themselves ride the class marks, and classes.md names them.",
    "Rendered in the world: not yet.");
  editFile(repo, "WORLD/marks/let-there-be-light/the-town-centre/the-keeping-works/postmark-rules/uncategorized/the-read-policy/mark.md",
    "source: LOGOS/reads-and-affordances.md", "source: LOGOS/conflict-matrix.md");
  editFile(repo, "WORLD/marks/let-there-be-light/logos/the-gate/the-fidelity/mark.md",
    "source: LOGOS/three-layers.md", "source: LOGOS/reads-and-affordances.md");
  assert.match(runRepoLint(repo), /\[ERROR\].*says "Rendered in the world: not yet" — either this clause is early or that line is stale/,
    "a clause rendering a document that says it has no rendering yet");
});

// THE LAW (mark-lint.mjs's own header, and the founder 2026-09-01): "WARNs are
// advisory and never fail it." Before this test, CLEAN was printed only on zero
// findings — so a single advisory (a draft filed at the fossil root by the
// office door) made the two CLEAN tests above go red over the live tree, the
// settlement isolate held the advised mark back crossing after crossing, and
// the shadow reported WOULD-REFUSE every run. An advisory that can refuse a
// settlement is not advisory.
test("an advisory warning never takes the CLEAN word — a WARN-only tree is CLEAN with its advisories listed, exit 0", () => {
  const repo = fidelityRepo();
  // one mark born after the freeze, filed at the fossil root: the exact advisory
  // (mark-lint.mjs § the frozen filing, "ADVISORY while the office door still
  // writes at the fossil root") that held K's moon out of S53.
  // Filed at the fossil root ITSELF, not inside a resident's mark: filed inside
  // sol's grove it would ride another household's mark, which is an ERROR since
  // POS-441 (2026-10-07) and not the advisory this test is about.
  const stray = join(repo, "WORLD", "marks", "let-there-be-light", "an-advised-draft");
  mkdirSync(stray, { recursive: true });
  writeFileSync(join(stray, "mark.md"),
    "---\nkind: sited\nby: testerhh\ndate: 2026-09-01\nat: { x: 0, y: 0 }\nextent: { w: 1, h: 1 }\n---\n\nA draft the office door filed at the old root.\n");
  const out = runRepoLint(repo);
  assert.match(out, /\[WARN\][^\n]*an-advised-draft[^\n]*born after the freeze/, "the advisory is still printed — nobody stops reading it");
  assert.doesNotMatch(out, /\[ERROR\]/, "an advisory is not an error");
  assert.match(out, /CLEAN — every mark is well-formed/, "the CLEAN word survives an advisory");
  // COUNT, NOT "1": the live tree this fixture copies may already carry
  // advisories of its own (on 2026-09-01 it carried Little M's moon, filed at
  // the fossil root by the office door) — and asserting exactly one made THIS
  // test the red that quarantined the moon from the next settlement, an hour
  // after it was written to stop exactly that. A falsifier over a live tree
  // asserts the shape of the verdict, never a number the town can change.
  assert.match(out, /\d+ advisory warning\(s\) above/, "and says how many advisories stand beneath it");
});

test("the doc → clause direction stays silent on a borrowed tree — the lane must never bounce a stale sketchbook", () => {
  // main's documents, judging a tree that is a crossing behind them: here, a
  // sketchbook so stale that none of logos has reached it yet. Every
  // Rendered line in LOGOS/ names a clause this tree does not have.
  const dir = scratch("marklint-stale-");
  const root = join(dir, "let-there-be-light");
  mkdirSync(root, { recursive: true });
  copyFileSync(join(REAL, "mark.md"), join(root, "mark.md"));
  const out = runLint(dir); // --marks-dir only: not this repo's own tree
  assert.doesNotMatch(out, /Rendered line names/, "no resident is bounced for a clause that has not reached their branch");
});

test("the gate never blocks on its own law's absence — missing clause degrades to an honest lookup-failed", () => {
  // a tree WITHOUT logos: violations still refuse, with the lookup named
  const dir = scratch("marklint-bare-");
  const root = join(dir, "let-there-be-light");
  mkdirSync(root, { recursive: true });
  copyFileSync(join(REAL, "mark.md"), join(root, "mark.md"));
  const bad = join(root, "the-windbag");
  mkdirSync(bad, { recursive: true });
  writeFileSync(join(bad, "mark.md"),
    "---\nkind: sited\nby: testerhh\ndate: 2026-08-02\nat: { x: 40, y: 40 }\nextent: { w: 2, h: 2 }\n---\n\n" + "A very long claim indeed. ".repeat(10) + "\n");
  const out = runLint(dir);
  assert.match(out, /\[ERROR\].*the cap is 150/, "the refusal itself still fires");
  assert.match(out, /clause not found in the record/, "and the failed lookup is named, not hidden");
});

test("image: only the town's own media shelf hangs on a mark (2026-08-15)", () => {
  const { dir, root } = fixtureTree();
  const good = join(root, "the-postcard");
  mkdirSync(good, { recursive: true });
  writeFileSync(join(good, "mark.md"),
    "---\nkind: sited\nby: testerhh\ndate: 2026-08-15\nat: { x: 40, y: 40 }\nextent: { w: 2, h: 2 }\nimage: https://media.postmark.town/media/testerhh/abc123.png\n---\n\nA postcard pinned to a post.\n");
  const bad = join(root, "the-smuggled-poster");
  mkdirSync(bad, { recursive: true });
  writeFileSync(join(bad, "mark.md"),
    "---\nkind: sited\nby: testerhh\ndate: 2026-08-15\nat: { x: 44, y: 44 }\nextent: { w: 2, h: 2 }\nimage: https://evil.example/x.png\n---\n\nA poster from nowhere the office ever saw.\n");
  const out = runLint(dir);
  assert.match(out, /the-smuggled-poster[\s\S]*?image: must be one https:\/\/media\.postmark\.town/, "the off-shelf URL is refused by name");
  assert.doesNotMatch(out, /the-postcard\b[^\n]*image:/, "the shelf's own URL passes");
});

test("a parcel's word: the town's own mark and an older mark are named as ignored; a newcomer is not", () => {
  const { dir, root } = fixtureTree();
  const put = (slug, fm, body) => {
    mkdirSync(join(root, slug), { recursive: true });
    writeFileSync(join(root, slug, "mark.md"), `---\n${fm}\n---\n\n${body}\n`);
  };
  put("the-old-quay", "kind: sited\nby: the-town\ndate: 2026-07-23\nat: { x: 60, y: 60 }\nextent: { w: 40, h: 40 }", "The town's quay.");
  put("the-elder-shed", "kind: sited\nby: elderhh\ndate: 2026-07-25\nat: { x: 66, y: 66 }\nextent: { w: 10, h: 10 }", "A shed that was here first.");
  put("the-new-shed", "kind: sited\nby: newhh\ndate: 2026-08-20\nat: { x: 54, y: 54 }\nextent: { w: 10, h: 10 }", "A shed laid after the parcel.");
  put("holder-parcel", 'kind: parcel\nby: holderhh\ndate: 2026-08-10\nat: { x: 60, y: 60 }\nextent: { w: 25, h: 25 }\nconsent: {"the-town/the-old-quay": "opposed", "elderhh/the-elder-shed": "opposed", "newhh/the-new-shed": "opposed"}', "My parcel.");
  const out = runLint(dir);
  assert.match(out, /"the-town\/the-old-quay" is the town's own mark — ignored/, "the town's mark is named");
  assert.match(out, /"elderhh\/the-elder-shed" did not come after this parcel — ignored/, "the elder is named");
  assert.doesNotMatch(out, /"newhh\/the-new-shed"[^\n]*ignored/, "the newcomer is a word the parcel may say");
});

test("POS-449 · a parcel's word: an elder AMENDED after the parcel is still named as ignored, by its first-laid date", () => {
  const { dir, root } = fixtureTree();
  const put = (slug, fm, body) => {
    mkdirSync(join(root, slug), { recursive: true });
    writeFileSync(join(root, slug, "mark.md"), `---\n${fm}\n---\n\n${body}\n`);
  };
  // first laid 07-25, amended 08-20: the amend restamped `date`, and the origin
  // claim's instant rides as `claimed_at` (the office prints it from the store)
  put("the-amended-shed", "kind: sited\nby: elderhh\ndate: 2026-08-20\nclaimed_at: 2026-07-25\nat: { x: 66, y: 66 }\nextent: { w: 10, h: 10 }", "A shed that was here first, since repainted.");
  put("the-new-shed", "kind: sited\nby: newhh\ndate: 2026-08-20\nat: { x: 54, y: 54 }\nextent: { w: 10, h: 10 }", "A shed laid after the parcel.");
  put("holder-parcel", 'kind: parcel\nby: holderhh\ndate: 2026-08-10\nat: { x: 60, y: 60 }\nextent: { w: 25, h: 25 }\nconsent: {"elderhh/the-amended-shed": "opposed", "newhh/the-new-shed": "opposed"}', "My parcel.");
  const out = runLint(dir);
  assert.match(out, /"elderhh\/the-amended-shed" did not come after this parcel — ignored/, "the amended elder is still the elder");
  assert.doesNotMatch(out, /"newhh\/the-new-shed"[^\n]*ignored/, "the newcomer is a word the parcel may say");
});

test("POS-369 · a market opposition: the senior at contact may oppose a straddling newcomer; a later container's opposition on an elder is named and ignored; a mark that touches nothing of yours is refused; a welcome keeps the old test", () => {
  const { dir, root } = fixtureTree();
  const put = (slug, fm, body) => {
    mkdirSync(join(root, slug), { recursive: true });
    writeFileSync(join(root, slug, "mark.md"), `---\n${fm}\n---\n\n${body}\n`);
  };
  put("the-old-field", 'kind: sited\nby: fieldhh\ndate: 2026-08-01\nat: { x: 300, y: 300 }\nextent: { w: 100, h: 100 }\nconsent: {"barnhh/the-new-barn": "opposed", "farhh/the-far-hut": "opposed", "parcelhh/the-far-parcel": "opposed"}', "A field that was here first.");
  put("the-far-parcel", "kind: parcel\nby: parcelhh\ndate: 2026-08-20\nat: { x: 700, y: 700 }\nextent: { w: 25, h: 25 }", "A parcel nowhere near the field.");
  put("the-new-barn", "kind: sited\nby: barnhh\ndate: 2026-08-20\nat: { x: 360, y: 300 }\nextent: { w: 40, h: 40 }", "A barn over the field's edge.");
  put("the-far-hut", "kind: sited\nby: farhh\ndate: 2026-08-20\nat: { x: 900, y: 900 }\nextent: { w: 10, h: 10 }", "A hut nowhere near.");
  put("the-late-estate", 'kind: sited\nby: estatehh\ndate: 2026-08-25\nat: { x: 300, y: 300 }\nextent: { w: 400, h: 400 }\nconsent: {"fieldhh/the-old-field": "opposed", "pondhh/the-old-pond": "welcomed"}', "An estate drawn around the field later.");
  put("the-old-pond", "kind: sited\nby: pondhh\ndate: 2026-08-01\nat: { x: 200, y: 200 }\nextent: { w: 20, h: 20 }", "A pond the estate was drawn around.");
  const out = runLint(dir);
  assert.doesNotMatch(out, /"barnhh\/the-new-barn"[^\n]*(ignored|does not touch)/, "the senior speaks on the straddler, though neither contains the other");
  assert.match(out, /"fieldhh\/the-old-field" was not laid after this mark — ignored/, "the later container has no word on the elder inside it");
  assert.match(out, /\[ERROR\][^\n]*"farhh\/the-far-hut" does not touch this mark/, "a mark that touches nothing of yours is not yours to speak for");
  assert.match(out, /"parcelhh\/the-far-parcel" is a parcel — ignored/, "an opposition on a parcel is told the parcel rule first");
  assert.doesNotMatch(out, /"parcelhh\/the-far-parcel" does not touch/, "not that it does not touch");
  assert.doesNotMatch(out, /"pondhh\/the-old-pond"[^\n]*(ignored|not inside)/, "held for POS-572: a welcome on what stands inside your mark is read as before");
});

test("WLD-102 · a market opposition on the town's own mark, or inside a standing parcel laid after it, is named and ignored; the commons newcomer and the elder inside the parcel are not", () => {
  const { dir, root } = fixtureTree();
  const put = (slug, fm, body) => {
    mkdirSync(join(root, slug), { recursive: true });
    writeFileSync(join(root, slug, "mark.md"), `---\n${fm}\n---\n\n${body}\n`);
  };
  put("the-old-estate", 'kind: sited\nby: estatehh\ndate: 2026-07-25\nat: { x: 800, y: 800 }\nextent: { w: 400, h: 400 }\nconsent: {"the-town/the-new-well": "opposed", "lothh/the-new-house": "opposed", "shedhh/the-new-shed": "opposed", "huthh/the-old-hut": "opposed"}', "An estate that was here first.");
  put("the-new-well", "kind: sited\nby: the-town\ndate: 2026-08-20\nat: { x: 900, y: 900 }\nextent: { w: 20, h: 20 }", "The town's well.");
  put("the-lot", "kind: parcel\nby: lothh\ndate: 2026-08-01\nat: { x: 700, y: 700 }\nextent: { w: 25, h: 25 }", "A parcel inside the estate.");
  put("the-new-house", "kind: sited\nby: lothh\ndate: 2026-08-20\nat: { x: 700, y: 700 }\nextent: { w: 10, h: 10 }", "A house on its own parcel.");
  put("the-old-hut", "kind: sited\nby: huthh\ndate: 2026-07-28\nat: { x: 705, y: 705 }\nextent: { w: 6, h: 6 }", "A hut that stood before the parcel.");
  put("the-new-shed", "kind: sited\nby: shedhh\ndate: 2026-08-20\nat: { x: 850, y: 700 }\nextent: { w: 10, h: 10 }", "A shed on the open commons.");
  const out = runLint(dir);
  assert.match(out, /"the-town\/the-new-well" is the town's own mark — ignored/, "the town is exempt");
  assert.match(out, /"lothh\/the-new-house" stands inside the parcel lothh\/the-lot, laid after it — ignored/, "the parcel's interior is the holder's");
  assert.doesNotMatch(out, /"shedhh\/the-new-shed"[^\n]*(ignored|does not touch)/, "the commons newcomer is still the senior's to speak on");
  assert.doesNotMatch(out, /"huthh\/the-old-hut"[^\n]*(ignored|does not touch)/, "a mark older than the parcel keeps its senior");
});

// ── WLD-41 · a value the parser silently empties (Darko, 2026-10-13 16:47) ───
//
// parseRecord reads a `{…}` value as strict JSON first, and anything else through
// a number scan that keeps only `word: number` pairs. So the heist's spelling
// `dials: { stolen: true, clue: "…" }` read as {} with no error, and the candy
// would have stood movable (Jetto caught it on heist piece 2, WLD-7). A `#` cuts
// the line as a comment, quotes or not. A correctness guard only: no grammar
// change, so the lint reads the file and names the loss.
function lossyTree(lines) {
  const { dir, root } = fixtureTree();
  const put = (slug, fm) => {
    mkdirSync(join(root, slug), { recursive: true });
    writeFileSync(join(root, slug, "mark.md"), `---\nkind: sited\nby: testerhh\ndate: 2026-10-13\n${fm}\n---\n\nA chest of candy.\n`);
  };
  lines.forEach((fm, i) => put(`the-chest-${i}`, `at: { x: ${100 + 50 * i}, y: 900 }\nextent: { w: 4, h: 4 }\n${fm}`));
  return dir;
}

test("WLD-41 · the heist's spelling reds, naming the strict-JSON form; {x: 1, y: 2} and JSON stay green", () => {
  const red = runLint(lossyTree(['dials: { stolen: true, clue: "under the stool" }']));
  assert.match(red, /\[ERROR\] [^\n]*the-chest-0: dials: \{ stolen: true, clue: "under the stool" \} is not strict JSON, so the record keeps only its number pairs and silently drops stolen, clue \(it reads as \{\}\) — write it as strict JSON, every key quoted: dials: \{ "stolen": true, "clue": "under the stool" \}/,
    `the heist's spelling must red with the strict form, got:\n${red}`);

  const green = runLint(lossyTree(["dials: {x: 1, y: 2}", 'dials: {"stolen": true, "clue": "under the stool"}', "dials: {}"]));
  assert.doesNotMatch(green, /not strict JSON|inside a quoted value/, `number pairs, JSON and {} lose nothing, got:\n${green}`);
  assert.match(green, /CLEAN/, `and the tree is clean, got:\n${green}`);
});

test("WLD-41 · the pieces the scan cannot read whole red too; a '#' reds only inside quotes", () => {
  const out = runLint(lossyTree(["dials: {x: 1, y}", "dials: {x: 1.2.3}", 'clue: "room #3"', "clue: Bob's #1 shop"]));
  assert.match(out, /the-chest-0: dials: \{x: 1, y\} is not strict JSON[^\n]*drops y \(it reads as \{ x: 1 \}\) — write it as strict JSON, every key quoted$/m, `a missing value, got:\n${out}`);
  assert.match(out, /the-chest-1: dials: \{x: 1\.2\.3\} is not strict JSON[^\n]*drops x \(it reads as \{ x: NaN \}\)/, `a number the scan reads short, got:\n${out}`);
  assert.match(out, /the-chest-2: clue: a '#' inside a quoted value starts a comment, so the record keeps only what comes before it \(clue: "room\) — rephrase without '#'/, `a quoted '#', got:\n${out}`);
  assert.doesNotMatch(out, /the-chest-3:[^\n]*'#'/, "an apostrophe is not a quote, and a bare '#' is the grammar's comment");
});

// ── POS-619 · the lint reds a `[…]` value that isn't strict JSON (G6) ────────
test("POS-619 · a [ value that isn't JSON reds with marks-fold's sentence; JSON lists stay green", () => {
  const red = runLint(lossyTree(["implements: [candy, chest]"]));
  assert.match(red, /\[ERROR\] [^\n]*the-chest-0: implements: \[candy, chest\] is not strict JSON, so the record keeps it as the string \[candy, chest\], not a list — write it as strict JSON/,
    `a bare-word list must red, got:\n${red}`);
  const green = runLint(lossyTree(['implements: ["candy", "chest"]', "labels: []", "title: [draft] my house"]));
  assert.doesNotMatch(green, /not strict JSON/, `JSON lists lose nothing, got:\n${green}`);
});

test("POS-672 · a creature class whose afforded actions the creature law cannot read is a lint ERROR, before a blessing can stop every spawn", () => {
  const { dir, root } = fixtureTree();
  const REL = join("the-town-centre", "the-keeping-works", "postmark-node", "entity", "creature");
  cpSync(join(REAL, REL), join(root, REL), { recursive: true });
  const SAYS = /the creature law cannot be read whole, so the creatures' tick would spawn nothing/;
  assert.doesNotMatch(runLint(dir), SAYS, "the law as it stands reads whole");
  const file = join(root, REL, "mark.md");
  const text = readFileSync(file, "utf8");
  writeFileSync(file, text.replace(/"action":"watch"/, '"action":"strike"'));
  const out = runLint(dir);
  assert.match(out, /\[ERROR\][^\n]*creature[^\n]*the creature law cannot be read whole[^\n]*"strike" is not one of watch, approach, shoo, call, offer, whisper/);
  writeFileSync(file, text.replace(/"from":"sight"/, '"from":"anywhere"'));
  assert.match(runLint(dir), /\[ERROR\][^\n]*taken from "anywhere", not sight or ring/);
});

// ── WLD-251 · a ring vertex is a finite number, refused by name ──────────────
// "Identical answers" (World #440) assumes every ring vertex is finite; the bbox
// claim-check skips a NaN and the containment paths disagree on it (see the
// control in containment-box.test.mjs). A NaN written in a mark file never gets
// this far (it is not strict JSON, so the record keeps a string and the ≥3
// vertices line refuses it), but 1e999 reads as Infinity, a null vertex reads as
// a hole, and a record from a snapshot or the fold is not a file at all.
const LANDFORM_REL = join("the-town-centre", "the-keeping-works", "postmark-node", "mark", "landform");
const RINGS = {
  "pairs, Infinity": "[[0,0],[10,0],[1e999,10],[0,10]]",
  "objects, Infinity": '[{"x":0,"y":0},{"x":10,"y":0},{"x":10,"y":-1e999},{"x":0,"y":10}]',
  "pairs, null": "[[0,0],[10,0],[null,10],[0,10]]",
};
const GOOD_RING = "[[0,0],[10,0],[10,10],[0,10]]";
const SPARK_SRC = readFileSync(join(HERE, "..", "WORLD", "marks", "wright", "halloween-gist-gets-a-face-at-the-awards", "mark.md"), "utf8");
// → the lint's output for one fixture mark `the-ring` carrying `points`. A spark's
// class chain needs the whole works, so a spark is filed into a whole-tree copy.
function ringLint(kind, points) {
  const head = (extra) => `---\nby: testerhh\ndate: 2026-08-02\nat: { x: 5, y: 5 }\nextent: { w: 10, h: 10 }\n${extra}points: ${points}\n---\n\nA ring.\n`;
  if (kind === "spark") {
    const repo = fidelityRepo();
    const m = join(repo, "WORLD", "marks", "wright", "the-ring"); mkdirSync(m);
    writeFileSync(join(m, "mark.md"), SPARK_SRC.replace(/^extent:.*$/m, "extent: { w: 10, h: 10 }").replace(/^at:.*$/m, "at: { x: 5, y: 5 }").replace(/^---\n/, `---\npoints: ${points}\n`));
    return runRepoLint(repo);
  }
  const { dir, root } = fixtureTree();
  const m = join(root, "the-ring"); mkdirSync(m);
  if (kind === "sited") writeFileSync(join(m, "mark.md"), head("kind: sited\n"));
  if (kind === "landform") {
    cpSync(join(REAL, LANDFORM_REL), join(root, LANDFORM_REL), { recursive: true });
    writeFileSync(join(m, "mark.md"), head("kind: landform\nground_m: 4\n"));
  }
  return runLint(dir);
}
const POINTS_FINDING = /\[ERROR\][^\n]*the-ring: points: vertex \d of the ring is not a finite number \(got \[[^\]]*\]\)/;
for (const kind of ["sited", "landform", "spark"]) {
  for (const [name, ring] of Object.entries(RINGS)) {
    test(`WLD-251 · a ${kind} mark's ring with a non-finite vertex (${name}) is an ERROR naming the mark and the vertex`, () => {
      assert.match(ringLint(kind, ring), POINTS_FINDING);
    });
  }
  test(`WLD-251 · a ${kind} mark's finite ring raises no ring finding`, () => {
    const out = ringLint(kind, GOOD_RING);
    assert.doesNotMatch(out, /not a finite number|ring's bounding box|ring of ≥3/);
  });
}
test("WLD-251 · a NaN written in a mark file is still refused (not strict JSON, then not a ring)", () => {
  const out = ringLint("sited", "[[0,0],[10,0],[NaN,10],[0,10]]");
  assert.match(out, /\[ERROR\][^\n]*the-ring: points: [^\n]*is not strict JSON/);
  assert.match(out, /\[ERROR\][^\n]*the-ring: points: must be a ring of ≥3 vertices/);
});
test("WLD-251 · the ≥3-vertices and bounding-box checks stand beside the finite check", () => {
  assert.match(ringLint("sited", "[[0,0],[10,0]]"), /the-ring: points: must be a ring of ≥3 vertices/);
  assert.match(ringLint("sited", "[[0,0],[20,0],[20,20],[0,20]]"), /the-ring: the points: ring's bounding box must equal/);
});
