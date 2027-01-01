"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, Check, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { withoutLessons } from "@/lib/brain/note-lessons";
import type { NoteSection } from "@/lib/brain/note-sections";
import type { RoundStep, RoundStepId } from "@/lib/brain/rounds";
import { Markdown } from "./markdown";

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
  return <section className="sb-station-view" aria-label="Lesen">
    {head}
    <article className="sb-step">
      <p className="sb-origin">{lead ? origin : title}</p>
      <h1 ref={heading} tabIndex={-1}>{lead ? title : first.title}</h1>
      {sections.map((section, index) => <div key={section.key} className="sb-text"><Markdown content={withoutLessons(index ? section.content : section.content.replace(/^##\s+.*\n?/, ""))} linkTerms skipTermNoteId={noteId} /></div>)}
      <button type="button" className="sb-text-button" onClick={() => onOpenNote(noteId)}>Ganzer Eintrag</button>
    </article>
    <div className="sb-round-foot"><Button onClick={onDone}>Weiter</Button></div>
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
