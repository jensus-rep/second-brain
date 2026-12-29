import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";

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
    await targets.first().evaluate(el => el.closest("figure").scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    assert.equal(images.length, 0);
    const top = () => scroll.evaluate(el => el.scrollTop);
    const check = async i => {
      await expect(card).toBeVisible();
      await expect(card.getByRole("heading")).toHaveText(events[i]);
      await expect.poll(() => card.locator("img").evaluate(el => el.naturalWidth)).toBeGreaterThan(500);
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
} finally { await browser.close(); }
