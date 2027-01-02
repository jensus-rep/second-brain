import type { FlashcardSession, LearningDay, QuizQuestion, QuizRun, Workspace } from "./model.ts";
import { activateFlashcardSession } from "./flashcard-decks.ts";
import { isCorrect } from "./quiz.ts";
import type { LearningAction } from "./learning-resume.ts";
import { questionNoteIds, withLearningNotes } from "./quiz-content.ts";
import { latestQuestionResults } from "./quiz-preparation.ts";

// What the round of the day and the rounds of a language share: cards in a deck of their own,
// a few questions saved as one test, and stations that follow one another.

export type RoundStepId = "cards" | "read" | "quiz" | "thinking" | "task" | "alphabet" | "lesson" | "practice" | "focus";
/** One station: what it holds, how far it is and how long the rest takes. */
export type RoundStep = { id: RoundStepId; title: string; detail: string; total: number; done: number; minutes: number; finished: boolean };
export const roundStep = (id: RoundStepId, title: string, detail: string, total: number, done: number, minutes: number): RoundStep =>
  ({ id, title, detail, total, done, minutes: done >= total ? 0 : Math.max(1, Math.round(minutes)), finished: done >= total });
export const nextStation = (steps: RoundStep[]): RoundStepId | null => steps.find(step => !step.finished)?.id ?? null;
export const roundMinutes = (steps: RoundStep[]) => steps.reduce((sum, step) => sum + step.minutes, 0);

export const ROUND_QUESTIONS = 3;
const CARD_MINUTES = .5, QUESTION_MINUTES = .7;
const MAX_QUIZ_RUNS = 200, MAX_DAYS = 800, MAX_READS = 1000;

/** What a saved round and a proposal have in common; a proposal has no id yet. */
export type RoundPlan = { id?: string; cardIds: string[]; newCards: number; subject: string | null; questionIds: string[] };
export const cardMinutes = (plan: Pick<RoundPlan, "cardIds">) => plan.cardIds.length * CARD_MINUTES;
export const questionMinutes = (plan: Pick<RoundPlan, "questionIds">) => plan.questionIds.length * QUESTION_MINUTES;

// Cards. The deck session carries the id of its round.
const unchangedCards = (workspace: Workspace, session: FlashcardSession) => {
  const cards = new Map(workspace.cards.map(card => [card.id, card]));
  return session.queue.slice(session.index).filter(entry => { const card = cards.get(entry.id); return !!card && card.reviews === entry.reviews && card.dueAt === entry.dueAt; });
};
export function openRoundCards(workspace: Workspace, roundId: string): number {
  const session = [workspace.flashcardSession, ...workspace.pausedFlashcardSessions ?? []].find(item => item?.id === roundId);
  return session ? unchangedCards(workspace, session).length : 0;
}
export function cardStation(workspace: Workspace, plan: RoundPlan, title: string, detail?: string): RoundStep[] {
  const total = plan.cardIds.length, open = plan.id ? openRoundCards(workspace, plan.id) : total;
  const mix = [total > plan.newCards && `${total - plan.newCards} fällig`, plan.newCards && `${plan.newCards} neu`].filter(Boolean).join(", ");
  return total ? [roundStep("cards", title, detail ?? mix, total, total - open, open * CARD_MINUTES)] : [];
}
export function withoutDeck(workspace: Workspace, deck: string): Workspace {
  const { flashcardSession: active, pausedFlashcardSessions: paused } = workspace, dropped = (session: FlashcardSession) => session.collectionId === deck;
  if (!(active && dropped(active)) && !paused?.some(dropped)) return workspace;
  return { ...workspace, ...(active && dropped(active) ? { flashcardSession: null } : {}), ...(paused ? { pausedFlashcardSessions: paused.filter(session => !dropped(session)) } : {}) };
}
export function startRoundCards(workspace: Workspace, { id, deck, cardIds, startedAt }: { id: string; deck: string; cardIds: string[]; startedAt: string }): Workspace {
  if (!cardIds.length) return withoutDeck(workspace, deck);
  const cards = new Map(workspace.cards.map(card => [card.id, card]));
  return activateFlashcardSession(workspace, { id, collectionId: deck, mode: "all", index: 0, startedAt, updatedAt: startedAt,
    queue: cardIds.map(cardId => ({ id: cardId, reviews: cards.get(cardId)!.reviews, dueAt: cards.get(cardId)!.dueAt })) });
}

