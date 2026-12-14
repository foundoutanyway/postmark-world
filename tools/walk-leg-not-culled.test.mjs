// walk-leg-not-culled.test.mjs — a walker's dashed line is not culled with the
// walker (lovelyloro, 2026-12-10).
//
// THE BUG. The walk pass culls bodies drawn more than half a viewport off the
// screen (`cull_margin`), which is right for a body nobody can see. It dropped
// the body's LINE with it, which is wrong: zoomed in on one house, a neighbour
// walking toward it — or toward the house next door — is still across the
// shore, so her body is culled, and the dashed line that runs straight across
// the screen to her destination went with it. Zoomed out, every body is in the
// box and every line shows; zoomed in, the lines vanished exactly where a
// reader needs them to tell one door from the next.
//
// The pure half (passingWalkLegsSVG: clipped to the box, the ring when the door
// is in it, nothing for a leg that misses) is in viewer-spectator-tiers.test.mjs.
// This is its page-driven twin, on the rig walk-layer-once.test.mjs keeps: the
// repo's own spectator server, a stub atlas sheet, the Spectator path (no key),
// the walkers from `/api/walks` routed here. Skips loudly without Playwright.
//
// ⚑ THE FLIP: in drawWalkers, drop `passing` from `writeWalkLayer(paths +
// passing + hulls + s, bodies)` (main's shape) → (1) reds: zoomed in on the
// destination, the layer holds no `.wv-walk-leg` and no `.wv-walk-dest` at all.

import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createServer as createHttp } from "node:http";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { machinePage, readsSettled } from "./page-machine.mjs";
import { MAX_ZOOM_IN } from "../spectator/viewer.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = process.env.WALK_LEG_SHOTS ?? "";   // a folder to save the before/after pictures in, when asked
async function loadChromium() {
  try { return (await import("playwright")).chromium; } catch { return null; }
}
const freePort = () => new Promise((resolve, reject) => {
  const probe = createServer();
  probe.on("error", reject);
  probe.listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
});
const CLEANUP = [];
after(() => { for (const stop of CLEANUP.reverse()) { try { stop(); } catch { /* already gone */ } } });

async function bootStubAtlas() {
  const port = await freePort();
  const SHEET = '<!doctype html><html><body>'
    + '<svg id="map-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 2400">'
    + '<rect x="0" y="0" width="1500" height="2400" fill="#101418"/>'
    + '</svg></body></html>';
  const srv = createHttp((req, res) => {
    if (req.url.startsWith("/atlas/")) { res.writeHead(200, { "content-type": "text/html" }); return res.end(SHEET); }
    res.writeHead(404); res.end("");
  });
  await new Promise((resolve) => srv.listen(port, "127.0.0.1", resolve));
  CLEANUP.push(() => srv.close());
  return { port };
}
// no pictures, so the only thing that redraws the page is the camera and the data (see walk-layer-once.test.mjs)
function picturelessWorld() {
  const dir = mkdtempSync(join(tmpdir(), "walk-leg-"));
  cpSync(join(ROOT, "WORLD"), dir, { recursive: true });
  const w = JSON.parse(readFileSync(join(dir, "world-state.json"), "utf8"));
  for (const m of w.marks ?? []) delete m.image;
  writeFileSync(join(dir, "world-state.json"), JSON.stringify(w));
  return dir;
}
async function bootRig(atlasPort) {
  const port = await freePort();
  const proc = spawn(process.execPath, [join(ROOT, "spectator", "server.mjs")], {
    cwd: ROOT, env: { ...process.env, PORT: String(port), ATLAS_ORIGIN: "http://127.0.0.1:" + atlasPort, WORLD_DIR: picturelessWorld() },
    stdio: ["ignore", "pipe", "pipe"],
  });
  CLEANUP.push(() => proc.kill());
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the rig did not announce itself in 30s")), 30_000);
    proc.stdout.on("data", (b) => { if (String(b).includes("localhost:" + port)) { clearTimeout(timer); resolve(); } });
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error("the rig exited " + code + " before serving")); });
  });
  return { port };
}

