import type { Drawing, Mark } from "./diagram-marks.ts";
import { LINE_HEIGHT, type Measure } from "./diagram-text.ts";
import { spokenPart, type Lexicon } from "./spoken.ts";

/** A label of a drawing that a voice can say, and the place it takes. */
export type SpokenLabel = { text: string; x: number; y: number; width: number; height: number };
type TextMark = Extract<Mark, { kind: "text" }>;

/** Lines of one label follow each other in the same style, one line height apart. */
const continues = (last: TextMark, next: TextMark) =>
  last.x === next.x && last.size === next.size && last.weight === next.weight && last.anchor === next.anchor && Math.abs(next.y - last.y - last.size * LINE_HEIGHT) < 1.5;

export function spokenLabels({ marks }: Drawing, lexicon: Lexicon, measure: Measure): SpokenLabel[] {
  const groups: TextMark[][] = [];
  let open = false;
  for (const mark of marks) {
    if (mark.kind !== "text") { open = false; continue; }
    const last = groups.at(-1);
    if (open && last && continues(last.at(-1)!, mark)) last.push(mark); else groups.push([mark]);
    open = true;
  }
  return groups.flatMap(lines => {
    // A hyphen at the end of a line belongs to the word or only to the break.
    const joined = lines.map(line => line.text).join("\n");
    const text = spokenPart(lexicon, joined.replace(/-\n/g, "-").replace(/\n/g, " ")) ?? spokenPart(lexicon, joined.replace(/-\n/g, "").replace(/\n/g, " "));
    if (!text) return [];
    const { size, weight, anchor, x } = lines[0], width = Math.max(...lines.map(line => measure(line.text, size, weight)));
    return [{ text, x: anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2, y: lines[0].y - size, width, height: lines.at(-1)!.y - lines[0].y + size * 1.3 }];
  });
}
