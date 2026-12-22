import { createRng, pickByLevel, type ThinkingTask } from "./thinking-core.ts";

const YES_NO = [{ id: "ja", text: "Folgt zwingend" }, { id: "nein", text: "Folgt nicht zwingend" }];

// --- Schlussfolgern über Mengen ---------------------------------------------
// Invented words keep world knowledge out of the decision.
const TERMS = [["Blok", "Bloks"], ["Fenn", "Fenne"], ["Trum", "Trume"], ["Kalis", "Kalise"], ["Mopp", "Moppe"], ["Zirr", "Zirre"], ["Wulp", "Wulpe"], ["Dras", "Drase"]] as const;
type Form = "A" | "E" | "I" | "O";
export type Statement = { form: Form; x: number; y: number };

function holds(statement: Statement, world: number, regions: number) {
  const { form, x, y } = statement;
  for (let r = 1; r < regions; r++) {
    if (!(world >> (r - 1) & 1)) continue;
    const inX = r >> x & 1, inY = r >> y & 1;
    if (form === "A" && inX && !inY) return false;
    if (form === "E" && inX && inY) return false;
    if (form === "I" && inX && inY) return true;
    if (form === "O" && inX && !inY) return true;
  }
  return form === "A" || form === "E";
}

/** Checks every world (which combinations of the terms exist); every term is assumed to be non-empty. */
export function syllogismVerdict(premises: Statement[], conclusion: Statement, terms: number, nonEmpty = true) {
  const regions = 1 << terms;
  let satisfiable = false, counter: number | null = null, counterSize = Infinity;
  for (let world = 1; world < 1 << (regions - 1); world++) {
    let existing = 0;
    for (let r = 1; r < regions; r++) if (world >> (r - 1) & 1) existing |= r;
    if (nonEmpty && existing !== regions - 1 || !premises.every(statement => holds(statement, world, regions))) continue;
    satisfiable = true;
    if (!holds(conclusion, world, regions)) {
      let size = 0;
      for (let w = world; w; w &= w - 1) size++;
      if (size < counterSize) { counter = world; counterSize = size; }
    }
  }
  return { satisfiable, valid: satisfiable && counter === null, counter };
}

