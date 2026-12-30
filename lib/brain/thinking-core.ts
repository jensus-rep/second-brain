import type { ThinkingFamily } from "./model.ts";
import type { ThinkingBranch } from "./thinking-tools.ts";

export type Figure = { shape: "kreis" | "quadrat" | "dreieck"; count: 1 | 2 | 3; fill: "leer" | "grau" | "voll"; side: "oben" | "rechts" | "unten" | "links" | null };
export type TileImage = { mask: number; style: "kreise" | "mosaik" | "rauten" };
export type PuzzleImage = Figure | TileImage;
export type ChoiceOption = { id: string; text?: string; figure?: PuzzleImage };
export type TaskVisual =
  | { kind: "sequence"; items: string[] }
  | { kind: "matrix"; cells: (PuzzleImage | null)[] }
  | { kind: "table"; caption: string; head: string[]; rows: string[][] }
  | { kind: "statements"; items: string[]; conclusion?: string };
export type TaskAnswer =
  | { kind: "number"; value: number; decimals: number; unit?: string }
  | { kind: "choice"; options: ChoiceOption[]; correct: string };
export type ThinkingTask = {
  id: string; family: ThinkingFamily; level: number;
  prompt: string; visual?: TaskVisual; answer: TaskAnswer;
  tools: string[]; hint: string; steps: string[];
  // Time limit in seconds for timed rounds.
  seconds: number;
  // Stable content key for curated tasks, so they are not repeated too soon.
  item?: string;
  composition?: { first: TileImage; second: TileImage; result: TileImage; operation: string };
};

export const FAMILY_INFO: Record<ThinkingFamily, { title: string; branch: ThinkingBranch }> = {
  zahlenreihen: { title: "Zahlenreihen", branch: "muster" },
  buchstaben: { title: "Buchstabenreihen", branch: "muster" },
  matrizen: { title: "Figurenmatrizen", branch: "muster" },
  schluesse: { title: "Schlussfolgern", branch: "logik" },
  "wenn-dann": { title: "Wenn-dann", branch: "logik" },
  anordnung: { title: "Reihenfolgen", branch: "logik" },
  kopfrechnen: { title: "Kopfrechnen", branch: "mathe" },
  prozent: { title: "Prozent und Dreisatz", branch: "mathe" },
  tabellen: { title: "Tabellen lesen", branch: "mathe" },
  situationen: { title: "Situationen", branch: "sozial" },
  ausreisser: { title: "Ausreißer finden", branch: "muster" },
  wahrheit: { title: "Wer lügt?", branch: "logik" },
  codes: { title: "Zahlenschloss", branch: "logik" },
};

export type Rng = {
  next(): number; int(min: number, max: number): number; pick<T>(items: readonly T[]): T;
  shuffle<T>(items: readonly T[]): T[]; chance(probability: number): boolean;
};

// mulberry32 over a string hash: the same seed always gives the same task, so a
// reloaded round shows the task the learner was working on.
export function createRng(seed: string): Rng {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
  let state = h >>> 0;
  const next = () => {
    state = state + 0x6D2B79F5 | 0;
    let t = Math.imul(state ^ state >>> 15, 1 | state);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  return {
    next, int,
    pick: items => items[Math.floor(next() * items.length)],
    shuffle: items => { const copy = [...items]; for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; } return copy; },
    chance: probability => next() < probability,
  };
}

const numberFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
export const fmt = (value: number) => numberFormat.format(value).replace("-", "−");
/** "+ 7" or "− 7", for written-out calculations. */
export const plus = (value: number) => (value >= 0 ? "+ " : "− ") + numberFormat.format(Math.abs(value));
export const signed = (value: number) => (value >= 0 ? "+" : "−") + fmt(Math.abs(value));

/** Parses a typed answer; accepts German and English decimal marks and thousands dots. */
export function parseNumber(input: string): number | null {
  let text = input.trim().replace(/\s|€|%/g, "").replace(/^−/, "-");
  if (!text) return null;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) text = text.replace(/\./g, "");
  text = text.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  return Number(text);
}

export function checkAnswer(task: ThinkingTask, response: string): boolean {
  if (task.answer.kind === "choice") return response === task.answer.correct;
  const value = parseNumber(response);
  if (value === null) return false;
  return Math.abs(value - task.answer.value) < 0.5 * 10 ** -task.answer.decimals + 1e-9;
}

export function answerText(task: ThinkingTask): string {
  if (task.answer.kind === "number") return fmt(task.answer.value) + (task.answer.unit ? " " + task.answer.unit : "");
  const answer = task.answer;
  const option = answer.options.find(item => item.id === answer.correct);
  return option?.text ?? "die markierte Figur";
}

/** Picks weighted toward the newest allowed variants, so a level up brings something new. */
export function pickByLevel<T extends { min: number }>(rng: Rng, variants: T[], level: number): T {
  const allowed = variants.filter(variant => variant.min <= level);
  const weights = allowed.map(variant => level - variant.min <= 2 ? 3 : 1);
  let roll = rng.next() * weights.reduce((sum, weight) => sum + weight, 0);
  for (const [index, variant] of allowed.entries()) { roll -= weights[index]; if (roll < 0) return variant; }
  return allowed.at(-1)!;
}

/** Up to `count` distinct numeric distractors around the answer, plus the answer, shuffled. */
export function numericChoices(rng: Rng, correct: number, candidates: number[], format: (value: number) => string, count = 5): { options: ChoiceOption[]; correct: string } {
  const values = [correct];
  for (const candidate of rng.shuffle(candidates)) {
    if (values.length >= count) break;
    if (Number.isFinite(candidate) && !values.some(value => format(value) === format(candidate))) values.push(candidate);
  }
  let step = 1;
  while (values.length < count) {
    const candidate = correct + (rng.chance(0.5) ? step : -step) * Math.max(1, Math.abs(correct) * 0.07);
    if (!values.some(value => format(value) === format(candidate))) values.push(candidate);
    step++;
  }
  const ids = "abcdef";
  const shuffled = rng.shuffle(values);
  return { options: shuffled.map((value, index) => ({ id: ids[index], text: format(value) })), correct: ids[shuffled.indexOf(correct)] };
}
