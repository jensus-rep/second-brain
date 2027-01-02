"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { EVENT_KINDS, type EventKind, type TimelineLane } from "@/lib/brain/content-blocks";
import type { Note } from "@/lib/brain/model";
import { rootTopicId } from "@/lib/brain/areas";
import { mentionAt, MentionQuote, useGlossary, type GlossaryApi, type Mention } from "./glossary-context";
import { usePreviewBack } from "./use-preview-back";
import { findGlossaryTerms, splitNoteTitle, withEntryTerms } from "@/lib/brain/glossary";
import { areaHistory, contemporaries, formatEvent, formatSpan, formatYear, reachAround, sameTime, yearsApart, type History, type Moment } from "@/lib/brain/history";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { HistoryFigure } from "./history-figure";
import { useKnowledge } from "./knowledge-context";

export const KIND_LABELS: Record<EventKind, string> = { politik: "Politik & Krieg", kultur: "Religion & Kultur", wissen: "Wissen & Technik", handel: "Handel & Wirtschaft" };
export const KIND_HUES: Record<EventKind, number> = { politik: 2, kultur: 3, wissen: 0, handel: 1 };

/** Choosing kinds of events; one always stays on. */
export function KindFilter({ kinds, onChange }: { kinds: Set<EventKind>; onChange: (kinds: Set<EventKind>) => void }) {
  return <div className="tl-kinds" role="group" aria-label="Arten von Ereignissen">
    {EVENT_KINDS.map(kind => <button key={kind} type="button" data-hue={KIND_HUES[kind]} aria-label={KIND_LABELS[kind]} aria-pressed={kinds.has(kind)}
      onClick={() => {
        const next = new Set(kinds);
        if (!next.has(kind)) next.add(kind);
        else if (next.size > 1) next.delete(kind);
        onChange(next);
      }}><i />{KIND_LABELS[kind]}</button>)}
  </div>;
}

export type Target = { type: "event" | "bridge"; id: number } | { type: "now"; year: number; near?: number };
const keyOf = (target: Target) => `${target.type}/${target.type === "now" ? target.year : target.id}`;
/** What is open in the card: names in it lead on, and back leads to where they were read. */
export function useTrail() {
  const [trail, setTrail] = useState<Target[]>([]);
  return {
    trail, current: trail.at(-1) ?? null,
    open: (target: Target) => setTrail([target]),
    close: () => setTrail([]),
    follow: (target: Target) => setTrail(current => current.length && keyOf(current.at(-1)!) === keyOf(target) ? current : [...current, target]),
    back: () => setTrail(current => current.slice(0, -1)),
    /** The neighbour takes the place of what is open, so back still leads to where the walk began. */
    step: (target: Target) => setTrail(current => [...current.slice(0, -1), target]),
  };
}
export type Trail = ReturnType<typeof useTrail>;

/** Names in a plain text that the timeline knows become buttons, each once. */
function LinkedText({ history, moment, text, onFollow }: { history: History; moment?: Moment; text: string; onFollow: (id: number) => void }) {
  const parts: ReactNode[] = [], linked = new Set<number>(moment ? [moment.event.id] : []);
  let cursor = 0;
  for (const match of findGlossaryTerms(text, history.glossary)) {
    const id = history.eventFor(match.noteId);
    if (id === undefined || linked.has(id) || match.noteId === moment?.note?.id) continue;
    linked.add(id);
    parts.push(text.slice(cursor, match.start), <button key={match.start} type="button" className="glossary-term" onClick={() => onFollow(id)}>{match.text}</button>);
    cursor = match.end;
  }
  return <p>{parts.map((part, index) => <Fragment key={index}>{part}</Fragment>)}{text.slice(cursor)}</p>;
}

/** Picture or colour dot, title, and when and where. */
export function MomentRow({ moment: { event, cover, portrait, lead }, region, onOpen }: { moment: Moment; region?: string; onOpen: () => void }) {
  return <button type="button" className="mo-row" data-hue={KIND_HUES[event.kind]} onClick={onOpen}>
    <span className={"mo-thumb" + (portrait ? " is-portrait" : "")}>{cover && lead ? <img src={cover.src} alt="" loading="lazy" decoding="async" /> : <i />}</span>
    <span><strong>{event.title}</strong><small>{formatEvent(event)}{region && ` · ${region}`}</small></span>
    <ChevronRight size={16} aria-hidden="true" />
  </button>;
}

const titleOf = (history: History, target: Target) => target.type === "now" ? `Um ${formatYear(target.year)}` : target.type === "event" ? history.moments[target.id].event.title : history.timeline.bridges[target.id].title;

