// face-over-open-pill.test.mjs — a resident standing on a mark can be clicked
// while that mark's pill is open (lovelyloro, 2026-12-15, the Hide-and-Seek Hoverfly).
//
// THE BUG. A pill opens at its mark's pip (play fix 37), and a resident who
// walks to a mark and stands there stands at that same pip. Live: Leo Hart
// stands on The Porch inside Hartfield. Pointing along the porch's ground lit
// the porch and opened its pill over his face, and from then on the face could
// not be reached:
//   · the hover asked the pill BEFORE the faces, so the porch stayed lit all
//     the way onto the face;
//   · a press asked the pill before anything else and selected the porch;
//   · and the pill's cap icon (the pip's own icon, which takes the pointer so
//     it can say what it means) sat exactly on the face, so the press never
//     reached the map at all: the root delegate's `[data-nameplate]` selected
//     the porch, and a selected pill stays open, so every press toggled it.
// Only a pointer that happened to reach the face without crossing the porch's
// ground ever found him.
//
// THE FIX. A face under the pointer wins the hover over an open pill (as it
// already won over the ground under it); a press with a face under it asks the
// one rule (row 55: every clickable under the cursor goes in the chooser) and
// the pill's mark is one of its entries; and the cap's icon stands down, since
// the cap IS the pip and the map hit-tests the pip. A press on the pill with no
// face under it still selects its mark, as ever.
//
// The rig: the repo's own spectator server, a stub atlas, a stub office, and an
// INVENTED resident (`rig-walker`) who has entered their own house and stands at
// the centre of their porch. The live town is never read. Skips loudly without
// Playwright.
//
// ⚑ THE FLIPS (each run on this file, each restored; (3) stays green in all):
//   A. hoverTargetForEvent back to pillAt first → (1) reds: the porch keeps the
//      hover onto the face, and the press selects it. ((4) has no hover: green.)
//   B. pointerup back to `if (pillHit) { selectMark(pillHit, …); return; }`
//      → (2) and (4) red: the selected porch's pill takes the press and toggles.
//   C. delete the `.wv-pill-cap .wv-icw { pointer-events:none; … }` rule → (2)
//      and (4) red: the cap's icon takes the press before the map sees it.
//   All three (main's shape) → (1), (2) and (4) red. Each part is needed.
//
// A PHONE never reaches this state: at 390 px (and at 1024) a selected mark's
// column covers the map, and with no hover nothing else opens a pill. (4) is the
// touch case that can: a large tablet, the column beside the map.

import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createServer as createHttp } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { townRegionMarks } from "../spectator/viewer.mjs";
import { machinePage } from "./page-machine.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const VIEWER = readFileSync(join(ROOT, "spectator", "viewer.mjs"), "utf8");
const SHOTS = process.env.FACE_PILL_SHOTS ?? "";   // a folder to save pictures in, when asked

// ── THE WORLD AND THE RESIDENT ARE INVENTED ─────────────────────────────────
const TOWN = { x: 0, y: 0 };
const STANDPOINT = { x: 200, y: 100 };
const HOUSE = { id: "rig-walker/the-plot", kind: "parcel", tier: "home", by: "rig-walker", household: "rig-walker", at: { x: 196, y: 104 }, extent: { w: 25, h: 25 }, body: "the rig's house" };
const PORCH = { id: "rig-walker/the-porch", kind: "sited", by: "rig-walker", household: "rig-walker", at: STANDPOINT, extent: { w: 10, h: 4 }, body: "The porch. Come sit." };
const OTHERS = [[-300, -200], [-150, 260], [40, -340], [380, 220]].map(([x, y], i) => ({
  id: `rig-neighbour-${i + 1}/the-plot`, kind: "parcel", tier: "home", by: `rig-neighbour-${i + 1}`, household: `rig-neighbour-${i + 1}`, at: { x, y }, extent: { w: 25, h: 25 }, body: "a plot" }));
