import type { Note } from "./model.ts";
import { fencedBlocks, parseBlock } from "./content-blocks.ts";
import type { CourseLesson } from "./course-lesson.ts";

const cache = new WeakMap<object, CourseLesson[]>();
/** The lessons of an entry in reading order. Broken blocks are left out; the entry itself shows what is wrong. */
export function noteLessons(note: Pick<Note, "content">): CourseLesson[] {
  let lessons = cache.get(note);
  if (!lessons) cache.set(note, lessons = note.content.includes("lektion") ? fencedBlocks(note.content, "lektion").flatMap(source => { const parsed = parseBlock("lektion", source); return parsed.ok ? [parsed.data] : []; }) : []);
  return lessons;
}

/** An entry as running text: where its lessons are a station of their own, their cards would only lead away from the page. */
export const withoutLessons = (content: string) => content.replace(/^```lektion\b[\s\S]*?^```[ \t]*$\n?/gm, "");
