import { chromium, expect } from "@playwright/test";
import { isBrainSave } from "./brain-request.mjs";
import assert from "node:assert/strict";
import { openView } from "./navigation.mjs";
import { workspaceSchema } from "../lib/brain/model.ts";
import { currentTask } from "../lib/brain/thinking.ts";
import { FAMILY_INFO } from "../lib/brain/thinking-core.ts";

// Plays one thinking round end to end against a local dev server. Writes only to localhost.
const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Thinking tests may only mutate localhost.");
const api = origin + "/api/brain";
const shots = process.env.BRAIN_TEST_SHOTS;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, timezoneId: "Europe/Berlin" });
page.setDefaultTimeout(30000);
page.setDefaultNavigationTimeout(120000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const shot = async name => { if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); } };
const snapshot = async () => { const response = await page.request.get(api); assert.equal(response.status(), 200); return response.json(); };

for (let attempt = 0; ; attempt++) {
  try { await page.goto(origin, { waitUntil: "domcontentloaded" }); await snapshot(); break; }
  catch (error) { if (attempt === 40) throw error; await new Promise(done => setTimeout(done, 1500)); }
}
// Start from a clean training state; everything else in the local workspace stays.
{
  const current = await snapshot();
  const workspace = { ...current.workspace };
  delete workspace.thinking;
  const response = await page.request.put(api, { data: { workspace, revision: current.revision } });
  assert.equal(response.status(), 200, await response.text());
  await page.reload({ waitUntil: "domcontentloaded" });
}

await openView(page, "Heute");
const series = page.getByRole("button", { name: /in Serie, Fortschritt ansehen$/ });
await expect(series).toBeVisible();
await shot("01-heute");
await openView(page, "Denktraining");
await page.getByRole("button", { name: /^Runde starten/ }).click();
const task = page.getByRole("region", { name: "Denkaufgabe" });
await expect(task).toBeVisible();

// Answers save in the background; read the expected answer once the previous one is stored.
const storedAnswered = async () => (await snapshot()).workspace.thinking?.round?.answered ?? -1;
async function answer(index) {
  await expect.poll(storedAnswered).toBe(index);
  const { workspace } = await snapshot();
  const current = currentTask(workspaceSchema.parse(workspace));
  assert.ok(current, "a task is open");
  await expect(task.locator(".thinking-family")).toHaveText(`${FAMILY_INFO[current.family].title} · Stufe ${current.level}`);
  const wrong = index === 0, hinted = index === 1;
  if (hinted) { await task.getByRole("button", { name: "Hinweis" }).click(); await expect(task.getByText(current.hint)).toBeVisible(); }
  if (current.answer.kind === "number") {
    await task.getByRole("textbox", { name: "Deine Antwort" }).fill(String(wrong ? current.answer.value + 7 : current.answer.value).replace(".", ","));
  } else {
    const { options, correct } = current.answer;
    const pick = wrong ? options.findIndex(option => option.id !== correct) : options.findIndex(option => option.id === correct);
    await task.getByRole("radio").nth(pick).click();
  }
  if (index === 2) await shot("02-aufgabe");
  await task.getByRole("button", { name: "Prüfen" }).click();
  const feedback = task.getByRole("status").filter({ has: page.locator(".thinking-feedback-head") });
  await expect(feedback).toContainText(wrong ? "Nicht ganz." : hinted ? "Richtig, mit Hinweis" : "Richtig!");
  if (wrong) { await expect(feedback).toContainText("Richtig ist"); /* "… ist: 14" or "… ist die grün markierte Antwort." */ await shot("03-falsch"); }
  await expect(task.locator(".thinking-steps li").first()).toBeVisible();
  const next = task.getByRole("button", { name: /^(Weiter|Zur Auswertung)$/ });
  await expect(next).toBeEnabled();
  await next.click();
}
for (let index = 0; index < 6; index++) await answer(index);

const summary = page.getByRole("region", { name: "Auswertung der Denkrunde" });
await expect(summary.getByRole("heading", { name: "5 von 6 richtig" })).toBeVisible();
await expect(summary).toContainText("1 Tag");
await expect(summary).toContainText("Erste Denkrunde");
await shot("04-auswertung");
await expect.poll(async () => (await snapshot()).workspace.thinking?.days.length ?? 0).toBe(1);
const stored = (await snapshot()).workspace.thinking;
assert.equal(stored.round, null);
assert.equal(stored.days.at(-1).rounds, 1);
assert.equal(stored.days.at(-1).solved, 5);
assert.equal(stored.results.length, 6);
assert.ok(stored.results[1].hint && stored.results[1].correct);
assert.equal(stored.results[0].correct, false);

