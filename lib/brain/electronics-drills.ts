import { buildCircuit, formatQuantity, type Circuit } from "./circuit.ts";
import type { Size } from "./circuit-editing.ts";
import { CIRCUIT_DRILLS, type CircuitDrill, type Electronics } from "./model.ts";
import { createRng, type Rng } from "./thinking-core.ts";

/** A calculation with its circuit. Wrong options come from the usual slips, not from chance. */
export type DrillTask = { id: CircuitDrill; prompt: string; options: string[]; answer: string; why: string; circuit?: Circuit; size?: Size; /** Resistance to read from its rings. */ rings?: number };
export const DRILL_INFO: Record<CircuitDrill, { title: string; formula: string }> = {
  strom: { title: "Strom berechnen", formula: "I = U / R" }, widerstand: { title: "Widerstand bestimmen", formula: "R = U / I" }, reihe: { title: "Reihenschaltung", formula: "R = R₁ + R₂" },
  parallel: { title: "Parallelschaltung", formula: "R = R₁ · R₂ / (R₁ + R₂)" }, farbcode: { title: "Farbringe lesen", formula: "Ziffer, Ziffer, Anzahl Nullen" }, vorwiderstand: { title: "Vorwiderstand", formula: "R = (U − U_LED) / I" },
  teiler: { title: "Spannungsteiler", formula: "U₂ = U · R₂ / (R₁ + R₂)" }, leistung: { title: "Leistung", formula: "P = U · I" }, zeitkonstante: { title: "Zeitkonstante", formula: "τ = R · C" }, knoten: { title: "Ströme am Knoten", formula: "I = I₁ + I₂" },
};
export const ROUND_LENGTH = 5;
export const RING_NAMES = ["Schwarz", "Braun", "Rot", "Orange", "Gelb", "Grün", "Blau", "Violett", "Grau", "Weiß"] as const;
/** First digit, second digit, number of zeros. */
export function ringsOf(ohms: number): [number, number, number] {
  const zeros = Math.floor(Math.log10(ohms) + 1e-9) - 1, digits = Math.round(ohms / 10 ** zeros);
  return [Math.floor(digits / 10), digits % 10, zeros];
}

const small: Size = { width: 14, height: 9 };
const one = (ohms: number, volts: number) => buildCircuit([["batterie", 2, 5, 1, { value: volts }], ["widerstand", 12, 5, 1, { value: ohms }]], [[2, 3, 12, 3], [2, 7, 12, 7]]);
const row = (a: number, b: number, volts: number) => buildCircuit([["batterie", 2, 5, 1, { value: volts }], ["widerstand", 7, 2, 0, { value: a }], ["widerstand", 12, 5, 1, { value: b }]], [[2, 3, 5, 2, "v"], [9, 2, 12, 3], [2, 7, 12, 7]]);
const side = (a: number, b: number, volts: number) => buildCircuit([["batterie", 2, 5, 1, { value: volts }], ["widerstand", 7, 5, 1, { value: a }], ["widerstand", 12, 5, 1, { value: b }]], [[2, 3, 12, 3], [2, 7, 12, 7]]);

