import type { Note } from "./model.ts";
import { wordCount } from "./reading-time.ts";

const MIN_SECTION_WORDS = 60;
const MAX_SECTION_WORDS = 750;

export type NoteSection = { key: string; title: string; content: string; words: number };

const plainHeading = (text: string) => text.replace(/[*_`]/g, "").trim().slice(0, 180);
const skippedHeading = /^(\d+[.)]?\s*)?(quellen|literatur|verwandte gebiete|weiterführend)/i;

function splitLongBlock(title: string, text: string): { title: string; text: string }[] {
  if (wordCount(text) <= MAX_SECTION_WORDS) return [{ title, text }];
  const parts: string[][] = [[]];
  let fenced = false, words = 0;
  for (const paragraph of text.split(/\n\s*\n/)) {
    const count = wordCount(paragraph);
    if (!fenced && words && words + count > MAX_SECTION_WORDS) { parts.push([]); words = 0; }
    parts.at(-1)!.push(paragraph);
    words += count;
    if ((paragraph.match(/^\s*(```|~~~)/gm)?.length ?? 0) % 2) fenced = !fenced;
  }
  return parts.map((part, index) => ({ title: parts.length > 1 ? `${title} (Teil ${index + 1})` : title, text: part.join("\n\n") }));
}

// A section is roughly three minutes of reading. Headings stay the stable key,
// so editing a paragraph does not make an already read section look new.
const sectionCache = new WeakMap<object, NoteSection[]>();
export function noteSections(note: Pick<Note, "content">): NoteSection[] {
  let sections = sectionCache.get(note);
  if (!sections) sectionCache.set(note, sections = readSections(note));
  return sections;
}

function readSections(note: Pick<Note, "content">): NoteSection[] {
  const blocks: { title: string; lines: string[] }[] = [{ title: "Einführung", lines: [] }];
  let fenced = false;
  for (const line of note.content.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const heading = fenced ? null : /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) blocks.push({ title: plainHeading(heading[1]), lines: [line] });
    else if (!(blocks.length === 1 && /^#\s/.test(line))) blocks.at(-1)!.lines.push(line);
  }
  const merged: { title: string; text: string }[] = [];
  let lead = "";
  for (const block of blocks) {
    const text = block.lines.join("\n").trim();
    if (!text || skippedHeading.test(block.title)) continue;
    if (!merged.length && wordCount(lead + " " + text) < MIN_SECTION_WORDS) { lead = lead ? `${lead}\n\n${text}` : text; continue; }
    if (merged.length && wordCount(text) < MIN_SECTION_WORDS) { merged.at(-1)!.text += "\n\n" + text; continue; }
    merged.push({ title: block.title, text: lead ? `${lead}\n\n${text}` : text });
    lead = "";
  }
  if (lead && !merged.length) merged.push({ title: "Einführung", text: lead });
  const seen = new Map<string, number>();
  return merged.flatMap(block => splitLongBlock(block.title, block.text)).map(block => {
    const count = (seen.get(block.title) ?? 0) + 1;
    seen.set(block.title, count);
    const key = (count > 1 ? `${block.title} (${count})` : block.title).slice(0, 200);
    return { key, title: block.title, content: block.text, words: wordCount(block.text) };
  });
}

const readKey = (noteId: string, section: string) => JSON.stringify([noteId, section]);

/** Tells which sections were read before. */
export function readSectionLookup(reads: { noteId: string; section: string }[] = []) {
  const read = new Set(reads.map(entry => readKey(entry.noteId, entry.section)));
  return (noteId: string, section: string) => read.has(readKey(noteId, section));
}
