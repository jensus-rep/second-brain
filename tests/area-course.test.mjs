import test from "node:test";
import assert from "node:assert/strict";
import { areaCourses, findStop, finishLesson, noteLessons } from "../lib/brain/area-course.ts";
import { answered, checkGaps, checkOrder, checkTyped, forward, lessonSchema, mixed, playing, progressOf, starsFor, startPlay } from "../lib/brain/course-lesson.ts";
import { emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";
import { activeDates, milestones } from "../lib/brain/progress.ts";
import { searchAll } from "../lib/brain/search-all.ts";
import { outliers, rate, suspects, truths } from "../lib/brain/thinking-riddles.ts";
import { generateTask } from "../lib/brain/thinking.ts";

const at = "2026-12-20T08:00:00.000Z", now = new Date("2026-12-26T09:00:00.000Z");
const ask = (frage, richtig = "ja") => ({ art: "frage", frage, richtig, falsch: [{ text: "nein" }], warum: "Darum." });
const lesson = (id, titel = id) => ({ id, titel, ziel: `Ziel von ${id}`, schritte: [{ art: "wissen", titel: "Vorab", text: "Text" }, ask(`${id} eins`), ask(`${id} zwei`), ask(`${id} drei`)] });
const block = data => "```lektion\n" + JSON.stringify(data) + "\n```";
const topic = (id, title, parentId = null) => ({ id, title, description: "", color: "blue", parentId });
const note = (id, topicId, lessons = [], extra = {}) => ({ id, title: `Eintrag ${id}`, summary: "", content: lessons.map(block).join("\n\n"), topicId, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: at, updatedAt: at, ...extra });
const path = (id, title, noteIds) => ({ id, title, description: "", steps: noteIds.map(noteId => ({ id: `${id}-${noteId}`, noteId, objective: "" })) });
const workspace = { ...emptyWorkspace, topics: [topic("swe", "Software"), topic("py", "Python", "swe"), topic("pm", "Projekte")],
  notes: [note("a", "swe", [lesson("l1", "Anfang"), lesson("l2")]), note("b", "py", [lesson("l3")]), note("c", "py"), note("d", "pm"), note("e", "py", [lesson("l5")]), note("z", "py", [lesson("l9")], { archived: true })],
  paths: [path("p1", "Software 1 · Grundlagen", ["a"]), path("p2", "Software 2 · Mehr", ["b", "c"])] };

test("a lesson is checked before it is shown", () => {
  assert.ok(lessonSchema.safeParse(lesson("x")).success);
  const broken = steps => lessonSchema.safeParse({ ...lesson("x"), schritte: [...lesson("x").schritte, ...steps] }).success;
  assert.ok(!broken([{ art: "luecke", frage: "f", code: "a = ___", richtig: ["1", "2"], dazu: [], warum: "w" }]), "as many words as gaps");
  assert.ok(!broken([{ art: "fehler", frage: "f", code: "a\nb", zeile: 3, richtig: "c", falsch: ["d"], warum: "w" }]), "the line exists");
  assert.ok(!broken([{ art: "ablauf", titel: "t", code: "a", bilder: [{ zeile: 1, text: "t", werte: [], ausgabe: "" }, { zeile: 2, text: "t", werte: [], ausgabe: "" }] }]), "every frame points at a line");
  assert.equal(noteLessons({ content: block({ id: "x" }) }).length, 0, "a broken lesson is left out");
});

test("answers are checked without pedantry, but exactly", () => {
  assert.ok(checkTyped({ art: "eingabe", richtig: ["Produkt 7"] }, "  produkt  7 "));
  assert.ok(!checkTyped({ art: "eingabe", richtig: ["6"] }, "60"));
  assert.ok(checkGaps({ richtig: ["if", "print"] }, ["if", "print"]) && !checkGaps({ richtig: ["if", "print"] }, ["print", "if"]));
  const order = { zeilen: ["a", "b", "c"], auch: [[1, 0, 2]] };
  assert.ok(checkOrder(order, ["a", "b", "c"]) && checkOrder(order, ["b", "a", "c"]) && !checkOrder(order, ["c", "b", "a"]));
  assert.deepEqual(mixed([1, 2, 3, 4], "s"), mixed([1, 2, 3, 4], "s"));
  assert.deepEqual([...mixed([1, 2, 3, 4], "s")].sort(), [1, 2, 3, 4]);
});

test("what was wrong returns at the end until it is right", () => {
  let play = startPlay(lesson("x").schritte);
  play = forward(play); // Past the explanation.
  play = forward(answered(play, false));
  play = forward(answered(play, true));
  play = forward(answered(play, true));
  assert.equal(playing(play).frage, "x eins"); assert.equal(play.row, 2); assert.equal(progressOf(play), 3);
  play = forward(answered(play, false));
  assert.equal(playing(play).frage, "x eins", "and once more");
  play = forward(answered(play, true));
  assert.equal(playing(play), undefined); assert.equal(progressOf(play), 4); assert.equal(play.missed.length, 1, "a step is missed once");
  assert.deepEqual([starsFor(0, 5), starsFor(1, 6), starsFor(6, 6)], [3, 2, 1]);
});

test("a course has a stage per path, a test at its end and shows where to begin", () => {
  const [course, ...others] = areaCourses(workspace);
  assert.equal(others.length, 0, "only a Gebiet with lessons");
  assert.deepEqual(course.stages.map(stage => [stage.title, stage.units.map(unit => `${unit.kind}:${unit.id}`)]), [
    ["1 · Grundlagen", ["lesson:l1", "lesson:l2", "final:abschluss-p1"]], ["2 · Mehr", ["lesson:l3", "read:p2-c"]], ["Weitere Lektionen", ["lesson:l5"]]]);
  assert.equal(course.next.id, "l1"); assert.equal(course.begun, false); assert.equal(course.review, null);
  const final = findStop([course], "abschluss-p1").stop;
  assert.equal(final.steps.length, 6); assert.ok(final.steps.every(step => step.art === "frage"));
  assert.equal(findStop([course], "p2-c"), null, "a reading stop opens its entry"); assert.equal(findStop([course], "l9"), null);
});

test("finishing keeps the best stars, ticks the path and counts as a day of learning", () => {
  const first = finishLesson(workspace, "l1", 3, 3, now);
  assert.equal(first.lessonResults[0].stars, 1); assert.deepEqual(first.completedStepIds, []);
  assert.equal(finishLesson(first, "l1", 3, 3, now), first, "the same step twice changes nothing");
  assert.ok(activeDates(first).has("2026-12-26"));
  const later = new Date(now.getTime() + 60_000), better = finishLesson(finishLesson(first, "l1", 0, 3, later), "l2", 1, 3, later);
  assert.deepEqual(better.lessonResults.map(({ id, stars, count }) => [id, stars, count]), [["l1", 3, 2], ["l2", better.lessonResults[1].stars, 1]]);
  assert.deepEqual(better.completedStepIds, ["p1-a"], "all lessons of the entry are done");
  const [course] = areaCourses(better);
  assert.equal(course.next.id, "abschluss-p1"); assert.equal(course.done, 2); assert.equal(course.review.id, "wiederholen-swe");
  assert.equal(finishLesson(better, "wiederholen-swe", 0, 6, new Date(now.getTime() + 120_000)).lessonResults.length, 2, "a mixed round leaves no result");
  assert.ok(milestones(better, now.getTime()).achieved.some(item => /Lektion/.test(item.title)));
  const { success, data } = workspaceSchema.safeParse(better);
  assert.ok(success); assert.equal(data.lessonResults.length, 2); assert.equal(data.dailyPackageDays.at(-1).lessons, 3);
});

test("a lesson is found by its title, not by its exercises", () => {
  const hits = query => JSON.stringify(searchAll(workspace, query));
  assert.match(hits("Anfang"), /Eintrag a/);
  assert.doesNotMatch(hits("Darum"), /Eintrag/);
});

test("the new riddles have exactly one solution", () => {
  for (let level = 1; level <= 10; level++) for (let seed = 0; seed < 20; seed++) {
    const { answer } = generateTask("ausreisser", level, `t-${level}-${seed}`), odd = [...outliers(answer.options.map(option => option.figure))];
    assert.deepEqual(odd.map(index => answer.options[index].id), [answer.correct], `level ${level} #${seed}`);
  }
  // A: „Es war B“, B: „Es war C“, C: „Ich war es nicht“. If it was A or C, only one of them is honest.
  const claims = [{ kind: "ist", who: 1 }, { kind: "ist", who: 2 }, { kind: "nicht", who: 2 }];
  assert.deepEqual(truths(claims, 1), [true, false, true]); assert.deepEqual(suspects(claims, 1), [0, 2]);
  assert.deepEqual(rate([1, 2, 3], [3, 2, 5]), { placed: 1, moved: 1 });
});
