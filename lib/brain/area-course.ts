import type { LearningPath, LessonResult, Note, Topic, Workspace } from "./model.ts";
import { fencedBlocks, parseBlock } from "./content-blocks.ts";
import { isExercise, starsFor, stepMinutes, type CourseLesson, type CourseStep, type Exercise } from "./course-lesson.ts";
import { splitNoteTitle } from "./glossary.ts";
import { withTick } from "./language-course.ts";
import { areaTopicId, languageAreas } from "./languages.ts";
import { tutorDate } from "./learning-tutor.ts";
import { readingMinutes } from "./reading-time.ts";
import { learningDay, withLearningDay } from "./rounds.ts";
import { createRng } from "./thinking-core.ts";

// A Gebiet whose entries hold lessons has a course: one stage per learning path, the lessons of its
// entries as stops, and at the end of a stage a mixed test of what was practised in it. Nothing is
// locked; the course only says where to go on.

const FINAL = "abschluss-", REVIEW = "wiederholen-";
const FINAL_EXERCISES = 8, REVIEW_EXERCISES = 8, REVIEW_FROM = 2, MAX_RESULTS = 500;

export type CourseStop = {
  id: string; kind: "lesson" | "final" | "read"; title: string; goal: string; minutes: number;
  noteId: string; stepId: string | null; steps: CourseStep[]; exercises: number; stars: number; done: boolean;
};
export type AreaStage = { id: string; title: string; units: CourseStop[]; done: number };
export type AreaCourse = {
  topicId: string; title: string; stages: AreaStage[]; next: CourseStop | null; stage: AreaStage | null;
  lessons: number; done: number; stars: number; begun: boolean;
  /** Exercises of finished lessons, the ones longest ago first. Null as long as there is too little. */
  review: CourseStop | null;
};

const cache = new WeakMap<object, CourseLesson[]>();
/** The lessons of an entry in reading order. Broken blocks are left out; the entry itself shows what is wrong. */
export function noteLessons(note: Pick<Note, "content">): CourseLesson[] {
  let lessons = cache.get(note);
  if (!lessons) cache.set(note, lessons = note.content.includes("lektion") ? fencedBlocks(note.content, "lektion").flatMap(source => { const parsed = parseBlock("lektion", source); return parsed.ok ? [parsed.data] : []; }) : []);
  return lessons;
}

const resultsOf = (workspace: Workspace) => new Map((workspace.lessonResults ?? []).map(result => [result.id, result]));
/** „Softwareentwicklung 2 · Funktionen“ → „2 · Funktionen“: inside the course the Gebiet goes without saying. */
const withoutArea = (title: string, area: string) => title.startsWith(area) && /^[\s:·–-]/.test(title.slice(area.length)) ? title.slice(area.length).replace(/^[\s:·–-]+/, "") : title;

/** Takes exercises in turn from every lesson, so each of them has its share. */
function pickExercises(lessons: CourseLesson[], count: number, seed: string): Exercise[] {
  const rng = createRng(seed), piles = lessons.map(lesson => rng.shuffle(lesson.schritte.filter(isExercise))), taken: Exercise[] = [];
  while (taken.length < count && piles.some(pile => pile.length)) for (const pile of piles) { const step = pile.pop(); if (step && taken.length < count) taken.push(step); }
  return rng.shuffle(taken);
}

