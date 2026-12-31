"use client";

import { useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type Ref } from "react";
import { formatQuantity, netsOf, partValue, PART_INFO, samePoint, terminalsOf, type Circuit, type Part, type PartKind, type Point } from "@/lib/brain/circuit";
import { addPart, addWire, changePart, fits, hitTest, partNames, placePart, removeItem, snap, turnPart, type Size } from "@/lib/brain/circuit-editing";
import { Simulation, type Reading } from "@/lib/brain/circuit-simulation";
import type { Stage } from "./circuit-solid/stage";
import { SolidPicture } from "./circuit-solid/solid-picture";
import { useSolid } from "./circuit-solid/use-solid";
import { leadsOf, PartBody, PartDefs, PartLabel, partTitle, partTransform, STEP } from "./circuit-part";

/** `edit` changes how the circuit is built and can be undone; `operate` only uses it, like a switch. */
export type BoardProps = {
  circuit: Circuit; size: Size; symbols: boolean; electrons?: boolean; label: string;
  /** Without it the circuit can only be used, not rebuilt. */ onEdit?: (next: Circuit, before?: Circuit) => void;
  onOperate: (next: Circuit) => void; selected?: string | null; onSelect?: (id: string | null) => void;
  /** Hands out the running simulation whenever the circuit changes. */ onEngine?: (simulation: Simulation) => void;
  ref?: Ref<BoardHandle>;
};
export type BoardHandle = { /** Grid place under the pointer, or null outside of the board. */ locate: (clientX: number, clientY: number) => Point | null; ghost: (part: Omit<Part, "id"> | null) => void; zoom: (factor: number) => void };

type View = { x: number; y: number; zoom: number };
type Drag =
  | { kind: "wire"; from: Point; tap: boolean; x: number; y: number; moved: boolean }
  | { kind: "part"; part: Part; base: Circuit; x: number; y: number; moved: boolean; pressed: boolean }
  | { kind: "line"; id: string; from: Point; x: number; y: number; moved: boolean }
  | { kind: "pan"; view: View; clientX: number; clientY: number; moved: boolean }
  | { kind: "pinch"; view: View; distance: number };

const INK = [23, 24, 28], HOT = [255, 107, 53], SHADES = 40;
/** From black at 0 volts to the accent at the highest voltage. */
const PALETTE = Array.from({ length: SHADES + 1 }, (_, i) => `rgb(${INK.map((from, k) => Math.round(from + (HOT[k] - from) * i / SHADES)).join(", ")})`);
const shadeOf = (volts: number, [low, high]: [number, number]) => PALETTE[high - low < 0.05 ? 0 : Math.round(Math.min(1, Math.max(0, (volts - low) / (high - low))) * SHADES)];
/** Speed of the pearls in steps per second. The square root keeps small currents visible and large ones readable. */
const flow = (amps: number) => Math.abs(amps) < 2e-5 ? 0 : Math.sign(amps) * Math.min(9, 4.2 * Math.sqrt(Math.abs(amps) / 0.02));

/** One animated lead or piece of wire: its line, its pearls and how far they have moved. */
type Strand = { line: SVGElement; pearls: SVGElement; shift: number; shade: string; still: boolean };
/** `flat` when the drawing itself is seen and not the solid model, which takes shade and shift from here. */
function paintStrand(strand: Strand, shade: string, speed: number, seconds: number, flat: boolean) {
  if (strand.shade !== shade) { strand.shade = shade; if (flat) strand.line.style.stroke = shade; }
  const still = !speed;
  if (strand.still !== still) { strand.still = still; if (flat) strand.pearls.style.opacity = still ? "0" : "1"; }
  if (!still) { strand.shift = (strand.shift + speed * seconds * STEP) % STEP; if (flat) strand.pearls.style.strokeDashoffset = String(-strand.shift); }
}
const strandOf = (group: Element): Strand => { const [line, pearls] = group.children as unknown as SVGElement[]; pearls.style.opacity = "0"; return { line, pearls, shift: 0, shade: "", still: true }; };
type Painted = { edges: Strand[]; leads: Strand[][]; bodies: { element: SVGElement; display: Element | null; broken: boolean }[] };

