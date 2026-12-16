// say-reply-route.test.mjs — POS-1602: the World page's real Reply route, and who the SAY sheet says spoke (the real viewer in a browser, an invented office).
//
// CrimsonLace, week 52 H6: the resident beside a human was named by raw handle, and so was a resident's own line, and "no Reply was found". Her pictures
// are the rail's SAY sheet and its heard list: receipts of what was just said, which have no Reply and are given none here. The Reply route is the
// conversation column: a press on a conversation's badge opens its reader (createCircleReader, canReply: canAct(), onReply: setReplyTarget), and a Reply
// there moves the ONE SAY sheet under that line (holdUnder). Every handle, name, place and word below is invented; nothing is a resident's.
//
//   1. desktop (1500 px): the badge, pressed with the pointer, opens the conversation; Reply on a line moves the same sheet from the rail to under it with
//      its draft and shoulder kept, and names the resident replied to by their name; Reply on another line moves it again; Clear sends it home to the rail;
//      a reply whose line is no longer drawn (another circle opened) sends it home; the draft is kept throughout; a line with no say id has no Reply
//   2. phone (390 px, touch): the same route by taps, with the voice kept; Clear stops replying and leaves the box in view where it is (the rail is not
//      shown on a phone); a line no longer drawn hands it back home, as on a desktop
//   3. a Spectator, and a reader signed out, are offered no Reply and no sheet
//   4. one human say ("yourself") from under a line goes through the flat say door (`human: true`, `with`, that line's id: the Site's Conversations box's
//      body; POS-1602's corrected route, the apex granting no human say), and the heard lines name a resident author and the companion a human's line
//      recorded by their names, a human by the name the office served, a resident the page has no name for by handle
//   5. the resident's own voice goes through the apex, unchanged; a human say the office refuses is drawn as refused and is never retried elsewhere
//   6. either door's answer is handled once, as the apex's always was: the creatures it served shown, the held reads asked again once; a refusal moves
//      nothing. The SAY receipt names who heard it as the heard lines do (4, 5)
//
// The browser is CI's (suite.yml installs playwright); a box without it skips by name. POS1602_SHOTS=<folder> saves the pictures.

import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createServer as createHttp } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { townRegionMarks } from "../spectator/viewer.mjs";
import { machineContext, NO_PLAYWRIGHT } from "./page-machine.mjs";
import { TABLE, roomFind, circle50101 } from "./circle-reader-fixtures.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = process.env.POS1602_SHOTS ?? null;   // a folder for the local pictures, never a prod page

const PLAYWRIGHT_PATHS = ["playwright"];
async function loadChromium() {
  for (const spec of PLAYWRIGHT_PATHS) {
    try { return (await import(spec)).chromium; } catch { /* try the next */ }
  }
  return null;
}
const freePort = () => new Promise((resolve, reject) => {
  const probe = createServer();
  probe.on("error", reject);
  probe.listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
});
const CLEANUP = [];
after(() => { for (const stop of CLEANUP.reverse()) { try { stop(); } catch { /* already gone */ } } });

// ── the invented town ──────────────────────────────────────────────────────
const ACTOR = "rig-actor", MATE = "rig-mate";
// the Act As stands on a placed parcel the record chose, as tools/act-as-town-bodies.test.mjs stands its reader (derived, never pinned)
const SERVED = JSON.parse(readFileSync(join(ROOT, "WORLD/world-state.json"), "utf8"));
const HOUSE = SERVED.marks.filter((m) => m?.kind === "parcel" && m.at && Number.isFinite(m.at.x))
  .find((m) => m.at.x > -1500 && m.at.x < 4000 && m.at.y > -2800 && m.at.y < 7000) ?? null;
