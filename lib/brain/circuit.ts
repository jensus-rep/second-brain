// A circuit on a grid: parts with terminals, wires with one corner, and the nets they form.

export const PART_KINDS = [
  "batterie", "wechselquelle", "schalter", "taster", "umschalter", "widerstand", "poti", "ldr", "ntc", "lampe", "led", "motor", "summer",
  "kondensator", "spule", "diode", "npn", "sicherung", "voltmeter", "amperemeter",
] as const;
export type PartKind = (typeof PART_KINDS)[number];
export const LED_COLORS = ["rot", "gelb", "gruen", "blau", "weiss"] as const;
export type LedColor = (typeof LED_COLORS)[number];

export type Point = [number, number];
/** `value` is the size in its base unit, `level` the position of a knob, the light or the warmth from 0 to 1. A `turn` from 4 on is mirrored. */
export type Part = { id: string; kind: PartKind; x: number; y: number; turn: number; value?: number; level?: number; on?: boolean; color?: LedColor };
/** A wire runs from a to b with at most one corner; `bend` says whether it leaves a horizontally or vertically. */
export type Wire = { id: string; a: Point; b: Point; bend: "h" | "v" };
export type Circuit = { parts: Part[]; wires: Wire[] };
export const MAX_PARTS = 60, MAX_WIRES = 150, MAX_GRID = 40;

type Unit = "V" | "Ω" | "F" | "H" | "A";
export type PartInfo = {
  title: string; prefix: string;
  /** Terminals around the centre in grid steps; the first one is the plus side where that matters. */
  terminals: readonly Point[]; names?: readonly string[];
  unit?: Unit; values?: readonly number[]; standard?: number; valueName?: string; levelName?: string; polar?: boolean;
};
const LINE: readonly Point[] = [[-2, 0], [2, 0]];
const POLES = ["Plus", "Minus"], ANODE = ["Anode (+)", "Kathode (−)"];
const RESISTORS = [10, 22, 47, 100, 150, 220, 330, 470, 680, 1000, 2200, 4700, 10_000, 22_000, 47_000, 100_000, 220_000, 1_000_000] as const;
const CELLS = [1.5, 3, 4.5, 6, 9, 12] as const;
export const PART_INFO: Record<PartKind, PartInfo> = {
  batterie: { title: "Batterie", prefix: "B", terminals: LINE, names: POLES, unit: "V", values: CELLS, standard: 9, valueName: "Spannung", polar: true },
  wechselquelle: { title: "Wechselquelle", prefix: "G", terminals: LINE, unit: "V", values: [3, 6, 9, 12], standard: 9, valueName: "Scheitelspannung" },
  schalter: { title: "Schalter", prefix: "S", terminals: LINE },
  taster: { title: "Taster", prefix: "T", terminals: LINE },
  umschalter: { title: "Umschalter", prefix: "U", terminals: [[-2, 0], [2, -1], [2, 1]], names: ["Mitte", "Kontakt 1", "Kontakt 2"] },
  widerstand: { title: "Widerstand", prefix: "R", terminals: LINE, unit: "Ω", values: RESISTORS, standard: 470, valueName: "Widerstand" },
  poti: { title: "Drehregler", prefix: "P", terminals: [[-2, 0], [2, 0], [0, -2]], names: ["Ende 1", "Ende 2", "Schleifer"], unit: "Ω", values: [100, 470, 1000, 10_000, 100_000], standard: 1000, valueName: "Gesamtwiderstand", levelName: "Drehknopf" },
  ldr: { title: "Lichtsensor", prefix: "F", terminals: LINE, levelName: "Helligkeit" },
  ntc: { title: "Temperatursensor", prefix: "N", terminals: LINE, unit: "Ω", values: [1000, 10_000, 100_000], standard: 10_000, valueName: "Widerstand bei 25 °C", levelName: "Temperatur" },
  lampe: { title: "Lampe", prefix: "L", terminals: LINE, unit: "V", values: [3, 4.5, 6, 9, 12], standard: 9, valueName: "Nennspannung" },
  led: { title: "LED", prefix: "D", terminals: LINE, names: ANODE, polar: true },
  motor: { title: "Motor", prefix: "M", terminals: LINE, names: POLES, unit: "V", values: [3, 6, 9, 12], standard: 9, valueName: "Nennspannung" },
  summer: { title: "Summer", prefix: "H", terminals: LINE },
  kondensator: { title: "Kondensator", prefix: "C", terminals: LINE, unit: "F", values: [1e-6, 1e-5, 4.7e-5, 1e-4, 2.2e-4, 4.7e-4, 1e-3, 2.2e-3, 4.7e-3], standard: 1e-3, valueName: "Kapazität" },
  spule: { title: "Spule", prefix: "W", terminals: LINE, unit: "H", values: [1, 5, 10, 20, 50], standard: 20, valueName: "Induktivität" },
  diode: { title: "Diode", prefix: "D", terminals: LINE, names: ANODE, polar: true },
  npn: { title: "Transistor", prefix: "Q", terminals: [[-2, 0], [0, -2], [0, 2]], names: ["Basis", "Kollektor", "Emitter"], polar: true },
  sicherung: { title: "Sicherung", prefix: "F", terminals: LINE, unit: "A", values: [0.05, 0.1, 0.25, 0.5, 1], standard: 0.25, valueName: "Nennstrom" },
  voltmeter: { title: "Spannungsmesser", prefix: "V", terminals: LINE, names: POLES },
  amperemeter: { title: "Strommesser", prefix: "A", terminals: LINE, names: ["Plus (Eingang)", "Minus (Ausgang)"] },
};
export const LED_INFO: Record<LedColor, { title: string; volts: number }> = {
  rot: { title: "Rot", volts: 2 }, gelb: { title: "Gelb", volts: 2.1 }, gruen: { title: "Grün", volts: 2.2 }, blau: { title: "Blau", volts: 3 }, weiss: { title: "Weiß", volts: 3 },
};
export const partValue = (part: Part) => part.value ?? PART_INFO[part.kind].standard ?? 0;
export const partLevel = (part: Part) => part.level ?? 0.5;
export const ledColor = (part: Part): LedColor => part.color ?? "rot";

