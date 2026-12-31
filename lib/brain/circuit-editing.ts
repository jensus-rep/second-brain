import { MAX_PARTS, MAX_WIRES, PART_INFO, placeOnWire, pointKey, samePoint, terminalsOf, turned, wirePoints, type Circuit, type Part, type PartKind, type Point, type Wire } from "./circuit.ts";

// Changes to a circuit. All of them return a new circuit; what cannot be done returns null.

export type Size = { width: number; height: number };
const BODY: Partial<Record<PartKind, readonly Point[]>> = { umschalter: [[-1, 0], [0, 0], [1, 0], [1, -1], [1, 1]], poti: [[-1, 0], [0, 0], [1, 0], [0, -1]], npn: [[0, 0], [-1, 0], [0, -1], [0, 1]] };
/** Grid places a part covers besides its terminals. */
export const bodyOf = (part: Part): Point[] => (BODY[part.kind] ?? [[-1, 0], [0, 0], [1, 0]]).map(point => { const [x, y] = turned(point, part.turn); return [part.x + x, part.y + y]; });

const inside = ([x, y]: Point, { width, height }: Size) => x >= 0 && y >= 0 && x <= width && y <= height;
export function fits(circuit: Circuit, part: Part, size: Size): boolean {
  const body = bodyOf(part), ends = terminalsOf(part);
  if (![...body, ...ends].every(point => inside(point, size))) return false;
  const taken = new Set<string>(), others = new Set<string>();
  for (const other of circuit.parts) if (other.id !== part.id) { for (const point of bodyOf(other)) taken.add(pointKey(point)); for (const point of terminalsOf(other)) others.add(pointKey(point)); }
  return !body.some(point => taken.has(pointKey(point)) || others.has(pointKey(point))) && !ends.some(point => taken.has(pointKey(point)));
}

function freeId(prefix: string, taken: { id: string }[]): string {
  const ids = new Set(taken.map(item => item.id));
  for (let i = taken.length + 1; ; i++) if (!ids.has(prefix + i)) return prefix + i;
}

export function addPart(circuit: Circuit, part: Omit<Part, "id">, size: Size): { circuit: Circuit; id: string } | null {
  const added = { ...part, id: freeId("t", circuit.parts) };
  return circuit.parts.length < MAX_PARTS && fits(circuit, added, size) ? { circuit: { ...circuit, parts: [...circuit.parts, added] }, id: added.id } : null;
}
/** A gap between two loose ends that is just as wide as the part. */
function gapFor(circuit: Circuit, kind: PartKind, size: Size): Omit<Part, "id"> | null {
  if (PART_INFO[kind].terminals.length !== 2) return null;
  const ends = new Map<string, { point: Point; count: number }>();
  const touch = (point: Point) => { const key = pointKey(point), entry = ends.get(key) ?? { point, count: 0 }; entry.count++; ends.set(key, entry); };
  for (const wire of circuit.wires) { touch(wire.a); touch(wire.b); }
  for (const part of circuit.parts) terminalsOf(part).forEach(touch);
  const loose = [...ends.values()].filter(({ point, count }) => count === 1 && !circuit.wires.some(wire => !samePoint(wire.a, point) && !samePoint(wire.b, point) && placeOnWire(wirePoints(wire), point) !== null)).map(({ point }) => point);
  for (const [x, y] of loose) for (const turn of [0, 1]) {
    const [dx, dy] = turned([4, 0], turn);
    if (!loose.some(other => samePoint(other, [x + dx, y + dy]))) continue;
    const part = { kind, x: x + dx / 2, y: y + dy / 2, turn };
    if (fits(circuit, { ...part, id: "" }, size)) return part;
  }
  return null;
}
/** A place for a part that is tapped in the box: a gap that waits for it, otherwise free room near the middle. */
export function freePlace(circuit: Circuit, kind: PartKind, size: Size): Omit<Part, "id"> | null {
  const gap = gapFor(circuit, kind, size);
  if (gap) return gap;
  const middle: Point = [Math.round(size.width / 2), Math.round(size.height / 2)], covered = (part: Omit<Part, "id">) => {
    const points = [...bodyOf({ ...part, id: "" }), ...terminalsOf({ ...part, id: "" })];
    return points.some(point => circuit.wires.some(wire => placeOnWire(wirePoints(wire), point) !== null) || circuit.parts.some(other => terminalsOf(other).some(end => samePoint(end, point))));
  };
  // With room to spare, bodies and names do not touch each other.
  const reach = (turn: number) => turn % 2 ? [2, 3] : [3, 2], crowded = (part: Omit<Part, "id">) => circuit.parts.some(other => { const [w, h] = reach(part.turn), [ow, oh] = reach(other.turn); return Math.abs(part.x - other.x) < w + ow - 1 && Math.abs(part.y - other.y) < h + oh - 1; });
  let best: { part: Omit<Part, "id">; cost: number } | null = null;
  for (let x = 2; x <= size.width - 2; x++) for (let y = 1; y < size.height; y++) for (const turn of [0, 1]) {
    const part = { kind, x, y, turn };
    if (!fits(circuit, { ...part, id: "" }, size)) continue;
    const cost = Math.hypot(x - middle[0], y - middle[1]) + turn * 2 + (covered(part) ? 100 : 0) + (crowded(part) ? 50 : 0);
    if (!best || cost < best.cost) best = { part, cost };
  }
  return best?.part ?? null;
}

