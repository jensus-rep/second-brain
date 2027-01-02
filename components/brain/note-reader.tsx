"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent } from "react";
import { Archive, ArrowLeft, ArrowRight, BookOpen, ChevronDown, ChevronLeft, ChevronRight, Clock3, Layers3, List, MoreHorizontal, Pencil, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Note, Workspace } from "@/lib/brain/model";
import { getTopicAncestors } from "@/lib/brain/topics";
import { PracticeButton } from "./lesson";
import { EntryPractice } from "./entry-practice";
import { PicturePractice } from "./picture-practice";
import { GuideButton } from "./entry-parts";
import { Markdown } from "./markdown";
import { SpokenArea } from "./spoken";
import { splitNoteTitle } from "@/lib/brain/glossary";
import { readingMinutes } from "@/lib/brain/reading-time";
import { EntryHeading, entryParts, EntrySources, RelatedEntries, relatedNotes } from "./entry-article";
import { PageLine } from "./page-line";
import { useOutline } from "./use-outline";
import { PHONE, usePages, useReadingMode } from "./use-pages";
import { useMedia } from "@/hooks/use-media";
import { GlossaryContext } from "./glossary-context";
import { useEntryLinks } from "./moment";

// Related notes remount the reader; only the first one in a reading session plays the entrance.
let mountedReaders = 0;
const SWIPE_THRESHOLD = 60;
const date = (value: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" }).format(new Date(value));

/** Re-measure on close: the reader may now show a neighbour, or the phone may have rotated. */
function readerSource(reader: HTMLElement, id: string, opening: boolean) {
  const key = CSS.escape(id);
  const preview = opening && document.querySelector(`[data-preview-entry="${key}"]`)?.closest(".sb-sheet");
  const source = preview || document.querySelector(`main [data-reader-entry="${key}"]`);
  const rect = source?.getBoundingClientRect();
  if (!rect || !rect.width || rect.bottom < 24 || rect.top > innerHeight - 24 || rect.right <= 0 || rect.left >= innerWidth) {
    reader.style.removeProperty("--reader-source");
    reader.removeAttribute("data-anchored");
    return;
  }
  const edges = [rect.top, innerWidth - rect.right, innerHeight - rect.bottom, rect.left];
  reader.style.setProperty("--reader-source", edges.map(edge => Math.max(0, edge) + "px").join(" "));
  reader.setAttribute("data-anchored", "");
}

export function NoteReader({ note, objective, nextNote, previousNote, position, direction, closeLabel = "Zur Übersicht", workspace, saving, from, onBack, onClose, onOpen, onTurn, onEdit, onFlashcard, onFavorite, onArchive, onTopic, onTag }: {
  objective?: string;
  direction?: "forward" | "backward";
  note: Note; workspace: Workspace; saving: boolean; onClose: () => void; onOpen: (id: string) => void;
  /** One step along the reading order, unlike following a link with `onOpen`. */
  onTurn: (id: string) => void;
  /** The entry whose link led here. */
  from?: Pick<Note, "id" | "title">; onBack: () => void;
  nextNote?: Pick<Note, "id" | "title">;
  previousNote?: Pick<Note, "id" | "title">;
  /** Where this entry stands in the current reading order, counted from 1. */
  position?: { index: number; total: number };
  closeLabel?: string;
  onEdit: () => void; onFlashcard: () => void; onFavorite: () => void; onArchive: () => void;
  onTopic: (id: string) => void; onTag: (tag: string) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const swipeHint = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number; top: number; animate: boolean } | null>(null);
  const { headings, active: activeHeading, jump: jumpTo } = useOutline(articleRef, "entry-section", note.id + note.content, scrollRef);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [mobileOutlineOpen, setMobileOutlineOpen] = useState(false);
  const outlineJumpRef = useRef(false);
  const [entrance] = useState(() => mountedReaders > 0 ? "is-switch" : "is-enter");
  const anchorReader = useCallback((reader: HTMLDivElement | null) => {
    if (reader && entrance === "is-enter") readerSource(reader, note.id, true);
  }, [entrance, note.id]);
  const [open, setOpen] = useState(true);
  const closeTimer = useRef<number | undefined>(undefined);
  const topic = workspace.topics.find(t => t.id === note.topicId);
  const ancestors = topic ? getTopicAncestors(workspace.topics, topic.id) : [];
  const related = relatedNotes(workspace.notes, note);
  const { body, sources, cover, prompt, solution } = useMemo(() => entryParts(note.content), [note.content]);
  const { head, subtitle } = splitNoteTitle(note.title);
  const separator = subtitle ? note.title.slice(head.length, note.title.length - subtitle.length) : "";
  const minutes = readingMinutes(note.content);
  const links = useEntryLinks(note);
  // On a phone the entry is turned page by page; who prefers to scroll can do so.
  const phone = useMedia(PHONE), [mode, setMode] = useReadingMode(), [mounted, setMounted] = useState(false), paged = phone && mode === "pages";
  const pages = usePages({ on: paged && mounted, root: articleRef, content: note.id + note.content, place: note.id, onTurn: () => scrollRef.current?.scrollTo({ top: 0, behavior: "instant" }),
    room: () => { const scroll = scrollRef.current, layout = scroll?.querySelector<HTMLElement>(".entry-layout"); if (!scroll || !layout) return innerHeight; const own = getComputedStyle(layout); return scroll.clientHeight - parseFloat(getComputedStyle(scroll).paddingTop) - parseFloat(own.paddingTop) - parseFloat(own.paddingBottom) - (scroll.querySelector<HTMLElement>(".entry-pager-mobile")?.offsetHeight ?? 0); } });
  // Turning a page must not build the text anew.
  const text = useMemo(() => <Markdown content={body || (prompt ? "" : "Diese Notiz wartet noch auf deinen ersten Gedanken.")} headingPrefix="entry-section" linkTerms skipTermNoteId={note.id} />, [body, prompt, note.id]);
  const last = pages.index === pages.count - 1;
  const forward = () => { if (!pages.turn(1)) { if (nextNote) onTurn(nextNote.id); else requestClose(); } };

  useEffect(() => {
    mountedReaders++;
    return () => { mountedReaders--; window.clearTimeout(closeTimer.current); };
  }, []);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const closeMobileOutline = () => { if (desktop.matches) setMobileOutlineOpen(false); };
    desktop.addEventListener("change", closeMobileOutline);
    return () => desktop.removeEventListener("change", closeMobileOutline);
  }, []);

  // Arrow keys turn to the neighbouring entry, unless something inside the entry uses them itself.
  useEffect(() => {
    if (!position) return;
    const turn = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
      const target = event.target as HTMLElement | null;
      if (!target?.closest(".entry-reader") || target.closest('input, textarea, select, [contenteditable="true"], .timeline, .markdown-table-scroll, [role="slider"], [role="menu"], [role="tablist"], [role="radiogroup"]') || document.querySelector(".lightbox")) return;
      const neighbour = event.key === "ArrowLeft" ? previousNote : nextNote;
      if (neighbour) { event.preventDefault(); onTurn(neighbour.id); }
    };
    document.addEventListener("keydown", turn);
    return () => document.removeEventListener("keydown", turn);
  }, [position, previousNote, nextNote, onTurn]);

  function requestClose() {
    if (!open) return;
    const reader = scrollRef.current?.closest<HTMLElement>(".entry-reader");
    if (reader) readerSource(reader, note.id, false);
    setOpen(false);
    closeTimer.current = window.setTimeout(onClose, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 240);
  }

  useEffect(() => { scrollRef.current?.scrollTo({ top: 0, behavior: "instant" }); }, [note.id, note.content]);

  // The dialog portal can mount after the reader's first effect.
  const trackReading = useCallback((scroll: HTMLDivElement | null) => {
    scrollRef.current = scroll;
    if (!scroll) return;
    setMounted(true);
    const update = () => {
      const range = scroll.scrollHeight - scroll.clientHeight;
      const ratio = range > 0 ? Math.max(0, Math.min(1, scroll.scrollTop / range)) : 0;
      if (progress.current) progress.current.style.transform = `scaleX(${ratio})`;
    };
    const observer = new ResizeObserver(update);
    observer.observe(scroll);
    if (articleRef.current) observer.observe(articleRef.current);
    scroll.addEventListener("scroll", update, { passive: true });
    return () => { scrollRef.current = null; observer.disconnect(); scroll.removeEventListener("scroll", update); };
  }, []);

  function resetSwipe() {
    swipe.current = null;
    if (swipeHint.current) delete swipeHint.current.dataset.side;
    const scroll = scrollRef.current;
    if (!scroll?.style.translate) return;
    const offset = scroll.style.translate;
    scroll.style.removeProperty("translate");
    if (window.matchMedia("(prefers-reduced-motion: no-preference)").matches) {
      scroll.animate([{ translate: offset }, { translate: "0px" }], { duration: 160, easing: "ease-out" });
    }
  }

  function startSwipe(event: TouchEvent<HTMLDivElement>) {
    resetSwipe();
    const target = event.target as Element;
    if (!position && !paged || event.touches.length !== 1 || !event.currentTarget.contains(target) ||
      target.closest('a,button,input,textarea,select,[contenteditable],video,audio,svg,canvas,.timeline,[role="slider"],.markdown-table-scroll')) return;
    const { clientX: x, clientY: y } = event.touches[0];
    if (x < 28 || x > innerWidth - 28 || (window.visualViewport?.scale ?? 1) > 1) return;
    // Let horizontally scrollable figures and code blocks handle their own gestures.
    for (let node: Element | null = target; node && node !== event.currentTarget; node = node.parentElement) {
      if (node.scrollWidth > node.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(node).overflowX)) return;
    }
    swipe.current = { x, y, top: event.currentTarget.scrollTop,
      animate: window.matchMedia("(prefers-reduced-motion: no-preference)").matches };
  }

  function moveSwipe(event: TouchEvent<HTMLDivElement>) {
    const start = swipe.current;
    if (!start) return;
    if (event.touches.length !== 1 || window.getSelection()?.isCollapsed === false) {
      resetSwipe();
      return;
    }
    const dx = event.touches[0].clientX - start.x, dy = event.touches[0].clientY - start.y;
    if (Math.abs(dy) > Math.max(10, Math.abs(dx) / 2)) return resetSwipe();
    if (!start.animate || (Math.abs(dx) < 6 && !event.currentTarget.style.translate)) return;
    const neighbour = paged && (dx < 0 ? !last : pages.index > 0) || (dx < 0 ? nextNote : previousNote);
    const offset = (neighbour ? 78 : 15) * Math.tanh(dx / 90);
    event.currentTarget.style.translate = `${offset}px`;
    const hint = swipeHint.current;
    if (hint) {
      if (Math.abs(offset) < 28) delete hint.dataset.side;
      else hint.dataset.side = dx < 0 ? "right" : "left";
      hint.toggleAttribute("data-ready", Math.abs(dx) >= SWIPE_THRESHOLD);
    }
  }

  function endSwipe(event: TouchEvent<HTMLDivElement>) {
    const start = swipe.current;
    resetSwipe();
    if (!start || !open || event.touches.length ||
      Math.abs(event.currentTarget.scrollTop - start.top) > 8 || window.getSelection()?.isCollapsed === false) return;
    const dx = event.changedTouches[0].clientX - start.x, dy = event.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < Math.max(SWIPE_THRESHOLD, Math.abs(dy) * 2)) return;
    if (paged && pages.turn(dx < 0 ? 1 : -1)) return;
    const neighbour = dx < 0 ? nextNote : previousNote;
    if (neighbour) onTurn(neighbour.id);
  }

  function jump(id: string) {
    outlineJumpRef.current = mobileOutlineOpen;
    const heading = paged && articleRef.current?.querySelector(`[id="${CSS.escape(id)}"]`);
    if (heading) pages.show(heading);
    jumpTo(id);
    setOutlineOpen(false);
    setMobileOutlineOpen(false);
  }

  const outline = <nav aria-label="In diesem Eintrag">{headings.map(heading => <button key={heading.id} className={heading.level > 2 ? "outline-subheading" : ""} aria-current={activeHeading === heading.id ? "location" : undefined} onClick={() => jump(heading.id)}>{heading.title}</button>)}</nav>;
  const short = (title: string) => splitNoteTitle(title).head;
  const pager = position && <nav className="entry-pager" aria-label="Zwischen Einträgen blättern">
    <button type="button" disabled={!previousNote} onClick={() => previousNote && onTurn(previousNote.id)} aria-label={previousNote ? `Vorheriger Eintrag: ${previousNote.title}` : "Kein vorheriger Eintrag"}><ChevronLeft size={18} aria-hidden="true" /><span>{previousNote ? short(previousNote.title) : ""}</span></button>
    <span className="entry-pager-count" aria-label={`Eintrag ${position.index} von ${position.total}`}>{position.index} / {position.total}</span>
    <button type="button" disabled={!nextNote} onClick={() => nextNote && onTurn(nextNote.id)} aria-label={nextNote ? `Nächster Eintrag: ${nextNote.title}` : "Kein nächster Eintrag"}><span>{nextNote ? short(nextNote.title) : ""}</span><ChevronRight size={18} aria-hidden="true" /></button>
  </nav>;
  const backTo = from && <button type="button" className="entry-back" onClick={onBack}><ArrowLeft size={17} aria-hidden="true" /><span>Zurück zu {short(from.title)}</span></button>;
  const noteActions = <>
    {phone && <DropdownMenuItem onSelect={() => setMode(paged ? "scroll" : "pages")}><BookOpen size={16} />{paged ? "Am Stück lesen" : "Seitenweise lesen"}</DropdownMenuItem>}
    {paged && <DropdownMenuItem onSelect={onEdit}><Pencil size={16} />Bearbeiten</DropdownMenuItem>}
    <DropdownMenuItem disabled={saving} onSelect={onFavorite}><Star size={16} />{note.favorite ? "Favorit entfernen" : "Als Favorit merken"}</DropdownMenuItem>
    <DropdownMenuItem onSelect={onFlashcard}><Layers3 size={16} />Lernkarte erstellen</DropdownMenuItem>
    <DropdownMenuItem disabled={saving} onSelect={onArchive}><Archive size={16} />{note.archived ? "Wiederherstellen" : "Archivieren"}</DropdownMenuItem>
  </>;

  return <Dialog open={open} onOpenChange={value => { if (!value) requestClose(); }}>
    <DialogContent ref={anchorReader} className={"entry-reader " + entrance} overlayClassName={"reader-backdrop " + entrance} showCloseButton={false} onOpenAutoFocus={event => { event.preventDefault(); articleRef.current?.focus({ preventScroll: true }); }} onEscapeKeyDown={event => { if (document.querySelector('.lightbox, .lesson-window, .tl-sheet[data-state="open"], .event-card')) event.preventDefault(); }} onInteractOutside={event => { if (document.querySelector('.lightbox, .lesson-window, .tl-sheet[data-state="open"], .event-card')) event.preventDefault(); }}>
      <header className="entry-toolbar">
        <DialogClose asChild><Button variant="ghost" className="reader-back"><X size={17} /><span>Schließen</span></Button></DialogClose>
        {backTo}
        {pager}
        <div className="entry-toolbar-actions">
          <Button variant="outline" size="sm" onClick={onEdit}><Pencil size={15} />Bearbeiten</Button>
          <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Weitere Notizaktionen"><MoreHorizontal size={20} /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
            {noteActions}
          </DropdownMenuContent></DropdownMenu>
        </div>
      </header>
      <div ref={progress} className="entry-read-progress" aria-hidden="true" />
      {(position || paged) && <div ref={swipeHint} className="entry-swipe-hint" aria-hidden="true"><ChevronRight size={20} /></div>}
      <div className="entry-scroll" ref={trackReading} data-direction={direction}
        onTouchStart={startSwipe} onTouchMove={moveSwipe} onTouchCancel={resetSwipe} onTouchEnd={endSwipe}>
        {(pager && !paged || backTo) && <div className="entry-pager-mobile">{backTo}{!paged && pager}</div>}
        <div className={"entry-layout " + (headings.length > 2 ? "with-outline" : "")} data-paged={paged || undefined}>
          <article className="entry-article" ref={articleRef} tabIndex={-1}>
            <EntryHeading cover={cover} title={note.title}>
              {ancestors.length > 0 && <nav className="entry-topic-path" aria-label="Themenpfad des Eintrags">{ancestors.map((ancestor, index) => <span key={ancestor.id}>{index > 0 && <ChevronRight size={13} />}<button onClick={() => onTopic(ancestor.id)}>{ancestor.title}</button></span>)}<ChevronRight size={13} /><span aria-current="page">{topic?.title}</span></nav>}
              <div className="entry-kicker">{!ancestors.length && <button className="entry-topic" onClick={() => onTopic(note.topicId ?? "::unassigned")}>{topic?.title ?? "Ohne Thema"}</button>}{note.archived && <span className="badge">Archiviert</span>}{note.favorite && <Star size={14} className="entry-favorite" fill="currentColor" />}<span className="entry-reading-time"><Clock3 size={14} />{minutes} Min. Lesezeit</span></div>
              <DialogTitle className="entry-title">{subtitle ? <>{head}<span className="sr-only">{separator}</span><span className="entry-title-sub">{subtitle}</span></> : note.title}</DialogTitle>
              <DialogDescription className={note.summary ? "entry-summary" : "sr-only"}>{note.summary || "Wissenseintrag lesen"}</DialogDescription>
              <div className="reader-practice"><GuideButton note={note} /><PracticeButton note={note} /><PicturePractice note={note} /></div>
            </EntryHeading>
            {headings.length > 2 && <Collapsible className="mobile-outline" open={outlineOpen} onOpenChange={setOutlineOpen}><CollapsibleTrigger asChild><button className="details-trigger"><List size={16} />In diesem Eintrag<ChevronDown size={16} /></button></CollapsibleTrigger><CollapsibleContent>{outline}</CollapsibleContent></Collapsible>}
            <GlossaryContext.Provider value={links.glossary}><SpokenArea topicId={note.topicId}>{text}</SpokenArea></GlossaryContext.Provider>
            <EntrySources content={sources} />
            <EntryPractice note={note} prompt={prompt} solution={solution} objective={objective} />
            <footer className="entry-context">
              <nav className="entry-continuation" aria-label="Weiterlesen in deiner Auswahl">
                {nextNote ? <><div><span>Als Nächstes</span><p>{nextNote.title}</p></div><Button type="button" onClick={() => onTurn(nextNote.id)} aria-label={`Nächsten Eintrag öffnen: ${nextNote.title}`}>Nächster Eintrag<ArrowRight size={17} aria-hidden="true" /></Button></> : <><p>Am Ende dieses Eintrags angekommen.</p><Button type="button" variant="outline" onClick={requestClose}>{closeLabel}</Button></>}
              </nav>
              <RelatedEntries notes={related} onOpen={onOpen} />
              <Collapsible className="entry-details"><CollapsibleTrigger asChild><button className="details-trigger">Details zum Eintrag<ChevronDown size={16} /></button></CollapsibleTrigger><CollapsibleContent>
                <dl className="entry-dates"><div><dt>Erstellt</dt><dd>{date(note.createdAt)}</dd></div><div><dt>Bearbeitet</dt><dd>{date(note.updatedAt)}</dd></div></dl>
                {note.tags.length > 0 && <div className="reader-tags" aria-label="Tags">{note.tags.map(tag => <button key={tag} onClick={() => onTag(tag)}>#{tag}</button>)}</div>}
                <Button variant="ghost" size="sm" onClick={onFlashcard}><Layers3 size={16} />Lernkarte erstellen</Button>
              </CollapsibleContent></Collapsible>
            </footer>
          </article>
          {headings.length > 2 && <aside className="entry-outline"><span className="outline-label">IN DIESEM EINTRAG</span>{outline}</aside>}
        </div>
      </div>
      <nav className={"reader-mobile-actions" + (paged ? " is-paged" : headings.length ? " has-outline" : "")} aria-label="Eintragsaktionen">
        {paged && <PageLine pages={pages} />}
        <DialogClose asChild><Button variant="ghost"><X size={20} /><span>Schließen</span></Button></DialogClose>
        {headings.length > 0 && <Popover open={mobileOutlineOpen} onOpenChange={setMobileOutlineOpen}>
          <PopoverTrigger asChild><Button variant="ghost" aria-label="Inhaltsübersicht öffnen"><List size={20} /><span>Inhalt</span></Button></PopoverTrigger>
          <PopoverContent className="reader-mobile-outline" side="top" sideOffset={12} align="center" collisionPadding={12} aria-label="Inhaltsübersicht" onCloseAutoFocus={event => {
            if (outlineJumpRef.current) { event.preventDefault(); outlineJumpRef.current = false; }
            else if (window.matchMedia("(min-width: 768px)").matches) { event.preventDefault(); articleRef.current?.focus({ preventScroll: true }); }
          }}>
            <p className="reader-mobile-outline-title">In diesem Eintrag</p>
            {outline}
          </PopoverContent>
        </Popover>}
        {!paged && <Button variant="ghost" onClick={onEdit}><Pencil size={20} /><span>Bearbeiten</span></Button>}
        <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" aria-label="Weitere Notizaktionen"><MoreHorizontal size={20} /><span>Mehr</span></Button></DropdownMenuTrigger><DropdownMenuContent className="reader-mobile-menu" side="top" sideOffset={12} align="end" collisionPadding={12}>{noteActions}</DropdownMenuContent></DropdownMenu>
        {paged && <><Button variant="ghost" disabled={!pages.index && !previousNote} aria-label={pages.index || !previousNote ? "Seite zurück" : `Vorheriger Eintrag: ${previousNote.title}`} onClick={() => { if (!pages.turn(-1) && previousNote) onTurn(previousNote.id); }}><ChevronLeft size={20} /><span>Zurück</span></Button>
          <Button className="reader-forward" onClick={forward}>{!last ? "Weiter" : nextNote ? "Nächster Eintrag" : "Fertig"}</Button></>}
      </nav>
      {links.sheet}
    </DialogContent>
  </Dialog>;
}
