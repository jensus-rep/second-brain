import type { Circuit, Part, PartKind } from "./circuit.ts";
import { Simulation } from "./circuit-simulation.ts";

// How a mission looks at a circuit: it tries it out, with other switch positions or after some time.

export type Lab = {
  circuit: Circuit;
  /** The circuit on the board as it runs right now, with everything that happened to it. */ live: Simulation;
  of: (...kinds: PartKind[]) => Part[];
  /** A fresh copy of the circuit with changed parts, after some seconds. */ trial: (change?: (part: Part) => Partial<Part> | null, seconds?: number) => Simulation;
};
export type Goal = {
  text: string; test: (lab: Lab) => boolean;
  /** Looks at the running circuit, so it is asked again and again. */ live?: boolean;
  /** Stays reached, for what has only to be seen once. */ once?: boolean;
};
/** Wanted light for every position of the switches; the first switch changes slowest. */
export type Truth = { switches: string[]; lamp: string; want: boolean[][] };

export function labFor(circuit: Circuit, live: Simulation): Lab {
  return {
    circuit, live,
    of: (...kinds) => circuit.parts.filter(part => kinds.includes(part.kind)),
    trial(change = () => null, seconds = 0.4) { return new Simulation({ ...circuit, parts: circuit.parts.map(part => ({ ...part, ...change(part) })) }).run(seconds); },
  };
}
export const volts = (sim: Simulation, id: string) => sim.reading(id)?.voltage ?? 0;
export const amps = (sim: Simulation, id: string) => sim.reading(id)?.current ?? 0;
export const glow = (sim: Simulation, id: string) => sim.reading(id)?.state.glow ?? 0;
export const lit = (sim: Simulation, id: string, from = 0.05) => glow(sim, id) >= from && !sim.isBroken(id);
/** All switches and push buttons in one position. */
export const switches = (on: boolean) => (part: Part) => part.kind === "schalter" || part.kind === "taster" ? { on } : null;
export const within = (value: number, low: number, high: number) => value >= low && value <= high;

/** The light for every combination, from all switches off to all on. */
export function truthOf(circuit: Circuit, { switches: ids, lamp }: Pick<Truth, "switches" | "lamp">): boolean[] {
  return Array.from({ length: 2 ** ids.length }, (_, row) => {
    const parts = circuit.parts.map(part => { const k = ids.indexOf(part.id); return k < 0 ? part : { ...part, on: !!(row >> (ids.length - 1 - k) & 1) }; });
    return lit(new Simulation({ ...circuit, parts }).run(0.3), lamp, 0.3);
  });
}
export const truthMet = (circuit: Circuit, truth: Truth) => { const rows = truthOf(circuit, truth); return truth.want.some(want => want.every((value, i) => value === rows[i])); };

/** Readings over some time, taken in even steps after a run-up. */
export function record<T>(sim: Simulation, seconds: number, read: (sim: Simulation) => T, step = 0.02): T[] {
  const values: T[] = [];
  for (let t = 0; t < seconds; t += step) { sim.step(step); values.push(read(sim)); }
  return values;
}