/** The corner that touches the least: a wire over a foreign terminal would connect to it by mistake. */
export function bestBend(circuit: Circuit, a: Point, b: Point, skip?: string): "h" | "v" {
  const terminals = circuit.parts.flatMap(terminalsOf), bodies = circuit.parts.flatMap(bodyOf), wires = circuit.wires.filter(wire => wire.id !== skip);
  const cost = (bend: "h" | "v") => {
    const line = wirePoints({ a, b, bend }), inner = (point: Point) => !samePoint(point, a) && !samePoint(point, b) && placeOnWire(line, point) !== null;
    return terminals.filter(inner).length * 10 + bodies.filter(point => placeOnWire(line, point) !== null).length * 4 + wires.flatMap(wire => [wire.a, wire.b, ...wirePoints(wire).slice(1, -1)]).filter(inner).length * 5;
  };
  return cost("v") < cost("h") ? "v" : "h";
}
export function addWire(circuit: Circuit, a: Point, b: Point): { circuit: Circuit; id: string } | null {
  const same = (wire: Wire) => samePoint(wire.a, a) && samePoint(wire.b, b) || samePoint(wire.a, b) && samePoint(wire.b, a);
  if (samePoint(a, b) || circuit.wires.length >= MAX_WIRES || circuit.wires.some(same)) return null;
  const id = freeId("k", circuit.wires);
  return { circuit: { ...circuit, wires: [...circuit.wires, { id, a, b, bend: bestBend(circuit, a, b) }] }, id };
}

