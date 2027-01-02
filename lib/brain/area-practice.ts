import type { LearningAction } from "./learning-resume.ts";
import type { Flashcard, Workspace } from "./model.ts";
import { isRoundDeck } from "./model.ts";
import { cardStatus, studyRound, type CardStatus, type CardStatusIndex, type StudyRound } from "./card-status.ts";
import { EXAM_MAX_QUESTIONS, EXAM_TIME_LIMITS, examSimulationInsights } from "./exam-simulation.ts";
import { exerciseRecords, practiceItems, practiceStatus, type PracticeItem } from "./exercises.ts";
import { resumableDeckSession } from "./flashcard-decks.ts";
import { areaTopicId, languageAreas } from "./languages.ts";
import { learningCollections } from "./learning-collections.ts";
import { questionNoteIds } from "./quiz-content.ts";
import { preparationAreas } from "./quiz-preparation.ts";
import { tutorDate } from "./learning-tutor.ts";
import { getTopicDescendantIds } from "./topics.ts";

const TEST_QUESTIONS = 10, MAX_RUNS = 200;

/** One subject with its test, its exam simulation and its learning areas. */
export type SubjectPractice = {
  subject: string; questions: number;
  test: { action: LearningAction; count: number };
  simulation: { action: LearningAction; last: { correct: number; total: number } | null };
  areas: { concept: string; questions: number; completed: boolean; action: LearningAction }[];
};
export type AreaPractice = {
  status: CardStatus;
  /** How far the exercises to tap are; they come before the cards. */
  exercises: CardStatus;
  /** A card round of this Gebiet that was interrupted. */
  paused: { action: LearningAction; remaining: number } | null;
  due: StudyRound | null; fresh: StudyRound | null; ahead: StudyRound | null;
  subjects: SubjectPractice[];
  /** Tests run one at a time: an open one has to be finished first. */
  openTest: LearningAction | null;
  full: boolean;
};

/** The folders that are practised on the page of this one: everything below it, but languages only on their own pages. */
export function areaScope(workspace: Pick<Workspace, "notes" | "topics" | "cards">, areaId: string): Set<string> {
  const scope = getTopicDescendantIds(workspace.topics, areaId);
  for (const { topicIds } of languageAreas(workspace)) if (!topicIds.has(areaId)) for (const id of topicIds) scope.delete(id);
  return scope;
}

/** The exercises of that page. Languages practise in their own rounds. */
export function areaExercises(workspace: Workspace, areaId: string): PracticeItem[] {
  if (languageAreas(workspace).some(area => area.topicIds.has(areaId))) return [];
  const scope = areaScope(workspace, areaId), notes = new Set(workspace.notes.filter(note => scope.has(note.topicId ?? "")).map(note => note.id));
  return practiceItems(workspace).filter(item => !!item.noteId && notes.has(item.noteId));
}

/** The cards of that page, taken from the numbers of its folders. */
export function areaStatus(workspace: Pick<Workspace, "notes" | "topics" | "cards">, status: CardStatusIndex, areaId: string): CardStatus {
  const below = getTopicDescendantIds(workspace.topics, areaId);
  return languageAreas(workspace).filter(area => area.topicId !== areaId && below.has(area.topicId)).map(area => status.ofTopic(area.topicId))
    .reduce((rest, part) => ({ cards: rest.cards - part.cards, fresh: rest.fresh - part.fresh, secure: rest.secure - part.secure, due: rest.due - part.due }), status.ofTopic(areaId));
}

/** The page that most linked entries of a subject belong to, a Gebiet or a language; without links the one that carries its name. */
export function subjectAreas(workspace: Pick<Workspace, "notes" | "topics" | "cards" | "quizQuestions">): Map<string, string> {
  const areaOf = new Map<string, string | null>();
  const area = (topicId: string | null | undefined) => {
    if (!topicId) return null;
    if (!areaOf.has(topicId)) areaOf.set(topicId, areaTopicId(workspace, topicId));
    return areaOf.get(topicId)!;
  };
  const noteArea = new Map(workspace.notes.map(note => [note.id, area(note.topicId)]));
  const votes = new Map<string, Map<string, number>>();
  for (const question of workspace.quizQuestions) {
    let counts = votes.get(question.subject);
    if (!counts) votes.set(question.subject, counts = new Map());
    for (const id of questionNoteIds(question)) {
      const found = noteArea.get(id);
      if (found) counts.set(found, (counts.get(found) ?? 0) + 1);
    }
  }
  const result = new Map<string, string>();
  for (const [subject, counts] of votes) {
    const chosen = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? area(workspace.topics.find(topic => topic.title === subject)?.id);
    if (chosen) result.set(subject, chosen);
  }
  return result;
}

