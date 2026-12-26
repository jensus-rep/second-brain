import type { DiagramForm } from "./diagram-graph.ts";
import { drawFlow } from "./diagram-flow.ts";
import { topicSign } from "./diagram-signs.ts";
import { boxPath, headPath, inPart, LINE, linePath, outlined, round as n, shifted, textMarks, type Drawing, type Mark } from "./diagram-marks.ts";
import { drawScene } from "./diagram-scenes.ts";
import { readSteps, stepMarks, stepText, type Step } from "./diagram-steps.ts";
import { balancedText, wrapText, type Measure } from "./diagram-text.ts";

function drawSteps(form: Extract<DiagramForm, { kind: "steps" }>, width: number, measure: Measure): Drawing {
  const steps = readSteps(form.steps, true), count = steps.length, column = width / count;
  if (!form.returns.length && column >= 112) for (const size of [17, 16]) {
    const texts = steps.map(step => stepText(step, column - 16, size, measure));
    if (texts.every(text => !text.split && text.head.lines.length + (text.more?.lines.length ?? 0) <= 5)) return stepsInRow(steps, texts, width);
  }
  return stepsInColumn(form, steps, width, measure);
}

function stepsInRow(steps: Step[], texts: ReturnType<typeof stepText>[], width: number): Drawing {
  const marks: Mark[] = [], count = steps.length, bar = 46, tip = 13, inset = LINE / 2, r = 12, column = (width - LINE) / count;
  steps.forEach((step, index) => {
    const x = inset + index * column, end = x + column - (index === count - 1 ? tip : 7);
    const left = index ? `M${n(x)} ${inset}L${n(x + tip)} ${inset + bar / 2}L${n(x)} ${inset + bar}` : `M${n(x + r)} ${inset}A${r} ${r} 0 0 0 ${n(x)} ${inset + r}V${inset + bar - r}A${r} ${r} 0 0 0 ${n(x + r)} ${inset + bar}`;
    marks.push(...inPart(index, outlined(`${left}H${n(end)}L${n(end + tip)} ${inset + bar / 2}L${n(end)} ${inset}Z`, !index),
      { kind: "text", x: n((x + end + tip) / 2), y: inset + bar / 2 + 6.5, text: step.number, size: 18, weight: 700, anchor: "middle" }, ...stepMarks(texts[index], x + 1, bar + 16)));
  });
  return { width, height: Math.ceil(bar + 18 + Math.max(...texts.map(text => text.height))), marks };
}

function stepsInColumn(form: Extract<DiagramForm, { kind: "steps" }>, steps: Step[], width: number, measure: Measure): Drawing {
  const marks: Mark[] = [], count = steps.length, band = 46, tip = 9, gap = 6, textX = band + 18, inset = LINE / 2, lane = 36, r = 12;
  const labels = form.returns.map(back => back.label ? wrapText(back.label, Math.max(72, Math.min(130, width * .24)), 15, 400, measure) : null);
  const beside = form.returns.length * lane + Math.max(0, ...labels.map(label => label ? label.width + 10 : 0));
  const texts = steps.map(step => stepText(step, Math.min(560, width - textX - beside), 18, measure));
  let y = inset;
  const rows = texts.map(text => { const height = Math.max(50, text.height + 14), row = { top: y, bottom: y + height, middle: y + (height + tip) / 2 }; y += height + gap; return row; });
  steps.forEach((step, index) => {
    const { top, bottom, middle } = rows[index], x = inset, right = band - inset, center = (x + right) / 2;
    const upper = index ? `M${x} ${n(top)}L${center} ${n(top + tip)}L${right} ${n(top)}` : `M${x} ${n(top + r)}A${r} ${r} 0 0 1 ${x + r} ${n(top)}H${right - r}A${r} ${r} 0 0 1 ${right} ${n(top + r)}`;
    marks.push(...inPart(index, outlined(`${upper}V${n(bottom)}L${center} ${n(bottom + tip)}L${x} ${n(bottom)}Z`, !index),
      { kind: "text", x: center, y: n(middle + 6.5), text: step.number, size: 18, weight: 700, anchor: "middle" }, ...stepMarks(texts[index], textX, middle - texts[index].height / 2)));
  });
  let right = textX + Math.max(...texts.map(text => text.width));
  form.returns.forEach((back, index) => {
    const from = rows[back.from].middle, to = rows[back.to].middle, x = textX + Math.max(...texts.slice(back.to, back.from + 1).map(text => text.width)) + 34 + index * lane, start = x - 20, label = labels[index];
    marks.push(...inPart(count + index, { kind: "path", d: linePath([[start, from], [x, from], [x, to], [start, to]]), line: "accent", width: 2.5, dashed: back.dashed, run: true }, { kind: "path", d: headPath(start, to, -1, 0), line: "accent", width: 2.5 },
      ...(label ? textMarks(label, x + 10, (from + to) / 2 - label.height / 2) : [])));
    right = Math.max(right, x + 2 + (label ? 10 + label.width : 0));
  });
  return { width: Math.min(width, Math.ceil(right + 2)), height: Math.ceil(rows[count - 1].bottom + tip + inset), marks };
}

