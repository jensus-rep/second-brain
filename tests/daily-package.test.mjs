import test from "node:test";
import assert from "node:assert/strict";
import { DAILY_PACKAGE_DECK, emptyWorkspace, reviewCard, workspaceSchema } from "../lib/brain/model.ts";
import { recordCardReview } from "../lib/brain/learning-tutor.ts";
import { recommendLearning, resumableFlashcardSession } from "../lib/brain/learning-resume.ts";
import { projectManagementLearning } from "../lib/brain/project-management-learning.ts";
import { questionNoteIds } from "../lib/brain/quiz-content.ts";
import { DAILY_NEW_CARDS, DAILY_PACKAGE_CARDS, DAILY_REVIEW_CARDS, NEW_CARDS_PER_DAY, answerDailyQuestion, dailyFocus, dailyPackageStatus, dailyTopicId, dailyTopics, markDailyReading, proposeDailyPackage, setDailyFocus, setDailyTopic, settleDailyPackage, startDailyPackage } from "../lib/brain/daily-package.ts";
import { noteSections } from "../lib/brain/note-sections.ts";
import { roundQuestions, withRoomForRun } from "../lib/brain/rounds.ts";
import { formatVocabulary } from "../lib/brain/vocabulary.ts";

const now = Date.parse("2026-11-08T08:00:00.000Z");
const iso = new Date(now).toISOString();
const past = new Date(now - 86_400_000).toISOString();
const future = new Date(now + 5 * 86_400_000).toISOString();
const body = Array.from({ length: 90 }, (_, index) => `wort${index}`).join(" ");
const content = `## Erster Abschnitt\n\n${body}\n\n## Zweiter Abschnitt\n\n${body}\n\n## Quellen\n\n${body}`;

function note(id, topicId, extra = {}) {
  return { id, title: `Notiz ${id}`, summary: "", content, topicId, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: past, updatedAt: past, ...extra };
}
/** Sections too long to be read together. */
const long = { content: ["Erster", "Zweiter"].map(title => `## ${title} Abschnitt\n\n${Array(400).fill("wort").join(" ")}`).join("\n\n") };
function card(id, noteId, reviews = 3, dueAt = past, intervalDays = 3) {
  return { id, noteId, question: `Frage ${id}`, answer: "Antwort", reviews, intervalDays, dueAt };
}
function question(id, noteIds, subject = "Fach A") {
  return { id, subject, concept: `Bereich ${id}`, noteIds, difficulty: 1, prompt: `Aufgabe ${id}`, options: [{ id: "yes", text: "Ja", feedback: "" }, { id: "no", text: "Nein", feedback: "" }], correctOptionIds: ["yes"], explanation: "Weil.", source: "" };
}
function fixture(overrides = {}) {
  const topics = [{ id: "a", title: "A", description: "", color: "blue", parentId: null }, { id: "a1", title: "A1", description: "", color: "blue", parentId: "a" }, { id: "b", title: "B", description: "", color: "green", parentId: null }];
  const notes = [note("n1", "a1"), note("n2", "b")];
  const cards = [...Array.from({ length: 12 }, (_, index) => card(`a${index}`, "n1")), ...Array.from({ length: 12 }, (_, index) => card(`b${index}`, "n2")), ...Array.from({ length: 8 }, (_, index) => card(`new${index}`, "n1", 0, past, 0))];
  return { ...structuredClone(emptyWorkspace), topics, notes, cards, quizQuestions: [question("q1", ["n1"]), question("q2", ["n1"]), question("q3", ["n1"]), question("q4", ["n1"]), question("q5", ["n2"], "Fach B")], ...overrides };
}
function rateAll(data, time = now + 1_000) {
  let result = data;
  const session = data.flashcardSession;
  for (const [index, entry] of session.queue.entries()) {
    const date = new Date(time + index);
    result = recordCardReview(result, { cardId: entry.id, sessionId: session.id, collectionId: session.collectionId, known: true }, date);
    const advanced = index + 1 < session.queue.length ? { ...session, index: index + 1, updatedAt: date.toISOString() } : null;
    result = settleDailyPackage({ ...result, cards: result.cards.map(item => item.id === entry.id ? reviewCard(item, true, date) : item), flashcardSession: advanced }, date);
  }
  return result;
}
const answer = (questionId, time = now + 90_000, optionId = "yes") => ({ questionId, selectedOptionIds: [optionId], answeredAt: new Date(time).toISOString(), reflection: "" });
function finishQuiz(data, time = now + 90_000) {
  const { id, questionIds } = data.dailyPackage;
  return questionIds.reduce((result, questionId, index) => answerDailyQuestion(result, id, `run-${id}`, answer(questionId, time + index)), data);
}