/** How strongly a part glows, how far it is filled and turned. The eye sees brightness roughly like a root, so half the power is far more than half the light. */
const liveOf = ({ kind }: Part, { state, voltage, currents }: Reading, [low, high]: [number, number]) => ({
  glow: kind === "npn" ? Math.min(1, Math.sqrt(Math.abs(currents[1]) / 0.05)) : kind === "spule" ? Math.min(1, Math.abs(state.flux) / 0.08) : Math.min(1, Math.sqrt(state.glow)),
  angle: state.angle, fill: kind === "kondensator" ? Math.min(1, Math.abs(voltage) / Math.max(1, high - low)) : 0, broken: state.broken,
});
function paintParts(simulation: Simulation, painted: Painted, stage: Stage | null, direction: number, seconds: number) {
  const range = simulation.range(), currents = simulation.edgeCurrents(), { nets, circuit } = simulation;
  painted.edges.forEach((strand, i) => paintStrand(strand, shadeOf(simulation.potentials[nets.edges[i].net], range), direction * flow(currents[i]), seconds, !stage));
  painted.edges.forEach((strand, i) => stage?.cable("edge", i, 0, strand.shade, strand.shift, !strand.still));
  circuit.parts.forEach((part, i) => {
    const reading = simulation.reading(part.id)!, { state, voltage } = reading, { element, display } = painted.bodies[i], { style } = element;
    painted.leads[i].forEach((strand, k) => paintStrand(strand, shadeOf(reading.potentials[k], range), direction * flow(reading.currents[k]), seconds, !stage));
    painted.leads[i].forEach((strand, k) => stage?.cable("lead", i, k, strand.shade, strand.shift, !strand.still));
    const live = liveOf(part, reading, range);
    if (painted.bodies[i].broken !== state.broken) { painted.bodies[i].broken = state.broken; element.toggleAttribute("data-broken", state.broken); }
    switch (part.kind) {
      case "lampe": case "led": case "summer": case "npn": case "spule": style.setProperty("--glow", live.glow.toFixed(2)); break;
      case "motor": case "wechselquelle": if (!stage) style.setProperty("--angle", `${state.angle.toFixed(1)}deg`); break;
      case "kondensator": style.setProperty("--fill", live.fill.toFixed(3)); break;
      case "voltmeter": case "amperemeter": { const text = part.kind === "voltmeter" ? formatQuantity(Math.abs(voltage) < 1e-3 ? 0 : voltage, "V") : Math.abs(reading.current) > 20 ? "zu viel!" : formatQuantity(Math.abs(reading.current) < 1e-7 ? 0 : reading.current, "A"); if (display && display.textContent !== text) display.textContent = text; }
    }
  });
  stage?.live(part => liveOf(part, simulation.reading(part.id)!, range), seconds);
}
/** The part of the board that the picture shows, wider or higher than the board if the screen is. */
function frameOf(svg: SVGSVGElement, canvas: HTMLCanvasElement) {
  const { x, y, width, height } = svg.viewBox.baseVal, scale = Math.min(canvas.width / width, canvas.height / height), w = canvas.width / scale, h = canvas.height / scale;
  return { left: x + (width - w) / 2, top: y + (height - h) / 2, width: w, height: h };
}

