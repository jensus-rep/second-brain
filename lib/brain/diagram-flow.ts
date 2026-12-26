import type { DiagramEdge, DiagramGraph, DiagramNode } from "./diagram-graph.ts";
import { boxPath, headPath, inPart, LINE, linePath, outlined, partCount, shifted, textMarks, type Drawing, type Mark } from "./diagram-marks.ts";
import { readSteps, stepMarks, stepText } from "./diagram-steps.ts";
import { balancedText, wrapText, type Measure, type TextBlock } from "./diagram-text.ts";

/** Branching diagrams, read from top to bottom: ranks, order within a rank, positions, then right-angled lines. */
type Vertex = { node: DiagramNode | null; part: number; rank: number; x: number; width: number; height: number };
type Segment = { from: Vertex; to: Vertex; edge: DiagramEdge; first: boolean; last: boolean; startX: number; endX: number; lane: number };
type Cell = { width: number; height: number; marks: (x: number, y: number) => Mark[] };
type Back = { edge: DiagramEdge; from: Vertex; to: Vertex; side: 1 | -1; label: TextBlock | null; column: number; fromSide: boolean; toSide: boolean };

const GAP = 16, PAD_Y = 11, LANE = 13, LABEL = 15;

/** Diagrams that stand together are told one after the other. */
function inTurn(drawings: Drawing[]): Drawing[] {
  let before = 0;
  return drawings.map(drawing => { const first = before; before += partCount(drawing.marks); return { ...drawing, marks: drawing.marks.map(mark => mark.part === undefined ? mark : { ...mark, part: mark.part + first }) }; });
}

export function drawFlow(parts: DiagramGraph[], width: number, measure: Measure): Drawing {
  const column = (width - 28 * (parts.length - 1)) / parts.length;
  if (parts.length > 1 && parts.length <= 3 && column >= 210) {
    const drawings = inTurn(parts.map(part => drawPart(part, column, measure)));
    if (drawings.every(drawing => drawing.width <= column)) return {
      width, height: Math.max(...drawings.map(drawing => drawing.height)),
      marks: drawings.flatMap((drawing, index) => shifted(drawing.marks, index * (column + 28) + (column - drawing.width) / 2, 0)),
    };
  }
  let y = 0;
  const drawings = inTurn(parts.map(part => drawPart(part, width, measure))), full = Math.max(...drawings.map(drawing => drawing.width));
  const marks = drawings.flatMap(drawing => { const moved = shifted(drawing.marks, (full - drawing.width) / 2, y); y += drawing.height + 26; return moved; });
  return { width: full, height: y - 26, marks };
}

/** Edges that lead back to a step on the way to them; without them the graph has a clear top and bottom. */
function backEdges({ nodes, edges }: DiagramGraph): Set<DiagramEdge> {
  const state = new Map<string, "open" | "done">(), back = new Set<DiagramEdge>();
  const visit = (id: string) => {
    state.set(id, "open");
    for (const edge of edges) if (edge.from === id) {
      if (state.get(edge.to) === "open") back.add(edge);
      else if (!state.has(edge.to)) visit(edge.to);
    }
    state.set(id, "done");
  };
  // A dashed line into the first step is feedback, not a beginning before it.
  const starts = nodes.filter(node => !edges.some(edge => edge.to === node.id && !edge.dashed));
  for (const node of [...starts, ...nodes]) if (!state.has(node.id)) visit(node.id);
  return back;
}

function ranksOf({ nodes, below }: DiagramGraph, forward: DiagramEdge[]): Map<string, number> {
  const rank = new Map(nodes.map(node => [node.id, 0]));
  const reaches = (from: string, to: string): boolean => from === to || forward.some(edge => edge.from === from && reaches(edge.to, to));
  const links = [...forward, ...below.filter(([from, to]) => !reaches(to, from)).map(([from, to]) => ({ from, to }))];
  for (let changed = true, rounds = 0; changed && rounds < 200; rounds++) {
    changed = false;
    for (const edge of links) if (rank.get(edge.to)! <= rank.get(edge.from)!) { rank.set(edge.to, rank.get(edge.from)! + 1); changed = true; }
  }
  // A side input stands right above the step it feeds, not at the very top.
  for (const node of nodes) if (!links.some(edge => edge.to === node.id)) {
    const next = links.filter(edge => edge.from === node.id).map(edge => rank.get(edge.to)!);
    if (next.length) rank.set(node.id, Math.min(...next) - 1);
  }
  return rank;
}

