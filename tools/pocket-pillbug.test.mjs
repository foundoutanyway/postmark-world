// pocket-pillbug.test.mjs — a name in a column opens (the Pocket Pillbug), driven in a browser against a stub
// office that answers in the office's own shapes (part2-on-the-page.test.mjs is the pattern).
//
// A thing made in hand is live and public, and no settlement prints it while it is held: it is in no read's
// records. The column named it and the press was dropped, saying nothing. These are the presses, each REAL:
//   1. a resident's carried thing opens: its words, its maker, its picture, whose hands; and the way back
//   2. the bag inside names what it holds, each thing a way on, however deep
//   3. "held by" a resident opens the resident
//   4. the office not answering is said, never a blank or a dead press
//   5. the keyboard keeps its place, and a screen reader hears which list a name is in
//   6. nothing off the map is drawn on it
//   7. "held by" a resident the page has no body for is said plainly, never a button that does nothing,
//      even when they walk off after the panel is painted (7b)
//
// THE CAN-FAIL FLIP: the press handler back to `if (byId.has(id)) followInBubble(id)` reds 1, 2, 3 and 4.

import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createServer as createHttp } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { townRegionMarks } from "../spectator/viewer.mjs";
import { machinePage } from "./page-machine.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SERVED = JSON.parse(readFileSync(join(ROOT, "WORLD/world-state.json"), "utf8"));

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

const ACTOR = "rig-ash", CLEO = "rig-cleo";
const HERE = { x: 221, y: 95.5 };
const HOUSE = "rig-ash/the-rig-house", TABLE = "rig-ash/a-table", NEXT = "rig-cleo/next-door", STOOL = "rig-cleo/a-stool";
// made in hand: in NO read's records, so the page's index has none of them
const BAG = "rig-ash/a-satchel", LAME = "rig-ash/a-lame-for-dom", DISH = "rig-ash/a-dish", FEATHER = "rig-fen/a-heron-feather", GONE = "rig-ash/a-lost-thing";
const PIC = "https://media.postmark.town/media/rig/aa.jpg";
const PAN = "rig-cleo/a-borrowed-pan", CUP = "rig-ash/a-lent-cup";
let cleoWalks = true;   // test 7b walks rig-cleo off the page, and back
const parcel = (id, by, at) => ({ id, by, household: by, kind: "parcel", tier: "market", at, extent: { w: 25, h: 25 }, body: "A house." });
const RECORDS = {
  [HOUSE]: parcel(HOUSE, ACTOR, { ...HERE }), [NEXT]: parcel(NEXT, CLEO, { x: 261, y: 95.5 }),
  [TABLE]: { id: TABLE, by: ACTOR, household: ACTOR, kind: "sited", tier: "market", at: { x: 222, y: 96 }, extent: { w: 1, h: 1 }, body: "A table.", parent: HOUSE },
  // held by a resident the page has no body for (nobody walks as rig-zed here)
  // held by a resident who is on the page until test 7b walks her off it
  [CUP]: { id: CUP, by: ACTOR, household: ACTOR, kind: "thing", class: "thing", tier: "market", at: { x: 224, y: 96 }, extent: { w: 1, h: 1 }, body: "A lent cup.", held_by: CLEO },
  [PAN]: { id: PAN, by: CLEO, household: CLEO, kind: "thing", class: "thing", tier: "market", at: { x: 223, y: 96 }, extent: { w: 1, h: 1 }, body: "A borrowed pan.", held_by: "rig-zed" },
};
const READ = {
  handle: ACTOR, standpoint: { ...HERE, name: "the rig's yard", stance: "embodied", handle: ACTOR }, within: [],
  nearby: Object.values(RECORDS).map((r) => ({ id: r.id, at: r.at, bearing: "N", distance_m: 1, kind: r.kind, tier: "market" })),
  records: { ...Object.fromEntries(townRegionMarks(SERVED.marks).map((m) => [m.id, m])), ...RECORDS },
  present: { radius_m: 120, residents: [] }, actions: [], telling: "The rig's yard is quiet.",
};
const whole = (thing, name, holds = 0) => ({ thing, name, holds, counts: 1 + holds });
// `household` is the store's login, as the office sends it for a thing made in hand
const look = (id, body, extra = {}) => ({ id, kind: "thing", household: "a-login", body, predicates: [], parents: [], children: [], more: { predicates: 0, children: 0 }, can: [], ...extra });
const FOCUS = {
  [LAME]: look(LAME, "An olive-wood lame.", { image: PIC, held_by: ACTOR }),
  [BAG]: look(BAG, "A worn canvas satchel.", { held_by: ACTOR, holder: { capacity: 60, open: false },
    predicates: [{ slot: "strap", value: "leather", body: "A long leather strap, worn soft at the shoulder." }],
    holds: { holder: BAG, count: 5, class: "thing", shows: "5 things", kinds: [{ kind: "candy", count: 2, shows: "2 candies" }], whole: [whole(DISH, "A Dish", 1)] } }),
  [DISH]: look(DISH, "A shallow dish.", { held_by: BAG, holder: { capacity: 9, open: false },
    holds: { holder: DISH, count: 1, class: "thing", shows: "1 thing", kinds: [], whole: [whole(FEATHER, "A Heron Feather")] } }),
  [FEATHER]: look(FEATHER, "A grey heron's moulted primary.", { held_by: DISH }),
};
const row = (id, name) => ({ id, name, body: "" });
const INVESTIGATED = {
  [CLEO]: { kind: "resident", handle: CLEO, holds: [] },
  [ACTOR]: { kind: "resident", handle: ACTOR, holds: [row(BAG, "A Satchel"), row(LAME, "A Lame For Dom"), row(GONE, "A Lost Thing")] },
};
const TAKE = { read: "take", holdings: { handle: ACTOR, count: 3, shown: 3, limit: 20, offset: 0, complete: true,
  holding: [BAG, LAME, GONE].map((thing) => ({ thing, made_by: ACTOR })), kinds: null }, ground: null };
