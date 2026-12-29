import { createRng, fmt, pickByLevel, plus, signed, type ChoiceOption, type Figure, type Rng, type ThinkingTask } from "./thinking-core.ts";

type Series = { terms: number[]; next: number; steps: string[]; tools: string[]; hint: string };
const diffs = (terms: number[]) => terms.slice(1).map((term, index) => term - terms[index]);
const list = (values: number[]) => values.map(fmt).join(", ");

const NUMBER_SERIES: { min: number; make: (rng: Rng, level: number) => Series }[] = [
  { min: 1, make: (rng, level) => {
    const down = level >= 2 && rng.chance(0.35);
    const d = down ? -rng.int(2, 6 + level) : rng.int(2, level < 3 ? 9 : 19);
    const start = down ? rng.int(50, 99) : rng.int(1, 30);
    const terms = Array.from({ length: 5 }, (_, i) => start + i * d);
    const next = start + 5 * d;
    return { terms, next, tools: ["differenzen"], hint: "Wie groß ist der Abstand zwischen zwei Nachbarn?",
      steps: [`Abstände: ${diffs(terms).map(signed).join(", ")}`, `Der Abstand bleibt gleich: ${signed(d)}.`, `${fmt(terms[4])} ${plus(d)} = ${fmt(next)}`] };
  } },
  { min: 2, make: (rng, level) => {
    const r = level < 4 ? rng.pick([2, 3]) : rng.pick([2, 3, 4]);
    if (level >= 4 && rng.chance(0.35)) {
      const m = rng.int(1, 3);
      const terms = Array.from({ length: 5 }, (_, i) => r ** (5 - i) * m);
      const next = m;
      return { terms, next, tools: ["quotienten"], hint: "Die Zahlen werden schnell kleiner. Wird immer durch dieselbe Zahl geteilt?",
        steps: [`Jede Zahl ist die vorige geteilt durch ${r}.`, `${fmt(terms[4])} ÷ ${r} = ${fmt(next)}`] };
    }
    const start = rng.int(1, 5);
    const terms = Array.from({ length: 5 }, (_, i) => start * r ** i);
    return { terms, next: start * r ** 5, tools: ["quotienten"], hint: "Die Zahlen wachsen immer schneller. Prüfe, womit malgenommen wird.",
      steps: [`Jede Zahl ist die vorige mal ${r}.`, `${fmt(terms[4])} × ${r} = ${fmt(start * r ** 5)}`] };
  } },
  { min: 3, make: rng => {
    const d0 = rng.int(1, 6), k = rng.int(1, 3), start = rng.int(1, 20);
    const terms = [start];
    for (let i = 0; i < 5; i++) terms.push(terms[i] + d0 + i * k);
    const nextDiff = d0 + 5 * k, next = terms[5] + nextDiff;
    return { terms, next, tools: ["differenzen", "zweite-differenz"], hint: "Die Abstände ändern sich. Schau, wie sich die Abstände selbst verändern.",
      steps: [`Abstände: ${diffs(terms).map(signed).join(", ")}`, `Die Abstände wachsen jeweils um ${k}.`, `Nächster Abstand: ${signed(nextDiff)} → ${fmt(terms[5])} ${plus(nextDiff)} = ${fmt(next)}`] };
  } },
  { min: 5, make: rng => {
    const kind = rng.pick(["plus-mal", "plus-minus", "mal-minus"] as const);
    const a = kind === "plus-minus" ? rng.int(5, 12) : rng.int(1, 5);
    const b = kind === "plus-minus" ? rng.int(1, a - 1) : kind === "plus-mal" ? rng.int(2, 3) : rng.int(1, 4);
    const ops: [string, (x: number) => number][] = kind === "plus-mal" ? [[`+${a}`, x => x + a], [`×${b}`, x => x * b]]
      : kind === "plus-minus" ? [[`+${a}`, x => x + a], [`−${b}`, x => x - b]] : [["×2", x => x * 2], [`−${b}`, x => x - b]];
    const terms = [rng.int(kind === "mal-minus" ? b + 1 : 1, kind === "mal-minus" ? b + 4 : 6)];
    for (let i = 0; i < 6; i++) terms.push(ops[i % 2][1](terms[i]));
    const next = ops[0][1](terms[6]);
    return { terms, next, tools: ["operationen-wechseln"], hint: "Schreibe zwischen die Zahlen, was jeweils passiert. Wiederholt sich ein Paar von Schritten?",
      steps: [`Die Schritte wechseln sich ab: ${ops[0][0]}, ${ops[1][0]}, ${ops[0][0]}, ${ops[1][0]} …`, `Als Nächstes kommt ${ops[0][0]}: ${fmt(terms[6])} → ${fmt(next)}`] };
  } },
  { min: 6, make: (rng, level) => {
    const a0 = rng.int(1, 15), d1 = rng.int(1, 6) * (rng.chance(0.3) ? -1 : 1);
    const b0 = rng.int(20, 60), geometric = level >= 8 && rng.chance(0.5), d2 = geometric ? 2 : rng.int(2, 9) * (rng.chance(0.5) ? -1 : 1);
    const b0g = geometric ? rng.int(1, 4) : b0;
    const A = Array.from({ length: 5 }, (_, i) => a0 + i * d1);
    const B = Array.from({ length: 4 }, (_, i) => geometric ? b0g * 2 ** i : b0 + i * d2);
    const terms = [A[0], B[0], A[1], B[1], A[2], B[2], A[3], B[3]];
    return { terms, next: A[4], tools: ["verschraenkt"], hint: "Betrachte nur jede zweite Zahl.",
      steps: [`Jede zweite Zahl ab der ersten: ${list(A.slice(0, 4))} (jeweils ${signed(d1)})`, `Jede zweite Zahl ab der zweiten: ${list(B)} (${geometric ? "jeweils ×2" : "jeweils " + signed(d2)})`, `Die nächste Zahl gehört zur ersten Reihe: ${fmt(A[3])} ${plus(d1)} = ${fmt(A[4])}`] };
  } },
  { min: 7, make: rng => {
    const terms = [rng.int(1, 5), rng.int(1, 6)];
    while (terms.length < 7) terms.push(terms.at(-1)! + terms.at(-2)!);
    const next = terms[5] + terms[6];
    return { terms, next, tools: ["rekursion"], hint: "Vergleiche jede Zahl mit den beiden Zahlen davor.",
      steps: ["Jede Zahl ist die Summe der beiden vorigen.", `${fmt(terms[5])} + ${fmt(terms[6])} = ${fmt(next)}`] };
  } },
  { min: 7, make: (rng, level) => {
    const cube = level >= 9 && rng.chance(0.4), s = rng.int(1, cube ? 3 : 5), c = rng.int(-3, 6), p = cube ? 3 : 2;
    const n = cube ? 5 : 6;
    const terms = Array.from({ length: n }, (_, i) => (s + i) ** p + c);
    const next = (s + n) ** p + c;
    const name = cube ? "Kubikzahlen" : "Quadratzahlen";
    return { terms, next, tools: ["bekannte-zahlen", "differenzen"], hint: `Erinnern dich die Zahlen an ${cube ? "Hochzahlen" : "Quadratzahlen"}, vielleicht leicht verschoben?`,
      steps: [`${name}: ${list(Array.from({ length: n }, (_, i) => (s + i) ** p))}`, c ? `Jede Zahl ist eine ${cube ? "Kubikzahl" : "Quadratzahl"} ${c > 0 ? "plus" : "minus"} ${Math.abs(c)}.` : `Die Reihe besteht genau aus ${name}.`, `${s + n}${cube ? "³" : "²"} ${c ? plus(c) + " " : ""}= ${fmt(next)}`] };
  } },
  { min: 8, make: (rng, level) => {
    const d0 = rng.int(1, 3), f = level >= 9 && rng.chance(0.4) ? 3 : 2, start = rng.int(1, 10);
    const terms = [start];
    for (let i = 0; i < 5; i++) terms.push(terms[i] + d0 * f ** i);
    const nextDiff = d0 * f ** 5, next = terms[5] + nextDiff;
    return { terms, next, tools: ["differenzen", "quotienten"], hint: "Bilde die Abstände und prüfe, wie sie zusammenhängen.",
      steps: [`Abstände: ${diffs(terms).map(signed).join(", ")}`, `Jeder Abstand ist das ${f === 2 ? "Doppelte" : "Dreifache"} des vorigen.`, `Nächster Abstand: ${signed(nextDiff)} → ${fmt(next)}`] };
  } },
  { min: 9, make: rng => {
    const m = rng.pick([2, 3]), c = rng.pick([-3, -2, -1, 1, 2, 3, 4, 5]), start = rng.int(1, 4);
    const terms = [start];
    for (let i = 0; i < 4; i++) terms.push(terms[i] * m + c);
    const next = terms[4] * m + c;
    return { terms, next, tools: ["operationen-wechseln", "quotienten"], hint: "Jede Zahl entsteht aus der vorigen mit zwei Rechenschritten: einem Mal und einem Plus oder Minus.",
      steps: [`Jede Zahl: vorige × ${m} ${plus(c)}`, `${fmt(terms[4])} × ${m} ${plus(c)} = ${fmt(next)}`] };
  } },
  { min: 10, make: rng => {
    const primes = rng.chance(0.5);
    const gaps = primes ? [2, 3, 5, 7, 11, 13] : [1, 4, 9, 16, 25, 36];
    const terms = [rng.int(1, 20)];
    for (let i = 0; i < 5; i++) terms.push(terms[i] + gaps[i]);
    const next = terms[5] + gaps[5];
    return { terms, next, tools: ["differenzen", "bekannte-zahlen"], hint: "Bilde die Abstände. Kommen dir diese Zahlen bekannt vor?",
      steps: [`Abstände: ${diffs(terms).map(signed).join(", ")}`, `Die Abstände sind ${primes ? "die Primzahlen" : "die Quadratzahlen"}.`, `Nächster Abstand: +${gaps[5]} → ${fmt(next)}`] };
  } },
];

