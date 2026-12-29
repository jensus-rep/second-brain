import { boxPath, headPath, inPart, linePath, outlined, shifted, textMarks, type Drawing, type Mark } from "./diagram-marks.ts";
import { balancedText, wrapText, type Measure } from "./diagram-text.ts";
import type { FigureOf, Item } from "./figure-schema.ts";
import { dot, INSET, itemMarks, itemText, withLegend, word, type Label } from "./figure-text.ts";

const sum = (values: number[], gap = 0) => values.reduce((total, value) => total + value + gap, -gap);
const line = (d: string, more: Partial<Extract<Mark, { kind: "path" }>> = {}): Mark => ({ kind: "path", d, line: "ink", ...more });
const arrow = (x: number, y: number, dx: number, dy: number, more: Partial<Extract<Mark, { kind: "path" }>> = {}): Mark => line(headPath(x, y, dx, dy), more);
/** The widest column count whose texts need no hyphen. */
const columnsFor = (counts: number[], fits: (count: number) => boolean) => counts.find(fits) ?? 1;

/** What stands between two cards: a word, or an arrow that turns with the cards. */
function between(sign: string, x: number, y: number, down: boolean): Mark[] {
  if (sign !== "→" && sign !== "⇄") return [word(x, y + 7, sign, 20, 700, "middle")];
  const go = (shift: number, way: 1 | -1): Mark[] => down
    ? [line(`M${x + shift} ${y - 13}V${y + 13}`, { width: 3 }), arrow(x + shift, y + 13 * way, 0, way, { width: 3 })]
    : [line(`M${x - 14} ${y + shift}H${x + 14}`, { width: 3 }), arrow(x + 14 * way, y + shift, way, 0, { width: 3 })];
  return sign === "→" ? go(0, 1) : [...go(-8, 1), ...go(8, -1)];
}

export function drawComparison(figure: FigureOf<"vergleich">, width: number, measure: Measure): Drawing {
  const count = figure.seiten.length, gap = figure.mitte && count === 2 ? 44 : 14, pad = 18;
  const build = (columns: number) => {
    const card = (width - gap * (columns - 1)) / columns, inner = Math.min(520, card - pad * 2);
    return figure.seiten.map(side => {
      const head = itemText(side.titel, inner, 19, measure), points = side.punkte.map(text => wrapText(text, inner - 16, 16, 400, measure));
      return { side, head, points, height: head.height + (points.length ? 12 + sum(points.map(text => text.height), 7) : 0) + pad * 2 - 2, split: Math.max(head.split, ...points.map(text => text.split)) };
    });
  };
  const columns = columnsFor([count, ...(count === 4 ? [2] : [])], value => (width - gap * (value - 1)) / value >= 138 && build(value).every(side => !side.split));
  const sides = build(columns), card = (width - gap * (columns - 1)) / columns, down = columns === 1 && figure.mitte ? 44 : 14, marks: Mark[] = [];
  let y = INSET;
  for (let start = 0; start < count; start += columns) {
    const row = sides.slice(start, start + columns), h = Math.max(...row.map(side => side.height));
    row.forEach(({ side, head, points }, offset) => {
      const x = offset * (card + gap) + INSET;
      const own: Mark[] = [outlined(boxPath(x, y, card - 2, h, 18), side.titel.betont), ...itemMarks(head, x + pad, y + pad - 2)];
      let top = y + pad + head.height + 10;
      for (const text of points) { own.push(dot(x + pad + 3, top + 10, 2.5), ...textMarks(text, x + pad + 16, top)); top += text.height + 7; }
      marks.push(...inPart(start + offset, ...own));
    });
    if (figure.mitte && columns === 2 && count === 2) marks.push(...inPart(1, ...between(figure.mitte, width / 2, y + h / 2, false)));
    y += h + down;
    if (figure.mitte && columns === 1 && start < count - 1) marks.push(...inPart(start + 1, ...between(figure.mitte, width / 2, y - down / 2, true)));
  }
  return { width, height: Math.ceil(y - down + INSET), marks };
}

