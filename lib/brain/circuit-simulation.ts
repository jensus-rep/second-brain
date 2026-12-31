import { LED_INFO, ledColor, netsOf, partLevel, partValue, type Circuit, type Nets, type Part } from "./circuit.ts";

/**
 * Computes voltages and currents by nodal analysis: every part is written as conductances and
 * current sources between the nets, diodes and transistors by Newton steps, capacitors and coils
 * by small steps in time (backward Euler). Wires themselves have no resistance here; how a current
 * spreads over them is worked out afterwards, for the drawing.
 */

/** What a part remembers between two steps, also when the circuit around it is changed. */
export type PartState = {
  charge: number; flux: number; speed: number; angle: number; glow: number; heat: number; broken: boolean;
  /** Voltages across the junctions, where the next Newton step starts. */ junctions: [number, number];
};
export type Reading = {
  /** From the first to the second terminal. */ voltage: number; current: number;
  /** Into the part at every terminal. */ currents: number[]; potentials: number[]; power: number; state: PartState;
};
const freshState = (): PartState => ({ charge: 0, flux: 0, speed: 0, angle: 0, glow: 0, heat: 0, broken: false, junctions: [0, 0] });

const CLOSED = 100, OPEN = 1e-9, BATTERY = 0.02, AMMETER = 0.01, VOLTMETER = 1e7;
const LAMP_CURRENT = 0.1, LED_CURRENT = 0.02, BUZZER = 450, BUZZER_START = 2;
const MOTOR_OHMS = 30, MOTOR_LOAD = 0.03, MOTOR_EMF = 0.9, MOTOR_INERTIA = 0.06;
/** A coil that is cut off drives its current over this path: a spark of many volts instead of an endless one. */
const COIL_SPARK = 5000;
const THERMAL = 0.02585, GAIN = 200, REVERSE_GAIN = 2, SATURATION = 1e-14;
export const AC_HERTZ = 0.5;
export const SHORT_CURRENT = 3;
const REACTIVE_STEP = 0.004, PLAIN_STEP = 0.008;

/** Volts between two Newton rounds that no one could see any more. */
const SETTLED = 1e-5, ROUNDS = 30;

type Junction = { saturation: number; slope: number };
const junctionFor = (volts: number, amps: number, slope: number): Junction => ({ saturation: amps / Math.exp(volts / slope), slope });
const DIODE = junctionFor(0.7, 0.1, 0.045);
const BASE: Junction = { saturation: SATURATION, slope: THERMAL };
const LEDS = Object.fromEntries(Object.entries(LED_INFO).map(([color, { volts }]) => [color, junctionFor(volts, LED_CURRENT, 0.05)])) as Record<keyof typeof LED_INFO, Junction>;

/** Keeps a Newton step from overshooting on the exponential curve (the usual limit of circuit simulators). */
function limited(next: number, old: number, { saturation, slope }: Junction): number {
  const critical = slope * Math.log(slope / (Math.SQRT2 * saturation));
  if (next <= critical || Math.abs(next - old) <= 2 * slope) return next;
  if (old <= 0) return slope * Math.log(next / slope);
  const ratio = 1 + (next - old) / slope;
  return ratio > 0 ? old + slope * Math.log(ratio) : critical;
}

/** Ohms from one end (0 or 1) to the wiper; turned up, the wiper stands at the first end. */
const potiOhms = (part: Part, end: 0 | 1) => Math.max(partValue(part) * (end ? partLevel(part) : 1 - partLevel(part)), 0.5);
const follow = (state: PartState, target: number, seconds: number, dt: number) => { state.glow += (target - state.glow) * (1 - Math.exp(-dt / seconds)); };

/** Resistance of a light sensor from dark (0) to bright (1): 100 kΩ down to 200 Ω. */
export const ldrOhms = (level: number) => 100_000 * 0.002 ** level;
export const ntcCelsius = (level: number) => level * 100;
export const ntcOhms = (ohms: number, level: number) => ohms * Math.exp(3950 * (1 / (ntcCelsius(level) + 273.15) - 1 / 298.15));