const PREFIXES: [number, string][] = [[1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"]];
/** Three digits and the prefix that keeps the number short: 0.0149 A becomes „14,9 mA“. */
export function formatQuantity(value: number, unit: string, digits = 3): string {
  const size = Math.abs(value);
  if (size < 1e-9) return `0 ${unit}`;
  // 999.6 mA is shown as 1 A, so the prefix follows the rounded number.
  const rounded = Number(size.toPrecision(digits)), [factor, prefix] = PREFIXES.find(([limit]) => rounded >= limit) ?? PREFIXES.at(-1)!;
  return `${value < 0 ? "−" : ""}${Number((size / factor).toPrecision(digits)).toLocaleString("de-DE", { maximumFractionDigits: 3, useGrouping: false })} ${prefix}${unit}`;
}
export const formatValue = (part: Part): string => { const { unit } = PART_INFO[part.kind]; return unit ? formatQuantity(partValue(part), unit) : ""; };

export const pointKey = ([x, y]: Point) => `${x},${y}`;
export const samePoint = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
/** Quarter turns clockwise, as seen on the screen; from 4 on left and right are swapped before. */
export function turned([x, y]: Point, turn: number): Point {
  let point: Point = [turn >= 4 ? -x || 0 : x, y];
  for (let i = 0; i < turn % 4; i++) point = [-point[1] || 0, point[0]];
  return point;
}
export const terminalsOf = (part: Part): Point[] => PART_INFO[part.kind].terminals.map(point => { const [x, y] = turned(point, part.turn); return [part.x + x, part.y + y]; });

export function wirePoints({ a, b, bend }: Pick<Wire, "a" | "b" | "bend">): Point[] {
  if (a[0] === b[0] || a[1] === b[1]) return [a, b];
  return [a, bend === "h" ? [b[0], a[1]] : [a[0], b[1]], b];
}
/** Steps from the start of the wire to a point on it, or null when it does not lie on the wire. */
export function placeOnWire(points: Point[], [x, y]: Point): number | null {
  let before = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i];
    if (x >= Math.min(ax, bx) && x <= Math.max(ax, bx) && y >= Math.min(ay, by) && y <= Math.max(ay, by)) return before + Math.abs(x - ax) + Math.abs(y - ay);
    before += Math.abs(bx - ax) + Math.abs(by - ay);
  }
  return null;
}
/** The part of a wire between two places on it, with the corner if it lies in between. */
function slice(points: Point[], from: number, to: number): Point[] {
  const result: Point[] = [];
  let before = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i], length = Math.abs(bx - ax) + Math.abs(by - ay), dx = Math.sign(bx - ax), dy = Math.sign(by - ay);
    const start = Math.max(from - before, 0), end = Math.min(to - before, length);
    if (start < end) {
      if (!result.length) result.push([ax + dx * start, ay + dy * start]);
      result.push([ax + dx * end, ay + dy * end]);
    }
    before += length;
  }
  return result;
}