const crossings = (layers: Vertex[][], segments: Segment[]) => {
  const place = new Map(layers.flatMap(layer => layer.map((vertex, index): [Vertex, number] => [vertex, index])));
  let count = 0;
  for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) {
    const a = segments[i], b = segments[j];
    if (a.from.rank === b.from.rank && (place.get(a.from)! - place.get(b.from)!) * (place.get(a.to)! - place.get(b.to)!) < 0) count++;
  }
  return count;
};

function orderLayers(layers: Vertex[][], segments: Segment[]) {
  let best = layers.map(layer => [...layer]), fewest = crossings(best, segments);
  const current = layers.map(layer => [...layer]);
  for (let round = 0; round < 10 && fewest; round++) {
    const down = round % 2 === 0;
    for (const layer of down ? current : [...current].reverse()) {
      const other = current[layer[0].rank + (down ? -1 : 1)];
      if (!other) continue;
      const center = new Map(layer.map((vertex, index) => {
        const near = segments.flatMap(segment => down ? segment.to === vertex ? [other.indexOf(segment.from)] : [] : segment.from === vertex ? [other.indexOf(segment.to)] : []);
        return [vertex, near.length ? near.reduce((sum, value) => sum + value, 0) / near.length : index];
      }));
      layer.sort((a, b) => center.get(a)! - center.get(b)!);
    }
    for (const layer of current) for (let i = 0; i + 1 < layer.length; i++) {
      const before = crossings(current, segments);
      [layer[i], layer[i + 1]] = [layer[i + 1], layer[i]];
      if (crossings(current, segments) >= before) [layer[i], layer[i + 1]] = [layer[i + 1], layer[i]];
    }
    const count = crossings(current, segments);
    if (count < fewest) { fewest = count; best = current.map(layer => [...layer]); }
  }
  best.forEach((layer, index) => layers.splice(index, 1, layer));
}

/** Closest positions to the wished ones that keep the order and the distances (pool adjacent violators). */
function spread(layer: Vertex[], wish: number[], width: number) {
  const offset = [0];
  for (let i = 1; i < layer.length; i++) offset.push(offset[i - 1] + layer[i - 1].width / 2 + layer[i].width / 2 + GAP);
  const pools: { sum: number; count: number }[] = [];
  wish.forEach((value, index) => {
    pools.push({ sum: value - offset[index], count: 1 });
    while (pools.length > 1 && pools.at(-2)!.sum / pools.at(-2)!.count > pools.at(-1)!.sum / pools.at(-1)!.count) { const last = pools.pop()!, into = pools.at(-1)!; into.sum += last.sum; into.count += last.count; }
  });
  const low = layer[0].width / 2, high = Math.max(low, width - layer.at(-1)!.width / 2 - offset.at(-1)!);
  let index = 0;
  for (const pool of pools) for (let i = 0; i < pool.count; i++, index++) layer[index].x = Math.min(high, Math.max(low, pool.sum / pool.count)) + offset[index];
}

/** Steps with a single line between them share one position, so the line is straight. */
function straightRuns(layers: Vertex[][], segments: Segment[]): Vertex[][] {
  const run = new Map(layers.flat().map(vertex => [vertex, [vertex]]));
  const place = new Map(layers.flatMap(layer => layer.map((vertex, index): [Vertex, number] => [vertex, index])));
  const crosses = (a: Segment) => segments.some(b => a.from.rank === b.from.rank && (place.get(a.from)! - place.get(b.from)!) * (place.get(a.to)! - place.get(b.to)!) < 0);
  for (const segment of segments) {
    if (segments.filter(other => other.from === segment.from).length > 1 || segments.filter(other => other.to === segment.to).length > 1 || crosses(segment)) continue;
    const joined = [...run.get(segment.from)!, ...run.get(segment.to)!];
    for (const vertex of joined) run.set(vertex, joined);
  }
  return [...new Set(run.values())];
}