/** Solves a·x = b in place. Rows without any connection stay at zero. */
export function solve(a: Float64Array, b: Float64Array, n: number): void {
  for (let column = 0; column < n; column++) {
    let pivot = column;
    for (let row = column + 1; row < n; row++) if (Math.abs(a[row * n + column]) > Math.abs(a[pivot * n + column])) pivot = row;
    if (Math.abs(a[pivot * n + column]) < 1e-18) { for (let k = 0; k < n; k++) a[column * n + k] = k === column ? 1 : 0; b[column] = 0; continue; }
    if (pivot !== column) {
      for (let k = column; k < n; k++) { const t = a[column * n + k]; a[column * n + k] = a[pivot * n + k]; a[pivot * n + k] = t; }
      const t = b[column]; b[column] = b[pivot]; b[pivot] = t;
    }
    for (let row = column + 1; row < n; row++) {
      const factor = a[row * n + column] / a[column * n + column];
      if (!factor) continue;
      for (let k = column; k < n; k++) a[row * n + k] -= factor * a[column * n + k];
      b[row] -= factor * b[column];
    }
  }
  for (let row = n - 1; row >= 0; row--) {
    let sum = b[row];
    for (let k = row + 1; k < n; k++) sum -= a[row * n + k] * b[k];
    b[row] = sum / a[row * n + row];
  }
}

export class Simulation {
  readonly circuit: Circuit;
  readonly nets: Nets;
  time = 0;
  /** Voltage of every net against the minus pole of its battery. */
  potentials: Float64Array;
  private readonly states = new Map<string, PartState>();
  /** The same states in the order of the parts. */
  private readonly memory: PartState[];
  private readonly nodes: number[][];
  private readonly grounds: Set<number>;
  private readonly reactive: boolean;
  private readonly matrix: Float64Array;
  private readonly right: Float64Array;
  private currents: number[][];

  /** `before` hands on charges, speeds and broken parts, so an edit does not start everything anew. */
  constructor(circuit: Circuit, before?: Simulation | null, nets = netsOf(circuit)) {
    this.circuit = circuit;
    this.nets = nets;
    this.time = before?.time ?? 0;
    for (const part of circuit.parts) this.states.set(part.id, before?.states.get(part.id) ?? freshState());
    this.memory = circuit.parts.map(part => this.states.get(part.id)!);
    this.nodes = circuit.parts.map(part => nets.terminals.get(part.id)!.map(point => nets.netOf[point]));
    this.potentials = new Float64Array(nets.count);
    this.matrix = new Float64Array(nets.count * nets.count);
    this.right = new Float64Array(nets.count);
    this.currents = circuit.parts.map((_, i) => this.nodes[i].map(() => 0));
    this.reactive = circuit.parts.some(part => part.kind === "kondensator" || part.kind === "spule" || part.kind === "wechselquelle");
    this.grounds = this.findGrounds();
    this.advance(1e-6);
  }

  /** One net of every separate circuit is 0 volts: the minus pole of its first battery. */
  private findGrounds(): Set<number> {
    const parent = Array.from({ length: this.nets.count }, (_, i) => i);
    const root = (i: number): number => parent[i] === i ? i : (parent[i] = root(parent[i]));
    for (const nodes of this.nodes) for (const node of nodes) parent[root(node)] = root(nodes[0]);
    const grounds = new Map<number, number>();
    this.circuit.parts.forEach((part, i) => { if (part.kind === "batterie" || part.kind === "wechselquelle") { const r = root(this.nodes[i][1]); if (!grounds.has(r)) grounds.set(r, this.nodes[i][1]); } });
    for (let i = 0; i < this.nets.count; i++) if (!grounds.has(root(i))) grounds.set(root(i), i);
    return new Set(grounds.values());
  }

  private conduct(a: number, b: number, siemens: number, source: number): void {
    // The branch current from a to b is siemens · (Ua − Ub) + source.
    const { matrix, right } = this, n = this.nets.count;
    matrix[a * n + a] += siemens; matrix[b * n + b] += siemens; matrix[a * n + b] -= siemens; matrix[b * n + a] -= siemens;
    right[a] -= source; right[b] += source;
  }

  // The inner loop runs thousands of times per second, so its results go to fields instead of new objects.
  private siemens = 0;
  private source = 0;
  private gf = 0;
  private gr = 0;
  private collector = 0;
  private base = 0;

