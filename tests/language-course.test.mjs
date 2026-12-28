import test from "node:test";
import assert from "node:assert/strict";
import { emptyWorkspace, languageDeck, reviewCard, workspaceSchema } from "../lib/brain/model.ts";
import { areaTopicId, areaTopics, languageAreas, subjectTopics } from "../lib/brain/languages.ts";
import { answerLanguageQuestion, DUE_SENTENCES, finishLanguageTask, languageCourse, markLanguageReading, NEW_SENTENCES, settleRounds, startLanguageRound, tickStep } from "../lib/brain/language-course.ts";
import { areaPractice } from "../lib/brain/area-practice.ts";
import { startDailyPackage } from "../lib/brain/daily-package.ts";
import { recordCardReview } from "../lib/brain/learning-tutor.ts";
import { resumableFlashcardSession } from "../lib/brain/learning-resume.ts";
import { activeDates, areaProgress } from "../lib/brain/progress.ts";
import { roundResult, withNoteReads } from "../lib/brain/rounds.ts";
import { formatVocabulary } from "../lib/brain/vocabulary.ts";
import { adaptLesson, planDrill, recordPractice } from "../lib/brain/language-practice.ts";
import { createCoach } from "../lib/server/language-coach.ts";
import { claudeMessage } from "../lib/server/anthropic.ts";

const now = Date.parse("2026-12-24T08:00:00.000Z"), day = 86_400_000;
const past = new Date(now - day).toISOString(), future = new Date(now + 5 * day).toISOString();
const text = count => Array.from({ length: count }, (_, index) => `wort${index}`).join(" ");
const topic = (id, title, parentId = null) => ({ id, title, description: "", color: "green", parentId });
const note = (id, topicId, title, content, extra = {}) => ({ id, title, summary: "", content, topicId, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: past, updatedAt: past, ...extra });
const word = (id, noteId, sprache = "id", extra = {}) => ({ id, noteId, question: `Frage ${id}`, answer: formatVocabulary({ sprache, satz: `Satz ${id}` }), reviews: 0, intervalDays: 0, dueAt: past, ...extra });
const question = (id, noteId) => ({ id, subject: "Indonesisch", concept: `Bereich ${id}`, noteIds: [noteId], difficulty: 1, prompt: `Aufgabe ${id}`, options: [{ id: "yes", text: "Ja", feedback: "" }, { id: "no", text: "Nein", feedback: "" }], correctOptionIds: ["yes"], explanation: "Weil.", source: "" });

