import { z } from "zod";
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

export const BLOCK_SCHEMAS = { kette: chainSchema, entscheidung: decisionSchema, zuordnen: sortingSchema, satzbau: sentenceSchema, simulation: simulationSchema } as const;
export type BlockKind = keyof typeof BLOCK_SCHEMAS;
export type BlockData<K extends BlockKind> = z.infer<(typeof BLOCK_SCHEMAS)[K]>;
export type Chain = BlockData<"kette">;
export type ChainStation = Chain["stationen"][number];
export type Decision = BlockData<"entscheidung">;
export type Sorting = BlockData<"zuordnen">;
export type Sentences = BlockData<"satzbau">;
export type Simulation = BlockData<"simulation">;

const MAX_BLOCK = 30000;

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