function placeLayers(layers: Vertex[][], segments: Segment[], width: number) {
  for (const layer of layers) spread(layer, layer.map((_, index) => width * (index + .5) / layer.length), width);
  const runs = straightRuns(layers, segments), own = new Map(runs.flatMap(run => run.map((vertex): [Vertex, Vertex[]] => [vertex, run])));
  const move = (run: Vertex[], x: number) => {
    const half = Math.max(...run.map(vertex => vertex.width)) / 2, value = Math.min(width - half, Math.max(half, x));
    for (const vertex of run) vertex.x = value;
  };
  for (const run of runs) move(run, run.reduce((sum, vertex) => sum + vertex.x, 0) / run.length);
  for (let round = 0; round < 80; round++) {
    for (const run of round % 2 ? [...runs].reverse() : runs) {
      let sum = 0, weight = 0;
      for (const segment of segments) {
        const from = own.get(segment.from) === run, to = own.get(segment.to) === run;
        if (from === to) continue;
        const pull = segment.from.node && segment.to.node ? 2 : 1;
        sum += (from ? segment.to.x : segment.from.x) * pull; weight += pull;
      }
      if (weight) move(run, sum / weight);
    }
    for (let pass = 0; pass < 12; pass++) for (const layer of layers) for (let i = 0; i + 1 < layer.length; i++) {
      const a = layer[i], b = layer[i + 1], missing = (a.width + b.width) / 2 + GAP - (b.x - a.x);
      if (missing > .1) { move(own.get(a)!, a.x - missing / 2); move(own.get(b)!, a.x + (a.width + b.width) / 2 + GAP); }
    }
  }
  // Exact distances at the end; this only moves something where runs are in each other's way.
  for (const layer of layers) spread(layer, layer.map(vertex => vertex.x), width);
}

/** Cells of one rank: the largest text width that lets all of them stand side by side. */
function layerCells(layer: Vertex[], width: number, measure: Measure, accent: DiagramNode): Map<Vertex, Cell> {
  const real = layer.filter(vertex => vertex.node), free = width - GAP * (layer.length - 1) - layer.reduce((sum, vertex) => sum + (vertex.node ? 0 : vertex.width), 0);
  const attempt = (limit: number, size: number) => real.map(vertex => {
    const node = vertex.node!, padX = node.question ? 20 : 16;
    if (node.question) { const text = balancedText(node.text, limit, size, 600, measure); return { vertex, padX, split: text.split, width: text.width, height: text.height, marks: (x: number, y: number) => textMarks(text, x, y, "middle") }; }
    const text = stepText(readSteps([node.text], false)[0], limit, size, measure, true);
    return { vertex, padX, split: text.split, width: text.width, height: text.height, marks: (x: number, y: number) => stepMarks(text, x, y, "middle") };
  });
  type Attempt = ReturnType<typeof attempt>;
  const total = (cells: Attempt) => cells.reduce((sum, cell) => sum + cell.width + cell.padX * 2 + LINE, 0);
  let chosen: Attempt | null = null;
  const natural = Math.min(real.length === 1 ? 340 : 240, free);
  for (const [size, split] of [[17, 0], [16, 0], [15, 0], [14, 0], [16, 1], [15, 1], [14, 1]] as const) {
    for (let limit = natural; limit >= 44 && !chosen; limit -= 6) {
      const cells = attempt(limit, size);
      if (cells.some(cell => cell.split > split)) break;
      if (total(cells) <= free) chosen = cells;
    }
    if (chosen) break;
  }
  chosen ??= attempt(92, 15);
  return new Map(chosen.map(cell => {
    const w = cell.width + cell.padX * 2 + LINE, h = cell.height + PAD_Y * 2 + LINE;
    return [cell.vertex, { width: w, height: h, marks: (x, y) => [outlined(boxPath(x - w / 2 + 1, y - h / 2 + 1, w - 2, h - 2, cell.vertex.node!.question ? 23 : 14), cell.vertex.node === accent), ...cell.marks(x, y - cell.height / 2)] }];
  }));
}

