import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { seedWorkspace } from "../lib/brain/seed.ts";
import { workspaceSchema } from "../lib/brain/model.ts";

const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("UI checks must use localhost.");
// Intercepted workspace requests: this check never writes to a database.
const fence = data => "```zeitstrahl\n" + JSON.stringify(data) + "\n```";
const stamp = "2026-12-11T09:00:00.000Z";
const note = (id, topicId, title, content) => ({ id, title, summary: "", content, topicId, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: stamp, updatedAt: stamp });
const fixture = structuredClone(seedWorkspace);
fixture.topics.push({ id: "ge", title: "Geschichte", description: "", color: "orange", parentId: null }, { id: "ge-r", title: "Weltregionen", description: "", color: "orange", parentId: "ge" });
fixture.notes.push(
  note("ge-start", "ge", "Weltgeschichte: Was gleichzeitig geschah", fence({ reihenfolge: ["west", "ost"], verbindungen: [{ titel: "Seidenstraße", text: "Karawanen verbinden Ost und West.", stationen: [{ region: "ost", jahr: -130 }, { region: "west", jahr: 1 }] }] })),
  note("ge-west", "ge-r", "Geschichte des Westens: Probe", "Der Westen.\n\n" + fence({ regionen: [{ id: "west", name: "Westen" }, { id: "mitte", name: "Mitte", teil_von: "west" }], epochen: [{ von: -27, bis: 476, name: "Kaiserreich" }, { region: "mitte", von: 962, bis: 1806, name: "Altes Reich" }], ereignisse: [{ jahr: -44, rang: 1, art: "politik", titel: "Iden des März", text: "Caesar stirbt.", warum: "Die Republik endet." }, { region: "mitte", jahr: 1450, ca: true, rang: 1, art: "wissen", titel: "Buchdruck" }] })),
  note("ge-ost", "ge-r", "Geschichte des Ostens: Probe", fence({ regionen: [{ id: "ost", name: "Osten" }], epochen: [{ von: -221, bis: 220, name: "Qin & Han" }], ereignisse: [{ jahr: -221, rang: 1, art: "politik", titel: "Einigung" }, { jahr: -40, rang: 2, art: "handel", titel: "Karawanen" }, { jahr: 105, rang: 2, art: "wissen", titel: "Papier" }] })),
);
const workspace = workspaceSchema.parse(fixture);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.setDefaultTimeout(15000);
await page.route("**/*", async route => {
  const url = new URL(route.request().url());
  if (["http:", "https:"].includes(url.protocol) && url.origin !== origin) return route.abort();
  if (url.pathname === "/api/brain") {
    if (route.request().method() !== "GET") return route.fulfill({ status: 500, json: { error: "Dieser Test speichert nichts." } });
    return route.fulfill({ json: { workspace, revision: 1 } });
  }
  if (url.pathname.startsWith("/api/tutor")) return route.fulfill({ json: { enabled: false } });
  return route.continue();
});
const fits = async label => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${label} fits`);
const timeline = page.getByRole("region", { name: "Zeitstrahl", exact: true });
try {
  await mkdir(".sites-runtime/qa", { recursive: true });
  await page.goto(origin + "/#gebiet=ge", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Geschichte");
  await expect(timeline.locator(".tl-lane-head")).toHaveCount(2);
  await expect(timeline.locator(".tl-lane-head").first()).toContainText("Westen");
  await timeline.getByRole("button", { name: "Teilregionen von Westen", exact: true }).click();
  await expect(timeline.locator(".tl-lane-head")).toHaveCount(3);

  console.log("Checking event details, the same-time list and the way to the note");
  await timeline.getByRole("button", { name: "Iden des März, 44 v. Chr.", exact: true }).click();
  const detail = timeline.locator(".tl-detail");
  await expect(detail.getByRole("heading", { name: "Iden des März" })).toBeVisible();
  await expect(detail).toContainText("Die Republik endet.");
  await expect(detail).toContainText("Karawanen");
  await detail.getByRole("button", { name: "Eintrag öffnen", exact: true }).click();
  await expect(page.getByRole("dialog", { name: /^Geschichte des Westens/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  console.log("Checking filters, bridges, zoom and keyboard");
  await timeline.getByRole("button", { name: "Politik & Krieg", exact: true }).click();
  await expect(timeline.getByRole("button", { name: /^Iden des März/ })).toHaveCount(0);
  await timeline.getByRole("button", { name: "Politik & Krieg", exact: true }).click();
  await timeline.getByRole("button", { name: "Seidenstraße", exact: true }).click();
  await expect(detail).toContainText("Karawanen verbinden Ost und West.");
  const before = await timeline.locator(".tl-tick").allTextContents();
  await timeline.getByRole("button", { name: "Zeit auseinanderziehen", exact: true }).click();
  await expect.poll(() => timeline.locator(".tl-tick").allTextContents()).not.toEqual(before);
  const zoomed = await timeline.locator(".tl-tick").allTextContents();
  await timeline.locator(".tl-plot").focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => timeline.locator(".tl-tick").allTextContents()).not.toEqual(zoomed);
  await page.screenshot({ path: ".sites-runtime/qa/timeline-desktop.png", fullPage: true });

  console.log("Checking a region note opens the Gebiet timeline on its own region");
  await page.goto("about:blank");
  await page.goto(origin + "/#note=ge-ost", { waitUntil: "networkidle" });
  const inNote = page.getByRole("dialog").getByRole("region", { name: "Zeitstrahl", exact: true });
  await expect(inNote.locator(".tl-lane-head")).toHaveCount(1);
  await expect(inNote.locator(".tl-lane-head")).toContainText("Osten");
  await expect(inNote.getByRole("button", { name: "Einigung, 221 v. Chr.", exact: true })).toBeVisible();

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("about:blank");
    await page.goto(origin + "/#gebiet=ge", { waitUntil: "networkidle" });
    await expect(timeline).toBeVisible();
    await fits(`Gebiet ${width}`);
    if (width < 640) {
      await expect(timeline.getByLabel("Linke Region")).toHaveValue("west");
      await timeline.getByLabel("Rechte Region").selectOption("mitte");
      await expect(timeline.getByRole("button", { name: "Buchdruck, ca. 1450", exact: true })).toBeVisible();
      if (width === 390) await page.screenshot({ path: ".sites-runtime/qa/timeline-mobile.png", fullPage: true });
    }
  }
  assert.deepEqual(errors, []);
  console.log("Timeline: lanes, parts, details, note link, filters, bridges, zoom, keyboard, note focus and four widths passed. No database writes.");
} finally {
  await browser.close();
}
