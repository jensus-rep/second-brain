import type { Flashcard, LanguageRound, LearningPath, Note, QuizQuestion, QuizRun, Workspace } from "./model.ts";
import { languageDeck, languageRoundSchema } from "./model.ts";
import { cardStatus, type CardStatus } from "./card-status.ts";
import { settleDailyPackage } from "./daily-package.ts";
import { languageAreas, type LanguageArea } from "./languages.ts";
import type { LearningAction } from "./learning-resume.ts";
import { isPractice, lessonSteps, practiceMinutes, type LessonStep } from "./lesson.ts";
import { tutorDate } from "./learning-tutor.ts";
import { noteSections, readSectionLookup, type NoteSection } from "./note-sections.ts";
import { questionNoteIds } from "./quiz-content.ts";
import { latestQuestionResults } from "./quiz-preparation.ts";
import { minutesFor } from "./reading-time.ts";
import { answerRoundQuestion, cardStation, closedRuns, hasRoomForRun, learningDay, nextStation, openRoundCards, openTestBeside, pickQuestions, questionsOpen, questionStation, ROUND_QUESTIONS, roundMinutes, roundStep, startRoundCards, withLearningDay, withNoteReads, type RoundPlan, type RoundStep, type RoundStepId } from "./rounds.ts";
import { lexiconFor } from "./spoken.ts";
import { LANGUAGES, type Language } from "./vocabulary.ts";

// A language is learned step by step along its learning paths. A step is one entry: its text, its
// sentences, its questions and a task to try out. Rounds cut the steps into parts of a few minutes;
// what was learned before comes back at the start of the sentences.

export const NEW_SENTENCES = 5;
// More due sentences than this get a round of their own before anything new.
export const DUE_SENTENCES = 15;
const REPEATED_SENTENCES = 20, ROUND_WORDS = 600, TASK_MINUTES = 3;
const OPEN_MS = 12 * 3_600_000;

export type CourseUnit = {
  /** The step of the learning path; entries outside every path go by their own id. */
  id: string; stepId: string | null; noteId: string; title: string; task: string;
  cards: Flashcard[]; status: CardStatus; unread: NoteSection[]; questions: QuizQuestion[];
  /** Returns to an earlier entry and only holds a task, like the one that closes a stage. */
  taskOnly: boolean;
  /** Some of it was read or seen. */
  begun: boolean;
  /** Text read, every sentence seen and questions answered. */
  learned: boolean;
  /** Ticked, or learned without a task that still waits. */
  done: boolean;
};
export type CourseStage = { id: string; title: string; units: CourseUnit[]; done: number };
/** The round of a language: the one that is open, otherwise the one that comes next. */
export type CourseRound = {
  saved: LanguageRound | null; unit: CourseUnit | null; stage: CourseStage | null; sections: NoteSection[]; task: string;
  /** The text with its exercises, one thing after the other. Empty if the text has nothing to practise. */
  lesson: LessonStep[];
  plan: RoundPlan; steps: RoundStep[]; next: RoundStepId | null; minutes: number;
  // A test started elsewhere; until it is finished the questions have to wait.
  openTest: LearningAction | null;
};
export type LanguageCourse = LanguageArea & {
  stages: CourseStage[]; status: CardStatus; round: CourseRound | null;
  /** The last round that was started, also once it is finished. */
  latest: CourseRound | null;
};

/** „Indonesisch 02 · Begrüßen“ → „02 · Begrüßen“: inside the course the language goes without saying. */
function withoutLanguage(title: string, language: string): string {
  const rest = title.startsWith(language) && /^[\s:·–-]/.test(title.slice(language.length)) ? title.slice(language.length).replace(/^[\s:·–-]+/, "") : "";
  return rest ? rest[0].toLocaleUpperCase("de") + rest.slice(1) : title;
}

function group<T>(items: T[], keysOf: (item: T) => string[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) for (const key of keysOf(item)) { const list = groups.get(key); if (list) list.push(item); else groups.set(key, [item]); }
  return groups;
}

