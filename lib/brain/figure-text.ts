import type { Mark } from "./diagram-marks.ts";
import { boxPath, inPart, outlined, partCount, shifted, type Drawing } from "./diagram-marks.ts";
import { stepMarks, stepText } from "./diagram-steps.ts";
import type { Measure } from "./diagram-text.ts";
import type { Item } from "./figure-schema.ts";

export const INSET = 1;
export type Label = ReturnType<typeof stepText>;
export const itemText = (item: Item, width: number, size: number, measure: Measure, balance = false): Label =>
  stepText({ number: "", head: item.titel, more: item.text }, width, size, measure, balance);
export const itemMarks = stepMarks;
export const dot = (x: number, y: number, r: number, fill: "ink" | "accent" | "paper" = "ink"): Mark => ({ kind: "path", d: boxPath(x - r, y - r, r * 2, r * 2, r), fill, line: "ink" });
export const word = (x: number, y: number, text: string, size: number, weight: number, anchor: "start" | "middle" | "end" = "start"): Mark => ({ kind: "text", x, y, text, size, weight, anchor });

/** Explanations beside a picture, or below it when there is no room. "1 Begriff" gets its number in a circle. */
export function withLegend(picture: Drawing, legend: Item[] | undefined, width: number, measure: Measure, first = partCount(picture.marks)): Drawing {
  if (!legend?.length) return picture;
  const beside = width - picture.width >= 220, gap = beside ? 32 : 0, left = beside ? picture.width + gap : 0;
  const entries = legend.map(entry => ({ entry, number: /^(\d) (.+)$/.exec(entry.titel) })), indent = entries.some(entry => entry.number) ? 40 : 0;
  const texts = entries.map(({ entry, number }) => itemText(number ? { ...entry, titel: number[2] } : entry, Math.min(420, width - left - indent), 17, measure));
  const rows = texts.map(text => Math.max(indent ? 28 : 0, text.height)), total = rows.reduce((sum, row) => sum + row + 14, -14);
  const height = beside ? Math.max(picture.height, total + 2) : picture.height + 20 + total + 2;
  const marks = shifted(picture.marks, beside ? 0 : (width - picture.width) / 2, beside ? (height - picture.height) / 2 : 0);
  let y = beside ? (height - total) / 2 : picture.height + 20;
  texts.forEach((text, index) => {
    const { entry, number } = entries[index], own: Mark[] = [];
    if (number) own.push(outlined(boxPath(left + INSET, y, 28, 28, 14), entry.betont), word(left + 15, y + 19.5, number[1], 15, 700, "middle"));
    own.push(...itemMarks(text, left + indent, number && text.height < 28 ? y + (28 - text.height) / 2 : y + (number ? 2 : 0)));
    marks.push(...inPart(first + index, ...own));
    y += rows[index] + 14;
  });
  return { width, height: Math.ceil(height), marks };
}
