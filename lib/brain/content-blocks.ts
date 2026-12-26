import { z } from "zod";
import { lessonSchema } from "./course-lesson.ts";
import { figureSchema } from "./figure-schema.ts";
import type { Note, Topic } from "./model.ts";
import { getTopicDescendantIds } from "./topics.ts";

/**
 * Interactive learning forms live as fenced code blocks inside note Markdown, like Mermaid diagrams:
 *
 *   ```kette
 *   { "stationen": [ … ] }
 *   ```
 *
 * The workspace schema stays unchanged, and a client without support shows the block as plain code.
 * Every block is validated data; nothing from a note is ever rendered as HTML.
 */
const text = z.string().trim().min(1).max(240);
const longText = z.string().trim().min(1).max(600);
const key = z.string().trim().min(1).max(60);
const unique = (values: string[]) => new Set(values).size === values.length;

export const TERM_TYPES = ["literatur", "konstrukt", "daten", "artefakt"] as const;
export type TermType = (typeof TERM_TYPES)[number];
const termSchema = z.object({ name: text, typ: z.enum(TERM_TYPES), text: longText.optional() });

const stationFields = {
  id: key, titel: text,
  thema: z.string().max(80).optional(), notizen: z.array(z.string().max(80)).max(30).optional(),
  regel: text.optional(), offen: text.optional(), hinweis: text.optional(),
  links: longText.optional(), rechts: longText.optional(),
  eingabe: z.array(text).max(8).optional(), ergebnis: z.array(text).max(8).optional(),
  details: z.array(z.object({ titel: text, text: longText })).max(8).optional(),
};
const pathStationSchema = z.object(stationFields);
const stationSchema = z.object({ ...stationFields, wege: z.array(pathStationSchema).max(6).optional() });
const chainSchema = z.object({
  spalten: z.tuple([text, text, text]).optional(),
  begriffe: z.array(termSchema).max(60).default([]),
  stationen: z.array(stationSchema).min(1).max(12),
}).superRefine((chain, ctx) => {
  const ids = chain.stationen.flatMap(station => [station.id, ...(station.wege ?? []).map(path => path.id)]);
  if (!unique(ids)) ctx.addIssue({ code: "custom", message: "Jede Station braucht eine eigene Nummer." });
  if (!unique(chain.begriffe.map(term => term.name))) ctx.addIssue({ code: "custom", message: "Jeder Begriff darf nur einmal erklärt werden." });
});

const conditionSchema = z.record(key, key);
const decisionSchema = z.object({
  titel: text.optional(),
  fragen: z.array(z.object({
    id: key, text, wenn: conditionSchema.optional(),
    antworten: z.array(z.object({ id: key, text })).min(2).max(5),
  })).min(1).max(8),
  ergebnisse: z.array(z.object({ titel: text, text: longText.optional(), wenn: conditionSchema })).min(2).max(16),
}).superRefine((decision, ctx) => {
  const answers = new Map(decision.fragen.map(question => [question.id, new Set(question.antworten.map(answer => answer.id))]));
  if (answers.size !== decision.fragen.length) ctx.addIssue({ code: "custom", message: "Jede Frage braucht eine eigene ID." });
  for (const condition of [...decision.ergebnisse.map(result => result.wenn), ...decision.fragen.flatMap(question => question.wenn ? [question.wenn] : [])]) {
    for (const [question, answer] of Object.entries(condition)) {
      if (!answers.get(question)?.has(answer)) ctx.addIssue({ code: "custom", message: `Die Antwort „${answer}“ zu „${question}“ gibt es nicht.` });
    }
  }
});

const sortingSchema = z.object({
  titel: text.optional(),
  spalten: z.array(text).min(1).max(3),
  zeilen: z.array(z.object({ titel: text, text: text.optional() })).min(1).max(4),
  felder: z.array(z.object({ zeile: z.number().int().min(0), spalte: z.number().int().min(0), text })).max(12).default([]),
  karten: z.array(z.object({ text, zeile: z.number().int().min(0), spalte: z.number().int().min(0) })).min(2).max(24),
}).superRefine((sorting, ctx) => {
  if ([...sorting.karten, ...sorting.felder].some(item => item.zeile >= sorting.zeilen.length || item.spalte >= sorting.spalten.length)) {
    ctx.addIssue({ code: "custom", message: "Eine Karte verweist auf ein Feld, das es nicht gibt." });
  }
});

const sentenceSchema = z.object({
  klassen: z.array(z.object({ id: key, titel: text })).min(1).max(4),
  woerter: z.record(key, key),
  saetze: z.array(z.object({ frage: text, satz: z.array(key).min(2).max(8), dazu: z.array(key).max(5).default([]), hinweis: text.optional() })).min(1).max(30),
}).superRefine((sentences, ctx) => {
  const classes = new Set(sentences.klassen.map(item => item.id));
  for (const sentence of sentences.saetze) for (const word of [...sentence.satz, ...sentence.dazu]) {
    if (!classes.has(sentences.woerter[word])) ctx.addIssue({ code: "custom", message: `Das Wort „${word}“ braucht eine Wortart.` });
  }
});

