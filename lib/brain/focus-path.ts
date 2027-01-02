import type { Note, Workspace } from "./model.ts";
import { FOCUS_DECK } from "./model.ts";
import { areaCourses, withoutArea, type CourseStop } from "./area-course.ts";
import { curriculumRank, dailyFocus, readable } from "./daily-package.ts";
import { exerciseRecords, findPractice, practiceMinutes, questionKey, recordExercises, type PracticeItem } from "./exercises.ts";
import { splitNoteTitle } from "./glossary.ts";
import { areaTopicId, subjectTopics } from "./languages.ts";
import { tutorDate } from "./learning-tutor.ts";
import { noteLessons } from "./note-lessons.ts";
import { noteSections, readSectionLookup, type NoteSection } from "./note-sections.ts";
import { questionNoteIds } from "./quiz-content.ts";
import { minutesFor } from "./reading-time.ts";
import { answerRoundQuestion, cardMinutes, learningDay, nextStation, openRoundCards, questionMinutes, questionStation, roundMinutes, roundStep, ROUND_QUESTIONS, startRoundCards, withLearningDay, withNoteReads, type RoundStep, type RoundStepId } from "./rounds.ts";

// The focus path leads through a whole Gebiet, entry by entry and without a daily limit: reading, the
// lessons, the exercises and the questions of an entry form one package, long entries form several.
// How far it is follows from what was read, played, rated and answered, wherever that happened.

const PACKAGE_MINUTES = 18;
/** Questions of an entry beyond those of its test serve as exercises, up to this many. */
const PACKAGE_EXERCISES = 8;

export type FocusPackage = {
  id: string; title: string; part: number; parts: number; stageId: string; note: Note;
  sections: NoteSection[]; lessons: CourseStop[];
  /** Exercise sets of the entry, or single exercises made from its test questions. Only without both the cards take their place. */
  sets: CourseStop[]; exercises: PracticeItem[];
  cardIds: string[]; newCards: number; subject: string | null; questionIds: string[];
  steps: RoundStep[]; next: RoundStepId | null; begun: boolean; finished: boolean;
  /** What is left and what the package takes as a whole. */
  minutes: number; total: number;
};
export type FocusStage = { id: string; title: string; skipped: boolean; packages: FocusPackage[]; done: number };
export type FocusPath = {
  topicId: string; title: string; stages: FocusStage[];
  /** The packages on the way, without those of skipped stages. */
  packages: FocusPackage[]; next: FocusPackage | null; done: number; minutes: number;
  /** The daily package takes the next one along. */
  daily: boolean;
};

/** The Gebiet of the path: the chosen one, otherwise the first of the daily focus that holds lessons. */
export function focusTopicId(workspace: Workspace): string | null {
  const chosen = workspace.focusPath?.topicId, subjects = subjectTopics(workspace);
  if (chosen && subjects.some(topic => topic.id === chosen)) return chosen;
  const focus = dailyFocus(workspace), candidates = focus.length ? focus : subjects.map(topic => topic.id);
  return candidates.find(id => workspace.notes.some(note => !note.archived && noteLessons(note).some(lesson => !lesson.uebung) && areaTopicId(workspace, note.topicId) === id)) ?? candidates[0] ?? null;
}

const share = <T,>(items: T[], part: number, parts: number) => items.slice(Math.floor(part * items.length / parts), Math.floor((part + 1) * items.length / parts));
const packageId = (source: string, part = 0) => `fokus-${source}`.slice(0, 95) + (part ? `-${part + 1}` : "");

