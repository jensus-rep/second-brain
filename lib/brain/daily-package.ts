import type { DailyPackage, Flashcard, Note, QuizQuestion, QuizRun, Workspace } from "./model.ts";
import { DAILY_PACKAGE_DECK, dailyPackageSchema } from "./model.ts";
import { rootTopicId } from "./areas.ts";
import { activateFlashcardSession, flashcardSessionForCollection } from "./flashcard-decks.ts";
import { collectionItems, flashcardPriority, learningCollections } from "./learning-collections.ts";
import type { LearningAction } from "./learning-resume.ts";
import { tutorDate } from "./learning-tutor.ts";
import { questionNoteIds, withLearningNotes } from "./quiz-content.ts";
import { latestQuestionResults } from "./quiz-preparation.ts";
import { minutesFor, wordCount } from "./reading-time.ts";
import { getTopicAncestors, getTopicDescendantIds } from "./topics.ts";

export const DAILY_REVIEW_CARDS = 5;
export const DAILY_PACKAGE_CARDS = 8;
export const DAILY_NEW_CARDS = 3;
export const DAILY_SHORT_CARDS = 3;
// Every new card returns several times, so the limit spans all packages of a day.
export const NEW_CARDS_PER_DAY = 6;
export const DAILY_QUESTIONS = 3;
const MAX_QUIZ_RUNS = 200;
const MIN_SECTION_WORDS = 60;
const MAX_SECTION_WORDS = 750;

export type NoteSection = { key: string; title: string; content: string; words: number };
export type DailyProposal = {
  short: boolean; cardIds: string[]; newCards: number; reading: { noteId: string; section: string } | null;
  subject: string | null; questionIds: string[]; minutes: number;
};
export type DailyStage = "ready" | "cards" | "read" | "quiz" | "done";
export type DailyStatus = {
  today: string; stage: DailyStage; package: DailyPackage | null; proposal: DailyProposal | null;
  completedToday: number; remainingCards: number; section: NoteSection | null; note: Note | null;
  // A test started elsewhere; until it is finished the questions of the day have to wait.
  openTest: LearningAction | null;
  // The Gebiet of the day; null mixes all of them.
  topicId: string | null;
};

const plainHeading = (text: string) => text.replace(/[*_`]/g, "").trim().slice(0, 180);
const skippedHeading = /^(\d+[.)]?\s*)?(quellen|literatur|verwandte gebiete|weiterführend)/i;

function splitLongBlock(title: string, text: string): { title: string; text: string }[] {
  if (wordCount(text) <= MAX_SECTION_WORDS) return [{ title, text }];
  const parts: string[][] = [[]];
  let fenced = false, words = 0;
  for (const paragraph of text.split(/\n\s*\n/)) {
    const count = wordCount(paragraph);
    if (!fenced && words && words + count > MAX_SECTION_WORDS) { parts.push([]); words = 0; }
    parts.at(-1)!.push(paragraph);
    words += count;
    if ((paragraph.match(/^\s*(```|~~~)/gm)?.length ?? 0) % 2) fenced = !fenced;
  }
  return parts.map((part, index) => ({ title: parts.length > 1 ? `${title} (Teil ${index + 1})` : title, text: part.join("\n\n") }));
}

// A section is roughly three minutes of reading. Headings stay the stable key,
// so editing a paragraph does not make an already read section look new.
const sectionCache = new WeakMap<object, NoteSection[]>();
export function noteSections(note: Pick<Note, "content">): NoteSection[] {
  let sections = sectionCache.get(note);
  if (!sections) sectionCache.set(note, sections = readSections(note));
  return sections;
}