/** Indonesian with two stages: an introduction, two lessons and a last task that returns to the first lesson. */
function fixture(overrides = {}) {
  const topics = [topic("sprachen", "Sprachen"), topic("id-topic", "Indonesisch", "sprachen"), topic("fr-topic", "Französisch", "sprachen"), topic("fach", "Fachgebiet")];
  const notes = [
    note("start", "id-topic", "Indonesisch: vom ersten Satz zum Gespräch", `## Weg\n\n${text(300)}`, { tags: ["einstieg"] }),
    note("eins", "id-topic", "Indonesisch 01 · Nachfragen", `## Hören\n\n${text(300)}\n\n## Sprechen\n\n${text(300)}\n\n## Üben\n\n${text(300)}`),
    note("zwei", "id-topic", "Indonesisch 02 · Vorstellen", `## Namen\n\n${text(200)}`),
    note("fr-eins", "fr-topic", "Französisch 01 · Nachfragen", `## Hören\n\n${text(200)}`),
    note("fach-1", "fach", "Fachliches", `## Lesen\n\n${text(200)}`),
  ];
  const cards = [...Array.from({ length: 12 }, (_, index) => word(`e${index}`, "eins")), ...Array.from({ length: 4 }, (_, index) => word(`z${index}`, "zwei")), word("f0", "fr-eins", "fr"),
    { id: "fach-karte", noteId: "fach-1", question: "Was?", answer: "Das", reviews: 2, intervalDays: 1, dueAt: past }];
  const step = (id, noteId, objective = "") => ({ id, noteId, objective });
  const paths = [
    { id: "p1", title: "Indonesisch · Stufe 1 · Kontakt", description: "", steps: [step("s-start", "start"), step("s-eins", "eins", "Bitte um Wiederholung."), step("s-zwei", "zwei", "Stelle dich vor.")] },
    { id: "p2", title: "Indonesisch · Stufe 2 · Alltag", description: "", steps: [step("s-ende", "eins", "Erzähle drei Minuten.")] },
  ];
  return { ...structuredClone(emptyWorkspace), topics, notes, cards, paths, quizQuestions: ["q1", "q2", "q3", "q4"].map(id => question(id, "eins")), ...overrides };
}
const areaOf = (data, language = "id") => languageAreas(data).find(area => area.language === language);
const courseOf = (data, at = now) => languageCourse(data, areaOf(data), at);
const current = data => data.languageRounds.find(round => round.language === "id");
function rateAll(data, time, known = () => true) {
  const session = data.flashcardSession;
  return session.queue.reduce((result, entry, index) => {
    const date = new Date(time + index), advanced = index + 1 < session.queue.length ? { ...session, index: index + 1, updatedAt: date.toISOString() } : null;
    const recorded = recordCardReview(result, { cardId: entry.id, sessionId: session.id, collectionId: session.collectionId, known: known(entry.id) }, date);
    return settleRounds({ ...recorded, cards: recorded.cards.map(card => card.id === entry.id ? reviewCard(card, known(entry.id), date) : card), flashcardSession: advanced }, date);
  }, data);
}
/** Runs through every station of the open round. */
function finish(data, time, { taskDone = true } = {}) {
  const round = current(data);
  let result = courseOf(data, time).latest.next === "read" ? markLanguageReading(data, round.id, new Date(time)) : data;
  if (round.cardIds.length) result = rateAll(result, time + 1_000);
  round.questionIds.forEach((questionId, index) => { result = answerLanguageQuestion(result, round.id, `run-${round.id}`, { questionId, selectedOptionIds: ["yes"], answeredAt: new Date(time + 5_000 + index).toISOString(), reflection: "" }); });
  if (courseOf(result, time).round?.saved?.id === round.id) result = finishLanguageTask(result, round.id, taskDone, new Date(time + 9_000));
  return workspaceSchema.parse(result);
}

test("a language owns the folder with its vocabulary, not the Gebiet it shares", () => {
  const data = fixture();
  assert.deepEqual(languageAreas(data).map(area => [area.language, area.title, area.topicId, [...area.topicIds]]), [["id", "Indonesisch", "id-topic", ["id-topic"]], ["fr", "Französisch", "fr-topic", ["fr-topic"]]]);
  assert.deepEqual([areaTopicId(data, "id-topic"), areaTopicId(data, "sprachen"), areaTopicId(data, "fach"), areaTopicId(data, null)], ["id-topic", "sprachen", "fach", null]);
  assert.deepEqual(subjectTopics(data).map(item => item.id), ["fach"], "a Gebiet with nothing but languages is none for the packages");
  assert.deepEqual(areaTopics(data).map(item => item.id), ["id-topic", "fr-topic", "fach"]);
  const alone = fixture({ notes: fixture().notes.filter(item => item.topicId !== "fr-topic"), cards: fixture().cards.filter(card => card.noteId !== "fr-eins") });
  assert.deepEqual(languageAreas(alone).map(area => area.topicId), ["sprachen"], "the only language takes the whole Gebiet");
  const others = Array.from({ length: 9 }, (_, index) => note(`x${index}`, "fach", `Notiz ${index}`, text(80)));
  const stray = fixture({ notes: [...fixture().notes.slice(3), ...others], cards: [word("lose", "fach-1")], paths: [], quizQuestions: [] });
  assert.deepEqual(languageAreas(stray), [], "one vocabulary card makes no language folder");
});