const STAND = { x: HOUSE?.at?.x ?? 0, y: HOUSE?.at?.y ?? 0 };
const ROOM = roomFind().find.room;
// the residents' record the page reads (residents-meta): the fixtures' speakers and the household, by invented names; "noe" has none
const META = {
  generated: "2026-12-14T00:00:00Z",
  residents: {
    [ACTOR]: { name: "Rig Actor", color: "#d65f3f", household: "Rig House" },
    [MATE]: { name: "Rig Mate", color: "#3fa7d6", household: "Rig House" },
    pica: { name: "Pica Marlowe", color: "#a05fd6" },
    seth: { name: "Seth Arden", color: "#5fd68a" },
    liv: { name: "Liv Tamsin", color: "#d6c25f" },
  },
};
const READ = {
  handle: ACTOR,
  standpoint: { ...STAND, name: "the rig's standpoint", stance: "embodied" },
  within: [], nearby: [], records: Object.fromEntries(townRegionMarks(SERVED.marks).map((m) => [m.id, m])),
  telling: "The rig's air is clear.",
  present: { residents: [] },
  // the law grants `say` here, so the rail offers it (actionPalette: served, and this viewer has its door)
  actions: [{ action: "say", dispatches_to: "world_say", grant: "yours", class: "say", blurb: "say something where you stand" }],
  // the bare read beside a resident (shoulderReadRequest): where they stand, in the office's place words
  you: { here: "Cave Interior", at: { ...STAND } },
};
// the room as the map's list holds it, at the standpoint, so its badge is on the opening view
const THREAD = {
  id: ROOM.id, place: ROOM.place, at: { x: STAND.x + 40, y: STAND.y + 20 }, extent: { x0: STAND.x + 30, y0: STAND.y + 10, x1: STAND.x + 50, y1: STAND.y + 30 },
  aboard: false, live: true, voice_count: 14, participants: ROOM.participants, started: ROOM.started, latest: ROOM.latest,
  voices: TABLE.slice(-3).map((l) => ({ handle: l.handle, said: l.said, at: l.at })),
};
// the room read: the fixture's three top circles, and one served line the office gave no say id (a stub with nothing to reply to)
const roomBody = () => {
  const r = roomFind();
  r.find.circles.elsewhere.push({ circle: "not-an-id", handle: "noe", opener: "a line the office kept without a say id", says: 1, people: 1, started: ROOM.latest, latest: ROOM.latest, read: null });
  return r;
};
// circle 50107 whole, so opening it leaves a reply held on 50101 with no line to stand under
const circle50107 = () => ({
  find: {
    circle: 50107, history: "complete", source: "record", room: ROOM,
    circle_read: {
      circle: 50107, path: [50107], says: 3, people: 2,
      lines: [{ ...TABLE[6], depth: 0 }, { ...TABLE[7], depth: 1 }, { ...TABLE[8], depth: 2 }],
      next: null, complete: true, budget: { bytes: 8192, used: 1200 },
    },
    sparks: null,
  },
});
// what the say verb answers (the flat door's whole body; the apex's `result`, which apexAct flattens): a resident's own line, a human's line beside a
// resident, a resident the page has no name for. `last` is the line just said, by whoever said it.
const SAY_ID = 70001;
// A say whose words name the moth is answered by it, as the Office's perceived wrapper answers any act a creature's ring holds (act-watch.mjs §
// perceived; `say` is a ring verb): its `creatures` on the say verb's own body, so the flat door's answer carries them bare and the apex's inside `result`.
// The moth has no token on this page, so the existing off-page note is what shows it.
const MOTH_LINE = "The Borrowed-Hand Moth turns its paper glove toward the voice.";
const creaturesFor = (text) => (/moth/i.test(String(text ?? "")) ? { creatures: [{ id: "rig-moth", kind: "moth", line: MOTH_LINE }] } : {});
const sayResult = ({ text = "", replyTo, last }) => ({
  ...creaturesFor(text),
  spoke: true, where: { place: "Cave Interior", x: STAND.x, y: STAND.y }, listeners: [MATE],
  said: { id: SAY_ID, ...(replyTo !== undefined ? { reply_to: replyTo } : {}) },
  voices: [
    { handle: MATE, standing: "resident", said: "The lamp is lit.", distance: "4 m", ago: "1 min ago" },
    { handle: "noe", standing: "resident", said: "Evening.", distance: "9 m", ago: "1 min ago" },
    { ...last, said: text, distance: "0 m", ago: "just now" },
  ],
});
const HUMAN_LINE = (beside) => ({ handle: "rig-person", standing: "human", speaker: "the human of Rig House", pronouns: "they/them", beside });
// THE OFFICE'S TWO DOORS, as Office 70a078fe keeps them (Rivet's read on POS-1602): the apex grants a resident's say and no human's; the flat say door
// takes a signed-in human's say beside one of the household's residents (`human: true`, `with`). A flat say whose words are REFUSE is refused (422),
// to see that a refusal is shown and never retried through the other door.
const HUMAN_REFUSED_AT_APEX = { error: "bounce", defect: "`say` isn't yours here: no class mark in reach grants it to the human", hint: "nothing was said" };
const answerSay = (door, body, authorized) => {
  if (!authorized) return [401, { error: "bounce", defect: "a voice needs a key" }];
  if (door === "/world/apex") {
    if (body?.do !== "say") return [422, { error: "bounce", defect: "not a say" }];
    if (body.as === "human") return [403, HUMAN_REFUSED_AT_APEX];
    if (![ACTOR, MATE].includes(body.handle)) return [403, { error: "bounce", defect: "not one of your residents" }];
    return [200, { did: "say", result: sayResult({ text: body.args?.text, replyTo: body.args?.reply_to, last: { handle: body.handle, standing: "resident" } }) }];
  }
  if (body?.human !== true || ![ACTOR, MATE].includes(body.with)) return [422, { error: "bounce", defect: "a human speaks beside one of the household's residents (with)" }];
  if (body.text === "REFUSE") return [422, { error: "bounce", defect: "the office refused this say", hint: "nothing was said" }];
  return [200, sayResult({ text: body.text, replyTo: body.reply_to, last: HUMAN_LINE(body.with) })];
};

const OFFICE = { says: [], takes: 0 };   // takes: the held-read refresh an answered act asks for (loadHands, fresh), counted
async function bootStubOffice() {
  const port = await freePort();
  const srv = createHttp((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1:" + port);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    const send = (b, code = 200) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(b)); };
    if ((url.pathname === "/world/apex" || url.pathname === "/world/say") && req.method === "POST") {
      let raw = "";
      req.on("data", (c) => { raw += c; });
      req.on("end", () => {
        let body = null;
        try { body = JSON.parse(raw); } catch { /* recorded as null */ }
        const authorized = /^Bearer \S+/.test(String(req.headers.authorization ?? ""));
        OFFICE.says.push({ door: url.pathname, body, authorized });
        const [code, answer] = answerSay(url.pathname, body, authorized);
        send(answer, code);
      });
      return;
    }
    if (url.pathname === "/ops/whoami") return send({ principal: false, household: "rig-house", handles: [ACTOR, MATE] });
    if (url.pathname === "/world/my-marks") return send({ drafts: [], docket: [], published: [], backed: [], counts: { drafts: 0, docket: 0, published: 0, backed: 0 }, complete: true });
    if (url.pathname === "/world/apex") { if (url.searchParams.get("read") === "take") OFFICE.takes += 1; return send(READ); }
    if (url.pathname === "/world/present") return send({ at: 187.5, residents: [] });
    if (url.pathname === "/world/walkers") return send({ at: 187.5, walkers: [], standing: [{ handle: ACTOR, x: STAND.x, y: STAND.y, standing: true }] });
    if (url.pathname === "/world/conversations") {
      if (url.searchParams.get("room") === ROOM.id) return send(roomBody());
      if (url.searchParams.get("circle") === "50101") return send(circle50101());
      if (url.searchParams.get("circle") === "50107") return send(circle50107());
      if (url.searchParams.has("room") || url.searchParams.has("circle")) return send({ error: "bounce", defect: "no such conversation in the rig" }, 422);
      return send({ now: ROOM.latest, earshot_m: 45, fade_minutes: 20, hearable_since: "2026-11-14T00:00:00.000Z", close_minutes: null, live: [THREAD], closed: [] });
    }
    send({ error: "bounce", defect: "no such door in the rig" }, 404);
  });
  await new Promise((resolve) => srv.listen(port, "127.0.0.1", resolve));
  CLEANUP.push(() => srv.close());
  return { port };
}
// the atlas the map's sheet is read from, as tools/act-as-town-bodies.test.mjs stubs it: one dark sheet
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
  const proc = spawn(process.execPath, [join(ROOT, "spectator", "server.mjs")], { cwd: ROOT, env: { ...process.env, PORT: String(port), ATLAS_ORIGIN: "http://127.0.0.1:" + atlasPort }, stdio: ["ignore", "pipe", "pipe"] });
  CLEANUP.push(() => proc.kill());
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the rig did not announce itself in 30s")), 30_000);
    proc.stdout.on("data", (b) => { if (String(b).includes("localhost:" + port)) { clearTimeout(timer); resolve(); } });
    proc.on("exit", (code) => { clearTimeout(timer); reject(new Error("the rig exited " + code + " before serving")); });
  });
  return { port };
}

