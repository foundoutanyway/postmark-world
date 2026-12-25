#!/usr/bin/env node
// world-verbs.mjs — the spine verbs, thin wrappers over world-engine.mjs.
//
// These are the MCP/API surface's verbs in library form. The site endpoints and
// the MCP tools wrap the SAME functions (Wright's half tonight); nothing here
// touches the network. The verb vocabulary is the epic's (§ The semantic world):
//   orient · open-your-eyes · investigate · walk
//
// A `world` is what the loader assembles:
//   { marks, terrain, heightfield, light, fogCeilingM, charter }
// A `state` is the walker: { x, y, name, household? }.

import { isSited, isGround, isPredicate, isLandform, isThingIn, kindIndexOf, instanceClassOf } from "./mark-kind.mjs"; // what a record is and how it stands, in either form (LOGOS v2 part 2, W2)
import {
  fieldOfView, radialSerialize, statusAt, fogModel,
  mistsAt, mistsHere, mistsBlock,
  DIALS,
} from "./world-engine.mjs";
import { homeOf } from "./where-is.mjs"; // the ONE home resolver (declared, own parcel, household)
import { propertyOf } from "./class-properties.mjs"; // a class's properties, up extends (LOGOS v2 part 2)
import { doorRefusal, classHasNoWayIn, doorStanding, DOOR_FIELDS } from "./door-law.mjs"; // WLD-253: door is a class, its fields its own; thing has no way in, by its class
import {
  marksContain, marksOverlapArea, overlapArea, rect,
} from "./geometry.mjs"; // the ONE containment definition — pure, browser-safe (no node:*)
import {
  adjudicate, containsEdges as containsEdgesOf, entityChild, entryLawOf, formatEnterExit,
  isMark, occupantsOf, termsAt, withinOf,
} from "./enter-exit.mjs"; // the enter-exit acts (production, planted as law 2026-08-22; see its header)
import {
  pointInMark, roomHolds, isDungeon, dungeonIndex, dungeonsOf, heldDungeon, hiddenFrom, scopeWorld, standpointSight, walkFence,
  landingOf, passageTargetOf, portalsIn, portalsInto, dungeonLanding, exitLockWords, lockStandsWords, lockedPassage, hhmmZ,
  unmetRequires, requiresHolderOf, requiresHoldersOf,
} from "./portals.mjs"; // WLD-5: portals and the dungeon class, one home for the verbs and the lint
// The office loads this file and enter-exit.mjs from the clone, and nothing else,
// so the portal reads it needs ride out through here.
export { dungeonsOf, heldDungeon, hiddenFrom, scopeWorld, standpointSight, walkFence, portalsIn, portalsInto, dungeonLanding, isDungeon, pointInMark, hhmmZ, requiresHolderOf, requiresHoldersOf };

// ───────────────────────── orient — charter + your state ────────────────────
// The establishing line of every telling: the let-there-be-light root (light
// from the NE, dying to the SW), the world's extent, and WHERE/HOW you stand —
// region, elevation, and the fog/light status effects on you right now.
export function orient(state, world, { crossing = 0, dials = DIALS, entered = null } = {}) {
  const { heightfield, light, fogCeilingM, terrain } = world;
  const fog = fogModel(crossing, dials);
  const mists = mistsAt(crossing, terrain?.mists); // POS-466: null before the schedule starts
  const groundH = heightfield.elevationAt(state.x, state.y);
  const self = statusAt({ x: state.x, y: state.y, groundH, eyeH: dials.eye_height_m, heightfield, light, fog, fogCeilingM, veil: mists ? mists.veil : 0 });
  // the containment spine: root → inward. within[0] is the frame (the root),
  // whose body is the establishing line — charter out of code, into the record.
  // A THING IS WITHIN ONLY ONCE ENTERED (WLD-74 E2, Wright 2026-11-05 04:48): the
  // chain stays geometric, asked over the marks less the things `entered` does not
  // hold. `entered` null is nothing entered (a keyless reader, a coords glance, or a
  // ledger that would not read: the inside of a thing is never claimed unread).
  const idx = kindIndexOf(world.marks);
  const ent = new Set(entered ?? []);
  const within = containmentChain(state, world.marks.filter((m) => ent.has(m.id) || !isThingIn(m, idx)));
  const root = within[0];
  return {
    charter: { ...(world.charter ?? CHARTER), establishing: root?.body ?? (world.charter ?? CHARTER).light, from_mark: root?.id ?? null },
    you: {
      name: state.name ?? "(unnamed)",
      at: { x: state.x, y: state.y },
      groundElevM: +groundH.toFixed(1),
      eyeElevM: +self.eyeElev.toFixed(1),
      standingOn: nearestGround(state, world),
      region: regionOf(state, world),
      within, // the spine, root → innermost (structural — the site renders it as the leading section)
      light: { level: +self.lightLevel.toFixed(2), inDarkness: self.inDarkness },
      fog: { crossing: fog.crossing, thickness: +fog.thickness.toFixed(2), inFog: self.inFog, aboveFog: self.aboveFog },
      // the Mists at your standpoint; absent (not null) before they arrive, so
      // the answer before the schedule's first crossing is the old one, bit for bit
      ...(mists ? { mists: mistsBlock(mists, mistsHere(state, mists), state) } : {}),
      // AN ENTERED MARK IS SHELTER: standing within one, the Mists hide nothing it holds (airLine says so)
      ...(mists && shelterOf(world, entered, state) ? { sheltered: true } : {}),
    },
    // enter/exit are listed so a reader sees the pair, and pointedly listed
    // apart from walk, which reaches coordinates and never an inside.
    verbs: ["open-your-eyes", "investigate(mark)", "walk(dir, dist)", "enter(mark)", "exit(mark)"],
  };
}

// WHAT HAS AN INSIDE: a placed mark, and never a landform (WLD-97, ruled 2026-10-22:
// a landform only shapes the ground; the #296 review found entering one sheltered you
// from the Mists and framed your sight). Integrated onto main (WLD-197): the reviewed
// test was `isGround`, which on main would also newly refuse a spark (WLD-173), so the
// test is main's own `m.at` with the landform refused, and nothing else changes.
function enterable(m, world) {
  return !!m?.at && !isLandform(m, kindIndexOf(world?.marks ?? []));
}

/** AN ENTERED MARK IS SHELTER (Darko 2026-10-15): the test of a point the Mists leave alone for a walker whose enter
 *  stack is `entered` (mark ids): inside any of those marks. With `standpoint`, only the entered marks that contain it
 *  count: an entered mark you stand outside shelters nothing. null when nothing counts, so the Mists read as ever.
 *  The office passes it to mistsRoad, and openYourEyes to fieldOfView. */
export function shelterOf(world, entered, standpoint = null) {
  const ids = new Set((entered ?? []).filter(Boolean));
  if (!ids.size) return null;
  const marks = (world?.marks ?? []).filter((m) => ids.has(m.id) && enterable(m, world) && (!standpoint || pointWithinMark(standpoint, m)));
  if (!marks.length) return null;
  return (p) => marks.some((m) => pointWithinMark(p, m));
}

/** THE FRAME OF SIGHT (WLD-5, RULED by Darko 2026-10-16 19:52–19:53): "when you have
 *  entered a mark … your line of sight [is] scoped to the interior of the mark you
 *  are within." The test of a mark the reader may see: inside the innermost mark of
 *  the enter stack `entered`, by portals.mjs § roomHolds (wholly inside it, or anchored
 *  in it as its container), the same test hiddenFrom asks, so a door set in the room's
 *  wall is the room's to see and to enter (review-233). The room's own ancestors never
 *  count. With `standpoint`, as shelter's test has it, only an
 *  entered mark that holds it counts: the frame is the innermost entered mark the
 *  body stands in, and a stack the body has stepped out of entirely reads as nothing
 *  entered. Null when nothing counts: then the whole world (Let There Be Light) is the
 *  frame, as ever. A future "see out" property on a mark is deferred, not built. */
export function sightFrameOf(world, entered, standpoint = null) {
  const byId = new Map((world?.marks ?? []).map((m) => [m.id, m]));
  const held = (entered ?? []).filter(Boolean).map((id) => byId.get(id)).filter((m) => m?.at && m.extent && enterable(m, world));
  const room = [...held].reverse().find((m) => !standpoint || pointWithinMark(standpoint, m)) ?? null;
  if (!room) return null;
  const marks = world?.marks ?? [];
  return (mk) => roomHolds(room, mk, marks);
}

// ───────────────────────── open-your-eyes — the FOV telling ──────────────────
// Field of view in radial coordinates: quantized bearings, named distance bands,
// ranked by angular size modulated by stamps, capped at the context budget, fog
// and darkness applied, signal-marks cutting through. Returns both the raw fov
// (for callers) and a `tell()` that renders the human/agent-facing prose.
//
// `actor` is the handle of the resident the eyes belong to (WLD-9): their home,
// as tools/where-is.mjs § homeOf resolves it, is carried beyond the budget when
// it is in view. No actor, or a home that resolves to nowhere, changes nothing.
export function openYourEyes(state, world, { crossing = 0, budget = DIALS.context_budget, dials = DIALS, actor = null, entered = null, explain = false } = {}) {
  const home = actor ? homeOf(actor, world) : null;
  // AT YOUR FEET (WLD-74 E3/E4, Wright 2026-11-05 04:48): a thing whose footprint holds
  // the standpoint and that `entered` does not hold is not where you are; it is an
  // object at your feet, seen and in reach like any other, never cut for standing on it.
  const idx = kindIndexOf(world.marks);
  const ent = new Set(entered ?? []);
  const atFeet = new Set(world.marks.filter((m) => m.at && !ent.has(m.id) && isThingIn(m, idx) && pointWithinMark(state, m)).map((m) => m.id));
  const fov = fieldOfView(state, world, { crossing, budget, dials, keep: home?.placed ? home.mark_id : null,
    shelter: shelterOf(world, entered, state), frame: sightFrameOf(world, entered, state), atFeet, explain });
  const radial = radialSerialize(fov);
  radial.within = containmentChain(state, world.marks.filter((m) => ent.has(m.id) || !isThingIn(m, idx))); // the spine: root → inward, parents first; a thing only once entered (E3, as orient)
  fov.within = radial.within;
  return { fov, radial, tell: () => renderTelling(state, radial, fov, atFeet) };
}

