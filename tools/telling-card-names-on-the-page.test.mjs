// telling-card-names-on-the-page.test.mjs — #5056 (opie), the Telling's cards on the REAL page.
//
// Opie's report: each place in the Telling list was a role="button" card with no
// name of its own and real buttons (the ✦ backing, the door) nested inside it, so a
// screen reader could hear only "button", and how a card was named was left to the
// browser. The fix (postmark-world#455): the card is a named group, the mark's name
// is a real <button class="wv-pick">, and the backing and the door sit beside it.
//
// Bevel's review asked for this proof on real cards rather than the title helper:
//   1. THE TREE: in the browser's own accessibility tree every card is a group named
//      by its title, its name is a button with that name, no button in the Telling is
//      unnamed, and no button holds another control.
//   2. THE KEYS: Enter and Space on a card's name press it (the card is selected and
//      the name says so with aria-pressed), and moving to another card moves the press.
//   3. SEPARATE CONTROLS: Enter on a card's ✦ backing opens the backing sheet, which
//      pressing a name never does.
//
// The page is the real viewer served by the real server, opened as the camera (no
// sign-in), the way Opie's anonymous reading met it. Every DOM and tree claim below
// reds on main's markup (a role="button" card with buttons inside, no .wv-pick).
//
// Run: node --test tools/telling-card-names-on-the-page.test.mjs

import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { machinePage } from "./page-machine.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

async function loadChromium() { try { return (await import("playwright")).chromium; } catch { return null; } }
const freePort = () => new Promise((resolve, reject) => {
  const probe = createServer();
  probe.on("error", reject);
  probe.listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
});
const CLEANUP = [];
after(async () => { for (const stop of CLEANUP.reverse()) { try { await stop(); } catch { /* gone */ } } });
async function bootRig() {
  const port = await freePort();
  const proc = spawn(process.execPath, [join(ROOT, "spectator", "server.mjs")], {
    cwd: ROOT, env: { ...process.env, PORT: String(port), ATLAS_ORIGIN: "http://127.0.0.1:1" }, stdio: ["ignore", "pipe", "pipe"],
  });
  CLEANUP.push(() => proc.kill());
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the rig did not announce itself in 30s")), 30_000);
    proc.stdout.on("data", (b) => { if (String(b).includes(`localhost:${port}`)) { clearTimeout(timer); resolve(); } });
    proc.on("exit", (c) => { clearTimeout(timer); reject(new Error(`the rig exited ${c} before serving`)); });
  });
  return port;
}

let chromium = null, browser = null, port = null, page = null, cdp = null;
const errors = [];
before(async () => {
  chromium = await loadChromium();
  if (!chromium) return;
  port = await bootRig();
  browser = await chromium.launch();
  CLEANUP.push(() => browser.close());
  page = await machinePage(browser, { viewport: { width: 1366, height: 900 } });
  page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 160)));
  await page.goto(`http://localhost:${port}/`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.waitForSelector(".wv-telling-pane", { state: "attached", timeout: 90_000 });
  await page.evaluate(() => { const el = document.querySelector(".wv-tour-skip"); if (el && el.offsetParent) el.click(); });
  await page.waitForFunction(() => document.querySelectorAll(".wv-telling-pane .wv-card[data-id]").length >= 3, null, { timeout: 90_000 });
  // At laptop width the Telling opens folded (the painting gets the page): a reader
  // opens it with the telling chip, as a person does, and the column finishes sliding.
  await page.evaluate(() => { if (document.querySelector(".wv-main")?.classList.contains("is-telling-collapsed")) document.querySelector(".wv-telling-toggle")?.click(); });
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".wv-telling-pane")).visibility === "visible", null, { timeout: 10_000 });
  cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("Accessibility.enable");
});

// What the browser's accessibility tree says about the elements a selector finds:
// role and name as Chrome computes them, not as the markup hopes. The Telling
// repaints on its own polls, so a node found can be replaced before Chrome is asked
// about it ("Could not find node"); the whole read is then taken again.
async function axOf(selector) {
  for (let attempt = 1; ; attempt++) {
    try { return await axOnce(selector); } catch (e) {
      if (attempt >= 5 || !/Could not find node|No node with given id/.test(String(e.message))) throw e;
      await page.waitForTimeout(200);
    }
  }
}
async function axOnce(selector) {
  const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
  const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector });
  const out = [];
  for (const nodeId of nodeIds) {
    const { node } = await cdp.send("DOM.describeNode", { nodeId });
    const { nodes } = await cdp.send("Accessibility.getPartialAXTree", { backendNodeId: node.backendNodeId, fetchRelatives: false });
    const own = nodes.find((n) => n.backendDOMNodeId === node.backendNodeId) ?? nodes[0];
    out.push({ role: own?.role?.value ?? null, name: (own?.name?.value ?? "").trim(), ignored: !!own?.ignored });
  }
  return out;
}

