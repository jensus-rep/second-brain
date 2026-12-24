/** Width of a text in pixels at the given size and weight. */
export type Measure = (text: string, size: number, weight: number) => number;
export type TextBlock = { lines: string[]; width: number; height: number; size: number; weight: number; /** 1 = a word was split at a syllable, 2 = in the middle of one. */ split: 0 | 1 | 2 };

export const LINE_HEIGHT = 1.25;
const VOWEL = /[aeiouyäöüàâéèêëîïôûù]/i;
const PREFIX = /^(?:über|unter|wieder|gegen|nach|vor|auf|aus|ein|ent|ver|zer|bei|mit|weg|ab|an|be|er|ge|un|um|zu)(?=[^aeiouyäöü]*[aeiouyäöü].{2,})/i;
// These letters stay together at the start of a syllable.
const ONSET = /(?:spr|str|sch|ch|ck|ph|th|qu|st|sp|[bpfgkdt]r|[bpfgk]l)$/i;

// Joints of compounds: a linking s ends the first word, and some second words are frequent.
const JOINT = /(?:ungs|heits|keits|schafts|tions|täts|gangs|lings)(?=\p{L}{4})|\p{L}{3}(?=(?:arbeit|frage|satz|sprache|pronomen|bezug|verantwort|studie|quelle|sprünge)\p{L}{0,6}(?!\p{L}))/giu;

/** Places where a long German word may be split; careful rather than complete. */
export function syllables(word: string): string[] {
  const parts: string[] = [], prefix = PREFIX.exec(word)?.[0] ?? "";
  let start = 0;
  const cut = (at: number) => { if (at - start >= 2 && word.length - at >= 3) { parts.push(word.slice(start, at)); start = at; } };
  if (prefix.length >= 2) cut(prefix.length);
  let vowelEnd = -1;
  for (let i = start; i < word.length; i++) {
    if (!VOWEL.test(word[i])) continue;
    if (vowelEnd >= 0 && i > vowelEnd) {
      const cluster = word.slice(vowelEnd, i), onset = ONSET.exec(cluster)?.[0].length ?? 1;
      if (/^\p{L}+$/u.test(cluster) && vowelEnd >= start) cut(cluster.length === 1 ? vowelEnd : i - Math.min(onset, cluster.length));
    }
    while (i + 1 < word.length && VOWEL.test(word[i + 1])) i++;
    vowelEnd = i + 1;
  }
  parts.push(word.slice(start));
  return parts;
}

const hyphenated = (word: string) => word.replace(/(\p{L}{2}[-/_])(?=\p{L}{2})/gu, "$1\n").split("\n");

/** Prefers the joint of a compound, then the last syllable that still fits. */
function splitWord(word: string, fits: (head: string) => boolean): string {
  const joints = [...word.matchAll(JOINT)].map(match => word.slice(0, match.index + match[0].length)).filter(fits);
  if (joints.length) return joints.at(-1)!;
  const parts = syllables(word);
  for (let take = parts.length - 1; take > 0; take--) { const head = parts.slice(0, take).join(""); if (fits(head) && ![...word.matchAll(JOINT)].some(match => match.index + match[0].length === head.length + 1)) return head; }
  return "";
}

/** Breaks text into lines; a word is only split when it does not fit on a line of its own. */
export function wrapText(text: string, maxWidth: number, size: number, weight: number, measure: Measure): TextBlock {
  const lines: string[] = [];
  let line = "", split: TextBlock["split"] = 0;
  const fits = (value: string) => measure(value, size, weight) <= maxWidth;
  // A space before French punctuation and a hyphen inside a word are natural places.
  const words = text.replace(/ (?=[?!:;…])/g, " ").split(" ").flatMap(word => hyphenated(word).map((piece, index) => ({ piece, glue: index > 0 })));
  for (const { piece, glue } of words) {
    const joined = line ? line + (glue ? "" : " ") + piece : piece;
    if (fits(joined)) { line = joined; continue; }
    if (fits(piece)) { if (line) lines.push(line); line = piece; continue; }
    split = split || 1;
    let rest = piece, before = line ? line + (glue ? "" : " ") : "";
    while (!fits(before + rest)) {
      const head = splitWord(rest, value => fits(before + value + "-"));
      if (head) { lines.push(before + head + "-"); rest = rest.slice(head.length); before = ""; }
      else if (before) { lines.push(before.trimEnd()); before = ""; }
      else { // No syllable fits: split by letters, so nothing leaves its box.
        split = 2;
        let count = rest.length - 1;
        while (count > 1 && !fits(rest.slice(0, count))) count--;
        lines.push(rest.slice(0, count)); rest = rest.slice(count);
      }
    }
    line = before + rest;
  }
  if (line) lines.push(line);
  return { lines, width: Math.max(0, ...lines.map(value => measure(value, size, weight))), height: lines.length * size * LINE_HEIGHT, size, weight, split };
}

/** Same number of lines, but as even as possible, so no single word is left over. */
export function balancedText(text: string, maxWidth: number, size: number, weight: number, measure: Measure): TextBlock {
  let best = wrapText(text, maxWidth, size, weight, measure);
  if (best.lines.length < 2) return best;
  let low = best.width / 2, high = maxWidth;
  for (let i = 0; i < 7; i++) {
    const middle = (low + high) / 2, next = wrapText(text, middle, size, weight, measure);
    if (next.lines.length <= best.lines.length && next.split === best.split) { best = next; high = middle; } else low = middle;
  }
  return best;
}
