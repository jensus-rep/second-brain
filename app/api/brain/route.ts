import { getApiUser, sameOrigin } from "@/lib/server/auth";
import { readWorkspace, readWorkspaceBody, readWorkspaceRevision, writeWorkspace } from "@/lib/brain/storage";
import { workspaceSchema } from "@/lib/brain/model";
import { MAX_WORKSPACE_BYTES, splitWorkspace, workspaceSizeError } from "@/lib/brain/workspace-parts";
import { z } from "zod";
import { createHash } from "node:crypto";
import { applyWorkspaceChanges, workspaceDeltaSchema } from "@/lib/brain/workspace-delta";
import { SCHEMA_HEADER, SCHEMA_STAMP } from "@/lib/brain/schema-stamp";
import { gunzip } from "node:zlib";
import { promisify } from "node:util";

export const dynamic = "force-dynamic";
const response = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
const MAX_BODY_BYTES = MAX_WORKSPACE_BYTES + 1000;
const gunzipAsync = promisify(gunzip);
const conflictResponse = () => response({ error: "Die Sammlung wurde in einem anderen Fenster geändert. Deine Eingabe bleibt erhalten. Sichere sie und lade den aktuellen Stand neu.", conflict: true }, 409);
class BodyTooLarge extends Error {}
class InvalidEncoding extends Error {}

