"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SheetTitle } from "@/components/ui/sheet";
import { areaTopicId } from "@/lib/brain/languages";
import { noteLessons } from "@/lib/brain/area-course";
import type { CardStatus } from "@/lib/brain/card-status";
import { formatNumber, plural } from "@/lib/brain/format";
import { noteVisuals, splitNoteTitle } from "@/lib/brain/glossary";
import { shortTitle } from "@/lib/brain/knowledge-map";
import { firstImage, leadImage, noteExcerpt } from "@/lib/brain/media";
import type { Flashcard, Note } from "@/lib/brain/model";
import { readingMinutes } from "@/lib/brain/reading-time";
import { languageOf } from "@/lib/brain/spoken";
import { cardText } from "@/lib/brain/search-all";
import { getTopicAncestors } from "@/lib/brain/topics";
import { cn } from "@/lib/utils";
import { FigureThumb } from "./diagram";
import { useKnowledge } from "./knowledge-context";
import { guidedRoute, guidePosition, progressOf } from "@/lib/brain/guided-reading";
import { PracticeButton } from "./lesson";
import { Markdown } from "./markdown";
import { SideSheet } from "./side-sheet";

const levels = { started: "Begonnen", read: "Gelesen", practiced: "Geübt", confident: "Sicher verstanden" };

/** The guided reading that is still open, unless the focus path already leads through its Gebiet. */
export function GuideResume({ besides }: { besides?: string } = {}) {
  const { workspace, guide, saving } = useKnowledge()!;
  const route = guidedRoute(workspace);
  const resume = workspace.notes.find(note => note.id === route?.ids[0]);
  if (!resume || !route || besides && areaTopicId(workspace, resume.topicId) === besides) return null;
  const { index, sections, progress } = guidePosition(workspace, resume);
  const label = progress.support ? "Noch einmal üben" : progress.phase === "apply" ? "Anwendung" : progress.phase === "check" ? "Verständnisfrage" : "Abschnitt";
  return <section className="guide-resume" aria-label="Geführtes Lernen">
    <div><small>{progress.phase === "apply" ? label : `${label} ${index + 1} von ${sections.length}`}</small>
      <strong>{resume.title}</strong></div>
    <Button disabled={saving} onClick={() => guide(resume.id, route.ids, route.pathId)}>Weiterlernen</Button>
  </section>;
}

export function EntryLevel({ note }: { note: Note }) {
  const { workspace } = useKnowledge()!;
  const progress = progressOf(workspace, note), level = progress?.level;
  return <span className="entry-level" data-level={level}>{progress?.reviews?.length ? "Zum Wiederholen" : level ? levels[level] : "Noch nicht begonnen"}</span>;
}

export function GuideButton({ note, sequence }: { note: Note; sequence?: string[] }) {
  const { workspace, guide, saving } = useKnowledge()!;
  if (note.archived) return null;
  const saved = progressOf(workspace, note);
  return <Button variant="outline" type="button" disabled={saving} onClick={() => guide(note.id, sequence)}>
    {saved?.phase === "done" ? "Erneut lernen" : saved ? "Weiterlernen" : "Geführt lernen"}
  </Button>;
}
/** Dark for secure cards, grey for cards being learned; the rest is new. */
export function CardBar({ status, className }: { status: CardStatus; className?: string }) {
  const { cards, fresh, secure } = status, learning = cards - fresh - secure;
  const width = (count: number) => count ? `max(4px, ${(count / cards * 100).toFixed(2)}%)` : 0;
  return <span className={cn("sb-share", className)} role="img" aria-label={cards ? `${secure} sicher, ${learning} in Arbeit, ${fresh} neu` : "ohne Karten"}>
    <i style={{ width: width(secure) }} /><i style={{ width: width(learning) }} />
  </span>;
}

export function CardCount({ status: { cards, fresh, due } }: { status: CardStatus }) {
  if (!cards) return null;
  return due ? <b>{formatNumber(due)} fällig</b> : <>{fresh === cards ? `${formatNumber(cards)} neu` : plural(cards, "Karte", "Karten")}</>;
}

/** The more cards have been reviewed, the darker; the same scale as on the map. */
export const shareColor = (share: number) => `color-mix(in srgb, var(--foreground) ${Math.round(share * 100)}%, var(--k-soft))`;
// At 54% the rounded background mix needs white text on both the peach and grey scales.
export const isDarkShare = (share: number) => Math.round(share * 100) >= 54;