export function drawStairs(figure: FigureOf<"stufen">, width: number, measure: Measure): Drawing {
  const count = figure.stufen.length, column = (width - 2) / count, marks: Mark[] = [];
  const texts = figure.stufen.map(step => itemText(step, column - 14, 17, measure));
  if (column >= 112 && texts.every(text => !text.split && text.height <= 130)) {
    const rise = Math.min(34, 150 / count), bars = texts.map((_, index) => 42 + index * rise), height = Math.max(...texts.map((text, index) => text.height + 12 + bars[index]));
    texts.forEach((text, index) => {
      const x = INSET + index * column, top = height - bars[index] + INSET;
      marks.push(...inPart(index, outlined(`M${x} ${height + INSET}V${top + 10}A10 10 0 0 1 ${x + 10} ${top}H${x + column}V${height + INSET}Z`, figure.stufen[index].betont), word(x + 20, top + 29, String(index + 1), 18, 700, "middle"), ...itemMarks(text, x + 4, top - text.height - 10)));
    });
    return { width, height: Math.ceil(height + 3), marks };
  }
  const grow = Math.min(16, 70 / (count - 1)), textX = 38 + grow * (count - 1) + 16, rows = figure.stufen.map(step => itemText(step, width - textX, 17, measure));
  let y = INSET;
  rows.forEach((text, index) => {
    const h = Math.max(42, text.height + 10), w = 38 + grow * index;
    marks.push(...inPart(index, outlined(boxPath(INSET, y, w, h, 10), figure.stufen[index].betont), word(INSET + w / 2, y + h / 2 + 6.5, String(index + 1), 18, 700, "middle"), ...itemMarks(text, textX, y + (h - text.height) / 2)));
    y += h + 6;
  });
  return { width, height: Math.ceil(y - 5), marks };
}

export function drawLayers(figure: FigureOf<"schichten">, width: number, measure: Measure): Drawing {
  const marks: Mark[] = [], layers = figure.schichten;
  if (figure.gestalt === "block") {
    let y = INSET;
    layers.forEach((layer, index) => {
      const text = itemText(layer, Math.min(620, width - 40), 18, measure), h = text.height + 26, top = index === 0 ? 18 : 6, bottom = index === layers.length - 1 ? 18 : 6;
      marks.push(...inPart(index, outlined(`M${INSET + top} ${y}H${width - 1 - top}A${top} ${top} 0 0 1 ${width - 1} ${y + top}V${y + h - bottom}A${bottom} ${bottom} 0 0 1 ${width - 1 - bottom} ${y + h}H${INSET + bottom}A${bottom} ${bottom} 0 0 1 ${INSET} ${y + h - bottom}V${y + top}A${top} ${top} 0 0 1 ${INSET + top} ${y}Z`, layer.betont), ...itemMarks(text, 20, y + 13)));
      y += h + 5;
    });
    return { width, height: Math.ceil(y - 4), marks };
  }
  const shape = width >= 560 ? 240 : Math.max(96, width * .33), textX = shape + 26, texts = layers.map(layer => itemText(layer, Math.min(460, width - textX), 17, measure));
  const extra = figure.wasserlinie ? 16 : 0, heights = texts.map(text => Math.max(48, text.height + 14)), total = sum(heights) + 5 * (layers.length - 1) + extra, middle = shape / 2;
  const widest = shape / 2 - 1, tip = figure.gestalt === "sanduhr" ? widest * .42 : 8;
  const open = (share: number) => figure.gestalt === "pyramide" ? share : figure.gestalt === "trichter" ? 1 - share : Math.abs(share * 2 - 1);
  const half = (y: number) => Math.min(widest, tip + open(Math.min(1, y / total)) * (widest - tip));
  let y = INSET;
  layers.forEach((layer, index) => {
    if (figure.wasserlinie === index) {
      const at = y + extra / 2 - 2.5; let wave = `M0 ${at}`;
      for (let x = 0; x < shape + 14; x += 20) wave += `Q${x + 5} ${at - 6} ${x + 10} ${at}Q${x + 15} ${at + 6} ${x + 20} ${at}`;
      marks.push(...inPart(index, line(wave, { line: "accent", width: 3 }))); y += extra;
    }
    const h = heights[index], top = half(y), bottom = half(y + h);
    marks.push(...inPart(index, outlined(`M${middle - top} ${y}L${middle + top} ${y}L${middle + bottom} ${y + h}L${middle - bottom} ${y + h}Z`, layer.betont), line(`M${middle + (top + bottom) / 2 + 6} ${y + h / 2}H${textX - 8}`, { dashed: true, width: 1.5 }), ...itemMarks(texts[index], textX, y + (h - texts[index].height) / 2)));
    y += h + 5;
  });
  return { width, height: Math.ceil(y - 3), marks };
}

