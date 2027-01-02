import type { ExerciseRecord, Note, QuizQuestion, Workspace } from "./model.ts";
import { isExercise, stepKey, stepMinutes, type Exercise, type ExerciseResult } from "./course-lesson.ts";
import { tutorDate } from "./learning-tutor.ts";
import { noteLessons } from "./note-lessons.ts";
import { questionNoteIds } from "./quiz-content.ts";
import { latestQuestionResults } from "./quiz-preparation.ts";
import { learningDay, withLearningDay } from "./rounds.ts";
import { createRng } from "./thinking-core.ts";

// Everything there is to tap through: the exercises of lessons, the exercise sets of entries and the
// test questions. What went wrong is back the next day, what went well takes longer each time.

const DAYS = [1, 3, 7, 16, 35, 80], SECURE_LEVEL = 3, MAX_RECORDS = 3000;
/** One entry gives at most this many to a round, as long as others have something to offer. */
const PER_ENTRY = 4;

export type PracticeItem = { key: string; step: Exercise; noteId: string | null; source: "lesson" | "set" | "question"; lessonId: string | null };

const noteCache = new WeakMap<Note, PracticeItem[]>(), questionCache = new WeakMap<QuizQuestion, PracticeItem>();
const notePractice = (note: Note): PracticeItem[] => {
  let items = noteCache.get(note);
  if (!items) noteCache.set(note, items = noteLessons(note).flatMap(lesson => lesson.schritte.filter(isExercise).map((step): PracticeItem => ({ key: stepKey(step), step, noteId: note.id, source: lesson.uebung ? "set" : "lesson", lessonId: lesson.id }))));
  return items;
};
export const questionKey = (id: string) => `q-${id}`.slice(0, 100);
/** A test question as an exercise: one right answer is tapped, several are ticked. */
function questionStep({ prompt, options, correctOptionIds, explanation }: QuizQuestion): Exercise {
  const right = options.filter(option => correctOptionIds.includes(option.id)).map(option => option.text);
  const rest = { frage: prompt, falsch: options.filter(option => !correctOptionIds.includes(option.id)).map(option => ({ text: option.text, warum: option.feedback || undefined })), warum: explanation };
  return right.length > 1 ? { art: "mehrfach", richtig: right, ...rest } : { art: "frage", richtig: right[0], ...rest };
}
function questionPractice(question: QuizQuestion, notes: Map<string, Note>): PracticeItem | null {
  const linked = questionNoteIds(question), noteId = linked.find(id => notes.get(id)?.archived === false) ?? null;
  if (linked.length && !noteId) return null;
  let item = questionCache.get(question);
  if (!item || item.noteId !== noteId) questionCache.set(question, item = { key: questionKey(question.id), step: questionStep(question), noteId, source: "question", lessonId: null });
  return item;
}

/** All exercises of the collection, each once. */
export function practiceItems(workspace: Pick<Workspace, "notes" | "quizQuestions">): PracticeItem[] {
  const notes = new Map(workspace.notes.map(note => [note.id, note])), items = new Map<string, PracticeItem>();
  for (const note of workspace.notes) if (!note.archived) for (const item of notePractice(note)) if (!items.has(item.key)) items.set(item.key, item);
  for (const question of workspace.quizQuestions) { const item = questionPractice(question, notes); if (item) items.set(item.key, item); }
  return [...items.values()];
}
/** The exercises with these names that still exist, in this order. */
export function findPractice(workspace: Pick<Workspace, "notes" | "quizQuestions">, keys: string[] | undefined): PracticeItem[] {
  if (!keys?.length) return [];
  const items = new Map(practiceItems(workspace).map(item => [item.key, item]));
  return keys.flatMap(key => items.get(key) ?? []);
}

const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** What is known about every exercise. An answer in a test counts like one in a round. */
export function exerciseRecords(workspace: Workspace): Map<string, ExerciseRecord> {
  const records = new Map((workspace.exercises ?? []).map(record => [record.key, record]));
  if (workspace.quizRuns.length) for (const [id, { correct, answeredAt }] of latestQuestionResults(workspace.quizQuestions, workspace.quizRuns)) {
    const key = questionKey(id), before = records.get(key), level = Number(correct);
    if (!before || before.at < answeredAt) records.set(key, { key, level: correct && before ? Math.max(before.level, level) : level, due: addDays(tutorDate(Date.parse(answeredAt)), DAYS[level]), at: answeredAt });
  }
  return records;
}