// Questions. Rounds would use up the shared limit within months, so only their own older tests make
// room; tests started elsewhere are never removed.
export const hasRoomForRun = ({ quizRuns }: Workspace) => quizRuns.length < MAX_QUIZ_RUNS || quizRuns.some(run => run.dailyPackageId && run.finishedAt);
export function withRoomForRun(workspace: Workspace): Workspace {
  if (workspace.quizRuns.length < MAX_QUIZ_RUNS) return workspace;
  const oldest = workspace.quizRuns.filter(run => run.dailyPackageId && run.finishedAt).sort((a, b) => a.startedAt.localeCompare(b.startedAt))[0];
  return oldest ? { ...workspace, quizRuns: workspace.quizRuns.filter(run => run.id !== oldest.id) } : workspace;
}

/** Up to three questions of one subject: what was read or answered before comes first, then the weakest result. */
export function pickQuestions(workspace: Workspace, questions: QuizQuestion[], noteId: string | null): Pick<RoundPlan, "subject" | "questionIds"> {
  const pool = hasRoomForRun(workspace) ? questions : [];
  if (!pool.length) return { subject: null, questionIds: [] };
  const latest = latestQuestionResults(pool, workspace.quizRuns);
  const read = new Set([noteId, ...(workspace.noteReads ?? []).map(entry => entry.noteId)]);
  const known = (question: QuizQuestion) => latest.has(question.id) || questionNoteIds(question).some(id => read.has(id));
  const rank = (question: QuizQuestion) => { const result = latest.get(question.id); return !result ? 1 : result.correct ? 2 : 0; };
  const order = (a: QuizQuestion, b: QuizQuestion) => Number(known(b)) - Number(known(a)) || rank(a) - rank(b) ||
    (latest.get(a.id)?.answeredAt ?? "").localeCompare(latest.get(b.id)?.answeredAt ?? "") || a.difficulty - b.difficulty || a.id.localeCompare(b.id);
  const sorted = [...pool].sort(order), subject = sorted[0].subject;
  return { subject, questionIds: sorted.filter(question => question.subject === subject).slice(0, ROUND_QUESTIONS).map(question => question.id) };
}

/** The questions of a round: as its test holds them, before the first answer the current ones. Null without any. */
export function roundQuestions(workspace: Workspace, plan: Pick<RoundPlan, "id" | "subject" | "questionIds">): { run: QuizRun | null; questions: QuizQuestion[] } | null {
  const run = plan.id ? workspace.quizRuns.find(entry => entry.dailyPackageId === plan.id) : undefined;
  if (run) return { run, questions: run.questions };
  const questions = plan.questionIds.flatMap(id => workspace.quizQuestions.find(question => question.id === id && question.subject === plan.subject) ?? []);
  return questions.length && questions.length === plan.questionIds.length && hasRoomForRun(workspace) ? { run: null, questions } : null;
}
export function questionStation(workspace: Workspace, plan: RoundPlan, detail: string): RoundStep[] {
  const quiz = roundQuestions(workspace, plan);
  if (!quiz) return [];
  // The test closes with its last answer, not one tap earlier.
  const total = quiz.questions.length, done = quiz.run?.finishedAt ? total : Math.min(quiz.run?.answers.length ?? 0, total - 1);
  return [roundStep("quiz", "Fragen", detail, total, done, (total - done) * QUESTION_MINUTES)];
}
export function questionsOpen(workspace: Workspace, plan: RoundPlan): boolean {
  const quiz = roundQuestions(workspace, plan);
  return !!quiz && !quiz.run?.finishedAt;
}