type Content = LanguageArea & { stages: CourseStage[]; cards: Flashcard[] };
/** The way through a language: one stage per learning path, then what no path mentions. */
function courseContent(workspace: Workspace, area: LanguageArea, now: number): Content {
  const { name } = LANGUAGES[area.language];
  const notes = new Map(workspace.notes.filter(note => !note.archived).map(note => [note.id, note]));
  const inArea = (noteId: string | null) => area.topicIds.has(notes.get(noteId ?? "")?.topicId ?? "");
  const cardsOf = group(workspace.cards, card => card.noteId ? [card.noteId] : []);
  const questionsOf = group(workspace.quizQuestions, questionNoteIds);
  const isRead = readSectionLookup(workspace.noteReads), ticked = new Set(workspace.completedStepIds), used = new Set<string>();
  const entries = [...notes.values()].filter(note => inArea(note.id));
  const answered = latestQuestionResults([...new Set(entries.flatMap(note => questionsOf.get(note.id) ?? []))], workspace.quizRuns), room = hasRoomForRun(workspace);

  const unit = (note: Note, step: LearningPath["steps"][number] | null): CourseUnit => {
    const first = !used.has(note.id), task = step?.objective.trim() ?? "";
    used.add(note.id);
    const cards = first ? cardsOf.get(note.id) ?? [] : [], questions = first ? questionsOf.get(note.id) ?? [] : [];
    const sections = first ? noteSections(note) : [], unread = sections.filter(section => !isRead(note.id, section.key));
    const learned = !unread.length && cards.every(card => card.reviews > 0) && (!room || questions.filter(question => answered.has(question.id)).length >= Math.min(ROUND_QUESTIONS, questions.length));
    return { id: step?.id ?? note.id, stepId: step?.id ?? null, noteId: note.id, title: first ? withoutLanguage(note.title, name) : task, task, cards, status: cardStatus(cards, now), unread, questions, taskOnly: !first, begun: unread.length < sections.length || cards.some(card => card.reviews > 0), learned, done: !!step && ticked.has(step.id) || learned && !task };
  };
  const paths = workspace.paths.filter(path => path.steps.filter(step => inArea(step.noteId)).length * 2 > path.steps.length);
  const stage = (id: string, title: string, units: CourseUnit[]): CourseStage[] => units.length ? [{ id, title, units, done: units.filter(item => item.done).length }] : [];
  const stages = paths.flatMap(path => stage(path.id, withoutLanguage(path.title, name), path.steps.flatMap(step => {
    const note = notes.get(step.noteId);
    return note && (step.objective.trim() || !used.has(note.id)) ? [unit(note, step)] : [];
  })));
  const introduction = (note: Note) => Number(note.tags.includes("einstieg"));
  const rest = entries.filter(note => !used.has(note.id) && (!stages.length || cardsOf.has(note.id)))
    .sort((a, b) => introduction(b) - introduction(a) || a.title.localeCompare(b.title, "de", { numeric: true }));
  stages.push(...stage(area.topicId, stages.length ? "Weitere Einträge" : "Lernweg", rest.map(note => unit(note, null))));
  return { ...area, stages, cards: workspace.cards.filter(card => !!card.noteId && (used.has(card.noteId) || inArea(card.noteId))) };
}

/** Takes sections until about this many words are reached, but at least one. */
function takeText(sections: NoteSection[], words: number): NoteSection[] {
  const taken: NoteSection[] = [];
  let sum = 0;
  for (const section of sections) {
    if (taken.length && sum + section.words / 2 > words) break;
    taken.push(section); sum += section.words;
  }
  return taken;
}

/** A step that is only a task comes once, right after the step before it. Put off, it waits on the way. */
function taskNow(workspace: Workspace, { language, stages }: Content): CourseUnit | null {
  const last = workspace.languageRounds?.find(round => round.language === language);
  if (!last?.stepId) return null;
  const units = stages.flatMap(stage => stage.units), unit = units[units.findIndex(item => item.stepId === last.stepId) + Number(last.last && !!last.completedAt)];
  return unit?.taskOnly && !unit.done ? unit : null;
}

type Proposal = RoundPlan & { unit: CourseUnit | null; sections: NoteSection[]; last: boolean };
/** What comes next: due sentences, and as long as they are not too many a part of the first step that is not learned yet. */
function proposeRound(workspace: Workspace, content: Content, now: number): Proposal | null {
  const { stages, cards } = content, onlyDue = { sections: [], newCards: 0, subject: null, questionIds: [] };
  const due = cards.filter(card => card.reviews > 0 && (card.intervalDays === 0 || Date.parse(card.dueAt) <= now))
    .sort((a, b) => Number(b.intervalDays === 0) - Number(a.intervalDays === 0) || a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id)).map(card => card.id);
  const task = taskNow(workspace, content), unit = stages.flatMap(stage => stage.units).find(item => !item.done && !item.learned);
  if (task) return { ...onlyDue, unit: task, last: true, cardIds: due.slice(0, REPEATED_SENTENCES) };
  if (!unit || due.length > DUE_SENTENCES) return due.length ? { ...onlyDue, unit: null, last: false, cardIds: due.slice(0, REPEATED_SENTENCES) } : null;
  const fresh = unit.cards.filter(card => !card.reviews).map(card => card.id), words = unit.unread.reduce((sum, section) => sum + section.words, 0);
  const rounds = Math.max(1, Math.ceil(fresh.length / NEW_SENTENCES), Math.round(words / ROUND_WORDS)), last = rounds === 1;
  const added = fresh.slice(0, Math.ceil(fresh.length / rounds));
  const quiz = last ? pickQuestions(workspace, unit.questions, unit.noteId) : { subject: null, questionIds: [] };
  return { unit, last, sections: last ? unit.unread : takeText(unit.unread, words / rounds), cardIds: [...due, ...added], newCards: added.length, ...quiz };
}