test("sections split at level-two headings and leave out source lists", () => {
  const sections = noteSections({ content });
  assert.deepEqual(sections.map(section => section.key), ["Erster Abschnitt", "Zweiter Abschnitt"]);
  const fenced = noteSections({ content: "```\n## kein Abschnitt\n```\n\n" + content });
  assert.equal(fenced.some(section => section.key === "kein Abschnitt"), false);
  const long = noteSections({ content: Array.from({ length: 20 }, () => Array(100).fill("wort").join(" ")).join("\n\n") });
  assert.ok(long.length > 1 && long.every(section => section.words <= 750));
  assert.equal(new Set(long.map(section => section.key)).size, long.length);
});

test("a package caps cards, mixes fields and limits new cards", () => {
  const proposal = proposeDailyPackage(fixture(), false, now);
  assert.equal(proposal.cardIds.length, DAILY_PACKAGE_CARDS);
  assert.equal(proposal.newCards, DAILY_NEW_CARDS);
  const review = proposal.cardIds.slice(0, DAILY_REVIEW_CARDS);
  assert.ok(Math.abs(review.filter(id => id.startsWith("a")).length - review.filter(id => id.startsWith("b")).length) <= 1);
  assert.equal(proposal.questionIds.length, 3);
  assert.ok(proposal.minutes >= 6 && proposal.minutes <= 12, `about ten minutes, got ${proposal.minutes}`);
});

test("cards that are not due stay out, unsure cards come first", () => {
  const data = fixture({ cards: [card("later", "n1", 3, future), card("unsure", "n1", 3, future, 0), card("due", "n1")] });
  const ids = proposeDailyPackage(data, false, now).cardIds;
  assert.deepEqual(ids, ["unsure", "due"]);
});

test("a mixed package gives the exam collection half of the review slots while its date is ahead", () => {
  const collection = { id: "exam", title: "Prüfung", description: "", noteIds: ["n2"], questionIds: [], cardIds: [], pathIds: [] };
  const data = fixture({ cards: [...Array.from({ length: 20 }, (_, index) => card(`a${index}`, "n1")), ...Array.from({ length: 20 }, (_, index) => card(`b${index}`, "n2"))], topics: [{ id: "a", title: "A", description: "", color: "blue", parentId: null }, { id: "c", title: "C", description: "", color: "blue", parentId: null }, { id: "d", title: "D", description: "", color: "blue", parentId: null }, { id: "b", title: "B", description: "", color: "green", parentId: null }],
    notes: [note("n1", "a"), note("n2", "b")], learningCollections: [collection], learningFocus: { collectionId: "exam", subject: null, updatedAt: iso }, dailyTopic: { topicId: null, updatedAt: iso },
    tutorPlan: { goal: "Bestehen", targetDate: "2026-12-01", weeklyDays: 5, updatedAt: iso } });
  assert.ok(proposeDailyPackage(data, false, now).cardIds.slice(0, DAILY_REVIEW_CARDS).filter(id => id.startsWith("b")).length > DAILY_REVIEW_CARDS / 2, "more than an even share");
});

test("a full package runs through cards, reading and questions and counts the day", () => {
  let data = startDailyPackage(fixture(), "pack-1", false, now);
  assert.deepEqual(workspaceSchema.parse(data).dailyPackage, data.dailyPackage);
  assert.equal(dailyPackageStatus(data, now).stage, "cards");
  assert.equal(data.flashcardSession.collectionId, DAILY_PACKAGE_DECK);
  data = rateAll(data);
  assert.equal(dailyPackageStatus(data, now + 2_000).stage, "read");
  assert.equal(dailyPackageStatus(data, now + 2_000).section.key, "Erster Abschnitt");
  data = markDailyReading(data, "pack-1", new Date(now + 60_000));
  assert.equal(data.noteReads.length, 2, "short sections are read together");
  const status = dailyPackageStatus(data, now + 61_000);
  assert.equal(status.stage, "quiz");
  data = finishQuiz(data);
  const done = dailyPackageStatus(data, now + 100_000);
  assert.equal(done.stage, "done");
  assert.equal(done.completedToday, 1);
  assert.ok(data.dailyPackage.completedAt);
  assert.doesNotThrow(() => workspaceSchema.parse(data));
});

