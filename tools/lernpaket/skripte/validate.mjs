// Validate a snapshot with the app's own zod schema and size limit.
// node --experimental-strip-types tools/lernpaket/skripte/validate.mjs <nachher.json>
import { readFileSync } from "node:fs";
import { validateSnapshot } from "./snapshot.mjs";
import { MAX_RECORD_BYTES, splitWorkspace } from "../../../lib/brain/workspace-parts.ts";

try {
  if (process.argv.length !== 3) throw new Error("Aufruf: node --experimental-strip-types tools/lernpaket/skripte/validate.mjs <snapshot.json>");
  const snapshot = validateSnapshot(JSON.parse(readFileSync(process.argv[2], "utf8")));
  const { body, parts } = splitWorkspace(snapshot.workspace);
  const used = [["Sammlung", body], ["Skripte", parts.scripts], ["Testläufe", parts.quizRuns],
    ["Notizen", parts.notes], ["Testfragen", parts.quizQuestions]].map(([name, text]) => `${name} ${Buffer.byteLength(text ?? "", "utf8")}`);
  console.log(`gültig · ${used.join(", ")} von je ${MAX_RECORD_BYTES} Bytes · keine verworfenen oder veränderten Eingabefelder`);
} catch (error) {
  console.error(error instanceof SyntaxError ? "UNGÜLTIG: Datei enthält kein gültiges JSON." : error.message);
  process.exitCode = 1;
}
