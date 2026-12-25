"use client";

import { Fragment, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMedia } from "@/hooks/use-media";
import { areaScope } from "@/lib/brain/area-practice";
import { studyRound, sumStatus, type StudyRound } from "@/lib/brain/card-status";
import { formatNumber, plural } from "@/lib/brain/format";
import { splitNoteTitle } from "@/lib/brain/glossary";
import type { Note, Topic, Workspace } from "@/lib/brain/model";
import type { Route } from "@/lib/brain/routes";
import { flattenTopics, getTopicAncestors, getTopicDescendantIds } from "@/lib/brain/topics";
import { EntryPane } from "./entry-pane";
import { CardBar, CardCount } from "./entry-parts";
import { useKnowledge } from "./knowledge-context";
import { useShell } from "./shell";
import { usePlace } from "./use-place";

type Folder = { id: string; title: string; notes: Note[]; groups: { title: string; notes: Note[] }[] };

/** The folders of a Gebiet with everything below them, and at the end the entries that lie directly in it. Languages have their own page. */
function foldersOf(workspace: Pick<Workspace, "notes" | "topics" | "cards">, root: Topic): Folder[] {
  const { notes, topics } = workspace, shown = areaScope(workspace, root.id);
  const active = notes.filter(note => !note.archived && shown.has(note.topicId ?? ""));
  const inOrder = (topicId: string) => active.filter(note => note.topicId === topicId)
    .sort((a, b) => Number(b.tags.includes("einstieg")) - Number(a.tags.includes("einstieg")) || a.title.localeCompare(b.title, "de", { numeric: true }));
  const all = flattenTopics(topics).map(entry => entry.topic);
  const folder = (topic: Topic, title: string, scope: Set<string>): Folder => {
    const groups = all.filter(item => scope.has(item.id)).map(item => {
      const path = [...getTopicAncestors(topics, item.id), item];
      return { title: path.slice(path.findIndex(step => step.id === topic.id) + 1).map(step => step.title).join(" › "), notes: inOrder(item.id) };
    }).filter(group => group.notes.length);
    return { id: topic.id, title, groups, notes: groups.flatMap(group => group.notes) };
  };
  const folders = topics.filter(topic => topic.parentId === root.id).map(topic => folder(topic, topic.title, getTopicDescendantIds(topics, topic.id))).filter(item => item.notes.length);
  const own = folder(root, folders.length ? "Überblick und Quellen" : "Alle Einträge", new Set([root.id]));
  return own.notes.length ? [...folders, own] : folders;
}

const roundLabel = ({ kind, ids, available }: StudyRound) => kind === "due"
  ? available > ids.length ? `${ids.length} von ${formatNumber(available)} fälligen üben` : `${ids.length} fällige üben`
  : kind === "new" ? `${ids.length} neue üben` : `${plural(ids.length, "Karte", "Karten")} üben`;

function Branch({ folder, now, wide, selectedId, onSelect, listRef }: { listRef: RefObject<HTMLDivElement | null>; folder: Folder; now: number; wide: boolean; selectedId?: string; onSelect: (id: string) => void }) {
  const { workspace, status, previewNote, studyCards } = useKnowledge()!;
  const round = useMemo(() => {
    const ids = new Set(folder.notes.map(note => note.id));
    return studyRound(workspace.cards.filter(card => !!card.noteId && ids.has(card.noteId)), now);
  }, [folder, workspace.cards, now]);
  return <div className="sb-branch" id="sb-branch" role="region" aria-label={folder.title}><div ref={listRef}>
    <div className="sb-branch-head">
      <p>{plural(folder.notes.length, "Eintrag", "Einträge")}</p>
      {round && <Button variant="outline" onClick={() => studyCards(round.ids)}>{roundLabel(round)}</Button>}
    </div>
    {folder.groups.map(group => <div key={group.title} className="sb-group">
      {group.title && <h3>{group.title}</h3>}
      {group.notes.map(note => { const { head, subtitle } = splitNoteTitle(note.title);
        return <button key={note.id} type="button" className="sb-entry" aria-pressed={wide ? selectedId === note.id : undefined}
          onClick={() => wide ? onSelect(note.id) : previewNote(note.id, { sequence: folder.notes.map(item => item.id) })}>
          <span><strong>{head}</strong>{subtitle && <small>{subtitle}</small>}</span>
          <small><CardCount status={status.ofNote(note.id)} /></small>
        </button>; })}
    </div>)}
  </div></div>;
}