test("further packages stay within the daily limit for new cards and move to the next section", () => {
  let data = startDailyPackage(fixture({ notes: [note("n1", "a1", long), note("n2", "b", long)] }), "pack-1", false, now);
  data = finishQuiz(markDailyReading(rateAll(data), "pack-1", new Date(now + 60_000)));
  const first = data.dailyPackage.reading;
  data = startDailyPackage(data, "pack-2", false, now + 120_000);
  assert.equal(data.dailyPackage.number, 2);
  assert.notDeepEqual(data.dailyPackage.reading, first);
  assert.equal(data.dailyPackage.reading.noteId, first.noteId, "the next package of the day stays in the field and finishes the note");
  let days = data.dailyPackageDays.find(day => day.date === "2026-11-08");
  data = finishQuiz(markDailyReading(rateAll(data, now + 130_000), "pack-2", new Date(now + 180_000)), now + 190_000);
  for (let number = 3; number < 8; number++) {
    data = startDailyPackage(data, `pack-${number}`, false, now + number * 200_000);
    if (data.dailyPackage.cardIds.length) data = rateAll(data, now + number * 201_000);
    if (data.dailyPackage.reading) data = markDailyReading(data, `pack-${number}`, new Date(now + number * 202_000));
    if (data.dailyPackage.questionIds.length) data = finishQuiz(data, now + number * 203_000);
    days = data.dailyPackageDays.find(day => day.date === "2026-11-08");
    assert.ok(days.newCards <= NEW_CARDS_PER_DAY);
  }
  assert.equal(days.completed, 7);
});

test("an open package cannot be replaced today and is replaced tomorrow", () => {
  const data = startDailyPackage(fixture(), "pack-1", false, now);
  assert.throws(() => startDailyPackage(data, "pack-2", false, now + 1_000), /offenes Paket/);
  const tomorrow = startDailyPackage(data, "pack-2", false, now + 86_400_000);
  assert.equal(tomorrow.dailyPackage.id, "pack-2");
  assert.equal(tomorrow.flashcardSession.id, "pack-2");
});

test("the short version is three cards and finishes the day", () => {
  let data = startDailyPackage(fixture(), "short-1", true, now);
  assert.equal(data.dailyPackage.cardIds.length, 3);
  assert.equal(data.dailyPackage.reading, null);
  data = rateAll(data);
  assert.equal(dailyPackageStatus(data, now + 5_000).stage, "done");
  assert.equal(dailyPackageStatus(data, now + 5_000).completedToday, 1);
});

test("a package round leaves the Tutor, the focus and saved decks alone", () => {
  const paused = { id: "open-all", collectionId: null, mode: "all", queue: [{ id: "a0", reviews: 3, dueAt: past }], index: 0, startedAt: iso, updatedAt: iso };
  const focus = { collectionId: null, subject: "Fach A", updatedAt: iso };
  const before = fixture({ flashcardSession: paused, learningFocus: focus });
  const data = startDailyPackage(before, "pack-1", false, now);
  assert.equal(data.pausedFlashcardSessions[0].id, "open-all");
  assert.deepEqual(data.learningFocus, focus);
  assert.equal(resumableFlashcardSession(data), null);
  assert.notEqual(recommendLearning(data, now).primaryAction?.kind, "resume-cards");
});

test("questions belong to the reading: its entry, then its folder, otherwise none", () => {
  const topic = (id, parentId) => ({ id, title: id, description: "", color: "blue", parentId });
  const topics = [topic("sprachen", null), topic("indonesisch", "sprachen"), topic("alltag", "indonesisch"), topic("franzoesisch", "sprachen")];
  const notes = [note("a-lesen", "alltag"), note("b-ordner", "alltag"), note("c-kurs", "indonesisch"), note("d-frz", "franzoesisch"), note("e-frei", "sprachen")];
  // The curriculum starts with "a-lesen"; the other entries only offer questions.
  const propose = (quizQuestions, extra = {}) => proposeDailyPackage(fixture({ topics, notes, cards: [], quizQuestions, ...extra }), false, now);
  const own = question("q-own", ["a-lesen"]), folder = question("q-folder", ["b-ordner"]), course = question("q-course", ["c-kurs"]), french = question("q-french", ["d-frz"], "Französisch");
  assert.equal(propose([own]).reading.noteId, "a-lesen");
  assert.deepEqual(propose([french, course, folder, own]).questionIds, ["q-own"]);
  assert.deepEqual(propose([french, course, folder]).questionIds, ["q-folder"], "the nearest folder wins");
  assert.deepEqual(propose([french, course]).questionIds, ["q-course"], "then the folder above");
  assert.deepEqual([propose([french]).subject, propose([french]).questionIds], [null, []], "never from a sibling field");
  assert.deepEqual(propose([question("q-loose", undefined)]).questionIds, [], "a question without a link fits no reading");
  assert.deepEqual(propose([folder], { notes: notes.map(item => item.id === "b-ordner" ? { ...item, archived: true } : item) }).questionIds, [], "archived entries offer none");
  const open = fixture({ topics, notes: [note("e-frei", "sprachen"), note("d-frz", "franzoesisch")], cards: [], quizQuestions: [french], noteReads: [{ noteId: "e-frei", section: "Erster Abschnitt", readAt: past }] });
  assert.equal(proposeDailyPackage({ ...open, dailyPackage: undefined }, false, now).reading.noteId, "e-frei");
  assert.deepEqual(proposeDailyPackage(open, false, now).questionIds, [], "an entry directly in a Gebiet has no folder");
});