function drawPart(graph: DiagramGraph, width: number, measure: Measure): Drawing {
  const drawing = drawRanks(graph, width, measure);
  return drawing.width > width + 1 ? drawOutline(graph, width, measure) ?? drawing : drawing;
}

/** A tree that is too wide for a narrow screen, as an indented list with the same boxes. */
function drawOutline({ nodes, edges }: DiagramGraph, width: number, measure: Measure): Drawing | null {
  const root = nodes.find(node => !edges.some(edge => edge.to === node.id));
  if (!root || edges.length !== nodes.length - 1 || nodes.some(node => edges.filter(edge => edge.to === node.id).length > 1)) return null;
  const lines: Mark[] = [], marks: Mark[] = [], indent = 24;
  let y = 1, full = 0, told = 0;
  const add = (node: DiagramNode, depth: number, label: string): { middle: number; x: number; part: number } => {
    const part = told++;
    const x = 1 + depth * indent, space = width - x - 33, when = label ? wrapText(label, space, LABEL, 400, measure) : null, text = stepText(readSteps([node.text], false)[0], space, 17, measure);
    const w = Math.max(text.width, when?.width ?? 0) + 32, inner = text.height + (when ? when.height + 4 : 0), h = inner + PAD_Y * 2, top = y;
    marks.push(...inPart(part, outlined(boxPath(x, top, w, h, 14), node === root), ...(when ? textMarks(when, x + 16, top + PAD_Y) : []), ...stepMarks(text, x + 16, top + PAD_Y + (when ? when.height + 4 : 0))));
    y += h + 10; full = Math.max(full, x + w + 1);
    for (const edge of edges) if (edge.from === node.id) {
      const child = add(nodes.find(other => other.id === edge.to)!, depth + 1, edge.label);
      lines.push({ kind: "path", d: linePath([[x + 11, top + h], [x + 11, child.middle], [child.x, child.middle]]), line: "ink", dashed: edge.dashed, run: true, part: child.part });
    }
    return { middle: top + h / 2, x, part };
  };
  add(root, 0, "");
  return { width: Math.ceil(full), height: Math.ceil(y - 9), marks: [...lines, ...marks] };
}