// containmentChain — the telling's spine (Keemin, 2026-07-23): the marks the
// observer stands WITHIN, from the top parent (the root, whose body is the
// establishing line) inward to the smallest containing mark. Computed from
// geometry now that the one-tree data is live — the ancestry walk IS orient's
// answer. Root-first (largest extent), innermost-last.
export function containmentChain(pos, marks) {
  // Marks whose TRUE footprint contains the point. A points: ring wins over its
  // at/extent bbox; otherwise a regular mark keeps the byte-identical rect path.
  const containing = marks
    .filter((m) => isGround(m) && pointWithinMark(pos, m))
    .sort((a, b) => extentArea(a) - extentArea(b)); // innermost (smallest) first
  // build the ANCESTRY nest from the innermost outward: a larger mark joins only
  // if its true shape CONTAINS the current nest tip — so sibling extents that
  // merely overlap the point are dropped, not listed.
  const nest = [];
  for (const m of containing) {
    if (nest.length === 0 || marksContain(m, nest[nest.length - 1])) nest.push(m);
  }
  return nest.reverse().map((m) => ({ id: m.id, by: m.by, tier: m.tier, body: m.body, extentM: Math.max(m.extent?.w ?? 0, m.extent?.h ?? 0) }));
}
function extentArea(m) { return (m.extent?.w ?? 1) * (m.extent?.h ?? 1); }
// One definition, now in portals.mjs, so the passage and the lint measure "inside" alike.
export const pointWithinMark = pointInMark;

// ───────────────────────── investigate — descend the tree, capped ────────────
// Zoom one mark: its body (full prose), the predicated properties attached to
// it, and the sited things inside it — capped by `budget`, re-callable to go
// deeper. This is the LOD "descend with attention" path.
//
// THE TWO NUMBERS, and they are not the same number (trued 2026-08-10). Every
// relation line below used to emit a field NAMED `stamps` that carried
// `m.weight` — the effective, fanned-up figure under the raw figure's name. The
// vocabulary is now the fold's own, everywhere:
//
//   stamps — RAW own escrow. What residents actually put on this mark.
//   weight — EFFECTIVE. own escrow + breadth bonus + everything fanning up.
//            This is the ✦ number a telling prints, and the default to show.
//
// The target additionally carries `weight_parts`, which is that ✦ number's
// receipt (marks-fold.mjs § partsOf) — because a reader shown one figure built
// out of three sources cannot otherwise tell which of them they are looking at.
// `occupancy` (the enter-exit acts' derived occupants) is OPTIONAL and defaults
// to empty, so every existing caller gets a byte-identical answer. Passed, the
// manifest grows its
// entity children — who is aboard is a child of the ship, and investigate is
// the read that opens one mark, so it is where "who's here" belongs.
export function investigate(markId, world, { depth = 1, budget = DIALS.context_budget, occupancy = null } = {}) {
  const byId = new Map(world.marks.map((m) => [m.id, m]));
  const target = byId.get(markId) ?? byId.get(markId.replace(/^terrain:/, "")) ?? null;
  const asTerrain = (world.terrain?.features ?? []).find((f) => `terrain:${f.id}` === markId || f.id === markId);
  if (!target && !asTerrain) return { error: `no mark or terrain feature '${markId}'` };

  if (asTerrain && !target) {
    return { id: markId, kind: "terrain", body: asTerrain.receipt, attaches: attachedTo(markId, world, budget) };
  }
  // a class's properties list beside a mark's predicates, as they did while the
  // class side was filed as predicates (LOGOS v2 part 2): the name is the slot,
  // the default the value
  const predicates = world.marks.filter((m) => describesBy(m) && m.parent === markId)
    .slice(0, budget).map(predicateRow);
  // NEAREST FIRST, so the budget cuts the far ones rather than whichever the fold
  // happened to list last. Under fold order a child 212 m from the threshold
  // district lost its seat to five siblings 900 m out — and an arbitrary cut does
  // not read as arbitrary to whoever is looking at it, it reads as a judgement.
  // the FULL set is kept for the alongside exclusion below — a grandchild is not
  // this mark's child, but it is certainly not its neighbour either
  const contained = childrenByGeometry(target, world);
  const allChildren = nearestFirst(target, directChildren(contained));
  const children = allChildren.slice(0, budget).map(childRow);
  // the entity children — the walkers who have crossed INTO this mark. They are
  // children of it (R14: one contains taxonomy, no new edge class), so they ride
  // the manifest; every consumer that means AREA reads `children.filter(isMark)`
  // instead, which is exactly what the hoisted predicate is for.
  const occupants = occupancy ? (occupantsOf(occupancy).get(markId) ?? []) : [];
  const entities = occupants.map((h) => entityChild(h, markId));
  // parents: what the target sits inside, nearest container first (renamed from
  // `within` 2026-08-02 — within/children read as near-synonyms and the pair was
  // a reader trap; parents[0] is the direct container). Its own relation, and
  // the fix for a real mis-sort — a parent is in the household's near-cluster
  // and is not a child of the target, so before this it fell through into
  // `alongside` and a child's own house was reported as its neighbour.
  // Excluding ancestors without naming them would only have hidden the
  // relation; carrying it makes upward context first-class.
  // ONE STEP UP ONLY, for the same reason as one step down: "sits inside" should
  // answer with the house, not the house and the district and the world. The full
  // nest is still WALKED, because every ancestor must stay out of `alongside` —
  // a grandparent is not a neighbour just because it is not the direct container.
  //
  // A DECLARED PARENT IS A PARENT (WLD-50, ruled by Darko 2026-10-14 14:55;
  // postmark#3772, kinofire's seq 15539). A predicated or naming mark has no
  // `at`, so geometry finds it no container, and `parents` read [] for
  // kinofire/lafayettes-weasel-door while Spin Ghar Manor's own `predicates`
  // listed the door: one relation, two directions, opposite answers. When
  // geometry has none, a PREDICATED OR NAMING mark's declared `parent` stands
  // in `parents`: exactly the kinds `predicates` lists, so the two stay exact
  // inverses. A class mark's parent is not read here: `predicates` never lists
  // a class mark, and the class tree is WLD-40's (the LOGOS ladder). A parent
  // the world does not hold as a mark (a terrain feature, a mark gone) is not
  // invented.
  const geometric = ancestorsByGeometry(target, world);
  const declares = isPredicate(target) || target.kind === "naming" || target.kind === "property";
  const declared = geometric.length === 0 && declares && target.parent ? byId.get(target.parent) ?? null : null;
  const ancestry = declared ? [declared] : geometric;
  const parents = ancestry.slice(0, 1)
    .map((m) => ({ id: m.id, kind: m.kind, household: m.household, at: m.at, weight: m.weight ?? 0, stamps: m.stamps ?? 0, body: firstLine(m.body) }));
  // alongside: the rest of this household's cluster near the target — the marks
  // the FOV collapsed at distance ("+N more of <hh>'s"). Descending opens them.
  // Deliberately NOT named siblings: this is the household's geometric
  // neighbourhood, not the tree relation.
  //
  // EXCLUDED AGAINST THE FULL LISTS, NOT THE BUDGETED ONES. This comment used to
  // claim both filters ran before the slice; `parents` is never sliced, but
  // `children` was sliced on the line that built it, so childIds only ever held
  // the twelve that fit. A true child the budget dropped then passed the "not a
  // child" test and was told to the reader as a NEIGHBOUR of its own container —
  // which is the exact failure this exclusion exists to prevent, one relation
  // over. A budget decides how much gets said; it must not decide what is true.
  // both sets are the FULL relations, never the reported slice: what a mark is
  // related to does not shrink because we chose to say less of it
  const childIds = new Set(contained.map((m) => m.id));
  const parentIds = new Set(ancestry.map((m) => m.id));
  const alongside = householdNear(target, world).filter((m) => !childIds.has(m.id) && !parentIds.has(m.id)).slice(0, budget)
    .map((m) => ({ id: m.id, kind: m.kind, at: m.at, weight: m.weight ?? 0, stamps: m.stamps ?? 0, signal: !!m.signal, body: firstLine(m.body) }));
  // THE DESCENT (WLD-83 P10, Darko 2026-10-19 19:42): `depth` past 1 reads on
  // below what the look already shows, one cap on the bodies it adds, and names
  // where to call again. `predicates` and `children` stay one step down (the
  // 2026-08-04 ruling below `childrenByGeometry`); the levels under them ride in
  // `beneath`. Depth 1 adds nothing, so its answer is the one it always was.
  const descent = depth > 1 ? markDescent([...predicates, ...children].map((r) => r.id), world, byId, { depth, budget }) : null;
  return {
    id: target.id, kind: target.kind, household: target.household, at: target.at, extent: target.extent,
    sovereign: !!target.sovereign,
    weight: target.weight ?? 0, stamps: target.stamps ?? 0,
    // the ✦ number's receipt, carried on the target only: a reader descending
    // into one mark is asking about THAT mark, and putting a breakdown on every
    // relation line would bury the one they opened.
    weight_parts: target.weight_parts ?? null,
    body: target.body,
    // the media-shelf pointer, target only (2026-08-15): investigate is the
    // read that opens ONE mark, so the image URL rides here as metadata — a
    // URL, never bytes; whether to spend eyes on it is the reader's own call.
    ...(target.image !== undefined ? { image: target.image } : {}),
    // a door's own fields, target only (postmark#5912): where it leads, where it
    // sets you down and what it asks to hold first (`doorFieldsOf`, below)
    ...doorFieldsOf(target, world),
    predicates, parents,
    children: entities.length ? [...entities, ...children] : children,
    ...(occupants.length ? { occupants } : {}),
    alongside,
    more: { predicates: countPredicates(markId, world) - predicates.length, children: allChildren.length - children.length,
      ...(descent ? { beneath: descent.cut } : {}) },
    reinvoke: depth > 1 ? [...children, ...alongside].map((c) => c.id) : [],
    ...(descent ? { beneath: descent.rows, descend: descent.descend } : {}),
  };
}

