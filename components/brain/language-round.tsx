"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatNumber, plural } from "@/lib/brain/format";
import type { CourseRound, CourseStage, LanguageCourse } from "@/lib/brain/language-course";
import { practiceNames } from "@/lib/brain/language-practice";
import type { LearningAction } from "@/lib/brain/learning-resume";
import { languageDeck, type LanguageRound as SavedRound } from "@/lib/brain/model";
import { roundQuestions, roundResult, type RoundStepId } from "@/lib/brain/rounds";
import { sentencesOf } from "@/lib/brain/spoken";
import type { SaveWorkspace } from "@/lib/brain/use-brain";
import { vocabularyOf, type Language } from "@/lib/brain/vocabulary";
import { CardBar } from "./entry-parts";
import { Flashcards } from "./flashcards";
import { StageBars } from "./language-course";
import { FreeSpeech, Lesson } from "./lesson";
import { Notice, Reading, Results, RoundHead } from "./round-parts";
import { RoundQuestions } from "./round-questions";
import { SpokenArea } from "./spoken";
import type { LanguageState } from "./use-rounds";

/** Something to try out with what was learned; it ends the step. */
function Task({ title, task, noteId, language, head, onDone, onOpenNote }: { title: string; task: string; noteId: string; language: Language; head: ReactNode; onDone: (done: boolean) => void; onOpenNote: (id: string) => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return <section className="sb-station-view" aria-label="Aufgabe">
    {head}
    <div className="sb-step">
      <p className="sb-origin">{title}</p>
      <h1 ref={heading} tabIndex={-1}>Aufgabe</h1>
      <FreeSpeech tasks={sentencesOf(task)} language={language} />
      <button type="button" className="sb-text-button" onClick={() => onOpenNote(noteId)}>Ganzer Eintrag</button>
    </div>
    <div className="sb-round-foot"><Button variant="outline" onClick={() => onDone(false)}>Später</Button><Button onClick={() => onDone(true)}>Geschafft</Button></div>
  </section>;
}

type Extra = { cardId: string; situation: string; tipp: string };
function Coach({ saved, languages, topicId }: { saved: SavedRound; languages: LanguageState; topicId: string }) {
  const [extra, setExtra] = useState<Extra | null>(null);
  const [pending, setPending] = useState(false), [open, setOpen] = useState(false);
  const [offline, setOffline] = useState(false);
  const cards = languages.workspace.cards.filter(card => (saved.cardIds.includes(card.id) || card.id === saved.drill?.cardId) && vocabularyOf(card)?.sprache === saved.language);
  const card = cards.find(item => item.id === extra?.cardId) ?? cards.at(-1);
  if (!card || !saved.completedAt) return null;
  const word = vocabularyOf(card)!;
  async function requestExercise() {
    if (!extra) {
      setPending(true);
      try {
        const response = await fetch("/api/language-coach?round=" + encodeURIComponent(saved.id), {
          method: "POST", headers: { "x-language-coach": "1" }, signal: AbortSignal.timeout(30000),
        });
        if (!response.ok) throw new Error();
        const reply: Extra = await response.json();
        if (!cards.some(item => item.id === reply.cardId) || !reply.situation || !reply.tipp) throw new Error();
        setExtra(reply);
      } catch {
        setOffline(true);
        setExtra({ cardId: card!.id, situation: word.bedeutung ?? card!.question, tipp: word.hinweis || "Sprich den Satz zuerst laut und schreibe ihn dann auf." });
      } finally { setPending(false); }
    }
    setOpen(true);
  }
  return <Dialog open={open} onOpenChange={setOpen}>
    <div className="language-coach">
      <Button variant="outline" disabled={pending} onClick={requestExercise}>{pending ? "Übung wird erstellt …" : extra ? "Noch einmal üben" : "Extraübung mit Claude"}</Button>
      {!extra && <small>Auf Wunsch erhält Anthropic einen Satz mit Übersetzung und den Übungsschwerpunkt.</small>}
    </div>
    <DialogContent className="lesson-window" showCloseButton={false}>
      <DialogTitle className="sr-only">Extraübung</DialogTitle><DialogDescription className="sr-only">Einen Satz im Gespräch anwenden</DialogDescription>
      {extra && <SpokenArea topicId={topicId}><Lesson id={"coach-" + saved.id} steps={[{
        kind: "answer", instruction: offline ? "KI nicht erreichbar · Übung aus deinen Karten" : "Neue Situation · Claude",
        prompt: extra.situation, solutions: [word.satz, ...word.auch ?? []], open: false, target: { mode: "recall", cardId: card.id },
      }]} head={() => <div className="coach-head"><DialogClose asChild><Button variant="ghost">Schließen</Button></DialogClose>
        <details><summary>Tipp</summary><p>{extra.tipp}</p></details></div>}
        onAttempt={(target, outcome) => languages.attempt(saved.id, target, outcome)} onDone={() => setOpen(false)} /></SpokenArea>}
    </DialogContent>
  </Dialog>;
}

/** What the round moved: the sentences if it had some, and the stage it belongs to. */
function Finished({ course: { status, round, latest, topicId }, stage, languages, saved, onContinue, onExit }: { course: LanguageCourse; stage: CourseStage | null; languages: LanguageState; saved: SavedRound; onContinue: () => void; onExit: () => void }) {
  const { cards, questions } = roundResult(languages.workspace, saved.id);
  return <section className="sb-station-view" aria-label="Runde geschafft">
    <div className="sb-finish">
      <span className="sb-finish-mark is-language"><Check aria-hidden="true" /></span>
      <h1>Runde geschafft</h1>
      {latest?.scene && <p>{latest.scene}</p>}
      {latest?.unit?.guided && saved.newCards > 0 ? <>
        <p>{latest.unit.status.cards - latest.unit.status.fresh} von {plural(latest.unit.status.cards, "Satz", "Sätzen")} in diesem Abschnitt geübt</p>
        <CardBar status={latest.unit.status} className="is-thick" />
      </> : saved.cardIds.length > 0 && <><p>{formatNumber(status.cards - status.fresh)} von {plural(status.cards, "Satz", "Sätzen")} gelernt</p><CardBar status={status} className="is-thick" /></>}
      {stage && <StageBars stages={[stage]} />}
      <Results results={[["Sätze gewusst", cards], ["Fragen richtig", questions]]} />
      {round?.drill ? <p>{round.drill.kind === "review" ? "Zum Auffrischen" : "Nächste Herausforderung"} · {practiceNames[round.drill.mode]}</p>
        : round?.scene && <p>Als Nächstes übst du „{round.scene}“.</p>}
      <Coach saved={saved} languages={languages} topicId={topicId} />
    </div>
    <div className="sb-round-foot">
      <Button variant="outline" onClick={onExit}>Fertig</Button>
      {round && <Button autoFocus onClick={onContinue}>Weiter lernen <em>{round.minutes} Min.</em></Button>}
    </div>
  </section>;
}

function OpenRound({ course, round, saved, languages, firstStep, revision, save, saving, onAction, onOpenNote, onContinue, onExit }: {
  course: LanguageCourse; round: CourseRound; saved: SavedRound; languages: LanguageState; firstStep: RoundStepId | null; revision: number; save: SaveWorkspace; saving: boolean;
  onAction: (action: LearningAction) => void; onOpenNote: (id: string) => void; onContinue: () => void; onExit: () => void;
}) {
  const { workspace } = languages;
  const [station, setStation] = useState(firstStep);
  const step = round.steps.find(item => item.id === station);
  // The questions stay until their last feedback was read, everything else hands over at once.
  const over = !step || step.finished && station !== "quiz";
  const shown = over ? round.next : station;
  if (shown !== station) setStation(shown);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [shown]);

  if (!shown) return <Finished course={course} stage={round.stage} languages={languages} saved={saved} onContinue={onContinue} onExit={onExit} />;
  const head = (done: number, position: number | undefined, total: number, tools?: ReactNode) =>
    <RoundHead steps={round.steps} current={shown} done={done} position={position} total={total} tools={tools} onStep={setStation} onExit={onExit} />;
  const resting = head(step?.done ?? 0, undefined, step?.total ?? 1), title = (round.unit?.taskOnly ? round.stage?.title : round.unit?.title) ?? course.title;
  if (shown === "read" && saved.noteId && round.lesson.length) return <SpokenArea topicId={course.topicId}><Lesson key={saved.id} id={saved.id} steps={round.lesson} title={title} onDone={() => languages.finishReading(saved.id)} onOpenNote={() => onOpenNote(saved.noteId!)}
    onAttempt={(target, outcome) => languages.attempt(saved.id, target, outcome)}
    head={(done, position, total) => <RoundHead steps={round.steps} current={shown} done={done} position={position} total={total} onStep={setStation} onExit={onExit} />} /></SpokenArea>;
  if (shown === "read" && saved.noteId) return <Reading noteId={saved.noteId} title={title} origin={course.title} sections={round.sections} head={resting} onDone={() => languages.finishReading(saved.id)} onOpenNote={onOpenNote} />;
  if (shown === "cards") return <Flashcards workspace={workspace} revision={revision} save={save} saving={saving} collectionId={languageDeck(course.language)} resumeRequest={1}
    station={{ head }} onOpenNote={onOpenNote} onExit={onExit} />;
  if (shown === "quiz") {
    const quiz = roundQuestions(workspace, saved), { openTest } = round;
    if (openTest && !quiz?.run) return <Notice head={resting} title="Ein anderer Test ist noch offen" action="Zum offenen Test" onAction={() => onAction(openTest)} />;
    if (quiz) return <RoundQuestions run={quiz.run} questions={quiz.questions} head={(done, position) => head(done, position, quiz.questions.length)} onAnswer={(questionId, optionIds) => languages.answer(saved.id, questionId, optionIds)} onDone={() => setStation(null)} />;
  }
  if (shown === "task" && saved.noteId) return <Task title={title} task={round.task} noteId={saved.noteId} language={course.language} head={resting} onDone={done => languages.finishTask(saved.id, done)} onOpenNote={onOpenNote} />;
  return resting;
}

/** One round of a language: a part of its text, its sentences, and at the end of a step its questions and its task. */
export function LanguageRound({ course, ...props }: Omit<Parameters<typeof OpenRound>[0], "round" | "saved">) {
  const { latest } = course;
  return latest?.saved ? <OpenRound key={latest.saved.id} course={course} round={latest} saved={latest.saved} {...props} /> : null;
}