function courseOf(workspace: Workspace, topic: Topic, notes: Note[]): AreaCourse {
  const results = resultsOf(workspace), ticked = new Set(workspace.completedStepIds), byId = new Map(notes.map(note => [note.id, note])), used = new Set<string>();
  const played = (id: string, lesson: Pick<CourseStop, "title" | "goal" | "noteId" | "stepId" | "steps">, kind: CourseStop["kind"]): CourseStop => {
    const result = results.get(id);
    return { ...lesson, id, kind, minutes: stepMinutes(lesson.steps), exercises: lesson.steps.filter(isExercise).length, stars: result?.stars ?? 0, done: !!result };
  };
  const stops = (note: Note, step: LearningPath["steps"][number] | null): CourseStop[] => {
    if (used.has(note.id)) return [];
    used.add(note.id);
    const lessons = noteLessons(note), stepId = step?.id ?? null;
    if (lessons.length) return lessons.map(lesson => played(lesson.id, { title: lesson.titel, goal: lesson.ziel, noteId: note.id, stepId, steps: lesson.schritte }, "lesson"));
    return step ? [{ id: step.id, kind: "read", title: splitNoteTitle(note.title).head, goal: step.objective.trim() || note.summary, minutes: readingMinutes(note.content), noteId: note.id, stepId, steps: [], exercises: 0, stars: 0, done: ticked.has(step.id) }] : [];
  };
  const stage = (id: string, title: string, units: CourseStop[]): AreaStage[] => {
    const lessons = units.flatMap(unit => unit.kind === "lesson" ? noteLessons(byId.get(unit.noteId)!).filter(lesson => lesson.id === unit.id) : []);
    if (!lessons.length) return units.length ? [{ id, title, units, done: units.filter(unit => unit.done).length }] : [];
    const finalId = FINAL + id, steps = lessons.length > 1 ? pickExercises(lessons, FINAL_EXERCISES, `${finalId}:${results.get(finalId)?.count ?? 0}`) : [];
    const all = steps.length < 4 ? units : [...units, played(finalId, { title: "Abschluss", goal: "Alles aus dieser Stufe gemischt", noteId: units[0].noteId, stepId: null, steps }, "final")];
    return [{ id, title, units: all, done: all.filter(unit => unit.done).length }];
  };
  const paths = workspace.paths.filter(path => path.steps.filter(step => byId.has(step.noteId)).length * 2 > path.steps.length);
  const stages = paths.flatMap(path => stage(path.id, withoutArea(path.title, topic.title), path.steps.flatMap(step => { const note = byId.get(step.noteId); return note ? stops(note, step) : []; })));
  const rest = notes.filter(note => !used.has(note.id) && noteLessons(note).length).sort((a, b) => a.title.localeCompare(b.title, "de", { numeric: true }));
  stages.push(...stage(topic.id, stages.length ? "Weitere Lektionen" : "Lektionen", rest.flatMap(note => stops(note, null))));

  const units = stages.flatMap(item => item.units), playable = units.filter(unit => unit.kind !== "read"), next = units.find(unit => !unit.done) ?? null;
  const finished = playable.filter(unit => unit.kind === "lesson" && unit.done).sort((a, b) => results.get(a.id)!.at.localeCompare(results.get(b.id)!.at));
  const all = notes.flatMap(noteLessons), days = (workspace.dailyPackageDays ?? []).reduce((sum, day) => sum + (day.lessons ?? 0), 0);
  const again = finished.length >= REVIEW_FROM ? pickExercises(finished.slice(0, REVIEW_EXERCISES).flatMap(unit => all.find(lesson => lesson.id === unit.id) ?? []), REVIEW_EXERCISES, `${REVIEW}${topic.id}:${days}`) : [];
  return {
    topicId: topic.id, title: topic.title, stages, next, stage: next && stages.find(item => item.units.includes(next)) || null,
    lessons: playable.length, done: playable.filter(unit => unit.done).length, stars: playable.reduce((sum, unit) => sum + unit.stars, 0), begun: units.some(unit => unit.done),
    review: again.length ? { id: REVIEW + topic.id, kind: "final", title: "Gemischt wiederholen", goal: "Aus deinen fertigen Lektionen", minutes: stepMinutes(again), noteId: finished[0].noteId, stepId: null, steps: again, exercises: again.length, stars: 0, done: false } : null,
  };
}

/** The Gebiete with lessons, in the order of their topics. Languages have a course of their own. */
export function areaCourses(workspace: Workspace): AreaCourse[] {
  const languages = new Set(languageAreas(workspace).map(area => area.topicId)), groups = new Map<string, Note[]>(), held = new Set<string>(), areaOf = new Map<string | null, string | null>();
  for (const note of workspace.notes) {
    if (note.archived) continue;
    if (!areaOf.has(note.topicId)) areaOf.set(note.topicId, areaTopicId(workspace, note.topicId) ?? null);
    const area = areaOf.get(note.topicId);
    if (!area || languages.has(area)) continue;
    groups.set(area, [...groups.get(area) ?? [], note]);
    if (noteLessons(note).length) held.add(area);
  }
  return workspace.topics.filter(topic => held.has(topic.id)).map(topic => courseOf(workspace, topic, groups.get(topic.id)!));
}

/** The stop with this id and what surrounds it. */
export function findStop(courses: AreaCourse[], id: string | undefined): { course: AreaCourse; stage: AreaStage | null; stop: CourseStop } | null {
  for (const course of courses) {
    if (course.review && course.review.id === id) return { course, stage: null, stop: course.review };
    for (const stage of course.stages) { const stop = stage.units.find(unit => unit.id === id && unit.kind !== "read"); if (stop) return { course, stage, stop }; }
  }
  return null;
}

/** Stores a finished lesson: its best stars, the day, and the tick of its learning path once the entry is through. */
export function finishLesson(workspace: Workspace, id: string, missed: number, exercises: number, now = new Date()): Workspace {
  const at = now.toISOString(), day = learningDay(workspace, tutorDate(now)), before = workspace.lessonResults?.find(result => result.id === id);
  // The same step may be laid over a state that already holds it.
  if (before?.at === at) return workspace;
  const counted: Workspace = { ...workspace, dailyPackageDays: withLearningDay(workspace, { ...day, lessons: (day.lessons ?? 0) + 1 }) };
  if (id.startsWith(REVIEW)) return counted;
  const result: LessonResult = { id, stars: Math.max(before?.stars ?? 0, starsFor(missed, exercises)), count: (before?.count ?? 0) + 1, at };
  let next: Workspace = { ...counted, lessonResults: [...(workspace.lessonResults ?? []).filter(item => item.id !== id), result].slice(-MAX_RESULTS) };
  const note = workspace.notes.find(item => !item.archived && noteLessons(item).some(lesson => lesson.id === id));
  if (!note) return next;
  const done = new Set(next.lessonResults!.map(item => item.id));
  if (noteLessons(note).every(lesson => done.has(lesson.id))) for (const step of workspace.paths.flatMap(path => path.steps)) if (step.noteId === note.id) next = withTick(next, step.id, true);
  return next;
}
