"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { CornerDownRight, FlipHorizontal2, Redo2, RefreshCw, RotateCcw, RotateCw, Trash2, Undo2, Volume2, VolumeX, Wrench, ZoomIn, ZoomOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatQuantity, LED_COLORS, LED_INFO, ledColor, partLevel, partValue, PART_INFO, type Circuit, type Part, type PartKind } from "@/lib/brain/circuit";
import { addPart, bendWire, changePart, freePlace, mirrorPart, partNames, removeItem, turnPart, type Size } from "@/lib/brain/circuit-editing";
import { ldrOhms, ntcCelsius, ntcOhms, type Reading, type Simulation } from "@/lib/brain/circuit-simulation";
import { CircuitBoard, dropPart, type BoardHandle } from "./circuit-board";
import { LED_LIGHT, partCaption, PartPicture, partTitle } from "./circuit-part";

const HISTORY = 60;
type History = { circuit: Circuit; past: Circuit[]; future: Circuit[] };

/** A circuit on the table with its history, the chosen part and the running simulation. */
export function useBench(initial: Circuit) {
  const [{ circuit, past, future }, setState] = useState<History>({ circuit: initial, past: [], future: [] });
  const [selected, select] = useState<string | null>(null);
  const engine = useRef<Simulation | null>(null);
  const keepEngine = useCallback((simulation: Simulation) => { engine.current = simulation; }, []);
  const operate = useCallback((next: Circuit) => setState(state => ({ ...state, circuit: next })), []);
  const edit = useCallback((next: Circuit, before?: Circuit) => setState(state => ({ circuit: next, past: [...state.past, before ?? state.circuit].slice(-HISTORY), future: [] })), []);
  return {
    circuit, selected, engine, keepEngine, select, operate, edit, canUndo: past.length > 0, canRedo: future.length > 0,
    undo: () => setState(state => state.past.length ? { circuit: state.past.at(-1)!, past: state.past.slice(0, -1), future: [state.circuit, ...state.future] } : state),
    redo: () => setState(state => state.future.length ? { circuit: state.future[0], past: [...state.past, state.circuit], future: state.future.slice(1) } : state),
  };
}
export type BenchState = ReturnType<typeof useBench>;

/** Looks at the running circuit again and again, a few times per second. */
export function useLive<T>(engine: BenchState["engine"], read: (simulation: Simulation) => T, milliseconds = 120): T | null {
  const [value, setValue] = useState<T | null>(null), reader = useRef(read);
  useEffect(() => { reader.current = read; });
  useEffect(() => {
    const look = () => { if (engine.current) setValue(reader.current(engine.current)); };
    const timer = setInterval(look, milliseconds);
    return () => clearInterval(timer);
  }, [engine, milliseconds]);
  return value;
}

