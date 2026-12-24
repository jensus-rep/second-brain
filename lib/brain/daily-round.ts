import type { Workspace } from "./model.ts";
import { rootTopicId } from "./areas.ts";
import { dailyPackageStatus, dailyQuestions, noteSections, type DailyStatus } from "./daily-package.ts";
import { splitNoteTitle } from "./glossary.ts";
import { shortTitle } from "./knowledge-map.ts";
import { questionNoteIds } from "./quiz-content.ts";
import { isCorrect } from "./quiz.ts";
import { minutesFor } from "./reading-time.ts";
import { ROUND_TASKS, thinkingToday } from "./thinking.ts";
import { getTopicAncestors, getTopicDescendantIds } from "./topics.ts";

export type RoundStepId = "cards" | "read" | "quiz" | "thinking";
/** One station of the day: what it holds, how far it is and how long the rest takes. */
export type RoundStep = { id: RoundStepId; title: string; detail: string; total: number; done: number; minutes: number; finished: boolean };
export type DailyRound = { steps: RoundStep[]; next: RoundStepId | null; minutes: number; started: boolean; finished: boolean };

/** The topic of the day when it is left open. */
export const MIXED = "Gemischt";
export function roundTopic({ topics }: Pick<Workspace, "topics">, { topicId }: Pick<DailyStatus, "topicId">): string {
  const topic = topics.find(item => item.id === topicId);
  return topic ? shortTitle(topic.title) : MIXED;
}

const THINKING_MINUTES = 5;
const atLeastOne = (minutes: number) => Math.max(1, Math.round(minutes));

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
 * The day as one thread: cards, reading, questions and thinking. Everything is derived from the
 * saved package and the saved thinking round, so a reload or another device continues in place.
 */
export function dailyRound(workspace: Workspace, now = Date.now(), status: DailyStatus = dailyPackageStatus(workspace, now)): DailyRound {
  const item = status.package, plan = item ?? status.proposal;
  const steps: RoundStep[] = [];
  const add = (id: RoundStepId, title: string, detail: string, total: number, done: number, minutes: number) =>
    steps.push({ id, title, detail, total, done, minutes: done >= total ? 0 : minutes, finished: done >= total });
  if (plan?.cardIds.length) {
    const total = plan.cardIds.length, open = item ? (status.stage === "done" ? 0 : status.remainingCards) : total;
    const notes = new Map(workspace.notes.map(note => [note.id, note.topicId])), chosen = new Set(plan.cardIds);
    const foreign = !!status.topicId && !workspace.cards.some(card => chosen.has(card.id) && !!card.noteId && rootTopicId(workspace.topics, notes.get(card.noteId)) === status.topicId);
    const detail = foreign ? `${total} fällig aus anderen Gebieten`
      : [total > plan.newCards && `${total - plan.newCards} fällig`, plan.newCards && `${plan.newCards} neu`].filter(Boolean).join(", ");
    add("cards", "Karten", detail, total, total - open, atLeastOne(open / 2));
  }
  const reading = plan?.reading && workspace.notes.find(note => note.id === plan.reading!.noteId && !note.archived);
  if (reading) {
    const words = noteSections(reading).find(section => section.key === plan!.reading!.section)?.words ?? 0;
    add("read", "Lesen", splitNoteTitle(reading.title).head, 1, item?.readAt ? 1 : 0, minutesFor(words));
  }
  const quiz = plan && dailyQuestions(workspace, plan);
  if (quiz) {
    const total = quiz.questions.length, done = quiz.run?.finishedAt ? total : Math.min(quiz.run?.answers.length ?? 0, total - 1);
    add("quiz", "Fragen", questionDetail(workspace, plan.reading?.noteId, plan.questionIds), total, done, atLeastOne((total - done) * .7));
  }
  // The short version is for days without time: three cards and nothing else.
  if (!item?.short) {
    const { rounds, openRound } = thinkingToday(workspace, now), total = openRound?.total ?? ROUND_TASKS;
    const done = rounds ? total : openRound?.answered ?? 0;
    add("thinking", "Denken", `${total} Aufgaben`, total, done, atLeastOne((total - done) / total * THINKING_MINUTES));
  }
  const next = steps.find(step => !step.finished)?.id ?? null;
  return { steps, next, minutes: steps.reduce((sum, step) => sum + step.minutes, 0), started: !!item || steps.some(step => step.done > 0), finished: steps.length > 0 && !next };
}

export type RoundResult = { cards: [number, number] | null; questions: [number, number] | null; thinking: [number, number] | null };

/** What the day brought, read back from the saved ratings, answers and thinking rounds. */
export function dailyRoundResult(workspace: Workspace, now = Date.now()): RoundResult {
  const item = workspace.dailyPackage;
  const ratings = item ? (workspace.cardReviewEvents ?? []).filter(event => event.sessionId === item.id) : [];
  const run = item && workspace.quizRuns.find(entry => entry.dailyPackageId === item.id && entry.finishedAt);
  const { tasks, solved } = thinkingToday(workspace, now);
  return {
    cards: ratings.length ? [ratings.filter(event => event.known).length, ratings.length] : null,
    questions: run ? [run.questions.filter(question => isCorrect(question, run.answers.find(answer => answer.questionId === question.id)?.selectedOptionIds ?? [])).length, run.questions.length] : null,
    thinking: tasks ? [solved, tasks] : null,
  };
}
