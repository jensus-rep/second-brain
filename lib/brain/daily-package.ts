import type { DailyPackage, Flashcard, Note, QuizQuestion, QuizRun, Topic, Workspace } from "./model.ts";
import { DAILY_PACKAGE_DECK, dailyPackageSchema } from "./model.ts";
import { rootTopicId } from "./areas.ts";
import { languageTopicIds, subjectTopics } from "./languages.ts";
import { collectionItems, flashcardPriority, learningCollections } from "./learning-collections.ts";
import type { LearningAction } from "./learning-resume.ts";
import { tutorDate } from "./learning-tutor.ts";
import { noteLessons } from "./note-lessons.ts";
import { noteSections, readSectionLookup, type NoteSection } from "./note-sections.ts";
import { questionNoteIds } from "./quiz-content.ts";
import { stepMinutes } from "./course-lesson.ts";
import { choosePractice, exerciseRecords, findPractice, practiceItems, practiceMinutes, questionKey, recordExercises, type PracticeItem } from "./exercises.ts";
import { minutesFor } from "./reading-time.ts";
import { answerRoundQuestion, cardMinutes, closedRuns, learningDay, openRoundCards, openTestBeside, pickQuestions, questionMinutes, questionsOpen, startRoundCards, withLearningDay, withNoteReads, withoutDeck } from "./rounds.ts";
import { getTopicAncestors, getTopicDescendantIds } from "./topics.ts";

export const DAILY_REVIEW_CARDS = 5;
export const DAILY_PACKAGE_CARDS = 8;
export const DAILY_NEW_CARDS = 3;
export const DAILY_SHORT_CARDS = 3;
export const DAILY_EXERCISES = 8;
export const DAILY_SHORT_EXERCISES = 4;
/** With fewer exercises than this a package repeats with cards. */
const ENOUGH_EXERCISES = 3;
// One entry fills at most this much of a package, as long as others have something to offer.
const ENTRY_REVIEWS = 3, ENTRY_CARDS = 5;
/** About three minutes: short sections of an entry are read together. */
const READING_WORDS = 600, READING_SECTIONS = 8;
// Every new card returns several times, so the limit spans all packages of a day.
export const NEW_CARDS_PER_DAY = 6;

export type DailyProposal = {
  short: boolean; cardIds: string[]; newCards: number; reading: { noteId: string; section: string; sections: string[] } | null; lessonId: string | null;
  subject: string | null; questionIds: string[]; exercises: string[]; minutes: number;
};
export type DailyStage = "ready" | "cards" | "read" | "lesson" | "quiz" | "practice" | "done";
export type DailyStatus = {
  today: string; stage: DailyStage; package: DailyPackage | null; proposal: DailyProposal | null;
  completedToday: number; remainingCards: number; section: NoteSection | null; sections: NoteSection[]; note: Note | null;
  // A test started elsewhere; until it is finished the questions of the day have to wait.
  openTest: LearningAction | null;
  // The Gebiet of the package shown and the one that comes next; null mixes several.
  topicId: string | null; nextTopicId: string | null;
};

/**
 * The Gebiete the packages learn in, one after the other; without any they mix all of them. Until
 * they were chosen the learning focus decides. Languages have their own course and never belong here.
 */
