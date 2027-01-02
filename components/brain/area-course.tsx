"use client";

import { Check, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AreaCourse, CourseStop } from "@/lib/brain/area-course";
import { formatNumber, plural } from "@/lib/brain/format";
import { shortTitle } from "@/lib/brain/knowledge-map";
import { FigureThumb } from "./diagram";
import { StageBars } from "./language-course";
import { Star, Stars } from "./lesson-steps";
import { ViewLink } from "./shell";
import { Stage } from "./stage";

export type AreaCourseActions = { open: (stop: CourseStop) => void; tick: (stepId: string, done: boolean) => void };

const firstFigure = (stop: CourseStop) => { for (const step of stop.steps) if ("bild" in step && step.bild) return step.bild; return undefined; };

function Stop({ stop, current, start, onOpen, onTick }: { stop: CourseStop; current: boolean; start: boolean } & { onOpen: () => void; onTick: AreaCourseActions["tick"] }) {
  const { kind, title, goal, done, stars, minutes, stepId } = stop, mark = done ? <Check aria-hidden="true" /> : null;
  return <li className={done ? "is-done" : current ? "is-current" : undefined} aria-current={current ? "step" : undefined}>
    {kind === "read" && stepId ? <button type="button" role="checkbox" aria-checked={done} aria-label={`${title}: geschafft`} onClick={() => onTick(stepId, !done)}><i>{mark}</i></button> : <span><i>{mark}</i></span>}
    <button type="button" onClick={onOpen}>
      <span>{start && <em className="sb-here">Hier anfangen</em>}<strong>{title}</strong><small>{goal}</small></span>
      {stars ? <Stars count={stars} /> : <small>{kind === "read" ? "Lesen, " : stop.practice ? "Üben, " : ""}{minutes} Min.</small>}
    </button>
  </li>;
}

/** The course of a Gebiet: the lesson that comes next, what is done, and the whole way in stages. */
export function AreaCourseView({ course, actions }: { course: AreaCourse; actions: AreaCourseActions }) {
  const { next, stage, stages, done, lessons, stars, begun, review } = course, figure = next && firstFigure(next);
  return <div className="sb-course">
    <div className="sb-day">
      <section className={"sb-round-card sb-lesson-card" + (figure ? " is-pictured" : "")} aria-label="Nächste Lektion">
        <h2>{next ? <><small>{begun ? stage?.title : `Hier anfangen · ${stage?.title}`}</small>{next.title}</> : "Alle Lektionen geschafft"}</h2>
        {next && <p>{next.goal}</p>}
        <div className="sb-round-start">
          {next ? <Button className="sb-big" onClick={() => actions.open(next)}><Play aria-hidden="true" />{next.kind === "read" ? "Lesen" : begun ? "Weiter" : "Starten"} <em>{next.minutes} Min.</em></Button>
            : review && <Button className="sb-big" onClick={() => actions.open(review)}><RotateCcw aria-hidden="true" />Gemischt wiederholen <em>{review.minutes} Min.</em></Button>}
        </div>
        {figure && <span className="sb-picture is-figure"><FigureThumb figure={figure} /></span>}
      </section>
      <section className="sb-course-state" aria-label="Fortschritt">
        <div><p><strong>{formatNumber(done)}</strong> von {plural(lessons, "Lektion", "Lektionen")}</p>
          <p className="sb-star-count"><Star /> <span>{formatNumber(stars)} von {formatNumber(lessons * 3)} Sternen</span></p>
          {next && review && <Button variant="outline" onClick={() => actions.open(review)}><RotateCcw size={16} aria-hidden="true" />Gemischt wiederholen <em>{review.minutes} Min.</em></Button>}</div>
        <StageBars stages={stages} />
      </section>
    </div>
    <div className="sb-stages">{stages.map(item => <Stage key={item.id} title={item.title} state={`${item.done} von ${item.units.length}`} current={item === stage || stages.length === 1}>
      <ol className="sb-way is-goals">{item.units.map(stop => <Stop key={stop.id} stop={stop} current={stop === next} start={stop === next && !begun} onOpen={() => actions.open(stop)} onTick={actions.tick} />)}</ol>
    </Stage>)}</div>
  </div>;
}

/** The courses as rows of a list, each with its next lesson and one button into it. */
export function AreaCourseRows({ courses, onOpen }: { courses: AreaCourse[]; onOpen: AreaCourseActions["open"] }) {
  return courses.map(({ topicId, title, next, review, stages, begun, done, lessons }) => { const stop = next ?? review, name = shortTitle(title), label = !next ? "Wiederholen" : begun ? "Weiter" : "Starten";
    return <li key={topicId}>
      <ViewLink to={{ view: "area", topicId }}><strong>{name}</strong><span>{next ? begun ? next.title : `Erste Lektion: ${next.title}` : "Alle Lektionen geschafft"}</span></ViewLink>
      {stop && <Button variant="outline" aria-label={`${name}: ${label}, ${plural(stop.minutes, "Minute", "Minuten")}`} onClick={() => onOpen(stop)}>{label} <em>{stop.minutes} Min.</em></Button>}
      <span className="sb-way-bar" role="img" aria-label={`${done} von ${lessons} Lektionen geschafft`}>{stages.map(stage => <span key={stage.id}>{stage.units.map(unit => <i key={unit.id} className={unit.done ? "is-done" : undefined} />)}</span>)}</span>
    </li>; });
}
