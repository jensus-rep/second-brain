import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";
import { formatVocabulary } from "../lib/brain/vocabulary.ts";
import { turnTo } from "./navigation.mjs";

const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw Error("Local tests only");
const stamp = "2026-03-16T12:00:00.000Z";
const events = ["Granikos", "Issos", "Gaugamela", "Hydaspes", "Babylon"];
const labels = ["erster Sieg über die Perser", "Dareios III. flieht.", "Das Perserreich fällt.", "Sieg in Indien, das Heer will umkehren.", "Er stirbt mit 32 Jahren."];
const figure = { form: "zeitachse", titel: "Elf Jahre Feldzug", punkte: events.map((name, i) => ({
  zeit: ["334 v. Chr.", "333", "331", "326", "323"][i], name: (i === 2 ? "* " : "") + name + " | " + labels[i],
})) };
const prose = "Vor und nach der Zeitachse wird weitergelesen. ".repeat(46);
const content = prose + "\n\n```schaubild\n" + JSON.stringify(figure) + "\n```\n\n" + prose;
const workspace = workspaceSchema.parse({ ...emptyWorkspace, notes: [
  { id: "alexander", title: "Alexander der Große", content, summary: "", tags: [], relatedIds: [], topicId: null,
    favorite: false, archived: false, createdAt: stamp, updatedAt: stamp },
] });
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [390, 320, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: width === 320 ? 640 : 844 }, reducedMotion: "reduce", hasTouch: true });
    const errors = [], images = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/api/brain") {
        assert.equal(route.request().method(), "GET");
        return route.fulfill({ json: { workspace, revision: 1 } });
      }
      if (url.pathname.startsWith("/history/")) images.push(url.pathname);
      return route.continue();
    });
    const address = origin + "/#note=alexander";
    await page.goto(address, { waitUntil: "domcontentloaded", timeout: 120000 });
    const reader = page.locator(".entry-reader"), scroll = reader.locator(".entry-scroll");
    const targets = reader.locator(".timeline-target"), card = page.locator(".event-card");
    await expect(targets).toHaveCount(5, { timeout: 90000 });
    if (width < 768) await turnTo(page, targets.first());
    await targets.first().evaluate(el => el.closest("figure").scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    assert.equal(images.length, 0);
    const top = () => scroll.evaluate(el => el.scrollTop);
    const check = async i => {
      await expect(card).toBeVisible();
      await expect(card.getByRole("heading")).toHaveText(events[i]);
      const width = await card.locator("img").evaluate(async el => {
        await el.decode();
        return el.naturalWidth;
      });
      assert.ok(width > 500);
      assert.ok(await card.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().bottom <= innerHeight));
      await expect(page.locator(".zoom-lightbox")).toHaveCount(0);
    };
    const position = await top();
    await targets.first().tap();
    await check(0);
    assert.equal(images.length, 1);
    await page.screenshot({ path: ".sites-runtime/qa/story-card-" + width + ".png" });
    for (let i = 1; i < events.length; i++) {
      await card.getByRole("button", { name: events[i], exact: true }).click();
      await check(i);
    }
    await card.getByRole("button", { name: "Hydaspes" }).click();
    await check(3);
    await card.getByRole("button", { name: "Zur Zeitachse" }).click();
    await expect(card).toHaveCount(0);
    await expect(targets.first()).toBeFocused();
    await expect.poll(top).toBe(position);
    await page.screenshot({ path: ".sites-runtime/qa/story-line-" + width + ".png" });
    const label = reader.locator(".drawing text").filter({ hasText: "Issos" });
    const rect = await label.boundingBox();
    await page.touchscreen.tap(rect.x + 5, rect.y + rect.height / 2);
    await check(1);
    await page.goBack();
    await expect(card).toHaveCount(0);
    await expect(reader).toBeVisible();
    await expect(page).toHaveURL(address);
    await expect.poll(top).toBe(position);
    await targets.first().tap();
    await check(0);
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await expect(reader).toBeVisible();
    assert.deepEqual(errors, []);
    await page.close();
    console.log("PASS timeline", width);
  }

  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, reducedMotion: "reduce", hasTouch: true });
  const phrase = "Selamat pagi.";
  const greeting = { form: "zeitachse", titel: "Der Gruß folgt dem Tag", punkte: [
    { zeit: "Morgen", name: phrase }, { zeit: "Abend", name: "Selamat malam." },
  ] };
  const lesson = workspaceSchema.parse({ ...emptyWorkspace,
    topics: [{ id: "sprache", title: "Indonesisch", description: "", color: "blue", parentId: null }],
    notes: [{ ...workspace.notes[0], id: "gruss", title: "Grüße", topicId: "sprache",
      content: "\x60\x60\x60schaubild\n" + JSON.stringify(greeting) + "\n\x60\x60\x60" }],
    cards: [{ id: "k1", noteId: "gruss", question: "Guten Morgen.", reviews: 0, intervalDays: 0, dueAt: stamp,
      answer: formatVocabulary({ sprache: "id", satz: phrase }) }],
  });
  await page.addInitScript(() => {
    window.said = [];
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class { constructor(text) { this.text = text; } }, configurable: true,
    });
    Object.defineProperty(window, "speechSynthesis", { value: {
      getVoices: () => [{ name: "Test", lang: "id-ID" }], cancel() {}, addEventListener() {}, removeEventListener() {},
      speak(item) { window.said.push(item.text); },
    } });
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/brain", route => route.fulfill({ json: { workspace: lesson, revision: 1 } }));
  await page.goto(origin + "/#note=gruss", { waitUntil: "domcontentloaded" });
  const reader = page.locator(".entry-reader");
  await expect(reader.locator(".timeline-target")).toHaveCount(2, { timeout: 30000 });
  await expect(reader.locator(".drawing-voice")).toHaveCount(0);
  await turnTo(page, reader.locator(".timeline-target").first());
  await reader.locator(".timeline-target").first().tap();
  await page.locator(".event-speech").tap();
  assert.deepEqual(errors, []);
  await expect.poll(() => page.evaluate(() => window.said)).toEqual([phrase]);
  await page.screenshot({ path: ".sites-runtime/qa/story-language.png" });
  console.log("PASS pronunciation from an illustrated timeline");
} finally { await browser.close(); }
