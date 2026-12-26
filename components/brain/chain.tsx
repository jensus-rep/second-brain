"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TERM_TYPES, termOrigins, type Chain, type ChainStation, type TermType } from "@/lib/brain/content-blocks";
import { splitNoteTitle } from "@/lib/brain/glossary";
import type { Note, Workspace } from "@/lib/brain/model";
import { getTopicDescendantIds } from "@/lib/brain/topics";
import { useKnowledge } from "./knowledge-context";

const TYPE_LABELS: Record<TermType, string> = { literatur: "Literatur", konstrukt: "Konstrukt", daten: "Daten", artefakt: "Artefakt" };
const TYPE_ICONS: Record<TermType, ReactNode> = {
  literatur: <path d="M2.5 3.5h4A1.5 1.5 0 0 1 8 5v8a1.5 1.5 0 0 0-1.5-1.5h-4zM13.5 3.5h-4A1.5 1.5 0 0 0 8 5v8a1.5 1.5 0 0 1 1.5-1.5h4z" />,
  konstrukt: <path d="M6 2.5c-1.5 0-2 .7-2 2V6c0 1-.6 1.6-1.5 2 .9.4 1.5 1 1.5 2v1.5c0 1.3.5 2 2 2M10 2.5c1.5 0 2 .7 2 2V6c0 1 .6 1.6 1.5 2-.9.4-1.5 1-1.5 2v1.5c0 1.3-.5 2-2 2" />,
  daten: <path d="M3 13V8M6.5 13V4M10 13V9.5M13.5 13V6" />,
  artefakt: <><rect x="2" y="3" width="12" height="10" rx="2" /><path d="M6.5 6.5L5 8l1.5 1.5M9.5 6.5L11 8 9.5 9.5" /></>,
};
const TypeIcon = ({ type }: { type: TermType }) => <svg viewBox="0 0 16 16" aria-hidden="true">{TYPE_ICONS[type]}</svg>;

/** The entries of a station: those it names, then everything in its folder. */
export function stationNotes({ notes, topics }: Pick<Workspace, "notes" | "topics">, station: ChainStation): Note[] {
  const scope = station.thema ? getTopicDescendantIds(topics, station.thema) : null;
  const listed = (station.notizen ?? []).flatMap(id => notes.find(note => note.id === id && !note.archived) ?? []);
  return [...listed, ...scope ? notes.filter(note => !note.archived && note.topicId && scope.has(note.topicId) && !listed.includes(note)) : []];
}

/** Where an entry stands in the chain: its station, on parallel ways also the way. */
function placeOf(workspace: Workspace, chain: Chain, noteId: string): string[] {
  const holds = (station: ChainStation) => stationNotes(workspace, station).some(note => note.id === noteId);
  for (const station of chain.stationen) {
    const path = station.wege?.find(holds);
    if (path) return [station.id, path.id];
    if (!station.wege?.length && holds(station)) return [station.id];
  }
  return [];
}

