"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { emptyWorkspace, workspaceSchema, type Snapshot, type Workspace } from "./model";
import { compactQuizRuns } from "./quiz";
import { createSaveQueue, type SaveOptions } from "./save-queue";
import { keepUnchanged, workspaceChanges } from "./workspace-delta";
import { workspaceSizeError } from "./workspace-parts";
import { readCachedWorkspace, writeCachedWorkspace } from "./workspace-cache";

// Each operation carries the save function, so the queue never reads refs during render.
type SaveOperation = { update: (state: Workspace) => Workspace; message: string; perform: (operations: SaveOperation[]) => Promise<boolean[]> };

// The collection is sent whole with every save; gzip shrinks a large upload about threefold.
const GZIP_MIN_BYTES = 32_768;
async function putWorkspace(body: string, compress: boolean, method: "PUT" | "PATCH" = "PUT") {
  const headers: Record<string, string> = { "Content-Type": "application/json", Prefer: "return=minimal" };
  if (compress) headers["Content-Encoding"] = "gzip";
  return fetch("/api/brain", {
    method, headers,
    body: compress ? await new Response(new Blob([body]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer() : body,
  });
}

/** Resolves once the browser has drawn what a tap changed. A hidden page draws nothing, there a moment is enough. */
const afterPaint = () => new Promise<void>(resolve => {
  const timer = setTimeout(resolve, 80);
  requestAnimationFrame(() => { setTimeout(() => { clearTimeout(timer); resolve(); }, 0); });
});
/** Lets waiting taps through between two long pieces of work. */
const breathe = () => new Promise<void>(resolve => { setTimeout(resolve, 0); });

async function sha256Hex(bytes: Uint8Array) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

/** `cacheKey` identifies the signed-in owner for the local copy that makes the app open at once. */
export function useBrain(cacheKey?: string) {
  const [snapshot, setSnapshot] = useState<Snapshot>({ workspace: emptyWorkspace, revision: -1 });
  const current = useRef(snapshot);
  const [loading, setLoading] = useState(true);
  const loadingInProgress = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const unresolvedConflict = useRef(false);
  const gzipUploads = useRef(typeof CompressionStream === "function");
  // Saves send only the changes; a server without PATCH turns this off for the session.
  const deltaUploads = useRef(typeof crypto !== "undefined" && !!crypto.subtle);
  // Operations that queued up behind a running save share one revision-bound write.
  // Each reports its own result; an operation that throws keeps the earlier ones.
  const performSave = useCallback(async (operations: SaveOperation[]): Promise<boolean[]> => {
    const results = operations.map(() => false);
    // Read the last confirmed revision only when this queued operation starts.
    const previous = current.current;
    let updated = previous.workspace, applied = 0, failure: unknown = null;
    for (const { update } of operations) {
      try { updated = update(updated); applied++; }
      catch (e) { failure = e; break; }
    }
    try {
      if (applied) {
        // Every save trims older quiz runs, so stored runs shrink on the next save as well.
        // The previous state lets trimmed runs keep their wording when the bank changes.
        const raw = { ...compactQuizRuns(updated, previous.workspace), scripts: updated.scripts ?? [] };
        const workspace = keepUnchanged(previous.workspace, raw, workspaceSchema.parse(raw));
        await breathe();
        const serialized = JSON.stringify(workspace);
        const bytes = new TextEncoder().encode(serialized);
        const tooLarge = workspaceSizeError(workspace, bytes.length);
        if (tooLarge) throw new Error(tooLarge + " Bitte sichere und verkleinere sie vor dem Speichern.");
        let response: Response | null = null;
        if (deltaUploads.current) {
          // Only the changed parts travel; the checksum lets the server confirm an identical result.
          const changes = workspaceChanges(previous.workspace, raw);
          const body = JSON.stringify({ revision: previous.revision, sha256: await sha256Hex(bytes), ...changes });
          response = await putWorkspace(body, gzipUploads.current && body.length >= GZIP_MIN_BYTES, "PATCH");
          // A server without PATCH (during a deploy) gets complete uploads for the rest of the session.
          if (response.status === 404 || response.status === 405) deltaUploads.current = false;
          // Only a delta the server cannot confirm falls back to the complete workspace. Server
          // errors and conflicts stay errors, so a failing server never receives a second large upload.
          if ([400, 404, 405, 415, 422].includes(response.status)) response = null;
        }
        if (!response) {
          const body = `{"workspace":${serialized},"revision":${previous.revision}}`;
          const compress = gzipUploads.current && body.length >= GZIP_MIN_BYTES;
          response = await putWorkspace(body, compress);
          // A server or proxy without gzip support rejects the body before any write.
          if (compress && (response.status === 400 || response.status === 415)) {
            response = await putWorkspace(body, false);
            if (response.ok) gzipUploads.current = false;
          }
        }
        const data = await response.json() as Partial<Snapshot> & { error?: string };
        if (!response.ok) {
          if (response.status === 409) { unresolvedConflict.current = true; setConflict(true); }
          throw new Error(data.error);
        }
        if (data.revision !== previous.revision + 1) throw new Error("Der gespeicherte Stand konnte nicht bestätigt werden. Bitte lade den aktuellen Stand neu.");
        // The server validates the same submitted workspace. A revision-only
        // acknowledgement avoids downloading and parsing the collection again.
        const next = { workspace: data.workspace ? workspaceSchema.parse(data.workspace) : workspace, revision: data.revision };
        current.current = next; setSnapshot(next); setError("");
        if (cacheKey) void writeCachedWorkspace(cacheKey, { revision: data.revision, text: `{"workspace":${serialized},"revision":${data.revision}}` });
        results.fill(true, 0, applied);
        const message = operations.slice(0, applied).map(operation => operation.message).filter(Boolean).at(-1);
        if (message) toast.success(message);
      }
      if (failure) throw failure;
    } catch (e) {
      const message = e instanceof Error && e.message ? e.message : "Speichern nicht möglich.";
      setError(message); toast.error(message);
    }
    return results;
  }, [cacheKey]);
  const [saveQueue] = useState(() => createSaveQueue<SaveOperation>(async operation => (await operation.perform([operation]))[0], setSaving, operations => operations[0].perform(operations), afterPaint));
  const loaded = useRef<Promise<void> | null>(null);
  const load = useCallback((): Promise<void> => {
    if (saveQueue.busy || loadingInProgress.current) return loaded.current ?? Promise.resolve();
    loadingInProgress.current = true;
    setLoading(true); setError("");
    const task = (async () => {
      try {
        // On the first start, show the copy from the last visit while the server confirms its revision.
        let shown: number | null = null;
        if (cacheKey && current.current.revision < 0) {
          const cached = await readCachedWorkspace(cacheKey);
          if (cached && current.current.revision < 0) {
            try {
              const next = { workspace: workspaceSchema.parse((JSON.parse(cached.text) as Snapshot).workspace), revision: cached.revision };
              current.current = next; setSnapshot(next); shown = cached.revision;
            } catch { /* a damaged copy is ignored */ }
          }
        }
        const response = await fetch("/api/brain", { cache: "no-store", headers: shown !== null ? { "If-None-Match": `"r${shown}"` } : {} });
        if (response.status === 304 && shown !== null) { unresolvedConflict.current = false; setConflict(false); return; }
        const text = await response.text();
        const data = JSON.parse(text) as Snapshot & { error?: string };
        if (!response.ok) throw new Error(data.error);
        const next = { workspace: workspaceSchema.parse(data.workspace), revision: data.revision };
        current.current = next; setSnapshot(next); unresolvedConflict.current = false; setConflict(false);
        if (cacheKey) void writeCachedWorkspace(cacheKey, { revision: data.revision, text });
      } catch (e) { setError(e instanceof Error && e.message ? e.message : "Laden nicht möglich."); }
      finally { loadingInProgress.current = false; setLoading(false); }
    })();
    loaded.current = task;
    return task;
  }, [saveQueue, cacheKey]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; };
  }, [load]);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => { if (saveQueue.busy) event.preventDefault(); };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [saveQueue]);
  const save = useCallback(function save(update: (state: Workspace) => Workspace, message = "Gespeichert", options: SaveOptions = {}): Promise<boolean> {
    // The copy from the last visit is still being confirmed; the save follows right after.
    if (loadingInProgress.current && current.current.revision >= 0 && loaded.current) return loaded.current.then(() => save(update, message, options));
    if (current.current.revision < 0 || unresolvedConflict.current || loadingInProgress.current) return Promise.resolve(false);
    return saveQueue.enqueue({ update, message, perform: performSave }, options);
  }, [performSave, saveQueue]);
  return { ...snapshot, loading, saving, error, conflict, load, save };
}
export type SaveWorkspace = ReturnType<typeof useBrain>["save"];