/** Puts a part elsewhere. Wires follow its terminals, except where another part holds the same place. */
export function placePart(circuit: Circuit, id: string, change: Partial<Pick<Part, "x" | "y" | "turn">>, size: Size): Circuit | null {
  const part = circuit.parts.find(item => item.id === id);
  if (!part) return null;
  const moved = { ...part, ...change };
  if (!fits(circuit, moved, size)) return null;
  const held = new Set(circuit.parts.filter(item => item.id !== id).flatMap(terminalsOf).map(pointKey));
  const from = terminalsOf(part), to = terminalsOf(moved);
  const target = (point: Point): Point => { const i = held.has(pointKey(point)) ? -1 : from.findIndex(end => samePoint(end, point)); return i < 0 ? point : to[i]; };
  const next: Circuit = { ...circuit, parts: circuit.parts.map(item => item.id === id ? moved : item) };
  return { ...next, wires: circuit.wires.flatMap(wire => {
    const a = target(wire.a), b = target(wire.b);
    if (samePoint(a, b)) return [];
    if (a === wire.a && b === wire.b) return [wire];
    // A wire that moves as a whole keeps its corner.
    return [{ ...wire, a, b, bend: a !== wire.a && b !== wire.b ? wire.bend : bestBend(next, a, b, wire.id) }];
  }) };
}
export function turnPart(circuit: Circuit, id: string, size: Size): Circuit | null {
  const part = circuit.parts.find(item => item.id === id);
  if (!part) return null;
  const mirrored = part.turn >= 4 ? 4 : 0;
  // Where a quarter turn has no room, the half one often has.
  for (const step of [1, 2, 3]) { const next = placePart(circuit, id, { turn: mirrored + (part.turn % 4 + step) % 4 }, size); if (next) return next; }
  return null;
}
export function mirrorPart(circuit: Circuit, id: string, size: Size): Circuit | null {
  const part = circuit.parts.find(item => item.id === id);
  return part ? placePart(circuit, id, { turn: (part.turn + 4) % 8 }, size) : null;
}
export const changePart = (circuit: Circuit, id: string, change: Partial<Part>): Circuit => ({ ...circuit, parts: circuit.parts.map(part => part.id === id ? { ...part, ...change } : part) });
export const bendWire = (circuit: Circuit, id: string): Circuit => ({ ...circuit, wires: circuit.wires.map(wire => wire.id === id ? { ...wire, bend: wire.bend === "h" ? "v" : "h" } : wire) });
export const removeItem = (circuit: Circuit, id: string): Circuit => ({ parts: circuit.parts.filter(part => part.id !== id), wires: circuit.wires.filter(wire => wire.id !== id) });

/** The place on the grid that a finger or a pointer means. Terminals win over plain grid places. */
export function snap(circuit: Circuit, x: number, y: number, reach: number, size: Size): { point: Point; terminal: boolean } {
  let best: Point | null = null, distance = reach;
  for (const end of [...circuit.parts.flatMap(terminalsOf), ...circuit.wires.flatMap(wire => [wire.a, wire.b])]) {
    const d = Math.hypot(end[0] - x, end[1] - y);
    if (d < distance) { best = end; distance = d; }
  }
  if (best) return { point: best, terminal: true };
  return { point: [Math.min(size.width, Math.max(0, Math.round(x))), Math.min(size.height, Math.max(0, Math.round(y)))], terminal: false };
}
export type Hit = { kind: "part" | "wire"; id: string } | null;
export function hitTest(circuit: Circuit, x: number, y: number, reach: number): Hit {
  let hit: Hit = null, distance = Infinity;
  for (const part of circuit.parts) for (const [bx, by] of bodyOf(part)) { const d = Math.max(Math.abs(bx - x), Math.abs(by - y)); if (d <= 0.8 && d < distance) { hit = { kind: "part", id: part.id }; distance = d; } }
  if (hit) return hit;
  distance = reach;
  for (const wire of circuit.wires) {
    const line = wirePoints(wire);
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i], cx = Math.min(Math.max(x, Math.min(ax, bx)), Math.max(ax, bx)), cy = Math.min(Math.max(y, Math.min(ay, by)), Math.max(ay, by));
      const d = Math.hypot(cx - x, cy - y);
      if (d < distance) { hit = { kind: "wire", id: wire.id }; distance = d; }
    }
  }
  return hit;
}
/** The shortest name that tells parts of one kind apart: L1, L2 … */
export function partNames(circuit: Circuit): Map<string, string> {
  const counts = new Map<string, number>();
  return new Map(circuit.parts.map(part => { const { prefix } = PART_INFO[part.kind], n = (counts.get(prefix) ?? 0) + 1; counts.set(prefix, n); return [part.id, prefix + n]; }));
}
