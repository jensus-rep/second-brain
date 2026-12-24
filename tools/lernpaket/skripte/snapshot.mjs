import { isDeepStrictEqual } from "node:util";
import { workspaceSchema } from "../../../lib/brain/model.ts";
import { workspaceSizeError } from "../../../lib/brain/workspace-parts.ts";

// Defaults may add fields. Every value supplied by the caller must survive parsing.
function changedPaths(input, parsed, path = "workspace") {
  if (input === null || typeof input !== "object") return isDeepStrictEqual(input, parsed) ? [] : [path];
  if (parsed === null || typeof parsed !== "object" || Array.isArray(input) !== Array.isArray(parsed)) return [path];
  return Object.keys(input).flatMap(key => Object.hasOwn(parsed, key)
    ? changedPaths(input[key], parsed[key], `${path}.${key}`) : [`${path}.${key}`]);
}

export function validateSnapshot(snapshot) {
  if (!Number.isSafeInteger(snapshot?.revision) || snapshot.revision < 0) throw new Error("Snapshot braucht eine gültige Revision.");
  const result = workspaceSchema.safeParse(snapshot.workspace);
  if (!result.success) {
    const paths = result.error.issues.slice(0, 5).map(issue => issue.path.join(".") || "workspace");
    throw new Error(`Ungültige Wissensdaten. Betroffene Felder: ${paths.join(", ")}`);
  }
  const changed = changedPaths(snapshot.workspace, result.data);
  if (changed.length) throw new Error(`Schema würde Felder verwerfen oder Werte verändern: ${changed.slice(0, 5).join(", ")}`);
  const tooLarge = workspaceSizeError(result.data, Buffer.byteLength(JSON.stringify(result.data), "utf8"));
  if (tooLarge) throw new Error(tooLarge);
  return { revision: snapshot.revision, workspace: result.data };
}