/** The latest interrupted round of cards that all belong to these; rounds with other stations continue in their own view. */
function pausedRound(workspace: Workspace, cards: Map<string, Flashcard>, now: number): AreaPractice["paused"] {
  const sessions = [workspace.flashcardSession, ...workspace.pausedFlashcardSessions ?? []]
    .filter(session => !!session && !isRoundDeck(session.collectionId)).map(session => session!)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  for (const { collectionId } of sessions) {
    const session = resumableDeckSession(workspace, collectionId, new Date(now));
    const open = session?.queue.slice(session.index) ?? [];
    if (!session || !open.every(entry => cards.has(entry.id))) continue;
    const remaining = open.filter(entry => { const card = cards.get(entry.id)!; return card.reviews === entry.reviews && card.dueAt === entry.dueAt; }).length;
    return { action: { kind: "resume-cards", collectionId, sessionId: session.id, remaining }, remaining };
  }
  return null;
}

/** Everything there is to practise in one Gebiet or one language: its cards, and tests, simulations and learning areas of its subjects. */
export function areaPractice(workspace: Workspace, areaId: string, now: number): AreaPractice {
  const scope = areaScope(workspace, areaId), notes = new Set(workspace.notes.filter(note => !note.archived && scope.has(note.topicId ?? "")).map(note => note.id));
  const cards = workspace.cards.filter(card => !!card.noteId && notes.has(card.noteId));
  const due = studyRound(cards, now, "due"), fresh = studyRound(cards, now, "new");
  const subjects = [...subjectAreas(workspace)].filter(([, id]) => id === areaId).map(([subject]) => subject);
  const collections = subjects.length ? learningCollections(workspace) : [];
  const openRun = workspace.quizRuns.find(run => !run.finishedAt);
  return {
    status: cardStatus(cards, now), exercises: practiceStatus(areaExercises(workspace, areaId), exerciseRecords(workspace), tutorDate(now)), due, fresh, ahead: due || fresh ? null : studyRound(cards, now, "ahead"),
    paused: pausedRound(workspace, new Map(cards.map(card => [card.id, card])), now),
    subjects: subjects.map(subject => {
      const ids = workspace.quizQuestions.filter(question => question.subject === subject).map(question => question.id);
      // The collection that holds the whole subject keeps its history; a partial one would hide questions.
      const collectionId = collections.find(collection => { const known = new Set(collection.questionIds); return ids.every(id => known.has(id)); })?.id ?? null;
      const last = examSimulationInsights(workspace, { collectionId, subject }, now).history[0];
      const count = Math.min(TEST_QUESTIONS, ids.length), size = Math.min(EXAM_MAX_QUESTIONS, ids.length);
      return {
        subject, questions: ids.length,
        test: { count, action: { kind: "practice", collectionId, subject, questionCount: count } },
        // About two minutes per task, as in many written multiple-choice exams.
        simulation: { last: last ? { correct: last.correct, total: last.total } : null, action: { kind: "exam-simulation", collectionId, subject, questionCount: size, minutes: EXAM_TIME_LIMITS.find(minutes => minutes >= size * 2) ?? EXAM_TIME_LIMITS.at(-1)! } },
        areas: preparationAreas(workspace, subject).map(area => ({ concept: area.concept, questions: area.questionCount, completed: area.completed, action: { kind: "preparation" as const, collectionId, subject, concept: area.concept } })),
      };
    }),
    openTest: openRun ? { kind: "resume-quiz", collectionId: openRun.collectionId ?? null, runId: openRun.id } : null,
    full: workspace.quizRuns.length >= MAX_RUNS,
  };
}
