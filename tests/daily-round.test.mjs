import test from "node:test";
import assert from "node:assert/strict";
import { cardStatus, cardStatusIndex } from "../lib/brain/card-status.ts";
import { dailyRound, dailyRoundResult } from "../lib/brain/daily-round.ts";
import { planTraining, recordAlphabet, repeatMissed } from "../lib/brain/alphabet.ts";
import { markDailyReading, settleDailyPackage, startDailyPackage } from "../lib/brain/daily-package.ts";
import { recordCardReview } from "../lib/brain/learning-tutor.ts";
import { emptyWorkspace, EVERYDAY_SKILLS, reviewCard, workspaceSchema } from "../lib/brain/model.ts";
import { everydayRound, everydaySuggestion, finishEveryday } from "../lib/brain/everyday.ts";
import { activeDates } from "../lib/brain/progress.ts";
import { answerThinkingTask, currentTask, startThinkingRound } from "../lib/brain/thinking.ts";

const now = Date.parse("2026-12-24T08:00:00.000Z");
const at = offset => new Date(now + offset).toISOString();
const past = at(-86_400_000);
const topic = (id, title, parentId = null) => ({ id, title, description: "", color: "blue", parentId });
const note = (id, title, topicId, extra = {}) => ({ id, title, summary: "", content: "## Anfang\n\n" + "wort ".repeat(600), topicId, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: past, updatedAt: past, ...extra });
const card = (id, noteId, reviews = 2, dueAt = past, intervalDays = 3) => ({ id, noteId, question: `Frage ${id}`, answer: "Antwort", reviews, intervalDays, dueAt });
const question = (id, noteIds) => ({ id, subject: "Fach", concept: "Bereich", noteIds, difficulty: 1, prompt: `Aufgabe ${id}`, options: [{ id: "yes", text: "Ja", feedback: "" }, { id: "no", text: "Nein", feedback: "" }], correctOptionIds: ["yes"], explanation: "Weil.", source: "" });
const fixture = (extra = {}) => workspaceSchema.parse({
  ...structuredClone(emptyWorkspace),
  topics: [topic("fm", "Forschungsmethoden & Arbeiten"), topic("stat", "Statistik, Daten & Zahlen", "fm"), topic("pm", "Projekte")],
  notes: [note("n1", "Gütekriterien: Woran man Qualität erkennt", "stat"), note("n2", "Hypothesentest", "stat"), note("n3", "Scrum", "pm")],
  cards: [...Array.from({ length: 6 }, (_, index) => card(`f${index}`, "n1")), ...Array.from({ length: 4 }, (_, index) => card(`new${index}`, "n1", 0, past, 0)), card("p1", "n3")],
  quizQuestions: [question("q1", ["n1"]), question("q2", ["n1"]), question("q3", ["n1"])],
  dailyTopic: { topicId: "fm", updatedAt: at(0) }, ...extra,
});
const lines = round => round.steps.map(step => `${step.title}: ${step.detail} ${step.done}/${step.total}, ${step.minutes} Min.`);

function rate(data, count, time = 1_000) {
  let result = data;
  for (let step = 0; step < count; step++) {
    const session = result.flashcardSession, entry = session.queue[session.index], date = new Date(now + time + step);
    result = recordCardReview(result, { cardId: entry.id, sessionId: session.id, collectionId: session.collectionId, known: step > 0 }, date);
    const next = session.index + 1 < session.queue.length ? { ...session, index: session.index + 1, updatedAt: date.toISOString() } : null;
    result = settleDailyPackage({ ...result, cards: result.cards.map(item => item.id === entry.id ? reviewCard(item, step > 0, date) : item), flashcardSession: next }, date);
  }
  return result;
}
function think(data, count) {
  let result = data.thinking?.round ? data : startThinkingRound(data, "denken-1", "mix", false, new Date(now + 200_000));
  for (let step = 0; step < count; step++) result = answerThinkingTask(result, { roundId: result.thinking.round.id, taskId: currentTask(result).id, response: "?", hint: false, seconds: 5 }, new Date(now + 200_000 + step)).workspace;
  return result;
}
const quizRun = (data, answered, finished) => ({ id: "run-1", subject: "Fach", mode: "practice", dailyPackageId: data.dailyPackage.id, startedAt: at(100_000), deadlineAt: null, finishedAt: finished ? at(110_000) : null, questions: data.quizQuestions,
  answers: data.quizQuestions.slice(0, answered).map((item, index) => ({ questionId: item.id, selectedOptionIds: [index ? "yes" : "no"], answeredAt: at(101_000 + index), reflection: "" })) });

