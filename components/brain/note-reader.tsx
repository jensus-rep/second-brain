"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Clock3, FileText, Layers3, Link2, List, MoreHorizontal, Pencil, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Note, Workspace } from "@/lib/brain/model";
import { getTopicAncestors } from "@/lib/brain/topics";
import { Markdown } from "./markdown";
import { splitSources } from "@/lib/brain/content-blocks";
import { splitNoteTitle } from "@/lib/brain/glossary";
import { imageShape, leadImage, rememberShape } from "@/lib/brain/media";
import { readingMinutes } from "@/lib/brain/reading-time";
import { Figure } from "./visual";

type Heading = { id: string; title: string; level: number };
// Related notes remount the reader; only the first one in a reading session plays the entrance.
let mountedReaders = 0;
const date = (value: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" }).format(new Date(value));

export function NoteReader({ note, nextNote, previousNote, position, closeLabel = "Zur Übersicht", workspace, saving, onClose, onOpen, onEdit, onFlashcard, onFavorite, onArchive, onTopic, onTag }: {
  note: Note; workspace: Workspace; saving: boolean; onClose: () => void; onOpen: (id: string) => void;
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
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [mobileOutlineOpen, setMobileOutlineOpen] = useState(false);
  const outlineJumpRef = useRef(false);
  const [activeHeading, setActiveHeading] = useState("");
  const [entrance] = useState(() => mountedReaders > 0 ? "is-switch" : "is-enter");
  const [open, setOpen] = useState(true);
  const [, setCoverLoads] = useState(0);
  const closeTimer = useRef<number | undefined>(undefined);
  const topic = workspace.topics.find(t => t.id === note.topicId);
  const ancestors = topic ? getTopicAncestors(workspace.topics, topic.id) : [];
  const related = workspace.notes.filter(n => note.relatedIds.includes(n.id) || n.relatedIds.includes(note.id));
  const { body, sources, cover } = useMemo(() => {
    const split = splitSources(note.content), cover = leadImage(split.body);
    return { body: cover ? cover.rest : split.body, sources: split.sources, cover };
  }, [note.content]);
  const { head, subtitle } = splitNoteTitle(note.title);
  const separator = subtitle ? note.title.slice(head.length, note.title.length - subtitle.length) : "";
  const minutes = readingMinutes(note.content);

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
      if (neighbour) { event.preventDefault(); onOpen(neighbour.id); }
    };
    document.addEventListener("keydown", turn);
    return () => document.removeEventListener("keydown", turn);
  }, [position, previousNote, nextNote, onOpen]);

  function requestClose() {
    if (!open) return;
    setOpen(false);
    closeTimer.current = window.setTimeout(onClose, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 240);
  }

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: 0, behavior: "instant" });
      const items = Array.from(articleRef.current?.querySelectorAll<HTMLElement>('[id^="entry-section-"]') ?? []);
      setHeadings(items.map(element => ({ id: element.id, title: element.textContent ?? "", level: Number(element.tagName.slice(1)) })));
      setActiveHeading(items[0]?.id ?? "");
    });
    return () => cancelAnimationFrame(frame);
  }, [note.id, note.content]);

  useEffect(() => {
    if (!scrollRef.current || !headings.length) return;
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setActiveHeading(visible[0].target.id);
    }, { root: scrollRef.current, rootMargin: "-5% 0px -65% 0px" });
    for (const heading of headings) {
      const element = articleRef.current?.querySelector(`[id="${heading.id}"]`);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [headings]);

  function jump(id: string) {
    outlineJumpRef.current = mobileOutlineOpen;
    const element = articleRef.current?.querySelector<HTMLElement>(`[id="${id}"]`);
    element?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
    element?.setAttribute("tabindex", "-1");
    element?.focus({ preventScroll: true });
    setActiveHeading(id);
    setOutlineOpen(false);
    setMobileOutlineOpen(false);
  }

  const outline = <nav aria-label="In diesem Eintrag">{headings.map(heading => <button key={heading.id} className={heading.level > 2 ? "outline-subheading" : ""} aria-current={activeHeading === heading.id ? "location" : undefined} onClick={() => jump(heading.id)}>{heading.title}</button>)}</nav>;
  const short = (title: string) => splitNoteTitle(title).head;
  const pager = position && <nav className="entry-pager" aria-label="Zwischen Einträgen blättern">
    <button type="button" disabled={!previousNote} onClick={() => previousNote && onOpen(previousNote.id)} aria-label={previousNote ? `Vorheriger Eintrag: ${previousNote.title}` : "Kein vorheriger Eintrag"}><ChevronLeft size={18} aria-hidden="true" /><span>{previousNote ? short(previousNote.title) : ""}</span></button>
    <span className="entry-pager-count" aria-label={`Eintrag ${position.index} von ${position.total}`}>{position.index} / {position.total}</span>
    <button type="button" disabled={!nextNote} onClick={() => nextNote && onOpen(nextNote.id)} aria-label={nextNote ? `Nächster Eintrag: ${nextNote.title}` : "Kein nächster Eintrag"}><span>{nextNote ? short(nextNote.title) : ""}</span><ChevronRight size={18} aria-hidden="true" /></button>
  </nav>;
  const noteActions = <>
    <DropdownMenuItem disabled={saving} onSelect={onFavorite}><Star size={16} />{note.favorite ? "Favorit entfernen" : "Als Favorit merken"}</DropdownMenuItem>
    <DropdownMenuItem onSelect={onFlashcard}><Layers3 size={16} />Lernkarte erstellen</DropdownMenuItem>
    <DropdownMenuItem disabled={saving} onSelect={onArchive}><Archive size={16} />{note.archived ? "Wiederherstellen" : "Archivieren"}</DropdownMenuItem>
  </>;

  return <Dialog open={open} onOpenChange={value => { if (!value) requestClose(); }}>
    <DialogContent className={"entry-reader " + entrance} overlayClassName={"reader-backdrop " + entrance} showCloseButton={false} onOpenAutoFocus={event => { event.preventDefault(); articleRef.current?.focus(); }} onEscapeKeyDown={event => { if (document.querySelector('.lightbox, .tl-sheet[data-state="open"]')) event.preventDefault(); }} onInteractOutside={event => { if (document.querySelector('.lightbox, .tl-sheet[data-state="open"]')) event.preventDefault(); }}>
      <header className="entry-toolbar">
        <DialogClose asChild><Button variant="ghost" className="reader-back"><X size={17} /><span>Schließen</span></Button></DialogClose>
        {pager}
        <div className="entry-toolbar-actions">
          <Button variant="outline" size="sm" onClick={onEdit}><Pencil size={15} />Bearbeiten</Button>
          <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Weitere Notizaktionen"><MoreHorizontal size={20} /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
            {noteActions}
          </DropdownMenuContent></DropdownMenu>
        </div>
      </header>
      <div className="entry-scroll" ref={scrollRef}>
        {pager && <div className="entry-pager-mobile">{pager}</div>}
        <div className={"entry-layout " + (headings.length > 2 ? "with-outline" : "")}>
          <article className="entry-article" ref={articleRef} tabIndex={-1}>
            <header className={"entry-heading" + (cover ? " has-cover" : "")} data-cover={cover ? imageShape(cover.src) ?? "tall" : undefined}>
              <div className="entry-heading-text">
              {ancestors.length > 0 && <nav className="entry-topic-path" aria-label="Themenpfad des Eintrags">{ancestors.map((ancestor, index) => <span key={ancestor.id}>{index > 0 && <ChevronRight size={13} />}<button onClick={() => onTopic(ancestor.id)}>{ancestor.title}</button></span>)}<ChevronRight size={13} /><span aria-current="page">{topic?.title}</span></nav>}
              <div className="entry-kicker">{!ancestors.length && <button className="entry-topic" onClick={() => onTopic(note.topicId ?? "::unassigned")}>{topic?.title ?? "Ohne Thema"}</button>}{note.archived && <span className="badge">Archiviert</span>}{note.favorite && <Star size={14} className="entry-favorite" fill="currentColor" />}<span className="entry-reading-time"><Clock3 size={14} />{minutes} Min. Lesezeit</span></div>
              <DialogTitle className="entry-title">{subtitle ? <>{head}<span className="sr-only">{separator}</span><span className="entry-title-sub">{subtitle}</span></> : note.title}</DialogTitle>
              <DialogDescription className={note.summary ? "entry-summary" : "sr-only"}>{note.summary || "Wissenseintrag lesen"}</DialogDescription>
              </div>
              {cover && <div className="entry-cover" onLoad={event => { const image = event.target; if (image instanceof HTMLImageElement && rememberShape(cover.src, image.naturalWidth, image.naturalHeight)) setCoverLoads(count => count + 1); }}><Figure src={cover.src} alt={cover.alt || note.title} caption={cover.caption} /></div>}
            </header>
            {headings.length > 2 && <Collapsible className="mobile-outline" open={outlineOpen} onOpenChange={setOutlineOpen}><CollapsibleTrigger asChild><button className="details-trigger"><List size={16} />In diesem Eintrag<ChevronDown size={16} /></button></CollapsibleTrigger><CollapsibleContent>{outline}</CollapsibleContent></Collapsible>}
            <Markdown content={body || "Diese Notiz wartet noch auf deinen ersten Gedanken."} headingPrefix="entry-section" />
            {sources && <Collapsible className="entry-sources"><CollapsibleTrigger asChild><button className="details-trigger">Quellen<ChevronDown size={16} /></button></CollapsibleTrigger><CollapsibleContent><Markdown content={sources} /></CollapsibleContent></Collapsible>}
            <footer className="entry-context">
              <nav className="entry-continuation" aria-label="Weiterlesen in deiner Auswahl">
                {nextNote ? <><div><span>Als Nächstes</span><p>{nextNote.title}</p></div><Button type="button" onClick={() => onOpen(nextNote.id)} aria-label={`Nächsten Eintrag öffnen: ${nextNote.title}`}>Nächster Eintrag<ArrowRight size={17} aria-hidden="true" /></Button></> : <><p>Am Ende dieses Eintrags angekommen.</p><Button type="button" variant="outline" onClick={requestClose}>{closeLabel}</Button></>}
              </nav>
              {related.length > 0 && <section className="entry-related"><h3><Link2 size={16} />Weiterlesen <span>{related.length}</span></h3><div>{related.map(n => <button key={n.id} onClick={() => onOpen(n.id)}><FileText size={17} /><span>{n.title}{n.archived && <small>Archiviert</small>}</span></button>)}</div></section>}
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
      <nav className={"reader-mobile-actions" + (headings.length ? " has-outline" : "")} aria-label="Eintragsaktionen">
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
        <Button variant="ghost" onClick={onEdit}><Pencil size={20} /><span>Bearbeiten</span></Button>
        <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" aria-label="Weitere Notizaktionen"><MoreHorizontal size={20} /><span>Mehr</span></Button></DropdownMenuTrigger><DropdownMenuContent className="reader-mobile-menu" side="top" sideOffset={12} align="end" collisionPadding={12}>{noteActions}</DropdownMenuContent></DropdownMenu>
      </nav>
    </DialogContent>
  </Dialog>;
}