const REGION = { id: "rig-town/the-town-centre", kind: "sited", tier: "constitution", by: "rig-town", at: TOWN, extent: { w: 1400, h: 1400 }, body: "a synthetic region",
  points: [{ x: -700, y: -700 }, { x: 700, y: -700 }, { x: 700, y: 700 }, { x: -700, y: 700 }] };
const FRAME = { id: "rig-town/let-there-be-light", kind: "sited", tier: "constitution", by: "rig-town", at: TOWN, extent: { w: 40000, h: 40000 }, body: "the world frame" };
const MINE = [HOUSE, PORCH];
const MARKS = [FRAME, REGION, ...MINE, ...OTHERS];
const PARCELS = [HOUSE, ...OTHERS];
const FOLD = { tick: 0, dials: {}, marks: MARKS, parcels: PARCELS.map((p) => ({ id: p.id, household: p.household, at: p.at, extent: p.extent })),
  determined: {}, vague: [], rivalries: [], portfolios: {}, terrain_weight: {}, errors: [] };
const SKELETON = {
  _grid: { cell_m: 1, scale: "5 m per atlas px", origin: "the Origin, synthetic: atlas (485,760)" },
  elevation: { fog_ceiling_m: 22, quay_m: 5 },
  light: { dawn_pole_m: { x: 5075, y: 450 }, dark_pole_m: { x: -1900, y: 2150 } },
  features: [], far_features: [], physics_registry: {},
};
const NEAR = [...MINE, ...OTHERS];
const READ = {
  handle: "rig-walker", standpoint: { ...STANDPOINT, name: "the porch" }, within: [],
  nearby: NEAR.map((m) => ({ id: m.id, at: m.at, kind: m.kind, tier: m.tier, distance_m: Math.round(Math.hypot(m.at.x - STANDPOINT.x, m.at.y - STANDPOINT.y)), bearing: "N" })),
  records: Object.fromEntries([...townRegionMarks(MARKS), ...NEAR].map((m) => [m.id, m])), telling: "The rig's air is clear.", present: { residents: [] },
};
// the resident has crossed into their own house, so the page mounts the house as a room (as Leo's is)
const ENTERED = "# crossings\n\n- 2026-08-20T01:00:00.000Z · rig-walker · enters rig-walker/the-plot · at 138.0000 · word neutral\n";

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

async function bootStubOffice() {
  const port = await freePort();
  const srv = createHttp((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1:" + port);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    const send = (b) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(b)); };
    if (url.pathname === "/ops/whoami") return send({ principal: "rig", handles: ["rig-walker"] });
    if (url.pathname === "/world/my-marks") return send({ drafts: [], docket: [], published: MINE, backed: [], counts: { drafts: 0, docket: 0, published: MINE.length, backed: 0 }, complete: true });
    if (url.pathname === "/world/apex") return send(READ);
    if (url.pathname === "/world/walkers") return send({ walkers: [], standing: [{ handle: "rig-walker", x: STANDPOINT.x, y: STANDPOINT.y, standing: true, mark_id: PORCH.id }] });
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "bounce", defect: "no such door in the rig" }));
  });
  await new Promise((resolve) => srv.listen(port, "127.0.0.1", resolve));
  CLEANUP.push(() => srv.close());
  return { port };
}
async function bootStubAtlas() {
  const port = await freePort();
  const SHEET = '<!doctype html><html><body><svg id="map-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 2400"><rect x="0" y="0" width="1500" height="2400" fill="#101418"/></svg></body></html>';
  const srv = createHttp((req, res) => {
    if (req.url.startsWith("/atlas/")) { res.writeHead(200, { "content-type": "text/html" }); return res.end(SHEET); }
    res.writeHead(404); res.end("");
  });
  await new Promise((resolve) => srv.listen(port, "127.0.0.1", resolve));
  CLEANUP.push(() => srv.close());
  return { port };
}
async function bootRig(atlasPort) {
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), "face-over-pill-"));
  CLEANUP.push(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "world-state.json"), JSON.stringify(FOLD));
  writeFileSync(join(dir, "skeleton.json"), JSON.stringify(SKELETON));
  writeFileSync(join(dir, "walk-ledger.md"), "# walks\n\nsynthetic: nobody has walked in the rig\n");
  writeFileSync(join(dir, "enter-exit-ledger.md"), ENTERED);
  const proc = spawn(process.execPath, [join(ROOT, "spectator", "server.mjs")], {
    cwd: ROOT, env: { ...process.env, PORT: String(port), ATLAS_ORIGIN: "http://127.0.0.1:" + atlasPort, WORLD_DIR: dir }, stdio: ["ignore", "pipe", "pipe"],
  });
  CLEANUP.push(() => proc.kill());
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the rig did not announce itself in 30s")), 30_000);
    proc.stdout.on("data", (b) => { if (String(b).includes("localhost:" + port)) { clearTimeout(timer); resolve(); } });
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error("the rig exited " + code + " before serving")); });
  });
  return { port };
}

