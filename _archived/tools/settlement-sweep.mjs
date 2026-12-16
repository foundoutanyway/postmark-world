#!/usr/bin/env node
// ARCHIVED 2026-12-15 (WLD-234; POS-365 "Printout only", Darko 2026-11-13). Retired, not deleted (the preservation hold). The settlement no longer publishes or rebases through
// this sweep: it is replaced by the notary's printout (POS-1025: Office world2/tools/settlement-decides.mjs decides, world2/tools/settlement-printout.mjs prints).
// tools/settlement-sweep.mjs now only refuses, and keeps filingIndexAt, the one function the Office still reads from it. Kept whole below; not runnable here, since its ./ imports do not resolve from _archived/.
// settlement-sweep.mjs — ruling 9, Worldkeeper chain steps 4 + 7.
//
// From a clean main checkout:
//   node tools/settlement-sweep.mjs --stakes <town-derived-stakes.json> [--json]
//
// The sweep publishes eligible draft marks into main, returns zero-escrow
// settlement-published commons to their household sketchbooks, then rebases
// every draft/* branch on the new main. It never pushes, tags, pins, or deploys.

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { markStanding as classifyMark, standingWalk, townOwned } from "./mark-standing.mjs"; // the ONE standing rule
import { unpublishVerdict, rowClassOf, isCandidateRow, unregisteredEntry } from "./unpublish-verdict.mjs"; // the ONE unpublish rule (postmark#3757)
import { isHeld, heldBy, holdOnlyChange, handOffOnly } from "./mark-kind.mjs"; // POS-688: published but unplaced
import { tmpdir } from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  fold, loadMarks, parseRecord, WORLD_ROOT_SLUG,
  // The frame arithmetic (worldToFile / ringToFile / declaredCoords / standingRank)
  // left with the re-home pass on 2026-08-25: re-framing a mark's numbers was
  // something only a MOVE ever needed, and the settlement no longer moves one.
  admissionBase, admitDelta,   // §4: the delta admission, in place of a fold per sketchbook
  sovereignInResult,           // the fold's own sovereignty, over a crossing's whole result (WLD-51)
  refuseStaleHouseholds,       // the registry-freshness construction (2026-09-09)
  // The loader's own framing walk, for a candidate read one file at a time: it
  // is in its FILE's frame, and admission judges it in the world's (POS-446,
  // § candidateInWorld below).
  frameMarks,
} from "./marks-fold.mjs";
// THE REPARENT VERB (POS-102 · postmark#2865, 2026-09-16): a structural edit —
// a frame's record leaving canon or returning — never moves what stands on it.
import { snapshotWorld, keepWorldAcross, ReframeRefusal } from "./reparent-keep-world.mjs";
import { CONSENT_FIELD, consentMap } from "./consent.mjs";
import { sketchbookHouse } from "./lane-author.mjs"; // whose a sketchbook is: the lane's one binding (WLD-122)
import { parcelCaptures } from "./parcel-captures.mjs"; // WLD-224: a parcel that newly takes in an older foreign mark, said to the keeper

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const REGISTRY_REL = "WORLD/settlement-publications.json";
// Set once per `settlementSweep` run; read by `foldRefInner`. Null means the
// caller stated nothing about the registry and the construction is not armed.
let registryVerification = null;
// the named door a refusal leaves by, so a receipt never has to guess which
// stderr line was the cause
export const REFUSAL_SENTINEL = "SETTLEMENT-SWEEP-REFUSAL";
/** The loud-empty guard's own line, so a blind crossing is never filed as a bad record. */
export const STARVING_SENTINEL = "SETTLEMENT-SWEEP-STARVING";
const MARKS_PREFIX = "WORLD/marks/";

function git(repo, args, options = {}) {
  // THE SECOND METER. Part 2 removed 23 whole-world folds (176.7 s -> 12.1 s on
  // the live record) and the settlement's WALL TIME barely moved, which means
  // the fold was never where most of the time went. It goes here: this function
  // spawns a process, and the sweep calls it once per supersession row (4501 of
  // them on the live record) plus once per rebase. Counting it is how the next
  // lane finds that out from a receipt instead of from a stopwatch.
  foldMeter.gitCalls++;
  return execFileSync("git", ["-C", repo, ...args], {
    encoding: options.encoding ?? "utf8",
    stdio: options.stdio ?? ["ignore", "pipe", "pipe"],
    env: options.env ?? process.env,
  });
}

function hasObject(repo, object) {
  try {
    git(repo, ["cat-file", "-e", object]);
    return true;
  } catch {
    return false;
  }
}

// A refusal the receipt can find. The box builds its public detail from the
// sweep's stderr, and a crossing that journals as it works will have pushed the
// terminal cause off the front of that stream long before it returns nonzero
// (2026-08-23: fifteen skipped-commit warnings and one already-standing line
// buried `cannot rebase`). The cause therefore also leaves by a named door.
function refusal(message, fields = {}) {
  return Object.assign(new Error(message), fields);
}

// ── the eol boundary ───────────────────────────────────────────────────────
// `*.mjs text eol=lf` in .gitattributes is a law about blobs, and a blob
// committed before that law can violate it. Git then reports the file modified
// forever: checkout writes LF, the blob holds CRLF, and NO working-tree content
// can make the two agree — the file is dirty by construction until someone
// commits a normalization. A crossing that walks into this dies at a clean
// check over a diff of zero readable bytes.
//
// The sweep must tell that apart from a resident's real uncommitted edit. The
// discrimination is the whole fix: clearing dirt blindly would silently discard
// somebody's work, and refusing blindly wedges every crossing after an
// attribute change.

// CR dropped only where it precedes LF. A lone CR is data, not a line ending,
// and a file carrying one is not eol-only dirt.
function stripCr(buffer) {
  const out = Buffer.allocUnsafe(buffer.length);
  let n = 0;
  for (let i = 0; i < buffer.length; i++) {
    if (buffer[i] === 13 && buffer[i + 1] === 10) continue;
    out[n++] = buffer[i];
  }
  return out.subarray(0, n);
}

function indexSha(repo, path) {
  const line = git(repo, ["ls-files", "-s", "--", path]).trim();
  return line ? line.split(/\s+/)[1] : null;
}

function indexBlob(repo, path) {
  const sha = indexSha(repo, path);
  return sha ? git(repo, ["cat-file", "blob", sha], { encoding: "buffer" }) : null;
}

// What git would store if it took the file as it stands — the clean filter's
// own answer, asked without going through the index's stat cache. This is the
// comparison git makes when it calls a file modified, and the only reliable way
// to ask it immediately after a checkout has rewritten that cache.
function cleanedSha(repo, path) {
  return git(repo, ["hash-object", "--path", path, "--", join(repo, path)]).trim();
}

function blobAt(repo, ref, path) {
  const line = git(repo, ["ls-tree", ref, "--", path]).trim();
  return line ? line.split(/\s+/)[2] : null;
}

function worktreeDirt(repo) {
  const fields = git(repo, ["status", "--porcelain", "-z", "--untracked-files=all"]).split("\0");
  const rows = [];
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    if (!field) continue;
    const [x, y] = field;
    // a rename/copy spends a second NUL field on its source path
    if (x === "R" || x === "C") i += 1;
    rows.push({ x, y, path: field.slice(3), entry: field });
  }
  return rows;
}

// Tracked, modified in the working tree only, and byte-identical to its own
// index blob once CRLF is read as LF on both sides. Anything else — staged,
// untracked, deleted, unmerged, or one changed character — is real.
function isEolOnlyDirt(repo, row) {
  if (row.x !== " " || row.y !== "M") return false;
  let blob;
  let disk;
  try {
    blob = indexBlob(repo, row.path);
    disk = readFileSync(join(repo, row.path));
  } catch {
    return false;
  }
  if (!blob) return false;
  return stripCr(blob).equals(stripCr(disk));
}

function classifyDirt(repo) {
  const eolOnly = [];
  const real = [];
  for (const row of worktreeDirt(repo)) {
    if (isEolOnlyDirt(repo, row)) eolOnly.push(row.path);
    else real.push(row);
  }
  return { eolOnly, real };
}

// Two different faults wear the same status line. If the blob obeys the
// declared law and only the file on disk drifted, `git checkout --` genuinely
// clears it. If the BLOB is the violator, no checkout can — the same LF comes
// back every time — so that path is named as irreconcilable rather than
// re-cleared in a loop.
function clearEolOnlyDirt(repo) {
  const before = classifyDirt(repo);
  const cleared = [];
  const irreconcilable = [];
  for (const path of before.eolOnly) {
    try { git(repo, ["checkout", "--", path]); } catch { /* the compare below is the verdict */ }
    // Ask git what it would store, not `git status`. A checkout leaves the index
    // holding the stat of the file it just wrote, so status takes its fast path
    // and can call a wrong blob clean — which would report a path cleared while
    // it is still dirty by construction, and hide the boundary from the receipt.
    // (Checkout is no cure by itself: with eol=lf git writes the CRLF blob back
    // out VERBATIM and converts on the way in, so the round trip never closes.)
    let settled = false;
    try { settled = cleanedSha(repo, path) === indexSha(repo, path); } catch { /* refused = not settled */ }
    (settled ? cleared : irreconcilable).push(path);
  }
  return { cleared, irreconcilable, real: before.real };
}

// Safe to carry across the boundary: the two sides of the replay hold the SAME
// blob for this path, so the rebase has nothing to say about it and marking it
// inert cannot lose a write. A path the sketchbook actually touched never
// qualifies, whatever its line endings.
function inertAcross(repo, path, mainBranch, branch) {
  const onMain = blobAt(repo, mainBranch, path);
  return Boolean(onMain) && onMain === blobAt(repo, branch, path);
}

/** Does any mark.md stand anywhere beneath `dir`? (the seat-keeping test for an unpublish) */
function holdsAStandingMark(dir) {
  if (!existsSync(dir)) return false;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name === "mark.md") return true;
    if (entry.isDirectory() && holdsAStandingMark(join(dir, entry.name))) return true;
  }
  return false;
}

// Does main hold ANYTHING beneath this seat? A frame whose record left while
// marks stood inside it leaves its directory standing as their filing (the
// reparent verb, 2026-09-16) — no mark.md of its own, marks beneath. Such a seat
// is history, not drafted ground: the ground under a mark filed there is the next
// frame up, and main already holds it.
function seatStandsOnMain(repo, ref, dir) {
  try { return git(repo, ["ls-tree", "-r", "--name-only", ref, "--", dir.replace(/\\/g, "/")]).trim().length > 0; }
  catch { return false; }
}

function readAt(repo, ref, path) {
  return git(repo, ["show", `${ref}:${path.replace(/\\/g, "/")}`]);
}

// WHERE A MARK IS FILED NOW, by its id (postmark#3757, read only under
// unpublish-verdict's "rederive"). An id is `<by>/<leaf>` (marks-fold.mjs § the
// id rule): the record's frontmatter `by` plus its directory's name, wherever
// the directory sits. One tree listing at the first ask, then the few records
// whose directory carries the leaf are read for their `by`. `null` when no
// record answers to the id, or when two do (the lint's error, not ours to pick).
export function filingIndexAt(repo, ref) {
  let byLeaf = null;
  return (id) => {
    const [by, ...rest] = String(id).split("/");
    const leaf = rest.join("/");
    if (!by || !leaf || leaf.includes("/")) return null;
    if (!byLeaf) {
      byLeaf = new Map();
      let listing = "";
      try { listing = git(repo, ["ls-tree", "-r", "--name-only", ref, "--", "WORLD/marks"]); } catch { return null; }
      for (const path of listing.split("\n")) {
        if (!path.endsWith("/mark.md")) continue;
        const name = basename(dirname(path));
        if (!byLeaf.has(name)) byLeaf.set(name, []);
        byLeaf.get(name).push(path);
      }
    }
    const found = (byLeaf.get(leaf) ?? []).filter((path) => {
      try { return /^by:\s*(\S+)\s*$/m.exec(readAt(repo, ref, path))?.[1] === by; } catch { return false; }
    });
    return found.length === 1 ? found[0] : null;
  };
}

function archiveRef(repo, ref) {
  const dir = mkdtempSync(join(tmpdir(), "postmark-settlement-view-"));
  const archive = join(dir, "world.tar");
  git(repo, [
    "archive",
    "--format=tar",
    `--output=${archive}`,
    ref,
    "--",
    // the whole WORLD/ dir, not named files: a pathspec absent from an older
    // ref (a sketchbook not yet rebased over households.json) fails the whole
    // archive, and the sweep must never trip on a branch's age.
    "WORLD",
  ]);
  // GNU tar reads a colon in an archive argument as host:path, so an absolute
  // Windows drive path looks remote. Extract from the temp directory instead.
  execFileSync("tar", ["-xf", "world.tar"], { cwd: dir, stdio: ["ignore", "pipe", "pipe"] });
  return dir;
}

function stakesFrom(path) {
  const parsed = JSON.parse(readFileSync(path, "utf8"));
  const rows = Array.isArray(parsed) ? parsed : parsed.stakes ?? parsed.positions ?? [];
  if (!Array.isArray(rows)) throw new Error("--stakes must be a JSON array (or {stakes:[...]})");
  return rows.map((row) => ({
    holder: row.holder,
    mark: row.mark,
    n: Number(row.n ?? 0),
    weight: Number.isFinite(Number(row.weight)) ? Number(row.weight) : Number(row.n ?? 0),
    tick: Number(row.tick ?? 0),
  }));
}

function escrowIndex(stakes) {
  const out = new Map();
  for (const row of stakes) out.set(row.mark, (out.get(row.mark) ?? 0) + row.n);
  return out;
}

