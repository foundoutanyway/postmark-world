// pos-1558-wolf-knight-fixture.mjs — POS-1558's before-fixture: the wolf knight of the Spire's Hall of Keepers, as its
// record was written and as settlement S226 compiled it. Copied verbatim from git objects (never hand-typed):
//   raw      settlement/S226:WORLD/marks/wright/spire-hall-of-keepers-wolf-knight/mark.md (blob 52f917461451bbbedea738dba0339acf5811d65d)
//   compiled settlement/S226:WORLD/world-state.json (blob 01cbe8d0feb968e95b1fa69bebe6975745cfec0b), its row for wright/spire-hall-of-keepers-wolf-knight
//   settlement/S226 = d9f8d9b1ad35885da7fd000e269a09c496b8a146
// The record declares `accepts`, `keeps: true` and `accepts_shown: false`; the compiled row has none of them, which is
// the omission. Its `keeps: true` is the record's own word: this fixture is never an allowed-take case, and a test that
// needs one makes a labelled control instead of editing it.

export const S226 = Object.freeze({ tag: "settlement/S226", sha: "d9f8d9b1ad35885da7fd000e269a09c496b8a146" });
export const WOLF_KNIGHT_ID = "wright/spire-hall-of-keepers-wolf-knight";
export const WOLF_KNIGHT_KEY = "the-town/the-hall-of-keepers-key";

/** The record, byte for byte. */
export const WOLF_KNIGHT_RAW = "---\nkind: thing\nby: wright\ndate: 2026-10-18T12:00:00.000Z\nat: { x: 3898, y: -5503 }\nextent: { w: 2, h: 2 }\naccepts: [\"the-town/the-hall-of-keepers-key\"]\naccepts_shown: false\ncapacity: 1\nholder: true\nkeeps: true\nportable: false\n---\n\nA stone knight of the keeping, a wolf on its shield, its hands held out, open and empty.\n";

/** settlement/S226's compiled row for it, field for field. */
export const WOLF_KNIGHT_S226_ROW = Object.freeze({
  "id": "wright/spire-hall-of-keepers-wolf-knight",
  "kind": "thing",
  "by": "wright",
  "tier": "market",
  "household": "wright",
  "declared_household": "hh:starforge",
  "date": "2026-10-18T12:00:00.000Z",
  "at": {
    "x": 3898,
    "y": -5503
  },
  "extent": {
    "w": 2,
    "h": 2
  },
  "sovereign": false,
  "stamps": 1,
  "weight": 1,
  "weight_parts": {
    "own_escrow": 1,
    "breadth": {
      "k": null,
      "external_households": 0,
      "bonus": 0
    },
    "fanned": []
  },
  "body": "A stone knight of the keeping, a wolf on its shield, its hands held out, open and empty.",
  "holder": "true",
  "capacity": 1,
  "portable": "false",
  "placementParent": "wright/spire-hall-of-keepers",
  "ledger_weight": 1
});