export function drawPillars(figure: FigureOf<"saeulen">, width: number, measure: Measure): Drawing {
  const count = figure.saeulen.length, gap = 10, marks: Mark[] = [];
  const build = (columns: number) => figure.saeulen.map(entry => itemText(entry, (width - gap * (columns - 1)) / columns - 26, 17, measure));
  const columns = columnsFor([count, ...(count === 6 ? [3] : []), ...(count > 2 && count % 2 === 0 ? [2] : [])], value => (width - gap * (value - 1)) / value >= 88 && build(value).every(text => !text.split));
  const texts = build(columns), column = (width - gap * (columns - 1)) / columns, tall = columns === count;
  let y = INSET;
  // It is told as it stands: the base first, then what rests on it, the roof last.
  const first = figure.sockel ? 1 : 0;
  const slab = (entry: Item, roof: boolean) => {
    const text = itemText(entry, width - (roof ? 90 : 40), 18, measure, true), rise = roof ? Math.min(34, width * .08) : 0, h = text.height + 24;
    marks.push(...inPart(roof ? first + count : 0, outlined(roof ? `M${INSET} ${y + h + rise}V${y + rise + 8}L${width / 2} ${y}L${width - 1} ${y + rise + 8}V${y + h + rise}Z` : boxPath(INSET, y, width - 2, h, 8), entry.betont), ...itemMarks(text, width / 2, y + rise + 12, "middle")));
    y += h + rise + 8;
  };
  if (figure.dach) slab(figure.dach, true);
  for (let start = 0; start < count; start += columns) {
    const row = texts.slice(start, start + columns), h = Math.max(...row.map(text => text.height)) + (tall ? 44 : 26);
    row.forEach((text, offset) => { const x = offset * (column + gap) + INSET; marks.push(...inPart(first + start + offset, outlined(boxPath(x, y, column - 2, h, tall ? 4 : 12), figure.saeulen[start + offset].betont), ...itemMarks(text, x + 12, y + (tall ? 20 : 13)))); });
    y += h + 8;
  }
  if (figure.sockel) slab(figure.sockel, false);
  return { width, height: Math.ceil(y - 7), marks };
}

export function drawRings(figure: FigureOf<"ringe">, width: number, measure: Measure): Drawing {
  const count = figure.ringe.length, size = width >= 560 ? 270 : Math.max(130, width * .42), textX = size + 30, marks: Mark[] = [];
  const texts = figure.ringe.map(ring => itemText(ring, Math.min(420, width - textX), 17, measure)), total = sum(texts.map(text => text.height), 18), height = Math.max(size + 2, total + 2);
  const base = (height + size) / 2 - INSET, radius = (index: number) => (size / 2 - 1) * (1 - index * .82 / count);
  figure.ringe.forEach((ring, index) => marks.push(...inPart(index, outlined(boxPath(size / 2 - radius(index), base - radius(index) * 2, radius(index) * 2, radius(index) * 2, radius(index)), ring.betont))));
  let y = (height - total) / 2;
  texts.forEach((text, index) => {
    const top = base - radius(index) * 2, next = index < count - 1 ? base - radius(index + 1) * 2 : base, from = index < count - 1 ? (top + next) / 2 : top + radius(index), to = y + 11;
    marks.push(...inPart(index, line(linePath([[size / 2, from], [size + 4, from], [size + 14, to], [size + 24, to]], 4), { width: 1.5 }), dot(size / 2, from, 3), ...itemMarks(text, textX, y)));
    y += text.height + 18;
  });
  return { width, height: Math.ceil(height), marks };
}

