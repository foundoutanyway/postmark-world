// room-scene-order.test.mjs — a room's scene is the room's before its first paint (WLD-70).
//
// mountScene's last act is its first paint (`if (lastRadial) drawOverlay(lastRadial)`), and
// drawOverlay's first act is drawMists, which asks `sceneRoomId` which scene it is painting:
// the town's Mists for null, the room's surround (drawRoomMists) for a room. mountRoomScene used
// to set `sceneRoomId = room.id` only AFTER mountScene returned, so that first paint took the
// town's arm and laid the town's Mists wall and veil into the ROOM's layers, and queued the
// town's sheet feather, which only the WLD-21 guard in paintSheetFeather kept off the floor
// (world#228's review, 10-16). Stepping from one room to another, it drew the room left behind.
// The Mists stand down from crossing 289, so today this shows only on the dev pane's time-travel
// dial at an older crossing; the order was wrong either way (Bevel, WLD-70, 2026-11-13: "Retain
// the bounded ordering fix").
//
// SOURCE-BODY PROOF, said as such: mountRoomScene and drawMists are lifted from
// spectator/viewer.mjs and run in a VM with synthetic collaborators; mountScene is a stub that does
// what the real one does at its end (a fresh mapCtx, then the first paint through drawMists). NOT a
// mounted browser: the page-level guard on the same scene is tools/room-feather.test.mjs.
//
// Flip: in mountRoomScene, move `sceneRoomId = room.id; sceneRoomSig = …;` back below the
// mountScene(…) call, and both scene tests red on "the town's arm". Move it above the townKeep line
// instead, and the town → room test reds on the held town.
//
//   node --test tools/room-scene-order.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../spectator/viewer.mjs", import.meta.url), "utf8");
function body(name) {
  const found = source.match(new RegExp(`^  function ${name}\\([^\\n]*\\) \\{[\\s\\S]*?^  \\}`, "gm")) ?? [];
  assert.equal(found.length, 1, `source extraction: exactly one ${name}`);
  return found[0];
}

/** One viewer, as far as these two functions see it: the scene it holds, and a log of the paint. */
function viewer({ sceneRoomId = null, sceneRoomSig = "", townCtx = null } = {}) {
  const context = vm.createContext({ initial: { sceneRoomId, sceneRoomSig, townCtx } });
  vm.runInContext(`
    const log = [];
    let sceneRoomId = initial.sceneRoomId, sceneRoomSig = initial.sceneRoomSig;
    let mapCtx = initial.townCtx, townKeep = initial.townCtx ? null : { svg: "held-town-svg", ctx: "held-town-ctx" };
    const state = { crossing: 247 };
    const data = { skeleton: { mists: "the-mists" } };
    const warmTownArt = () => {};
    const roomGround = (room) => ({ svgText: "<svg/>", originPx: { x: 0, y: 0 }, mPerPx: 1, groundMarkIds: [room.id] });
    const markImagePath = () => null;
    class DOMParser { parseFromString() { return { documentElement: "room-svg" }; } }
    const document = { importNode: (n) => n };
    const captureKeep = () => () => {};
    const roomGroundSignature = (room) => "sig:" + room.id;
    const syncChip = () => log.push({ chipAt: sceneRoomId });
    // the town's arm of drawMists: what it reads and what it writes
    const mistsAt = () => ({ crossing: 247 });
    const mistsVeilSVG = () => "<g class='town-veil'/>";
    const mistsWallSVG = () => "<path class='wv-mists-wall'/>";
    const paintMists = (m) => log.push({ paintMists: m ? "the town's" : null });
    // the room's arm
    const drawRoomMists = () => log.push({ drawRoomMists: sceneRoomId });
    // the real mountScene's end: a fresh mapCtx for the svg it mounts, then the first paint
    function mountScene(opts) {
      log.push({ mountSceneSees: sceneRoomId, sigSees: sceneRoomSig });
      mapCtx = { svg: opts.svg, veilLayer: {}, mistsLayer: {}, mistsKey: undefined };
      drawMists();
    }
    ${body("mountRoomScene")}
    ${body("drawMists")}
    // THE PENDING-TASK RACE (WLD-21): a town paint schedules the sheet's feather as a task of its own (paintMists' own line,
    // lifted), and a room can mount before it runs. paintSheetFeather's first act past its guard is reading the scene's
    // svg; the stand-in for it logs which svg it was about to paint and stops there.
    const tasks = [];
    const setTimeout = (fn) => { tasks.push(fn); };
    let mistsFeather = null;
    const PAINTED = { painted: true };
    const getComputedStyle = (svg) => { log.push({ featherInto: svg }); throw PAINTED; };
    ${body("paintSheetFeather")}
    function townPaint(frame) {
      ${FEATHER_TASK}
    }
    globalThis.probe = {
      enter: (room) => { mountRoomScene("box", room); return { log, sceneRoomId, sceneRoomSig, townKeep, mapCtx }; },
      townPaint, runTasks: () => { for (const fn of tasks.splice(0)) { try { fn(); } catch (e) { if (e !== PAINTED) throw e; } } return log; },
    };
  `, context);
  return context.probe;
}
// paintMists' own scheduling line: the feather is laid in a task of its own, after the wall
const FEATHER_TASKS = source.match(/^\s*if \(frame\) setTimeout\(\(\) => \{ if \(mapCtx\) paintSheetFeather\(frame\); \}, 0\);/gm) ?? [];
const FEATHER_TASK = FEATHER_TASKS[0] ?? "";
// the VM's objects carry the VM's prototypes, which deepEqual reads: compare their plain shape
const plain = (v) => JSON.parse(JSON.stringify(v));