export function ChainView({ chain, focusTopicId, noteId, selectedId, onSelect }: {
  chain: Chain; focusTopicId?: string; noteId?: string;
  /** The entry that is shown beside the chain. */
  selectedId?: string; onSelect?: (noteId: string) => void;
}) {
  const knowledge = useKnowledge();
  const terms = useMemo(() => new Map(chain.begriffe.map(term => [term.name, term])), [chain]);
  const origins = useMemo(() => termOrigins(chain), [chain]);
  const [marked, setMarked] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(() => new Set(chain.stationen.flatMap(station => {
    const path = station.wege?.find(item => item.thema && item.thema === focusTopicId);
    return path ? [station.id, path.id] : station.thema && station.thema === focusTopicId ? [station.id] : [];
  })));
  // The station of the shown entry unfolds, also when reading on leads into the next one.
  const [shownId, setShownId] = useState<string>();
  const place = knowledge && selectedId ? placeOf(knowledge.workspace, chain, selectedId) : [];
  if (selectedId !== shownId) { setShownId(selectedId); setOpen(current => new Set([...current, ...place])); }
  const columns = chain.spalten ?? ["Voraussetzung", "Station", "Ergebnis"];
  const used = TERM_TYPES.filter(type => chain.begriffe.some(term => term.typ === type));

  const toggle = (id: string) => setOpen(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; });
  function chip(name: string, station: ChainStation, produced: boolean) {
    const term = terms.get(name);
    const from = produced ? undefined : origins.get(name);
    const label = <>{term && <TypeIcon type={term.typ} />}{name}{from && from !== station.id.split(".")[0] && <b className="chain-from" aria-label={`aus Station ${from}`}>{from}</b>}</>;
    const props = { className: "chain-chip" + (produced ? " is-result" : "") + (marked && marked === name ? " is-marked" : ""), "data-type": term?.typ, onPointerEnter: () => setMarked(name), onPointerLeave: () => setMarked(null), onFocus: () => setMarked(name), onBlur: () => setMarked(null) };
    return <span className="chain-item" key={name}>{term?.text ? <Popover><PopoverTrigger asChild><button type="button" {...props}>{label}</button></PopoverTrigger><PopoverContent className="chain-popover" collisionPadding={12}><strong>{name}</strong><p>{term.text}</p></PopoverContent></Popover> : <span {...props}>{label}</span>}</span>;
  }
  function renderStation(station: ChainStation) {
    const notes = knowledge ? stationNotes(knowledge.workspace, station) : [];
    const noteIds = new Set(notes.map(note => note.id));
    const cards = knowledge ? knowledge.workspace.cards.filter(card => card.noteId && noteIds.has(card.noteId)).length : 0;
    const questions = knowledge ? knowledge.workspace.quizQuestions.filter(question => question.noteIds?.some(id => noteIds.has(id))).length : 0;
    const expandable = !!station.wege?.length || notes.length > 0 || !!station.details?.length;
    const expanded = open.has(station.id), here = place.includes(station.id) ? "location" : undefined;
    const body = <><span className="chain-number">{station.id}</span><span className="chain-title">{station.titel}</span>{expandable ? <ChevronDown size={18} aria-hidden="true" className="chain-caret" /> : <span />}{station.regel && <span className="chain-rule">{station.regel}</span>}{station.offen && <span className="chain-open"><b aria-hidden="true">?</b>{station.offen}</span>}</>;
    return <div className="chain-station" key={station.id}>
      <div className="chain-side is-left">{station.links && <span className="chain-item chain-text">{station.links}</span>}{station.eingabe?.map(name => chip(name, station, false))}</div>
      {expandable ? <button type="button" className="chain-node" aria-current={here} aria-expanded={expanded} onClick={() => toggle(station.id)}>{body}</button> : <div className="chain-node">{body}</div>}
      <div className="chain-side is-right">{station.rechts && <span className="chain-item chain-text">{station.rechts}</span>}{station.ergebnis?.map(name => chip(name, station, true))}</div>
      {expanded && !station.wege?.length && <div className="chain-panel">
        {station.details?.map(detail => <div className="chain-entry" key={detail.titel}><b>{detail.titel}</b><p>{detail.text}</p></div>)}
        {notes.map(note => {
          if (note.id === noteId) return null;
          const { head, subtitle } = splitNoteTitle(note.title);
          const own = knowledge!.workspace.cards.filter(card => card.noteId === note.id).length;
          return <button type="button" className="chain-entry" key={note.id} data-reader-entry={onSelect ? undefined : note.id}
            aria-pressed={onSelect ? note.id === selectedId : undefined}
            onClick={() => onSelect ? onSelect(note.id) : knowledge!.openNote(note.id, notes.map(item => item.id))}>
            <b>{head}</b><em>{own > 0 && `${own} ${own === 1 ? "Karte" : "Karten"}`}</em>
            <p>{onSelect ? subtitle : note.summary}</p>
          </button>;
        })}
      </div>}
      {expanded && !!station.wege?.length && <div className="chain-paths">{station.wege.map(renderStation)}</div>}
      <div className="chain-gate">{station.wege?.length ? <button type="button" className="chain-check" aria-expanded={expanded} onClick={() => toggle(station.id)}>∥ {station.wege.length} Wege</button>
        : cards > 0 ? <button type="button" className="chain-check" onClick={() => knowledge!.studyNotes([...noteIds])}>◆ {cards} {cards === 1 ? "Karte" : "Karten"}{questions > 0 && ` · ${questions} ${questions === 1 ? "Frage" : "Fragen"}`}</button>
        : station.hinweis ? <span className="chain-check is-quiet">{station.hinweis}</span>
        : notes.length > 0 ? <span className="chain-check is-quiet">noch keine Karten</span> : null}</div>
    </div>;
  }

  return <div className={"chain" + (marked ? " is-marking" : "")}>
    {used.length > 0 && <div className="chain-legend" aria-hidden="true">{used.map(type => <span key={type} className="chain-chip is-result" data-type={type}><TypeIcon type={type} />{TYPE_LABELS[type]}</span>)}</div>}
    <div className="chain-flow">
      <div className="chain-columns" aria-hidden="true">{columns.map(column => <span key={column}>{column}</span>)}</div>
      {chain.stationen.map(renderStation)}
    </div>
  </div>;
}