const at = (cx: number, cy: number, radius: number, angle: number): [number, number] => [cx + radius * Math.sin(angle * Math.PI / 180), cy - radius * Math.cos(angle * Math.PI / 180)];
/** Things that depend on each other in both directions: no order, so no numbers and no start. */
function drawMutual(texts: string[], width: number, measure: Measure): Drawing {
  const blocks = texts.map(text => balancedText(text, 120, 18, 600, measure)), boxes = blocks.map(block => ({ w: block.width + 38, h: block.height + 24 }));
  const widest = Math.max(...boxes.map(box => box.w)), radius = Math.min(130, (width - widest) / 2 / Math.sin(Math.PI / 3)), marks: Mark[] = [];
  const places = texts.map((_, index) => at(width / 2, radius + 26, radius, index * 360 / texts.length));
  places.forEach(([x, y], index) => {
    const next = (index + 1) % places.length, [ox, oy] = places[next], length = Math.hypot(ox - x, oy - y), dx = (ox - x) / length, dy = (oy - y) / length;
    const edge = (box: { w: number; h: number }) => Math.min(dx ? box.w / 2 / Math.abs(dx) : Infinity, dy ? box.h / 2 / Math.abs(dy) : Infinity) + 6;
    const from = edge(boxes[index]), to = length - edge(boxes[next]);
    marks.push(...inPart(Math.max(index, next), { kind: "path", d: `M${n(x + dx * from)} ${n(y + dy * from)}L${n(x + dx * to)} ${n(y + dy * to)}`, line: "ink" }, { kind: "path", d: headPath(x + dx * from, y + dy * from, -dx, -dy), line: "ink" }, { kind: "path", d: headPath(x + dx * to, y + dy * to, dx, dy), line: "ink" }));
  });
  places.forEach(([x, y], index) => marks.push(...inPart(index, outlined(boxPath(x - boxes[index].w / 2, y - boxes[index].h / 2, boxes[index].w, boxes[index].h, 14)), ...textMarks(blocks[index], x, y - blocks[index].height / 2, "middle"))));
  return { width, height: Math.ceil(Math.max(...places.map(([, y], index) => y + boxes[index].h / 2)) + 2), marks };
}

