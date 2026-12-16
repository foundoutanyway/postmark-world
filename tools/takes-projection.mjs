#!/usr/bin/env node
// takes-projection.mjs — THE SETTLEMENT'S OWN TAKES, PROJECTED OVER A PULL REQUEST'S TREE, FOR THE HARM GATE TO JUDGE BEFORE IT MERGES.
//
//   node tools/takes-projection.mjs --stakes <main's stakes.json> --acts-out <acts.json> --after-out <after.json> [--repo <world>] [--ref <commit>] [--json]
//
// WHY (Wright, WLD-234, 2026-12-15: "the pre-merge coverage stays. Hold World 515 until the projection is in it"). A take is the one act of
// a settlement that cannot be undone, and the mass-take ceiling (harm-gate.mjs check 6) exists to stop one before it is live. Until WLD-234
// the crossing rehearsal ran the World's sweep over the merged tree, and with no sketchbooks the sweep still ran its unpublish pass and its
// reparent verb, so a pull request that changed ground or consent in a way that would make the next settlement take many marks met the
// ceiling before it merged. The sweep is retired (the printout is the settlement's one road, POS-365/a), and this keeps that coverage.
//
// WHAT IT RUNS: the approved route, verbatim from the ruling: "the rehearsal runs the World's own unpublish rule (tools/unpublish-verdict.mjs,
// the one the settlement itself loads, which needs no store) over the pull request's marks against main's escrow snapshot in the tree, and
// feeds those projected takes to the harm gate." So:
//   · the marks are the pull request's: the tree at `--ref` (the merge commit the rehearsal checked out), read from a scratch extraction;
//   · the escrow is main's: `--stakes`, which the rehearsal derives from the fold main committed (rehearsal-stakes.mjs --ref <main>);
//   · the rule is unpublishVerdict, asked of every registry row and of every unregistered mark at ✦0 (WLD-252), with the inputs the retired
//     sweep measured for a crossing with nothing pending (its unpublish pass, kept whole at _archived/tools/settlement-sweep.mjs
//     § unpublishPass and § unregisteredCandidates): the fold's own standing, the row's path in the tree, the mark's one filing by id
//     (filingIndexAt, the door's), and whether it stands held;
//   · the result is coherent: the projected tree is the scratch copy with each taken record and its emptied seats gone, re-framed by the
//     reparent verb (keepWorldAcross, the retained library) so that nothing standing moves, and a frame the verb cannot leave without
//     moving a mark is kept, as the sweep's door kept it. Its export and the acts (`unpublished` with each take's row class and household,
//     `reframed`) go to the six-check gate unchanged.
//
// WHAT IT IS NOT. It decides nothing and publishes nothing: no registry, store, seal, printout, commit or push, and nothing outside its own
// scratch directory is written but the two files it is asked for. It is not a second decider: the verdict is the one rule, and nothing here
// adds a condition to it. It is not a town read, so it cannot say what the live town will do: the stakes are main's committed escrow (n only,
// as of the crossing that committed it), no pending claim is laid, nothing is withdrawn, and the settlement's own standing reads in the
// office (settlement-decides) were not compared with this file. It answers "what would the settlement's unpublish rule take from this
// tree, at main's last committed escrow", and claims nothing about a live settlement. "Report only" after the seal (POS-1025/c) is not
// touched: this is the check on a pull request before it merges.
//
// Exit 0 projected (the acts and the projected export are written, whatever they take); 2 could not project, which the rehearsal treats
// as never a pass. A take is never invented on an input it could not read: unpublishVerdict answers null, and null takes nothing.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fold, loadMarks, snapshotFromTree } from "./marks-fold.mjs";
import { townOwned } from "./mark-standing.mjs";
import { isHeld } from "./mark-kind.mjs";
import { CONSENT_FIELD, consentMap } from "./consent.mjs";
import { unpublishVerdict, unregisteredEntry } from "./unpublish-verdict.mjs";
import { snapshotWorld, keepWorldAcross, ReframeRefusal } from "./reparent-keep-world.mjs";
import { filingIndexAt } from "./settlement-sweep.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REGISTRY_REL = "WORLD/settlement-publications.json";
const git = (repo, args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const slash = (p) => p.replace(/\\/g, "/");

class ProjectionRefusal extends Error {}
const refuse = (message) => { throw new ProjectionRefusal(`could not project: ${message}`); };

/** the stake rows as the retired sweep read them (§ stakesFrom), and their escrow by mark (§ escrowIndex) */
function stakeRowsOf(stakes) {
  const rows = Array.isArray(stakes) ? stakes : stakes?.stakes ?? stakes?.positions;
  if (!Array.isArray(rows)) refuse("the stakes are not a JSON array (or { stakes: [...] })");
  return rows.map((row) => ({ holder: row.holder, mark: row.mark, n: Number(row.n ?? 0), weight: Number.isFinite(Number(row.weight)) ? Number(row.weight) : Number(row.n ?? 0), tick: Number(row.tick ?? 0) }));
}
const escrowIndex = (rows) => { const out = new Map(); for (const row of rows) out.set(row.mark, (out.get(row.mark) ?? 0) + row.n); return out; };

/** does any mark.md stand anywhere beneath `dir`? (the sweep's seat-keeping test for an unpublish) */
function holdsAStandingMark(dir) {
  if (!existsSync(dir)) return false;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name === "mark.md") return true;
    if (entry.isDirectory() && holdsAStandingMark(join(dir, entry.name))) return true;
  }
  return false;
}

