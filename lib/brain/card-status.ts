import type { Flashcard, Workspace } from "./model.ts";
import { SECURE_INTERVAL_DAYS } from "./progress.ts";

/** How far a set of cards is: never seen, secure, and due among those already reviewed. */
export type CardStatus = { cards: number; fresh: number; secure: number; due: number };
export const NO_CARDS: CardStatus = { cards: 0, fresh: 0, secure: 0, due: 0 };

/** A card nobody has seen yet is new, not due. */
export const isDue = (card: Pick<Flashcard, "reviews" | "dueAt">, now: number) => card.reviews > 0 && Date.parse(card.dueAt) <= now;

export function cardStatus(cards: Flashcard[], now: number): CardStatus {
  const result = { ...NO_CARDS };
  for (const card of cards) count(result, card, now);
  return result;
}

export const sumStatus = (parts: CardStatus[]): CardStatus => parts.reduce((sum, part) => ({ cards: sum.cards + part.cards, fresh: sum.fresh + part.fresh, secure: sum.secure + part.secure, due: sum.due + part.due }), NO_CARDS);

function count(status: CardStatus, card: Flashcard, now: number) {
  status.cards++;
  if (!card.reviews) status.fresh++;
  else if (card.intervalDays >= SECURE_INTERVAL_DAYS) status.secure++;
  if (isDue(card, now)) status.due++;
}

/** Card status per entry and per topic, a topic including everything below it. Cards of archived entries stay out of the topics. */
export function cardStatusIndex(workspace: Pick<Workspace, "notes" | "cards" | "topics">, now: number) {
  const parents = new Map(workspace.topics.map(topic => [topic.id, topic.parentId ?? null]));
  const notes = new Map(workspace.notes.map(note => [note.id, note]));
  const byNote = new Map<string, CardStatus>(), byTopic = new Map<string, CardStatus>(), chains = new Map<string, string[]>();
  const entry = (map: Map<string, CardStatus>, id: string) => {
    let status = map.get(id);
    if (!status) map.set(id, status = { ...NO_CARDS });
    return status;
  };
  const chain = (topicId: string) => {
    let ids = chains.get(topicId);
    if (!ids) {
      ids = [];
      for (let id: string | null | undefined = topicId; id && parents.has(id) && !ids.includes(id); id = parents.get(id)) ids.push(id);
      chains.set(topicId, ids);
    }
    return ids;
  };
  for (const card of workspace.cards) {
    const note = card.noteId ? notes.get(card.noteId) : undefined;
    if (!note) continue;
    count(entry(byNote, note.id), card, now);
    if (!note.archived && note.topicId) for (const id of chain(note.topicId)) count(entry(byTopic, id), card, now);
  }
  return { ofNote: (id: string) => byNote.get(id) ?? NO_CARDS, ofTopic: (id: string) => byTopic.get(id) ?? NO_CARDS };
}
export type CardStatusIndex = ReturnType<typeof cardStatusIndex>;

const REVIEW_ROUND = 20, NEW_ROUND = 10;
export type StudyRound = { kind: "due" | "new" | "ahead"; ids: string[]; available: number };

/** A round from these cards: what is due, otherwise what is new, otherwise what comes back next. */
export function studyRound(cards: Flashcard[], now: number, kind?: StudyRound["kind"]): StudyRound | null {
  const due = cards.filter(card => isDue(card, now)), fresh = cards.filter(card => !card.reviews);
  const chosen = kind ?? (due.length ? "due" : fresh.length ? "new" : "ahead"), pool = { due, new: fresh, ahead: cards }[chosen];
  if (!pool.length) return null;
  // New cards keep the order of the collection, all others come back by date.
  const ordered = chosen === "new" ? pool : [...pool].sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id));
  return { kind: chosen, ids: ordered.slice(0, chosen === "new" ? NEW_ROUND : REVIEW_ROUND).map(card => card.id), available: pool.length };
}
