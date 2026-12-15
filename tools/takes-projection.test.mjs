// takes-projection.test.mjs — WLD-234: the settlement's takes, projected over a pull request's tree, meet the harm gate before it merges.
//
// LAW: Wright, WLD-234 (2026-12-15): "the pre-merge coverage stays. Hold World 515 until the projection is in it", by the approved route:
// "the rehearsal runs the World's own unpublish rule (tools/unpublish-verdict.mjs …) over the pull request's marks against main's escrow
// snapshot in the tree, and feeds those projected takes to the harm gate". "Report only" after the seal (POS-1025/c) is untouched.
//
// THE ROUTE UNDER TEST IS THE WORKFLOW'S OWN. Each fixture is a git repository with main and a pull request on top of it, and the test runs
// the `run:` steps of .github/workflows/crossing-rehearsal.yml in it, as GitHub would (bash -eo pipefail, $RUNNER_TEMP), from main_now to
// the gate's exit. So a workflow that stopped projecting (an empty acts file, the unprojected tree exported as the after-side) reds test 2
// here, not only the shape pin in rehearsal-posture.test.mjs.
//
//   1. an ordinary pull request (a body edited) projects no take and is NO HARM, six checks;
//   2. THE LOST CASE: a pull request that changes ground (a parcel is no longer a parcel) makes six ✦0 home-row marks takeable without
//      touching their files; the projection takes all six and the mass-take ceiling fires (exit 1), every one named;
//   3. the bypass that test 2 exists to stop: the same tree judged under empty declared acts is NO HARM, so empty acts cannot see it;
//   4. the escrow is main's: a pull request that rewrites its own copy of the state to zero a mark's escrow takes nothing;
//   5. the projection is coherent: a taken frame's child is re-framed and keeps its place, so moved and lost hold;
//   6. an input not read takes nothing and gates nothing: an unreadable registry is "could not project" (exit 2).
//
// THE FLIP: replace the projection step with `echo '{"published":[],"unpublished":[],"withdrawn":[],"reframed":[]}' > "$RUNNER_TEMP/acts.json"`
// and export the merged tree as the after-side (the shape at 7a21d3d5): test 2 reds, and the posture pin reds.

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { projectTakes } from "./takes-projection.mjs";
import { harmGateOnSnapshots } from "./harm-gate.mjs";
import { exportSnapshot } from "./snapshot-export.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const WORKFLOW = join(ROOT, ".github", "workflows", "crossing-rehearsal.yml");

const record = ({ kind = "sited", by, tier, at, extent, coords, body = "a mark", date = "2026-07-28" }) => {
  const lines = ["---", `kind: ${kind}`, `by: ${by}`, ...(tier ? [`tier: ${tier}`] : []), `date: ${date}`];
  if (at) lines.push(`at: { x: ${at.x}, y: ${at.y} }`);
  if (extent) lines.push(`extent: { w: ${extent.w}, h: ${extent.h} }`);
  if (coords) lines.push(`coords: ${coords}`);
  return `${lines.join("\n")}\n---\n\n${body}\n`;
};