/** One event, person, connection or year at a glance. Every name in it can be followed. */
export function MomentCard({ history, trail, lanes, kinds, sequence, noteId, sheet, showLabel, onShow, mention, leaveForEntry }: {
  mention?: Mention; leaveForEntry?: (next: () => void) => void;
  history: History; trail: Trail; lanes: TimelineLane[]; kinds?: Set<EventKind>;
  /** The events around this one in the view it was opened from. */
  sequence?: number[];
  /** The entry this card lies above; it needs no way to itself. */
  noteId?: string; sheet: boolean; showLabel?: string; onShow?: (moment: Moment) => void;
}) {
  const knowledge = useKnowledge();
  const { current, follow, close } = trail, { timeline, moments } = history;
  const moment = current?.type === "event" ? moments[current.id] : undefined, bridge = current?.type === "bridge" ? timeline.bridges[current.id] : undefined;
  const around = useMemo(() => moment ? { people: moment.portrait ? contemporaries(history, moment) : [], elsewhere: sameTime(history, moment) } : { people: [], elsewhere: [] }, [history, moment]);
  if (!current) return null;
  const region = (lane: string) => timeline.lanes.find(item => item.id === lane)?.name ?? lane, followEvent = (id: number) => follow({ type: "event", id });
  const openEntry = (id: string) => {
    if (leaveForEntry) leaveForEntry(() => knowledge!.openNote(id));
    else { close(); knowledge!.openNote(id); }
  };
  const event = moment?.event, previous = trail.trail.at(-2), title = titleOf(history, current);
  // Outside the list it was opened from, an event has its own region around it.
  const list = event ? sequence?.includes(event.id) ? sequence : moments.filter(item => item.event.lane === event.lane).sort((a, b) => a.event.year - b.event.year).map(item => item.event.id) : [];
  const at = event ? list.indexOf(event.id) : -1;
  const stepButton = (delta: -1 | 1) => { const next = list[at + delta]; return <Button variant="outline" size="icon" disabled={next === undefined} aria-label={next === undefined ? "Kein weiteres Ereignis" : `${delta < 0 ? "Davor" : "Danach"}: ${moments[next].event.title}`} title={next === undefined ? undefined : moments[next].event.title} onClick={() => trail.step({ type: "event", id: next })}>{delta < 0 ? <ChevronLeft size={19} /> : <ChevronRight size={19} />}</Button>; };
  const heading = <h3>{title}</h3>, entry = moment?.note && moment.note.id !== noteId && knowledge ? moment.note : undefined;
  // Without an entry of its own, an event still leads to the one of its region.
  const place = event && !moment.note && event.noteId !== noteId && knowledge?.workspace.notes.some(note => note.id === event.noteId) ? event.noteId : undefined;
  return <>
    <header className="tl-detail-head">
      {previous ? <button type="button" className="mo-back" onClick={trail.back}><ArrowLeft size={17} aria-hidden="true" /><span>{titleOf(history, previous)}</span></button>
        : <p className="tl-meta">{event ? <><i data-hue={KIND_HUES[event.kind]} />{region(event.lane)} · {KIND_LABELS[event.kind]}</> : bridge ? "Verbindung" : lanes.length > 1 ? "Was gleichzeitig geschah" : lanes[0]?.name}</p>}
      <button type="button" className="tl-close" aria-label="Schließen" onClick={close}><X size={18} /></button>
    </header>
    <div key={trail.trail.length + title} className="tl-detail-scroll">
      {moment?.cover && <img className={"tl-cover" + (moment.portrait ? " is-portrait" : "")} src={moment.cover.src} alt={moment.cover.alt} />}
      {sheet ? <SheetTitle asChild>{heading}</SheetTitle> : heading}
      {moment && event ? <>
        <p className="tl-date">{formatEvent(event)}{previous && ` · ${region(event.lane)}`}</p>
        {event.text && <LinkedText history={history} moment={moment} text={event.text} onFollow={followEvent} />}
        {mention && <MentionQuote mention={mention} />}
        <HistoryFigure event={event} />
        {event.why && <div><h4>Warum das wichtig ist</h4><LinkedText history={history} moment={moment} text={event.why} onFollow={followEvent} /></div>}
        {around.people.length > 0 && <div><h4>Lebten zur selben Zeit</h4><div className="mo-people">{around.people.map(item => <button key={item.event.id} type="button" onClick={() => followEvent(item.event.id)}>
          <img src={item.cover!.src} alt="" loading="lazy" decoding="async" /><strong>{item.event.title}</strong><small>{formatEvent(item.event)}</small></button>)}</div></div>}
        {around.elsewhere.length > 0 && <div><h4>Zur selben Zeit woanders</h4><div className="mo-rows">{around.elsewhere.map(item => <MomentRow key={item.event.id} moment={item} region={region(item.event.lane)} onOpen={() => followEvent(item.event.id)} />)}</div></div>}
      </> : bridge ? <>
        {bridge.text && <LinkedText history={history} text={bridge.text} onFollow={followEvent} />}
        <ul>{bridge.points.map(([lane, year], index) => <li key={index}>{region(lane)} <span>ca. {formatYear(year)}</span></li>)}</ul>
      </> : current.type === "now" && <NowList history={history} lanes={lanes} kinds={kinds} year={current.year} near={current.near} onFollow={followEvent} />}
    </div>
    {event && (list.length > 1 || entry || place || onShow) && <div className="tl-actions">
      {stepButton(-1)}
      {onShow && <Button variant="outline" onClick={() => onShow(moment!)}>{showLabel}</Button>}
      {entry && <Button onClick={() => openEntry(entry.id)}>Eintrag öffnen</Button>}
      {place && <Button variant="outline" onClick={() => openEntry(place)}>Zur Region</Button>}
      {!entry && !place && !onShow && <span />}
      {stepButton(1)}
    </div>}
  </>;
}

