"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ListChecks, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Note } from "@/lib/brain/model";
import { markPracticed } from "@/lib/brain/guided-reading";
import { entryExercises } from "@/lib/brain/tap-exercises";
import { Markdown } from "./markdown";
import { TapTask } from "./tap-task";
import { useKnowledge } from "./knowledge-context";

type Props = { note: Note; prompt?: string; solution?: string; objective?: string };

/** Practice is separate from scheduled ratings. Save only an explicit completion. */
export function EntryPractice({ note, prompt, solution, objective }: Props) {
  const { workspace: { cards, quizQuestions }, save, saving } = useKnowledge()!;
  const tasks = useMemo(() => entryExercises(quizQuestions, note, cards.filter(card => card.noteId === note.id)), [quizQuestions, note, cards]);
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const section = useRef<HTMLElement>(null);
  const current = Math.min(index, tasks.length - 1);
  const next = current + 1 < tasks.length;
  useLayoutEffect(() => {
    if (!index && !done && !round) return;
    section.current?.querySelector("h3")?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: "nearest" });
    if (done) section.current?.parentElement?.querySelector(".entry-continuation, .sb-pane-next")?.scrollIntoView({ block: "nearest" });
  }, [index, done, round]);
  async function finish() {
    const ok = await save(state => markPracticed(state, note), "");
    setFailed(!ok);
    if (ok) setDone(true);
  }
  return <section className="entry-practice" aria-label="Übung zum Eintrag" ref={section}>
    <h3 tabIndex={-1}>{done ? <><Check />Übung abgeschlossen</> : <><ListChecks />Kurz üben
      <small>{current + 1} von {tasks.length}</small></>}</h3>
    {done ? <div className="practice-actions">
      <Button variant="outline" onClick={() => { setDone(false); setIndex(0); setRound(round + 1); }}><RotateCcw />Noch einmal üben</Button>
    </div> : <TapTask task={tasks[current]} key={current} disabled={saving} after={() => <>
      <div className="practice-actions">
        {next && <Button disabled={saving} onClick={() => { setFailed(false); setIndex(current + 1); }}>Nächste Aufgabe<ArrowRight /></Button>}
        <Button variant={next ? "outline" : "default"} disabled={saving} onClick={finish}><Check />Abschließen</Button>
      </div>
      {failed && <p role="alert">Speichern fehlgeschlagen. Bitte versuche den Abschluss erneut.</p>}
    </>} />}
    {(prompt || objective) && <details className="practice-original">
      <summary>Ursprüngliche Aufgabe</summary>
      {objective && objective !== prompt && <p>{objective}</p>}
      {prompt && <Markdown content={prompt} />}
      {solution && <details><summary>Musterlösung</summary><Markdown content={solution} /></details>}
    </details>}
  </section>;
}