// The saved round. It stays open for half a day; what is left of an older one is planned anew.
const isRecent = (round: LanguageRound, now: number) => now - Date.parse(round.startedAt) < OPEN_MS;
const isOpen = (round: LanguageRound, now: number) => !round.completedAt && isRecent(round, now);
const stepOf = (workspace: Workspace, round: LanguageRound) => round.stepId ? workspace.paths.flatMap(path => path.steps).find(step => step.id === round.stepId) : undefined;
const roundTask = (workspace: Workspace, round: LanguageRound) => round.last ? stepOf(workspace, round)?.objective.trim() ?? "" : "";
const taskDone = (workspace: Workspace, round: LanguageRound) => !!round.taskAt || workspace.completedStepIds.includes(round.stepId ?? "");
function roundText(workspace: Workspace, round: LanguageRound): NoteSection[] {
  const note = round.sections.length ? workspace.notes.find(item => item.id === round.noteId && !item.archived) : undefined;
  return note ? noteSections(note).filter(section => round.sections.includes(section.key)) : [];
}
const isFinished = (workspace: Workspace, round: LanguageRound) =>
  (!!round.readAt || !roundText(workspace, round).length) && !openRoundCards(workspace, round.id) && !questionsOpen(workspace, round) && (!roundTask(workspace, round) || taskDone(workspace, round));

/** The stations of a saved round or of a proposal. */
function courseRound(workspace: Workspace, { stages, language }: Content, plan: LanguageRound | Proposal): CourseRound {
  const saved = "startedAt" in plan ? plan : null, proposal = "startedAt" in plan ? null : plan;
  const unit = proposal ? proposal.unit : stages.flatMap(stage => stage.units).find(item => item.stepId === saved!.stepId && item.noteId === saved!.noteId) ?? null;
  const sections = saved ? roundText(workspace, saved) : proposal!.sections;
  const task = saved ? roundTask(workspace, saved) : proposal!.last ? proposal!.unit?.task ?? "" : "";
  const lexicon = sections.length ? lexiconFor(workspace, language) : null, all = lexicon ? lessonSteps(sections, lexicon) : [], exercises = all.filter(isPractice), lesson = exercises.length ? all : [];
  const text = sections.length > 1 ? `${sections.length} Abschnitte` : sections[0]?.title ?? "", minutes = minutesFor(sections.reduce((sum, section) => sum + section.words, 0));
  const steps = [
    ...(sections.length ? [roundStep("read", lesson.length ? "Lektion" : "Lesen", lesson.length ? `${text}, ${exercises.length === 1 ? "1 Übung" : `${exercises.length} Übungen`}` : text, 1, saved?.readAt ? 1 : 0, minutes + practiceMinutes(exercises))] : []),
    ...cardStation(workspace, plan, "Sätze"),
    ...questionStation(workspace, plan, `${plan.questionIds.length} zum Gelesenen`),
    ...(task ? [roundStep("task", "Aufgabe", "Ausprobieren", 1, saved && taskDone(workspace, saved) ? 1 : 0, TASK_MINUTES)] : []),
  ];
  return { saved, unit, stage: stages.find(stage => !!unit && stage.units.includes(unit)) ?? null, sections, task, lesson, plan, steps, next: nextStation(steps), minutes: roundMinutes(steps), openTest: openTestBeside(workspace, saved?.id) };
}

/** The course of one language with its stages and the round that is open or comes next. */
export function languageCourse(workspace: Workspace, area: LanguageArea, now: number): LanguageCourse {
  const content = courseContent(workspace, area, now), saved = workspace.languageRounds?.find(round => round.language === area.language && isRecent(round, now));
  const latest = saved ? courseRound(workspace, content, saved) : null, open = !saved?.completedAt && latest?.next, proposal = open ? null : proposeRound(workspace, content, now);
  return { ...area, stages: content.stages, status: cardStatus(content.cards, now), latest, round: proposal ? courseRound(workspace, content, proposal) : open ? latest : null };
}

