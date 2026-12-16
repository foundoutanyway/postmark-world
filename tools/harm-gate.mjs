#!/usr/bin/env node
// harm-gate.mjs — THE CROSSING'S HARM GATE.
//
// Founder, 2026-09-16 (the day two crossings refused, one for twelve marks that
// would have moved and one for a test's ledger of an August path): "A failed
// settlement should be a crisis. Under that definition we face crises almost
// every day. That's dangerous because that dilutes the urgency of a real
// crisis." So a crossing is judged only for what it did to residents, and
// everything else in the suite is a warning and a pull request.
//
// REPORT ONLY AFTER THE SEAL (POS-1025/c, Darko 2026-11-13: "Report only"). What
// publishes is decided inside the settlement and printed (the notary's printout,
// POS-1025); the Office runs this gate over the printed tree, and a red is an
// alarm while the printout stands. On a pull request (crossing-rehearsal.yml) the
// same checks are that pull request's red check, before anything merges, over the
// takes the settlement's rule would make from its tree (tools/takes-projection.mjs).
//
// Six checks, all data-shaped. Each compares the tree the settlement printed (the
// working tree, HEAD once the printout is committed) with the tree it started
// from (`--base`, the main the crossing was measured against), and reads the
// settlement's acts (the printout's written, removed and re-framed rows) as the
// list of declared acts. Nothing here compares today's world with August's, so
// nothing here needs a hand list, and nothing here decays:
//
//   1. lint      — mark-lint reports no error.
//   2. moved     — no standing mark's world position changed, unless the
//                  settlement wrote it this crossing (its author's edit). A mark
//                  the reparent verb re-expressed must NOT have moved: keeping
//                  world is the verb's whole claim, and this is where it is held.
//   3. lost      — no mark left the tree, unless the acts say it was removed or
//                  withdrawn. And the acts are held to the tree both ways: a mark
//                  they say was written stands, a mark they say was removed is
//                  gone.
//   4. escrow    — the fold ran with the town's stakes and reported no error, and
//                  it did not fold stampless (stake rows naming standing marks,
//                  and every mark at zero stamps — the 09-16 scratch-fold class).
//   5. parcels   — no two standing parcels overlap.
//   6. takes     — the settlement takes no more than 5 marks from home rows, and
//                  no more than 10 in all, unless a keeper lets it (below). A
//                  take's row class is read from the registry at the base when
//                  the acts do not carry it (§ THE PRINTOUT'S ACTS).
//
// ── 6 · THE MASS-TAKE CEILING (WLD-51, a belt for G2) ──────────────────────
//
// Since WLD-51's G2 (Darko, 2026-10-15 12:59: standing decides in both
// directions) a home row is taken at ✦0 whenever its walk reaches market
// ground. That widened the rows judged at ✦0 each crossing from 2 to 238, and
// before it a home row was immune by its class. Each one now rests on the walk,
// every crossing. The "lost" check above accepts any removal the acts name,
// so a walk that misread a district would take its homes silently. So a
// crossing that takes more than MASS_TAKE.home marks from home rows, or more
// than MASS_TAKE.all marks in all, is HARM, and the red names every one.
//
// THE OPERATOR'S DOOR. A keeper who has read the list and finds it lawful sets
// HARM_GATE_MASS_TAKE_OK to a receipt ("<who>, <why>") for the re-run; the
// check passes with the receipt in its note, so the crossing record says who
// let it through. A take is ordinary; a mass take is a person's decision.
//
// A red names the marks, so no isolation pass is needed to attribute it. Exit 0
// is no harm; 1 is harm, named; 2 is "could not gate" — a report or a tree it
// could not read — which is never a pass.
//
//   node tools/harm-gate.mjs --repo <printed clone> --sweep <acts.json> --base <ref> [--stakes <file>] [--json]
//   node tools/harm-gate.mjs --snapshot-before <export> --snapshot-after <export> --sweep <the window's acts> [--stakes <file>] [--json]
//                                  the same checks over a snapshot pair (POS-363; harmGateOnSnapshots)
// `--sweep` keeps its name (the Office's deploy scripts pass it): it is the acts file, `{ published, unpublished, withdrawn, reframed }`.

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadMarks, loadSnapshot, fold, rect, overlapArea, SNAPSHOT_ENV, SNAPSHOT_ROOT_ENV } from "./marks-fold.mjs";

