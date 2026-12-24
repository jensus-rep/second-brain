"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, Flame } from "lucide-react";
import { Button } from "@/components/ui/button";
import { rootTopicId } from "@/lib/brain/areas";
import { dailyQuestions, type NoteSection } from "@/lib/brain/daily-package";
import { dailyRound, dailyRoundResult, type RoundStep, type RoundStepId } from "@/lib/brain/daily-round";
import { plural } from "@/lib/brain/format";
import { splitNoteTitle } from "@/lib/brain/glossary";
import { shortTitle } from "@/lib/brain/knowledge-map";
import type { LearningAction } from "@/lib/brain/learning-resume";
import { DAILY_PACKAGE_DECK, type Note, type Workspace } from "@/lib/brain/model";
import { learningStreak } from "@/lib/brain/progress";
import type { SaveWorkspace } from "@/lib/brain/use-brain";
import { Flashcards } from "./flashcards";
import { Markdown } from "./markdown";
import { RoundQuestions } from "./round-questions";
import { Week } from "./series";
import { TaskView, useThinkingPlay } from "./thinking";
import type { DailyRoundState } from "./use-daily-round";

type HeadProps = { steps: RoundStep[]; current: RoundStepId; onStep: (step: RoundStepId) => void; onExit: () => void };

/** Way out, the stations as a bar with parts, and the place within the station. */
function RoundHead({ steps, current, done, position, total, tools, onStep, onExit }: HeadProps & { done: number; position?: number; total: number; tools?: ReactNode }) {
  return <div className="sb-round-head">
    <Button variant="ghost" size="icon" aria-label="Runde verlassen" title="Runde verlassen" onClick={onExit}><ArrowLeft aria-hidden="true" /></Button>
    <div className="sb-parts" role="group" aria-label="Stationen">{steps.map(step => {
      const here = step.id === current, share = here ? done / total : step.done / step.total;
      return <button key={step.id} type="button" aria-current={here ? "step" : undefined} disabled={step.finished && !here} aria-label={`${step.title}, ${here ? done : step.done} von ${step.total}`} onClick={() => { if (!here) onStep(step.id); }}>
        <i style={{ "--part": `${share * 100}%` } as CSSProperties} /><span>{step.title}</span>
      </button>;
    })}</div>
    {position !== undefined && total > 1 && <span className="sb-round-count">{position}/{total}</span>}
    {tools}
  </div>;
}