export function drawOverlap(figure: FigureOf<"schnittmenge">, width: number, measure: Measure): Drawing {
  const three = figure.kreise.length === 3, size = Math.min(width, 380), r = (size - 2) / (three ? 3 : 3.05), away = three ? r / Math.sqrt(3) * 1.04 : r * .525, cx = size / 2, marks: Mark[] = [];
  const centers = three ? [[cx - r * .5, r + 1], [cx + r * .5, r + 1], [cx, r + 1 + r * .87]] : [[cx - away, r + 1], [cx + away, r + 1]];
  const height = three ? r * 2.87 + 2 : r * 2 + 2;
  const last = centers.length;
  centers.forEach(([x, y], index) => marks.push(...inPart(index, outlined(boxPath(x - r, y - r, r * 2, r * 2, r)))));
  if (three) { // The common field of three circles whose middles are one radius apart.
    const [a, b, c] = centers;
    marks.push(...inPart(last, outlined(`M${a[0]} ${a[1]}A${r} ${r} 0 0 1 ${b[0]} ${b[1]}A${r} ${r} 0 0 1 ${c[0]} ${c[1]}A${r} ${r} 0 0 1 ${a[0]} ${a[1]}Z`, true)));
  } else {
    const h = Math.sqrt(r * r - away * away);
    marks.push(...inPart(last, outlined(`M${cx} ${r + 1 - h}A${r} ${r} 0 0 1 ${cx} ${r + 1 + h}A${r} ${r} 0 0 1 ${cx} ${r + 1 - h}Z`, true)));
  }
  centers.forEach(([x, y], index) => marks.push(...inPart(index, line(boxPath(x - r, y - r, r * 2, r * 2, r)))));
  const put = (part: number, entry: Item, x: number, y: number, w: number, fontSize: number) => { const text = itemText(entry, w, fontSize, measure, true); marks.push(...inPart(part, ...itemMarks(text, x, y - text.height / 2, "middle"))); };
  if (three) { put(0, figure.kreise[0], cx - r * .92, r * .72, r * .95, 16); put(1, figure.kreise[1], cx + r * .92, r * .72, r * .95, 16); put(2, figure.kreise[2], cx, r * 2.42, r * 1.1, 16); put(3, figure.mitte, cx, r * 1.3, r * .72, 16); }
  else { put(0, figure.kreise[0], cx - r * 1.02, r + 1, r * .88, 16); put(1, figure.kreise[1], cx + r * 1.02, r + 1, r * .88, 16); put(2, figure.mitte, cx, r + 1, r * .82, 16); }
  return withLegend({ width: size, height: Math.ceil(height), marks }, figure.legende, width, measure);
}

export function drawScale(figure: FigureOf<"waage">, width: number, measure: Measure): Drawing {
  const field = Math.min(width, 640), gap = 14, column = (field - gap) / 2, tilt = figure.schwerer === "gleich" ? 0 : figure.schwerer === "links" ? 13 : -13, cx = field / 2, left = column / 2, right = field - left, marks: Mark[] = [];
  const beam = 34, pan = (x: number, y: number) => [line(`M${x - 34} ${y + 42}L${x} ${y}L${x + 34} ${y + 42}`), outlined(`M${x - 44} ${y + 42}H${x + 44}A44 26 0 0 1 ${x - 44} ${y + 42}Z`)];
  marks.push(line(`M${cx} ${beam}V122`, { width: 4 }), line(`M${cx - 40} 123H${cx + 40}`, { width: 5 }), line(`M${left} ${beam + tilt}L${right} ${beam - tilt}`, { width: 4 }), ...pan(left, beam + tilt), ...pan(right, beam - tilt), dot(cx, beam, 7, "accent"));
  let y = 136;
  for (const [row, pair] of figure.paare.entries()) {
    const texts = pair.map(entry => itemText(entry, column - 28, 17, measure)), h = Math.max(...texts.map(text => text.height)) + 24;
    pair.forEach((entry, index) => { const x = index * (column + gap) + INSET; marks.push(...inPart(row, outlined(boxPath(x, y, column - 2, h, 14), entry.betont || (figure.schwerer === "links" && !index) || (figure.schwerer === "rechts" && !!index)), ...itemMarks(texts[index], x + 14, y + (h - texts[index].height) / 2))); });
    y += h + 8;
  }
  return { width, height: Math.ceil(y - 7), marks: shifted(marks, (width - field) / 2, 0) };
}

