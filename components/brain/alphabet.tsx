"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Delete, Play, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { AlphabetItem, Workspace } from "@/lib/brain/model";
import type { SaveWorkspace } from "@/lib/brain/use-brain";
import { ALPHABET, ANCHORS, FAST_SECONDS, bridge, judge, letterStrength, planAlphabet, prompt, recordAlphabet, repeatMissed, solidLetters, solution, type AlphabetAnswer } from "@/lib/brain/alphabet";

const clock = () => performance.now();
const newRound = (items: AlphabetItem[] | undefined) => planAlphabet(items, crypto.randomUUID());
const DIGITS = ["123", "456", "789", "0"], LETTERS = ["QWERTZUIOP", "ASDFGHJKL", "YXCVBNM"];
const RIGHT_PAUSE = 380;
const STATE = ["neu", "wackelt", "wird sicherer", "sitzt"];

function Letters({ items }: { items?: AlphabetItem[] }) {
  return <ol className="alphabet-letters" aria-label="Buchstaben mit Stelle">{[...ALPHABET].map((letter, index) => {
    const n = index + 1, strength = letterStrength(items, n) ?? 0;
    return <li key={letter} data-strength={strength} className={ANCHORS.includes(n) ? "is-anchor" : undefined} aria-label={`${letter} ist ${n}, ${STATE[strength]}`}><strong>{letter}</strong><span>{n}</span></li>;
  })}</ol>;
}

export function AlphabetCard({ items, onStart }: { items?: AlphabetItem[]; onStart: () => void }) {
  return <section className="alphabet-card" aria-labelledby="alphabet-title">
    <header><div><h2 id="alphabet-title">Alphabet mit Stellen</h2><p>{solidLetters(items)} von 26 sitzen</p></div>
      <Button onClick={onStart}><Play size={16} />Üben · 1 Min.</Button></header>
    <Letters items={items} />
  </section>;
}

