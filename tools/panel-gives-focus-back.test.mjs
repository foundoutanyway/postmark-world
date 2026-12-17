// panel-gives-focus-back.test.mjs — the column hands the keyboard back when it closes (WCAG 2.4.3, Focus Order).
//
// A keyboard or screen-reader reader opens a mark's column, reads it, and puts it away with Escape or its ✕. Before this, the
// column emptied itself with the keyboard inside it, the focused node left the page, and the browser dropped focus on <body>:
// the reader started again from the top of the page. Picking a search hit did the same on the way IN: the hit goes away with the
// list the moment it is pressed, so the keyboard went with it while the column opened somewhere the reader was not.
//
// What is asserted, each in a real browser against the rig, except the last block (the opener rules, asked directly):
//   1. Enter on a search hit opens the column with the keyboard on its name, never the top of the page
//   2. Escape inside the column closes it and the keyboard lands on the search field (the hit that opened it is gone)
//   3. the ✕, pressed with Enter, does the same
//   4. a keyboard that was NOT in the column is never moved (Escape from the Filters button clears the selection and stays put)
//   5. at a phone's width (390 px), 1 and 2 hold the same
//   6. the opener rules: an opener still on the page gets the keyboard back exactly; a subject reached from inside keeps the
//      first opener; an opener that left falls to returnFocus; with neither, nothing is focused; a pointer is never moved;
//      6f: focus inside the column that a POINTER put there (not :focus-visible) is not the keyboard's, and is not moved
//   7. a mouse click on the ✕, on a column opened by a click on the map, moves nothing: not to the search field
//   8. a TAP on the ✕ at a phone's width (390 px, touch) moves nothing: the search field would raise the phone's keyboard
//   9. a tapped search hit that opens no column (a resident: the camera goes to them) does not put focus back in the field
//   (7 to 9 and 6f are Truey's review of #525, 2026-12-17: the first version moved a pointer's focus too)
//
// THE CAN-FAIL FLIPS (each run, each red, receipts in the PR):
//   • drop `returnFocus` from the page's createHomeColumn call → 2, 3 and 5 red (the keyboard lands on <body>)
//   • drop the search hit's takeFocus line → 1 and 5 red
//   • drop `if (!had) return;` in close() → 4 and 6d red (the search field takes the keyboard from the Filters button)
//   • drop the `holds(active)` test in open() → 6's "reached from inside" red
//   • drop `&& keyboards(doc.activeElement)` in close() → 6f, 7 and 8 red (a click or tap on the ✕ sends focus to the field)
//   • drop `&& e.detail === 0` in the search hit's branch → 9 red (a tapped resident hit puts focus back in the field)

import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createServer as createHttp } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { townRegionMarks } from "../spectator/viewer.mjs";
import { createHomeColumn } from "../spectator/home-column.mjs";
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

// THE SUBJECT IS DERIVED FROM THE RECORD, never named (search-the-town.test.mjs's rule: the record moves every crossing): the first
// placed parcel whose slug no other mark id contains, so its own query finds it and only it.
const slugOf = (id) => String(id ?? "").split("/")[1] ?? "";
const namesOneThing = (mark) => {
  const s = slugOf(mark?.id);
  return !!s && SERVED.marks.filter((m) => String(m?.id ?? "").includes(s)).length === 1;
};
const HOUSE = SERVED.marks.filter((m) => m?.kind === "parcel" && m.at && Number.isFinite(m.at.x)).find(namesOneThing) ?? null;
const HOUSE_ID = HOUSE?.id ?? "", HOUSE_Q = slugOf(HOUSE?.id);
const NO_HOUSE = `the record carries no unambiguously-named placed parcel (${SERVED.marks.length} marks)`;

const PERSON = { handle: "rig-person", x: 1200, y: -800 };
const READ = {
  handle: "rig-resident", standpoint: { x: HOUSE?.at?.x ?? 0, y: HOUSE?.at?.y ?? 0, name: "the rig's standpoint" },
  within: [], nearby: [], records: Object.fromEntries(townRegionMarks(SERVED.marks).map((m) => [m.id, m])),
  telling: "The rig's air is clear.", present: { residents: [] },
};

