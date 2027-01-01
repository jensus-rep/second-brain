import assert from "node:assert/strict";
import test from "node:test";
import { finishLesson } from "../lib/brain/area-course.ts";
import { answerDailyQuestion, dailyPackageStatus, dailyTopicId, markDailyReading, proposeDailyPackage, settleDailyPackage, startDailyPackage } from "../lib/brain/daily-package.ts";
import { dailyRound } from "../lib/brain/daily-round.ts";
import { answerFocusQuestion, chooseFocusTopic, findPackage, focusPath, markFocusReading, openFocusPackage, packageAfter, setFocusDaily, skipFocusStage, startFocusCards } from "../lib/brain/focus-path.ts";
import { emptyWorkspace, FOCUS_DECK, reviewCard, workspaceSchema } from "../lib/brain/model.ts";
import { withoutLessons } from "../lib/brain/note-lessons.ts";
import { activeDates } from "../lib/brain/progress.ts";
import { settleAllRounds } from "../lib/brain/settle.ts";

const now = Date.parse("2027-01-01T09:00:00.000Z"), past = "2026-12-01T09:00:00.000Z", at = (offset = 0) => new Date(now + offset);
const words = count => Array(count).fill("wort").join(" ");
const lesson = id => "```lektion\n" + JSON.stringify({ id, titel: `Lektion ${id}`, ziel: "Ziel", schritte: [
  { art: "wissen", titel: "Kurz", text: "Text" }, { art: "frage", frage: `Frage ${id}?`, richtig: "Ja", falsch: [{ text: "Nein" }], warum: "Darum" }, { art: "frage", frage: `Und ${id}?`, richtig: "Ja", falsch: [{ text: "Nein" }], warum: "Darum" }] }) + "\n```";
const note = (id, topicId, content) => ({ id, title: `Eintrag ${id}`, summary: "", content, topicId, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: past, updatedAt: past });
const card = (id, noteId, reviews = 0) => ({ id, noteId, question: `Frage ${id}`, answer: "Antwort", reviews, intervalDays: reviews ? 3 : 0, dueAt: past });
const question = (id, noteIds) => ({ id, subject: "Fach", concept: "Bereich", noteIds, difficulty: 1, prompt: `Aufgabe ${id}`, options: [{ id: "yes", text: "Ja", feedback: "" }, { id: "no", text: "Nein", feedback: "" }], correctOptionIds: ["yes"], explanation: "Weil.", source: "" });
const topic = (id, parentId = null) => ({ id, title: id.toUpperCase(), description: "", color: "blue", parentId });
const section = (title, count) => `## ${title}\n\n${words(count)}`;
const fixture = (extra = {}) => workspaceSchema.parse({
  ...structuredClone(emptyWorkspace), topics: [topic("code"), topic("web", "code"), topic("forschung")], dailyFocus: ["forschung", "code"],
  notes: [note("klein", "code", [section("Eins", 80), lesson("l1"), section("Zwei", 80)].join("\n\n")), note("gross", "code", [section("A", 700), section("B", 700), section("C", 700), section("D", 700), lesson("l2"), lesson("l3")].join("\n\n")),
    note("netz", "web", section("Web", 100)), note("quelle", "code", section("Quellen", 90)), note("studie", "forschung", section("Studie", 100))],
  paths: [{ id: "stufe", title: "CODE 1 · Anfang", description: "", steps: [{ id: "s1", noteId: "klein", objective: "Ziel" }, { id: "s2", noteId: "gross", objective: "Ziel" }] }],
  cards: [card("k1", "klein"), card("k2", "klein", 2), ...Array.from({ length: 40 }, (_, index) => card(`g${index}`, "gross")), card("f1", "studie", 2)],
  quizQuestions: [question("q1", ["netz"]), question("q2", ["netz"])], ...extra,
});
const pack = (data, id) => findPackage(focusPath(data), id);