test("questions on entries read or answered before come first in a folder", () => {
  const notes = [note("n1", "a1", { title: "Alpha" }), note("n8", "a1", { title: "Beta" }), note("n9", "a1", { title: "Gamma" })];
  const quizQuestions = [question("q1", ["n8"]), question("q2", ["n8"]), question("q3", ["n9"]), question("q4", ["n9"])];
  const read = (noteId, section) => ({ noteId, section, readAt: past });
  const data = fixture({ notes, cards: [], quizQuestions, noteReads: [read("n1", "Erster Abschnitt"), read("n9", "Erster Abschnitt"), read("n9", "Zweiter Abschnitt")] });
  assert.equal(proposeDailyPackage(data, false, now).reading.noteId, "n1");
  assert.deepEqual(proposeDailyPackage(data, false, now).questionIds, ["q3", "q4", "q1"]);
});

test("the audited link of a question survives a new wording", () => {
  const [id, { noteIds: [noteId] }] = Object.entries(projectManagementLearning.questions)[0];
  const reworded = question(id, undefined, projectManagementLearning.subject);
  assert.deepEqual(questionNoteIds(reworded), projectManagementLearning.questions[id].noteIds);
  assert.deepEqual(questionNoteIds({ ...reworded, noteIds: ["n1"] }), ["n1"], "an own link wins");
  assert.deepEqual(questionNoteIds({ ...reworded, subject: "Anderes Fach" }), []);
  const data = fixture({ notes: [note(noteId, "a1")], cards: [], quizQuestions: [reworded] });
  assert.deepEqual(proposeDailyPackage(data, false, now).questionIds, [id]);
});

test("without any entry to read the weakest questions remain", () => {
  assert.deepEqual(proposeDailyPackage(fixture({ notes: [], cards: [], quizQuestions: [question("q5", undefined, "Fach B")] }), false, now).questionIds, ["q5"]);
});

test("the shared round limit only ever gives up older daily rounds", () => {
  const run = (id, extra = {}) => ({ id, subject: "Fach A", mode: "practice", startedAt: iso, deadlineAt: null, finishedAt: iso, questions: [question(`q-${id}`, ["n1"])], answers: [], ...extra });
  const full = Array.from({ length: 199 }, (_, index) => run(`r${index}`));
  const daily = run("oldest-daily", { mode: "exam", dailyPackageId: "x" });
  assert.deepEqual(withRoomForRun({ ...fixture(), quizRuns: [...full, daily] }).quizRuns.map(item => item.id), full.map(item => item.id));
  const noDaily = { ...fixture(), quizRuns: [...full, run("r200")] };
  assert.equal(withRoomForRun(noDaily).quizRuns.length, 200);
  assert.deepEqual(proposeDailyPackage(noDaily, false, now).questionIds, []);
});

test("the first answer opens the round of questions, the last one closes it and the package", () => {
  let data = markDailyReading(rateAll(startDailyPackage(fixture(), "pack-1", false, now)), "pack-1", new Date(now + 60_000));
  const ids = data.dailyPackage.questionIds;
  assert.equal(roundQuestions(data, data.dailyPackage).run, null, "nothing is stored before the first answer");
  data = answerDailyQuestion(data, "pack-1", "run-1", answer(ids[0], now + 70_000, "no"));
  assert.deepEqual([data.quizRuns.length, data.quizRuns[0].mode, data.quizRuns[0].dailyPackageId, data.quizRuns[0].finishedAt], [1, "practice", "pack-1", null]);
  assert.deepEqual(data.quizRuns[0].questions.map(item => item.id), ids);
  assert.doesNotThrow(() => workspaceSchema.parse(data));
  assert.equal(answerDailyQuestion(data, "pack-1", "run-2", answer(ids[0], now + 71_000)), data, "the first answer to a question counts");
  data = answerDailyQuestion(data, "pack-1", "run-2", answer(ids[1], now + 72_000));
  data = answerDailyQuestion(data, "pack-1", "run-2", answer(ids[2], now + 73_000));
  assert.deepEqual(data.quizRuns.map(run => [run.id, run.answers.length, !!run.finishedAt]), [["run-1", 3, true]]);
  assert.ok(data.dailyPackage.completedAt);
  assert.equal(answerDailyQuestion(data, "pack-1", "run-1", answer(ids[2], now + 74_000)), data);
  assert.throws(() => answerDailyQuestion(data, "pack-2", "run-1", answer(ids[0])), /Runde hat sich geändert/);
});