/** Records one answer. The first one opens the test of the round, the last one closes it. */
export function answerRoundQuestion(workspace: Workspace, plan: (RoundPlan & { id: string }) | null | undefined, runId: string, answer: QuizRun["answers"][number]): Workspace {
  const quiz = plan ? roundQuestions(workspace, plan) : null;
  if (!plan || !quiz?.questions.some(question => question.id === answer.questionId)) throw new Error("Deine Runde hat sich geändert. Öffne sie bitte erneut.");
  if (quiz.run?.finishedAt || quiz.run?.answers.some(entry => entry.questionId === answer.questionId)) return workspace;
  if (!quiz.run && workspace.quizRuns.some(run => !run.finishedAt)) throw new Error("Bitte die laufende Testrunde zuerst beenden.");
  const run: QuizRun = quiz.run ?? {
    id: runId, subject: plan.subject!, mode: "practice", dailyPackageId: plan.id, startedAt: answer.answeredAt, deadlineAt: null, finishedAt: null,
    questions: quiz.questions.map(question => withLearningNotes(question, workspace.notes)), answers: [],
  };
  const answers = [...run.answers, answer];
  const complete = run.questions.every(question => answers.some(entry => entry.questionId === question.id));
  const next = { ...run, answers, finishedAt: complete ? answer.answeredAt : null };
  return { ...workspace, quizRuns: quiz.run ? workspace.quizRuns.map(entry => entry.id === run.id ? next : entry) : [...withRoomForRun(workspace).quizRuns, next] };
}
/** Ends the test of a round that is given up; answers already given stay in it. */
export const closedRuns = (workspace: Workspace, roundId: string, finishedAt: string): QuizRun[] => workspace.quizRuns.flatMap(run => {
  if (run.dailyPackageId !== roundId || run.finishedAt) return [run];
  const questions = run.questions.filter(question => run.answers.some(answer => answer.questionId === question.id));
  return questions.length ? [{ ...run, questions, finishedAt }] : [];
});
/** A test started elsewhere; until it is finished the questions of a round have to wait. */
export function openTestBeside(workspace: Workspace, roundId: string | undefined): LearningAction | null {
  const run = workspace.quizRuns.find(entry => !entry.finishedAt && (!roundId || entry.dailyPackageId !== roundId));
  return run ? { kind: "resume-quiz", collectionId: run.collectionId ?? null, runId: run.id } : null;
}

export type RoundResult = { cards: [number, number] | null; questions: [number, number] | null };
/** What a round brought, read back from the saved ratings and answers. */
export function roundResult(workspace: Workspace, roundId: string | undefined): RoundResult {
  const ratings = roundId ? (workspace.cardReviewEvents ?? []).filter(event => event.sessionId === roundId) : [];
  const run = roundId ? workspace.quizRuns.find(entry => entry.dailyPackageId === roundId && entry.finishedAt) : undefined;
  return {
    cards: ratings.length ? [ratings.filter(event => event.known).length, ratings.length] : null,
    questions: run ? [run.questions.filter(question => isCorrect(question, run.answers.find(answer => answer.questionId === question.id)?.selectedOptionIds ?? [])).length, run.questions.length] : null,
  };
}

// Days and sections read
export const learningDay = (workspace: Workspace, date: string): LearningDay => workspace.dailyPackageDays?.find(day => day.date === date) ?? { date, completed: 0, newCards: 0 };
export const withLearningDay = (workspace: Workspace, day: LearningDay): LearningDay[] =>
  [...(workspace.dailyPackageDays ?? []).filter(item => item.date !== day.date), day].sort((a, b) => a.date.localeCompare(b.date)).slice(-MAX_DAYS);
/** A section read again moves to the end instead of taking a second place. */
export const withNoteReads = (workspace: Workspace, noteId: string, sections: string[], readAt: string): Workspace["noteReads"] =>
  [...(workspace.noteReads ?? []).filter(read => read.noteId !== noteId || !sections.includes(read.section)), ...sections.map(section => ({ noteId, section, readAt }))].slice(-MAX_READS);
