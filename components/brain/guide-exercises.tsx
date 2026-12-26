"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { guideAid, type SectionExercise } from "@/lib/brain/guide-exercises";
import type { Note } from "@/lib/brain/model";
import { isCorrect } from "@/lib/brain/quiz";
import { useKnowledge } from "./knowledge-context";
import { Markdown } from "./markdown";

function Feedback({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return <div ref={ref} className="guide-feedback" tabIndex={-1}>{children}</div>;
}

function shuffled(size: number) {
  const order = Array.from({ length: size }, (_, i) => i);
  for (let i = size - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function QuickCheck({ exercise, advance, next }: {
  exercise: SectionExercise; advance: (action: "next" | "help", reason?: string) => void; next: string;
}) {
  const { saving } = useKnowledge()!;
  const [picked, setPicked] = useState<string[]>([]);
  const [links, setLinks] = useState<Record<number, number>>({});
  const [order] = useState(() => exercise.kind === "pairs" ? shuffled(exercise.pairs.length) : []);
  const [solved, setSolved] = useState(false);
  const choice = exercise.kind === "choice" ? exercise.task : null;
  const multiple = choice && choice.correctOptionIds.length > 1;
  const complete = choice ? picked.length > 0 : order.every(i => links[i] !== undefined);
  function check() {
    const correct = choice ? isCorrect(choice, picked) : order.every(i => links[i] === i);
    if (correct) setSolved(true);
    else {
      const feedback = choice?.options.find(option => picked.includes(option.id) && !choice.correctOptionIds.includes(option.id) && option.feedback)?.feedback;
      const count = order.filter(i => links[i] === i).length;
      advance("help", choice ? feedback || "Deine Auswahl war noch nicht ganz richtig." : `${count} von ${order.length} Zuordnungen stimmen.`);
    }
  }
  return <>
    {choice && <>
      <Markdown content={choice.prompt} />
      <p className="guide-hint">{multiple ? "Wähle alle passenden Antworten." : "Eine Antwort ist richtig."}</p>
      <div className="guide-options">{choice.options.map(option => <label key={option.id}>
        <input type={multiple ? "checkbox" : "radio"} name="guide-choice" disabled={saving || solved}
          checked={picked.includes(option.id)} onChange={event => setPicked(!multiple ? [option.id] :
            event.target.checked ? [...picked, option.id] : picked.filter(id => id !== option.id))} />
        <span>{option.text}</span>
      </label>)}</div>
    </>}
    {exercise.kind === "pairs" && <>
      <p>Ordne jeder Frage die passende Antwort zu. Verwende jede Antwort einmal.</p>
      <div className="guide-pairs">{exercise.pairs.map((pair, index) => <fieldset key={index}>
        <legend>{pair.question}</legend>
        <div className="guide-options">{order.map(i => <label key={i}>
          <input type="radio" name={`pair-${index}`} disabled={saving || solved} checked={links[index] === i}
            onChange={() => setLinks(current => {
              const next = { ...current };
              for (const other of order) if (next[other] === i) delete next[other];
              return { ...next, [index]: i };
            })} />
          <span>{exercise.pairs[i].answer}</span>
        </label>)}</div>
      </fieldset>)}</div>
    </>}
    {solved && <Feedback><h3>Richtig!</h3>{choice && <Markdown content={choice.explanation} />}</Feedback>}
    <div className="guide-actions">
      {solved ? <Button disabled={saving} onClick={() => advance("next")}>{next}<ArrowRight size={17} /></Button>
        : <Button disabled={saving || !complete} onClick={check}>Antwort prüfen</Button>}
      <Button variant="outline" disabled={saving} onClick={() => advance("help")}>Noch unsicher</Button>
    </div>
  </>;
}

export function CheckExplanation({ exercise }: { exercise: SectionExercise }) {
  return <div className="guide-feedback">
    {exercise.kind === "choice" ? <>
      <strong>So stimmt es</strong>
      {exercise.task.options.filter(option => exercise.task.correctOptionIds.includes(option.id)).map(option => <p key={option.id}>{option.text}</p>)}
      <Markdown content={exercise.task.explanation} />
    </> : exercise.pairs.map(pair => <p key={pair.question}>{pair.question} <strong>{pair.answer}</strong></p>)}
  </div>;
}

/** Revisit exactly the passage in question. Only the learner decides when it is secure. */
export function SecondTry({ note, section, applying, review = false, children }: {
  note: Note; section: string; applying: boolean; review?: boolean; children: ReactNode;
}) {
  const [started, setStarted] = useState(review);
  const [draft, setDraft] = useState("");
  const [checked, setChecked] = useState(false);
  const aid = guideAid(note, section, applying);
  const prompt = aid.gap ? "Welches Wort fehlt im Satz aus dem Eintrag?" : `Erkläre „${aid.topic}“ an einem anderen Beispiel. Was würde sich ändern, wenn eine Voraussetzung wegfällt?`;
  const retry = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (started && !review) {
      retry.current?.focus({ preventScroll: true });
      retry.current?.scrollIntoView({ block: "nearest" });
    }
  }, [started, review]);
  const hint = <div className="guide-aid">
    {aid.summary && <><strong>Kurz erklärt</strong><p>{aid.summary}</p></>}
    <strong>{aid.sample ? "Praxisbeispiel" : "Gedankenexperiment"}</strong>
    <p>{aid.sample || `Jemand in deinem Team kennt „${aid.topic}“ noch nicht. Wie würdest du es anhand einer alltäglichen Situation zeigen?`}</p>
  </div>;
  if (!started) return <>{hint}<div className="guide-actions"><Button onClick={() => setStarted(true)}>Andere Aufgabe ausprobieren<ArrowRight size={17} /></Button></div>{children}</>;
  return <div className="guide-retry" ref={retry} tabIndex={-1}>
    <p>{prompt}</p>
    {aid.gap && <p className="guide-gap">{aid.gap}</p>}
    {!checked ? <>
      {aid.gap ? <Input aria-label="Fehlendes Wort" value={draft} maxLength={150} autoComplete="off" onChange={event => setDraft(event.target.value)} />
        : <Textarea aria-label="Dein Beispiel" value={draft} maxLength={1500} onChange={event => setDraft(event.target.value)} />}
      <div className="guide-actions"><Button onClick={() => setChecked(true)}>{draft.trim() ? "Vergleichen" : "Mündlich beantwortet"}</Button></div>
    </> : <>
      {draft.trim() && <p className="guide-answer">{draft}</p>}
      <Feedback>
        {aid.gap && <p>{draft.trim().toLocaleLowerCase("de") === aid.answer.toLocaleLowerCase("de") && <Check size={18} aria-label="Richtig" />} Im Eintrag steht „<strong>{aid.answer}</strong>“.</p>}
        {hint}
      </Feedback>
      {children}
    </>}
  </div>;
}
