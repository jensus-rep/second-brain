"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { areaCourses, findStop } from "@/lib/brain/area-course";
import { exerciseRecords } from "@/lib/brain/exercises";
import { packageAfter, type FocusPackage } from "@/lib/brain/focus-path";
import { shortTitle } from "@/lib/brain/knowledge-map";
import type { LearningAction } from "@/lib/brain/learning-resume";
import { FOCUS_DECK, type Workspace } from "@/lib/brain/model";
import { openRoundCards, openTestBeside, roundQuestions, type RoundStepId } from "@/lib/brain/rounds";
import type { SaveWorkspace } from "@/lib/brain/use-brain";
import { CourseLessonView } from "./course-lesson";
import { Flashcards } from "./flashcards";
import { partOf } from "./focus";
import { PathState } from "./focus-track";
import { Markdown } from "./markdown";
import { PracticeStation } from "./practice";
import { Notice, Reading, RoundHead } from "./round-parts";
import { RoundQuestions } from "./round-questions";
import type { FinishLesson, FocusState } from "./use-rounds";

type Head = (done: number, position: number | undefined, total: number, tools?: ReactNode) => ReactNode;
type PlayProps = {
  focus: FocusState; item: FocusPackage; workspace: Workspace; revision: number; save: SaveWorkspace; saving: boolean;
  onAction: (action: LearningAction) => void; onOpenNote: (id: string) => void; onExit: () => void;
};

/** The stations of one package, one after the other. What was done elsewhere is already behind them. */
export function FocusStations({ focus, item, workspace, revision, save, saving, chosen, head, onAction, onOpenNote, onExit, onDone }: PlayProps & { chosen: RoundStepId | null; head: (step: RoundStepId) => Head; onDone: () => void }) {
  // Questions and single exercises stay until their last feedback was read, everything else hands over at once.
  const [quiz, setQuiz] = useState(false), [tapping, setTapping] = useState(false);
  const wanted = item.steps.find(step => step.id === chosen && !step.finished)?.id ?? item.next, shown = quiz ? "quiz" : tapping ? "practice" : wanted;
  if (shown === "quiz" && !quiz) setQuiz(true);
  if (shown === "practice" && item.exercises.length > 0 && !tapping) setTapping(true);
  const { begin, startCards } = focus, { id, finished } = item, needsCards = shown === "cards" && openRoundCards(workspace, id) === 0;
  useEffect(() => { if (!finished) queueMicrotask(() => begin(id)); }, [begin, id, finished]);
  useEffect(() => { if (needsCards) queueMicrotask(() => startCards(id)); }, [needsCards, startCards, id]);
  const lesson = (shown === "practice" ? item.sets : item.lessons).find(stop => !stop.done), place = `${shown}:${lesson?.id ?? ""}`;
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [place]);
  const over = !shown;
  useEffect(() => { if (over) queueMicrotask(onDone); }, [over, onDone]);

  const step = item.steps.find(entry => entry.id === shown);
  if (!shown || !step) return null;
  const at = head(shown), resting = at(step.done, undefined, step.total);
  if (shown === "read") return <Reading key={id} noteId={item.note.id} title={item.title} sections={item.sections} origin={partOf(item) || shortTitle(focus.path.title)} head={resting} onDone={() => focus.finishReading(item)} onOpenNote={onOpenNote} />;
  if (shown === "practice" && item.exercises.length) { const known = exerciseRecords(workspace); return <PracticeStation key={`${id}-practice`} id={`${id}-practice`} items={item.exercises.filter(entry => !known.has(entry.key))} head={(done, total) => at(done, undefined, total)} onAnswer={focus.practise} onOpenNote={onOpenNote} onDone={() => setTapping(false)} />; }
  if ((shown === "lesson" || shown === "practice") && lesson) return <PathLesson key={lesson.id} workspace={workspace} id={lesson.id} head={(done, total) => at(step.done + done / total, undefined, step.total)} onFinish={focus.finishLesson} onOpenNote={onOpenNote} />;
  if (shown === "cards") return needsCards ? <section className="sb-station-view">{resting}</section> : <Flashcards key={id} workspace={workspace} revision={revision} save={save} saving={saving} collectionId={FOCUS_DECK} resumeRequest={1}
    station={{ head: (done, position, total, tools) => at(step.done + (step.total - step.done) * done / total, position, total, tools) }} onOpenNote={onOpenNote} onExit={onExit} />;
  const questions = roundQuestions(workspace, item), beside = openTestBeside(workspace, id);
  if (beside && !questions?.run) return <Notice head={resting} title="Ein anderer Test ist noch offen" action="Zum offenen Test" onAction={() => onAction(beside)} />;
  if (!questions) return <Notice head={resting} title="Die Fragen haben sich geändert" action="Weiter" onAction={() => setQuiz(false)} />;
  return <RoundQuestions key={id} run={questions.run} questions={questions.questions} head={(done, position) => at(done, position, questions.questions.length)} onAnswer={(question, options) => focus.answer(id, question, options)} onDone={() => setQuiz(false)} />;
}

/** A lesson inside a round: the round gives its head, and its end leads on at once. */
export function PathLesson({ workspace, id, head, onFinish, onOpenNote, onDone }: { workspace: Workspace; id: string; head: (done: number, total: number) => ReactNode; onFinish: FinishLesson; onOpenNote: (id: string) => void; onDone?: () => void }) {
  const found = findStop(areaCourses(workspace), id);
  return found && <CourseLessonView course={found.course} stage={found.stage} stop={found.stop} station={{ head }} onFinish={(missed, exercises, results) => { onFinish(id, missed, exercises, results); onDone?.(); }} onOpen={() => undefined} onOpenNote={onOpenNote} onExit={() => undefined} />;
}