export function focusPath(workspace: Workspace): FocusPath | null {
  const topicId = focusTopicId(workspace), topic = workspace.topics.find(item => item.id === topicId);
  if (!topic) return null;
  const rank = curriculumRank(workspace), isRead = readSectionLookup(workspace.noteReads);
  const notes = workspace.notes.filter(note => readable(note) && areaTopicId(workspace, note.topicId) === topic.id);
  const byId = new Map(notes.map(note => [note.id, note])), cards = new Map<string, Workspace["cards"]>(), used = new Set<string>();
  for (const card of workspace.cards) if (card.noteId && byId.has(card.noteId)) cards.set(card.noteId, [...cards.get(card.noteId) ?? [], card]);
  const course = areaCourses(workspace).find(item => item.topicId === topic.id), units = course?.stages.flatMap(stage => stage.units) ?? [];
  const skipped = new Set(workspace.focusPath?.skipped), records = exerciseRecords(workspace);

  function pack(source: Pick<FocusPackage, "id" | "title" | "part" | "parts" | "stageId" | "note" | "sections" | "lessons" | "sets" | "exercises" | "subject" | "questionIds"> & { cards: Workspace["cards"] }): FocusPackage {
    const { cards: own, ...rest } = source, { note, sections, lessons, sets, exercises, questionIds, subject } = source;
    const cardIds = own.map(card => card.id), fresh = own.filter(card => !card.reviews).length, steps: RoundStep[] = [];
    const words = (list: NoteSection[]) => list.reduce((sum, section) => sum + section.words, 0);
    if (sections.length) { const open = sections.filter(section => !isRead(note.id, section.key));
      steps.push(roundStep("read", "Lesen", sections.length === 1 ? sections[0].title : `${sections.length} Abschnitte`, sections.length, sections.length - open.length, minutesFor(words(open)))); }
    if (lessons.length) { const open = lessons.filter(lesson => !lesson.done);
      steps.push(roundStep("lesson", lessons.length === 1 ? "Lektion" : "Lektionen", lessons.length === 1 ? lessons[0].title : `${lessons.length} zum Mitmachen`, lessons.length, lessons.length - open.length, open.reduce((sum, lesson) => sum + lesson.minutes, 0))); }
    if (own.length) steps.push(roundStep("cards", "Karten", fresh ? `${fresh} neu` : `${own.length} gelernt`, own.length, own.length - fresh, cardMinutes({ cardIds: cardIds.slice(0, fresh) })));
    steps.push(...questionStation(workspace, { id: source.id, cardIds, newCards: fresh, subject, questionIds }, `${questionIds.length} zum Gelesenen`));
    if (sets.length) { const open = sets.filter(set => !set.done), count = sets.reduce((sum, set) => sum + set.exercises, 0);
      steps.push(roundStep("practice", "Üben", `${count} Aufgaben`, sets.length, sets.length - open.length, open.reduce((sum, set) => sum + set.minutes, 0))); }
    else if (exercises.length) { const open = exercises.filter(item => !records.has(item.key)); steps.push(roundStep("practice", "Üben", `${exercises.length} Aufgaben`, exercises.length, exercises.length - open.length, practiceMinutes(open))); }
    const next = nextStation(steps);
    return { ...rest, cardIds, newCards: fresh, steps, next, finished: !next, begun: steps.some(step => step.done > 0), minutes: roundMinutes(steps),
      total: Math.max(1, Math.round((sections.length ? minutesFor(words(sections)) : 0) + [...lessons, ...sets].reduce((sum, stop) => sum + stop.minutes, 0) + practiceMinutes(exercises) + cardMinutes({ cardIds }) + questionMinutes({ questionIds }))) };
  }
  function packagesOf(note: Note, stageId: string): FocusPackage[] {
    used.add(note.id);
    const sections = noteSections(note), stops = units.filter(unit => unit.kind === "lesson" && unit.noteId === note.id), lessons = stops.filter(stop => !stop.practice), sets = stops.filter(stop => stop.practice), own = cards.get(note.id) ?? [];
    const questions = workspace.quizQuestions.filter(question => questionNoteIds(question).includes(note.id)).sort((a, b) => a.difficulty - b.difficulty || a.id.localeCompare(b.id));
    const minutes = minutesFor(sections.reduce((sum, section) => sum + section.words, 0)) + lessons.reduce((sum, lesson) => sum + lesson.minutes, 0) + cardMinutes({ cardIds: own.map(card => card.id) });
    const parts = Math.max(1, Math.min(Math.round(minutes / PACKAGE_MINUTES), Math.max(lessons.length, sections.length)));
    return Array.from({ length: parts }, (_, part) => {
      const mine = share(questions, part, parts), subject = mine[0]?.subject ?? null, tested = mine.filter(question => question.subject === subject).slice(0, ROUND_QUESTIONS);
      const exercises = sets.length ? [] : findPractice(workspace, mine.filter(question => !tested.includes(question)).slice(0, PACKAGE_EXERCISES).map(question => questionKey(question.id)));
      return pack({ id: packageId(note.id, part), title: splitNoteTitle(note.title).head, part: part + 1, parts, stageId, note, sections: share(sections, part, parts), lessons: share(lessons, part, parts), sets: share(sets, part, parts), exercises, cards: sets.length || tested.length >= ROUND_QUESTIONS ? [] : share(own, part, parts),
        subject, questionIds: tested.map(question => question.id) });
    });
  }
  const stage = (id: string, title: string, list: Note[]): FocusStage[] => {
    const packages = list.filter(note => !used.has(note.id)).flatMap(note => packagesOf(note, id));
    if (!packages.length) return [];
    // The mixed test of a stage closes it here as well.
    const final = units.find(unit => unit.kind === "final" && unit.id === "abschluss-" + id);
    if (final) packages.push(pack({ id: packageId(final.id), title: "Abschluss: alles gemischt", part: 1, parts: 1, stageId: id, note: byId.get(final.noteId) ?? packages[0].note, sections: [], lessons: [final], sets: [], exercises: [], cards: [], subject: null, questionIds: [] }));
    return [{ id, title, skipped: skipped.has(id), packages, done: packages.filter(item => item.finished).length }];
  };

  const paths = workspace.paths.filter(path => path.steps.filter(step => byId.has(step.noteId)).length * 2 > path.steps.length);
  const stages = paths.flatMap(path => stage(path.id, withoutArea(path.title, topic.title), [...new Set(path.steps.flatMap(step => byId.get(step.noteId) ?? []))]));
  // What no learning path names follows folder by folder, in the order of scripts and collections.
  const rest = notes.filter(note => !used.has(note.id)).sort((a, b) => rank(a.id) - rank(b.id) || a.title.localeCompare(b.title, "de", { numeric: true }));
  for (const folder of new Set(rest.map(note => note.topicId!))) stages.push(...stage(folder, folder === topic.id ? stages.length ? "Weitere Einträge" : "Grundlagen" : workspace.topics.find(item => item.id === folder)!.title, rest.filter(note => note.topicId === folder)));

  const packages = stages.filter(item => !item.skipped).flatMap(item => item.packages), current = workspace.focusPath?.current?.id;
  return {
    topicId: topic.id, title: topic.title, stages, packages, done: packages.filter(item => item.finished).length, minutes: packages.reduce((sum, item) => sum + item.minutes, 0),
    next: packages.find(item => item.id === current && !item.finished) ?? packages.find(item => !item.finished) ?? null,
    daily: !!workspace.focusPath?.daily && workspace.focusPath.topicId === topic.id,
  };
}

