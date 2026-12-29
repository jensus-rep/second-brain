import { z } from "zod";
import { MAX_CARD_REVIEW_EVENTS } from "./model.ts";

/**
 * A save that carries only what changed since the confirmed revision. Lists whose
 * entries all have a unique id send only new or changed entries, plus the full id
 * order when entries were added, removed or moved. The client also sends a SHA-256
 * of the complete serialized workspace, so the server writes only an identical result.
 */
export const workspaceDeltaSchema = z.object({
  revision: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  set: z.record(z.string(), z.unknown()),
  items: z.record(z.string(), z.object({ items: z.array(z.unknown()), ids: z.array(z.string()).optional() })),
  unset: z.array(z.string()),
  appendCardReviews: z.array(z.unknown()).min(1).max(MAX_CARD_REVIEW_EVENTS).optional(),
});
export type WorkspaceDelta = z.infer<typeof workspaceDeltaSchema>;
type Changes = Omit<WorkspaceDelta, "revision" | "sha256">;
type Plain = Record<string, unknown>;

// Keys that would reach the prototype when assigned on a plain object.
const FORBIDDEN = new Set(["__proto__", "constructor", "prototype"]);

const idOf = (item: unknown): string | null =>
  item !== null && typeof item === "object" && typeof (item as { id?: unknown }).id === "string" ? (item as { id: string }).id : null;

function uniqueIds(list: unknown[]): boolean {
  const seen = new Set<string>();
  for (const item of list) {
    const id = idOf(item);
    if (id === null || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

/** A batch of reviews can push older events off the front of the bounded history.
 * Only send the suffix when all retained events are unchanged, in order. */
function appendedReviews(old: unknown[], next: unknown[]): unknown[] | null {
  const start = next.length === MAX_CARD_REVIEW_EVENTS ? old.indexOf(next[0]) : 0;
  const retained = old.length - start;
  if (start < 0 || !retained || retained >= next.length) return null;
  for (let i = 0; i < retained; i++) if (old[start + i] !== next[i]) return null;
  return next.slice(retained);
}

/** Compares by reference: updates copy what they change and keep everything else. */
export function workspaceChanges(previous: object, next: object): Changes {
  const before = previous as Plain, after = next as Plain;
  const changes: Changes = { set: {}, items: {}, unset: [] };
  for (const key of Object.keys(before)) if (before[key] !== undefined && after[key] === undefined) changes.unset.push(key);
  for (const [key, value] of Object.entries(after)) {
    const old = before[key];
    if (value === undefined || value === old) continue;
    if (key === "cardReviewEvents" && Array.isArray(old) && Array.isArray(value)) {
      const appended = appendedReviews(old, value);
      if (appended) { changes.appendCardReviews = appended; continue; }
    }
    if (Array.isArray(value) && Array.isArray(old) && uniqueIds(value) && uniqueIds(old)) {
      const oldById = new Map(old.map(item => [idOf(item)!, item]));
      const items = value.filter(item => oldById.get(idOf(item)!) !== item);
      const sameOrder = value.length === old.length && value.every((item, index) => idOf(item) === idOf(old[index]));
      changes.items[key] = sameOrder ? { items } : { items, ids: value.map(item => idOf(item)!) };
      continue;
    }
    changes.set[key] = value;
  }
  return changes;
}

/** After validation, entries a save did not touch keep their object, so memoised views and caches stay valid. */
export function keepUnchanged<T extends object>(previous: T, raw: object, parsed: T): T {
  const before = previous as Plain, given = raw as Plain, result = { ...parsed } as Plain;
  for (const [key, value] of Object.entries(result)) {
    const old = before[key], source = given[key];
    if (old === undefined) continue;
    if (source === old) { result[key] = old; continue; }
    if (!Array.isArray(value) || !Array.isArray(old) || !Array.isArray(source) || source.length !== value.length) continue;
    const known = new Set<unknown>(old);
    result[key] = value.map((item, index) => known.has(source[index]) ? source[index] : item);
  }
  return result as T;
}

/** Rebuilds the workspace on the server; null means the delta does not fit and the client sends everything. */
export function applyWorkspaceChanges(current: object, changes: Changes): Plain | null {
  const base = current as Plain;
  const keys = [...changes.unset, ...Object.keys(changes.set), ...Object.keys(changes.items)];
  if (keys.some(key => FORBIDDEN.has(key))) return null;
  const result: Plain = { ...base };
  if (changes.appendCardReviews) {
    const history = base.cardReviewEvents;
    if (!Array.isArray(history) || keys.includes("cardReviewEvents")) return null;
    result.cardReviewEvents = [...history, ...changes.appendCardReviews].slice(-MAX_CARD_REVIEW_EVENTS);
  }
  for (const key of changes.unset) delete result[key];
  for (const [key, value] of Object.entries(changes.set)) result[key] = value;
  for (const [key, change] of Object.entries(changes.items)) {
    const old = base[key];
    if (!Array.isArray(old) || !uniqueIds(old) || !uniqueIds(change.items)) return null;
    const oldById = new Map(old.map(item => [idOf(item)!, item]));
    const sent = new Map(change.items.map(item => [idOf(item)!, item]));
    const ids = change.ids ?? old.map(item => idOf(item)!);
    const wanted = new Set(ids);
    if (wanted.size !== ids.length) return null;
    const list: unknown[] = [];
    for (const id of ids) {
      const item = sent.get(id) ?? oldById.get(id);
      if (item === undefined) return null;
      list.push(item);
    }
    if ([...sent.keys()].some(id => !wanted.has(id))) return null;
    result[key] = list;
  }
  return result;
}
