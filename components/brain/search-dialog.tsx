"use client";

import { useDeferredValue, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { BookOpen, FolderOpen, Hash, Layers3, Search, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { rootTopicId, rootTopics } from "@/lib/brain/areas";
import { plural } from "@/lib/brain/format";
import { splitNoteTitle } from "@/lib/brain/glossary";
import { shortTitle } from "@/lib/brain/knowledge-map";
import type { Flashcard, Note, Topic, Workspace } from "@/lib/brain/model";
import { cardText, excerpt, fold, markHits, plainText, searchAll, searchTerms } from "@/lib/brain/search-all";
import { getTopicDescendantIds } from "@/lib/brain/topics";
import { EntryThumb } from "./entry-parts";
import { useKnowledge } from "./knowledge-context";

export type SearchAction = { label: string; icon: LucideIcon; run: () => void };
type Hit = { key: string; title: string; detail?: string; side?: string; thumb: ReactNode; run: () => void };
/** A hit is prepared only when it is shown, because its passage has to be cut from the text. */
type Group = { id: string; title: string; limit: number; total: number; hit: (index: number) => Hit };
type Targets = { actions: SearchAction[]; openArea: (topicId: string) => void; openCard: (card: Flashcard) => void; openTag: (tag: string) => void; openScript: (scriptId: string, chapterId: string) => void };

const STEP = 30;
const Mark = ({ text, terms }: { text: string; terms: string[] }) => markHits(text, terms).map((part, index) => part.hit ? <mark key={index}>{part.text}</mark> : part.text);
const IconThumb = ({ icon: Icon }: { icon: LucideIcon }) => <span className="sb-thumb"><Icon size={19} aria-hidden="true" /></span>;

/** Why the entry was found: its subtitle for a hit in the title, otherwise the passage with the words. */
function noteDetail(note: Note, terms: string[]): string {
  const holds = (text: string) => { const folded = fold(text); return terms.every(term => folded.includes(term)); };
  if (holds(note.title)) return splitNoteTitle(note.title).subtitle || note.summary;
  if (holds([note.title, note.summary, ...note.tags].join(" "))) return excerpt(note.summary, terms);
  return excerpt(plainText(note.content), terms, note.summary);
}

function useGroups(workspace: Workspace, query: string, { actions, openArea, openCard, openTag, openScript }: Targets): Group[] {
  const { status, previewNote } = useKnowledge()!;
  const { notes, topics: folders } = workspace;
  const result = useMemo(() => searchAll(workspace, query), [workspace, query]);
  const notesOf = useMemo(() => {
    const counts = new Map<string, number>();
    for (const note of notes) if (!note.archived && note.topicId) counts.set(note.topicId, (counts.get(note.topicId) ?? 0) + 1);
    return (topic: Topic) => [...getTopicDescendantIds(folders, topic.id)].reduce((sum, id) => sum + (counts.get(id) ?? 0), 0);
  }, [notes, folders]);
  const terms = searchTerms(query);
  const areaOf = (topicId: string | null | undefined) => {
    const id = rootTopicId(folders, topicId), root = folders.find(topic => topic.id === id);
    return root ? shortTitle(root.title) : "";
  };
  const group = <T,>(id: string, title: string, limit: number, items: T[], hit: (item: T) => Hit): Group => ({ id, title, limit, total: items.length, hit: index => hit(items[index]) });
  const topics = (items: Topic[], limit: number) => group("topics", "Gebiete", limit, items, topic => ({
    key: topic.id, title: topic.title, detail: [topic.parentId && areaOf(topic.id), plural(notesOf(topic), "Eintrag", "Einträge")].filter(Boolean).join(" · "),
    thumb: <IconThumb icon={FolderOpen} />, run: () => openArea(topic.id),
  }));
  const matching = group("actions", "Aktionen", STEP, actions.filter(action => terms.every(term => fold(action.label).includes(term))), ({ label, icon, run }) => ({ key: label, title: label, thumb: <IconThumb icon={icon} />, run }));
  if (!terms.length) return [topics(rootTopics(folders), STEP), matching];
  const sequence = result.notes.map(note => note.id);
  return [
    topics(result.topics, 4),
    group("notes", "Einträge", 6, result.notes, note => ({
      key: note.id, title: splitNoteTitle(note.title).head, detail: noteDetail(note, terms), side: areaOf(note.topicId),
      thumb: <EntryThumb note={note} status={status.ofNote(note.id)} />, run: () => previewNote(note.id, { sequence }),
    })),
    group("cards", "Karten", 5, result.cards, card => {
      const { question, answer } = cardText(card);
      return { key: card.id, title: question, detail: excerpt(answer, terms), thumb: <IconThumb icon={Layers3} />, run: () => openCard(card) };
    }),
    group("chapters", "Skript", 3, result.chapters, ({ script, chapter, index }) => {
      const named = terms.every(term => fold(chapter.title).includes(term));
      return { key: chapter.id, title: chapter.title, detail: `Kapitel ${index + 1}` + (named ? "" : " · " + excerpt(plainText(chapter.content), terms)), side: areaOf(script.topicId), thumb: <IconThumb icon={BookOpen} />, run: () => openScript(script.id, chapter.id) };
    }),
    group("tags", "Tags", 3, result.tags, ({ tag, notes }) => ({ key: tag, title: tag, detail: plural(notes, "Eintrag", "Einträge"), thumb: <IconThumb icon={Hash} />, run: () => openTag(tag) })),
    matching,
  ];
}

/** Input and hits. The input comes first, so the dialog puts the keyboard there; arrow keys move the choice. */
function SearchPanel({ query, onQueryChange, onClose, ...targets }: Targets & { query: string; onQueryChange: (query: string) => void; onClose: () => void }) {
  const { workspace } = useKnowledge()!;
  // Typing stays immediate; the hits follow as soon as the browser has time.
  const shown = useDeferredValue(query);
  const groups = useGroups(workspace, shown, targets).filter(group => group.total);
  const terms = searchTerms(shown);
  const [more, setMore] = useState<Record<string, number>>({});
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const sections = groups.map(group => {
    const count = Math.min(group.total, group.limit + (more[group.id] ?? 0));
    return { ...group, visible: Array.from({ length: count }, (_, index) => group.hit(index)), rest: group.total - count };
  });
  const rows = sections.flatMap(section => [...section.visible.map(hit => () => { onClose(); hit.run(); }), ...(section.rest ? [() => setMore(current => ({ ...current, [section.id]: (current[section.id] ?? 0) + STEP }))] : [])]);
  const choice = Math.min(active, rows.length - 1);
  const starts = sections.map((_, index) => sections.slice(0, index).reduce((sum, section) => sum + section.visible.length + (section.rest ? 1 : 0), 0));
  function move(event: KeyboardEvent) {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); rows[choice]?.(); return; }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" || !rows.length) return;
    event.preventDefault();
    const next = (choice + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
    setActive(next);
    list.current?.querySelector(`#sb-hit-${next}`)?.scrollIntoView({ block: "nearest" });
  }
  const option = (index: number) => ({ id: `sb-hit-${index}`, role: "option", type: "button" as const, tabIndex: -1, "aria-selected": index === choice, onClick: rows[index], onPointerMove: () => setActive(index) });
  return <>
    <div className="sb-search-head">
      <Search size={22} aria-hidden="true" />
      <input type="search" role="combobox" aria-label="Alles durchsuchen" placeholder="Eintrag, Karte, Kapitel" aria-expanded="true" aria-controls="sb-hits" aria-activedescendant={rows.length ? `sb-hit-${choice}` : undefined} autoComplete="off" spellCheck={false} maxLength={500}
        value={query} onFocus={event => event.target.select()} onKeyDown={move} onChange={event => { onQueryChange(event.target.value); setActive(0); setMore({}); list.current?.scrollTo({ top: 0 }); }} />
      <DialogClose asChild><Button variant="ghost" size="icon" aria-label="Suche schließen"><X aria-hidden="true" /></Button></DialogClose>
    </div>
    <div className="sb-hits" id="sb-hits" role="listbox" aria-label="Treffer" ref={list}>
      {sections.map((section, index) => <div key={section.id} role="group" aria-label={section.title}>
        <h3 aria-hidden="true">{section.title}{terms.length > 0 && section.total > section.limit && ` · ${section.total}`}</h3>
        {section.visible.map((hit, position) => <button key={hit.key} className="sb-hit" {...option(starts[index] + position)}>
          {hit.thumb}<span><strong><Mark text={hit.title} terms={terms} /></strong>{hit.detail && <small><Mark text={hit.detail} terms={terms} /></small>}</span>{hit.side && <small>{hit.side}</small>}
        </button>)}
        {section.rest > 0 && <button className="sb-hit is-more" {...option(starts[index] + section.visible.length)}>{plural(section.rest, "weiterer", "weitere")}</button>}
      </div>)}
      {!sections.length && <p className="sb-empty">Nichts gefunden</p>}
    </div>
  </>;
}

/** One search for everything, best hits first. The last words stay for the next time; `preset` brings its own. */
export function SearchDialog({ open, onOpenChange, preset, ...targets }: Targets & { open: boolean; onOpenChange: (open: boolean) => void; preset: { query: string } | null }) {
  const [query, setQuery] = useState(preset?.query ?? "");
  const [seen, setSeen] = useState(preset);
  if (preset !== seen) { setSeen(preset); if (preset) setQuery(preset.query); }
  const focus = useReturnFocus();
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sb-search" showCloseButton={false} aria-describedby={undefined} {...focus}>
      <DialogTitle className="sr-only">Suche</DialogTitle>
      <SearchPanel {...targets} query={query} onQueryChange={setQuery} onClose={() => onOpenChange(false)} />
    </DialogContent>
  </Dialog>;
}
