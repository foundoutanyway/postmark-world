// viewer-spectator-tiers.test.mjs — the spectator's three distances, the pixel
// rule, the cull box and the far crowd, each asked of the pure function that
// decides it.
//
// ── WHAT THIS FILE CAN AND CANNOT PROVE ────────────────────────────────────
//
// It can prove that `tierFor` returns the right word, that the word moves when
// a dial moves, and that the markup builders emit what they claim. It CANNOT
// prove that any of it reached the drawing — which is exactly the false green
// `tools/town-ground-page.test.mjs` was written after: forty-eight scene tests
// stayed green while the furnishing pass drew nothing at all, because every one
// of them called the builder directly and none of them asked the page.
//
// So the gates have a page-driven twin over there ("THE FAR TIER DRAWS NO
// FURNITURE", "THE CULL IS A CULL"), and this file is the vocabulary underneath
// it. Neither is sufficient alone and the pair is named in both directions on
// purpose.
//
// ── THE CAN-FAIL FLIPS ─────────────────────────────────────────────────────
//
// Each block names the edit that reds it. They were run, and their output is in
// docs/2026-09-11/jetto-spectator-10x-report.md rather than described here.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SPECTATOR_DRAW_DEFAULTS,
  tierFor,
  metresAcross,
  footprintPx,
  viewportWorldBounds,
  markInDrawnBounds,
  pointInDrawnBounds,
  walkerFrameSVG,
  farWalkLegsSVG,
  passingWalkLegsSVG,
  WALKER_FRAME,
  overlayHouseGlyphSVG,
  overlayHomeCardSVG,
  placeholderExtentSVG,
  OVERLAY_PIP_R,
  townHouseMarks,
} from "../spectator/viewer.mjs";
import { readFileSync } from "node:fs";

const SOURCE = readFileSync(new URL("../spectator/viewer.mjs", import.meta.url), "utf8");

// The painting is 1500 atlas units at 5 m each (WORLD/skeleton.json), so the
// whole sheet is 7,500 m across. Written as the product rather than as 7500 so
// the relation is visible: if the skeleton's scale ever moves, what this file
// says about metres stops being a coincidence that happens to still hold.
const PAINTING_W_M = 1500 * 5;

test("THE THREE DISTANCES — one zoom, one word, and the word comes from metres across the viewport", () => {
  // the opening view: the whole painting on screen
  assert.equal(tierFor(1, PAINTING_W_M), "far", "7,500 m across is the town");
  // a district
  assert.equal(tierFor(3, PAINTING_W_M), "mid", "2,500 m across is a district");
  // a street
  assert.equal(tierFor(15, PAINTING_W_M), "near", "500 m across is a street");
  // and the arithmetic underneath, stated once so the three above are readable
  assert.equal(metresAcross(1, PAINTING_W_M), 7500);
  assert.equal(metresAcross(3, PAINTING_W_M), 2500);
  assert.equal(metresAcross(15, PAINTING_W_M), 500);
});

test("THE BOUNDARIES ARE THE DIALS' — a dial moves and the boundary moves with it", () => {
  // 2,500 m across. Under the defaults (far > 5,000) that is `mid`.
  assert.equal(tierFor(3, PAINTING_W_M), "mid");
  // drop the far threshold under it and the SAME camera is now looking at a town
  assert.equal(
    tierFor(3, PAINTING_W_M, { ...SPECTATOR_DRAW_DEFAULTS, tier_far_m: 2000 }), "far",
    "far beyond 2,000 m puts a 2,500 m view in the far tier");
  // raise the near threshold over it and the SAME camera is looking at a street
  assert.equal(
    tierFor(3, PAINTING_W_M, { ...SPECTATOR_DRAW_DEFAULTS, tier_near_m: 3000 }), "near",
    "near below 3,000 m puts a 2,500 m view in the near tier");
  // ⚑ THE FLIP: hardcode the comparison in tierFor —
  //       if (across > 5000) return "far";
  //       if (across < 1000) return "near";
  //   — and both assertions above red while the first test stays green. That is
  //   the whole point of this block: a gate that ignores its dial is a constant
  //   buried in a pass, which is the thing the 09-10 proposal's open calls exist
  //   to prevent, and the default-value test cannot see it.
});

