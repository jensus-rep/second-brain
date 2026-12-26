/** Lift a standalone assignment into the practice area in the reading view only. */
export function entryTask(body: string) {
  const lines = body.split(/\r?\n/);
  let fence = "";
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark) {
      if (!fence) fence = mark;
      else if (mark.startsWith(fence) && line.trim() === mark) fence = "";
      continue;
    }
    if (fence) continue;
    const assignment = /^ {0,3}(?:>\s*)?(?:\*\*)?Deine Aufgabe(?: \([^)]*\))?(?:\*\*)?:(?:\*\*)?\s+(\S.*)$/i.exec(line);
    if (assignment && !lines[index - 1]?.trim() && !lines[index + 1]?.trim()) {
      lines[index] = "";
      return { body: lines.join("\n").trim(), prompt: assignment[1].trim() };
    }
    if (/^#{2,3} (?:Aktiv üben|Miniübung(?: und Sprechauftrag| mit Lösung)?|Deine Aufgabe|Übungsaufgabe)\s*$/i.test(line)) {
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
