import type { AlphabetItem, AlphabetWay, Workspace } from "./model.ts";
import { createRng, type Rng } from "./thinking-core.ts";
import { tutorDate } from "./learning-tutor.ts";

// The alphabet with its positions, learned until every letter comes without counting.
export const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const letterAt = (n: number) => ALPHABET[n - 1];
export const WAYS: AlphabetWay[] = ["zahl", "buchstabe"];
/** Every fifth letter is a fixed point; the others hang on them, one or two steps away. */
export const ANCHORS = [5, 10, 15, 20, 25];
/** Fixed points first, then their neighbours, then the rest. */
export const ORDER = [...ANCHORS, 4, 6, 9, 11, 14, 16, 19, 21, 24, 26, 1, 2, 3, 7, 8, 12, 13, 17, 18, 22, 23];
/** Longer than this means counting, not knowing. */
export const FAST_SECONDS = 3;
export const SOLID = 3;
const PER_WAY = 10, NEW_PER_WAY = 5;

export type AlphabetQuestion = { n: number; way: AlphabetWay };
export type AlphabetAnswer = AlphabetQuestion & { correct: boolean; seconds: number };

export const solution = (question: AlphabetQuestion) => question.way === "zahl" ? String(question.n) : letterAt(question.n);
export const prompt = (question: AlphabetQuestion) => question.way === "zahl" ? letterAt(question.n) : String(question.n);

/** Judges while typing: "1" may still become 19, "2" for 19 is already wrong. */
export function judge(question: AlphabetQuestion, typed: string): "open" | "right" | "wrong" {
  const expected = solution(question);
  return typed === expected ? "right" : expected.startsWith(typed) ? "open" : "wrong";
}

/** The way from the nearest fixed point, e.g. "T ist 20, S eins davor." */
export function bridge(n: number): string {
  if (n === 1 || ANCHORS.includes(n)) return "";
  const anchor = [1, ...ANCHORS].reduce((best, item) => Math.abs(item - n) < Math.abs(best - n) ? item : best), distance = n - anchor;
  return `${letterAt(anchor)} ist ${anchor}, ${letterAt(n)} ${Math.abs(distance) === 1 ? "eins" : "zwei"} ${distance < 0 ? "davor" : "danach"}.`;
}

const find = (items: AlphabetItem[], n: number, way: AlphabetWay) => items.find(item => item.n === n && item.way === way);

/** 0 to 3 per letter; a letter is as strong as its weaker way. Null: not asked yet. */
export function letterStrength(items: AlphabetItem[] = [], n: number): number | null {
  const known = WAYS.map(way => find(items, n, way));
  return known.some(Boolean) ? Math.min(...known.map(item => item?.strength ?? 0)) : null;
}
export const solidLetters = (items: AlphabetItem[] = []) => ORDER.filter(n => letterStrength(items, n) === SOLID).length;

function planWay(items: AlphabetItem[], way: AlphabetWay, rng: Rng, today: string): AlphabetQuestion[] {
  const asked = items.filter(item => item.way === way);
  const fresh = ORDER.filter(n => !find(items, n, way)).slice(0, Math.max(0, NEW_PER_WAY - asked.filter(item => item.strength === 0).length));
  // Nothing is gained today by asking what sits or only waits for another day; those fill up the round.
  const rests = (item: AlphabetItem) => item.strength === SOLID || item.strength === SOLID - 1 && tutorDate(Date.parse(item.at)) === today;
  const oldest = (a: AlphabetItem, b: AlphabetItem) => a.at.localeCompare(b.at) || a.n - b.n;
  const chosen = [...fresh, ...[
    ...asked.filter(item => !rests(item)).sort((a, b) => a.strength - b.strength || oldest(a, b)), ...asked.filter(rests).sort(oldest),
  ].map(item => item.n)].slice(0, PER_WAY);
  const list: number[] = [];
  while (list.length < PER_WAY) {
    const turn = rng.shuffle(chosen);
    if (turn[0] === list.at(-1)) turn.push(turn.shift()!);
    list.push(...turn);
  }
  return list.slice(0, PER_WAY).map(n => ({ n, way }));
}

/** One round: letters to numbers, then numbers to letters, so the keys change only once. */
export function planAlphabet(items: AlphabetItem[] = [], seed: string, now = new Date()): AlphabetQuestion[] {
  const rng = createRng(seed), today = tutorDate(now);
  return WAYS.flatMap(way => planWay(items, way, rng, today));
}