/** All cards of a package once more, only to look at: the plan of their next days stays as it is. */
function LooseCards({ workspace, ids, head, onDone }: { workspace: Workspace; ids: string[]; head: Head; onDone: () => void }) {
  const [queue, setQueue] = useState(ids), [open, setOpen] = useState(false), button = useRef<HTMLButtonElement>(null);
  const card = workspace.cards.find(item => item.id === queue[0]), done = ids.length - new Set(queue).size;
  useEffect(() => { button.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: "instant" }); }, [queue, open]);
  function rate(known: boolean) {
    const rest = queue.slice(1);
    setOpen(false);
    if (known && !rest.length) onDone(); else setQueue(known ? rest : [...rest, queue[0]]);
  }
  if (!card) return <Notice head={head(done, undefined, ids.length)} title="Diese Karte gibt es nicht mehr" action="Weiter" onAction={() => rate(true)} />;
  return <section className="sb-station-view" aria-label="Karten durchgehen">
    {head(done, done + 1, ids.length)}
    <div key={queue.length + card.id} className="sb-step">
      <div className="focus-question"><Markdown content={card.question} /></div>
      {open && <div className="sb-explain sb-text"><Markdown content={card.answer} /></div>}
    </div>
    <div className="sb-round-foot">{open ? <><Button variant="outline" onClick={() => rate(false)}>Noch einmal</Button><Button ref={button} onClick={() => rate(true)}>Gewusst</Button></> : <Button ref={button} onClick={() => setOpen(true)}>Antwort zeigen</Button>}</div>
  </section>;
}

/** A finished package from start to end again. Lessons may gain stars, everything else stays as it was. */
function Replay({ focus, item, workspace, onOpenNote, onExit, onDone }: Pick<PlayProps, "focus" | "item" | "workspace" | "onOpenNote" | "onExit"> & { onDone: () => void }) {
  const stations = item.steps.filter(step => step.id !== "quiz").flatMap(step => step.id === "lesson" || step.id === "practice" && item.sets.length ? (step.id === "lesson" ? item.lessons : item.sets).map(lesson => ({ id: step.id, lesson: lesson.id })) : [{ id: step.id, lesson: "" }]);
  const [at, setAt] = useState(0), station = stations[at], next = () => { if (at + 1 < stations.length) setAt(at + 1); else onDone(); };
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [at]);
  const steps = item.steps.filter(step => step.id !== "quiz").map(step => { const mine = stations.flatMap((entry, index) => entry.id === step.id ? [index] : []), done = mine.filter(index => index < at).length; return { ...step, total: mine.length, done, finished: done === mine.length }; });
  if (!station) return <Notice head={null} title="Hier gibt es nur Fragen" action="Zurück" onAction={onDone} />;
  const own = steps.find(step => step.id === station.id)!;
  const head: Head = (done, position, total, tools) => <RoundHead steps={steps} current={station.id} done={done} position={position} total={total} tools={tools} onStep={step => setAt(stations.findIndex(entry => entry.id === step))} onExit={onExit} />;
  if (station.id === "read") return <Reading noteId={item.note.id} title={item.title} sections={item.sections} origin={partOf(item) || shortTitle(focus.path.title)} head={head(0, undefined, 1)} onDone={next} onOpenNote={onOpenNote} />;
  if (station.id === "practice" && !station.lesson) return <PracticeStation id={`${item.id}-again`} items={item.exercises} head={(done, total) => head(done, undefined, total)} onAnswer={focus.practise} onOpenNote={onOpenNote} onDone={next} />;
  if (station.id === "cards") return <LooseCards workspace={workspace} ids={item.cardIds} head={head} onDone={next} />;
  return <PathLesson key={station.lesson} workspace={workspace} id={station.lesson} head={(done, total) => head(own.done + done / total, undefined, own.total)} onFinish={focus.finishLesson} onOpenNote={onOpenNote} onDone={next} />;
}

/** One package on its own. At its end the next one is a single tap away. */
export function FocusRound(props: PlayProps) {
  const { focus, item, onExit } = props, { path } = focus;
  const [chosen, setChosen] = useState<RoundStepId | null>(null), [over, setOver] = useState(item.finished), [replay, setReplay] = useState(false);
  const following = packageAfter(path, item.id);
  if (replay) return <Replay {...props} onDone={() => { setReplay(false); setOver(true); }} />;
  const head = (current: RoundStepId): Head => function PackageHead(done, position, total, tools) { return <RoundHead steps={item.steps} current={current} done={done} position={position} total={total} tools={tools} onStep={setChosen} onExit={onExit} />; };
  if (!over) return <FocusStations {...props} chosen={chosen} onDone={() => setOver(true)} head={head} />;
  return <section className="sb-station-view" aria-label="Fokuspaket geschafft">
    <div className="sb-finish">
      <span className="sb-finish-mark"><Check aria-hidden="true" /></span>
      <h1>{following ? "Paket geschafft" : "Der ganze Pfad ist geschafft"}</h1>
      <p>{item.title}{partOf(item) && `, ${partOf(item)}`}</p>
      <PathState path={path} />
      <button type="button" className="sb-text-button focus-again" onClick={() => setReplay(true)}><RotateCcw size={16} aria-hidden="true" />Dieses Paket noch einmal</button>
    </div>
    <div className="sb-round-foot"><Button variant={following ? "outline" : "default"} onClick={onExit}>Fertig</Button>
      {following && <Button autoFocus onClick={() => focus.open(following.id)}><span className="lesson-next">Weiter: {following.title}{following.parts > 1 && ` (${following.part}/${following.parts})`}</span> <em>{following.minutes} Min.</em><ChevronRight aria-hidden="true" /></Button>}</div>
  </section>;
}
