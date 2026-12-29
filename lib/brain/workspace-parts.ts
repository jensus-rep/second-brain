import type { Workspace } from "./model.ts";

/**
 * The collection has one revision. Large lists live in separate records so a
 * card rating does not rewrite the notes, question bank, scripts or test runs.
 * The envelope lists the actual parts, including for older two-part collections.
 */
export const WORKSPACE_PARTS = ["scripts", "quizRuns", "notes", "quizQuestions"] as const;
export type StoredWorkspace = { body: string; parts: Record<string, string> };
export type RecordChange = { body?: string; parts: Record<string, string> };

/** Limit for each list and the remaining core. */
export const MAX_RECORD_BYTES = 4_000_000;
/** Splitting additional lists must not raise the upload and decompression limit. */
export const MAX_WORKSPACE_BYTES = 12_000_000;

const FORMAT = 2;
type Envelope = { format?: unknown; parts?: unknown; core?: unknown };

/** The body names its parts. A version that does not know this format refuses it instead of losing them. */
export function splitWorkspace(workspace: Workspace): StoredWorkspace {
  const core: Record<string, unknown> = { ...workspace }, parts: Record<string, string> = {};
  for (const key of WORKSPACE_PARTS) {
    delete core[key];
    if (workspace[key] !== undefined) parts[key] = JSON.stringify(workspace[key]);
  }
  return { body: JSON.stringify({ format: FORMAT, parts: Object.keys(parts), core }), parts };
}

/** The complete collection as stored, still to be validated. A body without a format is a whole collection. */
export function joinWorkspace({ body, parts }: StoredWorkspace): unknown {
  const stored = JSON.parse(body) as Envelope;
  if (stored.format === undefined) return stored;
  if (stored.format !== FORMAT || !Array.isArray(stored.parts) || !stored.core) throw new Error("Unbekanntes Speicherformat der Sammlung.");
  const workspace: Record<string, unknown> = { ...stored.core };
  for (const key of stored.parts as string[]) {
    if (parts[key] === undefined) throw new Error(`Der gespeicherte Teil „${key}“ der Sammlung fehlt.`);
    workspace[key] = JSON.parse(parts[key]);
  }
  return workspace;
}

/** The records that differ from the stored ones; without a known stored state all of them. */
export function changedRecords(stored: StoredWorkspace | undefined, next: StoredWorkspace): RecordChange {
  const parts = Object.fromEntries(Object.entries(next.parts).filter(([key, text]) => stored?.parts[key] !== text));
  return stored?.body === next.body ? { parts } : { body: next.body, parts };
}

const LABELS = { scripts: "Die Skripte", quizRuns: "Die Testläufe", notes: "Die Notizen", quizQuestions: "Die Testfragen" };

/** totalBytes is the UTF-8 length of JSON.stringify(workspace). The server already has the serialized lists. */
export function workspaceSizeError(workspace: Workspace, totalBytes: number, stored?: StoredWorkspace): string | null {
  if (totalBytes <= MAX_RECORD_BYTES) return null;
  if (totalBytes > MAX_WORKSPACE_BYTES) return "Die gesamte Sammlung ist zu groß (maximal 12 MB).";
  const encoder = new TextEncoder();
  let remaining = totalBytes;
  for (const key of WORKSPACE_PARTS) {
    if (workspace[key] === undefined) continue;
    const bytes = encoder.encode(stored?.parts[key] ?? JSON.stringify(workspace[key])).length;
    if (bytes > MAX_RECORD_BYTES) return LABELS[key] + " sind zu groß (maximal 4 MB).";
    // The core always contains schemaVersion. Each ASCII key also costs two
    // quotes, a colon and a comma. Once the remainder fits, every subset fits.
    remaining -= bytes + key.length + 4;
    if (remaining <= MAX_RECORD_BYTES) return null;
  }
  return "Die Sammlung ist zu groß (maximal 4 MB).";
}
