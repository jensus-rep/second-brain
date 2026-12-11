"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Check, ChevronDown, Minus, Plus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { areaTimeline, EVENT_KINDS, mergeTimeline, type EventKind, type Timeline, type TimelineEvent, type TimelineBlock } from "@/lib/brain/content-blocks";
import { rootTopicId } from "@/lib/brain/areas";
import { useKnowledge } from "./knowledge-context";

const KIND_LABELS: Record<EventKind, string> = { politik: "Politik & Krieg", kultur: "Religion & Kultur", wissen: "Wissen & Technik", handel: "Handel & Wirtschaft" };
const KIND_SHORT: Record<EventKind, string> = { politik: "Politik", kultur: "Kultur", wissen: "Wissen", handel: "Handel" };
const KIND_HUES: Record<EventKind, number> = { politik: 2, kultur: 3, wissen: 0, handel: 1 };
const PRESETS: [string, number, number][] = [["3000–800 v. Chr.", -3050, -750], ["800 v.–500 n. Chr.", -850, 550], ["500–1300", 450, 1350], ["1300–1700", 1250, 1750], ["1700–1900", 1680, 1920], ["Seit 1900", 1890, 2030]];
const THIS_YEAR = new Date().getFullYear();
const MIN_SPAN = 30, HEAD = 70, LABEL = 34, TRACK = 22, ROW = 24, ROWS = 3, PHONE = 640;

type View = { start: number; span: number };
type Selection = { type: "event" | "bridge"; id: number } | null;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const fmt = (year: number) => year < 0 ? `${-year} v. Chr.` : year < 500 ? `${year} n. Chr.` : String(year);
const fmtTick = (year: number) => year === 0 ? "Zeitenwende" : year < 0 ? `${-year} v. Chr.` : String(year);
const phoneTick = (year: number) => year === 0 ? <b>0</b> : year < 0 ? <><b>{-year}</b><small>v. Chr.</small></> : <b>{year}</b>;
const fmtEnd = (year: number) => year >= THIS_YEAR ? "heute" : fmt(year);
function fmtEvent(event: TimelineEvent) {
  const prefix = event.approx ? "ca. " : "";
  if (!event.end) return prefix + fmt(event.year);
  if (event.year < 0 && event.end < 0) return `${prefix}${-event.year}–${-event.end} v. Chr.`;
  return `${prefix}${event.year < 0 ? fmt(event.year) : event.year}–${fmt(event.end)}`;
}
const endOf = (event: TimelineEvent) => event.end ?? event.year;
let measure: CanvasRenderingContext2D | null = null;
function textWidth(text: string, bold: boolean) {
  measure ??= document.createElement("canvas").getContext("2d");
  if (!measure) return text.length * 7.4;
  measure.font = `${bold ? 600 : 500} 13px Geist, Arial, sans-serif`;
  return measure.measureText(text).width;
}
function ticks(view: View, length: number, every: number) {
  const want = view.span / Math.max(length / every, 1);
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find(value => value >= want) ?? 2000;
  const result: number[] = [];
  for (let tick = Math.ceil(view.start / step) * step; tick <= view.start + view.span; tick += step) result.push(tick);
  return result;
}
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const clock = () => performance.now();

/** A timeline block inside a note: the whole Gebiet's timeline, opened on the regions of this note. */
export function TimelineInNote({ data, source }: { data: TimelineBlock; source: string }) {
  const knowledge = useKnowledge();
  const timeline = useMemo(() => {
    const workspace = knowledge?.workspace;
    const note = workspace?.notes.find(item => item.content.includes(source));
    const root = workspace && note ? rootTopicId(workspace.topics, note.topicId) : null;
    return (workspace && root ? areaTimeline(workspace.notes, workspace.topics, root) : null) ?? mergeTimeline([{ id: note?.id ?? "", content: "```zeitstrahl\n" + source + "\n```" }]);
  }, [knowledge?.workspace, source]);
  const focus = useMemo(() => data.regionen.map(region => region.id), [data.regionen]);
  return timeline ? <TimelineView timeline={timeline} focus={focus.length ? focus : undefined} /> : null;
}