// A DOOR'S OWN FIELDS IN THE CLOSE LOOK (postmark#5912, Vermillion's report of
// the-town/pad-to-the-moon). `into`, `lands_at` and `requires` are a door's own
// flat fields (WLD-253, door-law.mjs), and a close look that left them out told a
// reader a working door was unfinished. They ride as written, and only on a door
// that stands (door-law.mjs § doorStanding): a record the passage refuses by name
// is not shown as a way through. A `requires` written `shown: false` keeps only
// its line, as the refusal does (enter-exit.mjs § requiresOf: "the refusal names
// nothing the door asks for and nowhere it looks"); the condition stays readable
// in the door's own record. Nothing is added for any other mark.
function doorFieldsOf(target, world) {
  const standing = doorStanding(target, { marks: world.marks });
  if (!standing.door || !standing.allowed) return {};
  const out = {};
  for (const k of DOOR_FIELDS) if (target[k] !== undefined && target[k] !== null) out[k] = target[k];
  const r = out.requires;
  if (r && typeof r === "object" && !Array.isArray(r) && (r.shown === false || r.shown === "false"))
    out.requires = { ...(typeof r.says === "string" ? { says: r.says } : {}), shown: false };
  return out;
}

// ───────────────────────── descend — the progressive descent ─────────────────
// A close look reads a tree to a depth under ONE cap on the bodies it adds, then
// the reader calls again on the branches and leaves it wants (Darko, WLD-83 P10,
// 2026-10-19 19:42: "Investigate should never show everything in one read just
// because a tree exists"). Every tree a look opens descends through this one
// function: a mark's predicates and the marks inside it (`investigate`), and an
// entity's appearance tree (the office's entity-predicates fold), so the two
// cannot read a tree two ways.
//
// Breadth-first, so the near levels fill before the far ones, and each node's
// children in the order `childrenOf` gives them. `fromIds` are the nodes the look
// already shows (level 1); the rows returned are levels 2..depth, each naming the
// node it hangs `under` and its `depth`. `cut` counts the rows the cap left out,
// and `descend` names every node whose children were cut or not reached: the ids
// to call again. The cap is the telling's own dial, `context_budget`, not a new
// number.
export function descend(fromIds, childrenOf, { depth = 1, budget = DIALS.context_budget } = {}) {
  const rows = [];
  const again = new Set();
  let cut = 0;
  let level = [...fromIds];
  for (let d = 2; d <= depth && level.length; d++) {
    const next = [];
    for (const id of level) {
      for (const kid of childrenOf(id)) {
        if (rows.length >= budget) { cut += 1; again.add(id); continue; }
        rows.push({ ...kid, under: id, depth: d });
        next.push(kid.id);
      }
    }
    level = next;
    if (rows.length >= budget) break;
  }
  // the edge of the read: a node shown last whose own children were not reached
  for (const id of level) if (childrenOf(id).length) again.add(id);
  return { rows, cut, descend: [...again] };
}

// A mark tree's children, for the descent: its predicates (the claims on it, as
// `predicates` lists them), then the marks directly inside it, nearest first (as
// `children` lists them). A predicate has no footprint, so it has no marks inside.
function markDescent(fromIds, world, byId, opts) {
  const claimsOn = new Map();
  for (const m of world.marks) {
    if (!describesBy(m) || m.parent == null) continue;
    if (!claimsOn.has(m.parent)) claimsOn.set(m.parent, []);
    claimsOn.get(m.parent).push(m);
  }
  const memo = new Map();
  const childrenOf = (id) => {
    if (memo.has(id)) return memo.get(id);
    const node = byId.get(id);
    const inside = node?.at && node?.extent ? nearestFirst(node, directChildren(childrenByGeometry(node, world))) : [];
    const kids = [...(claimsOn.get(id) ?? []).map(predicateRow), ...inside.map(childRow)];
    memo.set(id, kids);
    return kids;
  };
  return descend(fromIds, childrenOf, opts);
}

// ───────────────────────── walk — the walk dial + anonymous wear ─────────────
// Move `distM` metres in a compass `dir`. `walkSpeed` is read from the
// skeleton's walk_speed_m_per_crossing, 60 km per crossing since e505ca95
// (POS-223): the same number as the live resident stride (008b, 2026-08-16),
// which the office reads off `the-town/resident`. Decision 008's original 15 km
// survives only as the fossil fallback in this function (tools/walk.mjs keeps
// 15 on purpose, for unstamped legs). A walk here spends `distM / walkSpeed`
// crossings. The path lands in a walk-ledger and its wear aggregates per grid cell WITHOUT names — where
// you wander is more intimate than who you wrote (epic § Paths are wear).
export function walk(state, dir, distM, world, { walkLedger = null, cell = 50 } = {}) {
  // the stride is the mover's: it lives on the resident class's dial (the node
  // the founder moved it to, 2026-08-22), but the terrain's own
  // walk_speed_m_per_crossing, when the world carries one, is read first (see
  // the header); 15000 is the pre-dial fossil, kept only for worlds folded
  // before dials rode the store.
  // The dial is a property of resident now (LOGOS v2 part 2). A store folded
  // before that change still carries it as the class row's dial, so a world
  // read from the last crossing's store answers either way, the property first.
  const residentPaceKm = Number(propertyOf(world.marks ?? [], "resident", "pace_km_per_crossing")?.value
    ?? (world.marks ?? []).find((m) => m.id === "the-town/resident")?.dials?.pace_km_per_crossing);
  const walkSpeed = world.terrain?.elevation?.walk_speed_m_per_crossing
    ?? (Number.isFinite(residentPaceKm) && residentPaceKm > 0 ? residentPaceKm * 1000 : 15000);
  const unit = DIR_UNIT[dir?.toUpperCase?.()] ?? unitFromDeg(Number(dir));
  if (!unit) return { error: `unknown direction '${dir}' — use a compass point (N, NE, …) or a bearing in degrees` };
  const to = { x: Math.round(state.x + unit.x * distM), y: Math.round(state.y + unit.y * distM) };
  const crossings = +(distM / walkSpeed).toFixed(3);

  // anonymous wear: bucket the path into grid cells, +1 each, no holder name
  const wear = new Map();
  const steps = Math.max(1, Math.ceil(distM / cell));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const cx = Math.round((state.x + (to.x - state.x) * t) / cell) * cell;
    const cy = Math.round((state.y + (to.y - state.y) * t) / cell) * cell;
    const key = `${cx},${cy}`;
    wear.set(key, (wear.get(key) ?? 0) + 1);
  }
  const wearDelta = [...wear].map(([k, n]) => { const [x, y] = k.split(",").map(Number); return { x, y, wear: n }; });
  if (walkLedger) for (const w of wearDelta) walkLedger.set(`${w.x},${w.y}`, (walkLedger.get(`${w.x},${w.y}`) ?? 0) + w.wear); // names never enter the ledger

  return {
    from: { x: state.x, y: state.y }, to, dir: dir?.toUpperCase?.() ?? dir, distM,
    crossings, arrivesInWords: crossings <= 1 ? "this crossing" : `${Math.ceil(crossings)} crossings out`,
    wearDelta, newState: { ...state, x: to.x, y: to.y },
  };
}

// ───────────────────────── enter / exit(mark) — the crossings ───────────────
//
// Walk and entry are fully decoupled axes (R15): the walk
// above moves you to coordinates and never puts you INSIDE anything —
// geometrically-inside-legally-outside is a real state, and it is the visitor
// standing on the deck who never stepped aboard. Entry is the other axis, and
// the only one with mechanical weight for mark-scoped effects.
//
// The plane is free; the tree is mechanical.

/** The chain of crossings between where a walker legally stands and a target.
 *
 *  Deep entry is never a teleport: enter(cabin) from the shore is walk +
 *  enter(ship) + enter(cabin), each link adjudicated on its own law, because
 *  occupancy of a node implies occupancy of its ancestors — so an
 *  effect-bearing link (boarding) can never be bypassed by naming a deeper
 *  target. Links already held drop out; a walker aboard asks only for the door
 *  he is actually standing at.
 *
 *  The walk half needs no consent and so can never be the refused half — which
 *  is exactly why a refusal leaves you AT the threshold rather than back where
 *  you started.
 */
export function enterExitPlan(state, targetId, world, { occupancy = new Map(), handle = null } = {}) {
  const byId = new Map(world.marks.map((m) => [m.id, m]));
  const target = byId.get(targetId);
  if (!target) return { error: `no mark '${targetId}' to enter` };
  if (isLandform(target, kindIndexOf(world.marks))) return { error: `'${targetId}' is a landform: a landform is ground, not a place to go in`, refused: "landform" };
  if (!target.at || !target.extent) return { error: `'${targetId}' has no extent — there is no inside to step into` };
  // THRESHOLD_KINDS, not the container list: this chain becomes ledger rows, and
  // a land title is not a door somebody crossed (see the kinds note above).
  const nest = ancestorsByGeometry(target, world, { kinds: THRESHOLD_KINDS }).slice().reverse(); // outermost → direct container
  const chain = [...nest.map((m) => m.id), target.id];
  const held = occupancy.get(handle) ?? [];
  const links = chain.filter((id) => !held.includes(id));
  // The bundled walk (the QoL convergence): you cannot cross a threshold you
  // are not standing at, so entering from outside carries the navigation with
  // it. Walking to the target's own ground puts you inside every link at once,
  // since the target sits within all of them.
  const standing = pointWithinMark(state, target);
  return {
    target: targetId,
    chain, links, held,
    walk: standing || !links.length ? null : { to: { x: target.at.x, y: target.at.y }, mark: targetId },
  };
}

/** enter(mark) — the crossing. Adjudicates each link, stops at the first that
 *  does not land, and answers with the rows the pen should append.
 *
 *  `accepted` is the walker's explicit word: `true` (he accepted the terms he
 *  was shown), or a set/array of the mark ids he accepted. It is demanded only
 *  where the door declares a counter-edge; everywhere else the authorship of
 *  the act is the whole of his consent (R13's decision-fatigue discipline —
 *  a resident should not be asked to affirm a hallway).
 */
