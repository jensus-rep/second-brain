const WORDS_PER_MINUTE = 200;

/** Interactive blocks are data and pictures are looked at; neither counts as text to read. */
export const wordCount = (text: string) => text.replace(/^```(?:kette|entscheidung|zuordnen|satzbau|simulation|zeitstrahl|schaubild|lektion)\b[\s\S]*?^```/gm, " ").replace(/!\[[^\]]*\]\([^)]*\)/g, " ").split(/\s+/).filter(Boolean).length;
export const minutesFor = (words: number) => Math.max(1, Math.round(words / WORDS_PER_MINUTE));
export const readingMinutes = (text: string) => minutesFor(wordCount(text));
