#!/usr/bin/env node
// settlement-isolate.mjs — RETIRED (WLD-234, 2026-12-15). The sweep's isolation pass ran the retired sweep once per suspect mark; with the
// sweep retired it has nothing to run. The settlement's one road is the notary's printout (POS-1025). The pass is kept whole, not
// runnable, at _archived/tools/settlement-isolate.mjs (the preservation hold: retired, never deleted). Run as a command, it refuses at once.

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SWEEP_RETIRED, RETIRED_EXIT } from "./settlement-sweep.mjs";

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  console.error(`settlement-isolate: refused — the sweep's isolation pass is retired with it. ${SWEEP_RETIRED}`);
  process.exit(RETIRED_EXIT);
}
