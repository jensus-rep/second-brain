import type { Topic, Workspace } from "./model.ts";
import { rootTopicId, rootTopics } from "./areas.ts";
import { getTopicDescendantIds } from "./topics.ts";

export type MapCounts = { notes: number; cards: number; reviewed: number };
export type MapFolder = MapCounts & { id: string; title: string };
export type MapArea = MapCounts & { id: string; title: string; folders: MapFolder[] };
export type KnowledgeMapData = MapCounts & { areas: MapArea[]; links: [number, number][] };
export type Circle = { x: number; y: number; r: number };

/** "Projekte, Produkte & Zusammenarbeit" → "Projekte": the first part is enough next to a circle. */
export const shortTitle = (title: string) => title.split(/,\s|\s(?:&|und)\s/)[0].trim() || title;

export function topicCounts(workspace: Pick<Workspace, "notes" | "cards" | "topics">, topicId: string): MapCounts {
  const scope = getTopicDescendantIds(workspace.topics, topicId);
  const ids = new Set(workspace.notes.filter(note => !note.archived && note.topicId && scope.has(note.topicId)).map(note => note.id));
  const cards = workspace.cards.filter(card => card.noteId && ids.has(card.noteId));
  return { notes: ids.size, cards: cards.length, reviewed: cards.filter(card => card.reviews > 0).length };
}

/** Gebiete and their folders with live counts, plus the pairs of Gebiete whose notes refer to each other. */
export function knowledgeMap(workspace: Pick<Workspace, "notes" | "cards" | "topics">): KnowledgeMapData {
  const roots = rootTopics(workspace.topics);
  const folder = (topic: Topic): MapFolder => ({ id: topic.id, title: topic.title, ...topicCounts(workspace, topic.id) });
  const areas = roots.map(root => {
    const own = folder(root);
    const folders = workspace.topics.filter(topic => topic.parentId === root.id).map(folder).filter(item => item.notes > 0);
    return { ...own, folders: folders.length || !own.notes ? folders : [own] };
  }).filter(area => area.notes > 0);
  const areaIndex = new Map(areas.map((area, index) => [area.id, index]));
  const noteArea = new Map(workspace.notes.filter(note => !note.archived).map(note => [note.id, areaIndex.get(rootTopicId(workspace.topics, note.topicId) ?? "")]));
  const pairs = new Set<string>();
  for (const note of workspace.notes) {
    const from = noteArea.get(note.id);
    if (from === undefined) continue;
    for (const id of note.relatedIds) {
      const to = noteArea.get(id);
      if (to !== undefined && to !== from) pairs.add([from, to].sort((a, b) => a - b).join("-"));
    }
  }
  const active = workspace.notes.filter(note => !note.archived).length;
  return {
    areas, links: [...pairs].sort().map(pair => pair.split("-").map(Number) as [number, number]),
    notes: active, cards: workspace.cards.length, reviewed: workspace.cards.filter(card => card.reviews > 0).length,
  };
}

/** Circles inside a circle of radius `radius` around 0/0; deterministic, so the map never jumps. */
export function packCircles(weights: number[], radius: number): Circle[] {
  if (!weights.length) return [];
  if (weights.length === 1) return [{ x: 0, y: 0, r: radius * .62 }];
  const values = weights.map(weight => Math.max(weight, 2));
  const total = values.reduce((sum, value) => sum + value, 0);
  const scale = Math.sqrt(.5 * radius * radius / total);
  const limit = radius * (weights.length === 2 ? .45 : .56);
  const circles = values.map((value, index) => ({ x: Math.cos(index * 2.4) * radius * .4, y: Math.sin(index * 2.4) * radius * .4, r: Math.min(limit, scale * Math.sqrt(value)) }));
  const gap = radius * .035;
  for (let step = 0; step < 500; step++) {
    for (const circle of circles) { circle.x *= .99; circle.y *= .99; }
    separate(circles, gap);
    for (const circle of circles) {
      const distance = Math.hypot(circle.x, circle.y), max = radius * .95 - circle.r;
      if (distance > max && distance > 0) { circle.x *= max / distance; circle.y *= max / distance; }
    }
  }
  return circles;
}

