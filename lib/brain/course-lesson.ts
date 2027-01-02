import { z } from "zod";
import { figureSchema } from "./figure-schema.ts";
import { createRng } from "./thinking-core.ts";

/**
 * A ```lektion block in a note: a short lesson that alternates between showing and doing.
 * It is data like every other block. A lesson keeps its `id` for good, because the progress is stored under it.
 */
const short = z.string().trim().min(1).max(240);
const long = z.string().trim().min(1).max(900);
/** Code keeps its indentation; lines stay short enough for a phone. */
const code = z.string().min(1).max(1600).refine(value => value.split("\n").length <= 26, "Der Code einer Lektion hat höchstens 26 Zeilen.");
const codeLine = z.string().min(1).max(120);
const line = z.number().int().min(0).max(26);
const shown = { code: code.optional(), bild: figureSchema.optional() };
const wrong = z.object({ text: short, warum: long.optional() });
export const GAP = "___";

const stepSchema = z.discriminatedUnion("art", [
  z.object({ art: z.literal("wissen"), titel: short, text: long, ...shown, ausgabe: z.string().max(600).optional() }),
  z.object({ art: z.literal("ablauf"), titel: short, code, bilder: z.array(z.object({ zeile: line, text: short, werte: z.array(z.tuple([z.string().max(40), z.string().max(80)])).max(8).default([]), ausgabe: z.string().max(400).default("") })).min(2).max(16) }),
  z.object({ art: z.literal("frage"), frage: short, ...shown, richtig: short, falsch: z.array(wrong).min(1).max(4), warum: long }),
  z.object({ art: z.literal("eingabe"), frage: short, ...shown, richtig: z.array(z.string().trim().min(1).max(80)).min(1).max(6), warum: long }),
  z.object({ art: z.literal("ordnen"), frage: short, /** Steps in words instead of lines of code. */ text: z.boolean().optional(), zeilen: z.array(codeLine).min(3).max(9), dazu: z.array(codeLine).max(3).default([]), auch: z.array(z.array(z.number().int().min(0).max(8))).max(6).default([]), warum: long }),
  z.object({ art: z.literal("luecke"), frage: short, code, richtig: z.array(z.string().trim().min(1).max(40)).min(1).max(5), dazu: z.array(z.string().trim().min(1).max(40)).max(5).default([]), warum: long }),
  z.object({ art: z.literal("fehler"), frage: short, code, zeile: line.min(1), richtig: codeLine, falsch: z.array(codeLine).min(1).max(3), warum: long }),
  z.object({ art: z.literal("paare"), frage: short, paare: z.array(z.tuple([short, short])).min(3).max(6), warum: long }),
  z.object({ art: z.literal("mehrfach"), frage: short, ...shown, richtig: z.array(short).min(1).max(5), falsch: z.array(wrong).min(1).max(5), warum: long }),
  z.object({ art: z.literal("sortieren"), frage: short, ...shown, gruppen: z.array(short).min(2).max(4), dinge: z.array(z.tuple([short, z.number().int().min(0).max(3)])).min(4).max(8), warum: long }),
]);
export const lessonSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/), titel: short, ziel: short,
  /** Only exercises on what the entry has explained. They take the place of cards on the focus path. */
  uebung: z.boolean().optional(),
  schritte: z.array(stepSchema).min(3).max(24),
}).superRefine((lesson, ctx) => {
  const issue = (index: number, message: string) => ctx.addIssue({ code: "custom", path: ["schritte", index], message: `Schritt ${index + 1}: ${message}` });
  for (const [index, step] of lesson.schritte.entries()) {
    const lines = "code" in step && step.code ? step.code.split("\n").length : 0;
    if (step.art === "ablauf" && step.bilder.some(frame => frame.zeile > lines)) issue(index, "Ein Bild zeigt auf eine Zeile, die es nicht gibt.");
    if (step.art === "fehler" && step.zeile > lines) issue(index, "Die Zeile mit dem Fehler gibt es nicht.");
    if (step.art === "frage" && new Set([step.richtig, ...step.falsch.map(item => item.text)]).size !== step.falsch.length + 1) issue(index, "Jede Antwort darf nur einmal vorkommen.");
    if (step.art === "mehrfach" && new Set([...step.richtig, ...step.falsch.map(item => item.text)]).size !== step.falsch.length + step.richtig.length) issue(index, "Jede Antwort darf nur einmal vorkommen.");
    if (step.art === "sortieren" && (new Set(step.dinge.map(([text]) => text)).size !== step.dinge.length || step.gruppen.some((_, group) => !step.dinge.some(item => item[1] === group)) || step.dinge.some(item => item[1] >= step.gruppen.length))) issue(index, "Jede Gruppe braucht etwas, und alles gehört in genau eine Gruppe.");
    if (lesson.uebung && !isExercise(step)) issue(index, "Ein Übungssatz besteht nur aus Übungen.");
    if (step.art === "fehler" && step.falsch.includes(step.richtig)) issue(index, "Die richtige Zeile steht auch unter den falschen.");
    if (step.art === "luecke" && step.code.split(GAP).length - 1 !== step.richtig.length) issue(index, "Jede Lücke braucht genau eine Lösung.");
    if (step.art === "luecke" && step.dazu.some(word => step.richtig.includes(word))) issue(index, "Ein falsches Teil steht auch in der Lösung.");
    if (step.art === "ordnen" && step.auch.some(order => order.length !== step.zeilen.length || new Set(order).size !== order.length || order.some(at => at >= step.zeilen.length))) issue(index, "Eine weitere Reihenfolge ist unvollständig.");
    if (step.art === "paare" && [0, 1].some(side => new Set(step.paare.map(pair => pair[side])).size !== step.paare.length)) issue(index, "Jede Seite eines Paares darf nur einmal vorkommen.");
  }
  if (!lesson.schritte.some(isExercise)) ctx.addIssue({ code: "custom", message: "Eine Lektion braucht mindestens eine Übung." });
});
export type CourseLesson = z.infer<typeof lessonSchema>;
export type CourseStep = CourseLesson["schritte"][number];
export type StepOf<Kind extends CourseStep["art"]> = Extract<CourseStep, { art: Kind }>;
export type Exercise = Exclude<CourseStep, { art: "wissen" | "ablauf" }>;
export const isExercise = (step: CourseStep): step is Exercise => step.art !== "wissen" && step.art !== "ablauf";

