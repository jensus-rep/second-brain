"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Check, Delete, Play, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import type { AlphabetItem, Workspace } from "@/lib/brain/model";
import type { SaveWorkspace } from "@/lib/brain/use-brain";
import { thinkingToday } from "@/lib/brain/thinking";
import { ALPHABET_LESSONS, letterAt } from "@/lib/brain/alphabet";
import { ALPHABET, ANCHORS, FAST_SECONDS, SOLID, bridge, judge, letterStrength, alphabetToday, planTraining, type AlphabetMode, prompt, recordAlphabet, repeatMissed, solidLetters, solution, type AlphabetAnswer } from "@/lib/brain/alphabet";

const clock = () => performance.now();
const newRound = (items: AlphabetItem[] | undefined, mode: AlphabetMode) => planTraining(items, crypto.randomUUID(), mode);
const DIGITS = ["123", "456", "789", "0"], LETTERS = ["QWERTZUIOP", "ASDFGHJKL", "YXCVBNM"];
const RIGHT_PAUSE = 380;
const STATE = ["neu", "wackelt", "wird sicherer", "sitzt"];

function Letters({ items }: { items?: AlphabetItem[] }) {
  return <ol className="alphabet-letters" aria-label="Buchstaben mit Stelle">{[...ALPHABET].map((letter, index) => {
    const n = index + 1, strength = letterStrength(items, n) ?? 0;
    return <li key={letter} data-strength={strength} className={ANCHORS.includes(n) ? "is-anchor" : undefined} aria-label={`${letter} ist ${n}, ${STATE[strength]}`}><strong>{letter}</strong><span>{n}</span></li>;
  })}</ol>;
}

type ModesProps = { items?: AlphabetItem[]; onStart: (mode: AlphabetMode) => void };

function Directions({ items, onStart }: ModesProps) {
  const weak = planTraining(items, "preview", "weak").length;
  return <div className="alphabet-directions" role="group" aria-label="Gezielt üben">
    <button type="button" onClick={() => onStart("zahl")}>A → 1 <small>Stelle nennen</small></button>
    <button type="button" onClick={() => onStart("buchstabe")}>1 → A <small>Buchstabe nennen</small></button>
    {!!weak && <button type="button" onClick={() => onStart("weak")}>Festigen <small>{weak} {weak === 1 ? "Abfrage" : "Abfragen"}</small></button>}
  </div>;
}

function AlphabetPack({ workspace, save }: { workspace: Workspace; save: SaveWorkspace }) {
  const [lesson, setLesson] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const progress = ALPHABET_LESSONS.map(({ positions }) => positions.filter(n => (letterStrength(workspace.alphabet, n) ?? 0) > 0).length);
  const next = ALPHABET_LESSONS.findIndex(({ positions }, i) => progress[i] < positions.length);
  const index = lesson ?? 0, selected = ALPHABET_LESSONS[index], last = index === ALPHABET_LESSONS.length - 1;
  const close = () => { setLesson(null); setPlaying(false); };
  return <Dialog open={lesson !== null} onOpenChange={open => { if (!open) close(); }}>
    <Button className="alphabet-pack-start" onClick={() => setLesson(next < 0 ? ALPHABET_LESSONS.length - 1 : next)}>
      Lernpaket · Alphabet A–Z <ArrowRight size={16} />
    </Button>
    <DialogContent className="lesson-window" showCloseButton={false}>
      <DialogTitle className="sr-only">Lernpaket Alphabet</DialogTitle>
      <DialogDescription className="sr-only">Buchstaben und ihre Stellen von 1 bis 26</DialogDescription>
      <div className="thinking-view">
        {playing ? <AlphabetRound workspace={workspace} save={save} mode={selected} onClose={() => setPlaying(false)} />
          : <section className="alphabet-pack">
            <header><span>Lernpaket · Alphabet</span><Button variant="ghost" onClick={close}>Schließen</Button></header>
            <h2>Welcher Buchstabe hat welche Nummer?</h2>
            <p>A ist 1, Z ist 26. Lerne zuerst die fünf Merkstellen. Danach übst du jeden Abschnitt in beide Richtungen.</p>
            <div className="alphabet-lessons" role="group" aria-label="Abschnitt wählen">{ALPHABET_LESSONS.map(({ title, positions }, i) =>
              <button type="button" key={title} aria-pressed={i === index} onClick={() => setLesson(i)}>
                {title}<small>{progress[i]} von {positions.length} in beiden Richtungen</small>
              </button>)}</div>
            <h3>{selected.title}</h3>
            {!last && <ol className="alphabet-strip">{selected.positions.map(n =>
              <li key={n} className={ANCHORS.includes(n) ? "is-anchor" : undefined}><strong>{letterAt(n)}</strong>{n}</li>)}</ol>}
            <p>{selected.tip}</p>
            <Button className="sb-big" onClick={() => setPlaying(true)}>{last ? "Test starten" : "Jetzt üben"} · {selected.positions.length * 2} Fragen <ArrowRight size={16} /></Button>
          </section>}
      </div>
    </DialogContent>
  </Dialog>;
}

