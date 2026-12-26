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
  note("ge-west", "ge-r", "Geschichte des Westens: Probe", "Der Westen.\n\n" + fence({ regionen: [{ id: "west", name: "Westen" }, { id: "mitte", name: "Mitte", teil_von: "west" }], epochen: [{ von: -27, bis: 476, name: "Kaiserreich" }, { region: "mitte", von: 962, bis: 1806, name: "Altes Reich" }], ereignisse: [{ jahr: -44, rang: 1, art: "politik", titel: "Iden des März", text: "Caesar stirbt.", warum: "Die Republik endet." }, { region: "mitte", jahr: 1450, ca: true, rang: 1, art: "wissen", titel: "Buchdruck" }, { jahr: -100, bis: -44, rang: 2, art: "politik", titel: "Julius Probe", text: "Feldherr vor den Iden des März.", notiz: "ge-probe" }] })),
  note("ge-ost", "ge-r", "Geschichte des Ostens: Probe", fence({ regionen: [{ id: "ost", name: "Osten" }], epochen: [{ von: -221, bis: 220, name: "Qin & Han" }], ereignisse: [{ jahr: -221, rang: 1, art: "politik", titel: "Einigung" }, { jahr: -40, rang: 2, art: "handel", titel: "Karawanen" }, { jahr: -90, bis: -20, rang: 2, art: "kultur", titel: "Li Beispiel", notiz: "ge-li" }, { jahr: 105, rang: 2, art: "wissen", titel: "Papier" }] })),
  note("ge-probe", "ge-r", "Julius Probe: Feldherr", '![Porträt: Julius Probe](/api/media/00000000-0000-4000-8000-000000000001 "Illustration")\n\n**100–44 v. Chr.**\n\n## Aufstieg\n\nEr kannte Li Beispiel nicht.\n\n## Zur selben Zeit\n\n- Li Beispiel reist, die Karawanen ziehen nach Westen.'),
  note("ge-li", "ge-r", "Li Beispiel: Gelehrter", '![Porträt: Li Beispiel](/api/media/00000000-0000-4000-8000-000000000002)\n\nEin Gelehrter.'),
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
  if (url.pathname.startsWith("/api/media/")) return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><rect width="640" height="640" fill="#e8a"/></svg>' });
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
  await expect(detail.getByRole("button", { name: "Eintrag öffnen", exact: true })).toHaveCount(0);
  await detail.getByRole("button", { name: "Zur Region", exact: true }).click();
  await expect(page.getByRole("dialog", { name: /^Geschichte des Westens/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await timeline.getByRole("button", { name: "Iden des März, 44 v. Chr.", exact: true }).click();

  console.log("Checking names lead on inside the card and back again");
  await detail.getByRole("button", { name: /^Karawanen/ }).click();
  await expect(detail.getByRole("heading", { name: "Karawanen" })).toBeVisible();
  await detail.getByRole("button", { name: "Iden des März", exact: true }).click();
  await expect(detail.getByRole("heading", { name: "Iden des März" })).toBeVisible();
  await detail.getByRole("button", { name: /^Davor: Julius Probe/ }).click();
  await expect(detail.locator("img.tl-cover")).toBeVisible();
  await detail.locator("p .glossary-term", { hasText: "Iden des März" }).click();
  await detail.getByRole("button", { name: "Julius Probe", exact: true }).click();
  await detail.getByRole("button", { name: "Eintrag öffnen", exact: true }).click();

  console.log("Checking names in an entry: card, entry, back to where it was read");
  const reader = name => page.getByRole("dialog", { name });
  await expect(reader(/^Julius Probe/)).toBeVisible();
  await expect(page.locator(".entry-article .glossary-term", { hasText: "Li Beispiel" })).toHaveCount(2);
  await page.locator(".entry-article .glossary-term", { hasText: "Li Beispiel" }).first().click();
  await expect(page.locator(".tl-sheet").getByRole("heading", { name: "Li Beispiel" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".tl-sheet")).toHaveCount(0);
  await expect(reader(/^Julius Probe/)).toBeVisible();
  await page.locator(".entry-article .glossary-term", { hasText: "Li Beispiel" }).last().click();
  await page.locator(".tl-sheet").getByRole("button", { name: "Eintrag öffnen", exact: true }).click();
  await expect(reader(/^Li Beispiel/)).toBeVisible();
  await page.locator(".entry-toolbar").getByRole("button", { name: "Zurück zu Julius Probe" }).click();
  await expect(reader(/^Julius Probe/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Zurück zu/ })).toHaveCount(0);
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
      const chronicle = timeline.locator(".ch-scroll"), stop = title => timeline.locator(".ch-stop", { has: page.locator("strong", { hasText: title }) });
      await expect(stop("Julius Probe").locator("img")).toBeVisible();
      await expect(stop("Iden des März")).toContainText("Westen");
      if (width === 390) await page.screenshot({ path: ".sites-runtime/qa/timeline-mobile.png", fullPage: true });
      await timeline.getByRole("button", { name: "Westen", exact: true }).click();
      await expect(timeline.locator(".ch-head", { hasText: "Kaiserreich" })).toContainText("27 v. Chr. – 476 n. Chr.");
      await timeline.locator(".ch-head button").first().click();
      await page.getByRole("dialog").getByRole("button", { name: /^Kaiserreich/ }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);

      await stop("Julius Probe").click();
      const sheet = page.locator(".tl-sheet");
      await expect(sheet.getByRole("heading", { name: "Julius Probe" })).toBeVisible();
      assert.equal(await sheet.locator(".tl-detail-scroll").evaluate(box => box.scrollWidth <= box.clientWidth), true, `card ${width} fits`);
      await sheet.getByRole("button", { name: /^Li Beispiel/ }).first().click();
      await sheet.getByRole("button", { name: "Im Zeitstrahl", exact: true }).click();
      await expect(page.locator(".tl-sheet")).toHaveCount(0);
      await expect(timeline.getByRole("button", { name: "Osten", exact: true })).toHaveAttribute("aria-pressed", "true");
      await expect(stop("Li Beispiel")).toBeInViewport();

      await timeline.getByRole("button", { name: "Zwei Regionen vergleichen", exact: true }).click();
      await expect(timeline.getByLabel("Linke Region")).toHaveValue("ost");
      await timeline.getByLabel("Rechte Region").selectOption("mitte");
      await expect(timeline.locator(".ch-cell", { hasText: "Buchdruck" })).toHaveCount(1);
      await expect(chronicle).toHaveAttribute("aria-label", "Osten und Mitte im Vergleich");
      await fits(`Vergleich ${width}`);
      await timeline.getByRole("button", { name: /^Was gleichzeitig geschah/ }).click();
      await expect(sheet).toContainText("Westen");
      await page.keyboard.press("Escape");
    }
  }
  assert.deepEqual(errors, []);
  console.log("Timeline: lanes, parts, details, names and the way back, filters, bridges, zoom, keyboard, note focus and four widths passed. No database writes.");
} finally {
  await browser.close();
}