/**
 * Project the settlement's takes over the tree at `ref`, against `stakes` (main's escrow). Returns `{ acts, after, report }`: the acts in the
 * gate's shape, the projected tree's snapshot export, and what was asked. Throws ProjectionRefusal on anything it could not read.
 */
export function projectTakes({ repo = join(HERE, ".."), ref = "HEAD", stakes, scratchParent = tmpdir() } = {}) {
  repo = resolve(repo);
  let sha;
  try { sha = git(repo, ["rev-parse", "--verify", `${ref}^{commit}`]); } catch (e) { refuse(`${ref} is not a commit in ${repo} (${String(e.stderr ?? e.message).trim().slice(0, 160)})`); }
  const rows = stakeRowsOf(stakes);
  const escrow = escrowIndex(rows);
  const scratch = mkdtempSync(join(scratchParent, "postmark-takes-projection-"));
  try {
    try {
      execFileSync("git", ["-C", repo, "archive", "--format=tar", `--output=${join(scratch, "world.tar")}`, sha, "--", "WORLD"], { stdio: ["ignore", "pipe", "pipe"] });
      execFileSync("tar", ["-xf", "world.tar"], { cwd: scratch, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) { refuse(`WORLD/ at ${sha} could not be extracted (${String(e.stderr ?? e.message).trim().slice(0, 160)})`); }
    const world = join(scratch, "WORLD"), marksDir = join(world, "marks");
    const readJson = (rel, fallback) => {
      const path = join(scratch, rel);
      if (!existsSync(path)) { if (fallback !== undefined) return fallback; refuse(`${rel} is missing at ${sha}`); }
      try { return JSON.parse(readFileSync(path, "utf8")); } catch (e) { refuse(`${rel} at ${sha} is unreadable (${e.message})`); }
    };

    // THE FOLD, as the sweep folded main (§ foldRef): the tree's marks, terrain, last state and households, with the stakes it names.
    const marks = loadMarks(marksDir);
    const markIds = new Set(marks.map((m) => m.id));
    const prev = readJson("WORLD/world-state.json", null);
    const state = fold({
      marks, terrain: readJson("WORLD/skeleton.json"), stakes: rows.filter((s) => markIds.has(s.mark)), prev,
      tick: Math.max(1, Number(prev?.tick ?? 0) + 1), households: readJson("WORLD/households.json", null)?.households ?? null,
    });
    if (state.errors?.length) refuse(`the tree at ${sha} folds with ${state.errors.length} error(s): ${JSON.stringify(state.errors[0]).slice(0, 200)}`);
    // the consent word rides the view (the sweep's § THE CONSENT WORD RIDES THE VIEW): the published shape drops it, and held/standing reads keep it
    const consentOf = new Map(marks.filter((m) => consentMap(m)).map((m) => [m.id, consentMap(m)]));
    const folded = new Map(state.marks.map((m) => [m.id, consentOf.has(m.id) ? { ...m, [CONSENT_FIELD]: consentOf.get(m.id) } : m]));

    // THE RULE, asked as the sweep asked it with nothing laid on main (§ unpublishPass, `result.byId === mainFolded`).
    const registryFile = readJson(REGISTRY_REL, { version: 1, published: {} });
    const published = registryFile?.published && typeof registryFile.published === "object" ? registryFile.published : refuse(`${REGISTRY_REL} at ${sha} holds no published rows`);
    const households = readJson("WORLD/households.json", null)?.households ?? {};
    const filing = filingIndexAt(repo, sha);
    const standing = (id) => () => (folded.has(id) ? (folded.get(id)?.tier ?? null) : null);
    const taken = [], asked = { rows: 0, unregistered: 0 };
    for (const [id, entry] of Object.entries(published)) {
      asked.rows++;
      const verdict = unpublishVerdict(entry, {
        escrow: escrow.get(id) ?? 0,
        pathOnMain: () => typeof entry?.path === "string" && existsSync(join(scratch, entry.path)),
        standing: standing(id),
        currentPath: () => filing(id),
        held: () => isHeld(folded.get(id)),
      });
      if (verdict.unpublish === true) taken.push({ id, household: entry.household ?? null, path: verdict.path, class: entry.class, walked: "commons", escrow: escrow.get(id) ?? 0, why: verdict.why });
    }
    // WLD-252: a mark with no row, at ✦0, not the town's and not held (§ unregisteredCandidates); its household is the house main's registry binds
    // its author to (`hh:<name>` → `<name>`), and a handle bound to no house is unread, so nothing is taken.
    for (const [id, mark] of folded) {
      if (Object.prototype.hasOwnProperty.call(published, id) || (escrow.get(id) ?? 0) !== 0 || townOwned(mark) || isHeld(mark)) continue;
      asked.unregistered++;
      const house = households?.[mark?.household ?? mark?.by];
      const household = typeof house === "string" && /^hh:./.test(house) ? house.slice(3) : null;
      if (!household) continue;
      const verdict = unpublishVerdict(unregisteredEntry(household), { escrow: 0, standing: standing(id), currentPath: () => filing(id), held: () => isHeld(mark) });
      if (verdict.unpublish === true) taken.push({ id, household, path: verdict.path, class: "unregistered", walked: "commons", escrow: 0, why: verdict.why });
    }

    // THE PROJECTED TREE: each take's record leaves, then its emptied seats (§ the husk, both passes), then the reparent verb keeps every
    // standing mark where it was. A frame the verb cannot leave without moving a mark it frames is put back and kept (the sweep's door).
    const worldBefore = snapshotWorld(marksDir);
    const contents = new Map(taken.map((row) => [row.id, readFileSync(join(scratch, row.path), "utf8")]));
    for (const row of taken) rmSync(join(scratch, row.path), { force: true });
    for (const row of taken) {
      for (let seat = dirname(join(scratch, row.path)); seat !== marksDir && seat.startsWith(marksDir) && existsSync(seat) && !holdsAStandingMark(seat); seat = dirname(seat))
        rmSync(seat, { recursive: true, force: true });
    }
    const kept = [];
    let reframed = [];
    for (;;) {
      try { reframed = keepWorldAcross(marksDir, worldBefore); break; }
      catch (e) {
        if (!(e instanceof ReframeRefusal) || !e.refused?.length || !e.refused[0].file) refuse(`the reparent verb refused: ${e.message}`);
        const stuck = e.refused[0];
        const stuckPath = slash(relative(scratch, stuck.file));
        const frame = taken.filter((row) => stuckPath.startsWith(`${dirname(row.path)}/`)).sort((a, b) => b.path.length - a.path.length)[0];
        if (!frame) refuse(`the reparent verb refused ${stuck.id}, and no take frames it (${e.message})`);
        mkdirSync(dirname(join(scratch, frame.path)), { recursive: true });
        writeFileSync(join(scratch, frame.path), contents.get(frame.id));
        taken.splice(taken.indexOf(frame), 1);
        kept.push({ id: frame.id, because: `${stuck.id} stands inside it and cannot keep its place exactly if it leaves (${stuck.reason ?? e.message})` });
      }
    }

    // The export names each record's directory (`_dir`), and the lint reads the export as the tree at `repo` (the snapshot seam), so the
    // scratch copy's directories are written back as the repo's own: the projected tree is that tree with the takes gone, path for path.
    const exported = snapshotFromTree(marksDir, { ref: `the settlement's takes projected over ${sha} at main's committed escrow (takes-projection.mjs)` });
    const after = JSON.parse(JSON.stringify(exported).split(JSON.stringify(`${marksDir}/`).slice(1, -1)).join(JSON.stringify(`${join(repo, "WORLD", "marks")}/`).slice(1, -1)));
    const acts = {
      published: [],
      unpublished: taken.map(({ id, household, path, class: cls, walked, escrow: n, why }) => ({ id, household, path, class: cls, walked, escrow: n, why })),
      withdrawn: [],
      reframed: reframed.map((row) => ({ id: row.id })),
    };
    return { acts, after, report: { ref: sha, asked, taken: taken.length, from_home_rows: taken.filter((r) => r.class === "home").length, kept, reframed: reframed.length, stake_rows: rows.length } };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function main(argv) {
  const opt = (name, fallback = null) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : fallback; };
  const stakesPath = opt("--stakes"), actsOut = opt("--acts-out"), afterOut = opt("--after-out");
  if (!stakesPath || !actsOut || !afterOut) {
    console.error("usage: takes-projection.mjs --stakes <main's stakes.json> --acts-out <acts.json> --after-out <after.json> [--repo <world>] [--ref <commit>] [--json]");
    process.exit(2);
  }
  let out;
  try {
    let stakes;
    try { stakes = JSON.parse(readFileSync(stakesPath, "utf8")); } catch (e) { refuse(`${stakesPath} unreadable: ${e.message}`); }
    out = projectTakes({ repo: opt("--repo", join(HERE, "..")), ref: opt("--ref", "HEAD"), stakes });
  } catch (e) {
    console.error(`takes-projection: ${e instanceof ProjectionRefusal ? e.message : `could not project: ${String(e?.stack ?? e).slice(0, 400)}`}`);
    process.exit(2);
  }
  writeFileSync(resolve(actsOut), JSON.stringify(out.acts, null, 1) + "\n");
  writeFileSync(resolve(afterOut), JSON.stringify(out.after) + "\n");
  const r = out.report;
  console.error(`takes-projection: ${r.taken} take(s) projected (${r.from_home_rows} from home rows), ${r.reframed} re-framed, ${r.kept.length} frame(s) kept — over ${r.ref}, `
    + `${r.asked.rows} registry row(s) and ${r.asked.unregistered} unregistered mark(s) at ✦0 asked of unpublish-verdict.mjs, at main's committed escrow (${r.stake_rows} stake row(s)). NOT a town read.`);
  for (const row of out.acts.unpublished.slice(0, 20)) console.error(`  take\t${row.id}\t${row.class} row\t${row.why}`);
  for (const row of r.kept) console.error(`  kept\t${row.id}\t${row.because}`);
  if (argv.includes("--json")) console.log(JSON.stringify(r, null, 2));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main(process.argv.slice(2));