const NO_PW = "NO PLAYWRIGHT — the Telling cards' names (#5056) went UNGUARDED";

test("THE TREE: every Telling card is a group named by its title, and its name is a button with that name", async (t) => {
  if (!chromium) { t.skip(NO_PW); return; }
  const titles = await page.evaluate(() => [...document.querySelectorAll(".wv-telling-pane .wv-card[data-id]")]
    .map((c) => c.querySelector(":scope > .cname")?.firstElementChild?.textContent.trim() ?? ""));
  assert.ok(titles.length >= 3, `the Telling holds cards (${titles.length})`);
  const cards = await axOf(".wv-telling-pane .wv-card[data-id]");
  const picks = await axOf(".wv-telling-pane .wv-card[data-id] > .cname > .wv-pick");
  assert.equal(picks.length, cards.length, "each card has exactly one name button");
  cards.forEach((c, i) => {
    assert.equal(c.role, "group", `card ${i} (${titles[i]}) is a group, not a button`);
    assert.equal(c.name, titles[i], `card ${i} is named by its title`);
    assert.equal(picks[i].role, "button", `card ${i}'s name is a button`);
    assert.equal(picks[i].name, titles[i], `card ${i}'s name button says the title`);
  });
});

test("THE TREE: no button in the Telling is unnamed, and no button holds another control", async (t) => {
  if (!chromium) { t.skip(NO_PW); return; }
  const buttons = await axOf(".wv-telling-pane button, .wv-telling-pane [role=button]");
  assert.ok(buttons.filter((b) => !b.ignored).length >= 6, `the tree holds the Telling's buttons (${buttons.length}): the check below can fail`);
  const unnamed = buttons.filter((b) => !b.ignored && !b.name);
  assert.deepEqual(unnamed, [], "every button in the Telling has a name");
  const nested = await page.evaluate(() => [...document.querySelectorAll(".wv-telling-pane button, .wv-telling-pane [role=button]")]
    .filter((b) => b.querySelector("button, a[href], input, select, textarea, [role=button], [tabindex]"))
    .map((b) => b.className || b.tagName));
  assert.deepEqual(nested, [], "no control inside a control");
});

const pressedState = () => page.evaluate(() => [...document.querySelectorAll(".wv-telling-pane .wv-card[data-id]")].map((c) => ({
  id: c.dataset.id, selected: c.classList.contains("is-mark-selected"), pressed: c.querySelector(":scope > .cname > .wv-pick")?.getAttribute("aria-pressed") ?? null,
})));
const cardSel = (id) => `.wv-telling-pane .wv-card[data-id=${JSON.stringify(id)}]`;

test("THE KEYS: Enter on a card's name selects it; Space on another's moves the selection and the press", async (t) => {
  if (!chromium) { t.skip(NO_PW); return; }
  const ids = (await pressedState()).map((s) => s.id);
  await page.focus(`${cardSel(ids[0])} > .cname > .wv-pick`);
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("wv-pick")), true, "the name takes keyboard focus");
  await page.keyboard.press("Enter");
  await page.waitForFunction((id) => document.querySelector(`.wv-telling-pane .wv-card[data-id="${CSS.escape(id)}"]`)?.classList.contains("is-mark-selected"), ids[0], { timeout: 10_000 });
  let s = await pressedState();
  assert.equal(s[0].pressed, "true", "the pressed name says so");
  assert.equal(await page.evaluate(() => !!document.querySelector(".wv-act-sheet")), false, "pressing a name opens no backing sheet");

  await page.focus(`${cardSel(ids[1])} > .cname > .wv-pick`);
  await page.keyboard.press("Space");
  await page.waitForFunction((id) => document.querySelector(`.wv-telling-pane .wv-card[data-id="${CSS.escape(id)}"]`)?.classList.contains("is-mark-selected"), ids[1], { timeout: 10_000 });
  s = await pressedState();
  assert.equal(s[1].pressed, "true", "Space pressed the second name");
  assert.equal(s[0].pressed, "false", "the first name is no longer pressed");
  assert.equal(s[0].selected, false, "and its card is no longer selected");
});

test("SEPARATE CONTROLS: Enter on a card's ✦ backing opens the backing sheet", async (t) => {
  if (!chromium) { t.skip(NO_PW); return; }
  const ids = (await pressedState()).map((s) => s.id);
  await page.focus(`${cardSel(ids[2])} .wv-backing`);
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("wv-backing")), true, "the backing button takes focus on its own");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !!document.querySelector(".wv-act-sheet"), null, { timeout: 10_000 });
  assert.deepEqual(errors, [], "no page errors on the way");
});
