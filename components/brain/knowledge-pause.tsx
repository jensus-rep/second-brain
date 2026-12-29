"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Layers } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { leadImage, noteExcerpt } from "@/lib/brain/media";
import { splitNoteTitle } from "@/lib/brain/glossary";
import { knowledgePause, pauseCandidate, type PauseItem } from "@/lib/brain/knowledge-pause";
import { useKnowledge } from "./knowledge-context";
import { TapTask } from "./tap-task";
import { usePreviewBack } from "./use-preview-back";

export function KnowledgePause({ now, topicId }: { now: number; topicId: string | null }) {
  const { workspace, openNote } = useKnowledge()!;
  const [items, setItems] = useState<PauseItem[]>([]);
  const [index, setIndex] = useState(0);
  const { begin, close } = usePreviewBack(() => setItems([]));
  const touch = useRef<{ x: number; y: number } | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const current = items[index];
  const image = current?.picture?.image ?? (current && leadImage(current.note.content));
  const next = index + 1 < items.length;
  const title = current && splitNoteTitle(current.note.title).head;
  function show(to: number) {
    if (to < 0 || to >= items.length) return;
    if (body.current) body.current.scrollTop = 0;
    body.current?.focus({ preventScroll: true });
    setIndex(to);
  }
  if (!workspace.notes.some(pauseCandidate)) return null;
  return <Dialog open={!!current} onOpenChange={visible => {
    if (!visible) { close(); return; }
    const selection = knowledgePause(workspace, now, topicId);
    if (selection.length) { begin(); setIndex(0); setItems(selection); }
  }}>
    <DialogTrigger asChild>
      <button type="button" className="pause-start"><Layers /><span><strong>Wissenspause</strong>
        <small>Kurze Einblicke aus deiner Bibliothek</small></span><ChevronRight /></button>
    </DialogTrigger>
    {current && <DialogContent className="picture-dialog pause-dialog" aria-describedby={undefined}>
      <header><span>Wissenspause · {index + 1} von {items.length}</span>
        <DialogTitle>{current.reason}</DialogTitle></header>
      <div className="picture-body pause-body" ref={body} tabIndex={-1} aria-live="polite"
        onTouchStart={event => {
          const point = event.touches[0];
          touch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
        }}
        onTouchCancel={() => { touch.current = null; }}
        onTouchEnd={event => {
          if (!touch.current) return;
          const point = event.changedTouches[0];
          if (!point) { touch.current = null; return; }
          const dx = point.clientX - touch.current.x, dy = point.clientY - touch.current.y;
          touch.current = null;
          if (Math.abs(dx) > Math.max(50, Math.abs(dy) * 1.5)) show(index + (dx < 0 ? 1 : -1));
        }}>
        {current.question ? <TapTask key={index} task={{ kind: "choice", task: current.question }} disabled={false}
          after={() => <small>Die Antwort in der Wissenspause verändert dein Testergebnis nicht.</small>} /> :
          <>
            {image && <Image unoptimized key={image.src} src={image.src} width={502} height={328} alt={image.alt}
              className="picture-question" data-portrait={image.alt.startsWith("Porträt") || undefined} />}
            {current.picture && <small>{title} · {current.picture.when}</small>}
            <h3>{current.picture?.title ?? title}</h3>
            <DialogDescription>{current.picture?.text || current.note.summary.trim() || noteExcerpt(current.note.content)}</DialogDescription>
            {current.picture && <small>KI-Illustration</small>}
          </>}
      </div>
      <footer>
        <Button variant="ghost" size="icon" aria-label="Vorige Karte" disabled={!index} onClick={() => show(index - 1)}><ChevronLeft /></Button>
        <Button variant="outline" onClick={() => close(() => openNote(current.note.id))}><BookOpen />Eintrag</Button>
        <Button onClick={() => next ? show(index + 1) : close()}>{next ? "Weiter" : "Fertig"}{next && <ChevronRight />}</Button>
      </footer>
    </DialogContent>}
  </Dialog>;
}
