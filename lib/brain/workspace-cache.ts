"use client";

// A copy of the last confirmed workspace in IndexedDB, so the app opens at once.
// The server stays the source of truth: the copy is revalidated by revision on every
// start, saves wait for that check, and signing out deletes it.
const DB = "second-brain", STORE = "workspace";
// `schema` names the data rules the text was checked with.
type Cached = { revision: number; text: string; schema?: string };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  if (typeof indexedDB === "undefined") return undefined;
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request ? request.result : undefined);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

export async function readCachedWorkspace(key: string): Promise<Cached | null> {
  try {
    const value = await run<Cached>("readonly", store => store.get(key) as IDBRequest<Cached>);
    return value && typeof value.text === "string" && Number.isInteger(value.revision) ? value : null;
  } catch { return null; }
}

export async function writeCachedWorkspace(key: string, value: Cached) {
  try { await run("readwrite", store => { store.clear(); store.put(value, key); }); } catch { /* the copy is optional */ }
}

export async function clearCachedWorkspace() {
  try { await run("readwrite", store => { store.clear(); }); } catch { /* nothing to clear */ }
}
