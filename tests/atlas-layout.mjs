import assert from "node:assert/strict";
import { chromium, expect, webkit } from "@playwright/test";
import { emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";
import { openView, turnTo } from "./navigation.mjs";

const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Atlas checks only use localhost.");
const engine = process.env.BRAIN_TEST_ENGINE === "webkit" ? webkit : chromium;
const stamp = "2026-12-11T09:00:00.000Z";
const topic = (id, title, parentId = null) => ({ id, title, parentId, color: "blue", description: "" });
const note = (id, title, content, topicId) => ({
  id, title, content, topicId, summary: "", tags: [], relatedIds: [], favorite: false, archived: false, createdAt: stamp, updatedAt: stamp,
});
const text = "Weiterlesen im Text vor und nach der Grafik. ".repeat(45);
const lanes = Array.from({ length: 8 }, (_, i) => ({ id: "region-" + i, name: "Region " + (i + 1) }));
lanes[0].name = "Europa";
lanes[1].name = "Nordamerika";
lanes[7].name = "Region mit besonders vielen Ortsnamen ".repeat(6).trim();
const block = {
  regionen: lanes,
  epochen: lanes.map(({ id }) => ({ region: id, von: -500, bis: 2020, name: "Zeitraum" })),
  ereignisse: lanes.flatMap(({ id }, index) => Array.from({ length: 16 }, (_, i) => ({
    region: id, jahr: -400 + i * 150 + index, rang: i === 1 ? 3 : 1, art: "wissen",
    titel: "Ereignis " + (index + 1) + "." + (i + 1), text: text.slice(0, i === 15 ? 500 : 60), warum: text.slice(0, i === 15 ? 420 : 50),
  }))),
};
const workspace = workspaceSchema.parse({
  ...emptyWorkspace,
  topics: [topic("ge", "Geschichte"), topic("tree", "Natur"), topic("child", "Pflanzen", "tree")],
  notes: [
    note("time", "Weltgeschichte", text + "\n\n```zeitstrahl\n" + JSON.stringify(block) + "\n```\n\n" + text, "ge"),
    ...Array.from({ length: 28 }, (_, i) => note("leaf-" + i, "Pflanze " + i, text, "child")),
  ],
});

const browser = await engine.launch(engine === chromium ? { channel: "chrome" } : { executablePath: process.env.BRAIN_TEST_WEBKIT_PATH });
// Playwright only supports wheel input in desktop WebKit. Chromium also exercises native touch input.
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine === chromium, reducedMotion: "reduce" });
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.setDefaultTimeout(10000);
await page.route("**/*", route => {
  const url = new URL(route.request().url());
  if (url.origin !== origin) return route.abort();
  if (url.pathname === "/api/brain") {
    assert.equal(route.request().method(), "GET", "Layout checks are read only");
    return route.fulfill({ json: { workspace, revision: 1 } });
  }
  if (url.pathname.startsWith("/api/tutor")) return route.fulfill({ json: { enabled: false } });
  return route.continue();
});
const fits = async label => {
  await expect.poll(() => page.evaluate(() => {
    const doc = document.documentElement;
    return Math.max(doc.scrollWidth - innerWidth, doc.scrollHeight - innerHeight);
  }), { message: label + " fits without document scrolling" }).toBeLessThanOrEqual(1);
};
async function aboveDock(locator) {
  await expect.poll(() => locator.evaluate(el => {
    const { top, bottom } = el.getBoundingClientRect();
    const dock = document.querySelector(".sb-bar")?.getBoundingClientRect();
    return top >= 0 && bottom <= (dock?.height ? dock.top : innerHeight) + 1;
  })).toBe(true);
}
async function swipeUp(locator) {
  const box = await locator.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  try {
    const x = box.x + box.width * .72;
    for (let i = 0; i <= 8; i++) {
      const y = box.y + box.height * (.8 - i * .06);
      await cdp.send("Input.dispatchTouchEvent", { type: i ? "touchMove" : "touchStart", touchPoints: [{ x, y, id: 1 }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally { await cdp.detach(); }
}
async function checkRegionSelection(timeline, panel) {
  const menu = timeline.locator(".tl-regions-trigger");
  const headings = timeline.locator(".tl-lane-head strong");
  await menu.click();
  await page.getByRole("button", { name: "Nur Europa anzeigen" }).click();
  await expect(headings).toHaveText(["Europa"]);
  await menu.click();
  await page.getByRole("button", { name: "Vergleich wiederherstellen" }).click();
  await expect(headings).toHaveCount(8);

  const list = timeline.getByRole("button", { name: "Ereignisliste" }), rows = timeline.locator(".tl-list button");
  await menu.click();
  await page.getByRole("button", { name: "Nur Europa anzeigen" }).click();
  await list.click();
  await expect(list).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(16);
  await expect(rows.filter({ hasText: "Europa" })).toHaveCount(16);
  await list.click();
  await expect(timeline.locator(".tl-plot")).toBeVisible();

  await page.setViewportSize({ width: 320, height: 568 });
  const stops = timeline.locator(".ch-stop"), compare = timeline.getByRole("button", { name: "Zwei Regionen vergleichen" });
  await timeline.getByRole("button", { name: "Nordamerika", exact: true }).click();
  await expect(stops).toHaveCount(16);
  await expect(stops.first()).toContainText("Ereignis 2.1");
  await expect(compare).toBeInViewport();
  await fits("One region on a small phone");
  await compare.click();
  await expect(timeline.getByLabel("Linke Region")).toHaveValue("region-1");
  await expect(timeline.getByLabel("Rechte Region")).toHaveValue("region-0");
  await expect(timeline.locator(".ch-cell")).toHaveCount(32);
  await fits("Two regions on a small phone");
  await compare.click();

  await page.setViewportSize({ width: 390, height: 844 });
  await timeline.locator(".tl-compare").click();
  await expect(panel.locator(".tl-now article")).toHaveCount(8);
  await panel.locator(".tl-close").click();
}
try {
  await page.goto(origin, { waitUntil: "networkidle" });
  const map = page.locator(".landscape-map");
  await fits("Map");
  await aboveDock(map);
  // The ring of a Gebiet lies below its folders, so it is opened with the keyboard here.
  await map.getByRole("link", { name: /^Geschichte,/ }).focus();
  await page.keyboard.press("Enter");
  const timeline = page.locator(".area-view .timeline");
  await expect(timeline).toBeVisible();
  for (const [width, height] of [[320, 568], [667, 375], [844, 390], [768, 900], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await fits(`Timeline ${width} × ${height}`);
    await aboveDock(timeline.locator(".tl-compare"));
  }
  const lanesScroll = timeline.locator(".tl-scroll");
  const cursor = timeline.locator(".tl-handle");
  const year = await cursor.innerText();
  const axisTop = (await cursor.boundingBox()).y;
  await lanesScroll.hover();
  await page.mouse.wheel(0, 560);
  await expect.poll(() => lanesScroll.evaluate(el => el.scrollTop)).toBeGreaterThan(300);
  await expect.poll(async () => Math.abs((await cursor.boundingBox()).y - axisTop), { message: "The year stays visible when scrolling regions" }).toBeLessThan(1);
  assert.equal(await cursor.innerText(), year, "Scrolling does not zoom");
  await expect(timeline.getByLabel("Zeit stauchen")).toBeDisabled();
  await timeline.locator(".tl-plot").dispatchEvent("wheel", { ctrlKey: true, clientX: 500, deltaY: -30 });
  await expect(timeline.getByLabel("Zeit stauchen")).toBeEnabled();
  await timeline.getByRole("button", { name: "Alles", exact: true }).click();
  const lastRegion = timeline.locator(".tl-lane-head strong").last();
  assert.ok(await lastRegion.evaluate(el => el.clientHeight <= el.parentElement.clientHeight), "Long region names stay in their row");
  await timeline.getByRole("button", { name: /^Ereignis 8\.1,/ }).click();
  const panel = page.locator(".tl-detail:visible");
  await expect(panel.locator(".tl-detail-head")).toBeVisible();
  assert.ok(await panel.locator(".tl-detail-head").evaluate(el => el.clientHeight < 70), "The heading leaves space for the explanation");
  await aboveDock(panel.getByRole("button", { name: "Schließen" }));
  await aboveDock(panel.getByRole("button", { name: "Zur Region" }));
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  await checkRegionSelection(timeline, panel);
  const chronicle = timeline.locator(".ch-scroll"), stops = timeline.locator(".ch-stop");
  await stops.last().click();
  await expect(panel.getByRole("heading", { name: "Ereignis 2.16" })).toBeVisible();
  const explanation = panel.locator(".tl-detail-scroll");
  await explanation.evaluate(el => { el.scrollTop = el.scrollHeight; });
  assert.ok(await explanation.evaluate(el => el.scrollTop > 0));
  await expect(panel.locator(".tl-close")).toBeInViewport();
  await expect(panel.getByRole("button", { name: "Zur Region" })).toBeInViewport();
  await panel.getByRole("button", { name: "Im Zeitstrahl" }).click();
  await expect(panel).toHaveCount(0);
  await expect(stops.last()).toBeInViewport();
  await chronicle.evaluate(el => el.scrollTo(0, 0));
  const output = timeline.locator(".ch-scrub output");
  await expect(output).toHaveText("399 v. Chr.");
  if (engine === chromium) await swipeUp(chronicle); else await chronicle.evaluate(el => el.scrollTo(0, 600));
  await expect(output).not.toHaveText("399 v. Chr.");
  await expect(timeline.locator(".ch-head").first()).toBeInViewport();
  await stops.nth(8).click();
  await panel.getByRole("button", { name: "Zur Region" }).click();
  const reader = page.locator(".entry-scroll");
  const inNote = reader.locator(".chronicle");
  await turnTo(page, inNote);
  await expect(inNote).toBeVisible();
  await expect(inNote.locator(".ch-stop")).toHaveCount(0);
  await inNote.locator(".ch-head button").click();
  await expect(inNote.locator(".ch-stop")).toHaveCount(16);
  await inNote.locator(".ch-head").evaluate(el => el.scrollIntoView({ block: "center" }));
  const before = await reader.evaluate(el => el.scrollTop);
  if (engine === chromium) await swipeUp(reader);
  else { await reader.hover(); await page.mouse.wheel(0, 210); }
  await expect.poll(() => reader.evaluate(el => el.scrollTop)).toBeGreaterThan(before + 60);
  await inNote.locator(".ch-stop").nth(4).click();
  await expect(panel).toBeVisible();
  await expect(panel.locator(".tl-close")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(reader).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(reader).toHaveCount(0);

  await page.getByRole("button", { name: "Zurück", exact: true }).click();
  await map.getByRole("link", { name: /^Natur,/ }).focus();
  await page.keyboard.press("Enter");
  const folder = page.locator(".sb-folder"), leaves = page.locator(".sb-entry");
  await expect(leaves).toHaveCount(28);
  await folder.click();
  await expect(leaves).toHaveCount(0);
  await folder.click();
  await leaves.last().click();
  const sheet = page.getByRole("dialog", { name: "Pflanze 27", exact: true });
  await expect(sheet.getByRole("button", { name: /^Lesen/ })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(leaves.last()).toBeFocused();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "The entries fit the width");
  await openView(page, "Bibliothek");
  await page.getByRole("combobox", { name: "Zustand", exact: true }).selectOption("archive");
  await expect(page.getByText("Hier ist nichts", { exact: true })).toBeVisible();
  assert.deepEqual(errors, []);
  console.log(`PASS (${engine.name()}): map, folder with entries, single regions, comparison, scrollable lanes, event list, details, embedded timeline, mobile navigation and rotation.`);
} finally {
  await browser.close();
}
