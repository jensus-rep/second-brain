"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Check, ChevronDown, ChevronRight, Columns2, List, Minus, Plus, SlidersHorizontal, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { areaTimeline, EVENT_KINDS, mergeTimeline, type EventKind, type Timeline, type TimelineEvent, type TimelineBlock } from "@/lib/brain/content-blocks";
import { rootTopicId } from "@/lib/brain/areas";
import { leadImage } from "@/lib/brain/media";
import { useKnowledge } from "./knowledge-context";

const KIND_LABELS: Record<EventKind, string> = { politik: "Politik & Krieg", kultur: "Religion & Kultur", wissen: "Wissen & Technik", handel: "Handel & Wirtschaft" };
const KIND_SHORT: Record<EventKind, string> = { politik: "Politik", kultur: "Kultur", wissen: "Wissen", handel: "Handel" };
const KIND_HUES: Record<EventKind, number> = { politik: 2, kultur: 3, wissen: 0, handel: 1 };
const PRESETS: [string, number, number][] = [["3000–800 v. Chr.", -3050, -750], ["800 v.–500 n. Chr.", -850, 550], ["500–1300", 450, 1350], ["1300–1700", 1250, 1750], ["1700–1900", 1680, 1920], ["Seit 1900", 1890, 2030]];
const THIS_YEAR = new Date().getFullYear();
const MIN_SPAN = 30, LABEL = 36, TRACK = 22, ROWS = 3, PHONE = 640;

type View = { start: number; span: number };
type Selection = { type: "event" | "bridge"; id: number } | { type: "now" } | null;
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
  const { timeline, noteId } = useMemo(() => {
    const workspace = knowledge?.workspace;
    const note = workspace?.notes.find(item => item.content.includes(source));
    const root = workspace && note ? rootTopicId(workspace.topics, note.topicId) : null;
    const timeline = (workspace && root ? areaTimeline(workspace.notes, workspace.topics, root) : null) ?? mergeTimeline([{ id: note?.id ?? "", content: "```zeitstrahl\n" + source + "\n```" }]);
    return { timeline, noteId: note?.id };
  }, [knowledge?.workspace, source]);
  const focus = useMemo(() => data.regionen.map(region => region.id), [data.regionen]);
  return timeline ? <TimelineView timeline={timeline} focus={focus.length ? focus : undefined} noteId={noteId} /> : null;
}