let chromium = null, rig = null, browser = null, office = null;
before(async () => {
  chromium = await loadChromium();
  if (!chromium) return;
  const atlas = await bootStubAtlas();
  [rig, office] = await Promise.all([bootRig(atlas.port), bootStubOffice()]);
  browser = await chromium.launch();
  CLEANUP.push(() => browser.close());
});
const skipReason = `${NO_PLAYWRIGHT}: playwright is absent, so the World page's Reply route goes unguarded: run npm ci here (playwright is this package's devDependency)`;

const DESKTOP = { viewport: { width: 1500, height: 950 } };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
/** a fresh page on the real viewer; actAs: a resident, "__spectator__", or null (signed out) */
async function openViewer({ device = DESKTOP, actAs = ACTOR, meta = META, blockFonts = false } = {}) {
  const ctx = await machineContext(browser, device);
  const page = await ctx.newPage();
  page.once("close", () => { ctx.close().catch(() => {}); });
  page.__errors = [];
  page.on("pageerror", (e) => page.__errors.push(e.message.slice(0, 200)));
  await page.route("**/world-engine/residents-meta.json", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(meta) }));
  if (blockFonts) await page.route(/\.(woff2?|ttf|otf)(\?|$)/, (route) => route.abort());   // the fallback faces draw the page (POS-1612)
  await page.addInitScript((base) => { try { localStorage.setItem("pm.office.base", base); } catch {} }, "http://127.0.0.1:" + office.port);
  if (actAs) {
    await page.addInitScript(() => { try { localStorage.setItem("pm_key", "rig-key-not-a-secret"); } catch {} });
    await page.addInitScript((h) => { try { localStorage.setItem("pm.world.act_as", h); } catch {} }, actAs);
  }
  await page.goto("http://localhost:" + rig.port + "/", { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForSelector(".wv-telling-pane", { state: "attached", timeout: 90_000 });
  await page.evaluate(() => { const el = document.querySelector(".wv-tour-skip"); if (el && el.offsetParent) el.click(); });
  await page.waitForFunction(() => !!window.__pmViewer, null, { timeout: 60_000 });
  await waitOr(page, (id) => !!document.querySelector(`[data-convo="${id}"] .wv-convo-disc`), ROOM.id, 30_000);
  if (actAs && actAs !== "__spectator__") await page.waitForFunction(() => !!document.querySelector('.wv-actions:not([hidden]) [data-action-verb="say"]') || window.matchMedia("(max-width:720px)").matches, null, { timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(1000);
  return page;
}
/** what the page shows when a wait times out, so a red says why */
const pageNow = (page) => page.evaluate(() => ({
  badges: [...document.querySelectorAll("[data-convo]")].map((g) => g.getAttribute("data-convo")),
  layer: (() => { const l = document.querySelector("#wv-convo-layer"); return l ? { display: l.style.display, kids: l.childElementCount } : null; })(),
  map: !!document.querySelector(".wv-minimap > svg"), tier: document.querySelector("#wv-overlay")?.getAttribute("data-tier") ?? null,
  column: (() => { const c = document.querySelector(".wv-homecol"); return c ? { hidden: c.hidden, text: c.textContent.slice(0, 300), reader: c.querySelector("[data-circle-reader]")?.getAttribute("data-state") ?? null } : null; })(),
  actions: (() => { const a = document.querySelector(".wv-actions"); return a ? { hidden: a.hidden, verbs: [...a.querySelectorAll("[data-action-verb]")].map((b) => b.dataset.actionVerb), note: a.querySelector(".wv-actions-note")?.textContent ?? "" } : null; })(),
  choose: [...document.querySelectorAll("[data-choose]")].map((b) => b.getAttribute("data-choose")),
})).catch((e) => ({ unreadable: e.message }));
const waitOr = async (page, fn, arg, timeout) => {
  try { await page.waitForFunction(fn, arg, { timeout }); }
  catch (e) { throw new Error(`${e.message.split("\n")[0]} — the page: ${JSON.stringify(await pageNow(page))} — errors: ${JSON.stringify(page.__errors)}`); }
};
const shot = async (page, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, name + ".png") }); } };