test("an open test from elsewhere holds back the questions, an older exam round of the day continues", () => {
  const started = startDailyPackage(fixture(), "pack-1", false, now), ids = started.dailyPackage.questionIds;
  const open = { id: "other", subject: "Fach A", mode: "practice", startedAt: iso, deadlineAt: null, finishedAt: null, questions: [question("q1", ["n1"])], answers: [] };
  const blocked = { ...started, quizRuns: [open] };
  assert.deepEqual(dailyPackageStatus(blocked, now).openTest, { kind: "resume-quiz", collectionId: null, runId: "other" });
  assert.throws(() => answerDailyQuestion(blocked, "pack-1", "run-1", answer(ids[0])), /laufende Testrunde/);
  const own = { ...started, quizRuns: [{ ...open, id: "own", mode: "exam", dailyPackageId: "pack-1", questions: ids.map(id => started.quizQuestions.find(item => item.id === id)) }] };
  assert.equal(dailyPackageStatus(own, now).openTest, null);
  assert.deepEqual(finishQuiz(own).quizRuns.map(run => [run.id, run.mode, !!run.finishedAt]), [["own", "exam", true]]);
});

test("steps shown ahead of their save change nothing once the saved state holds them", () => {
  const before = fixture(), topicAt = new Date(now - 1_000);
  const chosen = setDailyTopic(before, "a", topicAt);
  assert.equal(setDailyTopic(chosen, "a", topicAt), chosen);
  const started = startDailyPackage(chosen, "pack-1", false, now);
  assert.equal(startDailyPackage(started, "pack-1", false, now), started);
  assert.equal(setDailyTopic(started, "a", topicAt), started, "choosing the topic does not reopen the package started after it");
});

test("a mixed day stays in one field and rotates the next day", () => {
  let data = startDailyPackage(fixture({ notes: [note("n1", "a1", long), note("n2", "b", long)] }), "pack-1", false, now);
  data = finishQuiz(markDailyReading(rateAll(data), "pack-1", new Date(now + 60_000)));
  assert.equal(data.dailyPackage.reading.noteId, "n1");
  assert.equal(dailyPackageStatus(data, now + 120_000).proposal.reading.noteId, "n1");
  assert.equal(dailyPackageStatus(data, now + 86_400_000).proposal.reading.noteId, "n2");
});

test("readings follow the script order and new cards follow the reading", () => {
  const notes = [note("n1", "a1", { title: "Alpha" }), note("n3", "a1", { title: "Omega" }), note("n4", "a", { title: "Mitte" }), note("n2", "b")];
  const script = { id: "s1", title: "Skript", summary: "", introduction: "", topicId: "a", tags: [], status: "ready", readingPosition: null, createdAt: past, updatedAt: past,
    chapters: [{ id: "c1", title: "Eins", content: "", sources: [{ noteId: "n3", fingerprint: "00000000" }] }, { id: "c2", title: "Zwei", content: "", sources: [{ noteId: "n4", fingerprint: "00000000" }] }] };
  const fresh = [card("x-n2", "n2", 0, past, 0), card("x-n1", "n1", 0, past, 0), card("x-n4", "n4", 0, past, 0), card("y-n3", "n3", 0, past, 0)];
  const data = fixture({ notes, scripts: [script], cards: fresh, quizQuestions: [question("q1", ["n3"]), question("q2", ["n1"])] });
  const proposal = proposeDailyPackage(data, false, now);
  assert.equal(proposal.reading.noteId, "n3", "script chapter order wins over the title");
  assert.deepEqual(proposal.cardIds, ["y-n3", "x-n4", "x-n1", "x-n2"], "read note, then its field in curriculum order, then the rest");
  assert.deepEqual(proposal.questionIds, ["q1"]);
});

const languages = [card("due-1", "n2"), card("due-2", "n2"), card("new-1", "n2", 0, past, 0), card("new-2", "n2", 0, past, 0), card("new-3", "n2", 0, past, 0), card("new-4", "n2", 0, past, 0)];
const inB = { topicId: "b", updatedAt: iso };