export function drawSpectrum(figure: FigureOf<"spektrum">, width: number, measure: Measure): Drawing {
  const points = [...figure.punkte].sort((a, b) => a.bei - b.bei), marks: Mark[] = [], x = (at: number) => 14 + at / 100 * (width - 28);
  const room = points.map((point, index) => 2 * Math.min(index ? (x(point.bei) - x(points[index - 1].bei)) / 2 : x(point.bei) + 40, index < points.length - 1 ? (x(points[index + 1].bei) - x(point.bei)) / 2 : width - x(point.bei) + 40) - 14);
  const texts = points.map((point, index) => itemText(point.name, Math.min(210, room[index]), 17, measure, true));
  if (width >= 460 && room.every(value => value >= 100) && texts.every(text => !text.split)) {
    marks.push(word(0, 17, figure.von, 16, 400), word(width, 17, figure.bis, 16, 400, "end"), line(`M2 48H${width - 2}`, { width: 3 }), arrow(2, 48, -1, 0, { width: 3 }), arrow(width - 2, 48, 1, 0, { width: 3 }));
    points.forEach((point, index) => {
      const half = texts[index].width / 2, center = Math.max(half, Math.min(width - half, x(point.bei)));
      marks.push(...inPart(index, dot(x(point.bei), 48, point.name.betont ? 14 : 9, point.name.betont ? "accent" : "paper"), ...itemMarks(texts[index], center, 74, "middle")));
    });
    return { width, height: Math.ceil(76 + Math.max(...texts.map(text => text.height))), marks };
  }
  const rows = points.map(point => itemText(point.name, width - 46, 17, measure)); let y = 34;
  marks.push(word(0, 16, figure.von, 16, 400));
  const places = rows.map(text => { const h = Math.max(36, text.height), row = { y, h }; y += h + 14; return row; });
  marks.push(line(`M15 26V${y + 2}`, { width: 3 }), arrow(15, 26, 0, -1, { width: 3 }), arrow(15, y + 2, 0, 1, { width: 3 }), word(0, y + 24, figure.bis, 16, 400));
  points.forEach((point, index) => marks.push(...inPart(index, dot(15, places[index].y + places[index].h / 2, point.name.betont ? 13 : 8, point.name.betont ? "accent" : "paper"), ...itemMarks(rows[index], 44, places[index].y + (places[index].h - rows[index].height) / 2))));
  return { width, height: Math.ceil(y + 30), marks };
}

export function drawMatrix(figure: FigureOf<"matrix">, width: number, measure: Measure): Drawing {
  const field = Math.min(width, 720), axis = 18, gap = 8, cell = (field - axis - gap) / 2, marks: Mark[] = [], texts = figure.felder.map(entry => itemText(entry, cell - 30, 17, measure));
  let y = 28; marks.push(word(0, 16, figure.y, 16, 400));
  for (const row of [0, 2]) {
    const h = Math.max(82, ...texts.slice(row, row + 2).map(text => text.height + 32));
    [0, 1].forEach(offset => { const x = axis + offset * (cell + gap), text = texts[row + offset]; marks.push(...inPart(row + offset, outlined(boxPath(x, y, cell - 1, h, 14), figure.felder[row + offset].betont), ...itemMarks(text, x + 15, y + 15))); });
    y += h + gap;
  }
  marks.push(line(`M6 28V${y + 2}H${field - 3}`, { width: 2.5 }), arrow(6, 27, 0, -1, { width: 2.5 }), arrow(field - 2, y + 2, 1, 0, { width: 2.5 }), word(field, y + 25, figure.x, 16, 400, "end"));
  return { width, height: Math.ceil(y + 32), marks: shifted(marks, (width - field) / 2, 0) };
}

