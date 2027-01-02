"use client";

import { useCallback, useMemo, useState } from "react";
import { rootTopicId } from "@/lib/brain/areas";
import type { ExerciseResult } from "@/lib/brain/course-lesson";
import { recordExercises } from "@/lib/brain/exercises";
import { answerDailyExercise, answerDailyQuestion, dailyPackageStatus, markDailyReading, setDailyFocus, setDailyTopic, startDailyPackage, type DailyStatus } from "@/lib/brain/daily-package";
import { dailyRound, type DailyRound } from "@/lib/brain/daily-round";
import { answerFocusExercise, answerFocusQuestion, chooseFocusTopic, focusPath, markFocusReading, openFocusPackage, setFocusDaily, skipFocusStage, startFocusCards, type FocusPackage, type FocusPath } from "@/lib/brain/focus-path";
import { areaCourses, finishLesson, type AreaCourse } from "@/lib/brain/area-course";
import { answerLanguageQuestion, finishLanguageTask, languageCourse, markLanguageReading, startLanguageRound, tickStep, type LanguageCourse } from "@/lib/brain/language-course";
import { languageAreas, subjectTopics } from "@/lib/brain/languages";
import { settleAllRounds } from "@/lib/brain/settle";
import type { PracticeAttempt, PracticeTarget, Topic, Workspace } from "@/lib/brain/model";
import { recordPractice } from "@/lib/brain/language-practice";
import type { SaveWorkspace } from "@/lib/brain/use-brain";
import type { Language } from "@/lib/brain/vocabulary";

type Step = (workspace: Workspace) => Workspace;
// Event handlers read the clock; keeping the call outside the hook keeps render pure.
const clock = () => new Date();
const applied = (workspace: Workspace, step: Step) => { try { return step(workspace); } catch { return workspace; } };
/** A step runs for the view, again with every step after it, and for its save. On the same state its first result counts. */
function once(step: Step): Step {
  let last: { before: Workspace; after: Workspace } | null = null;
  return before => { if (last?.before !== before) last = { before, after: step(before) }; return last.after; };
}
const answerOf = (questionId: string, optionIds: string[]) => ({ questionId, selectedOptionIds: optionIds, answeredAt: clock().toISOString(), reflection: "" });

/** The collection including everything that is still being saved, and the way to add a step or a card rating. */
export type RoundSteps = { workspace: Workspace; save: SaveWorkspace; store: (step: Step) => Promise<boolean> };

/**
 * The steps of all rounds. Every step shows at once and is saved in order in the background;
 * a step that could not be saved disappears again, so nothing looks done that is not.
 */
export function useRoundSteps(confirmed: Workspace, saveNow: SaveWorkspace): RoundSteps {
  const [pending, setPending] = useState<Step[]>([]);
  const workspace = useMemo(() => pending.reduce(applied, confirmed), [confirmed, pending]);
  const save = useCallback<SaveWorkspace>((update, message, options) => {
    if (!options?.queue) return saveNow(update, message, options);
    const step = once(update);
    setPending(steps => [...steps, step]);
    return saveNow(step, message, options).then(ok => { setPending(steps => steps.filter(item => item !== step)); return ok; });
  }, [saveNow]);
  const store = useCallback((step: Step) => save(step, "", { queue: true }), [save]);
  return { workspace, save, store };
}

export type DailyRoundState = {
  save: SaveWorkspace;
  workspace: Workspace; status: DailyStatus; round: DailyRound;
  chooseTopic: (topicId: string | null) => void; changeFocus: (topicId: string, focused: boolean) => void;
  start: (short?: boolean) => Promise<boolean>;
  finishReading: () => void; answer: (questionId: string, optionIds: string[]) => void; practise: (key: string, right: boolean) => void;
};

export type FocusState = {
  path: FocusPath; topics: Topic[];
  /** Opens a package as a view of its own; `begin` only makes it the one to go on with. */
  open: (id: string) => void; begin: (id: string) => void; startCards: (id: string) => void;
  choose: (topicId: string) => void; skip: (stageId: string, skipped: boolean) => void; setDaily: (daily: boolean) => void;
  finishReading: (item: FocusPackage) => void; finishLesson: FinishLesson; answer: (id: string, questionId: string, optionIds: string[]) => void; practise: (key: string, right: boolean) => void;
};

export type FinishLesson = (id: string, missed: number, exercises: number, results: ExerciseResult[]) => void;
const finishedLesson = (state: Workspace, id: string, missed: number, exercises: number, results: ExerciseResult[], at: Date) => settleAllRounds(finishLesson(state, id, missed, exercises, at, results), at);

