import test from "node:test";
import assert from "node:assert/strict";
import { emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";
import { advanceGuide, finishGuideReview, guidePosition, guideReviews, startGuide } from "../lib/brain/guided-reading.ts";
import { guideAid, sectionExercise } from "../lib/brain/guide-exercises.ts";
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