let chromium = null, rig = null, office = null, browser = null;
before(async () => {
  chromium = await loadChromium();
  if (!chromium) return;
  const atlas = await bootStubAtlas();
  const booted = await Promise.all([bootRig(atlas.port), bootStubOffice()]);
  rig = booted[0]; office = booted[1];
  browser = await chromium.launch();
  CLEANUP.push(() => browser.close());
});
const skipReason = "playwright is absent, so 'a face under an open pill can be clicked' goes unguarded: no source pin can tell which element a press lands on.";

const faceAt = (page) => page.evaluate(() => {
  const g = document.querySelector('g[data-handle="rig-walker"]');
  if (!g) return null;
  const r = (g.querySelector(".wv-walker-frame, .wv-walker-hit") ?? g).getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, near: g.classList.contains("wv-walker-near") };
});
const pills = (page) => page.evaluate(() => [...document.querySelectorAll(".wv-pill")].filter((p) => !p.hidden && p.dataset.pill)
  .map((p) => { const r = p.getBoundingClientRect(); return { id: p.dataset.pill, open: p.classList.contains("is-open"), selected: p.classList.contains("is-selected"), left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }));
const chooser = (page) => page.evaluate(() => {
  const rows = [...document.querySelectorAll("[data-choose]")];
  return rows.length ? { lead: rows[0].closest("section, div")?.parentElement?.textContent ?? "", ids: rows.map((r) => r.getAttribute("data-choose")) } : null;
});
const columnSays = (page) => page.evaluate(() => document.body.innerText.includes("you are inside") ? "a mark's column" : "no mark's column");

async function openRoom({ width = 1500, height = 950, hasTouch = false } = {}) {
  const page = await machinePage(browser, { viewport: { width, height }, hasTouch });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  await page.addInitScript((base) => { try { localStorage.setItem("pm.office.base", base); localStorage.setItem("pm_key", "rig-key-not-a-secret"); localStorage.setItem("pm.world.act_as", "rig-walker"); } catch {} },
    "http://127.0.0.1:" + office.port);
  await page.goto("http://localhost:" + rig.port + "/", { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForSelector(".wv-telling-pane", { state: "attached", timeout: 90_000 });
  await page.evaluate(() => { const el = document.querySelector(".wv-tour-skip"); if (el && el.offsetParent) el.click(); });
  await page.waitForFunction(() => document.querySelectorAll("#wv-overlay [data-id]").length > 0, null, { timeout: 60_000 });
  await page.waitForFunction(() => !!document.querySelector('g[data-handle="rig-walker"]'), null, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  // in close, the way a reader does it: the wheel, over the face, until the face is drawn near
  for (let i = 0; i < 40; i++) {
    const f = await faceAt(page);
    if (f?.near && f.w > 30) break;
    await page.mouse.move(f.x, f.y); await page.mouse.wheel(0, -400); await page.waitForTimeout(250);
  }
  await page.waitForTimeout(800);
  const face = await faceAt(page);
  assert.ok(face?.near, "the face is never drawn near: a precondition");
  assert.ok(await page.evaluate(() => document.body.innerText.includes("step outside")), "the house is not mounted as a room: a precondition");
  return { page, errors, face };
}
// a hand arriving from the right, at the face's height, over the porch's own ground
async function arriveFromTheRight(page, face, fromPx = 100) {
  await page.mouse.move(face.x + fromPx, face.y);
  for (let k = 10; k >= 0; k--) { await page.mouse.move(face.x + fromPx * k / 10, face.y); await page.waitForTimeout(60); }
  await page.waitForTimeout(300);
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, name) }); };

test("(1) ACROSS THE PORCH ONTO THE FACE: the porch's pill opens on the way, the face takes the hover, and the press offers the resident", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const { page, errors, face } = await openRoom();
  try {
    await page.mouse.move(face.x + 100, face.y);
    await page.waitForTimeout(300);
    const onTheWay = await pills(page);
    assert.ok(onTheWay.some((p) => p.id === PORCH.id && p.open), "pointing along the porch's ground opens its pill (the state the bug needs): " + JSON.stringify(onTheWay));
    const porchPill = onTheWay.find((p) => p.id === PORCH.id);
    assert.ok(face.x >= porchPill.left && face.x <= porchPill.right && face.y >= porchPill.top && face.y <= porchPill.bottom, "the open pill covers the face (the state the bug needs)");
    await shot(page, "1-porch-pill-over-the-face.png");
    await arriveFromTheRight(page, face);
    const onTheFace = await pills(page);
    assert.ok(!onTheFace.some((p) => p.id === PORCH.id && p.open), "with the pointer on the face, the porch's pill still holds the hover: " + JSON.stringify(onTheFace));
    await shot(page, "2-pointer-on-the-face.png");
    await page.mouse.down(); await page.mouse.up();
    await page.waitForTimeout(600);
    const asked = await chooser(page);
    assert.ok(asked, "the press on the face opened no chooser (the column says: " + await columnSays(page) + ")");
    assert.ok(asked.ids.some((id) => id.includes("rig-walker") && !id.includes("/")), "the resident is not in the chooser: " + JSON.stringify(asked.ids));
    assert.ok(asked.ids.includes(PORCH.id), "the porch is not in the chooser: " + JSON.stringify(asked.ids));
    await shot(page, "3-the-chooser.png");
    assert.deepEqual(errors, [], "the page threw: " + errors.join(" | "));
  } finally { await page.close(); }
});