/** Regions side by side along one time axis; the line marks what happened at the same time everywhere. */
export function TimelineView({ timeline, focus }: { timeline: Timeline; focus?: string[] }) {
  const knowledge = useKnowledge();
  const { lanes, periods, events, bridges, tracks } = timeline;
  const min = Math.floor((timeline.first - 60) / 100) * 100, max = Math.max(timeline.last, Math.min(THIS_YEAR, timeline.last + 50));
  const mains = useMemo(() => lanes.filter(lane => !lane.parent), [lanes]);
  const laneById = useMemo(() => new Map(lanes.map(lane => [lane.id, lane])), [lanes]);
  const mainOf = (id: string) => laneById.get(id)?.parent ?? id;
  // A note opens on the time of its own regions; the Gebiet page shows everything.
  const [view, setViewState] = useState<View>(() => {
    const own = new Set(focus ?? []);
    const years = own.size ? [...periods.filter(item => own.has(item.lane)).flatMap(item => [item.start, Math.min(item.end, THIS_YEAR)]), ...events.filter(item => own.has(item.lane)).map(item => item.year)] : [];
    if (!years.length) return { start: min, span: max - min };
    const first = Math.min(...years), last = Math.max(...years), pad = Math.max((last - first) * .06, 20);
    return { start: Math.max(min, first - pad), span: Math.min(max - min, last - first + 2 * pad) };
  });
  const [frac, setFrac] = useState(.5);
  const [active, setActive] = useState(() => new Set(focus?.length ? focus.map(id => laneById.get(id)?.parent ?? id) : mains.map(lane => lane.id)));
  const [open, setOpen] = useState(() => new Set(focus?.flatMap(id => laneById.get(id)?.parent ?? []) ?? []));
  const [kinds, setKinds] = useState(() => new Set<EventKind>(EVENT_KINDS));
  const [selected, setSelected] = useState<Selection>(null);
  const [pick, setPick] = useState<[string, string]>(() => {
    const first = focus?.[0] ?? mains[0]?.id ?? "";
    return [first, lanes.find(lane => lane.id !== first && !lane.parent)?.id ?? first];
  });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [outer, setOuter] = useState(0);
  const rootRef = useRef<HTMLElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const tween = useRef(0);
  const pointers = useRef(new Map<number, number>());
  const drag = useRef<{ mode: "pending" | "pan" | "pinch" | "line"; at?: number; start?: number; distance?: number; span?: number; year?: number; id?: number } | null>(null);

  // The whole block decides the layout; the plot alone would flip back and forth when the region column comes and goes.
  const phone = outer > 0 && outer < PHONE;
  const length = phone ? size.height : size.width;
  const fit = (next: View): View => { const span = clamp(next.span, MIN_SPAN, max - min); return { span, start: clamp(next.start, min, max - span) }; };
  const setView = (update: (current: View) => View) => { cancelAnimationFrame(tween.current); setViewState(current => fit(update(current))); };
  function goTo(target: View) {
    const to = fit(target), from = view;
    cancelAnimationFrame(tween.current);
    if (reducedMotion()) { setViewState(to); return; }
    const begin = clock();
    const step = (time: number) => {
      const progress = clamp((time - begin) / 420, 0, 1), eased = 1 - Math.pow(1 - progress, 3);
      setViewState({ span: Math.exp(Math.log(from.span) + (Math.log(to.span) - Math.log(from.span)) * eased), start: from.start + (to.start - from.start) * eased });
      if (progress < 1) tween.current = requestAnimationFrame(step);
    };
    tween.current = requestAnimationFrame(step);
  }
  const zoomBy = (factor: number) => { const year = view.start + frac * view.span, span = view.span * factor; goTo({ start: year - frac * span, span }); };

  useLayoutEffect(() => {
    const plot = plotRef.current, root = rootRef.current;
    if (!plot || !root) return;
    const update = () => { setSize({ width: plot.clientWidth, height: plot.clientHeight }); setOuter(root.clientWidth); };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(plot);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const plot = plotRef.current;
    if (!plot) return;
    // Wheel and pinch zoom must not scroll the page, so this listener cannot be passive.
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = plot.getBoundingClientRect(), vertical = (rootRef.current?.clientWidth ?? box.width) < PHONE;
      const at = vertical ? event.clientY - box.top : event.clientX - box.left, along = vertical ? box.height : box.width;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY) && !vertical) { setView(current => ({ ...current, start: current.start + event.deltaX / along * current.span })); return; }
      const factor = Math.exp(event.deltaY * (event.ctrlKey ? .012 : .0016));
      setView(current => { const year = current.start + at / along * current.span, span = current.span * factor; return { start: year - at / along * span, span }; });
    };
    plot.addEventListener("wheel", wheel, { passive: false });
    return () => { plot.removeEventListener("wheel", wheel); cancelAnimationFrame(tween.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [min, max]);

  const coordinate = (event: ReactPointerEvent) => { const box = event.currentTarget.getBoundingClientRect(); return phone ? event.clientY - box.top : event.clientX - box.left; };
  const capture = (event: ReactPointerEvent, id: number) => { try { event.currentTarget.setPointerCapture(id); } catch { /* pointer already gone */ } };
  function pointerDown(event: ReactPointerEvent) {
    if (event.button) return;
    cancelAnimationFrame(tween.current);
    const at = coordinate(event);
    pointers.current.set(event.pointerId, at);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      for (const id of pointers.current.keys()) capture(event, id);
      drag.current = { mode: "pinch", distance: Math.max(Math.abs(a - b), 20), span: view.span, year: view.start + (a + b) / 2 / length * view.span };
      return;
    }
    if ((event.target as HTMLElement).closest(".tl-line")) { capture(event, event.pointerId); event.preventDefault(); drag.current = { mode: "line" }; return; }
    drag.current = { mode: "pending", at, start: view.start, id: event.pointerId };
  }
  function pointerMove(event: ReactPointerEvent) {
    const state = drag.current;
    if (!state || !pointers.current.has(event.pointerId)) return;
    const at = coordinate(event);
    pointers.current.set(event.pointerId, at);
    if (state.mode === "pinch" && pointers.current.size > 1) {
      const [a, b] = [...pointers.current.values()], span = state.span! * state.distance! / Math.max(Math.abs(a - b), 20);
      setView(() => ({ start: state.year! - (a + b) / 2 / length * span, span }));
    } else if (state.mode === "line") setFrac(clamp(at / length, .01, .99));
    else {
      if (state.mode === "pending" && Math.abs(at - state.at!) > 4) { state.mode = "pan"; capture(event, state.id!); }
      if (state.mode === "pan") setView(current => ({ ...current, start: state.start! - (at - state.at!) / length * current.span }));
    }
  }
  function pointerUp(event: ReactPointerEvent) { pointers.current.delete(event.pointerId); if (!pointers.current.size) drag.current = null; }
  function keyDown(event: ReactKeyboardEvent) {
    if (event.target !== event.currentTarget) return;
    const step = view.span * .08;
    const action = ({ ArrowLeft: () => goTo({ ...view, start: view.start - step }), ArrowUp: () => goTo({ ...view, start: view.start - step }), ArrowRight: () => goTo({ ...view, start: view.start + step }), ArrowDown: () => goTo({ ...view, start: view.start + step }), "+": () => zoomBy(.7), "=": () => zoomBy(.7), "-": () => zoomBy(1.4) } as Record<string, () => void>)[event.key];
    if (action) { event.preventDefault(); action(); }
  }

  const shownLanes = phone ? pick.map(id => laneById.get(id)!).filter(Boolean)
    : mains.filter(lane => active.has(lane.id)).flatMap(lane => [lane, ...lanes.filter(part => part.parent === lane.id && open.has(lane.id))]);
  const limit = view.span > 2200 ? 1 : view.span > 700 ? 2 : 3;
  const eventsIn = (lane: string) => events.filter(event => event.lane === lane && kinds.has(event.kind) && event.rank <= limit && endOf(event) >= view.start && event.year <= view.start + view.span).sort((a, b) => a.rank - b.rank || a.year - b.year);
  const laneHeight = (id: string) => LABEL + (tracks[id] ?? 1) * TRACK + 4 + ROWS * ROW + 8;
  const geometry = new Map<string, { top: number; height: number }>();
  let plotHeight = HEAD;
  if (!phone) for (const lane of shownLanes) { geometry.set(lane.id, { top: plotHeight, height: laneHeight(lane.id) }); plotHeight += laneHeight(lane.id); }
  const x = (year: number) => (year - view.start) / view.span * length;
  const now = Math.round(view.start + frac * view.span) || 1;
  const near = Math.round(Math.max(4, view.span * .04));
  const distance = (event: TimelineEvent, year: number) => year >= event.year && year <= endOf(event) ? 0 : Math.min(Math.abs(event.year - year), Math.abs(endOf(event) - year));
  const selectedEvent = selected?.type === "event" ? events[selected.id] : null;
  const selectedBridge = selected?.type === "bridge" ? bridges[selected.id] : null;
  const isSelected = (type: "event" | "bridge", id: number) => selected?.type === type && selected.id === id;
  const openEvent = (id: number) => setSelected({ type: "event", id });

  function renderLane(laneId: string, offset: number, horizontal: boolean, column: number) {
    const items: React.ReactNode[] = [];
    for (const period of periods) {
      if (period.lane !== laneId || x(period.end) < 0 || x(period.start) > length) continue;
      const a = Math.max(x(period.start), -3), b = Math.min(x(period.end), length + 3), extent = b - a;
      if (extent < 2) continue;
      const style = horizontal ? { left: a + 1, width: Math.max(extent - 2, 1), top: offset + period.track * TRACK } : { left: offset + 6 + period.track * 9, top: a + 1, height: Math.max(extent - 2, 1) };
      items.push(<button key={`p${period.name}${period.start}`} type="button" className={"tl-period" + (period.track % 2 ? " is-alt" : "") + (!horizontal && period.start <= now && period.end >= now ? " is-now" : "")} style={style} title={`${period.name}: ${fmt(period.start)} bis ${fmtEnd(period.end)}`}
        onClick={() => { const end = Math.min(period.end, max), span = Math.max((end - period.start) * 1.24, MIN_SPAN); goTo({ start: (period.start + end) / 2 - span / 2, span }); }} aria-label={horizontal ? undefined : `${period.name}, ${fmt(period.start)} bis ${fmtEnd(period.end)}`}>{horizontal && extent > 34 ? period.name : ""}</button>);
    }
    if (horizontal) {
      const rows: [number, number][][] = Array.from({ length: ROWS }, () => []), base = offset + (tracks[laneId] ?? 1) * TRACK + 4;
      for (const event of eventsIn(laneId)) {
        const start = Math.max(x(event.year), 2), end = x(endOf(event)), width = textWidth(event.title, event.rank === 1) + 22;
        if (x(event.year) > length + 4) continue;
        let a = start - 4, b = start + width, flip = false;
        if (b > length) { a = start - width + 8; b = start + 8; flip = true; }
        if (event.end) b = Math.max(b, Math.min(end, length));
        const row = rows.findIndex(taken => taken.every(([p, q]) => b < p || a > q));
        const label = `${event.title}, ${fmtEvent(event)}`, hue = KIND_HUES[event.kind], chosen = isSelected("event", event.id) ? " is-selected" : "";
        if (row < 0) { items.push(<button key={`e${event.id}`} type="button" className={"tl-event is-minor" + chosen} data-hue={hue} style={{ left: start - 6, top: base + ROWS * ROW - 13 }} title={label} aria-label={label} onClick={() => openEvent(event.id)} />); continue; }
        rows[row].push([a, b]);
        const top = base + row * ROW;
        if (event.end) items.push(<i key={`s${event.id}`} className="tl-span" data-hue={hue} style={{ left: start, width: Math.max(Math.min(end, length) - start, 2), top: top + 19 }} />);
        items.push(<button key={`e${event.id}`} type="button" className={"tl-event" + (event.rank === 1 ? " is-top" : "") + (flip ? " is-flip" : "") + chosen} data-hue={hue}
          style={flip ? { right: length - start - 8, top } : { left: start - 4, top }} title={fmtEvent(event)} aria-label={label} onClick={() => openEvent(event.id)}><span>{event.title}</span></button>);
      }
    } else {
      const width = (size.width - 44) / 2, left = offset + 6 + (tracks[laneId] ?? 1) * 9 + 5, taken: [number, number][] = [];
      for (const event of eventsIn(laneId)) {
        const at = x(event.year), top = Math.max(at - 8, 2), bottom = top + 36;
        if (at > length + 4) continue;
        const label = `${event.title}, ${fmtEvent(event)}`, hue = KIND_HUES[event.kind], chosen = isSelected("event", event.id) ? " is-selected" : "";
        if (!taken.every(([p, q]) => bottom < p || top > q) || bottom > length + 20) { items.push(<button key={`e${event.id}`} type="button" className={"tl-event is-minor" + chosen} data-hue={hue} style={{ left, top: at - 6 }} aria-label={label} onClick={() => openEvent(event.id)} />); continue; }
        taken.push([top, bottom]);
        items.push(<button key={`e${event.id}`} type="button" className={"tl-event is-wrap" + (event.rank === 1 ? " is-top" : "") + chosen} data-hue={hue} style={{ left, top, width: width - (left - offset) - 6 }} aria-label={label} onClick={() => openEvent(event.id)}><span>{event.title}</span></button>);
      }
      void column;
    }
    return items;
  }

  // Bridges: dashed curves from a label at the top through the regions they connect.
  const bridgeLayer = !phone && (() => {
    const pills: [number, number][][] = [[], []];
    const paths: React.ReactNode[] = [], tags: React.ReactNode[] = [];
    for (const bridge of bridges) {
      // Points sit between the epochs and the events of a lane, so lines never cross event labels.
      const points = bridge.points.filter(([lane]) => geometry.has(lane)).map(([lane, year]) => ({ x: x(year), y: geometry.get(lane)!.top + LABEL + (tracks[lane] ?? 1) * TRACK + 1 }));
      if (points.length < 2 || Math.max(...points.map(p => p.x)) < 0 || Math.min(...points.map(p => p.x)) > length) continue;
      const chosen = isSelected("bridge", bridge.id), width = textWidth(bridge.title, false) + 22, left = clamp(points[0].x - width / 2, 2, Math.max(2, length - width - 2));
      const row = pills.findIndex(taken => taken.every(([p, q]) => left + width + 6 < p || left - 6 > q));
      let from = HEAD - 4;
      if (row >= 0) { pills[row].push([left, left + width]); from = 26 + row * 22 + 20; tags.push(<button key={bridge.id} type="button" className={"tl-bridge" + (chosen ? " is-selected" : "")} style={{ left, top: 26 + row * 22 }} onClick={() => setSelected({ type: "bridge", id: bridge.id })}>{bridge.title}</button>); }
      if (!chosen && view.span > 1600) continue;
      let d = `M ${points[0].x} ${from}`, px = points[0].x, py = from;
      for (const point of points) { const middle = (py + point.y) / 2; d += ` C ${px} ${middle}, ${point.x} ${middle}, ${point.x} ${point.y}`; px = point.x; py = point.y; }
      paths.push(<path key={`b${bridge.id}`} d={d} className={chosen ? "is-selected" : undefined} />);
      points.forEach((point, index) => paths.push(<circle key={`b${bridge.id}-${index}`} cx={point.x} cy={point.y} r={3.5} />));
    }
    return <><svg className="tl-bridges" width={length} height={plotHeight} aria-hidden="true">{paths}</svg>{tags}</>;
  })();

  const ranges: [string, number, number][] = [["Alles", min, max], ...PRESETS.filter(([, a, b]) => b > min && a < max && b - a < max - min)];
  const showing = (a: number, b: number) => { const target = fit({ start: a, span: b - a }); return Math.abs(target.start - view.start) < 1 && Math.abs(target.span - view.span) < 1; };
  const regionNames = (lane: string) => laneById.get(lane)?.name ?? lane;
  const sameTime = selectedEvent ? events.filter(item => item.lane !== selectedEvent.lane && distance(item, selectedEvent.year) <= Math.max(10, Math.min(view.span * .05, 60))).sort((a, b) => a.rank - b.rank || Math.abs(a.year - selectedEvent.year) - Math.abs(b.year - selectedEvent.year)).slice(0, 4) : [];
  const openNote = (id: string) => knowledge?.openNote(id);

  return <section ref={rootRef} className={"timeline" + (phone ? " is-phone" : "")} aria-label="Zeitstrahl">
    <div className="tl-controls">
      <div className="tl-toolbar">
        <div className="tl-segments" role="group" aria-label="Zeitraum">{ranges.map(([label, a, b]) => <button key={label} type="button" aria-pressed={showing(a, b)} onClick={() => goTo({ start: a, span: b - a })}>{label}</button>)}</div>
        <div className="tl-tools">
          {!phone && mains.length > 1 && <Popover><PopoverTrigger asChild><Button variant="outline" size="sm" className="tl-regions-trigger">Regionen{active.size < mains.length && <b>{active.size}</b>}<ChevronDown size={15} /></Button></PopoverTrigger>
            <PopoverContent align="end" className="tl-regions">{mains.map(lane => <button key={lane.id} type="button" aria-pressed={active.has(lane.id)} onClick={() => setActive(current => { const next = new Set(current); if (next.has(lane.id) && next.size > 1) next.delete(lane.id); else next.add(lane.id); return next; })}><span>{active.has(lane.id) && <Check size={15} />}</span>{lane.name}</button>)}</PopoverContent></Popover>}
          <span className="tl-zoom"><Button variant="outline" size="icon" aria-label="Zeit stauchen" onClick={() => zoomBy(1.6)}><Minus size={16} /></Button><Button variant="outline" size="icon" aria-label="Zeit auseinanderziehen" onClick={() => zoomBy(.62)}><Plus size={16} /></Button></span>
        </div>
      </div>
      <div className="tl-kinds" role="group" aria-label="Arten von Ereignissen">{EVENT_KINDS.map(kind => <button key={kind} type="button" data-hue={KIND_HUES[kind]} aria-label={KIND_LABELS[kind]} aria-pressed={kinds.has(kind)} onClick={() => setKinds(current => { const next = new Set(current); if (next.has(kind) && next.size > 1) next.delete(kind); else next.add(kind); return next; })}><i />{phone ? KIND_SHORT[kind] : KIND_LABELS[kind]}</button>)}</div>
    </div>

    <div className="tl-stage">
      {phone && <div className="tl-pick">{pick.map((id, index) => <label key={index}>
        <span className="tl-pick-name"><select aria-label={index ? "Rechte Region" : "Linke Region"} value={id} onChange={event => setPick(current => { const next = [...current] as [string, string]; next[index] = event.target.value; return next; })}>{lanes.map(lane => <option key={lane.id} value={lane.id}>{lane.name}</option>)}</select><ChevronDown size={15} aria-hidden /></span>
        <small>{periods.filter(period => period.lane === id && period.start <= now && period.end >= now).map(period => period.name).join(" · ") || "\u00a0"}</small>
      </label>)}</div>}
      <div ref={plotRef} className="tl-plot" style={phone ? undefined : { height: plotHeight }} tabIndex={0} aria-label="Zeitstrahl. Pfeiltasten gehen durch die Zeit, Plus und Minus zoomen."
        onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onKeyDown={keyDown}>
        {size.width > 0 && <>
          {ticks(view, length, phone ? 72 : 112).filter(tick => x(tick) > (phone ? 8 : 26) && x(tick) < length - (phone ? 8 : 26)).map(tick => <span key={tick}><i className="tl-grid" style={phone ? { top: x(tick) } : { left: x(tick) }} /><span className="tl-tick" style={phone ? { top: x(tick) } : { left: x(tick) }}>{phone ? phoneTick(tick) : fmtTick(tick)}</span></span>)}
          {phone ? shownLanes.map((lane, index) => { const offset = 44 + index * (size.width - 44) / 2; return <div key={lane.id + index}><i className="tl-rule" style={{ left: offset }} />{renderLane(lane.id, offset, false, index)}</div>; })
            : shownLanes.map(lane => { const g = geometry.get(lane.id)!; return <div key={lane.id}><i className={"tl-lane" + (lane.parent ? " is-part" : "")} style={{ top: g.top, height: g.height }} />{renderLane(lane.id, g.top + LABEL, true, 0)}</div>; })}
          {bridgeLayer}
          {!phone && shownLanes.map(lane => { const g = geometry.get(lane.id)!, parts = lanes.filter(part => part.parent === lane.id); return <div key={"h" + lane.id} className={"tl-lane-head" + (lane.parent ? " is-part" : "")} style={{ top: g.top }}>
            <strong>{lane.name}</strong>
            {parts.length > 0 && <button type="button" aria-expanded={open.has(lane.id)} aria-label={`Teilregionen von ${lane.name}`} onPointerDown={event => event.stopPropagation()} onClick={() => setOpen(current => { const next = new Set(current); if (!next.delete(lane.id)) next.add(lane.id); return next; })}>{open.has(lane.id) ? <Minus size={13} /> : <Plus size={13} />}{parts.map(part => part.name).join(", ")}</button>}
          </div>; })}
          <div className="tl-line" style={phone ? { top: frac * length } : { left: frac * length }} title="Linie ziehen"><b>{fmt(now)}</b></div>
        </>}
      </div>
      {(selectedEvent || selectedBridge) && <aside className="tl-detail" aria-live="polite" onKeyDown={event => { if (event.key === "Escape") setSelected(null); }}>
        <button type="button" className="tl-close" aria-label="Schließen" onClick={() => setSelected(null)}><X size={16} /></button>
        {selectedEvent ? <>
          <p className="tl-meta"><i data-hue={KIND_HUES[selectedEvent.kind]} />{regionNames(selectedEvent.lane)} · {KIND_LABELS[selectedEvent.kind]}</p>
          <h3>{selectedEvent.title}</h3>
          <p className="tl-date">{fmtEvent(selectedEvent)}</p>
          {selectedEvent.text && <p>{selectedEvent.text}</p>}
          {selectedEvent.why && <div><h4>Warum das wichtig ist</h4><p>{selectedEvent.why}</p></div>}
          {sameTime.length > 0 && <div><h4>Zur selben Zeit woanders</h4><ul>{sameTime.map(item => <li key={item.id}><button type="button" onClick={() => openEvent(item.id)}>{item.title}</button> <span>{regionNames(item.lane)}, {fmtEvent(item)}</span></li>)}</ul></div>}
          <div className="tl-actions"><Button variant="outline" size="sm" onClick={() => { const span = Math.min(view.span, 200); goTo({ start: selectedEvent.year - frac * span, span }); }}>Hier hinzoomen</Button>{knowledge && <Button variant="outline" size="sm" onClick={() => openNote(selectedEvent.noteId)}>Eintrag öffnen</Button>}</div>
        </> : selectedBridge && <>
          <p className="tl-meta">Verbindung</p>
          <h3>{selectedBridge.title}</h3>
          {selectedBridge.text && <p>{selectedBridge.text}</p>}
          <ul>{selectedBridge.points.map(([lane, year], index) => <li key={index}>{regionNames(lane)} <span>ca. {fmt(year)}</span></li>)}</ul>
        </>}
      </aside>}
    </div>

    <div className="tl-mini" role="group" aria-label="Überblick über die ganze Zeit" onPointerDown={event => {
      const box = event.currentTarget.getBoundingClientRect(), year = min + clamp((event.clientX - box.left) / box.width, 0, 1) * (max - min);
      setView(current => ({ ...current, start: year - current.span / 2 }));
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    }} onPointerMove={event => { if (event.buttons !== 1) return; const box = event.currentTarget.getBoundingClientRect(), year = min + clamp((event.clientX - box.left) / box.width, 0, 1) * (max - min); setView(current => ({ ...current, start: year - current.span / 2 })); }}>
      {events.filter(event => event.rank === 1).map(event => <i key={event.id} data-hue={KIND_HUES[event.kind]} style={{ left: `${(event.year - min) / (max - min) * 100}%` }} />)}
      <b style={{ left: `${(view.start - min) / (max - min) * 100}%`, width: `max(10px, ${view.span / (max - min) * 100}%)` }} />
      <span>{fmt(min)}</span><span>{fmtEnd(max)}</span>
    </div>

    <section className="tl-now" aria-label="Was gleichzeitig geschah">
      <h3>Um {fmt(now)}</h3>
      <div className="tl-now-grid">{(phone ? shownLanes : shownLanes.filter(lane => !lane.parent || open.has(mainOf(lane.id)))).map((lane, index) => {
        const eras = periods.filter(period => period.lane === lane.id && period.start <= now && period.end >= now).map(period => period.name).join(" · ");
        const list = events.filter(event => event.lane === lane.id && kinds.has(event.kind) && distance(event, now) <= near).sort((a, b) => a.rank - b.rank || distance(a, now) - distance(b, now)).slice(0, 3).sort((a, b) => a.year - b.year);
        return <article key={lane.id + index}><h4>{lane.name}</h4><p>{eras || "keine Epoche eingetragen"}</p>
          {list.length > 0 && <ul>{list.map(event => <li key={event.id}><span>{event.approx ? "ca. " : ""}{event.year < 0 ? `${-event.year} v.` : event.year}</span><button type="button" onClick={() => openEvent(event.id)}>{event.title}</button></li>)}</ul>}
        </article>;
      })}</div>
    </section>
  </section>;
}