  /** Every part with two terminals as a conductance and a source between them. */
  private branch(part: Part, state: PartState, dt: number): void {
    this.siemens = OPEN; this.source = 0;
    if (state.broken) return;
    switch (part.kind) {
      case "batterie": this.siemens = 1 / BATTERY; this.source = -partValue(part) / BATTERY; return;
      case "wechselquelle": this.siemens = 1 / BATTERY; this.source = -partValue(part) * Math.sin(2 * Math.PI * AC_HERTZ * this.time) / BATTERY; return;
      case "schalter": case "taster": if (part.on) this.siemens = CLOSED; return;
      case "widerstand": this.siemens = 1 / partValue(part); return;
      case "ldr": this.siemens = 1 / ldrOhms(partLevel(part)); return;
      case "ntc": this.siemens = 1 / ntcOhms(partValue(part), partLevel(part)); return;
      case "lampe": this.siemens = LAMP_CURRENT / partValue(part); return;
      case "summer": this.siemens = 1 / BUZZER; return;
      case "sicherung": this.siemens = 10; return;
      case "voltmeter": this.siemens = 1 / VOLTMETER; return;
      case "amperemeter": this.siemens = 1 / AMMETER; return;
      case "motor": this.siemens = 1 / MOTOR_OHMS; this.source = -MOTOR_EMF * partValue(part) * state.speed / MOTOR_OHMS; return;
      case "kondensator": this.siemens = partValue(part) / dt; this.source = -this.siemens * state.charge; return;
      case "spule": this.siemens = dt / partValue(part) + 1 / COIL_SPARK; this.source = state.flux; return;
      case "led": case "diode": {
        const { saturation, slope } = part.kind === "led" ? LEDS[ledColor(part)] : DIODE, v = state.junctions[0], grow = Math.exp(Math.min(v / slope, 200));
        this.siemens = saturation / slope * grow + OPEN;
        this.source = saturation * (grow - 1) + OPEN * v - this.siemens * v;
      }
    }
  }
  /** Currents and slopes of an NPN transistor (Ebers-Moll). No two are quite alike, so a blinker can start. */
  private transistor(state: PartState, index: number): void {
    const saturation = SATURATION * (1 + index * 0.02);
    const forward = Math.exp(Math.min(state.junctions[0] / THERMAL, 100)), backward = Math.exp(Math.min(state.junctions[1] / THERMAL, 100));
    const f = saturation * (forward - 1), r = saturation * (backward - 1);
    this.gf = saturation / THERMAL * forward + 1e-12; this.gr = saturation / THERMAL * backward + 1e-12;
    this.collector = f - r * (1 + 1 / REVERSE_GAIN); this.base = f / GAIN + r / REVERSE_GAIN;
  }
  /** One row of the transistor: how the current into a terminal depends on base, collector and emitter. */
  private row(at: number, [b, c, e]: number[], onBase: number, onCollector: number, source: number): void {
    const row = at * this.nets.count;
    this.matrix[row + b] += onBase; this.matrix[row + c] += onCollector; this.matrix[row + e] -= onBase + onCollector;
    this.right[at] -= source;
  }

