import type { Method } from "./model.ts";
import { createRng, fmt, numericChoices, type ThinkingTask } from "./thinking-core.ts";

export const METHOD_NAMES: Record<Method, string> = {
  ausgleich: "Runden und ausgleichen", halbieren: "Halbieren und verdoppeln", viertel: "Mal 25 als Viertel",
  prozent: "Prozentangaben tauschen", mitte: "Abstand zur Mitte", quadrat: "Quadrate mit Endziffer 5",
};

export function methodTask(id: string, level: number, method: Method, index: number, roundId: string): ThinkingTask {
  const rng = createRng(id);
  // A different base in each of the six exercises, even in a single-method round.
  const base = createRng(roundId + method).shuffle([3, 4, 5, 6, 7, 8, 9])[index % 7];
  const make = (prompt: string, value: number, tool: string, hint: string, steps: string[], misses: number[]): ThinkingTask => ({
    id, family: "kopfrechnen", level, prompt,
    answer: { kind: "choice", ...numericChoices(rng, value, [...misses, ...[1, 10, 20].flatMap(d => [value - d, value + d])].filter(x => x > 0), fmt, 4) },
    tools: [tool], hint, steps, seconds: 25 + level * 4,
  });
  switch (method) {
    case "ausgleich": {
      const m = base * (level > 5 ? 100 : 10), d = rng.int(1, level > 3 ? 4 : 2), k = rng.int(4, 9);
      return make(`${m - d} × ${k}`, (m - d) * k, "runden-ausgleichen", `Runde auf ${m} auf. Wie viel hast du damit zu viel gerechnet?`,
        [`${m} × ${k} = ${m * k}`, `In jedem der ${k} Pakete stecken jetzt ${d} zu viel.`, `${m * k} − ${d * k} = ${(m - d) * k}`],
        [m * k - d, m * k + d * k, m * k]);
    }
    case "halbieren": {
      const a = base * 2, b = 10 * rng.int(1, level > 4 ? 8 : 4) + 5;
      return make(`${a} × ${b}`, a * b, "halbieren", "Halbiere den geraden Faktor und verdopple gleichzeitig den anderen.",
        [`${a} ÷ 2 = ${base} und ${b} × 2 = ${b * 2}.`, `Das Produkt bleibt gleich. Rechne ${base} × ${b * 2} = ${a * b}.`],
        [a * b / 2, a * b + 2 * b, a * b - 2 * b]);
    }
    case "viertel": {
      const n = (base + (level > 4 ? 10 : 0)) * 4;
      return make(`${n} × 25`, n * 25, "zerlegen", "25 ist ein Viertel von 100. Teile zuerst durch vier.",
        [`${n} ÷ 4 = ${n / 4}`, `Multipliziere das Viertel mit 100. Das ergibt ${n / 4} × 100 = ${fmt(n * 25)}.`],
        [n * 25 - 100, n * 25 + 100, n * 25 + 50]);
    }
    case "prozent": {
      const b = rng.pick([20, 25, 50]), divisor = 100 / b, p = divisor * (base + (level > 5 ? 10 : 0));
      return make(`${p} % von ${b}`, p / divisor, "prozent-tauschen", "Tausche Prozentzahl und Grundwert. Welcher einfache Bruch steckt dahinter?",
        [`${p} % von ${b} ist genauso viel wie ${b} % von ${p}. In beiden Fällen rechnest du ${p} × ${b} ÷ 100.`,
          `${b} % entspricht 1/${divisor}. Rechne ${p} ÷ ${divisor} = ${p / divisor}.`],
        [p / divisor + 2, p / divisor - 2, p / divisor + 1]);
    }
    case "mitte": {
      const m = base * 10, d = rng.int(1, level > 4 ? 8 : 4);
      return make(`${m - d} × ${m + d}`, m * m - d * d, "binomisch", "Beide Zahlen sind gleich weit von einer runden Zahl entfernt. Quadriere Mitte und Abstand.",
        [`Die Mitte ist ${m}, der Abstand ist ${d}.`, `Beim Ausmultiplizieren heben sich die gemischten Terme auf. Übrig bleibt ${m}² − ${d}².`, `${fmt(m * m)} − ${d * d} = ${fmt(m * m - d * d)}`],
        [m * m + d * d, m * m, m * m - 2 * d]);
    }
    case "quadrat": {
      const a = base + (level > 6 ? 10 : 0), n = a * 10 + 5;
      return make(`${n}²`, n * n, "fuenferquadrat", "Lass die letzte 5 weg. Multipliziere die übrige Zahl mit ihrem Nachfolger und hänge 25 an.",
        [`Vor der letzten 5 steht ${a}. Rechne ${a} × ${a + 1} = ${a * (a + 1)}.`, `Hänge 25 an. So erhältst du ${fmt(n * n)}.`],
        [a * a * 100 + 25, n * n - 100, n * n + 100]);
    }
  }
}