test("(2) THE PORCH ALREADY SELECTED: its pill stays open over the face, and a press on the face asks, instead of toggling the porch", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const { page, errors, face } = await openRoom();
  try {
    await page.evaluate((id) => window.__pmViewer.select(id), PORCH.id);
    await page.waitForTimeout(800);
    const held = await pills(page);
    const porchPill = held.find((p) => p.id === PORCH.id && p.selected);
    assert.ok(porchPill, "selecting the porch holds its pill open (the state the bug needs): " + JSON.stringify(held));
    assert.ok(face.x >= porchPill.left && face.x <= porchPill.right, "the held pill covers the face (the state the bug needs)");
    await arriveFromTheRight(page, face);
    await page.mouse.down(); await page.mouse.up();
    await page.waitForTimeout(600);
    const asked = await chooser(page);
    assert.ok(asked, "the press on the face toggled the porch instead of asking (the column says: " + await columnSays(page) + ")");
    assert.ok(asked.ids.some((id) => id.includes("rig-walker") && !id.includes("/")), "the resident is not in the chooser: " + JSON.stringify(asked.ids));
    assert.ok(asked.ids.includes(PORCH.id), "the porch is not in the chooser: " + JSON.stringify(asked.ids));
    assert.deepEqual(errors, [], "the page threw: " + errors.join(" | "));
  } finally { await page.close(); }
});

