"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Check, ChevronDown, ChevronRight, Columns2, List, Minus, Plus, SlidersHorizontal } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { EVENT_KINDS, mergeTimeline, type EventKind, type TimelineBlock } from "@/lib/brain/content-blocks";
import { rootTopicId } from "@/lib/brain/areas";
import { areaHistory, endOf, formatEnd, formatEvent, formatYear, historyOf, type History, type Moment } from "@/lib/brain/history";
import { Chronicle } from "./chronicle";
import { useKnowledge } from "./knowledge-context";
import { KIND_HUES, KIND_LABELS, KindFilter, MomentCard, MomentSheet, useTrail } from "./moment";

const PRESETS: [string, number, number][] = [["3000–800 v. Chr.", -3050, -750], ["800 v.–500 n. Chr.", -850, 550], ["500–1300", 450, 1350], ["1300–1700", 1250, 1750], ["1700–1900", 1680, 1920], ["Seit 1900", 1890, 2030]];
const THIS_YEAR = new Date().getFullYear();
const MIN_SPAN = 30, LABEL = 36, TRACK = 22, PHONE = 640;

type View = { start: number; span: number };
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const fmtTick = (year: number) => year === 0 ? "Zeitenwende" : year < 0 ? `${-year} v. Chr.` : String(year);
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
  const { history, noteId } = useMemo(() => {
    const workspace = knowledge?.workspace;
    const note = workspace?.notes.find(item => item.content.includes(source));
    const root = workspace && note ? rootTopicId(workspace.topics, note.topicId) : null;
    const known = workspace && root ? areaHistory(workspace.notes, workspace.topics, root) : null;
    if (known) return { history: known, noteId: note?.id };
    const own = mergeTimeline([{ id: note?.id ?? "", content: "```zeitstrahl\n" + source + "\n```" }]);
    return { history: own && historyOf(own, workspace?.notes ?? []), noteId: note?.id };
  }, [knowledge?.workspace, source]);
  const focus = useMemo(() => data.regionen.map(region => region.id), [data.regionen]);
  return history ? <TimelineView history={history} focus={focus.length ? focus : undefined} noteId={noteId} /> : null;
}

type TimelineProps = { history: History; focus?: string[]; noteId?: string; standalone?: boolean };
/** The timeline of a Gebiet: regions along one axis where there is room, otherwise a chronicle to scroll through. */
export function TimelineView({ standalone = false, ...props }: TimelineProps) {
  const rootRef = useRef<HTMLElement>(null);
  const [room, setRoom] = useState<{ phone: boolean; short: boolean; width: number } | null>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const update = () => {
      const width = root.clientWidth, short = standalone && window.innerHeight <= 500, phone = width < (short ? 500 : PHONE);
      if (width) setRoom(current => current?.width === width && current.short === short ? current : { width, short, phone });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(root);
    window.addEventListener("resize", update);
    return () => { observer.disconnect(); window.removeEventListener("resize", update); };
  }, [standalone]);
  return <section ref={rootRef} className={"timeline" + (room?.phone ? " is-phone" : "") + (standalone ? " is-standalone" : "")} aria-label="Zeitstrahl">
    {room && (room.phone ? <Chronicle {...props} standalone={standalone} /> : <TimelinePlot {...props} standalone={standalone} outer={room.width} short={room.short} />)}
  </section>;
}