export function dailyFocus(workspace: Workspace): string[] {
  const subjects = new Set(subjectTopics(workspace).map(topic => topic.id));
  if (workspace.dailyFocus) return [...new Set(workspace.dailyFocus)].filter(id => subjects.has(id));
  const focus = workspace.learningFocus?.collectionId;
  const collection = focus ? learningCollections(workspace).find(item => item.id === focus) : undefined;
  const counts = new Map<string, number>();
  for (const note of collection ? collectionItems(workspace, collection).notes : []) {
    const root = rootTopicId(workspace.topics, note.topicId);
    if (root && subjects.has(root)) counts.set(root, (counts.get(root) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 1).map(([id]) => id);
}

/** Every Gebiet a package can learn in, those of the focus first and in their order. */
export function dailyTopics(workspace: Workspace): { topic: Topic; focused: boolean }[] {
  const focus = dailyFocus(workspace), topics = subjectTopics(workspace);
  return [...focus.map(id => ({ topic: topics.find(topic => topic.id === id)!, focused: true })), ...topics.filter(topic => !focus.includes(topic.id)).map(topic => ({ topic, focused: false }))];
}

// Packages of earlier versions name no Gebiet, there the reading tells.
const packageTopicId = (workspace: Workspace, item: DailyPackage): string | null =>
  rootTopicId(workspace.topics, item.topicId === undefined ? workspace.notes.find(note => note.id === item.reading?.noteId)?.topicId : item.topicId);

/** A path that rested this long leaves its Gebiet to the daily package again. */
const PATH_REST = 7 * 86_400_000;

/** The Gebiet of the next package: chosen for today, otherwise the one whose turn it is in the focus. Null mixes several. */
export function dailyTopicId(workspace: Workspace, now: number): string | null {
  const chosen = workspace.dailyTopic, last = workspace.dailyPackage;
  if (chosen && tutorDate(Date.parse(chosen.updatedAt)) === tutorDate(now)) {
    if (chosen.topicId === null) return null;
    const root = rootTopicId(workspace.topics, chosen.topicId);
    if (subjectTopics(workspace).some(topic => topic.id === root)) return root;
  }
  // The focus path teaches its Gebiet itself, as a station of its own or beside the package, so the package learns elsewhere.
  const all = dailyFocus(workspace), path = workspace.focusPath, onPath = !!path && (path.daily || !!path.current && now - Date.parse(path.current.finishedAt ?? path.current.startedAt) < PATH_REST);
  const beside = all.filter(id => !onPath || id !== path.topicId), focus = beside.length ? beside : all;
  const at = last ? focus.indexOf(packageTopicId(workspace, last) ?? "") : -1;
  // An unfinished package leaves the turn with its Gebiet.
  return focus[at < 0 ? 0 : (at + (last!.completedAt ? 1 : 0)) % focus.length] ?? null;
}

const LANGUAGES = "::sprachen", LOOSE = "::ohne";
/** Tells the Gebiet of a folder and whether a package on this topic may use it. */
function scopeOf(workspace: Workspace, topicId: string | null) {
  const languages = languageTopicIds(workspace), focus = dailyFocus(workspace), cache = new Map<string, string>();
  // One Gebiet alone is no mixture: „Gemischt“ then takes everything but languages.
  const chosen = !focus.length || !topicId && focus.length < 2 ? null : new Set(topicId ? [topicId, ...focus] : focus);
  return {
    domainOf(folderId: string | null | undefined): string {
      if (!folderId) return LOOSE;
      let domain = cache.get(folderId);
      if (!domain) cache.set(folderId, domain = languages.has(folderId) ? LANGUAGES : rootTopicId(workspace.topics, folderId) ?? LOOSE);
      return domain;
    },
    allowed: (domain: string) => domain !== LANGUAGES && (!chosen || chosen.has(domain)),
  };
}

/** The first cards of every entry, up to `limit` of each. */
function perEntry(cards: Flashcard[], limit: number, taken: Flashcard[] = []): Flashcard[] {
  const counts = new Map<string | null, number>();
  for (const card of taken) counts.set(card.noteId, (counts.get(card.noteId) ?? 0) + 1);
  return cards.filter(card => { const count = (counts.get(card.noteId) ?? 0) + 1; counts.set(card.noteId, count); return !card.noteId || count <= limit; });
}

// Takes one card per domain in turn, so a package does not drift into one field.
function interleave<T>(items: T[], domainOf: (item: T) => string): T[] {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(domainOf(item), [...groups.get(domainOf(item)) ?? [], item]);
  const queues = [...groups.values()];
  const result: T[] = [];
  while (result.length < items.length) for (const queue of queues) { const next = queue.shift(); if (next !== undefined) result.push(next); }
  return result;
}

function chooseCards(workspace: Workspace, plan: ReadingPlan, topicId: string | null, reading: Reading | null, short: boolean, now: number) {
  const notes = new Map(workspace.notes.map(note => [note.id, note]));
  const domainOf = (card: Flashcard) => plan.domainOf(card.noteId ? notes.get(card.noteId)?.topicId : null);
  const active = workspace.cards.filter(card => (!card.noteId || notes.get(card.noteId)?.archived === false) && plan.allowed(domainOf(card)));
  const priority = (card: Flashcard) => flashcardPriority(card) ?? 2;
  // Cards that are not due yet stay out: rating one would push its interval up early.
  const reviews = active.filter(card => card.reviews > 0 && (Date.parse(card.dueAt) <= now || card.intervalDays === 0)).sort((a, b) =>
    Number(b.intervalDays === 0) - Number(a.intervalDays === 0) || priority(a) - priority(b) || a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id));
  const today = tutorDate(now);

  // New cards follow the reading: first the note being read, then the rest of
  // its field in curriculum order, only then anything else.
  const room = Math.max(0, NEW_CARDS_PER_DAY - learningDay(workspace, today).newCards);
  const tier = (card: Flashcard) => reading && card.noteId === reading.noteId ? 0 : reading && domainOf(card) === reading.domain ? 1 : 2;
  const noteOrder = (a: Flashcard, b: Flashcard) => {
    const left = a.noteId ? notes.get(a.noteId) : undefined, right = b.noteId ? notes.get(b.noteId) : undefined;
    return !left || !right ? Number(!left) - Number(!right) : plan.byCurriculum(left, right);
  };
  const fresh = active.filter(card => card.reviews === 0).sort((a, b) =>
    tier(a) - tier(b) || noteOrder(a, b) || priority(a) - priority(b) || a.id.localeCompare(b.id));
  const limit = short ? DAILY_SHORT_CARDS : DAILY_PACKAGE_CARDS;

  // One Gebiet: its due and new cards first, due cards from the rest of the focus fill up.
  if (topicId) {
    const own = reviews.filter(card => domainOf(card) === topicId), first = perEntry(own, ENTRY_REVIEWS).slice(0, Math.min(limit, DAILY_REVIEW_CARDS));
    const added = perEntry(fresh.filter(card => domainOf(card) === topicId), ENTRY_CARDS, first).slice(0, Math.min(room, limit - first.length, first.length ? DAILY_NEW_CARDS : DAILY_REVIEW_CARDS));
    const others = [...interleave(reviews.filter(card => domainOf(card) !== topicId), domainOf), ...own.filter(card => !first.includes(card))].slice(0, limit - first.length - added.length);
    return { cardIds: [...first, ...added, ...others].map(card => card.id), newCards: added.length };
  }

  const tutor = workspace.tutorPlan;
  const focus = tutor?.targetDate && tutor.targetDate >= today && workspace.learningFocus?.collectionId
    ? learningCollections(workspace).find(collection => collection.id === workspace.learningFocus?.collectionId) : null;
  const examIds = new Set(focus ? collectionItems(workspace, focus).cards.map(card => card.id) : []);
  const reviewLimit = short ? DAILY_SHORT_CARDS : DAILY_REVIEW_CARDS;
  const exam = interleave(reviews.filter(card => examIds.has(card.id)), domainOf).slice(0, Math.ceil(reviewLimit / 2));
  const taken = new Set(exam.map(card => card.id));
  const rest = interleave(reviews.filter(card => !taken.has(card.id)), domainOf).slice(0, reviewLimit - exam.length);
  const review = interleave([...exam, ...rest], domainOf);
  const free = limit - review.length;
  const newLimit = Math.min(room, free, short || review.length < DAILY_REVIEW_CARDS ? free : DAILY_NEW_CARDS);
  const added = fresh.slice(0, Math.max(0, newLimit));
  return { cardIds: [...review, ...added].map(card => card.id), newCards: added.length };
}

type Reading = { noteId: string; section: string; sections: string[]; domain: string };
type ReadingPlan = ReturnType<typeof readingPlan>;
const NO_RANK = Number.MAX_SAFE_INTEGER;
const generatedCollection = /^learning-(subject|topic)-|^learning-unassigned$/;

// Curriculum order: script chapters first, then hand-made learning collections, then learning paths.
// Generated fallback collections only mirror storage order and are left out.
export function curriculumRank(workspace: Workspace) {
  const order = new Map<string, number>();
  const add = (noteId: string) => { if (!order.has(noteId)) order.set(noteId, order.size); };
  for (const script of workspace.scripts ?? []) for (const chapter of script.chapters) chapter.sources.forEach(source => add(source.noteId));
  for (const collection of learningCollections(workspace)) if (!generatedCollection.test(collection.id)) collection.noteIds.forEach(add);
  for (const path of workspace.paths) path.steps.forEach(step => add(step.noteId));
  return (noteId: string) => order.get(noteId) ?? NO_RANK;
}

/** Entries to learn from; lists of sources are only looked up. */
export const readable = (note: Note) => !note.archived && !note.title.startsWith("Quellen") && !note.tags.includes("quellen") && noteSections(note).length > 0;

function readingPlan(workspace: Workspace, topicId: string | null) {
  const { domainOf, allowed } = scopeOf(workspace, topicId);
  const rank = curriculumRank(workspace);
  const candidates = workspace.notes.filter(readable)
    .map(note => ({ note, domain: domainOf(note.topicId) })).filter(item => allowed(item.domain))
    .map(item => ({ ...item, sections: noteSections(item.note) }));
  const byCurriculum = (a: Note, b: Note) => rank(a.id) - rank(b.id) || a.title.localeCompare(b.title, "de") || a.id.localeCompare(b.id);
  return { domainOf, allowed, byCurriculum, candidates, isRead: readSectionLookup(workspace.noteReads), noteDomain: new Map(candidates.map(item => [item.note.id, item.domain])) };
}

// The whole day reads in one field: the chosen Gebiet, otherwise the field touched today.
// Mixed or once the Gebiet is read, the field read least recently comes next.
function domainOrder(workspace: Workspace, plan: ReadingPlan, topicId: string | null, now: number) {
  const today = tutorDate(now);
  const reads = workspace.noteReads ?? [];
  const lastRead = new Map<string, string>();
  for (const read of reads) {
    const domain = plan.noteDomain.get(read.noteId);
    if (domain && (lastRead.get(domain) ?? "") < read.readAt) lastRead.set(domain, read.readAt);
  }
  const order = [...new Set(plan.candidates.map(item => item.domain))].sort((a, b) => (lastRead.get(a) ?? "").localeCompare(lastRead.get(b) ?? "") || a.localeCompare(b));
  const item = workspace.dailyPackage?.date === today ? workspace.dailyPackage : null;
  const readToday = reads.filter(read => tutorDate(Date.parse(read.readAt)) === today && plan.noteDomain.has(read.noteId)).at(-1);
  if (topicId) return [topicId, ...order.filter(domain => domain !== topicId)];
  const current = (item?.reading && plan.noteDomain.get(item.reading.noteId)) || (readToday && plan.noteDomain.get(readToday.noteId));
  return current ? [current, ...order.filter(domain => domain !== current)] : order;
}

/** The sections from `start` on that make one coherent reading, as long as they are open. */
function readingFrom(sections: NoteSection[], start: number, open: (section: NoteSection) => boolean): string[] {
  const taken = [sections[start]];
  for (const section of sections.slice(start + 1)) {
    if (!open(section) || taken.length >= READING_SECTIONS || taken.reduce((sum, item) => sum + item.words, section.words) > READING_WORDS) break;
    taken.push(section);
  }
  return taken.map(section => section.key);
}

function chooseReading(workspace: Workspace, plan: ReadingPlan, topicId: string | null, now: number): Reading | null {
  const { candidates, isRead } = plan;
  if (!candidates.length) return null;
  const started = new Set((workspace.noteReads ?? []).map(read => read.noteId));
  for (const domain of domainOrder(workspace, plan, topicId, now)) {
    const unread = candidates.filter(item => item.domain === domain && item.sections.some(section => !isRead(item.note.id, section.key)));
    // A note that was started is finished before the next one begins.
    const pick = unread.sort((a, b) => Number(started.has(b.note.id)) - Number(started.has(a.note.id)) || plan.byCurriculum(a.note, b.note))[0];
    if (pick) {
      const open = (section: NoteSection) => !isRead(pick.note.id, section.key), sections = readingFrom(pick.sections, pick.sections.findIndex(open), open);
      return { noteId: pick.note.id, section: sections[0], sections, domain };
    }
  }
  const readAt = new Map((workspace.noteReads ?? []).map(read => [JSON.stringify([read.noteId, read.section]), read.readAt]));
  const oldest = candidates.flatMap(item => item.sections.map(section => ({ noteId: item.note.id, section: section.key, domain: item.domain, at: readAt.get(JSON.stringify([item.note.id, section.key])) ?? "" })))
    .sort((a, b) => a.at.localeCompare(b.at))[0];
  return { noteId: oldest.noteId, section: oldest.section, sections: [oldest.section], domain: oldest.domain };
}

// Questions belong to the reading: those on the same entry, otherwise those from the nearest
// folder that has some. The Gebiet itself is too wide. Without a match the package has no questions.
function questionPool(workspace: Workspace, plan: ReadingPlan, noteId: string | null): QuizQuestion[] {
  const questions = workspace.quizQuestions;
  const topicOf = new Map(workspace.notes.filter(note => !note.archived).map(note => [note.id, note.topicId]));
  if (!noteId) return questions.filter(question => { const linked = questionNoteIds(question).filter(id => topicOf.has(id)); return !linked.length || linked.some(id => plan.allowed(plan.domainOf(topicOf.get(id)))); });
  const direct = questions.filter(question => questionNoteIds(question).includes(noteId));
  if (direct.length) return direct;
  const topicId = topicOf.get(noteId);
  const folders = topicId ? [...getTopicAncestors(workspace.topics, topicId).map(topic => topic.id), topicId].slice(1).reverse() : [];
  for (const folder of folders) {
    const scope = getTopicDescendantIds(workspace.topics, folder);
    const near = questions.filter(question => questionNoteIds(question).some(id => scope.has(topicOf.get(id) ?? "")));
    if (near.length) return near;
  }
  return [];
}

/** A lesson to practise with: one of the entry being read, otherwise the next one of its Gebiet. */
function chooseLesson(workspace: Workspace, plan: ReadingPlan, reading: Reading | null): string | null {
  if (!reading) return null;
  const done = new Set((workspace.lessonResults ?? []).map(result => result.id)), open = (note: Note) => noteLessons(note).find(lesson => !lesson.uebung && !done.has(lesson.id))?.id;
  const own = plan.candidates.find(item => item.note.id === reading.noteId), first = own && open(own.note);
  if (first) return first;
  for (const { note } of plan.candidates.filter(item => item.domain === reading.domain && noteLessons(item.note).length).sort((a, b) => plan.byCurriculum(a.note, b.note))) { const next = open(note); if (next) return next; }
  return null;
}
export function dailyLesson(workspace: Workspace, lessonId: string | null | undefined) {
  if (lessonId) for (const note of workspace.notes) { const lesson = !note.archived && noteLessons(note).find(item => item.id === lessonId); if (lesson) return lesson; }
  return null;
}
const lessonDone = (workspace: Workspace, item: DailyPackage) => !!workspace.lessonResults?.some(result => result.id === item.lessonId && result.at >= item.startedAt);

/** The exercises of a package that are still to be answered. Those of entries that changed are left out. */
export function openExercises(workspace: Workspace, item: Pick<DailyPackage, "exercises" | "startedAt">): PracticeItem[] {
  if (!item.exercises?.length) return [];
  const records = exerciseRecords(workspace);
  return findPractice(workspace, item.exercises).filter(({ key }) => (records.get(key)?.at ?? "") < item.startedAt);
}
/** What to tap through: due and learned exercises of the Gebiet of the package, then of the rest of the focus. */
function chooseExercises(workspace: Workspace, plan: ReadingPlan, topicId: string | null, reading: Reading | null, short: boolean, now: number, without: string[]): PracticeItem[] {
  const topicOf = new Map(workspace.notes.map(note => [note.id, note.topicId])), count = short ? DAILY_SHORT_EXERCISES : DAILY_EXERCISES;
  const items = practiceItems(workspace).map(item => ({ item, domain: plan.domainOf(item.noteId ? topicOf.get(item.noteId) : null) })).filter(({ domain }) => plan.allowed(domain));
  const pick = (own: boolean, count: number) => choosePractice(workspace, items.filter(({ domain }) => !topicId || (domain === topicId) === own).map(({ item }) => item), { count, now, noteId: short ? null : reading?.noteId, without });
  const own = pick(true, count), chosen = topicId && own.length < count ? [...own, ...pick(false, count - own.length)] : own;
  return chosen.length >= ENOUGH_EXERCISES ? chosen : [];
}

export function proposeDailyPackage(workspace: Workspace, short: boolean, now: number, topicId = dailyTopicId(workspace, now)): DailyProposal | null {
  const plan = readingPlan(workspace, topicId);
  const next = chooseReading(workspace, plan, topicId, now);
  const reading = short || !next ? null : { noteId: next.noteId, section: next.section, sections: next.sections };
  const quiz = short ? { subject: null, questionIds: [] as string[] } : pickQuestions(workspace, questionPool(workspace, plan, reading?.noteId ?? null), reading?.noteId ?? null);
  const lessonId = short || quiz.questionIds.length ? null : chooseLesson(workspace, plan, next), lesson = dailyLesson(workspace, lessonId);
  const practice = chooseExercises(workspace, plan, topicId, next, short, now, quiz.questionIds.map(questionKey));
  const cards = practice.length ? { cardIds: [], newCards: 0 } : chooseCards(workspace, plan, topicId, next, short, now);
  if (!cards.cardIds.length && !practice.length && !reading && !quiz.questionIds.length) return null;
  const note = reading && workspace.notes.find(item => item.id === reading.noteId);
  const words = note ? readingWords(note, reading!) : 0;
  const minutes = Math.max(1, Math.round(cardMinutes(cards) + (reading ? minutesFor(words) : 0) + (lesson ? stepMinutes(lesson.schritte) : 0) + questionMinutes(quiz) + practiceMinutes(practice)));
  return { short, ...cards, reading, lessonId, ...quiz, exercises: practice.map(item => item.key), minutes };
}

/** The sections of a reading that still exist; packages of earlier versions name only one. */
export function readingSections(note: Note, reading: NonNullable<DailyPackage["reading"]>): NoteSection[] {
  const all = noteSections(note), keys = reading.sections ?? [reading.section], found = all.filter(section => keys.includes(section.key));
  return found.length ? found : all.slice(0, 1);
}
export const readingWords = (note: Note, reading: NonNullable<DailyPackage["reading"]>) => readingSections(note, reading).reduce((sum, section) => sum + section.words, 0);

function readingNote(workspace: Workspace, item: DailyPackage) {
  const note = item.reading ? workspace.notes.find(entry => entry.id === item.reading!.noteId) : undefined;
  return note && !note.archived && noteSections(note).length ? note : null;
}

function stageOf(workspace: Workspace, item: DailyPackage): Exclude<DailyStage, "ready"> {
  if (openRoundCards(workspace, item.id) > 0) return "cards";
  if (readingNote(workspace, item) && !item.readAt) return "read";
  if (dailyLesson(workspace, item.lessonId) && !lessonDone(workspace, item)) return "lesson";
  if (questionsOpen(workspace, item)) return "quiz";
  return openExercises(workspace, item).length ? "practice" : "done";
}

export function dailyPackageStatus(workspace: Workspace, now = Date.now()): DailyStatus {
  const today = tutorDate(now), nextTopicId = dailyTopicId(workspace, now);
  const latest = workspace.dailyPackage?.date === today ? workspace.dailyPackage : null;
  // Another topic chosen after the day was finished asks for one more package.
  const item = latest?.completedAt && workspace.dailyTopic && workspace.dailyTopic.updatedAt > latest.completedAt ? null : latest;
  const stage = item ? stageOf(workspace, item) : "ready";
  const open = stage !== "ready" && stage !== "done" ? item : null;
  const note = open ? readingNote(workspace, open) : null, sections = note ? readingSections(note, open!.reading!) : [];
  return {
    today, stage, package: item, note, nextTopicId, topicId: item ? packageTopicId(workspace, item) : nextTopicId,
    openTest: openTestBeside(workspace, item?.id),
    proposal: open ? null : proposeDailyPackage(workspace, false, now, nextTopicId),
    completedToday: learningDay(workspace, today).completed,
    remainingCards: open ? openRoundCards(workspace, open.id) : 0,
    section: sections[0] ?? null, sections,
  };
}

// Starting, reading and answering show at once and are saved in the background. Applying one of
// them to a state that already holds it changes nothing.
export function startDailyPackage(workspace: Workspace, id: string, short = false, now = Date.now(), focusId: string | null = null): Workspace {
  const today = tutorDate(now);
  const previous = workspace.dailyPackage;
  if (previous?.id === id) return workspace;
  if (previous?.date === today && stageOf(workspace, previous) !== "done") throw new Error("Setze zuerst dein offenes Paket fort.");
  const topicId = dailyTopicId(workspace, now);
  const proposal = proposeDailyPackage(workspace, short, now, topicId);
  if (!proposal) throw new Error("Für ein Paket fehlen gerade Notizen, Übungen und Karten.");
  const startedAt = new Date(now).toISOString();
  const day = learningDay(workspace, today);
  const item = dailyPackageSchema.parse({
    id, date: today, number: day.completed + 1, short, topicId, cardIds: proposal.cardIds, newCards: proposal.newCards, reading: proposal.reading, lessonId: proposal.lessonId, focusId: short ? null : focusId,
    subject: proposal.subject, questionIds: proposal.questionIds, exercises: proposal.exercises, startedAt, readAt: null, completedAt: null,
  });
  return {
    ...startRoundCards(workspace, { id, deck: DAILY_PACKAGE_DECK, cardIds: item.cardIds, startedAt }), dailyPackage: item,
    dailyPackageDays: withLearningDay(workspace, { ...day, newCards: day.newCards + proposal.newCards }),
    // The derived focus is kept, because any other card round moves the learning focus.
    dailyFocus: workspace.dailyFocus ?? dailyFocus(workspace),
  };
}

/** Takes a Gebiet into the focus or out of it. A package that is open stays as it is. */
export function setDailyFocus(workspace: Workspace, topicId: string, focused: boolean): Workspace {
  const focus = dailyFocus(workspace);
  if (focus.includes(topicId) === focused) return workspace;
  if (focused && !workspace.topics.some(topic => topic.id === topicId)) throw new Error("Dieses Gebiet gibt es nicht mehr.");
  return { ...workspace, dailyFocus: focused ? [...focus, topicId] : focus.filter(id => id !== topicId) };
}

/**
 * Chooses the Gebiet for today. An open package belongs to the previous topic and makes room:
 * its unseen new cards count again, answers already given stay in a finished round.
 */
export function setDailyTopic(workspace: Workspace, topicId: string | null, now = new Date()): Workspace {
  if (topicId !== null && !workspace.topics.some(topic => topic.id === topicId)) throw new Error("Dieses Gebiet gibt es nicht mehr.");
  const updatedAt = now.toISOString();
  if (workspace.dailyTopic?.topicId === topicId && workspace.dailyTopic.updatedAt === updatedAt) return workspace;
  const next: Workspace = { ...workspace, dailyTopic: { topicId, updatedAt } };
  const item = workspace.dailyPackage;
  if (!item || item.completedAt || item.date !== tutorDate(now)) return next;
  const unseen = new Set(workspace.cards.filter(card => card.reviews === 0).map(card => card.id));
  const released = item.cardIds.filter(id => unseen.has(id)).length;
  return {
    ...withoutDeck(next, DAILY_PACKAGE_DECK), dailyPackage: undefined, quizRuns: closedRuns(workspace, item.id, updatedAt),
    dailyPackageDays: workspace.dailyPackageDays?.map(day => day.date === item.date ? { ...day, newCards: Math.max(0, day.newCards - released) } : day),
  };
}

// Called in the same save as the step that may finish the package.
export function settleDailyPackage(workspace: Workspace, now = new Date()): Workspace {
  const item = workspace.dailyPackage;
  if (!item || item.completedAt || stageOf(workspace, item) !== "done") return workspace;
  const day = learningDay(workspace, tutorDate(now));
  return { ...workspace, dailyPackage: { ...item, completedAt: now.toISOString() }, dailyPackageDays: withLearningDay(workspace, { ...day, completed: day.completed + 1 }) };
}

export function markDailyReading(workspace: Workspace, packageId: string, now = new Date()): Workspace {
  const item = workspace.dailyPackage;
  if (item?.id !== packageId || !item.reading || item.readAt) return workspace;
  const readAt = now.toISOString();
  return settleDailyPackage({ ...workspace, dailyPackage: { ...item, readAt }, noteReads: withNoteReads(workspace, item.reading.noteId, item.reading.sections ?? [item.reading.section], readAt) }, now);
}

export const dailyLessonDone = (workspace: Workspace, item: DailyPackage | null) => !!item && lessonDone(workspace, item);

/** Records one exercise of the day; the last one closes the package if nothing else is left. */
export const answerDailyExercise = (workspace: Workspace, key: string, right: boolean, now = new Date()): Workspace => settleDailyPackage(recordExercises(workspace, [{ key, right }], now), now);

/** Records one answer to the questions of the day; the last one closes the package if nothing else is left. */
export function answerDailyQuestion(workspace: Workspace, packageId: string, runId: string, answer: QuizRun["answers"][number]): Workspace {
  const item = workspace.dailyPackage?.id === packageId ? workspace.dailyPackage : null;
  return settleDailyPackage(answerRoundQuestion(workspace, item, runId, answer), new Date(answer.answeredAt));
}