// main: the town's frame, limen's district (staked, so the fold is never stampless), hal's parcel with six of hal's marks standing home on
// it (home rows, ✦0), and alice's lamp (a commons row held by one stamp). The tools the workflow runs are copied in and never committed.
function fixture(t) {
  const repo = mkdtempSync(join(tmpdir(), "postmark-takes-projection-test-"));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const put = (path, text) => { const full = join(repo, path); mkdirSync(dirname(full), { recursive: true }); writeFileSync(full, text); return path; };
  mkdirSync(join(repo, "tools"), { recursive: true });
  for (const file of readdirSync(HERE)) if (file.endsWith(".mjs") && !file.endsWith(".test.mjs")) cpSync(join(HERE, file), join(repo, "tools", file));
  put(".gitignore", "tools/\n");
  put("WORLD/skeleton.json", JSON.stringify({ features: [], physics_registry: {} }, null, 2));
  put("WORLD/marks/let-there-be-light/mark.md", record({ by: "the-town", tier: "constitution", at: { x: 0, y: 0 }, extent: { w: 320000, h: 320000 }, coords: "relative", body: "the frame" }));
  const district = "WORLD/marks/let-there-be-light/the-district";
  put(`${district}/mark.md`, record({ by: "limen", at: { x: 1000, y: 2000 }, extent: { w: 3000, h: 3000 }, body: "a district" }));
  const parcel = put(`${district}/the-parcel/mark.md`, record({ kind: "parcel", by: "hal", at: { x: -100, y: -50 }, extent: { w: 60, h: 60 }, body: "hal's parcel" }));
  const published = {};
  const homes = Array.from({ length: 6 }, (_, i) => {
    const path = put(`${district}/the-parcel/home-${i}/mark.md`, record({ by: "hal", at: { x: -20 + 8 * i, y: 0 }, extent: { w: 2, h: 2 }, body: `hal's home ${i}` }));
    published[`hal/home-${i}`] = { household: "house-hal", path, class: "home" };
    return `hal/home-${i}`;
  });
  const lamp = put(`${district}/the-lamp/mark.md`, record({ by: "alice", at: { x: 200, y: 200 }, extent: { w: 2, h: 2 }, body: "a lamp" }));
  published["alice/the-lamp"] = { household: "house-alice", path: lamp, class: "commons" };
  const registry = (rows) => put("WORLD/settlement-publications.json", JSON.stringify({ version: 1, published: rows }, null, 2) + "\n");
  registry(published);
  const stakes = [{ holder: "s", mark: "limen/the-district", n: 2, weight: 2 }, { holder: "a", mark: "alice/the-lamp", n: 1, weight: 1 }];
  const fold = (rows = stakes) => {
    const path = join(repo, ".git", "fixture-stakes.json");
    writeFileSync(path, JSON.stringify(rows));
    execFileSync(process.execPath, [join(repo, "tools", "marks-fold.mjs"), "--stakes", path], { cwd: repo, stdio: ["ignore", "pipe", "pipe"] });
  };
  const commit = (msg) => { git("add", "-A"); git("-c", "user.name=fixture", "-c", "user.email=fixture@test.invalid", "commit", "-q", "-m", msg); return git("rev-parse", "HEAD"); };
  git("init", "-q", "-b", "main");
  fold();
  const main = commit("main");
  return { repo, git, put, district, parcel, homes, lamp, published, registry, stakes, fold, commit, main };
}

// The workflow's `run:` steps, in order (the posture step aside: it reads the workflow file, which a fixture does not carry). GitHub's
// expressions are not bash, so `${{ … }}` is replaced with a placeholder, as the runner would have expanded it before the shell saw it.
function workflowSteps() {
  const lines = readFileSync(WORKFLOW, "utf8").split(/\r?\n/);
  const steps = [];
  for (let i = 0; i < lines.length; i++) {
    const one = /^\s*run: (?!\|)(.+)$/.exec(lines[i]);
    if (one) { steps.push(one[1]); continue; }
    const block = /^(\s*)run: \|\s*$/.exec(lines[i]);
    if (!block) continue;
    const indent = block[1].length, body = [];
    for (i++; i < lines.length && (lines[i].trim() === "" || lines[i].search(/\S/) > indent); i++) body.push(lines[i].slice(indent + 2));
    i--;
    steps.push(body.join("\n"));
  }
  return steps.filter((s) => !s.includes("rehearsal-posture.mjs")).map((s) => s.replace(/\$\{\{[^}]*\}\}/g, "event-base"));
}

