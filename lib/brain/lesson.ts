import type { NoteSection } from "./note-sections.ts";
import type { PracticeTarget } from "./model.ts";
import { hasGap, isSpoken, phrasesOf, sentencesOf, speakable, translate, wordsOf, type Lexicon, type Phrase } from "./spoken.ts";
import { normalized } from "./vocabulary.ts";

// An entry of a language as a guided lesson: a part of its text, then what stands in it to hear, say
// and use. Everything comes from the entry itself, so a new or changed entry is a new lesson.

export type DialogLine = Phrase & { who: string };
export type LessonStep = { target?: PracticeTarget } & (
  | { kind: "text"; section: string; content: string }
  | { kind: "repeat"; phrase: Phrase; scene?: string; hint?: string }
  | { kind: "respond"; prompt: string; answer: Phrase; choices: Phrase[]; feedback: string }
  | { kind: "listen"; phrase: Phrase; choices: string[] }
  | { kind: "build"; phrase: Phrase; words: string[] }
  | { kind: "dialog"; lines: DialogLine[] }
  | { kind: "answer"; instruction: string; prompt: string; solutions: string[]; /** Any sentence of this pattern is right. */ open: boolean }
  | { kind: "free"; title: string; tasks: string[] });

/** The same order each time, but none that shows the answer. */
export function shuffled<T>(items: T[], seed: string): T[] {
  let state = [...seed].reduce((sum, char) => (sum * 31 + char.codePointAt(0)!) >>> 0, 7);
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) { state = (state * 1103515245 + 12345) >>> 0; const j = (state >>> 8) % (i + 1); [result[i], result[j]] = [result[j], result[i]]; }
  return result;
}

