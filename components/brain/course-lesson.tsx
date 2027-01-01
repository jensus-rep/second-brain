"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { answered, back, forward, isExercise, playing, progressOf, startPlay, starsFor, type CourseStep, type Play } from "@/lib/brain/course-lesson";
import { noteLessons, type AreaCourse, type AreaStage, type CourseStop } from "@/lib/brain/area-course";
import type { Note } from "@/lib/brain/model";
import { AskStep, BugStep, GapStep, Inline, KnowStep, OrderStep, PairStep, Stars, TraceStep, TypeStep, type Foot } from "./lesson-steps";
import { useKnowledge } from "./knowledge-context";
import { StageBars } from "./language-course";

// Where a lesson was left. It only saves going through it again; what was finished is stored.
const places = new Map<string, Play>();

type Outcome = { right: boolean; solved: boolean };
type LessonProps = {
  course: AreaCourse; stage: AreaStage | null; stop: CourseStop; onFinish: (missed: number, exercises: number) => void;
  onOpen: (stop: CourseStop) => void; onOpenNote: (id: string) => void; onExit: () => void;
  /** As part of a round the lesson stands under its head, and its end leads on without a page of its own. */
  station?: { head: (done: number, total: number) => ReactNode };
};

/** One lesson of a course from its first screen to its stars. */
export function CourseLessonView({ course, stage, stop, onFinish, onOpen, onOpenNote, onExit, station }: LessonProps) {
  // The exercises of a mixed round change once it is finished, so the round keeps those it started with.
  const [play, setPlay] = useState<Play>(() => places.get(stop.id) ?? startPlay(stop.steps));
  const [outcome, setOutcome] = useState<Outcome | null>(null), [over, setOver] = useState(false);
  const view = useRef<HTMLElement>(null), verdict = useRef<HTMLDivElement>(null);
  const step = playing(play), exercises = play.steps.filter(isExercise).length, index = play.queue[play.at], repeated = play.queue.indexOf(index) < play.at;
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); view.current?.focus({ preventScroll: true }); }, [play.at, over]);
  useEffect(() => { if (outcome) verdict.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [outcome]);

  function result(right: boolean, solved = right) {
    if (outcome) return;
    setOutcome({ right, solved });
    setPlay(current => answered(current, right, solved));
  }
  function next() {
    const following = forward(play);
    setOutcome(null);
    if (playing(following)) { setPlay(following); places.set(stop.id, following); return; }
    places.delete(stop.id);
    if (!station) { setPlay(following); setOver(true); }
    onFinish(play.missed.length, exercises);
  }
  const again = () => { places.delete(stop.id); setPlay(startPlay(play.steps)); setOutcome(null); setOver(false); };
  if (over || !step) return <Finish course={course} stage={stage} stop={stop} missed={play.missed.length} exercises={exercises} onAgain={again} onOpen={onOpen} onOpenNote={onOpenNote} onExit={onExit} />;

  const previous = play.at > 0 ? play.steps[play.queue[play.at - 1]] : null;
  const foot: Foot = (main, { through = false, back: within } = {}) => { const goBack = outcome ? undefined : within ?? (previous && !isExercise(previous) ? () => setPlay(back(play)) : undefined);
    return <div className="sb-round-foot">
      {goBack && <Button variant="outline" size="icon" className="lesson-back" aria-label="Zurück" onClick={goBack}><ArrowLeft aria-hidden="true" /></Button>}
      {outcome || through ? <Button onClick={next}>Weiter</Button> : main}
    </div>; };
  const shared = { seed: `${stop.id}:${play.at}`, done: !!outcome, onResult: result, foot };
  return <section ref={view} tabIndex={-1} className="sb-station-view sb-lesson" aria-label={`Lektion ${stop.title}`}>
    {station ? station.head(progressOf(play), play.steps.length) : <div className="sb-round-head">
      <Button variant="ghost" size="icon" aria-label="Lektion verlassen" title="Lektion verlassen" onClick={onExit}><X aria-hidden="true" /></Button>
      <div className="lesson-bar" role="progressbar" aria-label="Fortschritt" aria-valuemin={0} aria-valuemax={play.steps.length} aria-valuenow={progressOf(play)}><i style={{ width: `${progressOf(play) / play.steps.length * 100}%` }} /></div>
      <span className="sb-round-count">{play.row > 1 ? <b className="lesson-row">{play.row} in Folge</b> : `${progressOf(play)}/${play.steps.length}`}</span>
    </div>}
    {repeated && <p className="lesson-repeat">Noch einmal</p>}
    <div key={play.at} className="lesson-step">
      <Screen step={step} {...shared} after={outcome && isExercise(step) ? <div ref={verdict} className="sb-explain lesson-verdict" role="status">
        <p data-correct={outcome.right}><span>{outcome.right ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}</span><strong>{outcome.right ? "Richtig" : outcome.solved ? "Geschafft" : "Noch nicht"}</strong>{!outcome.solved && <em>Kommt am Ende noch einmal</em>}</p>
        <p><Inline text={step.warum} /></p>
        {!outcome.right && <button type="button" className="sb-text-button" onClick={() => onOpenNote(stop.noteId)}>Im Eintrag nachlesen</button>}
      </div> : null} />
    </div>
  </section>;
}

