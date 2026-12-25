import type { Workspace } from "./model.ts";
import { languageAreas } from "./languages.ts";
import type { TreeNode } from "./glossary.ts";
import { normalized, vocabularyOf, type Language } from "./vocabulary.ts";

// What can be heard: the words of a language, known from its cards and from entries that name a
// meaning beside them. Entries mix both languages, so only what is known here gets a voice.

export type Phrase = { text: string; meaning: string };
export type Lexicon = { language: Language; words: Set<string>; meanings: Map<string, string> };

const quoted = /[„"“«][^„“”"»]*[“”"»]/g, placeholder = /\[[^\]]*\]|_{2,}|…/g;
const speaker = /^\p{Lu}\p{L}{0,8}\s?:\s+/u, numeral = /^([\d.]+)\s+(?=\p{L})/u;
/** What a voice should say of a phrase: no gaps, no brackets, neither the name of who speaks nor the figure before a number word. */
export const speakable = (text: string) => text.replace(speaker, "").replace(numeral, "").replace(/\[[^\]]*\]|_{2,}/g, " ").replace(/\s+/g, " ").trim();
export const wordsOf = (text: string): string[] => normalized(text.replace(placeholder, " ").replace(/[()/|]/g, " ")).split(" ").filter(word => /\p{L}/u.test(word));
export const hasGap = (text: string) => text.search(placeholder) >= 0;

