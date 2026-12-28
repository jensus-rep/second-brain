"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Lightbulb, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { everydayRound, everydaySuggestion, finishEveryday, titles, type EverydayRound } from "@/lib/brain/everyday";
import { tutorDate } from "@/lib/brain/learning-tutor";
import { EVERYDAY_SKILLS, type EverydaySkill, type Workspace } from "@/lib/brain/model";
import type { SaveWorkspace } from "@/lib/brain/use-brain";
import { AlphabetRound } from "./alphabet";

type Props = { workspace: Workspace; save: SaveWorkspace; now: number };
type Screen = "choose" | "speed" | EverydayRound;

function Practice({ round, save, change, close }: { round: EverydayRound; save: SaveWorkspace; change: (screen: Screen) => void; close: () => void }) {
  const [index, setIndex] = useState(-1);
  const [choice, setChoice] = useState("");
  const [hint, setHint] = useState(false);
  const [score, setScore] = useState(0);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const question = round.questions[index], done = index === 3, right = choice === question?.answer;
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest(".lesson-window")?.scrollTo(0, 0);
  }, [index]);

  async function next() {
    if (index === 2) {
      setSaving(true);
      const now = new Date();
      const ok = await save(w => finishEveryday(w, round, score, now), "", { queue: true });
      setSaving(false);
      if (!ok) { setFailed(true); return; }
    }
    setIndex(index + 1);
    setChoice("");
    setHint(false);
    setFailed(false);
  }
  return <section className="sb-station-view everyday-practice">
    <div className="sb-round-head">
      <DialogClose asChild><Button variant="ghost" size="icon" aria-label="Alltagstricks schließen"><X /></Button></DialogClose>
      <div className="lesson-bar" role="progressbar" aria-label="Aufgaben" aria-valuemin={0} aria-valuemax={3} aria-valuenow={Math.max(0, index) + Number(!!choice)}><i style={{ width: (Math.max(0, index) + Number(!!choice)) * 100 / 3 + "%" }} /></div>
      <span className="sb-round-count">{done ? "3/3" : index < 0 ? "1 Min." : (index + 1) + "/3"}</span>
    </div>
    <div className="sb-step">
      <p className="sb-origin">{index < 0 ? "Alltagstricks" : titles[round.id]}</p>
      <h1 className="sb-prompt" tabIndex={-1} ref={heading}>{done ? "Runde geschafft" : question?.prompt ?? titles[round.id]}</h1>
      {index < 0 && <>
        <p className="everyday-tip">{round.tip}</p>
        <p className="everyday-example">{round.example}</p>
        <p>Drei Aufgaben, ohne Zeitlimit. Bei Bedarf kannst du den Tipp wieder einblenden.</p>
      </>}
      {question && <>
        <div className="sb-options">{question.options.map(option => {
          const selected = choice === option, correct = option === question.answer;
          return <button key={option} type="button" className={"sb-option" + (choice && correct ? " is-right" : selected ? " is-wrong" : "")}
            disabled={!!choice} aria-pressed={selected} onClick={() => { setChoice(option); if (correct && !hint) setScore(score + 1); }}>
            <i>{choice && (correct ? <Check /> : selected && <X />)}</i><span>{option}</span>
          </button>;
        })}</div>
        {!choice && !hint && <button className="sb-text-button" type="button" onClick={() => setHint(true)}>Tipp anzeigen</button>}
        <div role="status">{choice ? <p className="lesson-hint"><b>{right ? "Richtig!" : "Die Lösung ist " + question.answer + "."}</b> {question.why}</p>
          : hint && <p className="lesson-hint">{round.tip} {round.example}</p>}</div>
        {failed && <p role="alert">Das Speichern hat nicht geklappt. Versuch es noch einmal.</p>}
      </>}
      {done && <>
        <p className="everyday-example">{score} von 3 ohne Hilfe gelöst</p>
        <p className="sb-origin">Probier es heute aus</p><p className="everyday-tip">{round.takeaway}</p>
        {round.id === "alphabet" && <button className="sb-text-button" onClick={() => change("speed")}>Alphabet auf Tempo üben</button>}
      </>}
    </div>
    <div className="sb-round-foot">{done ? <><Button variant="outline" onClick={() => change("choose")}>Alle Tricks</Button><Button onClick={close}>Fertig</Button></>
      : <Button disabled={saving || (!!question && !choice)} onClick={next}>{saving ? "Speichern …" : failed ? "Erneut speichern" : index < 0 ? "Ausprobieren" : index === 2 ? "Auswerten" : "Weiter"}</Button>}</div>
  </section>;
}

/** An optional daily pack. It never opens or changes a knowledge package or a logic test. */
export function EverydayPractice({ workspace, save, now, compact }: Props & { compact?: boolean }) {
  const [screen, setScreen] = useState<Screen | null>(null);
  const suggested = everydaySuggestion(workspace, now);
  const played = workspace.dailyPackageDays?.find(day => day.date === tutorDate(now))?.everyday ?? 0;
  const start = (id: EverydaySkill) => setScreen(everydayRound(workspace, id));
  const close = () => setScreen(null);
  return <Dialog open={!!screen} onOpenChange={open => { if (!open) close(); }}>
    {compact ? <Button variant="outline" onClick={() => start(suggested)}>Alltagstrick · {titles[suggested]} · 1 Min.</Button>
      : <section className="everyday" aria-label="Alltagstricks">
        <div className="everyday-title"><Lightbulb aria-hidden="true" /><div><h2>Alltagstricks</h2>
          <p>{played ? "Als Nächstes · " : "Heute empfohlen · "}{titles[suggested]}</p></div></div>
        <div className="everyday-actions"><Button variant="ghost" onClick={() => setScreen("choose")}>Alle Tricks</Button>
          <Button variant="outline" onClick={() => start(suggested)}>Üben · 1 Min.</Button></div>
      </section>}
    <DialogContent className="lesson-window" showCloseButton={false}>
      <DialogTitle className="sr-only">Alltagstricks</DialogTitle>
      <DialogDescription className="sr-only">Kurze Übungen für den Alltag</DialogDescription>
      {screen === "choose" ? <section className="sb-station-view everyday-practice">
        <div className="sb-step"><p className="sb-origin">Alltagstricks</p><h1 className="sb-prompt">Was möchtest du üben?</h1>
          <div className="sb-options">{EVERYDAY_SKILLS.map(id => {
            const row = workspace.everyday?.find(item => item.id === id);
            return <button key={id} type="button" className="sb-option" onClick={() => start(id)}><span>{titles[id]}
              <small>{row ? "Zuletzt " + row.correct + " von 3 ohne Hilfe" : "Noch nicht geübt"}</small></span></button>;
          })}</div>
          <button type="button" className="sb-text-button" onClick={() => setScreen("speed")}>Alphabet auf Tempo üben</button>
        </div><div className="sb-round-foot"><Button variant="outline" onClick={close}>Schließen</Button></div>
      </section> : screen === "speed" ? <div className="thinking-view"><AlphabetRound workspace={workspace} save={save} onClose={() => setScreen("choose")} /></div>
        : screen && <Practice round={screen} save={save} change={setScreen} close={close} />}
    </DialogContent>
  </Dialog>;
}
