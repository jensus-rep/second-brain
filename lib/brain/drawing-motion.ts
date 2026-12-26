import { round, type Drawing, type Mark } from "./diagram-marks.ts";

/** When a drawing builds itself up: the start of every mark in milliseconds, and when all of it stands. */
export type BuildPlan = { at: number[]; end: number };
const FRAME = 420, SPAN = 1500, SLOT = 210, LINE_TIME = 380;

export function buildPlan({ marks }: Drawing): BuildPlan {
  const loose = marks.filter(mark => mark.part === undefined).length, parts = [...new Set(marks.map(mark => mark.part ?? -1))].filter(part => part >= 0).sort((a, b) => a - b);
  // A free picture without parts is drawn stroke by stroke, a frame of a few lines at once.
  const frame = !parts.length ? Math.min(SPAN, loose * 60) : loose ? Math.min(FRAME * 2, FRAME / 3 + loose * 12) : 0, slot = Math.min(SLOT, SPAN / Math.max(1, parts.length));
  const led = new Set(marks.flatMap(mark => mark.kind === "path" && mark.run ? [mark.part] : []));
  let seen = 0, end = 0;
  const at = marks.map(mark => {
    // A way is drawn first, then the place it leads to; its arrow head comes when the line has arrived.
    const start = mark.part === undefined ? loose > 1 ? frame * seen++ / loose : 0
      : frame + parts.indexOf(mark.part) * slot + (mark.kind === "path" && !mark.fill && mark.run ? 0 : led.has(mark.part) ? mark.kind === "path" && !mark.fill ? 330 : 200 : 0) + (mark.kind === "text" ? 60 : 0);
    end = Math.max(end, start + LINE_TIME);
    return Math.round(start);
  });
  return { at, end: Math.round(end) };
}

const NUMBERS = /-?\d*\.?\d+/g;
/** Two marks can turn into each other when only their numbers differ. */
const shape = (mark: Mark) => mark.kind === "text" ? `t${mark.part}|${mark.anchor}` : `p${mark.part}|${mark.dashed ? 1 : 0}|${!mark.fill}|${!mark.line}|${mark.d.replace(NUMBERS, "#").replace(/\s+/g, " ")}`;
const same = (a: Mark, b: Mark) => a.kind === "text" ? b.kind === "text" && a.text === b.text && a.size === b.size : b.kind === "path" && a.d === b.d && a.fill === b.fill && a.line === b.line;
const between = (from: number, to: number, share: number) => from + (to - from) * share;

/** A shape that keeps its place and only changes its fill or its group. */
const here = (a: Mark, b: Mark) => a.kind === "path" && b.kind === "path" && !!a.fill && !!b.fill && a.d.replace(NUMBERS, "#") === b.d.replace(NUMBERS, "#") && (a.d.match(NUMBERS) ?? []).slice(0, 2).every((value, index) => Math.abs(Number(value) - Number(b.d.match(NUMBERS)![index])) < 2.5);

/** Which mark of the old drawing becomes which of the new one; -1 for a mark that is new. */
export function pairMarks(from: Mark[], to: Mark[]): number[] {
  // Built alike: the author gave both states the same parts in the same order.
  if (from.length === to.length && from.every((mark, index) => shape(mark) === shape(to[index]))) return to.map((_, index) => index);
  const free = new Set(from.keys()), pairs = to.map(() => -1);
  for (const fits of [(a: Mark, b: Mark) => a.part === b.part && same(a, b), same, here, (a: Mark, b: Mark) => shape(a) === shape(b)])
    to.forEach((mark, index) => { if (pairs[index] >= 0) return; for (const other of free) if (fits(from[other], mark)) { pairs[index] = other; free.delete(other); return; } });
  return pairs;
}

const COUNT = /^(\D*)(\d{1,6})(\D*)$/;
function tweenMark(from: Mark, to: Mark, share: number): Mark {
  if (from.kind === "text" && to.kind === "text") {
    const x = round(between(from.x, to.x, share)), y = round(between(from.y, to.y, share)), size = round(between(from.size, to.size, share));
    if (from.text === to.text) return { ...to, x, y, size };
    const a = COUNT.exec(from.text), b = COUNT.exec(to.text);
    if (a && b && a[1] === b[1] && a[3] === b[3]) return { ...to, x, y, size, text: a[1] + Math.round(between(+a[2], +b[2], share)) + a[3] };
    return { ...(share < .5 ? from : to), x, y, size, alpha: round(Math.abs(1 - 2 * share)) };
  }
  if (from.kind === "path" && to.kind === "path") {
    const values = from.d.match(NUMBERS) ?? []; let index = 0;
    return { ...to, d: to.d.replace(NUMBERS, value => String(round(between(Number(values[index++]), Number(value), share)))) };
  }
  return to;
}

/** One moment on the way from one drawing to the next. */
export function tweenDrawing(from: Drawing, to: Drawing, share: number, pairs = pairMarks(from.marks, to.marks)): Drawing {
  if (share >= 1) return to;
  const kept = new Set(pairs), marks = to.marks.map((mark, index): Mark => pairs[index] < 0 ? { ...mark, alpha: round(share) } : tweenMark(from.marks[pairs[index]], mark, share));
  // What goes away fades before the new marks cover its place.
  from.marks.forEach((mark, index) => { if (!kept.has(index)) marks.push({ ...mark, alpha: round(Math.max(0, 1 - share * 2)) }); });
  return { width: to.width, height: to.height, marks };
}
export const eased = (time: number) => time < .5 ? 4 * time ** 3 : 1 - (2 - 2 * time) ** 3 / 2;
