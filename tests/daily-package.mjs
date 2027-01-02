import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isBrainSave } from "./brain-request.mjs";
import { openView } from "./navigation.mjs";
import { settled } from "./settled.mjs";

// Walks the round of the day end to end: cards, reading, questions and thinking. All writes go to a verified loopback SQLite store.
const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Daily package tests may only mutate localhost.");
const api = origin + "/api/brain";
const sqlitePath = resolve(process.env.BRAIN_TEST_SQLITE_PATH ?? process.env.NEWHOPE_SQLITE_PATH ?? ".data/newhope.sqlite");
const shots = process.env.BRAIN_TEST_SHOTS;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, timezoneId: "Europe/Berlin" });
page.setDefaultTimeout(30000);
page.setDefaultNavigationTimeout(120000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));

async function snapshot() {
  await settled(page);
  const response = await page.request.get(api);
  assert.equal(response.status(), 200);
  return response.json();
}
async function verifyLocal(current) {
  assert.equal((await realpath(sqlitePath)).toLowerCase(), sqlitePath.toLowerCase());
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    const row = db.prepare("SELECT revision FROM newhope_workspaces WHERE owner_id = ?").get("local_dev");
    assert.equal(row?.revision, current.revision, "The API must match the selected local SQLite file before writes.");
  } finally { db.close(); }
}
async function write(workspace) {
  const current = await snapshot();
  await verifyLocal(current);
  const response = await page.request.put(api, { data: { workspace, revision: current.revision } });
  assert.equal(response.status(), 200, await response.text());
}
async function saved(predicate, label) {
  await expect.poll(async () => predicate((await snapshot()).workspace), { message: label, timeout: 20000 }).toBe(true);
}
const shot = async name => { if (shots) { await page.waitForTimeout(900); await page.screenshot({ path: `${shots}/${name}.png`, fullPage: false }); } };
const fits = async label => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${label} fits the width`);

const stamp = new Date(Date.now() - 2 * 86_400_000).toISOString();
const paragraph = Array.from({ length: 320 }, (_, index) => `Gedanke${index}`).join(" ");
const content = `## Warum das zählt\n\n${paragraph}\n\n## Wie es angewendet wird\n\n${paragraph}\n\n## Quellen\n\nEine Quelle.`;
const note = (id, topicId) => ({ id, title: `Einstieg ${id}`, summary: "", content, topicId, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: stamp, updatedAt: stamp });
const card = (id, noteId) => ({ id, noteId, question: `Frage zu ${id}`, answer: `Antwort zu ${id}`, reviews: 2, intervalDays: 3, dueAt: stamp });
const question = (id, noteId, right = ["yes"]) => ({ id, subject: "Grundlagen", concept: `Bereich ${id}`, noteIds: [noteId], difficulty: 1, prompt: `Aufgabe ${id}`,
  options: [["yes", "Richtig"], ["also", "Ebenfalls"], ["no", "Falsch"]].map(([option, text]) => ({ id: option, text: `${text} ${id}`, feedback: `Hinweis zu ${option}` })), correctOptionIds: right, explanation: `Begründung ${id}.`, source: "" });
const topics = [{ id: "feld-a", title: "Feld A", description: "", color: "blue", parentId: null }, { id: "feld-b", title: "Feld B", description: "", color: "green", parentId: null }];
const focus = { collectionId: null, subject: "Grundlagen", updatedAt: stamp };
const quizQuestions = [question("q1", "n-a"), question("q2", "n-a", ["yes", "also"]), question("q3", "n-b"), question("q4", "n-b")];
const fixture = { schemaVersion: 1, topics, notes: [note("n-a", "feld-a"), note("n-b", "feld-b")], paths: [], completedStepIds: [],
  cards: ["a1", "a2", "b1", "b2"].map(id => card(id, id.startsWith("a") ? "n-a" : "n-b")), quizQuestions, quizRuns: [], learningReminders: [], learningCollections: [], learningFocus: focus };

const today = page.getByRole("region", { name: "Runde für heute", exact: true });
const station = title => today.getByRole("listitem").filter({ has: page.getByText(title, { exact: true }) });
const stations = page.getByRole("group", { name: "Stationen", exact: true });
const position = page.locator(".sb-round-count");
const reading = page.getByRole("region", { name: "Lesen", exact: true });
const questions = page.getByRole("region", { name: "Fragen", exact: true });
const task = page.getByRole("region", { name: "Denkaufgabe", exact: true });
const done = page.getByRole("region", { name: "Runde geschafft", exact: true });
const next = view => view.getByRole("button", { name: "Weiter", exact: true });
const here = name => expect(stations.locator('[aria-current="step"]')).toHaveAccessibleName(name);