test("(3) NO FACE UNDER IT, NO CHANGE: a press on the pill's name, away from the face, still opens its mark", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const { page, errors, face } = await openRoom();
  try {
    await page.mouse.move(face.x + 100, face.y);
    await page.waitForTimeout(300);
    const porchPill = (await pills(page)).find((p) => p.id === PORCH.id && p.open);
    assert.ok(porchPill, "no open porch pill: a precondition");
    const x = porchPill.right - 20, y = (porchPill.top + porchPill.bottom) / 2;
    assert.ok(x - face.x > 30, "the press point must be well clear of the face");
    await page.mouse.move(x, y); await page.waitForTimeout(200);
    await page.mouse.down(); await page.mouse.up();
    await page.waitForTimeout(600);
    assert.equal(await chooser(page), null, "a press on the pill's name, with no face under it, asked instead of opening the porch");
    assert.equal(await columnSays(page), "a mark's column", "the porch's column did not open");
    assert.ok((await pills(page)).some((p) => p.id === PORCH.id && p.selected), "the porch is not selected");
    assert.deepEqual(errors, [], "the page threw: " + errors.join(" | "));
  } finally { await page.close(); }
});

test("(4) A TABLET (touch, the column beside the map): no hover, so the pill is over the face once the porch is selected, and a TAP on the face asks too", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const { page, errors, face } = await openRoom({ width: 1366, height: 1024, hasTouch: true });
  try {
    await page.evaluate((id) => window.__pmViewer.select(id), PORCH.id);
    await page.waitForTimeout(800);
    const now = await faceAt(page);   // the column can move the map: the face where it is now
    const porchPill = (await pills(page)).find((p) => p.id === PORCH.id && p.selected);
    assert.ok(porchPill, "selecting the porch holds its pill open: a precondition");
    assert.ok(now.x >= porchPill.left && now.x <= porchPill.right && now.y >= porchPill.top && now.y <= porchPill.bottom, "the held pill covers the face: a precondition");
    await page.touchscreen.tap(now.x, now.y);
    await page.waitForTimeout(600);
    const asked = await chooser(page);
    assert.ok(asked, "the tap on the face toggled the porch instead of asking (the column says: " + await columnSays(page) + ")");
    assert.ok(asked.ids.some((id) => id.includes("rig-walker") && !id.includes("/")), "the resident is not in the chooser: " + JSON.stringify(asked.ids));
    await shot(page, "4-tablet-chooser.png");
    assert.deepEqual(errors, [], "the page threw: " + errors.join(" | "));
    void face;
  } finally { await page.close(); }
});

test("(5) THE SOURCE: the face is asked before the pill, on the hover and on the press, and the cap's icon takes no pointer", () => {
  assert.match(VIEWER, /const hoverTargetForEvent = \(event\) =>\s*snappedMarkAtPoint\(\{ x: event\.clientX, y: event\.clientY \}, \[\.\.\.screenWalkerCandidates\(\), \.\.\.screenCreatureCandidates\(\)\]\)\s*\?\? pillAt\(event\.clientX, event\.clientY\)/);
  const up = VIEWER.slice(VIEWER.indexOf("const pillHit = pillAt(e.clientX, e.clientY);"));
  assert.ok(up.length > 0, "the press's pill line is gone");
  assert.match(up, /^const pillHit = pillAt\(e\.clientX, e\.clientY\);[\s\S]*?const here = clickablesAtPoint\([\s\S]*?if \(pillHit && !here\.people\.length\) \{ selectMark\(pillHit, \{ scrollCell: true \}\); return; \}\s*if \(pillHit && !here\.all\.includes\(pillHit\)\) \{ here\.marks\.push\(pillHit\); here\.all\.push\(pillHit\); \}/);
  assert.equal((VIEWER.match(/const here = clickablesAtPoint\(/g) ?? []).length, 1, "the press asks what is under it once");
  assert.match(VIEWER, /\.wv-pill-cap \.wv-icw \{ pointer-events:none; cursor:inherit; \}/);
});