/** Voltage and current of a part over the last seconds, newest on the right. */
function Trace({ engine, id }: { engine: BenchState["engine"]; id: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), scale = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const seconds = 6, samples: { t: number; u: number; i: number }[] = [];
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const element = canvas.current, simulation = engine.current, reading = simulation?.reading(id);
      if (!element || !simulation || !reading) return;
      if (samples.length && samples.at(-1)!.t >= simulation.time) return;
      samples.push({ t: simulation.time, u: reading.voltage, i: reading.current });
      while (samples[0].t < simulation.time - seconds) samples.shift();
      const ratio = window.devicePixelRatio || 1, width = element.clientWidth, height = element.clientHeight;
      if (element.width !== Math.round(width * ratio)) { element.width = Math.round(width * ratio); element.height = Math.round(height * ratio); }
      const context = element.getContext("2d")!;
      context.setTransform(ratio, 0, 0, ratio, 0, 0); context.clearRect(0, 0, width, height);
      const top = (key: "u" | "i", least: number) => samples.reduce((max, sample) => Math.max(max, Math.abs(sample[key])), least) * 1.12, below = samples.some(sample => sample.u < -0.05 || sample.i < -2e-5);
      const zero = below ? height / 2 : height - 6, room = below ? height / 2 - 6 : height - 12, volts = top("u", 1), amps = top("i", 1e-3);
      context.strokeStyle = "#dcdce1"; context.lineWidth = 1; context.beginPath();
      for (let s = 0; s <= seconds; s++) { const x = width - (simulation.time % 1 + s) / seconds * width; context.moveTo(x, 0); context.lineTo(x, height); }
      context.moveTo(0, zero); context.lineTo(width, zero); context.stroke();
      const curve = (key: "u" | "i", max: number, color: string, wide: number) => {
        context.strokeStyle = color; context.lineWidth = wide; context.lineJoin = "round"; context.beginPath();
        samples.forEach((sample, k) => { const x = width - (simulation.time - sample.t) / seconds * width, y = zero - sample[key] / max * room; if (k) context.lineTo(x, y); else context.moveTo(x, y); });
        context.stroke();
      };
      // Drawn a little lower, so that two curves of the same shape both stay visible.
      curve("i", amps * 1.45, "#17181c", 2); curve("u", volts, "#ff6b35", 3);
      const text = `Spannung bis ${formatQuantity(volts / 1.12, "V", 2)}, Strom ${amps > 22 ? "über 20 A" : "bis " + formatQuantity(amps / 1.12, "A", 2)}`;
      if (scale.current && scale.current.textContent !== text) scale.current.textContent = text;
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [engine, id]);
  return <figure className="bench-trace"><canvas ref={canvas} role="img" aria-label="Verlauf von Spannung und Strom in den letzten sechs Sekunden" />
    <figcaption><span className="is-volts">Spannung</span><span className="is-amps">Strom</span><p ref={scale} /></figcaption></figure>;
}

type Snapshot = Pick<Reading, "voltage" | "current" | "currents" | "potentials" | "power"> & { broken: boolean };
const snapshot = (simulation: Simulation, id: string): Snapshot | null => { const reading = simulation.reading(id); return reading && { voltage: reading.voltage, current: reading.current, currents: [...reading.currents], potentials: [...reading.potentials], power: reading.power, broken: reading.state.broken }; };
const calm = (value: number, floor: number) => Math.abs(value) < floor ? 0 : value;
const ampsText = (value: number) => Math.abs(value) > 20 ? "über 20 A" : formatQuantity(calm(value, 1e-7), "A");