function rehearse(t, repo) {
  const temp = mkdtempSync(join(tmpdir(), "postmark-takes-projection-runner-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  let said = "";
  for (const step of workflowSteps()) {
    const r = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", step], { cwd: repo, encoding: "utf8", env: { ...process.env, RUNNER_TEMP: temp } });
    said += `${r.stdout}${r.stderr}`;
    if (r.status !== 0) return { status: r.status, said, temp, step };
  }
  return { status: 0, said, temp, step: null };
}
const actsOf = (run) => JSON.parse(readFileSync(join(run.temp, "acts.json"), "utf8"));

test("1 · an ordinary pull request projects no take, and the rehearsal is NO HARM over all six checks", (t) => {
  const f = fixture(t);
  f.put(f.lamp, record({ by: "alice", at: { x: 200, y: 200 }, extent: { w: 2, h: 2 }, body: "a lamp, its words mended" }));
  f.commit("a pull request that mends a body");
  const run = rehearse(t, f.repo);
  assert.equal(run.status, 0, `${run.step}\n${run.said}`);
  assert.match(run.said, /takes-projection: 0 take\(s\) projected \(0 from home rows\)/);
  assert.deepEqual(actsOf(run).unpublished, []);
  for (const name of ["lint", "moved", "lost", "escrow", "parcels", "takes"]) assert.match(run.said, new RegExp(`harm-gate: ok   ${name}`));
  assert.match(run.said, new RegExp(`NO HARM — base ${f.main}`), "the gate's base is main as the merge sees it");
});

test("2 · THE LOST CASE: a ground change makes six ✦0 home-row marks takeable without touching their files; the projection takes them and the ceiling fires", (t) => {
  const f = fixture(t);
  // hal's parcel stops being a parcel: same id, same place, same extent. Nothing is removed and nothing moves; the six homes now walk to no
  // ground, so the one rule reads them as market at ✦0 (WLD-51 G2), and the next settlement would take every one.
  f.put(f.parcel, record({ kind: "sited", by: "hal", at: { x: -100, y: -50 }, extent: { w: 60, h: 60 }, body: "hal's parcel, now a garden" }));
  f.commit("a pull request that turns a parcel into a garden");
  const run = rehearse(t, f.repo);
  assert.equal(run.status, 1, `the gate names the harm (exit 1): ${run.step}\n${run.said}`);
  assert.match(run.said, /takes-projection: 6 take\(s\) projected \(6 from home rows\)/);
  const acts = actsOf(run);
  assert.deepEqual(acts.unpublished.map((r) => r.id).sort(), [...f.homes].sort());
  assert.ok(acts.unpublished.every((r) => r.class === "home" && r.household === "house-hal" && r.why === "commons-unbacked"), JSON.stringify(acts.unpublished));
  assert.match(run.said, /harm-gate: HARM takes \(6 taken, 6 from home rows\)/);
  assert.match(run.said, /a mass take: 6 mark\(s\), 6 from home rows, over the ceiling/);
  for (const name of ["moved", "lost", "escrow"]) assert.match(run.said, new RegExp(`harm-gate: ok   ${name}`), `the projection is coherent: ${name} holds`);
});

test("3 · the bypass: the same pull request under empty declared acts is NO HARM — empty acts cannot see the take, which is why the rehearsal projects", (t) => {
  const f = fixture(t);
  f.put(f.parcel, record({ kind: "sited", by: "hal", at: { x: -100, y: -50 }, extent: { w: 60, h: 60 }, body: "hal's parcel, now a garden" }));
  f.commit("a pull request that turns a parcel into a garden");
  const dir = mkdtempSync(join(tmpdir(), "postmark-takes-projection-bypass-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const before = join(dir, "before.json"), after = join(dir, "after.json"), stakes = join(dir, "stakes.json");
  writeFileSync(before, JSON.stringify(exportSnapshot(f.repo, f.main)));
  writeFileSync(after, JSON.stringify(exportSnapshot(f.repo)));
  writeFileSync(stakes, JSON.stringify(f.stakes));
  const empty = harmGateOnSnapshots({ repo: f.repo, before, after, acts: { published: [], unpublished: [], withdrawn: [], reframed: [] }, stakes, lint: false });
  assert.equal(empty.ok, true, "the 7a21d3d5 shape passes the tree that would lose six homes");
  assert.equal(empty.checks.find((c) => c.name === "takes").note, "0 taken, 0 from home rows");
});

test("4 · the escrow is main's: a pull request that zeroes a mark's escrow in its own copy of the state takes nothing", (t) => {
  const f = fixture(t);
  // the pull request's tree folds the lamp unstaked, so its own WORLD/world-state.json says ✦0 for it, consistently
  f.fold([f.stakes[0]]);
  f.commit("a pull request that carries a state with the lamp unstaked");
  const run = rehearse(t, f.repo);
  assert.equal(run.status, 0, `${run.step}\n${run.said}`);
  assert.match(run.said, new RegExp(`fold committed at ${f.main}`), "the stakes were read at main");
  assert.deepEqual(actsOf(run).unpublished, [], "main's escrow still holds the lamp");
  // and the same tree, judged at the pull request's own escrow, would have taken it: the input decides, so the input must be main's
  const own = projectTakes({ repo: f.repo, stakes: [f.stakes[0]] });
  assert.deepEqual(own.acts.unpublished.map((r) => r.id), ["alice/the-lamp"]);
});

test("5 · coherent: a taken frame's child is re-framed and keeps its place, so moved and lost hold over the projected tree", (t) => {
  const f = fixture(t);
  // on main: alice's shed (a commons row at ✦0, standing on market ground) frames her bench (a commons row held by a stamp)
  const shed = f.put(`${f.district}/the-shed/mark.md`, record({ by: "alice", at: { x: 500, y: 500 }, extent: { w: 20, h: 20 }, body: "a shed" }));
  const bench = f.put(`${f.district}/the-shed/the-bench/mark.md`, record({ by: "alice", at: { x: 3, y: 4 }, extent: { w: 1, h: 1 }, body: "a bench" }));
  f.registry({ ...f.published, "alice/the-shed": { household: "house-alice", path: shed, class: "commons" }, "alice/the-bench": { household: "house-alice", path: bench, class: "commons" } });
  const stakes = [...f.stakes, { holder: "a", mark: "alice/the-bench", n: 1, weight: 1 }];
  f.fold(stakes);
  const main = f.commit("main, with the shed and its bench");
  f.put(f.lamp, record({ by: "alice", at: { x: 200, y: 200 }, extent: { w: 2, h: 2 }, body: "a lamp, its words mended" }));
  f.commit("an ordinary pull request");
  const run = rehearse(t, f.repo);
  assert.equal(run.status, 0, `${run.step}\n${run.said}`);
  const acts = actsOf(run);
  assert.deepEqual(acts.unpublished.map((r) => r.id), ["alice/the-shed"], "the unbacked shed is the settlement's take");
  assert.deepEqual(acts.reframed, [{ id: "alice/the-bench" }], "its bench is re-framed, by the reparent verb");
  const projected = JSON.parse(readFileSync(join(run.temp, "after.json"), "utf8"));
  const was = exportSnapshot(f.repo, main).marks.find((m) => m.id === "alice/the-bench");
  const now = projected.marks.find((m) => m.id === "alice/the-bench");
  assert.deepEqual(now.at, was.at, "the bench stands exactly where it stood");
  assert.equal(projected.marks.some((m) => m.id === "alice/the-shed"), false, "the shed is gone from the projected tree");
  for (const name of ["moved", "lost", "takes"]) assert.match(run.said, new RegExp(`harm-gate: ok   ${name}`));
});

test("6 · an input not read takes nothing and gates nothing: an unreadable registry is COULD NOT PROJECT (exit 2), never a pass", (t) => {
  const f = fixture(t);
  f.put("WORLD/settlement-publications.json", "{ not json\n");
  f.commit("a pull request that breaks the registry");
  const run = rehearse(t, f.repo);
  assert.equal(run.status, 2, run.said);
  assert.match(run.step, /takes-projection\.mjs/);
  assert.match(run.said, /takes-projection: could not project: WORLD\/settlement-publications\.json at [0-9a-f]{40} is unreadable/);
  assert.throws(() => projectTakes({ repo: f.repo, stakes: f.stakes }), /could not project/);
});