async function bootStubOffice() {
  const port = await freePort();
  const srv = createHttp((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1:" + port);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    const send = (b) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(b)); };
    if (url.pathname === "/world/apex") return send(READ);
    // one resident out walking (search-the-town's rig-person), so a search finds a hit that opens no column (test 9)
    if (url.pathname === "/world/walkers") return send({ at: 187.5, walkers: [{ handle: PERSON.handle, x: PERSON.x, y: PERSON.y, standing: true }], standing: [] });
    // a house's own page: one line, so the column has words and a name to land on
    if (url.pathname.startsWith("/residents/")) return send({ handle: url.pathname.split("/")[2], description: "# A rig house\n\nA quiet porch." });
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "bounce", defect: "no such door in the rig" }));
  });
  await new Promise((resolve) => srv.listen(port, "127.0.0.1", resolve));
  CLEANUP.push(() => srv.close());
  return { port };
}
async function bootStubAtlas() {
  const port = await freePort();
  const SHEET = '<!doctype html><html><body><svg id="map-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 2400">'
    + '<rect x="0" y="0" width="1500" height="2400" fill="#101418"/></svg></body></html>';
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
  const proc = spawn(process.execPath, [join(ROOT, "spectator", "server.mjs")], {
    cwd: ROOT, env: { ...process.env, PORT: String(port), ATLAS_ORIGIN: "http://127.0.0.1:" + atlasPort }, stdio: ["ignore", "pipe", "pipe"],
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
  [rig, office] = await Promise.all([bootRig(atlas.port), bootStubOffice()]);
  browser = await chromium.launch();
  CLEANUP.push(() => browser.close());
});

async function openPage(viewport = { width: 1500, height: 950 }, { touch = false } = {}) {
  const page = await machinePage(browser, touch ? { viewport, hasTouch: true, isMobile: true } : { viewport });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  await page.addInitScript((base) => { try { localStorage.setItem("pm.office.base", base); } catch {} }, "http://127.0.0.1:" + office.port);
  await page.goto("http://localhost:" + rig.port + "/", { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForSelector(".wv-telling-pane", { state: "attached", timeout: 90_000 });
  await page.evaluate(() => { const el = document.querySelector(".wv-tour-skip"); if (el && el.offsetParent) el.click(); });
  await page.waitForFunction(() => document.querySelectorAll("#wv-overlay [data-id]").length > 0, null, { timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(2500);
  return { page, errors };
}

/** where the keyboard is, said the way a failing assertion should say it */
const focusNow = (page) => page.evaluate(() => {
  const a = document.activeElement;
  if (!a || a === document.body) return "the top of the page (body)";
  if (a.matches(".wv-search-input")) return "the search field";
  if (a.matches(".wv-homecol-title")) return "the column's name: " + a.textContent.trim();
  if (a.matches(".wv-homecol-close")) return "the column's ✕";
  if (a.matches(".wv-filters-open")) return "the Filters button";
  return a.tagName.toLowerCase() + "." + String(a.className).split(/\s+/)[0];
});
const columnOpen = (page) => page.evaluate(() => { const c = document.querySelector(".wv-homecol"); return !!c && !c.hidden; });

/** the keyboard's whole way in: "/" opens the search, the slug is typed, Tab reaches the hit, Enter presses it */
async function openByKeyboard(page) {
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("/");
  await page.keyboard.type(HOUSE_Q, { delay: 8 });
  await page.waitForSelector(`.wv-search-hit[data-hit="${HOUSE_ID}"]`, { timeout: 10_000 });
  await page.locator(`.wv-search-hit[data-hit="${HOUSE_ID}"]`).focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => { const c = document.querySelector(".wv-homecol"); return !!c && !c.hidden; }, null, { timeout: 10_000 });
  await page.waitForTimeout(400);
}

const skipReason = "playwright is absent, so where the keyboard lands goes unguarded: run npm ci here (playwright is this package's devDependency)";

test("1. Enter on a search hit opens the column with the keyboard on its name, never the top of the page", async (t) => {
  if (!chromium) return t.skip(skipReason);
  if (!HOUSE) return t.skip(NO_HOUSE);
  const { page, errors } = await openPage();
  await openByKeyboard(page);
  assert.equal(await page.evaluate(() => document.querySelector(".wv-homecol-title")?.closest(".wv-homecol") ? true : false), true, "premise: the column has a name");
  assert.match(await focusNow(page), /^the column's name/, "the keyboard went with the hit");
  await page.close();
  assert.deepEqual(errors, [], "the page threw: " + errors.join(" | "));
});

test("2. Escape inside the column closes it and the keyboard lands on the search field, not the top of the page", async (t) => {
  if (!chromium) return t.skip(skipReason);
  if (!HOUSE) return t.skip(NO_HOUSE);
  const { page, errors } = await openPage();
  await openByKeyboard(page);
  await page.locator(".wv-homecol-close").focus();                 // a reader who has Tabbed through the column
  assert.equal(await focusNow(page), "the column's ✕", "premise: the keyboard is inside the column");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  assert.equal(await columnOpen(page), false, "premise: Escape puts the column away");
  assert.equal(await focusNow(page), "the search field");
  await page.close();
  assert.deepEqual(errors, [], "the page threw: " + errors.join(" | "));
});

test("3. the ✕, pressed with Enter, closes the column and the keyboard lands on the search field", async (t) => {
  if (!chromium) return t.skip(skipReason);
  if (!HOUSE) return t.skip(NO_HOUSE);
  const { page, errors } = await openPage();
  await openByKeyboard(page);
  await page.locator(".wv-homecol-close").focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  assert.equal(await columnOpen(page), false, "premise: the ✕ puts the column away");
  assert.equal(await focusNow(page), "the search field");
  await page.close();
  assert.deepEqual(errors, [], "the page threw: " + errors.join(" | "));
});

test("4. a keyboard that was not in the column is never moved: Escape from the Filters button closes the column and stays put", async (t) => {
  if (!chromium) return t.skip(skipReason);
  if (!HOUSE) return t.skip(NO_HOUSE);
  const { page, errors } = await openPage();
  await openByKeyboard(page);
  await page.locator(".wv-filters-open").focus();
  assert.equal(await focusNow(page), "the Filters button", "premise");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  assert.equal(await columnOpen(page), false, "premise: Escape still clears the selection from outside the column");
  assert.equal(await focusNow(page), "the Filters button", "the column took the keyboard from somewhere it never was");
  await page.close();
  assert.deepEqual(errors, [], "the page threw: " + errors.join(" | "));
});

test("5. at a phone's width (390 px), in by search and out by Escape keep the keyboard's place", async (t) => {
  if (!chromium) return t.skip(skipReason);
  if (!HOUSE) return t.skip(NO_HOUSE);
  const { page, errors } = await openPage({ width: 390, height: 844 });
  await openByKeyboard(page);
  assert.match(await focusNow(page), /^the column's name/, "in: the keyboard went with the hit");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  assert.equal(await columnOpen(page), false, "premise");
  assert.equal(await focusNow(page), "the search field", "out: the keyboard went to the top of the page");
  await page.close();
  assert.deepEqual(errors, [], "the page threw: " + errors.join(" | "));
});

/** a pointer's way in: a click (or a tap) on the house where the map draws it. Marks overlap, so a tap may ask which one first:
 *  the first offered is taken, the way a reader would. Then the column is open with nothing of the keyboard's in it. */
async function openByPointer(page, touch) {
  const at = await page.evaluate((id) => {
    const el = document.querySelector(`#wv-overlay [data-id="${id}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, HOUSE_ID);
  assert.ok(at, "premise: the map draws the house");
  if (touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(800);
  if (await page.locator(".wv-choose-row").count()) {
    const row = page.locator(".wv-choose-row").first();
    if (touch) await row.tap(); else await row.click();
    await page.waitForTimeout(800);
  }
  await page.waitForFunction(() => { const c = document.querySelector(".wv-homecol"); return !!c && !c.hidden; }, null, { timeout: 10_000 });
  await page.waitForTimeout(400);
}

test("7. a mouse click on the ✕ moves nothing: the column closes and the search field is not handed anything", async (t) => {
  if (!chromium) return t.skip(skipReason);
  if (!HOUSE) return t.skip(NO_HOUSE);
  const { page, errors } = await openPage();
  await openByPointer(page, false);
  await page.locator(".wv-homecol-close").click();
  await page.waitForTimeout(300);
  assert.equal(await columnOpen(page), false, "premise: the ✕ puts the column away");
  assert.notEqual(await focusNow(page), "the search field", "a mouse's click on the ✕ was treated as the keyboard's");
  await page.close();
  assert.deepEqual(errors, [], "the page threw: " + errors.join(" | "));
});

test("8. a TAP on the ✕ at a phone's width moves nothing: no field takes focus and raises the phone's keyboard", async (t) => {
  if (!chromium) return t.skip(skipReason);
  if (!HOUSE) return t.skip(NO_HOUSE);
  const { page, errors } = await openPage({ width: 390, height: 844 }, { touch: true });
  await openByPointer(page, true);
  await page.locator(".wv-homecol-close").tap();
  await page.waitForTimeout(300);
  assert.equal(await columnOpen(page), false, "premise: the ✕ puts the column away");
  const now = await page.evaluate(() => {
    const a = document.activeElement;
    return { body: !a || a === document.body, field: !!a?.matches?.("input, textarea, [contenteditable]"), name: a ? (a.getAttribute("aria-label") || a.className || a.tagName) : "" };
  });
  assert.equal(now.field, false, "a tap on the ✕ put focus in a field (" + now.name + "): a phone raises its keyboard over the map");
  assert.equal(now.body, true, "a tap on the ✕ moved focus to " + now.name + ": a pointer's focus is never moved");
  await page.close();
  assert.deepEqual(errors, [], "the page threw: " + errors.join(" | "));
});

test("9. a tapped search hit that opens no column (a resident) does not put focus back in the search field", async (t) => {
  if (!chromium) return t.skip(skipReason);
  const { page, errors } = await openPage({ width: 390, height: 844 }, { touch: true });
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("/");
  await page.keyboard.type(PERSON.handle, { delay: 8 });
  const hit = page.locator(`.wv-search-hit[data-hit="${PERSON.handle}"]`);
  await hit.waitFor({ timeout: 10_000 });
  assert.equal(await hit.getAttribute("data-kind"), "person", "premise: the hit is a resident's, which opens no column");
  await hit.tap();
  await page.waitForTimeout(500);
  assert.equal(await columnOpen(page), false, "premise: a resident hit opens no column");
  assert.notEqual(await focusNow(page), "the search field", "a tap on a resident hit put focus back in the field: a phone raises its keyboard again");
  await page.close();
  assert.deepEqual(errors, [], "the page threw: " + errors.join(" | "));
});

// ── 6. THE OPENER RULES, ASKED DIRECTLY ─────────────────────────────────────
//
// A small stand-in document that knows only what the rules read: which node is focused, what a node contains, whether it is
// still on the page. createHomeColumn is the real one; a view that brings its own door paints without any read.

function standIn() {
  const doc = { body: null, activeElement: null };
  const node = (tag, cls = "") => {
    const n = {
      nodeType: 1, tagName: tag.toUpperCase(), className: cls, children: [], parent: null, attrs: {}, hidden: false, isConnected: true,
      appendChild(c) { c.parent = n; n.children.push(c); c.isConnected = n.isConnected; return c; },
      removeChild(c) { n.children = n.children.filter((x) => x !== c); c.parent = null; const off = (x) => { x.isConnected = false; x.children?.forEach(off); }; off(c); if (doc.activeElement && !doc.activeElement.isConnected) doc.activeElement = doc.body; return c; },
      get firstChild() { return n.children[0] ?? null; },
      get parentElement() { return n.parent; },
      setAttribute(k, v) { n.attrs[k] = String(v); }, getAttribute(k) { return n.attrs[k] ?? null; }, hasAttribute(k) { return k in n.attrs; },
      addEventListener() {}, classList: { add() {}, remove() {}, contains() { return false; } },
      contains(x) { for (let p = x; p; p = p.parent) if (p === n) return true; return false; },
      querySelector(sel) { const want = sel.replace(/^\./, ""); const walk = (x) => { for (const c of x.children ?? []) { if (String(c.className ?? "").split(/\s+/).includes(want)) return c; const f = walk(c); if (f) return f; } return null; }; return walk(n); },
      querySelectorAll() { return []; },
      getClientRects() { return n.isConnected ? [{}] : []; },
      focus() { doc.activeElement = n; },
      closest() { return null; },
      focused: () => doc.activeElement === n,
    };
    Object.defineProperty(n, "textContent", { get: () => "", set(v) { n.children = []; } });
    return n;
  };
  doc.body = node("body");
  doc.activeElement = doc.body;
  doc.createElement = (tag) => node(tag);
  doc.createTextNode = (t) => ({ nodeType: 3, text: String(t), parent: null });
  return { doc, node };
}
const view = (key) => ({ handle: "rig-x", key, title: key, door: { title: key, description: key } });

test("6a. an opener still on the page gets the keyboard back exactly", () => {
  const { doc, node } = standIn();
  const host = doc.body.appendChild(node("aside")), card = doc.body.appendChild(node("button", "a-card")), search = doc.body.appendChild(node("input"));
  const col = createHomeColumn({ doc, host, returnFocus: () => search });
  card.focus();
  col.open(view("rig-x/one"));
  host.appendChild(node("button", "inside")).focus();              // the reader Tabs into the column
  col.close();
  assert.equal(doc.activeElement, card, "the keyboard did not go back to what opened the column");
});

test("6b. a subject reached from inside the column keeps the first opener", () => {
  const { doc, node } = standIn();
  const host = doc.body.appendChild(node("aside")), card = doc.body.appendChild(node("button", "a-card"));
  const col = createHomeColumn({ doc, host, returnFocus: () => null });
  card.focus();
  col.open(view("rig-x/one"));
  host.appendChild(node("button", "a-name")).focus();              // a name inside the column, pressed: a new subject from inside
  col.open(view("rig-x/two"));
  host.appendChild(node("button", "inside")).focus();
  col.close();
  assert.equal(doc.activeElement, card, "the inside step replaced the opener with a node of the old column");
});

test("6c. an opener that has left the page falls to returnFocus; with neither, nothing is focused", () => {
  const { doc, node } = standIn();
  const host = doc.body.appendChild(node("aside")), hit = doc.body.appendChild(node("button", "a-hit")), search = doc.body.appendChild(node("input"));
  const col = createHomeColumn({ doc, host, returnFocus: () => search });
  hit.focus();
  col.open(view("rig-x/one"));
  doc.body.removeChild(hit);                                         // the search list goes away with its hit
  host.appendChild(node("button", "inside")).focus();
  col.close();
  assert.equal(doc.activeElement, search);

  const bare = standIn();
  const host2 = bare.doc.body.appendChild(bare.node("aside")), hit2 = bare.doc.body.appendChild(bare.node("button"));
  const col2 = createHomeColumn({ doc: bare.doc, host: host2 });
  hit2.focus();
  col2.open(view("rig-x/one"));
  bare.doc.body.removeChild(hit2);
  host2.appendChild(bare.node("button", "inside")).focus();
  col2.close();
  assert.equal(bare.doc.activeElement, bare.doc.body, "with nowhere sensible to go, the column invented a place");
});

test("6d. a pointer (or a keyboard elsewhere) is never moved, and a column opened from the map has no opener to return to", () => {
  const { doc, node } = standIn();
  const host = doc.body.appendChild(node("aside")), card = doc.body.appendChild(node("button", "a-card")), other = doc.body.appendChild(node("button", "zoom"));
  const col = createHomeColumn({ doc, host, returnFocus: () => card });
  card.focus();
  col.open(view("rig-x/one"));
  other.focus();                                                     // the keyboard went somewhere else on the page
  col.close();
  assert.equal(doc.activeElement, other, "the column took the keyboard from somewhere it never was");

  doc.activeElement = doc.body;                                      // a pointer on the map: nothing focused
  col.open(view("rig-x/two"));
  host.appendChild(node("button", "inside")).focus();
  col.close();
  assert.equal(doc.activeElement, card, "opened from the map, the keyboard falls to returnFocus rather than an old opener");
});

test("6e. takeFocus lands on the column's name, and says false when nothing is open", () => {
  const { doc, node } = standIn();
  const host = doc.body.appendChild(node("aside"));
  const col = createHomeColumn({ doc, host });
  assert.equal(col.takeFocus(), false);
  col.open(view("rig-x/one"));
  const title = host.querySelector(".wv-homecol-title");
  assert.ok(title, "premise: the column drew its name");
  assert.equal(col.takeFocus(), true);
  assert.equal(doc.activeElement, title);
  assert.equal(title.getAttribute("tabindex"), "-1", "a name is focusable by script only, never a Tab stop");
});

test("6f. focus a pointer put inside the column (not :focus-visible) is not the keyboard's, and is not moved", () => {
  const { doc, node } = standIn();
  const host = doc.body.appendChild(node("aside")), search = doc.body.appendChild(node("input", "search"));
  const col = createHomeColumn({ doc, host, returnFocus: () => search });
  col.open(view("rig-x/one"));                                       // opened from the map: no opener
  const x = host.appendChild(node("button", "close"));
  x.matches = (sel) => sel === ":focus-visible" ? false : false;   // a click or a tap focused it: the browser withholds the ring
  x.focus();
  col.close();
  assert.notEqual(doc.activeElement, search, "a pointer's press on the ✕ was treated as the keyboard's");
  assert.equal(doc.activeElement, doc.body, "premise: the ✕ left with the column and took focus with it, as on main");

  col.open(view("rig-x/two"));
  const y = host.appendChild(node("button", "close"));
  y.matches = (sel) => sel === ":focus-visible";                     // the same press by key: the keyboard's
  y.focus();
  col.close();
  assert.equal(doc.activeElement, search, "the keyboard's close no longer gives the keyboard back");
});