export function syllogismTask(seed: string, level: number): ThinkingTask {
  const rng = createRng(seed);
  const target = rng.chance(0.5);
  const names = rng.shuffle(TERMS);
  const count = level <= 2 ? 2 : level <= 6 ? 3 : 4;
  const forms: Form[] = level === 1 || level === 3 ? ["A", "E", "I"].slice(0, level === 3 ? 2 : 3) as Form[] : level === 4 || level === 7 ? ["A", "E", "I"] : ["A", "E", "I", "O"];
  const pair = (a: number, b: number): Statement => rng.chance(0.5) ? { form: rng.pick(forms), x: a, y: b } : { form: rng.pick(forms), x: b, y: a };
  let best: { premises: Statement[]; conclusion: Statement; verdict: ReturnType<typeof syllogismVerdict> } | null = null;
  for (let attempt = 0; attempt < 40; attempt++) {
    const premises = Array.from({ length: count - 1 }, (_, i) => pair(i, i + 1));
    const conclusion = pair(0, count - 1);
    if (premises.some(p => p.form === conclusion.form && p.x === conclusion.x && p.y === conclusion.y)) continue;
    const verdict = syllogismVerdict(premises, conclusion, count);
    if (!verdict.satisfiable) continue;
    best = { premises, conclusion, verdict };
    if (verdict.valid === target) break;
  }
  const { premises, conclusion, verdict } = best!;
  const plural = (index: number) => names[index][1], singular = (index: number) => names[index][0];
  const say = (s: Statement) => s.form === "A" ? `Alle ${plural(s.x)} sind ${plural(s.y)}.` : s.form === "E" ? `Keine ${plural(s.x)} sind ${plural(s.y)}.`
    : s.form === "I" ? `Einige ${plural(s.x)} sind ${plural(s.y)}.` : `Einige ${plural(s.x)} sind keine ${plural(s.y)}.`;
  const shown = level >= 9 ? rng.shuffle(premises) : premises;
  const steps: string[] = [];
  const tools = ["mengen-zeichnen", "gegenbeispiel"];
  if (verdict.valid) {
    const chain = premises.every(p => p.form === "A") && conclusion.form === "A";
    steps.push(chain ? "Die „Alle“-Aussagen bilden eine Kette: Jede Menge liegt ganz in der nächsten. Damit liegt die erste ganz in der letzten."
      : "Zeichne die Mengen als Kreise. Wie du sie auch anordnest, solange alle Aussagen stimmen, stimmt auch der Schluss.");
    if (!syllogismVerdict(premises, conclusion, count, false).valid) steps.push("Dabei gilt wie in solchen Tests üblich: Von jedem genannten Begriff gibt es mindestens ein Exemplar.");
    steps.push("Es gibt kein Gegenbeispiel, also folgt der Schluss zwingend.");
  } else {
    if (premises.some(p => p.form === "A" && conclusion.form === "A" && p.x === conclusion.y && p.y === conclusion.x)) { steps.push("Achtung, Umkehrfehler: Aus „Alle X sind Y“ folgt nicht „Alle Y sind X“."); tools.push("umkehrfehler"); }
    else if (premises.length > 1 && premises.every(p => p.form === "I" || p.form === "O")) steps.push("Aus lauter „Einige“-Aussagen folgt nie etwas Zwingendes.");
    else if (premises.length === 2 && premises.every(p => p.form === "A") && premises[0].y === premises[1].y) steps.push("Dass beide in derselben Menge liegen, verbindet sie noch nicht miteinander.");
    const regions: string[] = [];
    for (let r = 1; r < 1 << count; r++) {
      if (!(verdict.counter! >> (r - 1) & 1)) continue;
      const inside = Array.from({ length: count }, (_, i) => i).filter(i => r >> i & 1), outside = Array.from({ length: count }, (_, i) => i).filter(i => !(r >> i & 1));
      regions.push(`etwas, das ${inside.map(singular).join(" und ")} ist${outside.length ? ", aber kein " + outside.map(singular).join(" und kein ") : ""}`);
    }
    steps.push(`Gegenbeispiel: Stell dir eine Welt vor, in der es nur ${regions.length === 1 ? "eine Sorte Dinge" : "diese Dinge"} gibt: ${regions.join("; ")}.`);
    steps.push(`Dort stimmen alle Aussagen, aber nicht „${say(conclusion).slice(0, -1)}“. Also folgt der Schluss nicht zwingend.`);
  }
  return { id: seed, family: "schluesse", level, prompt: "Angenommen, diese Aussagen stimmen. Folgt daraus zwingend der Schluss?",
    visual: { kind: "statements", items: shown.map(say), conclusion: say(conclusion) },
    answer: { kind: "choice", options: YES_NO, correct: verdict.valid ? "ja" : "nein" }, tools,
    hint: "Suche eine Welt, in der alle Aussagen stimmen, der Schluss aber nicht. Gibt es keine, folgt er zwingend.",
    steps, seconds: 50 + level * 6 };
}

// --- Wenn-dann ---------------------------------------------------------------

type Prop = { subject: string; verb: string; rest: string; negRest?: string };
const PROPS: Prop[] = [
  { subject: "die Lampe", verb: "leuchtet", rest: "" },
  { subject: "das Fenster", verb: "ist", rest: "offen" },
  { subject: "der Hund", verb: "bellt", rest: "" },
  { subject: "das Radio", verb: "läuft", rest: "" },
  { subject: "Mia", verb: "trägt", rest: "eine Mütze", negRest: "keine Mütze" },
  { subject: "der Kaffee", verb: "ist", rest: "heiß" },
  { subject: "Tom", verb: "liest", rest: "Zeitung", negRest: "keine Zeitung" },
  { subject: "der Zug", verb: "ist", rest: "pünktlich" },
  { subject: "die Tür", verb: "ist", rest: "abgeschlossen" },
];
type Lit = { v: number; neg: boolean };
type Formula = { kind: "lit"; a: Lit } | { kind: "imp"; a: Lit; b: Lit } | { kind: "or"; a: Lit; b: Lit };
const cap = (text: string) => text[0].toUpperCase() + text.slice(1);
const join = (...parts: string[]) => parts.filter(Boolean).join(" ");

function phrase(prop: Prop, neg: boolean, order: "main" | "sub" | "inv") {
  const negPart = prop.negRest ?? join("nicht", prop.rest);
  const tail = neg ? negPart : prop.rest;
  if (order === "main") return join(prop.subject, prop.verb, tail);
  if (order === "sub") return join(prop.subject, tail, prop.verb);
  return join(prop.verb, prop.subject, tail);
}

const evalLit = (lit: Lit, row: number) => Boolean(row >> lit.v & 1) !== lit.neg;
const evalFormula = (f: Formula, row: number) => f.kind === "lit" ? evalLit(f.a, row) : f.kind === "imp" ? !evalLit(f.a, row) || evalLit(f.b, row) : evalLit(f.a, row) || evalLit(f.b, row);