/** A circuit that runs: parts, wires and the current in them. It is built and operated by pointer, finger or keyboard. */
export function CircuitBoard({ circuit, size, symbols, electrons = false, label, onEdit, onOperate, selected = null, onSelect, onEngine, ref }: BoardProps) {
  const svg = useRef<SVGSVGElement>(null), engine = useRef<Simulation | null>(null), painted = useRef<Painted | null>(null), direction = useRef(1);
  const drag = useRef<Drag | null>(null), pointers = useRef(new Map<number, { x: number; y: number }>()), latest = useRef(circuit);
  const [view, setView] = useState<View>({ x: size.width / 2, y: size.height / 2, zoom: 1 });
  const [draft, setDraft] = useState<{ from: Point; to: Point; hit: boolean } | null>(null), [pending, setPending] = useState<Point | null>(null), [ghost, setGhost] = useState<Omit<Part, "id"> | null>(null);
  const nets = useMemo(() => netsOf(circuit), [circuit]), names = useMemo(() => partNames(circuit), [circuit]), id = useId();
  const editable = !!onEdit, chosen = circuit.parts.find(part => part.id === selected);

  const studio = useSolid(), canvas = useRef<HTMLCanvasElement>(null), stage = useRef<Stage | null>(null), solid = !symbols && !!studio;

  useEffect(() => { latest.current = circuit; }, [circuit]);
  // The solid table lives as long as it is looked at; what stands on it follows below.
  useEffect(() => {
    if (!solid) return;
    const target = canvas.current!, built = studio.stage();
    stage.current = built;
    built.table({ left: -STEP, top: -STEP, width: (size.width + 2) * STEP, height: (size.height + 2) * STEP }, editable ? size : null);
    const fit = () => { const ratio = Math.min(2, window.devicePixelRatio || 1), width = Math.round(target.clientWidth * ratio), height = Math.round(target.clientHeight * ratio); if (target.width !== width || target.height !== height) { target.width = width; target.height = height; built.wake(); } };
    const resizer = new ResizeObserver(fit);
    resizer.observe(target); fit();
    return () => { resizer.disconnect(); built.dispose(); stage.current = null; };
  }, [solid, studio, size, editable]);
  useEffect(() => { stage.current?.show(circuit, nets); }, [circuit, nets, solid, studio, size, editable]);
  useEffect(() => { stage.current?.wake(); }, [view]);
  useEffect(() => { direction.current = electrons ? -1 : 1; }, [electrons]);
  // A changed circuit goes on where the old one stood: charges, speeds and broken parts stay.
  useEffect(() => {
    const simulation = new Simulation(circuit, engine.current, nets);
    engine.current = simulation;
    onEngine?.(simulation);
  }, [circuit, nets, onEngine]);
  useEffect(() => {
    const root = svg.current!, old = painted.current, groups = (name: string) => [...root.querySelectorAll(`[data-${name}]`)];
    painted.current = {
      edges: groups("edge").map(strandOf),
      leads: circuit.parts.map(part => [...root.querySelectorAll(`[data-lead="${part.id}"]`)].map(strandOf)),
      bodies: circuit.parts.map(part => { const element = root.querySelector<SVGElement>(`[data-part="${part.id}"]`)!; return { element, display: root.querySelector(`[data-part="${part.id}"] [data-live="display"], [data-name="${part.id}"] [data-live="display"]`), broken: false }; }),
    };
    // The pearls keep their place while a part is dragged.
    painted.current.edges.forEach((strand, i) => { strand.shift = old?.edges[i]?.shift ?? 0; });
    for (const { element } of painted.current.bodies) element.removeAttribute("data-broken");
    if (engine.current) paintParts(engine.current, painted.current, stage.current, direction.current, 0);
  }, [circuit, nets, symbols, solid]);
  useEffect(() => {
    let frame = 0, last = 0, seen = true;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const run = (now: number) => {
      // Fast screens ask up to 144 times a second; sixty are enough and spare the battery.
      if (now - last < 12) { frame = requestAnimationFrame(run); return; }
      const seconds = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      frame = requestAnimationFrame(run);
      const simulation = engine.current, target = painted.current;
      if (!seen || !simulation || !target || target.bodies.length !== simulation.circuit.parts.length || target.edges.length !== simulation.nets.edges.length) return;
      simulation.step(seconds);
      paintParts(simulation, target, stage.current, direction.current, calm.matches ? 0 : seconds);
      if (stage.current && canvas.current && svg.current) stage.current.draw(canvas.current, frameOf(svg.current, canvas.current));
    };
    const watcher = new IntersectionObserver(entries => { seen = entries.at(-1)!.isIntersecting; });
    watcher.observe(svg.current!);
    frame = requestAnimationFrame(run);
    return () => { cancelAnimationFrame(frame); watcher.disconnect(); };
  }, []);

  /** Pointer position in grid steps and the size of a finger tip on this screen. */
  const locate = useCallback((clientX: number, clientY: number) => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return null;
    const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    return { x: point.x / STEP, y: point.y / STEP, finger: 22 / (matrix.a * STEP) };
  }, []);
  const clampView = useCallback(({ x, y, zoom }: View): View => {
    const z = Math.min(4, Math.max(1, zoom)), halfX = size.width / z / 2, halfY = size.height / z / 2;
    return { zoom: z, x: Math.min(size.width - halfX, Math.max(halfX, x)), y: Math.min(size.height - halfY, Math.max(halfY, y)) };
  }, [size]);
  useImperativeHandle(ref, () => ({
    locate(clientX, clientY) {
      const box = svg.current?.getBoundingClientRect(), at = locate(clientX, clientY);
      return box && at && clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom ? [Math.round(at.x), Math.round(at.y)] : null;
    },
    ghost: setGhost,
    zoom(factor) { setView(current => clampView({ ...current, zoom: current.zoom * factor })); },
  }), [clampView, locate]);
  // A wheel that zooms must not scroll the page as well, which needs a listener that is not passive.
  useEffect(() => {
    const element = svg.current!;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const at = locate(event.clientX, event.clientY);
      if (at) setView(current => { const next = clampView({ ...current, zoom: current.zoom * Math.exp(-event.deltaY / 300) }), share = current.zoom / next.zoom; return clampView({ zoom: next.zoom, x: at.x + (current.x - at.x) * share, y: at.y + (current.y - at.y) * share }); });
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [clampView, locate]);

  const connect = (from: Point, to: Point) => { const next = addWire(latest.current, from, to); if (next) onEdit?.(next.circuit); setPending(null); return !!next; };
  const toggle = (part: Part) => { if (part.kind === "schalter" || part.kind === "umschalter") onOperate(changePart(latest.current, part.id, { on: !part.on })); };

  function down(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()], held = drag.current;
      if (held?.kind === "part") onOperate(held.pressed ? changePart(held.base, held.part.id, { on: false }) : held.base);
      drag.current = { kind: "pinch", view, distance: Math.hypot(a.x - b.x, a.y - b.y) };
      setDraft(null);
      return;
    }
    const at = locate(event.clientX, event.clientY);
    if (!at) return;
    const { x, y } = at, reach = Math.min(1, Math.max(0.55, at.finger));
    if (editable) {
      const end = snap(circuit, x, y, reach, size), hit = hitTest(circuit, x, y, reach);
      // Between a terminal and the body next to it, the nearer one is meant.
      const onBody = hit?.kind === "part" && Math.hypot(end.point[0] - x, end.point[1] - y) > 0.6;
      if (end.terminal && !onBody) { drag.current = { kind: "wire", from: end.point, tap: true, x, y, moved: false }; return; }
    }
    const hit = hitTest(circuit, x, y, reach), part = hit?.kind === "part" ? circuit.parts.find(item => item.id === hit.id) : undefined;
    if (part) {
      const pressed = part.kind === "taster";
      drag.current = { kind: "part", part, base: circuit, x, y, moved: false, pressed };
      if (pressed) onOperate(changePart(circuit, part.id, { on: true }));
    } else if (hit?.kind === "wire" && editable) drag.current = { kind: "line", id: hit.id, from: snap(circuit, x, y, 0, size).point, x, y, moved: false };
    else drag.current = { kind: "pan", view, clientX: event.clientX, clientY: event.clientY, moved: false };
  }
  function move(event: ReactPointerEvent<SVGSVGElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const held = drag.current, at = locate(event.clientX, event.clientY);
    if (!held || !at) return;
    if (held.kind === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (b) setView(clampView({ ...held.view, zoom: held.view.zoom * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(20, held.distance) }));
      return;
    }
    if (held.kind === "pan") {
      const scale = svg.current!.getScreenCTM()!.a * STEP, dx = (event.clientX - held.clientX) / scale, dy = (event.clientY - held.clientY) / scale;
      if (Math.hypot(event.clientX - held.clientX, event.clientY - held.clientY) > 6) held.moved = true;
      if (held.moved && held.view.zoom > 1) setView(clampView({ ...held.view, x: held.view.x - dx, y: held.view.y - dy }));
      return;
    }
    if (!held.moved && Math.hypot(at.x - held.x, at.y - held.y) < 0.45) return;
    held.moved = true;
    if (held.kind === "part") {
      if (!onEdit) return;
      const next = placePart(held.base, held.part.id, { x: held.part.x + Math.round(at.x - held.x), y: held.part.y + Math.round(at.y - held.y) }, size);
      if (next && JSON.stringify(next) !== JSON.stringify(latest.current)) onOperate(next);
      return;
    }
    const to = snap(circuit, at.x, at.y, Math.max(0.8, Math.min(1.3, at.finger)), size);
    setDraft({ from: held.from, to: to.point, hit: to.terminal });
  }
  function up(event: ReactPointerEvent<SVGSVGElement>) {
    pointers.current.delete(event.pointerId);
    const held = drag.current, at = locate(event.clientX, event.clientY);
    drag.current = null;
    setDraft(null);
    if (!held || held.kind === "pinch" || !at) return;
    if (held.kind === "part") {
      if (held.pressed) onOperate(changePart(latest.current, held.part.id, { on: false }));
      if (held.moved && onEdit) { if (JSON.stringify(latest.current) !== JSON.stringify(held.base)) onEdit(changePart(latest.current, held.part.id, held.pressed ? { on: false } : {}), held.base); onSelect?.(held.part.id); return; }
      if (!held.pressed) toggle(held.part);
      setPending(null); onSelect?.(held.part.id);
      return;
    }
    if (held.kind === "pan") { if (!held.moved) { setPending(null); onSelect?.(null); } return; }
    if (held.moved) { connect(held.from, snap(circuit, at.x, at.y, Math.max(0.8, Math.min(1.3, at.finger)), size).point); return; }
    // A tap on a wire chooses it; two taps on terminals connect them.
    if (held.kind === "line") { if (pending) connect(pending, held.from); else onSelect?.(held.id); return; }
    if (!pending) { setPending(held.from); onSelect?.(null); } else if (samePoint(pending, held.from)) setPending(null); else connect(pending, held.from);
  }
  function cancel(event: ReactPointerEvent<SVGSVGElement>) {
    pointers.current.delete(event.pointerId);
    const held = drag.current;
    drag.current = null; setDraft(null);
    if (held?.kind === "part") onOperate(held.pressed ? changePart(held.base, held.part.id, { on: false }) : held.base);
  }

  const ARROWS: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  function partKey(event: KeyboardEvent, part: Part) {
    const { key } = event, arrow = ARROWS[key];
    if (key === " " || key === "Enter") {
      event.preventDefault(); onSelect?.(part.id);
      if (part.kind === "taster") { if (!event.repeat) onOperate(changePart(circuit, part.id, { on: true })); } else if (key === " " || part.id === selected) toggle(part);
    } else if (onEdit && arrow) { event.preventDefault(); const next = placePart(circuit, part.id, { x: part.x + arrow[0], y: part.y + arrow[1] }, size); if (next) onEdit(next); }
    else if (onEdit && key.toLowerCase() === "r" && !event.ctrlKey && !event.metaKey) { const next = turnPart(circuit, part.id, size); if (next) onEdit(next); }
    else if (onEdit && (key === "Delete" || key === "Backspace")) { event.preventDefault(); onEdit(removeItem(circuit, part.id)); onSelect?.(null); }
  }
  const partKeyUp = (event: KeyboardEvent, part: Part) => { if (part.kind === "taster" && (event.key === " " || event.key === "Enter")) onOperate(changePart(circuit, part.id, { on: false })); };

  const { zoom } = view, width = (size.width + 1.4) / zoom, height = (size.height + 1.4) / zoom;
  const box = [view.x - width / 2, view.y - height / 2, width, height].map(value => value * STEP).join(" ");
  const points = (path: Point[]) => path.map(([x, y]) => `${x * STEP},${y * STEP}`).join(" ");
  const ghostFits = !!ghost && fits(circuit, { ...ghost, id: "" }, size);
  useEffect(() => { stage.current?.carry(ghost, ghostFits); }, [ghost, ghostFits, solid]);
  // Terminals are reachable by keyboard for the chosen part, and all of them while a wire waits for its other end.
  const reachable = editable ? circuit.parts.flatMap(part => part === chosen || pending ? terminalsOf(part).map((point, i) => ({ part, point, i })) : []) : [];
  return <div className="board-view">{solid && <canvas ref={canvas} aria-hidden="true" />}<svg ref={svg} className={"circuit-board" + (solid ? " is-solid" : !symbols && studio === undefined ? " is-waiting" : "") + (editable ? " is-editable" : "") + (pending ? " is-connecting" : "")} viewBox={box} role="group" aria-label={label}
    onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onKeyDown={event => { if (event.key === "Escape" && pending) { event.stopPropagation(); setPending(null); } }}>
    <PartDefs />
    {editable && !solid && <><defs><pattern id={id} width={STEP} height={STEP} patternUnits="userSpaceOnUse" x={-STEP / 2} y={-STEP / 2}><circle cx={STEP / 2} cy={STEP / 2} r={1.3} fill="var(--k-strong)" /></pattern></defs>
      <rect x={-2} y={-2} width={size.width * STEP + 4} height={size.height * STEP + 4} fill={`url(#${id})`} /></>}
    {circuit.wires.filter(wire => wire.id === selected).map(wire => nets.edges.filter(edge => edge.wireId === wire.id).map(edge => <polyline key={edge.id} points={points(edge.path)} className="cb-chosen-wire" />))}
    {nets.edges.map(edge => <g key={edge.id} data-edge={edge.id}><polyline points={points(edge.path)} className="cb-wire" /><polyline points={points(edge.path)} className="cb-pearls" /></g>)}
    {circuit.parts.map(part => <g key={part.id} transform={partTransform(part)}>
      {leadsOf(part, symbols).map((lead, i) => <g key={i} data-lead={part.id}><polyline points={lead.join(" ")} className="cb-wire" /><polyline points={lead.join(" ")} className="cb-pearls" /></g>)}
    </g>)}
    {nets.joints.map(([x, y]) => <circle key={`${x},${y}`} cx={x * STEP} cy={y * STEP} r={5.5} className="cb-joint" />)}
    {circuit.parts.map(part => <g key={part.id} data-part={part.id} data-kind={part.kind} transform={partTransform(part)} className={"cb-part" + (part.id === selected ? " is-chosen" : "")} tabIndex={0} role="button"
      aria-label={`${partTitle(part)} ${names.get(part.id)}${part.kind === "schalter" ? part.on ? ", geschlossen" : ", offen" : part.kind === "umschalter" ? part.on ? ", Kontakt 2" : ", Kontakt 1" : PART_INFO[part.kind].unit ? `, ${formatQuantity(partValue(part), PART_INFO[part.kind].unit!)}` : ""}`}
      aria-pressed={part.kind === "schalter" || part.kind === "umschalter" ? !!part.on : undefined} onKeyDown={event => partKey(event, part)} onKeyUp={event => partKeyUp(event, part)}>
      <rect className="cb-frame" x={solid ? -46 : -39} y={-36} width={solid ? 92 : 78} height={72} rx={16} /><PartBody part={part} symbols={symbols} solid={solid} />
    </g>)}
    {circuit.parts.map(part => <g key={part.id} data-name={part.id} aria-hidden="true"><PartLabel part={part} name={names.get(part.id)!} symbols={symbols} solid={solid} /></g>)}
    {editable && nets.points.map(([x, y], i) => <circle key={i} cx={x * STEP} cy={y * STEP} r={5} className="cb-end" />)}
    {ghost && !solid && <g transform={partTransform(ghost)} className={"cb-ghost" + (ghostFits ? "" : " is-blocked")}>{leadsOf({ ...ghost, id: "" }, symbols).map((lead, i) => <polyline key={i} points={lead.join(" ")} className="cb-wire" />)}<PartBody part={{ ...ghost, id: "" }} symbols={symbols} /></g>}
    {draft && <><polyline points={points(samePoint(draft.from, draft.to) ? [draft.from] : [draft.from, [draft.to[0], draft.from[1]], draft.to])} className="cb-draft" /><circle cx={draft.to[0] * STEP} cy={draft.to[1] * STEP} r={draft.hit ? 12 : 6} className="cb-target" /></>}
    {pending && <circle cx={pending[0] * STEP} cy={pending[1] * STEP} r={12} className="cb-target is-waiting" />}
    {reachable.map(({ part, point, i }) => <circle key={part.id + i} cx={point[0] * STEP} cy={point[1] * STEP} r={9} className="cb-key-end" role="button" tabIndex={0}
      aria-label={`${pending ? "Leitung verbinden mit" : "Leitung beginnen an"} ${names.get(part.id)} ${PART_INFO[part.kind].names?.[i] ?? `Anschluss ${i + 1}`}`}
      onKeyDown={event => { if (event.key !== "Enter" && event.key !== " ") return; event.preventDefault(); event.stopPropagation(); if (!pending) setPending(point); else if (samePoint(pending, point)) setPending(null); else connect(pending, point); }} />)}
  </svg></div>;
}

