#!/usr/bin/env node
// settlement-sweep.mjs — RETIRED (WLD-234, 2026-12-15). The settlement no longer publishes or rebases through the World's sweep.
//
// Darko, POS-365/a (2026-11-13): "Printout only". The settlement decides what publishes before its seal and git is its printout:
// the notary's printout (POS-1025), Office world2/tools/settlement-decides.mjs and world2/tools/settlement-printout.mjs. The old
// sweep is kept whole, not runnable, at _archived/tools/settlement-sweep.mjs (the preservation hold: retired, never deleted).
//
// WHAT THIS DOOR STILL IS. Run as a command, it refuses at once and names the printout. Imported, it offers one function and nothing that
// publishes: `filingIndexAt`, which the Office reads from this path at the World's blessed ref (src/world.mjs § engineFilingIndexAt, for
// the doorstep's at-risk read of a mark with no registry row, WLD-252). Its body is the sweep's, unchanged.

import { execFileSync } from "node:child_process";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** What a retired settlement door says, and the exit it says it with. */
export const SWEEP_RETIRED =
  "the World's settlement sweep is retired (WLD-234): nothing publishes or rebases through it. The settlement's one road is the notary's printout (POS-1025, the Office's settlement-decides and settlement-printout); the old sweep is kept, not runnable, at _archived/tools/settlement-sweep.mjs";
export const RETIRED_EXIT = 2;

function git(repo, args) {
  return execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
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

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  console.error(`settlement-sweep: refused — ${SWEEP_RETIRED}`);
  process.exit(RETIRED_EXIT);
}