/** Regions side by side along one time axis; the line marks what happened at the same time everywhere. */
function TimelinePlot({ history, focus, noteId, standalone, outer, short }: TimelineProps & { standalone: boolean; outer: number; short: boolean }) {
  const { lanes, periods, events, bridges, tracks } = history.timeline, { timeline, moments } = history;
  const min = Math.floor((timeline.first - 60) / 100) * 100, max = Math.max(timeline.last, Math.min(THIS_YEAR, timeline.last + 50));
  const mains = useMemo(() => lanes.filter(lane => !lane.parent), [lanes]);
  const laneById = useMemo(() => new Map(lanes.map(lane => [lane.id, lane])), [lanes]);
  // A note opens on the time of its own regions; the Gebiet page shows everything.
  const [view, setViewState] = useState<View>(() => {
    const own = new Set(focus ?? []);
    const years = own.size ? [...periods.filter(item => own.has(item.lane)).flatMap(item => [item.start, Math.min(item.end, THIS_YEAR)]), ...events.filter(item => own.has(item.lane)).map(item => item.year)] : [];
    if (!years.length) return { start: min, span: max - min };
    const first = Math.min(...years), last = Math.max(...years), pad = Math.max((last - first) * .06, 20);
    const span = Math.min(max - min, last - first + 2 * pad);
    return { start: clamp(first - pad, min, max - span), span };
  });
  const [frac, setFrac] = useState(.5);
  const [active, setActive] = useState(() => new Set(focus?.length ? focus.map(id => laneById.get(id)?.parent ?? id) : mains.map(lane => lane.id)));
  const [open, setOpen] = useState(() => new Set(focus?.flatMap(id => laneById.get(id)?.parent ?? []) ?? []));
  const [kinds, setKinds] = useState(() => new Set<EventKind>(EVENT_KINDS));
  const trail = useTrail(), selected = trail.current;
  const [list, setList] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [single, setSingle] = useState<string | null>(null);
  const [regionsOpen, setRegionsOpen] = useState(false);
  const singleRegion = single === null ? undefined : laneById.get(single);
  const [size, setSize] = useState(0);
  const plotRef = useRef<HTMLDivElement>(null);
  const tween = useRef(0);
  const pointers = useRef(new Map<number, number>());
  const drag = useRef<{ mode: "pending" | "pan" | "pinch" | "line"; at?: number; start?: number; distance?: number; span?: number; year?: number; id?: number } | null>(null);

  const sheet = !standalone || short, length = size;
  const zoomed = view.span < max - min - .01;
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
    const plot = plotRef.current;
    if (!plot) return;
    const update = () => setSize(plot.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(plot);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const plot = plotRef.current;
    if (!plot) return;
    // Let normal wheel movement reach the region list, reader or document.
    const wheel = (event: WheelEvent) => {
      const box = plot.getBoundingClientRect();
      const at = event.clientX - box.left, along = box.width;
      if (!along) return;
      if (!event.ctrlKey && !event.metaKey) {
        if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
          event.preventDefault();
          setView(current => ({ ...current, start: current.start + event.deltaX / along * current.span }));
        }
        return;
      }
      event.preventDefault();
      const factor = Math.exp(event.deltaY * .012);
      setView(current => { const year = current.start + at / along * current.span, span = current.span * factor; return { start: year - at / along * span, span }; });
    };
    plot.addEventListener("wheel", wheel, { passive: false });
    return () => { plot.removeEventListener("wheel", wheel); cancelAnimationFrame(tween.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [min, max]);

  const coordinate = (event: ReactPointerEvent) => { return event.clientX - event.currentTarget.getBoundingClientRect().left; };
  const capture = (event: ReactPointerEvent, id: number) => { try { event.currentTarget.setPointerCapture(id); } catch { /* pointer already gone */ } };
  function pointerDown(event: ReactPointerEvent) {
    if (event.button || !length) return;
    cancelAnimationFrame(tween.current);
    const at = coordinate(event);
    pointers.current.set(event.pointerId, at);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      for (const id of pointers.current.keys()) capture(event, id);
      drag.current = { mode: "pinch", distance: Math.max(Math.abs(a - b), 20), span: view.span, year: view.start + (a + b) / 2 / length * view.span };
      return;
    }
    if ((event.target as HTMLElement).closest(".tl-handle")) { capture(event, event.pointerId); event.preventDefault(); drag.current = { mode: "line" }; return; }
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
    } else if (state.mode === "line") setFrac(clamp(at / length, 0, 1));
    else {
      if (state.mode === "pending" && Math.abs(at - state.at!) > 4) { state.mode = "pan"; capture(event, state.id!); }
      if (state.mode === "pan") setView(current => ({ ...current, start: state.start! - (at - state.at!) / length * current.span }));
    }
  }
  function pointerUp(event: ReactPointerEvent) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size === 0 || drag.current?.mode === "pinch") drag.current = null;
  }
  function keyDown(event: ReactKeyboardEvent) {
    if (event.target !== event.currentTarget) return;
    const step = view.span * .08;
    const action = ({ ArrowLeft: () => goTo({ ...view, start: view.start - step }), ArrowUp: () => goTo({ ...view, start: view.start - step }), ArrowRight: () => goTo({ ...view, start: view.start + step }), ArrowDown: () => goTo({ ...view, start: view.start + step }), "+": () => zoomBy(.7), "=": () => zoomBy(.7), "-": () => zoomBy(1.4) } as Record<string, () => void>)[event.key];
    if (action) { event.preventDefault(); action(); }
  }

  const shownLanes = singleRegion ? [singleRegion] : mains.filter(lane => active.has(lane.id)).flatMap(lane => [lane, ...lanes.filter(part => part.parent === lane.id && open.has(lane.id))]);
  const laneIds = new Set(shownLanes.map(lane => lane.id));
  const limit = view.span > 2200 ? 1 : view.span > 700 ? 2 : 3;
  // People and turning points with a picture show up earlier than other events of their rank.
  const fits = (moment: Moment) => moment.event.rank <= limit || moment.lead && !!moment.cover && moment.event.rank <= limit + 1;
  const eventsIn = (lane: string) => moments.filter(moment => { const { event } = moment; return event.lane === lane && kinds.has(event.kind) && fits(moment) && endOf(event) >= view.start && event.year <= view.start + view.span; }).sort((a, b) => a.event.rank - b.event.rank || a.event.year - b.event.year);
  const showDates = singleRegion && !short;
  const rowHeight = showDates ? 50 : 27;
  // Regions with more events get more rows; the number stays the same while moving through time.
  const rowsOf = (id: string) => clamp(Math.ceil(events.filter(event => event.lane === id).length / 18), 2, 4);
  const laneHeight = (id: string) => LABEL + (tracks[id] ?? 1) * TRACK + 4 + rowsOf(id) * rowHeight + 8;
  const geometry = new Map<string, { top: number; height: number }>();
  const head = bridges.some(bridge => bridge.points.filter(([id]) => laneIds.has(id)).length > 1) ? (short ? 52 : 74) : 32;
  let plotHeight = head;
  for (const lane of shownLanes) { geometry.set(lane.id, { top: plotHeight, height: laneHeight(lane.id) }); plotHeight += laneHeight(lane.id); }
  const x = (year: number) => (year - view.start) / view.span * length;
  const now = Math.round(view.start + frac * view.span) || 1;
  const near = Math.round(Math.max(4, view.span * .04));
  const isSelected = (type: "event" | "bridge", id: number) => selected?.type === type && selected.id === id;
  const showPanel = (next: Parameters<typeof trail.open>[0]) => {
    if (!selected) opener.current = document.activeElement as HTMLElement | null;
    trail.open(next);
  };
  const openEvent = (id: number) => showPanel({ type: "event", id });
  const isOpen = !!selected;
  function closePanel() {
    trail.close();
    if (!sheet) opener.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (isOpen && !sheet) panelRef.current?.focus({ preventScroll: true });
  }, [isOpen, sheet]);

  function renderLane(laneId: string, offset: number) {
    const items: React.ReactNode[] = [];
    for (const period of periods) {
      if (period.lane !== laneId || x(period.end) < 0 || x(period.start) > length) continue;
      const a = Math.max(x(period.start), -3), extent = Math.min(x(period.end), length + 3) - a;
      if (extent < 2) continue;
      items.push(<button key={`p${period.name}${period.start}`} type="button" className={"tl-period" + (period.track % 2 ? " is-alt" : "")} style={{ left: a + 1, width: Math.max(extent - 2, 1), top: offset + period.track * TRACK }} title={`${period.name}: ${formatYear(period.start)} bis ${formatEnd(period.end)}`}
        onClick={() => { const end = Math.min(period.end, max), span = Math.max((end - period.start) * 1.24, MIN_SPAN); goTo({ start: (period.start + end) / 2 - span / 2, span }); }}>{extent > 34 ? period.name : ""}</button>);
    }
    const rowCount = rowsOf(laneId), rows: [number, number][][] = Array.from({ length: rowCount }, () => []), base = offset + (tracks[laneId] ?? 1) * TRACK + 4;
    for (const moment of eventsIn(laneId)) {
      const { event } = moment, face = moment.lead && moment.portrait ? moment.cover : undefined;
      const start = clamp(x(event.year), 7, length - 8), end = x(endOf(event));
      const date = showDates ? formatEvent(event) : "";
      const width = Math.min(Math.max(textWidth(event.title, event.rank === 1), date ? textWidth(date, false) : 0) + 22 + (face ? showDates ? 32 : 16 : 0), length / 2);
      if (x(event.year) > length + 4) continue;
      let a = start - 4, b = start + width, flip = false;
      if (b > length) { a = start - width + 8; b = start + 8; flip = true; }
      if (event.end) b = Math.max(b, Math.min(end, length));
      const row = rows.findIndex(taken => taken.every(([p, q]) => b < p || a > q));
      const label = `${event.title}, ${formatEvent(event)}`, hue = KIND_HUES[event.kind], chosen = isSelected("event", event.id) ? " is-selected" : "";
      if (row < 0) {
        // Without room, people beyond the usual rank wait for the next zoom step.
        if (event.rank <= limit) items.push(<button key={`e${event.id}`} type="button" className={"tl-event is-minor" + chosen} data-hue={hue} style={{ left: start - 6, top: base + rowCount * rowHeight - 6 }} title={label} aria-label={label} onClick={() => openEvent(event.id)} />);
        continue;
      }
      rows[row].push([a, b]);
      const top = base + row * rowHeight;
      if (event.end) items.push(<i key={`s${event.id}`} className="tl-span" data-hue={hue} style={{ left: start, width: Math.max(Math.min(end, length) - start, 2), top: top + rowHeight - 5 }} />);
      items.push(<button key={`e${event.id}`} type="button" className={"tl-event" + (event.rank === 1 ? " is-top" : "") + (face ? " has-face" : "") + (flip ? " is-flip" : "") + chosen} data-hue={hue}
        style={{ ...(flip ? { right: length - start - 8 } : { left: start - 4 }), top, maxWidth: width }} title={label} aria-label={label} onClick={() => openEvent(event.id)}>
        {face && <img src={face.src} alt="" loading="lazy" decoding="async" />}<span>{event.title}{date && <small className="tl-event-date">{date}</small>}</span>
      </button>);
    }
    return items;
  }

  // Bridges: dashed curves from a label at the top through the regions they connect.
  const bridgeLayer = (() => {
    const pills: [number, number][][] = short ? [[]] : [[], []];
    const paths: React.ReactNode[] = [], tags: React.ReactNode[] = [];
    for (const bridge of bridges) {
      // Points sit between the epochs and the events of a lane, so lines never cross event labels.
      const points = bridge.points.filter(([lane]) => geometry.has(lane)).map(([lane, year]) => ({ x: x(year), y: geometry.get(lane)!.top + LABEL + (tracks[lane] ?? 1) * TRACK + 1 }));
      if (points.length < 2 || Math.max(...points.map(p => p.x)) < 0 || Math.min(...points.map(p => p.x)) > length) continue;
      const chosen = isSelected("bridge", bridge.id), width = textWidth(bridge.title, false) + 22, left = clamp(points[0].x - width / 2, 2, Math.max(2, length - width - 2));
      const row = pills.findIndex(taken => taken.every(([p, q]) => left + width + 6 < p || left - 6 > q));
      let from = head - 4;
      if (row >= 0) { pills[row].push([left, left + width]); from = 28 + row * 22 + 20; tags.push(<button key={bridge.id} type="button" className={"tl-bridge" + (chosen ? " is-selected" : "")} style={{ left, top: 28 + row * 22 }} onClick={() => showPanel({ type: "bridge", id: bridge.id })}>{bridge.title}</button>); }
      if (!chosen && view.span > 1600) continue;
      let d = `M ${points[0].x} ${from}`, px = points[0].x, py = from;
      for (const point of points) { const middle = (py + point.y) / 2; d += ` C ${px} ${middle}, ${point.x} ${middle}, ${point.x} ${point.y}`; px = point.x; py = point.y; }
      paths.push(<path key={`b${bridge.id}`} d={d} className={chosen ? "is-selected" : undefined} />);
      points.forEach((point, index) => paths.push(<circle key={`b${bridge.id}-${index}`} cx={point.x} cy={point.y} r={3.5} />));
    }
    return { paths, tags };
  })();

  const ranges: [string, number, number][] = [["Alles", min, max], ...PRESETS.filter(([, a, b]) => b > min && a < max && b - a < max - min)];
  const showing = (a: number, b: number) => { const target = fit({ start: a, span: b - a }); return Math.abs(target.start - view.start) < 1 && Math.abs(target.span - view.span) < 1; };
  const regionNames = (lane: string) => laneById.get(lane)?.name ?? lane;
  const currentRange = ranges.findIndex(([, a, b]) => showing(a, b));
  const chooseRange = (index: number) => {
    const [, start, end] = ranges[index];
    goTo({ start, span: end - start });
  };
  function showOnly(id: string | null) { setSingle(id); trail.close(); setRegionsOpen(false); }
  function toggleRegion(id: string) {
    setActive(current => {
      const next = new Set(current);
      if (!next.has(id)) next.add(id);
      else if (next.size > 1) next.delete(id);
      return next;
    });
    trail.close();
  }
  function focusEvent({ event }: Moment) {
    // A cross-reference can lead to a region outside the current comparison.
    if (!laneIds.has(event.lane)) {
      if (singleRegion) showOnly(event.lane);
      else {
        const parent = laneById.get(event.lane)?.parent;
        setActive(current => new Set(current).add(parent ?? event.lane));
        if (parent) setOpen(current => new Set(current).add(parent));
      }
    }
    if (!kinds.has(event.kind)) setKinds(current => new Set(current).add(event.kind));
    const span = Math.min(view.span, 200);
    setList(false);
    closePanel();
    const target = fit({ start: event.year - span / 2, span });
    setFrac((event.year - target.start) / target.span);
    goTo(target);
    requestAnimationFrame(() => {
      const plot = plotRef.current;
      plot?.focus({ preventScroll: true });
      plot?.querySelector<HTMLElement>(`[data-lane="${CSS.escape(event.lane)}"]`)?.scrollIntoView({ block: "nearest" });
    });
  }
  const listEvents = list ? moments.filter(({ event }) => laneIds.has(event.lane) && kinds.has(event.kind)
    && endOf(event) >= view.start && event.year <= view.start + view.span).sort((a, b) => a.event.year - b.event.year) : [];
  const listBridges = list && !singleRegion ? bridges.filter(bridge => bridge.points.some(([lane, year]) => laneIds.has(lane) && year >= view.start && year <= view.start + view.span)) : [];
  const marks = ticks(view, length, 112).filter(tick => x(tick) > 38 && x(tick) < length - 38);
  const overviewTitle = singleRegion ? "Ereignisse" : "Was gleichzeitig geschah";
  const card = { history, trail, lanes: shownLanes, kinds, noteId, showLabel: "Hier hinzoomen", onShow: focusEvent };
  const filters = <KindFilter kinds={kinds} onChange={setKinds} />;
  return <div className="tl-board" onKeyDown={event => { if (!sheet && selected && event.key === "Escape" && !event.defaultPrevented) closePanel(); }}>
    <div className="tl-controls">
      <div className="tl-toolbar">
        {outer < 1040 || short ? <label className="tl-range">
          <select aria-label="Zeitraum" value={currentRange} onChange={event => chooseRange(Number(event.target.value))}>
            <option value={-1} disabled>Eigener Zeitraum</option>
            {ranges.map(([label], index) => <option key={label} value={index}>{index === 0 ? "Alle Jahre" : label}</option>)}
          </select>
          <ChevronDown size={16} aria-hidden="true" />
        </label> : <div className="tl-segments" role="group" aria-label="Zeitraum">{ranges.map(([label], index) => <button key={label} type="button" aria-pressed={currentRange === index} onClick={() => chooseRange(index)}>{label}</button>)}</div>}
        <div className="tl-tools">
          {short && <Popover>
            <PopoverTrigger asChild><Button variant="outline" size="icon" aria-label="Ereignisse filtern" title="Farben und Filter"><SlidersHorizontal size={17} /></Button></PopoverTrigger>
            <PopoverContent align="end" className="tl-filters" collisionPadding={8}>{filters}</PopoverContent>
          </Popover>}
          {(mains.length > 1 || singleRegion) && <Popover open={regionsOpen} onOpenChange={setRegionsOpen}>
            <PopoverTrigger asChild><Button variant="outline" size="sm" className="tl-regions-trigger">Regionen{(singleRegion || active.size < mains.length) && <b>{singleRegion ? 1 : active.size}</b>}<ChevronDown size={15} /></Button></PopoverTrigger>
            <PopoverContent align="end" collisionPadding={10} className="tl-regions">
              {singleRegion && <button type="button" className="tl-restore" onClick={() => showOnly(null)}><Columns2 size={16} />Vergleich wiederherstellen</button>}
              {(singleRegion ? lanes : mains).map(lane => {
                const checked = singleRegion ? singleRegion.id === lane.id : active.has(lane.id);
                return <div key={lane.id} className="tl-region-row">
                  <button type="button" aria-pressed={checked} onClick={() => singleRegion ? showOnly(lane.id) : toggleRegion(lane.id)}>
                    <span>{checked && <Check size={15} />}</span>{lane.name}
                  </button>
                  {!singleRegion && <button type="button" className="tl-only" aria-label={`Nur ${lane.name} anzeigen`} title={`Nur ${lane.name} anzeigen`} onClick={() => showOnly(lane.id)}>Einzeln</button>}
                </div>;
              })}
            </PopoverContent>
          </Popover>}
          <span className="tl-zoom">
            <Button variant="ghost" size="icon" aria-label="Zeit stauchen" title="Herauszoomen" disabled={!zoomed} onClick={() => zoomBy(1.6)}><Minus size={17} /></Button>
            <Button variant="ghost" size="icon" aria-label="Zeit auseinanderziehen" title="Hineinzoomen" disabled={view.span <= MIN_SPAN + .01} onClick={() => zoomBy(.62)}><Plus size={17} /></Button>
          </span>
          <Button variant="outline" className="tl-list-toggle" title={list ? "Zeitstrahl anzeigen" : "Ereignisliste anzeigen"} aria-label="Ereignisliste" aria-pressed={list} onClick={() => { trail.close(); setList(!list); }}>
            {list ? <Columns2 size={18} /> : <List size={18} />}<span>{list ? "Zeitstrahl" : "Liste"}</span>
          </Button>
        </div>
      </div>
      {!short && filters}
    </div>

    <div className="tl-stage">
      <div className="tl-viewport">
        <div className="tl-scroll" inert={list}>
          <div ref={plotRef} className={"tl-plot" + (zoomed ? " is-zoomed" : "")} style={{ height: plotHeight }} tabIndex={0} aria-label="Zeitstrahl. Pfeiltasten gehen durch die Zeit, Plus und Minus zoomen."
            onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onKeyDown={keyDown}>
            {size > 0 && <>
              {marks.map(tick => <i key={tick} className="tl-grid" style={{ left: x(tick) }} />)}
              {shownLanes.map(lane => {
                const g = geometry.get(lane.id)!;
                return <div key={lane.id}><i data-lane={lane.id} className={"tl-lane" + (lane.parent ? " is-part" : "")} style={{ top: g.top, height: g.height }} />{renderLane(lane.id, g.top + LABEL)}</div>;
              })}
              <svg className="tl-bridges" width={length} height={plotHeight} aria-hidden="true">{bridgeLayer.paths}</svg>
              {shownLanes.map(lane => { const g = geometry.get(lane.id)!, parts = lanes.filter(part => part.parent === lane.id); return <div key={"h" + lane.id} className={"tl-lane-head" + (lane.parent ? " is-part" : "")} style={{ top: g.top }}>
                <strong title={lane.name}>{lane.name}</strong>
                {!singleRegion && parts.length > 0 && <button type="button" aria-expanded={open.has(lane.id)} aria-label={`Teilregionen von ${lane.name}`} onPointerDown={event => event.stopPropagation()} onClick={() => setOpen(current => { const next = new Set(current); if (!next.delete(lane.id)) next.add(lane.id); return next; })}>{open.has(lane.id) ? <Minus size={13} /> : <Plus size={13} />}{parts.map(part => part.name).join(", ")}</button>}
              </div>; })}
              <div className="tl-line" style={{ left: frac * length }} />
              {bridgeLayer.tags}
              <div className="tl-axis">
                {marks.filter(tick => Math.abs(x(tick) - frac * length) > 84).map(tick => <span className="tl-tick" key={tick} style={{ left: x(tick) }}>{fmtTick(tick)}</span>)}
                <span className="tl-handle" style={{ left: clamp(frac * length, 48, length - 48) }} title="Linie ziehen">{formatYear(now)}</span>
              </div>
            </>}
          </div>
        </div>
        {list && <div className="tl-list" role="region" aria-label="Ereignisse im Zeitraum" key={shownLanes.map(lane => lane.id).join("/") + currentRange}>
          {!listEvents.length && !listBridges.length && <p>Keine Ereignisse für diese Auswahl. Wähle einen anderen Zeitraum oder passe die Filter an.</p>}
          {listEvents.map(({ event, cover, portrait, lead }) => <button key={event.id} type="button" onClick={() => openEvent(event.id)} data-hue={KIND_HUES[event.kind]}>
            <span>{formatEvent(event)}</span><span>{cover && lead && <img className={portrait ? "is-portrait" : undefined} src={cover.src} alt="" loading="lazy" decoding="async" />}<span><strong>{event.title}</strong><small>{regionNames(event.lane)} · {KIND_LABELS[event.kind]}</small></span></span><ChevronRight size={16} aria-hidden="true" />
          </button>)}
          {listBridges.map(bridge => <button key={"b" + bridge.id} type="button" onClick={() => showPanel({ type: "bridge", id: bridge.id })}>
            <span>Verbindung</span><strong>{bridge.title}</strong><ChevronRight size={16} aria-hidden="true" />
          </button>)}
        </div>}
      </div>
      {!sheet && selected && <aside ref={panelRef} className="tl-detail" tabIndex={-1} aria-label="Ausgewähltes Ereignis" aria-live="polite"><MomentCard {...card} trail={{ ...trail, close: closePanel }} sheet={false} /></aside>}
    </div>

    <div className="tl-footer">
      <div className="tl-mini">
        {events.filter(event => event.rank === 1 && (!singleRegion || event.lane === singleRegion.id)).map(event => <i key={event.id} data-hue={KIND_HUES[event.kind]} style={{ left: `${(event.year - min) / (max - min) * 100}%` }} />)}
        <b style={{ left: `${(view.start - min) / (max - min) * 100}%`, width: `${view.span / (max - min) * 100}%` }} />
        <span>{formatYear(min)}</span><span>{formatEnd(max)}</span>
        <input type="range" min={min} max={max} value={now} aria-label="Jahr auf dem Zeitstrahl" aria-valuetext={formatYear(now)}
          onChange={event => {
            const year = Number(event.target.value);
            const next = fit({ start: year - view.span / 2, span: view.span });
            setView(() => next);
            setFrac(clamp((year - next.start) / next.span, 0, 1));
          }} />
      </div>
      <button type="button" className="tl-compare" onClick={() => showPanel({ type: "now", year: now, near })} aria-label={`${overviewTitle}, um ${formatYear(now)}`}>
        <span>{singleRegion ? "Ereignisse" : "Gleichzeitig"} <strong>um {formatYear(now)}</strong></span><ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
    {sheet && <MomentSheet {...card} />}
  </div>;
}