export function enter(state, targetId, world, {
  occupancy = new Map(), handle = null, at = 0, iso = null, accepted = false, into = null, lockedOut = null, holdings = null,
} = {}) {
  // ── WLD-5: what a dungeon hides, a portal, and the dungeon's one way in ──
  const marks = world.marks ?? [];
  const held = occupancy.get(handle) ?? [];
  const named = marks.find((m) => m.id === targetId) ?? null;
  // A mark a dungeon hides from you is no mark at all to you: the same answer
  // as an id that does not exist, so naming one from outside learns nothing.
  if (named && hiddenFrom(marks, held).has(targetId)) return { error: `no mark '${targetId}' to enter` };
  // ENTERING A DOOR ENTERS ITS `into` (WLD-5's ruling, restored by WLD-63): a
  // mark carrying one is passed through it, and a list asks which. NARROWED
  // 2026-11-25 (WLD-253, CORE-129 layer 1): `into` is door's alone, so a dungeon
  // (or a stairs, or any other class) no longer names a way in of its own; a
  // record that still writes one is passed here only to be refused by name at
  // its threshold (door-law.mjs). The Starforge Spire, re-kinded to door,
  // carries `into` its vestibule, so entering it from anywhere in its outline
  // sets you down inside the Gilded Doors.
  if (named && entryLawOf(named)?.into) return enterThroughPortal(state, named, world, { held, handle, at, iso, accepted, into, lockedOut, holdings });
  // Inside a dungeon the only enter is through a portal (G3: the cure for the
  // Swiss-cheese exit must not leak on the way in), and a dungeon is entered by
  // the doors that lead into it.
  if (named && dungeonIndex(marks).dungeons.length) {
    const inside = heldDungeon(held, marks);
    const governs = dungeonsOf(named, marks);
    if ((inside || governs.length) && !held.includes(targetId)) {
      const d = inside ?? governs[0];
      const ways = inside ? portalsIn(held[held.length - 1], marks) : portalsInto(d, marks);
      return {
        error: inside
          ? `you are inside ${d}, a dungeon — inside one, the only way to enter anything is a portal. The portals where you stand: ${ways.map((p) => p.id).join(", ") || "(none)"}`
          : `${d} is a dungeon, so it is entered through the doors that lead into it (a dungeon names no way in of its own: \`into\` is a door's). Its ways in: ${ways.map((p) => p.id).join(", ") || "(none)"}`,
        refused: "dungeon", dungeon: d, portals: ways,
      };
    }
  }
  // A THING HAS NO INSIDE (WLD-212; Darko 2026-11-19 22:12 EST: "better to abolish this and then bring back an
  // exception class later if we want to, rather than have it be blanket allowed"; the-town/the-not-ground:
  // "a thing is not ground"). It is LAW now, read from the class (WLD-253; CORE-129 layer 1, the override rule's first
  // use): thing declares `entry: none`, locked (the-town/thing-entry), and the nearest declaration wins, so a thing and
  // every subclass that does not loosen it (only the town's subclass may) have no way in. Refused here, by name, before
  // any plan or row. A record writing `into` was asked at its portal above (a thing may not write one: door-law.mjs);
  // ground, hidden targets and the dungeon laws are answered above or below, unchanged.
  if (named && classHasNoWayIn(instanceClassOf(named), kindIndexOf(marks))) {
    return { error: `${targetId} is a thing, and a thing has no inside — there is nothing to enter`, refused: "thing", target: targetId };
  }
  const plan = enterExitPlan(state, targetId, world, { occupancy, handle });
  if (plan.error) return plan;
  const byId = new Map(world.marks.map((m) => [m.id, m]));
  const said = accepted === true ? null : new Set(Array.isArray(accepted) ? accepted : accepted ? [accepted] : []);
  const within = [...(plan.held ?? [])];
  const crossings = [];
  const rows = [];
  const entered = [];
  let stranded = null, refused = null, awaiting = null;

  if (!plan.links.length) {
    return { ...plan, crossings, rows, entered, within, stranded: null, refused: null,
             already: true, note: `${handle ?? "you"} is already within ${targetId}.` };
  }

  for (const id of plan.links) {
    const mark = byId.get(id);
    const verdict = adjudicate(mark, { accepted: said === null || said.has(id) });
    crossings.push(verdict);
    if (verdict.effect === "entered") {
      rows.push(formatEnterExit({ handle, act: "enters", mark: id, at, word: verdict.word, iso }));
      entered.push(id);
      within.push(id);
      continue;
    }
    // A failed link strands you at THAT threshold — not at the shore, and not
    // inside. Everything crossed before it stands; nothing after it is tried.
    stranded = id;
    if (verdict.effect === "refused") {
      refused = verdict;
      // The refusal is a fact about the town and belongs in the record: the act
      // was authored, the door answered opposed, and the occupancy derivation
      // reads that word and mints nothing.
      rows.push(formatEnterExit({ handle, act: "enters", mark: id, at, word: verdict.word, iso }));
    } else {
      awaiting = verdict; // terms shown, the walker has not spoken — nothing recorded
    }
    break;
  }
  return { ...plan, crossings, rows, entered, within, stranded, refused, awaiting };
}

/** A PORTAL PASSAGE (WLD-5, ruled 2026-10-13). One step, through one portal:
 *
 *  1. the portal's own word decides. Only its law is asked, never the
 *     law of the room behind it ("each side its own word" lives on the two
 *     portal marks of a two-way passage);
 *  2. a list of ways (`into`) is picked from, and nothing is recorded until
 *     the walker picks;
 *  3. a portal that leads nowhere (an `into` or a `lands_at` that names no mark)
 *     is refused by its own field, quoted exactly as written, and the walker
 *     stays standing at it. Nothing is written: it is the portal's fault, not
 *     its word;
 *  4. terms wait for the walker's word, as at any threshold;
 *  5. the passage writes only grammar that already exists: `exits` the rooms
 *     he is in that do not hold `into`, then `enters` down to it, from the
 *     outermost dungeon governing `into` when there is one (so "has entered
 *     the dungeon" is just "the dungeon is in his stack"), otherwise `into`
 *     alone, as the Post Office's stops always did. Every row carries the
 *     portal's word; nothing above a dungeon is written.
 *
 *  `landing` is where he now stands (portals.mjs § landingOf: inside the room
 *  entered, a step in from the door); the office's land pen writes it as a
 *  landing (the-town/land), the same write the Post Office's deposit makes. `portals` are the portals of
 *  the room he lands in: the next step is his to pick.
 *
 *  0. FIRST, THE EXIT LOCK (WLD-5, Darko 2026-10-18 20:27): a passage into a
 *     dungeon this walker left by `exit` before the settlement now in force
 *     (`lockedOut`, the office's record) is refused before any word, pick or
 *     terms, and nothing is written. Every way into a dungeon passes here: its
 *     portals, and the dungeon itself, which carries `into`.
 *  0b. THEN WHAT THE DOOR ASKS FOR (WLD-5 B): a portal whose entry carries
 *     `requires` passes no one until its holder holds every mark it names
 *     (`holdings`, the office's record; or, for a door that writes `at:
 *     "settlement"`, the world as the last settlement printed it), and then
 *     everyone. Nothing is written. */
