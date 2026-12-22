import { createRng, fmt, numericChoices, pickByLevel, type Rng, type ThinkingTask } from "./thinking-core.ts";

type Made = { prompt: string; value: number; decimals?: number; unit?: string; steps: string[]; tools: string[]; hint: string };
const round = (value: number, decimals = 0) => Math.round(value * 10 ** decimals) / 10 ** decimals;
const euro = (value: number) => new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value) + " €";

const MENTAL: { min: number; make: (rng: Rng) => Made }[] = [
  { min: 1, make: rng => {
    const a = rng.int(24, 89), b = rng.int(12, 69);
    if (rng.chance(0.5)) {
      const tens = Math.floor(b / 10) * 10;
      return { prompt: `${a} + ${b}`, value: a + b, tools: ["zerlegen"], hint: "Erst die Zehner, dann die Einer.", steps: [`${a} + ${tens} = ${a + tens}`, `${a + tens} + ${b - tens} = ${a + b}`] };
    }
    const [x, y] = a > b ? [a, b] : [b, a];
    const tens = Math.floor(y / 10) * 10;
    return { prompt: `${x} − ${y}`, value: x - y, tools: ["zerlegen"], hint: "Erst die Zehner abziehen, dann die Einer.", steps: [`${x} − ${tens} = ${x - tens}`, `${x - tens} − ${y - tens} = ${x - y}`] };
  } },
  { min: 2, make: rng => {
    const a = rng.int(3, 9), b = rng.int(13, 49), tens = Math.floor(b / 10) * 10;
    return { prompt: `${a} × ${b}`, value: a * b, tools: ["zerlegen"], hint: `Zerlege ${b} in ${tens} und ${b - tens}.`, steps: [`${a} × ${tens} = ${a * tens}`, `${a} × ${b - tens} = ${a * (b - tens)}`, `${a * tens} + ${a * (b - tens)} = ${a * b}`] };
  } },
  { min: 3, make: rng => {
    const a = rng.int(320, 960), up = rng.int(1, 4) * 100, b = up - rng.int(11, 29);
    return { prompt: `${a} − ${b}`, value: a - b, tools: ["runden-ausgleichen"], hint: `Ziehe erst ${up} ab und gleiche dann aus.`, steps: [`${a} − ${up} = ${a - up}`, `Du hast ${up - b} zu viel abgezogen: ${a - up} + ${up - b} = ${a - b}`] };
  } },
  { min: 4, make: rng => {
    const near = rng.int(2, 9) * 10, off = rng.pick([-2, -1, 1, 2]), b = near + off, a = rng.int(4, 9);
    return { prompt: `${b} × ${a}`, value: a * b, tools: ["runden-ausgleichen"], hint: `Rechne mit ${near} und gleiche dann aus.`, steps: [`${near} × ${a} = ${near * a}`, `${off > 0 ? "Dazu" : "Weg"}: ${Math.abs(off)} × ${a} = ${Math.abs(off) * a}`, `${near * a} ${off > 0 ? "+" : "−"} ${Math.abs(off) * a} = ${a * b}`] };
  } },
  { min: 5, make: rng => {
    const d = rng.int(6, 15), q = rng.int(12, 45), n = d * q, tens = Math.floor(q / 10) * 10;
    return { prompt: `${n} ÷ ${d}`, value: q, tools: ["zerlegen"], hint: `Wie oft passt ${d} in ${d * tens}? Was bleibt übrig?`, steps: [`${d} × ${tens} = ${d * tens}`, `Rest: ${n} − ${d * tens} = ${n - d * tens} = ${d} × ${q - tens}`, `Zusammen: ${tens} + ${q - tens} = ${q}`] };
  } },
  { min: 6, make: rng => {
    const kind = rng.chance(0.5);
    if (kind) {
      const a = rng.int(2, 9), b = rng.int(3, 9) * 5;
      return { prompt: `0,${a} × ${b}`, value: a * b / 10, decimals: 1, tools: ["zerlegen"], hint: "Rechne ohne Komma und teile am Ende durch 10.", steps: [`${a} × ${b} = ${a * b}`, `÷ 10 = ${fmt(a * b / 10)}`] };
    }
    const b = rng.int(2, 9) * 4;
    return { prompt: `2,5 × ${b}`, value: 2.5 * b, decimals: 1, tools: ["zerlegen"], hint: "2,5 ist ein Viertel von 10.", steps: [`2,5 × ${b} = ${b} ÷ 4 × 10`, `${b / 4} × 10 = ${fmt(2.5 * b)}`] };
  } },
  { min: 7, make: rng => {
    const m = rng.int(2, 9) * 10, d = rng.int(1, 4);
    return { prompt: `${m - d} × ${m + d}`, value: m * m - d * d, tools: ["binomisch"], hint: `Beide Zahlen liegen ${d} von ${m} entfernt.`, steps: [`(${m} − ${d}) × (${m} + ${d}) = ${m}² − ${d}²`, `${m * m} − ${d * d} = ${m * m - d * d}`] };
  } },
  { min: 8, make: rng => {
    const m = rng.int(2, 6) * 10, d = rng.pick([1, 2, 3, 4, 5, -1, -2, -3]), n = m + d;
    return { prompt: `${n}²`, value: n * n, tools: ["binomisch", "zerlegen"], hint: `Schreibe ${n} als ${m} ${d > 0 ? "+" : "−"} ${Math.abs(d)}.`, steps: [`${n}² = ${m}² ${d > 0 ? "+" : "−"} 2 × ${m} × ${Math.abs(d)} + ${Math.abs(d)}²`, `${m * m} ${d > 0 ? "+" : "−"} ${2 * m * Math.abs(d)} + ${d * d} = ${n * n}`] };
  } },
  { min: 9, make: rng => {
    const a = rng.pick([12, 16, 24, 28, 32, 36]), b = 25, c = rng.int(3, 9), e = rng.int(15, Math.min(45, Math.floor(a * b / c) - 1));
    return { prompt: `${a} × ${b} − ${c} × ${e}`, value: a * b - c * e, tools: ["zerlegen"], hint: `${a} × 25 ist ${a} ÷ 4 × 100.`, steps: [`${a} × 25 = ${a / 4} × 100 = ${a * b}`, `${c} × ${e} = ${c * e}`, `${a * b} − ${c * e} = ${a * b - c * e}`] };
  } },
  { min: 10, make: rng => {
    const den = rng.pick([4, 5, 8]), num = rng.pick(den === 4 ? [3] : den === 5 ? [2, 3, 4] : [3, 5, 7]), base = den * rng.int(30, 120);
    return { prompt: `${num}/${den} von ${base}`, value: base / den * num, tools: ["zerlegen"], hint: `Erst ein ${den === 4 ? "Viertel" : den === 5 ? "Fünftel" : "Achtel"}, dann mal ${num}.`, steps: [`${base} ÷ ${den} = ${base / den}`, `${base / den} × ${num} = ${base / den * num}`] };
  } },
];