/** One round of letters and numbers. Nothing is stored until it ends, so every answer is instant. */
export function AlphabetRound({ workspace, save, onClose }: { workspace: Workspace; save: SaveWorkspace; onClose: () => void }) {
  const [queue, setQueue] = useState(() => newRound(workspace.alphabet));
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState("");
  const [verdict, setVerdict] = useState<"right" | "wrong" | null>(null);
  const [answers, setAnswers] = useState<AlphabetAnswer[]>([]);
  const unsaved = useRef<AlphabetAnswer[]>([]);
  const shownAt = useRef(0);
  const question = queue[index];

  const store = useCallback(() => {
    const list = unsaved.current;
    if (!list.length) return;
    unsaved.current = [];
    const send = () => void save(current => recordAlphabet(current, list), "", { queue: true }).then(ok => {
      if (!ok) toast.error("Die Alphabet-Runde wurde nicht gespeichert.", { id: "alphabet-unsaved", action: { label: "Noch einmal", onClick: send } });
    });
    send();
  }, [save]);
  // Leaving in the middle keeps what was answered so far.
  const storeRef = useRef(store);
  useEffect(() => { storeRef.current = store; }, [store]);
  useEffect(() => () => storeRef.current(), []);
  useEffect(() => { shownAt.current = clock(); }, [index, queue]);

  const advance = useCallback(() => {
    setVerdict(null); setTyped(""); setIndex(value => value + 1);
    if (index + 1 >= queue.length) store();
  }, [index, queue.length, store]);
  useEffect(() => {
    if (verdict !== "right") return;
    const timer = setTimeout(advance, RIGHT_PAUSE);
    return () => clearTimeout(timer);
  }, [verdict, advance]);

  const settle = useCallback((correct: boolean) => {
    const answer = { ...question, correct, seconds: (clock() - shownAt.current) / 1000 };
    unsaved.current.push(answer);
    setAnswers(list => [...list, answer]);
    setVerdict(correct ? "right" : "wrong");
    if (!correct) setQueue(list => repeatMissed(list, index));
  }, [question, index]);
  const press = useCallback((key: string) => {
    if (!question || verdict) return;
    const next = typed + key, result = judge(question, next);
    setTyped(next);
    if (result !== "open") settle(result === "right");
  }, [question, verdict, typed, settle]);

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (!question || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Enter" && verdict === "wrong") { event.preventDefault(); advance(); }
      else if (event.key === "Enter" && typed && !verdict) { event.preventDefault(); settle(false); }
      else if (event.key === "Backspace" && !verdict) setTyped(value => value.slice(0, -1));
      else if (question.way === "zahl" ? /^\d$/.test(event.key) : /^[a-z]$/i.test(event.key)) press(event.key.toUpperCase());
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [question, verdict, typed, press, advance, settle]);

  if (!question) return <AlphabetResult answers={answers} items={workspace.alphabet} onClose={onClose}
    onAgain={() => { setQueue(newRound(workspace.alphabet)); setAnswers([]); setIndex(0); }} />;
  const numbers = question.way === "zahl", answer = solution(question);
  return <section className="alphabet-round" aria-label="Alphabet üben">
    <header><Progress value={index / queue.length * 100} aria-label={`Frage ${index + 1} von ${queue.length}`} /><Button variant="ghost" size="sm" onClick={onClose}>Beenden</Button></header>
    <div className={"alphabet-question" + (verdict ? " is-" + verdict : "")}>
      <h2 aria-label={numbers ? `An welcher Stelle steht ${prompt(question)}?` : `Welcher Buchstabe steht an Stelle ${prompt(question)}?`}>{prompt(question)}</h2>
      <output aria-label="Deine Antwort">{verdict === "wrong" ? answer : typed || "?"}</output>
      <p role="status">{verdict === "wrong" ? bridge(question.n) || `${numbers ? prompt(question) : answer} ist ${question.n}.` : ""}</p>
    </div>
    {verdict === "wrong" ? <div className="alphabet-keys"><Button autoFocus onClick={advance}>Weiter<ArrowRight size={16} /></Button></div>
      : <div className={"alphabet-keys " + (numbers ? "is-digits" : "is-letters")} role="group" aria-label={numbers ? "Ziffern" : "Buchstaben"}>
        {(numbers ? DIGITS : LETTERS).map(row => <div key={row}>
          {row === "0" && <button type="button" className="is-quiet" onClick={() => settle(false)} disabled={!!verdict}>Weiß nicht</button>}
          {[...row].map(key => <button key={key} type="button" onClick={() => press(key)} disabled={!!verdict}>{key}</button>)}
          {row === "0" && <button type="button" className="is-quiet" aria-label="Löschen" onClick={() => setTyped(value => value.slice(0, -1))} disabled={!!verdict}><Delete size={20} aria-hidden="true" /></button>}
        </div>)}
        {!numbers && <div><button type="button" className="is-quiet" onClick={() => settle(false)} disabled={!!verdict}>Weiß nicht</button></div>}
      </div>}
  </section>;
}

function AlphabetResult({ answers, items, onAgain, onClose }: { answers: AlphabetAnswer[]; items?: AlphabetItem[]; onAgain: () => void; onClose: () => void }) {
  const first = answers.filter((answer, index) => answers.findIndex(item => item.n === answer.n && item.way === answer.way) === index);
  const right = first.filter(answer => answer.correct), fast = right.filter(answer => answer.seconds <= FAST_SECONDS).length;
  const again = [...new Set(first.filter(answer => !answer.correct || answer.seconds > FAST_SECONDS).map(answer => answer.n))].sort((a, b) => a - b);
  const seconds = right.length ? right.reduce((sum, answer) => sum + answer.seconds, 0) / right.length : 0;
  return <section className="alphabet-result" aria-label="Ergebnis der Alphabet-Runde">
    <h2>{fast} von {first.length} sofort gewusst</h2>
    <dl><div><dt><Check size={15} aria-hidden="true" />Richtig</dt><dd>{right.length} von {first.length}</dd></div>
      {right.length > 0 && <div><dt>Im Schnitt</dt><dd>{seconds.toLocaleString("de-DE", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} s</dd></div>}
      {again.length > 0 && <div><dt><X size={15} aria-hidden="true" />Kommt wieder</dt><dd>{again.map(n => `${ALPHABET[n - 1]} ${n}`).join(" · ")}</dd></div>}
      <div><dt>Sitzt</dt><dd>{solidLetters(items)} von 26</dd></div></dl>
    <Letters items={items} />
    <div className="alphabet-actions"><Button autoFocus onClick={onAgain}><RotateCcw size={16} />Noch eine Runde</Button><Button variant="outline" onClick={onClose}>Fertig</Button></div>
  </section>;
}