/** a real press where the element is on screen: the pointer on a desktop, a tap on a phone (never a dispatched event) */
async function press(page, selector, { phone = false } = {}) {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  assert.ok(box, `${selector} is on the page to press`);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (phone) await page.touchscreen.tap(x, y);
  else { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up(); }
}
/** the badge's own disc, pressed: the conversation opens in the column, its reader drawing the room's circles */
async function openConversation(page, { phone = false } = {}) {
  const disc = await page.evaluate((id) => { const r = document.querySelector(`[data-convo="${id}"] .wv-convo-disc`)?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, inView: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth } : null; }, ROOM.id);
  assert.ok(disc?.inView, "the conversation's badge is on the opening view: " + JSON.stringify(disc));
  if (phone) await page.touchscreen.tap(disc.x, disc.y);
  else { await page.mouse.move(disc.x, disc.y); await page.mouse.down(); await page.mouse.up(); }
  // a contested point (a body or a mark under the badge) offers the existing chooser first, as for any mark; its row is the same route
  // (tools/conversation-pages.test.mjs test 7)
  await page.waitForFunction((id) => !!document.querySelector(".wv-homecol:not([hidden]) [data-circle-reader]") || !!document.querySelector(`[data-choose="convo:${id}"]`), ROOM.id, { timeout: 10_000 }).catch(() => {});
  if (await page.$(`[data-choose="convo:${ROOM.id}"]`)) await press(page, `[data-choose="convo:${ROOM.id}"]`, { phone });
  await waitOr(page, () => !!document.querySelector('.wv-homecol:not([hidden]) [data-circle-reader] [data-circle-stub]'), null, 20_000);
}
/** where the one SAY sheet is, and what it holds */
const sheetState = (page) => page.evaluate(() => {
  const sheets = [...document.querySelectorAll(".wv-say-sheet")];
  const s = sheets[0] ?? null;
  if (!s) return { count: 0 };
  const r = s.getBoundingClientRect();
  const reply = s.querySelector(".wv-say-reply");
  return {
    count: sheets.length,
    same: !!window.__pos1602Sheet && s === window.__pos1602Sheet,
    home: !!s.parentElement?.matches(".wv-actions-host"),
    under: s.closest("[data-circle-reader] [data-say]")?.getAttribute("data-say") ?? null,
    inColumn: !!s.closest(".wv-homecol"),
    shown: typeof s.checkVisibility === "function" ? s.checkVisibility() : !!s.offsetParent,
    onScreen: r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
    draft: s.querySelector(".wv-say-text")?.value ?? null,
    voice: s.querySelector('.wv-say-who-opt[aria-pressed="true"]')?.dataset.sayVoice ?? null,
    beside: s.querySelector(".wv-say-shoulder-pick")?.value ?? null,
    replying: reply && !reply.hidden ? reply.querySelector(".wv-say-reply-text")?.textContent ?? "" : null,
  };
});
const markSheet = (page) => page.evaluate(() => { window.__pos1602Sheet = document.querySelector(".wv-say-sheet"); return !!window.__pos1602Sheet; });
const replyButtons = (page) => page.evaluate(() => [...document.querySelectorAll(".wv-homecol [data-circle-reader] .cr-reply")].map((b) => b.getAttribute("data-reply")));
const linesWithoutId = (page) => page.evaluate(() => [...document.querySelectorAll('.wv-homecol [data-circle-reader] li[data-say=""], .wv-homecol [data-circle-reader] li[data-say-plain]')]
  .map((li) => ({ said: li.querySelector(".cr-said")?.textContent ?? "", reply: !!li.querySelector(":scope > .cr-reply") })));

