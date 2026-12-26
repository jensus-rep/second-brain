"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Check, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Flashcard, Note } from "@/lib/brain/model";
import { vocabularyOf } from "@/lib/brain/vocabulary";
import { Markdown } from "./markdown";
import { useKnowledge } from "./knowledge-context";
import { markPracticed } from "@/lib/brain/guided-reading";

type Props = {
  note: Note;
  cards: Flashcard[];
  prompt?: string;
  solution?: string;
  objective?: string;
};

/** A scratchpad for one reading session. No grading or scheduling of flashcards here. */
export function EntryPractice({ note, cards, prompt, solution, objective }: Props) {
  const { save, saving } = useKnowledge()!;
  const [stage, setStage] = useState<"ready" | "write" | "compare" | "done">("ready");
  const [index, setIndex] = useState(-1);
  const [answer, setAnswer] = useState("");
  const section = useRef<HTMLElement>(null);
  const card = cards[index];
  const question = card?.question ?? prompt;
  const reference = card ? vocabularyOf(card)?.satz ?? card.answer : solution;
  const count = Math.min(cards.length, 3);
  const nextCard = index + 1 < count;
  const title = card ? `Lernkarte ${index + 1} von ${count}` : "Deine Aufgabe";
  useLayoutEffect(() => {
    if (stage === "ready") return;
    const area = section.current;
    const target = area?.querySelector<HTMLElement>(stage === "write" ? "textarea" : "[data-result]");
    target?.focus({ preventScroll: true });
    (stage === "compare" ? target : area)?.scrollIntoView({ block: "nearest" });
    if (stage === "done") area?.parentElement?.querySelector(".entry-continuation, .sb-pane-next")?.scrollIntoView({ block: "nearest" });
  }, [stage, index]);

  function startCard() {
    setIndex(index + 1);
    setAnswer("");
    setStage("write");
  }
  return <section className="entry-practice" aria-label="Übung zum Eintrag" ref={section}>
    {stage === "done" ? <h3 tabIndex={-1} data-result><Check size={20} />Übung abgeschlossen</h3> : <>
      <h3><PencilLine size={19} />{title}</h3>
      {question ? <Markdown content={question} /> :
        <p>{objective || `Erkläre „${note.title}“ in eigenen Worten. An welchem Beispiel lässt sich der wichtigste Gedanke zeigen?`}</p>}
      {!card && prompt && objective && objective !== prompt && <p><strong>Im Lernpfad</strong> · {objective}</p>}
      {stage === "write" && <label>Deine Antwort
        <Textarea rows={3} value={answer} onChange={event => setAnswer(event.target.value)} placeholder="Schreib deine Gedanken auf …" />
        <small>Zum Ausprobieren. Deine Antwort wird nicht gespeichert.</small>
      </label>}
      {stage === "compare" && <>
        {answer.trim() && <div className="practice-answer"><strong>Deine Antwort</strong><p>{answer}</p></div>}
        <div className="practice-check" tabIndex={-1} data-result>
          {reference ? <><strong>Zum Vergleich</strong><Markdown content={reference} /></> :
            <><strong>Selbstcheck</strong>{note.summary && <p>{note.summary}</p>}
              <p>Hast du alle Teile der Aufgabe beantwortet? Welche Stelle im Eintrag stützt deine Antwort?</p></>}
        </div>
      </>}
    </>}
    <div className="practice-actions">
      {stage === "ready" && <Button onClick={() => setStage("write")}>Aufgabe starten<ArrowRight size={16} /></Button>}
      {stage === "write" && <>
        <Button disabled={!answer.trim()} onClick={() => setStage("compare")}>{reference ? "Antwort vergleichen" : "Zum Selbstcheck"}</Button>
        {!answer.trim() && <Button variant="outline" onClick={() => setStage("compare")}>Mündlich beantwortet</Button>}
      </>}
      {stage === "compare" && <>
        <Button disabled={saving} onClick={async () => { if (await save(state => markPracticed(state, note), "")) setStage("done"); }}><Check size={16} />Abschließen</Button>
        <Button variant="outline" onClick={() => setStage("write")}>Überarbeiten</Button>
      </>}
      {stage !== "write" && nextCard && <Button variant="outline" onClick={startCard}>{index < 0 ? "Mit Lernkarten vertiefen" : "Nächste Lernkarte"}</Button>}
      {stage === "done" && <Button variant="ghost" onClick={() => { setIndex(-1); setAnswer(""); setStage("write"); }}>Aufgabe wiederholen</Button>}
    </div>
  </section>;
}