export function mentalTask(seed: string, level: number): ThinkingTask {
  const rng = createRng(seed);
  const made = pickByLevel(rng, MENTAL, level).make(rng);
  return { id: seed, family: "kopfrechnen", level, prompt: `Rechne im Kopf: ${made.prompt}`,
    answer: { kind: "number", value: made.value, decimals: made.decimals ?? 0 }, tools: made.tools, hint: made.hint, steps: made.steps, seconds: 25 + level * 7 };
}

const PERCENT: { min: number; make: (rng: Rng) => Made }[] = [
  { min: 1, make: rng => {
    const [p, div] = rng.pick([[10, 10], [50, 2], [25, 4], [20, 5]] as const), base = div * rng.int(6, 40);
    return { prompt: `Wie viel sind ${p} % von ${base}?`, value: base / div, tools: ["prozent-als-faktor"], hint: `${p} % ist ${div === 10 ? "ein Zehntel" : div === 2 ? "die Hälfte" : div === 4 ? "ein Viertel" : "ein Fünftel"}.`, steps: [`${p} % = 1/${div}`, `${base} ÷ ${div} = ${base / div}`] };
  } },
  { min: 2, make: rng => {
    const p = rng.pick([5, 15, 30, 35, 40, 60, 75]), base = rng.int(3, 30) * 20, ten = base / 10;
    const parts = p === 5 ? `5 % = die Hälfte von 10 % = ${ten / 2}` : p === 75 ? `75 % = 50 % + 25 % = ${base / 2} + ${base / 4}` : p % 10 === 5 ? `${p} % = ${(p - 5) / 10} × 10 % + 5 % = ${(p - 5) / 10 * ten} + ${ten / 2}` : `${p} % = ${p / 10} × 10 % = ${p / 10} × ${ten}`;
    return { prompt: `Wie viel sind ${p} % von ${base}?`, value: base * p / 100, tools: ["zerlegen", "prozent-als-faktor"], hint: "Beginne mit 10 % und baue daraus den Rest.", steps: [`10 % von ${base} = ${ten}`, parts, `= ${fmt(base * p / 100)}`] };
  } },
  { min: 3, make: rng => {
    const unit = rng.int(3, 18) * 0.25, n1 = rng.int(2, 6), n2 = rng.int(7, 15), item = rng.pick(["Hefte", "Brötchen", "Kugelschreiber", "Äpfel"]);
    return { prompt: `${n1} ${item} kosten ${euro(n1 * unit)}. Wie viel kosten ${n2} ${item}?`, value: round(n2 * unit, 2), decimals: 2, unit: "€", tools: ["dreisatz"], hint: "Rechne zuerst den Preis für ein Stück aus.", steps: [`1 Stück: ${euro(n1 * unit)} ÷ ${n1} = ${euro(unit)}`, `${n2} Stück: ${n2} × ${euro(unit)} = ${euro(n2 * unit)}`] };
  } },
  { min: 4, make: rng => {
    const a = rng.pick([40, 50, 80, 120, 200, 250]), p = rng.pick([10, 20, 25, 30, 40, 50, -10, -20, -25]), b = a * (100 + p) / 100;
    return { prompt: `Ein Preis ändert sich von ${a} € auf ${fmt(b)} €. Um wie viel Prozent ${p > 0 ? "steigt" : "sinkt"} er?`, value: Math.abs(p), tools: ["wachstum-in-prozent"], hint: "Teile die Veränderung durch den alten Wert.", steps: [`Veränderung: ${fmt(Math.abs(b - a))} €`, `${fmt(Math.abs(b - a))} ÷ ${a} = ${fmt(Math.abs(p) / 100)} = ${Math.abs(p)} %`] };
  } },
  { min: 5, make: rng => {
    const work = rng.pick([24, 36, 48, 60, 72]), divisors = [2, 3, 4, 6, 8, 9, 12].filter(d => work % d === 0 && work / d <= 30);
    const [w1, w2] = rng.shuffle(divisors).slice(0, 2);
    return { prompt: `${w1} Personen brauchen für eine Arbeit ${work / w1} Tage. Wie viele Tage brauchen ${w2} Personen bei gleichem Tempo?`, value: work / w2, tools: ["umgekehrt-proportional"], hint: "Mehr Leute, weniger Tage. Was bleibt gleich?", steps: [`Arbeit: ${w1} × ${work / w1} = ${work} Personentage`, `${work} ÷ ${w2} = ${work / w2} Tage`] };
  } },
  { min: 6, make: rng => {
    const p = rng.pick([10, 20, 25, 50]), q = rng.pick([10, 20, 25]), total = round(((1 + p / 100) * (1 - q / 100) - 1) * 100, 1);
    return { prompt: `Ein Preis steigt um ${p} % und sinkt danach um ${q} %. Um wie viel Prozent hat er sich insgesamt verändert? (Bei einem Rückgang mit Minus)`, value: total, decimals: 1, tools: ["prozent-als-faktor"], hint: "Schreibe jede Änderung als Faktor und multipliziere.", steps: [`+${p} % = × ${fmt(1 + p / 100)}, −${q} % = × ${fmt(1 - q / 100)}`, `${fmt(1 + p / 100)} × ${fmt(1 - q / 100)} = ${fmt(round((1 + p / 100) * (1 - q / 100), 4))}`, `Das sind ${total > 0 ? "+" : ""}${fmt(total)} %`] };
  } },
  { min: 7, make: rng => {
    const p = rng.pick([20, 25, 30, 40, 60, 75]), total = rng.int(4, 30) * 20, part = total * p / 100;
    return { prompt: `${p} % einer Menge sind ${fmt(part)}. Wie groß ist die ganze Menge?`, value: total, tools: ["grundwert"], hint: "Rechne erst auf 1 % oder 10 % herunter.", steps: [`1 % = ${fmt(part)} ÷ ${p} = ${fmt(part / p)}`, `100 % = ${fmt(part / p)} × 100 = ${total}`] };
  } },
  { min: 8, make: rng => {
    const n1 = rng.int(2, 6) * 5, n2 = rng.int(1, 4) * 5, a1 = rng.int(60, 90), a2 = rng.int(40, 75), avg = round((n1 * a1 + n2 * a2) / (n1 + n2), 1);
    return { prompt: `Gruppe A (${n1} Personen) erreicht im Schnitt ${a1} Punkte, Gruppe B (${n2} Personen) ${a2} Punkte. Wie hoch ist der Schnitt aller ${n1 + n2} Personen?`, value: avg, decimals: 1, tools: ["gewichteter-schnitt"], hint: "Rechne die Punktsummen beider Gruppen aus.", steps: [`Summe A: ${n1} × ${a1} = ${n1 * a1}, Summe B: ${n2} × ${a2} = ${n2 * a2}`, `(${n1 * a1} + ${n2 * a2}) ÷ ${n1 + n2} = ${fmt(avg)}`] };
  } },
  { min: 9, make: rng => {
    const [v1, v2] = rng.shuffle(rng.pick([[60, 40], [30, 60], [20, 30], [80, 120], [45, 90], [60, 90]] as const));
    const avg = 2 * v1 * v2 / (v1 + v2);
    return { prompt: `Hin fährt ein Auto mit ${v1} km/h, auf derselben Strecke zurück mit ${v2} km/h. Wie hoch ist die Durchschnittsgeschwindigkeit?`, value: avg, unit: "km/h", tools: ["gewichteter-schnitt"], hint: "Nimm eine Beispielstrecke an und rechne die Zeiten aus.", steps: [`Beispiel: Strecke ${v1 * v2 / 10} km`, `Zeit hin ${v2 / 10} h, zurück ${v1 / 10} h, zusammen ${(v1 + v2) / 10} h`, `${2 * v1 * v2 / 10} km ÷ ${fmt((v1 + v2) / 10)} h = ${fmt(avg)} km/h, nicht ${fmt((v1 + v2) / 2)}`] };
  } },
  { min: 10, make: rng => {
    const p = rng.pick([10, 20, 5]), n = rng.pick([2, 3]), total = round(((1 + p / 100) ** n - 1) * 100, 1);
    return { prompt: `Ein Wert wächst ${n} Jahre lang um jeweils ${p} %. Um wie viel Prozent ist er insgesamt gewachsen?`, value: total, decimals: 1, tools: ["prozent-als-faktor"], hint: "Wachstum auf Wachstum: Faktoren multiplizieren.", steps: [`Faktor pro Jahr: ${fmt(1 + p / 100)}`, `${fmt(1 + p / 100)}${n === 2 ? "²" : "³"} = ${fmt(round((1 + p / 100) ** n, 4))}`, `Das sind ${fmt(total)} %, nicht ${n * p} %`] };
  } },
];