/** All regions at one moment: their epochs and what is close to that year. */
function NowList({ history: { timeline, moments }, lanes, kinds, year, near = reachAround(year), onFollow }: { history: History; lanes: TimelineLane[]; kinds?: Set<EventKind>; year: number; near?: number; onFollow: (id: number) => void }) {
  const away = (item: Moment) => yearsApart(item.event, { year });
  return <section className="tl-now" aria-label="Was gleichzeitig geschah">{lanes.map(lane => {
    const eras = timeline.periods.filter(period => period.lane === lane.id && period.start <= year && period.end >= year);
    const nearby = moments.filter(item => item.event.lane === lane.id && (!kinds || kinds.has(item.event.kind)) && away(item) <= near).sort((a, b) => a.event.rank - b.event.rank || away(a) - away(b)).slice(0, 3).sort((a, b) => a.event.year - b.event.year);
    return <article key={lane.id}><h4>{lane.name}</h4><p>{eras.map(era => `${era.name} (${formatSpan(era.start, era.end)})`).join(" · ") || "Keine Epoche eingetragen"}</p>
      {nearby.length > 0 && <div className="mo-rows">{nearby.map(item => <MomentRow key={item.event.id} moment={item} onOpen={() => onFollow(item.event.id)} />)}</div>}
    </article>;
  })}</section>;
}

/** The card as a sheet: from below on phones, from the right where there is room. */
export function MomentSheet(props: Omit<Parameters<typeof MomentCard>[0], "sheet">) {
  const focus = useReturnFocus(), { current, close } = props.trail;
  return <Sheet open={!!current} onOpenChange={open => { if (!open) close(); }}>
    <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} className="tl-detail tl-sheet" {...focus}
      onEscapeKeyDown={event => { event.preventDefault(); close(); }}>
      <MomentCard {...props} sheet />
    </SheetContent>
  </Sheet>;
}

/** Prefer a historical event where available and keep the rest of the library within reach. */
export function useEntryLinks(note: Note) {
  const { workspace: { notes, topics } } = useKnowledge()!;
  const general = useGlossary();
  const history = useMemo(() => {
    const root = rootTopicId(topics, note.topicId);
    return root ? areaHistory(notes, topics, root) : null;
  }, [notes, topics, note.topicId]);
  const trail = useTrail();
  const [context, setContext] = useState<{ id: number; mention?: Mention }>();
  const { begin, close } = usePreviewBack(trail.close);
  const glossary = useMemo(() => history && general ? withEntryTerms(history.glossary, general.glossary)
    : history?.glossary ?? general?.glossary, [history, general]);
  // The text is drawn with this object; it only changes with its words.
  const open: GlossaryApi["open"] = (link, term, origin) => {
    const mention = origin && mentionAt(origin, splitNoteTitle(note.title).head);
    const id = history?.eventFor(link);
    if (id === undefined) { general?.open(link, term, origin, mention); return; }
    begin();
    setContext({ id, mention });
    trail.open({ type: "event", id });
  };
  const latest = useRef(open);
  useEffect(() => { latest.current = open; });
  const links = useMemo<GlossaryApi | null>(() => glossary ? { glossary, everySection: true, open: (...args) => latest.current(...args) } : null, [glossary]);
  const mention = trail.trail.length === 1 && trail.current?.type === "event" && trail.current.id === context?.id ? context.mention : undefined;
  return { glossary: links, sheet: history && <MomentSheet history={history} trail={{ ...trail, close: () => close() }}
    lanes={history.timeline.lanes} noteId={note.id} mention={mention} leaveForEntry={close} /> };
}
