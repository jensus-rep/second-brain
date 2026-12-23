import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync } from "node:zlib";
import { applyWorkspaceChanges } from "../lib/brain/workspace-delta.ts";

const sqlitePath = resolve(process.env.BRAIN_TEST_SQLITE_PATH ?? process.env.NEWHOPE_SQLITE_PATH ?? ".data/newhope.sqlite");

/** The app saves with PATCH (only the changes) and falls back to PUT (the whole collection). */
export const isBrainSave = request => request.method() === "PUT" || request.method() === "PATCH";

function stored(revision) {
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    const row = db.prepare("SELECT body, revision FROM newhope_workspaces WHERE owner_id = ?").get("local_dev");
    return row && row.revision === revision ? JSON.parse(row.body) : null;
  } finally { db.close(); }
}

/**
 * The JSON body of a save. A PATCH is rebuilt into the complete workspace from the local
 * database at its base revision, so tests can inspect it like a full upload. While a request
 * is held in a route handler the database is still at that revision.
 */
export function brainBody(request) {
  const raw = request.postDataBuffer() ?? Buffer.alloc(0);
  const body = JSON.parse((raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw).toString("utf8"));
  if (request.method() !== "PATCH") return body;
  const { revision, set, items, unset } = body;
  const changes = { set, items, unset };
  const base = stored(revision);
  return { revision, changes, workspace: base ? applyWorkspaceChanges(base, changes) ?? undefined : undefined };
}