test("the proposal already shows every station with its contents and minutes", () => {
  const round = dailyRound(fixture(), now);
  assert.deepEqual(lines(round), ["Karten: 6 fällig, 2 neu 0/8, 4 Min.", "Lesen: Gütekriterien 0/1, 3 Min.", "Fragen: 3 zum Gelesenen 0/3, 2 Min.", "Denken: 6 Aufgaben 0/6, 5 Min."]);
  assert.deepEqual([round.next, round.minutes, round.started, round.finished], ["cards", 14, false, false]);
});

test("the optional alphabet station resumes by direction, excludes repeats and leaves short packages alone", () => {
  const data = fixture({ alphabetDaily: true }), date = new Date(now);
  const step = data => dailyRound(data, now).steps.find(s => s.id === "alphabet");
  assert.equal(step(startDailyPackage(data, "short", true, now)), undefined);
  assert.equal(step(data).done, 0);
  const train = (data, mode) => planTraining(data.alphabet, "one", mode, date);
  const play = (data, questions) => workspaceSchema.parse(recordAlphabet(data, questions.map(q => ({ ...q, correct: false, seconds: 1 })), date));
  const questions = train(data, "daily");
  assert.deepEqual(questions.map(q => q.way), ["zahl", "zahl", "zahl", "buchstabe", "buchstabe", "buchstabe"]);
  const repeated = repeatMissed(questions, 0);
  assert.equal(repeatMissed(repeated, 3), repeated);
  const first = play(data, [questions[0], questions[0], questions[4]]);
  assert.equal(step(first).done, 2);
  const pending = train(first, "daily");
  assert.equal(pending.length, 4);
  assert.equal(step(play(first, pending)).finished, true);
  for (const way of ["zahl", "buchstabe"]) {
    const single = train(data, way);
    assert.ok(single.length === 10 && single.every(q => q.way === way));
    const partial = play(data, single);
    assert.equal(step(partial).done, 3);
    assert.ok(train(partial, "daily").every(q => q.way !== way));
    assert.ok(train(partial, "weak").length === 5 && train(partial, "weak").every(q => q.way === way));
  }
  const complete = play(data, questions);
  assert.deepEqual(train(complete, "daily"), []);
  assert.equal(planTraining(complete.alphabet, "next", "daily", new Date(now + 86400000)).length, 6);
});

test("the details name where cards and questions come from", () => {
  const foreign = dailyRound(fixture({ cards: [card("p1", "n3"), card("p2", "n3")] }), now);
  assert.equal(foreign.steps[0].detail, "2 fällig aus anderen Gebieten");
  assert.equal(dailyRound(fixture({ cards: [card("p1", "n3")], dailyTopic: { topicId: null, updatedAt: at(0) } }), now).steps[0].detail, "1 fällig");
  assert.equal(dailyRound(fixture({ quizQuestions: [question("q1", ["n2"])] }), now).steps.find(step => step.id === "quiz").detail, "1 zu Statistik");
  assert.equal(dailyRound(fixture({ quizQuestions: [] }), now).steps.some(step => step.id === "quiz"), false, "no station without questions");
});

test("the round follows the saved package and thinking round station by station", () => {
  let data = startDailyPackage(fixture(), "pack-1", false, now);
  data = rate(data, 3);
  let round = dailyRound(data, now + 2_000);
  assert.deepEqual([round.steps[0].done, round.steps[0].minutes, round.steps[0].detail, round.started], [3, 3, "6 fällig, 2 neu", true]);
  // Reading first, although cards are still open.
  data = markDailyReading(data, "pack-1", new Date(now + 60_000));
  round = dailyRound(data, now + 61_000);
  assert.deepEqual(round.steps.map(step => step.finished), [false, true, false, false]);
  assert.equal(round.next, "cards");
  data = rate(data, 5, 70_000);
  assert.equal(dailyRound(data, now + 80_000).next, "quiz");
  data = { ...data, quizRuns: [quizRun(data, 1, false)] };
  assert.equal(dailyRound(data, now + 102_000).steps[2].done, 1);
  data = settleDailyPackage({ ...data, quizRuns: [quizRun(data, 3, true)] }, new Date(now + 110_000));
  data = think(data, 2);
  round = dailyRound(data, now + 201_000);
  assert.deepEqual([round.next, round.steps[3].done, round.finished], ["thinking", 2, false]);
  data = think(data, 4);
  round = dailyRound(data, now + 202_000);
  assert.deepEqual([round.next, round.minutes, round.finished], [null, 0, true]);
  assert.deepEqual(dailyRoundResult(data, now + 202_000), { cards: [6, 8], questions: [2, 3], exercises: null, thinking: [data.thinking.days[0].solved, 6] });
  assert.deepEqual(dailyRoundResult(fixture(), now), { cards: null, questions: null, exercises: null, thinking: null });
});