const child = (id) => ({ id, kind: "sited", body: "" });
const INSPECT = { [HOUSE]: { id: HOUSE, predicates: [], parents: [], children: [child(TABLE)], more: { children: 0, predicates: 0 } },
  [NEXT]: { id: NEXT, predicates: [], parents: [], children: [child(STOOL)], more: { children: 0, predicates: 0 } } };
const EXPLAIN = {};
const CONVERSATIONS = { now: "2026-12-08T03:00:00.000Z", earshot_m: 60, fade_minutes: 15, close_minutes: 30, live: [], closed: [] };

async function bootStubOffice() {
  const port = await freePort();
  const asked = [];
  const srv = createHttp((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1:" + port);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    asked.push(url.pathname + url.search);
    const send = (b) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(b)); };
    const q = url.searchParams;
    if (url.pathname === "/ops/whoami") return send({ principal: false, household: "rig-house", handles: [ACTOR] });
    if (url.pathname === "/world/apex") {
      if (q.get("explain")) return send(EXPLAIN[q.get("explain")] ?? { error: "bounce", defect: "no class by that name" });
      if (q.get("mark")) return send({ ...READ, focus: FOCUS[q.get("mark")] ?? { error: "bounce", defect: "no such mark" } });
      if (q.get("investigate")) return send({ ...READ, investigated: INVESTIGATED[q.get("investigate")] ?? { error: "bounce" } });
      if (q.get("read") === "take") return send(TAKE);
      if (q.get("read") === "walk") return send({ read: "walk", walkers: { walkers: [] } });
      return send(READ);
    }
    if (url.pathname === "/world/investigate") return send(INSPECT[q.get("mark")] ?? { error: "bounce", defect: "no mark" });
    if (url.pathname === "/world/present") return send({ at: 1000, residents: [{ handle: ACTOR, at: { ...HERE }, source: "walk", standing: true }, ...(cleoWalks ? [{ handle: CLEO, at: { ...HERE }, source: "walk", standing: true }] : [])] });
    if (url.pathname === "/world/walkers") return send({ at: 1000, walkers: [], standing: [{ handle: ACTOR, x: HERE.x, y: HERE.y, standing: true }, ...(cleoWalks ? [{ handle: CLEO, x: HERE.x, y: HERE.y, standing: true }] : [])] });
    if (url.pathname === "/world/conversations") return send(CONVERSATIONS);
    // the resident's portfolio: nothing of theirs is published, so the read is the page's index
    if (url.pathname === "/world/my-marks") return send({ handle: ACTOR, drafts: [], docket: [], published: [RECORDS[TABLE]], backed: [{ ...RECORDS[HOUSE], yours: true, stamps: 1 }], complete: true, counts: { drafts: 0, docket: 0, published: 1, backed: 1 } });
    if (url.pathname === `/stamps/${ACTOR}`) return send({ handle: ACTOR, balance: 5 });
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "bounce", defect: "no such door in the rig" }));
  });
  await new Promise((resolve) => srv.listen(port, "127.0.0.1", resolve));
  CLEANUP.push(() => srv.close());
  return { port, asked };
}

async function bootRig() {
  const port = await freePort();
  const proc = spawn(process.execPath, [join(ROOT, "spectator", "server.mjs")], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), ATLAS_ORIGIN: "http://127.0.0.1:1" },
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