/** The way through one whole Gebiet. Without a place that shows it there is none. */
export function useFocus({ workspace, store }: RoundSteps, active: boolean, open: (id: string) => void): FocusState | null {
  const path = useMemo(() => active ? focusPath(workspace) : null, [active, workspace]), topics = useMemo(() => active ? subjectTopics(workspace) : [], [active, workspace]);
  const begin = useCallback((id: string) => { const at = clock(); void store(state => openFocusPackage(state, id, at)); }, [store]);
  const startCards = useCallback((id: string) => { const at = clock(); void store(state => startFocusCards(state, id, at)); }, [store]);
  return path && {
    path, topics, open, begin, startCards,
    choose(topicId) { void store(state => chooseFocusTopic(state, topicId)); },
    skip(stageId, skipped) { void store(state => skipFocusStage(state, stageId, skipped)); },
    setDaily(daily) { void store(state => setFocusDaily(state, daily)); },
    finishReading(item) { const at = clock(); void store(state => markFocusReading(state, item.note.id, item.sections.map(section => section.key), at)); },
    finishLesson(id, missed, exercises, results) { const at = clock(); void store(state => finishedLesson(state, id, missed, exercises, results, at)); },
    practise(key, right) { const at = clock(); void store(state => answerFocusExercise(state, key, right, at)); },
    answer(id, questionId, optionIds) { const runId = crypto.randomUUID(), answer = answerOf(questionId, optionIds); void store(state => answerFocusQuestion(state, id, runId, answer)); },
  };
}

/** The round of the day. */
export function useDailyRound({ workspace, store, save }: RoundSteps, now: number, active: boolean, path: FocusPath | null): DailyRoundState | null {
  const status = useMemo(() => active ? dailyPackageStatus(workspace, now) : null, [active, workspace, now]);
  const round = useMemo(() => status && dailyRound(workspace, now, status, path), [workspace, now, status, path]);
  if (!status || !round) return null;
  const packageId = status.package?.id ?? "";
  return {
    workspace, status, round, save,
    chooseTopic(topicId) { const at = clock(); void store(state => setDailyTopic(state, topicId, at)); },
    changeFocus(topicId, focused) { void store(state => setDailyFocus(state, topicId, focused)); },
    start(short = false) { const id = crypto.randomUUID(), at = clock().getTime(); return store(state => { const way = focusPath(state); return startDailyPackage(state, id, short, at, way?.daily ? way.next?.id : null); }); },
    finishReading() { const at = clock(); void store(state => markDailyReading(state, packageId, at)); },
    practise(key, right) { const at = clock(); void store(state => answerDailyExercise(state, key, right, at)); },
    answer(questionId, optionIds) { const runId = crypto.randomUUID(), answer = answerOf(questionId, optionIds); void store(state => answerDailyQuestion(state, packageId, runId, answer)); },
  };
}

export type LanguageState = {
  attempt: (roundId: string, target: PracticeTarget, outcome: PracticeAttempt["outcome"]) => void;
  workspace: Workspace; courses: LanguageCourse[];
  start: (language: Language) => void; finishReading: (roundId: string) => void;
  answer: (roundId: string, questionId: string, optionIds: string[]) => void; finishTask: (roundId: string, done: boolean) => void;
  tick: (stepId: string, done: boolean) => void;
};

export type LessonState = { courses: AreaCourse[]; finish: FinishLesson; practise: (key: string, right: boolean) => void; tick: (stepId: string, done: boolean) => void };

/** The courses of the Gebiete that hold lessons. Without a place that shows them there are none. */
export function useLessons({ workspace, store }: RoundSteps, shown: boolean): LessonState {
  const courses = useMemo(() => shown ? areaCourses(workspace) : [], [shown, workspace]);
  return {
    courses,
    finish(id, missed, exercises, results) { const at = clock(); void store(state => finishedLesson(state, id, missed, exercises, results, at)); },
    practise(key, right) { const at = clock(); void store(state => recordExercises(state, [{ key, right }], at)); },
    tick(stepId, done) { const at = clock(); void store(state => tickStep(state, stepId, done, at)); },
  };
}

/** The language courses: all of them, or those that belong to one folder. Without a place that shows them there are none. */
export function useLanguages({ workspace, store }: RoundSteps, now: number, place: "all" | { topicId: string } | null): LanguageState {
  const topicId = typeof place === "string" ? undefined : place?.topicId, shown = !!place;
  const courses = useMemo(() => shown ? languageAreas(workspace).filter(area => !topicId || area.topicIds.has(topicId) || rootTopicId(workspace.topics, area.topicId) === topicId)
    .map(area => languageCourse(workspace, area, now)) : [], [shown, topicId, workspace, now]);
  return {
    workspace, courses,
    start(language) { const id = crypto.randomUUID(), at = clock().getTime(); void store(state => startLanguageRound(state, language, id, at)); },
    attempt(roundId, target, outcome) { const at = clock(); void store(state => recordPractice(state, roundId, target, outcome, at)); },
    finishReading(roundId) { const at = clock(); void store(state => markLanguageReading(state, roundId, at)); },
    answer(roundId, questionId, optionIds) { const runId = crypto.randomUUID(), answer = answerOf(questionId, optionIds); void store(state => answerLanguageQuestion(state, roundId, runId, answer)); },
    finishTask(roundId, done) { const at = clock(); void store(state => finishLanguageTask(state, roundId, done, at)); },
    tick(stepId, done) { const at = clock(); void store(state => tickStep(state, stepId, done, at)); },
  };
}
