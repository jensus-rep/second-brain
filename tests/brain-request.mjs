import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync } from "node:zlib";
import { applyWorkspaceChanges } from "../lib/brain/workspace-delta.ts";
import { joinWorkspace } from "../lib/brain/workspace-parts.ts";

const sqlitePath = resolve(process.env.BRAIN_TEST_SQLITE_PATH ?? process.env.NEWHOPE_SQLITE_PATH ?? ".data/newhope.sqlite");

/** The app saves with PATCH (only the changes) and falls back to PUT (the whole collection). */
export const isBrainSave = request => request.method() === "PUT" || request.method() === "PATCH";

/** The collection as stored in the local test database: body and parts of one revision. */
export function storedRow(db, owner = "local_dev") {
  db.exec("BEGIN");
  try {
    const row = db.prepare("SELECT body, revision FROM newhope_workspaces WHERE owner_id = ?").get(owner);
    const parts = db.prepare("SELECT part, body FROM newhope_workspace_parts WHERE owner_id = ?").all(owner);
    return row && { revision: Number(row.revision), workspace: joinWorkspace({ body: row.body, parts: Object.fromEntries(parts.map(({ part, body }) => [part, body])) }) };
  } finally { db.exec("COMMIT"); }
}

function stored(revision) {
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    const row = storedRow(db);
    return row?.revision === revision ? row.workspace : null;
  } finally { db.close(); }
}

/**
 * The JSON body of a save. A PATCH is rebuilt into the complete workspace from the local
 * database at its base revision or from an intercepted workspace. While a request
 * is held in a route handler the database is still at that revision.
 */
export function brainBody(request, interceptedWorkspace) {
  const raw = request.postDataBuffer() ?? Buffer.alloc(0);
  const body = JSON.parse((raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw).toString("utf8"));
  if (request.method() !== "PATCH") return body;
  const { revision, set, items, unset, appendCardReviews } = body;
  const changes = { set, items, unset, appendCardReviews };
  const base = interceptedWorkspace ?? stored(revision);
  return { revision, changes, workspace: base ? applyWorkspaceChanges(base, changes) ?? undefined : undefined };
}