/** The first picture of an entry, with a document or its card count as fallback. */
export function EntryThumb({ note, status }: { note: Note; status?: CardStatus }) {
  const image = useMemo(() => firstImage(note.content), [note.content]);
  if (image) return <span className="sb-thumb"><img src={image.src} alt="" loading="lazy" decoding="async" /></span>;
  if (!status) return <span className="sb-thumb"><FileText size={20} aria-hidden="true" /></span>;
  const share = status.cards ? 1 - status.fresh / status.cards : 0;
  return <span className="sb-thumb"><i className={isDarkShare(share) ? "is-dark" : undefined} style={{ background: shareColor(share) }}>{status.cards || <FileText size={18} aria-hidden="true" />}</i></span>;
}

/** What a text looks like: its title image, otherwise its first figure, otherwise a letter or number on grey. */
export function EntryPicture({ content, fallback }: { content: string; fallback: ReactNode }) {
  const { image, figure } = useMemo(() => {
    const image = leadImage(content), figure = image ? undefined : noteVisuals(content).find(visual => visual.kind === "block");
    return { image, figure: figure?.kind === "block" ? figure.markdown.split("\n").slice(1, -1).join("\n") : "" };
  }, [content]);
  return <span className={"sb-picture" + (figure ? " is-figure" : "")}>{image ? <img src={image.src} alt="" loading="lazy" decoding="async" /> : figure ? <FigureThumb source={figure} /> : <span aria-hidden="true">{fallback}</span>}</span>;
}

/** The questions of an entry; each opens to its answer. One can be shown open from the start. */
export function EntryCards({ cards, openId }: { cards: Flashcard[]; openId?: string }) {
  const target = useRef<HTMLDetailsElement>(null);
  useEffect(() => { target.current?.scrollIntoView({ block: "center" }); }, [openId]);
  return cards.length ? <div className="sb-preview-cards">
    <h3>Karten</h3>
    {cards.map(card => { const { question, answer } = cardText(card), asked = card.id === openId;
      return <details key={card.id} ref={asked ? target : undefined} open={asked || undefined}><summary>{question}<ChevronDown size={17} aria-hidden="true" /></summary><p>{answer}</p></details>; })}
  </div> : null;
}

/** An entry at a glance: what it is about, reading and practising it, and its cards. */
function EntryPreview({ note, sequence, cardId }: { note: Note; sequence?: string[]; cardId?: string }) {
  const { workspace, openNote, studyNotes } = useKnowledge()!;
  const { head, subtitle } = splitNoteTitle(note.title);
  const image = firstImage(note.content);
  const figure = useMemo(() => image ? undefined : noteVisuals(note.content).find(visual => visual.kind === "block"), [image, note.content]);
  const cards = workspace.cards.filter(card => card.noteId === note.id);
  return <div className="sb-preview" data-preview-entry={note.id}>
    {image && <div className="sb-preview-image"><img src={image.src} alt={image.alt} decoding="async" /></div>}
    <SheetTitle className="sb-preview-title">{head}</SheetTitle>
    {subtitle && <p className="sb-preview-subtitle">{subtitle}</p>}
    <p className="sb-preview-text">{note.summary || noteExcerpt(note.content)}</p>
    <div className="sb-preview-actions">
      <GuideButton note={note} sequence={sequence} />
      <PracticeButton note={note} />
      <Button variant={languageOf(workspace, note.topicId) || noteLessons(note).length ? "outline" : "default"} onClick={() => openNote(note.id, sequence)}>Lesen <em>{readingMinutes(note.content)} Min.</em></Button>
      {cards.length > 0 && <Button variant="outline" onClick={() => studyNotes([note.id])}>{plural(cards.length, "Karte", "Karten")} üben</Button>}
    </div>
    {figure?.kind === "block" && <div className="sb-preview-figure"><Markdown content={figure.markdown} /></div>}
    <EntryCards cards={cards} openId={cardId} />
  </div>;
}

export type EntryRequest = { noteId: string; cardId?: string; sequence?: string[] };

/** The preview as a sheet: from the right on wide screens, from below on phones. */
export function EntrySheet({ request, onClose }: { request: EntryRequest | null; onClose: () => void }) {
  const { workspace } = useKnowledge()!;
  // The last entry stays in place while the sheet moves out.
  const [last, setLast] = useState(request);
  if (request && request !== last) setLast(request);
  const note = last && workspace.notes.find(item => item.id === last.noteId);
  const topic = note && workspace.topics.find(item => item.id === note.topicId);
  const path = topic ? [...getTopicAncestors(workspace.topics, topic.id), topic].slice(0, 2).map((item, index) => index ? item.title : shortTitle(item.title)).join(" › ") : "Ohne Thema";
  return <SideSheet open={!!request && !!note} onOpenChange={open => { if (!open) onClose(); }} head={<span>{path}</span>}>
    {note && <EntryPreview key={note.id + (last.cardId ?? "")} note={note} sequence={last.sequence} cardId={last.cardId} />}
  </SideSheet>;
}