/** A piece of wire between two places where something is connected. */
export type Edge = { id: string; wireId: string; from: number; to: number; path: Point[]; length: number; net: number };
export type Nets = {
  points: Point[]; /** Net of every point. */ netOf: number[]; count: number; edges: Edge[];
  /** Point index of every terminal of a part. */ terminals: Map<string, number[]>;
  /** Places where three or more ends meet. */ joints: Point[];
};

/**
 * Finds what is connected. Ends of wires and terminals connect where they touch each other or lie
 * on a wire. Two wires that only cross do not touch, as in every circuit diagram.
 */
export function netsOf(circuit: Circuit): Nets {
  const index = new Map<string, number>(), points: Point[] = [], ends: number[] = [];
  const at = (point: Point) => {
    const key = pointKey(point), known = index.get(key);
    if (known !== undefined) return known;
    index.set(key, points.length); points.push(point); ends.push(0);
    return points.length - 1;
  };
  const terminals = new Map(circuit.parts.map(part => [part.id, terminalsOf(part).map(point => { const i = at(point); ends[i]++; return i; })]));
  const wires = circuit.wires.filter(wire => !samePoint(wire.a, wire.b));
  for (const wire of wires) { at(wire.a); at(wire.b); }
  const parent = points.map((_, i) => i);
  const root = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const edges: Edge[] = [];
  for (const wire of wires) {
    const line = wirePoints(wire);
    const stops = points.flatMap((point, i) => { const place = placeOnWire(line, point); return place === null ? [] : [{ i, place }]; }).sort((a, b) => a.place - b.place);
    for (let s = 1; s < stops.length; s++) {
      const from = stops[s - 1], to = stops[s];
      edges.push({ id: `${wire.id}:${s}`, wireId: wire.id, from: from.i, to: to.i, path: slice(line, from.place, to.place), length: to.place - from.place, net: 0 });
      ends[from.i]++; ends[to.i]++;
      parent[root(from.i)] = root(to.i);
    }
  }
  const numbers = new Map<number, number>();
  const netOf = points.map((_, i) => { const r = root(i); if (!numbers.has(r)) numbers.set(r, numbers.size); return numbers.get(r)!; });
  for (const edge of edges) edge.net = netOf[edge.from];
  return { points, netOf, count: numbers.size, edges, terminals, joints: points.filter((_, i) => ends[i] > 2) };
}

/** Shorthand for the circuits that come with the app: `[kind, x, y, turn, details]` and `[ax, ay, bx, by, bend]`. */
export type PartRow = [kind: PartKind, x: number, y: number, turn?: number, details?: Partial<Omit<Part, "kind" | "x" | "y" | "turn">>];
export type WireRow = [ax: number, ay: number, bx: number, by: number, bend?: "h" | "v"];
export function buildCircuit(parts: PartRow[], wires: WireRow[] = []): Circuit {
  return {
    parts: parts.map(([kind, x, y, turn = 0, details], i) => ({ id: `t${i + 1}`, kind, x, y, turn, ...details })),
    wires: wires.map(([ax, ay, bx, by, bend = "h"], i) => ({ id: `k${i + 1}`, a: [ax, ay], b: [bx, by], bend })),
  };
}