// Every step shows at once and is saved in the background, as in the round of the day.
const withRound = (workspace: Workspace, round: LanguageRound): Workspace =>
  ({ ...workspace, languageRounds: [...(workspace.languageRounds ?? []).filter(item => item.language !== round.language), round] });

export function startLanguageRound(workspace: Workspace, language: Language, id: string, now = Date.now()): Workspace {
  const area = languageAreas(workspace).find(item => item.language === language), previous = workspace.languageRounds?.find(round => round.language === language);
  if (previous?.id === id) return workspace;
  if (previous && isOpen(previous, now) && !isFinished(workspace, previous)) throw new Error("Setze zuerst deine offene Runde fort.");
  const proposal = area && proposeRound(workspace, courseContent(workspace, area, now), now);
  if (!proposal) throw new Error("In dieser Sprache ist gerade nichts offen.");
  const startedAt = new Date(now).toISOString(), { unit, sections, last, cardIds, newCards, subject, questionIds } = proposal;
  const started = startRoundCards(workspace, { id, deck: languageDeck(language), cardIds, startedAt });
  return withRound({ ...started, quizRuns: previous ? closedRuns(started, previous.id, startedAt) : started.quizRuns }, languageRoundSchema.parse({
    id, language, noteId: unit?.noteId ?? null, stepId: unit?.stepId ?? null, last, sections: sections.map(section => section.key), cardIds, newCards, subject, questionIds,
    startedAt, readAt: null, taskAt: null, completedAt: null,
  }));
}

/** Closes rounds with nothing left. Called in the same save as the step that may finish one. */
export function settleLanguageRounds(workspace: Workspace, now = new Date()): Workspace {
  let result = workspace;
  for (const round of workspace.languageRounds ?? []) {
    if (!isOpen(round, now.getTime()) || !isFinished(result, round)) continue;
    const day = learningDay(result, tutorDate(now)), step = round.last ? stepOf(result, round) : undefined;
    // A step without a task is through once everything in it was learned.
    if (step && !step.objective.trim()) result = withTick(result, step.id, true);
    result = { ...withRound(result, { ...round, completedAt: now.toISOString() }), dailyPackageDays: withLearningDay(result, { ...day, languages: (day.languages ?? 0) + 1 }) };
  }
  return result;
}
/** For ratings and answers, which may belong to the round of the day or to a language. */
export const settleRounds = (workspace: Workspace, now = new Date()): Workspace => settleLanguageRounds(settleDailyPackage(workspace, now), now);

const roundById = (workspace: Workspace, id: string) => workspace.languageRounds?.find(round => round.id === id);
export function markLanguageReading(workspace: Workspace, roundId: string, now = new Date()): Workspace {
  const round = roundById(workspace, roundId);
  if (!round?.noteId || round.readAt) return workspace;
  const readAt = now.toISOString();
  return settleLanguageRounds({ ...withRound(workspace, { ...round, readAt }), noteReads: withNoteReads(workspace, round.noteId, round.sections, readAt) }, now);
}
export function answerLanguageQuestion(workspace: Workspace, roundId: string, runId: string, answer: QuizRun["answers"][number]): Workspace {
  return settleLanguageRounds(answerRoundQuestion(workspace, roundById(workspace, roundId), runId, answer), new Date(answer.answeredAt));
}
/** Closes the task of a round. Only a task that was done ticks its step; the others stay visible on the way. */
export function finishLanguageTask(workspace: Workspace, roundId: string, done: boolean, now = new Date()): Workspace {
  const round = roundById(workspace, roundId);
  if (!round || round.taskAt) return workspace;
  const next = withRound(workspace, { ...round, taskAt: now.toISOString() });
  return settleLanguageRounds(done && round.stepId ? withTick(next, round.stepId, true) : next, now);
}
/** The tick of a learning path. In the course it also passes over a step that is known already, or closes a round that only waits for its task. */
export const tickStep = (workspace: Workspace, stepId: string, done: boolean, now = new Date()): Workspace => settleLanguageRounds(withTick(workspace, stepId, done), now);
export function withTick(workspace: Workspace, stepId: string, done: boolean): Workspace {
  if (workspace.completedStepIds.includes(stepId) === done || !workspace.paths.some(path => path.steps.some(step => step.id === stepId))) return workspace;
  return { ...workspace, completedStepIds: done ? [...workspace.completedStepIds, stepId] : workspace.completedStepIds.filter(id => id !== stepId) };
}