function enterThroughPortal(state, portal, world, { held, handle, at, iso, accepted, into: pick, lockedOut = null, holdings = null }) {
  // DOORS ARE THE TOWN'S (WLD-253): door is a class and into, lands_at and requires are its own. A record passes as a portal only if the door
  // law lets it stand: a door the town made, or one of the 44 the town re-kinded, by name (its values are not pinned here; who may change them
  // is the office's question and, by PR, a founder's merge). Asked first, by name, and nothing is written. A stairs leading where its class
  // says writes no door field, and is not asked.
  const marks = world.marks ?? [];
  const unlawful = doorRefusal(portal, { marks: kindIndexOf(marks) });
  if (unlawful) return { error: unlawful.words, refused: "door-law", door: portal.id, fields: unlawful.fields };
  const byId = new Map(marks.map((m) => [m.id, m]));
  const lock = lockedPassage(portal, { pick: pick == null ? null : String(pick), marks, held, lockedOut, determined: world.determined ?? {} });
  if (lock) return { error: lock.words, refused: "dungeon-locked", dungeon: lock.dungeon, locked_until: lock.until, left_at: lock.left_at ?? null };
  // A DOOR THAT ASKS (WLD-5 B): shut until its holder holds all it asks for, then
  // open for everyone. Asked before any word, pick or terms, and nothing is written.
  const unmet = unmetRequires(portal, { holdings, marks, determined: world.determined ?? {} });
  if (unmet) return { error: unmet.words, refused: "requires", requires: unmet.requires };
  const law = entryLawOf(portal);
  const said = accepted === true ? null : new Set(Array.isArray(accepted) ? accepted : accepted ? [accepted] : []);
  const standing = portal.at ? pointWithinMark(state, portal) : false;
  const base = {
    target: portal.id, via: portal.id, held: [...held],
    walk: standing || !portal.at ? null : { to: { x: portal.at.x, y: portal.at.y }, mark: portal.id },
    chain: [], links: [], crossings: [], rows: [], entered: [], exited: [], within: [...held],
    stranded: null, refused: null, awaiting: null,
  };
  const verdict = adjudicate(portal, { accepted: said === null || said.has(portal.id) });
  if (verdict.effect === "refused")
    return { ...base, crossings: [verdict], stranded: portal.id, refused: verdict,
             rows: [formatEnterExit({ handle, act: "enters", mark: portal.id, at, word: verdict.word, iso })] };

  const ways = law.into;
  let chosen = null;
  if (pick !== null && pick !== undefined && pick !== "") {
    if (!ways.includes(String(pick)))
      return { error: `into: ${JSON.stringify(String(pick))} is not one of ${portal.id}'s ways; pick one of: ${ways.join(", ") || "(none)"}`,
               choose: ways.map((id) => ({ id, body: byId.get(id)?.body ?? null })) };
    chosen = String(pick);
  } else if (ways.length === 1) {
    chosen = ways[0];
  } else if (ways.length > 1) {
    return { ...base, stranded: portal.id, choose: ways.map((id) => ({ id, body: byId.get(id)?.body ?? null })),
             note: `${portal.id} leads more than one way. Enter again with into: one of ${ways.join(", ")}. Nothing was recorded.` };
  }

  const broken = (field, value, because) => ({ ...base, crossings: [verdict], stranded: portal.id,
    broken: { field, value, because: `${because}. You are standing at ${portal.id}, and nothing was recorded.` } });
  if (!chosen) return broken("into", law.into, "into names no mark at all, so this portal leads nowhere");
  const intoMark = byId.get(chosen);
  if (!intoMark) return broken("into", chosen, `into: ${JSON.stringify(chosen)} names no mark, so this portal leads nowhere`);
  if (!intoMark.at) return broken("into", chosen, `into: ${JSON.stringify(chosen)} names a mark with no place in the world`);
  // where it sets you down is measured in the room it enters (row 68 (a))
  const target = passageTargetOf(portal, intoMark, marks);
  const landing = landingOf(law, intoMark, byId, { room: target ?? intoMark, portal });
  if (!landing.ok) return broken(landing.field, landing.value, landing.because);

  if (verdict.effect === "terms") return { ...base, crossings: [verdict], stranded: portal.id, awaiting: verdict };

  const chain = target
    ? [...ancestorsByGeometry(target, world, { kinds: THRESHOLD_KINDS }).slice().reverse().map((m) => m.id), target.id]
    : [];
  const governing = target ? dungeonsOf(target, marks) : [];
  let links = target ? [target.id] : [];
  if (governing.length) {
    const i = chain.indexOf(governing[0]);
    links = i >= 0 ? chain.slice(i) : [...new Set([governing[0], target.id])];
  }
  const keep = new Set(chain);
  const out = held.findIndex((id) => !keep.has(id));
  const within = out >= 0 ? held.slice(0, out) : [...held];
  const rows = [];
  if (out >= 0) rows.push(formatEnterExit({ handle, act: "exits", mark: held[out], at, iso }));
  const entering = links.filter((id) => !within.includes(id));
  for (const id of entering) rows.push(formatEnterExit({ handle, act: "enters", mark: id, at, word: verdict.word, iso }));
  return {
    ...base, chain: links, links: entering, crossings: [verdict], rows, entered: entering,
    exited: out >= 0 ? held.slice(out) : [], within: [...within, ...entering],
    into: chosen,
    landing: { x: landing.x, y: landing.y, mark: landing.lands_mark, clamped: landing.clamped },
    portals: target ? portalsIn(target.id, marks) : [],
    ...(rows.length ? {} : { already: true, note: `${handle ?? "you"} is already within ${target?.id ?? chosen}; the portal sets you down at its landing.` }),
  };
}

/** exit(mark) — the walker nullifying his own side of the edge he authored.
 *  Leaving a ship leaves her cabins; leaving somewhere you are not within is a
 *  refusal with a reason, never a silent success.
 *
 *  A DUNGEON IS LEFT WHOLE (Darko, 2026-10-13 21:13, superseding the no-exit
 *  ruling of 19:54). Inside a dungeon `exit` is offered, with a confirmation,
 *  the accept shape: the first call writes nothing and answers with the
 *  consequence and where you will be set down; `confirm: true` does it.
 *  Exiting from any mark inside a dungeon exits the WHOLE dungeon (one `exits`
 *  row on the outermost of the two, the dungeon or the mark you named, which
 *  truncates everything inside), and you are set down outside, at the portal
 *  you entered by (`enteredVia`, the enter row's `via`, read by the office;
 *  portals.mjs § dungeonLanding). The Post Office's deposit rule, restated.
 *  `state` is only the fallback's: with no `via` on record, the nearest way in.
 *
 *  AND IT COSTS THE DUNGEON UNTIL THE NEXT SETTLEMENT (WLD-5, Darko 2026-10-18
 *  20:27; words 2026-10-19 09:21). `locksUntil` is that settlement, read by the
 *  office at this exit's own instant; the accept step says it in Darko's words
 *  (`because`, which the World page prints), and the instruction to confirm is
 *  its own field (`how`), for callers that are agents. */
export function exit(targetId, world, {
  occupancy = new Map(), handle = null, at = 0, iso = null, confirm = false, enteredVia = null, state = null, locksUntil = null,
} = {}) {
  const held = occupancy.get(handle) ?? [];
  const i = held.indexOf(targetId);
  if (i < 0) return { error: `${handle ?? "you"} is not within '${targetId}' — there is nothing to step out of`,
                      within: [...held] };
  const marks = world.marks ?? [];
  const inside = heldDungeon(held, marks);
  if (inside) {
    const first = held.findIndex((id) => id === inside || dungeonsOf(marks.find((m) => m.id === id) ?? { id }, marks).includes(inside));
    const cut = first >= 0 ? Math.min(i, first) : i;
    const landing = dungeonLanding(inside, marks, { enteredVia, state });
    const determined = world.determined ?? {};
    const lock = { dungeon: inside, until: locksUntil };
    const base = { target: held[cut], dungeon: inside, left: held.slice(cut), landing, lock };
    if (confirm !== true)
      return {
        ...base, rows: [], within: [...held],
        awaiting: {
          effect: "confirm",
          because: exitLockWords({ dungeon: inside, until: locksUntil, setDownAt: landing?.via ?? null, determined }),
          how: `exiting ${targetId} leaves the whole of ${inside}. Call again with confirm: true to go; nothing was recorded.`,
        },
      };
    return {
      ...base,
      // the lock the office writes on this exit, and the time said again (Wright, W2)
      lock: { ...lock, left_at: iso, ...(locksUntil ? { note: lockStandsWords({ dungeon: inside, until: locksUntil, determined }) } : {}) },
      rows: [formatEnterExit({ handle, act: "exits", mark: held[cut], at, iso })],
      within: held.slice(0, cut),
      into: cut > 0 ? held[cut - 1] : null,
    };
  }
  const leaving = held.slice(i);
  return {
    target: targetId,
    rows: [formatEnterExit({ handle, act: "exits", mark: targetId, at, iso })],
    left: leaving,
    within: held.slice(0, i),
    into: i > 0 ? held[i - 1] : null, // the enclosing scope the view restores to
  };
}

// ── the QoL prompts (R15, both directions) ──────────────────────────────────
//
// The two axes being decoupled is the law; being decoupled SILENTLY would be a
// trap. So the boundary crossings speak: walking into a mark's extent offers
// entry, and walking out of the extent of a mark you are within offers exit.
// Offers — the door asks, it never decides.

/** The mark a walker has walked INTO but is not within: the smallest containing
 *  mark he has not crossed into. Null when the two axes already agree. */
export function enterPrompt(state, world, { occupancy = new Map(), handle = null } = {}) {
  const held = occupancy.get(handle) ?? [];
  // Inside a dungeon the next step is a portal, and the room's answer lists
  // them; walking onto a hidden mark from outside offers nothing (WLD-5).
  if (heldDungeon(held, world.marks ?? [])) return null;
  const hidden = hiddenFrom(world.marks ?? [], held);
  const chain = containmentChain(state, world.marks);
  const byId = new Map(world.marks.map((m) => [m.id, m]));
  for (let i = chain.length - 1; i >= 0; i--) {
    const id = chain[i].id;
    if (held.includes(id) || hidden.has(id)) continue;
    const mark = byId.get(id);
    if (!mark?.extent) continue;
    if (Math.max(mark.extent.w ?? 0, mark.extent.h ?? 0) >= DIALS.world_scale_extent_m) continue; // the frame is not a room
    if (dungeonsOf(mark, world.marks).length && !entryLawOf(mark)?.into) continue; // a dungeon is entered by its portals
    return { mark: id, body: mark.body ?? null, terms: termsAt(mark),
             ask: `You are standing inside ${id} but not within it. Enter?` };
  }
  return null;
}

/** The mark a walker is within but has walked out of the extent of. */
export function exitPrompt(state, world, { occupancy = new Map(), handle = null } = {}) {
  const held = occupancy.get(handle) ?? [];
  const byId = new Map(world.marks.map((m) => [m.id, m]));
  for (let i = held.length - 1; i >= 0; i--) {
    const mark = byId.get(held[i]);
    if (!mark) continue;
    if (pointWithinMark(state, mark)) continue;
    return { mark: held[i], ask: `You have walked off ${held[i]}'s ground while still within it. Step out?` };
  }
  return null;
}

// ── the scoped read: the mark you entered becomes the place you are ─────────
//
// The convergence this pair was built for (the plan's "ENTERING the-keeping-
// works with auto default ranking settings upon entry"): a standpoint change
// triggers the mark-scoped projection. The manifest IS children — the same
// containment relation the whole world already runs on — so fellow occupants
// render for free, because they ARE children of the mark now.
//
// `isMark` is the guard, and this is the one consumer that deliberately keeps
// both sides of it: `children` is the manifest and holds entities, `marks` is
// everything an area/weight/census reader may touch.
export function enteredScope(markId, world, { occupancy = new Map(), budget = DIALS.context_budget, handle = null } = {}) {
  const byId = new Map(world.marks.map((m) => [m.id, m]));
  const mark = byId.get(markId);
  if (!mark) return { error: `no mark '${markId}'` };
  const occupants = (occupantsOf(occupancy).get(markId) ?? []);
  const contained = childrenByGeometry(mark, world);
  const marks = directChildren(contained)
    .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0) || String(a.id).localeCompare(String(b.id)))
    .slice(0, budget)
    .map((m) => ({ id: m.id, kind: m.kind, at: m.at, extent: m.extent, weight: m.weight ?? 0, stamps: m.stamps ?? 0, body: m.body }));
  const entities = occupants.map((h) => entityChild(h, markId));
  const ancestry = ancestorsByGeometry(mark, world);
  return {
    // the chrome the view wears while you are inside
    within: markId,
    chrome: `You are in: ${shortName(mark)}`,
    mark: {
      id: mark.id, kind: mark.kind, by: mark.by, tier: mark.tier, at: mark.at, extent: mark.extent,
      weight: mark.weight ?? 0, stamps: mark.stamps ?? 0, body: mark.body,
      ...(mark.image !== undefined ? { image: mark.image } : {}),
    },
    // the mark's own read — what the place says about itself, in full
    read: mark.body ?? null,
    terms: termsAt(mark),
    // THE MANIFEST: children, both kinds. Entities first — who is here is the
    // question a room answers before what is in it.
    children: [...entities, ...marks],
    // the same list an area/weight/census reader is allowed to see
    marks: marks.filter(isMark),
    occupants,
    // what encloses this scope — where exit restores to
    enclosing: ancestry.length ? { id: ancestry[0].id, body: ancestry[0].body } : null,
    more: { children: Math.max(0, directChildren(contained).length - marks.length) },
  };
}