function drawRing(form: Extract<DiagramForm, { kind: "ring" }>, width: number, measure: Measure): Drawing {
  const steps = readSteps(form.steps, true), count = steps.length, marks: Mark[] = [], beside = width >= 500;
  const outer = beside ? 116 : Math.min(108, width / 2 - 4), inner = outer * .59, middle = (outer + inner) / 2, slice = 360 / count, tip = 51 / count, gap = 11;
  const labelWidth = Math.min(210, width / 2 - outer - 26);
  const texts = steps.map(step => beside ? stepText(step, labelWidth, 17, measure, true) : stepText(step, width - 48, 18, measure));
  const cx = beside ? outer + 18 + Math.max(...texts.map(text => text.width)) : width / 2, cy = outer + 2;
  const p = (radius: number, angle: number) => at(cx, cy, radius, angle).map(n).join(" ");
  let height = cy + outer + 2, top = 0;
  steps.forEach((step, index) => {
    const from = index * slice + gap / 2, to = (index + 1) * slice - gap / 2 - tip, half = from + (slice - gap) / 2;
    const arc = `M${p(outer, from)}A${n(outer)} ${n(outer)} 0 0 1 ${p(outer, to)}L${p(middle, to + tip)}L${p(inner, to)}A${n(inner)} ${n(inner)} 0 0 0 ${p(inner, from)}L${p(middle, from + tip)}Z`;
    const [x, y] = at(cx, cy, middle, half + tip / 2);
    marks.push(...inPart(index, outlined(arc, !index), { kind: "text", x: n(x), y: n(y + 6.5), text: step.number, size: 18, weight: 700, anchor: "middle" }));
    if (!beside) return;
    const text = texts[index], ly = at(cx, cy, outer + 16, half)[1];
    if (Math.abs(half - 180) < 12) { marks.push(...inPart(index, ...stepMarks(text, cx, cy + outer + 14, "middle"))); height = Math.max(height, cy + outer + 16 + text.height); return; }
    const y0 = ly - text.height / 2;
    top = Math.min(top, y0); height = Math.max(height, y0 + text.height + 4);
    // The ring is widest at the line of the text that lies nearest to its middle.
    const near = Math.max(0, y0 - cy, cy - y0 - text.height), away = Math.sqrt(Math.max(0, outer ** 2 - near ** 2)) + 18;
    marks.push(...inPart(index, ...stepMarks(text, half < 180 ? cx + away : cx - away, y0, half < 180 ? "start" : "end")));
  });
  if (!beside) {
    let y = cy + outer + 26;
    steps.forEach((step, index) => {
      const text = texts[index], row = Math.max(30, text.height), x = 15;
      marks.push(...inPart(index, outlined(boxPath(x - 14, y + row / 2 - 14, 28, 28, 14), !index), { kind: "text", x, y: n(y + row / 2 + 5.5), text: step.number, size: 15, weight: 700, anchor: "middle" }, ...stepMarks(text, 44, y + (row - text.height) / 2)));
      y += row + 12;
    });
    height = y - 8;
  }
  const drawing = { width: beside ? Math.ceil(cx * 2) : width, height: Math.ceil(height), marks };
  return top < 0 ? { ...drawing, height: Math.ceil(height - top), marks: shifted(marks, 0, -top) } : drawing;
}