test("the path covers the whole Gebiet in its order and splits long entries", () => {
  const path = focusPath(fixture());
  assert.equal(path.topicId, "code", "the Gebiet of the focus with lessons comes first");
  assert.deepEqual(path.stages.map(stage => [stage.title, stage.packages.map(item => `${item.note.id} ${item.part}/${item.parts}`)]), [
    ["1 · Anfang", ["klein 1/1", "gross 1/2", "gross 2/2", "klein 1/1"]], ["web", ["netz 1/1"]]].map(([title, list]) => [title === "web" ? "WEB" : title, list]));
  const [first, , second] = path.packages;
  assert.deepEqual(first.steps.map(step => `${step.id} ${step.done}/${step.total}`), ["read 0/2", "lesson 0/1", "cards 1/2"], "what was learned before already counts");
  assert.equal(path.packages.filter(item => item.note.id === "gross").reduce((sum, item) => sum + item.cardIds.length, 0), 40, "no card gets lost between the parts");
  assert.ok(second.sections.every(item => ["C", "D"].includes(item.key)));
  assert.equal(path.packages.some(item => item.note.id === "quelle"), false, "lists of sources are no package");
  assert.equal(new Set(path.packages.map(item => item.id)).size, path.packages.length);
});

test("a package runs through reading, lesson and cards, counts the day once and hands over to the next", () => {
  let data = openFocusPackage(fixture(), "fokus-klein", at());
  assert.equal(openFocusPackage(data, "fokus-klein", at(5)), data, "opening it again changes nothing");
  data = markFocusReading(data, "klein", pack(data, "fokus-klein").sections.map(item => item.key), at(1000));
  assert.equal(pack(data, "fokus-klein").next, "lesson");
  data = settleAllRounds(finishLesson(data, "l1", 0, 2, at(2000)), at(2000));
  assert.equal(pack(data, "fokus-klein").next, "cards");
  data = startFocusCards(data, "fokus-klein", at(3000));
  assert.equal(data.flashcardSession.collectionId, FOCUS_DECK);
  assert.deepEqual(data.flashcardSession.queue.map(entry => entry.id), ["k1"], "cards learned before are not asked again");
  assert.equal(startFocusCards(data, "fokus-klein", at(3500)), data);
  assert.equal(data.focusPath.current.finishedAt, null);
  data = settleAllRounds({ ...data, flashcardSession: null, cards: data.cards.map(item => item.id === "k1" ? reviewCard(item, false, at(4000)) : item) }, at(4000));
  assert.ok(data.focusPath.current.finishedAt);
  assert.equal(settleAllRounds(data, at(5000)), data, "the day counts once");
  assert.equal(data.dailyPackageDays.at(-1).focus, 1);
  assert.ok(activeDates(data).has("2027-01-01"), "a package keeps the series");
  const path = focusPath(data);
  assert.deepEqual([path.done, path.next.id, packageAfter(path, "fokus-klein").id], [1, "fokus-gross", "fokus-gross"]);
  assert.doesNotThrow(() => workspaceSchema.parse(data));
});

test("questions of an entry belong to its package", () => {
  let data = markFocusReading(openFocusPackage(fixture(), "fokus-netz", at()), "netz", ["Web"], at(1000));
  for (const [index, id] of ["q1", "q2"].entries()) data = answerFocusQuestion(data, "fokus-netz", "lauf", { questionId: id, selectedOptionIds: ["yes"], answeredAt: at(2000 + index).toISOString(), reflection: "" });
  assert.equal(pack(data, "fokus-netz").finished, true);
  assert.ok(data.focusPath.current.finishedAt);
  assert.doesNotThrow(() => workspaceSchema.parse(data));
});

test("a stage can be left out and another Gebiet chosen", () => {
  const data = skipFocusStage(fixture(), "stufe", true), path = focusPath(data);
  assert.deepEqual(path.packages.map(item => item.id), ["fokus-netz"]);
  assert.equal(path.stages.length, 2, "it stays visible to be taken back in");
  assert.equal(focusPath(skipFocusStage(data, "stufe", false)).packages.length, 5);
  assert.equal(focusPath(chooseFocusTopic(data, "forschung")).packages[0].note.id, "studie");
  assert.throws(() => chooseFocusTopic(data, "weg"));
});