test("1. desktop: the badge opens the conversation; Reply moves the one sheet under the line with its draft and shoulder; Clear and a lost line send it home", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const page = await openViewer();
  // the sheet as the rail opens it, with a draft and a companion who is not the Act As
  await press(page, '.wv-actions [data-action-verb="say"]');
  await page.waitForSelector(".wv-say-sheet .wv-say-text", { timeout: 10_000 });
  assert.ok(await markSheet(page));
  await page.locator(".wv-say-sheet .wv-say-text").click();
  await page.keyboard.type("a draft that travels");
  await page.locator(".wv-say-sheet .wv-say-shoulder-pick").selectOption(MATE);
  let s = await sheetState(page);
  assert.deepEqual([s.home, s.draft, s.voice, s.beside, s.replying], [true, "a draft that travels", "human", MATE, null], "the sheet starts at home, in the rail: " + JSON.stringify(s));
  await shot(page, "desktop-1-rail-sheet");

  await openConversation(page);
  assert.deepEqual((await replyButtons(page)).sort(), ["50101", "50107", "50114"], "every served top statement with a say id has a Reply, and only those");
  const plain = await linesWithoutId(page);
  assert.ok(plain.some((l) => /without a say id/.test(l.said)), "the stub with no say id is drawn: " + JSON.stringify(plain));
  assert.ok(plain.every((l) => !l.reply), "and has no Reply");
  await shot(page, "desktop-2-column-open");

  await press(page, '.wv-homecol .cr-reply[data-reply="50101"]');
  await page.waitForFunction(() => document.querySelector(".wv-say-sheet")?.closest("[data-circle-reader] [data-say]")?.getAttribute("data-say") === "50101", null, { timeout: 10_000 }).catch(() => {});
  s = await sheetState(page);
  assert.equal(s.count, 1, "one sheet, never a second");
  assert.ok(s.same, "the SAME sheet node moved: " + JSON.stringify(s));
  assert.deepEqual([s.under, s.inColumn, s.home], ["50101", true, false], "under the pressed line, in the column");
  assert.ok(s.shown && s.onScreen, "and in view there");
  assert.deepEqual([s.draft, s.voice, s.beside], ["a draft that travels", "human", MATE], "the draft, the voice and the companion came with it");
  assert.equal(s.replying, "replying to Pica Marlowe: Welcome, everyone! Sorbet's on the counter…", "the resident replied to, by their name");
  await shot(page, "desktop-3-reply-under-line");

  await press(page, '.wv-homecol .cr-reply[data-reply="50107"]');
  await page.waitForFunction(() => document.querySelector(".wv-say-sheet")?.closest("[data-circle-reader] [data-say]")?.getAttribute("data-say") === "50107", null, { timeout: 10_000 }).catch(() => {});
  s = await sheetState(page);
  assert.deepEqual([s.count, s.same, s.under, s.draft, s.beside], [1, true, "50107", "a draft that travels", MATE], "Reply on another line moves it again: " + JSON.stringify(s));
  assert.match(s.replying ?? "", /^replying to noe: Anyone heading/, "a resident the page holds no name for, by handle");

  await press(page, ".wv-say-sheet .wv-say-reply-clear");
  await page.waitForFunction(() => !!document.querySelector(".wv-say-sheet")?.parentElement?.matches(".wv-actions-host"), null, { timeout: 10_000 }).catch(() => {});
  s = await sheetState(page);
  assert.deepEqual([s.count, s.same, s.home, s.under, s.replying], [1, true, true, null, null], "Clear: the same sheet is home in the rail, replying to nobody: " + JSON.stringify(s));
  assert.deepEqual([s.draft, s.beside], ["a draft that travels", MATE], "with its draft and companion");
  await shot(page, "desktop-4-clear-home");

  await press(page, '.wv-homecol .cr-reply[data-reply="50101"]');
  await page.waitForFunction(() => document.querySelector(".wv-say-sheet")?.closest("[data-circle-reader] [data-say]")?.getAttribute("data-say") === "50101", null, { timeout: 10_000 }).catch(() => {});
  assert.equal((await sheetState(page)).under, "50101");
  await press(page, '.wv-homecol [data-circle-open="50107"]');
  await waitOr(page, () => !!document.querySelector('.wv-homecol [data-circle-reader][data-state="circle"] li[data-say="50107"]'), null, 10_000);
  await page.waitForFunction(() => !!document.querySelector(".wv-say-sheet")?.parentElement?.matches(".wv-actions-host"), null, { timeout: 10_000 }).catch(() => {});
  s = await sheetState(page);
  assert.deepEqual([s.count, s.same, s.home, s.under], [1, true, true, null], "its line no longer drawn, the same sheet went home: " + JSON.stringify(s));
  assert.deepEqual([s.draft, s.beside], ["a draft that travels", MATE], "with its draft and companion");
  assert.ok(!(await replyButtons(page)).includes("50101") && (await replyButtons(page)).includes("50107"), "the circle opened is 50107's, with its own Reply");
  await shot(page, "desktop-5-lost-line-home");
  assert.deepEqual(page.__errors, [], "no page errors");
  await page.close();
});

test("2. phone: the badge, tapped, opens the conversation; Reply moves the one sheet under the line with its voice and draft; Clear leaves it in view; a lost line sends it home", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const page = await openViewer({ device: PHONE });
  assert.equal((await sheetState(page)).count, 0, "no sheet open yet (the rail is not the phone's)");
  await openConversation(page, { phone: true });
  await shot(page, "phone-1-column-open");
  assert.deepEqual((await replyButtons(page)).sort(), ["50101", "50107", "50114"], "the phone reader offers Reply on every served top statement with a say id");

  await press(page, '.wv-homecol .cr-reply[data-reply="50101"]', { phone: true });
  await page.waitForFunction(() => document.querySelector(".wv-say-sheet")?.closest("[data-circle-reader] [data-say]")?.getAttribute("data-say") === "50101", null, { timeout: 10_000 }).catch(() => {});
  let s = await sheetState(page);
  assert.deepEqual([s.count, s.under, s.inColumn], [1, "50101", true], "a Reply opens the one sheet under the line, in the column: " + JSON.stringify(s));
  assert.ok(s.shown, "and it is shown there");
  assert.equal(s.replying, "replying to Pica Marlowe: Welcome, everyone! Sorbet's on the counter…");
  assert.ok(await markSheet(page));
  await press(page, ".wv-say-sheet .wv-say-who-opt:nth-child(2)", { phone: true });   // "as Rig Actor": the Act As resident's own voice
  await press(page, ".wv-say-sheet .wv-say-text", { phone: true });
  await page.keyboard.type("typed on a phone");
  s = await sheetState(page);
  const voice = s.voice;
  assert.notEqual(voice, "human", "the Act As resident's own voice was chosen");
  await shot(page, "phone-2-reply-under-line");

  await press(page, '.wv-homecol .cr-reply[data-reply="50107"]', { phone: true });
  await page.waitForFunction(() => document.querySelector(".wv-say-sheet")?.closest("[data-circle-reader] [data-say]")?.getAttribute("data-say") === "50107", null, { timeout: 10_000 }).catch(() => {});
  s = await sheetState(page);
  assert.deepEqual([s.count, s.same, s.under, s.draft, s.voice], [1, true, "50107", "typed on a phone", voice], "Reply on another line moves the same sheet, its draft and voice kept: " + JSON.stringify(s));
  assert.ok(s.shown, "in view");

  await press(page, ".wv-say-sheet .wv-say-reply-clear", { phone: true });
  await page.waitForTimeout(300);
  s = await sheetState(page);
  assert.deepEqual([s.count, s.same, s.replying, s.draft, s.voice], [1, true, null, "typed on a phone", voice], "Clear stops replying; the draft and voice are kept: " + JSON.stringify(s));
  assert.ok(s.shown, "and the box stays in view, where it was (a phone does not show the rail): " + JSON.stringify(s));
  await shot(page, "phone-3-clear-stays");

  await press(page, '.wv-homecol .cr-reply[data-reply="50101"]', { phone: true });
  await page.waitForFunction(() => document.querySelector(".wv-say-sheet")?.closest("[data-circle-reader] [data-say]")?.getAttribute("data-say") === "50101", null, { timeout: 10_000 }).catch(() => {});
  assert.equal((await sheetState(page)).under, "50101");
  await press(page, '.wv-homecol [data-circle-open="50107"]', { phone: true });
  await waitOr(page, () => !!document.querySelector('.wv-homecol [data-circle-reader][data-state="circle"] li[data-say="50107"]'), null, 10_000);
  await page.waitForTimeout(300);
  s = await sheetState(page);
  assert.deepEqual([s.count, s.same, s.home, s.under, s.draft, s.voice], [1, true, true, null, "typed on a phone", voice], "its line no longer drawn, the same sheet went home with its draft: " + JSON.stringify(s));
  await shot(page, "phone-4-lost-line-home");
  assert.deepEqual(page.__errors, [], "no page errors");
  await page.close();
});