export function drawGrid(figure: FigureOf<"raster">, width: number, measure: Measure): Drawing {
  const count = figure.zeilen[0].felder.length, gap = 6, marks: Mark[] = [], cells = figure.zeilen.map(row => row.felder.map(value => ({ betont: value.startsWith("* "), text: value.replace(/^\* /, "") })));
  const wide = Math.max(...cells.flat().map(cell => cell.text.length)) > 14, side = width >= 520 ? Math.min(190, Math.max(0, ...figure.zeilen.map(row => row.titel ? itemText(row.titel, 180, 16, measure).width + 16 : 0))) : 0;
  const cell = Math.min(!side || count === 1 ? 460 : count < 3 ? 330 : 230, (width - side - gap * (count - 1)) / count), total = side + cell * count + gap * (count - 1);
  const sized = [15, 14, 13].map(size => figure.spalten.map(text => balancedText(text, cell + gap - 2, size, 600, measure))), heads = sized.find(list => list.every(head => !head.split)) ?? sized[2];
  const headHeight = Math.max(0, ...heads.map(head => head.height)); let y = heads.length ? headHeight + 10 : INSET;
  heads.forEach((head, index) => marks.push(...textMarks(head, side + index * (cell + gap) + cell / 2, headHeight - head.height, "middle")));
  figure.zeilen.forEach((row, index) => {
    const title = row.titel ? itemText(row.titel, side ? side - 14 : width, 16, measure) : null, texts = cells[index].map(entry => entry.text ? wrapText(entry.text, cell - 14, wide ? 15 : 16, wide ? 400 : 700, measure) : null), h = Math.max(40, side && title ? title.height + 8 : 0, ...texts.map(text => (text?.height ?? 0) + 18));
    // A single row is told cell by cell, a table row by row.
    const part = (column: number) => figure.zeilen.length > 1 ? index : column;
    if (title && side) marks.push(...inPart(part(0), ...itemMarks(title, 0, y + (h - title.height) / 2))); else if (title) { marks.push(...inPart(part(0), ...itemMarks(title, 0, y))); y += title.height + 5; }
    texts.forEach((text, column) => {
      const x = side + column * (cell + gap);
      if (!text) { marks.push(...inPart(part(column), line(`M${x + cell / 2 - 6} ${y + h / 2}H${x + cell / 2 + 6}`, { width: 1.5 }))); return; }
      marks.push(...inPart(part(column), outlined(boxPath(x + 1, y, cell - 2, h, 10), cells[index][column].betont), ...textMarks(text, x + cell / 2, y + (h - text.height) / 2, "middle")));
    });
    y += h + (side || !title ? gap : 14);
  });
  return { width: Math.min(width, Math.ceil(total)), height: Math.ceil(y - 4), marks };
}

export function drawDates(figure: FigureOf<"zeitachse">, width: number, measure: Measure): Drawing {
  const count = figure.punkte.length, column = width / count, marks: Mark[] = [], texts = figure.punkte.map(point => itemText(point.name, column - 16, 16, measure));
  const color = (betont: boolean) => betont ? "accent" as const : "paper" as const;
  if (column >= 112 && texts.every(text => !text.split && text.height <= 170) && figure.punkte.every(point => measure(point.zeit, 17, 700) <= column - 8)) {
    marks.push(line(`M2 42H${width - 3}`, { width: 3 }), arrow(width - 2, 42, 1, 0, { width: 3 }));
    figure.punkte.forEach((point, index) => { const x = index * column; marks.push(...inPart(index, word(x, 18, point.zeit, 17, 700), dot(x + 11, 42, 9, color(point.name.betont)), ...itemMarks(texts[index], x, 62))); });
    const height = Math.ceil(64 + Math.max(...texts.map(text => text.height)));
    return { width, height, marks, timeline: texts.map((_, i) => ({ x: i * column, y: 0, width: column, height })) };
  }
  const dates = Math.max(...figure.punkte.map(point => measure(point.zeit, 17, 700))), beside = dates <= Math.min(110, width * .3), textX = 34 + (beside ? dates + 16 : 0); let y = 2; const places: number[] = [];
  figure.punkte.forEach((point, index) => {
    const text = itemText(point.name, Math.min(560, width - textX), 17, measure);
    marks.push(...inPart(index, word(34, y + 17, point.zeit, 17, 700), ...itemMarks(text, textX, y + (beside ? 0 : 22)))); places.push(y + 11);
    y += text.height + (beside ? 0 : 22) + 16;
  });
  const axis: Mark[] = [line(`M11 ${places[0]}V${y - 8}`, { width: 3 }), arrow(11, y - 7, 0, 1, { width: 3 }), ...places.flatMap((at, index) => inPart(index, dot(11, at, 9, color(figure.punkte[index].name.betont))))];
  const height = Math.ceil(y - 2);
  const starts = places.map(at => Math.max(0, at - 11 - 8));
  const timeline = starts.map((top, i) => ({ x: 0, y: top, width, height: (starts[i + 1] ?? height) - top }));
  return { width, height, marks: [...axis, ...marks], timeline };
}

