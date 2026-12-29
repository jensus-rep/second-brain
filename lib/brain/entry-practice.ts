const assignmentLine = /^ {0,3}(?:>\s*)?(?:\*\*)?Deine Aufgabe(?: \([^)]*\))?(?:\*\*)?:(?:\*\*)?\s+(\S.*)$/i;
const assignmentHeading = /^#{2,3} (?:Aktiv üben|Miniübung(?: und Sprechauftrag| mit Lösung)?|Deine Aufgabe|Übungsaufgabe)\s*$/i;
const fenceMarker = /^ {0,3}(`{3,}|~{3,})/;

/** Use prose for generated tasks. Keep the original Markdown intact in the reader. */
export function practiceProse(body: string) {
  let skipLevel = 0, fence = "";
  const prose: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    const mark = fenceMarker.exec(line)?.[1];
    if (mark) {
      if (!fence) { fence = mark; prose.push(""); }
      else if (mark.startsWith(fence) && line.trim() === mark) fence = "";
      continue;
    }
    if (fence) continue;
    const level = /^(#{1,6})\s/.exec(line)?.[1].length;
    if (skipLevel && (!level || level > skipLevel)) continue;
    skipLevel = 0;
    if (level && (assignmentHeading.test(line) || /^#{1,6}\s+(?:\d+[.)]?\s*)?(?:Quellen|Literatur|(?:Muster)?Lösung(?:en)?)\b/i.test(line))) {
      skipLevel = level;
      prose.push("");
      continue;
    }
    prose.push(assignmentLine.test(line) || /^\s*\|/.test(line) ? "" : line);
  }
  return prose.join("\n");
}

/** Lift a standalone assignment into the practice area in the reading view only. */
export function entryTask(body: string) {
  const lines = body.split(/\r?\n/);
  let fence = "";
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const mark = fenceMarker.exec(line)?.[1];
    if (mark) {
      if (!fence) fence = mark;
      else if (mark.startsWith(fence) && line.trim() === mark) fence = "";
      continue;
    }
    if (fence) continue;
    const assignment = assignmentLine.exec(line);
    if (assignment && !lines[index - 1]?.trim() && !lines[index + 1]?.trim()) {
      lines[index] = "";
      return { body: lines.join("\n").trim(), prompt: assignment[1].trim() };
    }
    if (assignmentHeading.test(line)) {
      const section: string[] = [];
      for (const part of lines.slice(index + 1)) {
        if (/^ {0,3}(?:#|`{3}|~{3})/.test(part)) break;
        section.push(part);
      }
      const [prompt, solution] = section.join("\n").split(/^\*\*(?:Muster)?Lösung(?:en)?:\*\*\s*/im);
      if (prompt.trim()) return { body, prompt: prompt.trim(), solution: solution?.trim().split(/\n\s*\n/)[0] };
    }
  }
  return { body };
}