test("3. a Spectator and a reader signed out are offered no Reply and no sheet", async (t) => {
  if (!chromium) return t.skip(skipReason);
  for (const actAs of ["__spectator__", null]) {
    const page = await openViewer({ actAs });
    await openConversation(page);
    await page.waitForFunction(() => document.querySelectorAll(".wv-homecol [data-circle-reader] [data-circle-stub]").length >= 3, null, { timeout: 10_000 });
    assert.deepEqual(await replyButtons(page), [], `${actAs ?? "signed out"}: no Reply in the reader`);
    assert.equal(await page.evaluate(() => !!document.querySelector('.wv-actions:not([hidden]) [data-action-verb="say"]')), false, `${actAs ?? "signed out"}: the rail offers no say`);
    assert.equal((await sheetState(page)).count, 0, `${actAs ?? "signed out"}: no sheet`);
    if (actAs) await shot(page, "desktop-6-spectator-no-reply");
    assert.deepEqual(page.__errors, [], "no page errors");
    await page.close();
  }
});

const heardLines = (page) => page.evaluate(() => [...document.querySelectorAll(".wv-say-sheet .wv-say-heard .wv-say-voice")]
  .map((p) => ({ name: p.querySelector("b")?.textContent, title: p.querySelector("b")?.getAttribute("title"), beside: p.querySelector(".wv-quiet")?.textContent ?? "" })));
const answerOf = (page) => page.evaluate(() => { const a = document.querySelector(".wv-say-sheet .wv-act-answer"); return a && !a.hidden ? { cls: a.className, text: a.textContent } : null; });
/** type the words into the one sheet and press "say it"; wait for the office's answer to be drawn */
async function sayIt(page, words) {
  await page.locator(".wv-say-sheet .wv-say-text").click();
  await page.keyboard.type(words);
  await press(page, ".wv-say-sheet .wv-say-send");
  await waitOr(page, () => { const a = document.querySelector(".wv-say-sheet .wv-act-answer"); return !!a && !a.hidden && !/carrying it/.test(a.textContent); }, null, 10_000);
}

test("4. yourself, from under a line: ONE say through the flat say door (human, with, that line's id), and the heard lines say residents by name, a human as served, an unnamed resident by handle", async (t) => {
  if (!chromium) return t.skip(skipReason);
  OFFICE.says.length = 0;
  const page = await openViewer();
  await openConversation(page);
  await press(page, '.wv-homecol .cr-reply[data-reply="50101"]');
  await page.waitForFunction(() => document.querySelector(".wv-say-sheet")?.closest("[data-circle-reader] [data-say]")?.getAttribute("data-say") === "50101", null, { timeout: 10_000 });
  await page.locator(".wv-say-sheet .wv-say-shoulder-pick").selectOption(MATE);
  await sayIt(page, "Is the sorbet still out?");
  assert.deepEqual(OFFICE.says, [{ door: "/world/say", body: { human: true, with: MATE, text: "Is the sorbet still out?", reply_to: 50101 }, authorized: true }],
    "one say, through the flat say door, signed in, beside the chosen resident, replying to exactly the served id; nothing through the apex");
  assert.match((await answerOf(page))?.cls ?? "", /success/, "the office's answer drawn as a say that landed: " + JSON.stringify(await answerOf(page)));
  assert.equal((await answerOf(page))?.text, "said at Cave Interior · 1 in earshot: Rig Mate", "who heard it, by name (the office's listener is rig-mate)");
  const heard = await heardLines(page);
  assert.deepEqual(heard.map((h) => h.name), ["Rig Mate", "noe", "the human of Rig House"], "a resident author by name, an unnamed resident by handle, a human as the office served: " + JSON.stringify(heard));
  assert.match(heard[2].beside, /^· beside Rig Mate —/, "the companion the human's line recorded, by name");
  assert.equal(heard[2].title, "they/them", "the human's served pronouns, on the name's hover");
  assert.ok(!/beside/.test(heard[0].beside) && !/beside/.test(heard[1].beside), "a resident's own line has no beside part");
  const s = await sheetState(page);
  assert.deepEqual([s.replying, s.draft], [null, ""], "a reply is answered once: the sheet is clear for the next say");
  await shot(page, "desktop-7-heard-names");
  assert.deepEqual(page.__errors, [], "no page errors");
  await page.close();
});