  private assemble(dt: number): void {
    const { matrix, right } = this, n = this.nets.count, { parts } = this.circuit;
    matrix.fill(0); right.fill(0);
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i], nodes = this.nodes[i], state = this.memory[i];
      if (part.kind === "umschalter") {
        this.conduct(nodes[0], nodes[1], part.on ? OPEN : CLOSED, 0); this.conduct(nodes[0], nodes[2], part.on ? CLOSED : OPEN, 0);
      } else if (part.kind === "poti") {
        this.conduct(nodes[0], nodes[2], 1 / potiOhms(part, 0), 0); this.conduct(nodes[2], nodes[1], 1 / potiOhms(part, 1), 0);
      } else if (part.kind === "npn") {
        this.conduct(nodes[1], nodes[2], OPEN, 0); this.conduct(nodes[0], nodes[2], OPEN, 0);
        if (state.broken) continue;
        this.transistor(state, i);
        const { gf, gr } = this, back = gr * (1 + 1 / REVERSE_GAIN), vbe = state.junctions[0], vbc = state.junctions[1];
        const ic = this.collector - gf * vbe + back * vbc, ib = this.base - gf / GAIN * vbe - gr / REVERSE_GAIN * vbc;
        this.row(nodes[1], nodes, gf - back, back, ic);
        this.row(nodes[0], nodes, gf / GAIN + gr / REVERSE_GAIN, -gr / REVERSE_GAIN, ib);
        this.row(nodes[2], nodes, back - gf - gf / GAIN - gr / REVERSE_GAIN, gr / REVERSE_GAIN - back, -ic - ib);
      } else { this.branch(part, state, dt); this.conduct(nodes[0], nodes[1], this.siemens, this.source); }
    }
    for (const node of this.grounds) { for (let k = 0; k < n; k++) matrix[node * n + k] = k === node ? 1 : 0; right[node] = 0; }
  }

  /** Moves the junctions towards the last solution; true once nothing changes any more. */
  private settleJunctions(): boolean {
    const { parts } = this.circuit, u = this.right;
    let settled = true;
    for (let i = 0; i < parts.length; i++) {
      const { kind } = parts[i], state = this.memory[i], nodes = this.nodes[i];
      if (state.broken || kind !== "led" && kind !== "diode" && kind !== "npn") continue;
      const curve = kind === "npn" ? BASE : kind === "led" ? LEDS[ledColor(parts[i])] : DIODE;
      for (let k = 0; k < (kind === "npn" ? 2 : 1); k++) {
        const wanted = u[nodes[0]] - u[nodes[kind === "npn" ? 2 - k : 1]], next = limited(wanted, state.junctions[k], curve);
        if (Math.abs(next - state.junctions[k]) > SETTLED || Math.abs(next - wanted) > SETTLED) settled = false;
        state.junctions[k] = next;
      }
    }
    return settled;
  }

  private advance(dt: number): void {
    const n = this.nets.count, { parts } = this.circuit;
    if (!n) return;
    let settled = false;
    for (let round = 0; round < ROUNDS && !settled; round++) {
      this.assemble(dt);
      solve(this.matrix, this.right, n);
      settled = this.settleJunctions();
    }
    if (!settled) this.tipOver(dt);
    this.potentials.set(this.right);
    for (let i = 0; i < parts.length; i++) this.finish(parts[i], i, dt);
  }

  /**
   * A circuit that feeds back on itself, like a blinker, jumps from one state to another, and Newton
   * steps circle around the gap. Real nets have a little capacitance that leads them across. Here every
   * net holds on to its last voltage, and the hold is loosened as soon as the net has come to rest.
   */
  private tipOver(dt: number): void {
    const n = this.nets.count, last = Float64Array.from(this.potentials), { parts } = this.circuit;
    for (let i = 0; i < parts.length; i++) {
      const nodes = this.nodes[i], { junctions } = this.memory[i];
      if (parts[i].kind === "npn") { junctions[0] = last[nodes[0]] - last[nodes[2]]; junctions[1] = last[nodes[0]] - last[nodes[1]]; }
      else junctions[0] = last[nodes[0]] - last[nodes[1]];
    }
    for (let round = 0, hold = 0.05; round < 400; round++) {
      this.assemble(dt);
      for (let i = 0; i < n; i++) if (!this.grounds.has(i)) { this.matrix[i * n + i] += hold; this.right[i] += hold * last[i]; }
      solve(this.matrix, this.right, n);
      const settled = this.settleJunctions();
      let change = 0;
      for (let i = 0; i < n; i++) { change = Math.max(change, Math.abs(this.right[i] - last[i])); last[i] = this.right[i]; }
      if (settled && hold < 1e-9) return;
      if (change < 0.01) hold /= 4;
    }
  }

  /** Reads the currents of a part from the solution and moves its state on. */
  private finish(part: Part, i: number, dt: number): void {
    const nodes = this.nodes[i], u = this.potentials, state = this.memory[i], currents = this.currents[i], voltage = u[nodes[0]] - u[nodes[1]];
    if (part.kind === "umschalter") {
      const one = voltage * (part.on ? OPEN : CLOSED), two = (u[nodes[0]] - u[nodes[2]]) * (part.on ? CLOSED : OPEN);
      currents[0] = one + two; currents[1] = -one; currents[2] = -two;
      return;
    }
    if (part.kind === "poti") {
      const first = (u[nodes[0]] - u[nodes[2]]) / potiOhms(part, 0), second = (u[nodes[2]] - u[nodes[1]]) / potiOhms(part, 1);
      currents[0] = first; currents[1] = -second; currents[2] = second - first;
      return;
    }
    if (part.kind === "npn") {
      if (state.broken) { currents.fill(0); return; }
      this.transistor(state, i);
      currents[0] = this.base; currents[1] = this.collector; currents[2] = -this.base - this.collector;
      this.stress(state, Math.abs(this.collector * (u[nodes[1]] - u[nodes[2]])) / 1.5 + Math.abs(this.base) / 0.3, dt);
      return;
    }
    this.branch(part, state, dt);
    const current = this.siemens * voltage + this.source;
    currents[0] = current; currents[1] = -current;
    switch (part.kind) {
      case "kondensator": state.charge = voltage; break;
      // The spark path is not part of the current that the coil keeps going.
      case "spule": state.flux += voltage * dt / partValue(part); break;
      case "lampe": { const share = (voltage / partValue(part)) ** 2; follow(state, share, 0.06, dt); this.stress(state, share / 2.4, dt); break; }
      case "led": follow(state, Math.max(0, current) / LED_CURRENT, 0.02, dt); this.stress(state, current / 0.045, dt); break;
      case "summer": follow(state, Math.abs(voltage) >= BUZZER_START ? Math.min(1, Math.abs(voltage) / 9) : 0, 0.02, dt); break;
      case "sicherung": this.stress(state, Math.abs(current) / partValue(part) / 1.05, dt); break;
      case "motor":
        state.speed += (current - MOTOR_LOAD * state.speed) / MOTOR_INERTIA * dt;
        if (Math.abs(state.speed) < 0.004 && Math.abs(voltage) < 0.1) state.speed = 0;
        state.angle = (state.angle + state.speed * 720 * dt) % 360;
        break;
      case "wechselquelle": state.angle = 360 * AC_HERTZ * this.time % 360; break;
    }
  }
  /** Load above 1 heats a part up until it breaks, the more the faster. */
  private stress(state: PartState, load: number, dt: number): void {
    if (state.broken) { state.glow = 0; return; }
    state.heat = Math.max(0, state.heat + (load - 1) * 6 * dt);
    if (state.heat > 1) { state.broken = true; state.glow = 0; }
  }

  /** Lets time pass. A browser tab that slept must not make up for hours. */
  step(seconds: number): void {
    let left = Math.min(seconds, 0.1);
    const size = this.reactive ? REACTIVE_STEP : PLAIN_STEP;
    while (left > 1e-9) { const dt = Math.min(size, left); this.time += dt; this.advance(dt); left -= dt; }
  }
  run(seconds: number): this { for (let left = seconds; left > 1e-9; left -= 0.1) this.step(Math.min(left, 0.1)); return this; }

  reading(id: string): Reading | null {
    const i = this.circuit.parts.findIndex(part => part.id === id);
    if (i < 0) return null;
    const potentials = this.nodes[i].map(node => this.potentials[node]), currents = this.currents[i], state = this.states.get(id)!;
    return { voltage: potentials[0] - potentials[1], current: currents[0], currents, potentials, state, power: Math.abs(potentials.reduce((sum, u, k) => sum + u * currents[k], 0)) };
  }
  /** Puts a new part in the place of a broken one. */
  repair(id: string): void { const state = this.states.get(id); if (state) Object.assign(state, freshState()); }
  isBroken(id: string) { return !!this.states.get(id)?.broken; }
  /** A source that delivers far more than any part here needs. */
  shorted(): boolean {
    return this.circuit.parts.some((part, i) => (part.kind === "batterie" || part.kind === "wechselquelle") && Math.abs(this.currents[i][0]) > SHORT_CURRENT);
  }
  /** Where the voltage lies between the lowest and the highest one of the circuit. */
  range(): [number, number] {
    let low = 0, high = 0;
    for (const u of this.potentials) { if (u < low) low = u; if (u > high) high = u; }
    return [low, high];
  }

  /**
   * The current in every piece of wire, positive from `from` to `to`. Within a net the pieces act
   * like equal small resistances, so parallel wires share a current by their length.
   */
  edgeCurrents(): number[] {
    const { points, netOf, count, edges, terminals } = this.nets, inflow = new Float64Array(points.length);
    this.circuit.parts.forEach((part, i) => terminals.get(part.id)!.forEach((point, k) => { inflow[point] -= this.currents[i][k]; }));
    const levels = new Float64Array(points.length), members: number[][] = Array.from({ length: count }, () => []);
    const place = new Int32Array(points.length);
    points.forEach((_, i) => { place[i] = members[netOf[i]].length; members[netOf[i]].push(i); });
    members.forEach((net, id) => {
      const n = net.length;
      if (n < 2) return;
      const a = new Float64Array(n * n), b = new Float64Array(n);
      for (const edge of edges) {
        if (edge.net !== id) continue;
        const p = place[edge.from], q = place[edge.to], g = 1 / edge.length;
        a[p * n + p] += g; a[q * n + q] += g; a[p * n + q] -= g; a[q * n + p] -= g;
      }
      net.forEach((point, k) => { b[k] = inflow[point]; });
      for (let k = 0; k < n; k++) a[k] = k === 0 ? 1 : 0;
      b[0] = 0;
      solve(a, b, n);
      net.forEach((point, k) => { levels[point] = b[k]; });
    });
    return edges.map(edge => (levels[edge.from] - levels[edge.to]) / edge.length);
  }
}
