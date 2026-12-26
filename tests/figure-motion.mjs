import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";

// Drawings build themselves up when seen, can be walked through part by part, and change between states.
const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Local tests only.");
const fence = value => "```schaubild\n" + JSON.stringify(value) + "\n```";
const bars = (a, b) => ({ form: "diagramm", balken: [{ name: "Reihe", wert: a, zahl: String(a) }, { name: "* Hälfte", wert: b, zahl: String(b) }] });
const content = [
  fence({ form: "ablauf", titel: "Weg einer Anfrage", quelle: 'flowchart TD\nA["Browser"] --> B["Server"]\nB --> C["Daten"]\nB --> D["Antwort"]' }),
  fence({ form: "wandel", titel: "Suchen", regler: "Einträge", zustaende: [{ name: "wenige", text: "Kein Unterschied.", bild: bars(10, 4) }, { name: "viele", text: "Großer Unterschied.", bild: bars(90, 8) }] }),
  fence({ form: "wandel", titel: "Zwei Zustände", zustaende: [{ name: "an", bild: { form: "stufen", stufen: ["* eins", "zwei"] } }, { name: "aus", bild: { form: "stufen", stufen: ["eins", "* zwei"] } }] }),
  fence({ form: "vergleich", titel: "Nur zwei Teile", seiten: [{ titel: "links" }, { titel: "rechts" }] }),
  fence({ form: "ablauf", titel: "Langer Ablauf", quelle: "flowchart TD\n" + Array.from({ length: 11 }, (_, i) => `N${i}["Station ${i}"] --> N${i + 1}["Station ${i + 1}"]`).join("\n") }),
].join("\n\nText dazwischen.\n\n");
const browser = await chromium.launch({ channel: "chrome", headless: true });
async function preview(options) {
  const page = await browser.newPage(options), errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await page.getByText("Gespeichert", { exact: true }).waitFor({ state: "attached", timeout: 60000 });
  await page.getByRole("button", { name: "Neue Notiz", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Ein neuer Gedanke", exact: true });
  await editor.getByRole("textbox", { name: /^Inhalt/ }).fill(content);
  await editor.getByRole("tab", { name: "Vorschau", exact: true }).click();
  const figures = editor.locator(".diagram-figure"); await expect(figures).toHaveCount(5, { timeout: 60000 });
  return { page, errors, editor, figures };
}
try {
  for (const viewport of [{ width: 390, height: 640 }, { width: 1280, height: 900 }]) {
    const { page, errors, editor, figures } = await preview({ viewport }), flow = figures.nth(0), slider = figures.nth(1), names = figures.nth(2);
    // A drawing below the fold waits for the reader.
    if (viewport.width === 390) await expect(figures.nth(3).locator(".drawing-frame")).toHaveAttribute("data-phase", "wait");
    await flow.scrollIntoViewIfNeeded();
    await expect(flow.locator(".drawing-frame")).toHaveAttribute("data-phase", "done", { timeout: 8000 });
    await expect(flow.locator("[data-build]")).toHaveCount(0);

    await flow.getByRole("button", { name: "Schritt für Schritt", exact: true }).click();
    const accent = () => flow.locator('path[data-place="now"][fill="#ff6b35"]'), now = flow.locator('text[data-place="now"]');
    await expect(now).toHaveText("Browser"); await expect(accent()).toHaveCount(1);
    await flow.getByRole("button", { name: "Weiter", exact: true }).click();
    await expect(now).toHaveText("Server"); await expect(flow.locator('path[data-part="0"][fill="#ff6b35"]')).toHaveCount(0);
    await expect(flow.locator(".drawing-run")).toHaveCount(1);
    await flow.locator("text", { hasText: "Antwort" }).click();
    await expect(now, "a tap on a part goes there").toHaveText("Antwort");
    await flow.getByRole("button", { name: "Zurück", exact: true }).click(); await expect(now).toHaveText("Daten");
    await flow.getByRole("button", { name: "Weiter", exact: true }).click(); await flow.getByRole("button", { name: "Alles zeigen", exact: true }).click();
    await expect(flow.locator("[data-place]")).toHaveCount(0);
    await flow.getByRole("button", { name: "Weg einer Anfrage vergrößern", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Weg einer Anfrage", exact: true })).toBeVisible(); await page.keyboard.press("Escape");

    await slider.scrollIntoViewIfNeeded();
    const range = slider.getByRole("slider"), height = (await slider.boundingBox()).height;
    await expect(slider.locator(".drawing")).toContainText("10"); await expect(range).toHaveAttribute("aria-valuetext", "wenige");
    await range.focus(); await page.keyboard.press("ArrowRight");
    await expect(slider.locator(".drawing")).toContainText("90"); await expect(slider.locator(".figure-says > [data-shown]")).toHaveText("Großer Unterschied.");
    assert.equal((await slider.boundingBox()).height, height, "the page keeps its height");
    await slider.getByRole("button", { name: "Abspielen", exact: true }).click(); await expect(range).toHaveValue("0"); await expect(range).toHaveValue("1", { timeout: 4000 });
    await names.getByRole("button", { name: "aus", exact: true }).click();
    await expect(names.getByRole("button", { name: "aus", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(figures.nth(3).getByRole("button", { name: "Schritt für Schritt" }), "two parts need no walk").toHaveCount(0);
    if (viewport.width === 390) {
      await page.setViewportSize({ width: 320, height: 568 });
      const long = figures.last();
      await long.getByRole("button", { name: "Schritt für Schritt" }).click();
      for (let i = 0; i < 12; i++) {
        const label = long.locator('text[data-place="now"]').filter({ hasText: "Station" });
        await expect(label).toHaveText("Station " + i);
        await expect(label).toBeInViewport({ ratio: .95 });
        await expect(long.locator(".figure-walk")).toBeInViewport({ ratio: .95 });
        if (i === 6) await page.screenshot({ path: ".sites-runtime/qa/long-walk.png", animations: "disabled" });
        await long.getByRole("button", { name: i === 11 ? "Alles zeigen" : "Weiter", exact: true }).click();
      }
      await expect(long.locator(".figure-walk")).toHaveCount(0);
    }
    for (const box of await editor.locator(".figure-round").evaluateAll(list => list.map(item => item.getBoundingClientRect().width))) assert.ok(box >= 36);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "No horizontal overflow");
    assert.deepEqual(errors, []); await page.close();
  }
  const { page, errors, figures } = await preview({ viewport: { width: 390, height: 640 }, reducedMotion: "reduce" });
  await expect(figures.nth(3).locator(".drawing-frame"), "without movement every drawing stands at once").toHaveAttribute("data-phase", "done");
  assert.deepEqual(errors, []); await page.close();
  console.log("PASS: drawings build up when seen, walk with tap and buttons, slider and names change them, height stays, reduced motion.");
} finally { await browser.close(); }