/** Truth table check; returns a falsifying row when the conclusion does not follow. */
export function conditionalVerdict(premises: Formula[], conclusion: Formula, variables: number) {
  for (let row = 0; row < 1 << variables; row++) if (premises.every(f => evalFormula(f, row)) && !evalFormula(conclusion, row)) return { valid: false, counter: row };
  return { valid: true, counter: null };
}

type Template = { min: number; valid: boolean; name: string; build: (A: Lit, B: Lit, C: Lit) => { premises: Formula[]; conclusion: Formula }; why: string; tool: string };
const lit = (a: Lit): Formula => ({ kind: "lit", a });
const imp = (a: Lit, b: Lit): Formula => ({ kind: "imp", a, b });
const or = (a: Lit, b: Lit): Formula => ({ kind: "or", a, b });
const not = (a: Lit): Lit => ({ v: a.v, neg: !a.neg });
export const TEMPLATES: Template[] = [
  { min: 1, valid: true, name: "Bedingung erfüllt", tool: "wenn-dann-pfeil", build: (A, B) => ({ premises: [imp(A, B), lit(A)], conclusion: lit(B) }), why: "Die Bedingung ist erfüllt, also tritt auch die Folge ein." },
  { min: 1, valid: false, name: "Rückschluss von der Folge", tool: "wenn-dann-pfeil", build: (A, B) => ({ premises: [imp(A, B), lit(B)], conclusion: lit(A) }), why: "Die Folge kann auch einen anderen Grund haben. Von der Folge lässt sich nicht auf die Bedingung schließen." },
  { min: 2, valid: false, name: "Bedingung fehlt", tool: "wenn-dann-pfeil", build: (A, B) => ({ premises: [imp(A, B), lit(not(A))], conclusion: lit(not(B)) }), why: "Die Regel sagt nur, was passiert, wenn die Bedingung gilt. Gilt sie nicht, ist über die Folge nichts gesagt." },
  { min: 3, valid: true, name: "Folge fehlt", tool: "wenn-dann-pfeil", build: (A, B) => ({ premises: [imp(A, B), lit(not(B))], conclusion: lit(not(A)) }), why: "Würde die Bedingung gelten, müsste auch die Folge eintreten. Die Folge tritt aber nicht ein, also gilt auch die Bedingung nicht." },
  { min: 4, valid: true, name: "Umkehren und verneinen", tool: "kontraposition", build: (A, B) => ({ premises: [imp(A, B)], conclusion: imp(not(B), not(A)) }), why: "Umkehren und zugleich beide Seiten verneinen ergibt eine gleichwertige Aussage." },
  { min: 4, valid: false, name: "Nur umgekehrt", tool: "umkehrfehler", build: (A, B) => ({ premises: [imp(A, B)], conclusion: imp(B, A) }), why: "Nur umkehren ändert die Aussage. Die Folge kann auch andere Gründe haben." },
  { min: 4, valid: false, name: "Nur verneint", tool: "kontraposition", build: (A, B) => ({ premises: [imp(A, B)], conclusion: imp(not(A), not(B)) }), why: "Nur verneinen ändert die Aussage. Ohne die Bedingung kann die Folge trotzdem eintreten." },
  { min: 6, valid: true, name: "Kette", tool: "wenn-dann-pfeil", build: (A, B, C) => ({ premises: [imp(A, B), imp(B, C)], conclusion: imp(A, C) }), why: "Die Pfeile lassen sich hintereinander schalten: Aus dem ersten folgt das zweite, daraus das dritte." },
  { min: 6, valid: true, name: "Kette rückwärts", tool: "kontraposition", build: (A, B, C) => ({ premises: [imp(A, B), imp(B, C), lit(not(C))], conclusion: lit(not(A)) }), why: "Rückwärts durch die Kette: Fehlt das Letzte, fehlt das Mittlere, also fehlt auch das Erste." },
  { min: 6, valid: false, name: "Gleiches Ziel", tool: "umkehrfehler", build: (A, B, C) => ({ premises: [imp(A, B), imp(C, B)], conclusion: imp(A, C) }), why: "Beide Bedingungen führen zur selben Folge. Das verbindet sie aber nicht miteinander." },
  { min: 7, valid: false, name: "Kette ohne Anfang", tool: "wenn-dann-pfeil", build: (A, B, C) => ({ premises: [imp(A, B), imp(B, C), lit(not(A))], conclusion: lit(not(C)) }), why: "Fehlt der Anfang der Kette, sagt das über ihr Ende nichts." },
  { min: 7, valid: true, name: "Oder mit Ausschluss", tool: "oder-ausschluss", build: (A, B) => ({ premises: [or(A, B), lit(not(A))], conclusion: lit(B) }), why: "Mindestens eines von beiden gilt. Fällt das eine weg, bleibt nur das andere." },
  { min: 7, valid: false, name: "Oder ist nicht entweder-oder", tool: "oder-ausschluss", build: (A, B) => ({ premises: [or(A, B), lit(A)], conclusion: lit(not(B)) }), why: "„Oder“ schließt nicht aus, dass beides gilt." },
  { min: 8, valid: true, name: "Fallunterscheidung", tool: "fallunterscheidung", build: (A, B, C) => ({ premises: [or(A, B), imp(A, C), imp(B, C)], conclusion: lit(C) }), why: "Mindestens einer der beiden Fälle tritt ein, und in jedem Fall folgt dasselbe." },
  { min: 8, valid: false, name: "Halbe Fallunterscheidung", tool: "fallunterscheidung", build: (A, B, C) => ({ premises: [or(A, B), imp(A, C)], conclusion: lit(C) }), why: "Für den zweiten Fall ist nichts gesagt. Tritt nur er ein, bleibt die Folge offen." },
  { min: 9, valid: true, name: "Ausschluss über die Folge", tool: "fallunterscheidung", build: (A, B, C) => ({ premises: [or(A, B), imp(A, C), lit(not(C))], conclusion: lit(B) }), why: "Die Folge fehlt, also scheidet der erste Fall aus. Wegen „oder“ bleibt nur der zweite." },
  { min: 9, valid: false, name: "Falscher Fall ausgeschlossen", tool: "fallunterscheidung", build: (A, B, C) => ({ premises: [or(A, B), imp(B, C), lit(not(C))], conclusion: lit(B) }), why: "Die fehlende Folge schließt gerade den zweiten Fall aus, nicht den ersten." },
];

