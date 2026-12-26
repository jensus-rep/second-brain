"use client";

import { Fragment, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { ChevronDown, ChevronRight, FolderClosed, FolderOpen, Library, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMedia } from "@/hooks/use-media";
import { areaScope } from "@/lib/brain/area-practice";
import { studyRound, sumStatus, type StudyRound } from "@/lib/brain/card-status";
import { formatNumber, plural } from "@/lib/brain/format";
import { splitNoteTitle } from "@/lib/brain/glossary";
import type { Note, Topic, Workspace } from "@/lib/brain/model";
import type { Route } from "@/lib/brain/routes";
import { fold, searchTerms } from "@/lib/brain/search-all";
import { flattenTopics, getTopicAncestors, getTopicDescendantIds } from "@/lib/brain/topics";
import { EntryPane } from "./entry-pane";
import { CardBar, CardCount, EntryLevel, EntryThumb } from "./entry-parts";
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

function useFolders(root: Topic) {
  const { workspace: { notes, topics, cards } } = useKnowledge()!;
  return useMemo(() => foldersOf({ notes, topics, cards }, root), [notes, topics, cards, root]);
}

const PORTION = 50;

/** Search the whole area, including entries outside the stations of a chain or timeline. */
export function EntryList({ root }: { root: Topic }) {
  const { openNote } = useKnowledge()!;
  const { openLibrary } = useShell();
  const folders = useFolders(root);
  const [query, setQuery] = useState("");
  const [folderId, setFolderId] = useState("");
  const [limit, setLimit] = useState(PORTION);
  const folder = folders.find(item => item.id === folderId);
  const rows = useMemo(() => folders.flatMap(item => item.groups.flatMap(group => {
    const topic = [folders.length === 1 && item.id === root.id ? "" : item.title, group.title].filter(Boolean).join(" › ");
    return group.notes.map(note => ({
      note, topic, folder: item, text: fold([topic, note.title, note.summary, ...note.tags].join(" ")),
    }));
  })), [folders, root.id]);
  const terms = searchTerms(query);
  const matches = rows.filter(row => (!folder || folder === row.folder) && terms.every(term => row.text.includes(term)));
  return <section className="sb-index" aria-label="Einträge">
    <label className="sb-index-search">
      <Search size={20} aria-hidden="true" />
      <input type="search" aria-label="Einträge durchsuchen" placeholder="Titel oder Thema suchen" value={query}
        onChange={event => { setQuery(event.target.value); setLimit(PORTION); }} />
    </label>
    <div className="sb-index-tools">
      {folders.length > 1 && <label className="sb-select">
        <select aria-label="Thema" value={folder?.id ?? ""} onChange={event => { setFolderId(event.target.value); setLimit(PORTION); }}>
          <option value="">Alle Themen</option>
          {folders.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <ChevronDown size={16} aria-hidden="true" />
      </label>}
      <span role="status">{plural(matches.length, "Eintrag", "Einträge")}</span>
      <Button variant="ghost" size="icon" aria-label="In Bibliothek öffnen" title="In Bibliothek öffnen" onClick={() => openLibrary({ areaId: root.id })}>
        <Library aria-hidden="true" />
      </Button>
    </div>
    {matches.slice(0, limit).map(({ note, topic }) => (
      <button key={note.id} type="button" className="sb-index-row" data-reader-entry={note.id} onClick={() => openNote(note.id, matches.map(row => row.note.id))}>
        <EntryThumb note={note} />
        <span><strong>{note.title}</strong><small>{topic || note.summary}</small></span>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    ))}
    {!matches.length && <div className="sb-empty">
      <p>Keine passenden Einträge</p>
      <Button variant="outline" onClick={() => { setQuery(""); setFolderId(""); setLimit(PORTION); }}>Alle Einträge anzeigen</Button>
    </div>}
    {matches.length > limit && <div className="sb-more"><Button variant="outline" onClick={() => setLimit(limit + PORTION)}>Weitere Einträge anzeigen</Button></div>}
  </section>;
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
    {(round || wide) && <div className="sb-branch-head">
      <p>{plural(folder.notes.length, "Eintrag", "Einträge")}</p>
      {round && <Button variant="outline" onClick={() => studyCards(round.ids)}>{roundLabel(round)}</Button>}
    </div>}
    {folder.groups.map(group => <div key={group.title} className="sb-group">
      {group.title && <h3>{group.title}</h3>}
      {group.notes.map(note => { const { head, subtitle } = splitNoteTitle(note.title);
        return <button key={note.id} type="button" className="sb-entry" data-reader-entry={wide ? undefined : note.id} aria-pressed={wide ? selectedId === note.id : undefined}
          onClick={() => wide ? onSelect(note.id) : previewNote(note.id, { sequence: folder.notes.map(item => item.id) })}>
          <span><strong>{head}</strong>{subtitle && <small>{subtitle}</small>}<EntryLevel note={note} /></span>
          <small><CardCount status={status.ofNote(note.id)} /></small>
          {!wide && <ChevronRight size={17} aria-hidden="true" />}
        </button>; })}
    </div>)}
  </div></div>;
}

/** A Gebiet as folders, entries and the chosen entry side by side; on phones the open folder unfolds in place. */
export function EntryTree({ root, focusId, tab, now }: { root: Topic; focusId: string; tab: Route["tab"]; now: number }) {
  const { workspace, status } = useKnowledge()!;
  const { go } = useShell();
  const { topics } = workspace;
  const wide = useMedia("(width >= 1240px)");
  const phone = useMedia("(width < 840px)");
  const folders = useFolders(root);
  const folderFor = (id: string) => id === root.id ? undefined : folders.find(folder => folder.id === id || getTopicAncestors(topics, id).some(topic => topic.id === folder.id));
  const [openId, setOpenId] = useState<string | null | undefined>(() => folderFor(focusId)?.id);
  const [selectedId, setSelectedId] = useState<string>();
  // A link to another folder of the same Gebiet opens that folder.
  const [shownFocus, setShownFocus] = useState(focusId);
  if (focusId !== shownFocus) { setShownFocus(focusId); setOpenId(folderFor(focusId)?.id); }
  const initial = phone && folders.length > 1 ? undefined : folders[0];
  const open = openId === null && !wide ? undefined : folders.find(folder => folder.id === openId) ?? initial;
  const at = open ? Math.max(0, open.notes.findIndex(note => note.id === selectedId)) : 0, entry = open?.notes[at], next = open?.notes[at + 1];
  const treeRef = useRef<HTMLDivElement>(null), listRef = useRef<HTMLDivElement>(null);
  usePlace(listRef, entry?.id, wide);
  /** Another entry starts at its beginning, however far the last one was read. */
  function toTop() { if (wide && treeRef.current!.getBoundingClientRect().top < 0) treeRef.current!.scrollIntoView({ block: "start", behavior: "instant" }); }
  function select(id: string) { setSelectedId(id); toTop(); }
  function choose(id: string, trigger: HTMLButtonElement) {
    if (id === open?.id) { if (!wide) setOpenId(null); return; }
    setOpenId(id); setShownFocus(id); toTop();
    go({ view: "area", topicId: id, tab }, { replace: true });
    // Wait until the previous branch has folded before revealing the new one.
    if (phone) requestAnimationFrame(() => trigger.scrollIntoView({ block: "nearest", behavior: "instant" }));
  }
  const button = (folder: Folder) => { const cards = sumStatus(folder.notes.map(note => status.ofNote(note.id))), isOpen = folder === open;
    return <button key={folder.id} type="button" className="sb-folder" aria-expanded={isOpen} aria-controls={isOpen ? "sb-branch" : undefined} onClick={event => choose(folder.id, event.currentTarget)}>
      <span>
        {phone && (isOpen ? <FolderOpen size={20} aria-hidden="true" /> : <FolderClosed size={20} aria-hidden="true" />)}
        <strong>{folder.title}</strong><small>{folder.notes.length}</small><ChevronDown size={18} aria-hidden="true" />
      </span>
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
