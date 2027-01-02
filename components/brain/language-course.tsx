"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CardStatus } from "@/lib/brain/card-status";
import { formatNumber, plural } from "@/lib/brain/format";
import type { CourseRound, CourseUnit, LanguageCourse } from "@/lib/brain/language-course";
import type { RoundStepId } from "@/lib/brain/rounds";
import { CardBar } from "./entry-parts";
import { useKnowledge } from "./knowledge-context";
import { StartButton, Stations } from "./round-parts";
import { ViewLink } from "./shell";
import { Stage } from "./stage";
import type { LanguageState } from "./use-rounds";

export type StartLanguage = (course: LanguageCourse, step?: RoundStepId) => void;

function roundTitle(round: CourseRound | null): string {
  if (!round) return "Nichts offen";
  if (round.scene) return round.scene;
  const { unit, stage, plan } = round;
  if (!unit) return `${plural(plan.cardIds.length, "Satz", "Sätze")} wiederholen`;
  return unit.taskOnly && unit === stage?.units.at(-1) ? "Stufe abschließen" : unit.title;
}

/** The stages as rows of parts, one for each step: dark once it is done, grey as soon as it was begun. */
export function StageBars({ stages }: { stages: { id: string; title: string; units: { id: string; done: boolean; begun?: boolean }[]; done: number }[] }) {
  return <ul className="sb-stage-bars">{stages.map(({ id, title, units, done }) => <li key={id}>
    <span>{title}</span><span role="img" aria-label={`${done} von ${units.length} geschafft`}>{units.map(unit => <i key={unit.id} className={unit.done ? "is-done" : unit.begun ? "is-begun" : undefined} />)}</span>
  </li>)}</ul>;
}

/** Every language with the step it is at, how far its sentences are and the way into its next round. On its own page each shows its stages, with all steps where there is room. */
export function CourseList({ courses, onStart, onTick, children }: { courses: LanguageCourse[]; onStart: StartLanguage; onTick?: LanguageState["tick"]; children?: ReactNode }) {
  return <ul className="sb-courses">{children}{courses.map(course => { const { topicId, title, round, status } = course, label = round?.saved ? "Weiter" : "Starten";
    return <li key={topicId}>
      <ViewLink to={{ view: "area", topicId }}><strong>{title}</strong><span>{roundTitle(round)}</span></ViewLink>
      {round && <Button variant="outline" aria-label={`${title}: ${label}, ${plural(round.minutes, "Minute", "Minuten")}`} onClick={() => onStart(course)}>{label} <em>{round.minutes} Min.</em></Button>}
      <CardBar status={status} />
      {onTick && <CourseDetails course={course} onTick={onTick} />}
    </li>; })}</ul>;
}

function sentences({ cards, fresh }: CardStatus): string {
  if (!cards) return "";
  return fresh && fresh < cards ? `${formatNumber(cards - fresh)} von ${plural(cards, "Satz", "Sätzen")}` : plural(cards, "Satz", "Sätze");
}

/** A step on the way. Its circle is the tick of the learning path; ticking a later step passes over it. */
function Unit({ unit, current, sequence, onTick }: { unit: CourseUnit; current: boolean; sequence: string[]; onTick: LanguageState["tick"] }) {
  const { previewNote } = useKnowledge()!;
  const { stepId, title, task, done, learned } = unit, mark = done && <Check aria-hidden="true" />;
  return <li className={done ? "is-done" : current ? "is-current" : undefined} aria-current={current ? "step" : undefined}>
    {stepId ? <button type="button" role="checkbox" aria-checked={done} aria-label={`${title}: geschafft`} onClick={() => onTick(stepId, !done)}><i>{mark}</i></button> : <span><i>{mark}</i></span>}
    <button type="button" onClick={() => previewNote(unit.noteId, { sequence })}>
      <span><strong>{title}</strong>{learned && !done && task !== title && <small>{task}</small>}</span><small>{sentences(unit.status)}</small>
    </button>
  </li>;
}

/** The whole way of a language in stages. */
function Stages({ course: { stages, round }, onTick }: { course: LanguageCourse; onTick: LanguageState["tick"] }) {
  return <div className="sb-stages">{stages.map(stage => <Stage key={stage.id} title={stage.title} state={`${stage.done} von ${stage.units.length}`} current={stage.units.some(unit => unit === round?.unit)}>
    <ol className="sb-way">{stage.units.map(unit => <Unit key={unit.id} unit={unit} current={unit === round?.unit} sequence={stage.units.map(item => item.noteId)} onTick={onTick} />)}</ol>
  </Stage>)}</div>;
}

function CourseDetails({ course, onTick }: { course: LanguageCourse; onTick: LanguageState["tick"] }) {
  return <details className="sb-course-details">
    <summary>Lernweg und Nachschlagewerk</summary>
    <Stages course={course} onTick={onTick} />
    {course.references.length > 0 && <section aria-label="Zum Nachschlagen">
      <h2>Zum Nachschlagen</h2>
      <ol className="sb-way">{course.references.map(unit => <Unit key={unit.id} unit={unit} current={false} sequence={course.references.map(item => item.noteId)} onTick={onTick} />)}</ol>
    </section>}
  </details>;
}

/** The course of one language: its next round, how far its sentences are, and the whole way in stages. */
export function CourseView({ course, onStart, onTick }: { course: LanguageCourse; onStart: StartLanguage; onTick: LanguageState["tick"] }) {
  const { round, status, stages } = course, learned = status.cards - status.fresh;
  return <div className="sb-course">
    <div className="sb-day">
      <section className="sb-round-card" aria-label="Nächste Runde">
        <h2>{round?.stage && <small>{round.stage.title}</small>}{roundTitle(round)}</h2>
        {round && <>
          <Stations steps={round.steps} next={round.next} closed={step => step.finished} onStep={step => onStart(course, step.id)} />
          <div className="sb-round-start"><StartButton started={!!round.saved} minutes={round.minutes} onStart={() => onStart(course)} /></div>
        </>}
      </section>
      <section className="sb-course-state" aria-label="Fortschritt">
        <div><p><strong>{formatNumber(learned)}</strong> von {plural(status.cards, "Satz", "Sätzen")} gelernt</p>
          <CardBar status={status} className="is-thick" />
          <div className="sb-legend"><span><i /><b>{formatNumber(status.secure)}</b> sicher</span><span className="is-learning"><i /><b>{formatNumber(learned - status.secure)}</b> in Arbeit</span>{status.due > 0 && <span className="is-due"><b>{formatNumber(status.due)}</b> fällig</span>}</div></div>
        <StageBars stages={stages} />
      </section>
    </div>
    <CourseDetails course={course} onTick={onTick} />
  </div>;
}
