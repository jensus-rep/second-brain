import type { Workspace } from "./model.ts";

/**
 * The collection is one document with one revision. Skripte and test runs grow on their own,
 * so they are stored in records next to it; every record has its own size limit, and a save
 * writes only the records it changed.
 */
export const WORKSPACE_PARTS = ["scripts", "quizRuns"] as const;
export type StoredWorkspace = { body: string; parts: Record<string, string> };
export type RecordChange = { body?: string; parts: Record<string, string> };

/** Limit for each record: the collection itself, the Skripte and the test runs. */
export const MAX_RECORD_BYTES = 4_000_000;
/** The largest complete collection, as a full save or a backup carries it. */
export const MAX_WORKSPACE_BYTES = MAX_RECORD_BYTES * (WORKSPACE_PARTS.length + 1);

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

const byteLength = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
const LABELS = { scripts: "Die Skripte sind", quizRuns: "Die Testläufe sind" };

/** Says which record no longer fits, or null. `totalBytes` is the size of the whole collection. */
export function workspaceSizeError(workspace: Workspace, totalBytes: number): string | null {
  if (totalBytes <= MAX_RECORD_BYTES) return null;
  const core: Record<string, unknown> = { ...workspace };
  for (const key of WORKSPACE_PARTS) {
    delete core[key];
    if (workspace[key] !== undefined && byteLength(workspace[key]) > MAX_RECORD_BYTES) return LABELS[key] + " zu groß (maximal 4 MB).";
  }
  return byteLength(core) > MAX_RECORD_BYTES ? "Die Sammlung ist zu groß (maximal 4 MB)." : null;
}