export const findPackage = (path: FocusPath | null, id: string | null | undefined): FocusPackage | null => id && path?.stages.flatMap(stage => stage.packages).find(item => item.id === id) || null;
/** The package after this one: the next open one behind it, otherwise the first that is still open. */
export function packageAfter(path: FocusPath, id: string): FocusPackage | null {
  const at = path.packages.findIndex(item => item.id === id);
  return path.packages.slice(at + 1).find(item => !item.finished) ?? path.packages.find(item => !item.finished && item.id !== id) ?? null;
}

// Changes. Like the steps of the daily round they may be laid over a state that already holds them.
type Saved = NonNullable<Workspace["focusPath"]>;
const withPath = (workspace: Workspace, change: Partial<Saved>): Workspace =>
  ({ ...workspace, focusPath: { topicId: focusTopicId(workspace), daily: false, skipped: [], current: null, ...workspace.focusPath, ...change } });

export function chooseFocusTopic(workspace: Workspace, topicId: string): Workspace {
  if (!subjectTopics(workspace).some(topic => topic.id === topicId)) throw new Error("Dieses Gebiet gibt es nicht mehr.");
  return focusTopicId(workspace) === topicId && workspace.focusPath ? workspace : withPath(workspace, { topicId, current: null });
}
export const skipFocusStage = (workspace: Workspace, stageId: string, skipped: boolean): Workspace =>
  withPath(workspace, { skipped: [...(workspace.focusPath?.skipped ?? []).filter(id => id !== stageId), ...(skipped ? [stageId] : [])] });