/** Regions side by side along one time axis; the line marks what happened at the same time everywhere. */
export function TimelineView({ timeline, focus, noteId, standalone = false }: { timeline: Timeline; focus?: string[]; noteId?: string; standalone?: boolean }) {
  const knowledge = useKnowledge();
  const { lanes, periods, events, bridges, tracks } = timeline;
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
  const [selected, setSelected] = useState<Selection>(null);
  const [list, setList] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [pick, setPick] = useState<[string, string]>(() => {
    const first = focus?.[0] ?? mains[0]?.id ?? "";
    return [first, lanes.find(lane => lane.id !== first && !lane.parent)?.id ?? lanes.find(lane => lane.id !== first)?.id ?? first];
  });
  // Keep the hidden column so the same comparison can be restored after rotation.
  const [singleIndex, setSingleIndex] = useState<0 | 1 | null>(null);
  const [regionsOpen, setRegionsOpen] = useState(false);
  const singleRegion = singleIndex === null ? undefined : laneById.get(pick[singleIndex]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [outer, setOuter] = useState(0);
  const [short, setShort] = useState(false);
  const [fitsScreen, setFitsScreen] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const tween = useRef(0);
  const pointers = useRef(new Map<number, number>());
  const drag = useRef<{ mode: "pending" | "pan" | "pinch" | "line"; at?: number; start?: number; distance?: number; span?: number; year?: number; id?: number } | null>(null);

  // The whole block decides the layout; the plot alone would flip back and forth when the region column comes and goes.
  const phone = outer > 0 && outer < (short ? 500 : PHONE);
  const sheet = phone || !standalone || short;
  const zoomed = view.span < max - min - .01;
  const touchPan = phone && standalone && zoomed && fitsScreen;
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
    const update = () => {
      const width = plot.clientWidth, height = plot.clientHeight;
      setSize(current => current.width === width && current.height === height ? current : { width, height });
      setOuter(root.clientWidth);
      setShort(standalone && window.innerHeight <= 500);
      setFitsScreen(document.documentElement.scrollHeight <= window.innerHeight + 1);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(plot);
    observer.observe(root);
    window.addEventListener("resize", update);
    return () => { observer.disconnect(); window.removeEventListener("resize", update); };
  }, [standalone]);
  useEffect(() => {
    const plot = plotRef.current;
    if (!plot) return;
    // Let normal wheel movement reach the region list, reader or document.
    const wheel = (event: WheelEvent) => {
      const box = plot.getBoundingClientRect();
      const at = phone ? event.clientY - box.top : event.clientX - box.left, along = phone ? box.height : box.width;
      if (!along) return;
      if (!event.ctrlKey && !event.metaKey) {
        if (!phone && Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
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
  }, [min, max, phone]);

  const coordinate = (event: ReactPointerEvent) => { const box = event.currentTarget.getBoundingClientRect(); return phone ? event.clientY - box.top : event.clientX - box.left; };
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
      if (event.pointerType === "touch" && phone && !touchPan) return;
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

  const shownLanes = singleRegion ? [singleRegion] : phone ? [...new Set(pick)].map(id => laneById.get(id)!).filter(Boolean)
    : mains.filter(lane => active.has(lane.id)).flatMap(lane => [lane, ...lanes.filter(part => part.parent === lane.id && open.has(lane.id))]);
  const laneIds = new Set(shownLanes.map(lane => lane.id));
  const limit = view.span > 2200 ? 1 : view.span > 700 ? 2 : 3;
  const eventsIn = (lane: string) => events.filter(event => event.lane === lane && kinds.has(event.kind) && event.rank <= limit && endOf(event) >= view.start && event.year <= view.start + view.span).sort((a, b) => a.rank - b.rank || a.year - b.year);
  const showDates = singleRegion && !short;
  const rowHeight = showDates ? 48 : 24;
  const laneHeight = (id: string) => LABEL + (tracks[id] ?? 1) * TRACK + 4 + ROWS * rowHeight + 8;
  const geometry = new Map<string, { top: number; height: number }>();
  const head = bridges.some(bridge => bridge.points.filter(([id]) => laneIds.has(id)).length > 1) ? (short ? 52 : 74) : 32;
  let plotHeight = head;
  if (!phone) for (const lane of shownLanes) { geometry.set(lane.id, { top: plotHeight, height: laneHeight(lane.id) }); plotHeight += laneHeight(lane.id); }
  const x = (year: number) => (year - view.start) / view.span * length;
  const now = Math.round(view.start + frac * view.span) || 1;
  const near = Math.round(Math.max(4, view.span * .04));
  const distance = (event: TimelineEvent, year: number) => year >= event.year && year <= endOf(event) ? 0 : Math.min(Math.abs(event.year - year), Math.abs(endOf(event) - year));
  const selectedEvent = selected?.type === "event" ? events[selected.id] : null;
  const selectedBridge = selected?.type === "bridge" ? bridges[selected.id] : null;
  const isSelected = (type: "event" | "bridge", id: number) => selected?.type === type && selected.id === id;
  const showPanel = (next: NonNullable<Selection>) => {
    if (!selected) opener.current = document.activeElement as HTMLElement | null;
    setSelected(next);
  };
  const openEvent = (id: number) => showPanel({ type: "event", id });
  function closePanel() {
    setSelected(null);
    if (!sheet) opener.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (selected && !sheet) panelRef.current?.focus({ preventScroll: true });
  }, [selected, sheet]);

  function renderLane(laneId: string, offset: number, horizontal: boolean) {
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
        const start = clamp(x(event.year), 7, length - 8), end = x(endOf(event));
        const date = showDates ? fmtEvent(event) : "";
        const width = Math.min(Math.max(textWidth(event.title, event.rank === 1), date ? textWidth(date, false) : 0) + 22, length / 2);
        if (x(event.year) > length + 4) continue;
        let a = start - 4, b = start + width, flip = false;
        if (b > length) { a = start - width + 8; b = start + 8; flip = true; }
        if (event.end) b = Math.max(b, Math.min(end, length));
        const row = rows.findIndex(taken => taken.every(([p, q]) => b < p || a > q));
        const label = `${event.title}, ${fmtEvent(event)}`, hue = KIND_HUES[event.kind], chosen = isSelected("event", event.id) ? " is-selected" : "";
        if (row < 0) { items.push(<button key={`e${event.id}`} type="button" className={"tl-event is-minor" + chosen} data-hue={hue} style={{ left: start - 6, top: base + ROWS * rowHeight - 6 }} title={label} aria-label={label} onClick={() => openEvent(event.id)} />); continue; }
        rows[row].push([a, b]);
        const top = base + row * rowHeight;
        if (event.end) items.push(<i key={`s${event.id}`} className="tl-span" data-hue={hue} style={{ left: start, width: Math.max(Math.min(end, length) - start, 2), top: top + rowHeight - 5 }} />);
        items.push(<button key={`e${event.id}`} type="button" className={"tl-event" + (event.rank === 1 ? " is-top" : "") + (flip ? " is-flip" : "") + chosen} data-hue={hue}
          style={{ ...(flip ? { right: length - start - 8 } : { left: start - 4 }), top, maxWidth: width }} title={label} aria-label={label} onClick={() => openEvent(event.id)}>
          <span>{event.title}{date && <small className="tl-event-date">{date}</small>}</span>
        </button>);
      }
    } else {
      const width = (size.width - 44) / shownLanes.length, left = offset + 6 + (tracks[laneId] ?? 1) * 9 + 2, taken: [number, number][] = [];
      for (const event of eventsIn(laneId)) {
        const at = clamp(x(event.year), 6, length - 6), top = clamp(at - 8, 2, length - 34), bottom = top + 34;
        const label = `${event.title}, ${fmtEvent(event)}`, hue = KIND_HUES[event.kind], chosen = isSelected("event", event.id) ? " is-selected" : "";
        if (!taken.every(([p, q]) => bottom < p || top > q)) {
          // Keep the small marks on the period rail, clear of the larger event targets.
          items.push(<button key={`e${event.id}`} type="button" className={"tl-event is-minor" + chosen} data-hue={hue} style={{ left: offset + 3, top: at - 6 }} aria-label={label} onClick={() => openEvent(event.id)} />);
          continue;
        }
        taken.push([top, bottom]);
        items.push(<button key={`e${event.id}`} type="button" className={"tl-event is-wrap" + (event.rank === 1 ? " is-top" : "") + chosen} data-hue={hue} style={{ left, top, width: width - (left - offset) - 6 }} aria-label={label} onClick={() => openEvent(event.id)}>
          <span>{event.title}</span>{singleRegion && <small className="tl-event-date">{fmtEvent(event)}</small>}
        </button>);
      }
    }
    return items;
  }

  // Bridges: dashed curves from a label at the top through the regions they connect.
  const bridgeLayer = !phone ? (() => {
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
  })() : null;

  const ranges: [string, number, number][] = [["Alles", min, max], ...PRESETS.filter(([, a, b]) => b > min && a < max && b - a < max - min)];
  const showing = (a: number, b: number) => { const target = fit({ start: a, span: b - a }); return Math.abs(target.start - view.start) < 1 && Math.abs(target.span - view.span) < 1; };
  const regionNames = (lane: string) => laneById.get(lane)?.name ?? lane;
  const sameTime = selectedEvent && !singleRegion ? events.filter(item => item.lane !== selectedEvent.lane && distance(item, selectedEvent.year) <= Math.max(10, Math.min(view.span * .05, 60))).sort((a, b) => a.rank - b.rank || Math.abs(a.year - selectedEvent.year) - Math.abs(b.year - selectedEvent.year)).slice(0, 4) : [];
  const currentRange = ranges.findIndex(([, a, b]) => showing(a, b));
  const chooseRange = (index: number) => {
    const [, start, end] = ranges[index];
    goTo({ start, span: end - start });
  };
  const setRegion = (index: number, id: string) => {
    setPick(current => {
      const next: [string, string] = [...current];
      if (next[1 - index] === id) next[1 - index] = current[index];
      next[index] = id;
      return next;
    });
  };
  function changeColumns(index: 0 | 1 | null) {
    // The hide/restore button disappears. Keep keyboard focus in the column header.
    if (rootRef.current?.querySelector(".tl-pick button:focus-visible")) {
      requestAnimationFrame(() => rootRef.current?.querySelector<HTMLSelectElement>(".tl-pick select")?.focus({ preventScroll: true }));
    }
    setSingleIndex(index);
    setSelected(null);
    setRegionsOpen(false);
  }
  function showOnly(id: string) {
    const index = singleIndex ?? (pick[1] === id ? 1 : 0);
    setRegion(index, id);
    changeColumns(index);
  }
  function toggleRegion(id: string) {
    setActive(current => {
      const next = new Set(current);
      if (!next.has(id)) next.add(id);
      else if (next.size > 1) next.delete(id);
      return next;
    });
    setSelected(null);
  }
  function focusEvent(event: TimelineEvent) {
    // A cross-reference can lead to a region outside the current comparison.
    if (!laneIds.has(event.lane)) {
      if (singleRegion) showOnly(event.lane);
      else if (phone) setRegion(1, event.lane);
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
  const listEvents = list ? events.filter(event => laneIds.has(event.lane) && kinds.has(event.kind)
    && endOf(event) >= view.start && event.year <= view.start + view.span).sort((a, b) => a.year - b.year) : [];
  const listBridges = list && !singleRegion ? bridges.filter(bridge => bridge.points.some(([lane, year]) => laneIds.has(lane) && year >= view.start && year <= view.start + view.span)) : [];
  const marks = ticks(view, length, phone ? 72 : 112).filter(tick => x(tick) > (phone ? 14 : 38) && x(tick) < length - (phone ? 14 : 38));
  const panelTitle = selectedEvent?.title ?? selectedBridge?.title ?? `Um ${fmt(now)}`;
  const overviewTitle = singleRegion ? "Ereignisse" : "Was gleichzeitig geschah";
  // An event with its own entry shows that entry's title image.
  const eventNote = selectedEvent && selectedEvent.noteId !== noteId ? knowledge?.workspace.notes.find(note => note.id === selectedEvent.noteId) : undefined;
  const eventCover = eventNote ? leadImage(eventNote.content) : null;
  const panel = selected && <>
    <header className="tl-detail-head">
      <p className="tl-meta">{selectedEvent ? <><i data-hue={KIND_HUES[selectedEvent.kind]} />{regionNames(selectedEvent.lane)} · {KIND_LABELS[selectedEvent.kind]}</> : selectedBridge ? "Verbindung" : overviewTitle}</p>
      <button type="button" className="tl-close" aria-label="Schließen" onClick={closePanel}><X size={18} /></button>
    </header>
    <div key={panelTitle + (selected.type === "now" ? "" : selected.id)} className="tl-detail-scroll">
      {eventCover && <img className="tl-cover" src={eventCover.src} alt={eventCover.alt} />}
      {sheet ? <SheetTitle asChild><h3>{panelTitle}</h3></SheetTitle> : <h3>{panelTitle}</h3>}
      {selectedEvent ? <>
        <p className="tl-date">{fmtEvent(selectedEvent)}</p>
        {selectedEvent.text && <p>{selectedEvent.text}</p>}
        {selectedEvent.why && <div><h4>Warum das wichtig ist</h4><p>{selectedEvent.why}</p></div>}
        {sameTime.length > 0 && <div><h4>Zur selben Zeit woanders</h4><ul>{sameTime.map(item => <li key={item.id}><button type="button" onClick={() => openEvent(item.id)}>{item.title}</button> <span>{regionNames(item.lane)}, {fmtEvent(item)}</span></li>)}</ul></div>}
      </> : selectedBridge ? <>
        {selectedBridge.text && <p>{selectedBridge.text}</p>}
        <ul>{selectedBridge.points.map(([lane, year], index) => <li key={index}>{regionNames(lane)} <span>ca. {fmt(year)}</span></li>)}</ul>
      </> : <section className="tl-now" aria-label={overviewTitle}>
        {shownLanes.map(lane => {
          const eras = periods.filter(period => period.lane === lane.id && period.start <= now && period.end >= now).map(period => period.name).join(" · ");
          const nearby = events.filter(event => event.lane === lane.id && kinds.has(event.kind) && distance(event, now) <= near).sort((a, b) => a.rank - b.rank || distance(a, now) - distance(b, now)).slice(0, 3).sort((a, b) => a.year - b.year);
          return <article key={lane.id}><h4>{lane.name}</h4><p>{eras || "Keine Epoche eingetragen"}</p>
            {nearby.length > 0 && <ul>{nearby.map(event => <li key={event.id}><span>{fmtEvent(event)}</span> <button type="button" onClick={() => openEvent(event.id)}>{event.title}</button></li>)}</ul>}
          </article>;
        })}
      </section>}
    </div>
    {selectedEvent && <div className="tl-actions">
      <Button variant="outline" size="sm" onClick={() => focusEvent(selectedEvent)}>Hier hinzoomen</Button>
      {knowledge && selectedEvent.noteId && selectedEvent.noteId !== noteId && <Button size="sm" onClick={() => { closePanel(); knowledge.openNote(selectedEvent.noteId); }}>Eintrag öffnen</Button>}
    </div>}
  </>;

  const filters = <div className="tl-kinds" role="group" aria-label="Arten von Ereignissen">
    {EVENT_KINDS.map(kind => <button key={kind} type="button" data-hue={KIND_HUES[kind]} aria-label={KIND_LABELS[kind]} aria-pressed={kinds.has(kind)}
      onClick={() => setKinds(current => {
        const next = new Set(current);
        if (!next.has(kind)) next.add(kind);
        else if (next.size > 1) next.delete(kind);
        return next;
      })}><i />{phone && !short ? KIND_SHORT[kind] : KIND_LABELS[kind]}</button>)}
  </div>;
  return <section ref={rootRef} className={"timeline" + (phone ? " is-phone" : "") + (standalone ? " is-standalone" : "")} aria-label="Zeitstrahl"
    onKeyDown={event => { if (!sheet && selected && event.key === "Escape" && !event.defaultPrevented) closePanel(); }}>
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
            <PopoverTrigger asChild><Button variant="outline" size="icon" aria-label="Ereignisse filtern"><SlidersHorizontal size={17} /></Button></PopoverTrigger>
            <PopoverContent align="end" className="tl-filters" collisionPadding={8}>{filters}</PopoverContent>
          </Popover>}
          {!phone && (mains.length > 1 || singleRegion) && <Popover open={regionsOpen} onOpenChange={setRegionsOpen}>
            <PopoverTrigger asChild><Button variant="outline" size="sm" className="tl-regions-trigger">Regionen{(singleRegion || active.size < mains.length) && <b>{singleRegion ? 1 : active.size}</b>}<ChevronDown size={15} /></Button></PopoverTrigger>
            <PopoverContent align="end" collisionPadding={10} className="tl-regions">
              {singleRegion && <button type="button" className="tl-restore" onClick={() => changeColumns(null)}><Columns2 size={16} />Vergleich wiederherstellen</button>}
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
          <Button variant="outline" className="tl-list-toggle" title={list ? "Zeitstrahl anzeigen" : "Ereignisliste anzeigen"} aria-label="Ereignisliste" aria-pressed={list} onClick={() => { setSelected(null); setList(!list); }}>
            {list ? <Columns2 size={18} /> : <List size={18} />}<span>{list ? "Zeitstrahl" : "Liste"}</span>
          </Button>
        </div>
      </div>
      {!short && filters}
    </div>

    <div className="tl-stage">
      {phone && <div className="tl-pick" style={{ gridTemplateColumns: `repeat(${shownLanes.length}, minmax(0, 1fr))` }}>
        {shownLanes.map(({ id, name }, index) => <div key={index} className="tl-column">
          <label>
            <span className="tl-pick-name">
              <select aria-label={shownLanes.length === 1 ? "Region" : index ? "Rechte Region" : "Linke Region"} value={id} onChange={event => setRegion(singleIndex ?? index, event.target.value)}>
                {lanes.map(lane => <option key={lane.id} value={lane.id}>{lane.name}</option>)}
              </select>
              <ChevronDown size={15} aria-hidden />
            </span>
            <small>{periods.filter(period => period.lane === id && period.start <= now && period.end >= now).map(period => period.name).join(" · ") || "\u00a0"}</small>
          </label>
          {shownLanes.length === 2 && <button type="button" className="tl-hide-region" aria-label={`${name} ausblenden`} onClick={() => changeColumns(index ? 0 : 1)}><X size={16} /></button>}
          {singleRegion && lanes.length > 1 && <button type="button" className="tl-restore" onClick={() => changeColumns(null)}><Columns2 size={16} />Vergleichen</button>}
        </div>)}
      </div>}
      <div className="tl-viewport">
        <div className="tl-scroll" inert={list}>
          <div ref={plotRef} className={"tl-plot" + (zoomed ? " is-zoomed" : "")} style={{ height: phone ? undefined : plotHeight, touchAction: touchPan ? "none" : "pan-y" }} tabIndex={0} aria-label="Zeitstrahl. Pfeiltasten gehen durch die Zeit, Plus und Minus zoomen."
            onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onKeyDown={keyDown}>
            {size.width > 0 && <>
              {marks.map(tick => <i key={tick} className="tl-grid" style={phone ? { top: x(tick) } : { left: x(tick) }} />)}
              {phone ? shownLanes.map((lane, index) => {
                const offset = 44 + index * (size.width - 44) / shownLanes.length;
                return <div key={lane.id}><i className="tl-rule" style={{ left: offset }} />{renderLane(lane.id, offset, false)}</div>;
              }) : shownLanes.map(lane => {
                const g = geometry.get(lane.id)!;
                return <div key={lane.id}><i data-lane={lane.id} className={"tl-lane" + (lane.parent ? " is-part" : "")} style={{ top: g.top, height: g.height }} />{renderLane(lane.id, g.top + LABEL, true)}</div>;
              })}
              {bridgeLayer && <svg className="tl-bridges" width={length} height={plotHeight} aria-hidden="true">{bridgeLayer.paths}</svg>}
              {!phone && shownLanes.map(lane => { const g = geometry.get(lane.id)!, parts = lanes.filter(part => part.parent === lane.id); return <div key={"h" + lane.id} className={"tl-lane-head" + (lane.parent ? " is-part" : "")} style={{ top: g.top }}>
                <strong title={lane.name}>{lane.name}</strong>
                {!singleRegion && parts.length > 0 && <button type="button" aria-expanded={open.has(lane.id)} aria-label={`Teilregionen von ${lane.name}`} onPointerDown={event => event.stopPropagation()} onClick={() => setOpen(current => { const next = new Set(current); if (!next.delete(lane.id)) next.add(lane.id); return next; })}>{open.has(lane.id) ? <Minus size={13} /> : <Plus size={13} />}{parts.map(part => part.name).join(", ")}</button>}
              </div>; })}
              <div className="tl-line" style={phone ? { top: frac * length } : { left: frac * length }} />
              {bridgeLayer?.tags}
              <div className="tl-axis">
                {marks.filter(tick => Math.abs(x(tick) - frac * length) > (phone ? 22 : 84)).map(tick => <span className="tl-tick" key={tick} style={phone ? { top: x(tick) } : { left: x(tick) }}>{phone ? phoneTick(tick) : fmtTick(tick)}</span>)}
                <span className="tl-handle" style={phone ? { top: clamp(frac * length, 18, length - 18) } : { left: clamp(frac * length, 48, length - 48) }} title="Linie ziehen">{phone ? phoneTick(now) : fmt(now)}</span>
              </div>
            </>}
          </div>
        </div>
        {list && <div className="tl-list" role="region" aria-label="Ereignisse im Zeitraum" key={shownLanes.map(lane => lane.id).join("/") + currentRange}>
          {!listEvents.length && !listBridges.length && <p>Keine Ereignisse für diese Auswahl. Wähle einen anderen Zeitraum oder passe die Filter an.</p>}
          {listEvents.map(event => <button key={event.id} type="button" onClick={() => openEvent(event.id)} data-hue={KIND_HUES[event.kind]}>
            <span>{fmtEvent(event)}</span><span><strong>{event.title}</strong><small>{regionNames(event.lane)} · {KIND_LABELS[event.kind]}</small></span><ChevronRight size={16} aria-hidden="true" />
          </button>)}
          {listBridges.map(bridge => <button key={"b" + bridge.id} type="button" onClick={() => showPanel({ type: "bridge", id: bridge.id })}>
            <span>Verbindung</span><strong>{bridge.title}</strong><ChevronRight size={16} aria-hidden="true" />
          </button>)}
        </div>}
      </div>
      {!sheet && panel && <aside ref={panelRef} className="tl-detail" tabIndex={-1} aria-label={panelTitle} aria-live="polite">{panel}</aside>}
    </div>

    <div className="tl-footer">
      <div className="tl-mini">
        {events.filter(event => event.rank === 1 && (!singleRegion || event.lane === singleRegion.id)).map(event => <i key={event.id} data-hue={KIND_HUES[event.kind]} style={{ left: `${(event.year - min) / (max - min) * 100}%` }} />)}
        <b style={{ left: `${(view.start - min) / (max - min) * 100}%`, width: `${view.span / (max - min) * 100}%` }} />
        <span>{fmt(min)}</span><span>{fmtEnd(max)}</span>
        <input type="range" min={min} max={max} value={now} aria-label="Jahr auf dem Zeitstrahl" aria-valuetext={fmt(now)}
          onChange={event => {
            const year = Number(event.target.value);
            const next = fit({ start: year - view.span / 2, span: view.span });
            setView(() => next);
            setFrac(clamp((year - next.start) / next.span, 0, 1));
          }} />
      </div>
      <button type="button" className="tl-compare" onClick={() => showPanel({ type: "now" })} aria-label={`${overviewTitle}, um ${fmt(now)}`}>
        <span>{singleRegion ? "Ereignisse" : "Gleichzeitig"} <strong>um {fmt(now)}</strong></span><ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
    {sheet && <Sheet open={!!selected} onOpenChange={open => { if (!open) closePanel(); }}>
      <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} className="tl-detail tl-sheet"
        onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); closePanel(); } }}
        onCloseAutoFocus={event => { event.preventDefault(); opener.current?.focus({ preventScroll: true }); }}>
        {panel}
      </SheetContent>
    </Sheet>}
  </section>;
}
