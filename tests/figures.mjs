import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";

const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Local tests only.");
const fence = value => "```schaubild\n" + (typeof value === "string" ? value : JSON.stringify(value, null, 2)) + "\n```";
const content = [
  fence({ form: "stufen", titel: "Aus Daten wird Wissen", stufen: ["Daten | rohe Werte", "Information | geordnet", "* Wissen | verstanden und genutzt"], text: "Erst die Einordnung trägt eine Entscheidung." }),
  fence({ form: "raster", titel: "Vier Felder", spalten: ["Vorhersage ja", "Vorhersage nein"], zeilen: [{ titel: "Wirklich ja", felder: ["* 40", "10"] }, { titel: "Wirklich nein", felder: ["5", "45"] }] }),
  fence('{ "form": "stufen", "stufen": ["nur eine"] }'),
].join("\n\nDazwischen steht Text.\n\n");
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const viewport of [{ width: 320, height: 700 }, { width: 1280, height: 900 }]) {
    const page = await browser.newPage({ viewport }), errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin, { waitUntil: "networkidle" });
    await page.getByText("Gespeichert", { exact: true }).waitFor({ state: "attached" });
    await page.getByRole("button", { name: "Neue Notiz", exact: true }).click();
    const editor = page.getByRole("dialog", { name: "Ein neuer Gedanke", exact: true });
    await editor.getByRole("textbox", { name: /^Inhalt/ }).fill(content);
    await editor.getByRole("tab", { name: "Vorschau", exact: true }).click();
    const steps = editor.getByRole("img", { name: "Aus Daten wird Wissen", exact: true });
    await expect(steps).toBeVisible({ timeout: 60000 });
    await expect(steps).toContainText("verstanden");
    await expect(editor.getByText("Erst die Einordnung trägt eine Entscheidung.")).toBeVisible();
    await expect(editor.locator(".drawing")).toHaveCount(2);
    await expect(editor.locator(".learning-block-error")).toHaveCount(1);
    const smallest = await editor.locator(".drawing").evaluateAll(drawings => Math.min(...drawings.flatMap(drawing => {
      const scale = drawing.getBoundingClientRect().width / drawing.viewBox.baseVal.width;
      return [...drawing.querySelectorAll("text")].map(text => parseFloat(text.getAttribute("font-size")) * scale);
    })));
    assert.ok(smallest >= 12, `Text stays readable, smallest is ${smallest}px`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "No horizontal overflow");
    await editor.getByRole("button", { name: "Aus Daten wird Wissen vergrößern", exact: true }).click();
    const zoom = page.getByRole("dialog", { name: "Aus Daten wird Wissen", exact: true });
    await expect(zoom.locator(".diagram-viewport").getByRole("img")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(zoom).toHaveCount(0);
    await expect(editor).toBeVisible();
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("PASS: figures drawn in the preview at 320 and 1280 px, readable text, zoom with their title, a broken figure shows its error.");
} finally {
  await browser.close();
}
