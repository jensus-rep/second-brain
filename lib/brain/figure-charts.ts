import { boxPath, headPath, inPart, outlined, partCount, round as n, scaled, textMarks, type Drawing, type Mark } from "./diagram-marks.ts";
import { balancedText, wrapText, type Measure } from "./diagram-text.ts";
import { FIELD, parsePart } from "./figure-parts.ts";
import type { FigureOf, Item } from "./figure-schema.ts";
import { dot, INSET, itemMarks, itemText, withLegend, word } from "./figure-text.ts";

const line = (d: string, more: Partial<Extract<Mark, { kind: "path" }>> = {}): Mark => ({ kind: "path", d, line: "ink", ...more });

/** A soft curve through all points (Catmull–Rom as Bézier parts). */
function curve(points: [number, number][]): string {
  let d = `M${n(points[0][0])} ${n(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, e] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    d += `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (e[0] - b[0]) / 6)} ${n(c[1] - (e[1] - b[1]) / 6)} ${n(c[0])} ${n(c[1])}`;
  }
  return d;
}

export function drawChart(figure: FigureOf<"diagramm">, width: number, measure: Measure): Drawing {
  const field = Math.min(width, figure.legende && width >= 680 ? 440 : 600), left = 8, top = figure.y ? 30 : 12, inner = field - left - 12, high = Math.min(280, field * .58), base = top + high, marks: Mark[] = [];
  const x = (at: number) => left + 6 + at / 100 * (inner - 12), y = (at: number) => base - at / 100 * (high - 14);
  let below = base + 8;
  if (figure.balken.length) {
    const step = inner / figure.balken.length, w = Math.min(84, step - 8), names = figure.balken.map(bar => itemText(bar.name, step - 4, 15, measure, true));
    figure.balken.forEach((bar, index) => {
      const middle = left + step * (index + .5), h = Math.max(2, base - y(bar.wert));
      marks.push(...inPart(index, outlined(`M${n(middle - w / 2)} ${base}V${n(base - h + Math.min(8, h))}A8 8 0 0 1 ${n(middle - w / 2 + 8)} ${n(base - h)}H${n(middle + w / 2 - 8)}A8 8 0 0 1 ${n(middle + w / 2)} ${n(base - h + Math.min(8, h))}V${base}Z`, bar.name.betont), ...(bar.zahl ? [word(middle, n(base - h - 7), bar.zahl, 16, 700, "middle")] : []), ...itemMarks(names[index], middle, base + 8, "middle")));
    });
    below = base + 12 + Math.max(...names.map(name => name.height));
  }
  marks.push(line(`M${left} ${top - 4}V${base}H${field - 3}`, { width: 2.5 }), line(headPath(left, top - 5, 0, -1), { width: 2.5 }), line(headPath(field - 2, base, 1, 0), { width: 2.5 }));
  if (figure.y) marks.push(word(0, 15, figure.y, 16, 400));
  // Order of telling: bars, lines, groups of points, then the marks on the axis.
  let part = figure.balken.length;
  figure.marken.forEach((mark, index) => marks.push(...inPart(part + figure.linien.length + figure.punkte.length + index, line(`M${n(x(mark.bei))} ${base}V${top + 18}`, { line: "accent", width: 3, dashed: true }), word(n(x(mark.bei)), top + 10, mark.name, 15, 600, mark.bei > 70 ? "end" : mark.bei < 25 ? "start" : "middle"))));
  const names: Mark[] = [];
  for (const row of figure.linien) {
    const points = row.punkte.map(([a, b]) => [x(a), y(b)] as [number, number]), last = row.namebei ?? row.punkte.at(-1)!;
    marks.push(...inPart(part, line(row.glatt ? curve(points) : "M" + points.map(([a, b]) => `${n(a)} ${n(b)}`).join("L"), { line: row.betont ? "accent" : "ink", width: row.betont ? 4 : 2.5, dashed: row.gestrichelt || undefined, run: true })));
    if (row.name) names.push(...inPart(part, word(n(x(last[0])), n(y(last[1]) - 9), row.name, 15, 600, last[0] > 60 ? "end" : last[0] < 20 ? "start" : "middle")));
    part++;
  }
  for (const group of figure.punkte) { for (const [a, b] of group.orte) {
    const cx = x(a), cy = y(b), fill = group.betont ? "accent" : "ink", put = (mark: Mark) => marks.push({ ...mark, part, keep: true });
    if (group.art === "kreuz") put(line(`M${n(cx - 6)} ${n(cy - 6)}L${n(cx + 6)} ${n(cy + 6)}M${n(cx + 6)} ${n(cy - 6)}L${n(cx - 6)} ${n(cy + 6)}`, { width: 3.5, line: group.betont ? "accent" : "ink" }));
    else if (group.art === "quadrat") put({ kind: "path", d: boxPath(cx - 5, cy - 5, 10, 10, 2), fill, line: "ink", width: 1.5 });
    else put({ ...dot(cx, cy, group.art === "ring" ? 6 : 5, group.art === "ring" ? "paper" : fill), width: group.art === "ring" ? 2 : 1.5 } as Mark);
  } part++; }
  marks.push(...names);
  if (figure.x) { marks.push(word(field, below + 16, figure.x, 16, 400, "end")); below += 22; }
  return withLegend({ width: field, height: Math.ceil(below), marks }, figure.legende, width, measure);
}

const isSign = (part: Item) => !part.text && /^[+−–×·÷=≈≠<>→≤≥/()]+$/.test(part.titel);
export function drawEquation(figure: FigureOf<"gleichung">, width: number, measure: Measure): Drawing {
  const gap = 8;
  const build = (row: Item[], size: number) => row.map(part => {
    if (isSign(part)) return { part, sign: true, w: measure(part.titel, size, 600), head: null, more: null };
    const head = wrapText(part.titel, size * 8, size, 700, measure), more = part.text ? balancedText(part.text, Math.max(104, head.width + 26), 15, 400, measure) : null;
    return { part, sign: false, w: Math.max(head.width + 26, more?.width ?? 0), head, more };
  });
  const total = (row: ReturnType<typeof build>) => row.reduce((sum, part) => sum + part.w + gap, -gap);
  const size = [26, 23, 20, 18].find(value => figure.zeilen.every(row => total(build(row, value)) <= width)) ?? 18, marks: Mark[] = [];
  let y = INSET, right = 0, told = 0;
  for (const source of figure.zeilen) {
    // A row that is too long breaks before a sign.
    const rows: ReturnType<typeof build>[] = [[]];
    for (const part of build(source, size)) { const row = rows.at(-1)!; if (row.length && total([...row, part]) > width - 2) rows.push(part.sign || !row.at(-1)!.sign ? [part] : [row.pop()!, part]); else row.push(part); }
    for (const row of rows) {
      const h = Math.max(...row.map(part => part.head?.height ?? 0)) + 20; let x = INSET;
      for (const { part, sign, w, head, more } of row) {
        // A sign belongs to what follows it.
        if (sign) marks.push(...inPart(told, word(n(x + w / 2), n(y + h / 2 + size * .35), part.titel, size, 600, "middle")));
        else marks.push(...inPart(told++, outlined(boxPath(x, y, w, h, 12), part.betont), ...textMarks(head!, x + w / 2, y + (h - head!.height) / 2, "middle"), ...(more ? textMarks(more, x + w / 2, y + h + 6, "middle") : [])));
        x += w + gap;
      }
      right = Math.max(right, x - gap + 1); y += h + Math.max(0, ...row.map(part => part.more ? part.more.height + 6 : 0)) + 16;
    }
  }
  const used = Math.min(width, Math.ceil(right));
  return { width: used, height: Math.ceil(y - 14), marks };
}

export function drawTracks(figure: FigureOf<"spuren">, width: number, measure: Measure): Drawing {
  const beside = width >= 560, side = beside ? Math.min(170, Math.max(...figure.spuren.map(track => itemText(track.titel, 156, 16, measure).width)) + 18) : 0, marks: Mark[] = [];
  const x = (at: number) => side + 1 + (at - figure.von) / (figure.bis - figure.von) * (width - side - 2);
  let y = 0;
  if (figure.spalten.length) {
    const step = (width - side) / figure.spalten.length, heads = figure.spalten.map(text => wrapText(text, step - 6, 15, 400, measure));
    heads.forEach((head, index) => marks.push(...textMarks(head, side + step * (index + .5), 0, "middle"))); y = Math.max(...heads.map(head => head.height)) + 8;
  }
  const markTop = y; if (figure.marken.length) y += 26;
  const lines: Mark[] = [];
  for (const [index, track] of figure.spuren.entries()) {
    const title = itemText(track.titel, beside ? side - 14 : width, 16, measure);
    if (!beside) { marks.push(...inPart(index, ...itemMarks(title, 0, y))); y += title.height + 5; }
    const bars = track.balken.map(bar => { const w = x(bar.bis) - x(bar.von) - 3; return { bar, w, text: [15, 14, 13].map(size => wrapText(bar.name.titel, w - 8, size, 600, measure)).find(text => !text.split) ?? wrapText(bar.name.titel, w - 6, 13, 600, measure) }; });
    const h = Math.max(38, beside ? title.height + 6 : 0, ...bars.map(bar => bar.text.height + 16));
    if (beside) marks.push(...inPart(index, ...itemMarks(title, 0, y + (h - title.height) / 2)));
    lines.push(line(`M${side + 1} ${y + h + 5}H${width - 1}`, { width: 1 }));
    for (const { bar, w, text } of bars) {
      const from = x(bar.von) + 1.5, box = outlined(boxPath(from, y, w, h, 9), bar.name.betont);
      marks.push(...inPart(index, bar.offen ? { ...box, dashed: true } as Mark : box, ...textMarks(text, from + w / 2, y + (h - text.height) / 2, "middle")));
    }
    y += h + (beside ? 11 : 16);
  }
  for (const [index, mark] of figure.marken.entries()) {
    const at = x(mark.bei), w = measure(mark.name, 15, 600), center = Math.max(side + w / 2, Math.min(width - w / 2, at));
    marks.push(...inPart(figure.spuren.length + index, line(`M${n(at)} ${markTop + 24}V${y - 2}`, { line: "accent", width: 3 }), word(n(center), markTop + 16, mark.name, 15, 600, "middle")));
  }
  if (figure.werte.length) { figure.werte.forEach(value => marks.push(word(n(Math.max(side + 5, Math.min(width - 9, x(value)))), y + 13, String(value), 15, 400, "middle"))); y += 20; }
  return { width, height: Math.ceil(y), marks: [...lines, ...marks] };
}

export function drawPicture(figure: FigureOf<"bild">, width: number, measure: Measure): Drawing {
  const beside = !!figure.legende && width >= 640, size = beside ? Math.min(420, width * .52) : Math.min(width, 480), factor = size / FIELD;
  const marks: Mark[] = [], numbered = figure.legende?.map(entry => /^(\d) /.exec(entry.titel)?.[1]);
  // The word "schritt" divides a picture into parts; otherwise the numbers in it belong to the entries of the legend.
  let part: number | undefined;
  for (const text of figure.teile) {
    if (text === "schritt") { part = (part ?? -1) + 1; continue; }
    const own = parsePart(text) ?? [], number = part === undefined && text.startsWith("nummer ") ? numbered?.indexOf(text.split(/\s+/)[3]) ?? -1 : -1;
    marks.push(...own.map(mark => number >= 0 ? { ...mark, part: number } : { ...mark, part, keep: true }));
  }
  return withLegend({ width: size, height: Math.ceil(figure.hoehe * factor), marks: scaled(marks, factor) }, figure.legende, width, measure, numbered?.every(Boolean) && part === undefined ? 0 : partCount(marks));
}
