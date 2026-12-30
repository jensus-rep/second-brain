import { createRng, type ThinkingTask, type TileImage } from "./thinking-core.ts";

// A bit per position, numbered left to right and top to bottom.
export const PICTURE_RULES = ["union", "common", "remove", "single", "rotate", "mirror"] as const;
type Rule = typeof PICTURE_RULES[number];
const transform = (mask: number, rule: Rule) => {
  if (rule !== "rotate" && rule !== "mirror") return mask;
  let result = 0;
  for (let i = 0; i < 9; i++) {
    const x = i % 3, y = Math.floor(i / 3);
    const target = rule === "rotate" ? 3 * x + 2 - y : 3 * y + 2 - x;
    if (mask & 1 << i) result |= 1 << target;
  }
  return result;
};
export function combineImages(a: number, b: number, rule: Rule) {
  switch (rule) {
    case "union": return a | b;
    case "common": return a & b;
    case "remove": return a & ~b;
    case "single": return a ^ b;
    case "rotate": return transform(a, rule) | b;
    case "mirror": return transform(a, rule) ^ b;
  }
}
const rules: Record<Rule, [string, string, string]> = {
  union: ["Vereinigung", "Auch ein doppelt besetztes Feld bleibt dunkel.", "Behalte alle Stellen, die in mindestens einem Bild dunkel sind."],
  common: ["Schnittmenge", "Suche die Stellen, die in beiden Bildern dunkel sind.", "Behalte nur die gemeinsamen dunklen Stellen."],
  remove: ["Abziehen", "Das zweite Bild wirkt wie ein Radiergummi.", "Beginne mit dem ersten Bild. Lösche alle Stellen, die im zweiten dunkel sind."],
  single: ["Einzelne behalten", "Achte darauf, was mit doppelt besetzten Stellen passiert.", "Behalte nur Stellen, die in genau einem der beiden Bilder dunkel sind."],
  rotate: ["Vereinigung", "Verfolge eine Ecke im ersten Bild nach einer Vierteldrehung nach rechts.", "Drehe das erste Bild um 90° im Uhrzeigersinn. Lege dann alle dunklen Stellen beider Bilder zusammen."],
  mirror: ["Einzelne behalten", "Vertausche im ersten Bild links und rechts. Prüfe danach die doppelten Stellen.", "Spiegle das erste Bild an der senkrechten Achse. Behalte dann nur die Stellen, die in genau einem Bild dunkel sind."],
};
const count = (mask: number) => mask.toString(2).split("1").length - 1;
const lines = (mask: number) => [0, 3, 6].map(shift => count((mask >> shift) & 7)).join(" · ");

export function picturePattern(seed: string, level: number, rule: Rule): ThinkingTask {
  const rng = createRng(seed);
  const style = rng.pick(["mosaik", "kreise", "rauten"] as const);
  const image = (mask: number): TileImage => ({ mask, style });
  const vertical = rng.chance(0.5);
  const rows: number[][] = [];
  for (let attempt = 0; rows.length < 3; attempt++) {
    if (attempt > 2000) throw new Error("Keine eindeutige Bildkombination.");
    const a = rng.int(1, 510), b = rng.int(1, 510), c = combineImages(a, b, rule);
    const turned = transform(a, rule);
    if ([a, b, c].some(mask => count(mask) < 2 || count(mask) > 7)) continue;
    if (!(turned & b) || !(turned & ~b) || !(b & ~turned)) continue;
    if (new Set([...rows.flat(), a, b, c]).size !== 3 * (rows.length + 1)) continue;
    // The complete examples must distinguish the rule and both steps of the harder variants.
    if (PICTURE_RULES.some(other => other !== rule && combineImages(a, b, other) === c)) continue;
    if (rows.length === 2 && PICTURE_RULES.some(other => [0, 1].every(i => combineImages(rows[0][i], rows[1][i], other) === [a, b][i]))) continue;
    rows.push([a, b, c]);
  }
  const [a, b, c] = rows[2];
  const cells = Array.from({ length: 9 }, (_, i) => {
    const r = Math.floor(i / 3), col = i % 3;
    return i === 8 ? null : image(vertical ? rows[col][r] : rows[r][col]);
  });
  const near = Array.from({ length: 9 }, (_, i) => c ^ (1 << i));
  const alternatives = PICTURE_RULES.map(other => combineImages(a, b, other)).filter(mask => mask > 0 && mask < 511);
  const pool = [...new Set([c, ...rng.shuffle(alternatives), ...rng.shuffle(near)])];
  const answers = rng.shuffle(pool.slice(0, 6));
  const [operation, clue, explanation] = rules[rule];
  const direction = vertical ? "von oben nach unten" : "von links nach rechts";
  const twoSteps = rule === "rotate" || rule === "mirror";
  return {
    id: seed, family: "matrizen", level, prompt: "Welches Bild ergänzt das Muster?",
    visual: { kind: "matrix", cells },
    answer: { kind: "choice", options: answers.map((mask, i) => ({ id: "abcdef"[i], figure: image(mask) })), correct: "abcdef"[answers.indexOf(c)] },
    tools: ["bilder-verbinden", ...(twoSteps ? ["bilder-drehen"] : [])],
    hint: `Lies ${direction}. ${clue}`,
    steps: [`Lies jede ${vertical ? "Spalte" : "Zeile"} ${direction}.`, explanation,
      `Im gesuchten Bild zählst du pro Zeile von oben nach unten ${lines(c)} dunkle Felder.`],
    composition: { first: image(transform(a, rule)), second: image(b), result: image(c), operation },
    seconds: 60 + level * 6 + (twoSteps ? 20 : 0),
  };
}
