import { boxPath, headPath, inPart, LINE, outlined, scaled, textMarks, type Drawing, type Mark } from "./diagram-marks.ts";
import { readSteps, stepMarks, stepText, type Step } from "./diagram-steps.ts";
import { wrapText, type Measure } from "./diagram-text.ts";

/**
 * A few step diagrams of the language notes say more as a picture. They are recognised by their steps;
 * once somebody edits the source, the usual step form takes over.
 */
type Scene = { kind: "sentence"; accents: number[]; word?: "more" } | { kind: "places" } | { kind: "days" };
const SCENES: Record<string, Scene> = {
  "Person: Saya|Verneinung, optional: tidak|Handlung oder Zustand: minum|Sache, optional: air": { kind: "sentence", accents: [2], word: "more" },
  "Saya|mau|makan": { kind: "sentence", accents: [1] },
  "Subjekt|ne / n'|konjugiertes Verb|pas|Ergänzung": { kind: "sentence", accents: [1, 3] },
  "Est-ce que|Subjekt|Verb|Ergänzung": { kind: "sentence", accents: [0] },
  "Subjekt · je|Reflexivpronomen · me|Verb · lève|Ergänzung · à sept heures": { kind: "sentence", accents: [1], word: "more" },
  "Aussage|parce que / parce qu'|Subjekt|gebeugtes Verb|Ergänzung": { kind: "sentence", accents: [1] },
  "C'est · Das ist|un objet · ein Gegenstand|pour · zum|Infinitiv · boire": { kind: "sentence", accents: [3] },
  "dari rumah: Herkunft|ke kantor: Ziel|di kantor: Ort": { kind: "places" },
  "Gestern · avoir oder être + Partizip|Heute · Präsens|Morgen · aller + Infinitiv": { kind: "days" },
};

export function drawScene(texts: string[], width: number, measure: Measure): Drawing | null {
  const scene = SCENES[texts.join("|")];
  if (!scene) return null;
  const steps = readSteps(texts, false);
  if (scene.kind === "sentence") return drawSentence(steps, scene, width, measure);
  return drawPicture(steps, scene.kind === "places" ? PLACES : DAYS, Math.min(width, 640), measure);
}

/** Sentence parts as tiles that belong together; what each part does stands below it. */
function drawSentence(steps: Step[], scene: Extract<Scene, { kind: "sentence" }>, width: number, measure: Measure): Drawing {
  const parts = steps.map(step => scene.word === "more" ? { word: step.more, role: step.head } : { word: step.head, role: step.more });
  const gap = 5, inset = LINE / 2, large = width >= 560 ? 28 : 22;
  type Part = { word: ReturnType<typeof wrapText>; role: ReturnType<typeof wrapText> | null; need: number };
  const build = (size: number): Part[] => parts.map(part => {
    const word = wrapText(part.word, size * 6.4, size, 700, measure), role = part.role ? wrapText(part.role, Math.max(96, word.width + 20), 15, 400, measure) : null;
    return { word, role, need: Math.max(word.width + 28, role ? role.width + 8 : 0) };
  });
  const total = (list: Part[]) => list.reduce((sum, part) => sum + part.need, gap * (list.length - 1));
  let built = build(large);
  for (let size = large - 1; size >= 18 && total(built) > width; size--) built = build(size);
  const rows: number[][] = [[]];
  built.forEach((_, index) => {
    const row = rows.at(-1)!;
    if (row.length && total([...row, index].map(i => built[i])) > width) rows.push([index]); else row.push(index);
  });
  // Two even rows read better than a full one with a single tile below.
  if (rows.length === 2 && rows[1].length === 1 && rows[0].length > 2) rows[1].unshift(rows[0].pop()!);
  const marks: Mark[] = [];
  let y = inset;
  for (const row of rows) {
    const extra = Math.min(70, (width - LINE - total(row.map(i => built[i]))) / row.length), h = Math.max(...row.map(i => built[i].word.height)) + 48;
    let x = inset;
    for (const index of row) {
      const { word, role, need } = built[index], w = need + extra;
      marks.push(...inPart(index, outlined(tile(x, y, w, h, index === 0 ? 20 : 6, index === parts.length - 1 ? 20 : 6), scene.accents.includes(index)), ...textMarks(word, x + w / 2, y + (h - word.height) / 2, "middle"), ...(role ? textMarks(role, x + w / 2, y + h + 9, "middle") : [])));
      x += w + gap;
    }
    y += h + Math.max(0, ...row.map(i => built[i].role ? built[i].role!.height + 9 : 0)) + 14;
  }
  const right = Math.max(...rows.map(row => { const extra = Math.min(70, (width - LINE - total(row.map(i => built[i]))) / row.length); return total(row.map(i => built[i])) + extra * row.length + LINE; }));
  return { width: Math.min(width, Math.ceil(right)), height: Math.ceil(y - 14 + inset), marks };
}
const tile = (x: number, y: number, w: number, h: number, left: number, right: number) =>
  `M${x + left} ${y}H${x + w - right}A${right} ${right} 0 0 1 ${x + w} ${y + right}V${y + h - right}A${right} ${right} 0 0 1 ${x + w - right} ${y + h}H${x + left}A${left} ${left} 0 0 1 ${x} ${y + h - left}V${y + left}A${left} ${left} 0 0 1 ${x + left} ${y}Z`;

/** Pictures on a field 540 wide; one caption stands below each third. */
type Picture = { height: number; marks: Mark[] };
const PLACES: Picture = { height: 172, marks: [
  outlined("M46 72V166H158V72"), outlined("M28 76L102 8L176 76Z"), outlined("M88 166V124A14 14 0 0 1 116 124V166Z"),
  outlined(boxPath(384, 4, 120, 162, 6)),
  ...[402, 434, 466].flatMap(x => [24, 60, 96].map(y => outlined(boxPath(x, y, 20, 22, 3)))),
  outlined("M430 166V134H458V166"),
  { kind: "path", d: "M10 168H530", line: "ink", width: 5 },
  { kind: "path", d: "M196 72C236 34 312 34 352 68", line: "accent", width: 5, dashed: true }, { kind: "path", d: headPath(360, 76, .72, .7, 11), line: "accent", width: 5 },
  outlined(boxPath(259, 84, 26, 26, 13), true), outlined("M254 166V134A18 18 0 0 1 290 134V166Z", true),
] };
const DAYS: Picture = { height: 122, marks: [
  { kind: "path", d: "M90 104Q270 -30 450 104", line: "ink", dashed: true },
  outlined(boxPath(66, 72, 48, 48, 24)), outlined(boxPath(232, 4, 76, 76, 38), true), outlined(boxPath(426, 72, 48, 48, 24)),
] };
function drawPicture(steps: Step[], picture: Picture, width: number, measure: Measure): Drawing {
  const factor = width / 540, column = width / 3, size = width >= 480 ? 22 : 17, top = picture.height * factor + 16;
  const captions = steps.map(step => stepText(step, column - 10, size, measure));
  return { width, height: Math.ceil(top + Math.max(...captions.map(text => text.height))), marks: [...scaled(picture.marks, factor), ...captions.flatMap((text, index) => stepMarks(text, column * (index + .5), top, "middle"))] };
}