let chromium = null, rig = null, browser = null, office = null, page = null;
const errors = [];
before(async () => {
  chromium = await loadChromium();
  if (!chromium) return;
  [rig, office] = await Promise.all([bootRig(), bootStubOffice()]);
  browser = await chromium.launch();
  CLEANUP.push(() => browser.close());
  page = await machinePage(browser, { viewport: { width: 1400, height: 900 } });
  // a picture that fails to load takes itself out of the column, so the rig's one has to load
  const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await page.route("**/rig/aa.jpg", (r) => r.fulfill({ contentType: "image/png", body: PIXEL }));
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  await page.addInitScript((base) => { try { localStorage.setItem("pm.office.base", base); } catch {} }, "http://127.0.0.1:" + office.port);
  await page.addInitScript(() => { try { localStorage.setItem("pm_key", "rig-key-not-a-secret"); } catch {} });
  await page.addInitScript((h) => { try { localStorage.setItem("pm.world.act_as", h); } catch {} }, ACTOR);
  await page.goto("http://localhost:" + rig.port + "/", { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForSelector(".wv-telling-pane", { state: "attached", timeout: 90_000 });
  await page.evaluate(() => { const el = document.querySelector(".wv-tour-skip"); if (el && el.offsetParent) el.click(); });
  // the resident's read, then their hands (read: "take") — both asked of the office
  await page.waitForFunction(() => !!window.__pmViewer, null, { timeout: 60_000 });
  const until = Date.now() + 60_000;
  while (Date.now() < until && !office.asked.some((p) => p.includes("read=take"))) await new Promise((r) => setTimeout(r, 250));
  await page.waitForTimeout(1500);
});

const skipReason = "playwright is absent, so the column's presses go unguarded: run npm ci here (playwright is this package's devDependency)";

/** select an id as a click would, and read the column it opens */
async function columnFor(id, { until = null } = {}) {
  await page.evaluate((x) => window.__pmViewer.select(x), id);
  return columnNow(until);
}
async function columnNow(until = null) {
  await page.waitForFunction(({ want }) => {
    const col = document.querySelector(".wv-homecol");
    return !!col && !col.hidden && (!want || col.textContent.includes(want));
  }, { want: until }, { timeout: 20_000 }).catch(() => {});
  return page.evaluate(() => {
    const col = document.querySelector(".wv-homecol");
    const facts = {};
    const dts = [...(col?.querySelectorAll(".wv-homecol-facts dt") ?? [])];
    for (const dt of dts) facts[dt.textContent.trim()] = dt.nextElementSibling?.textContent.replace(/\s+/g, " ").trim() ?? "";
    return {
      open: !!col && !col.hidden, text: col?.textContent ?? "", back: col?.querySelector("[data-homecol-back]")?.textContent.trim() ?? null,
      byline: col?.querySelector(".wv-homecol-byline")?.textContent.trim() ?? "", img: col?.querySelector("img")?.getAttribute("src") ?? null,
      title: col?.querySelector(".wv-homecol-title")?.textContent.trim() ?? "",
      kicker: col?.querySelector(".wv-homecol-kicker")?.textContent.trim() ?? "",
      meta: col?.querySelector(".wv-homecol-meta")?.textContent.trim() ?? "",
      enter: !!col?.querySelector("[data-enter]"),
      icons: [...(col?.querySelectorAll(".wv-homecol-icon .wv-ic") ?? [])].map((e) => [...e.classList].find((c) => c.startsWith("ic-"))),
      meanings: [...(col?.querySelectorAll(".wv-homecol-icon-meaning") ?? [])].map((e) => e.textContent.trim()),
      facts,
      relations: [...(col?.querySelectorAll(".wv-homecol-rel") ?? [])].map((g) => ({
        label: g.querySelector(".wv-homecol-rel-label")?.textContent.trim(),
        items: [...g.querySelectorAll(".wv-homecol-go")].map((b) => b.getAttribute("data-homecol-go")),
      })),
    };
  });
}

/** press a name in the open column, as a reader does */
async function press(id, until) {
  await page.locator(`.wv-homecol [data-homecol-go="${id}"]`).click();
  return columnNow(until);
}
const me = `walker:${ACTOR}`;

test("premise: the page holds no record of a thing made in hand", async (t) => {
  if (!chromium) return t.skip(skipReason);
  for (const id of [BAG, LAME, DISH, FEATHER]) assert.equal(READ.records[id], undefined);
  const col = await columnFor(me, { until: "whole things" });
  assert.deepEqual(col.relations.find((r) => r.label === "whole things")?.items, [BAG, LAME, GONE]);
});

test("1. a carried thing opens: its words, its maker, its picture, whose hands it is in, and the way back", async (t) => {
  if (!chromium) return t.skip(skipReason);
  await page.waitForTimeout(200);
  const col = await press(LAME, "An olive-wood lame.");
  assert.match(col.text, /An olive-wood lame\./, "its own words: " + col.text.slice(0, 200));
  assert.equal(col.byline, `made by ${ACTOR}`);
  assert.equal(col.kicker, ACTOR, "never the store's login");
  assert.equal(col.meta, "in your hands");
  assert.match(col.img ?? "", /rig\/aa\.jpg$/, "its picture");
  assert.ok(col.back, "a way back to the resident");
  await page.locator(".wv-homecol [data-homecol-back]").click();
  const back = await columnNow("whole things");
  assert.ok(back.relations.some((r) => r.label === "whole things"), "and it goes there");
});

test("2. a bag names what is inside it, each a way on, and the way back is the way in", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const bag = await press(BAG, "things inside");
  assert.deepEqual(bag.relations.find((r) => r.label === "things inside")?.items, [DISH]);
  assert.equal(bag.facts["by kind"], "2 candies", "a counted kind stays a line");
  const dish = await press(DISH, "A shallow dish.");
  assert.match(dish.meta, /^inside /, "inside its bag: " + dish.meta);
  assert.deepEqual(dish.relations.find((r) => r.label === "held by")?.items, [BAG]);
  const feather = await press(FEATHER, "moulted primary");
  assert.equal(feather.byline, "made by rig-fen", "whose gift it was");
  await page.locator(".wv-homecol [data-homecol-back]").click();
  assert.match((await columnNow("A shallow dish.")).text, /A shallow dish\./);
  await page.locator(".wv-homecol [data-homecol-back]").click();
  assert.match((await columnNow("worn canvas")).text, /worn canvas/);
});

test("3. \"held by\" a resident opens the resident", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const col = await press(me, "whole things");
  assert.ok(col.relations.some((r) => r.label === "whole things"));
});