const MINUTES: Record<CourseStep["art"], number> = { wissen: .5, ablauf: .9, frage: .4, eingabe: .5, ordnen: .8, luecke: .6, fehler: .7, paare: .6, mehrfach: .5, sortieren: .6 };
export const stepMinutes = (steps: CourseStep[]) => Math.max(1, Math.round(steps.reduce((sum, step) => sum + MINUTES[step.art], 0)));

// Checking. What is typed may differ in spaces and in the kind of quotation marks.
const typed = (value: string) => value.trim().replace(/[„“”‚‘’]/g, mark => "„“”".includes(mark) ? '"' : "'").replace(/"/g, "'").replace(/\s+/g, "").toLocaleLowerCase("de");
export const checkTyped = ({ richtig }: StepOf<"eingabe">, value: string) => richtig.some(solution => typed(solution) === typed(value));
export const checkGaps = ({ richtig }: StepOf<"luecke">, words: string[]) => richtig.length === words.length && richtig.every((word, index) => word === words[index]);
export function checkOrder({ zeilen, auch }: StepOf<"ordnen">, lines: string[]): boolean {
  const orders = [zeilen, ...auch.map(order => order.map(at => zeilen[at]))];
  return orders.some(order => order.length === lines.length && order.every((text, index) => text === lines[index]));
}

export const checkSeveral = ({ richtig }: StepOf<"mehrfach">, chosen: string[]) => chosen.length === richtig.length && richtig.every(text => chosen.includes(text));

const keys = new WeakMap<object, string>();
/** The name an exercise keeps its results under. It follows from what is asked, so the same exercise counts once wherever it is played. */
export function stepKey(step: Exercise): string {
  let key = keys.get(step);
  if (!key) {
    const text = JSON.stringify([step.art, step.frage, "code" in step ? step.code : "", "richtig" in step ? step.richtig : "zeilen" in step ? step.zeilen : "paare" in step ? step.paare : step.dinge]);
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let index = 0; index < text.length; index++) { const code = text.charCodeAt(index); a = Math.imul(a ^ code, 2654435761); b = Math.imul(b ^ code, 1597334677); }
    keys.set(step, key = `s-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`);
  }
  return key;
}

/** A fixed shuffle: the same seed gives the same order, so nothing moves while an answer is given. It never leaves the solution in place. */
export function mixed<T>(items: T[], seed: string): T[] {
  const rng = createRng(seed);
  for (let attempt = 0; ; attempt++) {
    const order = rng.shuffle(items);
    if (attempt > 8 || items.length < 3 || order.some((item, index) => item !== items[index])) return order;
  }
}

// Playing. What was not solved comes back at the end, until it is.
export type Play = { steps: CourseStep[]; queue: number[]; at: number; solved: number[]; missed: number[]; row: number };
export const startPlay = (steps: CourseStep[]): Play => ({ steps, queue: steps.map((_, index) => index), at: 0, solved: [], missed: [], row: 0 });
export const playing = (play: Play): CourseStep | undefined => play.steps[play.queue[play.at]];
/** Records how an exercise went. `solved` is false as long as the right answer was only shown. */
export function answered(play: Play, right: boolean, solved = right): Play {
  const index = play.queue[play.at];
  if (index === undefined) return play;
  return { ...play, row: right ? play.row + 1 : 0,
    missed: right || play.missed.includes(index) ? play.missed : [...play.missed, index],
    solved: solved ? [...play.solved, index] : play.solved, queue: solved ? play.queue : [...play.queue, index] };
}
export const forward = (play: Play): Play => ({ ...play, at: play.at + 1 });
export const back = (play: Play): Play => ({ ...play, at: Math.max(0, play.at - 1) });
/** How much of the lesson lies behind: a step that comes back does not count before it is solved. */
export const progressOf = (play: Play) => { const seen = new Set(play.queue.slice(0, play.at)); return play.steps.filter((step, index) => isExercise(step) ? play.solved.includes(index) && seen.has(index) : seen.has(index)).length; };

export type ExerciseResult = { key: string; right: boolean };
/** How every exercise of a finished play went at the first try. */
export const resultsOf = (play: Play): ExerciseResult[] => play.steps.flatMap((step, index) => isExercise(step) ? [{ key: stepKey(step), right: !play.missed.includes(index) }] : []);

/** Three stars without a mistake, two with few, one for getting through. */
export function starsFor(missed: number, exercises: number): 1 | 2 | 3 {
  return !missed ? 3 : missed <= Math.max(1, Math.floor(exercises / 4)) ? 2 : 1;
}
