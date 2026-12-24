export type AnswerParts = { core: string; visual: string; rest: string };

const SHORT_REST = 320;
const isVisual = (block: string) => /^(?:(?:```|~~~)(?:mermaid|schaubild)\b|!\[)/.test(block) || /^\|.*\|[ \t]*\r?\n\|?[ \t]*:?-{2,}/.test(block);

/** Blocks separated by blank lines; a fenced block stays in one piece. */
function blocksOf(answer: string): string[] {
  const blocks: string[] = [];
  let lines: string[] = [], fence = "";
  const close = () => { if (lines.length) blocks.push(lines.join("\n")); lines = []; };
  for (const line of answer.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) { lines.push(line); if (marker && marker[0] === fence[0] && marker.length >= fence.length && !line.trim().slice(marker.length).trim()) { fence = ""; close(); } continue; }
    if (marker) { close(); fence = marker; lines.push(line); continue; }
    if (line.trim()) lines.push(line); else close();
  }
  close();
  return blocks;
}

/**
 * An answer that opens with one bold statement shows that statement and its first picture or table;
 * a longer explanation waits behind a disclosure. Every other answer stays complete.
 */
export function answerParts(answer: string): AnswerParts {
  const blocks = blocksOf(answer);
  const whole = { core: "", visual: "", rest: answer };
  if (blocks.length < 2 || !/^\*\*(?:(?!\*\*)[\s\S])+\*\*[.!]?$/.test(blocks[0].trim())) return whole;
  const index = blocks.findIndex((block, position) => position > 0 && isVisual(block));
  const rest = blocks.filter((_, position) => position > 0 && position !== index);
  if (rest.join("\n\n").length <= SHORT_REST) return whole;
  // A heading that only introduced the picture would be left without content.
  const orphan = index > 0 ? rest.findIndex(block => block === blocks[index - 1] && /^(?:#{1,6} .*|\*\*[^*]+\*\*:?)$/.test(block.trim())) : -1;
  if (orphan >= 0) rest.splice(orphan, 1);
  return { core: blocks[0], visual: index > 0 ? blocks[index] : "", rest: rest.join("\n\n") };
}