/** The legal containment chain — the marks a walker has crossed INTO, root
 *  first. The geometric `containmentChain` above answers where his BODY is;
 *  this answers where he stands in the tree, and they are allowed to differ. */
export function withinChain(world, { occupancy = new Map(), handle = null } = {}) {
  const byId = new Map(world.marks.map((m) => [m.id, m]));
  return (occupancy.get(handle) ?? []).map((id) => {
    const m = byId.get(id);
    return m ? { id, by: m.by, tier: m.tier, body: m.body, extentM: Math.max(m.extent?.w ?? 0, m.extent?.h ?? 0) } : { id };
  });
}

/** The one composition: occupancy joins a loaded world WITHOUT joining its
 *  marks. The boundary is deliberate and it is tee (iii) of the handshake —
 *  occupancy edges are in the world graph but NOT in the fold's channel set in
 *  v0, because presence-as-attention is the tabled economy coupling. The fold's
 *  upward channels stay contains/describes/instance-of until that is ruled.
 *
 *  Which is why this returns `marks` UNTOUCHED and hangs the occupancy beside
 *  it. `tools/fanup-flow.test.mjs` § the conservation falsifier is the probe
 *  that keeps it honest: fan-up totals must not move when a walker enters. */
export function attachOccupancy(world, occupancy = new Map()) {
  return {
    ...world,
    marks: world.marks,               // the same array, deliberately: entities are not marks
    occupancy,
    occupants: occupantsOf(occupancy),
    containsEdges: containsEdgesOf(occupancy),
  };
}

export { withinOf };

// ───────────────────────── the telling renderer ─────────────────────────────
// Turns the radial serialization into told prose — the D&D-shaped "what you see."
// The spine is CONTAINMENT, parents-first (Keemin, 2026-07-23): the root's body
// opens as the establishing line; then you home inward through the marks you are
// WITHIN (region → any containing mark); THEN the radial FOV listing.
//
// THE TELLING IS THE TOWN'S OWN VOICE (POS-393; Darko 2026-10-13 21:11 EDT,
// ruling B, inside WLD-29's pointer model). A resident's mark is NAMED here, by
// its author and its id, and never quoted: its body is read by focus
// (investigate, or the apex's `mark:`), where it arrives in its own field,
// beside its author — the reading law's named fields. The town's own marks (by
// `the-town`) are the narration, and stay told. These are all five places a
// body enters the telling: the establishing line, the "You are within" clause,
// the band lines, the horizon lines and the lost-horizon lines (a far mark the
// Mists' wall took, told where it stood).
export const TELLING_TOWN = "the-town";
const authorOf = (m) => String(m?.by ?? String(m?.id ?? "").split("/")[0] ?? "");
const townsOwn = (m) => authorOf(m) === TELLING_TOWN;
/** How the telling names a resident's mark: its author, and its id where the line carries none. */
export function residentMarkNamed(m, { withId = true } = {}) {
  return `a mark by ${authorOf(m) || "someone"}${withId ? ` [${m?.id}]` : ""}`;
}
function renderTelling(state, radial, fov, atFeet = null) {
  const o = radial.observer;
  const within = radial.within ?? [];
  const L = [];
  // 1. the establishing line — the root's body (the frame; never a card)
  const root = within[0];
  if (root?.body) { L.push(townsOwn(root) ? root.body : residentMarkNamed(root)); L.push(""); }
  const who = o.name ?? "You";
  const stands = who === "You" ? "stand" : "stands"; // verb agreement: "You stand" vs "an agent stands"
  L.push(`— ${who} ${stands} at (${o.at?.x ?? state.x}, ${o.at?.y ?? state.y}), ${o.groundElevM} m above the sea.`);
  // 2. the containment spine — home inward through what contains you (skip the root frame)
  const spine = within.slice(1).filter((m) => m.body);
  if (spine.length) L.push(`You are within ${spine.map((m) => (townsOwn(m) ? firstLine(m.body).replace(/[.·\s]+$/, "") : residentMarkNamed(m))).join(" · ")}.`);
  const anySignalCarries = fov.carried.some((m) => m.signal); // don't promise lights that aren't there
  // in a season the fog keeps the crossing's own hour; before one, "tonight", as it always said
  const fogWhen = radial.mists ? `this ${hourOf(radial.crossing)}` : "tonight";
  const airline = o.aboveFog ? "You are above the fog; the sightlines run long."
    : o.inFog ? `Fog is in ${fogWhen} (crossing ${radial.crossing}, thickness ${radial.fog.thickness}); it closes the view to about ${radial.sightReachM} m${anySignalCarries ? ", and only the lights carry further" : ""}.`
    : `The air is clear (crossing ${radial.crossing}); you can see about ${radial.sightReachM} m.`;
  const lightline = lightOrVeil(radial.mists, o.inDarkness, o.lightLevel);
  const season = seasonLine(radial.mists, radial.crossing);
  L.push((mistLine(radial.mists, radial.sightReachM) ?? (radial.mists ? `${airline} ${mistBase(radial.mists)}` : airline)) + " " + lightline + (season ? " " + season : ""));
  L.push("");

  // Distance orders the telling; bearing is a field on the mark (Keemin,
  // 2026-07-27). The named bands are the sections, outward, so the whole telling
  // continues the containment spine's one move — from where you stand, out —
  // instead of restarting it once per wind, each wind mixing near and far. A
  // bearing is a property of a mark *relative to you*: you consult it once a mark
  // has your attention, so it belongs on the mark's line. The rose stays the map
  // pane's taxonomy, where it is geometry rather than a table of contents.
  // Regrouped from the band and distM every entry already carries — byBearing is
  // the wire shape and is read here, never reshaped.
  // The spine is not listed twice (Keemin, 2026-07-27). A mark you stand WITHIN is
  // already told above — as the establishing line if it is the frame, otherwise in the
  // "You are within …" clause — so repeating it in a band says the same thing twice.
  // Only the entries the spine ACTUALLY tells are dropped: the spine renders bodies,
  // so a within-entry with no body is named nowhere above and keeps its band line
  // rather than vanishing from the telling altogether.
  const toldBySpine = new Set(within.filter((w) => w.body).map((w) => w.id));
  const byBand = {};
  for (const bands of Object.values(radial.byBearing))
    for (const [bandName, ms] of Object.entries(bands)) (byBand[bandName] ??= []).push(...ms);
  // the horizon the wall took is told where it stood (the engine keeps it out of `far`)
  for (const f of fov.farLost ?? []) (byBand["on the horizon"] ??= []).push({ ...f, lost: true });
  for (const bandName of orderBands(Object.keys(byBand))) {
    const parts = [];
    for (const m of byBand[bandName].sort((a, b) => a.distM - b.distM)) {
      if (toldBySpine.has(m.id)) continue;
      if (m.lost) { parts.push(`  · ${lostHorizonPhrase(m)}`); continue; }
      // the band heads the section, so a horizon line no longer restates it
      if (m.far) { parts.push(`  · ${horizonPhrase(m)}`); continue; }
      // a resident's mark is named, never quoted (POS-393): the line's own tag carries its id
      const told = townsOwn(m) ? (firstLine(m.body) || m.id) : residentMarkNamed(m, { withId: false });
      // under a veil a light still carries, but it gutters
      const lit = m.signal ? (radial.mists?.veil > 0 ? " (its light carries, guttering)" : " (its light carries)") : "";
      const occ = m.occluded && m.signal ? " — its footing is hidden, only the light shows" : "";
      const dim = m.dim < 0.5 ? " — dim, at the dark edge" : "";
      const more = m.clusteredCount ? ` (+${m.clusteredCount} more of ${m.household}'s — investigate)` : "";
      // a thing at your feet reads as HERE (WLD-74 E6, Darko's 10-18 word), keyed on the at-feet relation
      // openYourEyes measured, never on a rounded 0 m; `here` on the row stays the kept home's alone
      parts.push(`  · ${m.here || atFeet?.has(m.id) ? "here" : `${m.distM} m ${m.bearing}`} — ${told}${lit}${occ}${dim}${more}  [${m.id}, ✦${m.weight}]`);
    }
    if (parts.length) { L.push(`${bandHeading(bandName)}:`); L.push(...parts); }
  }
  const agg = radial.aggregate;
  if (agg.hidden_by_budget > 0) {
    const spread = Object.entries(agg.by_bearing).map(([b, n]) => `${n} ${b}`).join(", ");
    L.push("");
    L.push(`  …and ${agg.hidden_by_budget} more marks the eye doesn't sort out at this range (${spread}). Walk toward one, or investigate it, to bring it in.`);
  }
  L.push("");
  L.push(`  (${radial.counts.visible} marks in view of ${radial.counts.candidates} in range · ${radial.counts.occluded} behind the ground · ${radial.counts.fogHidden} lost to fog${radial.mists ? ` · ${radial.counts.mistHidden} behind the mist` : ""})`);
  return L.join("\n");
}

// THE MISTS, TOLD (POS-466). Where the mist is on you, its line replaces the
// weather's: an eye above the fog line still stands inside the mist, so "the
// sightlines run long" would be false there. Where it is not on you, one more
// sentence rides beside the weather's.
// Exported, with mistsSentence and veilSentence, so the page tells the Mists in
// these words and no second copy of them exists.
export const MIST_AT_THE_EDGES = "Mist has come in at the edges of the map; nothing past it can be seen.";
export const VEIL_LINE = "The sun is veiled: the whole land is darker than its hour.";
/** The Mists in one sentence for a standpoint's `mists` block, or null before
 *  they arrive. `onYou` says whether it stands in for the weather's line. */
