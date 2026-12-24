import { textMarks, type Mark } from "./diagram-marks.ts";
import { balancedText, wrapText, type Measure } from "./diagram-text.ts";

export type Step = { number: string; head: string; more: string };
/** "1 Thema finden" brings its own number, "Gast · Bonjour." and "Input: Merkmale" have two levels. */
export function readSteps(texts: string[], numbered: boolean): Step[] {
  const own = texts.length > 1 && texts.every((text, index) => new RegExp(`^${index + 1}[.)]?\\s+\\S`).test(text));
  const steps = texts.map((text, index) => {
    const rest = own ? text.replace(/^\d+[.)]?\s+/, "") : text, parts = /^(.{1,40}?)(?::\s+| · )(.+)$/.exec(rest);
    return { number: own || numbered ? String(index + 1) : "", head: parts?.[1] ?? rest, more: parts?.[2] ?? "" };
  });
  // "5: Fahren", "7: Parken": the times themselves are the numbers.
  return numbered && steps.every(step => step.more && /^\d{1,3}$/.test(step.head)) ? steps.map(step => ({ number: step.head, head: step.more, more: "" })) : steps;
}
export function stepText(step: Step, width: number, size: number, measure: Measure, balance = false) {
  const wrap = balance ? balancedText : wrapText;
  const head = wrap(step.head, width, size, 600, measure), more = step.more ? wrap(step.more, width, size - 1, 400, measure) : null;
  return { head, more, width: Math.max(head.width, more?.width ?? 0), height: head.height + (more ? more.height + 2 : 0), split: Math.max(head.split, more?.split ?? 0) };
}
export const stepMarks = (text: ReturnType<typeof stepText>, x: number, top: number, anchor: "start" | "middle" | "end" = "start"): Mark[] =>
  [...textMarks(text.head, x, top, anchor), ...(text.more ? textMarks(text.more, x, top + text.head.height + 2, anchor) : [])];
