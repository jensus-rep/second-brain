import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { formatVocabulary, parseVocabulary } from "../lib/brain/vocabulary.ts";
import { cardMenu, openView } from "./navigation.mjs";

const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Vocabulary tests may only change localhost.");
const output = ".sites-runtime/qa";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
page.setDefaultTimeout(15000);
page.setDefaultNavigationTimeout(90000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
// A fake synthesizer records what would be read aloud; `lang` decides which voices the device offers.
await page.addInitScript(() => {
  window.spoken = [];
  const voices = () => (localStorage.getItem("qa-voices") ?? "id-ID,fr-FR").split(",").map(lang => ({ lang, name: "QA " + lang, default: false, localService: true, voiceURI: lang }));
  class Utterance { constructor(text) { this.text = text; } }
  Object.defineProperty(window, "SpeechSynthesisUtterance", { value: Utterance });
  Object.defineProperty(window, "speechSynthesis", { value: { getVoices: voices, cancel() {}, addEventListener() {}, removeEventListener() {}, speak(item) { window.spoken.push([item.text, item.lang, item.rate]); setTimeout(() => item.onstart?.(), 0); } } });
});
const snapshot = async () => (await page.request.get(origin + "/api/brain")).json();
async function write(workspace) {
  const { revision } = await snapshot();
  const response = await page.request.put(origin + "/api/brain", { data: { workspace, revision } });
  assert.equal(response.status(), 200, await response.text());
}
const at = index => new Date(Date.now() - 600000 + index).toISOString();
const vocabulary = { sprache: "fr", satz: "Je voudrais de l’eau, s’il vous plaît.", situation: "Du bestellst höflich", woerter: [["Je", "ich"], ["voudrais", "möchte"]], hinweis: "Ein Hinweis" };
const card = (id, intervalDays, index, extra = {}) => ({ id, question: "Ich möchte Wasser, bitte.", answer: formatVocabulary(vocabulary), noteId: null, reviews: intervalDays ? 1 : 0, intervalDays, dueAt: at(index), priority: 1, ...extra });
const long = "Eine ausführliche Erklärung mit vielen Einzelheiten. ".repeat(12).trim();
const cards = [card("v-0", 0, 0), card("v-1", 1, 1), card("v-3", 3, 2), card("v-7", 7, 3),
  card("wissen", 0, 4, { question: "Was gehört zusammen?", answer: `**Die Kernaussage steht vorn.**\n\n| Teil | Zweck |\n| --- | --- |\n| A | B |\n\n${long}` })];
const fixture = { schemaVersion: 1, topics: [], notes: [], paths: [], completedStepIds: [], cards, quizQuestions: [], quizRuns: [], learningReminders: [], learningCollections: [] };
const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
const rate = known => page.getByRole("group", { name: "Bewertung der Lernkarte", exact: true }).getByRole("button", { name: known ? /^Gewusst/ : /^Noch üben/ });
const spoken = () => page.evaluate(() => window.spoken.splice(0));
async function start() {
  await write(fixture);
  await page.goto(origin, { waitUntil: "networkidle" });
  await openView(page, "Karten verwalten");
  await button("Lernrunde starten").click();
  await expect(page.locator(".vocab-mode")).toBeVisible();
}
async function answerOnScreen(label) {
  const top = await page.locator(".study-answer").evaluate(element => element.getBoundingClientRect().top);
  const bar = await page.locator(".study-rating").evaluate(element => element.getBoundingClientRect().top);
  assert.ok(top >= 0 && top < bar - 80, `${label}: the answer starts at ${top}, the rating bar at ${bar}.`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `${label} fits the width.`);
}

let initial;
try {
  await mkdir(output, { recursive: true });
  await page.goto(origin, { waitUntil: "networkidle" });
  initial = (await snapshot()).workspace;
  await start();

  console.log("Checking the four exercises follow the interval and keep the answer on screen");
  await expect(page.locator(".atlas-header")).toBeHidden();
  await expect(page.locator(".vocab-mode")).toHaveText("Verstehen");
  await expect(page.locator(".vocab-prompt")).toHaveText(vocabulary.satz);
  await expect(page.getByText("Ich möchte Wasser, bitte.")).toHaveCount(0);
  await spoken();
  await button("Antwort aufdecken").click();
  assert.deepEqual((await spoken()).map(item => item.slice(0, 2)), [[vocabulary.satz, "fr-FR"]]);
  await expect(page.locator(".vocab-solution")).toHaveText("Ich möchte Wasser, bitte.");
  await answerOnScreen("Verstehen");
  await page.screenshot({ path: `${output}/vocabulary-verstehen.png`, animations: "disabled" });
  await page.locator(".vocab-words button").nth(1).click();
  assert.equal((await spoken())[0][0], "voudrais");
  await rate(true).click();

  await expect(page.locator(".vocab-mode")).toHaveText("Sprechen");
  await expect(page.locator(".vocab-situation")).toHaveText("Du bestellst höflich");
  await expect(page.locator(".vocab-prompt")).toHaveText("Ich möchte Wasser, bitte.");
  await button("Antwort aufdecken").click();
  await expect(page.locator(".vocab-solution")).toHaveText(vocabulary.satz);
  await answerOnScreen("Sprechen");
  await spoken();
  await rate(true).click();

  await expect(page.locator(".vocab-mode")).toHaveText("Hören");
  await expect.poll(async () => (await spoken()).length).toBeGreaterThan(0);
  await expect(page.locator(".study-question")).not.toContainText("voudrais");
  await button("Langsam").click();
  assert.equal((await spoken())[0][2], .6);
  await page.screenshot({ path: `${output}/vocabulary-hoeren.png`, animations: "disabled" });
  await button("Antwort aufdecken").click();
  await answerOnScreen("Hören");
  await rate(true).click();

  await expect(page.locator(".vocab-mode")).toHaveText("Schreiben");
  const field = page.getByLabel("Auf Französisch schreiben", { exact: true });
  await field.fill("je voudrais de l'eau s'il vous pla");
  await button("î").click();
  await field.press("End");
  await field.pressSequentially("t");
  await expect(field).toHaveValue("je voudrais de l'eau s'il vous plaît");
  await field.fill("je voudrai de l'eau s'il vous plaît");
  await button("Prüfen").click();
  await expect(page.locator(".vocab-verdict")).toHaveText("Fast, schau auf die markierte Stelle");
  await expect(page.locator(".vocab-solution u")).toHaveText("s");
  await answerOnScreen("Schreiben");
  await page.screenshot({ path: `${output}/vocabulary-schreiben.png`, animations: "disabled" });
  await rate(true).click();

  console.log("Checking a knowledge card shows its statement first");
  await expect(page.locator(".study-position")).toHaveText("5 von 5");
  await expect(page.getByLabel("Deine Antwort in eigenen Worten")).toHaveCount(0);
  await button("Antwort aufdecken").click();
  await expect(page.locator(".study-core")).toHaveText("Die Kernaussage steht vorn.");
  await expect(page.getByText(long)).toBeHidden();
  await answerOnScreen("Wissen");
  await page.screenshot({ path: `${output}/vocabulary-wissen.png`, animations: "disabled" });
  await page.locator(".study-more > summary").click();
  await expect(page.getByText(long)).toBeVisible();
  await rate(true).click();
  await expect(page.locator(".study-finished")).toBeVisible();
  await expect(page.locator(".study-finished")).toContainText("gespeichert");
  await expect.poll(async () => (await snapshot()).workspace.cards.map(item => item.reviews)).toEqual([1, 2, 2, 2, 1]);
  const saved = (await snapshot()).workspace;
  assert.equal(saved.cardReviewEvents.at(-2).response, "je voudrai de l'eau s'il vous plaît");
  assert.deepEqual(saved.cards.map(item => item.answer), cards.map(item => item.answer), "Learning never rewrites a card.");

  console.log("Checking the exercise menu, the sound setting and a device without the voice");
  await start();
  const menu = await cardMenu(page);
  await page.screenshot({ path: `${output}/vocabulary-menu.png`, animations: "disabled" });
  await menu.getByRole("button", { name: /^Beim Aufdecken vorlesen/ }).click();
  await menu.getByRole("button", { name: /^Sprechen/ }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator(".vocab-mode")).toHaveText("Sprechen");
  await spoken();
  await button("Antwort aufdecken").click();
  assert.deepEqual(await spoken(), [], "The switched-off setting keeps the card silent.");
  await page.evaluate(() => localStorage.setItem("qa-voices", "de-DE"));
  fixture.cards = [cards[2]];
  await start();
  await expect(page.locator(".vocab-mode")).toHaveText("Verstehen");
  await button("Antwort aufdecken").click();
  await expect(page.locator(".vocab-warning")).toHaveText("Auf diesem Gerät fehlt eine französische Stimme.");

  console.log("Checking a language card is edited in fields");
  await page.setViewportSize({ width: 1280, height: 900 });
  await button("Beenden").click();
  await button("Lernkarte bearbeiten").first().click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("Französisch", { exact: true }).fill("Je voudrais du pain.");
  await editor.getByLabel(/^Wort für Wort/).fill("Je = ich\nvoudrais =");
  await page.screenshot({ path: `${output}/vocabulary-editor.png`, animations: "disabled" });
  await editor.getByRole("button", { name: /speichern/i }).click();
  await expect(editor).toHaveCount(0);
  assert.deepEqual(parseVocabulary((await snapshot()).workspace.cards[0].answer), { ...vocabulary, satz: "Je voudrais du pain.", woerter: [["Je", "ich"]] });
  assert.deepEqual(errors, []);
  console.log("Vocabulary browser tests passed: four exercises, typing check, sound, missing voice, statement first, menu and editor.");
} catch (error) {
  await page.screenshot({ path: `${output}/vocabulary-failure.png`, fullPage: true, animations: "disabled" }).catch(() => {});
  console.error(JSON.stringify({ errors, body: (await page.locator("body").innerText().catch(() => "")).slice(0, 1200) }));
  throw error;
} finally {
  if (initial) await write(initial);
  await browser.close();
}
