"use client";

import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, Check, ChevronLeft, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { withoutLessons } from "@/lib/brain/note-lessons";
import type { NoteSection } from "@/lib/brain/note-sections";
import type { RoundStep, RoundStepId } from "@/lib/brain/rounds";
import { useMedia } from "@/hooks/use-media";
import { Markdown } from "./markdown";
import { PageLine } from "./page-line";
import { PHONE, usePages, useSwipe } from "./use-pages";

// What the round of the day and the rounds of a language look like: a chain of stations to start
// from, one line of parts above every station, and the way out.

/** The stations of a round as a chain: what each holds, how far it is and how long it takes. */
export function Stations({ steps, next, closed, onStep }: { steps: RoundStep[]; next: RoundStepId | null; closed: (step: RoundStep) => boolean; onStep: (step: RoundStep) => void }) {
  return <ol className="sb-stations">{steps.map((step, index) => <li key={step.id} className={step.finished ? "is-done" : step.id === next ? "is-current" : undefined}>
    <button type="button" aria-current={step.id === next ? "step" : undefined} disabled={closed(step)} onClick={() => onStep(step)}>
      <b>{step.finished ? <Check role="img" aria-label="erledigt" /> : index + 1}</b><span><strong>{step.title}</strong><span>{step.detail}</span></span>{!step.finished && <em>{step.minutes} Min.</em>}
    </button>
  </li>)}</ol>;
}
export function StartButton({ started, minutes, onStart }: { started: boolean; minutes: number; onStart: () => void }) {
  return <Button className="sb-big" onClick={onStart}><Play aria-hidden="true" />{started ? "Weiter" : "Starten"} <em>{minutes} Min.</em></Button>;
}

type HeadProps = { steps: RoundStep[]; current: RoundStepId; done: number; position?: number; total: number; tools?: ReactNode; onStep: (step: RoundStepId) => void; onExit: () => void };
/** Way out, the stations as a bar with parts, and the place within the station. */
export function RoundHead({ steps, current, done, position, total, tools, onStep, onExit }: HeadProps) {
  return <div className="sb-round-head">
    <Button variant="ghost" size="icon" aria-label="Runde verlassen" title="Runde verlassen" onClick={onExit}><ArrowLeft aria-hidden="true" /></Button>
    <div className="sb-parts" role="group" aria-label="Stationen">{steps.map(step => {
      const here = step.id === current, share = here ? done / total : step.done / step.total;
      return <button key={step.id} type="button" aria-current={here ? "step" : undefined} disabled={step.finished && !here} aria-label={`${step.title}, ${here ? Math.floor(done) : step.done} von ${here ? total : step.total}`} onClick={() => { if (!here) onStep(step.id); }}>
        <i style={{ "--part": `${share * 100}%` } as CSSProperties} /><span>{step.title}</span>
      </button>;
    })}</div>
    {position !== undefined && total > 1 && <span className="sb-round-count"><span key={position}>{position}</span>/{total}</span>}
    {tools}
  </div>;
}

/** One or more sections of an entry. The first section of an entry carries its name instead of the generic „Einführung“. */
export function Reading({ noteId, title, origin, sections, head, onDone, onOpenNote }: { noteId: string; title: string; origin: string; sections: NoteSection[]; head: ReactNode; onDone: () => void; onOpenNote: (id: string) => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  const [first] = sections, lead = first.title === "Einführung";
  // On a phone the sections are turned page by page; „Weiter“ leaves the station only on the last one.
  const paged = useMedia(PHONE), text = useRef<HTMLElement>(null), foot = useRef<HTMLDivElement>(null);
  const pages = usePages({ on: paged, root: text, content: sections.map(section => section.key).join(), onTurn: () => window.scrollTo({ top: 0, behavior: "instant" }),
    room: () => { const top = (text.current?.getBoundingClientRect().top ?? 60) + window.scrollY, own = text.current ? getComputedStyle(text.current) : null; return window.innerHeight - top - (foot.current?.offsetHeight ?? 90) - parseFloat(own?.paddingTop ?? "0") - parseFloat(own?.paddingBottom ?? "0"); } });
  const keys = JSON.stringify(sections.map(section => withoutLessons(section.content)));
  const texts = useMemo(() => (JSON.parse(keys) as string[]).map((content, index) => <div key={index} className="sb-text"><Markdown content={index ? content : content.replace(/^##\s+.*\n?/, "")} linkTerms skipTermNoteId={noteId} /></div>), [keys, noteId]);
  const swipe = useSwipe(by => { if (paged) pages.turn(by); });
  return <section className="sb-station-view" aria-label="Lesen" {...swipe}>
    {head}
    <article ref={text} className="sb-step" data-paged={paged || undefined}>
      <p className="sb-origin">{lead ? origin : title}</p>
      <h1 ref={heading} tabIndex={-1}>{lead ? title : first.title}</h1>
      {texts}
      <button type="button" className="sb-text-button" onClick={() => onOpenNote(noteId)}>Ganzer Eintrag</button>
    </article>
    <div ref={foot} className="sb-round-foot">{paged && <PageLine pages={pages} />}
      {pages.index > 0 && <Button variant="outline" className="sb-foot-back" aria-label="Seite zurück" onClick={() => pages.turn(-1)}><ChevronLeft aria-hidden="true" /></Button>}
      <Button onClick={() => { if (!pages.turn(1)) onDone(); }}>Weiter</Button></div>
  </section>;
}

/** A station that cannot go on by itself, with the one step that helps. */
export function Notice({ head, title, action, onAction }: { head: ReactNode; title: string; action: string; onAction: () => void }) {
  return <section className="sb-station-view" aria-label={title}>{head}<div className="sb-finish"><h1>{title}</h1><Button className="sb-big" onClick={onAction}>{action}</Button></div></section>;
}

/** What a round brought, each as right ones out of all. */
export function Results({ results }: { results: (readonly [string, [number, number] | null])[] }) {
  return <dl>{results.map(([label, result]) => {
    if (!result) return null;
    const [correct, total] = result;
    return <div key={label}>
      <dt>{label}</dt>
      <dd>{correct}/{total}
        {total > 0 && <span className="sb-result-bar" aria-hidden="true"><i style={{ width: `${100 * correct / total}%` }} /></span>}
      </dd>
    </div>;
  })}</dl>;
}
