import { chromium, expect } from "@playwright/test";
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
const strip = page.getByRole("region", { name: "Dein Fortschritt" });
await expect(strip).toBeVisible();
const card = page.getByRole("region", { name: "Denktraining" });
await expect(card.getByRole("heading", { name: "Deine Denkrunde" })).toBeVisible();
await shot("01-heute");
await card.getByRole("button", { name: "Starten" }).click();
const task = page.getByRole("region", { name: "Denkaufgabe" });
await expect(task).toBeVisible();

async function answer(index) {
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
  if (wrong) { await expect(feedback).toContainText("Richtig ist:"); await shot("03-falsch"); }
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
const stored = (await snapshot()).workspace.thinking;
assert.equal(stored.round, null);
assert.equal(stored.days.at(-1).rounds, 1);
assert.equal(stored.days.at(-1).solved, 5);
assert.equal(stored.results.length, 6);
assert.ok(stored.results[1].hint && stored.results[1].correct);
assert.equal(stored.results[0].correct, false);

await summary.getByRole("button", { name: "Zu „Heute“" }).click();
await expect(strip).toContainText("1 Tag in Serie");
await expect(strip).toContainText("Heute gesichert");
await expect(card.getByRole("heading", { name: "Denkrunde geschafft" })).toBeVisible();
await strip.getByRole("button", { name: /^Erfolge/ }).click();
const sheet = page.getByRole("dialog", { name: "Dein Fortschritt" });
await expect(sheet.getByText("Erste Denkrunde")).toBeVisible();
await shot("05-erfolge");
await page.keyboard.press("Escape");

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

assert.deepEqual(errors, []);
await browser.close();
console.log("thinking training: ok");
