import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { brainBody, isBrainSave, storedRow } from "./brain-request.mjs";
import { openView } from "./navigation.mjs";

const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Learning reentry tests may only mutate localhost.");
const sqlitePath = resolve(process.env.BRAIN_TEST_SQLITE_PATH ?? process.env.NEWHOPE_SQLITE_PATH ?? ".data/newhope.sqlite");
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(20000);
page.setDefaultNavigationTimeout(90000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
let initial;
// Interrupted cards, tests and learning areas wait in the Gebiet they belong to, under "Üben".
const practice = () => page.getByRole("region", { name: "Üben", exact: true });
const areas = () => page.getByRole("region", { name: `Lernbereiche ${subject}`, exact: true });
const area = concept => areas().getByRole("button", { name: new RegExp(concept) });
const wrongAnswer = question => page.getByRole("checkbox", { name: question.options.find(option => !question.correctOptionIds.includes(option.id)).text, exact: true });
const button = (name, scope = page) => scope.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
async function click(name, scope = page) { await expect(button(name, scope)).toBeEnabled(); await button(name, scope).click(); }
async function snapshot() {
  const response = await page.request.get(origin + "/api/brain");
  assert.equal(response.status(), 200);
  return response.json();
}
async function verifyLocal(current) {
  assert.equal((await realpath(sqlitePath)).toLowerCase(), sqlitePath.toLowerCase());
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    const row = storedRow(db);
    assert.equal(row.revision, current.revision, "The running API must use the explicitly selected local SQLite database.");
    const stored = row.workspace;
    for (const key of ["cards", "quizQuestions", "quizRuns", "learningReminders", "learningCollections"]) stored[key] ??= [];
    assert.deepEqual(stored, current.workspace);
  } finally { db.close(); }
}
async function write(workspace) {
  const current = await snapshot();
  await verifyLocal(current);
  const response = await page.request.put(origin + "/api/brain", { data: { workspace, revision: current.revision } });
  assert.equal(response.status(), 200, await response.text());
  return response.json();
}
async function reload() {
  const response = await page.goto(origin, { waitUntil: "networkidle" });
  assert.equal(response?.status(), 200);
  await page.goto(origin + "/#gebiet=reentry-area&ueben");
  await expect(practice()).toBeVisible();
}
async function uiSave(action, predicate) {
  const before = await snapshot();
  await verifyLocal(before);
  const requested = page.waitForRequest(request => request.url() === origin + "/api/brain" && isBrainSave(request));
  const responded = page.waitForResponse(response => response.url() === origin + "/api/brain" && isBrainSave(response.request()));
  await action();
  assert.equal(brainBody(await requested).revision, before.revision);
  const response = await responded;
  assert.equal(response.status(), 200, await response.text());
  await expect.poll(async () => {
    const after = await snapshot();
    return after.revision === before.revision + 1 && predicate(after.workspace);
  }).toBe(true);
  await expect(page.locator(".save-state")).toHaveText("Gespeichert");
  return (await snapshot()).workspace;
}
async function mobileFits(stage) {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    assert.deepEqual(await page.locator(".sb-practice, .sb-actions, .sb-action, .sb-concepts button").evaluateAll(elements => elements.filter(element => element.scrollWidth > element.clientWidth + 1).map(element => element.className)), [], `${stage} fits ${width}px`);
    const targets = await page.locator(".sb-practice").getByRole("button").evaluateAll(elements => elements.map(element => ({ label: element.textContent, height: element.getBoundingClientRect().height })));
    assert.ok(targets.length && targets.every(target => target.height >= 43.9), `Learning actions have 44px touch targets at ${width}px: ${JSON.stringify(targets)}`);
    await page.screenshot({ path: `.sites-runtime/qa/learning-reentry-${stage}-${width}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
}
const now = new Date().toISOString();
const subject = "Agiles Projektmanagement";
const concepts = ["Scrum-Verantwortung", "Inkrement und Feedback", "Sprint-Ziel"];
const notes = concepts.map((concept, index) => ({ id: `reentry-note-${index}`, title: concept, summary: "Eine übertragbare Grundlage für die Teamarbeit.", content: `## ${concept}\n\nEine verständliche Erklärung mit Praxisbeispiel.`, topicId: "reentry-area", tags: [], relatedIds: [], favorite: false, archived: false, createdAt: now, updatedAt: now }));
const cards = concepts.map((concept, index) => ({ id: `reentry-card-${index}`, question: `Kartenfrage ${index}: ${concept}`, answer: `Antwort ${index}: Verantwortung und Feedback im Team erklären.`, noteId: notes[index].id, priority: 1, reviews: 0, intervalDays: 0, dueAt: `2000-01-01T00:00:0${index}.000Z` }));
const questions = concepts.flatMap((concept, index) => [1, 2].map(level => {
  const id = `reentry-question-${index}-${level}`;
  return { id, subject, concept, difficulty: level, noteIds: [notes[index].id], prompt: `${concept}, Stufe ${level}: Welche Aussage passt?`, options: [{ id: id + "-yes", text: `Richtig ${index}-${level}: Verantwortung und Feedback klären.`, feedback: "" }, { id: id + "-no", text: `Falsch ${index}-${level}: Zusammenarbeit ignorieren.`, feedback: "Verantwortung muss ausdrücklich geklärt werden." }], correctOptionIds: [id + "-yes"], explanation: "Die vorhandene Grundlage erklärt den Zusammenhang.", source: "" };
}));
const collection = { id: "reentry-agile", title: "Vorbereitung agiles Projektmanagement", description: "Scrum und iteratives Arbeiten verstehen.", noteIds: notes.map(note => note.id), cardIds: [], questionIds: questions.map(question => question.id), pathIds: [] };
const unrelated = { id: "reentry-other", title: "Andere Vorbereitung", description: "Eine getrennte Sammlung.", noteIds: [], cardIds: [], questionIds: [], pathIds: [] };
const topics = [{ id: "reentry-area", title: "Zusammenarbeit", description: "", color: "blue", parentId: null }];
const fixture = { schemaVersion: 1, topics, notes, paths: [], completedStepIds: [], cards, quizQuestions: questions, quizRuns: [], learningReminders: [], learningCollections: [collection, unrelated], learningFocus: { collectionId: collection.id, subject, updatedAt: now } };
async function failNextWrite() {
  let writes = 0;
  await page.route(origin + "/api/brain", async route => {
    if (!isBrainSave(route.request())) { await route.continue(); return; }
    writes++;
    if (writes === 1) await route.fulfill({ status: 503, json: { error: "Lokaler Test: Speichern fehlgeschlagen." } });
    else await route.continue();
  });
  return { count: () => writes, stop: () => page.unroute(origin + "/api/brain") };
}
try {
  await page.goto(origin, { waitUntil: "networkidle" });
  initial = (await snapshot()).workspace;
  await verifyLocal(await snapshot());
  await mkdir(".sites-runtime/qa", { recursive: true });
  await write(fixture);
  await reload();
  await expect(practice().getByRole("img", { name: "0 sicher, 0 in Arbeit, 6 neu", exact: true })).toBeVisible();
  await expect(areas().getByRole("button")).toHaveCount(3);
  await mobileFits("initial");

  console.log("Checking durable cards, pause, reload and exact resume position");
  let stored = await uiSave(() => click("Neue Karten: 3 Karten", practice()), workspace => workspace.flashcardSession?.index === 0);
  const sessionId = stored.flashcardSession.id;
  await expect(page.locator(".study-question")).toContainText(cards[0].question);
  await click("Antwort aufdecken");
  stored = await uiSave(() => button(/^Gewusst/).click(), workspace => workspace.flashcardSession?.index === 1 && workspace.cards[0].reviews === 1);
  await expect(page.locator(".study-question")).toContainText(cards[1].question);
  await click("Beenden");
  await expect(practice()).toContainText("noch 2 Karten");
  assert.equal((await snapshot()).workspace.flashcardSession.id, sessionId);
  await reload();
  await expect(practice()).toContainText("noch 2 Karten");
  await uiSave(() => click("Angefangene Runde: Weiter", practice()), workspace => workspace.flashcardSession?.id === sessionId && workspace.flashcardSession.index === 1);
  await expect(page.locator(".study-question")).toContainText(cards[1].question);
  await click("Antwort aufdecken");
  await uiSave(() => button(/^Gewusst/).click(), workspace => workspace.flashcardSession?.index === 2);
  await click("Antwort aufdecken");
  await uiSave(() => button(/^Gewusst/).click(), workspace => workspace.flashcardSession === null && workspace.cards.every(card => card.reviews === 1));
  await click("Fertig");
  await expect(button("Neue Karten: 3 Karten", practice())).toHaveCount(0);
  await expect(button("Angefangene Runde: Weiter", practice())).toHaveCount(0);
  await expect(button("Vorausüben: 3 Karten", practice())).toBeVisible();

  console.log("Checking one-shot launch failure, a learning area, its interruption and its result");
  const failed = await failNextWrite();
  const beforeFailure = await snapshot();
  await area(concepts[0]).click();
  await expect(button("Start erneut versuchen")).toBeVisible();
  await expect.poll(failed.count).toBe(1);
  assert.equal((await snapshot()).revision, beforeFailure.revision);
  await failed.stop();
  stored = await uiSave(() => click("Start erneut versuchen"), workspace => workspace.quizRuns.length === 1);
  let run = stored.quizRuns[0];
  assert.equal(run.collectionId, collection.id);
  assert.equal(run.subject, subject);
  assert.equal(run.preparationConcept, concepts[0]);
  assert.ok(run.questions.every(question => question.concept === concepts[0]));
  const question = run.questions[0];
  await wrongAnswer(question).check();
  await uiSave(() => click("Bestätigen"), workspace => workspace.quizRuns[0].answers.length === 1);
  await click("Zurück");
  // Tests run one at a time: the open one leads on, everything else waits.
  await expect(button("Angefangener Test: Weiter", practice())).toBeEnabled();
  for (const waiting of [button("Test: 6 Fragen", practice()), button("Prüfungssimulation: Starten", practice()), area(concepts[1])]) await expect(waiting).toBeDisabled();
  await reload();
  await click("Angefangener Test: Weiter", practice());
  await expect(page.locator(".quiz-verdict")).toBeVisible();
  assert.equal((await snapshot()).workspace.quizRuns.length, 1, "Resume creates no replacement run.");
  await click("Nächste Aufgabe");
  run = (await snapshot()).workspace.quizRuns[0];
  const second = run.questions[1];
  await wrongAnswer(second).check();
  await uiSave(() => click("Bestätigen"), workspace => workspace.quizRuns[0].answers.length === 2 && !!workspace.quizRuns[0].finishedAt);
  await expect(page.locator(".quiz-result-summary")).toContainText("0 von 2 richtig");
  await click("Zurück");
  await expect(area(concepts[0]).getByRole("img", { name: "bearbeitet", exact: true })).toBeVisible();
  await expect(area(concepts[1]).getByRole("img")).toHaveCount(0);
  // Answers of a test count for the exercises of the Gebiet.
  await expect(practice().getByRole("img", { name: "0 sicher, 2 in Arbeit, 4 neu", exact: true })).toBeVisible();
  await mobileFits("progress");

  console.log("Checking the simulation of the whole subject and hidden solutions before submission");
  stored = await uiSave(() => click("Prüfungssimulation: Starten", practice()), workspace => workspace.quizRuns.length === 2);
  run = stored.quizRuns[1];
  assert.equal(run.mode, "exam");
  assert.ok(run.examSimulation);
  assert.equal(run.collectionId, collection.id);
  assert.equal(run.questions.length, 6);
  assert.equal(new Set(run.questions.map(question => question.concept)).size, 3);
  assert.equal(Date.parse(run.deadlineAt) - Date.parse(run.startedAt), 30 * 60000, "About two minutes per task, rounded up to an offered limit");
  const examQuestion = run.questions[0];
  await wrongAnswer(examQuestion).check();
  await uiSave(() => click("Antwort speichern"), workspace => workspace.quizRuns[1].answers.length === 1);
  await expect(page.locator(".quiz-verdict, .quiz-option-review")).toHaveCount(0);
  await click("Zurück");
  await reload();
  await click("Angefangener Test: Weiter", practice());
  await expect(page.locator(".quiz-question")).toBeVisible();
  await expect(page.locator(".quiz-option-review")).toHaveCount(0);
  await uiSave(() => click("Test abgeben"), workspace => !!workspace.quizRuns[1].finishedAt);
  await expect(page.locator(".quiz-result-summary")).toContainText("0 von 6 richtig");
  await expect(page.locator(".quiz-option-review").first()).toBeVisible();
  await click("Zurück");
  await expect(practice()).toContainText("zuletzt 0 von 6");

  console.log("Checking stale saved card snapshots skip safely on resume");
  const stale = structuredClone(fixture);
  stale.flashcardSession = { id: "stale-round", collectionId: collection.id, mode: "due", queue: cards.map(card => ({ id: card.id, reviews: card.reviews, dueAt: card.dueAt })), index: 0, startedAt: now, updatedAt: now };
  stale.cards[0].reviews = 1;
  stale.cards[0].dueAt = "2099-01-01T00:00:00.000Z";
  await write(stale);
  await reload();
  await expect(practice()).toContainText("noch 2 Karten");
  await uiSave(() => click("Angefangene Runde: Weiter", practice()), workspace => workspace.flashcardSession?.index === 1);
  await expect(page.locator(".study-question")).toContainText(cards[1].question);
  assert.equal((await snapshot()).workspace.cards[0].reviews, 1);

  console.log("Checking explicit replacement and failed starts preserve saved learning");
  await click("Beenden");
  const oldSession = (await snapshot()).workspace.flashcardSession;
  await openView(page, "Karten verwalten");
  await expect(button("Lernrunde fortsetzen")).toBeVisible();
  await click("Lernrunde starten");
  const replacement = page.getByRole("alertdialog", { name: "Pausierte Lernrunde ersetzen?", exact: true });
  await expect(replacement).toBeVisible();
  assert.deepEqual((await snapshot()).workspace.flashcardSession, oldSession);
  await click("Abbrechen", replacement);
  assert.deepEqual((await snapshot()).workspace.flashcardSession, oldSession);
  await click("Lernrunde starten");
  await uiSave(() => click("Neue Runde beginnen", replacement), workspace => workspace.flashcardSession?.id !== oldSession.id);
  assert.equal((await snapshot()).workspace.cards[0].reviews, 1, "Replacing a round preserves earlier card progress.");

  await write(fixture);
  await reload();
  const failedCardStart = await failNextWrite();
  await click("Neue Karten: 3 Karten", practice());
  await expect(page.getByRole("alert").filter({ hasText: "Lokaler Test:" })).toBeVisible();
  await expect(page.locator(".study-question")).toHaveCount(0);
  assert.equal((await snapshot()).workspace.flashcardSession, undefined);
  assert.equal(failedCardStart.count(), 1);
  await failedCardStart.stop();
  // A failed start keeps the launch view; retrying starts the round there.
  await uiSave(() => click("Erneut versuchen"), workspace => workspace.flashcardSession?.index === 0);

  console.log("Checking revision conflicts cannot automatically restart a card round");
  await write(fixture);
  await reload();
  let conflictingWrites = 0;
  await page.route(origin + "/api/brain", async route => {
    if (!isBrainSave(route.request())) { await route.continue(); return; }
    conflictingWrites++;
    const changed = structuredClone(fixture);
    changed.notes[0].summary = "Parallel gespeicherte Änderung bleibt erhalten.";
    await write(changed);
    await route.continue();
  }, { times: 1 });
  await click("Neue Karten: 3 Karten", practice());
  await expect(page.locator(".error-banner")).toBeVisible();
  await expect(page.locator(".study-question")).toHaveCount(0);
  assert.equal((await snapshot()).workspace.flashcardSession, undefined);
  await page.unroute(origin + "/api/brain");
  await click("Aktuellen Stand laden");
  await expect(page.locator(".error-banner")).toHaveCount(0);
  await expect(page.locator(".study-question")).toHaveCount(0);
  assert.equal(conflictingWrites, 1);
  assert.equal((await snapshot()).workspace.notes[0].summary, "Parallel gespeicherte Änderung bleibt erhalten.");

  console.log("Checking focus persistence and legacy results retain their exact collection scope");
  const tutor = page.getByRole("region", { name: "Dein Tutor", exact: true });
  async function openTutor() {
    await reload();
    await openView(page, "Tutor");
    await tutor.getByRole("button", { name: /^Lernplan und Fokus/ }).click();
  }
  const legacy = structuredClone(fixture);
  legacy.cards = [];
  legacy.learningCollections[0].questionIds = questions.slice(0, 4).map(question => question.id);
  legacy.quizRuns = [{ id: "legacy-preparation", subject, mode: "practice", preparationConcept: concepts[0], startedAt: now, deadlineAt: null, finishedAt: now, questions: questions.slice(0, 2), answers: questions.slice(0, 2).map(question => ({ questionId: question.id, selectedOptionIds: question.correctOptionIds, answeredAt: now, reflection: "" })) }];
  await write(legacy);
  await openTutor();
  await uiSave(() => tutor.getByLabel("Lernfokus auswählen").selectOption(unrelated.id), workspace => workspace.learningFocus.collectionId === unrelated.id);
  await openTutor();
  await expect(tutor.getByLabel("Lernfokus auswählen")).toHaveValue(unrelated.id);
  await uiSave(() => tutor.getByLabel("Lernfokus auswählen").selectOption(collection.id), workspace => workspace.learningFocus.collectionId === collection.id);
  await tutor.getByRole("button", { name: /^Ergebnisse und Verlauf/ }).click();
  await tutor.getByRole("button", { name: /Auswertung ansehen$/ }).click();
  await expect(page.locator(".quiz-result-summary")).toContainText("2 von 2 richtig");
  stored = await uiSave(() => click("Nächsten Lernbereich starten", page.locator(".quiz-result-summary")), workspace => workspace.quizRuns.length === 2);
  run = stored.quizRuns[1];
  assert.equal(run.collectionId, collection.id);
  assert.equal(run.preparationConcept, concepts[1]);
  assert.ok(run.questions.every(question => legacy.learningCollections[0].questionIds.includes(question.id)));

  assert.deepEqual(errors, [], "No client runtime errors.");
  console.log("Learning reentry browser tests passed.");
} finally {
  await page.unroute(origin + "/api/brain");
  if (initial) await write(initial);
  await browser.close();
}