test("5. the resident's own voice still goes through the apex, unchanged; a human say the office refuses is shown as refused and never sent again through the other door", async (t) => {
  if (!chromium) return t.skip(skipReason);
  OFFICE.says.length = 0;
  const page = await openViewer();
  await press(page, '.wv-actions [data-action-verb="say"]');
  await page.waitForSelector(".wv-say-sheet .wv-say-text", { timeout: 10_000 });
  await press(page, '.wv-say-sheet .wv-say-who-opt:nth-child(2)');   // "as Rig Actor"
  await sayIt(page, "Evening, all.");
  assert.deepEqual(OFFICE.says, [{ door: "/world/apex", body: { do: "say", args: { text: "Evening, all." }, handle: ACTOR }, authorized: true }], "the resident's say: the apex envelope it always was");
  assert.match((await answerOf(page))?.cls ?? "", /success/);
  assert.equal((await answerOf(page))?.text, "said at Cave Interior · 1 in earshot: Rig Mate", "the resident's receipt names who heard it too");
  assert.equal((await heardLines(page)).at(-1)?.name, "Rig Actor", "the resident's own line, by their name");

  OFFICE.says.length = 0;
  await press(page, '.wv-say-sheet .wv-say-who-opt:nth-child(1)');   // "yourself"
  await sayIt(page, "REFUSE");
  assert.deepEqual(OFFICE.says.map((r) => r.door), ["/world/say"], "one request, at the flat door: no retry through the apex, no other sender");
  const refused = await answerOf(page);
  assert.match(refused?.cls ?? "", /refusal/, "drawn as a refusal: " + JSON.stringify(refused));
  assert.match(refused?.text ?? "", /the office refused this say — nothing was said/, "in the office's own words");
  assert.equal((await sheetState(page)).draft, "REFUSE", "the words stay in the box to try again");
  assert.deepEqual(page.__errors, [], "no page errors");
  await page.close();
});

/** the held-read refreshes the page asked for since `from`, once they have stopped arriving (a refresh is asked after the answer is drawn) */
async function takesSince(from) {
  let last = -1;
  for (let i = 0; i < 20 && OFFICE.takes !== last; i++) { last = OFFICE.takes; await new Promise((r) => setTimeout(r, 250)); }
  return OFFICE.takes - from;
}
const creatureNoteOf = (page) => page.evaluate(() => { const n = document.querySelector(".wv-creature-note"); return n ? { text: n.textContent, shown: n.classList.contains("show") } : null; });

test("6. an act's answer is handled once through either door: the creatures a human's flat say served are shown as a resident's apex say's are, the held reads asked again once, and a refusal moves nothing", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const page = await openViewer();
  await press(page, '.wv-actions [data-action-verb="say"]');
  await page.waitForSelector(".wv-say-sheet .wv-say-text", { timeout: 10_000 });
  OFFICE.says.length = 0;
  let from = OFFICE.takes + await takesSince(OFFICE.takes);   // whatever the boot asked has landed

  await sayIt(page, "Did the moth come back?");                 // "yourself", through the flat say door
  assert.deepEqual(OFFICE.says.map((r) => r.door), ["/world/say"]);
  assert.deepEqual(await creatureNoteOf(page), { text: MOTH_LINE, shown: true }, "the creature the flat answer served is shown by the existing note");
  assert.equal(await takesSince(from), 1, "the held reads are asked again once for the human's say (twice would be the answer handled twice; none, not handled)");

  await page.evaluate(() => { document.querySelector(".wv-creature-note").textContent = ""; });   // the instrument's reset: the next say must write it again
  from = OFFICE.takes;
  await press(page, ".wv-say-sheet .wv-say-who-opt:nth-child(2)");   // "as Rig Actor"
  await sayIt(page, "The moth again.");
  assert.deepEqual(OFFICE.says.map((r) => r.door), ["/world/say", "/world/apex"]);
  assert.deepEqual(await creatureNoteOf(page), { text: MOTH_LINE, shown: true }, "the resident's apex answer, as it always was");
  assert.equal(await takesSince(from), 1, "and the held reads once for it");

  await page.evaluate(() => { document.querySelector(".wv-creature-note").textContent = ""; });
  from = OFFICE.takes;
  await press(page, ".wv-say-sheet .wv-say-who-opt:nth-child(1)");   // "yourself"
  await sayIt(page, "REFUSE");
  assert.deepEqual(OFFICE.says.map((r) => r.door), ["/world/say", "/world/apex", "/world/say"], "one request for the refused say, no retry");
  assert.equal((await creatureNoteOf(page))?.text, "", "a refusal shows no creature");
  assert.equal(await takesSince(from), 0, "and asks nothing again: a refusal moved nothing");
  assert.deepEqual(page.__errors, [], "no page errors");
  await page.close();
});

// ── POS-1612: the companion chooser keeps to its sheet ─────────────────────
// A native select is as wide as its longest option: with a long resident name it ran out of the SAY sheet (478 px of content in a 383 px sheet at
// 1440, the H6 receipt check's measurement, Site pictures @ e3b97ef6). The names are the H1 name-fit fixture's (Site test/conversations-name-fit-
// browser.test.mjs, POS-1594): a spaced 83-character name and an unbroken 64-character one, given to rig-mate in the residents record the page reads.
const LONG_COMPANIONS = {
  spaced: "Wilhelmina Theodora Augustina Cavendish-Montgomery of the Upper Lantern Quay – Poet",
  unbroken: "Featherstonehaughcholmondeleymarjoribankswolstenholmebartholomews",
};
const mateNamed = (name) => ({ ...META, residents: { ...META.residents, [MATE]: { ...META.residents[MATE], name } } });
/** the chooser, the words that name the companion in full, and the sheet, measured where they are drawn */
const chooserFit = (page, name) => page.evaluate((nm) => {
  const sheet = document.querySelector(".wv-say-sheet"), pick = sheet?.querySelector(".wv-say-shoulder-pick"), words = sheet?.querySelector(".wv-say-shoulder-words");
  if (!sheet || !pick || !words) return { missing: { sheet: !!sheet, pick: !!pick, words: !!words } };
  const s = sheet.getBoundingClientRect(), p = pick.getBoundingClientRect(), w = words.getBoundingClientRect();
  const inside = (r) => r.left >= s.left - 0.5 && r.right <= s.right + 0.5 && r.left >= -0.5 && r.right <= innerWidth + 0.5;
  const hit = document.elementFromPoint(p.left + p.width / 2, p.top + p.height / 2);
  return {
    sheet: { width: Math.round(s.width), scrollWidth: sheet.scrollWidth, clientWidth: sheet.clientWidth },
    pick: { left: Math.round(p.left), right: Math.round(p.right), inside: inside(p), reached: hit === pick, value: pick.value, options: [...pick.options].map((o) => o.value) },
    words: { text: words.textContent, whole: words.textContent.includes(nm), inside: inside(w), scrollWidth: words.scrollWidth, clientWidth: words.clientWidth },
    focused: document.activeElement === pick,
    pageScrollX: document.documentElement.scrollWidth > innerWidth,
  };
}, name);

