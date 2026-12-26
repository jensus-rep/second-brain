import { boxPath, headPath, linePath, type Mark } from "./diagram-marks.ts";

/**
 * Parts of a freely drawn picture on a field 360 wide, one string each, e.g. "kreis 180 60 40 akzent".
 * Every part becomes marks of the common visual language; nothing is passed on as markup.
 */
export const FIELD = 360;
const STYLES = new Set(["akzent", "tinte", "linie", "akzentlinie", "flaeche", "gestrichelt", "dick", "fein"]);
const PATH = /^M[MLHVAQCSZ\d\s.,-]+$/;

type Look = Pick<Extract<Mark, { kind: "path" }>, "fill" | "line" | "width" | "dashed">;
/** Closed shapes are white with a black line; words after the numbers change that. */
function look(words: string[], open = false): Look {
  const has = (word: string) => words.includes(word), accentLine = has("akzentlinie") || (open && has("akzent"));
  const fill = open || has("linie") || has("akzentlinie") ? undefined : has("akzent") ? "accent" : has("tinte") ? "ink" : "paper";
  return { fill, line: has("flaeche") ? undefined : accentLine ? "accent" : "ink", width: has("dick") ? 4 : has("fein") ? 1.2 : 2, dashed: has("gestrichelt") || undefined };
}
const circle = (x: number, y: number, r: number) => boxPath(x - r, y - r, r * 2, r * 2, r);

export function parsePart(part: string): Mark[] | null {
  if (part === "schritt") return [];
  const [, kind, rest] = /^([a-z]+)\s+(.+)$/s.exec(part) ?? [];
  if (!kind) return null;
  if (kind === "text") {
    const match = /^(-?[\d.]+) (-?[\d.]+) (links|mitte|rechts) ([\d.]+) (?:(fett|normal) )?(.+)$/s.exec(rest);
    if (!match) return null;
    const [, x, y, side, size, weight, text] = match;
    return text.split("|").map((line, index) => ({ kind: "text", x: +x, y: +y + index * +size * 1.25, text: line.trim(), size: +size, weight: weight === "fett" ? 600 : 400, anchor: side === "links" ? "start" : side === "rechts" ? "end" : "middle" }));
  }
  const tokens = rest.split(/\s+/), words: string[] = [];
  while (tokens.length && STYLES.has(tokens.at(-1)!)) words.push(tokens.pop()!);
  if (kind === "pfad") {
    const d = tokens.join(" ");
    return PATH.test(d) ? [{ kind: "path", d, ...look(words, !/Z\s*$/.test(d) && !words.includes("akzent") && !words.includes("tinte") && !words.includes("flaeche")) }] : null;
  }
  const n = tokens.map(Number);
  if (n.some(value => !Number.isFinite(value))) return null;
  const path = (d: string, open = false): Mark => ({ kind: "path", d, ...look(words, open) });
  switch (kind) {
    case "kreis": return n.length === 3 ? [path(circle(n[0], n[1], n[2]))] : null;
    case "kasten": return n.length === 4 || n.length === 5 ? [path(boxPath(n[0], n[1], n[2], n[3], n[4] ?? 0))] : null;
    case "linie": case "pfeil": {
      if (n.length < 4 || n.length % 2) return null;
      const points = Array.from({ length: n.length / 2 }, (_, index) => [n[index * 2], n[index * 2 + 1]] as [number, number]), [from, to] = points.slice(-2);
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, line = path(linePath(points), true);
      return kind === "linie" ? [line] : [{ ...line, run: true } as Mark, { ...line, dashed: undefined, d: headPath(to[0], to[1], (to[0] - from[0]) / length, (to[1] - from[1]) / length) } as Mark];
    }
    case "bogen": {
      if (n.length !== 6) return null;
      const [x1, y1, cx, cy, x2, y2] = n, length = Math.hypot(x2 - cx, y2 - cy) || 1, line = path(`M${x1} ${y1}Q${cx} ${cy} ${x2} ${y2}`, true);
      return [{ ...line, run: true } as Mark, { ...line, dashed: undefined, d: headPath(x2, y2, (x2 - cx) / length, (y2 - cy) / length) } as Mark];
    }
    case "mensch": { // Middle of the feet and full height.
      if (n.length !== 3) return null;
      const [x, y, h] = n, r = h * .17, w = h * .24, top = y - h + r * 2 + h * .06;
      return [path(circle(x, y - h + r, r)), path(`M${x - w} ${y}V${top + w}A${w} ${w} 0 0 1 ${x + w} ${top + w}V${y}Z`)];
    }
    case "nummer": return n.length === 3 ? [path(circle(n[0], n[1], 14)), { kind: "text", x: n[0], y: n[1] + 5.5, text: String(n[2]), size: 15, weight: 700, anchor: "middle" }] : null;
    default: return null;
  }
}