test("the lifted lines are the ones this file is about", () => {
  assert.match(body("mountRoomScene"), /mountScene\(\{/, "mountRoomScene mounts through mountScene");
  assert.match(body("drawMists"), /if \(sceneRoomId\) \{ drawRoomMists\(\); return; \}/, "drawMists picks its arm by sceneRoomId");
  assert.match(source, /if \(lastRadial\) drawOverlay\(lastRadial\);\n[^\n]*\n\s*syncDisplayControls\(\);/, "mountScene ends in its first paint");
  assert.match(body("drawOverlay"), /^  function drawOverlay\(radial\) \{\n[^\n]*\n\s*drawMists\(\);/, "and that paint opens with drawMists");
});

test("town → room: the room's first paint is the room's, and the town is still held aside for the way out", () => {
  const townCtx = { svg: "town-svg", veilLayer: {}, mistsLayer: {}, mistsKey: "" };
  const out = viewer({ townCtx }).enter({ id: "town/a-room" });
  const mount = out.log.find((e) => "mountSceneSees" in e);
  assert.equal(mount.mountSceneSees, "town/a-room", "mountScene paints with the room as the scene, not the town's arm (sceneRoomId null)");
  assert.equal(mount.sigSees, "sig:town/a-room", "and with the room's ground signature already its own");
  assert.deepEqual(plain(out.log.filter((e) => "drawRoomMists" in e || "paintMists" in e)), [{ drawRoomMists: "town/a-room" }],
    "the first paint took the room's arm; the town's wall, veil and feather were never asked for");
  assert.equal(out.mapCtx.mistsLayer.innerHTML, undefined, "nothing was written into the room's Mists layer");
  assert.equal(out.mapCtx.veilLayer.innerHTML, undefined, "nor its veil");
  // the control the move must not break: the town is held aside only when leaving the TOWN
  assert.equal(out.townKeep?.svg, "town-svg", "the town's svg was held aside for remountTown");
  assert.equal(out.townKeep?.ctx, townCtx, "and the town's own ctx with it, not the room's");
  assert.equal(out.sceneRoomId, "town/a-room");
  assert.deepEqual(plain(out.log.at(-1)), { chipAt: "town/a-room" }, "the chip follows the entered room");
});

test("room → room: the new room's first paint is the new room's, and the held town is left alone", () => {
  const out = viewer({ sceneRoomId: "town/the-old-room", sceneRoomSig: "sig:town/the-old-room" }).enter({ id: "town/the-new-room" });
  const mount = out.log.find((e) => "mountSceneSees" in e);
  assert.equal(mount.mountSceneSees, "town/the-new-room", "mountScene paints the new room, not the room left behind");
  assert.deepEqual(plain(out.log.filter((e) => "drawRoomMists" in e || "paintMists" in e)), [{ drawRoomMists: "town/the-new-room" }],
    "the first paint took the new room's arm");
  assert.deepEqual(plain(out.townKeep), { svg: "held-town-svg", ctx: "held-town-ctx" }, "the town held since the first room is kept, never replaced by a room");
  assert.equal(out.sceneRoomSig, "sig:town/the-new-room");
});

// ── THE PENDING-TASK RACE: the WLD-21 guard, pinned on its own ─────────────────
// Since the order fix a room's mount no longer queues the town's feather, so the page test (room-feather.test.mjs) no
// longer reaches this guard: it passes with the guard in or out. This race still can: a TOWN paint queues the feather,
// and a room mounts before the task runs. Flip: delete `if (sceneRoomId) return;` from paintSheetFeather and the race reds.

test("the feather's task is paintMists' own line, lifted once", () => {
  assert.equal(FEATHER_TASKS.length, 1, "exactly one scheduling line: `if (frame) setTimeout(() => { if (mapCtx) paintSheetFeather(frame); }, 0);`");
  assert.match(body("paintSheetFeather"), /if \(sceneRoomId\) return;\n\s*const night = \(getComputedStyle\(mapCtx\.svg\)/, "the guard, then the paint's first act");
});

test("control: in the town, the queued feather is painted, into the town's svg", () => {
  const v = viewer({ townCtx: { svg: "town-svg", veilLayer: {}, mistsLayer: {}, mistsKey: "" } });
  v.townPaint({ the: "sheet's frame" });
  assert.deepEqual(plain(v.runTasks().filter((e) => "featherInto" in e)), [{ featherInto: "town-svg" }], "the task is live: it paints the town");
});

test("THE RACE (WLD-21): a town paint queues the feather, a room mounts before it runs, and the room's floor gets none", () => {
  const v = viewer({ townCtx: { svg: "town-svg", veilLayer: {}, mistsLayer: {}, mistsKey: "" } });
  v.townPaint({ the: "sheet's frame" });          // the town's wall is drawn; its feather waits in a task
  v.enter({ id: "town/a-room" });                 // the room mounts first: mapCtx is the room's scene now
  assert.deepEqual(plain(v.runTasks().filter((e) => "featherInto" in e)), [],
    "a room never gets the sheet feather (WLD-21): the task that runs after the mount paints nothing into the room");
});