test("4. a thing the office will not open says so", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const col = await press(GONE, "could not open");
  assert.ok(col.open);
  assert.match(col.text, /the office could not open this one/);
});

test("5c. a spectator, with no key, opens a carried thing too", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const p = await machinePage(browser, { viewport: { width: 1400, height: 900 } });
  p.on("pageerror", (e) => errors.push("spectator: " + e.message.slice(0, 200)));
  await p.addInitScript((base) => { try { localStorage.setItem("pm.office.base", base); } catch {} }, "http://127.0.0.1:" + office.port);
  await p.goto("http://localhost:" + rig.port + "/", { waitUntil: "domcontentloaded", timeout: 90_000 });
  await p.waitForFunction(() => !!window.__pmViewer, null, { timeout: 60_000 });
  await p.waitForTimeout(3000);
  await p.evaluate(() => { const el = document.querySelector(".wv-tour-skip"); if (el && el.offsetParent) el.click(); });
  await p.evaluate((x) => window.__pmViewer.select(x), me);
  await p.locator(`.wv-homecol [data-homecol-go="${LAME}"]`).click({ timeout: 20_000 });
  await p.waitForFunction(() => document.querySelector(".wv-homecol")?.textContent.includes("An olive-wood lame."), null, { timeout: 20_000 });
  assert.equal(await p.locator(".wv-homecol-meta").textContent(), `in ${ACTOR}'s hands`);
  assert.ok(office.asked.some((q) => q.startsWith(`/world/apex?mark=${encodeURIComponent(LAME)}`) && !q.includes("handle=")), "asked keyless");
  await p.close();
});