/** Takes the path along in the daily package or leaves it out; a package of today that is still open changes with it. */
export function setFocusDaily(workspace: Workspace, daily: boolean, today = tutorDate()): Workspace {
  const next = withPath(workspace, { topicId: focusTopicId(workspace), daily }), item = next.dailyPackage;
  if (!item || item.completedAt || item.date !== today || item.short) return next;
  return { ...next, dailyPackage: { ...item, focusId: daily ? item.focusId ?? focusPath(next)?.next?.id ?? null : null } };
}

/** Opens a package: it becomes the one to go on with. */
export function openFocusPackage(workspace: Workspace, id: string, now = new Date()): Workspace {
  if (workspace.focusPath?.current?.id === id && !workspace.focusPath.current.finishedAt) return workspace;
  return withPath(workspace, { current: { id, startedAt: now.toISOString(), finishedAt: null } });
}

/** The new cards of a package as a round of their own. */
export function startFocusCards(workspace: Workspace, id: string, now = new Date()): Workspace {
  const item = findPackage(focusPath(workspace), id), open = item ? workspace.cards.filter(card => item.cardIds.includes(card.id) && !card.reviews).map(card => card.id) : [];
  if (!open.length || workspace.flashcardSession?.id === id && openRoundCards(workspace, id) > 0) return workspace;
  return startRoundCards(workspace, { id, deck: FOCUS_DECK, cardIds: open, startedAt: now.toISOString() });
}

export function markFocusReading(workspace: Workspace, noteId: string, sections: string[], now = new Date()): Workspace {
  return settleFocus({ ...workspace, noteReads: withNoteReads(workspace, noteId, sections, now.toISOString()) }, now);
}
export function answerFocusQuestion(workspace: Workspace, id: string, runId: string, answer: Parameters<typeof answerRoundQuestion>[3]): Workspace {
  return settleFocus(answerRoundQuestion(workspace, findPackage(focusPath(workspace), id), runId, answer), new Date(answer.answeredAt));
}

/** One exercise made from a question of the package. */
export const answerFocusExercise = (workspace: Workspace, key: string, right: boolean, now = new Date()): Workspace => settleFocus(recordExercises(workspace, [{ key, right }], now), now);

/** Notes the end of the package that is open and counts the day. Called in the same save as the step that may finish it. */
export function settleFocus(workspace: Workspace, now = new Date()): Workspace {
  const current = workspace.focusPath?.current;
  if (!current || current.finishedAt || !findPackage(focusPath(workspace), current.id)?.finished) return workspace;
  const day = learningDay(workspace, tutorDate(now));
  return { ...withPath(workspace, { current: { ...current, finishedAt: now.toISOString() } }), dailyPackageDays: withLearningDay(workspace, { ...day, focus: (day.focus ?? 0) + 1 }) };
}
