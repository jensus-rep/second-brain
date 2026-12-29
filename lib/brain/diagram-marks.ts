import { LINE_HEIGHT, type TextBlock } from "./diagram-text.ts";

/**
 * One visual language for all diagrams: black lines on white, and one accent colour.
 * The accent fills the place where reading starts and marks lines that lead back.
 */
export type Mark =
  | { kind: "path"; d: string; fill?: "paper" | "ink" | "accent"; line?: "ink" | "accent"; width?: number; dashed?: boolean; run?: boolean } & Told
  | { kind: "text"; x: number; y: number; text: string; size: number; weight: number; anchor: "start" | "middle" | "end" } & Told;
/** `part` is the place in the order of reading; marks without one are the frame. `run`: a point can travel along this line. `keep`: the accent does not follow the reader here. */
type Told = { part?: number; keep?: boolean; alpha?: number };
export type Drawing = { width: number; height: number; marks: Mark[];
  timeline?: { x: number; y: number; width: number; height: number }[] };

export const LINE = 2;
export const round = (value: number) => Math.round(value * 10) / 10;

export function textMarks(block: TextBlock, x: number, top: number, anchor: "start" | "middle" | "end" = "start"): Mark[] {
  return block.lines.map((text, index) => ({ kind: "text", x: round(x), y: round(top + block.size * (LINE_HEIGHT * index + .98)), text, size: block.size, weight: block.weight, anchor }));
}
export function boxPath(x: number, y: number, width: number, height: number, radius: number): string {
  const r = Math.min(radius, width / 2, height / 2);
  return `M${round(x + r)} ${round(y)}H${round(x + width - r)}A${round(r)} ${round(r)} 0 0 1 ${round(x + width)} ${round(y + r)}V${round(y + height - r)}A${round(r)} ${round(r)} 0 0 1 ${round(x + width - r)} ${round(y + height)}H${round(x + r)}A${round(r)} ${round(r)} 0 0 1 ${round(x)} ${round(y + height - r)}V${round(y + r)}A${round(r)} ${round(r)} 0 0 1 ${round(x + r)} ${round(y)}Z`;
}
/** A line through right-angled corners, rounded. */
export function linePath(points: [x: number, y: number][], radius = 12): string {
  const clean = points.filter((point, index) => !index || Math.abs(point[0] - points[index - 1][0]) > .5 || Math.abs(point[1] - points[index - 1][1]) > .5);
  let d = `M${round(clean[0][0])} ${round(clean[0][1])}`;
  for (let i = 1; i < clean.length; i++) {
    const [x, y] = clean[i], after = clean[i + 1];
    if (!after) { d += `L${round(x)} ${round(y)}`; break; }
    const [px, py] = clean[i - 1], inLength = Math.hypot(x - px, y - py), outLength = Math.hypot(after[0] - x, after[1] - y), r = Math.min(radius, inLength / 2, outLength / 2);
    d += `L${round(x - (x - px) / inLength * r)} ${round(y - (y - py) / inLength * r)}Q${round(x)} ${round(y)} ${round(x + (after[0] - x) / outLength * r)} ${round(y + (after[1] - y) / outLength * r)}`;
  }
  return d;
}
/** An open arrow head at the end of a line; dx and dy point in its direction. */
export function headPath(x: number, y: number, dx: number, dy: number, size = 7): string {
  return `M${round(x - dx * size - dy * size)} ${round(y - dy * size + dx * size)}L${round(x)} ${round(y)}L${round(x - dx * size + dy * size)} ${round(y - dy * size - dx * size)}`;
}
export const inPart = (part: number, ...marks: Mark[]): Mark[] => marks.map(mark => ({ ...mark, part }));
export const partCount = (marks: Mark[]) => marks.reduce((count, mark) => Math.max(count, (mark.part ?? -1) + 1), 0);
export const outlined = (d: string, accent = false): Mark => ({ kind: "path", d, fill: accent ? "accent" : "paper", line: "ink" });

/** Moves marks without parsing every form: paths carry absolute coordinates only. */
export function shifted(marks: Mark[], dx: number, dy: number): Mark[] {
  if (!dx && !dy) return marks;
  return marks.map(mark => mark.kind === "text" ? { ...mark, x: round(mark.x + dx), y: round(mark.y + dy) } : { ...mark, d: shiftPath(mark.d, dx, dy) });
}
/** Enlarges a drawn picture, but keeps its line width. */
export function scaled(marks: Mark[], factor: number): Mark[] {
  return marks.map(mark => mark.kind === "text" ? { ...mark, x: round(mark.x * factor), y: round(mark.y * factor), size: round(mark.size * factor) } : { ...mark, d: mapPath(mark.d, value => value * factor, value => value * factor, value => value * factor) });
}
const shiftPath = (d: string, dx: number, dy: number) => mapPath(d, x => x + dx, y => y + dy, radius => radius);
function mapPath(d: string, mapX: (x: number) => number, mapY: (y: number) => number, mapRadius: (radius: number) => number): string {
  return d.replace(/([MLHVAQCSZ])([^MLHVAQCSZ]*)/g, (_, command: string, values: string) => {
    const numbers = (values.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    const moved = numbers.map((value, index) => command === "H" ? mapX(value) : command === "V" ? mapY(value) : command === "A" ? index % 7 < 2 ? mapRadius(value) : index % 7 === 5 ? mapX(value) : index % 7 === 6 ? mapY(value) : value : index % 2 ? mapY(value) : mapX(value));
    return command + moved.map(round).join(" ");
  });
}