async function rateCards(count) {
  for (let index = 1; index <= count; index++) {
    await expect(position).toHaveText(`${index}/${count}`);
    await page.getByRole("button", { name: "Antwort aufdecken", exact: true }).click();
    await page.getByRole("button", { name: /^Gewusst/ }).click();
  }
}

const initial = await (async () => {
  for (let attempt = 0; attempt < 40; attempt++) {
    try { await page.goto(origin, { waitUntil: "domcontentloaded" }); return await snapshot(); }
    catch (error) { if (attempt === 39) throw error; await new Promise(resume => setTimeout(resume, 1500)); }
  }
})();
await verifyLocal(initial);

try {
  await write(fixture);
  await page.goto(origin, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "Heute: Gemischt", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Heute", level: 1, exact: true })).toBeVisible();
  await expect(today.getByRole("listitem")).toHaveCount(4);
  await expect(station("Karten")).toContainText("4 fällig");
  await expect(station("Lesen")).toContainText("Einstieg n-a");
  await expect(station("Fragen")).toContainText("2 zum Gelesenen");
  await expect(station("Denken")).toContainText("6 Aufgaben");
  await shot("today-ready");

  // The topic of the day decides what is read and asked; the choice is saved.
  await page.getByRole("button", { name: "Thema für heute: Gemischt", exact: true }).click();
  await page.getByRole("dialog", { name: "Thema für heute", exact: true }).getByRole("button", { name: /^Feld B/ }).click();
  await expect(station("Lesen")).toContainText("Einstieg n-b");
  await saved(data => data.dailyTopic?.topicId === "feld-b", "the topic of the day is stored");
  await page.getByRole("button", { name: "Thema für heute: Feld B", exact: true }).click();
  await page.getByRole("dialog", { name: "Thema für heute", exact: true }).getByRole("button", { name: /^Gemischt/ }).click();
  await expect(station("Lesen")).toContainText("Einstieg n-a");
  await saved(data => data.dailyTopic?.topicId === null, "the day mixes all topics again");

  // One button starts the round; it has the whole screen.
  await today.getByRole("button", { name: /^Starten/ }).click();
  await expect(page.getByRole("navigation", { name: "Hauptbereiche", exact: true })).toBeHidden();
  assert.equal(new URL(page.url()).hash, "#runde");
  await expect(stations.getByRole("button")).toHaveCount(4);
  await here("Karten, 0 von 4");
  await rateCards(4);

  await expect(reading.getByRole("heading", { name: "Warum das zählt", exact: true })).toBeVisible();
  await expect(reading).not.toContainText("Wie es angewendet wird");
  await here("Lesen, 0 von 1");
  await shot("reading");
  await saved(data => data.dailyPackage?.readAt === null && data.cards.every(item => item.reviews === 3), "all four ratings are stored");

  // The round survives a reload and a break; the browser's back button leads out of it.
  await page.reload({ waitUntil: "networkidle" });
  await expect(reading.getByRole("heading", { name: "Warum das zählt", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Runde verlassen", exact: true }).click();
  await expect(station("Karten").getByRole("img", { name: "erledigt", exact: true })).toBeVisible();
  await today.getByRole("button", { name: /^Weiter/ }).click();
  await expect(reading).toBeVisible();
  await page.goBack();
  await expect(today).toBeVisible();
  await page.goForward();
  await expect(reading).toBeVisible();

  // The whole entry opens above the round and leads back to it.
  await reading.getByRole("button", { name: "Ganzer Eintrag", exact: true }).click();
  const reader = page.getByRole("dialog", { name: "Einstieg n-a", exact: true });
  await expect(reader).toContainText("Wie es angewendet wird");
  await page.keyboard.press("Escape");
  await expect(reader).toBeHidden();
  await next(reading).click();

  // Questions: one tap answers and explains; several right answers are confirmed.
  await here("Fragen, 0 von 2");
  const { dailyPackage } = (await snapshot()).workspace;
  assert.deepEqual([...dailyPackage.questionIds].sort(), ["q1", "q2"], "the questions belong to the entry that was read");
  let failOnce = true;
  const failing = async route => {
    if (failOnce && isBrainSave(route.request())) { failOnce = false; await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Speichern nicht möglich." }) }); }
    else await route.fallback();
  };
  for (const [index, id] of dailyPackage.questionIds.entries()) {
    const item = quizQuestions.find(entry => entry.id === id), option = name => questions.getByRole("button", { name: `${name} ${id}`, exact: true });
    await expect(questions.getByRole("heading", { name: item.prompt, exact: true })).toBeVisible();
    await expect(questions).not.toContainText(item.explanation);
    const answer = async () => {
      await option("Richtig").click();
      if (item.correctOptionIds.length > 1) { await option("Ebenfalls").click(); await questions.getByRole("button", { name: "Prüfen", exact: true }).click(); }
    };
    if (!index) {
      // An answer that could not be saved does not look done.
      await page.route("**/api/brain", failing);
      await answer();
      await expect(page.getByRole("alert").filter({ hasText: "Speichern nicht möglich." })).toBeVisible();
      await expect(questions).not.toContainText(item.explanation);
      await expect(option("Richtig")).toBeEnabled();
      await page.unroute("**/api/brain", failing);
    }
    await answer();
    await expect(questions).toContainText(item.explanation);
    await expect(questions).toContainText("Hinweis zu yes");
    await expect(questions).not.toContainText("Hinweis zu no");
    await saved(data => data.quizRuns.find(run => run.dailyPackageId === dailyPackage.id)?.answers.length === index + 1, "the answer is stored");
    if (!index) await shot("question");
    await next(questions).click();
  }

  for (let index = 1; index <= 6; index++) {
    await expect(position).toHaveText(`${index}/6`);
    if (await task.getByRole("radio").count()) await task.getByRole("radio").first().click();
    else await task.getByRole("textbox", { name: "Deine Antwort", exact: true }).fill("1");
    await task.getByRole("button", { name: "Prüfen", exact: true }).click();
    if (index === 1) await shot("thinking");
    await next(task).click();
  }

  await expect(done.getByRole("heading", { name: "Für heute geschafft", exact: true })).toBeVisible();
  await expect(done.getByRole("button", { name: /^Alltagstrick/ })).toBeVisible();
  await expect(done).toContainText("1 Tag in Serie");
  await expect(done.locator("dl")).toContainText("4/4");
  await expect(done.locator("dl")).toContainText("2/2");
  await expect(done.locator("dl")).toContainText("/6");
  await shot("done");
  await saved(data => data.dailyPackageDays?.at(-1)?.completed === 1 && data.thinking?.days.at(-1)?.rounds === 1, "the day counts");
  const finished = (await snapshot()).workspace;
  assert.ok(finished.quizRuns.find(run => run.dailyPackageId === dailyPackage.id).finishedAt, "the questions are finished");
  assert.deepEqual(finished.learningFocus, focus, "the learning focus stays where it was");
  await done.getByRole("button", { name: "Fertig", exact: true }).click();
  await expect(today.getByRole("img", { name: "erledigt", exact: true })).toHaveCount(4);
  await expect(page.getByRole("button", { name: /^1 Tag in Serie/ })).toBeVisible();

  // A finished test can be looked at again.
  await station("Fragen").getByRole("button").click();
  await expect(page.getByRole("heading", { name: "2 von 2 richtig · 100 %", exact: true })).toBeVisible();
  await page.goBack();

  await today.getByRole("button", { name: "Noch eine Runde", exact: true }).click();
  await expect(reading.getByRole("heading", { name: "Wie es angewendet wird", exact: true })).toBeVisible();
  await saved(data => data.dailyPackage?.number === 2, "the second package is stored");
  const second = (await snapshot()).workspace.dailyPackage;
  assert.equal(second.cardIds.length, 0, "no card is rated before it is due");
  assert.equal(second.reading.noteId, dailyPackage.reading.noteId, "the day stays in its field and finishes the note");

  // Phones: the main button is within reach, above the bar and in the round at the bottom edge.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin, { waitUntil: "networkidle" });
  await fits("Start");
  await shot("home-mobile");
  await page.getByRole("link", { name: "Heute: Gemischt", exact: true }).click();
  const resume = today.getByRole("button", { name: /^Weiter/ });
  await expect(resume).toBeInViewport();
  const bar = await page.getByRole("navigation", { name: "Hauptnavigation", exact: true }).boundingBox(), start = await resume.boundingBox();
  assert.ok(start.y + start.height <= bar.y, "the bar does not cover the main button");
  await fits("Heute");
  await shot("today-mobile");
  await resume.click();
  await expect(reading).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Hauptnavigation", exact: true })).toBeHidden();
  const foot = await next(reading).boundingBox();
  assert.ok(foot.y + foot.height <= 844 && foot.y > 700, "the way on stays at the bottom edge");
  await fits("The round");
  await shot("reading-mobile");

  // Without time three cards are enough.
  await write(fixture);
  await page.goto(origin + "/#heute", { waitUntil: "networkidle" });
  await page.reload({ waitUntil: "networkidle" });
  await today.getByRole("button", { name: "Nur 3 Karten", exact: true }).click();
  await rateCards(3);
  await expect(done.locator("dl")).toContainText("3/3");
  await expect.poll(() => done.locator(".sb-result-bar i").evaluate(fill => fill.getBoundingClientRect().width / fill.parentElement.clientWidth)).toBeCloseTo(1);
  await fits("Runde geschafft");
  await shot("done-mobile");
  await expect(done.getByRole("button", { name: /^Alltagstrick/ })).toHaveCount(0);
  await done.getByRole("button", { name: "Fertig", exact: true }).click();
  await expect(station("Karten").getByRole("img", { name: "erledigt", exact: true })).toBeVisible();

  // An optional one-minute pack keeps the finished short round intact.
  const tricks = page.getByRole("region", { name: "Alltagstricks", exact: true });
  const practice = page.getByRole("dialog", { name: "Alltagstricks", exact: true });
  const tap = name => practice.getByRole("button", { name, exact: true }).click();
  const training = page.getByRole("group", { name: "Ansicht", exact: true }).getByRole("button", { name: "Training", exact: true });
  await training.click();
  await expect(tricks).toContainText("Alphabet mit Stellen");
  await tricks.getByRole("button", { name: /^Üben/ }).click();
  await expect(practice).toContainText("E = 5");
  await shot("everyday-intro");
  await tap("Ausprobieren");
  await tap("4");
  await expect(practice.getByRole("status")).toContainText("Die Lösung ist 5");
  await tap("Weiter");
  await tap("Tipp anzeigen");
  await tap("F");
  await tap("Weiter");
  await tap("4");
  await tap("Auswerten");
  await expect(practice).toContainText("1 von 3 ohne Hilfe");
  await saved(w => w.everyday?.[0].correct === 1 && !!w.dailyPackage?.completedAt, "one unaided answer and the original package");
  await tap("Fertig");
  await page.reload({ waitUntil: "networkidle" });
  await training.click();
  await expect(tricks).toContainText("Zeit bis zur Abfahrt");
  await tricks.getByRole("button", { name: "Alle Tricks" }).click();
  await expect(practice.locator(".sb-option")).toHaveCount(6);
  await expect(practice).toContainText("Zuletzt 1 von 3");
  await fits("Alltagstricks");
  await tap("Alphabet auf Tempo üben");
  await expect(practice.getByRole("region", { name: "Alphabet üben" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(practice).toBeHidden();

  // A test that is still open comes first; its answers are not lost.
  const openRun = { id: "open-run", subject: "Grundlagen", mode: "practice", startedAt: stamp, deadlineAt: null, finishedAt: null, questions: [quizQuestions[2], quizQuestions[3]],
    answers: [{ questionId: "q3", selectedOptionIds: ["yes"], answeredAt: stamp, reflection: "" }] };
  await write({ ...fixture, quizRuns: [openRun] });
  await page.reload({ waitUntil: "networkidle" });
  await openView(page, "Heute");
  await station("Fragen").getByRole("button").click();
  await expect(page.getByRole("heading", { name: "Ein anderer Test ist noch offen", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Zum offenen Test", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Richtig beantwortet", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Nächste Aufgabe", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Richtig q4", exact: true })).toBeVisible();
  assert.equal(new URL(page.url()).hash, "#tests");
  assert.deepEqual((await snapshot()).workspace.quizRuns.map(run => [run.id, run.answers.length]), [["open-run", 1]]);

  assert.deepEqual(errors, []);
  console.log("PASS: topic of the day, one round of cards, reading, questions and thinking, reload, break, back button, failed save, second round, phone layout, short round and an open test.");
} finally {
  await write(initial.workspace).catch(error => console.error("restore failed", error));
  await browser.close();
}
