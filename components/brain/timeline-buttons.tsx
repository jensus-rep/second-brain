"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink, Volume2 } from "lucide-react";
import { SayButton, useLexicon } from "./spoken";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Drawing } from "@/lib/brain/diagram-marks";
import type { TimelineDetail } from "@/lib/brain/timeline-details";
import { useLightboxEscape } from "./diagram-viewer";

type Props = { drawing: Drawing; details: (TimelineDetail | undefined)[] };

/** A single history step for the whole excursion, even when comparing several events. */
export function TimelineButtons({ drawing, details }: Props) {
  const lexicon = useLexicon();
  const [index, setIndex] = useState<number | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const entry = useRef<string | null>(null);
  const active = index === null ? null : details[index];
  const cards = details.filter((item): item is TimelineDetail => !!item);
  const at = active ? cards.indexOf(active) : -1;
  function caption(card: TimelineDetail) {
    return cards.some(other => other !== card && other.title === card.title) ? card.title + " · " + card.when : card.title;
  }
  function open(button: HTMLButtonElement, i: number) {
    trigger.current = button;
    entry.current = crypto.randomUUID();
    history.pushState({ ...history.state, timelineEntry: entry.current }, "");
    setIndex(i);
  }
  function close() {
    if (entry.current && history.state?.timelineEntry === entry.current) history.back();
    entry.current = null;
    setIndex(null);
  }
  useLightboxEscape(!!active, close);
  useEffect(() => {
    if (!active) return;
    function back() {
      if (history.state?.timelineEntry !== entry.current) {
        entry.current = null;
        setIndex(null);
      }
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [active]);
  return <>
    {drawing.timeline?.map((box, i) => {
      const card = details[i];
      if (!card) return null;
      return <button type="button" className="timeline-target" key={i} aria-haspopup="dialog"
        aria-label={card.title + ", " + card.when} onClick={event => open(event.currentTarget, i)}
        style={{ left: box.x / drawing.width * 100 + "%", width: box.width / drawing.width * 100 + "%",
          top: box.y / drawing.height * 100 + "%", height: box.height / drawing.height * 100 + "%" }} />;
    })}
    <Dialog open={!!active} onOpenChange={value => { if (!value) close(); }}>
      {active && <DialogContent className="event-card" overlayClassName="event-shade" showCloseButton={false}
        onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus({ preventScroll: true }); }}>
        <header>
          <DialogClose className="event-back"><ArrowLeft />Zur Zeitachse</DialogClose>
          <span>{at + 1} von {cards.length}</span>
        </header>
        <div className="event-body" key={index} aria-live="polite">
          {active.image && <Image unoptimized width={active.image.src.startsWith("/timelines/") ? 502 : 960}
            height={active.image.src.startsWith("/timelines/") ? 328 : 540} src={active.image.src} alt={active.image.alt} />}
          <div className="event-copy">
            <div className="event-place">{[active.when, active.place].filter(Boolean).join(" · ")}</div>
            <DialogTitle>{active.title}</DialogTitle>
            <DialogDescription>{active.text}</DialogDescription>
            {active.illustrated && <div className="event-credit">
              {active.language && active.language === lexicon?.language &&
                <SayButton text={active.title} className="event-speech"><Volume2 /><span lang="de">Anhören</span></SayButton>}
              {active.source && <a href={active.source} target="_blank" rel="noopener noreferrer">
                {active.source.startsWith("https://www.livius.org/") ? "Quelle bei Livius" : "Quelle"} <ExternalLink size={13} />
              </a>}
              <span>KI-Illustration</span>
            </div>}
          </div>
        </div>
        {cards.length > 1 && <footer>
          {at > 0 && <button type="button" onClick={() => setIndex(details.indexOf(cards[at - 1]))}><ChevronLeft /><span>{caption(cards[at - 1])}</span></button>}
          {at < cards.length - 1 && <button type="button" className="event-next" onClick={() => setIndex(details.indexOf(cards[at + 1]))}><span>{caption(cards[at + 1])}</span><ChevronRight /></button>}
        </footer>}
      </DialogContent>}
    </Dialog>
  </>;
}