function Reading({ note, section, topic, head, onDone, onOpenNote }: { note: Note; section: NoteSection; topic: string; head: ReactNode; onDone: () => void; onOpenNote: (id: string) => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  // The first section carries the name of its entry instead of the generic „Einführung“.
  const { head: title } = splitNoteTitle(note.title), lead = section.title === "Einführung";
  return <section className="sb-station-view" aria-label="Lesen">
    {head}
    <article className="sb-step">
      <p className="sb-origin">{lead ? topic : title}</p>
      <h1 ref={heading} tabIndex={-1}>{lead ? title : section.title}</h1>
      <div className="sb-text"><Markdown content={section.content.replace(/^##\s+.*\n?/, "")} linkTerms skipTermNoteId={note.id} /></div>
      <button type="button" className="sb-text-button" onClick={() => onOpenNote(note.id)}>Ganzer Eintrag</button>
    </article>
    <div className="sb-round-foot"><Button onClick={onDone}>Weiter</Button></div>
  </section>;
}

function Finished({ workspace, now, onExit }: { workspace: Workspace; now: number; onExit: () => void }) {
  const streak = learningStreak(workspace, now), { cards, questions, thinking } = dailyRoundResult(workspace, now);
  const results = [["Karten gewusst", cards], ["Fragen richtig", questions], ["Denkaufgaben gelöst", thinking]] as const;
  return <section className="sb-station-view" aria-label="Runde geschafft">
    <div className="sb-finish">
      <span className="sb-finish-mark"><Flame aria-hidden="true" /></span>
      <h1>Für heute geschafft</h1>
      <p>{plural(streak.current, "Tag", "Tage")} in Serie</p>
      <Week days={streak.week} />
      <dl>{results.map(([label, result]) => result && <div key={label}><dt>{label}</dt><dd>{result[0]}/{result[1]}</dd></div>)}</dl>
    </div>
    <div className="sb-round-foot"><Button autoFocus onClick={onExit}>Fertig</Button></div>
  </section>;
}

/** A station that cannot go on by itself, with the one step that helps. */
function Notice({ head, title, action, onAction }: { head: ReactNode; title: string; action: string; onAction: () => void }) {
  return <section className="sb-station-view" aria-label={title}>{head}<div className="sb-finish"><h1>{title}</h1><Button className="sb-big" onClick={onAction}>{action}</Button></div></section>;
}

/** Cards, reading, questions and thinking as one thread. Each station can be chosen, the open ones follow by themselves. */
export function DailyRound({ daily, firstStep, revision, save, saving, now, onAction, onOpenNote, onExit }: {
  daily: DailyRoundState; firstStep: RoundStepId | null; revision: number; save: SaveWorkspace; saving: boolean; now: number;
  onAction: (action: LearningAction) => void; onOpenNote: (id: string) => void; onExit: () => void;
}) {
  const { status } = daily;
  const thinking = useThinkingPlay(daily.workspace, save);
  const workspace = thinking.workspace, round = dailyRound(workspace, now, status);
  const [station, setStation] = useState(firstStep);
  const step = round.steps.find(item => item.id === station);
  // Questions and tasks stay until their last feedback was read, everything else hands over at once.
  const over = !step || step.finished && (station === "cards" || station === "read");
  const shown = over ? round.next : station;
  if (shown !== station) setStation(shown);

  const { active: playing, start: play } = thinking;
  const [begun, setBegun] = useState(false);
  useEffect(() => {
    if (shown !== "thinking" || playing || begun) return;
    let current = true;
    queueMicrotask(() => { if (current) { setBegun(true); play(); } });
    return () => { current = false; };
  }, [shown, playing, begun, play]);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [shown]);

  if (!shown) return <Finished workspace={workspace} now={now} onExit={onExit} />;
  const head = (done: number, position: number | undefined, total: number, tools?: ReactNode) =>
    <RoundHead steps={round.steps} current={shown} done={done} position={position} total={total} tools={tools} onStep={setStation} onExit={onExit} />;
  const resting = head(step?.done ?? 0, undefined, step?.total ?? 1);
  if (shown === "cards") return <Flashcards key={status.package?.id} workspace={workspace} revision={revision} save={save} saving={saving} collectionId={DAILY_PACKAGE_DECK} resumeRequest={1}
    station={{ head, onDone: daily.finishCards }} onOpenNote={onOpenNote} onExit={onExit} />;
  if (shown === "read" && status.note && status.section) {
    const root = workspace.topics.find(topic => topic.id === rootTopicId(workspace.topics, status.note!.topicId));
    return <Reading key={status.note.id + status.section.key} note={status.note} section={status.section} topic={root ? shortTitle(root.title) : ""} head={resting} onDone={daily.finishReading} onOpenNote={onOpenNote} />;
  }
  if (shown === "quiz") {
    const quiz = status.package && dailyQuestions(workspace, status.package);
    if (status.openTest && !quiz?.run) return <Notice head={resting} title="Ein anderer Test ist noch offen" action="Zum offenen Test" onAction={() => onAction(status.openTest!)} />;
    if (quiz) return <RoundQuestions key={status.package!.id} run={quiz.run} questions={quiz.questions} head={(done, position) => head(done, position, quiz.questions.length)} onAnswer={daily.answer} onDone={() => setStation(null)} />;
  }
  if (shown === "thinking") {
    if (playing) return <TaskView key={thinking.attempt} workspace={workspace} head={head} onAnswer={thinking.answer} onPause={thinking.pause}
      onFinished={answered => { thinking.finished(answered); if (answered.outcome.finished) setStation(null); }} />;
    if (begun) return <Notice head={resting} title="Die Denkrunde wartet" action="Weiter" onAction={() => play()} />;
  }
  return resting;
}