// "Fertig" leads back to where the tool was opened; the day counts there.
await summary.getByRole("button", { name: "Fertig", exact: true }).click();
await expect(page.getByRole("heading", { name: "Heute", level: 1, exact: true })).toBeVisible();
await expect(series).toHaveAccessibleName("1 Tag in Serie, Fortschritt ansehen");
await expect(series.getByRole("img", { name: /gelernt/ })).toBeVisible();
await series.click();
const sheet = page.getByRole("dialog", { name: "Dein Fortschritt" });
await expect(sheet.getByText("Erste Denkrunde")).toBeVisible();
await shot("05-erfolge");
await page.keyboard.press("Escape");
await expect(series).toBeFocused();

// Pausing keeps the round; the start page offers to continue it.
await openView(page, "Denktraining");
await page.getByRole("button", { name: /^Runde starten/ }).click();
await expect(task).toBeVisible();
await task.getByRole("button", { name: "Pause" }).click();
await expect(page.getByRole("heading", { name: /Deine Runde wartet \(0 von 6\)/ })).toBeVisible();
await shot("06-start");

// Phone width: the task must fit without sideways scrolling.
await page.setViewportSize({ width: 390, height: 844 });
await page.getByRole("button", { name: "Weitermachen" }).click();
await expect(task).toBeVisible();
await shot("07-handy-aufgabe");
assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no horizontal scrolling on a phone");
await task.getByRole("button", { name: "Pause" }).click();
await page.getByRole("button", { name: "Runde abbrechen" }).click();
await expect(page.getByRole("heading", { name: "Trainiere Muster, Logik und Zahlen" })).toBeVisible();
await openView(page, "Heute");
await shot("08-handy-heute");
assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no horizontal scrolling on „Heute“");

// A slow connection must not hold up the next task: answers show at once and save in order.
await page.setViewportSize({ width: 1280, height: 900 });
await openView(page, "Denktraining");
const done = task.locator(".thinking-dots li.is-done");
async function answerAny() {
  if (await task.getByRole("radio").count()) await task.getByRole("radio").first().click();
  else await task.getByRole("textbox", { name: "Deine Antwort" }).fill("1");
  await task.getByRole("button", { name: "Prüfen" }).click();
}
let release;
const gate = new Promise(resolve => { release = resolve; });
const slow = async route => { if (isBrainSave(route.request())) await gate; await route.fallback(); };
await page.route("**/api/brain", slow);
await page.getByRole("button", { name: /^Runde starten/ }).click();
await expect(task).toBeVisible({ timeout: 1500 });
for (let index = 0; index < 2; index++) {
  await answerAny();
  const next = task.getByRole("button", { name: "Weiter" });
  await expect(next).toBeEnabled({ timeout: 1500 });
  await next.click();
  await expect(done).toHaveCount(index + 1, { timeout: 1500 });
  await expect(task.getByRole("button", { name: "Prüfen" })).toBeVisible({ timeout: 1500 });
}
assert.equal(await storedAnswered(), -1, "nothing has reached the server yet");
release();
await expect.poll(storedAnswered).toBe(2);
await page.unroute("**/api/brain", slow);

// A failed save brings the unsaved task back instead of losing the answer silently.
let failOnce = true;
const failing = async route => {
  if (failOnce && isBrainSave(route.request())) { failOnce = false; await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Speichern nicht möglich." }) }); }
  else await route.fallback();
};
await page.route("**/api/brain", failing);
await answerAny();
await expect(page.getByText("Deine Antwort wurde nicht gespeichert. Bitte löse die Aufgabe noch einmal.")).toBeVisible();
await expect(done).toHaveCount(2);
await expect(task.getByRole("button", { name: "Prüfen" })).toBeVisible();
await page.unroute("**/api/brain", failing);
await answerAny();
await expect.poll(storedAnswered).toBe(3);
await task.getByRole("button", { name: "Weiter" }).click();
await task.getByRole("button", { name: "Pause" }).click();
await page.getByRole("button", { name: "Runde abbrechen" }).click();
await expect(page.getByRole("heading", { name: "Trainiere Muster, Logik und Zahlen" })).toBeVisible();

assert.deepEqual(errors, []);
await browser.close();
console.log("thinking training: ok");