function Readings({ part, reading }: { part: Part; reading: Snapshot }) {
  const { voltage, current, currents, potentials, power } = reading;
  const rows: [string, string][] = part.kind === "npn" ? [["Basis–Emitter", formatQuantity(calm(potentials[0] - potentials[2], 1e-3), "V")], ["Basisstrom", ampsText(currents[0])], ["Kollektorstrom", ampsText(currents[1])]]
    : part.kind === "poti" ? [["Schleifer", formatQuantity(calm(potentials[2] - potentials[1], 1e-3), "V")], ["Strom", ampsText(Math.max(...currents.map(Math.abs)))], ["Leistung", formatQuantity(calm(power, 1e-7), "W")]]
    : part.kind === "umschalter" ? [["Strom", ampsText(current)]]
    : part.kind === "batterie" || part.kind === "wechselquelle" ? [["Spannung", formatQuantity(calm(voltage, 1e-3), "V")], ["liefert", ampsText(-current)], ["Leistung", Math.abs(current) > 20 ? "viel zu viel" : formatQuantity(calm(power, 1e-7), "W")]]
    : [["Spannung", formatQuantity(calm(voltage, 1e-3), "V")], ["Strom", ampsText(current)], ["Leistung", formatQuantity(calm(power, 1e-7), "W")]];
  return <dl className="bench-readings">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

/** With three terminals there is no single voltage and current to draw. */
const hasCurve = ({ kind }: Part) => PART_INFO[kind].terminals.length === 2;
const levelText = (part: Part) => part.kind === "ntc" ? `${Math.round(ntcCelsius(partLevel(part)))} °C, ${formatQuantity(ntcOhms(partValue(part), partLevel(part)), "Ω")}` : part.kind === "ldr" ? `${Math.round(partLevel(part) * 100)} %, ${formatQuantity(ldrOhms(partLevel(part)), "Ω")}` : `${Math.round(partLevel(part) * 100)} %`;

/** What can be set at the chosen part and what it does right now. */
function Inspector({ bench, size, trace, onGuide }: { bench: BenchState; size: Size; trace?: string; onGuide?: (kind: PartKind) => void }) {
  const { circuit, selected, engine, edit, operate, select } = bench, part = circuit.parts.find(item => item.id === selected), wire = circuit.wires.find(item => item.id === selected), names = partNames(circuit);
  const shown = part ?? circuit.parts.find(item => item.id === trace);
  const reading = useLive(engine, simulation => shown ? snapshot(simulation, shown.id) : null);
  const remove = (id: string) => { edit(removeItem(circuit, id)); select(null); };
  if (wire) return <section className="bench-inspector" aria-label="Leitung">
    <header><h2>Leitung</h2></header>
    <div className="bench-actions"><Button variant="outline" disabled={wire.a[0] === wire.b[0] || wire.a[1] === wire.b[1]} onClick={() => edit(bendWire(circuit, wire.id))}><CornerDownRight aria-hidden="true" />Ecke umlegen</Button><Button variant="outline" onClick={() => remove(wire.id)}><Trash2 aria-hidden="true" />Löschen</Button></div>
  </section>;
  if (!part) return <section className="bench-inspector is-quiet" aria-label="Bauteil">
    {shown ? <><header><h2>{partTitle(shown)} <small>{names.get(shown.id)}</small></h2></header>{reading && <Readings part={shown} reading={reading} />}{hasCurve(shown) && <Trace key={shown.id} engine={engine} id={shown.id} />}</>
      : <p>{circuit.parts.length ? "Tippe ein Bauteil an, um es einzustellen und zu messen. Ziehe von Anschluss zu Anschluss, um eine Leitung zu legen." : "Tippe auf ein Bauteil in der Leiste oder ziehe es auf die Fläche. Eine Batterie ist ein guter Anfang."}</p>}
  </section>;
  const info = PART_INFO[part.kind], turn = (next: Circuit | null) => { if (next) edit(next); else toast.info("Zum Drehen ist hier zu wenig Platz. Schiebe das Bauteil erst etwas zur Seite."); };
  return <section className="bench-inspector" aria-label={`${info.title} ${names.get(part.id)}`}>
    <header><h2>{info.title} <small>{names.get(part.id)}</small></h2>{onGuide && <button type="button" className="sb-text-button" onClick={() => onGuide(part.kind)}>Mehr dazu</button>}</header>
    {reading?.broken && <div className="bench-broken" role="status"><span>Durchgebrannt</span><Button onClick={() => engine.current?.repair(part.id)}><Wrench aria-hidden="true" />Ersetzen</Button></div>}
    {info.values && <div className="bench-field"><span id={"wert-" + part.id}>{info.valueName}</span><div className="bench-values" role="group" aria-labelledby={"wert-" + part.id}>{info.values.map(value =>
      <button key={value} type="button" aria-pressed={partValue(part) === value} onClick={() => { if (partValue(part) !== value) edit(changePart(circuit, part.id, { value })); }}>{formatQuantity(value, info.unit!)}</button>)}</div></div>}
    {part.kind === "led" && <div className="bench-field"><span id={"farbe-" + part.id}>Farbe</span><div className="bench-values" role="group" aria-labelledby={"farbe-" + part.id}>{LED_COLORS.map(color =>
      <button key={color} type="button" aria-pressed={ledColor(part) === color} onClick={() => edit(changePart(circuit, part.id, { color }))}><i style={{ background: LED_LIGHT[color] }} />{LED_INFO[color].title}</button>)}</div></div>}
    {info.levelName && <label className="bench-field"><span>{info.levelName}<output>{levelText(part)}</output></span><input type="range" min={0} max={100} value={Math.round(partLevel(part) * 100)} onChange={event => operate(changePart(circuit, part.id, { level: Number(event.target.value) / 100 }))} /></label>}
    {reading && !reading.broken && <Readings part={part} reading={reading} />}
    {hasCurve(part) && <Trace key={part.id} engine={engine} id={part.id} />}
    <div className="bench-actions"><Button variant="outline" onClick={() => turn(turnPart(circuit, part.id, size))}><RotateCw aria-hidden="true" />Drehen</Button>
      {info.terminals.length > 2 && <Button variant="outline" onClick={() => turn(mirrorPart(circuit, part.id, size))}><FlipHorizontal2 aria-hidden="true" />Spiegeln</Button>}
      <Button variant="outline" onClick={() => remove(part.id)}><Trash2 aria-hidden="true" />Entfernen</Button></div>
  </section>;
}

/** A soft tone while a buzzer runs. Browsers allow sound only after a tap, so it starts switched off. */
function useBuzzer(engine: BenchState["engine"], on: boolean) {
  useEffect(() => {
    if (!on) return;
    const audio = new AudioContext(), tone = audio.createOscillator(), volume = audio.createGain();
    tone.type = "triangle"; tone.frequency.value = 1900; volume.gain.value = 0;
    tone.connect(volume).connect(audio.destination); tone.start();
    const timer = setInterval(() => {
      const simulation = engine.current, loud = simulation ? Math.max(0, ...simulation.circuit.parts.filter(part => part.kind === "summer").map(part => simulation.reading(part.id)!.state.glow)) : 0;
      volume.gain.setTargetAtTime(loud * 0.05, audio.currentTime, 0.02);
    }, 60);
    return () => { clearInterval(timer); void audio.close(); };
  }, [engine, on]);
}

/** The parts to build with. A tap puts one on the board, dragging puts it exactly there. */
function PartBox({ kinds, values, symbols, bench, size, board }: { kinds: readonly PartKind[]; values?: Partial<Record<PartKind, number>>; symbols: boolean; bench: BenchState; size: Size; board: () => BoardHandle | null }) {
  const dragged = useRef(false), { circuit, edit, select } = bench;
  const added = (next: ReturnType<typeof addPart>) => { if (next) { edit(next.circuit); select(next.id); } else toast.info("Dafür ist hier kein Platz."); };
  function place(kind: PartKind) {
    if (dragged.current) { dragged.current = false; return; }
    const spot = freePlace(circuit, kind, size);
    added(spot && addPart(circuit, { ...spot, ...(values?.[kind] && { value: values[kind] }) }, size));
  }
  function start(event: ReactPointerEvent, kind: PartKind) {
    if (event.button) return;
    const { clientX, clientY, pointerId } = event;
    dragged.current = false;
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      if (!dragged.current && Math.hypot(next.clientX - clientX, next.clientY - clientY) < 10) return;
      dragged.current = true;
      const at = board()?.locate(next.clientX, next.clientY);
      board()?.ghost(at ? { kind, x: at[0], y: at[1], turn: 0, value: values?.[kind] } : null);
    };
    const stop = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", stop); window.removeEventListener("pointercancel", stop);
      board()?.ghost(null);
      const at = next.type === "pointerup" && dragged.current ? board()?.locate(next.clientX, next.clientY) : null;
      if (at) added(dropPart(circuit, kind, at, values?.[kind], size));
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", stop); window.addEventListener("pointercancel", stop);
  }
  return <div className="bench-box" role="group" aria-label="Bauteile">{kinds.map(kind => <button key={kind} type="button" aria-label={PART_INFO[kind].title} onPointerDown={event => start(event, kind)} onClick={() => place(kind)}><PartPicture kind={kind} symbols={symbols} value={values?.[kind]} /><span>{partCaption(kind)}</span></button>)}</div>;
}