function separate(circles: Circle[], gap: number) {
  for (let i = 0; i < circles.length; i++) for (let j = 0; j < i; j++) {
    const a = circles[i], b = circles[j];
    const dx = a.x - b.x || .01, dy = a.y - b.y, distance = Math.hypot(dx, dy);
    const overlap = a.r + b.r + gap - distance;
    if (overlap <= 0) continue;
    const move = overlap / 2 / distance;
    a.x += dx * move; a.y += dy * move; b.x -= dx * move; b.y -= dy * move;
  }
}

type Placed = Circle & { label: number };

/** Keeps the label of one circle clear of another circle and of its label. Returns the remaining overlap. */
function clearLabels(circles: Placed[], height: number): number {
  let worst = 0;
  for (const a of circles) for (const b of circles) {
    if (a === b) continue;
    const top = a.y - a.r - height, bottom = a.y - a.r, left = a.x - a.label / 2, right = a.x + a.label / 2;
    const dx = Math.max(left, Math.min(right, b.x)) - b.x, dy = Math.max(top, Math.min(bottom, b.y)) - b.y;
    const distance = Math.hypot(dx, dy), overlap = b.r + 6 - distance;
    if (overlap > 0) {
      worst = Math.max(worst, overlap);
      const nx = distance > .01 ? dx / distance : 0, ny = distance > .01 ? dy / distance : 1;
      a.x += nx * overlap / 2; a.y += ny * overlap / 2; b.x -= nx * overlap / 2; b.y -= ny * overlap / 2;
    }
    const sideways = (a.label + b.label) / 2 + 12 - Math.abs(a.x - b.x), upright = height - Math.abs((a.y - a.r) - (b.y - b.r));
    if (sideways > 0 && upright > 0) {
      worst = Math.max(worst, Math.min(sideways, upright));
      if (upright <= sideways) { const move = upright / 2 * (a.y - a.r >= b.y - b.r ? 1 : -1); a.y += move; b.y -= move; }
      else { const move = sideways / 2 * (a.x >= b.x ? 1 : -1); a.x += move; b.x -= move; }
    }
  }
  return worst;
}

/** Places the Gebiete on a canvas of the given size, as large as they fit, with room for the label above each circle. */
export function layoutAreas(areas: Pick<MapArea, "notes" | "title">[], width: number, height: number): Circle[] {
  const label = 30, gap = 22;
  const values = areas.map(area => Math.sqrt(Math.max(area.notes, 6)));
  const squares = values.reduce((sum, value) => sum + value * value, 0) || 1;
  const labels = areas.map(area => shortTitle(area.title).length * 9.2);
  const tall = height > width;
  let result: Placed[] = [];
  for (let share = .5; share >= .1; share -= .02) {
    const scale = Math.sqrt(share * width * height / (Math.PI * squares));
    const rows = tall ? Math.ceil(areas.length / 2) : Math.min(2, areas.length), columns = Math.ceil(areas.length / rows);
    result = values.map((value, index) => {
      const column = tall ? index % columns : Math.floor(index / rows), row = tall ? Math.floor(index / columns) : index % rows;
      return { x: width * (column + .5 + (row % 2 ? .12 : -.12)) / columns, y: label + (height - label) * (row + .5) / rows, r: Math.min(scale * value, Math.min(width, height - label) / 2 - 4), label: labels[index] };
    });
    let rest = 0;
    for (let step = 0; step < 400; step++) {
      separate(result, gap);
      rest = clearLabels(result, label);
      for (const circle of result) {
        const side = Math.min(width / 2, Math.max(circle.r + 3, circle.label / 2 + 2));
        circle.x = Math.max(side, Math.min(width - side, circle.x));
        circle.y = Math.max(circle.r + label, Math.min(height - circle.r - 3, circle.y));
      }
    }
    for (let i = 0; i < result.length; i++) for (let j = 0; j < i; j++) rest = Math.max(rest, result[i].r + result[j].r + 8 - Math.hypot(result[i].x - result[j].x, result[i].y - result[j].y));
    if (rest < 2) break;
  }
  return result.map(({ x, y, r }) => ({ x, y, r }));
}
