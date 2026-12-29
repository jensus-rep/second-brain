import test from "node:test";
import assert from "node:assert/strict";
import { emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";
import { advanceGuide, finishGuideReview, guidePosition, guideReviews, startGuide } from "../lib/brain/guided-reading.ts";
import { guideAid, sectionExercise } from "../lib/brain/guide-exercises.ts";
import { entryExercises, passageTasks } from "../lib/brain/tap-exercises.ts";
import { plainText } from "../lib/brain/search-all.ts";

const now = "2026-03-28T15:00:00.000Z";
const note = { id: "n", title: "Budget", summary: "Ein Budget begrenzt die Ausgaben eines Projekts.",
  content: "## Geld\nEin Projekt braucht ein Budget für Material.\n\n**Beispiel:** Der Verein plant 300 Euro für die Halle.",
  topicId: null, archived: false, favorite: false, tags: [], relatedIds: [], createdAt: now, updatedAt: now };
const other = { ...note, id: "other" };
const base = workspaceSchema.parse({ ...emptyWorkspace, notes: [note, other] });
const step = (w, action, day = "2026-03-28") => workspaceSchema.parse(advanceGuide(w, guidePosition(w, note).progress, action, day));
const start = w => startGuide(w, { ids: ["n", "other"] });
const card = (id, question, answer) => ({ id, noteId: "n", question, answer, dueAt: now, intervalDays: 0, reviews: 0 });

test("a weak section survives reentry and stays independent of the reading queue", () => {
  const check = step(start(base), "next");
  const help = step(check, "help");
  assert.throws(() => advanceGuide(help, guidePosition(check, note).progress, "next"));
  const resume = start(help);
  assert.ok(guidePosition(resume, note).progress.support);
  const review = guideReviews(resume)[0];
  assert.equal(review.due, "2026-03-29");
  assert.equal(review.kind, "check");
  const done = step(step(resume, "next"), "confident");
  assert.equal(guidePosition(done, note).progress.level, "practiced");
  assert.deepEqual(done.guidedReading.ids, ["other"]);
  const later = finishGuideReview(done, review, false, "2026-03-29");
  assert.equal(guideReviews(later)[0].due, "2026-03-30");
  assert.throws(() => finishGuideReview(later, review, true));
  const clear = workspaceSchema.parse(finishGuideReview(later, guideReviews(later)[0], true));
  assert.equal(guideReviews(clear).length, 0);
  assert.equal(guidePosition(clear, note).progress.level, "confident");
  assert.deepEqual(clear.guidedReading, done.guidedReading);
  assert.equal(guidePosition(step(start(clear), "shortcut"), note).progress.phase, "apply");
  assert.throws(() => step(start(done), "shortcut"));
  assert.deepEqual(guideReviews({ ...done, notes: [{ ...note, archived: true }] }), []);
  assert.deepEqual(guideReviews({ ...done, notes: [{ ...note, content: "Neuer Stoff" }] }), []);
});

test("checks and applications stay separate, with no duplicate reviews and no draft persisted", () => {
  const help = step(step(start(base), "next"), "help");
  const apply = step(step(help, "help"), "next");
  const done = step(step(apply, "help", "2026-12-31"), "practiced");
  assert.deepEqual(guideReviews(done).map(row => [row.kind, row.due]), [["check", "2026-03-29"], ["apply", "2027-01-01"]]);
  assert.equal(guidePosition(finishGuideReview(done, guideReviews(done)[0], true), note).progress.level, "practiced");
  const aid = guideAid(note, "Einführung", false);
  assert.match(aid.sample, /300 Euro/);
  assert.match(aid.gap, /____/);
  assert.equal(aid.answer, "Budget");
  assert.ok(plainText(note.content).includes(aid.gap.replace("____", aid.answer)));
  assert.equal(guideAid(other, "", true).summary, other.summary);
});

test("only associated questions, known answer keys or distinct pairs are used for auto-correction", () => {
  const check = step(start(base), "next");
  const task = { id: "q", subject: "Projekt", concept: "Geld", difficulty: 1, prompt: "Wozu dient das Budget?",
    options: [{ id: "a", text: "Kosten begrenzen", feedback: "" }, { id: "b", text: "Dauer messen", feedback: "" }],
    correctOptionIds: ["a"], explanation: "Das Budget begrenzt Ausgaben.", source: "", noteIds: ["other"] };
  assert.equal(sectionExercise({ ...check, quizQuestions: [task] }, note), undefined);
  assert.equal(sectionExercise({ ...check, quizQuestions: [{ ...task, noteIds: ["n"] }] }, note).kind, "choice");
  const explicit = card("c", "Was ist ein Budget?\nA) Rahmen\nB) Dauer", "Richtig: A");
  assert.deepEqual(sectionExercise({ ...check, cards: [explicit] }, note).task.correctOptionIds, ["A"]);
  assert.equal(sectionExercise({ ...check, cards: [{ ...explicit, answer: "Das ist unklar." }] }, note), undefined);
  const one = card("1", "Wie viel?", "Budget");
  assert.equal(sectionExercise({ ...check, cards: [one, card("2", "Was?", "Budget")] }, note), undefined);
  assert.equal(sectionExercise({ ...check, cards: [one, card("2", "Was?", "Projekt")] }, note).kind, "pairs");
});

test("tap tasks use the original passage, give distinct choices and start with an unsolved order", () => {
  const { gap, order } = passageTasks(note, "Einführung", true);
  assert.equal(gap.kind, "gap");
  assert.equal(gap.answer, "Budget");
  assert.ok(plainText(note.content).includes(gap.sentence.replace("____", gap.answer)));
  assert.ok(gap.options.length >= 2 && gap.options.length <= 3);
  assert.equal(new Set(gap.options).size, gap.options.length);
  assert.ok(gap.options.includes(gap.answer));
  assert.equal(order.pieces.join(" "), note.summary);
  assert.notDeepEqual(order.pieces, order.options);
  assert.deepEqual([...order.options].sort(), [...order.pieces].sort());
  assert.deepEqual(entryExercises([], note, []), [gap, order]);
});

test("an entry uses only linked questions and unambiguous card keys, never grades a free answer", () => {
  const keyed = card("c", "Was passt?\nA) Rahmen\nB) Dauer\nC) Kosten", "Richtig: A, C");
  const quiz = { id: "q", noteIds: ["n"], prompt: "Wozu dient das Budget?", correctOptionIds: ["a"],
    options: [{ id: "a", text: "Ausgaben planen", feedback: "" }, { id: "b", text: "Dauer messen", feedback: "" }], explanation: "Ein Budget begrenzt Ausgaben." };
  const exercises = entryExercises([{ ...quiz, noteIds: ["other"] }, quiz], note, [keyed]);
  assert.equal(exercises.length, 3);
  assert.equal(exercises[0].task, quiz);
  assert.deepEqual(exercises[2].task.correctOptionIds, ["A", "C"]);
  const short = { ...note, summary: "", content: "Kurz." };
  assert.equal(entryExercises([], short, [card("x", keyed.question, "Keine eindeutige Lösung.")])[0].kind, "recall");
  assert.equal(entryExercises([], short, [])[0].kind, "recall");
});

test("a standalone writing assignment does not become an automatically graded statement", () => {
  const task = { ...note, summary: "", content: "> **Deine Aufgabe:** Schreibe eine Erklärung zum Thema Budget auf." };
  assert.equal(entryExercises([], task, [])[0].kind, "recall");
});

test("tap tasks skip writing sections, solutions, code and sources, then resume at the next topic", () => {
  const task = { ...note, title: "Budget und Kosten", summary: "", content: [
    "## Miniübung mit Lösung", "Schreibe eine Erklärung zum Thema Budget auf.",
    "### Hinweise", "Ein Lösungsbeispiel beschreibt den Materialbedarf.",
    "**Lösung:** Die Finanzierung ist gesichert.",
    "## Ausgaben", "~~~text", "## Budget", "Die Prüfung ist im Code versteckt.", "~~~",
    "Ein Projekt braucht ein Budget für Material.",
    "## Musterlösung", "Die Finanzierung besteht aus einem Kredit.",
    "## Quellen", "Ein Verzeichnis steht am Ende des Buches.",
  ].join("\n") };
  const { aid, gap, order } = passageTasks(task, "", true);
  assert.equal(aid.text, "Ein Projekt braucht ein Budget für Material.");
  assert.equal(gap.answer, "Budget");
  assert.equal(order, undefined);
  assert.equal(entryExercises([], { ...task, content: "## Quellen\nEine Literaturangabe braucht einen Titel." }, [])[0].kind, "recall");
});