export function mistsSentence(m, reach) {
  if (!m) return null;
  const line = mistLine(m, reach);
  return { text: line ?? mistBase(m), onYou: !!line };
}
/** The veil in one sentence for a `mists` block, or null where there is no veil. */
export function veilSentence(m) {
  if (!(m?.veil > 0)) return null;
  return seasonRung(m)?.veil ?? VEIL_LINE;
}
function mistBase(m) { return seasonRung(m)?.mist ?? MIST_AT_THE_EDGES; }
function mistLine(m, reach) {
  if (!m) return null;
  if (m.in_wall && m.sheltered) return `You stand inside the mist, but within the mark you have entered it hides nothing from you.`;
  if (m.in_wall) return `You stand inside the mist. You can see about ${reach} m, and nothing past it.`;
  if (m.thickness > 0 && m.sheltered) return `The mist's edge is ${m.wall_m} m off and its haze is on you, but within the mark you have entered it hides nothing from you.`;
  if (m.thickness > 0) return `The mist's edge is ${m.wall_m} m off and its haze is on you (thickness ${m.thickness}); it closes the view to about ${reach} m, and nothing past the mist can be seen.`;
  return null;
}
function lightWords(inDarkness, level) {
  return inDarkness ? "You stand near the dark end of the world; the day is a rumor off to the northeast."
    : level > 0.7 ? "The northeast dawn-light is full on you here."
    : "The light is going — the world's glow lives off to the northeast and dies toward the southwest.";
}
// Under a veil the veil's sentence speaks for the light: the daylight sentence
// reads the veiled level, so it would call any place the dark end of the world.
function lightOrVeil(m, inDarkness, level) {
  return veilSentence(m) ?? lightWords(inDarkness, level);
}
// The crossing's own hour: an even crossing sails at 00:00 UTC, the town's
// evening, and an odd one at 12:00 UTC, its morning (crossings.mjs in the office).
function hourOf(crossing) { return (crossing | 0) % 2 === 0 ? "evening" : "morning"; }

// ───────────────────────── the season's voice (POS-551) ──────────────────────
// While the Mists stand, the world itself is told: the edge's sentence, the
// veil's sentence and one line more, rung by rung. A rung holds from its
// crossing to the next rung's; the crossing number picks one of its lines
// (crossing % n), so the same crossing always says the same thing and no clock
// is read. No Mists, no rung: before the schedule's first crossing the telling
// is the one it always was. A rung with no sentence of its own for a slot keeps
// the one before.
const NORTH_EDGE = /north edge/;
export const SEASON_LADDER = [
  { from: 244,
    mist: MIST_AT_THE_EDGES,
    veil: VEIL_LINE,
    lines: [
      "The gulls have stopped flying north.",
      "The fog at the edges does not move with the wind.",
      "A raven sits on the post office roof and watches the quay.",
    ] },
  { from: 258,
    mist: "The mist has crept in from the edges, and it is thicker than yesterday.",
    veil: "The sun is veiled, and the day never quite arrives.",
    lines: [
      "Far past the edge, wolves are calling to each other.",
      "More ravens on the post office roof. None of them make a sound.",
      "Bats come out over the water earlier than they should.",
    ] },
  { from: 272,
    mist: "The mist presses at the edges of the map, and nobody who goes near it wants to go nearer.",
    veil: "The sun has not properly risen in days.",
    lines: [
      "Somewhere past the north edge, a bell you have never heard rings once.",
      "The candles in the windows lean north, though there is no draught.",
      "A wolf howls close enough that the ferry's bell answers it.",
    ] },
  { from: 282,
    mist: "The mist is at its thickest, and it is listening.",
    veil: "There is no day now, only a paler dark.",
    lines: [
      "The bell past the north edge rings twice now, and the mist does not carry it back.",
      "The ravens have all gone quiet at once.",
      "Wolves circle somewhere in the grey; you can hear them breathing between howls.",
    ] },
  { from: 284,
    veil: "Night has come to stay.",
    lines: [
      "Every lantern in town leans a little north, as if the dark there were drawing breath.",
      "Bats pour out of the mist in one long ribbon and do not scatter.",
      "Every dog in Postmark is facing the same way.",
    ] },
].map((r, i, all) => ({ ...r, mist: r.mist ?? all.slice(0, i).reverse().find((q) => q.mist).mist }));
/** The rung the Mists stand at for a `mists` block (its own crossing), or null. */
export function seasonRung(m, crossing = m?.crossing) {
  if (!m) return null;
  return SEASON_LADDER.filter((r) => (crossing | 0) >= r.from).at(-1) ?? null;
}
/** The season's one line at a standpoint. A body inside the wall, or in a
 *  clearing past the town's clear box (Pando's ground, once it keeps its own
 *  air), is never told of the north edge; it hears the rung's other lines. */
export function seasonLine(m, crossing = m?.crossing) {
  const rung = seasonRung(m, crossing);
  if (!rung) return null;
  const lines = m.in_wall || m.clearing ? rung.lines.filter((l) => !NORTH_EDGE.test(l)) : rung.lines;
  return lines.length ? lines[Math.abs(crossing | 0) % lines.length] : null;
}

/**
 * THE AIR, IN ONE LINE (POS-551): fog, the Mists and the veil at a standpoint,
 * from the numbers `orient` returns (`you` and the crossing), in the telling's
 * own words, and the season's line. Null when orient carries no Mists, so a
 * reader's answer before the schedule's first crossing is unchanged.
 */
export function airLine(you, crossing) {
  const m = you?.mists;
  if (!m) return null;
  const when = hourOf(crossing);
  const weather = m.in_wall && you.sheltered ? "You stand inside the mist, but within the mark you have entered it hides nothing from you."
    : m.in_wall ? "You stand inside the mist, and can see nothing past arm's reach."
    : m.thickness > 0 && you.sheltered ? `The mist's edge is ${m.wall_m} m off and its haze is on you, but within the mark you have entered it hides nothing from you.`
    : m.thickness > 0 ? `The mist's edge is ${m.wall_m} m off and its haze is on you (thickness ${m.thickness}).`
    : (you.fog?.aboveFog ? "You are above the fog."
      : you.fog?.inFog ? `Fog is in this ${when} (thickness ${you.fog.thickness}).`
      : `The air is clear this ${when}.`) + " " + mistBase(m);
  return [weather, lightOrVeil(m, you.light?.inDarkness, you.light?.level), seasonLine(m, crossing)]
    .filter(Boolean).join(" ");
}

// ───────────────────────── charter (the let-there-be-light root) ─────────────
export const CHARTER = {
  root: "let-there-be-light",
  light: "Postmark's light comes from the northeast and dies in the southwest (the atlas's settled day-axis).",
  extent: "The whole world is this mark's extent. Everything below is a child of the light.",
  clock: "Effects tick at ferry crossings, twice a day. Fog is the crossing's own weather.",
  origin: "The grid measures from the Origin ({0,0}, where the ferry lands) — the centre of the Town Centre. x east, y south, z metres above the sea.",
};

// ───────────────────────── helpers ─────────────────────────────────────────
const DIR_UNIT = {
  N: { x: 0, y: -1 }, NE: { x: 0.7071, y: -0.7071 }, E: { x: 1, y: 0 }, SE: { x: 0.7071, y: 0.7071 },
  S: { x: 0, y: 1 }, SW: { x: -0.7071, y: 0.7071 }, W: { x: -1, y: 0 }, NW: { x: -0.7071, y: -0.7071 },
};
function unitFromDeg(deg) { if (!Number.isFinite(deg)) return null; const r = deg * Math.PI / 180; return { x: Math.sin(r), y: -Math.cos(r) }; }
// Never cut mid-word: ellipsize at a word boundary. Bodies are ≤150 by law, but
// legacy-fixture bodies and far-feature notes are not law-bounded, so the display
// layer must not trust length.
function ellipsize(str, max) {
  const s = String(str ?? "").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return (sp > max * 0.5 ? cut.slice(0, sp) : cut).replace(/[\s,;:.—-]+$/, "") + "…";
}
// Guard the seam: a mark's body must never read like frontmatter. run-01 cast
// bodies literally begin "sits:" / "region:" (a sim artifact) — the fixture is
// the archive and stays untouched (Wright, 07-22), so the DISPLAY strips a
// leading field-name colon prefix rather than the record being rewritten.
function bodyProse(body) {
  return String(body ?? "").trim().replace(/^\s*(sits|region|kind|at|date|slot|value|household|mark|parent)\s*:\s*/i, "").trim();
}
function firstLine(body) { return ellipsize(bodyProse(body).split(/\n/)[0].replace(/\s+/g, " "), 148); }
// A short label for chrome — a name-length phrase, not a telling. Marks carry no
// name field on this record, so the body's opening clause is the closest thing
// the world has to what a place is CALLED; the slug is the fallback.
export function shortName(mark) {
  const clause = bodyProse(mark?.body).split(/[—.·,;:\n]/)[0].replace(/\s+/g, " ").trim();
  return (clause.length >= 3 && clause.length <= 56 ? clause : "")
      || String(mark?.id ?? "").split("/").pop().replace(/-/g, " ")
      || String(mark?.id ?? "");
}
function countPredicates(id, world) { return world.marks.filter((m) => describesBy(m) && m.parent === id).length; }
// What `predicates` lists under a mark: its predicates and namings, and a class's
// properties beside them (LOGOS v2 part 2). One test, so the list, its count and
// the descent cannot disagree about what counts.
function describesBy(m) { return isPredicate(m) || m.kind === "naming" || m.kind === "property"; }
// a class's properties list beside a mark's predicates: the name is the slot, the default the value
function predicateRow(m) {
  return { id: m.id, slot: m.slot ?? m.name ?? (m.kind === "naming" ? "name" : null), value: m.value ?? m.default, weight: m.weight ?? 0, stamps: m.stamps ?? 0, body: m.body };
}
function childRow(m) {
  return { id: m.id, kind: m.kind, at: m.at, weight: m.weight ?? 0, stamps: m.stamps ?? 0, body: firstLine(m.body) };
}
// NEAREST FIRST (see `investigate`): a budget cuts the far ones, never an arbitrary few.
function nearestFirst(target, marks) {
  return marks
    .map((m) => ({ m, away: Math.hypot(m.at.x - target.at.x, m.at.y - target.at.y) }))
    .sort((a, b) => a.away - b.away || String(a.m.id).localeCompare(String(b.m.id)))
    .map((entry) => entry.m);
}
function attachedTo(id, world, budget) { return world.marks.filter((m) => m.parent === id).slice(0, budget).map((m) => ({ id: m.id, slot: m.slot, value: m.value })); }
function householdNear(target, world, radius = DIALS.cluster_beyond_m) {
  if (!target.at || !target.household) return [];
  return world.marks.filter((m) => m !== target && m.household === target.household && m.at && m.kind !== "parcel"
    && Math.hypot(m.at.x - target.at.x, m.at.y - target.at.y) <= radius);
}
// A THRESHOLD STRADDLING A WALL IS FURNITURE OF BOTH ROOMS IT JOINS
// (founder-ruled 2026-08-27). Strict full-rect containment is the primary
// relation and does not move; this stands BESIDE it. A door is in a wall —
// that is the only place a door can be — so wright/the-cellar-door (né the-town/, the 08-30 transfer) runs
// x 1080.5→1085.5 across the Lanternstep parlor's west wall at x 1083 and was
// contained by neither room. It was a child of nothing, rendered nowhere, and
// the parlor went on telling the founder about a door the parlor did not hold.
//
// OVERLAP ADMITS; IT DOES NOT RE-PARENT. A straddler appears in both rooms it
// joins, which is the ruling rather than a duplicate to clean up.
//
// TWO BOUNDS, because "shares any ground" would flatten the world:
//   1. STRICTLY SMALLER. Furniture is smaller than its room. Without this the
//      relation is symmetric and a wall would hold the house it is part of.
//   2. NOT THE FRAME. A mark at world scale is the establishing line, never a
//      room with things in it — the same test every other reader here uses.
// and a THRESHOLD, so a mark that merely grazes a corner is not furniture: at
// least this fraction of the mark's OWN footprint must lie inside the room.
// A quarter is chosen against the live case — the cellar door lies half inside
// the parlor and 70% inside the house, so the ruling's own instance clears it
// with room, while the mending basket's 7.5% graze does not.
export const OVERLAP_ADMIT_FRAC = 0.25;