test("5d. the keyboard keeps its place: Enter on a name lands on the new column's name; a repaint of it keeps the scroll and what was opened", async (t) => {
  if (!chromium) return t.skip(skipReason);
  await columnFor(me, { until: "whole things" });
  await page.locator(`.wv-homecol [data-homecol-go="${BAG}"]`).focus();
  await page.keyboard.press("Enter");
  await columnNow("things inside");
  assert.equal(await page.evaluate(() => document.activeElement?.closest(".wv-homecol-title")?.textContent ?? document.activeElement?.tagName), "A Satchel", "never thrown to the top of the page");
  assert.equal(await page.getByRole("group", { name: "things inside" }).getByRole("button", { name: "A Dish" }).count(), 1, "and a screen reader hears which list a name is in");
  await page.setViewportSize({ width: 1400, height: 320 });
  await page.locator(".wv-homecol-fact-more summary").first().click();
  await page.evaluate(() => { document.querySelector(".wv-homecol-scroll").scrollTop = 90; });
  const was = await page.evaluate(() => document.querySelector(".wv-homecol-scroll").scrollTop);
  assert.ok(was > 0, "premise: it scrolls");
  await page.locator(`.wv-homecol [data-homecol-go="${DISH}"]`).evaluate((b) => b.focus({ preventScroll: true }));
  const kept = FOCUS[BAG].holds;
  FOCUS[BAG].holds = { ...kept, count: 6, shows: "6 things" };          // a read lands with something new
  await page.evaluate(() => window.__pmViewer.handsAgain?.());
  await page.evaluate((id) => { const real = Date.now; Date.now = () => real() + 60_000; window.__pmViewer.rerender(); return id; }, BAG);
  const after = await columnNow("6 things");
  FOCUS[BAG].holds = kept;
  assert.match(after.text, /6 things/, "premise: the column was told again");
  assert.equal(await page.evaluate(() => document.querySelector(".wv-homecol-scroll").scrollTop), was);
  assert.equal(await page.evaluate(() => document.querySelector(".wv-homecol-fact-more").open), true, "and the line the reader opened stays open");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-homecol-go")), DISH);
  await page.setViewportSize({ width: 1400, height: 900 });
});

test("5e. two marks that share one name are two subjects: the second starts at its own top", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const r = await page.evaluate(async () => {
    const { createHomeColumn } = await import("/world-engine/spectator/home-column.mjs");
    const style = document.createElement("style");
    style.textContent = "#t5e{position:fixed;left:0;top:0;width:360px} #t5e .wv-homecol-scroll{max-height:140px;overflow:auto}";
    const host = document.createElement("div"); host.id = "t5e";
    document.head.appendChild(style); document.body.appendChild(host);
    const col = createHomeColumn({ doc: document, host });
    const view = (id) => ({ key: `${id}|read`, handle: "rig-ash", title: "A Cup", kicker: "rig-ash", door: { description: "A cup. ".repeat(400) },
      relations: [{ label: "holds", items: [{ id: "rig-ash/cup-two", name: "A Cup" }] }] });
    col.open(view("rig-ash/cup-one"));
    const first = host.querySelector(".wv-homecol-scroll"); first.scrollTop = 120;
    const was = first.scrollTop;
    host.querySelector("[data-homecol-go]").focus();
    col.open(view("rig-ash/cup-two"));
    const out = { was, top: host.querySelector(".wv-homecol-scroll").scrollTop, focus: document.activeElement?.className ?? "" };
    host.remove(); style.remove();
    return out;
  });
  assert.ok(r.was > 0, "premise: the first one scrolls");
  assert.equal(r.top, 0, "the second is its own subject, not the first one's scroll");
  assert.match(r.focus, /wv-homecol-title/, "and the keyboard lands on its name");
});

test("7. \"held by\" a resident the page has no body for is named plainly, not a button that does nothing", async (t) => {
  if (!chromium) return t.skip(skipReason);
  await columnFor(PAN, { until: "held by" });
  const group = page.getByRole("group", { name: "held by" });
  assert.equal(await group.getByRole("button").count(), 0, "nothing to press");
  assert.match(await group.textContent(), /rig-zed/, "and still named");
});

test("7b. a holder who walks off the page while the panel is open stops being a button", async (t) => {
  if (!chromium) return t.skip(skipReason);
  await columnFor(CUP, { until: "held by" });
  const group = () => page.getByRole("group", { name: "held by" });
  assert.equal(await group().getByRole("button").count(), 1, "premise: she is on the page, so it opens her");
  cleoWalks = false;
  try {
    // only the walkers' own poll (every 15 s) learns she left: nothing else about the record moves, so nothing else repaints
    await page.waitForFunction(() => {
      const g = document.querySelector('.wv-homecol [role="group"][aria-label="held by"]');
      return !!g && !g.querySelector("button") && /rig-cleo/i.test(g.textContent);
    }, null, { timeout: 20000 }).catch(() => {});
    assert.equal(await group().getByRole("button").count(), 0, "no button left that would press into nothing");
    assert.match(await group().textContent(), /rig-cleo/i, "and still named");
  } finally {
    cleoWalks = true;
    await page.evaluate(() => window.__pmViewer.reload());
  }
});

test("6. nothing off the map is drawn on it, and the page threw nothing", async (t) => {
  if (!chromium) return t.skip(skipReason);
  for (const id of [BAG, LAME, DISH, FEATHER]) assert.equal(await page.locator(`circle.ov-pip[data-id="${id}"]`).count(), 0, id);
  assert.deepEqual(errors, []);
});