export function drawEffect(figure: FigureOf<"wirkung">, width: number, measure: Measure): Drawing {
  const marks: Mark[] = [], pad = 14, box = (text: Label) => text.height + 22, core = figure.ursachen.length;
  if (width >= 620) {
    const lane = 46, middle = Math.min(210, width * .27), side = (width - middle - lane * 2) / 2, kerns = [19, 17, 16].map(size => itemText(figure.kern, middle - 28, size, measure, true)), kern = kerns.find(text => !text.split) ?? kerns[2];
    const columns = [figure.ursachen, figure.folgen].map(list => list.map(entry => itemText(entry, side - pad * 2, 16, measure))), height = Math.max(kern.height + 44, ...columns.map(list => sum(list.map(box), 10))), center = height / 2 + INSET;
    columns.forEach((list, right) => {
      let y = INSET + (height - sum(list.map(box), 10)) / 2; const x = right ? side + middle + lane * 2 : 0, entries = right ? figure.folgen : figure.ursachen;
      list.forEach((text, index) => {
        const h = box(text), at = y + h / 2, share = center + (index - (list.length - 1) / 2) * Math.min(12, (kern.height + 10) / list.length);
        const from = right ? side + lane + middle : side - 1, to = right ? x : side + lane - 1, y0 = right ? share : at, y1 = right ? at : share, bend = (from + to) / 2;
        const own = right ? core + 1 + index : index, way = right ? own : core;
        marks.push(...inPart(way, line(`M${from} ${y0}C${bend} ${y0} ${bend} ${y1} ${to - 2} ${y1}`, { run: true }))); if (right || index === Math.floor(list.length / 2) || list.length < 3) marks.push(...inPart(way, arrow(to - 2, y1, 1, 0)));
        marks.push(...inPart(own, outlined(boxPath(x + INSET, y, side - 2, h, 14), entries[index].betont), ...itemMarks(text, x + pad, y + 11))); y += h + 10;
      });
    });
    marks.push(...inPart(core, outlined(boxPath(side + lane, center - kern.height / 2 - 22, middle, kern.height + 44, 20), true), ...itemMarks(kern, side + lane + middle / 2, center - kern.height / 2, "middle")));
    return { width, height: Math.ceil(height + 2), marks };
  }
  const rail = 13, x = 32; let y = INSET;
  const list = (entries: Item[], start: number, incoming: boolean) => {
    const places: number[] = [], first = incoming ? 0 : core + 1;
    for (const [index, entry] of entries.entries()) { const text = itemText(entry, width - x - pad * 2 - 2, 16, measure), h = box(text); marks.push(...inPart(first + index, outlined(boxPath(x, y, width - x - 1, h, 14), entry.betont), ...itemMarks(text, x + pad, y + 11))); places.push(y + h / 2); y += h + 8; }
    places.forEach((at, index) => marks.push(...inPart(incoming ? core : first + index, line(incoming ? linePath([[x, at], [rail, at], [rail, y + 12]], 10) : linePath([[rail, start], [rail, at], [x - 2, at]], 10), { run: true }), ...(incoming ? [] : [arrow(x - 2, at, 1, 0)]))));
  };
  list(figure.ursachen, 0, true); y += 12; marks.push(...inPart(core, arrow(rail, y - 1, 0, 1)));
  const kern = itemText(figure.kern, width - 40, 19, measure), h = kern.height + 28;
  marks.push(...inPart(core, outlined(boxPath(INSET, y, width - 2, h, 18), true), ...itemMarks(kern, 20, y + 14))); y += h;
  const start = y; y += 14; list(figure.folgen, start, false);
  return { width, height: Math.ceil(y - 7), marks };
}