function make(id: CircuitDrill, rng: Rng): Omit<DrillTask, "id" | "options"> & { wrong: string[] } {
  const ohm = (value: number) => formatQuantity(value, "Ω"), amp = (value: number) => formatQuantity(value, "A"), volt = (value: number) => formatQuantity(value, "V");
  switch (id) {
    case "strom": {
      const r = rng.pick([100, 150, 200, 300, 450, 600, 900]), i = rng.pick([0.01, 0.02, 0.03]), u = r * i;
      return { prompt: `An ${ohm(r)} liegen ${volt(u)}. Wie viel Strom fließt?`, answer: amp(i), wrong: [amp(i * 10), amp(i / 10), amp(i * 2)], why: `I = U / R = ${volt(u)} / ${ohm(r)} = ${amp(i)}.`, circuit: one(r, u), size: small };
    }
    case "widerstand": {
      const r = rng.pick([150, 300, 450, 600, 900]), i = rng.pick([0.01, 0.02]), u = r * i;
      return { prompt: `Bei ${volt(u)} sollen ${amp(i)} fließen. Welcher Widerstand passt?`, answer: ohm(r), wrong: [ohm(r * 10), ohm(r * 2), ohm(r / 10)], why: `R = U / I = ${volt(u)} / ${amp(i)} = ${ohm(r)}.` };
    }
    case "reihe": {
      const a = rng.pick([100, 220, 330, 470]), b = rng.pick([150, 680, 1000]), total = a + b;
      return { prompt: `${ohm(a)} und ${ohm(b)} liegen in Reihe. Wie groß ist der Gesamtwiderstand?`, answer: formatQuantity(total, "Ω", 4), wrong: [ohm(a * b / total), formatQuantity(b - a > 0 ? b - a : a - b, "Ω", 4), ohm(total / 2)], why: `In Reihe addieren sich Widerstände: ${a} + ${b} = ${total} Ω.`, circuit: row(a, b, 9), size: small };
    }
    case "parallel": {
      const [a, b, total] = rng.pick([[100, 100, 50], [200, 200, 100], [300, 600, 200], [1000, 1000, 500], [60, 30, 20], [150, 300, 100], [400, 1200, 300]] as const);
      return { prompt: `${ohm(a)} und ${ohm(b)} liegen parallel. Wie groß ist der Gesamtwiderstand?`, answer: ohm(total), wrong: [formatQuantity(a + b, "Ω"), ohm((a + b) / 2), ohm(total / 2)], why: `${a} · ${b} / (${a} + ${b}) = ${total} Ω. Zwei Wege lassen mehr durch, deshalb ist das Ergebnis kleiner als jeder einzelne.`, circuit: side(a, b, 9), size: small };
    }
    case "farbcode": {
      const value = rng.pick([100, 220, 330, 470, 680, 1000, 2200, 4700, 10_000, 47_000, 100_000]), [first, second, zeros] = ringsOf(value);
      return { prompt: "Welchen Wert hat dieser Widerstand?", answer: ohm(value), wrong: [ohm(value * 10), ohm(value / 10), ohm(value * 100)], rings: value, why: `${RING_NAMES[first]} ${first}, ${RING_NAMES[second]} ${second}, dann ${RING_NAMES[zeros]} für ${zeros} ${zeros === 1 ? "Null" : "Nullen"}: ${ohm(value)}. Der goldene Ring steht für 5 % Toleranz.` };
    }
    case "vorwiderstand": {
      const [u, led, name] = rng.pick([[5, 2, "rote"], [9, 3, "blaue"], [12, 2, "rote"], [5, 3, "weiße"], [9, 2, "rote"]] as const), i = rng.pick([0.01, 0.02]), r = (u - led) / i;
      return { prompt: `Eine ${name} LED mit ${led} V soll an ${u} V mit ${amp(i)} leuchten. Welcher Vorwiderstand?`, answer: ohm(r), wrong: [ohm(u / i), ohm(led / i), ohm(r * 10), ohm(r / 2)], why: `Am Widerstand bleiben ${u} − ${led} = ${u - led} V. ${u - led} V / ${amp(i)} = ${ohm(r)}.` };
    }
    case "teiler": {
      const [a, b, u, out] = rng.pick([[1000, 1000, 9, 4.5], [2000, 1000, 9, 3], [3000, 1000, 12, 3], [1000, 2000, 9, 6], [1000, 3000, 12, 9], [4000, 1000, 5, 1]] as const);
      return { prompt: `Oben ${ohm(a)}, unten ${ohm(b)}, dazu ${volt(u)}. Welche Spannung liegt am unteren Widerstand?`, answer: volt(out), wrong: [u - out, u * b / a, u, out / 2, out / 4].map(volt), why: `Der untere hat ${ohm(b)} von insgesamt ${ohm(a + b)}. ${volt(u)} · ${b / 1000} / ${(a + b) / 1000} = ${volt(out)}.`, circuit: row(a, b, u), size: small };
    }
    case "leistung": {
      const u = rng.pick([3, 5, 9, 12]), i = rng.pick([0.1, 0.2, 0.5, 2]), p = u * i;
      return { prompt: `Ein Gerät braucht ${amp(i)} bei ${volt(u)}. Welche Leistung nimmt es auf?`, answer: formatQuantity(p, "W"), wrong: [formatQuantity(u / i, "W"), formatQuantity(p * 10, "W"), formatQuantity(p / 10, "W")], why: `P = U · I = ${volt(u)} · ${amp(i)} = ${formatQuantity(p, "W")}.` };
    }
    case "zeitkonstante": {
      const [r, c] = rng.pick([[1000, 1e-3], [10_000, 1e-4], [100_000, 1e-6], [1000, 1e-4], [47_000, 1e-5], [2200, 1e-3]] as const), t = r * c, sec = (value: number) => formatQuantity(value, "s");
      return { prompt: `${ohm(r)} laden einen Kondensator mit ${formatQuantity(c, "F")}. Wann ist er zu 63 % voll?`, answer: `nach ${sec(t)}`, wrong: [`nach ${sec(t * 10)}`, `nach ${sec(t / 10)}`, `nach ${sec(t * 5)}`], why: `τ = R · C = ${sec(t)}. Ganz voll ist er nach etwa fünfmal so langer Zeit.` };
    }
    case "knoten": {
      const a = rng.pick([10, 15, 20, 30]), b = rng.pick([5, 25, 40]), total = a + b;
      return { prompt: `In einen Knoten fließen ${total} mA. Ein Zweig führt ${a} mA ab. Wie viel fließt im anderen?`, answer: `${b} mA`, wrong: [`${total + a} mA`, `${total} mA`, `${total / 2} mA`.replace(".", ","), `${b * 2} mA`], why: `Was hineinfließt, muss heraus: ${total} − ${a} = ${b} mA. Das ist die Knotenregel von Kirchhoff.` };
    }
  }
}
export function drillTask(id: CircuitDrill, seed: string): DrillTask {
  const rng = createRng(seed + id), { wrong, ...task } = make(id, rng), others = [...new Set(wrong)].filter(option => option !== task.answer).slice(0, 3);
  return { id, ...task, options: rng.shuffle([task.answer, ...others]) };
}
/** Weak and long unseen calculations first. */
export function drillRound(lab: Electronics, seed: string): DrillTask[] {
  const known = new Map(lab.drills.map(item => [item.id, item]));
  return [...CIRCUIT_DRILLS].sort((a, b) => (known.get(a)?.strength ?? 0) - (known.get(b)?.strength ?? 0) || (known.get(a)?.at ?? "").localeCompare(known.get(b)?.at ?? "")).slice(0, ROUND_LENGTH).map(id => drillTask(id, seed));
}