function drawRanks(graph: DiagramGraph, width: number, measure: Measure): Drawing {
  const back = backEdges(graph), forward = graph.edges.filter(edge => !back.has(edge)), rank = ranksOf(graph, forward);
  const vertices = new Map(graph.nodes.map(node => [node.id, { node, part: 0, rank: rank.get(node.id)!, x: 0, width: 0, height: 0 } as Vertex]));
  const layers: Vertex[][] = Array.from({ length: Math.max(...rank.values()) + 1 }, () => []), segments: Segment[] = [];
  for (const vertex of vertices.values()) layers[vertex.rank].push(vertex);
  for (const edge of forward) {
    let from = vertices.get(edge.from)!;
    const target = vertices.get(edge.to)!;
    for (let r = from.rank + 1; r <= target.rank; r++) {
      const to = r === target.rank ? target : { node: null, part: 0, rank: r, x: 0, width: r === from.rank + 1 && from.node && edge.label ? Math.max(10, Math.min(76, measure(edge.label, LABEL, 400)) + 6) : 10, height: 0 };
      if (to !== target) layers[r].push(to);
      segments.push({ from, to, edge, first: from.node !== null, last: to === target, startX: 0, endX: 0, lane: 0 });
      from = to;
    }
  }
  orderLayers(layers, segments);
  layers.flat().filter(vertex => vertex.node).forEach((vertex, index) => { vertex.part = index; });
  for (const segment of segments) if (!segment.to.node) segment.to.part = vertices.get(segment.edge.to)!.part;
  const accent = graph.nodes.find(node => !forward.some(edge => edge.to === node.id))!;

  // Lines that lead back run outside, on the side where fewer boxes are in the way.
  const free = (vertex: Vertex, side: 1 | -1) => side === 1 ? layers[vertex.rank].at(-1) === vertex : layers[vertex.rank][0] === vertex;
  const returns: Back[] = [...back].map(edge => {
    const from = vertices.get(edge.from)!, to = vertices.get(edge.to)!, open = (side: 1 | -1) => Number(free(from, side)) + Number(free(to, side)), side = open(-1) > open(1) ? -1 : 1;
    return { edge, from, to, side, label: edge.label ? wrapText(edge.label, Math.min(92, Math.max(80, width * .2)), LABEL, 400, measure) : null, column: 0, fromSide: free(from, side), toSide: free(to, side) };
  });
  const margin = { [-1]: 0, [1]: 0 };
  for (const item of [...returns].sort((a, b) => (a.from.rank - a.to.rank) - (b.from.rank - b.to.rank))) {
    const half = Math.max(8, item.label ? item.label.width / 2 + 4 : 0);
    item.column = margin[item.side] + Math.max(18, half + 6);
    margin[item.side] = item.column + half - 6;
  }
  for (const side of [-1, 1] as const) if (margin[side]) margin[side] += 6;

  const inner = width - margin[-1] - margin[1], cells = new Map<Vertex, Cell>();
  for (const layer of layers) for (const [vertex, cell] of layerCells(layer, inner, measure, accent)) { cells.set(vertex, cell); vertex.width = cell.width; vertex.height = cell.height; }
  const needed = Math.max(inner, ...layers.map(layer => layer.reduce((sum, vertex) => sum + vertex.width, GAP * (layer.length - 1))));
  placeLayers(layers, segments, needed);

  // Unused space on both sides goes, so a slim diagram does not carry empty margins.
  const all = layers.flat(), left = Math.min(...all.map(vertex => vertex.x - vertex.width / 2)), right = Math.max(...all.map(vertex => vertex.x + vertex.width / 2));
  for (const vertex of all) vertex.x += margin[-1] - left;
  const contentRight = margin[-1] + right - left, full = contentRight + margin[1];

  const heights = layers.map(layer => Math.max(...layer.map(vertex => vertex.height))), tops: number[] = [], marks: Mark[] = [], lines: Mark[] = [], labels: Mark[] = [];
  let y = returns.some(item => !item.toSide && item.to.rank === 0) ? 18 : 0;
  layers.forEach((_, r) => {
    tops.push(y);
    const gap = segments.filter(segment => segment.from.rank === r), bottom = y + heights[r];
    const below = returns.some(item => !item.fromSide && item.from.rank === r) ? 14 : 0, above = returns.some(item => !item.toSide && item.to.rank === r + 1) ? 14 : 0;
    if (r === layers.length - 1) { y = bottom + (below ? 16 : 0); return; }
    y = routeGap(gap, bottom, below, above, full, measure, lines, labels, heights[r], heights[r + 1]);
  });
  layers.forEach((layer, r) => { for (const vertex of layer) {
    const middle = tops[r] + heights[r] / 2;
    if (vertex.node) marks.push(...inPart(vertex.part, ...cells.get(vertex)!.marks(vertex.x, middle)));
  } });
  const middle = (vertex: Vertex) => tops[vertex.rank] + heights[vertex.rank] / 2;
  // The ways back come last: they only make sense once both ends are there.
  for (const [index, { edge, from, to, side, label, column, fromSide, toSide }] of returns.entries()) {
    const part = graph.nodes.length + index;
    const x = side === 1 ? contentRight + column : margin[-1] - column, points: [number, number][] = [];
    if (fromSide) points.push([from.x + side * from.width / 2, middle(from)], [x, middle(from)]);
    else { const low = tops[from.rank] + heights[from.rank] + 9, port = from.x + side * from.width / 4; points.push([port, middle(from) + from.height / 2], [port, low], [x, low]); }
    if (toSide) points.push([x, middle(to)], [to.x + side * (to.width / 2 + 3), middle(to)]);
    else { const high = tops[to.rank] - 11, port = to.x + side * to.width / 4; points.push([x, high], [port, high], [port, middle(to) - to.height / 2 - 3]); }
    const [endX, endY] = points.at(-1)!;
    lines.push(...inPart(part, { kind: "path", d: linePath(points), line: "accent", width: 2.5, dashed: edge.dashed, run: true }, { kind: "path", d: toSide ? headPath(endX, endY, -side, 0) : headPath(endX, endY, 0, 1), line: "accent", width: 2.5 }));
    if (label) labels.push(...inPart(part, ...labelMarks(label, x, (points[fromSide ? 1 : 2][1] + points.at(toSide ? -2 : -3)![1]) / 2 - label.height / 2)));
  }
  return { width: Math.ceil(full), height: Math.ceil(Math.max(y, ...all.map(vertex => middle(vertex) + vertex.height / 2))), marks: [...lines, ...labels, ...marks] };
}