test("the topic is the one chosen for today, otherwise the one of the learning focus", () => {
  const collection = { id: "exam", title: "Prüfung", description: "", noteIds: ["n1"], questionIds: [], cardIds: [], pathIds: [] };
  const focused = fixture({ learningCollections: [collection], learningFocus: { collectionId: "exam", subject: null, updatedAt: iso } });
  assert.equal(dailyTopicId(fixture(), now), null, "without a focus everything is mixed");
  assert.equal(dailyTopicId(focused, now), "a", "the Gebiet above the folder of its entries");
  assert.equal(dailyTopicId({ ...focused, dailyTopic: inB }, now), "b");
  assert.equal(dailyTopicId({ ...focused, dailyTopic: inB }, now + 86_400_000), "a", "the choice ends with the day");
  assert.equal(dailyTopicId({ ...focused, dailyTopic: { topicId: null, updatedAt: iso } }, now), null, "mixed is a choice, too");
  assert.equal(dailyTopicId({ ...focused, dailyTopic: { topicId: "gone", updatedAt: iso } }, now), "a", "a deleted Gebiet falls back");
  const started = startDailyPackage(focused, "pack-1", false, now);
  assert.equal(dailyTopicId({ ...started, learningFocus: { collectionId: null, subject: null, updatedAt: iso } }, now), "a", "the first package keeps it when the focus moves on");
});

test("a package of one Gebiet takes its cards and its reading first and fills up with due cards", () => {
  const foreign = Array.from({ length: 9 }, (_, index) => card(`a${index}`, "n1"));
  const mine = proposeDailyPackage(fixture({ dailyTopic: inB, cards: [...foreign, ...languages, card("later", "n2", 3, future)] }), false, now);
  assert.deepEqual(mine.cardIds, ["due-1", "due-2", "new-1", "new-2", "new-3", "a0", "a1", "a2"]);
  assert.deepEqual([mine.newCards, mine.reading.noteId, mine.subject], [3, "n2", "Fach B"]);
  const untouched = proposeDailyPackage(fixture({ dailyTopic: inB, cards: [...foreign, ...Array.from({ length: 9 }, (_, index) => card(`new-${index}`, "n2", 0, past, 0))] }), false, now);
  assert.equal(untouched.newCards, DAILY_REVIEW_CARDS, "more new cards while nothing is due");
  assert.equal(untouched.cardIds.length, DAILY_PACKAGE_CARDS);
  assert.deepEqual(proposeDailyPackage(fixture({ dailyTopic: inB, cards: [...foreign, ...languages] }), true, now).cardIds, ["due-1", "due-2", "new-1"], "the short version starts with the Gebiet");
  assert.deepEqual(proposeDailyPackage(fixture({ dailyTopic: inB, cards: [card("x", "n1", 0, past, 0)] }), false, now).cardIds, [], "no new cards from elsewhere");
  const read = ["Erster Abschnitt", "Zweiter Abschnitt"].map(section => ({ noteId: "n2", section, readAt: past }));
  assert.equal(proposeDailyPackage(fixture({ dailyTopic: inB, noteReads: read }), false, now).reading.noteId, "n1", "a Gebiet read to the end hands over");
});

test("another topic replaces an open package without losing answers or new cards", () => {
  const paused = { id: "open-all", collectionId: null, mode: "all", queue: [{ id: "a0", reviews: 3, dueAt: past }], index: 0, startedAt: iso, updatedAt: iso };
  let data = startDailyPackage(fixture({ flashcardSession: paused }), "pack-1", false, now);
  const item = data.dailyPackage, run = { id: "run-1", subject: item.subject, mode: "practice", dailyPackageId: item.id, startedAt: iso, deadlineAt: null, finishedAt: null,
    questions: item.questionIds.map(id => data.quizQuestions.find(entry => entry.id === id)), answers: [{ questionId: item.questionIds[0], selectedOptionIds: ["yes"], answeredAt: iso, reflection: "" }] };
  assert.equal(data.dailyPackageDays[0].newCards, DAILY_NEW_CARDS);
  data = workspaceSchema.parse({ ...data, quizRuns: [run] });
  const changed = setDailyTopic(data, "b", new Date(now + 60_000));
  assert.doesNotThrow(() => workspaceSchema.parse(changed));
  assert.equal(changed.dailyPackage, undefined);
  assert.equal(changed.dailyPackageDays[0].newCards, 0, "unseen new cards count again");
  assert.equal(changed.flashcardSession, null);
  assert.deepEqual(changed.pausedFlashcardSessions.map(session => session.id), ["open-all"], "saved decks stay");
  assert.deepEqual([changed.quizRuns[0].questions.length, !!changed.quizRuns[0].finishedAt], [1, true]);
  assert.equal(setDailyTopic({ ...data, quizRuns: [{ ...run, answers: [] }] }, "b", new Date(now + 60_000)).quizRuns.length, 0);
  const next = dailyPackageStatus(changed, now + 61_000);
  assert.deepEqual([next.stage, next.topicId, next.proposal.reading.noteId], ["ready", "b", "n2"]);
  assert.throws(() => setDailyTopic(data, "gone"), /gibt es nicht mehr/);
});

