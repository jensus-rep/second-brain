"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, ChevronsUpDown, Columns2, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SheetTitle } from "@/components/ui/sheet";
import { EVENT_KINDS, type EventKind } from "@/lib/brain/content-blocks";
import { compareSlices, formatEvent, formatSlice, formatSpan, formatYear, isMain, regionChapters, worldChapters, type Chapter, type History, type Moment } from "@/lib/brain/history";
import { KIND_HUES, KindFilter, MomentSheet, useTrail } from "./moment";
import { SideSheet } from "./side-sheet";

const WORLD = "";
const yearLabel = (moment: Moment) => { const { year, approx } = moment.event; return <>{approx && <small>um</small>}{Math.abs(year)}{year < 0 && <small>v. Chr.</small>}</>; };

/** One stop on the line: a person with a portrait, a turning point with its picture, or a plain event. */
function Stop({ moment, region, onOpen }: { moment: Moment; region?: string; onOpen: () => void }) {
  const { event, cover, portrait, lead } = moment, picture = lead ? cover : undefined, span = event.end !== undefined && event.end !== event.year ? formatEvent(event) : "";
  const kind = picture ? portrait ? " is-person" : " is-scene" : event.rank === 3 ? " is-small" : "";
  return <button type="button" className={"ch-stop" + kind + (event.rank === 1 ? " is-top" : "")} data-row={event.id} data-year={event.year} data-hue={KIND_HUES[event.kind]} onClick={onOpen}>
    <span className="ch-year">{yearLabel(moment)}</span>
    <i className="ch-dot" />
    <span className="ch-body">
      {picture && <img src={picture.src} alt="" loading="lazy" decoding="async" />}
      <span><strong>{event.title}</strong>
        {(span || region) && <small>{[span, region].filter(Boolean).join(" · ")}</small>}
        {event.text && event.rank < 3 || picture ? <span className="ch-text">{event.text}</span> : null}</span>
    </span>
  </button>;
}

