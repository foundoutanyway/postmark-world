// commons-gold.test.mjs — play row 66 (Darko 2026-10-16 18:55 and 19:06):
// "the yellow should be more of a postmark gold (for commons marks)"; "base
// gold, and then the season's color should override it during the season, as
// they already currently do on the prod site." Every rule that colours a
// commons (market) mark reads the site's own token, --pm-gold, with its base
// value as the viewer's default; the season sets it on .wv the way the World
// page's frame already sets --amber.
//
// AND THE TIER IS CALLED GOLD (POS-1380; Darko, 2026-12-05, POS-1363/tiers-unified-five: "Yellow just gets
// changed to gold everywhere."). The October words above are quoted as he said them, "yellow" included: that was
// the colour's name then. Today the market tier's colour is gold in its name as well as its paint: the town's
// constitutional mark `the-town/the-tiers` says "blue, green, gold, gray", its two derived copies (WORLD/INDEX.md,
// WORLD/world-state.json) say the same, and so does the README. The old word stays here only as the negative
// control below. LOGOS's own text is not this test's (World #462, on project/creating-hodos).
// Run: node --test tools/commons-gold.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SOURCE = readFileSync(new URL("../spectator/viewer.mjs", import.meta.url), "utf8");
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("the market tier is called gold: the town's tiers mark, its two derived copies and the README agree", () => {
  const COLOURS = "blue, green, gold, gray";
  const mark = read("WORLD/marks/let-there-be-light/logos/the-tiers/mark.md");
  const value = mark.match(/^value: (.*)$/m)?.[1];
  const body = mark.split(/^---$/m)[2]?.trim();
  assert.equal(value, `four tiers — constitution, sovereignty, market, draft; ${COLOURS}`, "the mark's value");
  assert.ok(body?.endsWith(`— ${COLOURS}.`), "the mark's body: " + body);
  assert.match(mark, /^tier: constitution$/m, "still a constitutional mark");
  const folded = JSON.parse(read("WORLD/world-state.json")).marks.find((m) => m.id === "the-town/the-tiers");
  assert.equal(folded?.value, value, "world-state.json carries the mark's value");
  assert.equal(folded?.body, body, "and its body");
  assert.equal(folded?.tier, "constitution", "at the same standing");
  const row = read("WORLD/INDEX.md").split("\n").find((l) => l.startsWith("| the-town/the-tiers |"));
  assert.ok(row?.includes(`tiers=${value} |`), "INDEX.md carries the mark's value: " + row);
  assert.match(read("README.md"), /blue binds, green is someone's own\s+ground, gold contests, gray is a household's own draft/, "the README's one vocabulary");
  // the negative control: the old word for the market tier is gone from every one of them
  for (const [where, text] of [["mark", mark], ["world-state copy", JSON.stringify(folded)], ["INDEX row", row]])
    assert.doesNotMatch(text, /yellow/i, `${where}: no yellow`);
  assert.doesNotMatch(read("README.md"), /yellow contests/, "README: no yellow");
});

test("the market's edges are gold: a market card, relation line and attribute wear the footprint's darker gold where they wore amber-dark", () => {
  const GOLD_DARK = "color-mix(in srgb, var(--pm-gold) 78%, #000)";   // the market footprint's own darker gold (.wv-fp.t-market), not a new colour
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const [sel, prop] of [[".wv-card:where(.t-market)", "border-left-color"], [".wv-card:where(.t-market):hover", "border-color"],
    [".wv-rnode:where(.t-market)", "border-left-color"], [".wv-attribute:where(.t-market)", "border-left-color"]])
    assert.match(SOURCE, new RegExp(`\\n${esc(sel)} \\{ ${prop}:${esc(GOLD_DARK)}; \\}`), `${sel} takes the gold edge at the base rule's weight`);
  // each sits right after its base rule (so every later state rule — far, draft, the marked states — still wins), and the base keeps
  // its amber edge for whatever is not a market mark: the page's own accent is not the market's
  assert.match(SOURCE, /\.wv-card \{ border:1px solid var\(--line\); border-left:3px solid var\(--amber-dark\);[^}]*\}\n\.wv-card:hover \{ border-color:var\(--amber-dark\); \}\n\/\*[^]*?\*\/\n\.wv-card:where\(\.t-market\) \{/, "card: base, hover, then the market's");
  assert.match(SOURCE, /\.wv-rnode \{[^}]*border-left:3px solid var\(--amber-dark\);[^}]*\}\n\.wv-rnode:where\(\.t-market\) \{/, "relation line: base, then the market's");
  assert.match(SOURCE, /\.wv-attribute \{[^}]*border-left:2px solid var\(--amber-dark\);[^}]*\}\n\.wv-attribute:where\(\.t-market\) \{/, "attribute: base, then the market's");
  // the other tiers keep their own edges
  assert.match(SOURCE, /\.wv-card\.t-constitution \{ border-left-color:var\(--blue-dark\); \}/);
  assert.match(SOURCE, /\.wv-rnode\.t-home \{ --wv-mark-accent:var\(--green\); border-left-color:var\(--green-dark\); \}/);
});

test("the viewer declares the site's tokens by their names, at the site's base values", () => {
  assert.match(SOURCE, /--pm-gold:#e8c48b; --pm-gold-bright:#f6dcae;/);
});

test("every commons rule reads --pm-gold, never the viewer's amber or a season colour", () => {
  for (const sel of ["\\.wv-hl-box\\.t-market", "\\.wv-hl-dot\\.t-market", "\\.wv-root-mark\\.t-market", "\\.wv-hl-label\\.t-market", "\\.wv-bubble\\.t-market", "\\.wv-bubble-back\\.t-market", "\\.wv-edge-indicator\\.t-market "]) {
    const m = SOURCE.match(new RegExp(sel + "[^{]*\{([^}]*)\}"));
    assert.ok(m, sel);
    assert.match(m[1], /var\(--pm-gold\)/, sel + " reads the gold");
    assert.doesNotMatch(m[1], /--amber|232,197,106|#f39a3d/, sel + " no amber, no season");
  }
  assert.match(SOURCE, /\.ov-pip \{ fill:var\(--pm-gold\);/, "the commons pip (the pip's default) is gold");
  assert.match(SOURCE, /\.wv-pill \{[^}]*--wv-mark-accent:var\(--pm-gold\);/, "and its pill");
  assert.match(SOURCE, /\.wv-fp\.t-market \{ stroke:color-mix\(in srgb, var\(--pm-gold\) 78%, #000\); \}/);
  assert.doesNotMatch(SOURCE, /t-market[^{]*\{[^}]*(--amber|232,197,106)/, "no commons rule left on the old yellow");
  assert.doesNotMatch(SOURCE, /#f39a3d/, "the viewer never hard-codes a season colour");
});
