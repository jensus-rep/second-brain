"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { decisionState, parseBlock, type BlockKind, type Decision, type Sentences, type Simulation, type Sorting, type TimelineBlock } from "@/lib/brain/content-blocks";
import type { Figure } from "@/lib/brain/figure-schema";
import { stepMinutes, type CourseLesson } from "@/lib/brain/course-lesson";
import { ChainView } from "./chain";
import { LessonCard } from "./course-lesson";
import { FigureBlock } from "./diagram";
import { useSpoken } from "./spoken";
import { TimelineInNote } from "./timeline";

/** Renders one interactive block from a note. Broken blocks stay visible as text instead of breaking the entry. */
export function LearningBlock({ kind, source }: { kind: BlockKind; source: string }) {
  const parsed = useMemo(() => parseBlock(kind, source), [kind, source]);
  if (!parsed.ok) return <div className="learning-block-error" role="note"><p>{parsed.error}</p><pre>{source}</pre></div>;
  if (kind === "schaubild") return <FigureBlock figure={parsed.data as Figure} />;
  if (kind === "lektion") { const { id, titel, ziel, schritte, uebung } = parsed.data as CourseLesson; return <LessonCard id={id} title={titel} goal={ziel} minutes={stepMinutes(schritte)} practice={uebung} />; }
  return <div className={"learning-block is-" + kind}>
    {kind === "kette" ? <ChainView chain={parsed.data as Extract<typeof parsed.data, { stationen: unknown }>} />
      : kind === "entscheidung" ? <DecisionBlock data={parsed.data as Decision} />
      : kind === "zuordnen" ? <SortingBlock data={parsed.data as Sorting} />
      : kind === "satzbau" ? <SentenceBlock data={parsed.data as Sentences} />
      : kind === "zeitstrahl" ? <TimelineInNote data={parsed.data as TimelineBlock} source={source} />
      : <SimulationBlock data={parsed.data as Simulation} />}
  </div>;
}

function DecisionBlock({ data }: { data: Decision }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const state = decisionState(data, answers);
  return <section className="decision" aria-label={data.titel ?? "Entscheidungshilfe"}>
    {data.titel && <p className="block-title">{data.titel}</p>}
    <div className="decision-grid">
      <div className="decision-questions">{state.questions.map(question => <div key={question.id} role="group" aria-label={question.text}><p>{question.text}</p><div className="block-choices">{question.antworten.map(answer => {
        const pressed = state.answers[question.id] === answer.id;
        return <button key={answer.id} type="button" aria-pressed={pressed} onClick={() => setAnswers(() => { const next = { ...state.answers }; if (pressed) delete next[question.id]; else next[question.id] = answer.id; return next; })}>{answer.text}</button>;
      })}</div></div>)}</div>
      <ul className="decision-results" aria-live="polite">{data.ergebnisse.map((result, index) => <li key={result.titel + index} className={!state.possible[index] ? "is-out" : state.decided ? "is-hit" : undefined} aria-hidden={!state.possible[index] || undefined}><b>{result.titel}</b>{result.text && <small>{result.text}</small>}</li>)}</ul>
    </div>
  </section>;
}

function SortingBlock({ data }: { data: Sorting }) {
  const [placed, setPlaced] = useState<number[]>([]);
  const [selected, setSelected] = useState(0);
  const [message, setMessage] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const open = data.karten.map((_, index) => index).filter(index => !placed.includes(index));
  const meaning = (row: number, column: number) => data.felder.find(field => field.zeile === row && field.spalte === column)?.text;
  function place(row: number, column: number) {
    const card = data.karten[selected];
    if (!card || placed.includes(selected)) return;
    const text = meaning(row, column);
    if (card.zeile !== row || card.spalte !== column) {
      setWrong(`${row}-${column}`);
      setMessage(text ? `Dieses Feld heißt: ${text}` : "Das passt noch nicht.");
      return;
    }
    const next = [...placed, selected];
    setPlaced(next);
    setSelected(data.karten.findIndex((_, index) => !next.includes(index)));
    setMessage(text ? `${card.text}: ${text}` : "");
  }
  return <section className="sorting" aria-label={data.titel ?? "Zuordnen"}>
    <div className="block-head">{data.titel && <p className="block-title">{data.titel}</p>}{placed.length > 0 && <Button variant="outline" size="sm" onClick={() => { setPlaced([]); setSelected(0); setMessage(""); }}>Neu</Button>}</div>
    <div className="sorting-tray">{open.length ? open.map(index => <button key={index} type="button" className="sorting-card" aria-pressed={selected === index} onClick={() => { setSelected(index); setMessage(""); }}>{data.karten[index].text}</button>) : <p className="block-title">Alles sitzt</p>}</div>
    <div className="sorting-grid" style={{ "--columns": data.spalten.length } as React.CSSProperties}>
      <span className="sorting-corner" />
      {data.spalten.map(column => <span key={column} className="sorting-column">{column}</span>)}
      {data.zeilen.map((row, rowIndex) => [
        <span key={row.titel} className="sorting-row">{row.titel}{row.text && <small>{row.text}</small>}</span>,
        ...data.spalten.map((column, columnIndex) => { const id = `${rowIndex}-${columnIndex}`; return <button key={id} type="button" className={"sorting-cell" + (wrong === id ? " is-wrong" : "")} data-hue={(rowIndex * data.spalten.length + columnIndex) % 4} aria-label={`${row.titel}, ${column}`} onAnimationEnd={() => setWrong(null)} onClick={() => place(rowIndex, columnIndex)}>
          {placed.filter(index => data.karten[index].zeile === rowIndex && data.karten[index].spalte === columnIndex).map(index => <span key={index}>{data.karten[index].text}</span>)}
        </button>; }),
      ])}
    </div>
    <p className="block-message" aria-live="polite">{message}</p>
  </section>;
}