const simulationSchema = z.discriminatedUnion("art", [
  z.object({ art: z.literal("bandit"), neugier: z.number().min(0).max(100).default(10), aktionen: z.array(z.object({ name: text, chance: z.number().min(0).max(1) })).min(2).max(5) }),
  z.object({ art: z.literal("zielscheibe") }),
]);

export const EVENT_KINDS = ["politik", "kultur", "wissen", "handel"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
const year = z.number().int().min(-12000).max(2100);
const timelineSchema = z.object({
  regionen: z.array(z.object({ id: key, name: text, teil_von: key.optional() })).max(12).default([]),
  reihenfolge: z.array(key).max(30).optional(),
  epochen: z.array(z.object({ region: key.optional(), von: year, bis: year, name: text })).max(80).default([]),
  ereignisse: z.array(z.object({
    region: key.optional(), jahr: year, bis: year.optional(), ca: z.boolean().optional(),
    rang: z.number().int().min(1).max(3).default(2), art: z.enum(EVENT_KINDS),
    titel: text, text: longText.optional(), warum: longText.optional(), notiz: z.string().max(80).optional(),
  })).max(160).default([]),
  verbindungen: z.array(z.object({ titel: text, text: longText.optional(), stationen: z.array(z.object({ region: key, jahr: year })).min(2).max(8) })).max(40).default([]),
}).superRefine((timeline, ctx) => {
  const regions = new Set(timeline.regionen.map(region => region.id));
  if (!regions.size && !timeline.verbindungen.length) ctx.addIssue({ code: "custom", message: "Ein Zeitstrahl braucht eine Region oder eine Verbindung." });
  if (regions.size !== timeline.regionen.length) ctx.addIssue({ code: "custom", message: "Jede Region braucht eine eigene ID." });
  for (const item of [...timeline.epochen, ...timeline.ereignisse]) {
    if (!regions.has(item.region ?? timeline.regionen[0]?.id ?? "")) ctx.addIssue({ code: "custom", message: `Die Region „${item.region ?? ""}“ fehlt in diesem Block.` });
  }
  for (const item of timeline.epochen) if (item.bis <= item.von) ctx.addIssue({ code: "custom", message: `„${item.name}“ endet vor ihrem Beginn.` });
  for (const item of timeline.ereignisse) if (item.bis !== undefined && item.bis < item.jahr) ctx.addIssue({ code: "custom", message: `„${item.titel}“ endet vor seinem Beginn.` });
});

export const BLOCK_SCHEMAS = { kette: chainSchema, entscheidung: decisionSchema, zuordnen: sortingSchema, satzbau: sentenceSchema, simulation: simulationSchema, zeitstrahl: timelineSchema, schaubild: figureSchema, lektion: lessonSchema } as const;
export type BlockKind = keyof typeof BLOCK_SCHEMAS;
export type BlockData<K extends BlockKind> = z.infer<(typeof BLOCK_SCHEMAS)[K]>;
export type Chain = BlockData<"kette">;
export type ChainStation = Chain["stationen"][number];
export type Decision = BlockData<"entscheidung">;
export type Sorting = BlockData<"zuordnen">;
export type Sentences = BlockData<"satzbau">;
export type Simulation = BlockData<"simulation">;
export type TimelineBlock = BlockData<"zeitstrahl">;

const MAX_BLOCK = 40000;

export function blockKind(className: string | undefined): BlockKind | null {
  const language = className?.match(/(?:^|\s)language-([a-zäöü]+)/)?.[1];
  return language && Object.hasOwn(BLOCK_SCHEMAS, language) ? language as BlockKind : null;
}

export function parseBlock<K extends BlockKind>(kind: K, source: string): { ok: true; data: BlockData<K> } | { ok: false; error: string } {
  if (source.length > MAX_BLOCK) return { ok: false, error: "Der Block ist zu lang." };
  let json: unknown;
  try { json = JSON.parse(source); } catch { return { ok: false, error: "Die Schreibweise des Blocks ist fehlerhaft." }; }
  const result = BLOCK_SCHEMAS[kind].safeParse(json);
  if (!result.success) return { ok: false, error: result.error.issues[0]?.message ?? "Der Block ist unvollständig." };
  return { ok: true, data: result.data as BlockData<K> };
}

/** Sources of all fenced blocks with the given language. Unclosed fences are ignored. */
export function fencedBlocks(content: string, language: string): string[] {
  const blocks: string[] = [];
  let open: { fence: string; match: boolean; lines: string[] } | null = null;
  for (const line of content.split(/\r?\n/)) {
    const fence = line.match(/^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)\s*$/);
    if (!open) { if (fence) open = { fence: fence[1], match: fence[2] === language, lines: [] }; continue; }
    if (fence && !fence[2] && fence[1][0] === open.fence[0] && fence[1].length >= open.fence.length) {
      if (open.match) blocks.push(open.lines.join("\n"));
      open = null;
    } else open.lines.push(line);
  }
  return blocks;
}