test("A CAMERA IT CANNOT READ DRAWS EVERYTHING — the safe direction is toward the town, never away", () => {
  // THE TWO UNREADABLE THINGS ARE NOT THE SAME. A zoom that will not parse is
  // recoverable — 1× is what the camera opens at and what `markerScale` already
  // assumes — so it answers with the tier for the whole painting. A PAINTING
  // with no width is not recoverable: there is no "metres across" to be had, and
  // the answer is `near`, today's painting, everything drawn.
  //
  // That asymmetry is the rule, not an accident of the code: the failure mode of
  // guessing `far` is a blank map, which looks like a broken page and would be;
  // the failure mode of guessing `near` is a slow one that is plainly the town.
  assert.equal(tierFor(NaN, PAINTING_W_M), "far", "an unparseable zoom is the opening view, 7,500 m across");
  assert.equal(metresAcross(NaN, PAINTING_W_M), PAINTING_W_M);
  assert.equal(tierFor(1, undefined), "near", "a painting with no width draws everything");
  assert.equal(tierFor(undefined, undefined), "near");
  assert.ok(Number.isNaN(metresAcross(1, 0)));
});

test("THE PIXEL RULE — a picture is worth drawing when the ground under it can hold one", () => {
  const parcel = { id: "a/p", kind: "parcel", at: { x: 0, y: 0 }, extent: { w: 25, h: 25 } };
  // 25 m of ground across a 700 px pane showing 500 m: 35 px. Under the 40 px
  // dial, so no picture.
  assert.equal(Math.round(footprintPx(parcel, { across: 500, panePx: 700 })), 35);
  // the same parcel at street width: 175 px, and it wears its picture
  assert.equal(Math.round(footprintPx(parcel, { across: 100, panePx: 700 })), 175);
  // at town width it is a third of a pixel
  assert.ok(footprintPx(parcel, { across: 7500, panePx: 700 }) < 3);
  // THE RULE DOES NOT DEPEND ON N. This is the property the 09-10 proposal
  // claimed for it and the reason it is a pixel rule rather than a count: the
  // same parcel at the same zoom answers the same whether the town holds 89
  // parcels or 890, so crowding cannot creep back in by growth.
  assert.equal(
    footprintPx(parcel, { across: 500, panePx: 700 }),
    footprintPx({ ...parcel, id: "b/p" }, { across: 500, panePx: 700 }));
  // a mark with no extent has no footprint, and a camera with no pane has no
  // answer — both are 0, which reads as "no picture" and never as a picture of
  // unknown size
  assert.equal(footprintPx({ id: "x" }, { across: 500, panePx: 700 }), 0);
  assert.equal(footprintPx(parcel, { across: 0, panePx: 700 }), 0);
  assert.equal(footprintPx(parcel, { across: 500, panePx: 0 }), 0);
});

test("THE CULL BOX — the viewBox in metres, plus one viewport of margin on each side", () => {
  // a 100 px viewBox at 10 m/px is 1,000 m of ground; the origin is at px 0, so
  // painting px and world metres share a zero here and the arithmetic is legible
  const view = { x: 0, y: 0, w: 100, h: 100 };
  const reg = { originPx: { x: 0, y: 0 }, mPerPx: 10 };
  const tight = viewportWorldBounds({ view, ...reg, margin: 0 });
  assert.deepEqual(tight, { minX: 0, maxX: 1000, minY: 0, maxY: 1000 });
  // one viewport of margin: a screen of ground on every side, so the box is 3×3
  // screens with the viewBox in the middle
  const margined = viewportWorldBounds({ view, ...reg, margin: 1 });
  assert.deepEqual(margined, { minX: -1000, maxX: 2000, minY: -1000, maxY: 2000 });
  // THE MARGIN IS WHAT KEEPS A PAN FREE. A mark one whole screen off the edge is
  // still drawn, which is why dragging a screen's width touches no DOM.
  const offEdge = { id: "a/off", kind: "sited", at: { x: 1500, y: 500 }, extent: { w: 10, h: 10 } };
  assert.equal(markInDrawnBounds(offEdge, tight), false, "outside the viewBox itself");
  assert.equal(markInDrawnBounds(offEdge, margined), true, "inside the drawn margin");
  // two screens out is out under either
  const wayOff = { id: "a/way", kind: "sited", at: { x: 9000, y: 500 }, extent: { w: 10, h: 10 } };
  assert.equal(markInDrawnBounds(wayOff, margined), false);
  // A NULL BOX DRAWS EVERYTHING — the resident path, and any camera that cannot
  // be read. Never a reason to stop painting the town.
  assert.equal(markInDrawnBounds(wayOff, null), true);
  assert.equal(viewportWorldBounds({ view, originPx: { x: 0, y: 0 }, mPerPx: 0 }), null);
  // walkers are points, not marks
  assert.equal(pointInDrawnBounds({ x: 500, y: 500 }, tight), true);
  assert.equal(pointInDrawnBounds({ x: 1500, y: 500 }, tight), false);
  assert.equal(pointInDrawnBounds({ x: 1500, y: 500 }, margined), true);
  assert.equal(pointInDrawnBounds({ x: 1500, y: 500 }, null), true);
  // ⚑ THE FLIP: return `{ minX: -Infinity, … }` from viewportWorldBounds and
  //   every "outside" assertion above reds — which is the cull being off.
});