/** The timeline on small screens: one line through the epochs, people and events of a region or of the whole world; two regions can be laid side by side. */
export function Chronicle({ history, focus, noteId, standalone }: { history: History; focus?: string[]; noteId?: string; standalone: boolean }) {
  const { timeline, moments } = history, { lanes, periods } = timeline;
  const trail = useTrail();
  const [region, setRegion] = useState(focus?.[0] ?? (lanes.length > 1 ? WORLD : lanes[0].id));
  const [pair, setPair] = useState<[string, string] | null>(null);
  const [kinds, setKinds] = useState(() => new Set<EventKind>(EVENT_KINDS));
  const [unfolded, setUnfolded] = useState(() => new Set<string>());
  const [epochs, setEpochs] = useState(false);
  const [here, setHere] = useState({ row: 0, year: 0, chapter: 0 });
  const scrollRef = useRef<HTMLDivElement>(null), chipsRef = useRef<HTMLDivElement>(null);
  /** Where to go once the next list is on the screen. */
  const goal = useRef<{ event?: number; year?: number } | null>(null);

  const shown = useMemo(() => moments.filter(item => kinds.has(item.event.kind)), [moments, kinds]);
  const chapters = useMemo(() => region === WORLD ? worldChapters(shown) : regionChapters(shown, periods, region), [shown, periods, region]);
  const slices = useMemo(() => pair ? compareSlices(shown, pair) : [], [shown, pair]);
  const open = (chapter: Chapter) => unfolded.has(chapter.key);
  // The world shows its main events first; inside an entry every epoch is folded.
  const visible = (chapter: Chapter) => open(chapter) ? chapter.moments : !standalone ? [] : region === WORLD ? chapter.moments.filter(isMain) : chapter.moments;
  const rows = pair ? slices.flatMap(slice => [...slice.sides[0], ...slice.sides[1]]) : chapters.flatMap(visible);
  const toggle = (key: string) => setUnfolded(current => { const next = new Set(current); if (!next.delete(key)) next.add(key); return next; });
  const nameOf = (id: string) => lanes.find(lane => lane.id === id)?.name ?? "";

  /** Every place the view can stand at: an event, or a stretch of time when two regions are compared. */
  const list = () => [...scrollRef.current?.querySelectorAll<HTMLElement>("[data-year]") ?? []];
  const places = pair ? slices.length : rows.length;
  /** What covers the top of the list: the heading of the epoch. A stretch of time brings its own. */
  const headHeight = () => pair ? 0 : (scrollRef.current?.querySelector<HTMLElement>(".ch-head")?.offsetHeight ?? 0) + 6;
  function look() {
    const box = scrollRef.current;
    if (!box || !standalone) return;
    const all = list();
    if (!all.length) return;
    const line = box.scrollTop + headHeight(), atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
    const row = atEnd ? all.length - 1 : Math.max(0, all.findIndex(item => item.offsetTop + item.offsetHeight > line));
    const { year, row: id } = all[row].dataset, chapter = chapters.findIndex(item => item.moments.some(moment => String(moment.event.id) === id));
    setHere(current => current.row === row && current.year === Number(year) && current.chapter === chapter ? current : { row, year: Number(year), chapter });
  }
  const frame = useRef(0);
  const onScroll = () => { cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(look); };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const scrollToRow = (item: HTMLElement | undefined) => { if (item) scrollRef.current?.scrollTo({ top: item.offsetTop - headHeight(), behavior: "instant" }); };
  useLayoutEffect(() => {
    const target = goal.current, all = list();
    goal.current = null;
    if (target?.event !== undefined) {
      const item = all.find(row => row.dataset.row === String(target.event));
      if (standalone) scrollToRow(item); else item?.scrollIntoView({ block: "center" });
      item?.focus({ preventScroll: true });
    } else if (target?.year !== undefined) scrollToRow(all.find(row => Number(row.dataset.year) >= target.year!) ?? all.at(-1));
    look();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapters, slices, unfolded]);
  useEffect(() => {
    const row = chipsRef.current, chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && chip) row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: "instant" });
  }, [region, pair]);

  /** Another region starts at the time that is being looked at. */
  function chooseRegion(id: string) { if (id === region) return; if (standalone && here.row) goal.current = { year: here.year }; setRegion(id); }
  function choosePair(index: 0 | 1, id: string) {
    goal.current = { year: here.year };
    setPair(current => { const next: [string, string] = [...current!]; if (next[1 - index] === id) next[1 - index] = next[index]; next[index] = id; return next; });
  }
  function compare() {
    goal.current = { year: here.year };
    const first = region || lanes[0].id;
    setPair(pair ? null : [first, lanes.find(lane => lane.id !== first && !lane.parent)?.id ?? lanes.find(lane => lane.id !== first)!.id]);
  }
  function show({ event }: Moment) {
    trail.close();
    const next = region === WORLD || region === event.lane ? region : event.lane;
    const chapter = (next === WORLD ? worldChapters(moments) : regionChapters(moments, periods, next)).find(item => item.moments.some(moment => moment.event.id === event.id));
    goal.current = { event: event.id };
    setPair(null); setRegion(next);
    if (!kinds.has(event.kind)) setKinds(new Set(kinds).add(event.kind));
    if (chapter) setUnfolded(current => new Set(current).add(chapter.key));
  }
  function jump(index: number) {
    setEpochs(false);
    const head = scrollRef.current?.querySelector<HTMLElement>(`[data-chapter="${index}"]`);
    if (head) scrollRef.current!.scrollTo({ top: head.offsetTop, behavior: "instant" });
  }

  const stop = (moment: Moment) => <Stop key={moment.event.id} moment={moment} region={region === WORLD ? nameOf(moment.event.lane) : undefined} onOpen={() => trail.open({ type: "event", id: moment.event.id })} />;
  const span = (chapter: Chapter) => chapter.from === undefined ? "" : formatSpan(chapter.from, chapter.to!);
  const first = Math.min(...chapters.map(chapter => chapter.from ?? Infinity)), last = Math.min(new Date().getFullYear(), Math.max(...chapters.map(chapter => chapter.to ?? -Infinity)));
  const nowYear = here.year || 1;

  return <div className={"chronicle" + (standalone ? " is-standalone" : "")}>
    <div className="ch-bar">
      {pair ? <div className="ch-pair">{pair.map((id, index) => <label key={index}><select aria-label={index ? "Rechte Region" : "Linke Region"} value={id} onChange={event => choosePair(index as 0 | 1, event.target.value)}>
        {lanes.map(lane => <option key={lane.id} value={lane.id}>{lane.name}</option>)}</select><ChevronDown size={15} aria-hidden="true" /></label>)}</div>
        : <div ref={chipsRef} className="ch-chips" role="group" aria-label="Region">
          {lanes.length > 1 && <button type="button" aria-pressed={region === WORLD} onClick={() => chooseRegion(WORLD)}>Welt</button>}
          {lanes.map(lane => <button key={lane.id} type="button" aria-pressed={region === lane.id} onClick={() => chooseRegion(lane.id)}>{lane.name}</button>)}
        </div>}
      {standalone && lanes.length > 1 && <Button variant="outline" size="icon" aria-pressed={!!pair} aria-label="Zwei Regionen vergleichen" title="Zwei Regionen vergleichen" onClick={compare}><Columns2 size={18} /></Button>}
      <Popover>
        <PopoverTrigger asChild><Button variant="outline" size="icon" aria-label="Ereignisse filtern" title="Farben und Filter"><SlidersHorizontal size={17} />{kinds.size < EVENT_KINDS.length && <i />}</Button></PopoverTrigger>
        <PopoverContent align="end" className="tl-filters" collisionPadding={8}><KindFilter kinds={kinds} onChange={next => { goal.current = { year: here.year }; setKinds(next); }} /></PopoverContent>
      </Popover>
    </div>

    <div className="ch-frame"><div ref={scrollRef} className="ch-scroll" onScroll={onScroll} tabIndex={standalone ? 0 : undefined} role="region" aria-label={pair ? `${nameOf(pair[0])} und ${nameOf(pair[1])} im Vergleich` : region === WORLD ? "Welt" : nameOf(region)}>
      {pair ? slices.map(slice => <section key={slice.from + "/" + slice.to} className="ch-slice" data-year={slice.from}>
        <h3 className="ch-slice-head">{formatSlice(slice)}</h3>
        {slice.sides.map((side, index) => {
          const eras = periods.filter(period => period.lane === pair[index] && period.start < slice.to && period.end > slice.from).map(period => period.name);
          return <div key={index}>
            <p>{eras.join(" · ") || "Keine Epoche eingetragen"}</p>
            {side.map(moment => <button key={moment.event.id} type="button" className={"ch-cell" + (moment.event.rank === 1 ? " is-top" : "")} data-hue={KIND_HUES[moment.event.kind]} onClick={() => trail.open({ type: "event", id: moment.event.id })}>
              {moment.lead && moment.cover && <img className={moment.portrait ? "is-portrait" : undefined} src={moment.cover.src} alt="" loading="lazy" decoding="async" />}
              <small><i className="ch-dot" />{formatEvent(moment.event)}</small><strong>{moment.event.title}</strong>
            </button>)}
          </div>;
        })}
      </section>) : chapters.map((chapter, index) => {
        const items = visible(chapter), hidden = chapter.moments.length - items.length;
        const head = <><span><strong>{chapter.title}</strong><small>{[span(chapter), chapter.beside.length ? `daneben ${chapter.beside.join(", ")}` : ""].filter(Boolean).join(" · ")}</small></span></>;
        return <section key={chapter.key} aria-label={chapter.title}>
          {standalone ? <h3 className="ch-head" data-chapter={index}><button type="button" aria-haspopup="dialog" title="Zeitraum wählen" onClick={() => setEpochs(true)}>{head}<ChevronsUpDown size={17} aria-hidden="true" /></button></h3>
            : <h3 className="ch-head"><button type="button" aria-expanded={open(chapter)} disabled={!chapter.moments.length} onClick={() => toggle(chapter.key)}>{head}{chapter.moments.length > 0 && <><b>{chapter.moments.length}</b><ChevronDown size={17} aria-hidden="true" /></>}</button></h3>}
          {(items.length > 0 || standalone && hidden > 0) && <div className="ch-line">{items.map(stop)}
            {standalone && hidden > 0 && <button type="button" className="ch-more" onClick={() => { goal.current = { event: items.at(-1)?.event.id }; toggle(chapter.key); }}>{hidden} weitere Ereignisse<ChevronDown size={16} aria-hidden="true" /></button>}</div>}
        </section>;
      })}
      {!rows.length && standalone && <p className="ch-none">Keine Ereignisse für diese Auswahl.</p>}
    </div></div>

    {standalone && rows.length > 0 && <div className="ch-foot">
      <div className="ch-scrub">
        <output>{formatYear(nowYear)}</output>
        <span aria-hidden="true">{pair ? slices.map((slice, index) => <i key={index} style={{ flexGrow: 1 }} data-on={index === here.row || undefined} />) : chapters.map((chapter, index) => <i key={chapter.key} style={{ flexGrow: visible(chapter).length + .5 }} data-on={index === here.chapter || undefined} />)}</span>
        <input type="range" min={0} max={places - 1} value={Math.min(here.row, places - 1)} aria-label="Durch die Zeit gehen" aria-valuetext={formatYear(nowYear)} onChange={event => scrollToRow(list()[Number(event.target.value)])} />
      </div>
      <button type="button" className="tl-compare" onClick={() => trail.open({ type: "now", year: nowYear })} aria-label={`Was gleichzeitig geschah, um ${formatYear(nowYear)}`}><span>Gleichzeitig</span><ChevronRight size={16} aria-hidden="true" /></button>
    </div>}

    {standalone && <SideSheet open={epochs} onOpenChange={setEpochs} head={<SheetTitle>{region === WORLD ? "Zeiträume" : `Epochen: ${nameOf(region)}`}</SheetTitle>}>
      <div className="ch-epochs">{chapters.map((chapter, index) => <button key={chapter.key} type="button" aria-current={index === here.chapter || undefined} onClick={() => jump(index)}>
        <strong>{chapter.title}</strong><small>{[span(chapter), chapter.moments.length ? `${chapter.moments.length} ${chapter.moments.length === 1 ? "Ereignis" : "Ereignisse"}` : ""].filter(Boolean).join(" · ")}</small>
        {chapter.from !== undefined && <span aria-hidden="true"><i style={{ left: `${(chapter.from - first) / (last - first) * 100}%`, width: `${(Math.min(chapter.to!, last) - chapter.from) / (last - first) * 100}%` }} /></span>}
      </button>)}</div>
    </SideSheet>}
    <MomentSheet history={history} trail={trail} lanes={lanes.filter(lane => !lane.parent)} kinds={kinds} noteId={noteId} sequence={rows.map(row => row.event.id)} showLabel="Im Zeitstrahl" onShow={show} />
  </div>;
}