function SentenceBlock({ data }: { data: Sentences }) {
  const [position, setPosition] = useState(0);
  const [words, setWords] = useState<string[]>([]);
  const spoken = useSpoken(), sentence = data.saetze[position];
  const hue = (word: string) => data.klassen.findIndex(item => item.id === data.woerter[word]);
  const label = (word: string) => data.klassen.find(item => item.id === data.woerter[word])?.titel;
  // A fixed shuffle keeps the order stable while a sentence is being built.
  const pool = useMemo(() => [...sentence.satz, ...sentence.dazu].map((word, index) => ({ word, order: (index * 7 + 3 + word.length * 5) % 11 })).sort((a, b) => a.order - b.order || a.word.localeCompare(b.word)).map(item => item.word), [sentence]);
  const full = words.length === sentence.satz.length;
  const right = full && words.every((word, index) => word === sentence.satz[index]);
  const left = [...words];
  // In an entry of a language each word is heard as it is set, and the sentence once it is right.
  function add(word: string) {
    const next = [...words, word], done = next.length === sentence.satz.length && next.every((item, index) => item === sentence.satz[index]);
    setWords(next);
    spoken?.speech.speak(done ? next.join(" ") : word, spoken.language, .85);
  }
  return <section className="sentence" aria-label="Satz bauen">
    <p className="block-title">{sentence.frage}</p>
    <div className="sentence-slots">{sentence.satz.map((word, index) => words[index] ? <span key={index} className="sentence-slot is-filled" data-hue={hue(words[index])}>{words[index]}</span> : <span key={index} className="sentence-slot">{label(word)}</span>)}</div>
    <div className="sentence-words">{pool.map((word, index) => { const at = left.indexOf(word), used = at >= 0; if (used) left.splice(at, 1); return <button key={word + index} type="button" data-hue={hue(word)} disabled={used || full} onClick={() => add(word)}>{word}</button>; })}</div>
    <p className="block-message" aria-live="polite">{full && <>{right ? "Richtig." : "Noch nicht."} {sentence.hinweis}</>}</p>
    <div className="block-actions">{words.length > 0 && !right && <Button variant="outline" onClick={() => setWords(words.slice(0, -1))}>Zurück</Button>}{right && <Button onClick={() => { setPosition((position + 1) % data.saetze.length); setWords([]); }}>{data.saetze.length > 1 ? "Nächster Satz" : "Noch einmal"}</Button>}</div>
  </section>;
}

function SimulationBlock({ data }: { data: Simulation }) {
  return data.art === "bandit" ? <BanditSimulation data={data} /> : <TargetSimulation />;
}

type Bandit = { values: number[]; pulls: number[]; steps: number; sum: number; last: number; reward: boolean; explored: boolean };
const freshBandit = (count: number): Bandit => ({ values: Array(count).fill(0), pulls: Array(count).fill(0), steps: 0, sum: 0, last: -1, reward: false, explored: false });
function pullBandit(state: Bandit, chances: number[], epsilon: number): Bandit {
  const explored = Math.random() < epsilon / 100;
  const best = Math.max(...state.values);
  const options = explored ? chances.map((_, index) => index) : chances.map((_, index) => index).filter(index => state.values[index] === best);
  const last = options[Math.floor(Math.random() * options.length)];
  const reward = Math.random() < chances[last];
  const pulls = state.pulls.map((value, index) => index === last ? value + 1 : value);
  const values = state.values.map((value, index) => index === last ? value + (Number(reward) - value) / pulls[last] : value);
  return { values, pulls, steps: state.steps + 1, sum: state.sum + Number(reward), last, reward, explored };
}

