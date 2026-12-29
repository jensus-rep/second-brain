import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { isBrainSave } from "./brain-request.mjs";
import { openView } from "./navigation.mjs";
import { ALPHABET, bridge, letterAt } from "../lib/brain/alphabet.ts";

// Plays rounds of the alphabet with positions, on a phone by touch and on a computer by keyboard. Writes only to localhost.
const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Alphabet tests may only mutate localhost.");
const api = origin + "/api/brain", shots = process.env.BRAIN_TEST_SHOTS;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, timezoneId: "Europe/Berlin" });
const page = await context.newPage();
page.setDefaultTimeout(30000);
page.setDefaultNavigationTimeout(120000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const shot = async name => { if (shots) { await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/alphabet-${name}.png`, fullPage: true }); } };
const snapshot = async () => { const response = await page.request.get(api); assert.equal(response.status(), 200); return response.json(); };
const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no horizontal scrolling");

for (let attempt = 0; ; attempt++) {
  try { await page.goto(origin, { waitUntil: "domcontentloaded" }); await snapshot(); break; }
  catch (error) { if (attempt === 40) throw error; await new Promise(done => setTimeout(done, 1500)); }
}
{
  const current = await snapshot(), workspace = { ...current.workspace };
  delete workspace.alphabet;
  const response = await page.request.put(api, { data: { workspace, revision: current.revision } });
  assert.equal(response.status(), 200, await response.text());
  await page.reload({ waitUntil: "domcontentloaded" });
}

await page.getByRole("region", { name: "Wissenslandkarte" }).waitFor();
await openView(page, "Denktraining");
const card = page.getByRole("region", { name: "Alphabet mit Stellen" }), round = page.getByRole("region", { name: "Alphabet üben" });
const heading = round.getByRole("heading"), result = page.getByRole("region", { name: "Ergebnis der Alphabet-Runde" });
await expect(card).toContainText("0 von 26 sitzen");
await expect(card.getByRole("listitem")).toHaveCount(26);
await card.scrollIntoViewIfNeeded();
await shot("01-karte");
await fits();
await card.getByRole("button", { name: /^Üben/ }).click();

const current = async () => { const shown = (await heading.innerText()).trim(), numbers = /[A-Z]/.test(shown); return { shown, numbers, n: numbers ? ALPHABET.indexOf(shown) + 1 : Number(shown) }; };
const next = async position => expect(round.getByRole("progressbar")).toHaveAccessibleName(new RegExp(`^Frage ${position} von`));
const tap = async text => { for (const key of text) await round.getByRole("button", { name: key, exact: true }).click(); };

// By touch: the first answer is wrong and the letter comes back, the rest is right.
let position = 1, missed = null, asked = 0;
await next(1);
await fits();
await shot("02-ziffern");
while (!await result.isVisible()) {
  const { shown, numbers, n } = await current(), right = numbers ? String(n) : letterAt(n);
  if (!missed) {
    missed = n;
    await tap(right[0] === "9" ? "8" : "9");
    await expect(round.getByLabel("Deine Antwort")).toHaveText(right);
    await expect(round.locator(".alphabet-question p")).toHaveText(bridge(n) || `${shown} ist ${n}.`);
    await shot("03-falsch");
    await round.getByRole("button", { name: "Weiter" }).click();
  } else {
    if (!numbers && asked === 0) { asked = position; await fits(); await shot("04-buchstaben"); }
    await tap(right);
  }
  position++;
  // After the last answer the round may close between the two looks, so the second one must not wait for it.
  const label = () => round.getByRole("progressbar").getAttribute("aria-label", { timeout: 300 }).catch(() => "");
  await expect.poll(async () => await result.isVisible() || (await label() ?? "").startsWith(`Frage ${position} `)).toBe(true);
}
assert.equal(asked, 11, "letters come first, numbers second");
await expect(result.getByRole("heading")).toHaveText(/^\d+ von 10 sofort gewusst$/);
await expect(result).toContainText("9 von 10");
await expect(result).toContainText(`${letterAt(missed)} ${missed}`);
await shot("05-ergebnis");
await fits();
await expect.poll(async () => (await snapshot()).workspace.alphabet?.length ?? 0).toBe(10);
const stored = (await snapshot()).workspace.alphabet;
assert.equal(stored.find(item => item.n === missed && item.way === "zahl").strength, 0);
assert.ok(stored.filter(item => item.n !== missed || item.way !== "zahl").every(item => item.strength === 1), "fast and right is one step up");

// By keyboard, ended in the middle: what was answered is kept, a typo can be taken back.
await result.getByRole("button", { name: "Noch eine Runde" }).click();
await next(1);
for (let index = 1; index <= 3; index++) {
  const { n } = await current();
  if (n >= 10) { await page.keyboard.press(String(n)[0]); await expect(round.getByLabel("Deine Antwort")).toHaveText(String(n)[0]); await page.keyboard.press("Backspace"); await expect(round.getByLabel("Deine Antwort")).toHaveText("?"); }
  await page.keyboard.type(String(n));
  await next(index + 1);
}
const before = (await snapshot()).revision;
await round.getByRole("button", { name: "Beenden" }).click();
await expect(card).toBeVisible();
await expect.poll(async () => (await snapshot()).revision).toBe(before + 1);

// Going back with the browser also keeps the answers.
await card.getByRole("button", { name: /^Üben/ }).click();
await next(1);
await page.keyboard.type(String((await current()).n));
await next(2);
await page.goBack();
await expect(round).toBeHidden();
await expect.poll(async () => (await snapshot()).revision).toBe(before + 2);

// A failed save says so and can be repeated.
await openView(page, "Denktraining");
let fail = true;
await page.route("**/api/brain", async route => {
  if (fail && isBrainSave(route.request())) await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Speichern nicht möglich." }) });
  else await route.fallback();
});
await card.getByRole("button", { name: /^Üben/ }).click();
await next(1);
await page.keyboard.type(String((await current()).n));
await next(2);
await round.getByRole("button", { name: "Beenden" }).click();
await expect(page.getByText("Die Alphabet-Runde wurde nicht gespeichert.")).toBeVisible();
fail = false;
await page.getByRole("button", { name: "Noch einmal", exact: true }).click();
await expect.poll(async () => (await snapshot()).revision).toBe(before + 3);

// The keys fit on the smallest phone and on a computer.
for (const [name, width, height] of [["320", 320, 568], ["quer", 844, 390], ["desktop", 1280, 900]]) {
  await page.setViewportSize({ width, height });
  await card.getByRole("button", { name: /^Üben/ }).click();
  await next(1);
  await fits();
  await shot("06-" + name);
  await round.getByRole("button", { name: "Beenden" }).click();
  await expect(card).toBeVisible();
}
assert.deepEqual(errors, []);
await browser.close();
console.log("PASS: alphabet with positions by touch and keyboard, missed letters, early end, back button, failed save, small and wide screens.");