test("the course follows the learning paths and names its steps without the language", () => {
  const { stages, status } = courseOf(fixture());
  assert.deepEqual(stages.map(stage => [stage.title, stage.units.map(unit => unit.title)]), [
    ["Stufe 1 · Kontakt", ["Vom ersten Satz zum Gespräch", "01 · Nachfragen", "02 · Vorstellen"]], ["Stufe 2 · Alltag", ["Erzähle drei Minuten."]]]);
  const [last] = stages[1].units;
  assert.deepEqual([last.cards.length, last.unread.length, last.questions.length, last.task, last.taskOnly, last.begun, last.done], [0, 0, 0, "Erzähle drei Minuten.", true, false, false], "a step that returns to an entry only holds its task");
  assert.deepEqual([status.cards, status.fresh], [16, 16]);
  const extra = note("frei", "id-topic", "Indonesisch 10 · Reisen", `## Reisen\n\n${text(100)}`);
  const more = courseOf(fixture({ notes: [...fixture().notes, extra], cards: [...fixture().cards, word("r0", "frei")] }));
  assert.deepEqual(more.stages.at(-1).units.map(unit => [unit.title, unit.stepId]), [["10 · Reisen", null]], "entries outside every path come last");
  assert.deepEqual(courseOf(fixture({ paths: [] })).stages.map(stage => [stage.title, stage.units.map(unit => unit.id)]), [["Lernweg", ["start", "eins", "zwei"]]], "without a path all entries form the way, the introduction first");
});

test("a vocabulary set teaches only the current pair and saves a separate checkpoint", () => {
  let data = fixture(), time = now;
  data = startLanguageRound(data, "id", "r1", time);
  assert.deepEqual([current(data).noteId, current(data).sections, current(data).cardIds, current(data).last], ["start", ["Weg"], [], true]);
  assert.equal(courseOf(data).latest.saved, courseOf(data).round.saved);
  assert.doesNotThrow(() => workspaceSchema.parse(data));
  data = finish(data, time);
  assert.ok(current(data).completedAt);
  assert.ok(data.completedStepIds.includes("s-start"), "a step without a task is ticked once it was learned");
  const { latest, round: following } = courseOf(data, now + 60_000);
  assert.deepEqual([latest.saved.id, latest.next, following.saved, following.unit.id], ["r1", null, null, "s-eins"], "the finished round stays readable beside the next one");
  // Twelve sentences make six pairs. The long source text is optional.
  const seen = [];
  for (const id of ["r2", "r3", "r4", "r5", "r6", "r7", "r8"]) {
    time += 60_000;
    data = startLanguageRound(data, "id", id, time);
    const round = current(data);
    seen.push([round.stepId, round.sections, round.newCards, round.questionIds.length, round.last]);
    assert.ok(round.newCards <= NEW_SENTENCES);
    const lesson = courseOf(data, time).latest.lesson;
    assert.deepEqual(lesson.filter(step => step.kind === "repeat").map(step => step.phrase.text), round.cardIds.map(id => "Satz " + id));
    assert.ok(!lesson.some(step => step.kind === "text"));
    assert.doesNotThrow(() => workspaceSchema.parse(data));
    data = finish(data, time);
    assert.ok(current(data).completedAt, id);
    assert.deepEqual([courseOf(data, time).stages[0].units[1].begun, courseOf(data, time).stages[0].units[1].done], [true, round.last]);
  }
  assert.deepEqual(seen, [...Array(6).fill(["s-eins", [], 2, 0, false]), ["s-eins", [], 0, 3, true]]);
  assert.ok(!data.noteReads.some(read => read.noteId === "eins"));
  assert.ok(data.completedStepIds.includes("s-eins"));
  assert.equal(courseOf(data, time + 60_000).round.unit.id, "s-zwei");
  assert.equal(data.dailyPackageDays.find(item => item.date === "2026-12-24").languages, 8);
  assert.deepEqual([...activeDates(data)], ["2026-12-24"], "a language round makes a learning day");
  assert.deepEqual(roundResult(data, "r7"), { cards: [2, 2], questions: null });
  assert.deepEqual(roundResult(data, "r8"), { cards: null, questions: [3, 3] });
});

