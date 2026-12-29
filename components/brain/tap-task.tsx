"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, Eye, RotateCcw, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isCorrect } from "@/lib/brain/quiz";
import type { TapExercise } from "@/lib/brain/tap-exercises";
import { Markdown } from "./markdown";

type Props = {
  task: TapExercise;
  disabled: boolean;
  after: (correct: boolean | null) => ReactNode;
  before?: ReactNode;
};

export function TapTask({ task, disabled, after, before }: Props) {
  const [picked, setPicked] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const choice = task.kind === "choice" ? task.task : undefined;
  const multiple = choice && choice.correctOptionIds.length > 1;
  const correct = task.kind === "choice" ? isCorrect(task.task, picked)
    : task.kind === "gap" ? picked[0] === task.answer
    : task.kind === "order" ? task.pieces.every((part, i) => picked[i] === part) : null;
  const hint = choice?.options.find(o => picked.includes(o.id) && !choice.correctOptionIds.includes(o.id) && o.feedback)?.feedback;
  useLayoutEffect(() => {
    if (!checked) return;
    feedback.current?.focus({ preventScroll: true });
    feedback.current?.scrollIntoView({ block: "nearest" });
  }, [checked]);

  function select(value: string) {
    if (checked || disabled) return;
    if (multiple) setPicked(picked.includes(value) ? picked.filter(v => v !== value) : [...picked, value]);
    else if (task.kind === "order") {
      setPicked([...picked, value]);
      if (picked.length + 1 === task.pieces.length) setChecked(true);
    } else { setPicked([value]); setChecked(true); }
  }
  function retry() {
    setPicked([]); setChecked(false);
    root.current?.focus({ preventScroll: true });
    root.current?.scrollIntoView({ block: "nearest" });
  }

  return <div ref={root} tabIndex={-1} className="tap-task" data-kind={task.kind}>
    {choice && <><Markdown content={choice.prompt} />
      <p className="tap-hint">{multiple ? "Wähle alle passenden Antworten." : "Tippe auf die richtige Antwort."}</p></>}
    {task.kind === "gap" && <>
      <p className="tap-hint">Welcher Begriff fehlt im Originalsatz?</p>
      <p className="tap-sentence">{task.sentence.split("____")[0]}<mark>{checked ? task.answer : "…"}</mark>{task.sentence.split("____")[1]}</p>
    </>}
    {task.kind === "order" && <>
      <p className="tap-hint">Tippe die Satzteile in der Reihenfolge aus dem Eintrag an.</p>
      <div className="tap-order">
        <p aria-live="polite">{picked.join(" ") || "Dein Satz beginnt hier …"}</p>
        {!checked && <Button variant="ghost" size="icon" aria-label="Letzten Satzteil zurücknehmen" disabled={disabled || !picked.length} onClick={() => setPicked(picked.slice(0, -1))}><Undo2 /></Button>}
      </div>
    </>}
    {task.kind === "recall" ? <>
      <Markdown content={task.prompt} />
      {!checked && <Button disabled={disabled} onClick={() => setChecked(true)}><Eye />Antwort aufdecken</Button>}
    </> : <div className="tap-options" role="group" aria-label={task.kind === "order" ? "Satzteile" : "Antworten"}>
      {(task.kind === "choice" ? task.task.options : task.options.map(text => ({ id: text, text }))).map(({ id, text }, index) => {
        const selected = picked.includes(id);
        const right = checked && (task.kind === "gap" ? task.answer === id : choice?.correctOptionIds.includes(id));
        const wrong = checked && selected && !right && task.kind !== "order";
        return <button type="button" key={id} disabled={disabled || checked || (task.kind === "order" && selected)}
          aria-pressed={selected} data-state={right ? "right" : wrong ? "wrong" : undefined} onClick={() => select(id)}>
          <span aria-hidden="true">{right ? <Check /> : wrong ? <X /> : task.kind === "order" ? (selected ? picked.indexOf(id) + 1 : "+") :
            multiple && selected ? <Check /> : String.fromCharCode(65 + index)}</span>{text}
        </button>;
      })}
    </div>}
    {!checked && multiple && <Button disabled={disabled || !picked.length} onClick={() => setChecked(true)}>Antwort prüfen</Button>}
    {!checked && before}
    {checked && <>
      <div ref={feedback} tabIndex={-1} className="tap-feedback" data-correct={correct} role="status">
        <strong>{correct === null ? "Zum Vergleich" : correct ? "Richtig!" : "Noch nicht ganz"}</strong>
        {task.kind === "choice" && <>
          {!correct && <p>Richtig: {task.task.options.filter(o => task.task.correctOptionIds.includes(o.id)).map(o => o.text).join(" · ")}</p>}
          {hint && <p>{hint}</p>}
          <Markdown content={task.task.explanation} />
        </>}
        {task.kind === "gap" && <p>Im Eintrag steht „{task.answer}“.</p>}
        {task.kind === "order" && !correct && <p>Im Eintrag steht: {task.pieces.join(" ")}</p>}
        {task.kind === "recall" && <Markdown content={task.reference} />}
      </div>
      {after(correct)}
      {correct === false && <Button variant="ghost" disabled={disabled} onClick={retry}><RotateCcw />Noch einmal versuchen</Button>}
    </>}
  </div>;
}