export function conditionalTask(seed: string, level: number): ThinkingTask {
  const rng = createRng(seed);
  const valid = rng.chance(0.5);
  const pool = TEMPLATES.filter(template => template.valid === valid && template.min <= level);
  const template = pickByLevel(rng, pool.length ? pool : TEMPLATES.filter(template => template.min <= level), level);
  const props = rng.shuffle(PROPS).slice(0, 5);
  const literal = (v: number): Lit => ({ v, neg: level >= 5 && rng.chance(0.35) });
  const [A, B, C] = [literal(0), literal(1), literal(2)];
  const built = template.build(A, B, C);
  const premises = [...built.premises];
  if (level >= 9) premises.push(imp({ v: 3, neg: false }, { v: 4, neg: rng.chance(0.5) }));
  const shown = level >= 8 ? rng.shuffle(premises) : premises;
  const variables = level >= 9 ? 5 : 3;
  const verdict = conditionalVerdict(premises, built.conclusion, variables);
  const say = (f: Formula) => {
    if (f.kind === "lit") return cap(phrase(props[f.a.v], f.a.neg, "main")) + ".";
    if (f.kind === "imp") return `Wenn ${phrase(props[f.a.v], f.a.neg, "sub")}, ${phrase(props[f.b.v], f.b.neg, "inv")}.`;
    return `${cap(phrase(props[f.a.v], f.a.neg, "main"))} oder ${phrase(props[f.b.v], f.b.neg, "main")} (oder beides).`;
  };
  const steps = [template.why];
  if (!verdict.valid) {
    const used = [...new Set([...built.premises, built.conclusion].flatMap(f => f.kind === "lit" ? [f.a.v] : [f.a.v, f.b.v]))].sort();
    const facts = used.map(v => phrase(props[v], !(verdict.counter! >> v & 1), "main"));
    steps.push(`Gegenbeispiel: ${cap(facts.join(", "))}. Dann stimmen alle Aussagen, aber der Schluss nicht.`);
  } else steps.push("Einen Fall, in dem alle Aussagen stimmen und der Schluss nicht, gibt es nicht.");
  if (level >= 9) steps.push("Die Aussage über die übrigen Dinge spielt für den Schluss keine Rolle.");
  return { id: seed, family: "wenn-dann", level, prompt: "Angenommen, diese Aussagen stimmen. Folgt daraus zwingend der Schluss?",
    visual: { kind: "statements", items: shown.map(say), conclusion: say(built.conclusion) },
    answer: { kind: "choice", options: YES_NO, correct: verdict.valid ? "ja" : "nein" },
    tools: [template.tool, "gegenbeispiel"], hint: "Zeichne jede Wenn-dann-Aussage als Pfeil. Folge den Pfeilen nur in ihrer Richtung.",
    steps, seconds: 45 + level * 6 };
}

// --- Reihenfolgen ------------------------------------------------------------