/** A Gebiet as folders, entries and the chosen entry side by side; on phones the open folder unfolds in place. */
export function EntryTree({ root, focusId, tab, now }: { root: Topic; focusId: string; tab: Route["tab"]; now: number }) {
  const { workspace, status } = useKnowledge()!;
  const { go } = useShell();
  const { notes, topics, cards: allCards } = workspace;
  const wide = useMedia("(width >= 1240px)");
  const folders = useMemo(() => foldersOf({ notes, topics, cards: allCards }, root), [notes, topics, allCards, root]);
  const folderFor = (id: string) => id === root.id ? undefined : folders.find(folder => folder.id === id || getTopicAncestors(topics, id).some(topic => topic.id === folder.id));
  const [openId, setOpenId] = useState<string | undefined>(() => (folderFor(focusId) ?? folders[0])?.id);
  const [selectedId, setSelectedId] = useState<string>();
  // A link to another folder of the same Gebiet opens that folder.
  const [shownFocus, setShownFocus] = useState(focusId);
  if (focusId !== shownFocus) { setShownFocus(focusId); setOpenId((folderFor(focusId) ?? folders[0])?.id); }
  const open = folders.find(folder => folder.id === openId);
  const at = open ? Math.max(0, open.notes.findIndex(note => note.id === selectedId)) : 0, entry = open?.notes[at], next = open?.notes[at + 1];
  const treeRef = useRef<HTMLDivElement>(null), listRef = useRef<HTMLDivElement>(null);
  usePlace(listRef, entry?.id, wide);
  /** Another entry starts at its beginning, however far the last one was read. */
  function toTop() { if (wide && treeRef.current!.getBoundingClientRect().top < 0) treeRef.current!.scrollIntoView({ block: "start", behavior: "instant" }); }
  function select(id: string) { setSelectedId(id); toTop(); }
  function choose(id: string) {
    // Only the accordion on phones can be closed completely.
    if (id === openId) { if (window.matchMedia("(width < 840px)").matches) setOpenId(undefined); return; }
    setOpenId(id); setShownFocus(id); toTop();
    go({ view: "area", topicId: id, tab }, { replace: true });
  }
  const button = (folder: Folder) => { const cards = sumStatus(folder.notes.map(note => status.ofNote(note.id))), isOpen = folder === open;
    return <button key={folder.id} type="button" className="sb-folder" aria-expanded={isOpen} aria-controls={isOpen ? "sb-branch" : undefined} onClick={() => choose(folder.id)}>
      <span><strong>{folder.title}</strong><small>{folder.notes.length}</small><ChevronDown size={18} aria-hidden="true" /></span>
      {cards.cards > 0 && <CardBar status={cards} />}
    </button>; };
  const branch = open && <Branch listRef={listRef} folder={open} now={now} wide={wide} selectedId={entry?.id} onSelect={select} />;
  if (wide) return <div ref={treeRef} className="sb-tree is-wide">
    <div className="sb-rail"><div>{folders.map(button)}</div></div>
    {branch}
    {entry && <EntryPane key={entry.id} note={entry} sequence={open!.notes.map(note => note.id)} next={next} onNext={() => select(next!.id)} />}
  </div>;
  return <div className="sb-tree" style={{ "--folders": folders.length } as CSSProperties}>
    {folders.map(folder => <Fragment key={folder.id}>{button(folder)}{folder === open && branch}</Fragment>)}
  </div>;
}
