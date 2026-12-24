import assert from "node:assert/strict";
import { chromium, expect, webkit } from "@playwright/test";
import { emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";
import { openView } from "./navigation.mjs";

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

  await page.setViewportSize({ width: 320, height: 568 });
  const single = timeline.getByLabel("Region", { exact: true });
  const compare = timeline.getByRole("button", { name: "Vergleichen", exact: true });
  const range = timeline.getByRole("combobox", { name: "Zeitraum", exact: true });
  await range.selectOption({ label: "Seit 1900" });
  await timeline.getByRole("button", { name: "Europa ausblenden" }).press("Enter");
  await expect(single).toHaveValue("region-1");
  await expect(single).toBeFocused();
  await expect(timeline.locator(".tl-hide-region")).toHaveCount(0);
  await expect(timeline.locator(".tl-column")).toHaveCount(1);
  await expect(compare).toBeInViewport();
  await fits("Single region on a small phone");
  await compare.click();
  await expect(timeline.getByLabel("Linke Region")).toHaveValue("region-0");
  await expect(timeline.getByLabel("Rechte Region")).toHaveValue("region-1");
  await expect(range.locator("option:checked")).toHaveText("Seit 1900");
  await range.selectOption("0");

  await page.setViewportSize({ width: 390, height: 844 });
  await timeline.getByRole("button", { name: "Nordamerika ausblenden" }).click();
  await expect(single).toHaveValue("region-0");
  await expect(timeline.locator(".tl-event-date").first()).toHaveText("400 v. Chr.");
  await expect.poll(() => timeline.locator(".tl-event.is-wrap").first().evaluate(el =>
    el.clientWidth / el.closest(".timeline").querySelector(".tl-column").clientWidth
  ), { message: "Events use the full remaining column" }).toBeGreaterThan(.9);
  await expect(timeline.locator(".tl-mini i")).toHaveCount(15);
  await timeline.locator(".tl-compare").click();
  await expect(panel.locator(".tl-now h4")).toHaveText(["Europa"]);
  await panel.locator(".tl-close").click();
  const list = timeline.getByRole("button", { name: "Ereignisliste" });
  await list.click();
  const rows = timeline.locator(".tl-list button");
  await expect(rows).toHaveCount(16);
  await expect(rows.filter({ hasText: "Europa" })).toHaveCount(16);
  await page.setViewportSize({ width: 667, height: 375 });
  await expect(menu).toBeVisible();
  await expect(rows).toHaveCount(16);
  await page.setViewportSize({ width: 390, height: 844 });
  await single.selectOption("region-2");
  await expect(rows.filter({ hasText: "Region 3" })).toHaveCount(16);
  await single.selectOption("region-0");
  await compare.click();
  await expect(rows).toHaveCount(32);
  await list.click();
  await expect(timeline.locator(".tl-event-date")).toHaveCount(0);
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
  await aboveDock(panel.getByRole("button", { name: "Eintrag öffnen" }));
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  await checkRegionSelection(timeline, panel);
  await expect(timeline.getByLabel("Linke Region")).toBeVisible();
  const toggle = timeline.getByRole("button", { name: "Ereignisliste" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => toggle.evaluate(el => {
    const style = getComputedStyle(el);
    return style.color !== style.backgroundColor;
  }), { message: "The active list toggle has a visible icon" }).toBe(true);
  await toggle.click();
  await expect(timeline.locator(".tl-plot")).toBeVisible();
  await toggle.click();
  const rows = timeline.locator(".tl-list button");
  await expect(rows).toHaveCount(32);
  await expect(rows.nth(2)).toContainText("Ereignis 1.2");
  await rows.last().click();
  await expect(panel.getByRole("heading", { name: "Ereignis 2.16" })).toBeVisible();
  const explanation = panel.locator(".tl-detail-scroll");
  await explanation.evaluate(el => { el.scrollTop = el.scrollHeight; });
  assert.ok(await explanation.evaluate(el => el.scrollTop > 0));
  await expect(panel.locator(".tl-close")).toBeInViewport();
  await expect(panel.getByRole("button", { name: "Eintrag öffnen" })).toBeInViewport();
  await panel.getByRole("button", { name: "Hier hinzoomen" }).click();
  await expect(timeline.locator(".tl-plot")).toBeVisible();
  await expect(timeline.getByLabel("Zeit stauchen")).toBeEnabled();
  await expect(timeline.locator(".tl-plot")).toHaveCSS("touch-action", "none");
  if (engine === chromium) {
    const zoomYear = await cursor.innerText();
    await swipeUp(timeline.locator(".tl-plot"));
    await expect(cursor).not.toHaveText(zoomYear);
  }
  await timeline.getByLabel("Zeitraum", { exact: true }).selectOption("0");
  await timeline.locator(".tl-compare").click();
  await expect(panel.locator(".tl-now article")).toHaveCount(2);
  await panel.locator(".tl-close").click();
  await timeline.locator(".tl-event.is-wrap").first().click();
  await panel.getByRole("button", { name: "Eintrag öffnen" }).click();
  const reader = page.locator(".entry-scroll");
  const plot = reader.locator(".tl-plot");
  await expect(plot).toBeVisible();
  await expect(plot).toHaveCSS("touch-action", "pan-y");
  await plot.evaluate(el => el.scrollIntoView({ block: "center" }));
  const before = await reader.evaluate(el => el.scrollTop);
  if (engine === chromium) await swipeUp(plot);
  else { await plot.hover(); await page.mouse.wheel(0, 210); }
  await expect.poll(() => reader.evaluate(el => el.scrollTop)).toBeGreaterThan(before + 60);
  await reader.locator(".tl-event.is-wrap").first().click();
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