test("three cards are a whole day in the short version", () => {
  let data = startDailyPackage(fixture(), "short-1", true, now);
  assert.deepEqual(dailyRound(data, now).steps.map(step => step.id), ["cards"]);
  data = rate(data, 3);
  assert.equal(dailyRound(data, now + 5_000).finished, true);
});

test("a thinking round alone does not start the package", () => {
  const data = think(fixture(), 6);
  const round = dailyRound(data, now + 201_000);
  assert.deepEqual([round.started, round.next, round.steps.at(-1).finished], [true, "cards", true]);
});

test("cards count per entry and per topic, due means reviewed before", () => {
  const cards = [card("a", "n1", 0, past, 0), card("b", "n1", 2, past, 7), card("c", "n1", 2, at(60_000), 14), card("d", "n1", 1, past, 0), card("e", "n3"), card("f", null)];
  const data = fixture({ cards });
  assert.deepEqual(cardStatus(cards.slice(0, 4), now), { cards: 4, fresh: 1, secure: 2, due: 2 });
  const index = cardStatusIndex(data, now);
  assert.deepEqual(index.ofNote("n1"), { cards: 4, fresh: 1, secure: 2, due: 2 });
  assert.deepEqual(index.ofTopic("fm"), index.ofTopic("stat"));
  assert.equal(index.ofTopic("pm").due, 1);
  assert.equal(index.ofTopic("gone").cards, 0);
  const archived = cardStatusIndex({ ...data, notes: data.notes.map(item => item.id === "n1" ? { ...item, archived: true } : item) }, now);
  assert.deepEqual([archived.ofTopic("fm").cards, archived.ofNote("n1").cards], [0, 4]);
});

test("the alphabet packs cover all 26 positions without counting multiple choice as speed practice", () => {
  let w = fixture();
  const positions = new Set();
  for (let i = 0; i < 11; i++) {
    const round = everydayRound(w, "alphabet");
    const [anchor, letter, folder] = round.questions;
    positions.add(Number(anchor.answer));
    positions.add(letter.answer.charCodeAt(0) - 64);
    positions.add(Number(folder.answer));
    w = finishEveryday(w, round, 3, new Date(now));
  }
  assert.deepEqual([...positions].sort((a, b) => a - b), Array.from({ length: 26 }, (_, index) => index + 1));
  assert.equal(w.alphabet, undefined);
});

test("short daily skills have a single answer and three distinct choices across variants", () => {
  for (const id of EVERYDAY_SKILLS) for (let count = 0; count < 60; count++) {
    const data = fixture({ everyday: count ? [{ id, date: "2026-12-01", level: 1, rounds: count, correct: 3 }] : [] });
    const round = everydayRound(data, id);
    assert.equal(round.questions.length, 3);
    assert.deepEqual(everydayRound(data, id), round);
    for (const q of round.questions) {
      assert.equal(new Set(q.options).size, 3);
      assert.ok(q.options.includes(q.answer));
      assert.doesNotMatch(JSON.stringify(q), /undefined|NaN/);
    }
  }
});

test("daily skills count for the streak, repeat weak skills and leave the package and speed training untouched", () => {
  const data = startDailyPackage(fixture(), "package", false, now);
  const id = everydaySuggestion(data, now), round = everydayRound(data, id);
  assert.equal(id, "alphabet");
  assert.deepEqual(round.questions.map(q => q.answer), ["5", "F", "4"]);
  const done = finishEveryday(data, round, 1, new Date(now));
  assert.equal(finishEveryday(done, round, 1, new Date(now)), done);
  assert.equal(done.dailyPackage, data.dailyPackage);
  assert.equal(done.alphabet, data.alphabet);
  assert.equal(done.dailyPackageDays.at(-1).everyday, 1);
  assert.equal(activeDates(done).size, 1);
  assert.equal(everydaySuggestion(done, now), "zeit");
  assert.equal(everydaySuggestion(done, now + 86400000), "alphabet");
  const strong = finishEveryday(data, round, 3, new Date(now));
  assert.equal(everydaySuggestion(strong, now + 86400000), "zeit");
  const again = finishEveryday(strong, everydayRound(strong, id), 3, new Date(now));
  assert.equal(again.everyday[0].level, 1);
  assert.equal(again.everyday[0].rounds, 2);
  assert.deepEqual(workspaceSchema.parse(again).everyday, again.everyday);
  assert.equal(workspaceSchema.safeParse({ ...again, everyday: [...again.everyday, ...again.everyday] }).success, false);
});
