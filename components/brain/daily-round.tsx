"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Flame } from "lucide-react";
import { Button } from "@/components/ui/button";
import { rootTopicId } from "@/lib/brain/areas";
import { openExercises } from "@/lib/brain/daily-package";
import { dailyRound, dailyRoundResult, roundFocus } from "@/lib/brain/daily-round";
import { plural } from "@/lib/brain/format";
import { splitNoteTitle } from "@/lib/brain/glossary";
import { shortTitle } from "@/lib/brain/knowledge-map";
import type { LearningAction } from "@/lib/brain/learning-resume";
import { DAILY_PACKAGE_DECK, type Workspace } from "@/lib/brain/model";
import { learningStreak } from "@/lib/brain/progress";
import { roundQuestions, type RoundStepId } from "@/lib/brain/rounds";
import type { SaveWorkspace } from "@/lib/brain/use-brain";
import { AlphabetRound } from "./alphabet";
import { Flashcards } from "./flashcards";
import { FocusStations, PathLesson } from "./focus-round";
import { EverydayPractice } from "./everyday";
import { PracticeStation } from "./practice";
import { Notice, Reading, Results, RoundHead } from "./round-parts";
import { RoundQuestions } from "./round-questions";
import { Week } from "./series";
import { TaskView, useThinkingPlay } from "./thinking";
import type { DailyRoundState, FocusState, LessonState } from "./use-rounds";

function Finished({ workspace, now, save, onExit }: { workspace: Workspace; now: number; save: SaveWorkspace; onExit: () => void }) {
  const streak = learningStreak(workspace, now), { cards, questions, exercises, thinking } = dailyRoundResult(workspace, now);
  return <section className="sb-station-view" aria-label="Runde geschafft">
    <div className="sb-finish">
      <span className="sb-finish-mark"><Flame aria-hidden="true" /></span>
      <h1>Für heute geschafft</h1>
      <p>{plural(streak.current, "Tag", "Tage")} in Serie</p>
      <Week days={streak.week} />
      <Results results={[["Karten gewusst", cards], ["Fragen richtig", questions], ["Übungen auf Anhieb", exercises], ["Denkaufgaben gelöst", thinking]]} />
      {!workspace.dailyPackage?.short && <EverydayPractice compact workspace={workspace} save={save} now={now} />}
    </div>
    <div className="sb-round-foot"><Button autoFocus onClick={onExit}>Fertig</Button></div>
  </section>;
}

/** The package of the focus path, reading, a lesson or questions, exercises and thinking as one thread. Each station can be chosen, the open ones follow by themselves. */
export function DailyRound({ daily, focus, lessons, firstStep, revision, save, saving, now, onAction, onOpenNote, onExit }: {
  daily: DailyRoundState; focus: FocusState | null; lessons: LessonState; firstStep: RoundStepId | null; revision: number; save: SaveWorkspace; saving: boolean; now: number;
  onAction: (action: LearningAction) => void; onOpenNote: (id: string) => void; onExit: () => void;
}) {
  const { status } = daily;
  const thinking = useThinkingPlay(daily.workspace, save);
  const workspace = thinking.workspace, round = dailyRound(workspace, now, status, focus?.path), pack = roundFocus(status, focus?.path);
  const [station, setStation] = useState(firstStep);
  const step = round.steps.find(item => item.id === station);
  // Questions and tasks stay until their last feedback was read, everything else hands over at once.
  const over = !step || step.finished && (station === "cards" || station === "read" || station === "lesson");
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

  const leaveStation = useCallback(() => setStation(null), [setStation]);

  if (!shown) return <Finished workspace={workspace} now={now} save={save} onExit={onExit} />;
  const head = (done: number, position: number | undefined, total: number, tools?: ReactNode) =>
    <RoundHead steps={round.steps} current={shown} done={done} position={position} total={total} tools={tools} onStep={setStation} onExit={onExit} />;
  const resting = head(step?.done ?? 0, undefined, step?.total ?? 1);
  if (shown === "cards") return <Flashcards key={status.package?.id} workspace={workspace} revision={revision} save={save} saving={saving} collectionId={DAILY_PACKAGE_DECK} resumeRequest={1}
    station={{ head }} onOpenNote={onOpenNote} onExit={onExit} />;
  if (shown === "focus" && focus && pack) {
    const behind = pack.steps.filter(item => item.finished).length, share = (done: number, total: number) => total * (behind + done / total) / pack.steps.length;
    return <FocusStations key={pack.id} focus={focus} item={pack} workspace={workspace} revision={revision} save={save} saving={saving} chosen={null} onAction={onAction} onOpenNote={onOpenNote} onExit={onExit} onDone={leaveStation}
      head={() => (done, position, total, tools) => head(done < total ? share(done, total) : total * behind / pack.steps.length, position, total, tools)} />;
  }
  if (shown === "lesson" && status.package?.lessonId) return <PathLesson key={status.package.lessonId} workspace={workspace} id={status.package.lessonId} head={(done, total) => head(done, undefined, total)} onFinish={lessons.finish} onOpenNote={onOpenNote} />;
  if (shown === "practice" && status.package) return <PracticeStation key={status.package.id} id={`${status.package.id}-practice`} items={openExercises(workspace, status.package)} head={(done, total) => head(done, undefined, total)} onAnswer={daily.practise} onOpenNote={onOpenNote} onDone={leaveStation} />;
  if (shown === "read" && status.note && status.section) {
    const root = workspace.topics.find(topic => topic.id === rootTopicId(workspace.topics, status.note!.topicId));
    return <Reading key={status.note.id + status.section.key} noteId={status.note.id} title={splitNoteTitle(status.note.title).head} sections={status.sections} origin={root ? shortTitle(root.title) : ""} head={resting} onDone={daily.finishReading} onOpenNote={onOpenNote} />;
  }
  if (shown === "quiz") {
    const quiz = status.package && roundQuestions(workspace, status.package);
    if (status.openTest && !quiz?.run) return <Notice head={resting} title="Ein anderer Test ist noch offen" action="Zum offenen Test" onAction={() => onAction(status.openTest!)} />;
    if (quiz) return <RoundQuestions key={status.package!.id} run={quiz.run} questions={quiz.questions} head={(done, position) => head(done, position, quiz.questions.length)} onAnswer={daily.answer} onDone={() => setStation(null)} />;
  }
  if (shown === "alphabet") return <section className="sb-station-view">
    <AlphabetRound workspace={workspace} save={save} mode="daily" head={head} onClose={() => setStation(null)} />
  </section>;
  if (shown === "thinking") {
    if (playing) return <TaskView key={thinking.attempt} workspace={workspace} head={head} onAnswer={thinking.answer} onPause={thinking.pause}
      onFinished={answered => { thinking.finished(answered); if (answered.outcome.finished) setStation(null); }} />;
    if (begun) return <Notice head={resting} title="Die Denkrunde wartet" action="Weiter" onAction={() => play()} />;
  }
  return resting;
}