function drawChoice(form: Extract<DiagramForm, { kind: "choice" }>, width: number, measure: Measure): Drawing {
  const marks: Mark[] = [], count = form.answers.length, gap = 14, inset = LINE / 2;
  const question = balancedText(form.question, Math.min(420, width - 44), 18, 600, measure), qw = Math.min(width - 2, question.width + 44), qh = question.height + 22;
  const answers = readSteps(form.answers.map(answer => answer.then), false).map((step, index) => ({ ...step, when: form.answers[index].when }));
  const short = answers.every(answer => answer.head.length <= 14 && !/\s.*\s/.test(answer.head));
  const build = (inner: number, size: number) => answers.map(answer => {
    const when = answer.when ? wrapText(answer.when, inner, 15, 400, measure) : null, head = wrapText(answer.head, inner, size, short ? 700 : 600, measure), more = answer.more ? wrapText(answer.more, inner, 16, 400, measure) : null;
    return { when, head, more, height: (when ? when.height + 5 : 0) + head.height + (more ? more.height + 5 : 0), split: Math.max(when?.split ?? 0, head.split, more?.split ?? 0) };
  });
  const card = (width - gap * (count - 1)) / count, row = card >= 120 ? build(card - 36, short ? 30 : 17) : null;
  const beside = !!row && row.every(answer => !answer.split && answer.head.lines.length <= 4);
  const cards = beside ? row! : build(width - 26 - 40, short ? 28 : 18);
  const put = (part: number, answer: typeof cards[number], x: number, y: number, w: number, h: number) => {
    const own: Mark[] = [outlined(boxPath(x, y, w, h, 18))];
    let top = y + (h - answer.height) / 2;
    if (answer.when) { own.push(...textMarks(answer.when, x + 18, top)); top += answer.when.height + 5; }
    own.push(...textMarks(answer.head, x + 18, top)); top += answer.head.height + 5;
    if (answer.more) own.push(...textMarks(answer.more, x + 18, top));
    marks.push(...inPart(part, ...own));
  };
  const radius = form.asks ? qh / 2 : 18;
  if (beside) {
    const h = Math.max(...cards.map(answer => answer.height)) + 34, bus = inset + qh + 18, top = bus + 18, middle = width / 2;
    cards.forEach((_, index) => { const x = card / 2 + index * (card + gap); marks.push({ kind: "path", d: linePath([[middle, inset + qh], [middle, bus], [x, bus], [x, top]]), line: "ink", run: true, part: index + 1 }); });
    marks.push(...inPart(0, outlined(boxPath(middle - qw / 2, inset, qw, qh, radius), true), ...textMarks(question, middle, inset + 11, "middle")));
    cards.forEach((answer, index) => put(index + 1, answer, index * (card + gap) + inset, top, card - LINE, h));
    return { width, height: Math.ceil(top + h + inset), marks };
  }
  let y = inset + qh + 14;
  const rows = cards.map(answer => { const h = answer.height + 28, row = { y, h }; y += h + 12; return row; });
  rows.forEach(({ y: top, h }, index) => marks.push({ kind: "path", d: linePath([[13, inset + qh / 2], [13, top + h / 2], [27, top + h / 2]]), line: "ink", run: true, part: index + 1 }));
  marks.push(...inPart(0, outlined(boxPath(inset, inset, qw, qh, radius), true), ...textMarks(question, inset + 22, inset + 11)));
  cards.forEach((answer, index) => put(index + 1, answer, 27, rows[index].y, width - 28, rows[index].h));
  return { width, height: Math.ceil(y - 12 + inset), marks };
}

function drawTopics(form: Extract<DiagramForm, { kind: "topics" }>, width: number, measure: Measure): Drawing {
  const marks: Mark[] = [], count = form.topics.length, gap = 12, inset = LINE / 2, title = wrapText(form.title, width, 18, 600, measure);
  const signs = form.topics.map(topicSign), all = signs.every(Boolean), sign = 60;
  const columns = [count, 4, 3, 2].find(value => value <= count && width / value >= (count <= 4 && value === count ? 158 : 160)) ?? (width >= 280 ? 2 : 1);
  const tile = (width - gap * (columns - 1)) / columns, texts = form.topics.map(topic => wrapText(topic, tile - 32, 18, 600, measure));
  const top = title.height + 14;
  marks.push(...textMarks(title, 0, 0));
  let y = top + inset;
  for (let start = 0; start < count; start += columns) {
    const row = texts.slice(start, start + columns), h = Math.max(...row.map(text => text.height)) + 34 + (all ? sign + 14 : 0);
    row.forEach((text, offset) => {
      const x = inset + offset * (tile + gap), index = start + offset;
      marks.push(...inPart(index, outlined(boxPath(x, y, tile - LINE, h, 20)), ...(all ? shifted(signs[index]!, x + 17, y + 17).map(mark => ({ ...mark, keep: true })) : []), ...textMarks(text, x + 17, y + 17 + (all ? sign + 14 : 0))));
    });
    y += h + gap;
  }
  return { width, height: Math.ceil(y - gap + inset), marks };
}

export function drawDiagram(form: DiagramForm, width: number, measure: Measure): Drawing {
  const space = Math.max(240, Math.floor(width));
  if (form.kind === "steps") return drawScene(form.steps, space, measure) ?? drawSteps(form, space, measure);
  if (form.kind === "ring") return form.directed ? drawRing(form, space, measure) : drawMutual(form.steps, Math.min(space, 440), measure);
  if (form.kind === "choice") return drawChoice(form, space, measure);
  if (form.kind === "topics") return drawTopics(form, space, measure);
  return drawFlow(form.parts, space, measure);
}