/** The mass-take ceiling (check 6): more than `home` takes from home rows, or more than `all` takes, is HARM. */
export const MASS_TAKE = Object.freeze({ home: 5, all: 10 });
/** The keeper's door for check 6: a receipt, "<who>, <why>". */
export const MASS_TAKE_OK_ENV = "HARM_GATE_MASS_TAKE_OK";
const massTakeOk = (env = process.env) => (String(env[MASS_TAKE_OK_ENV] ?? "").trim() || null);

const HERE = dirname(fileURLToPath(import.meta.url));

const git = (repo, args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const same = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y;
const ringKey = (r) => (Array.isArray(r) && r.length ? JSON.stringify(r.map((p) => (Array.isArray(p) ? [p[0], p[1]] : [p.x, p.y]))) : null);

/** The marks at a ref, read from a scratch extraction of WORLD/ — the sweep's own discipline. */
function marksAt(repo, ref) {
  const dir = mkdtempSync(join(tmpdir(), "postmark-harm-gate-"));
  try {
    const archive = join(dir, "world.tar");
    execFileSync("git", ["-C", repo, "archive", "--format=tar", `--output=${archive}`, ref, "--", "WORLD"], { stdio: ["ignore", "pipe", "pipe"] });
    execFileSync("tar", ["-xf", "world.tar"], { cwd: dir, stdio: ["ignore", "pipe", "pipe"] });
    return byId(loadMarks(join(dir, "WORLD", "marks")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
function byId(marks) {
  const out = new Map();
  for (const m of marks) if (!m._error && !out.has(m.id)) out.set(m.id, m);
  return out;
}

/** The base the crossing was measured against: HEAD's parent when HEAD is a settlement commit, else HEAD. */
export function defaultBase(repo) {
  let subject = "";
  try { subject = git(repo, ["log", "-1", "--format=%s", "HEAD"]); } catch { return "HEAD"; }
  return /^settlement: /.test(subject) ? "HEAD~1" : "HEAD";
}

const ids = (rows) => new Set((Array.isArray(rows) ? rows : []).map((r) => r?.id).filter(Boolean));

// ── THE PRINTOUT'S ACTS (WLD-234) ───────────────────────────────────────────
//
// The settlement's acts now come from the notary's printout (POS-1025), not a sweep report. The Office's adapter hands each list as bare
// `{ id }` rows (deploy/settlement-auto.sh and settlement-shadow.sh: `published` = written, `unpublished` = removed, `reframed`, and
// `withdrawn` empty), so a removed row no longer says which registry row it was taken from. Check 6 counts takes from HOME rows by that
// row's `class`, so without it the home ceiling could never fire. The class is read where the sweep read it: the publication registry
// (WORLD/settlement-publications.json) at the gate's base, the tree the settlement started from, which the printout keeps (it rebuilds the
// registry from the sealed one). A removed mark with no row is `unregistered`, the sweep's own word for it. A row that already says its
// class (a sweep-shaped report) is taken as it says. A registry that cannot be read leaves a take unclassified, and that is COULD NOT GATE:
// a class is never assumed.
const REGISTRY_REL = "WORLD/settlement-publications.json";
export function classifyTakes(acts = {}, readRegistry) {
  const taken = Array.isArray(acts.unpublished) ? acts.unpublished : [];
  if (!taken.some((r) => r?.id && !r.class)) return acts;
  let published;
  try { published = readRegistry()?.published; } catch (e) { throw new Error(`could not gate: the removed marks carry no row class, and ${REGISTRY_REL} at the base could not be read (${String(e?.message ?? e).slice(0, 160)})`); }
  if (!published || typeof published !== "object") throw new Error(`could not gate: the removed marks carry no row class, and ${REGISTRY_REL} at the base holds no published rows to read it from`);
  return { ...acts, unpublished: taken.map((r) => {
    if (!r?.id || r.class) return r;
    const row = published[r.id];
    return row ? { ...r, class: row.class, household: r.household ?? row.household } : { ...r, class: "unregistered" };
  }) };
}
const registryAt = (repo, ref) => () => JSON.parse(git(repo, ["show", `${ref}:${REGISTRY_REL}`]));

export function harmGate({ repo, sweep = {}, base = null, stakes = null, lint = true } = {}) {
  const baseRef = base ?? defaultBase(repo);
  sweep = classifyTakes(sweep, registryAt(repo, baseRef));
  const before = marksAt(repo, baseRef);
  const after = byId(loadMarks(join(repo, "WORLD", "marks")));
  const statePath = join(repo, "WORLD", "world-state.json");
  if (!existsSync(statePath)) throw new Error("could not gate: no WORLD/world-state.json — the fold did not run, so escrow cannot be read");
  const state = JSON.parse(readFileSync(statePath, "utf8"));
  const lintRun = lint ? lintVerdict(repo) : null;
  return { ...judge({ before, after, sweep, state, stakes: stakes ? stakesFrom(stakes) : null, lint: lintRun, massTakeOk: massTakeOk() }), base: baseRef };
}

// ── THE GATE ON A SNAPSHOT PAIR (POS-363; R1, R2) ───────────────────────────
//
// The World is the store's sealed snapshot, so the gate judges two snapshots
// (the settlement it starts from and the one the window sealed) plus the
// window's acts (published, unpublished, withdrawn, reframed: the sweep
// report's shape, which is what the window did). The same five checks as the
// tree, through the same judgement below. The fold of the new snapshot is the
// gate's own (with the window's stakes), since a snapshot carries no
// world-state.json; lint runs over the new snapshot through the loader's seam
// (WORLD_SNAPSHOT), so mark-lint reads exactly the marks the gate judges.
export function harmGateOnSnapshots({ repo = join(HERE, ".."), before, after, acts = {}, stakes = null, lint = true } = {}) {
  // the takes' row class, from the registry at the before-export's commit. A pair that names no commit (a store snapshot, POS-363) has no
  // registry to read: its takes go to the judgement as they came, and check 6's note says how many it could not judge by row (never a class
  // assumed for them).
  const beforeRef = exportRef(before);
  if (beforeRef) acts = classifyTakes(acts, registryAt(repo, beforeRef));
  const read = (x) => (typeof x === "string" ? loadSnapshot(x) : structuredClone(x ?? []));
  const was = byId(read(before)), now = read(after);
  const stakeRows = stakes ? (typeof stakes === "string" ? stakesFrom(stakes) : stakes) : [];
  const state = fold({ marks: structuredClone(now), terrain: null, stakes: stakeRows });
  const lintRun = lint && typeof after === "string" ? lintVerdict(repo, { [SNAPSHOT_ENV]: after, [SNAPSHOT_ROOT_ENV]: repo }) : null;
  return { ...judge({ before: was, after: byId(now), sweep: acts, state, stakes: stakes ? stakeRows : null, lint: lintRun ?? (lint ? { skipped: "lint reads a snapshot through its file: pass the after snapshot as a path" } : null), massTakeOk: massTakeOk() }), base: exportRef(before) ?? "snapshot" };
}

/** The commit a before-export was read at (`snapshot-export.mjs` writes `ref`), so the run names its base. */
function exportRef(before) {
  if (typeof before !== "string") return null;
  try { const ref = JSON.parse(readFileSync(before, "utf8"))?.ref; return typeof ref === "string" && ref ? ref : null; } catch { return null; }
}

function stakesFrom(path) {
  const parsed = JSON.parse(readFileSync(path, "utf8"));
  return Array.isArray(parsed) ? parsed : (parsed?.stakes ?? []);
}

/** mark-lint's verdict, run as the gate has always run it; `env` adds to the child's (the snapshot seam). */
function lintVerdict(repo, env = {}) {
  const r = spawnSync(process.execPath, [join(repo, "tools", "mark-lint.mjs"), "--json"], { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env } });
  if (r.error || ![0, 1].includes(r.status)) throw new Error(`could not gate: mark-lint ${r.error ? r.error.message : `exited ${r.status}`}: ${String(r.stderr || r.stdout).trim().slice(0, 300)}`);
  let verdict; try { verdict = JSON.parse(r.stdout); } catch { throw new Error(`could not gate: mark-lint did not answer in JSON: ${String(r.stdout).trim().slice(0, 300)}`); }
  return verdict;
}

/**
 * The six checks over two marks maps, the declared acts, the after fold's state
 * and (optionally) the stakes and a lint verdict. PURE. The tree's gate and the
 * snapshot pair's gate are this one judgement.
 */
export function judge({ before, after, sweep = {}, state = {}, stakes = null, lint = null, massTakeOk = null }) {
  const published = ids(sweep.published), unpublished = ids(sweep.unpublished), withdrawn = ids(sweep.withdrawn);
  const checks = [];
  const check = (name, rows, note = null) => { checks.push({ name, ok: rows.length === 0, count: rows.length, rows: rows.slice(0, 40), ...(note ? { note } : {}) }); };

  // 1 · lint
  if (lint && !lint.skipped) {
    const verdict = lint;
    const findings = Array.isArray(verdict.findings) ? verdict.findings : [];
    const errors = findings.filter((f) => String(f.sev ?? f.severity ?? "").toUpperCase() === "ERROR");
    const count = Number.isFinite(verdict.errors) ? verdict.errors : errors.length;
    check("lint", count ? (errors.length ? errors.map((f) => `${f.file ?? f.id ?? "?"}: ${String(f.msg ?? f.message ?? "").slice(0, 160)}`) : [`${count} error(s)`]) : []);
  } else {
    checks.push({ name: "lint", ok: true, count: 0, rows: [], note: lint?.skipped ?? "not run (--no-lint)" });
  }

  // 2 · moved
  {
    const rows = [];
    for (const [id, was] of before) {
      const now = after.get(id);
      if (!now || !was.at || !now.at) continue;
      if (published.has(id)) continue;                       // the author's own edit this crossing
      if (!same(was.at, now.at) || ringKey(was.points) !== ringKey(now.points)) {
        rows.push(`${id}: ${was.at.x},${was.at.y} -> ${now.at.x},${now.at.y}${sweep.reframed?.some((r) => r.id === id) ? " (re-expressed by the verb, and it moved — the verb's claim is broken)" : " (no act names it)"}`);
      }
    }
    check("moved", rows);
  }

  // 3 · lost, and the acts held to the tree both ways
  {
    const rows = [];
    for (const id of before.keys()) if (!after.has(id) && !unpublished.has(id) && !withdrawn.has(id)) rows.push(`${id}: gone, and no act names it`);
    for (const id of published) if (!after.has(id)) rows.push(`${id}: the acts say this mark was written, and it does not stand`);
    for (const id of [...unpublished, ...withdrawn]) if (after.has(id)) rows.push(`${id}: the acts say this mark was removed, and it still stands`);
    check("lost", rows);
  }

  // 4 · escrow — the fold's own errors, and the stampless fold
  {
    const rows = (Array.isArray(state.errors) ? state.errors : []).map((e) => `fold error: ${typeof e === "string" ? e : JSON.stringify(e).slice(0, 160)}`);
    const stamps = (state.marks ?? []).reduce((a, m) => a + (Number(m.stamps) || 0), 0);
    let stakeRows = null;
    if (stakes) {
      const list = stakes;
      stakeRows = list.filter((s) => (Number(s.n) || 0) > 0 && after.has(s.mark)).length;
      if (stakeRows > 0 && stamps === 0) rows.push(`${stakeRows} stake row(s) name standing marks and the fold carries 0 stamps — it folded stampless`);
    }
    check("escrow", rows, `fold stamps ${stamps}${stakeRows == null ? "" : `, stake rows on standing marks ${stakeRows}`}`);
  }

  // 5 · parcels
  {
    const parcels = [...after.values()].filter((m) => m.kind === "parcel" && m.at && m.extent);
    const rows = [];
    for (let i = 0; i < parcels.length; i++) {
      for (let j = i + 1; j < parcels.length; j++) {
        const a = overlapArea(rect(parcels[i]), rect(parcels[j]));
        if (a > 0) rows.push(`${parcels[i].id} x ${parcels[j].id}: ${a.toFixed(1)} m² of shared ground`);
      }
    }
    check("parcels", rows, `${parcels.length} standing parcel(s)`);
  }

  // 6 · takes — the mass-take ceiling (see the header)
  {
    const taken = (Array.isArray(sweep.unpublished) ? sweep.unpublished : []).filter((r) => r?.id);
    const home = taken.filter((r) => r.class === "home");
    const over = home.length > MASS_TAKE.home || taken.length > MASS_TAKE.all;
    const rows = over && !massTakeOk
      ? [`a mass take: ${taken.length} mark(s), ${home.length} from home rows, over the ceiling (more than ${MASS_TAKE.home} from home rows or ${MASS_TAKE.all} in all) — a keeper reads the list, and ${MASS_TAKE_OK_ENV}="<who>, <why>" lets the crossing through`,
        ...taken.map((r) => `${r.id}: taken from a ${r.class ?? "?"} row (${r.household ?? "?"})`)]
      : [];
    // a take whose row class was not read (a snapshot pair with no commit) is not counted as a home row, and the note says so (WLD-234)
    const unread = taken.filter((r) => !r.class).length;
    check("takes", rows, `${taken.length} taken, ${home.length} from home rows${unread ? `; ${unread} without a row class, which the home ceiling cannot judge` : ""}${over && massTakeOk ? `; over the ceiling, let through by ${MASS_TAKE_OK_ENV}: ${massTakeOk}` : ""}`);
  }

  return { ok: checks.every((c) => c.ok), before: before.size, after: after.size, checks };
}

function main(argv) {
  const opt = (n, d = null) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
  const repo = opt("--repo", join(HERE, ".."));
  const sweepPath = opt("--sweep");
  if (!sweepPath) { console.error("harm-gate: could not gate — no --sweep <acts.json>: the settlement's acts are the list of declared acts"); process.exit(2); }
  let sweep; try { sweep = JSON.parse(readFileSync(sweepPath, "utf8")); } catch (e) { console.error(`harm-gate: could not gate — ${sweepPath} unreadable: ${e.message}`); process.exit(2); }
  // A snapshot pair (POS-363): --snapshot-before and --snapshot-after are snapshot exports; --sweep is the window's acts.
  const pair = opt("--snapshot-after") ? { before: opt("--snapshot-before"), after: opt("--snapshot-after") } : null;
  if (pair && !pair.before) { console.error("harm-gate: could not gate — --snapshot-after needs --snapshot-before: the gate judges a pair"); process.exit(2); }
  let out;
  try {
    out = pair
      ? harmGateOnSnapshots({ repo, ...pair, acts: sweep, stakes: opt("--stakes"), lint: !argv.includes("--no-lint") })
      : harmGate({ repo, sweep, base: opt("--base"), stakes: opt("--stakes"), lint: !argv.includes("--no-lint") });
  }
  catch (e) { console.error(`harm-gate: ${e.message}`); process.exit(2); }
  for (const c of out.checks) console.error(`harm-gate: ${c.ok ? "ok  " : "HARM"} ${c.name}${c.note ? ` (${c.note})` : ""}${c.count ? ` — ${c.count}:` : ""}${c.rows.slice(0, 5).map((r) => `\n    ${r}`).join("")}${c.count > 5 ? `\n    … and ${c.count - 5} more` : ""}`);
  console.error(`harm-gate: ${out.ok ? "NO HARM" : "HARM NAMED"} — base ${out.base}, ${out.before} mark(s) before, ${out.after} after`);
  if (argv.includes("--json")) console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main(process.argv.slice(2));