test("due sentences come first, and too many of them get a round of their own", () => {
  const seen = (count, extra = {}) => fixture().cards.map((card, index) => index < count ? { ...card, reviews: 1, intervalDays: 1, ...extra } : card);
  const few = fixture({ cards: seen(2), completedStepIds: ["s-start"] });
  const { plan, unit, steps } = courseOf(few).round;
  assert.deepEqual([plan.cardIds, plan.newCards, unit.id], [["e0", "e1", "e2", "e3"], 2, "s-eins"]);
  assert.deepEqual(steps.map(step => [step.title, step.detail]), [["Ausprobieren", "4 Schritte"], ["Sätze", "2 fällig, 2 neu"]]);
  assert.deepEqual(courseOf(few).round.lesson.filter(step => step.kind === "repeat").map(step => step.phrase.text), ["Satz e2", "Satz e3"]);
  const many = Array.from({ length: DUE_SENTENCES + 10 }, (_, index) => word(`v${index}`, "zwei", "id", { reviews: 2, intervalDays: 3 }));
  const repeat = courseOf(fixture({ cards: [...fixture().cards, ...many], completedStepIds: ["s-start"] })).round;
  assert.deepEqual([repeat.unit, repeat.plan.newCards, repeat.plan.cardIds.length, repeat.steps.map(step => step.id)], [null, 0, 4, ["cards"]]);
  const unsure = fixture({ cards: seen(2, { intervalDays: 0, dueAt: future }) });
  assert.deepEqual(courseOf(unsure).round.plan.cardIds, ["e0", "e1"], "unsure sentences come back without waiting for their date");
});

test("a postponed task stays visible and does not hold up the way", () => {
  let data = fixture({ completedStepIds: ["s-start"], noteReads: ["Hören", "Sprechen", "Üben"].map(section => ({ noteId: "eins", section, readAt: past })) });
  data = { ...data, cards: data.cards.map(card => card.noteId === "eins" && card.id !== "e0" ? { ...card, reviews: 3, intervalDays: 7, dueAt: future } : card) };
  data = startLanguageRound(data, "id", "r1", now);
  assert.deepEqual(courseOf(data).round.steps.map(step => step.id), ["read", "cards"]);
  data = startLanguageRound(finish(data, now), "id", "checkpoint", now + 20_000);
  assert.deepEqual(courseOf(data, now + 20_000).round.steps.map(step => step.id), ["quiz", "task"]);
  data = finish(data, now + 20_000, { taskDone: false });
  assert.ok(current(data).completedAt);
  const course = courseOf(data, now + 60_000), unit = course.stages[0].units[1];
  assert.deepEqual([unit.learned, unit.done, course.round.unit.id], [true, false, "s-zwei"]);
  const ticked = tickStep(data, "s-eins", true);
  assert.equal(courseOf(ticked, now + 60_000).stages[0].done, 2);
  assert.equal(tickStep(ticked, "s-eins", true), ticked);
  assert.deepEqual(tickStep(ticked, "s-eins", false).completedStepIds, ["s-start"]);
  assert.equal(tickStep(data, "gibt-es-nicht", true), data);
});

function finishTwoPairs(data) {
  const first = finish(startLanguageRound(data, "id", "pair1", now), now);
  return finish(startLanguageRound(first, "id", "pair2", now + 15_000), now + 15_000);
}

