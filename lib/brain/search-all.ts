import type { Flashcard, Note, Script, ScriptChapter, Topic, Workspace } from "./model.ts";
import { answerParts } from "./answer-parts.ts";
import { parseVocabulary } from "./vocabulary.ts";

/** Lower case without accents, one character for one, so a hit can be marked in the original text. */
export const fold = (text: string) => text.toLocaleLowerCase("de").normalize("NFD").replace(/\p{M}/gu, "");
export const searchTerms = (query: string) => fold(query).trim().split(/\s+/).filter(Boolean);

/** Markdown as a reader sees it in one line: without syntax, pictures, diagrams and code. */
export function plainText(markdown: string): string {
  return markdown.normalize("NFC")
    .replace(/(```|~~~)[\s\S]*?(\1|$)/g, " ").replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s*\|?[\s:|-]+\|\s*$/gm, " ").replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+)/gm, "")
    .replace(/\*\*|`/g, "").replace(/(^|[^\p{L}\p{N}_])_([^_\n]+)_(?![\p{L}\p{N}_])/gu, "$1$2").replace(/(^|[^\p{L}\p{N}*])\*([^*\s][^*\n]*)\*(?![\p{L}\p{N}*])/gu, "$1$2")
    .replace(/\|/g, " ").replace(/\\([#*_`>|[\]])/g, "$1").replace(/\s+/g, " ").trim();
}

/** Prompt and answer of a card in one line each; a language card answers with its sentence. */
export function cardText(card: Pick<Flashcard, "question" | "answer">): { question: string; answer: string } {
  const vocabulary = parseVocabulary(card.answer), parts = vocabulary ? null : answerParts(card.answer);
  const question = plainText(card.question);
  return { question: question || card.question.trim(), answer: vocabulary ? vocabulary.satz : plainText(parts!.core) || plainText(card.answer) };
}

// Addresses of pictures and links are no text; diagrams and tables stay searchable, a figure with its words only.
const figureWords = (block: string) => block.replace(/"(?:[a-z]+"\s*:|(?:kreis|kasten|linie|pfeil|bogen|pfad|mensch|nummer) [^"]*")/g, " ").replace(/"text [\d.-]+ [\d.-]+ (?:links|mitte|rechts) [\d.]+ (?:fett |normal )?/g, '"').replace(/```schaubild\s*\{\s*"[a-z]+"/, " ");
/** A lesson is found by its title and its goal; its exercises repeat the entry. */
const lessonWords = (block: string) => ` ${[...block.matchAll(/"(?:titel|ziel)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)].slice(0, 2).map(match => match[1]).join(" ")} `;
const words = (markdown: string) => fold(markdown.replace(/^```lektion\b[\s\S]*?^```/gm, lessonWords).replace(/^```schaubild\b[\s\S]*?^```/gm, figureWords).replace(/\]\([^)\s]*/g, "] "));
type Prepared = { title: string; lead: string; text: string };
const prepared = new WeakMap<object, Prepared>();
function prepare<T extends object>(item: T, texts: (item: T) => Prepared): Prepared {
  let result = prepared.get(item);
  if (!result) prepared.set(item, result = texts(item));
  return result;
}
const ofNote = (note: Note) => prepare(note, ({ title, summary, tags, content }) => ({ title: fold(title), lead: fold([title, summary, ...tags].join(" ")), text: words(content) }));
const ofCard = (card: Flashcard) => prepare(card, ({ question, answer }) => ({ title: words(question), lead: "", text: words(answer) }));
const ofChapter = (chapter: ScriptChapter) => prepare(chapter, ({ title, content }) => ({ title: fold(title), lead: "", text: words(content) }));

/** Every term must occur; the start of the text and of a word counts more than the middle of one. */
function points(text: string, terms: string[], full: number, start: number, inside: number): number {
  let sum = 0;
  for (const term of terms) {
    let at = text.indexOf(term);
    if (at < 0) return 0;
    if (text === term) { sum += full; continue; }
    if (at === 0) { sum += start; continue; }
    while (at > 0 && /[\p{L}\p{N}]/u.test(text[at - 1])) at = text.indexOf(term, at + 1);
    sum += at > 0 ? (start + inside) / 2 : inside;
  }
  return sum;
}

function ranked<T>(items: T[], score: (item: T) => number, tie: (a: T, b: T) => number): T[] {
  return items.map(item => ({ item, score: score(item) })).filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || tie(a.item, b.item)).map(entry => entry.item);
}

export type ChapterHit = { script: Script; chapter: ScriptChapter; index: number };
export type SearchResult = { topics: Topic[]; notes: Note[]; cards: Flashcard[]; chapters: ChapterHit[]; tags: { tag: string; notes: number }[] };

/** One search over folders, entries, cards and script chapters, best match first. Archived entries and their cards stay out. */
export function searchAll(workspace: Workspace, query: string): SearchResult {
  const terms = searchTerms(query);
  if (!terms.length) return { topics: [], notes: [], cards: [], chapters: [], tags: [] };
  const notes = workspace.notes.filter(note => !note.archived);
  const archived = new Set(workspace.notes.filter(note => note.archived).map(note => note.id));
  const tags = new Map<string, number>();
  for (const note of notes) for (const tag of note.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
  const chapters = (workspace.scripts ?? []).flatMap(script => script.chapters.map((chapter, index) => ({ script, chapter, index })));
  return {
    topics: ranked(workspace.topics, topic => points(fold(topic.title), terms, 100, 60, 40), (a, b) => Number(!!a.parentId) - Number(!!b.parentId) || a.title.length - b.title.length),
    notes: ranked(notes, note => {
      const { title, lead, text } = ofNote(note);
      return points(title, terms, 100, 60, 40) || points(lead, terms, 30, 25, 20) || points(lead + " " + text, terms, 9, 8, 6);
    }, (a, b) => a.title.length - b.title.length || b.updatedAt.localeCompare(a.updatedAt)),
    cards: ranked(workspace.cards.filter(card => !card.noteId || !archived.has(card.noteId)), card => {
      const { title, text } = ofCard(card);
      return points(title, terms, 40, 30, 20) || points(title + " " + text, terms, 9, 8, 6);
    }, (a, b) => a.question.length - b.question.length || a.id.localeCompare(b.id)),
    chapters: ranked(chapters, ({ chapter }) => {
      const { title, text } = ofChapter(chapter);
      return points(title, terms, 40, 30, 20) || points(title + " " + text, terms, 9, 8, 6);
    }, (a, b) => a.script.title.localeCompare(b.script.title, "de") || a.index - b.index),
    tags: ranked([...tags].map(([tag, count]) => ({ tag, notes: count })), ({ tag }) => points(fold(tag), terms, 100, 60, 0), (a, b) => b.notes - a.notes || a.tag.localeCompare(b.tag, "de")),
  };
}

const firstHit = (text: string, terms: string[]) => { const folded = fold(text); return Math.min(...terms.map(term => folded.indexOf(term)).filter(at => at >= 0)); };

/** The part of the text around the first hit; the fallback when the hit lies in a picture or diagram. */
export function excerpt(text: string, terms: string[], fallback = text): string {
  const at = firstHit(text, terms);
  if (!Number.isFinite(at)) return fallback;
  return at < 60 ? text : "… " + text.slice(text.lastIndexOf(" ", at - 40) + 1);
}

/** Splits a text into plain and matching pieces for marking. */
export function markHits(text: string, terms: string[]): { text: string; hit: boolean }[] {
  const source = text.normalize("NFC"), folded = fold(source), marked = new Array<boolean>(source.length).fill(false);
  if (folded.length === source.length) for (const term of terms) {
    if (term.length < 2) continue;
    for (let at = folded.indexOf(term); at >= 0; at = folded.indexOf(term, at + term.length)) marked.fill(true, at, at + term.length);
  }
  const parts: { text: string; hit: boolean }[] = [];
  for (let index = 0; index < source.length; index++) {
    const last = parts.at(-1);
    if (last && last.hit === marked[index]) last.text += source[index];
    else parts.push({ text: source[index], hit: marked[index] });
  }
  return parts;
}