test("a topic chosen after a finished day offers one more package", () => {
  const data = finishQuiz(markDailyReading(rateAll(startDailyPackage(fixture(), "pack-1", false, now)), "pack-1", new Date(now + 60_000)));
  assert.equal(dailyPackageStatus(data, now + 100_000).stage, "done");
  const changed = setDailyTopic(data, "b", new Date(now + 120_000));
  assert.equal(changed.dailyPackage.id, "pack-1", "the finished package stays");
  const status = dailyPackageStatus(changed, now + 121_000);
  assert.deepEqual([status.stage, status.package, status.proposal.reading.noteId], ["ready", null, "n2"]);
  assert.equal(startDailyPackage(changed, "pack-2", false, now + 130_000).dailyPackage.number, 2);
});

// Three Gebiete with two entries each: a and b are in focus, c is finished.
const three = [["a", "A"], ["b", "B"], ["c", "C"]].map(([id, title]) => ({ id, title, description: "", color: "blue", parentId: null }));
function focusFixture(overrides = {}) {
  const notes = ["a", "b", "c"].flatMap(id => [note(`${id}-1`, id), note(`${id}-2`, id)]);
  const cards = ["a", "b", "c"].flatMap(id => Array.from({ length: 6 }, (_, index) => card(`${id}-due-${index}`, `${id}-1`)));
  return fixture({ topics: three, notes, cards, quizQuestions: [], dailyFocus: ["a", "b"], ...overrides });
}
const finish = (data, time) => { const { id, reading } = data.dailyPackage; const rated = rateAll(data, time); return reading ? markDailyReading(rated, id, new Date(time + 60_000)) : rated; };

test("packages take turns in the Gebiete of the focus and leave the others alone", () => {
  const day = 86_400_000, gebiete = ids => [...new Set(ids.map(id => id[0]))].sort().join("");
  let data = startDailyPackage(focusFixture(), "pack-1", false, now);
  assert.equal(data.dailyPackage.topicId, "a");
  assert.equal(data.dailyPackage.reading.noteId, "a-1");
  assert.equal(gebiete(data.dailyPackage.cardIds), "ab", "due cards of the focus fill up, those of c never come");
  assert.equal(dailyTopicId(data, now + day), "a", "an unfinished package leaves the turn with its Gebiet");
  data = finish(data, now + 1_000);
  assert.ok(data.dailyPackage.completedAt);
  const status = dailyPackageStatus(data, now + 100_000);
  assert.deepEqual([status.topicId, status.nextTopicId, status.proposal.reading.noteId], ["a", "b", "b-1"], "the finished package keeps its name, the next one moves on");
  data = finish(startDailyPackage(data, "pack-2", false, now + day), now + day + 1_000);
  assert.equal(data.dailyPackage.topicId, "b");
  assert.equal(dailyTopicId(data, now + 2 * day), "a", "and back to the first");
});

test("one Gebiet chosen for today does not change the focus", () => {
  const day = 86_400_000, data = finish(startDailyPackage(setDailyTopic(focusFixture(), "c", new Date(now)), "pack-1", false, now), now + 1_000);
  assert.deepEqual([data.dailyPackage.topicId, data.dailyPackage.reading.noteId, data.dailyFocus], ["c", "c-1", ["a", "b"]]);
  assert.equal(dailyTopicId(data, now + 100_000), "c", "for the rest of the day");
  assert.equal(dailyTopicId(data, now + day), "a");
  const mixed = proposeDailyPackage(setDailyTopic(focusFixture(), null, new Date(now)), false, now);
  assert.deepEqual([...new Set(mixed.cardIds.map(id => id[0]))].sort(), ["a", "b"], "„Gemischt“ mixes the focus");
  const alone = proposeDailyPackage(setDailyTopic(focusFixture({ dailyFocus: ["a"] }), null, new Date(now)), false, now);
  assert.deepEqual([...new Set(alone.cardIds.map(id => id[0]))].sort(), ["a", "b", "c"], "one Gebiet alone is no mixture");
});

