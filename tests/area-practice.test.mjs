import test from "node:test";
import assert from "node:assert/strict";
import { areaPractice, subjectAreas } from "../lib/brain/area-practice.ts";
import { DAILY_PACKAGE_DECK, emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";

const now = Date.parse("2026-12-24T08:00:00.000Z");
const day = 86_400_000, at = offset => new Date(now + offset).toISOString(), past = at(-day);
const topic = (id, title, parentId = null) => ({ id, title, description: "", color: "blue", parentId });
const note = (id, topicId, extra = {}) => ({ id, title: id, summary: "", content: "", topicId, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: past, updatedAt: past, ...extra });
const card = (id, noteId, reviews = 0, dueAt = past, intervalDays = 0) => ({ id, noteId, question: `Frage ${id}`, answer: "Antwort", reviews, intervalDays, dueAt });
const question = (id, subject, concept, noteIds) => ({ id, subject, concept, ...(noteIds ? { noteIds } : {}), difficulty: 1, prompt: `Aufgabe ${id}`, options: [{ id: "yes", text: "Ja", feedback: "" }, { id: "no", text: "Nein", feedback: "" }], correctOptionIds: ["yes"], explanation: "Weil.", source: "" });
const collection = (id, questionIds, cardIds = []) => ({ id, title: id, description: "", noteIds: [], questionIds, cardIds, pathIds: [] });
const session = (id, collectionId, cards, index = 0) => ({ id, collectionId, queue: cards.map(({ id, reviews, dueAt }) => ({ id, reviews, dueAt })), index, mode: "all", startedAt: past, updatedAt: past });
const fixture = (extra = {}) => workspaceSchema.parse({
  ...structuredClone(emptyWorkspace),
  topics: [topic("sprachen", "Sprachen"), topic("fr", "Französisch", "sprachen"), topic("pm", "Projekte"), topic("ki", "KI")],
  notes: [note("a", "fr"), note("b", "sprachen"), note("c", "pm"), note("d", "pm", { archived: true })],
  cards: [...Array.from({ length: 25 }, (_, index) => card(`due${index}`, "a", 2, at(-index * day - 1), index < 4 ? 14 : 3)), card("later", "b", 1, at(day), 7), ...Array.from({ length: 12 }, (_, index) => card(`new${index}`, "b")), card("pm1", "c"), card("old", "d", 1)],
  quizQuestions: [...Array.from({ length: 12 }, (_, index) => question(`f${index}`, "Vokabeln", index % 2 ? "Reisen" : "Essen", index < 9 ? ["a"] : ["c"])), question("s1", "Slang", "Alltag", ["b"]), question("k1", "KI", "Begriffe")],
  learningCollections: [collection("halb", ["f0", "f1"]), collection("ganz", Array.from({ length: 12 }, (_, index) => `f${index}`))], ...extra,
});

test("a subject belongs to the Gebiet of most of its entries, otherwise to the one with its name", () => {
  assert.deepEqual([...subjectAreas(fixture())], [["Vokabeln", "sprachen"], ["Slang", "sprachen"], ["KI", "ki"]]);
});

test("cards of the whole Gebiet are offered as short rounds", () => {
  const practice = areaPractice(fixture(), "sprachen", now);
  assert.deepEqual(practice.status, { cards: 38, fresh: 12, secure: 5, due: 25 });
  assert.deepEqual([practice.due.ids.length, practice.due.available, practice.due.ids[0]], [20, 25, "due24"], "the longest overdue card comes first");
  assert.deepEqual([practice.fresh.ids.length, practice.fresh.available, practice.ahead], [10, 12, null]);
  const calm = areaPractice(fixture({ cards: [card("later", "b", 1, at(day), 7)] }), "sprachen", now);
  assert.deepEqual([calm.due, calm.fresh, calm.ahead.ids], [null, null, ["later"]], "without due and new cards the next ones come early");
  assert.equal(areaPractice(fixture(), "pm", now).status.cards, 1, "archived entries stay out");
});

test("tests, simulations and learning areas use the collection with the whole subject", () => {
  const { subjects, openTest, full } = areaPractice(fixture(), "sprachen", now);
  assert.deepEqual(subjects.map(item => [item.subject, item.questions]), [["Vokabeln", 12], ["Slang", 1]]);
  assert.deepEqual(subjects[0].test, { count: 10, action: { kind: "practice", collectionId: "ganz", subject: "Vokabeln", questionCount: 10 } });
  assert.deepEqual(subjects[0].simulation, { last: null, action: { kind: "exam-simulation", collectionId: "ganz", subject: "Vokabeln", questionCount: 12, minutes: 30 } });
  assert.deepEqual(subjects[0].areas.map(area => [area.concept, area.questions, area.completed, area.action.collectionId]), [["Essen", 6, false, "ganz"], ["Reisen", 6, false, "ganz"]]);
  assert.deepEqual([openTest, full], [null, false]);
  assert.deepEqual(areaPractice(fixture(), "pm", now).subjects, []);
});

test("finished learning areas, the last simulation and an open test are shown", () => {
  const data = fixture(), questions = data.quizQuestions.filter(item => item.subject === "Vokabeln");
  const run = (id, extra, items = questions, wrong = 0) => ({ id, subject: "Vokabeln", collectionId: "ganz", mode: "exam", startedAt: at(-day), deadlineAt: null, finishedAt: at(-day + 1000), questions: items,
    answers: items.map((item, index) => ({ questionId: item.id, selectedOptionIds: [index < wrong ? "no" : "yes"], answeredAt: at(-day + 500), reflection: "" })), ...extra });
  const runs = [run("alt", { examSimulation: true, startedAt: at(-3 * day), finishedAt: at(-2 * day) }, questions, 9), run("neu", { examSimulation: true }, questions, 2), run("essen", { mode: "practice", preparationConcept: "Essen" }, questions.filter(item => item.concept === "Essen"))];
  const practice = areaPractice(workspaceSchema.parse({ ...data, quizRuns: runs }), "sprachen", now);
  assert.deepEqual(practice.subjects[0].simulation.last, { correct: 10, total: 12 });
  assert.deepEqual(practice.subjects[0].areas.map(area => area.completed), [true, false]);
  const open = areaPractice(workspaceSchema.parse({ ...data, quizRuns: [run("offen", { finishedAt: null, answers: [] })] }), "sprachen", now);
  assert.deepEqual(open.openTest, { kind: "resume-quiz", collectionId: "ganz", runId: "offen" });
});

test("an interrupted round is offered where all of its open cards belong", () => {
  const data = fixture(), [first, second, third] = data.cards, pm = data.cards.find(item => item.id === "pm1");
  const paused = extra => areaPractice(workspaceSchema.parse({ ...data, ...extra }), "sprachen", now).paused;
  assert.equal(paused({}), null);
  assert.equal(paused({ flashcardSession: session("heute", DAILY_PACKAGE_DECK, [first, second]) }), null, "the daily round has its own place");
  assert.equal(paused({ flashcardSession: session("gemischt", null, [first, pm]) }), null);
  assert.deepEqual(paused({ flashcardSession: session("gemischt", null, [pm, first, second], 1) }), { remaining: 2, action: { kind: "resume-cards", collectionId: null, sessionId: "gemischt", remaining: 2 } });
  assert.equal(paused({ pausedFlashcardSessions: [session("runde", null, [first, { ...second, reviews: 9 }, third])] }).remaining, 2, "cards rated elsewhere do not count");
});
