// printout-road.test.mjs — WLD-234: the World's settlement sweep stays retired, and the settlement's one road is the notary's printout.
//
// LAW: Darko, POS-365/a (2026-11-13): "Printout only"; POS-1025/c: "Report only" after the seal. Jetto's disposition on WLD-234
// (2026-12-15): "retirement without deletion fulfils this issue while the preservation hold stands" — unwired (nothing calls the old
// sweep), made to refuse (each old entry point still reachable exits at once, naming the printout, POS-1025, and this issue), moved
// aside whole under _archived/, and proved here.
//
// What keeps it retired, each red on its own:
//   1. the old entry points, run as commands, refuse at once (exit 2) and name the printout, POS-1025 and WLD-234, touching nothing;
//   2. the door at tools/settlement-sweep.mjs exports nothing that publishes: only filingIndexAt, which the Office still reads there
//      (src/world.mjs § engineFilingIndexAt, the doorstep's at-risk read, WLD-252), byte for byte the sweep's, and still answering;
//   3. the archived sweep and isolation pass are whole, carry their dated header, and cannot run from _archived/;
//   4. no live caller reaches a publisher: no workflow, package script or live tool runs or imports the sweep's publishing exports.
// The printout road itself (the office's id-only acts through the harm gate, report only) is held in tools/harm-gate.test.mjs, and
// the crossing rehearsal's shape (no sweep, the settlement's takes projected, the snapshot pair) in tools/rehearsal-posture.test.mjs, and
// the projection itself, through the workflow's own steps, in tools/takes-projection.test.mjs.
//
// THE FLIPS: put `export { settlementSweep } from "../_archived/tools/settlement-sweep.mjs"` in the door (2 reds); drop the door's
// refusal (1 reds); add a `node tools/settlement-sweep.mjs` step to any workflow or package script (4 reds).

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import * as door from "./settlement-sweep.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const ARCHIVED = join(ROOT, "_archived", "tools");
const scratch = (t, prefix) => { const d = mkdtempSync(join(tmpdir(), prefix)); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test("1 · the old entry points refuse at once, naming the printout (POS-1025) and WLD-234, and touch nothing", (t) => {
  for (const tool of ["settlement-sweep.mjs", "settlement-isolate.mjs"]) {
    const cwd = scratch(t, "postmark-retired-door-");
    // the arguments the old sweep took; a door that ran anything would read them, need a repo here, or write into cwd
    const r = spawnSync(process.execPath, [join(HERE, tool), "--stakes", join(cwd, "stakes.json"), "--json"], { cwd, encoding: "utf8" });
    assert.equal(r.status, door.RETIRED_EXIT, `${tool} exits ${door.RETIRED_EXIT}: ${r.stderr}`);
    assert.match(r.stderr, /refused/);
    assert.match(r.stderr, /notary's printout \(POS-1025/, `${tool} names the settlement's road`);
    assert.match(r.stderr, /WLD-234/, `${tool} names this issue`);
    assert.equal(r.stdout, "", `${tool} prints no report`);
    assert.deepEqual(readdirSync(cwd), [], `${tool} writes nothing`);
  }
});

test("2 · the door exports nothing that publishes: filingIndexAt, the refusal words and their exit, and nothing else", async () => {
  assert.deepEqual(Object.keys(door).sort(), ["RETIRED_EXIT", "SWEEP_RETIRED", "filingIndexAt"]);
  const isolate = await import("./settlement-isolate.mjs");
  assert.deepEqual(Object.keys(isolate), [], "the isolation pass's door exports nothing");
  for (const gone of ["settlementSweep", "unpublishPass", "publicationRegistry", "foldRef", "markDelta", "draftBranches", "surveySketchbooks", "deletionsDeepestFirst"])
    assert.equal(door[gone], undefined, `${gone} is not offered at the live path`);
});

test("2 · filingIndexAt is the sweep's, byte for byte, and still finds a mark's one filing (one, none, two, a malformed id)", (t) => {
  const fn = (text) => text.slice(text.indexOf("export function filingIndexAt"), text.indexOf("\n}\n", text.indexOf("export function filingIndexAt")) + 2);
  assert.equal(fn(readFileSync(join(HERE, "settlement-sweep.mjs"), "utf8")), fn(readFileSync(join(ARCHIVED, "settlement-sweep.mjs"), "utf8")),
    "the Office reads this function at the live path; its body is the retired sweep's, unchanged");
  const repo = scratch(t, "postmark-filing-index-");
  const git = (...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const put = (rel, by) => { mkdirSync(join(repo, dirname(rel)), { recursive: true }); writeFileSync(join(repo, rel), `---\nkind: sited\nby: ${by}\ndate: 2026-12-01\n---\n\nA mark.\n`); };
  git("init", "-q", "-b", "main");
  put("WORLD/marks/let-there-be-light/the-quay/a-lamp/mark.md", "wren");            // wren/a-lamp, filed under a frame
  put("WORLD/marks/let-there-be-light/a-lamp/mark.md", "tallow");                   // the same leaf, another author: not wren's
  put("WORLD/marks/let-there-be-light/the-quay/a-bench/mark.md", "wren");           // wren/a-bench, filed twice:
  put("WORLD/marks/let-there-be-light/the-steps/a-bench/mark.md", "wren");          //   the lint's error, never picked
  git("add", "-A"); git("-c", "user.name=t", "-c", "user.email=t@t.invalid", "commit", "-q", "-m", "an invented record");
  const at = door.filingIndexAt(repo, "main");
  assert.equal(at("wren/a-lamp"), "WORLD/marks/let-there-be-light/the-quay/a-lamp/mark.md");
  assert.equal(at("tallow/a-lamp"), "WORLD/marks/let-there-be-light/a-lamp/mark.md");
  assert.equal(at("wren/a-bench"), null, "two filings: null, not a pick");
  assert.equal(at("wren/no-such-mark"), null, "no filing: null");
  assert.equal(at("not-an-id"), null);
  assert.equal(door.filingIndexAt(repo, "no-such-ref")("wren/a-lamp"), null, "a ref the repo lacks: null, never a throw");
});

test("3 · the retired sweep and its isolation pass are kept whole under _archived/, dated, and cannot run there", () => {
  for (const file of ["settlement-sweep.mjs", "settlement-isolate.mjs"]) {
    const path = join(ARCHIVED, file);
    assert.ok(existsSync(path), `_archived/tools/${file} is kept`);
    const text = readFileSync(path, "utf8");
    assert.match(text, /^(#!.*\n)?\/\/ ARCHIVED 2026-12-15 \(WLD-234;/, "its dated header comes first (after a shebang)");
    assert.match(text.split("\n").slice(0, 5).join("\n"), /the notary's printout \(POS-1025/, "and names what replaced it");
    const r = spawnSync(process.execPath, [path, "--json"], { cwd: ROOT, encoding: "utf8" });
    assert.notEqual(r.status, 0, `${file} does not run from _archived/`);
    assert.match(r.stderr, /ERR_MODULE_NOT_FOUND/, `${file}'s ./ imports do not resolve there, so nothing publishes through it`);
  }
  assert.match(readFileSync(join(ARCHIVED, "settlement-sweep.mjs"), "utf8"), /export function settlementSweep\(/, "the publisher is there whole, for reading");
});

test("4 · no live caller reaches a publisher: no workflow, package script or live tool runs the sweep or imports its publishing exports", () => {
  const offenders = [];
  // workflows and package scripts: no step runs either retired door
  const workflows = join(ROOT, ".github", "workflows");
  for (const name of readdirSync(workflows).filter((n) => /\.ya?ml$/.test(n))) {
    const run = readFileSync(join(workflows, name), "utf8").split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
    if (/settlement-(sweep|isolate)\.mjs/.test(run)) offenders.push(`.github/workflows/${name} runs a retired door`);
  }
  const scripts = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).scripts ?? {};
  for (const [name, cmd] of Object.entries(scripts)) {
    if (/settlement-(sweep|isolate)\.mjs/.test(cmd)) offenders.push(`package.json "${name}" runs a retired door`);
    for (const f of cmd.match(/tools\/[^\s"*]+\.test\.mjs/g) ?? []) if (!existsSync(join(ROOT, f))) offenders.push(`package.json "${name}" names ${f}, which is not live`);
  }
  // live tools: an import from the door takes only what it offers, and nothing calls the publisher
  const named = /import\s*\{([^}]*)\}\s*from\s*"\.\/settlement-sweep\.mjs"/g;
  for (const name of readdirSync(HERE).filter((n) => n.endsWith(".mjs") && n !== "printout-road.test.mjs")) {   // this file quotes the flips
    const text = readFileSync(join(HERE, name), "utf8");
    for (const m of text.matchAll(named))
      for (const n of m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean))
        if (!["filingIndexAt", "SWEEP_RETIRED", "RETIRED_EXIT"].includes(n)) offenders.push(`tools/${name} imports ${n} from the retired sweep`);
    if (/from\s*"\.\.\/_archived\//.test(text)) offenders.push(`tools/${name} imports from _archived/`);
    if (/\bsettlementSweep\s*\(/.test(text)) offenders.push(`tools/${name} calls settlementSweep`);
  }
  assert.deepEqual(offenders, [], "nothing live reaches the retired publisher");
});