export function percentTask(seed: string, level: number): ThinkingTask {
  const rng = createRng(seed);
  const made = pickByLevel(rng, PERCENT, level).make(rng);
  return { id: seed, family: "prozent", level, prompt: made.prompt,
    answer: { kind: "number", value: made.value, decimals: made.decimals ?? 0, unit: made.unit }, tools: made.tools, hint: made.hint, steps: made.steps, seconds: 45 + level * 8 };
}

const REGIONS = ["Nord", "Süd", "Ost", "West"];
const YEARS = ["2023", "2024", "2025"];

export function tableTask(seed: string, level: number): ThinkingTask {
  const rng = createRng(seed);
  const data = REGIONS.map(() => { const start = rng.int(8, 40) * 10; const g1 = 1 + rng.int(-10, 30) / 100, g2 = 1 + rng.int(-10, 30) / 100; return [start, Math.round(start * g1 / 5) * 5, Math.round(start * g1 * g2 / 5) * 5]; });
  // Built when the task is returned, because some questions adjust a value to avoid ties.
  const visual = () => ({ kind: "table" as const, caption: "Umsatz je Region in Tausend €", head: ["Region", ...YEARS], rows: REGIONS.map((region, row) => [region, ...data[row].map(fmt)]) });
  const r = rng.int(0, 3), s = (r + rng.int(1, 3)) % 4;
  const kind = pickByLevel(rng, [{ min: 1, k: "max" }, { min: 2, k: "diff" }, { min: 3, k: "sum" }, { min: 4, k: "share" }, { min: 5, k: "growth" }, { min: 6, k: "best" }, { min: 7, k: "ratio" }, { min: 8, k: "avg" }, { min: 9, k: "project" }, { min: 10, k: "contribution" }], level).k;
  const pct = (value: number) => fmt(value) + " %";
  const base = () => ({ id: seed, family: "tabellen" as const, level, visual: visual(), seconds: 50 + level * 8 });
  const choice = (prompt: string, correct: number, wrong: number[], format: (value: number) => string, steps: string[], tools: string[], hint: string): ThinkingTask => ({
    ...base(), prompt, answer: { kind: "choice", ...numericChoices(rng, correct, wrong.filter(value => value >= 0 || correct < 0), format) }, steps, tools, hint });
  const named = (prompt: string, winner: number, steps: string[], tools: string[], hint: string): ThinkingTask => ({
    ...base(), prompt, answer: { kind: "choice", options: REGIONS.map((region, index) => ({ id: "abcd"[index], text: region })), correct: "abcd"[winner] }, steps, tools, hint });
  const tsd = (value: number) => fmt(value) + " Tsd. €";
  if (kind === "max") {
    const year = rng.int(0, 2), values = data.map(row => row[year]), winner = values.indexOf(Math.max(...values));
    if (values.filter(value => value === values[winner]).length > 1) data[winner][year] += 5;
    return named(`Welche Region hatte ${YEARS[year]} den höchsten Umsatz?`, winner, [`Spalte ${YEARS[year]}: ${REGIONS.map((region, i) => `${region} ${fmt(data[i][year])}`).join(", ")}`, `Am höchsten: ${REGIONS[winner]}`], ["ueberschlag"], `Lies nur die Spalte ${YEARS[year]}.`);
  }
  if (kind === "diff") {
    if (data[r][2] === data[s][2]) data[r][2] += 10;
    const d = data[r][2] - data[s][2];
    return choice(`Um wie viel unterschied sich 2025 der Umsatz von ${REGIONS[r]} und ${REGIONS[s]}?`, Math.abs(d), [data[r][2] + data[s][2], Math.abs(data[r][1] - data[s][1]), Math.abs(d) + 10, Math.abs(d) - 10], tsd,
      [`${REGIONS[r]}: ${fmt(data[r][2])}, ${REGIONS[s]}: ${fmt(data[s][2])}`, `Unterschied: ${fmt(Math.abs(d))} Tsd. €`], ["ueberschlag"], "Suche beide Werte in der Spalte 2025.");
  }
  if (kind === "sum") {
    const year = rng.int(0, 2), sum = data.reduce((total, row) => total + row[year], 0);
    return choice(`Wie hoch war ${YEARS[year]} der Umsatz aller Regionen zusammen?`, sum, [sum + 50, sum - 50, sum + 100, data.reduce((total, row) => total + row[(year + 1) % 3], 0)], tsd,
      [`${data.map(row => fmt(row[year])).join(" + ")} = ${fmt(sum)}`], ["zerlegen"], "Addiere zuerst die runden Hunderter.");
  }
  if (kind === "share") {
    const year = rng.int(0, 2), sum = data.reduce((total, row) => total + row[year], 0), share = round(data[r][year] / sum * 100);
    return choice(`Welchen Anteil am Gesamtumsatz ${YEARS[year]} hatte ${REGIONS[r]}? (gerundet)`, share, [share + 5, share - 5, round(data[r][year] / (sum - data[r][year]) * 100), share + 10], pct,
      [`Gesamt ${YEARS[year]}: ${fmt(sum)}`, `${fmt(data[r][year])} ÷ ${fmt(sum)} ≈ ${pct(share)}`], ["ueberschlag", "wachstum-in-prozent"], "Anteil = Teil ÷ Ganzes.");
  }
  if (kind === "growth" || kind === "project") {
    const g = (data[r][2] - data[r][1]) / data[r][1];
    if (kind === "growth") {
      const value = round(g * 100);
      return choice(`Um wie viel Prozent veränderte sich der Umsatz von ${REGIONS[r]} von 2024 auf 2025? (gerundet)`, value, [round((data[r][2] - data[r][1]) / data[r][2] * 100), data[r][2] - data[r][1], value + 4, value - 4], value => (value > 0 ? "+" : "") + pct(value),
        [`Veränderung: ${fmt(data[r][2])} − ${fmt(data[r][1])} = ${fmt(data[r][2] - data[r][1])}`, `Bezogen auf den alten Wert: ${fmt(data[r][2] - data[r][1])} ÷ ${fmt(data[r][1])} ≈ ${pct(value)}`], ["wachstum-in-prozent"], "Die Basis ist immer der alte Wert.");
    }
    const next = round(data[r][2] * (1 + g));
    return choice(`Angenommen, ${REGIONS[r]} wächst 2026 um denselben Prozentsatz wie von 2024 auf 2025. Welcher Umsatz ergibt sich etwa?`, next, [data[r][2] + (data[r][2] - data[r][1]), round(next * 1.06), round(next * 0.94), data[r][2]], tsd,
      [`Faktor 2024→2025: ${fmt(data[r][2])} ÷ ${fmt(data[r][1])} ≈ ${fmt(round(1 + g, 3))}`, `${fmt(data[r][2])} × ${fmt(round(1 + g, 3))} ≈ ${fmt(next)}`], ["prozent-als-faktor"], "Prozentuales Wachstum heißt: gleicher Faktor, nicht gleicher Betrag.");
  }
  if (kind === "best") {
    const growth = data.map(row => (row[2] - row[0]) / row[0]);
    const winner = growth.indexOf(Math.max(...growth));
    const sorted = [...growth].sort((a, b) => b - a);
    if (sorted[0] - sorted[1] < 0.03) data[winner][2] += Math.round(data[winner][0] * 0.05 / 5) * 5 + 5;
    const fixed = data.map(row => (row[2] - row[0]) / row[0]);
    const best = fixed.indexOf(Math.max(...fixed));
    return named("Welche Region ist von 2023 bis 2025 prozentual am stärksten gewachsen?", best, REGIONS.map((region, i) => `${region}: ${fmt(data[i][0])} → ${fmt(data[i][2])} = ${fixed[i] >= 0 ? "+" : ""}${pct(round(fixed[i] * 100))}`), ["wachstum-in-prozent", "ueberschlag"], "Nicht der größte Betrag zählt, sondern das Verhältnis zum Startwert.");
  }
  if (kind === "ratio") {
    const [big, small] = data[r][2] >= data[s][2] ? [r, s] : [s, r], ratio = round(data[big][2] / data[small][2], 1);
    return choice(`Wie viel Mal so groß wie der Umsatz von ${REGIONS[small]} war 2025 der von ${REGIONS[big]}?`, ratio, [round(ratio + 0.3, 1), round(ratio - 0.2, 1), round(data[small][2] / data[big][2], 1), round(ratio + 0.6, 1)], value => value.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "-fach",
      [`${fmt(data[big][2])} ÷ ${fmt(data[small][2])} ≈ ${fmt(ratio)}`], ["ueberschlag"], "Teile den größeren Wert durch den kleineren.");
  }
  if (kind === "avg") {
    const avg = round((data[r][0] + data[r][1] + data[r][2]) / 3, 1);
    return choice(`Wie hoch war der durchschnittliche Jahresumsatz von ${REGIONS[r]} in den drei Jahren?`, avg, [round(avg + 10, 1), round(avg - 10, 1), round((data[r][0] + data[r][2]) / 2, 1), data[r][1]], tsd,
      [`(${data[r].map(fmt).join(" + ")}) ÷ 3 = ${fmt(avg)}`], ["zerlegen"], "Summe der drei Jahre durch 3.");
  }
  const gains = data.map(row => row[2] - row[0]), total = gains.reduce((sum, value) => sum + value, 0);
  if (total <= 0 || gains[r] < 0) return tableTask(seed + "+", level);
  const share = round(gains[r] / total * 100);
  return choice(`Welchen Anteil am gesamten Zuwachs von 2023 bis 2025 hatte ${REGIONS[r]}? (gerundet)`, share, [share + 6, share - 6, round(data[r][2] / data.reduce((sum, row) => sum + row[2], 0) * 100), share + 12], pct,
    [`Zuwächse: ${REGIONS.map((region, i) => `${region} ${gains[i] >= 0 ? "+" : ""}${fmt(gains[i])}`).join(", ")}`, `Gesamt: ${fmt(total)}`, `${fmt(gains[r])} ÷ ${fmt(total)} ≈ ${pct(share)}`], ["wachstum-in-prozent"], "Rechne zuerst für jede Region den Zuwachs aus.");
}
