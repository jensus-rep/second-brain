import type { Workspace } from "./model.ts";
import { alphabetToday } from "./alphabet.ts";
import { rootTopicId } from "./areas.ts";
import { dailyLesson, dailyLessonDone, dailyPackageStatus, openExercises, readingWords, type DailyStatus } from "./daily-package.ts";
import { stepMinutes } from "./course-lesson.ts";
import { exerciseRecords, findPractice, practiceMinutes } from "./exercises.ts";
import { findPackage, type FocusPath } from "./focus-path.ts";
import { splitNoteTitle } from "./glossary.ts";
import { shortTitle } from "./knowledge-map.ts";
import { questionNoteIds } from "./quiz-content.ts";
import { minutesFor } from "./reading-time.ts";
import { cardStation, nextStation, questionStation, roundMinutes, roundResult, roundStep, type RoundResult, type RoundStep, type RoundStepId } from "./rounds.ts";
import { ROUND_TASKS, thinkingToday } from "./thinking.ts";
import { getTopicAncestors, getTopicDescendantIds } from "./topics.ts";

export type DailyRound = { steps: RoundStep[]; next: RoundStepId | null; minutes: number; started: boolean; finished: boolean };

/** The package of the focus path that belongs to the round: the one it began with, before the start the next one. */
export const roundFocus = (status: DailyStatus, path: FocusPath | null | undefined) => status.package ? findPackage(path ?? null, status.package.focusId) : path?.daily ? path.next : null;

/** The topic of the day when it is left open. */
export const MIXED = "Gemischt";
export function roundTopic({ topics }: Pick<Workspace, "topics">, { topicId }: Pick<DailyStatus, "topicId">): string {
  const topic = topics.find(item => item.id === topicId);
  return topic ? shortTitle(topic.title) : MIXED;
}

const THINKING_MINUTES = 5;

/** Questions either belong to the entry that was read or to the nearest folder around it. */
function questionDetail(workspace: Workspace, noteId: string | undefined, questionIds: string[]): string {
  const linked = new Set(workspace.quizQuestions.filter(question => questionIds.includes(question.id)).flatMap(questionNoteIds));
  const topicId = noteId && !linked.has(noteId) ? workspace.notes.find(note => note.id === noteId)?.topicId : null;
  if (!noteId) return `${questionIds.length} zum Wiederholen`;
  if (topicId) {
    const topicOf = new Map(workspace.notes.map(note => [note.id, note.topicId ?? ""]));
    const folders = [...getTopicAncestors(workspace.topics, topicId), ...workspace.topics.filter(topic => topic.id === topicId)].reverse();
    const folder = folders.find(topic => { const scope = getTopicDescendantIds(workspace.topics, topic.id); return [...linked].some(id => scope.has(topicOf.get(id) ?? "")); });
    if (folder) return `${questionIds.length} zu ${shortTitle(folder.title)}`;
  }
  return `${questionIds.length} zum Gelesenen`;
}

/**
 * The day as one thread: reading, a lesson or questions, exercises and thinking; cards only where there are no exercises. Everything is derived from the
 * saved package and the saved thinking round, so a reload or another device continues in place.
 */
export function dailyRound(workspace: Workspace, now = Date.now(), status: DailyStatus = dailyPackageStatus(workspace, now), path?: FocusPath | null): DailyRound {
  const item = status.package, plan = item ?? status.proposal;
  const steps: RoundStep[] = [];
  if (plan?.cardIds.length) {
    const notes = new Map(workspace.notes.map(note => [note.id, note.topicId])), chosen = new Set(plan.cardIds);
    const foreign = !!status.topicId && !workspace.cards.some(card => chosen.has(card.id) && !!card.noteId && rootTopicId(workspace.topics, notes.get(card.noteId)) === status.topicId);
    steps.push(...cardStation(workspace, plan, "Karten", foreign ? `${plan.cardIds.length} fällig aus anderen Gebieten` : undefined));
  }
  const focus = roundFocus(status, path);
  if (focus) steps.push(roundStep("focus", "Fokus", focus.title + (focus.parts > 1 ? ` (${focus.part}/${focus.parts})` : ""), focus.steps.length, focus.steps.filter(step => step.finished).length, focus.minutes));
  const reading = plan?.reading && workspace.notes.find(note => note.id === plan.reading!.noteId && !note.archived);
  if (reading) {
    steps.push(roundStep("read", "Lesen", splitNoteTitle(reading.title).head, 1, item?.readAt ? 1 : 0, minutesFor(readingWords(reading, plan!.reading!))));
  }
  const lesson = dailyLesson(workspace, plan?.lessonId);
  if (lesson) steps.push(roundStep("lesson", "Lektion", lesson.titel, 1, dailyLessonDone(workspace, item) ? 1 : 0, stepMinutes(lesson.schritte)));
  if (plan) steps.push(...questionStation(workspace, plan, questionDetail(workspace, plan.reading?.noteId, plan.questionIds)));
  const practice = findPractice(workspace, plan?.exercises);
  if (practice.length) {
    const open = item ? openExercises(workspace, item) : practice, met = exerciseRecords(workspace), again = practice.filter(({ key }) => met.has(key)).length;
    steps.push(roundStep("practice", "Üben", !item && again ? `${practice.length} Aufgaben, ${again} zum Wiederholen` : `${practice.length} Aufgaben`, practice.length, practice.length - open.length, practiceMinutes(open)));
  }
  // The short version is for days without time: a few exercises or cards and nothing else.
  if (!item?.short) {
    if (workspace.alphabetDaily) {
      const { done, total } = alphabetToday(workspace.alphabet, now);
      steps.push(roundStep("alphabet", "Alphabet", "3 je Richtung", total, done, (total - done) / total));
    }
    const { rounds, openRound } = thinkingToday(workspace, now), total = openRound?.total ?? ROUND_TASKS;
    const done = rounds ? total : openRound?.answered ?? 0;
    steps.push(roundStep("thinking", "Denken", `${total} Aufgaben`, total, done, (total - done) / total * THINKING_MINUTES));
  }
  const next = nextStation(steps);
  return { steps, next, minutes: roundMinutes(steps), started: !!item || steps.some(step => step.done > 0), finished: steps.length > 0 && !next };
}

/** What the day brought, read back from the saved ratings, answers and thinking rounds. */
export function dailyRoundResult(workspace: Workspace, now = Date.now()): RoundResult & { exercises: [number, number] | null; thinking: [number, number] | null } {
  const { tasks, solved } = thinkingToday(workspace, now);
  const item = workspace.dailyPackage, records = exerciseRecords(workspace), played = item ? findPractice(workspace, item.exercises).flatMap(({ key }) => records.get(key) ?? []).filter(record => record.at >= item.startedAt) : [];
  return { ...roundResult(workspace, item?.id), exercises: played.length ? [played.filter(record => record.level > 0).length, played.length] : null, thinking: tasks ? [solved, tasks] : null };
}