export function numberSeriesTask(seed: string, level: number): ThinkingTask {
  const rng = createRng(seed);
  const variant = pickByLevel(rng, NUMBER_SERIES, level);
  const series = variant.make(rng, level);
  return { id: seed, family: "zahlenreihen", level, prompt: "Welche Zahl setzt die Reihe fort?",
    visual: { kind: "sequence", items: [...series.terms.map(fmt), "?"] },
    answer: { kind: "number", value: series.next, decimals: 0 }, tools: series.tools, hint: series.hint, steps: series.steps, seconds: 40 + level * 6 };
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const letter = (position: number) => ALPHABET[((position - 1) % 26 + 26) % 26];

const LETTER_SERIES: { min: number; make: (rng: Rng, level: number) => { positions: number[]; next: number; rule: string; tools: string[] } }[] = [
  { min: 1, make: (rng, level) => {
    const k = level < 3 ? rng.int(1, 3) : rng.int(2, 5), start = rng.int(1, 26 - 5 * k);
    return { positions: Array.from({ length: 5 }, (_, i) => start + i * k), next: start + 5 * k, rule: `Jeder Buchstabe springt ${k === 1 ? "eine Stelle" : k + " Stellen"} weiter (${signed(k)}).`, tools: ["buchstaben-als-zahlen", "differenzen"] };
  } },
  { min: 2, make: rng => {
    const k = rng.int(1, 4), start = rng.int(5 * k + 1, 26);
    return { positions: Array.from({ length: 5 }, (_, i) => start - i * k), next: start - 5 * k, rule: `Jeder Buchstabe geht ${k === 1 ? "eine Stelle" : k + " Stellen"} zurück (−${k}).`, tools: ["buchstaben-als-zahlen", "differenzen"] };
  } },
  { min: 4, make: rng => {
    const start = rng.int(1, 6), positions = [start];
    for (let i = 1; i < 5; i++) positions.push(positions[i - 1] + i);
    return { positions, next: positions[4] + 5, rule: "Die Sprünge wachsen: +1, +2, +3, +4, also als Nächstes +5.", tools: ["buchstaben-als-zahlen", "zweite-differenz"] };
  } },
  { min: 5, make: rng => {
    const a = rng.int(3, 5), b = rng.int(1, a - 1), positions = [rng.int(1, 6)];
    for (let i = 0; i < 5; i++) positions.push(positions[i] + (i % 2 ? -b : a));
    return { positions, next: positions[5] + a, rule: `Die Sprünge wechseln sich ab: +${a}, −${b}, +${a}, −${b} …`, tools: ["buchstaben-als-zahlen", "operationen-wechseln"] };
  } },
  { min: 6, make: rng => {
    const k1 = rng.int(1, 3), k2 = rng.int(1, 3), a = rng.int(1, 6), b = rng.int(20, 26);
    const positions = [a, b, a + k1, b - k2, a + 2 * k1, b - 2 * k2, a + 3 * k1];
    return { positions, next: b - 3 * k2, rule: `Zwei Reihen ineinander: von vorn ${signed(k1)}, von hinten −${k2}.`, tools: ["buchstaben-als-zahlen", "verschraenkt"] };
  } },
  { min: 7, make: rng => {
    const k = rng.int(4, 7), start = rng.int(26 - 3 * k, 26 - k);
    return { positions: Array.from({ length: 5 }, (_, i) => start + i * k), next: start + 5 * k, rule: `Jeder Buchstabe springt ${k} Stellen weiter; nach Z geht es mit A weiter.`, tools: ["buchstaben-als-zahlen"] };
  } },
];

export function letterSeriesTask(seed: string, level: number): ThinkingTask {
  const rng = createRng(seed);
  const series = pickByLevel(rng, LETTER_SERIES, level).make(rng, level);
  const correct = letter(series.next);
  const candidates = rng.shuffle([series.next + 1, series.next - 1, series.next + 2, series.next - 2, series.positions.at(-1)! + 1, series.next + 3].map(letter));
  const letters = [correct, ...new Set(candidates.filter(item => item !== correct))].slice(0, 5);
  const shuffled = rng.shuffle(letters);
  const ids = "abcde";
  const numbers = series.positions.map(position => ((position - 1) % 26 + 26) % 26 + 1);
  return { id: seed, family: "buchstaben", level, prompt: "Welcher Buchstabe setzt die Reihe fort?",
    visual: { kind: "sequence", items: [...series.positions.map(letter), "?"] },
    answer: { kind: "choice", options: shuffled.map((text, index) => ({ id: ids[index], text })), correct: ids[shuffled.indexOf(correct)] },
    tools: series.tools, hint: "Vergleiche die Stellen unter den Buchstaben. Wie verändern sich die Abstände?",
    steps: [`Als Zahlen: ${numbers.join(", ")}`, series.rule, `Nächste Stelle: ${((series.next - 1) % 26 + 26) % 26 + 1} = ${correct}`], seconds: 35 + level * 6 };
}

/** The same 1–26 mapping as the speed drill, this time applied to a rule. */
export function indexSeriesTask(seed: string, level: number, format: "number" | "letter" | "gap" | "mirror"): ThinkingTask {
  const rng = createRng(seed);
  const mirror = format === "mirror", numeric = format === "number";
  const gap = format === "gap" ? rng.int(1, 4) : 5;
  const mixed = numeric || format === "letter";
  const jump = rng.int(1, level < 3 ? 2 : 4);
  const first = rng.int(1, mirror ? 12 - 2 * jump : 26 - 5 * jump);
  const row = Array.from({ length: 6 }, (_, i) => {
    const n = first + (mirror ? Math.floor(i / 2) : i) * jump;
    return mirror && i % 2 ? 27 - n : n;
  });
  if (level >= 3 && rng.chance(0.5)) row.reverse();
  const target = row[gap], delta = row[1] - row[0];
  const items = row.map((n, i) => i === gap ? "?" : mixed && i % 2 === Number(numeric) ? String(n) : letter(n));
  const options = rng.shuffle([target, ...[1, -1, 2, -2, 3, -3, 4, -4].map(d => target + d).filter(n => n >= 1 && n <= 26).slice(0, 4)]);
  const rule = mirror
    ? [`Jedes Paar ergibt 27. Die ersten beiden Paare sind ${row[0]} + ${row[1]} und ${row[2]} + ${row[3]}.`, `Zum letzten Partner fehlen 27 − ${row[4]} = ${target}.`]
    : [`Die Stellen ändern sich immer um ${signed(delta)}.`, `${row[gap - 1]} ${plus(delta)} = ${target}`];
  return { id: seed, family: "buchstaben", level, prompt: numeric ? "Welche Zahl fehlt in der Reihe?" : "Welcher Buchstabe fehlt in der Reihe?",
    visual: { kind: "sequence", items },
    answer: { kind: "choice", options: options.map((n, i) => ({ id: "abcde"[i], text: numeric ? String(n) : letter(n) })), correct: "abcde"[options.indexOf(target)] },
    tools: ["buchstaben-als-zahlen", mirror ? "verschraenkt" : "differenzen"],
    hint: mirror ? "Bilde Paare von links nach rechts. Was ergibt die Summe der beiden Stellen?" : "Lies die Stellen als Zahlenreihe. Vergleiche zwei benachbarte Stellen.",
    steps: [...rule, `An Stelle ${target} steht ${letter(target)}.`], seconds: 35 + level * 6 };
}

// --- Figurenmatrizen --------------------------------------------------------

type Attr = "shape" | "count" | "fill" | "side";
type Rule = "fest" | "zeile" | "spalte" | "verteilt" | "dreh";
const VALUES = { shape: ["kreis", "quadrat", "dreieck"], count: [1, 2, 3], fill: ["leer", "grau", "voll"], side: ["oben", "rechts", "unten", "links"] } as const;
const ATTR_LABEL: Record<Attr, string> = { shape: "Form", count: "Anzahl", fill: "Füllung", side: "Markierung" };
const VALUE_NAME: Record<string, string> = { kreis: "Kreis", quadrat: "Quadrat", dreieck: "Dreieck", leer: "leer", grau: "grau", voll: "schwarz", oben: "oben", rechts: "rechts", unten: "unten", links: "links", 1: "eins", 2: "zwei", 3: "drei" };
type Plan = { attr: Attr; rule: Rule; values: (string | number)[]; dir: 1 | 2 };

function valueAt(plan: Plan, r: number, c: number) {
  if (plan.rule === "fest") return plan.values[0];
  if (plan.rule === "zeile") return plan.values[r];
  if (plan.rule === "spalte") return plan.values[c];
  if (plan.rule === "verteilt") return plan.values[(r + plan.dir * c) % 3];
  return plan.values[(r + c) % 4];
}

const LEVEL_RULES: Rule[][] = [
  ["spalte"], ["zeile", "spalte"], ["verteilt"], ["verteilt", "zeile"], ["verteilt", "verteilt"],
  ["verteilt", "spalte", "verteilt"], ["verteilt", "zeile", "dreh"], ["verteilt", "verteilt", "dreh"],
  ["verteilt", "zeile", "spalte", "dreh"], ["verteilt", "verteilt", "verteilt", "dreh"],
];

function describe(plan: Plan, answer: string | number): string {
  const label = ATTR_LABEL[plan.attr], names = (plan.values as (string | number)[]).map(value => VALUE_NAME[String(value)]);
  const target = VALUE_NAME[String(answer)];
  if (plan.rule === "spalte") return `${label}: hängt an der Spalte (${names.join(", ")} von links nach rechts). Rechts also ${target}.`;
  if (plan.rule === "zeile") return `${label}: innerhalb einer Zeile gleich. In der unteren Zeile ${target}.`;
  if (plan.rule === "verteilt") return `${label}: In jeder Zeile und Spalte kommt ${names.join(", ")} genau einmal vor. Unten rechts fehlt ${target}.`;
  return `${label}: wandert von Feld zu Feld eine Seite im Uhrzeigersinn weiter. Unten rechts also ${target}.`;
}

export function matrixTask(seed: string, level: number): ThinkingTask {
  const rng = createRng(seed);
  const rules = LEVEL_RULES[Math.min(10, Math.max(1, level)) - 1];
  const free = rng.shuffle(["shape", "count", "fill"] as const);
  const plans: Plan[] = [];
  for (const rule of rules) {
    const attr: Attr = rule === "dreh" ? "side" : free[plans.filter(plan => plan.attr !== "side").length];
    const base = VALUES[attr] as readonly (string | number)[];
    const values = attr === "side" ? rng.shuffle(["oben", "rechts", "unten", "links"]).slice(0, 1).flatMap(start => { const i = VALUES.side.indexOf(start as never); return [0, 1, 2, 3].map(step => VALUES.side[(i + step) % 4]); })
      : attr === "count" && rule === "spalte" ? (rng.chance(0.7) ? [1, 2, 3] : [3, 2, 1]) : rng.shuffle(base);
    plans.push({ attr, rule, values, dir: rng.chance(0.5) ? 1 : 2 });
  }
  for (const attr of free) if (!plans.some(plan => plan.attr === attr)) plans.push({ attr, rule: "fest", values: [rng.pick(VALUES[attr] as readonly (string | number)[])], dir: 1 });
  const figureAt = (r: number, c: number): Figure => {
    const get = (attr: Attr) => { const plan = plans.find(item => item.attr === attr); return plan ? valueAt(plan, r, c) : null; };
    return { shape: get("shape") as Figure["shape"], count: get("count") as Figure["count"], fill: get("fill") as Figure["fill"], side: get("side") as Figure["side"] };
  };
  const cells = Array.from({ length: 9 }, (_, i) => i === 8 ? null : figureAt(Math.floor(i / 3), i % 3));
  const correct = figureAt(2, 2);
  const key = (figure: Figure) => `${figure.shape}|${figure.count}|${figure.fill}|${figure.side}`;
  const variants = (figure: Figure, attrs: Attr[]) => attrs.flatMap(attr => (VALUES[attr] as readonly (string | number)[]).filter(value => value !== figure[attr]).map(value => ({ ...figure, [attr]: value }) as Figure));
  const varying = plans.filter(plan => plan.rule !== "fest").map(plan => plan.attr);
  const all: Attr[] = ["shape", "count", "fill", ...(correct.side ? ["side" as const] : [])];
  // A decoy with its own neighbours keeps the right answer from being the obvious centre of the options.
  const decoy = rng.pick(variants(correct, varying));
  const pool = [decoy, ...rng.shuffle(variants(correct, varying)).slice(0, 2), ...rng.shuffle(variants(decoy, all)).slice(0, 2), ...rng.shuffle(variants(correct, all))];
  const options: Figure[] = [correct];
  for (const figure of pool) if (options.length < 6 && !options.some(item => key(item) === key(figure))) options.push(figure);
  const shuffled = rng.shuffle(options);
  const ids = "abcdef";
  const fixed = plans.filter(plan => plan.rule === "fest").map(plan => `${ATTR_LABEL[plan.attr]} ${VALUE_NAME[String(plan.values[0])]}`);
  return { id: seed, family: "matrizen", level, prompt: "Welche Figur gehört in das leere Feld?",
    visual: { kind: "matrix", cells },
    answer: { kind: "choice", options: shuffled.map((figure, index): ChoiceOption => ({ id: ids[index], figure })), correct: ids[shuffled.findIndex(item => key(item) === key(correct))] },
    tools: ["merkmale-trennen", ...(rules.includes("verteilt") ? ["jeder-einmal"] : []), ...(rules.some(rule => rule === "zeile" || rule === "spalte") ? ["zeile-spalte"] : [])],
    hint: `Prüfe die Merkmale einzeln: ${varying.map(attr => ATTR_LABEL[attr]).join(", ")}.`,
    steps: [...plans.filter(plan => plan.rule !== "fest").map(plan => describe(plan, correct[plan.attr] as string | number)), ...(fixed.length ? [`Überall gleich: ${fixed.join(", ")}.`] : [])],
    seconds: 45 + level * 9 };
}
