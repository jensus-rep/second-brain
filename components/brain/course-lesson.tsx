"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { answered, back, forward, isExercise, playing, progressOf, resultsOf, startPlay, starsFor, type CourseStep, type Exercise, type ExerciseResult, type Play } from "@/lib/brain/course-lesson";
import { noteLessons, type AreaCourse, type AreaStage, type CourseStop } from "@/lib/brain/area-course";
import type { Note } from "@/lib/brain/model";
import { AskStep, BugStep, GapStep, Inline, KnowStep, OrderStep, PairStep, SeveralStep, SortStep, Stars, TraceStep, TypeStep, type Foot } from "./lesson-steps";
import { useKnowledge } from "./knowledge-context";
import { StageBars } from "./language-course";

// Where a lesson was left. It only saves going through it again; what was finished is stored.
const places = new Map<string, Play>();

type Outcome = { right: boolean; solved: boolean };
type PlayProps = {
  /** Its place is kept under this name until it is through. */
  id: string; label: string; steps: CourseStep[]; head: (play: Play) => ReactNode;
  /** The entry that explains an exercise. */
  noteOf: (step: CourseStep) => string | null; onOpenNote: (id: string) => void;
  /** The first answer to an exercise; later tries only help to remember. */
  onAnswer?: (step: Exercise, right: boolean) => void; onEnd: (play: Play) => void;
};

/** Screens one after the other. An exercise that went wrong comes back at the end until it is solved. */
export function LessonPlay({ id, label, steps, head, noteOf, onOpenNote, onAnswer, onEnd }: PlayProps) {
  const [play, setPlay] = useState<Play>(() => places.get(id) ?? startPlay(steps)), [outcome, setOutcome] = useState<Outcome | null>(null);
  const view = useRef<HTMLElement>(null), verdict = useRef<HTMLDivElement>(null);
  const step = playing(play), index = play.queue[play.at], repeated = play.queue.indexOf(index) < play.at;
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); view.current?.focus({ preventScroll: true }); }, [play.at]);
  useEffect(() => { if (outcome) verdict.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [outcome]);

  function result(right: boolean, solved = right) {
    if (outcome || !step) return;
    setOutcome({ right, solved });
    setPlay(current => answered(current, right, solved));
    if (!repeated && isExercise(step)) onAnswer?.(step, right);
  }
  function next() {
    const following = forward(play);
    if (playing(following)) { setOutcome(null); setPlay(following); places.set(id, following); return; }
    places.delete(id);
    onEnd(play);
  }
  if (!step) return null;
  const previous = play.at > 0 ? play.steps[play.queue[play.at - 1]] : null, noteId = noteOf(step);
  const foot: Foot = (main, { through = false, back: within } = {}) => { const goBack = outcome ? undefined : within ?? (previous && !isExercise(previous) ? () => setPlay(back(play)) : undefined);
    return <div className="sb-round-foot">
      {goBack && <Button variant="outline" size="icon" className="lesson-back" aria-label="Zurück" onClick={goBack}><ArrowLeft aria-hidden="true" /></Button>}
      {outcome || through ? <Button onClick={next}>Weiter</Button> : main}
    </div>; };
  const shared = { seed: `${id}:${play.at}`, done: !!outcome, onResult: result, foot };
  return <section ref={view} tabIndex={-1} className="sb-station-view sb-lesson" aria-label={label}>
    {head(play)}
    {repeated && <p className="lesson-repeat">Noch einmal</p>}
    <div key={play.at} className="lesson-step">
      <Screen step={step} {...shared} after={outcome && isExercise(step) ? <div ref={verdict} className="sb-explain lesson-verdict" role="status">
        <p data-correct={outcome.right}><span>{outcome.right ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}</span><strong>{outcome.right ? "Richtig" : outcome.solved ? "Geschafft" : "Noch nicht"}</strong>{!outcome.solved && <em>Kommt am Ende noch einmal</em>}</p>
        <p><Inline text={step.warum} /></p>
        {!outcome.right && noteId && <button type="button" className="sb-text-button" onClick={() => onOpenNote(noteId)}>Im Eintrag nachlesen</button>}
      </div> : null} />
    </div>
  </section>;
}