export const ALPHABET_LESSONS = [
  { title: "Merkstellen", positions: ANCHORS, tip: "Merke dir jeden fünften Buchstaben. Von diesen fünf Punkten aus erreichst du die Nachbarn in wenigen Schritten." },
  { title: "A – E", positions: [1, 2, 3, 4, 5], tip: "A ist 1. Vom E an Stelle 5 gehst du für D einen Schritt zurück." },
  { title: "F – J", positions: [6, 7, 8, 9, 10], tip: "F folgt auf E und ist 6. Vor dem J an Stelle 10 steht I an Stelle 9." },
  { title: "K – O", positions: [11, 12, 13, 14, 15], tip: "M ist 13 und beendet die erste Hälfte. Von O an Stelle 15 sind es zwei Schritte zurück zu M." },
  { title: "P – T", positions: [16, 17, 18, 19, 20], tip: "P folgt auf O und ist 16. Gehe von T an Stelle 20 zwei Schritte zurück zu R." },
  { title: "U – Z", positions: [21, 22, 23, 24, 25, 26], tip: "U folgt auf T und ist 21. Am Ende stehen X, Y und Z an den Stellen 24, 25 und 26." },
  { title: "Abschlusstest", positions: [...ALPHABET].map((_, i) => i + 1), tip: "Alle 26 Buchstaben in beiden Richtungen. Versuche, jede Antwort in drei Sekunden abzurufen. Du hast so viel Zeit, wie du brauchst." },
];
export type AlphabetMode = "mix" | AlphabetWay | "weak" | "daily" | { positions: number[] };
const DAILY_PER_WAY = 3;

/** Count distinct prompts, including practice outside the daily package. */
export function alphabetToday(items: AlphabetItem[] = [], now: number) {
  const date = tutorDate(now);
  const seen = { zahl: new Set<number>(), buchstabe: new Set<number>() };
  for (const item of items) if (tutorDate(Date.parse(item.at)) === date) seen[item.way].add(item.n);
  const done = WAYS.reduce((sum, way) => sum + Math.min(DAILY_PER_WAY, seen[way].size), 0);
  return { done, total: DAILY_PER_WAY * 2, seen };
}

export function planTraining(items: AlphabetItem[] = [], seed: string, mode: AlphabetMode, now = new Date()): AlphabetQuestion[] {
  if (typeof mode === "object") {
    const rng = createRng(seed);
    const first = rng.shuffle(mode.positions), second = rng.shuffle(mode.positions);
    if (second[0] === first.at(-1)) second.reverse();
    return WAYS.flatMap((way, i) => (i ? second : first).map(n => ({ n, way })));
  }
  if (mode === "mix" || mode === "zahl" || mode === "buchstabe") {
    return planAlphabet(items, seed, now).filter(q => mode === "mix" || mode === q.way);
  }
  const rng = createRng(seed), { seen } = alphabetToday(items, now.getTime());
  return WAYS.flatMap(way => {
    const known = items.filter(item => item.way === way).sort((a, b) => a.strength - b.strength || a.at.localeCompare(b.at));
    const weak = known.filter(item => item.strength < SOLID).map(item => item.n);
    if (mode === "weak") return rng.shuffle(weak.slice(0, 5)).map(n => ({ n, way }));
    const remaining = Math.max(0, DAILY_PER_WAY - seen[way].size);
    const fresh = ORDER.filter(n => !find(items, n, way));
    const review = known.filter(item => item.strength === SOLID).map(item => item.n);
    const due = weak.filter(n => !seen[way].has(n));
    // Leave room for one new position even when many previous attempts need work.
    const pool = [...due.slice(0, 2), ...fresh, ...due.slice(2), ...review.filter(n => !seen[way].has(n))];
    return rng.shuffle(pool.slice(0, remaining)).map(n => ({ n, way }));
  });
}

/** A missed letter comes back a few questions later, before the keys change. */
export function repeatMissed(queue: AlphabetQuestion[], index: number): AlphabetQuestion[] {
  const question = queue[index], same = (item: AlphabetQuestion) => item.n === question.n && item.way === question.way;
  if (queue.some((item, i) => i !== index && same(item))) return queue;
  const end = queue.findLastIndex(item => item.way === question.way) + 1, at = Math.min(index + 4, end);
  return [...queue.slice(0, at), question, ...queue.slice(at)];
}

/**
 * Only the first answer of a round counts, the later ones are practice. Fast and right is one step up,
 * the last step needs another day; right but slow stays below "sitzt"; wrong loses two steps.
 */
export function recordAlphabet(workspace: Workspace, answers: AlphabetAnswer[], now = new Date()): Workspace {
  const items = new Map((workspace.alphabet ?? []).map(item => [item.way + item.n, item])), done = new Set<string>();
  for (const { n, way, correct, seconds } of answers) {
    const key = way + n, before = items.get(key), old = before?.strength ?? 0;
    if (done.has(key)) continue;
    done.add(key);
    const waits = old === SOLID - 1 && tutorDate(Date.parse(before!.at)) === tutorDate(now);
    const strength = !correct ? Math.max(0, old - 2) : seconds > FAST_SECONDS ? Math.min(SOLID - 1, Math.max(1, old)) : waits ? old : Math.min(SOLID, old + 1);
    items.set(key, { n, way, strength, at: now.toISOString() });
  }
  return done.size ? { ...workspace, alphabet: [...items.values()] } : workspace;
}