test("the task that closes a stage comes once, right after the step before it", () => {
  let data = fixture({ completedStepIds: ["s-start", "s-eins"], cards: fixture().cards.map(card => card.noteId === "eins" ? { ...card, reviews: 1, intervalDays: 3, dueAt: card.id === "e0" ? new Date(now + 60_000).toISOString() : future } : card) });
  assert.equal(courseOf(data).round.unit.id, "s-zwei", "without a round before it the task waits on the way");
  data = finishTwoPairs(data);
  const { unit, stage, steps } = courseOf(data, now + 120_000).round;
  assert.deepEqual([unit.id, unit.taskOnly, stage.id, steps.map(step => [step.id, step.detail])], ["s-ende", true, "p2", [["cards", "1 fällig"], ["task", "Ausprobieren"]]], "due sentences come along");
  const started = startLanguageRound(data, "id", "r2", now + 120_000);
  assert.equal(courseOf(started, now + day).round.unit.id, "s-ende", "a round that was not finished leaves the turn with it");
  const put = finish(started, now + 120_000, { taskDone: false }), done = finish(started, now + 120_000);
  assert.deepEqual([current(put).completedAt !== null, put.completedStepIds.includes("s-ende"), courseOf(put, now + 180_000).round], [true, false, null], "put off, it does not come back by itself");
  assert.deepEqual([done.completedStepIds.includes("s-ende"), courseOf(done, now + 180_000).stages[1].done], [true, 1]);
});

test("the task that closes a stage can be a round of its own", () => {
  const data = finishTwoPairs(fixture({ completedStepIds: ["s-start", "s-eins"], cards: fixture().cards.filter(card => card.noteId !== "eins") }));
  const started = workspaceSchema.parse(startLanguageRound(data, "id", "r2", now + 120_000));
  assert.deepEqual([current(started).cardIds, courseOf(started, now + 120_000).round.steps.map(step => step.id)], [[], ["task"]]);
  const done = finish(started, now + 120_000);
  assert.deepEqual([done.completedStepIds.includes("s-ende"), current(done).completedAt !== null], [true, true]);
  assert.throws(() => workspaceSchema.parse({ ...started, languageRounds: [{ ...current(started), last: false }] }), /Eine Sprachrunde braucht/);
});

test("a round ends when its last task is ticked on the way or nothing of it is left", () => {
  const data = finishTwoPairs(fixture({ completedStepIds: ["s-start", "s-eins"], cards: fixture().cards.filter(card => card.noteId !== "eins") }));
  const started = startLanguageRound(data, "id", "r2", now + 120_000), later = now + 180_000;
  const ticked = tickStep(started, "s-ende", true, new Date(later));
  assert.deepEqual([current(ticked).completedAt, courseOf(ticked, later).round, ticked.dailyPackageDays.at(-1).languages], [new Date(later).toISOString(), null, 3]);
  // Ticked in the list of learning paths, which knows no rounds.
  const elsewhere = { ...started, completedStepIds: [...started.completedStepIds, "s-ende"] };
  assert.equal(courseOf(elsewhere, later).round, null);
  const more = { ...elsewhere, cards: [...elsewhere.cards, word("neu", "zwei", "id", { reviews: 1, intervalDays: 1 })] };
  assert.deepEqual([courseOf(more, later).round.saved, current(startLanguageRound(more, "id", "r3", later)).cardIds], [null, ["neu"]], "what comes next can be started");
});

test("a ticked step is passed over, and at the end only due sentences remain", () => {
  const all = ["s-start", "s-eins", "s-zwei", "s-ende"];
  assert.equal(courseOf(fixture({ completedStepIds: ["s-start", "s-eins"] })).round.unit.id, "s-zwei");
  assert.equal(courseOf(fixture({ completedStepIds: all })).round, null, "nothing left and nothing due");
  assert.throws(() => startLanguageRound(fixture({ completedStepIds: all }), "id", "r1", now), /gerade nichts offen/);
  const due = fixture({ completedStepIds: all, cards: fixture().cards.map((card, index) => index < 3 ? { ...card, reviews: 1, intervalDays: 1 } : card) });
  assert.deepEqual([courseOf(due).round.unit, courseOf(due).round.plan.cardIds.length], [null, 3]);
});