test("the daily package takes the path along and learns elsewhere itself", () => {
  const plain = fixture(), data = setFocusDaily(plain, true, "2027-01-01"), path = focusPath(data);
  assert.equal(dailyTopicId(plain, now), "forschung");
  assert.equal(dailyRound(plain, now, undefined, focusPath(plain)).steps.some(step => step.id === "focus"), false, "only when wanted");
  const before = dailyRound(data, now, undefined, path);
  assert.deepEqual(before.steps.map(step => step.id), ["cards", "focus", "read", "thinking"]);
  let open = startDailyPackage(data, "p1", false, now, path.next.id);
  assert.equal(open.dailyPackage.focusId, "fokus-klein");
  open = markDailyReading(open, "p1", at(1000));
  // The Gebiet of the path is left out of the turn, also for the next day.
  assert.equal(dailyTopicId({ ...open, dailyPackage: { ...open.dailyPackage, completedAt: at(2000).toISOString() } }, now + 86_400_000), "forschung");
  const without = setFocusDaily(open, false, "2027-01-01");
  assert.equal(without.dailyPackage.focusId, null);
  assert.equal(dailyRound(without, now, undefined, focusPath(without)).steps.some(step => step.id === "focus"), false);
  assert.equal(setFocusDaily(without, true, "2027-01-01").dailyPackage.focusId, "fokus-klein", "an open package changes with the switch");
  assert.equal(startDailyPackage(data, "kurz", true, now, path.next.id).dailyPackage.focusId, null, "three cards stay three cards");
  assert.doesNotThrow(() => workspaceSchema.parse(open));
});

test("without questions a lesson takes their place in the daily package", () => {
  const data = fixture({ dailyTopic: { topicId: "code", updatedAt: at().toISOString() } }), proposal = proposeDailyPackage(data, false, now);
  assert.deepEqual([proposal.reading.noteId, proposal.reading.sections, proposal.lessonId, proposal.questionIds], ["klein", ["Eins", "Zwei"], "l1", []]);
  let open = startDailyPackage(data, "p1", false, now);
  open = markDailyReading({ ...open, flashcardSession: null }, "p1", at(1000));
  assert.equal(dailyPackageStatus(open, now + 1000).stage, "lesson");
  assert.equal(settleDailyPackage(open, at(1500)).dailyPackage.completedAt, null);
  open = settleAllRounds(finishLesson(open, "l1", 0, 2, at(2000)), at(2000));
  assert.ok(open.dailyPackage.completedAt);
  assert.equal(proposeDailyPackage({ ...data, notes: data.notes.map(item => item.id === "klein" ? { ...item, content: section("Eins", 80) } : item) }, false, now).lessonId, "l2", "otherwise the next lesson of the Gebiet");
  assert.throws(() => answerDailyQuestion(open, "p1", "x", { questionId: "q1", selectedOptionIds: ["yes"], answeredAt: at().toISOString(), reflection: "" }));
});

test("one entry does not fill a package while others have due cards", () => {
  const data = fixture({ dailyTopic: { topicId: "code", updatedAt: at().toISOString() }, cards: [...Array.from({ length: 9 }, (_, index) => card(`a${index}`, "klein", 2)), ...Array.from({ length: 9 }, (_, index) => card(`b${index}`, "gross", 2)), ...Array.from({ length: 9 }, (_, index) => card(`f${index}`, "studie", 2))] });
  const counts = Map.groupBy(proposeDailyPackage(data, false, now).cardIds, id => id[0]);
  assert.deepEqual([counts.get("a").length, counts.get("b").length, counts.get("f").length], [3, 2, 3]);
});

test("running text leaves the cards of lessons out and keeps everything else", () => {
  assert.equal(withoutLessons(`Vorher\n\n${lesson("x")}\n\n\`\`\`python\ncode\n\`\`\`\nNachher`), "Vorher\n\n\n\`\`\`python\ncode\n\`\`\`\nNachher");
});