// The app uploads gzip; access-key clients may send plain JSON. JSON never starts
// with the gzip magic bytes, so the body itself decides, whatever proxies do to headers.
async function readBody(request: Request): Promise<string> {
  const raw = new Uint8Array(await request.arrayBuffer());
  if (raw.byteLength > MAX_BODY_BYTES) throw new BodyTooLarge();
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return new TextDecoder().decode(raw);
  try { return new TextDecoder().decode(await gunzipAsync(raw, { maxOutputLength: MAX_BODY_BYTES })); }
  catch (error) { throw (error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" ? new BodyTooLarge() : new InvalidEncoding(); }
}
export async function GET(request: Request) {
  const user = await getApiUser(request);
  if (!user) return response({ error: "Bitte melde dich erneut an." }, 401);
  try {
    // The app keeps a copy of the last confirmed state and asks only whether its revision is current.
    const known = request.headers.get("if-none-match");
    if (known) {
      const revision = await readWorkspaceRevision(user.userId);
      if (revision !== null && known === `"r${revision}"`) return new Response(null, { status: 304, headers: { ETag: known, "Cache-Control": "private, no-store" } });
    }
    // The collection is several megabytes of JSON; gzip cuts the download to about a quarter.
    const compressed = /\bgzip\b/i.test(request.headers.get("accept-encoding") ?? "");
    const { body, revision } = await readWorkspaceBody(user.userId, compressed);
    return new Response(body as BodyInit, { headers: {
      "Content-Type": "application/json", "Cache-Control": "private, no-store", Vary: "Accept-Encoding", ETag: `"r${revision}"`, [SCHEMA_HEADER]: SCHEMA_STAMP,
      ...(compressed ? { "Content-Encoding": "gzip" } : {}),
    } });
  } catch (error) { console.error("Workspace read failed", error); return response({ error: "Dein Wissen ist gerade nicht erreichbar. Bitte versuche es erneut." }, 503); }
}
export async function PUT(request: Request) {
  const user = await getApiUser(request);
  if (!user) return response({ error: "Bitte melde dich erneut an." }, 401);
  if (!sameOrigin(request)) return response({ error: "Ungültiger Ursprung." }, 403);
  if (!request.headers.get("content-type")?.includes("application/json")) return response({ error: "JSON erwartet." }, 415);
  try {
    const text = await readBody(request);
    const input = z.object({ revision: z.number().int().nonnegative(), workspace: workspaceSchema }).safeParse(JSON.parse(text));
    if (!input.success) return response({ error: input.error.issues[0]?.message ?? "Ungültige Daten." }, 400);
    const serialized = JSON.stringify(input.data.workspace);
    const stored = splitWorkspace(input.data.workspace);
    const tooLarge = workspaceSizeError(input.data.workspace, Buffer.byteLength(serialized), stored);
    if (tooLarge) return response({ error: tooLarge }, 413);
    // Older clients do not know the script type. Never let them silently drop it.
    if (input.data.workspace.scripts === undefined) {
      const current = await readWorkspace(user.userId);
      if (current.revision !== input.data.revision) return response({ error: "Die Sammlung wurde inzwischen geändert. Lade den aktuellen Stand neu.", conflict: true }, 409);
      if (current.workspace.scripts?.length) return response({ error: "Diese Sammlung enthält Skripte. Lade die Anwendung neu, bevor du speicherst. Beim bewussten Wiederherstellen einer älteren Sicherung die aktuelle Importfunktion verwenden." }, 400);
    }
    const saved = await writeWorkspace(user.userId, input.data.workspace, input.data.revision, serialized, stored);
    if (!saved) return conflictResponse();
    if (request.headers.get("prefer")?.split(",").some(preference => preference.trim().toLowerCase() === "return=minimal")) {
      return response({ revision: saved.revision }, 200, { "Preference-Applied": "return=minimal" });
    }
    return response(saved);
  } catch (error) {
    if (error instanceof BodyTooLarge) return response({ error: "Die gesamte Sammlung ist zu groß (maximal 12 MB)." }, 413);
    if (error instanceof InvalidEncoding) return response({ error: "Die komprimierten Daten sind beschädigt." }, 415);
    if (error instanceof SyntaxError) return response({ error: "Die Datei enthält kein gültiges JSON." }, 400);
    console.error("Workspace write failed", error);
    return response({ error: "Speichern nicht möglich. Deine Eingabe bleibt erhalten. Bitte versuche es erneut." }, 503);
  }
}

// Saves from the app send only what changed. The server rebuilds the workspace on the
// confirmed revision and writes it only if it matches the client's checksum; otherwise
// it answers 422 and the client sends the complete workspace instead.
export async function PATCH(request: Request) {
  const user = await getApiUser(request);
  if (!user) return response({ error: "Bitte melde dich erneut an." }, 401);
  if (!sameOrigin(request)) return response({ error: "Ungültiger Ursprung." }, 403);
  if (!request.headers.get("content-type")?.includes("application/json")) return response({ error: "JSON erwartet." }, 415);
  try {
    const input = workspaceDeltaSchema.safeParse(JSON.parse(await readBody(request)));
    if (!input.success) return response({ error: "Ungültige Änderung.", fallback: true }, 422);
    const { revision, sha256, ...changes } = input.data;
    const current = await readWorkspace(user.userId);
    if (current.revision !== revision) return conflictResponse();
    const merged = applyWorkspaceChanges(current.workspace, changes);
    const parsed = merged && workspaceSchema.safeParse(merged);
    if (!parsed?.success) return response({ error: "Die Änderung passt nicht zum gespeicherten Stand.", fallback: true }, 422);
    const serialized = JSON.stringify(parsed.data);
    const stored = splitWorkspace(parsed.data);
    const tooLarge = workspaceSizeError(parsed.data, Buffer.byteLength(serialized), stored);
    if (tooLarge) return response({ error: tooLarge }, 413);
    if (createHash("sha256").update(serialized).digest("hex") !== sha256) return response({ error: "Die Änderung passt nicht zum gespeicherten Stand.", fallback: true }, 422);
    const saved = await writeWorkspace(user.userId, parsed.data, revision, serialized, stored);
    if (!saved) return conflictResponse();
    return response({ revision: saved.revision });
  } catch (error) {
    if (error instanceof BodyTooLarge) return response({ error: "Die gesamte Sammlung ist zu groß (maximal 12 MB)." }, 413);
    if (error instanceof InvalidEncoding) return response({ error: "Die komprimierten Daten sind beschädigt." }, 415);
    if (error instanceof SyntaxError) return response({ error: "Ungültige Änderung.", fallback: true }, 422);
    console.error("Workspace patch failed", error);
    return response({ error: "Speichern nicht möglich. Deine Eingabe bleibt erhalten. Bitte versuche es erneut." }, 503);
  }
}