test("an open round continues, an old one is planned anew from what was learned", () => {
  let data = startLanguageRound(fixture({ completedStepIds: ["s-start"] }), "id", "r1", now);
  assert.throws(() => startLanguageRound(data, "id", "r2", now + 60_000), /offene Runde/);
  assert.equal(startLanguageRound(data, "id", "r1", now), data);
  data = markLanguageReading(data, "r1", new Date(now + 1_000));
  assert.equal(markLanguageReading(data, "r1", new Date(now + 2_000)), data);
  assert.deepEqual([courseOf(data, now + 2_000).round.saved.id, courseOf(data, now + 2_000).round.next], ["r1", "cards"]);
  const later = courseOf(data, now + day).round;
  assert.deepEqual([later.saved, later.sections, later.plan.cardIds], [null, [], ["e0", "e1"]], "unrated cards return without assigning the reference text");
  const next = startLanguageRound(data, "id", "r2", now + day);
  assert.deepEqual([next.languageRounds.map(round => round.id), next.flashcardSession.id], [["r2"], "r2"]);
  assert.doesNotThrow(() => workspaceSchema.parse(next));
});

test("the round of the day and the rounds of two languages keep their cards apart", () => {
  let data = startDailyPackage(fixture({ completedStepIds: ["s-start"] }), "tag", false, now);
  assert.deepEqual(data.dailyPackage.cardIds, ["fach-karte"]);
  data = startLanguageRound(startLanguageRound(data, "id", "indo", now), "fr", "franz", now);
  assert.deepEqual([data.flashcardSession.collectionId, data.pausedFlashcardSessions.map(session => session.id)], [languageDeck("fr"), ["tag", "indo"]]);
  assert.equal(resumableFlashcardSession(data), null, "the Tutor does not offer them");
  assert.equal(areaPractice(data, "id-topic", now).paused, null);
  assert.doesNotThrow(() => workspaceSchema.parse(data));
  assert.throws(() => workspaceSchema.parse({ ...data, languageRounds: [...data.languageRounds, data.languageRounds[0]] }), /letzte Runde/);
});

test("a language is practised on its own page, not in the Gebiet around it", () => {
  const data = fixture();
  assert.deepEqual([areaPractice(data, "id-topic", now).status.cards, areaPractice(data, "id-topic", now).subjects.map(item => item.subject)], [16, ["Indonesisch"]]);
  assert.deepEqual([areaPractice(data, "sprachen", now).status.cards, areaPractice(data, "sprachen", now).subjects.length], [0, 0]);
  assert.deepEqual(areaProgress(data).filter(item => item.kind === "knowledge").map(item => [item.title, item.max]), [["Indonesisch", 16]]);
});

test("a section read again keeps one place in the list", () => {
  const first = withNoteReads(fixture(), "eins", ["Hören", "Sprechen"], past), again = withNoteReads({ ...fixture(), noteReads: first }, "eins", ["Hören"], future);
  assert.deepEqual(again.map(read => [read.section, read.readAt]), [["Sprechen", past], ["Hören", future]]);
});