function readSections(note: Pick<Note, "content">): NoteSection[] {
  const blocks: { title: string; lines: string[] }[] = [{ title: "Einführung", lines: [] }];
  let fenced = false;
  for (const line of note.content.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const heading = fenced ? null : /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) blocks.push({ title: plainHeading(heading[1]), lines: [line] });
    else if (!(blocks.length === 1 && /^#\s/.test(line))) blocks.at(-1)!.lines.push(line);
  }
  const merged: { title: string; text: string }[] = [];
  let lead = "";
  for (const block of blocks) {
    const text = block.lines.join("\n").trim();
    if (!text || skippedHeading.test(block.title)) continue;
    if (!merged.length && wordCount(lead + " " + text) < MIN_SECTION_WORDS) { lead = lead ? `${lead}\n\n${text}` : text; continue; }
    if (merged.length && wordCount(text) < MIN_SECTION_WORDS) { merged.at(-1)!.text += "\n\n" + text; continue; }
    merged.push({ title: block.title, text: lead ? `${lead}\n\n${text}` : text });
    lead = "";
  }
  if (lead && !merged.length) merged.push({ title: "Einführung", text: lead });
  const seen = new Map<string, number>();
  return merged.flatMap(block => splitLongBlock(block.title, block.text)).map(block => {
    const count = (seen.get(block.title) ?? 0) + 1;
    seen.set(block.title, count);
    const key = (count > 1 ? `${block.title} (${count})` : block.title).slice(0, 200);
    return { key, title: block.title, content: block.text, words: wordCount(block.text) };
  });
}

/**
 * The Gebiet the package learns in; null mixes all of them. Until a topic was chosen the
 * learning focus decides, so the package follows the current preparation.
 */
export function dailyTopicId(workspace: Workspace): string | null {
  const chosen = workspace.dailyTopic;
  if (chosen?.topicId === null) return null;
  const saved = rootTopicId(workspace.topics, chosen?.topicId);
  if (saved) return saved;
  const focus = workspace.learningFocus?.collectionId;
  const collection = focus ? learningCollections(workspace).find(item => item.id === focus) : undefined;
  const counts = new Map<string, number>();
  for (const note of collection ? collectionItems(workspace, collection).notes : []) {
    const root = rootTopicId(workspace.topics, note.topicId);
    if (root) counts.set(root, (counts.get(root) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function domains(workspace: Workspace) {
  const cache = new Map<string, string>();
  return (topicId: string | null) => {
    if (!topicId) return "::ohne";
    if (!cache.has(topicId)) cache.set(topicId, getTopicAncestors(workspace.topics, topicId)[0]?.id ?? topicId);
    return cache.get(topicId)!;
  };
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

function dayEntry(workspace: Workspace, date: string) {
  return workspace.dailyPackageDays?.find(day => day.date === date) ?? { date, completed: 0, newCards: 0 };
}

function chooseCards(workspace: Workspace, plan: ReadingPlan, topicId: string | null, reading: Reading | null, short: boolean, now: number) {
  const notes = new Map(workspace.notes.map(note => [note.id, note]));
  const domainOf = (card: Flashcard) => plan.domainOf(card.noteId ? notes.get(card.noteId)?.topicId ?? null : null);
  const active = workspace.cards.filter(card => !card.noteId || notes.get(card.noteId)?.archived === false);
  const priority = (card: Flashcard) => flashcardPriority(card) ?? 2;
  // Cards that are not due yet stay out: rating one would push its interval up early.
  const reviews = active.filter(card => card.reviews > 0 && (Date.parse(card.dueAt) <= now || card.intervalDays === 0)).sort((a, b) =>
    Number(b.intervalDays === 0) - Number(a.intervalDays === 0) || priority(a) - priority(b) || a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id));
  const today = tutorDate(now);

  // New cards follow the reading: first the note being read, then the rest of
  // its field in curriculum order, only then anything else.
  const room = Math.max(0, NEW_CARDS_PER_DAY - dayEntry(workspace, today).newCards);
  const tier = (card: Flashcard) => reading && card.noteId === reading.noteId ? 0 : reading && domainOf(card) === reading.domain ? 1 : 2;
  const noteOrder = (a: Flashcard, b: Flashcard) => {
    const left = a.noteId ? notes.get(a.noteId) : undefined, right = b.noteId ? notes.get(b.noteId) : undefined;
    return !left || !right ? Number(!left) - Number(!right) : plan.byCurriculum(left, right);
  };
  const fresh = active.filter(card => card.reviews === 0).sort((a, b) =>
    tier(a) - tier(b) || noteOrder(a, b) || priority(a) - priority(b) || a.id.localeCompare(b.id));
  const limit = short ? DAILY_SHORT_CARDS : DAILY_PACKAGE_CARDS;

  // One Gebiet: its due and new cards first, due cards from the others fill the rest.
  if (topicId) {
    const own = reviews.filter(card => domainOf(card) === topicId).slice(0, Math.min(limit, DAILY_REVIEW_CARDS));
    const added = fresh.filter(card => domainOf(card) === topicId).slice(0, Math.min(room, limit - own.length, own.length ? DAILY_NEW_CARDS : DAILY_REVIEW_CARDS));
    const others = interleave(reviews.filter(card => domainOf(card) !== topicId), domainOf).slice(0, limit - own.length - added.length);
    return { cardIds: [...own, ...added, ...others].map(card => card.id), newCards: added.length };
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

type Reading = { noteId: string; section: string; domain: string };
type ReadingPlan = ReturnType<typeof readingPlan>;
const NO_RANK = Number.MAX_SAFE_INTEGER;
const generatedCollection = /^learning-(subject|topic)-|^learning-unassigned$/;
const sectionKey = (noteId: string, section: string) => JSON.stringify([noteId, section]);

// Curriculum order: script chapters first, then hand-made learning collections.
// Generated fallback collections only mirror storage order and are left out.
function curriculumRank(workspace: Workspace) {
  const order = new Map<string, number>();
  const add = (noteId: string) => { if (!order.has(noteId)) order.set(noteId, order.size); };
  for (const script of workspace.scripts ?? []) for (const chapter of script.chapters) chapter.sources.forEach(source => add(source.noteId));
  for (const collection of learningCollections(workspace)) if (!generatedCollection.test(collection.id)) collection.noteIds.forEach(add);
  return (noteId: string) => order.get(noteId) ?? NO_RANK;
}

function readingPlan(workspace: Workspace) {
  const domainOf = domains(workspace);
  const rank = curriculumRank(workspace);
  const candidates = workspace.notes.filter(note => !note.archived && !note.title.startsWith("Quellen") && !note.tags.includes("quellen"))
    .map(note => ({ note, sections: noteSections(note), domain: domainOf(note.topicId) })).filter(item => item.sections.length);
  const byCurriculum = (a: Note, b: Note) => rank(a.id) - rank(b.id) || a.title.localeCompare(b.title, "de") || a.id.localeCompare(b.id);
  const read = new Set((workspace.noteReads ?? []).map(entry => sectionKey(entry.noteId, entry.section)));
  return { domainOf, byCurriculum, candidates, read, noteDomain: new Map(candidates.map(item => [item.note.id, item.domain])) };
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

function chooseReading(workspace: Workspace, plan: ReadingPlan, topicId: string | null, now: number): Reading | null {
  const { candidates } = plan;
  if (!candidates.length) return null;
  const isRead = (note: Note, key: string) => plan.read.has(sectionKey(note.id, key));
  const started = new Set((workspace.noteReads ?? []).map(read => read.noteId));
  for (const domain of domainOrder(workspace, plan, topicId, now)) {
    const unread = candidates.filter(item => item.domain === domain && item.sections.some(section => !isRead(item.note, section.key)));
    // A note that was started is finished before the next one begins.
    const pick = unread.sort((a, b) => Number(started.has(b.note.id)) - Number(started.has(a.note.id)) || plan.byCurriculum(a.note, b.note))[0];
    if (pick) return { noteId: pick.note.id, section: pick.sections.find(section => !isRead(pick.note, section.key))!.key, domain };
  }
  const readAt = new Map((workspace.noteReads ?? []).map(read => [sectionKey(read.noteId, read.section), read.readAt]));
  const oldest = candidates.flatMap(item => item.sections.map(section => ({ noteId: item.note.id, section: section.key, domain: item.domain, at: readAt.get(sectionKey(item.note.id, section.key)) ?? "" })))
    .sort((a, b) => a.at.localeCompare(b.at))[0];
  return { noteId: oldest.noteId, section: oldest.section, domain: oldest.domain };
}

function hasRoomForRun(workspace: Workspace) {
  return workspace.quizRuns.length < MAX_QUIZ_RUNS || workspace.quizRuns.some(run => run.dailyPackageId && run.finishedAt);
}

// Daily runs would otherwise use up the shared round limit within months. Only
// older daily rounds make room; rounds started elsewhere are never removed.
export function withRoomForDailyRun(workspace: Workspace): Workspace {
  if (workspace.quizRuns.length < MAX_QUIZ_RUNS) return workspace;
  const oldest = workspace.quizRuns.filter(run => run.dailyPackageId && run.finishedAt).sort((a, b) => a.startedAt.localeCompare(b.startedAt))[0];
  return oldest ? { ...workspace, quizRuns: workspace.quizRuns.filter(run => run.id !== oldest.id) } : workspace;
}

// Questions belong to the reading: those on the same entry, otherwise those from the nearest
// folder that has some. The Gebiet itself is too wide, a text in one language would bring tasks
// in another. Without a match the package has no questions.
function questionPool(workspace: Workspace, noteId: string | null): QuizQuestion[] {
  const questions = workspace.quizQuestions;
  if (!noteId) return questions;
  const direct = questions.filter(question => questionNoteIds(question).includes(noteId));
  if (direct.length) return direct;
  const topicOf = new Map(workspace.notes.filter(note => !note.archived).map(note => [note.id, note.topicId]));
  const topicId = topicOf.get(noteId);
  const folders = topicId ? [...getTopicAncestors(workspace.topics, topicId).map(topic => topic.id), topicId].slice(1).reverse() : [];
  for (const folder of folders) {
    const scope = getTopicDescendantIds(workspace.topics, folder);
    const near = questions.filter(question => questionNoteIds(question).some(id => scope.has(topicOf.get(id) ?? "")));
    if (near.length) return near;
  }
  return [];
}

function chooseQuestions(workspace: Workspace, noteId: string | null) {
  const pool = hasRoomForRun(workspace) ? questionPool(workspace, noteId) : [];
  if (!pool.length) return { subject: null, questionIds: [] };
  const latest = latestQuestionResults(pool, workspace.quizRuns);
  // What was read or answered before comes first, then the weakest result.
  const read = new Set([noteId, ...(workspace.noteReads ?? []).map(entry => entry.noteId)]);
  const known = (question: QuizQuestion) => latest.has(question.id) || questionNoteIds(question).some(id => read.has(id));
  const rank = (question: QuizQuestion) => { const result = latest.get(question.id); return !result ? 1 : result.correct ? 2 : 0; };
  const order = (a: QuizQuestion, b: QuizQuestion) => Number(known(b)) - Number(known(a)) || rank(a) - rank(b) ||
    (latest.get(a.id)?.answeredAt ?? "").localeCompare(latest.get(b.id)?.answeredAt ?? "") || a.difficulty - b.difficulty || a.id.localeCompare(b.id);
  const sorted = [...pool].sort(order), subject = sorted[0].subject;
  return { subject, questionIds: sorted.filter(question => question.subject === subject).slice(0, DAILY_QUESTIONS).map(question => question.id) };
}

export function proposeDailyPackage(workspace: Workspace, short: boolean, now: number, topicId = dailyTopicId(workspace)): DailyProposal | null {
  const plan = readingPlan(workspace);
  const next = chooseReading(workspace, plan, topicId, now);
  const cards = chooseCards(workspace, plan, topicId, next, short, now);
  const reading = short || !next ? null : { noteId: next.noteId, section: next.section };
  const quiz = short ? { subject: null, questionIds: [] as string[] } : chooseQuestions(workspace, reading?.noteId ?? null);
  if (!cards.cardIds.length && !reading && !quiz.questionIds.length) return null;
  const note = reading && workspace.notes.find(item => item.id === reading.noteId);
  const words = note ? noteSections(note).find(section => section.key === reading!.section)?.words ?? 0 : 0;
  const minutes = Math.max(1, Math.round(cards.cardIds.length * 0.5 + (reading ? minutesFor(words) : 0) + quiz.questionIds.length * 0.7));
  return { short, ...cards, reading, ...quiz, minutes };
}

function remainingCards(workspace: Workspace, item: DailyPackage) {
  const session = flashcardSessionForCollection(workspace, DAILY_PACKAGE_DECK);
  if (session?.id !== item.id) return 0;
  const cards = new Map(workspace.cards.map(card => [card.id, card]));
  return session.queue.slice(session.index).filter(entry => { const card = cards.get(entry.id); return card && card.reviews === entry.reviews && card.dueAt === entry.dueAt; }).length;
}

/** The questions of a package: as its round holds them, before the first answer the current ones. Null without any. */
export function dailyQuestions(workspace: Workspace, plan: { id?: string; subject: string | null; questionIds: string[] }): { run: QuizRun | null; questions: QuizQuestion[] } | null {
  const run = plan.id ? workspace.quizRuns.find(entry => entry.dailyPackageId === plan.id) : undefined;
  if (run) return { run, questions: run.questions };
  const questions = plan.questionIds.flatMap(id => workspace.quizQuestions.find(question => question.id === id && question.subject === plan.subject) ?? []);
  return questions.length && questions.length === plan.questionIds.length && hasRoomForRun(workspace) ? { run: null, questions } : null;
}

function readingNote(workspace: Workspace, item: DailyPackage) {
  const note = item.reading ? workspace.notes.find(entry => entry.id === item.reading!.noteId) : undefined;
  return note && !note.archived && noteSections(note).length ? note : null;
}

function stageOf(workspace: Workspace, item: DailyPackage): Exclude<DailyStage, "ready"> {
  if (remainingCards(workspace, item) > 0) return "cards";
  if (readingNote(workspace, item) && !item.readAt) return "read";
  const quiz = dailyQuestions(workspace, item);
  return quiz && !quiz.run?.finishedAt ? "quiz" : "done";
}

export function dailyPackageStatus(workspace: Workspace, now = Date.now()): DailyStatus {
  const today = tutorDate(now), topicId = dailyTopicId(workspace);
  const latest = workspace.dailyPackage?.date === today ? workspace.dailyPackage : null;
  // Another topic chosen after the day was finished asks for one more package.
  const item = latest?.completedAt && workspace.dailyTopic && workspace.dailyTopic.updatedAt > latest.completedAt ? null : latest;
  const stage = item ? stageOf(workspace, item) : "ready";
  const open = stage !== "ready" && stage !== "done" ? item : null;
  const openRun = workspace.quizRuns.find(run => !run.finishedAt && (!item || run.dailyPackageId !== item.id));
  const note = open ? readingNote(workspace, open) : null;
  return {
    today, stage, package: item, note, topicId,
    openTest: openRun ? { kind: "resume-quiz", collectionId: openRun.collectionId ?? null, runId: openRun.id } : null,
    proposal: open ? null : proposeDailyPackage(workspace, false, now, topicId),
    completedToday: dayEntry(workspace, today).completed,
    remainingCards: open ? remainingCards(workspace, open) : 0,
    section: note ? noteSections(note).find(section => section.key === open!.reading!.section) ?? noteSections(note)[0] ?? null : null,
  };
}

// Starting, reading and answering show at once and are saved in the background. Applying one of
// them to a state that already holds it changes nothing.
export function startDailyPackage(workspace: Workspace, id: string, short = false, now = Date.now()): Workspace {
  const today = tutorDate(now);
  const previous = workspace.dailyPackage;
  if (previous?.id === id) return workspace;
  if (previous?.date === today && stageOf(workspace, previous) !== "done") throw new Error("Setze zuerst dein offenes Paket fort.");
  const topicId = dailyTopicId(workspace);
  const proposal = proposeDailyPackage(workspace, short, now, topicId);
  if (!proposal) throw new Error("Für ein Paket fehlen gerade Karten, Notizen und Testaufgaben.");
  const startedAt = new Date(now).toISOString();
  const entry = dayEntry(workspace, today);
  const item = dailyPackageSchema.parse({
    id, date: today, number: entry.completed + 1, short, cardIds: proposal.cardIds, newCards: proposal.newCards, reading: proposal.reading,
    subject: proposal.subject, questionIds: proposal.questionIds, startedAt, readAt: null, completedAt: null,
  });
  const days = [...(workspace.dailyPackageDays ?? []).filter(day => day.date !== today), { ...entry, newCards: entry.newCards + proposal.newCards }]
    .sort((a, b) => a.date.localeCompare(b.date)).slice(-800);
  const cards = new Map(workspace.cards.map(card => [card.id, card]));
  const updated = item.cardIds.length
    ? activateFlashcardSession(workspace, { id, collectionId: DAILY_PACKAGE_DECK, mode: "all", index: 0, startedAt, updatedAt: startedAt,
      queue: item.cardIds.map(cardId => ({ id: cardId, reviews: cards.get(cardId)!.reviews, dueAt: cards.get(cardId)!.dueAt })) })
    : { ...workspace,
      ...(workspace.flashcardSession?.collectionId === DAILY_PACKAGE_DECK ? { flashcardSession: null } : {}),
      ...(workspace.pausedFlashcardSessions ? { pausedFlashcardSessions: workspace.pausedFlashcardSessions.filter(session => session.collectionId !== DAILY_PACKAGE_DECK) } : {}) };
  // The derived topic is kept, because any other card round moves the learning focus.
  return { ...updated, dailyPackage: item, dailyPackageDays: days, dailyTopic: workspace.dailyTopic ?? { topicId, updatedAt: startedAt } };
}

/**
 * Chooses the Gebiet of the day. An open package belongs to the previous topic and makes room:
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
    ...next, dailyPackage: undefined,
    dailyPackageDays: workspace.dailyPackageDays?.map(day => day.date === item.date ? { ...day, newCards: Math.max(0, day.newCards - released) } : day),
    flashcardSession: workspace.flashcardSession?.collectionId === DAILY_PACKAGE_DECK ? null : workspace.flashcardSession,
    pausedFlashcardSessions: workspace.pausedFlashcardSessions?.filter(session => session.collectionId !== DAILY_PACKAGE_DECK),
    quizRuns: workspace.quizRuns.flatMap(run => {
      if (run.dailyPackageId !== item.id || run.finishedAt) return [run];
      const questions = run.questions.filter(question => run.answers.some(answer => answer.questionId === question.id));
      return questions.length ? [{ ...run, questions, finishedAt: now.toISOString() }] : [];
    }),
  };
}

// Called in the same save as the step that may finish the package.
export function settleDailyPackage(workspace: Workspace, now = new Date()): Workspace {
  const item = workspace.dailyPackage;
  if (!item || item.completedAt || stageOf(workspace, item) !== "done") return workspace;
  const date = tutorDate(now);
  const entry = dayEntry(workspace, date);
  return { ...workspace, dailyPackage: { ...item, completedAt: now.toISOString() },
    dailyPackageDays: [...(workspace.dailyPackageDays ?? []).filter(day => day.date !== date), { ...entry, completed: entry.completed + 1 }]
      .sort((a, b) => a.date.localeCompare(b.date)).slice(-800) };
}

export function markDailyReading(workspace: Workspace, packageId: string, now = new Date()): Workspace {
  const item = workspace.dailyPackage;
  if (item?.id !== packageId || !item.reading || item.readAt) return workspace;
  const readAt = now.toISOString();
  return settleDailyPackage({ ...workspace, dailyPackage: { ...item, readAt },
    noteReads: [...(workspace.noteReads ?? []), { noteId: item.reading.noteId, section: item.reading.section, readAt }].slice(-1000) }, now);
}

/**
 * Records one answer to the questions of the day. The first one opens their round, the last one
 * closes it and with it, if nothing else is left, the package.
 */
export function answerDailyQuestion(workspace: Workspace, packageId: string, runId: string, answer: QuizRun["answers"][number]): Workspace {
  const item = workspace.dailyPackage;
  const quiz = item?.id === packageId ? dailyQuestions(workspace, item) : null;
  if (!item || !quiz?.questions.some(question => question.id === answer.questionId)) throw new Error("Deine Runde hat sich geändert. Öffne sie erneut unter „Heute“.");
  if (quiz.run?.finishedAt || quiz.run?.answers.some(entry => entry.questionId === answer.questionId)) return workspace;
  if (!quiz.run && workspace.quizRuns.some(run => !run.finishedAt)) throw new Error("Bitte die laufende Testrunde zuerst beenden.");
  const run: QuizRun = quiz.run ?? {
    id: runId, subject: item.subject!, mode: "practice", dailyPackageId: item.id, startedAt: answer.answeredAt, deadlineAt: null, finishedAt: null,
    questions: quiz.questions.map(question => withLearningNotes(question, workspace.notes)), answers: [],
  };
  const answers = [...run.answers, answer];
  const complete = run.questions.every(question => answers.some(entry => entry.questionId === question.id));
  const next = { ...run, answers, finishedAt: complete ? answer.answeredAt : null };
  const quizRuns = quiz.run ? workspace.quizRuns.map(entry => entry.id === run.id ? next : entry) : [...withRoomForDailyRun(workspace).quizRuns, next];
  return settleDailyPackage({ ...workspace, quizRuns }, new Date(answer.answeredAt));
}

/**
 * The package as if its cards were through, shown while the last rating is still being saved.
 * Never stored: the rating itself closes the card round.
 */
export function withoutDailyCards(workspace: Workspace, packageId: string, now = new Date()): Workspace {
  const session = flashcardSessionForCollection(workspace, DAILY_PACKAGE_DECK);
  if (session?.id !== packageId) return workspace;
  return settleDailyPackage({
    ...workspace, flashcardSession: workspace.flashcardSession?.id === packageId ? null : workspace.flashcardSession,
    pausedFlashcardSessions: workspace.pausedFlashcardSessions?.filter(entry => entry.id !== packageId),
  }, now);
}
