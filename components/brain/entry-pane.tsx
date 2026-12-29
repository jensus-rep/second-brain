"use client";

import { useMemo, useRef } from "react";
import { ArrowRight, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { plural } from "@/lib/brain/format";
import { splitNoteTitle } from "@/lib/brain/glossary";
import type { Note } from "@/lib/brain/model";
import { readingMinutes } from "@/lib/brain/reading-time";
import { languageOf } from "@/lib/brain/spoken";
import { EntryHeading, entryParts, EntrySources, RelatedEntries, relatedNotes } from "./entry-article";
import { EntryCards, GuideButton } from "./entry-parts";
import { EntryPractice } from "./entry-practice";
import { PicturePractice } from "./picture-practice";
import { GlossaryContext } from "./glossary-context";
import { useEntryLinks } from "./moment";
import { useKnowledge } from "./knowledge-context";
import { PracticeButton } from "./lesson";
import { Markdown } from "./markdown";
import { SpokenArea } from "./spoken";
import { useOutline } from "./use-outline";

/** The chosen entry next to its list, ready to read. Where there is room its contents and cards stand beside the text. */
export function EntryPane({ note, sequence, next, onNext }: { note: Note; sequence: string[]; next?: Note; onNext: () => void }) {
  const { workspace, openNote, studyNotes } = useKnowledge()!;
  const articleRef = useRef<HTMLElement>(null);
  const links = useEntryLinks(note);
  const { head, subtitle } = splitNoteTitle(note.title);
  const { body, sources, cover, prompt, solution } = useMemo(() => entryParts(note.content), [note.content]);
  const { headings, active, jump } = useOutline(articleRef, "pane-section", note.content);
  const cards = workspace.cards.filter(card => card.noteId === note.id);
  return <section className="sb-pane" data-reader-entry={note.id} aria-label="Eintrag"><div className="sb-pane-layout">
    <article className="entry-article" ref={articleRef} aria-label={note.title}>
      <EntryHeading cover={cover} title={note.title}>
        <h2 className="entry-title">{head}{subtitle && <span className="entry-title-sub">{subtitle}</span>}</h2>
        {note.summary && <p className="entry-summary">{note.summary}</p>}
        <div className="sb-pane-actions">
          <GuideButton note={note} sequence={sequence} />
          <PracticeButton note={note} />
          <PicturePractice note={note} />
          {cards.length > 0 && <Button variant={languageOf(workspace, note.topicId) ? "outline" : "default"} onClick={() => studyNotes([note.id])}>{plural(cards.length, "Karte", "Karten")} üben</Button>}
          <Button variant="outline" onClick={() => openNote(note.id, sequence)}><Maximize2 size={16} aria-hidden="true" />Lesemodus <em>{readingMinutes(note.content)} Min.</em></Button>
        </div>
      </EntryHeading>
      <GlossaryContext.Provider value={links.glossary}><SpokenArea topicId={note.topicId}><Markdown content={body || (prompt ? "" : "Diese Notiz wartet noch auf deinen ersten Gedanken.")} headingPrefix="pane-section" linkTerms skipTermNoteId={note.id} /></SpokenArea></GlossaryContext.Provider>
      {links.sheet}
      <EntrySources content={sources} />
      <EntryPractice note={note} prompt={prompt} solution={solution} />
      {next && <button type="button" className="sb-pane-next" onClick={onNext}><span><small>Als Nächstes</small><strong>{splitNoteTitle(next.title).head}</strong></span><ArrowRight size={20} aria-hidden="true" /></button>}
    </article>
    <aside className="sb-pane-side" aria-label="Zum Eintrag">
      {headings.length > 2 && <div className="entry-outline"><nav aria-label="In diesem Eintrag">{headings.filter(heading => heading.level < 4).map(heading => <button key={heading.id} type="button" className={heading.level > 2 ? "outline-subheading" : undefined} aria-current={active === heading.id ? "location" : undefined} onClick={() => jump(heading.id)}>{heading.title}</button>)}</nav></div>}
      <EntryCards cards={cards} />
      <RelatedEntries notes={relatedNotes(workspace.notes, note)} onOpen={openNote} />
    </aside>
  </div></section>;
}