test("the first attempt drives one review in the next lesson, and the saved exercise stays stable after a successful retry", () => {
  let w = startLanguageRound(fixture({ completedStepIds: ["s-start"] }), "id", "first", now);
  const target = courseOf(w).latest.lesson.at(-1).target;
  assert.equal(target.mode, "build");
  w = recordPractice(w, "first", target, "missed", new Date(now));
  assert.equal(recordPractice(w, "first", target, "right", new Date(now)), w);
  assert.equal(recordPractice(w, "first", { cardId: "f0", mode: "build" }, "missed", new Date(now)), w);
  w = finish(w, now);
  const next = courseOf(w, now + 60_000).round;
  assert.deepEqual(next.lesson[0].target, target);
  assert.equal(next.lesson[0].kind, "build");
  assert.equal(next.plan.newCards, 2);
  assert.equal(languageCourse(w, areaOf(w, "fr"), now).round.drill, undefined);
  const revised = { ...w, cards: w.cards.map(card => card.id === target.cardId ? { ...card, question: "Geändert" } : card) };
  assert.equal(courseOf(revised).round.drill, undefined);
  w = workspaceSchema.parse(startLanguageRound(w, "id", "second", now + 60_000));
  w = recordPractice(w, "second", target, "right", new Date(now + 61_000));
  assert.deepEqual(courseOf(w, now + 62_000).latest.lesson, next.lesson);
  assert.equal(courseOf(finish(w, now + 62_000), now + 90_000).round.drill, undefined);
});

test("consistent success removes answer choices, while an uncertain card brings support back", () => {
  let w = fixture({ completedStepIds: ["s-start"] });
  for (const [index, id] of ["first", "second"].entries()) {
    const time = now + index * 60_000;
    w = startLanguageRound(w, "id", id, time);
    for (const step of courseOf(w, time).latest.lesson) if (step.target) w = recordPractice(w, id, step.target, "right", new Date(time));
    w = finish(w, time);
  }
  const next = courseOf(w, now + 120_000).round;
  assert.equal(next.drill.kind, "challenge");
  assert.ok(next.lesson.some(step => step.kind === "answer" && !step.open));
  assert.ok(!next.lesson.some(step => ["listen", "respond"].includes(step.kind)));
  const uncertain = structuredClone(w);
  uncertain.cardReviewEvents.at(-1).known = false;
  assert.equal(planDrill(uncertain, uncertain.cards, [], "id").kind, "review");
  assert.deepEqual(adaptLesson([], next.drill, w, "id"), []);
});

test("Claude sees only one exercise, caches by owner and rejects invalid output without exposing credentials", async () => {
  const w = finish(startLanguageRound(fixture({ completedStepIds: ["s-start"] }), "id", "first", now), now);
  const calls = [];
  const coach = createCoach(async (system, data) => {
    calls.push(JSON.parse(data));
    return JSON.stringify({ situation: "Stelle dich kurz vor.", tipp: "Sprich langsam." });
  });
  assert.equal(await coach("owner", w, "unrelated"), null);
  const [a, b] = await Promise.all([coach("owner", w, "first"), coach("owner", w, "first")]);
  assert.deepEqual(a, b);
  assert.equal(calls.length, 1);
  assert.deepEqual(Object.keys(calls[0]).sort(), ["bedeutung", "satz", "schwerpunkt", "sprache"]);
  await coach("other", w, "first");
  assert.equal(calls.length, 2);
  for (const text of ["bad", '{"situation":"https://invalid.example","tipp":"abcde"}', '{"situation":"Satz e1","tipp":"abcde"}']) {
    assert.equal(await createCoach(async () => text)("owner", w, "first"), null);
  }
  assert.equal(await claudeMessage("system", "data", { key: async () => null }), null);
  let sent;
  const reply = await claudeMessage("system", "data", { key: async () => "fake-secret", fetch: async (url, init) => {
    sent = { url, init };
    return Response.json({ stop_reason: "end_turn", content: [{ type: "text", text: "fake-secret" }] });
  } });
  assert.equal(reply, null);
  assert.equal(sent.url, "https://api.anthropic.com/v1/messages");
  assert.equal(sent.init.redirect, "error");
  assert.ok(!sent.init.body.includes("fake-secret"));
});