export function AlphabetToday({ workspace, now, save, onPatterns }: { workspace: Workspace; now: number; save: SaveWorkspace; onPatterns: () => void }) {
  const [mode, setMode] = useState<AlphabetMode | null>(null);
  const [busy, setBusy] = useState(false);
  const { done, total } = alphabetToday(workspace.alphabet, now);
  const { openRound } = thinkingToday(workspace, now);
  async function toggle(checked: boolean) {
    setBusy(true);
    const ok = await save(current => ({ ...current, alphabetDaily: checked }), "", { queue: true });
    setBusy(false);
    if (!ok) toast.error("Die Einstellung fürs Tagespaket konnte nicht gespeichert werden.");
  }
  return <section className="alphabet-today" aria-label="Alphabet trainieren">
    <div><h2>Alphabet mit Stellen</h2>
      <p>{solidLetters(workspace.alphabet)} von 26 sitzen · Heute {done} von {total}</p>
      <AlphabetPack workspace={workspace} save={save} />
      <label><Switch checked={!!workspace.alphabetDaily} disabled={busy} onCheckedChange={toggle} />Im Tagespaket · 3 je Richtung</label>
    </div>
    <div className="alphabet-launch">
      <Directions items={workspace.alphabet} onStart={setMode} />
      {(!openRound || openRound.pattern === "buchstaben") && <button type="button" className="sb-text-button" onClick={onPatterns}>
        Buchstabenmuster {openRound ? "fortsetzen" : "üben"} <ArrowRight size={16} aria-hidden="true" />
      </button>}
    </div>
    <Dialog open={!!mode} onOpenChange={open => { if (!open) setMode(null); }}>
      <DialogContent className="lesson-window" showCloseButton={false}>
        <DialogTitle className="sr-only">Alphabet mit Stellen</DialogTitle>
        <DialogDescription className="sr-only">Ordne Buchstaben und Stellen einander zu.</DialogDescription>
        {mode && <div className="thinking-view"><AlphabetRound mode={mode} workspace={workspace} save={save} onClose={() => setMode(null)} /></div>}
      </DialogContent>
    </Dialog>
  </section>;
}

export function AlphabetCard({ workspace, save, onStart }: Pick<ModesProps, "onStart"> & { workspace: Workspace; save: SaveWorkspace }) {
  const items = workspace.alphabet;
  return <section className="alphabet-card" aria-labelledby="alphabet-title">
    <header><div><h2 id="alphabet-title">Alphabet mit Stellen</h2><p>{solidLetters(items)} von 26 sitzen</p></div>
      <Button onClick={() => onStart("mix")}><Play size={16} />Üben · 1 Min.</Button></header>
    <AlphabetPack workspace={workspace} save={save} />
    <Directions items={items} onStart={onStart} />
    <Letters items={items} />
  </section>;
}

/** One round of letters and numbers. Nothing is stored until it ends, so every answer is instant. */
export function AlphabetRound({ workspace, save, onClose, mode = "mix", head }: {
  workspace: Workspace; save: SaveWorkspace; onClose: () => void; mode?: AlphabetMode;
  head?: (done: number, position: number | undefined, total: number) => ReactNode;
}) {
  const [queue, setQueue] = useState(() => newRound(workspace.alphabet, mode));
  const [saveState, setSaveState] = useState<"pending" | "failed" | "saved">("pending");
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
      setSaveState(ok ? "saved" : "failed");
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

  const total = new Set(queue.map(q => q.way + q.n)).size;
  const done = new Set(answers.map(q => q.way + q.n)).size;
  const dailyHead = head?.(6 - total + done, undefined, 6);
  if (!question) return <>{dailyHead}<AlphabetResult answers={answers} items={workspace.alphabet} onClose={onClose}
    saving={saveState === "pending"} daily={!!head} failed={saveState === "failed"}
    canRepeat={mode !== "weak" || !!workspace.alphabet?.some(item => item.strength < SOLID)}
    onAgain={() => { setQueue(newRound(workspace.alphabet, mode)); setAnswers([]); setIndex(0); setSaveState("pending"); }} /></>;
  const numbers = question.way === "zahl", answer = solution(question);
  return <>{dailyHead}<section className="alphabet-round" aria-label="Alphabet üben">
    {!head && <header><Progress value={index / queue.length * 100} aria-label={`Frage ${index + 1} von ${queue.length}`} /><Button variant="ghost" size="sm" onClick={onClose}>Beenden</Button></header>}
    <div className="alphabet-direction">{numbers ? "Welche Stelle?" : "Welcher Buchstabe?"}<span>{index + 1} / {queue.length}</span></div>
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
  </section></>;
}

function AlphabetResult({ answers, items, onAgain, onClose, saving, daily, failed, canRepeat }: { canRepeat: boolean; daily: boolean; saving: boolean; failed: boolean; answers: AlphabetAnswer[]; items?: AlphabetItem[]; onAgain: () => void; onClose: () => void }) {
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
    {!daily && <Letters items={items} />}
    <div className="alphabet-actions">
      {!daily && canRepeat && <Button autoFocus disabled={saving} onClick={onAgain}><RotateCcw size={16} />Noch eine Runde</Button>}
      <Button variant={daily ? "default" : "outline"} disabled={daily && (saving || failed)} onClick={onClose}>{daily ? failed ? "Speichern fehlgeschlagen" : saving ? "Wird gespeichert …" : "Weiter im Tagespaket" : "Fertig"}</Button>
    </div>
  </section>;
}