/** Stores answers. Repeating early keeps the plan: only an answer on the day it was due moves it on. */
export function recordExercises(workspace: Workspace, results: ExerciseResult[], now = new Date(), countDay = true): Workspace {
  const at = now.toISOString(), today = tutorDate(now), known = exerciseRecords(workspace), changed = new Map<string, ExerciseRecord>();
  for (const { key, right } of results) {
    const before = known.get(key);
    // The same step may be laid over a state that already holds it.
    if (before?.at === at) continue;
    const early = !!before && before.due > today, level = !right ? 0 : !before ? 1 : early ? before.level : Math.min(DAYS.length - 1, before.level + 1);
    changed.set(key, { key, level, due: right && early ? before.due : addDays(today, DAYS[level]), at });
  }
  if (!changed.size) return workspace;
  const day = learningDay(workspace, today);
  return { ...workspace, exercises: [...(workspace.exercises ?? []).filter(record => !changed.has(record.key)), ...changed.values()].slice(-MAX_RECORDS),
    ...(countDay ? { dailyPackageDays: withLearningDay(workspace, { ...day, exercises: (day.exercises ?? 0) + changed.size }) } : {}) };
}

export const practiceMinutes = (items: PracticeItem[]) => items.length ? stepMinutes(items.map(item => item.step)) : 0;

/** How far the exercises are, in the words of the cards: never done, secure and due. */
export function practiceStatus(items: PracticeItem[], records: Map<string, ExerciseRecord>, today: string) {
  const own = items.flatMap(item => records.get(item.key) ?? []);
  return { cards: items.length, fresh: items.length - own.length, secure: own.filter(record => record.level >= SECURE_LEVEL).length, due: own.filter(record => record.due <= today).length };
}

/**
 * A mixed round: what is due first, then what belongs to the entry just read, then what was learned
 * before, at last what is not due yet. With `fill` it goes on with entries not read yet.
 */
export function choosePractice(workspace: Workspace, items: PracticeItem[], { count, now, noteId = null, fill = false, without = [] }: { count: number; now: number; noteId?: string | null; fill?: boolean; without?: string[] }): PracticeItem[] {
  const records = exerciseRecords(workspace), today = tutorDate(now), left = new Set(without), rng = createRng(`${today}:${noteId}:${workspace.exercises?.at(-1)?.at ?? ""}`);
  const played = new Set(workspace.lessonResults?.map(result => result.id)), met = new Set((workspace.noteReads ?? []).map(read => read.noteId));
  for (const item of items) if (item.lessonId && item.noteId && played.has(item.lessonId)) met.add(item.noteId);
  const open = rng.shuffle(items.filter(item => !left.has(item.key))), fresh = open.filter(item => !records.has(item.key)), perEntry = new Map<string | null, number>(), taken: PracticeItem[] = [];
  const take = (list: PracticeItem[], limit: number, each = PER_ENTRY) => {
    for (const item of list) {
      if (taken.length >= limit) return;
      const used = perEntry.get(item.noteId) ?? 0;
      if (taken.includes(item) || item.noteId && used >= each) continue;
      perEntry.set(item.noteId, used + 1); taken.push(item);
    }
  };
  // The exercises of a lesson that was not played yet would give it away.
  const own = fresh.filter(item => item.noteId === noteId && noteId && (item.source !== "lesson" || played.has(item.lessonId!)));
  const known = fresh.filter(item => item.source === "lesson" ? played.has(item.lessonId!) : !!item.noteId && met.has(item.noteId));
  const due = open.filter(item => (records.get(item.key)?.due ?? "9") <= today).sort((a, b) => records.get(a.key)!.level - records.get(b.key)!.level || records.get(a.key)!.due.localeCompare(records.get(b.key)!.due));
  take(due, Math.max(0, count - Math.min(own.length, 3, Math.floor(count / 2))));
  take(own, count); take(due, count, count); take(known, count); take(known, count, count);
  const ahead = open.filter(item => records.has(item.key)).sort((a, b) => records.get(a.key)!.due.localeCompare(records.get(b.key)!.due));
  if (fill) take(fresh.filter(item => item.source !== "lesson"), count, count);
  // Repeating early does no harm, twice on one day only on request.
  take(ahead.filter(item => tutorDate(Date.parse(records.get(item.key)!.at)) < today), count, count);
  if (fill) { take(ahead, count, count); take(fresh, count, count); }
  return rng.shuffle(taken);
}
