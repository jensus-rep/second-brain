"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { finishGuideReview, guideReviews, type GuideReview } from "@/lib/brain/guided-reading";
import { tutorDate } from "@/lib/brain/learning-tutor";
import { weekDate } from "@/lib/brain/tutor-week";
import { useKnowledge } from "./knowledge-context";
import { SecondTry } from "./guide-exercises";

export function GuideReviews({ now, dueOnly = false }: { now: number; dueOnly?: boolean }) {
  const { workspace, save, saving } = useKnowledge()!;
  const [selected, setSelected] = useState<GuideReview>();
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const all = useMemo(() => guideReviews(workspace), [workspace]);
  const today = tutorDate(now);
  const due = all.filter(item => item.due <= today);
  const items = dueOnly ? due : all;
  if (!items.length && !selected) return null;
  const label = (item: GuideReview) => item.kind === "apply" ? "Anwendung" : item.section;
  const when = (item: GuideReview) => item.due <= today ? "Heute fällig" : item.due === weekDate(today, 1) ? "Morgen" : item.due.split("-").reverse().join(".");
  async function finish(secure: boolean) {
    if (!selected) return;
    setFailed(false);
    if (await save(state => finishGuideReview(state, selected, secure), secure ? "Wiederholung abgeschlossen" : "Für morgen vorgemerkt")) setSelected(undefined);
    else setFailed(true);
  }
  return <section className="guide-reviews" aria-label="Wiederholungen">
    <button type="button" className="guide-review-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <strong>Zum Wiederholen</strong><span>{due.length ? `${due.length} fällig` : `${all.length} vorgemerkt`} {expanded ? "−" : "+"}</span>
    </button>
    {expanded && <div>{items.map(item => <button key={JSON.stringify([item.note.id, item.section, item.kind])} type="button"
      className="guide-review-item" onClick={() => { setFailed(false); setSelected(item); }}>
      <span><strong>{item.note.title}</strong><small>{label(item)}</small></span><small>{when(item)}</small>
    </button>)}</div>}
    {selected && <Dialog open onOpenChange={open => { if (!open) setSelected(undefined); }}>
      <DialogContent className="guided-reader" showCloseButton={false}>
        <header><div><DialogDescription>Wiederholung</DialogDescription><DialogTitle>{selected.note.title}</DialogTitle></div>
          <Button size="icon" variant="ghost" aria-label="Wiederholung schließen" onClick={() => setSelected(undefined)}><X /></Button></header>
        <div className="guide-review-line" />
        <article className="guide-page">
          <h2>{label(selected)}</h2>
          <SecondTry review note={selected.note} section={selected.section} applying={selected.kind === "apply"}>
            <h3>Wie sicher fühlst du dich jetzt?</h3>
            <div className="guide-actions">
              <Button disabled={saving} onClick={() => finish(true)}>Jetzt sicher</Button>
              <Button disabled={saving} variant="outline" onClick={() => finish(false)}>Morgen wiederholen</Button>
            </div>
          </SecondTry>
          {failed && <p role="alert">Speichern fehlgeschlagen. Die Wiederholung bleibt offen.</p>}
        </article>
        <footer><small>Deine laufende Lernrunde bleibt erhalten.</small></footer>
      </DialogContent>
    </Dialog>}
  </section>;
}