function BanditSimulation({ data }: { data: Extract<Simulation, { art: "bandit" }> }) {
  const chances = useMemo(() => data.aktionen.map(action => action.chance), [data]);
  const [epsilon, setEpsilon] = useState(data.neugier);
  const [state, setState] = useState(() => freshBandit(chances.length));
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  useEffect(() => () => clearInterval(timer.current), []);
  function run(steps: number) {
    clearInterval(timer.current);
    if (steps === 1) { setState(current => pullBandit(current, chances, epsilon)); return; }
    let left = steps;
    timer.current = setInterval(() => { setState(current => pullBandit(current, chances, epsilon)); if (--left <= 0) clearInterval(timer.current); }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 24);
  }
  const average = state.steps ? Math.round(state.sum / state.steps * 100) : 0;
  const action = state.last < 0 ? "Aktion" : data.aktionen[state.last].name;
  return <section className="bandit" aria-label="Simulation: ausprobieren oder nutzen">
    <svg className="bandit-loop" viewBox="0 0 640 400" role="img" aria-label="Kreislauf: Der Agent wählt eine Aktion, die Umgebung gibt eine Belohnung zurück.">
      <path className="loop-arc" d="M150 150C190 50 450 50 490 150" /><path className="loop-arc" d="M490 250C450 350 190 350 150 250" /><path className="loop-tip" d="M481 132l11 22 10-23z" /><path className="loop-tip" d="M159 268l-11-22-10 23z" />
      <rect x="55" y="152" width="190" height="96" rx="22" className="loop-agent" /><rect x="395" y="152" width="190" height="96" rx="22" className="loop-world" />
      <text x="150" y="207" className="is-inverse">Agent</text><text x="490" y="207">Umgebung</text>
      <rect x="245" y="50" width="150" height="50" rx="25" className="loop-action" /><text x="320" y="82" className="is-inverse">{action}</text>
      <rect x="225" y="300" width="190" height="50" rx="25" className={"loop-reward" + (state.last >= 0 && !state.reward ? " is-empty" : "")} /><text x="320" y="332" className={state.last >= 0 && !state.reward ? "is-inverse" : undefined}>{state.last >= 0 && !state.reward ? "nichts" : "Belohnung"}</text>
      <text x="320" y="207" className="loop-note">{state.last < 0 ? "" : state.explored ? "ausprobiert" : "genutzt"}</text>
    </svg>
    <div>
      <div className="bandit-bars">{data.aktionen.map((item, index) => <div key={item.name}><b>{item.name}</b><span className="bandit-bar"><i style={{ width: `${state.values[index] * 100}%` }} /></span><span>{state.pulls[index]}-mal</span></div>)}<div className="is-total"><b>Schnitt</b><span className="bandit-bar"><i style={{ width: `${average}%` }} /></span><span>{average} %</span></div></div>
      <label className="bandit-range">Neugier ε<span>{epsilon} % zufällig</span><input type="range" min="0" max="100" step="5" value={epsilon} onChange={event => { clearInterval(timer.current); setEpsilon(Number(event.target.value)); }} /></label>
      <div className="block-actions"><Button onClick={() => run(1)}>Ein Schritt</Button><Button variant="outline" onClick={() => run(100)}>100 Schritte</Button><Button variant="outline" onClick={() => { clearInterval(timer.current); setState(freshBandit(chances.length)); }}>Neu</Button></div>
    </div>
  </section>;
}

const HITS = [[-1, -.4], [.7, -.9], [.2, .8], [-.5, .5], [.9, .3], [-.8, .9], [.1, -.2], [.4, -.6]];
function TargetSimulation() {
  const [reliable, setReliable] = useState(true);
  const [valid, setValid] = useState(false);
  const spread = reliable ? 17 : 76, [x, y] = valid ? [200, 200] : reliable ? [278, 128] : [262, 140];
  const verdict = reliable && valid ? "Geringe Streuung, mitten im Ziel: So soll ein Instrument messen."
    : reliable ? "Geringe Streuung, aber daneben: Das Instrument misst zuverlässig das Falsche."
    : valid ? "Im Mittel getroffen, aber weit gestreut: Auf die einzelne Messung ist kein Verlass."
    : "Weit gestreut und daneben: Diese Messung sagt wenig aus.";
  return <section className="target" aria-label="Simulation: reliabel und valide">
    <svg viewBox="0 0 400 400" role="img" aria-label={"Zielscheibe mit acht Treffern. " + verdict}>
      {[180, 130, 80, 30].map((radius, index) => <circle key={radius} cx="200" cy="200" r={radius} className={index === 3 ? "target-center" : "target-ring"} />)}
      {HITS.map(([dx, dy], index) => <circle key={index} r="10" className="target-hit" style={{ transform: `translate(${x + dx * spread}px, ${y + dy * spread}px)` }} />)}
    </svg>
    <div><p className="block-title">Genau ist nicht gleich richtig</p><div className="block-choices"><button type="button" aria-pressed={reliable} onClick={() => setReliable(!reliable)}>reliabel</button><button type="button" aria-pressed={valid} onClick={() => setValid(!valid)}>valide</button></div><p className="block-message" aria-live="polite">{verdict}</p></div>
  </section>;
}