/** The way out, how far it is and how many went well in a row. */
export function PlayHead({ play, leave, onExit }: { play: Play; leave: string; onExit: () => void }) {
  const done = progressOf(play), total = play.steps.length;
  return <div className="sb-round-head">
    <Button variant="ghost" size="icon" aria-label={leave} title={leave} onClick={onExit}><X aria-hidden="true" /></Button>
    <div className="lesson-bar" role="progressbar" aria-label="Fortschritt" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}><i style={{ width: `${done / total * 100}%` }} /></div>
    <span className="sb-round-count">{play.row > 1 ? <b className="lesson-row">{play.row} in Folge</b> : `${done}/${total}`}</span>
  </div>;
}

export type LessonEnd = (missed: number, exercises: number, results: ExerciseResult[]) => void;
type LessonProps = {
  course: AreaCourse; stage: AreaStage | null; stop: CourseStop; onFinish: LessonEnd;
  onOpen: (stop: CourseStop) => void; onOpenNote: (id: string) => void; onExit: () => void;
  /** As part of a round the lesson stands under its head, and its end leads on without a page of its own. */
  station?: { head: (done: number, total: number) => ReactNode };
};

/** One lesson of a course from its first screen to its stars. */
export function CourseLessonView({ course, stage, stop, onFinish, onOpen, onOpenNote, onExit, station }: LessonProps) {
  // The exercises of a mixed round change once it is finished, so the round keeps those it started with.
  const [steps] = useState(stop.steps), [ended, setEnded] = useState<Play | null>(null), exercises = steps.filter(isExercise).length;
  if (ended) return <Finish course={course} stage={stage} stop={stop} missed={ended.missed.length} exercises={exercises} onAgain={() => setEnded(null)} onOpen={onOpen} onOpenNote={onOpenNote} onExit={onExit} />;
  return <LessonPlay id={stop.id} label={`${stop.practice ? "Übung" : "Lektion"} ${stop.title}`} steps={steps} noteOf={() => stop.noteId} onOpenNote={onOpenNote}
    head={play => station ? station.head(progressOf(play), play.steps.length) : <PlayHead play={play} leave="Lektion verlassen" onExit={onExit} />}
    onEnd={play => { if (!station) setEnded(play); onFinish(play.missed.length, exercises, resultsOf(play)); }} />;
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
    case "mehrfach": return <SeveralStep step={step} {...props} />;
    case "sortieren": return <SortStep step={step} {...props} />;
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
  const knowledge = useKnowledge(), lessons = noteLessons(note).filter(lesson => !lesson.uebung);
  if (!knowledge || !lessons.length) return null;
  const done = new Set(knowledge.workspace.lessonResults?.map(result => result.id)), next = lessons.find(lesson => !done.has(lesson.id));
  return <Button onClick={() => knowledge.openLesson((next ?? lessons[0]).id)}>{next ? "Lektion starten" : "Lektion wiederholen"} {lessons.length > 1 && <em>{lessons.filter(lesson => done.has(lesson.id)).length} von {lessons.length}</em>}</Button>;
}

/** A lesson where it stands in its entry: what it is about and the way in. */
export function LessonCard({ id, title, goal, minutes, practice }: { id: string; title: string; goal: string; minutes: number; practice?: boolean }) {
  const knowledge = useKnowledge(), result = knowledge?.workspace.lessonResults?.find(item => item.id === id);
  return <section className="lesson-card" aria-label={`${practice ? "Übung" : "Lektion"} ${title}`}><div><small>{practice ? "Übung" : "Lektion"}</small><strong>{title}</strong><span>{goal}</span></div>
    {result && <Stars count={result.stars} />}
    {knowledge && <Button onClick={() => knowledge.openLesson(id)}>{result ? "Wiederholen" : "Starten"} <em>{minutes} Min.</em></Button>}</section>;
}
