"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { QuizQuestion, QuizRun } from "@/lib/brain/model";
import { isCorrect } from "@/lib/brain/quiz";
import { cn } from "@/lib/utils";

/** The questions of a round, one at a time. A single right answer needs one tap, several are confirmed. */
export function RoundQuestions({ run, questions, head, onAnswer, onDone }: {
  run: QuizRun | null; questions: QuizQuestion[]; head: (done: number, position: number) => ReactNode;
  onAnswer: (questionId: string, optionIds: string[]) => void; onDone: () => void;
}) {
  const answerTo = (question: QuizQuestion) => run?.answers.find(entry => entry.questionId === question.id);
  const [index, setIndex] = useState(() => Math.max(0, questions.findIndex(question => !answerTo(question))));
  const [picked, setPicked] = useState<string[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const question = questions[index], answer = answerTo(question), answered = !!answer;
  const several = question.correctOptionIds.length > 1, selected = answer?.selectedOptionIds ?? picked;

  function submit(optionIds: string[]) { if (!answered && optionIds.length) onAnswer(question.id, optionIds); }
  function pick(optionId: string) {
    if (answered) return;
    if (several) setPicked(ids => ids.includes(optionId) ? ids.filter(id => id !== optionId) : [...ids, optionId]);
    else submit([optionId]);
  }
  function next() {
    const open = questions.findIndex(item => !answerTo(item));
    if (open < 0) { onDone(); return; }
    setIndex(open); setPicked([]);
  }

  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); heading.current?.focus({ preventScroll: true }); }, [index]);
  useEffect(() => { if (answered) nextButton.current?.focus({ preventScroll: true }); }, [answered, index]);
  // Digits choose, Enter confirms or moves on.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest("input, textarea, select, [role='dialog'], [role='menu']")) return;
      const option = /^[1-9]$/.test(event.key) ? question.options[Number(event.key) - 1] : undefined;
      if (option) { event.preventDefault(); pick(option.id); }
      else if (event.key === "Enter" && !target?.closest("button, a")) { event.preventDefault(); if (answered) next(); else submit(picked); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return <section className="sb-station-view" aria-label="Fragen">
    {head(questions.filter(answerTo).length, index + 1)}
    <div key={question.id} className="sb-step">
      <h1 ref={heading} tabIndex={-1} className="sb-prompt">{question.prompt}</h1>
      {several && <p className="sb-hint">Mehrere Antworten sind richtig</p>}
      <div className="sb-options" role="group" aria-label="Antwortmöglichkeiten">{question.options.map(option => {
        const chosen = selected.includes(option.id), right = question.correctOptionIds.includes(option.id);
        const mark = !answered ? chosen && <Check aria-hidden="true" /> : right ? <Check role="img" aria-label="richtig" /> : chosen && <X role="img" aria-label="falsch" />;
        return <button key={option.id} type="button" className={cn("sb-option", several && "is-several", answered && (right ? "is-right" : chosen && "is-wrong"))} aria-pressed={chosen} disabled={answered} onClick={() => pick(option.id)}>
          <i>{mark}</i><span>{option.text}{answered && (chosen || right) && option.feedback && <small>{option.feedback}</small>}</span>
        </button>;
      })}</div>
      {answer && <div className="sb-explain" role="status"><strong className="sr-only">{isCorrect(question, answer.selectedOptionIds) ? "Richtig. " : "Nicht ganz richtig. "}</strong><p>{question.explanation}</p></div>}
    </div>
    {(answered || several) && <div className="sb-round-foot">{answered
      ? <Button ref={nextButton} onClick={next}>Weiter</Button>
      : <Button disabled={!picked.length} onClick={() => submit(picked)}>Prüfen</Button>}</div>}
  </section>;
}