const dialogLine = /^(?:(\p{Lu}[\p{L} ]{0,14}?)\s?:\s+(\*{1,2})([^*]+)\2|\*\*(\p{Lu}[\p{L} ]{0,14}?)\s?:\s+([^*]+)\*\*)\s*(?:–|=)\s*(.+)$/u;
/** Conversations: at least three lines in a row, by two people who take turns. */
export function dialogsOf(markdown: string): DialogLine[][] {
  const dialogs: DialogLine[][] = [];
  let lines: DialogLine[] = [];
  const close = () => { if (lines.length >= 3 && new Set(lines.map(line => line.who)).size === 2) dialogs.push(lines); lines = []; };
  for (const line of markdown.replace(/```[\s\S]*?```/g, "\n---\n").split("\n")) {
    if (!line.trim()) continue;
    const match = dialogLine.exec(line.trim());
    if (match) lines.push({ who: (match[1] ?? match[4]).trim(), text: (match[3] ?? match[5]).trim(), meaning: match[6].replace(/\s*\(\*.*$/, "").replace(/\*/g, "").trim() });
    else close();
  }
  close();
  return dialogs;
}

/** „1. … 2. …“ on one line or on several, as long as the numbers follow each other. */
export function numbered(text: string): { lead: string; items: string[] } {
  const starts: [number, number][] = [];
  for (let number = 1, from = 0; ; number++) {
    const match = new RegExp(`(^|\\s)${number}\\.\\s`).exec(text.slice(from));
    if (!match) break;
    starts.push([from + match.index, from + match.index + match[0].length]);
    from += match.index + match[0].length;
  }
  return { lead: text.slice(0, starts[0]?.[0] ?? text.length).trim(), items: starts.map(([, begin], index) => text.slice(begin, starts[index + 1]?.[0] ?? text.length).replace(/\s+/g, " ").trim().replace(/,$/, "")) };
}

const solutionHead = /\*\*(?:Muster)?l(?:ö|oe)sung(?:en)?:?\*\*:?/i, freeHead = /^\*\*(Sprechauf(?:gabe|trag)[^*]*?):?\*\*:?\s*(.+)$/im;
const emphasised = (text: string) => [...text.matchAll(/(\*{1,2})([^*]+)\1/g)].map(match => match[2].trim());
const plain = (text: string) => text.replace(/\*/g, "").trim();

type Exercises = { answers: Extract<LessonStep, { kind: "answer" }>[]; free: Extract<LessonStep, { kind: "free" }>[] };
/** The written exercises of a block with their solutions. Null if they do not belong together one to one. */
function exercisesOf(block: string): Exercises | null {
  const text = block.replace(/^##\s+.*\n?/, "").replace(/```[\s\S]*?```/g, ""), head = solutionHead.exec(text);
  if (!head) return null;
  const [solutionText, ...later] = text.slice(head.index + head[0].length).split(/\n\s*\n/);
  const { lead, items } = numbered(text.slice(0, head.index)), solutions = numbered(solutionText).items;
  if (!items.length || items.length !== solutions.length) return null;
  const answers = items.map((prompt, index): Exercises["answers"][number] => {
    const [first, ...more] = emphasised(solutions[index]), gap = emphasised(prompt).find(hasGap);
    if (!first) return { kind: "answer", instruction: plain(lead), prompt: plain(prompt), solutions: [solutions[index].replace(/\.$/, "")], open: false };
    // A solution that only fills the gap is heard and said as the whole sentence.
    const whole = (solution: string) => gap && wordsOf(solution).length < wordsOf(gap).length ? gap.replace(/_{2,}|…/, solution) : solution;
    const all = [first, ...more.filter(solution => wordsOf(solution).length > 1 && !solution.includes("/"))].map(whole);
    return { kind: "answer", instruction: plain(lead), prompt: plain(prompt), solutions: all, open: all.some(hasGap) };
  });
  const rest = later.join("\n\n"), free = freeHead.exec(rest);
  const task = free ? free[2] : later.find(paragraph => !/^\*\*/.test(paragraph.trim())) ?? "";
  return { answers, free: task.trim() ? [{ kind: "free", title: "Frei sprechen", tasks: sentencesOf(plain(task)) }] : [] };
}

/** Phrases of a block that can be practised: a voice can say them, and they are no patterns. */
const practisable = (markdown: string, lexicon: Lexicon): Phrase[] => phrasesOf(markdown).filter(({ text, meaning }) => isSpoken(lexicon, text) && !hasGap(text) && !/[„“/→+]|^-/.test(text) && meaning.length <= 90);

/** A few phrases spread over the block, sentences before single words. */
function pickPhrases(phrases: Phrase[], count: number): Phrase[] {
  const sentences = phrases.filter(phrase => wordsOf(phrase.text).length > 1), pool = sentences.length >= count ? sentences : phrases;
  return pool.length <= count ? pool : Array.from({ length: count }, (_, index) => pool[Math.floor(index * pool.length / count)]);
}

/** Two other meanings that could be meant: a sentence beside sentences and close in length, so the right one does not stand out. */
function wrongMeanings(phrase: Phrase, pool: Phrase[]): string[] {
  const rest = pool.filter(other => normalized(other.text) !== normalized(phrase.text)).map(other => other.meaning).filter((meaning, at, all) => meaning !== phrase.meaning && all.indexOf(meaning) === at);
  const whole = (meaning: string) => /[.!?]$/.test(meaning), away = (meaning: string) => Math.abs(meaning.length - phrase.meaning.length) + (whole(meaning) === whole(phrase.meaning) ? 0 : 40);
  const near = rest.sort((a, b) => away(a) - away(b)).slice(0, 5);
  return shuffled(near, phrase.text).slice(0, 2);
}

function practiceOf(phrases: Phrase[], others: Phrase[]): LessonStep[] {
  const chosen = pickPhrases(phrases, Math.min(3, Math.max(1, Math.ceil(phrases.length / 3)))), steps: LessonStep[] = [];
  chosen.forEach((phrase, index) => {
    steps.push({ kind: "repeat", phrase });
    // What was said a moment ago comes back to be understood by ear alone.
    const heard = index ? chosen[index - 1] : null, wrong = heard ? wrongMeanings(heard, [...phrases, ...others]) : [];
    if (heard && wrong.length > 1) steps.push({ kind: "listen", phrase: heard, choices: shuffled([heard.meaning, ...wrong], heard.text + heard.meaning) });
  });
  // To build comes last and takes the longest sentence that still fits.
  const count = (phrase: Phrase) => wordsInOrder(phrase.text).length, built = chosen.filter(phrase => count(phrase) >= 3 && count(phrase) <= 8).sort((a, b) => count(b) - count(a))[0];
  if (built) steps.push(buildStep(built));
  return steps;
}
export function buildStep(phrase: Phrase): LessonStep {
  const words = wordsInOrder(phrase.text);
  let order = shuffled(words, phrase.text);
  if (order.every((word, index) => word === words[index])) order = [...order.slice(1), order[0]];
  return { kind: "build", phrase, words: order };
}
/** The words of a sentence as they are put together, without the marks between them. */
export const wordsInOrder = (text: string) => speakable(text).split(/\s+/).map(word => word.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, "")).filter(Boolean);

/** A section as steps. Exercises with solutions are worked through instead of read. */
export function sectionSteps(section: Pick<NoteSection, "key" | "content">, lexicon: Lexicon, others: Phrase[] = []): LessonStep[] {
  const steps: LessonStep[] = [];
  for (const block of section.content.split(/^(?=##\s)/m)) {
    const exercises = exercisesOf(block);
    if (exercises) { steps.push(...exercises.answers, ...exercises.free); continue; }
    // The task to speak freely stands behind its name, or opens the part about speaking with the tutor.
    const free = freeHead.exec(block) ?? /^##[^\n]*\bTutor\b[^\n]*\bsprechen\b[^\n]*\n+()()([^#*`|\n-][^\n]+)/i.exec(block), task = free?.[3] ?? free?.[2] ?? "", text = block.replace(free ? free[3] ?? free[0] : "", "").trim(), dialogs = dialogsOf(text), spoken = new Set(dialogs.flat().map(line => normalized(line.text)));
    if (text.replace(/^##\s+.*/, "").trim()) steps.push({ kind: "text", section: section.key, content: text });
    const phrases = practisable(text, lexicon).filter(phrase => !spoken.has(normalized(phrase.text)));
    if (!dialogs.length || phrases.length > 3) steps.push(...practiceOf(phrases, others));
    steps.push(...dialogs.map((lines): LessonStep => ({ kind: "dialog", lines })));
    if (task) steps.push({ kind: "free", title: "Frei sprechen", tasks: sentencesOf(plain(task)) });
  }
  return steps;
}

/** All steps of some sections of an entry. */
export function lessonSteps(sections: Pick<NoteSection, "key" | "content">[], lexicon: Lexicon): LessonStep[] {
  const all = sections.flatMap(section => practisable(section.content, lexicon));
  return sections.flatMap(section => sectionSteps(section, lexicon, all));
}
export const isPractice = (step: LessonStep) => step.kind !== "text";

const MINUTES = { text: 0, repeat: .3, respond: .3, listen: .2, build: .4, dialog: 1.2, answer: .5, free: 2 } as const;
/** How long the exercises take; the text is counted by its words. */
export const practiceMinutes = (steps: LessonStep[]) => steps.reduce((sum, step) => sum + MINUTES[step.kind], 0);

export type HeardWord = { text: string; heard: boolean };
export type Heard = { words: HeardWord[]; share: number; verdict: "clear" | "close" | "unclear" };
const folded = (word: string) => word.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Compares what the recogniser understood with the best of the sentences that count as right, word by word. */
export function compareSpeech(solutions: string[], heard: string[]): Heard {
  let best: Heard | null = null;
  for (const solution of solutions) for (const transcript of heard) {
    const pieces = speakable(solution).split(/\s+/).filter(word => /\p{L}/u.test(word)), a = pieces.map(word => folded(normalized(word))), b = wordsOf(transcript).map(folded);
    // Longest run of words in the same order; the recogniser may drop or add some.
    const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    const words: HeardWord[] = [];
    for (let i = 0, j = 0; i < a.length; i++) {
      while (j < b.length && a[i] !== b[j] && common[i][j + 1] >= common[i + 1][j]) j++;
      const found = j < b.length && a[i] === b[j];
      if (found) j++;
      words.push({ text: pieces[i], heard: found });
    }
    const share = words.length ? words.filter(word => word.heard).length / words.length : 0;
    if (!best || share > best.share) best = { words, share, verdict: share >= .85 ? "clear" : share >= .5 ? "close" : "unclear" };
  }
  return best ?? { words: [], share: 0, verdict: "unclear" };
}

/** The meaning of each word of a sentence, as far as the lexicon knows it. */
export const glosses = (lexicon: Lexicon, text: string): [word: string, meaning: string | null][] => wordsInOrder(text).map(word => [word, translate(lexicon, word)]);