/** Adds a part from the box at a place on the board. */
export function dropPart(circuit: Circuit, kind: PartKind, [x, y]: Point, value: number | undefined, size: Size) { return addPart(circuit, { kind, x, y, turn: 0, ...(value && { value }) }, size); }

/** A circuit as a still picture. */
export function CircuitPicture({ circuit, size, className }: { circuit: Circuit; size: Size; className?: string }) {
  const nets = useMemo(() => netsOf(circuit), [circuit]);
  // The picture shows the circuit, not the empty table around it.
  const at = [...circuit.parts.flatMap(part => [[part.x, part.y] as Point, ...terminalsOf(part)]), ...nets.edges.flatMap(edge => edge.path)], xs = at.map(point => point[0]), ys = at.map(point => point[1]);
  const left = Math.min(...xs, size.width) - 1.5, right = Math.max(...xs, 0) + 1.5, top = Math.min(...ys, size.height) - 1.4, bottom = Math.max(...ys, 0) + 1.4;
  const frame = { left: left * STEP, top: top * STEP - 8, width: (right - left) * STEP, height: (bottom - top) * STEP };
  return <SolidPicture circuit={circuit} frame={frame} className={className}><svg className={className} viewBox={[left, top, right - left, bottom - top].map(value => value * STEP).join(" ")} aria-hidden="true">
    {nets.edges.map(edge => <polyline key={edge.id} points={edge.path.map(([x, y]) => `${x * STEP},${y * STEP}`).join(" ")} className="cb-wire" />)}
    {circuit.parts.map(part => <g key={part.id} transform={partTransform(part)}>{leadsOf(part, false).map((lead, i) => <polyline key={i} points={lead.join(" ")} className="cb-wire" />)}<PartBody part={part} symbols={false} /></g>)}
  </svg></SolidPicture>;
}
