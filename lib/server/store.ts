import type { RecordChange, StoredWorkspace } from "@/lib/brain/workspace-parts";

// Persistence for users, workspaces, images and access keys. Azure SQL in production, a local SQLite file otherwise.
export type UserRecord = { id: string; email: string; passwordHash: string; createdAt: string };
export type WorkspaceRow = StoredWorkspace & { revision: number };
export type MediaRow = { mime: string; bytes: Uint8Array };
export type AccessKeyRecord = { id: string; ownerId: string; name: string; hint: string; createdAt: string; lastUsedAt: string | null };

export interface Store {
  /** The body and its parts, all from the same revision. */
  getWorkspace(owner: string): Promise<WorkspaceRow | null>;
  getWorkspaceRevision(owner: string): Promise<number | null>;
  /** Inserts the initial body only when the owner has no workspace yet. */
  createWorkspace(owner: string, body: string): Promise<void>;
  /** Writes the given records together, only when the stored revision still matches; returns false on conflict. */
  updateWorkspace(owner: string, change: RecordChange, revision: number): Promise<boolean>;
  countUsers(): Promise<number>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  /** Creates the first account atomically; returns false when an account already exists. */
  createFirstUser(user: UserRecord): Promise<boolean>;
  putMedia(owner: string, id: string, media: MediaRow): Promise<void>;
  getMedia(owner: string, id: string): Promise<MediaRow | null>;
  createAccessKey(key: AccessKeyRecord & { hash: string }): Promise<void>;
  listAccessKeys(owner: string): Promise<AccessKeyRecord[]>;
  findAccessKey(hash: string): Promise<AccessKeyRecord | null>;
  touchAccessKey(id: string, at: string): Promise<void>;
  /** Returns false when the key does not exist or belongs to someone else. */
  deleteAccessKey(owner: string, id: string): Promise<boolean>;
}

const globalStore = globalThis as typeof globalThis & { newhopeStore?: Promise<Store> };

export function store(): Promise<Store> {
  globalStore.newhopeStore ??= createStore().catch(error => { globalStore.newhopeStore = undefined; throw error; });
  return globalStore.newhopeStore;
}

async function createStore(): Promise<Store> {
  if (process.env.AZURE_SQL_SERVER) return (await import("./store-mssql")).createMssqlStore();
  if (process.env.NODE_ENV === "production" && process.env.NEWHOPE_ALLOW_SQLITE !== "true") {
    throw new Error("AZURE_SQL_SERVER fehlt. Lokale SQLite-Speicherung ist in Produktion deaktiviert.");
  }
  return (await import("./store-sqlite")).createSqliteStore(process.env.NEWHOPE_SQLITE_PATH ?? ".data/newhope.sqlite");
}