const labelMarks = (label: TextBlock, x: number, top: number): Mark[] => [
  { kind: "path", d: boxPath(x - label.width / 2 - 5, top - 2, label.width + 10, label.height + 4, 6), fill: "paper" },
  ...textMarks(label, x, top, "middle"),
];

/** Lines between two neighbouring ranks. Returns where the next rank starts. */
function routeGap(gap: Segment[], bottom: number, below: number, above: number, full: number, measure: Measure, lines: Mark[], labels: Mark[], rowHeight: number, nextHeight: number): number {
  const into = (vertex: Vertex) => gap.filter(segment => segment.to === vertex), out = (vertex: Vertex) => gap.filter(segment => segment.from === vertex);
  for (const segment of gap) { segment.startX = segment.from.x; segment.endX = segment.to.x; }
  // A label close to a box belongs to one line only, so lines with different labels arrive side by side.
  for (const vertex of new Set(gap.map(segment => segment.to))) {
    const own = into(vertex).sort((a, b) => a.from.x - b.from.x), label = (segment: Segment) => segment.first ? segment.edge.label : "";
    if (own.length < 2 || !vertex.node) continue;
    const parallel = own.every(segment => segment.from === own[0].from), low = own.filter(segment => label(segment) && out(segment.from).length > 1);
    const step = Math.min(vertex.width / own.length, 84), fits = low.every(segment => Math.max(...label(segment).split(" ").map(word => measure(word, LABEL, 400))) < step - 8);
    if (!parallel && !low.some(segment => own.some(other => label(other) !== label(segment) && (fits || label(other))))) continue;
    own.forEach((segment, index) => { segment.endX = vertex.x + (index - (own.length - 1) / 2) * step; if (parallel) segment.startX = segment.endX; });
  }
  for (const segment of gap) if (Math.abs(segment.startX - segment.endX) < 9) {
    // Nearly straight lines become straight, at the end that has room to move.
    if (segment.to.node && into(segment.to).length === 1) segment.endX = segment.startX; else if (segment.from.node && out(segment.from).length === 1) segment.startX = segment.endX;
  }
  const bundles = new Map<Vertex, Segment[]>();
  for (const segment of gap) {
    const shared = out(segment.from).length > 1;
    if (!shared && Math.abs(segment.startX - segment.endX) < 1) continue;
    const hub = shared ? segment.from : segment.to;
    bundles.set(hub, [...bundles.get(hub) ?? [], segment]);
  }
  const groups = [...bundles.values()]
    .map(list => ({ list, low: Math.min(...list.flatMap(segment => [segment.startX, segment.endX])), high: Math.max(...list.flatMap(segment => [segment.startX, segment.endX])) })).filter(group => group.high - group.low > 1);
  const cost = (order: typeof groups) => {
    let sum = 0;
    order.forEach((a, i) => order.forEach((b, j) => {
      if (a === b) return;
      for (const segment of a.list) {
        if (j < i && segment.startX > b.low - 4 && segment.startX < b.high + 4) sum += b.list.some(other => other.to !== segment.to && Math.abs(other.endX - segment.startX) < 6) ? 20 : 1;
        if (j > i && segment.endX > b.low - 4 && segment.endX < b.high + 4 && !b.list.some(other => other.to === segment.to)) sum += 1;
      }
    }));
    return sum;
  };
  let order = groups, least = cost(groups);
  if (groups.length <= 5) for (const candidate of permutations(groups)) { const value = cost(candidate); if (value < least) { least = value; order = candidate; } }
  // Groups that do not meet can share a height.
  const lanes: typeof groups[] = [];
  for (const group of order) {
    let lane = lanes.length;
    while (lane > 0 && !lanes[lane - 1].some(other => other.low < group.high + 14 && other.high > group.low - 14)) lane--;
    (lanes[lane] ??= []).push(group);
    for (const segment of group.list) segment.lane = lane;
  }

  const named = gap.filter(segment => segment.first && segment.edge.label);
  const atSource = (segment: Segment) => into(segment.to).length > 1 && out(segment.from).length === 1 && Math.abs(segment.startX - segment.endX) >= 1;
  const place = (list: Segment[], x: (segment: Segment) => number, others: number[]) => {
    const seen = new Map<string, { x: number; block: TextBlock; part: number }>();
    for (const segment of list) {
      const own = x(segment), near = Math.min(...others.filter(value => Math.abs(value - own) > 1).map(value => Math.abs(value - own)), 2 * own + 10, 2 * (full - own) + 10);
      seen.set(Math.round(own) + segment.edge.label, { x: own, block: balancedText(segment.edge.label, Math.max(46, Math.min(170, near - 12)), LABEL, 400, measure), part: segment.to.part });
    }
    return [...seen.values()];
  };
  const upper = place(named.filter(atSource), segment => segment.startX, gap.map(segment => segment.startX)), lower = place(named.filter(segment => !atSource(segment)), segment => segment.endX, gap.map(segment => segment.endX));
  const upperHeight = Math.max(0, ...upper.map(item => item.block.height + 8)), lowerHeight = Math.max(0, ...lower.map(item => item.block.height + 8));
  const laneTop = bottom + below + 12 + upperHeight, laneBottom = laneTop + Math.max(0, lanes.length - 1) * LANE;
  const next = Math.max(laneBottom + lowerHeight + (lowerHeight ? 21 : 20) + above, bottom + 32);

  const drawn = gap.map(segment => {
    const y = laneTop + segment.lane * LANE, start = segment.from.node ? bottom - (rowHeight - segment.from.height) / 2 : bottom - rowHeight / 2;
    return { segment, start, y, straight: Math.abs(segment.startX - segment.endX) < 1 };
  });
  for (const { segment, start, y, straight } of drawn.sort((a, b) => Number(b.segment.edge.dashed) - Number(a.segment.edge.dashed))) {
    const rowMiddle = next + nextHeight / 2, end = segment.to.node ? rowMiddle - segment.to.height / 2 - (segment.edge.arrow === "none" ? 0 : 3) : rowMiddle;
    const points: [number, number][] = straight ? [[segment.startX, start], [segment.endX, end]] : [[segment.startX, start], [segment.startX, y], [segment.endX, y], [segment.endX, end]];
    lines.push({ kind: "path", d: linePath(points), line: "ink", dashed: segment.edge.dashed, run: true, part: segment.to.part });
    if (segment.last && segment.edge.arrow !== "none") lines.push({ kind: "path", d: headPath(segment.endX, end, 0, 1), line: "ink", part: segment.to.part });
    if (segment.first && segment.edge.arrow === "both") lines.push({ kind: "path", d: headPath(segment.startX, start + 3, 0, -1), line: "ink", part: segment.to.part });
  }
  for (const { x, block, part } of upper) labels.push(...inPart(part, ...labelMarks(block, x, bottom + below + 9 + (upperHeight - 8 - block.height) / 2)));
  for (const { x, block, part } of lower) labels.push(...inPart(part, ...labelMarks(block, x, laneBottom + 7 + (lowerHeight - 8 - block.height) / 2)));
  return next;
}

function* permutations<T>(items: T[]): Generator<T[]> {
  if (items.length < 2) { yield items; return; }
  for (let i = 0; i < items.length; i++) for (const rest of permutations([...items.slice(0, i), ...items.slice(i + 1)])) yield [items[i], ...rest];
}