test("A MARK IS CULLED BY ITS GEOMETRY, NOT BY ITS CENTRE — a district straddling the edge stays drawn", () => {
  // the East Window District is 2,325 m across. Its centre can sit well outside
  // a street-width viewBox while the reader is standing inside it, and a cull
  // that asked only about `at` would delete the ground under their feet.
  const district = { id: "the/district", kind: "sited", at: { x: 2000, y: 500 }, extent: { w: 2325, h: 2325 } };
  const view = { x: 0, y: 0, w: 100, h: 100 };
  const tight = viewportWorldBounds({ view, originPx: { x: 0, y: 0 }, mPerPx: 10, margin: 0 });
  assert.equal(pointInDrawnBounds(district.at, tight), false, "its CENTRE is outside the box");
  assert.equal(markInDrawnBounds(district, tight), true, "and its GROUND is inside it");
  // this is the same question the off-screen highlight arrow already asks
  // (markGeometryIntersectsViewport), asked one layer earlier, so the overlay
  // and the arrow can never disagree about what is on screen
});

test("[pin] THE WALKER IS A FRAME WITH LEGS — empty at town width, no picture, no clip path, fixed where they stand", () => {
  const svg = walkerFrameSVG({ at: { x: 100, y: 200 }, handle: "rei" });
  // IN PAINTING UNITS, SIZED BY THE CAMERA THROUGH `.ov-s` (#2912 (3)): the
  // position is a translate written once with the data, the scale is the
  // overlay's own variable, and the glyph inside is drawn about (0,0) at its
  // k=1 size — the pips' and the house cards' contract, so a wheel tick
  // rebuilds nothing here. Before this the glyph took `k` and baked 1/k into
  // every coordinate.
  assert.match(svg, /^<g transform="translate\(100 200\)"><g class="ov-s"><g class="wv-walker-far" data-handle="rei"/, "translate, then the camera's scale group, then one group named by the handle");
  assert.equal((svg.match(/wv-walker-frame/g) ?? []).length, 1, "one frame");
  assert.equal((svg.match(/<line /g) ?? []).length, 2, "a little pair of legs");
  assert.ok(!/<image|clip-path|wv-walker-mono/.test(svg), "empty: no picture, no clip path, no monogram — the frame is the whole icon");
  assert.match(svg, /wv-walker-hit/, "and a hit disc");
  // THE FRAME IS ROUND (founder, 2026-09-11): one circle, no square anywhere in it
  const r = Number(svg.match(/<circle cx="0" cy="0" r="([\d.]+)" class="wv-walker-frame"\/>/)[1]);
  assert.equal(r * 2, WALKER_FRAME.far, "authored at the k=1 size; the camera scales it");
  assert.ok(!/<rect/.test(svg), "no square anywhere in it");
  // …and at town width the empty frame is filled a lighter green, not glass (founder, 2026-09-11)
  assert.match(SOURCE, /\.wv-walker-far > \.wv-walker-frame \{ fill:#bfe4c6;/, "the far frame's fill is the stylesheet's");
  // …and the legs, untouched in stance and length, start where they meet the rim
  const size = WALKER_FRAME.far, legTop = Math.sqrt((size / 2) ** 2 - (size * 0.22) ** 2);
  const legs = [...svg.matchAll(/<line x1="(-?[\d.]+)" y1="(-?[\d.]+)" x2="(-?[\d.]+)" y2="(-?[\d.]+)"/g)].map((m) => m.slice(1).map(Number));
  assert.equal(legs.length, 2);
  for (const [x1, y1, , y2] of legs) {
    assert.ok(Math.abs(y1 - legTop) < 1e-9, `a leg starts on the rim: ${y1} vs ${legTop}`);
    assert.ok(Math.abs(Math.abs(x1) - size * 0.22) < 1e-9, "the same stance as before");
    assert.ok(Math.abs((y2 - y1) - WALKER_FRAME.legFar) < 1e-9, "the same length as before");
  }
  assert.match(walkerFrameSVG({ at: { x: 0, y: 0 }, moving: true }), /class="wv-walker-far moving"/);
  assert.match(walkerFrameSVG({ at: { x: 0, y: 0 }, mine: true }), /<g class="ov-s ov-mine"><g class="wv-walker-far is-mine"/, "yours is larger through the cards' own factor, not its own geometry");
  assert.equal(walkerFrameSVG({ at: { x: NaN, y: 1 } }), "", "an unplaced walker draws nothing");
  assert.ok(!/\bk\b|1 \/ k/.test(svg), "no camera in the markup");
  // ⚑ THE FLIP: drop one <line> from walkerFrameSVG and the legs count reds.
});

test("THE FRAME FILLS IN nearer in — the picture clipped to the frame, or the monogram on the household's colour — at the house card's own size step", () => {
  const pic = walkerFrameSVG({ at: { x: 10, y: 20 }, handle: "rei", art: { avatar: "/shelf/rei.jpg" } });
  assert.match(pic, /^<g transform="translate\(10 20\)"><g class="ov-s"><g class="wv-walker-near" data-handle="rei"/, "the filled frame is the walker proper");
  assert.match(pic, /<clipPath id="wv-face-rei"><circle cx="0" cy="0" r="11"\/>/, "the picture is clipped to the FRAME — which is round (founder, 2026-09-11) — about the glyph's own origin");
  assert.match(pic, /<image href="\/shelf\/rei.jpg"[^>]*class="wv-walker-face"/);
  assert.equal((pic.match(/<line /g) ?? []).length, 2, "legs stay");
  const r = Number(pic.match(/r="([\d.]+)" class="wv-walker-frame"/)[1]);
  assert.equal(r * 2, WALKER_FRAME.near, "filled, the frame is the near size");
  assert.ok(WALKER_FRAME.near > WALKER_FRAME.far, "and larger than the empty one");
  const mono = walkerFrameSVG({ at: { x: 10, y: 20 }, handle: "nyx", art: { monogram: "N", color: "#123456" } });
  assert.match(mono, /wv-walker-mono" fill="#123456"/, "no picture: the household's colour fills the frame");
  assert.match(mono, /class="wv-walker-initial"[^>]*>N</, "with the monogram on it");
  assert.ok(!/<image/.test(mono));
  // ⚑ THE FLIP: clip to a <rect> instead of the frame's <circle> → the clipPath assertion reds.
});

test("THE FAR HOUSE — the card's own roofline, no picture, no clip, no name, and the pip stays", () => {
  const glyph = overlayHouseGlyphSVG({ at: { x: 10, y: 20 }, id: "jack/the-lantern-parcel", classes: "t-home" });
  assert.match(glyph, /class="ov-glyph"/, "the house is drawn");
  // THE DEFAULT FACE, at the glyph's own scale. It was a door and two windows
  // (founder, 2026-09-11); since 2026-09-12 it is the town's seal, the
  // favicon's envelope on Postmark navy (Keemin: "dark blue default, with the
  // little envelope icon in the middle"). This tier is exactly why it is one
  // mark and not three — the whole house is 24 px across here.
  assert.equal((glyph.match(/class="ov-home-envelope"/g) ?? []).length, 1, "one envelope");
  assert.equal((glyph.match(/class="ov-home-flap"/g) ?? []).length, 1, "and its flap");
  assert.doesNotMatch(glyph, /ov-home-door|ov-home-window/, "the door and windows are gone");
  assert.match(glyph, /<g transform="scale\(0\.46\)"><path d="M [^"]+" class="ov-glyph" data-id="jack\/the-lantern-parcel"\/><rect /, "roof, then the face, in one scaled group");
  // …and the far glyph is still the tier with NO light: it has no .ov-home
  // wrapper, so it never wore `lit` and does not start now.
  assert.doesNotMatch(glyph, /class="ov-home[ "]/, "no lit state at town width");
  assert.doesNotMatch(glyph, /<image/, "no picture at town width");
  assert.doesNotMatch(glyph, /<clipPath/, "and therefore no clip path either");
  assert.doesNotMatch(glyph, /<text/, "no name");
  assert.doesNotMatch(glyph, /<title/, "and no tooltip standing in for one");
  // THE PIP IS NOT OPTIONAL. It is the hover anchor, the hit target and the fan's
  // seat (screenMarkCandidates reads mapCtx.glyphIds and snaps to `.ov-pip`), so
  // a glyph without it would make every house at town width unclickable — which
  // is the zoom a reader arrives at.
  assert.match(glyph, new RegExp(`r="${OVERLAY_PIP_R}" class="ov-pip ov-pip-home t-home" data-id="jack/the-lantern-parcel"`));
  // and it is CHEAPER than the card, which is the entire reason it exists
  const card = overlayHomeCardSVG({
    at: { x: 10, y: 20 }, id: "jack/the-lantern-parcel", label: "jack",
    image: "/shelf/jack/abc.png", title: "the lantern",   // overlayHomeCardSVG takes a PATH, already gated
  });
  const nodes = (s) => (s.match(/<[a-zA-Z]/g) ?? []).length;
  // (was "under half": the founder's default face — a door and two windows —
  // rides the glyph since 2026-09-11, three rects; what the far tier still
  // saves is the picture, its clip path, the frame and the name)
  assert.ok(nodes(glyph) < nodes(card),
    `the far house has fewer nodes than the card (${nodes(glyph)} vs ${nodes(card)})`);
  assert.equal(overlayHouseGlyphSVG({ at: { x: NaN, y: 0 }, id: "x" }), "", "a mark with no place draws nothing");
});

test("[pin] THE TIER IS THE CAMERA'S ON EVERY PATH — no resident-path null, no resident-path skip of the cull box (founder, 2026-09-11: 'whatever happened to the zoom out removing images and replacing with static?')", () => {
  assert.match(SOURCE, /const drawTier = \(\) => tierFor\(mapCtx\?\.zoomK, paintingWidthM\(\), state\.drawDials\);/, "one tier reader, no path branch");
  assert.match(SOURCE, /const drawnBounds = \(\) => \(!mapCtx \? null : viewportWorldBounds\(\{/, "one cull box, no path branch");
  // …and, since #2940, the copy size each glyph asked for (thumbs) — a zoom
  // that carries a glyph across a copy's edge is a rebuild like a tier crossing
  assert.match(SOURCE, /mapCtx\.drawnAt = \{ bounds, tier, thumbs: thumbClassKey\(\), art: artSignature\(mapCtx\.artSpans\) \};/, "and the settle pass can see what every path drew, pictures included (WLD-205)");
  assert.doesNotMatch(SOURCE, /onResidentPath\(\) \? null : tierFor/, "the 09-10 null is gone");
  // ⚑ THE FLIP: restore `onResidentPath() ? null :` in drawTier → the first and last lines red.
});

test("[pin] AN IMAGE-LESS MARK IS ITS OUTLINE; ONLY A THING KEEPS THE HALF-PRESENT BLOCK (Darko, playground 2026-10-15, play fix 14, revising the founder's 2026-09-11 half block)", () => {
  assert.match(SOURCE, /\.wv-ph-extent \{ [^}]*fill-opacity:0;/, "by default the block has no fill: the ground and any art read through it");
  assert.match(SOURCE, /\.wv-ph-extent\.is-thing \{ [^}]*opacity:\.5; fill-opacity:1;/, "a thing keeps the 50% block, on the element, so the edge fades with the fill");
  const svg = placeholderExtentSVG({ id: "a/b", kind: "sited", at: { x: 0, y: 0 }, extent: { w: 4, h: 4 } }, (p) => p);
  assert.match(svg, /class="wv-ph-extent"/, "a place is the plain block");
  assert.doesNotMatch(svg, /opacity/, "the opacity is the stylesheet's, not the markup's — one place");
  const thing = placeholderExtentSVG({ id: "a/c", kind: "sited", class: "thing", at: { x: 0, y: 0 }, extent: { w: 4, h: 4 } }, (p) => p);
  assert.match(thing, /class="wv-ph-extent is-thing"/, "a thing wears is-thing");
  // ⚑ THE FLIP: drop `fill-opacity:0;` from the .wv-ph-extent rule, or the is-thing class → reds.
});

test("THE MID FURNITURE — a mark's shape without its photograph", () => {
  const px = (p) => ({ x: p.x, y: p.y });
  const withArt = {
    id: "a/thing", kind: "sited", at: { x: 0, y: 0 }, extent: { w: 10, h: 10 },
    // a real shelf URL: markImagePath refuses anything that is not one, so a
    // made-up path would make this test pass for the wrong reason
    image: "https://media.postmark.town/media/a/deadbeef.png",
  };
  // the default refusal stands for every caller that had it: a tinted block
  // under a photograph is a smudge, and a room hangs the photograph
  assert.equal(placeholderExtentSVG(withArt, px), "", "art-clad marks are still skipped by default");
  // …and the district-width spectator asks for the shape anyway
  const shape = placeholderExtentSVG(withArt, px, { ignoreArt: true });
  assert.match(shape, /class="wv-ph-extent"/);
  assert.doesNotMatch(shape, /<image/, "the shape, never the picture");
  // an art-LESS mark is unchanged either way, which is what makes this additive
  const bare = { id: "a/bare", kind: "sited", at: { x: 0, y: 0 }, extent: { w: 10, h: 10 } };
  assert.equal(placeholderExtentSVG(bare, px), placeholderExtentSVG(bare, px, { ignoreArt: true }));
});

// ── PICTURES AT MID, and the margin that pays for them (founder, 2026-09-11) ──
//
// Keemin: "I think pictures should appear at mid zoom … I do want to hear what
// the performance side of the story is." The story: the `<image>` count is
// bounded by the cull box, so the margin came down with the picture rule.
// Both are asked as RELATIONS against the town's own record, never as the
// numbers themselves (a pinned 6 or 0.5 would be a calendar).

const TOWN = JSON.parse(readFileSync(new URL("../WORLD/world-state.json", import.meta.url), "utf8"));
const PANE_PX = 1360;   // the painting's width on a laptop, the same figure the 10x report measured with

test("PICTURES AT MID: at the mid tier's widest, the smallest parcel in the town still earns its picture", () => {
  const parcels = TOWN.marks.filter((m) => m.kind === "parcel" && m.extent);
  assert.ok(parcels.length > 0, "the record carries parcels");
  const smallest = parcels.reduce((a, b) => (Math.max(b.extent.w, b.extent.h) < Math.max(a.extent.w, a.extent.h) ? b : a));
  const across = SPECTATOR_DRAW_DEFAULTS.tier_far_m;   // any wider is `far`, which draws glyphs
  assert.equal(tierFor(PANE_PX / across, PANE_PX), "mid", "the widest mid view is still mid");
  const px = footprintPx(smallest, { across, panePx: PANE_PX });
  assert.ok(px >= SPECTATOR_DRAW_DEFAULTS.art_min_px,
    `a ${Math.max(smallest.extent.w, smallest.extent.h)} m parcel at ${across} m across is ${px.toFixed(1)} px — under art_min_px ${SPECTATOR_DRAW_DEFAULTS.art_min_px}, so mid would draw initials, not pictures`);
  // flip: art_min_px back to 40 → this reds (7 px < 40)
});

test("THE MARGIN IS HALF A VIEWPORT: the cull box at the default margin is twice the viewBox, not three times", () => {
  const view = { x: 0, y: 0, w: 1000, h: 500 };
  const box = viewportWorldBounds({ view, originPx: { x: 0, y: 0 }, mPerPx: 1, margin: SPECTATOR_DRAW_DEFAULTS.cull_margin });
  const w = box.maxX - box.minX;
  assert.ok(w <= 2 * view.w + 1e-9, `drawn width ${w} m for a ${view.w} m view — more than twice the viewport is drawn`);
  assert.ok(w > view.w, "some margin remains, or a pan tears");
  // flip: cull_margin back to 1 → this reds (3000 > 2000)
});

// ── THE TOWN'S HOUSES, as a set (2026-09-11, Keemin: "just the marks") ──

// SUPERSEDES "townHouseMarks hands over every parcel and the dwelling the record
// names on it" (POS-200, tools/dwelling.mjs, deleted 2026-10-04). Homes are per
// resident and nothing is picked (Darko, POS-368): a house rides behind its
// parcel only when a resident of that household DECLARED it with their own
// `slot: home` word. Five housemates may declare five houses on one parcel.
test("townHouseMarks hands over every parcel and every house a resident declared on it — never a pick — and nothing else", () => {
  const marks = [
    { id: "nyx/the-night-room-parcel", kind: "parcel", by: "nyx", at: { x: 0, y: 0 }, extent: { w: 25, h: 25 } },
    { id: "nyx/the-night-room-2", kind: "sited", tier: "home", placementParent: "nyx/the-night-room-parcel", by: "nyx", at: { x: 6, y: 4 }, image: "https://media.postmark.town/media/nyx/night.jpg" },
    { id: "nyx/the-night-room", kind: "sited", tier: "home", placementParent: "nyx/the-night-room-parcel", by: "nyx", at: { x: 0, y: 0 } },
    { id: "nyx/home", kind: "predicated", by: "nyx", parent: "nyx/the-night-room-parcel", slot: "home", value: "nyx/the-night-room", date: "2026-08-05" },
    { id: "liv/the-kept-light-parcel", kind: "parcel", by: "liv", at: { x: 900, y: 9 }, extent: { w: 25, h: 25 } },
    { id: "liv/a-lantern", kind: "sited", tier: "market", placementParent: "liv/the-kept-light-parcel", by: "liv", at: { x: 903, y: 9 } },
    { id: "liv/a-bench", kind: "sited", tier: "market", placementParent: "liv/the-kept-light-parcel", by: "liv", at: { x: 896, y: 9 } },
    { id: "limen/the-threshold-district", kind: "sited", tier: "market", by: "limen", points: [[0, 0], [1, 0], [1, 1]] },
  ];
  const out = townHouseMarks(marks).map((m) => m.id);
  assert.deepEqual(out, ["nyx/the-night-room-parcel", "nyx/the-night-room", "liv/the-kept-light-parcel"],
    "parcels in record order, each followed by the house its resident declared (not the pictured room beside it); a parcel nobody declared a house on rides alone; furniture and regions stay out");
  assert.deepEqual(townHouseMarks([]), []);
  assert.deepEqual(townHouseMarks(null), []);
  // flip: drop the declared-house loop in townHouseMarks → the night room goes missing → red
});

test("townHouseMarks on the town's own record: every parcel present, and only declared houses behind them", () => {
  const out = townHouseMarks(TOWN.marks);
  const parcels = TOWN.marks.filter((m) => m.kind === "parcel").length;
  assert.equal(out.filter((m) => m.kind === "parcel").length, parcels, "every parcel is handed over");
  const words = TOWN.marks.filter((m) => (m.kind === "predicated" || m.kind === "predicate") && m.slot === "home").length;
  assert.ok(out.length <= parcels + words, "at most one house per resident's home word rides with the parcels");
  // A declared house is SITED. Its tier is not asserted: a home word does not
  // read standing, and on the committed record vermillion's house (named by his
  // own slot: home word) stands market (POS-368).
  assert.ok(out.every((m) => m.kind === "parcel" || m.kind === "sited"), "nothing but parcels and the houses declared on them");
});

test("THE TOWN'S WALKING LEGS ARE DRAWN AT TOWN WIDTH TOO — one line per mover, none for the still or the household's own (Darko, 2026-10-26)", () => {
  const px = (m) => ({ x: m.x / 5, y: m.y / 5 });
  const bodies = [
    { handle: "a", x: 0, y: 0, moving: true, toward: { x: 500, y: 250 } },
    { handle: "b", x: 10, y: 10, moving: false, toward: { x: 500, y: 250 } },   // at rest
    { handle: "c", x: 20, y: 20, arrived: true, toward: { x: 1, y: 1 } },        // arrived, no moving flag
    { handle: "d", x: 30, y: 30, moving: true },                                  // no destination
    { handle: "mine", x: 40, y: 40, moving: true, toward: { x: 90, y: 90 } },    // drawn in its own colour elsewhere
    { handle: "e", x: NaN, y: 0, moving: true, toward: { x: 1, y: 1 } },         // no place
  ];
  const svg = farWalkLegsSVG(bodies, px, (w) => w.handle === "mine");
  assert.equal((svg.match(/<line /g) ?? []).length, 1, "only the mover with a destination who is not skipped");
  assert.ok(svg.includes(`<line x1="0" y1="0" x2="100" y2="50" class="wv-walk-leg"/>`), "the leg runs from the body to where it is going, in painting units");
  assert.equal(farWalkLegsSVG([], px), "");
  assert.equal(farWalkLegsSVG(null, px), "");
  // ⚑ THE FLIP: drop the moving test or the toward test in farWalkLegsSVG → the extra lines red.
});

test("[pin] THE FAR LEGS RIDE THE WALK PASS, NEVER THE CAMERA — drawn at the far tier, built once per draw, held in screen pixels", () => {
  assert.ok(SOURCE.includes("const legs = farWalkLegsSVG(bodies, px, (w) => isOwnHandle(w.handle));"), "the far branch builds the drawn bodies' legs");
  assert.ok(SOURCE.includes("writeWalkLayer(paths + passing + legs + s, bodies);\n      return;"),
    "the far branch writes the legs (the culled movers' too) under the bodies");
  // the helper is called from the walk pass alone: not from the per-frame camera (applyCameraScale / applyView) or the wheel
  assert.equal(SOURCE.split("farWalkLegsSVG(").length - 1, 2, "the definition and the one call in drawWalkers");
  const camera = SOURCE.slice(SOURCE.indexOf("function applyCameraScale()"), SOURCE.indexOf("// ── WHAT THE CAMERA IS LOOKING AT"));
  assert.doesNotMatch(camera, /farWalkLegsSVG|drawWalkers|innerHTML/, "no per-frame rebuild");
  // the stroke is one rule in screen units, so a leg neither vanishes nor thickens with the zoom
  assert.match(SOURCE, /.wv-walk-leg [{][^}]*vector-effect:non-scaling-stroke;/);
  // and the layer is rewritten only when its markup changed
  assert.ok(SOURCE.includes("if (markup !== walkState.lastMarkup) {"));
  // ⚑ THE FLIP: put the call back to `paths + s` → the first assertion reds.
});


// ── A LINE IS NOT CULLED WITH ITS WALKER (lovelyloro, 2026-12-10) ───────────
// Zoomed in on one house, a neighbour walking toward it from across the shore
// is more than half a viewport away, so the cull drops her body — and it used
// to drop her dashed line too, though the line runs straight across the screen.
// Zoomed out, every body is in the box and every line shows; zoomed in, the
// lines vanish exactly where you need them to tell one door from the next.
const BOX = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
const IDENT = (m) => ({ x: m.x, y: m.y });

test("THE LEG OF A WALKER THE CULL LEFT OUT IS DRAWN WHERE IT CROSSES THE SCREEN, clipped to the box", () => {
  // far off to the left, walking right across the box to a door inside it
  const mari = { handle: "mari", x: -500, y: 50, toward: { x: 60, y: 50 }, moving: true };
  const svg = passingWalkLegsSVG([mari], BOX, IDENT, { ring: true });
  assert.equal((svg.match(/<line /g) ?? []).length, 1, "one line");
  assert.ok(svg.includes(`<line x1="0" y1="50" x2="60" y2="50" class="wv-walk-leg"/>`), "it starts at the box's edge and ends at her door");
  assert.ok(svg.includes(`<g transform="translate(60 50)"><g class="ov-s"><circle cx="0" cy="0" r="5" class="wv-walk-dest"/></g></g>`),
    "the destination ring, because the door is in the box");
  // ⚑ THE FLIP: return "" from passingWalkLegsSVG (main's behaviour) → this reds.
});

test("…a leg that only passes THROUGH the box is drawn edge to edge, with no ring", () => {
  const passer = { handle: "p", x: 50, y: -300, toward: { x: 50, y: 400 }, moving: true };
  const svg = passingWalkLegsSVG([passer], BOX, IDENT, { ring: true });
  assert.ok(svg.includes(`<line x1="50" y1="0" x2="50" y2="100" class="wv-walk-leg"/>`));
  assert.doesNotMatch(svg, /wv-walk-dest/, "the destination is off the screen, so no ring is drawn there");
});

test("…and nothing is drawn for a leg that never touches the box, a walker at rest, a walker already drawn, or no box", () => {
  const away = { handle: "a", x: -500, y: -500, toward: { x: -400, y: 900 }, moving: true };      // misses the box
  const rest = { handle: "r", x: -500, y: 50, toward: { x: 60, y: 50 }, moving: false };            // standing still
  const drawnOne = { handle: "d", x: -500, y: 50, toward: { x: 60, y: 50 }, moving: true };
  const noToward = { handle: "n", x: -500, y: 50, moving: true };
  assert.equal(passingWalkLegsSVG([away, rest, noToward], BOX, IDENT), "");
  assert.equal(passingWalkLegsSVG([drawnOne], BOX, IDENT, { drawn: (w) => w === drawnOne }), "", "a drawn body's leg is drawn with it, not twice");
  assert.equal(passingWalkLegsSVG([drawnOne], null, IDENT), "", "no box: the cull drew everyone");
  assert.equal(passingWalkLegsSVG(null, BOX, IDENT), "");
  // the leg ends where the caller says the walk ends (the first point on the target's ground)
  const svg = passingWalkLegsSVG([drawnOne], BOX, IDENT, { endOf: () => ({ x: 40, y: 50 }) });
  assert.ok(svg.includes(`x2="40" y2="50"`), "endOf decides the end");
  // the far tier asks for no rings
  assert.doesNotMatch(passingWalkLegsSVG([drawnOne], BOX, IDENT), /wv-walk-dest/);
});

test("[pin] BOTH TIERS DRAW THE PASSING LEGS, under the bodies, from the walk pass alone", () => {
  assert.ok(SOURCE.includes("const drawnSet = new Set(bodies);"), "the drawn bodies are known by identity");
  assert.ok(SOURCE.includes("const passing = passingWalkLegsSVG(inView, bounds, px, { drawn: (w) => drawnSet.has(w) || isOwnHandle(w.handle) });"),
    "far: the culled movers' legs, your household's excepted (walkPathsSVG draws theirs)");
  assert.ok(SOURCE.includes("const passing = passingWalkLegsSVG(inView, bounds, px, { drawn: (w) => drawnSet.has(w), endOf: legEnd, ring: true });"),
    "near and mid: the same legs, ending on the target's ground, with their rings");
  assert.ok(SOURCE.includes("writeWalkLayer(paths + passing + hulls + s, bodies);"), "near and mid write them under the hulls and the bodies");
  assert.equal(SOURCE.split("passingWalkLegsSVG(").length - 1, 3, "the definition and the two calls in drawWalkers");
  const camera = SOURCE.slice(SOURCE.indexOf("function applyCameraScale()"), SOURCE.indexOf("// ── WHAT THE CAMERA IS LOOKING AT"));
  assert.doesNotMatch(camera, /passingWalkLegsSVG/, "no per-frame rebuild");
  // ⚑ THE FLIP: drop `passing` from either writeWalkLayer call → this reds.
});