/** The ONE admission test. `childrenByGeometry` and `directChildren` both ask
 *  it, so what a room HOLDS and what it holds DIRECTLY can never be computed
 *  under two different notions of inside. */
function admitsAsFurniture(outer, inner) {
  if (marksContain(outer, inner)) return true;      // the primary relation, unchanged
  const or = rect(outer), ir = rect(inner);
  const oa = or.w * or.h, ia = ir.w * ir.h;
  if (!(ia < oa)) return false;                     // bound 1: furniture is smaller than its room
  if (Math.max(or.w, or.h) >= DIALS.world_scale_extent_m) return false; // bound 2: the frame is not a room
  // The analytic rect overlap is an UPPER BOUND on the true-shape overlap, so a
  // mark that cannot clear the threshold even by its bounding box is rejected
  // before anything is rasterized. This is what keeps the branch cheap: the
  // main channel's 1.6M-cell ring is only ever asked about the handful of marks
  // that genuinely straddle it.
  if (overlapArea(or, ir) < OVERLAP_ADMIT_FRAC * ia) return false;
  return marksOverlapArea(outer, inner) >= OVERLAP_ADMIT_FRAC * ia;
}

function childrenByGeometry(parent, world) {
  if (!parent.at || !parent.extent) return [];
  return world.marks.filter((m) => m !== parent && m.extent && isSited(m) && admitsAsFurniture(parent, m));
}
// ONE STEP DOWN ONLY (Keemin, 2026-08-04: parents and children should show their
// direct relations, no grandchildren and no grandparents).
//
// Geometric containment is transitive, so "what is inside this" answered with a
// whole subtree: the threshold district listed a house AND that house's window,
// lamp and ledge as if all four were its own. A child is DIRECT when nothing else
// inside the parent contains it. Strictly-larger, the same tiebreak the ancestor
// walk uses, so two marks with one footprint cannot delete each other.
// PRUNED UNDER THE SAME ADMISSION TEST that admitted them. When the overlap
// branch was added to `childrenByGeometry` and this one still asked
// `marksContain`, the cellar door was direct furniture of the parlor AND of the
// house that holds the parlor — a straddler reaching past its own room, which
// is not what "furniture of both rooms it joins" means. One predicate, two
// readers: a room's contents and which of them are its OWN cannot disagree.
function directChildren(contained) {
  return contained.filter((m) =>
    !contained.some((n) => n !== m && extentArea(n) > extentArea(m) && admitsAsFurniture(n, m)));
}
// The marks that CONTAIN the target, nearest (smallest) first — the exact
// inverse of childrenByGeometry, under the same true-shape rule, so `inside`
// and `within` can never disagree about an edge. The world-root is left out on
// purpose: it frames everything, so naming it as context is noise — the same
// test placementParent uses when it refuses the root as a parent.
// A PARCEL IS A CONTAINER, BUT IT IS NOT A DOOR — and those are two questions,
// so they get two lists rather than one filter that has to mean both.
//
// CONTAINER_KINDS answers "what is this INSIDE?" and matches `placementParent`
// (marks-fold.mjs), the primitive the WRITE path calls to decide the container
// a new mark lands in; it has always counted "sited" OR "parcel". This filter
// read `kind !== "sited"` and was the one place in the world that disagreed
// with it, so the cellar door was FILED under the 25 x 25 m
// rei/the-lanternstep-house-parcel and TOLD as standing in the 1854 x 1637 m
// rei/the-lanternseed-gardens: a door in a field.
//
// THRESHOLD_KINDS answers "what must I CROSS?" and deliberately stays sited.
// A crossing is an authored consent act that appends a row to the enter-exit
// ledger, and a parcel is a land title, not a room — "wright enters
// rei/the-lanternstep-house-parcel" would put a claim in the permanent record
// that nobody made. It would also part the derivation from the record already
// written: occupancy is derived from the ledger's own rows, and every crossing
// in the enter-exit ledger (enter-exit.mjs § LEDGER_HEADER) was recorded under
// the sited-only chain. That this is a bound and not an oversight is pinned by
// tools/parcel-parents.test.mjs ("THE BOUND, PINNED").
// Whether a title is a threshold is the founder's call, and it is one list away.
const CONTAINER_KINDS = ["sited", "parcel"];
const THRESHOLD_KINDS = ["sited"];

function ancestorsByGeometry(target, world, { kinds = CONTAINER_KINDS } = {}) {
  if (!target.at || !target.extent) return [];
  const tr = rect(target), ta = tr.w * tr.h;
  const containing = world.marks
    .filter((m) => {
      if (m === target || !kinds.includes(isSited(m) ? "sited" : m.kind) || !m.at || !m.extent) return false;
      const mr = rect(m);
      if (Math.max(mr.w, mr.h) >= DIALS.world_scale_extent_m) return false;
      return mr.w * mr.h > ta && marksContain(m, target); // strictly larger, as the fold requires of a parent
    })
    .sort((a, b) => extentArea(a) - extentArea(b));  // innermost first
  // Build a true NEST outward — a larger mark joins only if it contains the
  // current tip. Same discipline as containmentChain: without it, a sibling
  // rect that happens to cover the target (a coarse-rect artifact) would be
  // reported as one of its containers. Nearest-first, deliberately the reverse
  // of containmentChain's root-first: that one opens a telling with the frame,
  // this one answers "what is this in?" and the immediate house is the answer.
  const nest = [];
  for (const m of containing) {
    if (nest.length === 0 || marksContain(m, nest[nest.length - 1])) nest.push(m);
  }
  return nest;
}
function nearestGround(state, world) {
  let best = null, bd = Infinity;
  for (const f of world.terrain?.features ?? []) {
    const pts = f.centerline_m ?? f.line_m ?? (f.at_m ? [f.at_m] : (f.center_m ? [f.center_m] : []));
    for (const p of (Array.isArray(pts) ? pts : [pts])) {
      if (!p) continue; const d = Math.hypot(p.x - state.x, p.y - state.y);
      if (d < bd) { bd = d; best = f.id; }
    }
  }
  return bd < 400 ? { feature: best, distM: Math.round(bd) } : null;
}
function regionOf(state, world) {
  // nearest region control point (the heightfield's own anchors carry region ids)
  let best = null, bd = Infinity;
  for (const c of world.heightfield?.controlPoints ?? []) {
    if (!c.id) continue; const d = Math.hypot(c.x - state.x, c.y - state.y);
    if (d < bd) { bd = d; best = c.id; }
  }
  return best;
}
function orderBands(keys) { const order = DIALS.distance_bands.map((b) => b.name); return keys.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b)); }
// band names are written as prose ("a fair way off"); a section head wants sentence case
function bandHeading(name) { const s = String(name ?? ""); return s.charAt(0).toUpperCase() + s.slice(1); }
// A horizon's label is the skeleton's (the town's terrain); with none, the
// body is told only when the mark is the town's own, and a resident's far mark
// is named by author and id (POS-393, § the telling renderer).
function lostHorizonPhrase(m) {
  const name = m.label || (townsOwn(m) ? shortName(m) : residentMarkNamed(m));
  return `${m.bearing}, where ${name} stood: only grey`;
}
function horizonPhrase(m) {
  const km = (m.distM / 1000).toFixed(0);
  const name = m.label || (townsOwn(m) ? ellipsize(bodyProse(m.body), 80) : residentMarkNamed(m)); // a short label, not the decision-008 arithmetic
  return `${name} (${m.bearing}, ~${km} km, ${m.heightM} m up)`;
}