const NAMES = ["Alex", "Bea", "Cem", "Dana", "Emil", "Fiona", "Gül", "Hanno"];
const DIMENSIONS = [
  { more: "größer", less: "kleiner", top: "größten", bottom: "kleinsten" },
  { more: "älter", less: "jünger", top: "ältesten", bottom: "jüngsten" },
  { more: "schneller", less: "langsamer", top: "schnellsten", bottom: "langsamsten" },
];
const ORDINAL = ["", "zweit", "dritt", "viert", "fünft"];
type Clue = { text: string; test: (rank: number[]) => boolean; adjacent: boolean; direct?: boolean };

function permutations(n: number): number[][] {
  if (n === 1) return [[0]];
  return permutations(n - 1).flatMap(p => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)]));
}

export function orderingTask(seed: string, level: number): ThinkingTask {
  const rng = createRng(seed);
  const n = level <= 2 ? 3 : level <= 4 ? 4 : level <= 6 ? 5 : 6;
  const names = rng.shuffle(NAMES).slice(0, n);
  const dim = rng.pick(DIMENSIONS);
  // order[i] = person at position i (0 = most); rank[p] = position of person p.
  const order = rng.shuffle(Array.from({ length: n }, (_, i) => i));
  const rankOf = (perm: number[]) => { const rank: number[] = []; perm.forEach((person, position) => { rank[person] = position; }); return rank; };
  const clues: Clue[] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = order[i], b = order[j];
    const text = rng.chance(0.5) ? `${names[a]} ist ${dim.more} als ${names[b]}.` : `${names[b]} ist ${dim.less} als ${names[a]}.`;
    clues.push({ text, test: rank => rank[a] < rank[b], adjacent: j === i + 1 });
  }
  if (level >= 5) for (let i = 1; i < n - 1; i++) {
    const p = order[i];
    clues.push({ text: `${names[p]} ist nicht am ${dim.top}.`, test: rank => rank[p] !== 0, adjacent: false });
    clues.push({ text: `${names[p]} ist nicht am ${dim.bottom}.`, test: rank => rank[p] !== n - 1, adjacent: false });
  }
  if (level >= 7) for (let i = 1; i < n; i++) {
    const p = order[i];
    clues.push({ text: `Genau ${["", "eine Person ist", "zwei Personen sind", "drei Personen sind", "vier Personen sind", "fünf Personen sind"][i]} ${dim.more} als ${names[p]}.`, test: rank => rank[p] === i, adjacent: false, direct: true });
  }
  // Clues that name a position outright make the task too easy; they stay rare.
  const weight = (clue: Clue) => clue.direct ? 0.35 : level <= 3 ? (clue.adjacent ? 3 : 0.2) : level <= 6 ? (clue.adjacent ? 1 : 1.5) : (clue.adjacent ? 0.4 : 2);
  const ordered = clues.map(clue => ({ clue, key: rng.next() ** (1 / weight(clue)) })).sort((x, y) => y.key - x.key).map(item => item.clue);
  let candidates = permutations(n).map(rankOf);
  const chosen: Clue[] = [];
  for (const clue of ordered) {
    if (candidates.length === 1) break;
    const rest = candidates.filter(clue.test);
    if (rest.length < candidates.length) { chosen.push(clue); candidates = rest; }
  }
  // Drop clues the others already imply, so every statement matters.
  for (const clue of [...chosen]) {
    const others = chosen.filter(item => item !== clue);
    if (permutations(n).map(rankOf).filter(rank => others.every(item => item.test(rank))).length === 1) chosen.splice(chosen.indexOf(clue), 1);
  }
  const position = rng.int(0, n - 1);
  const label = position === 0 ? `am ${dim.top}` : position === n - 1 ? `am ${dim.bottom}` : `am ${ORDINAL[position]}${dim.top}`;
  const target = order[position];
  const ids = "abcdef";
  return { id: seed, family: "anordnung", level, prompt: `Wer ist ${label}?`,
    visual: { kind: "statements", items: rng.shuffle(chosen).map(clue => clue.text) },
    answer: { kind: "choice", options: names.map((name, index) => ({ id: ids[index], text: name })), correct: ids[target] },
    tools: ["reihenfolge-leiter"], hint: "Schreibe die Namen als Leiter untereinander, den mit dem höchsten Wert oben.",
    steps: ["Trage die Aussagen nacheinander in eine Leiter ein, oben steht der Höchste.", `Reihenfolge von oben: ${order.map(p => names[p]).join(" – ")}.`, `${names[target]} ist also ${label}.`],
    seconds: 35 + level * 10 };
}
