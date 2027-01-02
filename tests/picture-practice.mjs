import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import { emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";
import { pictureRound, pictureSeries } from "../lib/brain/picture-round.ts";
import { todayTab, turnTo } from "./navigation.mjs";

const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw Error("Local tests only");
const stamp = "2026-03-16T12:00:00.000Z";
const note = (id, title, content) => ({ id, title, content, summary: "Kurzer Überblick über " + title, topicId: null,
  favorite: false, tags: [], relatedIds: [], archived: false, createdAt: stamp, updatedAt: stamp });
const figure = { form: "zeitachse", titel: "Elf Jahre Feldzug", punkte: [
  { zeit: "334 v. Chr.", name: "Granikos | Erster Sieg" }, { zeit: "333", name: "Issos | Dareios flieht." },
  { zeit: "331", name: "Gaugamela | Weite Ebene" }, { zeit: "326", name: "Hydaspes" }, { zeit: "323", name: "Babylon" },
] };
const article = note("alex", "Alexander der Große", "## Aufstieg\n\nDrei Jahre lang ist **Aristoteles** sein Lehrer. Aristoteles ist Philosoph.\n\n```schaubild\n" + JSON.stringify(figure) + "\n```");
const lesson = note("ari", "Aristoteles", "Ein Schüler von Platon.");
article.relatedIds = [lesson.id];
const notes = [article, lesson, note("pl", "Platon", "Ein Schüler des Sokrates."), note("arch", "Lehrer", "Archiv")];
notes[3].archived = true;
const workspace = workspaceSchema.parse({ ...emptyWorkspace, notes });
const day = Date.parse("2026-03-18") / 86400000;
const game = pictureRound(pictureSeries(article.content), day);
await mkdir(".sites-runtime/qa", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [320, 390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: width === 320 ? 600 : 820 }, reducedMotion: "reduce", hasTouch: true });
    const errors = [], writes = [];
    await page.clock.setFixedTime(new Date("2026-03-18T12:00:00Z"));
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(15000);
    await page.route("**/api/brain", route => {
      if (route.request().method() === "GET") return route.fulfill({ json: { workspace, revision: 1 } });
      writes.push(route.request().postDataJSON());
      return route.fulfill({ json: { revision: 2 } });
    });
    const reader = page.locator(".entry-reader"), dialog = page.locator(".picture-dialog");
    const button = name => dialog.getByRole("button", { name, exact: true });
    async function check(name) {
      await expect(dialog).toBeVisible();
      assert.ok(await dialog.evaluate(el => [el, ...el.querySelectorAll(".picture-body, footer")].every(e => e.scrollWidth <= e.clientWidth + 1)
        && el.getBoundingClientRect().bottom <= innerHeight));
      await page.screenshot({path: ".sites-runtime/qa/" + name + width + ".png"});
    }
    await page.goto(origin + "/#note=alex", { waitUntil: "domcontentloaded", timeout: 90000 });
    const term = reader.locator(".glossary-term");
    await expect(term).toHaveCount(1, {timeout:30000});
    await turnTo(page, term);
    await term.tap();
    const card = page.locator(".term-preview");
    await expect(card.locator(".mention-quote")).toContainText("Drei Jahre lang ist Aristoteles sein Lehrer.");
    await page.screenshot({path: ".sites-runtime/qa/mention" + width + ".png"});
    await page.goBack();
    await expect(card).toHaveCount(0);
    await expect(reader).toBeVisible();
    await term.tap();
    await card.getByText("Ganzen Lerninhalt öffnen").tap();
    await expect(reader.locator(".entry-title")).toHaveText("Aristoteles");
    await page.goBack();
    await expect(reader.locator(".entry-title")).toHaveText("Alexander der Große");
    // The entry opens where it was left; the picture round is on its first page.
    for (const back = page.getByRole("button", { name: "Seite zurück", exact: true }); !await reader.locator(".picture-start").isVisible();) await back.tap();
    await reader.locator(".picture-start").tap();
    await dialog.locator(".picture-question").evaluate(el => el.decode());
    await check("picture");
    await button(game.choices.find(item => item !== game.target).label).tap();
    await expect(dialog.locator(".tap-feedback")).toContainText("Noch nicht ganz");
    await button("Nochmal").tap();
    await button(game.target.label).tap();
    await expect(dialog.locator(".tap-feedback")).toContainText("Richtig!");
    await button("Weiter").tap();
    const pick = label => dialog.locator(".picture-order button").filter({ hasText: label }).tap();
    await pick(game.order[2].label);
    await button("Letztes Bild zurücknehmen").tap();
    await check("order");
    for (const item of game.order) await pick(item.label);
    await expect(dialog.locator(".tap-feedback")).toContainText("Richtig!");
    assert.equal(writes.length, 0);
    await button("Abschließen").tap();
    await expect(dialog).toContainText("Bildrunde abgeschlossen");
    assert.equal(writes.length, 1);
    assert.ok(JSON.stringify(writes[0]).includes("practiced"));
    await button("Neue Runde").tap();
    await expect(dialog.locator(".picture-question")).toHaveAttribute("src", "/history/issos.webp");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(reader).toBeVisible();
    await page.goto(origin + "/#heute");
    await todayTab(page, "Training");
    await page.locator(".pause-start").tap();
    await check("pause");
    await expect(dialog).toContainText("1 von 3");
    const cdp = await page.context().newCDPSession(page);
    const box = await dialog.locator(".pause-body").boundingBox();
    const swipe = (type, fraction) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: fraction ?
      [{ x: box.x + box.width * fraction, y: box.y + box.height / 2 }] : [] });
    await swipe("touchStart", .8);
    await swipe("touchMove", .55);
    await swipe("touchMove", .22);
    await swipe("touchEnd");
    await expect(dialog).toContainText("2 von 3");
    await button("Vorige Karte").tap();
    await button("Eintrag").tap();
    await expect(reader.locator(".entry-title")).toHaveText("Alexander der Große");
    await page.goBack();
    await expect(page.locator(".pause-start")).toBeVisible();
    assert.equal(writes.length, 1);
    assert.deepEqual(errors, []);
    console.log("PASS linked entry, pictures, order, save, pause, swipe and back", width);
    await page.close();
  }
} finally { await browser.close(); }
