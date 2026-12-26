"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CardStatus } from "@/lib/brain/card-status";
import { formatNumber } from "@/lib/brain/format";
import { splitNoteTitle } from "@/lib/brain/glossary";
import { shortTitle } from "@/lib/brain/knowledge-map";
import { areaTopicId, areaTopics } from "@/lib/brain/languages";
import type { Note } from "@/lib/brain/model";
import { useMedia } from "@/hooks/use-media";
import { CardCount, EntryLevel, EntryPicture, EntryThumb } from "./entry-parts";
import { useKnowledge } from "./knowledge-context";
import { PageHead } from "./shell";

const PORTION = 30;
const UNASSIGNED = "::unassigned";
const STATES = {
  all: ["Alle Einträge", () => true],
  due: ["Mit fälligen Karten", (_, status) => status.due > 0],
  fresh: ["Noch nie geübt", (_, status) => status.cards > 0 && status.fresh === status.cards],
  bare: ["Ohne Karten", (_, status) => !status.cards],
  favorites: ["Favoriten", note => note.favorite],
  archive: ["Archiv", () => true],
} satisfies Record<string, [string, (note: Note, status: CardStatus) => boolean]>;
const ORDERS = {
  recent: ["Neueste zuerst", (a, b) => b.note.updatedAt.localeCompare(a.note.updatedAt)],
  title: ["A bis Z", (a, b) => a.note.title.localeCompare(b.note.title, "de")],
  due: ["Meiste fällige Karten", (a, b) => b.status.due - a.status.due || b.note.updatedAt.localeCompare(a.note.updatedAt)],
} satisfies Record<string, [string, (a: Row, b: Row) => number]>;

type Row = { note: Note; status: CardStatus; areaId: string };
export type LibraryFilter = { areaId: string; state: keyof typeof STATES; order: keyof typeof ORDERS; tag: string };
export const ALL_ENTRIES: LibraryFilter = { areaId: "", state: "all", order: "recent", tag: "" };

function Choice<K extends string>({ label, value, options, onChange }: { label: string; value: K; options: Record<K, [string, ...unknown[]]>; onChange: (value: K) => void }) {
  return <label className="sb-select"><select aria-label={label} value={value} onChange={event => onChange(event.target.value as K)}>
    {(Object.keys(options) as K[]).map(key => <option key={key} value={key}>{options[key][0]}</option>)}
  </select><ChevronDown size={17} aria-hidden="true" /></label>;
}

/** All entries, narrowed by state and Gebiet and shown in portions: as pictures, on phones as compact rows. */
export function LibraryView({ filter, onFilter, onNewNote, loading }: { filter: LibraryFilter; onFilter: (filter: LibraryFilter) => void; onNewNote: () => void; loading: boolean }) {
  const { workspace, status, previewNote } = useKnowledge()!;
  const [count, setCount] = useState(PORTION);
  const pictures = useMedia("(width >= 840px)");
  const rows = useMemo(() => {
    const [, matches] = STATES[filter.state];
    return workspace.notes.filter(note => note.archived === (filter.state === "archive") && (!filter.tag || note.tags.includes(filter.tag)))
      .map((note): Row => ({ note, status: status.ofNote(note.id), areaId: areaTopicId(workspace, note.topicId) ?? UNASSIGNED }))
      .filter(row => matches(row.note, row.status));
  }, [workspace, status, filter.state, filter.tag]);
  const shown = useMemo(() => rows.filter(row => !filter.areaId || row.areaId === filter.areaId).sort(ORDERS[filter.order][1]), [rows, filter.areaId, filter.order]);
  const titles = useMemo(() => new Map(areaTopics(workspace).map(topic => [topic.id, shortTitle(topic.title)])), [workspace]);
  const change = (update: Partial<LibraryFilter>) => { setCount(PORTION); onFilter({ ...filter, ...update }); };
  const unassigned = workspace.notes.some(note => !note.topicId);
  const areas = [["", "Alle"], ...titles, ...(unassigned ? [[UNASSIGNED, "Ohne Thema"]] : [])];
  return <section className="sb-library" aria-label="Bibliothek">
    <PageHead title="Bibliothek">
      <div className="sb-selects">
        <Choice label="Zustand" value={filter.state} options={STATES} onChange={state => change({ state })} />
        <Choice label="Reihenfolge" value={filter.order} options={ORDERS} onChange={order => change({ order })} />
      </div>
      <Button variant="outline" size="icon" aria-label="Neue Notiz" title="Neue Notiz" disabled={loading} onClick={onNewNote}><Plus aria-hidden="true" /></Button>
    </PageHead>
    <div className="sb-chips" role="group" aria-label="Gebiet">
      {filter.tag && <button type="button" className="sb-chip" aria-pressed="true" aria-label={`Tag ${filter.tag} entfernen`} onClick={() => change({ tag: "" })}>#{filter.tag}<X size={16} aria-hidden="true" /></button>}
      {areas.map(([id, title]) => <button key={id} type="button" className="sb-chip" aria-pressed={filter.areaId === id} onClick={() => change({ areaId: id })}>{title} <small>{id ? rows.filter(row => row.areaId === id).length : rows.length}</small></button>)}
    </div>
    {shown.length > 0 ? <div className={"sb-rows" + (pictures ? " is-gallery" : "")}>
      {shown.slice(0, count).map(({ note, status: cards, areaId }) => { const { head, subtitle } = splitNoteTitle(note.title);
        return <button key={note.id} type="button" className="sb-row" data-reader-entry={note.id} onClick={() => previewNote(note.id, { sequence: shown.map(row => row.note.id) })}>
          {pictures ? <EntryPicture content={note.content} fallback={head.slice(0, 1)} /> : <EntryThumb note={note} status={cards} />}
          <span className="sb-row-text"><strong>{head}</strong><small>{subtitle || note.summary}</small><EntryLevel note={note} /></span>
          <span className="sb-row-side"><span><CardCount status={cards} /></span>{!filter.areaId && <small>{titles.get(areaId)}</small>}</span>
        </button>; })}
    </div> : <p className="sb-empty">{workspace.notes.length ? "Hier ist nichts" : "Noch keine Einträge"}</p>}
    {shown.length > count && <div className="sb-more"><Button variant="outline" onClick={() => setCount(count + PORTION)}>Weitere {Math.min(PORTION, shown.length - count)} von {formatNumber(shown.length)}</Button></div>}
  </section>;
}