// ONE NEIGHBOUR ON THE ROAD, a long way from where she is going: 2 km out, so
// that zoomed in on her destination she is many viewports off the screen.
const DEST = { x: 2600, y: 2600 };
const walkersAnswer = () => ({
  at: 200.5, now: 200.5,
  walkers: [{ handle: "the-neighbour", x: 600, y: 2600, moving: true, toward: DEST, remaining_m: 2000, eta_crossings: 0.4, mark_id: null, source: "walk" }],
  standing: [],
  departures: 1, unrecognized: 0,
});

let chromium = null, rig = null, browser = null;
before(async () => {
  chromium = await loadChromium();
  if (!chromium) return;
  const atlas = await bootStubAtlas();
  rig = await bootRig(atlas.port);
  browser = await chromium.launch({ args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
  CLEANUP.push(() => browser.close());
});

async function openSpectator() {
  const page = await machinePage(browser, { viewport: { width: 1500, height: 950 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  await page.route("**/api/walks*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(walkersAnswer()) }));
  await page.goto("http://localhost:" + rig.port + "/", { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForSelector(".wv-minimap svg", { state: "attached", timeout: 90_000 });
  await page.evaluate(() => { const el = document.querySelector(".wv-tour-skip"); if (el && el.offsetParent) el.click(); });
  await page.waitForFunction(() => document.querySelectorAll("#wv-walk-layer .wv-walk-leg").length > 0, null, { timeout: 60_000 });
  await readsSettled(page);
  return { page, errors };
}
// what the walk layer holds now
const layer = (page) => page.evaluate(() => ({
  legs: [...document.querySelectorAll("#wv-walk-layer .wv-walk-leg")].map((l) => ["x1", "y1", "x2", "y2"].map((a) => Number(l.getAttribute(a)))),
  rings: document.querySelectorAll("#wv-walk-layer .wv-walk-dest").length,
  body: !!document.querySelector('#wv-walk-layer [data-handle="the-neighbour"]'),
  viewBox: document.querySelector("#map-svg").getAttribute("viewBox"),
}));

const skipReason = "playwright is absent, so the page half of 'a walker's line is not culled with the walker' goes unguarded: only the pure half in viewer-spectator-tiers.test.mjs runs.";

test("(1) ON THE PAGE: zoomed all the way in on where a neighbour is going, her body is culled but her dashed line and the ring at her door are drawn", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const { page, errors } = await openSpectator();
  const far = await layer(page);
  assert.equal(far.legs.length, 1, "the opening view must show her line for this to mean anything: " + JSON.stringify(far));
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "town-width.png") });
  // the wheel, at the screen point of the END of her line, all the way in
  const dy = await page.evaluate(({ end, maxIn }) => {
    const svg = document.querySelector("#map-svg");
    const vb = svg.getAttribute("viewBox").split(/\s+/).map(Number);
    const pt = svg.createSVGPoint(); pt.x = end[0]; pt.y = end[1];
    const c = pt.matrixTransform(svg.getScreenCTM());
    const full = 1500;   // the stub sheet's width; the floor is full / MAX_ZOOM_IN
    const deltaY = Math.log((full / maxIn) / vb[2]) / Math.log(1.0015) - 50;
    svg.dispatchEvent(new WheelEvent("wheel", { deltaY, clientX: c.x, clientY: c.y, bubbles: true, cancelable: true }));
    return deltaY;
  }, { end: far.legs[0].slice(2), maxIn: MAX_ZOOM_IN });
  await page.waitForTimeout(1500);           // the settle is 140 ms; the near tier is drawn on it
  const near = await layer(page);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "zoomed-in.png") });
  await page.close();
  t.diagnostic(`wheel ${dy.toFixed(0)} · far ${JSON.stringify(far)} · near ${JSON.stringify(near)}`);
  assert.notEqual(near.viewBox, far.viewBox, "the wheel must have moved the camera");
  assert.equal(near.body, false, "she must be culled at this zoom, or the test proves nothing: she is 2 km from her door");
  assert.equal(near.legs.length, 1, "her line must still cross the screen to her door: " + JSON.stringify(near.legs));
  assert.equal(near.rings, 1, "and the ring at her door, which is on the screen");
  assert.deepEqual(errors, [], "the page threw: " + errors.join(" | "));
});
