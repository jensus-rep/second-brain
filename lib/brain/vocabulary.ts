import { z } from "zod";
import type { Flashcard } from "./model.ts";
import { fencedBlocks } from "./content-blocks.ts";

/**
 * A language card keeps its German prompt as the question. Its answer is one fenced block:
 *
 *   ```vokabel
 *   { "sprache": "id", "satz": "Permisi.", "situation": "…", "woerter": [["Saya", "ich"]] }
 *   ```
 *
 * The workspace schema stays unchanged, so an older open tab cannot strip the data.
 */
const text = z.string().trim().min(1).max(300);
export const languageSchema = z.enum(["id", "fr"]);
export const vocabularySchema = z.object({
  sprache: languageSchema,
  satz: text,
  // Only needed where the meaning differs from the German prompt.
  bedeutung: text.optional(),
  situation: text.optional(),
  hinweis: text.optional(),
  // Further correct sentences for the typing check.
  auch: z.array(text).max(6).optional(),
  woerter: z.array(z.tuple([text, text])).max(14).optional(),
});
export type Vocabulary = z.infer<typeof vocabularySchema>;
export type Language = Vocabulary["sprache"];
export const LANGUAGES: Record<Language, { name: string; code: string; voice: string; accents: string }> = {
  id: { name: "Indonesisch", code: "id-ID", voice: "indonesische", accents: "" },
  fr: { name: "Französisch", code: "fr-FR", voice: "französische", accents: "éèêàâçîôù" },
};

export function parseVocabulary(answer: string): Vocabulary | null {
  const [block, ...others] = fencedBlocks(answer, "vokabel");
  if (block === undefined || others.length || !/^```vokabel\s[\s\S]*```$/.test(answer.trim())) return null;
  try {
    const result = vocabularySchema.safeParse(JSON.parse(block));
    return result.success ? result.data : null;
  } catch { return null; }
}

const parsed = new WeakMap<object, Vocabulary | null>();
/** The vocabulary of a card, read once: lists ask for it on every change of the collection. */
export function vocabularyOf(card: Pick<Flashcard, "answer">): Vocabulary | null {
  let vocabulary = parsed.get(card);
  if (vocabulary === undefined) parsed.set(card, vocabulary = parseVocabulary(card.answer));
  return vocabulary;
}

export function formatVocabulary(vocabulary: Vocabulary): string {
  const { sprache, satz, bedeutung, situation, hinweis, auch, woerter } = vocabulary;
  const filled = (value: string | undefined) => value?.trim() || undefined;
  return "```vokabel\n" + JSON.stringify({
    sprache, satz: satz.trim(), bedeutung: filled(bedeutung), situation: filled(situation), hinweis: filled(hinweis),
    auch: auch?.length ? auch : undefined, woerter: woerter?.length ? woerter : undefined,
  }) + "\n```";
}

export const EXERCISES = {
  verstehen: { title: "Verstehen", text: "Satz lesen, Bedeutung nennen" },
  sprechen: { title: "Sprechen", text: "Deutsch sehen, laut sagen" },
  hoeren: { title: "Hören", text: "Nur hören, Bedeutung nennen" },
  schreiben: { title: "Schreiben", text: "Tippen, Fehler werden markiert" },
} as const;
export type Exercise = keyof typeof EXERCISES;
const rotation = Object.keys(EXERCISES) as Exercise[];

/** Recognising comes before producing: the exercise gets harder as the interval grows, then all four alternate. */
export function exerciseFor(card: Pick<Flashcard, "intervalDays" | "reviews">): Exercise {
  if (card.intervalDays <= 0) return "verstehen";
  if (card.intervalDays <= 1) return "sprechen";
  if (card.intervalDays <= 3) return "hoeren";
  if (card.intervalDays <= 7) return "schreiben";
  return rotation[card.reviews % rotation.length];
}

const apostrophes = /[’‘`´]/g;
export const normalized = (value: string) => value.toLowerCase().replace(apostrophes, "'").replace(/[.,!?;:…–—"„“”«»]/g, " ").replace(/\s+/g, " ").trim();
const withoutAccents = (value: string) => normalized(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    previous = row;
  }
  return previous[b.length];
}

export type TypingResult = { verdict: "exact" | "accents" | "close" | "wrong"; solution: string };

/** Compares a typed sentence with every accepted solution. Case and punctuation never count as mistakes. */
export function checkTyping(vocabulary: Vocabulary, typed: string): TypingResult | null {
  const input = normalized(typed);
  if (!input) return null;
  const solutions = [vocabulary.satz, ...vocabulary.auch ?? []];
  const exact = solutions.find(solution => normalized(solution) === input);
  if (exact) return { verdict: "exact", solution: exact };
  const plain = withoutAccents(typed);
  const accents = solutions.find(solution => withoutAccents(solution) === plain);
  if (accents) return { verdict: "accents", solution: accents };
  const nearest = solutions.map(solution => ({ solution, away: distance(plain, withoutAccents(solution)) })).sort((a, b) => a.away - b.away)[0];
  const allowed = Math.max(1, Math.floor(withoutAccents(nearest.solution).length / 12));
  return nearest.away <= allowed && nearest.away < withoutAccents(nearest.solution).length / 3
    ? { verdict: "close", solution: nearest.solution } : { verdict: "wrong", solution: vocabulary.satz };
}

/** Splits the solution into parts and marks the characters the typed sentence misses. */
export function markMissing(solution: string, typed: string): { text: string; missing: boolean }[] {
  const fold = (value: string) => Array.from(value, char => char.toLowerCase().replace(apostrophes, "'"));
  const a = fold(solution), b = fold(typed);
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
  const parts: { text: string; missing: boolean }[] = [];
  let j = 0;
  Array.from(solution).forEach((char, i) => {
    while (j < b.length && a[i] !== b[j] && common[i][j + 1] >= common[i + 1][j]) j++;
    const found = j < b.length && a[i] === b[j];
    if (found) j++;
    const missing = !found && !/[\s.,!?;:]/.test(char);
    const last = parts.at(-1);
    if (last && last.missing === missing) last.text += char;
    else parts.push({ text: char, missing });
  });
  return parts;
}