for (const [label, device, kind, fonts] of [["desktop 1500", DESKTOP, "spaced", "page"], ["desktop 1500", DESKTOP, "unbroken", "fallback"], ["phone 390", PHONE, "spaced", "page"], ["phone 390", PHONE, "unbroken", "fallback"]]) {
  test(`7. POS-1612 · ${label}, ${kind} name, ${fonts} faces: the companion chooser keeps to its sheet, the whole name is read beside it, and pointer and keyboard choose with focus kept and the same send`, async (t) => {
    if (!chromium) return t.skip(skipReason);
    const phone = device === PHONE, name = LONG_COMPANIONS[kind];
    const page = await openViewer({ device, meta: mateNamed(name), blockFonts: fonts === "fallback" });
    // the sheet as each reader reaches it: the rail's say on a desktop; on a phone, a Reply in the conversation column (the rail is not shown there)
    if (phone) {
      await openConversation(page, { phone: true });
      await press(page, '.wv-homecol .cr-reply[data-reply="50101"]', { phone: true });
      await page.waitForFunction(() => document.querySelector(".wv-say-sheet")?.closest("[data-circle-reader] [data-say]")?.getAttribute("data-say") === "50101", null, { timeout: 10_000 });
    } else {
      await press(page, '.wv-actions [data-action-verb="say"]');
      await page.waitForSelector(".wv-say-sheet .wv-say-shoulder-pick", { timeout: 10_000 });
    }
    let f = await chooserFit(page, name);
    assert.deepEqual(f.pick?.options, [ACTOR, MATE], "the chooser offers the household's two residents, as before: " + JSON.stringify(f));
    assert.equal(f.pick.value, ACTOR, "beside the Act As resident by default");
    assert.ok(f.pick.inside, "the chooser, holding the long name as an option, keeps inside the sheet and the viewport: " + JSON.stringify(f));
    assert.ok(f.sheet.scrollWidth <= f.sheet.clientWidth + 1, "nothing in the sheet runs out of it sideways: " + JSON.stringify(f.sheet));

    // POINTER: a real press on the chooser (a tap on a phone), then the keyboard picks the long-named resident in the opened list
    await press(page, ".wv-say-sheet .wv-say-shoulder-pick", { phone });
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.waitForFunction((m) => document.querySelector(".wv-say-sheet .wv-say-shoulder-pick")?.value === m, MATE, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);   // renderSayVoice redraws the row and puts focus back on the fresh chooser in a microtask
    f = await chooserFit(page, name);
    assert.equal(f.pick.value, MATE, "the pointer's choice: " + JSON.stringify(f));
    assert.ok(f.focused, "focus is on the chooser again after the redraw");
    assert.ok(f.words.whole, `the whole name is read beside it: ${JSON.stringify(f.words.text)}`);
    assert.ok(f.words.inside && f.words.scrollWidth <= f.words.clientWidth + 1, "the words keep to the sheet, wrapped: " + JSON.stringify(f.words));
    assert.ok(f.pick.inside && f.pick.reached, "with the long name chosen, the chooser stays inside and its centre is the chooser itself: " + JSON.stringify(f.pick));
    assert.ok(f.sheet.scrollWidth <= f.sheet.clientWidth + 1 && !f.pageScrollX, "no sideways run-out, in the sheet or the page: " + JSON.stringify(f));

    // KEYBOARD: from the voice choice, Tab reaches the chooser, and an arrow key chooses back
    await press(page, '.wv-say-sheet .wv-say-who-opt[aria-pressed="true"]', { phone });
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    f = await chooserFit(page, name);
    assert.ok(f.focused, "two Tabs from the voice choice reach the chooser: " + JSON.stringify(f));
    await page.keyboard.press("ArrowUp");
    await page.waitForFunction((a) => document.querySelector(".wv-say-sheet .wv-say-shoulder-pick")?.value === a, ACTOR, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
    f = await chooserFit(page, name);
    assert.deepEqual([f.pick.value, f.focused], [ACTOR, true], "the keyboard's choice, focus kept: " + JSON.stringify(f));
    assert.match(f.words.text, /^Speaking beside Rig Actor\b/, "and the words follow it");

    // the send is the chosen resident's, unchanged: one human say beside rig-mate after choosing it again with the keyboard
    await page.keyboard.press("ArrowDown");
    await page.waitForFunction((m) => document.querySelector(".wv-say-sheet .wv-say-shoulder-pick")?.value === m, MATE, { timeout: 5000 }).catch(() => {});
    OFFICE.says.length = 0;
    await sayIt(page, "Beside the long name.");
    assert.deepEqual(OFFICE.says.map((r) => [r.door, r.body?.with, r.body?.human]), [["/world/say", MATE, true]], "one say, beside the resident chosen, through the same door");
    if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.locator(".wv-say-sheet .wv-say-shoulder-pick").scrollIntoViewIfNeeded(); await page.screenshot({ path: join(SHOTS, `pos1612-${phone ? "phone" : "desktop"}-${kind}-${fonts}.png`) }); }
    assert.deepEqual(page.__errors, [], "no page errors");
    await page.close();
  });
}