type Shared = { seed: string; done: boolean; onResult: (right: boolean, solved?: boolean) => void; foot: Foot };
function Screen({ step, after, foot: plain, ...shared }: Shared & { step: CourseStep; after: ReactNode }) {
  // The explanation follows the exercise and stands above the button that leads on.
  const props = { ...shared, foot: ((main, options) => <>{after}{plain(main, options)}</>) as Foot };
  switch (step.art) {
    case "wissen": return <KnowStep step={step} {...props} />;
    case "ablauf": return <TraceStep step={step} {...props} />;
    case "frage": return <AskStep step={step} {...props} />;
    case "eingabe": return <TypeStep step={step} {...props} />;
    case "ordnen": return <OrderStep step={step} {...props} />;
    case "luecke": return <GapStep step={step} {...props} />;
    case "fehler": return <BugStep step={step} {...props} />;
    case "paare": return <PairStep step={step} {...props} />;
  }
}

function Finish({ course, stage, stop, missed, exercises, onAgain, onOpen, onOpenNote, onExit }: Omit<LessonProps, "onFinish" | "station"> & { missed: number; exercises: number; onAgain: () => void }) {
  const stars = starsFor(missed, exercises), closed = !!stage && stage.units.every(unit => unit.done || unit.id === stop.id), next = course.next?.id === stop.id ? null : course.next;
  return <section className="sb-station-view" aria-label="Lektion geschafft">
    <div className="sb-finish">
      <Stars count={stars} className="is-big" />
      <h1>{closed ? "Stufe geschafft" : stars === 3 ? "Ohne Fehler" : "Geschafft"}</h1>
      <p>{closed ? stage.title : stop.title}</p>
      <dl><div><dt>auf Anhieb richtig</dt><dd>{exercises - missed}/{exercises}</dd></div><div><dt>Lektionen fertig</dt><dd>{course.done}/{course.lessons}</dd></div></dl>
      <StageBars stages={course.stages} />
      {stars < 3 && <button type="button" className="sb-text-button" onClick={onAgain}>Noch einmal für drei Sterne</button>}
    </div>
    <div className="sb-round-foot"><Button variant={next ? "outline" : "default"} onClick={onExit}>{next ? "Fertig" : "Zum Kurs"}</Button>
      {next && <Button autoFocus onClick={() => next.kind === "read" ? onOpenNote(next.noteId) : onOpen(next)}><span className="lesson-next">Weiter: {next.title}</span></Button>}</div>
  </section>;
}

/** Leads from an entry into its lessons: the first one that is still open. */
export function LessonButton({ note }: { note: Note }) {
  const knowledge = useKnowledge(), lessons = noteLessons(note);
  if (!knowledge || !lessons.length) return null;
  const done = new Set(knowledge.workspace.lessonResults?.map(result => result.id)), next = lessons.find(lesson => !done.has(lesson.id));
  return <Button onClick={() => knowledge.openLesson((next ?? lessons[0]).id)}>{next ? "Lektion starten" : "Lektion wiederholen"} {lessons.length > 1 && <em>{lessons.filter(lesson => done.has(lesson.id)).length} von {lessons.length}</em>}</Button>;
}

/** A lesson where it stands in its entry: what it is about and the way in. */
export function LessonCard({ id, title, goal, minutes }: { id: string; title: string; goal: string; minutes: number }) {
  const knowledge = useKnowledge(), result = knowledge?.workspace.lessonResults?.find(item => item.id === id);
  return <section className="lesson-card" aria-label={`Lektion ${title}`}><div><small>Lektion</small><strong>{title}</strong><span>{goal}</span></div>
    {result && <Stars count={result.stars} />}
    {knowledge && <Button onClick={() => knowledge.openLesson(id)}>{result ? "Wiederholen" : "Starten"} <em>{minutes} Min.</em></Button>}</section>;
}