test("the first French conversation starts with greeting and name, even with earlier progress and a shuffled deck", () => {
  const data = fixture();
  const ids = ["start", "aussprache", "reparatur", "vorstellen"].map(name => "fr-note-" + name);
  data.notes = data.notes.filter(item => item.topicId !== "fr-topic");
  data.notes.push(...ids.map(id => note(id, "fr-topic", id, "## Zwölf hilfreiche Bausteine\n\n" + text(650))));
  data.paths.push({ id: "fr-path", title: "Französisch", description: "", steps: ids.map(noteId => ({ id: noteId + "-step", noteId, objective: "Eine Aufgabe." })) });
  data.cards = data.cards.filter(card => card.noteId !== "fr-eins");
  for (const [id, satz, index] of [["a", "Je ne sais pas.", 2], ["b", "Je ne comprends pas.", 2], ["c", "J’habite à Paris.", 3], ["d", "Je m’appelle Lou.", 3], ["e", "Bonjour !", 3], ["f", "Vous habitez où ?", 3]]) {
    data.cards.push(word(id, ids[index], "fr", { answer: formatVocabulary({ sprache: "fr", satz }) }));
  }
  const course = w => languageCourse(w, areaOf(w, "fr"), now);
  const { references, round } = course(data);
  assert.deepEqual(references.map(unit => unit.noteId), ids.slice(0, 2));
  assert.deepEqual(round.plan.cardIds, ["e", "d"]);
  assert.deepEqual(round.lesson.map(step => step.kind), ["repeat", "repeat", "respond", "build"]);
  assert.equal(round.lesson[2].answer.text, "Je m’appelle Lou.");
  assert.deepEqual(round.sections, []);
  data.completedStepIds = ids.slice(0, 2).map(id => id + "-step");
  const started = workspaceSchema.parse(startLanguageRound(data, "fr", "intro", now));
  assert.deepEqual(course(started).latest.lesson, round.lesson);
  const rated = rateAll(markLanguageReading(started, "intro", new Date(now)), now + 1000);
  assert.deepEqual(course(rated).round.plan.cardIds, ["f", "c"]);
  const dialogue = course(rated).round.lesson.at(-1);
  assert.equal(dialogue.kind, "dialog");
  assert.deepEqual(dialogue.lines.map(line => [line.who, line.text]), [["Gegenüber", "Vous habitez où ?"], ["Du", "J’habite à Paris."]]);
  assert.deepEqual(rated.completedStepIds, data.completedStepIds);
  assert.equal(rated.noteReads?.length ?? 0, 0);
});

test("only untouched oversized rounds are replanned, a partial queue survives and the long list stays unread", () => {
  const data = startLanguageRound(fixture({ completedStepIds: ["s-start"] }), "id", "old", now);
  Object.assign(current(data), { sections: ["Hören", "Sprechen"], cardIds: ["e0", "e1", "e2", "e3"], newCards: 4 });
  data.flashcardSession.queue = data.cards.slice(0, 4).map(({ id, reviews, dueAt }) => ({ id, reviews, dueAt }));
  assert.equal(courseOf(data).latest, null);
  assert.deepEqual(current(startLanguageRound(data, "id", "new", now)).cardIds, ["e0", "e1"]);
  data.flashcardSession.index = 1;
  data.cards[0] = reviewCard(data.cards[0], true, new Date(now));
  assert.throws(() => startLanguageRound(data, "id", "new", now), /offene Runde/);
  const { lesson, sections } = courseOf(data).latest;
  assert.deepEqual(sections, []);
  assert.deepEqual(lesson.map(step => step.kind === "listen" ? "respond" : step.kind), Array(2).fill(["repeat", "repeat", "respond", "build"]).flat());
  const read = markLanguageReading(data, "old", new Date(now));
  assert.equal(read.noteReads?.length ?? 0, 0);
  assert.equal(courseOf(read).latest.next, "cards");
  assert.equal(read.flashcardSession.index, 1);
  assert.equal(current(read).completedAt, null);
});
