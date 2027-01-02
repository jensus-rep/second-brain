"use client";

import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { areaExercises } from "@/lib/brain/area-practice";
import { progressOf, type Play } from "@/lib/brain/course-lesson";
import { choosePractice, type PracticeItem } from "@/lib/brain/exercises";
import { shortTitle } from "@/lib/brain/knowledge-map";
import type { Topic, Workspace } from "@/lib/brain/model";
import { LessonPlay, PlayHead } from "./course-lesson";
import { Results } from "./round-parts";

export type AnswerExercise = (key: string, right: boolean) => void;

/** Exercises from several entries one after the other. Every first answer is kept at once. */
export function Practice({ id, items: given, head, onAnswer, onOpenNote, onEnd }: { id: string; items: PracticeItem[]; head: (play: Play) => ReactNode; onAnswer: AnswerExercise; onOpenNote: (id: string) => void; onEnd: (play: Play) => void }) {
  // Answered ones leave the plan at once; here they stay until the end.
  const [items] = useState(given), of = (step: unknown) => items.find(item => item.step === step);
  return <LessonPlay id={id} label="Üben" steps={items.map(item => item.step)} head={head} noteOf={step => of(step)?.noteId ?? null} onOpenNote={onOpenNote}
    onAnswer={(step, right) => { const item = of(step); if (item) onAnswer(item.key, right); }} onEnd={onEnd} />;
}
/** The exercises as one station of a round. */
export function PracticeStation({ head, onDone, ...rest }: { id: string; items: PracticeItem[]; head: (done: number, total: number) => ReactNode; onAnswer: AnswerExercise; onOpenNote: (id: string) => void; onDone: () => void }) {
  return <Practice {...rest} head={play => head(progressOf(play), play.steps.length)} onEnd={onDone} />;
}

const ROUND = 10;
/** A mixed round on one Gebiet: what is due, what was learned and, once that is used up, what comes next. */
export function PracticeRound({ workspace, area, now, onAnswer, onOpenNote, onExit }: { workspace: Workspace; area: Topic; now: number; onAnswer: AnswerExercise; onOpenNote: (id: string) => void; onExit: () => void }) {
  const choose = () => choosePractice(workspace, areaExercises(workspace, area.id), { count: ROUND, now, fill: true });
  const [round, setRound] = useState(() => ({ number: 1, items: choose() })), [ended, setEnded] = useState<Play | null>(null), name = shortTitle(area.title);
  if (ended || !round.items.length) return <section className="sb-station-view" aria-label="Übungsrunde geschafft">
    <div className="sb-finish"><span className="sb-finish-mark"><Check aria-hidden="true" /></span><h1>{ended ? ended.missed.length ? "Geschafft" : "Ohne Fehler" : "Hier gibt es noch keine Übungen"}</h1><p>{name}</p>
      {ended && <Results results={[["auf Anhieb richtig", [ended.steps.length - ended.missed.length, ended.steps.length]]]} />}
      {!!ended?.missed.length && <p>Was nicht geklappt hat, kommt morgen wieder.</p>}</div>
    <div className="sb-round-foot"><Button variant={ended ? "outline" : "default"} onClick={onExit}>Fertig</Button>
      {ended && <Button autoFocus onClick={() => { setRound({ number: round.number + 1, items: choose() }); setEnded(null); }}>Noch eine Runde</Button>}</div>
  </section>;
  return <Practice key={round.number} id={`ueben-${area.id}-${round.items.map(item => item.key).join()}`} items={round.items} onAnswer={onAnswer} onOpenNote={onOpenNote} onEnd={setEnded} head={play => <PlayHead play={play} leave="Übung verlassen" onExit={onExit} />} />;
}