const Tool = ({ name, disabled, pressed, onClick, children }: { name: string; disabled?: boolean; pressed?: boolean; onClick: () => void; children: ReactNode }) => <Button variant="ghost" size="icon" aria-label={name} title={name} aria-pressed={pressed} disabled={disabled} onClick={onClick}>{children}</Button>;
export type Look = { symbols: boolean; onSymbols: (symbols: boolean) => void };
type BenchProps = {
  bench: BenchState; size: Size; look: Look; label: string; box?: readonly PartKind[]; values?: Partial<Record<PartKind, number>>;
  /** Part whose curve is shown while nothing is chosen. */ trace?: string; onReset?: () => void; onGuide?: (kind: PartKind) => void; children?: ReactNode; roomy?: boolean;
};
/** The table: tools, board, box of parts and what is known about the chosen part. */
export function Bench({ bench, size, look: { symbols, onSymbols }, label, box = [], values, trace, onReset, onGuide, children, roomy = false }: BenchProps) {
  const board = useRef<BoardHandle>(null), [electrons, setElectrons] = useState(false), [flowNote, setFlowNote] = useState(false), [sound, setSound] = useState(false), buzzer = bench.circuit.parts.some(part => part.kind === "summer");
  const getBoard = useCallback(() => board.current, []);
  useBuzzer(bench.engine, sound && buzzer);
  const shorted = useLive(bench.engine, simulation => simulation.shorted(), 200);
  const { undo, redo } = bench;
  useEffect(() => {
    const keys = (event: globalThis.KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.target instanceof HTMLInputElement && event.target.type !== "range") return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) { event.preventDefault(); undo(); } else if (key === "y" || key === "z") { event.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  return <div className={"bench" + (roomy ? " is-roomy" : "")}>
    <div className="bench-table">
      <div className="bench-tools">
        <div className="bench-look" role="group" aria-label="Darstellung"><button type="button" aria-pressed={!symbols} onClick={() => onSymbols(false)}>Bauteile</button><button type="button" aria-pressed={symbols} onClick={() => onSymbols(true)}>Schaltplan</button></div>
        <button type="button" className="bench-flow" aria-pressed={electrons} onClick={() => { setElectrons(!electrons); setFlowNote(true); }}>{electrons ? "Elektronen − → +" : "Strom + → −"}</button>
        <span className="bench-gap" />
        {buzzer && <Tool name="Ton" pressed={sound} onClick={() => setSound(!sound)}>{sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}</Tool>}
        {roomy && <><Tool name="Verkleinern" onClick={() => board.current?.zoom(1 / 1.4)}><ZoomOut aria-hidden="true" /></Tool><Tool name="Vergrößern" onClick={() => board.current?.zoom(1.4)}><ZoomIn aria-hidden="true" /></Tool></>}
        <Tool name="Rückgängig" disabled={!bench.canUndo} onClick={undo}><Undo2 aria-hidden="true" /></Tool><Tool name="Wiederholen" disabled={!bench.canRedo} onClick={redo}><Redo2 aria-hidden="true" /></Tool>
        {onReset && <Tool name="Von vorn beginnen" onClick={onReset}><RotateCcw aria-hidden="true" /></Tool>}
      </div>
      <div className="bench-board" style={{ aspectRatio: `${size.width + 1.4} / ${size.height + 1.4}`, "--ratio": (size.width + 1.4) / (size.height + 1.4) } as React.CSSProperties}>
        <CircuitBoard ref={board} circuit={bench.circuit} size={size} symbols={symbols} electrons={electrons} label={label} onEdit={bench.edit} onOperate={bench.operate} selected={bench.selected} onSelect={bench.select} onEngine={bench.keepEngine} />
        {shorted && <p className="bench-short" role="alert"><RefreshCw aria-hidden="true" />Kurzschluss: Der Strom findet einen Weg ohne Widerstand.</p>}
      </div>
      <p className="bench-flow-note" role="status">{flowNote && (electrons ? "So wandern die Elektronen wirklich: vom Minuspol zum Pluspol." : "Technische Stromrichtung: von Plus nach Minus. So steht es in jedem Schaltplan.")}</p>
      {box.length > 0 && <PartBox kinds={box} values={values} symbols={symbols} bench={bench} size={size} board={getBoard} />}
    </div>
    <Inspector bench={bench} size={size} trace={trace} onGuide={onGuide} />
    {children}
  </div>;
}
