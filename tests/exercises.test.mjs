import assert from "node:assert/strict";
import test from "node:test";
import { areaCourses, finishLesson } from "../lib/brain/area-course.ts";
import { areaExercises, areaPractice } from "../lib/brain/area-practice.ts";
import { answered, checkSeveral, forward, lessonSchema, resultsOf, startPlay, stepKey } from "../lib/brain/course-lesson.ts";
import { answerDailyExercise, dailyPackageStatus, markDailyReading, openExercises, proposeDailyPackage, startDailyPackage } from "../lib/brain/daily-package.ts";
import { dailyRound, dailyRoundResult } from "../lib/brain/daily-round.ts";
import { choosePractice, exerciseRecords, findPractice, practiceItems, recordExercises } from "../lib/brain/exercises.ts";
import { answerFocusExercise, answerFocusQuestion, findPackage, focusPath, markFocusReading, openFocusPackage } from "../lib/brain/focus-path.ts";
import { emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";
import { activeDates } from "../lib/brain/progress.ts";
import { parseRoute, practiceRoute, practiceTopicId, routeHash } from "../lib/brain/routes.ts";

const now = Date.parse("2027-01-04T09:00:00.000Z"), past = "2026-12-01T09:00:00.000Z", DAY = 86_400_000, at = (offset = 0) => new Date(now + offset);
const ask = frage => ({ art: "frage", frage, richtig: "Ja", falsch: [{ text: "Nein" }], warum: "Darum" });
const several = { art: "mehrfach", frage: "Was stimmt?", richtig: ["A", "B"], falsch: [{ text: "C" }], warum: "Darum" };
const sort = { art: "sortieren", frage: "Wohin?", gruppen: ["Links", "Rechts"], dinge: [["a", 0], ["b", 1], ["c", 0], ["d", 1]], warum: "Darum" };
const block = data => "```lektion\n" + JSON.stringify(data) + "\n```";
const lesson = (id, steps = [ask(`${id} eins`), ask(`${id} zwei`)]) => ({ id, titel: `Lektion ${id}`, ziel: "Ziel", schritte: [{ art: "wissen", titel: "Kurz", text: "Text" }, ...steps] });
const set = (id, steps = [several, sort, ask(`${id} drei`), ask(`${id} vier`)]) => ({ id, titel: `Übung ${id}`, ziel: "Ziel", uebung: true, schritte: steps });
const topic = (id, parentId = null) => ({ id, title: id.toUpperCase(), description: "", color: "blue", parentId });
const note = (id, topicId, content) => ({ id, title: `Eintrag ${id}`, summary: "", content, topicId, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: past, updatedAt: past });
const card = (id, noteId) => ({ id, noteId, question: `Frage ${id}`, answer: "Antwort", reviews: 0, intervalDays: 0, dueAt: past });
const question = (id, noteId, right = ["yes"]) => ({ id, subject: "Fach", concept: "Bereich", noteIds: [noteId], difficulty: 1, prompt: `Aufgabe ${id}`, options: [{ id: "yes", text: "Ja", feedback: "" }, { id: "also", text: "Auch", feedback: "" }, { id: "no", text: "Nein", feedback: "Nein, weil." }], correctOptionIds: right, explanation: "Weil.", source: "" });
const text = "## Eins\n\n" + Array(90).fill("wort").join(" ");
const fixture = (extra = {}) => workspaceSchema.parse({ ...structuredClone(emptyWorkspace), topics: [topic("code"), topic("stoff")], dailyFocus: ["code"],
  notes: [note("n1", "code", [text, block(lesson("l1")), block(set("u1"))].join("\n\n")), note("n2", "stoff", text), note("n3", "stoff", text.replace("Eins", "Zwei"))],
  cards: [card("c1", "n1"), card("c2", "n2"), card("c3", "n3")], quizQuestions: [1, 2, 3, 4, 5, 6].map(index => question(`q${index}`, "n2", index === 5 ? ["yes", "also"] : undefined)), ...extra });

test("the new exercises are checked before they are shown", () => {
  const valid = steps => lessonSchema.safeParse(set("x", steps)).success, base = [ask("1"), ask("2")];
  assert.ok(valid([several, sort, ...base]));
  assert.ok(!valid([{ ...several, falsch: [{ text: "A" }] }, ...base]), "every answer once");
  assert.ok(!valid([{ ...sort, gruppen: ["Links", "Rechts", "Leer"] }, ...base]), "no empty group");
  assert.ok(!valid([{ ...sort, dinge: [["a", 0], ["b", 1], ["c", 0], ["d", 2]] }, ...base]), "every group exists");
  assert.ok(!valid([{ art: "wissen", titel: "t", text: "t" }, several, ...base]), "a set only asks");
  assert.ok(checkSeveral(several, ["B", "A"]) && !checkSeveral(several, ["A"]) && !checkSeveral(several, ["A", "B", "C"]));
  assert.equal(stepKey({ ...several }), stepKey({ ...several, warum: "anders" }), "a better explanation keeps the result");
  assert.notEqual(stepKey(ask("a")), stepKey(ask("b")));
});

test("what went wrong is back the next day, what went well takes longer each time", () => {
  const level = data => { const { level, due } = data.exercises.find(item => item.key === "s-1"); return [level, due]; };
  let data = recordExercises(fixture(), [{ key: "s-1", right: true }], at());
  assert.deepEqual(level(data), [1, "2027-01-07"]);
  assert.equal(recordExercises(data, [{ key: "s-1", right: true }], at()), data, "the same step twice counts once");
  assert.deepEqual(level(recordExercises(data, [{ key: "s-1", right: true }], at(DAY))), [1, "2027-01-07"], "repeating early does not push it away");
  data = recordExercises(data, [{ key: "s-1", right: true }], at(3 * DAY));
  assert.deepEqual(level(data), [2, "2027-01-14"]);
  data = recordExercises(data, [{ key: "s-1", right: false }], at(4 * DAY));
  assert.deepEqual(level(data), [0, "2027-01-09"]);
  assert.deepEqual(level(recordExercises(data, [{ key: "s-1", right: true }], at(4 * DAY + 1000))), [0, "2027-01-09"], "right again on the same day still returns");
  assert.ok(activeDates(data).has("2027-01-04"), "practising keeps the series");
  assert.doesNotThrow(() => workspaceSchema.parse(data));
});

test("a lesson hands over how each exercise went, its set is no lesson of the entry", () => {
  const data = fixture(), [course] = areaCourses(data), stops = course.stages[0].units.filter(unit => unit.kind === "lesson");
  assert.deepEqual(stops.map(stop => [stop.id, !!stop.practice]), [["l1", false], ["u1", true]]);
  let play = forward(startPlay(stops[0].steps));
  play = forward(answered(play, false)); play = forward(answered(play, true)); play = answered(play, true);
  assert.deepEqual(resultsOf(play).map(item => item.right), [false, true]);
  const done = finishLesson(data, "l1", 1, 2, at(), resultsOf(play));
  assert.deepEqual(done.exercises.map(item => item.level), [0, 1]);
  assert.equal(done.dailyPackageDays[0].lessons, 1);
  assert.equal(done.dailyPackageDays[0].exercises, undefined, "the lesson already counts the day");
});

test("test questions become exercises and answers in a test count", () => {
  const data = fixture(), items = practiceItems(data), of = key => items.find(item => item.key === key);
  assert.equal(items.length, 2 + 4 + 6);
  assert.equal(of("q-q1").step.art, "frage");
  assert.deepEqual([of("q-q5").step.art, of("q-q5").step.richtig, of("q-q5").step.falsch], ["mehrfach", ["Ja", "Auch"], [{ text: "Nein", warum: "Nein, weil." }]]);
  const run = answerFocusQuestion({ ...data, focusPath: { topicId: "stoff", daily: false, skipped: [], current: null } }, "fokus-n2", "lauf", { questionId: "q1", selectedOptionIds: ["yes"], answeredAt: at().toISOString(), reflection: "" });
  assert.deepEqual([exerciseRecords(run).get("q-q1").level, exerciseRecords(run).get("q-q1").due], [1, "2027-01-07"]);
  assert.deepEqual(findPractice(data, ["q-q2", "weg", "q-q1"]).map(item => item.key), ["q-q2", "q-q1"]);
});

test("a round takes what is due, then what was learned, and only on request what is new", () => {
  const data = fixture(), items = areaExercises(data, "code");
  assert.equal(items.length, 6);
  assert.deepEqual(choosePractice(data, items, { count: 8, now }), [], "nothing of an entry nobody has seen");
  assert.equal(choosePractice(data, items, { count: 8, now, fill: true }).length, 6);
  const own = choosePractice(data, items, { count: 8, now, noteId: "n1" });
  assert.deepEqual([own.length, own.every(item => item.source === "set")], [4, true], "an unplayed lesson is not given away");
  const wrong = recordExercises(data, [{ key: items[0].key, right: false }], at(-DAY));
  assert.ok(choosePractice(wrong, items, { count: 3, now, noteId: "n1" }).some(item => item.key === items[0].key));
  assert.deepEqual(areaPractice(wrong, "code", now).exercises, { cards: 6, fresh: 5, secure: 0, due: 1 });
  assert.equal(practiceTopicId(parseRoute(routeHash({ view: "lesson", lessonId: practiceRoute("code") })).lessonId), "code");
});

test("the daily package practises by tapping and needs no cards", () => {
  const proposal = proposeDailyPackage(fixture(), false, now);
  assert.deepEqual([proposal.cardIds, proposal.exercises.length, proposal.lessonId], [[], 4, "l1"]);
  let data = markDailyReading(startDailyPackage(fixture(), "p1", false, now), "p1", at(1000));
  data = finishLesson(data, "l1", 0, 2, at(2000));
  assert.deepEqual(dailyRound(data, now + 2000).steps.map(step => step.id), ["read", "lesson", "practice", "thinking"]);
  assert.equal(dailyPackageStatus(data, now + 2000).stage, "practice");
  for (const [index, { key }] of openExercises(data, data.dailyPackage).entries()) { assert.equal(data.dailyPackage.completedAt, null); data = answerDailyExercise(data, key, index > 0, at(3000 + index)); }
  assert.ok(data.dailyPackage.completedAt, "the last answer closes the package");
  assert.deepEqual(dailyRoundResult(data, now + 4000).exercises, [3, 4]);
  const short = startDailyPackage(data, "p2", true, now + DAY);
  assert.deepEqual([short.dailyPackage.reading, short.dailyPackage.cardIds, short.dailyPackage.exercises.length], [null, [], 4]);
  assert.doesNotThrow(() => workspaceSchema.parse(short));
  assert.equal(proposeDailyPackage(data, true, now + 5000).exercises.length, 0, "nothing twice on one day");
  const cards = proposeDailyPackage(fixture({ notes: fixture().notes.slice(1), cards: fixture().cards.slice(1), dailyFocus: ["stoff"], quizQuestions: [] }), false, now);
  assert.deepEqual([cards.exercises, cards.cardIds.length], [[], 2], "without exercises the cards stay");
});

test("on the focus path exercises take the place of the cards", () => {
  const code = findPackage(focusPath(fixture()), "fokus-n1");
  assert.deepEqual(code.steps.map(step => step.id), ["read", "lesson", "practice"]);
  const played = finishLesson(finishLesson(fixture(), "l1", 0, 2, at()), "u1", 0, 4, at(1));
  assert.deepEqual(findPackage(focusPath(played), "fokus-n1").steps.map(step => step.finished), [false, true, true]);
  let data = openFocusPackage({ ...fixture(), focusPath: { topicId: "stoff", daily: false, skipped: [], current: null } }, "fokus-n2", at());
  const item = () => findPackage(focusPath(data), "fokus-n2");
  assert.deepEqual(item().steps.map(step => `${step.id} ${step.total}`), ["read 1", "quiz 3", "practice 3"], "questions beyond the test become exercises");
  data = markFocusReading(data, "n2", ["Eins"], at(1));
  for (const id of item().questionIds) data = answerFocusQuestion(data, "fokus-n2", "lauf", { questionId: id, selectedOptionIds: ["yes"], answeredAt: at(2).toISOString(), reflection: "" });
  for (const { key } of item().exercises) data = answerFocusExercise(data, key, true, at(3));
  assert.ok(item().finished && data.focusPath.current.finishedAt);
  assert.deepEqual(findPackage(focusPath(data), "fokus-n3").steps.map(step => step.id), ["read", "cards"], "an entry without exercises keeps its cards");
});
