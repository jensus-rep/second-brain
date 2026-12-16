"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Link2, List, Network } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Note, Workspace } from "@/lib/brain/model";
import { flattenTopics, getTopicDescendantIds, getTopicOptionLabel } from "@/lib/brain/topics";

function connectedNotes(notes: Note[]) {
  const links = new Map(notes.map(note => [note.id, new Set<Note>()]));
  const byId = new Map(notes.map(note => [note.id, note]));
  for (const note of notes) {
    for (const id of note.relatedIds) {
      const other = byId.get(id);
      if (!other || id === note.id) continue;
      links.get(note.id)?.add(other);
      links.get(id)?.add(note);
    }
  }
  return links;
}

function ConnectionGraph({ notes, links, open }: {
  notes: Note[];
  links: Map<string, Set<Note>>;
  open: (id: string) => void;
}) {
  const [active, setActive] = useState<Note | null>(null);
  const rows = Math.ceil(notes.length / 2);
  const positions = new Map(notes.map((note, i) => [note, {
    index: i, x: i % 2 ? 100 : 0, y: Math.floor(i / 2) * 100 + 50,
  }]));
  return <div className="connection-diagram" role="group" aria-label="Verbindungen zwischen deinen Wissensnotizen">
    <svg viewBox={`0 0 100 ${rows * 100}`} preserveAspectRatio="none" aria-hidden="true">
      {notes.flatMap(note => {
        const from = positions.get(note)!;
        return [...links.get(note.id)!].map(other => {
          const to = positions.get(other);
          if (!to || to.index <= from.index) return null;
          // A link between two notes on the same side bends into the middle.
          const bend = from.x === to.x ? Math.min(60, 16 + (to.y - from.y) / 10) : 50;
          const highlighted = active === note || active === other;
          return <path key={JSON.stringify([note.id, other.id])}
            d={`M${from.x} ${from.y} C${from.x ? 100 - bend : bend} ${from.y} ${to.x ? 100 - bend : bend} ${to.y} ${to.x} ${to.y}`}
            stroke={highlighted ? "var(--primary)" : "var(--k-strong)"} opacity={!active || highlighted ? 1 : .35}
            strokeWidth={highlighted ? 2.5 : 1.5} vectorEffect="non-scaling-stroke" fill="none" />;
        });
      })}
    </svg>
    {notes.map(note => <button key={note.id} type="button" className="graph-node" title={note.title}
      data-linked={!!active && (note === active || links.get(active.id)?.has(note))}
      onPointerEnter={() => setActive(note)} onPointerLeave={() => setActive(null)}
      onFocus={() => setActive(note)} onBlur={() => setActive(null)} onClick={() => open(note.id)}>
      <span>{note.title}</span>
    </button>)}
  </div>;
}

export function KnowledgeConnections({ workspace, open }: { workspace: Workspace; open: (id: string) => void }) {
  const all = useMemo(() => workspace.notes.filter(note => !note.archived), [workspace.notes]);
  const links = useMemo(() => connectedNotes(all), [all]);
  const [selectedTopic, setSelectedTopic] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const scope = getTopicDescendantIds(workspace.topics, selectedTopic);
  const matching = all.filter(n => !selectedTopic || !!n.topicId && scope.has(n.topicId));
  const notes = matching.slice(0, 40);
  const [startView] = useState(() => all.length > 12 || (typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches) ? "list" : "map");
  return <Tabs defaultValue={startView} className="atlas-board connections">
    <div className="connections-tools">
      <select aria-label="Thema der Verbindungen" value={selectedTopic} onChange={event => {
        setSelectedTopic(event.target.value);
        setExpanded(null);
      }}>
        <option value="">Alle Themen</option>
        {flattenTopics(workspace.topics).map(({ topic }) => <option key={topic.id} value={topic.id}>{getTopicOptionLabel(workspace.topics, topic.id)}</option>)}
      </select>
      <TabsList aria-label="Darstellung der Verbindungen">
        <TabsTrigger value="list" aria-label="Verbindungen als Liste" title="Liste"><List size={18} /></TabsTrigger>
        <TabsTrigger value="map" aria-label="Verbindungen als Grafik" title="Grafik"><Network size={18} /></TabsTrigger>
      </TabsList>
    </div>
    {!matching.length && <p className="small-note">Für diese Auswahl gibt es noch keine Notizen.</p>}
    <TabsContent value="list" className="connection-list">
      {matching.map(note => {
        const related = links.get(note.id)!;
        const isOpen = expanded === note.id;
        return <article key={note.id}>
          <div className="connection-row">
            <button type="button" onClick={() => open(note.id)}>{note.title}</button>
            {related.size ? <button type="button" className="connection-count" aria-expanded={isOpen}
              aria-label={`${related.size} ${related.size === 1 ? "Verbindung" : "Verbindungen"} zu „${note.title}“`} onClick={() => setExpanded(isOpen ? null : note.id)}>
              <Link2 size={16} />{related.size}<ChevronDown size={16} />
            </button> : <small>Keine Links</small>}
          </div>
          {isOpen && <ul>{[...related].map(item => <li key={item.id}>
            <button type="button" onClick={() => open(item.id)}>{item.title}<ChevronRight size={16} /></button>
          </li>)}</ul>}
        </article>;
      })}
    </TabsContent>
    <TabsContent value="map" className="connection-graph">
      {!!notes.length && <div className="knowledge-map">
        <ConnectionGraph key={selectedTopic} notes={notes} links={links} open={open} />
        <div className="map-caption"><Link2 size={16} />{matching.length > 40 ? "40 von " + matching.length + " Notizen. Die Liste zeigt alle." : "Wähle eine Notiz zum Lesen."}</div>
      </div>}
    </TabsContent>
  </Tabs>;
}
