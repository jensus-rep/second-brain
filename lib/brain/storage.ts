import { gzip } from "node:zlib";
import { promisify } from "node:util";
import { store } from "@/lib/server/store";
import { seedWorkspace } from "./seed";
import { workspaceSchema, type Workspace, type Snapshot } from "./model";
import { changedRecords, joinWorkspace, splitWorkspace, type StoredWorkspace } from "./workspace-parts";

const gzipAsync = promisify(gzip);

// The last confirmed state per owner. Reads only compare the revision in the database,
// so another instance or a direct write simply replaces the entry. Callers must treat
// the workspace as read-only: it is shared between requests.
type Entry = { revision: number; workspace: Workspace; serialized: string; stored: StoredWorkspace; gzip?: Promise<Buffer> };
const cache = new Map<string, Entry>();

function remember(owner: string, entry: Entry): Entry {
  cache.set(owner, entry);
  return entry;
}

async function current(owner: string): Promise<Entry> {
  const db = await store();
  const cached = cache.get(owner);
  if (cached && await db.getWorkspaceRevision(owner) === cached.revision) return cached;
  let row = await db.getWorkspace(owner);
  if (!row) {
    await db.createWorkspace(owner, JSON.stringify(seedWorkspace));
    row = await db.getWorkspace(owner);
  }
  if (!row) throw new Error("Die Wissenssammlung konnte nicht geladen werden.");
  const workspace = workspaceSchema.parse(joinWorkspace(row));
  return remember(owner, { revision: row.revision, workspace, serialized: JSON.stringify(workspace), stored: row });
}

export async function readWorkspace(owner: string): Promise<Snapshot> {
  const entry = await current(owner);
  return { workspace: entry.workspace, revision: entry.revision };
}

/** The response body of GET /api/brain, gzip-compressed once per revision when the client accepts it. */
export async function readWorkspaceBody(owner: string, compressed: boolean): Promise<{ body: string | Buffer; revision: number }> {
  const entry = await current(owner);
  const text = `{"workspace":${entry.serialized},"revision":${entry.revision}}`;
  if (!compressed) return { body: text, revision: entry.revision };
  entry.gzip ??= gzipAsync(text, { level: 6 });
  return { body: await entry.gzip, revision: entry.revision };
}

export async function readWorkspaceRevision(owner: string): Promise<number | null> {
  return (await store()).getWorkspaceRevision(owner);
}

/** Writes a validated workspace; `serialized` saves a second JSON.stringify when the caller has it. */
export async function writeWorkspace(owner: string, workspace: Workspace, revision: number, serialized = JSON.stringify(workspace)): Promise<Snapshot | null> {
  const stored = splitWorkspace(workspace), known = cache.get(owner);
  const saved = await (await store()).updateWorkspace(owner, changedRecords(known?.revision === revision ? known.stored : undefined, stored), revision);
  if (!saved) return null;
  remember(owner, { revision: revision + 1, workspace, serialized, stored });
  return { workspace, revision: revision + 1 };
}