// „17. Oktober“ is one sentence, not two.
export const sentencesOf = (text: string): string[] => text.match(/(?:\d\.(?=\s)|[^.!?…]|[.!?…](?=\S))+(?:[.!?…]+|$)/g)?.map(part => part.trim()).filter(Boolean) ?? [];
/** The meaning beside a phrase has as many sentences as the phrase; what follows explains something else. */
function meaningOf(text: string, rest: string): string {
  const full = /[.!?]$/.test(text), clean = rest.replace(/[_`]/g, "").replace(/\s+/g, " ").split(/;| – /)[0];
  const meaning = sentencesOf(clean).slice(0, Math.max(1, sentencesOf(text).length)).join(" ").replace(full ? /[\s,:]+$/ : /[\s,:.]+$/, "").slice(0, 160);
  // Beside a whole sentence stands a whole sentence; anything else is the text around it going on.
  return full && !/^[\p{Lu}\d„"(]/u.test(meaning) ? "" : meaning;
}

const marked = /(\*{1,2})(?!\s)([^*\n]+?)\1(?:\s*\([^)\n]*\))?\s*(–|=|\|)\s*([^|\n]+)/g;
/** Phrases an entry explains itself: „*kata* = Wort“, „**Permisi.** – Entschuldigung.“ or two cells of a table. */
export function phrasesOf(markdown: string): Phrase[] {
  const found = new Map<string, Phrase>();
  const keep = (text: string, meaning: string) => { const key = normalized(text); if (key && !found.has(key)) found.set(key, { text, meaning }); };
  for (const line of markdown.replace(/```[\s\S]*?```/g, "").split("\n")) {
    // „**5 cinq**“ explains itself.
    for (const [, , number, word] of line.matchAll(/(\*{1,2})(\d[\d.]*)\s+(\p{L}[^*]*)\1/gu)) keep(word.trim(), number);
    marked.lastIndex = 0;
    for (let match = marked.exec(line); match; match = marked.exec(line)) {
      // The meaning may hold the next phrase, so the search goes on right behind the sign.
      marked.lastIndex = match.index + match[0].length - match[4].length;
      const text = speakable(match[2]), rest = match[3] === "=" ? match[4].split(/\s/.test(text) ? /\*/ : /[,*]/)[0] : match[4].startsWith("*") ? "" : match[4].split(/\*/)[0];
      const meaning = meaningOf(text, rest);
      if (/\p{L}/u.test(meaning)) keep(text, meaning);
    }
  }
  return [...found.values()];
}

type Source = Pick<Workspace, "notes" | "topics" | "cards">;
let latest: { source: Source; lexicons: Map<Language, Lexicon> } | null = null;
/** The words of one language. Read once for a state of the collection. */
export function lexiconFor(workspace: Source, language: Language): Lexicon | null {
  if (latest?.source.notes !== workspace.notes || latest.source.topics !== workspace.topics || latest.source.cards !== workspace.cards) latest = { source: { notes: workspace.notes, topics: workspace.topics, cards: workspace.cards }, lexicons: new Map() };
  let lexicon = latest.lexicons.get(language);
  if (!lexicon) {
    const area = languageAreas(workspace).find(item => item.language === language);
    if (!area) return null;
    latest.lexicons.set(language, lexicon = readLexicon(workspace, language, area.topicIds));
  }
  return lexicon;
}
/** The language an entry teaches. */
export const languageOf = (workspace: Source, topicId: string | null | undefined): Language | null =>
  topicId ? languageAreas(workspace).find(area => area.topicIds.has(topicId))?.language ?? null : null;

function readLexicon({ notes, cards }: Source, language: Language, topicIds: Set<string>): Lexicon {
  const words = new Set<string>(), meanings = new Map<string, string>();
  const add = (text: string, meaning?: string) => {
    for (const word of wordsOf(text.replace(quoted, " "))) words.add(word);
    const key = normalized(text);
    if (meaning && !meanings.has(key)) meanings.set(key, meaning);
  };
  const texts = notes.filter(note => !note.archived && topicIds.has(note.topicId ?? ""));
  for (const card of cards) {
    const vocabulary = vocabularyOf(card);
    if (vocabulary?.sprache !== language) continue;
    for (const [word, meaning] of vocabulary.woerter ?? []) add(word, meaning);
    add(vocabulary.satz, vocabulary.bedeutung ?? card.question);
    for (const other of vocabulary.auch ?? []) add(other);
  }
  for (const note of texts) for (const { text, meaning } of phrasesOf(note.content)) add(text, meaning);
  return { language, words, meanings };
}

// Words both languages write alike. Alone they are more often the German one.
const GERMAN = new Set("a b c d du des es an am in im um so da die der das den dem war man ja nein tee kaffee café restaurant name person verb ist text plus ort oder und zu von bei".split(" "));
// A German noun that is another word there: „haus“ means thirsty in Indonesian.
const GERMAN_NOUN = /^Haus$/;
/** Whether a text is in the language of the lexicon. */
export function isSpoken({ words }: Lexicon, label: string): boolean {
  const text = speakable(label);
  if (GERMAN_NOUN.test(text)) return false;
  const list = wordsOf(text.replace(quoted, " "));
  if (!list.length || list.join("").length < 2 || !list.every(word => words.has(word))) return false;
  return !list.every(word => GERMAN.has(word));
}
export const translate = ({ meanings }: Lexicon, text: string): string | null => meanings.get(normalized(speakable(text))) ?? null;

/** The part of a label a voice can say: all of it, or what stands between separators in „ng wie singen: senang“. */
export function spokenPart(lexicon: Lexicon, label: string): string | null {
  if (isSpoken(lexicon, label)) return speakable(label);
  const parts = label.split(/\s*[·:=→|]\s*|\s+–\s+|\s*[,;(){}]\s*/).filter(part => part && isSpoken(lexicon, part));
  return parts.length ? parts.map(part => part.trim()).join(", ") : null;
}

export const SPOKEN_TAG = "spoken-term";
const SKIP = new Set(["a", "button", "code", "pre", "svg", SPOKEN_TAG]);
const textOf = (node: TreeNode): string => node.type === "text" ? node.value ?? "" : (node.children ?? []).map(textOf).join("");
/** Gives the emphasised words of a language a voice. */
export function annotateSpoken(tree: TreeNode, lexicon: Lexicon) {
  const visit = (node: TreeNode) => {
    if (!node.children || node.type === "element" && SKIP.has(node.tagName ?? "")) return;
    if (node.type === "element" && (node.tagName === "em" || node.tagName === "strong")) {
      const text = textOf(node).trim();
      if (isSpoken(lexicon, text)) {
        node.children = [{ type: "element", tagName: SPOKEN_TAG, properties: { dataText: speakable(text), lang: lexicon.language }, children: node.children }];
        return;
      }
    }
    node.children.forEach(visit);
  };
  visit(tree);
}
export const rehypeSpoken = ({ lexicon }: { lexicon: Lexicon }) => (tree: unknown) => annotateSpoken(tree as TreeNode, lexicon);