// The offending row, dug out of the fold's own error text so the journal can
// name it. Best-effort by construction: the message is the fold's to phrase, so
// a shape this does not recognise yields null and the full detail still rides
// the report. Never throws — a quarantine must not itself be able to fail.
function firstStakeRowIn(message) {
  const m = String(message ?? "").match(/\{"stake":(\{.*?\})/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

// THE METER. A perf slice cannot be reported without one, and the number this
// counts is §4's own claim: "~28 whole-world O(m²) folds per settlement". It is
// reset per sweep and rides the report, so before-and-after is a receipt rather
// than a stopwatch somebody remembers holding.
export const foldMeter = { whole: 0, wholeMs: 0, delta: 0, deltaMs: 0, marks: 0, gitCalls: 0 };
export function resetFoldMeter() { foldMeter.whole = 0; foldMeter.wholeMs = 0; foldMeter.delta = 0; foldMeter.deltaMs = 0; foldMeter.marks = 0; foldMeter.gitCalls = 0; }

export function foldRef(repo, ref, stakes) {
  const t0 = performance.now();
  try { return foldRefInner(repo, ref, stakes); }
  finally { foldMeter.whole++; foldMeter.wholeMs += performance.now() - t0; }
}

function foldRefInner(repo, ref, stakes) {
  const dir = archiveRef(repo, ref);
  try {
    const marks = loadMarks(join(dir, "WORLD", "marks"));
    const markIds = new Set(marks.map((mark) => mark.id));
    const terrain = JSON.parse(readFileSync(join(dir, "WORLD", "skeleton.json"), "utf8"));
    const prevPath = join(dir, "WORLD", "world-state.json");
    const prev = existsSync(prevPath) ? JSON.parse(readFileSync(prevPath, "utf8")) : null;
    const hhPath = join(dir, "WORLD", "households.json");
    const registryFile = existsSync(hhPath) ? JSON.parse(readFileSync(hhPath, "utf8")) : null;
    // The same construction, on the tree actually being folded.
    const staleHere = refuseStaleHouseholds(registryFile, registryVerification, `${ref}:WORLD/households.json`);
    if (staleHere) throw refusal(staleHere, { phase: "registry-freshness", ref });
    const households = registryFile?.households ?? null;
    foldMeter.marks = Math.max(foldMeter.marks, marks.length);
    const state = fold({
      marks,
      terrain,
      stakes: stakes.filter((stake) => markIds.has(stake.mark)),
      prev,
      tick: Math.max(1, Number(prev?.tick ?? 0) + 1),
      households,
    });
    if (state.errors?.length)
      throw new Error(`${ref} folds with ${state.errors.length} error(s): ${JSON.stringify(state.errors[0])}`);
    // every authored consent word, by mark: the published shape drops it and the
    // sweep's verdicts read it (§ the consent word rides the view). Not written
    // anywhere: world-state.json is the exec'd fold's, below.
    Object.defineProperty(state, "consentOf", {
      value: new Map(marks.filter((mark) => consentMap(mark)).map((mark) => [mark.id, consentMap(mark)])),
    });
    return state;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * WHAT WAS THERE TO LOOK AT — derived the OTHER way (2026-08-27, the loud-empty
 * guard).
 *
 * The sweep's own reading of a sketchbook goes `draftBranches` → `markDelta` →
 * the three-readings supersession logic → candidates. That path is where a
 * starving crossing comes from: on 2026-08-25 and 08-26 it returned nothing at
 * all while sketchbooks held escrowed marks, and the crossing exited 0 green
 * twice a day for two days because "I found no candidates" and "there were no
 * candidates" print identically.
 *
 * This is the second opinion, and it is deliberately built from DIFFERENT
 * primitives: raw `for-each-ref` over both local and remote draft refs (not
 * `draftBranches`, which creates tracking branches and could itself be the
 * thing returning an empty list), and a raw `git diff --name-only` against main
 * (not `markDelta`, whose supersession reading is the subtlest code in this
 * file). It answers exactly one question — "is any sketchbook holding a mark
 * that the town has staked stamps behind" — and it has no vote on what should
 * publish. Only the CONTRADICTION is actionable: the crossing found nothing on
 * every channel, and this found something with escrow behind it.
 *
 * A survey that agrees with a zero crossing is the receipt that the quiet pass
 * was quiet because the town was quiet.
 *
 * ── WHOSE SKETCHBOOKS THESE ARE, UNDER A STORE CROSSING (2026-09-09) ────────
 *
 * That last sentence is a claim about the git era, and it does not carry across
 * on its own. On the office train's `SETTLEMENT_SOURCE=store` path the record
 * lives in the store, and the office does not hand this survey a smaller world
 * — it deletes every draft ref and then BUILDS one local sketchbook per
 * household before the sweep runs (`src/store-writedown.mjs`, in the office
 * repo, whose own words for these branches are "a scratch surface this crossing
 * makes for the sweep to read"). So a store crossing that carries anything
 * gives this survey `branches ≥ 1`, and the numbers below count surfaces the
 * crossing made seconds earlier rather than a register of work that was
 * waiting.
 *
 * NOTHING HERE CAN TELL THE DIFFERENCE, and it should not try: a ref count is
 * not an era, and the store path deliberately keeps it non-zero. The mode is
 * known in exactly one place — the office receipt, which reads it from
 * `SETTLEMENT_SOURCE_MODE` and carries it as `source:` beside these very counts
 * — and that is where the distinction belongs. Do not infer the era here.
 * (Measured against office `train/2026-w38` @ `a2bac38`; an earlier pass of
 * this lane inferred it from `branches === 0` and was wrong twice — that state
 * is unreachable on a carrying store crossing, and in the git era it is an
 * honestly quiet town.)
 */
export function surveySketchbooks(repo, mainBranch, escrow) {
  const refs = [
    ...git(repo, ["for-each-ref", "--format=%(refname:short)", "refs/heads/draft/"]).split(/\r?\n/),
    ...git(repo, ["for-each-ref", "--format=%(refname:short)", "refs/remotes/origin/draft/"]).split(/\r?\n/),
  ].map((line) => line.trim()).filter(Boolean);

  // One reading per household: a local branch and its origin counterpart are the
  // same sketchbook, and counting both would double every number here.
  const byHousehold = new Map();
  for (const ref of refs) {
    const household = ref.replace(/^origin\//, "").slice("draft/".length);
    if (!byHousehold.has(household)) byHousehold.set(household, ref);
    else if (!ref.startsWith("origin/")) byHousehold.set(household, ref); // local wins: it is what the sweep will judge
  }

  let deltaRows = 0;
  const escrowBacked = [];
  for (const [household, ref] of byHousehold) {
    let paths = [];
    try {
      paths = git(repo, ["diff", "--name-only", "--diff-filter=d", `${mainBranch}...${ref}`, "--", MARKS_PREFIX])
        .split(/\r?\n/).map((l) => l.trim()).filter((l) => l.endsWith("/mark.md"));
    } catch { continue; } // a ref with no merge base tells this survey nothing
    deltaRows += paths.length;
    for (const path of paths) {
      const id = idAt(repo, ref, path);
      const n = id ? (escrow.get(id) ?? 0) : 0;
      if (n > 0) escrowBacked.push({ household, ref, path, id, escrow: n });
    }
  }

  return {
    branches: byHousehold.size,
    delta_rows: deltaRows,
    escrow_backed_deltas: escrowBacked.length,
    escrow_backed: escrowBacked,
  };
}

export function draftBranches(repo) {
  const local = new Set(
    git(repo, ["for-each-ref", "--format=%(refname:short)", "refs/heads/draft/"])
      .split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
  );
  const remote = git(repo, [
    "for-each-ref", "--format=%(refname:short)", "refs/remotes/origin/draft/",
  ]).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (const remoteBranch of remote) {
    const branch = remoteBranch.replace(/^origin\//, "");
    if (local.has(branch)) continue;
    git(repo, ["branch", "--track", branch, remoteBranch]);
    local.add(branch);
  }
  return [...local].sort();
}

function markRows(out) {
  const parts = out.split("\0").filter(Boolean);
  const rows = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const status = parts[i];
    const path = parts[i + 1].replace(/\\/g, "/");
    if (!path.startsWith(MARKS_PREFIX) || !path.endsWith("/mark.md")) continue;
    rows.push({ status, path });
  }
  return rows;
}

// ── the three readings one sketchbook needs (§ supersession, #1697) ──────────
//
// `main..branch` is the CANDIDATE set: the paths where publishing would actually
// change main. It was the sweep's ONLY reading until this, and on its own it
// cannot say WHO moved a path — a mark MAIN amended after the branch was cut
// reads there exactly like a change the BRANCH is making. That is the whole
// mechanism of both recorded instances: fox-hearth's resurrected coordinates,
// and the-town/berth's silently widened grant on 2026-08-18.
//
// The other two readings answer it, and both are taken against the branch's own
// MERGE-BASE: what the sketchbook changed since it was cut, and what main
// changed since that same instant. A candidate the sketchbook never touched is
// main's amendment showing through a stale sketchbook and nothing else — so
// supersession falls out by construction rather than by policy, and a mark the
// resident genuinely edited is still their delta and still publishes.
export function markDelta(repo, main, branch) {
  const diff = (from, to) => markRows(git(repo, [
    "diff", "--name-status", "--no-renames", "-z", from, to, "--", "WORLD/marks",
  ]));
  // A sketchbook sharing NO history with main has no base to read against, and
  // `merge-base` exits non-zero rather than answering. That must not refuse the
  // whole crossing over one household's orphan branch, so it is treated as
  // contested throughout: every candidate takes the both-sides-moved path
  // below, whose advice — reseat and say it again — is exactly right for a
  // branch that was never cut from this world.
  let base = null;
  try { base = git(repo, ["merge-base", main, branch]).trim(); } catch { /* no common ancestor */ }
  const rows = diff(main, branch);
  if (!base) return rows.map((row) => ({ ...row, branchTouched: true, mainTouched: true }));
  const paths = (rows) => new Set(rows.map((row) => row.path));
  const byBranch = paths(diff(base, branch));
  const byMain = paths(diff(base, main));
  return rows.map((row) => ({
    ...row,
    branchTouched: byBranch.has(row.path),
    mainTouched: byMain.has(row.path),
  }));
}

/**
 * The id of the mark whose directory ENCLOSES this path — the loader's own
 * containment edge, recovered from the path rather than from a tree walk.
 *
 * `loadMarks` sets `_parentMarkId` while walking directories; the delta path
 * never builds that tree, so the edge is read here from the nearest ancestor
 * `mark.md`. The branch first (a family crossing together names its own
 * parent), then main. An id is `<by>/<slug>`, so the ancestor's own record
 * supplies the `by` and its directory supplies the slug.
 *
 * Null at the root, which is correct: a mark on open ground is enclosed by
 * nothing, and the standing walk stopping immediately is the honest answer.
 */
export function enclosingMarkId(repo, branch, mainBranch, path) {
  const parts = String(path).replace(/\\/g, "/").split("/");
  // parts: WORLD marks let-there-be-light [ …dirs… ] <slug> mark.md
  for (let depth = parts.length - 2; depth > 3; depth--) {
    const ancestor = `${parts.slice(0, depth).join("/")}/mark.md`;
    for (const ref of [branch, mainBranch]) {
      if (!hasObject(repo, `${ref}:${ancestor}`)) continue;
      const rec = recordAt(repo, ref, ancestor);
      if (rec?.id) return rec.id;
    }
  }
  return null;
}

/**
 * Each candidate's `at`/`points` composed into the world's frame, in place,
 * BY THE LOADER (POS-446).
 *
 * `frameMarks` is the walk `loadMarks` runs over a whole tree. A candidate's
 * frame depends only on its own directory ancestors and the root, so the walk
 * is handed exactly those, each read raw at the ref (`recordAt`: the file's
 * own numbers) with the directory edge `loadMarks` would have given it —
 * branch first, so a family crossing together frames on its parent's NEW
 * place, then main. The candidates themselves are in the list, so the walk
 * frames them in place; nothing here knows what a frame is.
 */
export function candidateInWorld(candidates, { repo, branch, mainBranch, pathOf }) {
  const MARK = "/mark.md";
  const rootPath = `${MARKS_PREFIX}${WORLD_ROOT_SLUG}${MARK}`;
  const byPath = new Map();
  for (const c of candidates) { const p = pathOf.get(c.id); if (p) byPath.set(p, c); }
  const readRaw = (path) => {
    for (const ref of [branch, mainBranch]) {
      if (!hasObject(repo, `${ref}:${path}`)) continue;
      try { return recordAt(repo, ref, path); } catch { return null; }
    }
    return null;
  };
  // the nearest ancestor directory holding a mark.md, as loadMarks' walk passes it down
  const parentPathOf = (path) => {
    const parts = path.split("/");
    for (let depth = parts.length - 2; depth > 3; depth--) {
      const ancestor = `${parts.slice(0, depth).join("/")}${MARK}`;
      if (byPath.has(ancestor) || hasObject(repo, `${branch}:${ancestor}`) || hasObject(repo, `${mainBranch}:${ancestor}`)) return ancestor;
    }
    return null;
  };
  const queue = [...byPath.keys()];
  for (let i = 0; i < queue.length; i++) {
    const up = parentPathOf(queue[i]);
    if (up && !byPath.has(up)) {
      const rec = readRaw(up);
      if (rec) { byPath.set(up, rec); queue.push(up); }
    }
  }
  if (!byPath.has(rootPath)) { const root = readRaw(rootPath); if (root) byPath.set(rootPath, root); }
  for (const [path, rec] of byPath) {
    const up = parentPathOf(path);
    rec._parentMarkId = up ? byPath.get(up)?.id ?? null : null;
  }
  frameMarks([...byPath.values()]);
  return candidates;
}

export function recordAt(repo, ref, path) {
  const record = parseRecord(readAt(repo, ref, path), path);
  const slug = basename(dirname(path));
  return { ...record, slug, id: `${record.by}/${slug}` };
}

/** Main's record at `path`, or null when main has none there (a new mark). */
function mainRecordAt(repo, ref, path) {
  try { return recordAt(repo, ref, path); } catch { return null; }
}

/** The ids of the marks filed inside `path`'s directory at `ref` that carry a place of their own (POS-688). */
export function positionedInside(repo, ref, path) {
  const dirPrefix = path.replace(/\/mark\.md$/, "/");
  return git(repo, ["ls-tree", "-r", ref, "--name-only", "--", dirPrefix])
    .split(/\r?\n/).map((l) => l.trim())
    .filter((l) => l.endsWith("mark.md") && l !== path)
    .map((l) => { try { const r = recordAt(repo, ref, l); return r.at ? r.id : null; } catch { return null; } })
    .filter(Boolean);
}

// A name for a row the crossing is only ever going to REPORT. It must not be
// able to fail the sweep: an unreadable record on a ref the resident is not
// publishing from is a journal line missing its id, not a refusal.
function idAt(repo, ref, path) {
  try { return recordAt(repo, ref, path).id; } catch { return null; }
}

/**
 * WLD-252: the main marks with NO registry row that the unpublish pass asks at all: at ✦0, not the town's, not withdrawn, not held, and not one this
 * crossing is publishing (its row is written by the publish). Their standing is walked like a row's, and the one verdict decides.
 */
export function unregisteredCandidates({ registry, mainFolded, escrow, gone = new Set(), touched = new Set() }) {
  return [...mainFolded.keys()].filter((id) => !Object.prototype.hasOwnProperty.call(registry.published, id)
    && (escrow.get(id) ?? 0) === 0 && !gone.has(id) && !touched.has(id)
    && !townOwned(mainFolded.get(id)) && !isHeld(mainFolded.get(id)));
}

/**
 * THE UNPUBLISH PASS: every registry row, then every unregistered candidate (WLD-252), asked of unpublish-verdict.mjs with what this crossing measured.
 * `result` is the crossing's result (`{ byId, viewed }`; `byId === mainFolded` when nothing was laid on main). Returns the rows to take, with each file's
 * content (a kept frame is written back from it). Reads git (the filing index, a row's path, the content) and nothing else; writes nothing.
 */
export function unpublishPass({ repo, mainBranch, registry, escrow, mainFolded, result, gone = new Set(), droppedTo = new Map(), unregisteredJudged = [], households = {}, staleRows = undefined }) {
  const filingOnMain = filingIndexAt(repo, mainBranch);
  const unpublished = [];
  const standingOf = (id) => () => (!result.byId ? undefined : gone.has(id) || !mainFolded.has(id) ? null
    : result.byId === mainFolded ? (mainFolded.get(id)?.tier ?? null) // nothing laid on main: the fold's own verdict
    : result.viewed.has(id) ? classifyMark(result.byId.get(id), result.byId) : undefined);
  for (const [id, row] of Object.entries(registry.published)) {
    const entry = droppedTo.has(id) ? { ...row, class: droppedTo.get(id) } : row;
    const verdict = unpublishVerdict(entry, {
      escrow: escrow.get(id) ?? 0,
      pathOnMain: () => hasObject(repo, `${mainBranch}:${entry.path}`),
      standing: standingOf(id),
      currentPath: () => filingOnMain(id),
      // a held thing is published but unplaced: never a candidate while held (POS-688)
      held: () => isHeld(result.byId?.get(id) ?? mainFolded.get(id)),
      ...(staleRows ? { staleRows } : {}),
    });
    if (verdict.unpublish !== true) continue;
    // `class` is the ROW's, as the registry holds it (a home row taken under G2
    // says home), and `walked` is what the walk found: every take walks commons.
    // The row's class is also what a kept frame's row is put back with, below.
    unpublished.push({
      household: entry.household,
      id,
      path: verdict.path,
      class: entry.class,
      walked: "commons",
      escrow: escrow.get(id) ?? 0,
      content: readAt(repo, mainBranch, verdict.path),
    });
  }
  // WLD-252: the marks with no row, asked of the SAME verdict with the same measured inputs. There is no stored path to trust, so the walk must reach
  // market ground and the mark's one current filing (by its stable id) must be found; `class` in the report says it had no row. Whose drafts a taken
  // mark returns to: a row names its sketchbook; a mark with no row returns to its household's own name, the house main's registry binds its author to
  // (`hh:starforge` → `starforge`, as the store-era rows are written). A handle the registry binds to no house is unread: nothing is taken.
  const houseNameOf = (mark) => {
    const house = households?.[mark?.household ?? mark?.by];
    return typeof house === "string" && /^hh:./.test(house) ? house.slice(3) : null;
  };
  for (const id of unregisteredJudged) {
    const mark = mainFolded.get(id);
    const household = houseNameOf(mark);
    if (!household) continue;
    const entry = unregisteredEntry(household);
    const verdict = unpublishVerdict(entry, {
      escrow: escrow.get(id) ?? 0,
      standing: standingOf(id),
      currentPath: () => filingOnMain(id),
      held: () => isHeld(result.byId?.get(id) ?? mark),
    });
    if (verdict.unpublish !== true) continue;
    unpublished.push({
      household: entry.household,
      id,
      path: verdict.path,
      class: "unregistered",
      walked: "commons",
      escrow: escrow.get(id) ?? 0,
      content: readAt(repo, mainBranch, verdict.path),
    });
  }
  return unpublished;
}

/** the publication registry at `mainRef` (WORLD/settlement-publications.json), or an empty one */
export function publicationRegistry(repo, mainRef) {
  if (!hasObject(repo, `${mainRef}:${REGISTRY_REL}`)) return { version: 1, published: {} };
  const parsed = JSON.parse(readAt(repo, mainRef, REGISTRY_REL));
  return {
    version: 1,
    published: parsed?.published && typeof parsed.published === "object" ? parsed.published : {},
  };
}

function writeRepoFile(repo, path, content) {
  const full = join(repo, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

// ── THE RE-HOME PASS IS GONE (the freeze, 2026-08-25) ───────────────────────
//
// What stood here moved directories. An outranking mark whose edge had stopped
// naming its tightest geometric container was re-filed by the save, on the
// author's behalf, with its numbers re-framed under a double round-trip check.
// It was careful machinery and it is deleted, because the founder repealed the
// law it enforced (LOGOS/state-and-time.md § The freeze):
//
//   "The re-home pass is DELETED from the settlement save. The settlement writes
//    a mark once; nothing moves it after. (This retires the publish+re-home
//    wedge — #1862's class — by removing the mover.)"
//
// Removing the mover is the whole repair. Every path-keyed reader in this world
// was correct until something moved a path; nothing moves a path now.
//
// The gate itself stays exactly where it was: the crossing still runs the lint
// and still refuses a tree that does not pass it.
function lintFindings(repo) {
  const r = spawnSync(process.execPath, [join(repo, "tools", "mark-lint.mjs"), "--json"], {
    cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  });
  if (r.error) throw new Error(`the lint could not be run: ${r.error.message}`);
  // 0 clean · 1 refused. (There was a 3 — REPAIR NEEDED — and it went with the
  // re-home pass; the gate has no repair to ask for now.) Anything else is the
  // lint itself failing, which is never something to interpret as a verdict on
  // the tree.
  if (![0, 1].includes(r.status))
    throw new Error(`mark-lint exited ${r.status}: ${String(r.stderr || r.stdout).trim().slice(0, 400)}`);
  try { return JSON.parse(r.stdout); }
  catch { throw new Error(`mark-lint did not answer in JSON (exit ${r.status}): ${String(r.stdout || r.stderr).trim().slice(0, 400)}`); }
}

const relative_ = (repo, p) => relative(repo, p).replace(/\\/g, "/");
const samePoint = (a, b) => a.x === b.x && a.y === b.y;

// ── the-already-standing (the-town/the-already-standing, 2026-08-23) ─────────
//
//   "A parked copy of a mark already standing in canon, identical but for its
//    frame and its hour, is the drain's to drop — nothing moves, nothing
//    refuses."
//
// The door parks every sited draft at the root (the-town/the-parked). A
// sketchbook cut before its own mark was filed re-offers that parked copy every
// crossing: the publish writes it back at the root, and without this drain the
// crossing refuses over paper naming a mark that has not moved. (The S45 class;
// the worldkeeper's 2026-08-23 daily is the derivation.)
//
// ITS TRIGGER CHANGED WITH THE FREEZE, AND ONLY ITS TRIGGER. Until 2026-08-25 the
// drain read the re-home findings — a parked copy always produced one, so the
// list of parked copies came free with the list of re-homes. "The re-home pass is
// DELETED from the settlement save", so the drain now asks the law's own question
// directly: which ids stand twice, with one of the two parked at the root. That
// is the better question anyway. It names a parked copy because it IS one, not
// because some other machinery happened to notice it on the way past.
//
// The frame is `at`/`points`/`coords`; the hour is `date`. Everything else must
// match to the character — authorship, kind, tier, extent, image, body, and any
// field a later schema adds, which is why the comparison walks the keys rather
// than listing them. The position is compared in the WORLD frame, which the
// loader composed for both copies out of the fold's own conversion; nothing is
// re-derived here. A difference in ANY of it is a real edit against a real
// seat, and it refuses exactly as it always has. This drops copies, never
// conflicts.
const FRAME_AND_HOUR = new Set(["at", "points", "coords", "date"]);
const LOADER_ADDED = new Set(["slug", "id", "body", "household"]);

function identicalButForFrameAndHour(parked, standing) {
  if (parked._error || standing._error) return false;
  if (parked.id !== standing.id || parked.by !== standing.by) return false;
  if (parked.body !== standing.body) return false;
  if (!parked.at || !standing.at || !samePoint(parked.at, standing.at)) return false;
  if (JSON.stringify(parked.points ?? null) !== JSON.stringify(standing.points ?? null)) return false;
  const named = (rec) => Object.keys(rec)
    .filter((k) => !k.startsWith("_") && !FRAME_AND_HOUR.has(k) && !LOADER_ADDED.has(k))
    .sort();
  const a = named(parked);
  const b = named(standing);
  if (a.join(" ") !== b.join(" ")) return false;
  return a.every((k) => JSON.stringify(parked[k]) === JSON.stringify(standing[k]));
}

function dropAlreadyStanding(repo) {
  const marks = loadMarks(join(repo, "WORLD", "marks"));
  const root = marks.find((mark) => mark.slug === WORLD_ROOT_SLUG);
  const rootId = root?.id ?? null;
  // PARKED means filed at the world root, and nothing else. The root is the one
  // seat the draft door ever chooses on an author's behalf (the-town/the-parked),
  // so it is the one seat a copy can occupy without its author having said
  // anything about where it belongs.
  const parkedAtRoot = (mark) => mark !== root && (mark._parentMarkId == null || mark._parentMarkId === rootId);

  const copiesById = new Map();
  for (const mark of marks) {
    if (mark._error || mark.id == null) continue;
    if (!copiesById.has(mark.id)) copiesById.set(mark.id, []);
    copiesById.get(mark.id).push(mark);
  }

  const dropped = [];
  for (const [id, copies] of copiesById) {
    if (copies.length < 2) continue;
    const parked = copies.filter(parkedAtRoot);
    const standing = copies.filter((mark) => !parkedAtRoot(mark));
    // Exactly one of each, or this is not the shape the law describes. Two
    // parked copies or two standing seats is a genuine collision about a real
    // id, and the gate below refuses it by name rather than the drain guessing
    // which one the town meant.
    if (parked.length !== 1 || standing.length !== 1) continue;
    const [copy] = parked;
    const [seat] = standing;
    if (!identicalButForFrameAndHour(copy, seat)) continue; // a real edit against a real seat, refused below
    const file = relative_(repo, copy._dir);
    // Nothing may be riding on the parked copy. Dropping a seat with a mark
    // inside it would MOVE something, and this law moves nothing.
    if (marks.some((mark) => mark !== copy && relative_(repo, mark._dir).startsWith(`${file}/`))) continue;
    if (hasObject(repo, `HEAD:${file}/mark.md`)) git(repo, ["rm", "-r", "-q", "--", file]);
    else rmSync(join(repo, file), { recursive: true, force: true });
    const to = relative_(repo, seat._dir);
    // Paths are the mark.md the rest of the crossing speaks in — the registry
    // row this restores names a file, and every other journal row does too.
    dropped.push({ mark: id, file, from_path: `${file}/mark.md`, standing_path: `${to}/mark.md`, to_parent: seat._parentMarkId ?? null });
    console.error(`[the-already-standing] dropped ${id} parked at ${file}/mark.md — already standing at ${to}/mark.md, identical but for its frame and its hour`);
  }
  return dropped;
}


function rollbackBeforeCommit(repo, touched) {
  for (const path of [...new Set(touched)]) {
    if (hasObject(repo, `HEAD:${path}`)) {
      try { git(repo, ["restore", "--staged", "--worktree", "--", path]); } catch { /* best effort */ }
    } else {
      rmSync(join(repo, path), { recursive: true, force: true });
    }
  }
}

function commit(repo, paths, message) {
  git(repo, ["add", "-A", "--", ...paths]);
  const staged = git(repo, ["diff", "--cached", "--name-only"]).trim();
  if (!staged) return git(repo, ["rev-parse", "HEAD"]).trim();
  git(repo, [
    "-c", `user.name=${process.env.BOT_NAME ?? "Postmark Worldkeeper"}`,
    "-c", `user.email=${process.env.BOT_EMAIL ?? "worldkeeper@postmark.invalid"}`,
    "commit", "--quiet", "-m", message,
  ]);
  return git(repo, ["rev-parse", "HEAD"]).trim();
}

// A path THIS crossing removed from main — an unpublish (escrow gone) names its
// mark.md; a withdrawal removes the whole seat, so its directory is the prefix.
function removedAtFactory(removed) {
  const files = new Set(removed.filter((p) => p.endsWith("/mark.md")));
  const dirs = removed.filter((p) => !p.endsWith("/mark.md"));
  return (path) => files.has(path) || dirs.some((d) => path === d || path.startsWith(`${d}/`));
}

function rebaseDrafts(repo, mainBranch, branches, returnedByHousehold, resettable, removed = [], eolBoundary = []) {
  const receipts = [];
  const removedAt = removedAtFactory(removed);
  for (const branch of branches) {
    const household = branch.slice("draft/".length);
    const returned = returnedByHousehold.get(household) ?? [];
    const mainSha = git(repo, ["rev-parse", mainBranch]).trim();

    // A sketchbook with no tree delta at the start of the crossing carries no
    // resident commits to replay. Move its ref straight to settled main: the
    // cost of a crossing then scales with active drafters, not household count.
    // A branch receiving an unpublished commons mark still needs a checkout so
    // the return commit has somewhere to be written.
    if (resettable.has(branch) && returned.length === 0) {
      git(repo, ["branch", "-f", branch, mainSha]);
      receipts.push({
        branch,
        head: git(repo, ["rev-parse", branch]).trim(),
        rebased_onto: mainSha,
        mode: "reset",
        returned: [],
        return_commit: null,
        eol_crossed: [],
      });
      continue;
    }

    const wtParent = mkdtempSync(join(tmpdir(), "postmark-draft-rebase-"));
    const wt = join(wtParent, "worktree");
    git(repo, ["worktree", "add", "--quiet", wt, branch]);
    const crossed = [];
    const droppedOnRemoved = [];
    const tipBefore = git(repo, ["rev-parse", branch]).trim();
    let normalizedTip = null;
    try {
      const rebaseEnv = { ...process.env, GIT_EDITOR: "true", GIT_SEQUENCE_EDITOR: "true" };
      // ── THE S58 CLASS (2026-09-05, draft/generalroam-boop): a sketchbook commit
      // that MODIFIES a mark this very crossing removed from main (the cottage
      // unpublished on its holder's own unstake) stops the replay on modify/delete,
      // which `-X theirs` cannot resolve — and the whole town's crossing refused.
      // The sketchbook's writes on a mark that is leaving the record are moot (the
      // return step below carries the mark back as a draft regardless), so a stop
      // whose EVERY unmerged path is a deleted-by-main / modified-by-sketchbook pair
      // on a path this crossing removed resolves toward the deletion, and a commit
      // emptied by that is dropped. Any other stop — one path the crossing did not
      // remove, one shape that is not DU — refuses by name exactly as before.
      const replay = () => {
        let pending;
        try { replayOnce(); return; } catch (error) { pending = error; }
        for (;;) {
          const unmerged = worktreeDirt(wt).filter((row) => row.x === "U" || row.y === "U");
          if (!unmerged.length) throw pending;
          const moot = unmerged.filter((row) => row.x === "D" && row.y === "U" && removedAt(row.path));
          if (moot.length !== unmerged.length) throw pending;
          for (const row of moot) { git(wt, ["rm", "-q", "--", row.path]); droppedOnRemoved.push(row.path); }
          const empty = (() => { try { git(wt, ["diff", "--cached", "--quiet"]); return true; } catch { return false; } })();
          try { git(wt, ["rebase", empty ? "--skip" : "--continue"], { env: rebaseEnv }); return; } catch (error) { pending = error; }
        }
      };
      const replayOnce = () => {
        // -X theirs — in a rebase, "theirs" is the commit being REPLAYED: the
        // sketchbook's own writes. The reseat is pure transport of a sketchbook
        // whose only readable truth is its final tree (markDelta and recordAt
        // both read final state), so a replay conflict is a transport
        // artifact, not a finding — and it resolves toward the sketchbook's own
        // word. The case that forced this (2026-08-11, draft/FluffUPando): a
        // record ADDED in one commit and REVISED in a later one; the sweep
        // publishes the FINAL blob to main, then the replay hits the earlier
        // add against that published version — add/add, different content —
        // one commit before the revise that makes them identical. Any
        // resident who edits their own draft before admission creates the
        // same shape. Main is never written by this step, and a sketchbook whose
        // final word genuinely differs from main simply carries that delta to
        // the next crossing, where the gate judges it as always.
        git(wt, ["rebase", "-X", "theirs", mainBranch], { env: rebaseEnv });
      };
      const refuseReplay = (error, fields = {}) => refusal(
        `${branch} did not rebase cleanly: ${String(error.stderr ?? error.message ?? error).slice(0, 240)}`,
        { phase: "rebase", branch, ...fields },
      );

      // ── the boundary, shape one: the sketchbook's OWN tree declares the law
      // and breaks it, so the fresh checkout is dirty BEFORE the replay begins.
      // Nothing can be marked inert here — main holds a different (trued) blob
      // for that path, and git will not move HEAD over a file it thinks has
      // local changes. Bring the paths into agreement with main and commit it
      // on the throwaway. The proof that this loses nothing is the sha: the
      // renormalized blob must be MAIN'S OWN, so the only thing the sketchbook
      // gives up is line endings it never chose. The rebase then drops the
      // commit as empty against a main that already obeys, and the reseated
      // branch carries no trace of it.
      {
        const dirt = clearEolOnlyDirt(wt);
        if (dirt.real.length)
          throw refusal(`${branch} checked out with uncommitted changes: ${dirt.real[0].entry}`,
            { phase: "rebase", branch, real_dirt: dirt.real.map((row) => row.entry) });
        if (dirt.irreconcilable.length) {
          const settled = [];
          for (const path of dirt.irreconcilable) {
            git(wt, ["add", "--renormalize", "--", path]);
            if (indexSha(wt, path) === blobAt(wt, mainBranch, path)) settled.push(path);
            else git(wt, ["reset", "--quiet", "HEAD", "--", path]);
          }
          if (settled.length !== dirt.irreconcilable.length)
            throw refusal(
              `${branch} carries line endings ${mainBranch} does not share: ${dirt.irreconcilable.find((p) => !settled.includes(p))}`,
              { phase: "rebase", branch, eol_dirt: dirt.irreconcilable },
            );
          normalizedTip = commit(wt, settled, `settlement: normalize ${settled.length} path(s) to ${mainBranch}'s line-ending law`);
          crossed.push(...settled);
        }
      }

      // ── the boundary, shape two, DECIDED FROM BLOBS (2026-09-10) ───────────
      // Read this beside the note thirty lines down and the one in
      // clearEolOnlyDirt: all three are the same warning, at three heights.
      //
      // Shape two used to be discovered only by letting `git rebase` trip over
      // it. It does not always trip. An eol violation is invisible to `stat` BY
      // CONSTRUCTION — the file on disk holds the blob's own bytes, at the
      // blob's own size, written by git's own checkout, and only the clean
      // filter on the way back IN disagrees. So whether the replay stops comes
      // down to whether git re-read the content or trusted the stat its own
      // checkout had just recorded, which is a timing question, not a fact
      // about the tree. clearEolOnlyDirt already says this out loud one level
      // down ("Ask git what it would store, not `git status`") and asks
      // hash-object instead. This step was still asking git status, by proxy.
      //
      // MEASURED, on a loaded box, on the exact shape of the falsifier below:
      // the sweep completed instead of refusing in 4 of 100 runs, and stripped
      // to raw git (worktree add; rebase -X theirs main) the rebase completed
      // in 1 of 60. Nothing about the trees differed between the runs.
      //
      // So the discrimination is made here, from the two blobs, before the
      // replay is asked anything. A path is on main's own eol boundary and the
      // sketchbook holds a DIFFERENT blob for it: the sketchbook wrote it, it
      // can never be carried inert (assume-unchanged would drop that write),
      // and the crossing refuses by name — every time, not four times in five.
      // A path the sketchbook did not write still has the same blob on both
      // sides, is still inert, and still takes the replay path below unchanged.
      {
        const wrote = eolBoundary.filter((path) => {
          const onBranch = blobAt(repo, branch, path);
          return Boolean(onBranch) && onBranch !== blobAt(repo, mainBranch, path);
        });
        if (wrote.length)
          throw refusal(
            `${branch} wrote a path whose blob violates ${mainBranch}'s own eol law and cannot be carried inert: ${wrote[0]}`,
            { phase: "rebase", branch, eol_dirt: wrote },
          );
      }

      try {
        replay();
      } catch (error) {
        // ── the boundary, shape two: MAIN's own blob is the violator, and the
        // sketchbook meets it only when the replay moves HEAD onto main while
        // building its todo list. Read the dirt BEFORE aborting — the abort
        // restores the branch tip, the old .gitattributes comes back with it,
        // and the boundary un-crosses itself, taking the evidence with it.
        const dirt = clearEolOnlyDirt(wt);
        const inert = dirt.irreconcilable.filter((path) => inertAcross(repo, path, mainBranch, branch));
        try { git(wt, ["rebase", "--abort"]); } catch { /* preserve original branch */ }

        // Every stopper must be eol-only AND inert across the replay. One real
        // modification among the phantoms, or one eol-dirty path the sketchbook
        // actually wrote, and the crossing refuses by name exactly as before.
        const normalizable = !dirt.real.length
          && inert.length === dirt.irreconcilable.length
          && (inert.length > 0 || dirt.cleared.length > 0);
        if (!normalizable) {
          throw refuseReplay(error, {
            real_dirt: dirt.real.map((row) => row.entry),
            eol_dirt: dirt.irreconcilable,
          });
        }

        // Here — and ONLY here — the path holds the same blob on both sides of
        // the replay, so the checkout onto main never has to rewrite the file
        // and git can be told to stop looking at it for the length of the
        // rebase. (Shape one cannot use this: there the blobs differ, and git
        // refuses to move HEAD over a file it will not touch.) The blob is
        // still wrong; a normalization commit on main is what actually retires
        // it, and the receipt says so out loud.
        crossed.push(...inert);
        if (inert.length) git(wt, ["update-index", "--assume-unchanged", "--", ...inert]);
        try {
          replay();
        } catch (retry) {
          try { git(wt, ["rebase", "--abort"]); } catch { /* preserve original branch */ }
          throw refuseReplay(retry);
        } finally {
          if (inert.length) git(wt, ["update-index", "--no-assume-unchanged", "--", ...inert]);
        }
      }

      for (const item of returned) writeRepoFile(wt, item.path, item.content);
      const returnCommit = returned.length
        ? commit(wt, returned.map((item) => item.path), `settlement: return ${returned.length} zero-escrow commons to ${branch}`)
        : null;

      const base = git(repo, ["merge-base", mainBranch, branch]).trim();
      if (base !== mainSha) throw refusal(`${branch} is not rebased on ${mainBranch}`, { phase: "rebase", branch });
      receipts.push({
        branch,
        head: git(repo, ["rev-parse", branch]).trim(),
        rebased_onto: mainSha,
        mode: "rebase",
        dropped_on_removed: droppedOnRemoved,
        returned: returned.map((item) => item.id),
        return_commit: returnCommit,
        // named, never silent: a path whose committed blob still violates main's
        // own eol law and had to be carried inert across this replay
        eol_crossed: crossed,
      });
    } catch (error) {
      // The shape-one normalization is a real commit, and it advanced the
      // sketchbook's ref before the replay was known to work. A crossing that
      // ends up refusing must leave that ref exactly where it found it — the
      // same rule the gate follows. Only rewind what nothing else has moved.
      if (normalizedTip && git(repo, ["rev-parse", branch]).trim() === normalizedTip) {
        try { git(wt, ["reset", "--hard", "--quiet", tipBefore]); } catch { /* named in the refusal either way */ }
      }
      throw error;
    } finally {
      try { git(repo, ["worktree", "remove", "--force", wt]); } catch { /* temp path only */ }
      rmSync(wtParent, { recursive: true, force: true });
    }
  }
  return receipts;
}

/**
 * The reason a mark carries when the FINAL GATE, not the sweep's own judgment,
 * held it back. Exported because the isolation pass asserts on it and a reason
 * string two files apart drifts the moment one of them is edited.
 */
export const SUITE_QUARANTINE_REASON =
  "the grammar suite refused this crossing while this mark was in it — held back so the rest of the town could settle; the mark stands in your sketchbook and crosses again once its geometry passes";

export function settlementSweep({
  repo = ROOT,
  stakesPath,
  mainBranch = "main",
  // unpublish-verdict.mjs § STALE_ROWS, handed in by tests only: the dial is
  // the module constant, and a crossing never names it (WLD-51).
  staleRows = undefined,
  // WHETHER THE REGISTRY WAS VERIFIED THIS CROSSING, stated by the caller that
  // holds the town clone. `{ verifiedAt }`, `{ unverified }`, or null for no
  // crossing context — see refuseStaleHouseholds. It is stored in a
  // module-scoped `registryVerification` rather than threaded through `foldRef`
  // because a parameter added to some call sites and not others is a
  // construction with a hole in it.
  registryVerification = null,
  // ── THE FINAL GATE'S OWN QUARANTINE (founder-mandated 2026-08-27, defect 4) ─
  //
  //   "ONE BAD MARK REFUSES THE WHOLE TOWN — the final suite gate is all-or-
  //    nothing: tonight vermillion's amend moving the-pando-peak to
  //    (-95458,-95458) turned vessel tests red and refused EVERYONE'S
  //    settlement."
  //
  // The sweep already quarantines per-sketchbook for FOLD errors. Nothing
  // mapped a SUITE failure back to an offending mark, because the suite runs
  // after the sweep is over and speaks in test names, not mark ids. This is the
  // seam that lets `tools/settlement-isolate.mjs` answer that question the only
  // way it can be answered soundly — by re-running the crossing without a
  // candidate and seeing whether the gate goes green.
  //
  // Held-back ids leave on the `left_drafted` channel like any other declined
  // row (their sketchbook keeps them, so nothing is lost and they cross again
  // next time) and are ALSO listed on `suite_quarantined`, because "the gate
  // refused your geometry" is a different thing to be told than "you need
  // escrow", and the household is owed the difference.
  suiteQuarantine = new Set(),
  // The loud-empty guard's sensor, injected so the guard itself can be
  // falsified. The contradiction it fires on — "the crossing saw nothing on
  // every channel, and a sketchbook is holding an escrow-backed mark" — cannot
  // be planted in a fixture through the front door: with the reading code
  // WORKING, seeing nothing and there being nothing are the same state, which is
  // exactly why the bug was invisible. So the seam is here, like `failAt` and
  // `beforeSwap` in the drain, and for the same reason: a guard whose trigger
  // condition cannot be reached in a test is a guard nobody has ever seen work.
  // Nothing in production passes it.
  surveyor = surveySketchbooks,
  // § the order's admission, injected for the same reason as `surveyor`: the
  // failure it guards (the result cannot be admitted, so nothing is taken)
  // cannot be planted through the front door. Nothing in production passes it.
  resultAdmitter = admitDelta,
} = {}) {
  resetFoldMeter();
  repo = resolve(repo);
  stakesPath = resolve(stakesPath ?? "");
  if (!existsSync(stakesPath)) throw new Error(`missing --stakes input: ${stakesPath}`);
  if (git(repo, ["branch", "--show-current"]).trim() !== mainBranch)
    throw refusal(`settlement sweep must run from ${mainBranch}`, { phase: "clean-check" });
  // A fresh clone of a main that declares eol=lf over a CRLF blob is dirty the
  // moment it is created, and no operator action makes it clean. That is a
  // repo defect to name, not a reason to refuse a crossing — but a real
  // uncommitted edit still stops everything, by name.
  // Judge before touching: a crossing about to refuse leaves the tree exactly
  // as it found it, so the operator reads their own uncommitted work back.
  const seen = classifyDirt(repo);
  if (seen.real.length)
    throw refusal(
      `settlement sweep needs a clean checkout: ${seen.real[0].entry}${seen.real.length > 1 ? ` (+${seen.real.length - 1} more)` : ""}`,
      { phase: "clean-check", real_dirt: seen.real.map((row) => row.entry) },
    );
  const gate = clearEolOnlyDirt(repo);
  for (const path of gate.irreconcilable)
    console.error(`[the-eol-boundary] ${path}: the committed blob violates ${mainBranch}'s own eol law — dirty by construction until a normalization commit lands`);

  const stakes = stakesFrom(stakesPath);
  const escrow = escrowIndex(stakes);
  const branches = draftBranches(repo);
  // The authorship wall (the PR lane, WRITES.md). Until 2026-08-05 the sweep
  // trusted branch names blindly — safe solely because the office pen was the
  // only writer of draft branches. With households holding their own pens, the
  // final publisher verifies what the door used to make inexpressible: a mark
  // whose registered author belongs to a DIFFERENT household than the branch
  // stays drafted. Both sides resolve through main's own registry
  // (households.json: handles + logins, one resolver); a handle or branch the
  // registry cannot bind is left alone — unverifiable is the status quo, never
  // a new refusal (registry lag must not strand the pen's own writes).
  let wallRegistry = { households: {}, logins: {} };
  let wallRegistryFile = null;
  try { const r = JSON.parse(readAt(repo, mainBranch, "WORLD/households.json")); wallRegistryFile = r; wallRegistry = { households: r.households ?? {}, logins: r.logins ?? {} }; }
  catch { /* no registry on main → the wall stands down entirely */ }
  // ── AND IT MAY NOT BE STALE (founder, 2026-09-09: "make sure this incident
  // cannot happen again by construction") ──────────────────────────────────────
  //
  // The sentence above says a registry the wall cannot bind leaves a branch
  // ALONE — "unverifiable is the status quo, never a new refusal". That is right
  // for registry LAG and wrong for registry STALENESS, and until this line the
  // two were the same thing: a file 33 days behind the town stood the wall down
  // for 21 households and looked exactly like a clean crossing.
  //
  // So the discriminator is whether anything CHECKED the registry against the
  // live town on this crossing — a fact only the office knows, because the
  // office holds the town clone. It states it, and this side reads the
  // statement: `{ verifiedAt }` proceeds whatever stamp the file carries,
  // `{ unverified }` proceeds and the caller is loud about it, and nothing at
  // all leaves the guard unarmed. See refuseStaleHouseholds in marks-fold.mjs.
  //
  // CORRECTED 2026-09-09, and this comment is the last citation of a repealed
  // rule in either tree. It read: "the crossing's pinned town sha is the
  // discriminator. Given one, a registry derived from any other tree refuses the
  // crossing by name." That rule compared the file's stamp to the crossing's pin
  // for EQUALITY, and the export rewrites the file only when the mapping moves
  // while the town takes 150-300 commits a day — so it refused every crossing
  // after a quiet one, and the town would have settled only on the days somebody
  // joined. What survives of it is narrow and is stated at the call below: a
  // claim of VERIFIED over a registry the export has never written cannot be
  // true, because a verified registry is a written one.
  //
  // CHECKED HERE, AND ALSO IN `foldRefInner`. The second call is not redundant
  // cover for a different ref: `foldRef` has ONE call site and it archives
  // `mainBranch`, so both calls see the same file today. It is there because the
  // fold is the reader whose failure is silent, and a future second call site —
  // a sketchbook folded on its own ref, which is exactly what the delta path
  // stopped doing — would carry an older registry with it. Corrected 2026-09-09:
  // this comment used to claim the fold reads a different copy per ref, which
  // was not true of any call site that exists.
  registryVerification = registryVerification ?? null;
  const staleWall = refuseStaleHouseholds(wallRegistryFile, registryVerification, `${mainBranch}:WORLD/households.json`);
  if (staleWall) throw refusal(staleWall, {
    phase: "registry-freshness",
    stamped: wallRegistryFile?.town_sha ?? null,
    verification: registryVerification,
  });
  // A SKETCHBOOK'S HOUSEHOLD, BY THE LANE'S OWN BINDING (WLD-122; Wright,
  // 2026-11-04T17:46:27Z, "one binding everywhere"). The same helper the first
  // knock and the PR wall use (lane-author.mjs § sketchbookHouse), over main's
  // own registry file: a `gh:<id>` name is that account's pinned household,
  // never a raw `logins` value. `known` with no `house` is an account the town
  // can name but binds to no household (an id the export left unbound, or no
  // `pinned_ids` rendered yet): it gains no rights, and the walls below refuse
  // it rather than stand down. A name the registry does not hold at all
  // (`known: false`) keeps the status quo above: left alone, never a new refusal.
  const branchBindingOf = (branchName) => sketchbookHouse(wallRegistryFile, branchName.slice("draft/".length));
  const UNBOUND = "authorship: this sketchbook's account is known to the registry but pinned to no household, so it publishes and withdraws nothing";
  const mainTree = git(repo, ["rev-parse", `${mainBranch}^{tree}`]).trim();
  const resettable = new Set(branches.filter(
    (branch) => git(repo, ["rev-parse", `${branch}^{tree}`]).trim() === mainTree,
  ));
  const registry = publicationRegistry(repo, mainBranch);
  const registryBefore = { ...registry.published };
  const published = [];
  // Every row that passed its sketchbook's walls, before the market is judged
  // against the crossing's result (§ the order, WLD-51).
  const pending = [];
  const leftDrafted = [];
  const withdrawn = []; // the revision family's terminal half (ruled 2026-08-19)
  // Paths whose withdrawal this crossing has ADMITTED so far. The stranded-
  // children gate below subtracts these, so a parent withdrawn together with
  // its children is not refused for children that are leaving with it (S56,
  // 2026-09-04: Lucien withdrew parcel + home + room in one drawer; the sweep
  // published the two children and refused the parcel as "2 mark(s) still
  // stand inside it on main" — postmark#2465). Admitted only, never intent: a
  // child whose own withdrawal is refused (escrow, wall, quarantine) still
  // anchors its parent, by name.
  const withdrawnPaths = new Set();
  // ONE POISONED SKETCHBOOK MUST NOT REFUSE THE WHOLE TOWN (founder, 2026-08-20).
  // Until now foldRef threw straight out of the loop below, so a single ref that
  // folded with errors refused the ENTIRE settlement — every other household's
  // work held hostage by one malformed row. Reopening makes that likely rather
  // than theoretical: many first settlements is exactly when a malformed row
  // arrives. A one-sketchbook quarantine beats a whole-town refusal — but only if it
  // SHOUTS, which is what this list is for.
  const quarantined = [];
  // The final gate's held-back rows, kept apart from the fold's quarantine
  // because they are a different finding: the fold's quarantine means "this
  // sketchbook wrote something inadmissible", this one means "the town's whole
  // grammar went red while this was in the crossing".
  const suiteQuarantined = [];
  const touched = [];
  // WLD-224: the keeper's flag (tools/parcel-captures.mjs), set after the fold. NOT checked until something looked: an object, never an
  // array, so an Office composer that predates it reads it as no outcome channel and ignores it.
  let parcelCaptureReport = { checked: false, why: "the crossing did not reach its fold, so nobody looked for a parcel taking in an older mark" };
  // `rehomed` was a channel here until 2026-08-25. It is gone rather than left
  // permanently empty: a report that always says zero is a state with no receipt,
  // and a reader still asking for it should fail loudly rather than learn nothing.
  // "The re-home pass is DELETED from the settlement save."
  const dropped = []; // § the-already-standing — the crossing's journal for a copy that was never a conflict

  // ── §4 · ONE WHOLE-WORLD FOLD, then k cheap checks per sketchbook ─────────
  //
  // "Target: fold main ONCE; per sketchbook, validate only its delta against
  // that folded state — O(k·m) per branch; keep ONE full fold of the merged
  // result as the final gate."
  //
  // Measured on a throwaway clone of the live record before this landed: 24
  // whole-world folds of 940 marks, 176.7 s of a 363.7 s settlement, to
  // adjudicate 37 delta rows. Per sketchbook the fold was only ~60% of the
  // cost — archive and loadMarks were the other 40% — and the delta path
  // retires all three, because validating k records needs no branch tree at
  // all, only k reads at the ref.
  const mainState = foldRef(repo, mainBranch, stakes);
  const admitBase = admissionBase(mainState, { households: wallRegistry.households, stakes });
  // THE CONSENT WORD RIDES THE VIEW (WLD-51). The fold's published shape drops
  // a ground's `consent`, and `classifyMark` reads it (mark-standing.mjs §
  // groundVerdict: a mark welcomed on another household's parcel stands home).
  // A view without it reads "market" where the fold's own tier says "home", so
  // every verdict this sweep reads off a view would part from the fold for a
  // welcomed mark. `foldRef` hands the words over beside the state.
  const mainFolded = new Map(mainState.marks.map((mark) => [mark.id,
    mainState.consentOf?.has(mark.id) ? { ...mark, [CONSENT_FIELD]: mainState.consentOf.get(mark.id) } : mark]));

  for (const branch of branches) {
    const household = branch.slice("draft/".length);
    const deltas = deletionsDeepestFirst(markDelta(repo, mainBranch, branch));

    // THE CANDIDATES — read at the ref, k of them, no tree materialized. Only
    // the rows this household is actually PUBLISHING: a deletion withdraws and
    // carries no record, and a row the sketchbook never touched is main's own
    // amendment showing through a stale copy (the supersession reading below).
    const candidates = [];
    const pathOfCandidate = new Map();
    for (const delta of deltas) {
      if (delta.status === "D" || !delta.branchTouched) continue;
      const rec = recordAt(repo, branch, delta.path);
      if (rec) pathOfCandidate.set(rec.id, delta.path);
      if (rec) candidates.push({
        ...rec,
        // THE DIRECTORY EDGE, which `recordAt` does not carry because it reads
        // one file and `loadMarks` gets this from walking a tree. Without it the
        // standing walk has nowhere to climb, and a mark standing on its
        // author's own parcel folds "market" instead of "home" — part 1's
        // finding 4, arriving from the other side. Resolved from the path
        // itself, at depth-many reads per candidate rather than a tree.
        _parentMarkId: enclosingMarkId(repo, branch, mainBranch, delta.path),
        // REPLACING is about the MARK, not the file: a mark canon already
        // holds is being revised at whatever path it now sits at — the
        // already-standing shape moves a parked copy from the root to its
        // re-homed seat and is emphatically not a second claim. Asking "is this
        // PATH on main" instead quarantined exactly that case (the devadavisson
        // falsifier caught it).
        //
        // The case this no longer catches — one branch tree holding one id at
        // TWO paths — is a composition fact, and §4 keeps the merged fold as the
        // final gate precisely so composition surfaces there.
        _replacing: mainFolded.has(rec.id),
      });
    }

    // THE CANDIDATES IN THE WORLD'S FRAME (POS-446, 2026-10-08). `recordAt`
    // reads one file, and a nested file's `at`/`points` are an OFFSET from
    // the mark that frames it (`coords: relative`). `admitDelta` judges every
    // view in the world's frame — its containment, its sovereignty and so the
    // class `classifyMark` reads below — so a nested candidate handed over raw
    // was judged at its offset, as if it stood next to the world's origin.
    //
    // THE INSTANCE: lupi's door amends of `lupi/the-unworn-step` (acts 7330
    // and 7470, S76 and S78). The file says (-3, 11) under her parcel; read as
    // world, that is the Quay Reach, so the amend classed `market` and was
    // KEPT for "commons needs escrow > 0" — while main's fold, and the store's
    // clearing, both had it at (-1408, -3032) on her own ground, `home`. The
    // store locked it; the file never received it.
    //
    // The frame is the LOADER'S OWN WALK (marks-fold.mjs § frameMarks), run
    // over the candidates and their directory ancestors read raw at the ref —
    // never a second copy of it. The file's own numbers ride as `_fileAt`,
    // exactly as `loadMarks` keeps them; a tree that declares no relative
    // frame keeps its numbers, as the loader leaves them.
    candidateInWorld(candidates, { repo, branch, mainBranch, pathOf: pathOfCandidate });
    const candidateById = new Map(candidates.map((c) => [c.id, c]));

    // THE QUARANTINE, and it is deliberately the FIRST thing in the sketchbook,
    // exactly as when it was a whole-tree fold: nothing is read, published,
    // withdrawn or touched until the sketchbook is known admissible, so the
    // conservative direction is preserved by skipping BEFORE any of that rather
    // than by unwinding after.
    //
    // WHAT CHANGED, and it is law rather than an optimization's side effect
    // (founder, 2026-08-24): "the crossing judges what a household publishes,
    // not what its stale tree happens to contain." The whole-tree fold
    // quarantined a household over any malformed row anywhere in its copy of
    // the world — including rows it was not publishing, and including rows that
    // are simply many crossings stale. Only the candidates are judged now. A
    // household whose PUBLISHED delta is bad still refuses, by name and in the
    // fold's own error grammar.
    const admitted = admitDelta(candidates, admitBase);
    if (admitted.errors.length) {
      // LOUD. The ref, the reason, and the row that poisoned it, so the
      // crossing's journal says whose sketchbook was set aside and what to fix.
      const first = admitted.errors[0];
      const detail = `${branch} publishes ${admitted.errors.length} inadmissible row(s): ${JSON.stringify(first)}`;
      quarantined.push({
        household, ref: branch,
        reason: "this sketchbook's own published rows could not be admitted, so it was set aside and the rest of the town settled without it",
        detail: detail.slice(0, 400),
        row: firstStakeRowIn(detail),
      });
      continue;
    }

    // The world this sketchbook is judged in: canon's fold, with its own
    // candidates laid over. Cross-household composition is NOT decided here and
    // never was — it surfaces at the merged fold below, exactly as §4 says.
    const folded = new Map(mainFolded);
    // A row the gate's isolation holds back never crosses, so it lends no ground
    // to its siblings either (WLD-51, B1). It is still ADMITTED with them, so the
    // sketchbook's errors and parent checks are what they always were (a naming
    // mark whose parent is the held parcel must not quarantine the household:
    // review-214, H1). Its view is kept out of the world its siblings are judged
    // in, and, only in a sketchbook that holds such a row, every sibling's
    // `sovereign` is read again against the ground that is left (a view's flag
    // was read against every parcel admitted beside it, the held one included).
    const held = candidates.filter((c) => suiteQuarantine.has(c.id)).map((c) => c.id);
    for (const [id, view] of admitted.views) if (!held.includes(id)) folded.set(id, view);
    if (held.length) sovereignInResult(new Map([...admitted.views].filter(([id]) => !held.includes(id))), folded);

    for (const delta of deltas) {
      // SUPERSESSION. The sketchbook has not touched this path since it was cut,
      // so the difference between them is main's own amendment read through a
      // stale sketchbook. Publishing it would revert main to what the sketchbook
      // remembers, which is the defect this whole reading exists to make
      // impossible. The row is reported rather than skipped: the crossing's
      // journal should say why main's word won.
      if (!delta.branchTouched) {
        leftDrafted.push({
          household,
          id: idAt(repo, delta.status === "D" ? mainBranch : branch, delta.path),
          path: delta.path,
          reason: "supersession: main amended this mark after this sketchbook's base, and the sketchbook carries no change to it",
        });
        continue;
      }
      if (delta.status === "D") {
        // WITHDRAWAL (founder-ruled 2026-08-19 — edit-law's revision family):
        // a branch-touched deletion of a household's own published mark is the
        // terminal supersession, and the settlement executes it: the record
        // leaves canon, its whole life stays in the log. The guards mirror
        // publish — town wall, authorship wall — plus the two a withdrawal
        // owns: escrow anchors (staked stamps must come back first; the door
        // checks the ledger too, this is the crossing's own belt) and no
        // stranded children (main must hold nothing inside the mark's ground —
        // orphan re-homing is arithmetic this lane does not do yet).
        const record = recordAt(repo, mainBranch, delta.path);
        const wid = idAt(repo, mainBranch, delta.path);
        if (!record || !wid) {
          leftDrafted.push({ household, id: null, path: delta.path, reason: "deletion of a path main does not hold — nothing to withdraw" });
          continue;
        }
        if (townOwned(record)) {
          leftDrafted.push({ household, id: wid, path: delta.path, reason: "the town wall: town-signed records never withdraw from a sketchbook" });
          continue;
        }
        const authorHh = wallRegistry.households[record.by] ?? null;
        const branchBinding = branchBindingOf(branch);
        if (branchBinding.known && !branchBinding.house) {
          leftDrafted.push({ household, id: wid, path: delta.path, reason: UNBOUND });
          continue;
        }
        const branchHh = branchBinding.house;
        if (authorHh && branchHh && authorHh !== branchHh) {
          leftDrafted.push({ household, id: wid, path: delta.path, reason: `authorship: "${record.by}" is not this sketchbook's to withdraw` });
          continue;
        }
        if ((escrow.get(wid) ?? 0) > 0) {
          leftDrafted.push({ household, id: wid, path: delta.path, reason: `escrow anchors the mark (${escrow.get(wid)}✦ staked) — stamps come back before a withdrawal` });
          continue;
        }
        const dirPrefix = delta.path.replace(/\/mark\.md$/, "/");
        const inside = git(repo, ["ls-tree", "-r", mainBranch, "--name-only", "--", dirPrefix])
          .split(/\r?\n/).map((l) => l.trim())
          .filter((l) => l.endsWith("mark.md") && l !== delta.path && !withdrawnPaths.has(l));
        if (inside.length) {
          const names = inside.map((p) => idAt(repo, mainBranch, p) ?? p).slice(0, 4).join(", ");
          leftDrafted.push({ household, id: wid, path: delta.path, reason: `${inside.length} mark(s) still stand inside it on main (${names}${inside.length > 4 ? ", …" : ""}) — withdraw or move them first` });
          continue;
        }
        if (suiteQuarantine.has(wid)) {
          // A WITHDRAWAL can redden the gate too — taking a mark out of canon
          // moves everything anchored on it. The isolator must be able to hold
          // one back for the same reason it holds a publish back.
          leftDrafted.push({ household, id: wid, path: delta.path, reason: SUITE_QUARANTINE_REASON });
          suiteQuarantined.push({ household, id: wid, path: delta.path, withdrawal: true });
          continue;
        }
        withdrawn.push({ household, id: wid, path: delta.path });
        withdrawnPaths.add(delta.path);
        continue;
      }
      const record = recordAt(repo, branch, delta.path);
      // THE TOWN WALL. It stands ahead of the authorship wall because the
      // authorship wall's courtesy — an author the registry cannot bind is left
      // to the status quo — is exactly what let a sketchbook's copy of the
      // berth's grant reach main: `the-town` is bound to no household by
      // construction, so it passed as an unverifiable stranger. Nothing signed
      // by the town publishes from a sketchbook, whatever the registry knows.
      //
      // ONE THING PASSES IT: a hand-off. Holding a thing is not authoring it, and
      // a hand-off prints the town's own record of where a thing is (held_by,
      // owned_by, and the place leaving or returning), so it lands on a thing
      // the town signed as on any other. `handOffOnly` is the whole of what
      // passes: every other field of the mark must read as it does on main, and
      // a place that moves while the thing stays on the ground is still the
      // author's move, which the wall still refuses.
      if (townOwned(record) && !handOffOnly(mainRecordAt(repo, mainBranch, delta.path), record)) {
        leftDrafted.push({ household, id: record.id, path: delta.path,
          reason: `the town wall: "${record.by}" writes the town's own record, which a founder's pen rules onto main and no sketchbook admits` });
        continue;
      }
      // the authorship wall: a registered author on a branch the registry binds
      // to a DIFFERENT household never publishes from it
      const authorHousehold = wallRegistry.households[record.by] ?? null;
      const branchBinding = branchBindingOf(branch);
      if (branchBinding.known && !branchBinding.house) {
        leftDrafted.push({ household, id: record.id, path: delta.path, reason: UNBOUND });
        continue;
      }
      const branchHousehold = branchBinding.house;
      if (authorHousehold && branchHousehold && authorHousehold !== branchHousehold) {
        leftDrafted.push({ household, id: record.id, path: delta.path,
          reason: `authorship: "${record.by}" is ${authorHousehold}'s resident; this sketchbook is ${branchHousehold}'s` });
        continue;
      }
      // BOTH SIDES MOVED IT. Neither copy is stale and the crossing has no way
      // to know which is meant, so it picks no winner: the reseat below brings
      // the sketchbook current, and a resident who still means their edit makes
      // it again on top of main's and publishes next crossing.
      if (delta.mainTouched) {
        leftDrafted.push({ household, id: record.id, path: delta.path,
          reason: "supersession: main amended this mark since your sketchbook's base — rebase and re-affirm" });
        continue;
      }
      const view = folded.get(record.id);
      const n = escrow.get(record.id) ?? 0;
      // ONE standing rule (tools/mark-standing.mjs): the parent-chain walk reaches
      // predicated laws with no coordinates, which the fold's geometric
      // `sovereign` flag structurally misses (Keemin's S1 live-debug catch).
      // The registry's own word for the verdict stays `class` — it is written on
      // disk in every published row, and renaming a field is a migration, not a
      // rename (RECONCILIATION § 9 Q2 ruled the vocabulary, not the ledger).
      //
      // This is the SKETCHBOOK'S reading (canon plus this household's own work).
      // It is no longer the verdict: the class is read off the crossing's whole
      // result below (§ the order). It stays as the class a row held back before
      // then is reported with, and as the fallback when the result cannot be
      // folded.
      const sketchClass = rowClassOf(classifyMark(view ?? record, folded));
      // The gate's isolation is asked BEFORE any class (WLD-51, B1): a row it
      // holds back is not part of the crossing, so nothing may be judged by it.
      if (suiteQuarantine.has(record.id)) {
        leftDrafted.push({ household, id: record.id, path: delta.path, class: sketchClass, escrow: n, reason: SUITE_QUARANTINE_REASON });
        suiteQuarantined.push({ household, id: record.id, path: delta.path, class: sketchClass, escrow: n });
        continue;
      }
      // A HAND-OFF THAT WOULD MOVE OTHER MARKS (POS-688). A thing printed as held has
      // no centre, and a mark filed inside its directory writes its numbers against
      // that centre: unplacing the frame would move them (the harm gate's "moved").
      // Two such things stood on main on 2026-10-18 (sable/one-month-paper-boat and
      // sol-am-lichterfenster/little-m-first-month-letter, each at {0,0} inside a
      // thing). The printout waits, by name, and the reads still show it in hands.
      const holdOnly = holdOnlyChange(mainRecordAt(repo, mainBranch, delta.path), record);
      if (holdOnly && isHeld(record)) {
        const framed = positionedInside(repo, mainBranch, delta.path);
        if (framed.length) {
          leftDrafted.push({ household, id: record.id, path: delta.path, class: sketchClass, escrow: n,
            reason: `a hand-off cannot print yet: ${framed.length} mark(s) filed inside it write their place against it (${framed.slice(0, 4).join(", ")}) and would move; the reads still show it in ${heldBy(record)}'s hands` });
          continue;
        }
      }
      // A HELD THING'S FIRST FILE (WLD-168): "the settlement sweep admits a held
      // thing's **first** file under the same hold-only exemption it gives a change
      // to an existing record". A thing taken into hands before it ever had a file
      // has no record on main to be a hand-off from, so `holdOnlyChange` (a change
      // between two records) cannot say it. It is held and stands nowhere, so it is
      // the town's record of where a thing is, like any hand-off, and no escrow is
      // asked of it. Only that: the mark is nowhere on main (not at this path, not
      // at any other), and it carries no place, so no ground crosses free.
      const heldFirst = !holdOnly && isHeld(record) && !mainFolded.has(record.id)
        && !hasObject(repo, `${mainBranch}:${delta.path}`)
        && ["at", "extent", "points"].every((k) => record[k] === undefined);
      pending.push({
        household,
        id: record.id,
        path: delta.path,
        class: sketchClass,
        escrow: n,
        content: readAt(repo, branch, delta.path),
        candidate: candidateById.get(record.id) ?? null,
        // A HAND-OFF, PRINTED (POS-688): the same mark moved into or out of hands and
        // nothing else. It is the town's record of where a thing is, never a
        // publication, so no escrow is asked of it below.
        hold_only: holdOnly,
        // A DROP (POS-688 D4 step 3, Darko 2026-10-19 09:27): out of hands onto ground. It
        // asks no escrow to print, like any hand-off, but where it now stands is judged
        // the way any mark is, so the registry takes the class its new place walks.
        ...(holdOnly && !isHeld(record) ? { dropped: true } : {}),
        // ITS FIRST FILE, HELD (WLD-168): asks no escrow either, but it is a first
        // publication, so the registry takes a new row for it below.
        ...(heldFirst ? { held_first: true } : {}),
      });
    }
  }

  // ── THE ORDER: TOWN, THEN SOVEREIGN, THEN MARKET (Darko, WLD-51, 2026-10-14) ──
  //
  //   "The settlement's order is always town, then sovereign (parcels), then
  //    market. A crossing applies all town-level work first, then all sovereign
  //    and parcel work, then judges market marks (escrow) against the result,
  //    so nothing earlier gets overruled by something later."
  //
  // TOWN is done before this file runs: the household registry is re-derived
  // and committed onto main ahead of the sweep (office deploy/settlement-auto.sh),
  // and nothing the town signs crosses from a sketchbook (the town wall above).
  //
  // SOVEREIGN is everything above that is not escrow: every sketchbook's
  // admission, its walls, its withdrawals. MARKET is "commons needs escrow > 0",
  // on both sides: a mark publishing, and a mark already published (the
  // unpublish loop). Both used to be judged too early:
  //
  //   · a mark publishing was judged against canon plus ITS OWN household's
  //     work, so a welcome written on another household's parcel in the same
  //     crossing did not count;
  //   · a mark already published was judged against main AS THE CROSSING FOUND
  //     IT, so a parcel published around a ✦0 commons mark in the same crossing
  //     did not protect it, and a household's own amend moving its ✦0 mark onto
  //     its own parcel was published AND unpublished in one crossing (WLD-51's
  //     gap read, P2: the amend was lost and the mark left).
  //
  // Both now read THE RESULT: main, with every withdrawal taken out and every
  // row this crossing would publish laid on it, ADMITTED TOGETHER by §4's own
  // delta admission (`admitDelta`, the fold's containment answer over the whole
  // folded world plus the candidates) rather than one sketchbook at a time.
  //
  // Not an overlay of views: a mark already on main carries the containment
  // the fold gave it then (`placementParent`), so laying a new parcel's view
  // beside it changes nothing until its containment is asked again. So every
  // mark the market judges is admitted too, as an amendment of itself, and so
  // is every main mark its walk then stands on, until no walk reaches a mark
  // whose containment was not asked again. And not a second whole-world fold:
  // §4 holds this crossing to ONE (tools/settlement-delta.test.mjs pins it),
  // and the delta admission exists to answer exactly this question for k marks
  // without one.
  //
  // First the ground-closure hold, so that the result holds no orphan.
  holdOrphans(pending);

  const gone = new Set(withdrawn.map((item) => item.id));
  // The marks the unpublish loop will ask standing of: candidate rows at ✦0,
  // commons and home alike, because standing decides in both directions (WLD-51
  // G2: a home row whose mark now walks market is taken like any other). Never
  // a mark the town signs: a view drops the `tier` line the constitution
  // shortcut reads (mark-standing.mjs), so re-admitted it would read market;
  // the fold's own tier answers for it (review-214, finding 3).
  const judged = Object.entries(registry.published)
    .filter(([id, entry]) => isCandidateRow(entry) && (escrow.get(id) ?? 0) === 0 && !gone.has(id)
      && !(mainFolded.has(id) && townOwned(mainFolded.get(id))))
    .map(([id]) => id);
  // WLD-252 (Darko, 2026-11-25 08:53 EST): a main mark with NO registry row is asked too, but only one that could be taken at all: at ✦0, not the town's,
  // not withdrawn, not held, and not one this crossing is publishing (its row is written below). Its standing is walked like a row's, and the one verdict
  // decides; the registry is never filled in for it, and nothing is taken on an input not read.
  const unregisteredJudged = unregisteredCandidates({ registry, mainFolded, escrow, gone, touched: new Set(pending.map((row) => row.id)) });
  judged.push(...unregisteredJudged);
  const candidateOf = new Map(pending.filter((row) => row.candidate).map((row) => [row.id, row.candidate]));

  // THE RESULT of laying `rows` on main (with every withdrawal taken out).
  // `byId`: the result, by id, in the public shape `classifyMark` walks; null
  // when it could not be admitted. `viewed`: the ids whose containment was asked
  // again, which are the only ones the market reads a verdict off. `laid`: the
  // rows it was asked with, so a later hold knows when to ask again.
  // every admission that failed this crossing, kept for the report: the hold
  // loop may ask again and get an answer, and the first failure is still news
  const resultErrors = [];
  function admitResult(rows) {
    const out = { byId: null, viewed: new Set(), laid: new Set(rows.map((row) => row.id)), rounds: 0, error: null };
    if (!rows.length && !gone.size) {
      // nothing laid on main: main IS the result, and its fold already answers
      out.byId = mainFolded;
      for (const id of judged) out.viewed.add(id);
      return out;
    }
    try {
      const baseMarks = [...mainFolded.values()].filter((mark) => !gone.has(mark.id));
      const base = admissionBase({ marks: baseMarks }, { households: wallRegistry.households, stakes });
      // A main mark asked again is handed over as an amendment of itself, with
      // the edge `loadMarks` would have given it (`_parentMarkId`): a predicate
      // or a naming mark is contained by that edge, not by geometry.
      const again = (view) => ({ ...view, _replacing: true, _parentMarkId: view.placementParent ?? null });
      const asked = new Map(rows.filter((row) => candidateOf.has(row.id)).map((row) => [row.id, candidateOf.get(row.id)]));
      for (const id of judged) if (!asked.has(id) && mainFolded.has(id)) asked.set(id, again(mainFolded.get(id)));
      const targets = [...new Set([...out.laid, ...judged])];
      for (;;) {
        out.rounds++;
        const { views } = resultAdmitter([...asked.values()], base);
        const byId = new Map(baseMarks.map((mark) => [mark.id, mark]));
        for (const [id, view] of views) byId.set(id, view);
        sovereignInResult(views, byId);
        let grew = false;
        for (const id of targets) {
          if (!views.has(id)) continue;
          for (const mark of standingWalk(byId.get(id), byId).chain) {
            if (asked.has(mark.id) || !mainFolded.has(mark.id) || townOwned(mark)) continue;
            asked.set(mark.id, again(mainFolded.get(mark.id)));
            grew = true;
          }
        }
        if (!grew || out.rounds >= 32) {
          out.byId = byId;
          out.viewed = new Set([...views.keys()]);
          return out;
        }
      }
    } catch (error) {
      // LOUD, AND NEVER THE TOWN'S REFUSAL. The merged fold below is still the
      // gate for a result that cannot compose; here a failure only means the
      // order cannot be asked. Publishes fall back to their sketchbook's reading
      // (the rule before WLD-51); the unpublish loop takes NOTHING, because a
      // mark is never taken on a walk not run.
      out.byId = null;
      out.viewed = new Set();
      out.error = String(error?.message ?? error).slice(0, 400);
      resultErrors.push(out.error);
      console.error(`[the-result] this crossing's result could not be admitted, so the order could not be asked: publishes are judged by their own sketchbooks, and nothing is unpublished. ${out.error}`);
      return out;
    }
  }
  let result = admitResult(pending);

  // MARKET, PUBLISHING: each row's class is read off the result.
  for (const { candidate, ...row } of pending) {
    const rowClass = result.viewed.has(row.id) ? rowClassOf(classifyMark(result.byId.get(row.id), result.byId)) : row.class;
    if (rowClass !== "commons" || row.escrow > 0 || row.hold_only || row.held_first) {
      published.push({ ...row, class: rowClass });
      continue;
    }
    leftDrafted.push({ household: row.household, id: row.id, path: row.path, class: rowClass, escrow: row.escrow, reason: "commons needs escrow > 0" });
  }
  // The family crosses together, and a verdict whose ground stayed behind is let go.
  settlePublished();

  // MARKET, PUBLISHED. The marks this sweep admitted (the registry's rows) and,
  // since WLD-252, a main mark with no row that could be taken at all (below):
  // registry absence is no exemption, and no stored path or class is invented
  // for it. THE RULE IS unpublish-verdict.mjs's
  // (postmark#3757), the one the office's stakes warning reads too; this loop
  // measures and acts. A verdict of `null` (an input not measured) unpublishes
  // nothing, as a skipped row always did.
  //
  // The standing is the RESULT's (§ the order). A mark the result does not hold
  // (the fold dropped it, or the crossing withdrew it) walks nowhere: `null`,
  // and the stored rules decide, as before. A result that could not be folded
  // answers `undefined`: unread, and nothing is taken.
  //
  // Ground the result counts on can still be held back later, by the reparent
  // verb's door below. A mark kept by such ground is kept this crossing and
  // judged again at the next: the direction that takes nothing on a premise
  // that moved.
  // a drop is judged where it now stands, at this settlement (POS-688 D4 step 3)
  const droppedTo = new Map(published.filter((row) => row.dropped).map((row) => [row.id, row.class]));
  const unpublished = unpublishPass({ repo, mainBranch, registry, escrow, mainFolded, result, gone, droppedTo, unregisteredJudged, households: wallRegistry.households, staleRows });

  // § THE REPARENT VERB TAKES THE RETURN (2026-09-16, POS-102 · postmark#2865).
  // A zero-stake frame with standing marks filed under it used to be KEPT here
  // (world PR #79's no-stranded-children gate, the morning the 05:45Z crossing
  // caught twelve marks moving by up to a kilometre when limen's terraces left).
  // The gate is retired: the frame leaves, and `keepWorldAcross` — after every
  // structural edit of this crossing has been made, below — re-expresses each
  // mark it framed against the next frame up so that nothing moves. The seat
  // stands as their filing. What survives of the gate is its DOOR: a mark that
  // cannot keep its place exactly (a rounding in doubles) keeps its frame
  // standing, by name, on the left_drafted channel.

  // § the ground-closure hold (2026-08-21, the goodie-bag crossing): a mark
  // publishes only onto ground that is already canon or crossing WITH it. The
  // eligible set was not ancestor-closed, so one staked child under a drafted
  // parent crossed alone — its filing orphaned, its frame resolved past the
  // missing mark into the lake, and every settlement since 08-20 17:45Z
  // refused at the gate over it. The family crosses together or the child
  // waits, loudly — the quarantine's own grammar, one level down. It runs
  // twice (WLD-51): over every row before the result is folded, so the result
  // holds no orphan, and over what publishes after the market is judged.
  function holdOrphans(rows) {
    const removed = [];
    for (let held = true; held;) {
      held = false;
      const crossing = new Set(rows.map((item) => item.path.replace(/\\/g, "/")));
      for (let i = rows.length - 1; i >= 0; i--) {
        const item = rows[i];
        const parts = item.path.replace(/\\/g, "/").split("/");
        // `depth > 3` — the same floor `enclosingMarkId` walks to, and the two must
        // agree about what an ancestor IS or the hold guards an edge nobody reads.
        // parts: WORLD marks <first> [ …dirs… ] <slug> mark.md, and that <first>
        // segment is never a mark's parent: under the fossil tree it is the world
        // root (always canon, so the old floor only ever reached it to skip it),
        // and under the id-keyed layout the freeze introduced it is a HOUSEHOLD
        // namespace with no mark.md in it at all. At the old floor of 2 every mark
        // filed at its id — "New marks are filed by identity — WORLD/marks/
        // <household>/<slug>/" — was held forever, waiting on ground that is a
        // directory rather than a mark and can therefore never cross.
        for (let depth = parts.length - 2; depth > 3; depth--) {
          const ancestorDir = parts.slice(0, depth).join("/");
          const ancestor = `${ancestorDir}/mark.md`;
          if (!ancestor.startsWith(MARKS_PREFIX)) break;
          if (crossing.has(ancestor)) continue;                       // crossing together
          if (hasObject(repo, `${mainBranch}:${ancestor}`)) continue; // already canon
          if (seatStandsOnMain(repo, mainBranch, ancestorDir)) continue; // a husk: the frame left, its filing stands — the ground is the next frame up, and it is canon (the reparent verb, 2026-09-16)
          rows.splice(i, 1);
          removed.push(item);
          leftDrafted.push({ household: item.household, id: item.id, path: item.path, class: item.class, escrow: item.escrow,
            reason: `held: its ground ${ancestorDir.slice(MARKS_PREFIX.length)} is still drafted — the family crosses together (stake the ground, or the child waits)` });
          held = true;
          break;
        }
      }
    }
    return removed;
  }

  // § A VERDICT WHOSE GROUND STAYED BEHIND (WLD-51, B2). The result the market
  // was judged on laid every row this crossing MIGHT publish, and some did not
  // publish (escrow, then the closure hold above, then the reparent verb's door
  // below). A ✦0 row judged home on ground that then stayed behind would
  // publish under a "home" row while standing on nothing of its household's,
  // and the sweep never reaches such a mark again (WLD-51's gap read, R3). So
  // whenever what publishes is no longer what the result was asked with, the
  // result is asked again with exactly what publishes, and every row is judged
  // again on it: a ✦0 row that now walks commons waits in its sketchbook. The
  // two holds alternate until neither lets anything else go, because a row let
  // go by one can be the ground or the filing parent the other counted on.
  function settlePublished() {
    const removed = [];
    for (;;) {
      removed.push(...holdOrphans(published));
      const now = published.map((row) => row.id);
      if (now.length === result.laid.size && now.every((id) => result.laid.has(id))) return removed;
      result = admitResult(published);
      if (!result.byId) return removed;   // the order could not be asked again: the first reading stands
      for (let i = published.length - 1; i >= 0; i--) {
        const row = published[i];
        if (!result.viewed.has(row.id)) continue;
        const cls = rowClassOf(classifyMark(result.byId.get(row.id), result.byId));
        // a held first file stands on no ground, so none of it can have stayed behind (WLD-168)
        if (cls !== "commons" || row.escrow > 0 || row.held_first) { row.class = cls; continue; }
        published.splice(i, 1);
        removed.push(row);
        leftDrafted.push({ household: row.household, id: row.id, path: row.path, class: "commons", escrow: row.escrow,
          reason: "held: the ground it stood on did not cross this settlement, so it holds none, and commons needs escrow > 0 — it waits in its sketchbook and crosses with its ground" });
      }
    }
  }

  // A row let go AFTER the write (the reparent verb's door) is taken back out of
  // the tree: main's own copy restored where main holds the path, the file and
  // its emptied seats removed where it does not, and its registry row put back
  // as main had it.
  function unwrite(row) {
    if (hasObject(repo, `${mainBranch}:${row.path}`)) {
      writeRepoFile(repo, row.path, readAt(repo, mainBranch, row.path));
    } else {
      rmSync(join(repo, row.path), { force: true });
      const marksRoot = join(repo, "WORLD", "marks");
      for (let seat = dirname(join(repo, row.path)); seat !== marksRoot && seat.startsWith(marksRoot) && existsSync(seat) && !holdsAStandingMark(seat); seat = dirname(seat))
        rmSync(seat, { recursive: true, force: true });
      if (touched.includes(row.path)) touched.splice(touched.indexOf(row.path), 1);
    }
    if (registryBefore[row.id]) registry.published[row.id] = registryBefore[row.id];
    else delete registry.published[row.id];
  }

  // ── THE LOUD-EMPTY GUARD (founder-mandated 2026-08-27) ─────────────────────
  //
  //   "A sweep finding zero candidates while draft branches hold escrowed marks
  //    completes green."  — defect 3 of the drain night
  //
  // The failure this ends is not a wrong answer, it is a CONFIDENT NOTHING. On
  // 2026-08-25 and 08-26 crossings reported "0 published, 0 unpublished", exited
  // 0, and were read as quiet days — while the town had staked stamps behind
  // marks sitting in sketchbooks the crossing never saw.
  //
  // The condition is a contradiction, not a threshold: EVERY outcome channel is
  // empty (the crossing had nothing to say about anything, which is different
  // from having declined things for reasons) AND the independent survey above
  // found at least one escrow-backed delta. A crossing that left marks drafted
  // for stated reasons is not starving — it is working, and it says so on the
  // left_drafted channel. Only "I saw nothing, and something was there" refuses.
  const survey = surveyor(repo, mainBranch, escrow);
  const sawNothing = published.length === 0 && unpublished.length === 0
    && leftDrafted.length === 0 && withdrawn.length === 0
    && quarantined.length === 0 && dropped.length === 0;
  if (sawNothing && survey.escrow_backed.length) {
    const first = survey.escrow_backed[0];
    const e = refusal(
      `starving crossing: the sweep found no candidates on any channel, but ${survey.escrow_backed.length} escrow-backed mark(s) stand in sketchbooks — first, ${first.id} on ${first.ref} with ${first.escrow}✦ staked. Publishing nothing here would be a quiet day that is not one.`,
      { phase: "loud-empty" },
    );
    e.starving = survey.escrow_backed.slice(0, 20);
    e.surveyed = { branches: survey.branches, delta_rows: survey.delta_rows, escrow_backed_deltas: survey.escrow_backed_deltas };
    throw e;
  }

  // THE WORLD AS IT STOOD, before a byte of this crossing's structural edits: the
  // reparent verb's before-side — every standing mark's world position and the
  // mark that framed it. Taken once, here, so publish and unpublish are one edit.
  const worldBefore = snapshotWorld(join(repo, "WORLD", "marks"));
  let reframed = [];
  try {
    for (const item of published) {
      writeRepoFile(repo, item.path, item.content);
      touched.push(item.path);
      // A HAND-OFF IS NOT A PUBLICATION (POS-688): the registry row stays what it was,
      // and founding estate stays out of it. A DROP onto ground takes the class its
      // new place walks (D4 step 3): a thing born at home and set down on the commons
      // is a commons mark now, and the dropper's 1✦ is what keeps it.
      if (item.hold_only) { if (registry.published[item.id]) registry.published[item.id] = { ...registry.published[item.id], path: item.path, ...(item.dropped ? { class: item.class } : {}) }; }
      else registry.published[item.id] = {
        household: item.household,
        path: item.path,
        class: item.class,
      };
    }
    const seats = [];
    for (const item of unpublished) {
      rmSync(join(repo, item.path), { force: true });
      // § the husk (2026-09-07, S61 — #2430's second half). An unpublished
      // mark's directory is its historical filing only while a record stands
      // in it. With mark.md gone and no mark standing beneath it, the seat is
      // empty — remove it whole, the way a withdrawal does. Git never sees an
      // empty directory, but the freeze test reads the WORKING TREE, and a
      // directory-without-mark.md is "a broken filing" there: the husk left
      // by berthillon's unstaked cone refused S61 unattributably, exactly as
      // vermillion's launching pad refused four runs on 09-03. A seat that
      // still holds a standing child keeps standing: the child's filing is
      // its own.
      seats.push(join(repo, dirname(item.path)));
      touched.push(item.path);
      delete registry.published[item.id];
    }
    // THE SECOND PASS (2026-09-16, the 09-16 return's first crossing): the seat
    // check used to run inside the loop, so a parent unpublished BEFORE its child
    // still saw the child standing and kept its seat — and when the child left a
    // moment later the parent's directory stayed behind empty: exactly the husk
    // the S61 fix removes, made again by ordering (caelum/the-still-lake, whose
    // the-swing left in the same crossing). Ask the question once more after
    // every removal, and walk up: a seat emptied here can empty its parent's
    // seat in turn, up to the first directory that still files a mark.
    const marksRoot = join(repo, "WORLD", "marks");
    for (let seat of seats) {
      while (seat !== marksRoot && seat.startsWith(marksRoot) && existsSync(seat) && !holdsAStandingMark(seat)) {
        rmSync(seat, { recursive: true, force: true });
        seat = dirname(seat);
      }
    }
    for (const item of withdrawn) {
      // the child guard held, so mark.md is the directory's only record —
      // remove the whole seat; the id may predate the registry (founding
      // estate), so the delete is unconditional and harmless when absent.
      rmSync(join(repo, dirname(item.path)), { recursive: true, force: true });
      touched.push(item.path);
      delete registry.published[item.id];
    }

    // § THE REPARENT VERB, both directions at once (2026-09-16, POS-102 ·
    // postmark#2865). Every structural edit of this crossing has now been made:
    // frames published (returned), frames unpublished or withdrawn (left). A
    // standing mark whose FRAME is a different mark than it was composes
    // somewhere else on paper; `keepWorldAcross` rewrites its numbers against
    // the frame it has now so that it composes to exactly the position it held,
    // then reloads the tree and proves it. A frame that left hands its children
    // to the next frame up; a frame that returned takes them back. The records
    // this crossing itself wrote keep their authors' numbers (`skip`).
    //
    // THE DOOR: a mark whose position does not survive re-framing in doubles is
    // refused by the verb, never moved by rounding. The frame nearest above it
    // that LEFT this crossing is put back and KEPT by name (the receipt's KEEP
    // line); one that RETURNED this crossing is held back in its sketchbook
    // instead. Then the pass runs again without it. Anything else refuses the
    // crossing with the mark named.
    for (;;) {
      try {
        reframed = keepWorldAcross(join(repo, "WORLD", "marks"), worldBefore, {
          skip: new Set(published.map((item) => join(repo, item.path))),
        });
        break;
      } catch (e) {
        if (!(e instanceof ReframeRefusal) || !e.refused?.length || !e.refused[0].file) throw e;
        const stuck = e.refused[0];
        const stuckPath = relative(repo, stuck.file).replace(/\\/g, "/");
        const nearestAbove = (rows) => rows
          .filter((row) => stuckPath.startsWith(`${dirname(row.path).replace(/\\/g, "/")}/`))
          .sort((a, b) => b.path.length - a.path.length)[0];
        const left = nearestAbove(unpublished);
        if (left) {
          writeRepoFile(repo, left.path, left.content);
          unpublished.splice(unpublished.indexOf(left), 1);
          // a kept frame gets back the row it had; one that had none (WLD-252) stays without one
          if (left.class !== "unregistered") registry.published[left.id] = { household: left.household, path: left.path, class: left.class };
          leftDrafted.push({ household: left.household, id: left.id, path: left.path, class: left.class, escrow: left.escrow,
            reason: `kept: ${stuck.id} stands inside it and cannot keep its place exactly if it leaves (${stuck.reason}) — the frame stays until it is staked, or the mark is re-expressed by hand` });
          continue;
        }
        const back = nearestAbove(published);
        if (back) {
          rmSync(join(repo, back.path), { force: true });
          published.splice(published.indexOf(back), 1);
          if (touched.includes(back.path)) touched.splice(touched.indexOf(back.path), 1);
          delete registry.published[back.id];
          leftDrafted.push({ household: back.household, id: back.id, path: back.path, class: back.class, escrow: back.escrow,
            reason: `held: ${stuck.id} stands inside it and cannot keep its place exactly if it returns (${stuck.reason}) — the frame waits in its sketchbook until the mark is re-expressed by hand` });
          // what was judged on it, or filed under it, waits with it (WLD-51, B2)
          for (const row of settlePublished()) unwrite(row);
          for (const row of published) if (registry.published[row.id] && (!row.hold_only || row.dropped)) registry.published[row.id].class = row.class;
          continue;
        }
        throw e;
      }
    }
    for (const row of reframed) touched.push(relative(repo, row.file).replace(/\\/g, "/"));

    writeRepoFile(repo, REGISTRY_REL, `${JSON.stringify(registry, null, 2)}\n`);
    touched.push(REGISTRY_REL);

    // § the-already-standing — the one pass left between the publish and the
    // gate, and it DROPS rather than moves. Nothing moved, so the crossing
    // publishes nothing for a dropped copy and the registry goes on naming the
    // seat that stands. The publish above had already overwritten the row with
    // the parked copy's root path; leaving that would point the ledger at a
    // directory the drain just took away.
    for (const item of dropAlreadyStanding(repo)) {
      touched.push(item.from_path);
      const i = published.findIndex((row) => row.id === item.mark);
      const row = i >= 0 ? published[i] : null;
      if (i >= 0) published.splice(i, 1);
      dropped.push({
        household: row?.household ?? null,
        id: item.mark,
        path: item.from_path,
        standing_path: item.standing_path,
        reason: "the-already-standing: identical to the mark already standing in canon but for its frame and its hour — the drain dropped the parked copy; nothing moved",
      });
      const entry = registry.published[item.mark];
      if (entry) entry.path = item.standing_path;
    }
    if (dropped.length) writeRepoFile(repo, REGISTRY_REL, `${JSON.stringify(registry, null, 2)}\n`);

    // THE FINAL ACCOUNT (WLD-266, POS-1291). Every restoration decision above is made (a kept frame was put back into the tree and taken out of
    // `unpublished`; a returned frame was held back and taken out of `published`), so `unpublished` and `withdrawn` now say what this crossing finally
    // removed. A mark that was written as a published row (a drop's hand-off prints one) and then lawfully removed in the same crossing, as the bottle
    // was on 2026-11-30 once its owner's welcome made it a visitor's unbacked thing on another household's ground, is not a publication: the tree
    // does not hold it, the registry row is gone, and the counts, the commit line and the report must say so. Only an id explicitly declared removed leaves
    // the list: nothing here asks whether a file exists, so a mark that is missing with no declaration is still reported as it was and the harm gate's
    // two-way check (`lost`) still refuses it.
    {
      const removedIds = new Set(unpublished.map((item) => item.id));
      for (let i = published.length - 1; i >= 0; i--) if (removedIds.has(published[i].id)) published.splice(i, 1);
    }

    // Now the gate, and it wants a CLEAN tree: an error refuses as it always
    // has. There is no second arm any more — the re-home that used to survive
    // its own pass cannot exist, because "the settlement writes a mark once;
    // nothing moves it after."
    const verdict = lintFindings(repo);
    if (verdict.errors) {
      // EVERY ERROR, NOT THE FIRST, AND THE PHASE IT HAPPENED IN (2026-08-30).
      // This was a bare `new Error` — the one refusal site in this file that did
      // not go through refusal(), which is why the receipt read "phase":"unknown"
      // while every other site names rebase / clean-check / loud-empty. And it
      // forwarded one error of N: on 2026-08-31T02:39:26Z it sent 1 of 2, so an
      // operator repairing the named mark would rerun a thirty-minute crossing
      // and meet the second. Each entry carries its FILE, which is the only
      // field a reader can test against canon — the prose names the reference
      // too, and the reference is in canon by construction.
      const errs = (verdict.findings ?? []).filter((f) => f.sev === "ERROR");
      throw refusal(
        `the crossing does not lint clean: ${verdict.errors} error(s), first — ${errs[0]?.msg?.slice(0, 240)}`,
        { phase: "lint", errors: errs.map((f) => ({ file: f.file ?? null, msg: f.msg ?? "" })) },
      );
    }
    // WHAT THE CROSSING LET THROUGH, on the journal, by name. An advisory nobody
    // reads is not an advisory — and gate B is advisory on purpose right now
    // (mark-lint §6), so the marks it flags would otherwise cross in silence and
    // the town would learn the id-keyed layout had not arrived only when someone
    // went looking. Warnings never fail a crossing; they are said out loud.
    for (const f of verdict.findings ?? [])
      if (f.sev === "WARN") console.error(`[lint-advisory] ${f.file}: ${f.msg}`);

    execFileSync(process.execPath, [join(repo, "tools", "marks-fold.mjs"), "--stakes", stakesPath], {
      cwd: repo, stdio: ["ignore", "pipe", "inherit"], // stderr -> the journal: the fanup-shadow lines are FOR the reader (S39-era fix; "pipe" was swallowing them)
    });
    // WLD-224: which parcels published THIS crossing took in an older mark from another household. A report line and nothing else:
    // admission, containment and the verdict are the fold's and are already decided; a fault here is named on the report.
    try {
      parcelCaptureReport = parcelCaptures({
        state: JSON.parse(readFileSync(join(repo, "WORLD", "world-state.json"), "utf8")),
        publishedIds: published.map((row) => row.id),
        priorParentOf: (id) => mainFolded.get(id)?.placementParent ?? null,   // main's fold before this crossing: an unchanged pair is not new
      });
    } catch (error) {
      parcelCaptureReport = { checked: false, why: `the folded world could not be read for parcel captures: ${String(error?.message ?? error).slice(0, 200)}` };
    }
    // The fold writes THREE files now, not two: the heads-up list became
    // fold-derived state (tools/region-outsiders.mjs) so that a settlement
    // cannot leave it stale. All three must be tracked here — a file the fold
    // writes and the sweep does not stage is left dirty in the working tree,
    // and the next crossing refuses at checkout for a mess the sweep made.
    touched.push("WORLD/world-state.json", "WORLD/INDEX.md",
      "WORLD/region-outsiders.json", "WORLD/region-outsiders.md",
      // the containment map, fold-derived since the freeze: "the fold emits the
      // containment map beside world-state.json every settlement."
      "WORLD/containment.json");
  } catch (error) {
    rollbackBeforeCommit(repo, touched);
    throw error;
  }

  // THE PRE-COMMITS ARE GONE with the pass that needed them. Each re-home used
  // to land as its own commit, ahead of the settlement, so that a directory move
  // was readable in the history rather than buried inside a sweep commit. There
  // are no moves to make readable now: "the settlement writes a mark once;
  // nothing moves it after."
  const mainCommit = commit(repo, [
    "WORLD/marks",
    REGISTRY_REL,
    "WORLD/world-state.json",
    "WORLD/INDEX.md",
    "WORLD/region-outsiders.json",
    "WORLD/region-outsiders.md",
    "WORLD/containment.json",
  // EVERY CHANNEL, INCLUDING THE EMPTY ONES (founder-mandated 2026-08-27,
  // defect 2 — "receipts lie by omission"). This line used to name published and
  // unpublished, and mentioned withdrawn only when it was non-zero. So a
  // crossing that left 42 marks drafted, quarantined a sketchbook and dropped a
  // parked copy committed the sentence "sweep 0 published, 0 unpublished" — true
  // in every word and false as a report. The counts that are zero carry the most
  // information here: "0 quarantined" is a fact about this crossing, and its
  // ABSENCE is indistinguishable from a crossing that never looked.
  ], `settlement: sweep ${[
    `${published.length} published`,
    `${unpublished.length} unpublished`,
    `${leftDrafted.length} left drafted`,
    `${withdrawn.length} withdrawn`,
    `${quarantined.length} quarantined`,
    `${dropped.length} dropped`,
    `${reframed.length} re-framed`,
  ].join(", ")}${suiteQuarantined.length
    // Named only when it happened, and then in full: this is the sentence a
    // household reads to learn its mark was the one that reddened the town, and
    // a count would send them looking for a list that lives in a JSON on a box.
    ? `\n\nThe grammar suite refused this crossing until ${suiteQuarantined.length} mark(s) were held back, and they were:\n${suiteQuarantined.map((q) => `  ${q.id} (${q.household})${q.withdrawal ? " — a withdrawal" : ""}`).join("\n")}\nEach stands in its own sketchbook and crosses again once its geometry passes. The rest of the town settled.`
    : ""}`);

  const returnedByHousehold = new Map();
  for (const item of unpublished) {
    if (!returnedByHousehold.has(item.household)) returnedByHousehold.set(item.household, []);
    returnedByHousehold.get(item.household).push(item);
    const branch = `draft/${item.household}`;
    if (!branches.includes(branch)) {
      git(repo, ["branch", branch, mainBranch]);
      branches.push(branch);
    }
  }
  branches.sort();
  const removed = [...unpublished.map((item) => item.path), ...withdrawn.map((item) => dirname(item.path))];
  const rebased = rebaseDrafts(repo, mainBranch, branches, returnedByHousehold, resettable, removed, gate.irreconcilable);

  return {
    main: mainCommit,
    stakes_rows: stakes.length,
    published: published.map(({ content, ...item }) => item),
    left_drafted: leftDrafted,
    // named in the sweep's own answer, not only in a log — the operator reading
    // the crossing must see that a sketchbook was set aside without going looking
    quarantined,
    // WLD-224: a parcel this crossing published that took in an older mark from another household. Admitted and filed as ever; this
    // only says so: { checked, parcels_checked, events: [{ parcel, parcel_household, mark, mark_household, overlap_m2, … }] }.
    parcel_captures: parcelCaptureReport,
    suite_quarantined: suiteQuarantined,
    unpublished: unpublished.map(({ content, ...item }) => item),
    withdrawn,
    dropped,
    // the reparent verb's receipt: every standing mark whose numbers this
    // crossing re-expressed so that it stayed exactly where it was, with the
    // frame it left and the frame it has now (2026-09-16, POS-102)
    reframed: reframed.map((row) => ({
      id: row.id, path: relative(repo, row.file).replace(/\\/g, "/"),
      frame_from: row.frame_from, frame_to: row.frame_to, at_from: row.at_from, at_to: row.at_to, ring: row.ring,
    })),
    rebased,
    // WHAT THE CROSSING LOOKED AT, from the survey that has no vote on the
    // outcome. Carried on every report, not only the refusing one: a quiet pass
    // without this is a claim with no receipt, and the whole point of the
    // loud-empty guard is that a reader can tell a quiet town from a blind
    // crossing without going and looking themselves.
    surveyed: { branches: survey.branches, delta_rows: survey.delta_rows, escrow_backed_deltas: survey.escrow_backed_deltas },
    // the crossing's own word on the line-ending law it had to work around
    eol_boundary: gate.irreconcilable,
    // §4's own number, measured rather than asserted.
    fold_stats: { ...foldMeter },
    // § the order (WLD-51): how many marks this crossing judged against its
    // result, and why not when it could not (then nothing was unpublished).
    result: {
      laid: result.laid.size, admitted: result.viewed.size, rounds: result.rounds,
      ...(resultErrors.length ? { error: resultErrors.join(" | ") } : {}),
      // a judged mark the result could not admit (its parent left this crossing,
      // its stake row is negative, …): kept, because a mark is never taken on a
      // walk not run, and named, because a keep with no receipt reads as a verdict
      ...(() => {
        const unread = judged.filter((id) => mainFolded.has(id) && !result.viewed.has(id));
        return unread.length ? { judged_unread: unread } : {};
      })(),
    },
  };
}

function parseCli(argv) {
  const opt = (name, fallback = null) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : fallback;
  };
  const quarantinePath = opt("--quarantine");
  return {
    repo: opt("--repo", ROOT),
    stakesPath: opt("--stakes"),
    mainBranch: opt("--main", "main"),
    // One of these, or neither. See refuseStaleHouseholds in marks-fold.mjs.
    registryVerification: opt("--registry-verified-at", null)
      ? { verifiedAt: opt("--registry-verified-at") }
      : (opt("--registry-unverified", null) ? { unverified: opt("--registry-unverified") } : null),
    json: argv.includes("--json"),
    // One mark id per line — the isolation pass's instrument, and an operator's
    // hand-hold when the keeper already knows which mark is the problem.
    suiteQuarantine: new Set(quarantinePath
      ? readFileSync(quarantinePath, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
      : []),
  };
}

const isMain = process.argv[1]
  && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  try {
    const options = parseCli(process.argv.slice(2));
    if (!options.stakesPath) throw new Error("usage: settlement-sweep.mjs --stakes <stakes.json> [--repo <world>] [--json]");
    const report = settlementSweep(options);
    if (options.json) console.log(JSON.stringify(report, null, 2));
    else {
      console.log(`settlement sweep: ${report.published.length} published · ${report.left_drafted.length} left drafted · ${report.unpublished.length} unpublished · ${report.withdrawn.length} withdrawn · ${report.quarantined.length} quarantined · ${report.dropped.length} dropped · ${report.rebased.length} draft branch(es) rebased`);
      console.log(`  surveyed: ${report.surveyed.branches} sketchbook(s), ${report.surveyed.delta_rows} delta row(s), ${report.surveyed.escrow_backed_deltas} escrow-backed`);
      for (const row of report.quarantined) console.log(`QUARANTINE\t${row.household}\t${row.ref}\t${row.detail ?? row.reason}`);
      for (const row of report.published) console.log(`PUBLISH\t${row.household}\t${row.id}\t${row.class}\tescrow=${row.escrow}`);
      for (const row of report.left_drafted) console.log(`KEEP\t${row.household}\t${row.id ?? row.path}\t${row.reason}`);
      for (const row of report.unpublished) console.log(`UNPUBLISH\t${row.household}\t${row.id}\tescrow=${row.escrow}`);
      for (const row of report.dropped) console.log(`DROP\t${row.id}\t${row.path} -> already standing at ${row.standing_path}\tthe-town/the-already-standing`);
    }
  } catch (error) {
    console.error(`settlement sweep refused: ${String(error?.message ?? error)}`);
    // The cause, on its own named line, LAST. A receipt builder that slices the
    // first N bytes of stderr reads journal progress and calls it the reason —
    // which is how a successful already-standing drop came to stand in for
    // `cannot rebase` on 2026-08-23. Grep the sentinel instead of the head.
    // A STARVING CROSSING GETS ITS OWN SENTINEL. "The record is wrong" and "the
    // crossing is blind" are different findings and want different hands: the
    // first is the keeper's judgment, the second is a machinery bug that has
    // been publishing nothing behind a green exit code. A reader grepping only
    // the refusal sentinel would file the second as the first.
    if (error?.starving) console.error(`${STARVING_SENTINEL} ${JSON.stringify({
      cause: String(error?.message ?? error),
      surveyed: error.surveyed ?? null,
      escrow_backed: error.starving,
    })}`);
    console.error(`${REFUSAL_SENTINEL} ${JSON.stringify({
      cause: String(error?.message ?? error),
      phase: error?.phase ?? "unknown",
      // The whole refusal, so a receipt never has to re-read the journal to
      // find the errors the cause line had no room for.
      ...(error?.errors?.length ? { errors: error.errors } : {}),
      ...(error?.branch ? { branch: error.branch } : {}),
      ...(error?.real_dirt?.length ? { real_dirt: error.real_dirt } : {}),
      ...(error?.eol_dirt?.length ? { eol_dirt: error.eol_dirt } : {}),
    })}`);
    process.exitCode = 1;
  }
}

/**
 * Deletions judged deepest path first, everything else in the order the delta
 * came. A withdrawal's stranded-children gate reads main as this crossing is
 * making it, which needs a child's withdrawal admitted BEFORE its parent's is
 * judged — order is the whole mechanism, so it lives in one named place.
 */
export function deletionsDeepestFirst(deltas) {
  const depth = (p) => p.split("/").length;
  const rest = deltas.filter((d) => d.status !== "D");
  const dels = deltas.filter((d) => d.status === "D").sort((a, b) => depth(b.path) - depth(a.path) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return [...rest, ...dels];
}