/** The learning chain of a Gebiet: the first valid chain whose stations lead to folders, in a note of that Gebiet. */
export function areaChain(notes: Note[], topics: Topic[], rootId: string): { chain: Chain; noteId: string } | null {
  const scope = getTopicDescendantIds(topics, rootId);
  const candidates = notes.filter(note => !note.archived && note.topicId && scope.has(note.topicId) && note.content.includes("kette"))
    .sort((a, b) => Number(b.topicId === rootId) - Number(a.topicId === rootId));
  for (const note of candidates) for (const source of fencedBlocks(note.content, "kette")) {
    const parsed = parseBlock("kette", source);
    if (parsed.ok && parsed.data.stationen.some(station => station.thema || station.wege?.some(path => path.thema))) return { chain: parsed.data, noteId: note.id };
  }
  return null;
}

/** Which station produces a term, so inputs can point back to it. */
export function termOrigins(chain: Chain): Map<string, string> {
  const origins = new Map<string, string>();
  for (const station of chain.stationen) {
    for (const path of station.wege ?? []) for (const term of path.ergebnis ?? []) if (!origins.has(term)) origins.set(term, station.id);
    for (const term of station.ergebnis ?? []) if (!origins.has(term)) origins.set(term, station.id);
  }
  return origins;
}