test("everything read in the focus is read again there instead of moving elsewhere", () => {
  const read = (noteId, readAt) => ["Erster Abschnitt", "Zweiter Abschnitt"].map(section => ({ noteId, section, readAt }));
  const older = new Date(now - 9 * 86_400_000).toISOString();
  const both = [...read("a-1", past), ...read("a-2", past), ...read("b-1", past), ...read("b-2", older)];
  assert.equal(proposeDailyPackage(focusFixture({ noteReads: read("a-1", past).concat(read("a-2", past)) }), false, now).reading.noteId, "b-1", "the other Gebiet of the focus first");
  assert.equal(proposeDailyPackage(focusFixture({ noteReads: both }), false, now).reading.noteId, "b-2", "then what was read longest ago");
});

test("the focus is chosen with one switch per Gebiet", () => {
  const data = focusFixture();
  assert.deepEqual(dailyTopics(data).map(item => [item.topic.id, item.focused]), [["a", true], ["b", true], ["c", false]]);
  const more = setDailyFocus(data, "c", true);
  assert.deepEqual(more.dailyFocus, ["a", "b", "c"]);
  assert.equal(setDailyFocus(more, "c", true), more, "switching on twice changes nothing");
  assert.deepEqual(setDailyFocus(more, "a", false).dailyFocus, ["b", "c"]);
  assert.throws(() => setDailyFocus(data, "gone", true), /gibt es nicht mehr/);
  const none = setDailyFocus(setDailyFocus(data, "a", false), "b", false);
  assert.deepEqual([none.dailyFocus, dailyTopicId(none, now)], [[], null], "without a focus everything is mixed");
  assert.deepEqual(dailyFocus({ ...data, dailyFocus: ["gone", "b", "b"] }), ["b"], "a deleted Gebiet drops out");
  assert.doesNotThrow(() => workspaceSchema.parse(more));
  // Taken out of the focus, an open package can still be finished.
  const open = startDailyPackage(data, "pack-1", false, now), without = setDailyFocus(open, "a", false);
  assert.deepEqual([dailyPackageStatus(without, now).stage, dailyPackageStatus(without, now).topicId], ["cards", "a"]);
  assert.equal(dailyTopicId(finish(without, now + 1_000), now + 100_000), "b");
});

test("languages stay out of the packages", () => {
  const topics = [...three, { id: "sprachen", title: "Sprachen", description: "", color: "green", parentId: null }, { id: "id-topic", title: "Indonesisch", description: "", color: "green", parentId: "sprachen" }];
  const word = (id, reviews, dueAt = past) => ({ ...card(id, "id-1", reviews, dueAt), answer: formatVocabulary({ sprache: "id", satz: `Kata ${id}` }) });
  const base = focusFixture(), notes = [...base.notes, note("id-1", "id-topic")];
  const data = { ...base, topics, notes, cards: [...base.cards, word("w-due", 2), word("w-new", 0)], quizQuestions: [question("q-id", ["id-1"], "Indonesisch"), question("q-a", ["a-1"])], dailyFocus: [], dailyTopic: { topicId: null, updatedAt: iso } };
  const mixed = proposeDailyPackage(data, false, now);
  assert.ok(!mixed.cardIds.some(id => id.startsWith("w-")) && !mixed.reading.noteId.startsWith("id-"));
  assert.deepEqual(dailyTopics(data).map(item => item.topic.id), ["a", "b", "c"]);
  assert.deepEqual(dailyFocus({ ...data, dailyFocus: ["sprachen", "a"] }), ["a"]);
  assert.equal(dailyTopicId({ ...data, dailyFocus: ["a"], dailyTopic: { topicId: "sprachen", updatedAt: iso } }, now), "a");
  assert.equal(proposeDailyPackage({ ...data, notes: notes.filter(item => item.id === "id-1"), cards: [word("w-due", 2)], quizQuestions: [question("q-id", ["id-1"], "Indonesisch")] }, false, now), null, "not even when nothing else is left");
  const collection = { id: "kurs", title: "Indonesisch", description: "", noteIds: ["id-1"], questionIds: [], cardIds: [], pathIds: [] };
  assert.deepEqual(dailyFocus({ ...data, dailyFocus: undefined, learningCollections: [collection], learningFocus: { collectionId: "kurs", subject: null, updatedAt: iso } }), []);
});

test("a package of an earlier version belongs to the Gebiet of its reading", () => {
  const started = startDailyPackage(focusFixture({ dailyFocus: ["b", "a"] }), "pack-1", false, now), { topicId, ...item } = started.dailyPackage;
  assert.equal(topicId, "b");
  const older = workspaceSchema.parse({ ...started, dailyPackage: item });
  assert.equal(dailyPackageStatus(older, now).topicId, "b");
  assert.equal(dailyTopicId({ ...older, dailyPackage: { ...item, completedAt: iso } }, now), "a");
});
