"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, FileText, Link2 } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { splitSources } from "@/lib/brain/content-blocks";
import { entryTask } from "@/lib/brain/entry-practice";
import { imageShape, leadImage, rememberShape } from "@/lib/brain/media";
import { splitNoteTitle } from "@/lib/brain/glossary";
import type { Note } from "@/lib/brain/model";
import { Markdown } from "./markdown";
import { Figure } from "./visual";

/** What an entry is made of: the title image, the text and its sources. */
export function entryParts(content: string) {
  const split = splitSources(content), cover = leadImage(split.body);
  return { ...entryTask(cover ? cover.rest : split.body), sources: split.sources, cover };
}

export const relatedNotes = (notes: Note[], note: Note) => notes.filter(item => note.relatedIds.includes(item.id) || item.relatedIds.includes(note.id));

/** Title and image of an entry. They are laid out by the shape of the image, which is known once it has loaded. */
export function EntryHeading({ cover, title, children }: { cover: ReturnType<typeof leadImage>; title: string; children: ReactNode }) {
  const [, setLoads] = useState(0);
  return <header className={"entry-heading" + (cover ? " has-cover" : "")} data-cover={cover ? imageShape(cover.src) ?? "tall" : undefined}>
    <div className="entry-heading-text">{children}</div>
    {cover && <div className="entry-cover" onLoad={event => { const image = event.target; if (image instanceof HTMLImageElement && rememberShape(cover.src, image.naturalWidth, image.naturalHeight)) setLoads(count => count + 1); }}><Figure src={cover.src} alt={cover.alt || title} caption={cover.caption} /></div>}
  </header>;
}

export function EntrySources({ content }: { content: string }) {
  return content ? <Collapsible className="entry-sources"><CollapsibleTrigger asChild><button className="details-trigger">Quellen<ChevronDown size={16} /></button></CollapsibleTrigger><CollapsibleContent><Markdown content={content} /></CollapsibleContent></Collapsible> : null;
}

export function RelatedEntries({ notes, onOpen }: { notes: Note[]; onOpen: (id: string) => void }) {
  return notes.length ? <section className="entry-related"><h3><Link2 size={16} />Weiterlesen <span>{notes.length}</span></h3><div>{notes.map(note => {
    const cover = leadImage(note.content), { head, subtitle } = splitNoteTitle(note.title);
    return <button key={note.id} className={cover ? "has-picture" : undefined} onClick={() => onOpen(note.id)}>{cover ? <img src={cover.src} alt="" loading="lazy" decoding="async" /> : <FileText size={17} />}
      <span>{cover && subtitle ? <><strong>{head}</strong><small>{subtitle}</small></> : note.title}{note.archived && <small>Archiviert</small>}</span></button>;
  })}</div></section> : null;
}