/** Splits closing source sections off a note, so they can stay folded below the text. */
export function splitSources(content: string): { body: string; sources: string } {
  const lines = content.split(/\r?\n/);
  let fence: string | null = null, start = -1;
  for (const [index, line] of lines.entries()) {
    const mark = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    if (mark) { if (!fence) fence = mark; else if (mark[0] === fence[0] && mark.length >= fence.length) fence = null; continue; }
    if (fence || !/^##\s/.test(line)) continue;
    // Only a section at the very end is folded; a later heading brings it back into the text.
    start = /^##\s+(?:\d+\.\s*)?Quellen\b/i.test(line) ? (start < 0 ? index : start) : -1;
  }
  if (start <= 0) return { body: content, sources: "" };
  return { body: lines.slice(0, start).join("\n").trimEnd(), sources: lines.slice(start + 1).join("\n").trim() };
}

type Condition = Record<string, string>;
/** Questions that apply to the answers so far; answers to questions that no longer apply are dropped. */
export function decisionState(decision: Decision, answers: Condition) {
  const kept: Condition = {};
  const questions = decision.fragen.filter(question => {
    if (question.wenn && Object.entries(question.wenn).some(([id, answer]) => kept[id] !== answer)) return false;
    if (answers[question.id]) kept[question.id] = answers[question.id];
    return true;
  });
  const possible = decision.ergebnisse.map(result => Object.entries(kept).every(([id, answer]) => !(id in result.wenn) || result.wenn[id] === answer));
  return { questions, answers: kept, possible, decided: possible.filter(Boolean).length === 1 };
}

export type TimelineLane = { id: string; name: string; parent?: string; noteId: string };
export type TimelinePeriod = { lane: string; start: number; end: number; name: string; track: number };
export type TimelineEvent = { id: number; lane: string; year: number; end?: number; approx: boolean; rank: number; kind: EventKind; title: string; text?: string; why?: string; noteId: string };
export type TimelineBridge = { id: number; title: string; text?: string; points: [string, number][] };
export type Timeline = { lanes: TimelineLane[]; periods: TimelinePeriod[]; events: TimelineEvent[]; bridges: TimelineBridge[]; tracks: Record<string, number>; first: number; last: number };

/** All timeline blocks of these notes as one timeline: regions become lanes, the first explicit order wins. */
export function mergeTimeline(notes: Pick<Note, "id" | "content">[]): Timeline | null {
  const lanes: TimelineLane[] = [], periods: Omit<TimelinePeriod, "track">[] = [], events: TimelineEvent[] = [], bridges: TimelineBridge[] = [];
  let order: string[] | undefined;
  for (const note of notes) for (const source of note.content.includes("zeitstrahl") ? fencedBlocks(note.content, "zeitstrahl") : []) {
    const parsed = parseBlock("zeitstrahl", source);
    if (!parsed.ok) continue;
    const block = parsed.data, own = new Set<string>(), fallback = block.regionen[0]?.id ?? "";
    order ??= block.reihenfolge;
    for (const region of block.regionen) {
      if (lanes.some(lane => lane.id === region.id)) continue;
      own.add(region.id);
      lanes.push({ id: region.id, name: region.name, parent: region.teil_von, noteId: note.id });
    }
    for (const item of block.epochen) if (own.has(item.region ?? fallback)) periods.push({ lane: item.region ?? fallback, start: item.von, end: item.bis, name: item.name });
    for (const item of block.ereignisse) if (own.has(item.region ?? fallback)) events.push({
      id: events.length, lane: item.region ?? fallback, year: item.jahr, end: item.bis, approx: !!item.ca, rank: item.rang, kind: item.art,
      title: item.titel, text: item.text, why: item.warum, noteId: item.notiz ?? note.id,
    });
    for (const item of block.verbindungen) bridges.push({ id: bridges.length, title: item.titel, text: item.text, points: item.stationen.map(point => [point.region, point.jahr]) });
  }
  if (!lanes.length) return null;
  const known = new Set(lanes.map(lane => lane.id));
  for (const lane of lanes) if (lane.parent && (!known.has(lane.parent) || lane.parent === lane.id)) delete lane.parent;
  // Main lanes in the given order, each followed by its parts.
  const rank = (id: string) => { const index = order?.indexOf(id) ?? -1; return index < 0 ? 1000 + lanes.findIndex(lane => lane.id === id) : index; };
  const sorted = [...lanes].sort((a, b) => rank(a.id) - rank(b.id));
  const ordered = sorted.filter(lane => !lane.parent).flatMap(lane => [lane, ...sorted.filter(part => part.parent === lane.id)]);
  // Epochs of one lane that overlap go on separate tracks.
  const tracks: Record<string, number> = {}, placed: TimelinePeriod[] = [];
  for (const lane of ordered) {
    const ends: number[] = [];
    for (const period of periods.filter(item => item.lane === lane.id).sort((a, b) => a.start - b.start)) {
      let track = ends.findIndex(end => end <= period.start);
      if (track < 0) { track = ends.length; ends.push(0); }
      ends[track] = period.end;
      placed.push({ ...period, track });
    }
    tracks[lane.id] = Math.max(ends.length, 1);
  }
  const years = [...periods.flatMap(item => [item.start, item.end]), ...events.flatMap(item => [item.year, item.end ?? item.year])];
  return {
    lanes: ordered, periods: placed, events, tracks,
    bridges: bridges.map(bridge => ({ ...bridge, points: bridge.points.filter(([lane]) => known.has(lane)) })).filter(bridge => bridge.points.length > 1),
    first: years.length ? Math.min(...years) : -1000, last: years.length ? Math.max(...years) : 2000,
  };
}

export type NoteDate = { year: number; end?: number; approx: boolean };
/** When a note happens: the most important timeline event that names it in `notiz`, the earliest among equals. Gives folders of people and events their order. */
export function noteDates(notes: Pick<Note, "id" | "content">[]): Map<string, NoteDate> {
  const dates = new Map<string, NoteDate>(), ranks = new Map<string, number>();
  for (const note of notes) for (const source of note.content.includes("zeitstrahl") ? fencedBlocks(note.content, "zeitstrahl") : []) {
    const parsed = parseBlock("zeitstrahl", source);
    if (!parsed.ok) continue;
    for (const item of parsed.data.ereignisse) {
      if (!item.notiz || item.notiz === note.id) continue;
      const known = dates.get(item.notiz), rank = ranks.get(item.notiz) ?? Infinity;
      if (known && (item.rang > rank || (item.rang === rank && item.jahr >= known.year))) continue;
      dates.set(item.notiz, { year: item.jahr, end: item.bis, approx: !!item.ca });
      ranks.set(item.notiz, item.rang);
    }
  }
  return dates;
}
/** Notes of one folder in reading order: the entry note, then along the timeline, then the rest by title. */
export function chronological<T extends Pick<Note, "id" | "title" | "tags">>(notes: T[], dates: Map<string, NoteDate>): T[] {
  const place = (note: T) => note.tags.includes("einstieg") ? -Infinity : dates.get(note.id)?.year ?? Infinity;
  return [...notes].sort((a, b) => { const x = place(a), y = place(b); return x === y ? a.title.localeCompare(b.title, "de") : x < y ? -1 : 1; });
}

/** The timeline of a Gebiet, from all its notes; the entry notes at the top come first. */
export function areaTimeline(notes: Note[], topics: Topic[], rootId: string): Timeline | null {
  const scope = getTopicDescendantIds(topics, rootId);
  const own = notes.filter(note => !note.archived && note.topicId && scope.has(note.topicId) && note.content.includes("zeitstrahl"))
    .sort((a, b) => Number(b.topicId === rootId) - Number(a.topicId === rootId) || a.title.localeCompare(b.title, "de"));
  return mergeTimeline(own);
}
