"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { checkGaps, checkOrder, checkSeveral, checkTyped, GAP, mixed, type CourseStep, type StepOf } from "@/lib/brain/course-lesson";
import { cn } from "@/lib/utils";
import { FigureBlock } from "./diagram";
import { Markdown } from "./markdown";

// The screens of a course lesson. Each shows one thing or asks for one; what it asks is checked at once.

/** The row at the bottom: `main` until an exercise is answered. `through` leads on at once, `back` goes back within the screen. */
export type Foot = (main: ReactNode, options?: { through?: boolean; back?: () => void }) => ReactNode;
type StepProps<Kind extends CourseStep["art"]> = {
  step: StepOf<Kind>;
  /** Keeps the order of answers and parts the same while this screen is open. */
  seed: string; done: boolean; onResult: (right: boolean, solved?: boolean) => void; foot: Foot;
};

const WORDS = /^(?:def|class|return|yield|if|elif|else|for|while|in|not|and|or|is|try|except|finally|raise|with|as|import|from|lambda|async|await|pass|break|continue|del|global|SELECT|FROM|WHERE|ORDER|BY|JOIN|ON|INSERT|INTO|VALUES|UPDATE|DELETE|SET)$/;
const PARTS = /((?<=^|\s)#.*$|"[^"]*"|'[^']*'|\b[A-Za-z_]\w*\b|\{%.*?%\}|\{\{.*?\}\})/g;
/** Key words stand out and comments step back; more colour would only distract. */
function Tokens({ text }: { text: string }) {
  return text.split(PARTS).map((part, index) => part.startsWith("#") && index % 2 ? <i key={index}>{part}</i> : WORDS.test(part) ? <b key={index}>{part}</b> : part);
}

type LineState = "now" | "right" | "wrong" | undefined;
/** Code with line numbers. A line can be marked, and tapped where one is to be chosen. */
export function Code({ code, state, onLine, children }: { code: string; state?: (line: number) => LineState; onLine?: (line: number) => void; children?: (text: string, line: number) => ReactNode }) {
  const lines = code.split("\n");
  return <div className="lesson-code" role="group" aria-label="Code"><ol className={lines.length < 2 ? "is-single" : undefined}>{lines.map((text, index) => { const mark = state?.(index + 1), content = <code>{children ? children(text, index + 1) : <Tokens text={text} />}{!text && " "}</code>;
    return <li key={index} data-state={mark} aria-current={mark === "now" ? "step" : undefined}>{onLine && text.trim() ? <button type="button" onClick={() => onLine(index + 1)} aria-label={`Zeile ${index + 1}: ${text.trim()}`}>{content}</button> : content}</li>; })}</ol></div>;
}
const Output = ({ text }: { text: string }) => <div className="lesson-output"><span>Ausgabe</span><pre>{text || " "}</pre></div>;
/** What a question or an explanation is about: a drawing, code or both. */
const Shown = ({ step: { code, bild } }: { step: { code?: string; bild?: StepOf<"wissen">["bild"] } }) => <>{bild && <div className="lesson-figure"><FigureBlock figure={bild} /></div>}{code && <Code code={code} />}</>;

export function KnowStep({ step, foot }: StepProps<"wissen">) {
  return <><div className="sb-step"><h1>{step.titel}</h1><div className="sb-text"><Markdown content={step.text} linkTerms /></div><Shown step={step} />{step.ausgabe && <Output text={step.ausgabe} />}</div>{foot(null, { through: true })}</>;
}

/** Code that runs line by line: where it is, what it knows and what it has printed. */
export function TraceStep({ step: { titel, code, bilder }, foot }: StepProps<"ablauf">) {
  const [at, setAt] = useState(0), frame = bilder[at], before = new Map(bilder[at - 1]?.werte), last = at === bilder.length - 1;
  const printed = bilder.slice(0, at + 1).map(item => item.ausgabe).filter(Boolean).join("\n"), prints = bilder.some(item => item.ausgabe), named = bilder.some(item => item.werte.length);
  return <>
    <div className="sb-step"><p className="sb-origin">Zeile für Zeile</p><h1>{titel}</h1>
      <div className="lesson-trace"><Code code={code} state={line => line === frame.zeile ? "now" : undefined} />
        <div className="lesson-trace-side">
          <p className="lesson-trace-text" role="status">{frame.text}</p>
          {named && <dl className="lesson-values" aria-label="Werte">{frame.werte.map(([name, value]) => <div key={name} className={before.get(name) !== value ? "is-new" : undefined}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
          {prints && <Output text={printed} />}
        </div></div>
      <div className="lesson-frames" role="group" aria-label="Schritte">{bilder.map((_, index) => <button key={index} type="button" aria-label={`Schritt ${index + 1} von ${bilder.length}`} aria-current={index === at ? "step" : undefined} className={index < at ? "is-done" : undefined} onClick={() => setAt(index)}><i /></button>)}</div>
    </div>
    {foot(<Button onClick={() => setAt(at + 1)}>{at ? "Nächster Schritt" : "Los"}</Button>, { through: last, back: at ? () => setAt(at - 1) : undefined })}
  </>;
}

/** Answers to choose from. The first tap counts; what was wrong says why. */
function Choices({ options, right, chosen, mono, onChoose }: { options: { text: string; warum?: string }[]; right: string; chosen: string | null; mono?: boolean; onChoose: (text: string) => void }) {
  return <div className="sb-options">{options.map(({ text, warum }) => { const correct = text === right, mine = text === chosen, state = !chosen ? "" : correct ? " is-right" : mine ? " is-wrong" : "";
    return <button key={text} type="button" className={"sb-option" + state} aria-pressed={mine} disabled={!!chosen} onClick={() => onChoose(text)}><i>{chosen && (correct ? <Check aria-hidden="true" /> : mine && <X aria-hidden="true" />)}</i><span>{mono ? <code className="lesson-line-code">{text}</code> : <Inline text={text} />}{mine && warum && <small><Inline text={warum} /></small>}</span></button>; })}</div>;
}
/** Short texts may hold `code` in backticks and **bold** words. */
export const Inline = ({ text }: { text: string }) => text.split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((part, index) => index % 2 ? part[0] === "`" ? <code key={index} className="lesson-inline">{part.slice(1, -1)}</code> : <strong key={index}>{part.slice(2, -2)}</strong> : part);

export function AskStep({ step, seed, foot, onResult }: StepProps<"frage">) {
  const [chosen, setChosen] = useState<string | null>(null);
  const options = useMemo(() => mixed([{ text: step.richtig }, ...step.falsch], seed), [step, seed]);
  return <><div className="sb-step"><h1 className="sb-prompt"><Inline text={step.frage} /></h1><Shown step={step} />
    <Choices options={options} right={step.richtig} chosen={chosen} onChoose={text => { setChosen(text); onResult(text === step.richtig); }} /></div>{foot(null)}</>;
}

export function TypeStep({ step, done, foot, onResult }: StepProps<"eingabe">) {
  const [value, setValue] = useState(""), right = done && checkTyped(step, value);
  const check = () => { if (!done && value.trim()) onResult(checkTyped(step, value)); };
  return <><div className="sb-step"><h1 className="sb-prompt"><Inline text={step.frage} /></h1><Shown step={step} />
    <form className="lesson-type" data-state={done ? right ? "right" : "wrong" : undefined} onSubmit={event => { event.preventDefault(); check(); }}><Input value={value} onChange={event => setValue(event.target.value)} readOnly={done} maxLength={80} aria-label="Deine Antwort" placeholder="Deine Antwort" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" /></form>
    {done && !right && <p className="lesson-solution-line">Richtig ist <code className="lesson-inline">{step.richtig[0]}</code></p>}</div>
    {foot(<Button disabled={!value.trim()} onClick={check}>Prüfen</Button>)}</>;
}

/** Lines to be put in order. A tap adds one, a tap on a placed line takes it back. */
export function OrderStep({ step, seed, done, foot, onResult }: StepProps<"ordnen">) {
  const pool = useMemo(() => mixed([...step.zeilen, ...step.dazu], seed), [step, seed]), [taken, setTaken] = useState<number[]>([]);
  const lines = taken.map(index => pool[index]), right = done && checkOrder(step, lines), full = taken.length === step.zeilen.length;
  const check = foot(<Button disabled={!full} onClick={() => onResult(checkOrder(step, lines))}>Prüfen</Button>);
  // Steps in words stay in one list and get their numbers there, so the whole task fits a phone.
  if (step.text) return <><div className="sb-step"><p className="sb-origin">{done && !right ? "So ist es richtig" : "Tippe die Schritte der Reihe nach an"}</p><h1 className="sb-prompt"><Inline text={step.frage} /></h1>
    <ol className="lesson-sequence">{done ? (right ? lines : step.zeilen).map((text, index) => { const place = lines.indexOf(text) + 1, fits = right || place === index + 1;
      return <li key={text}><div data-state={fits ? "right" : "wrong"}><b>{index + 1}</b><span><Inline text={text} /></span>{fits ? <Check aria-label="richtig" /> : <small>{place ? `bei dir ${place}` : "fehlte"}</small>}</div></li>; })
      : pool.map((text, index) => { const place = taken.indexOf(index) + 1;
        return <li key={text}><button type="button" aria-pressed={place > 0} disabled={full && !place} onClick={() => setTaken(place ? taken.filter(item => item !== index) : [...taken, index])}><b>{place || ""}</b><span><Inline text={text} /></span></button></li>; })}</ol></div>{check}</>;
  return <><div className="sb-step"><h1 className="sb-prompt"><Inline text={step.frage} /></h1>
    <ol className="lesson-order" data-state={done ? right ? "right" : "wrong" : undefined} aria-label="Deine Reihenfolge">{step.zeilen.map((_, index) => <li key={index}>{index < taken.length ? <button type="button" disabled={done} aria-label={`${lines[index].trim()} zurücklegen`} onClick={() => setTaken(taken.filter((__, at) => at !== index))}><code className="lesson-line-code">{lines[index]}</code></button> : <span />}</li>)}</ol>
    {!done && <div className="lesson-parts" role="group" aria-label="Teile">{pool.map((text, index) => <button key={index} type="button" disabled={full || taken.includes(index)} onClick={() => setTaken([...taken, index])}><code className="lesson-line-code">{text.trim()}</code></button>)}</div>}
    {done && !right && <><p className="lesson-solution-line">So ist es richtig</p><Code code={step.zeilen.join("\n")} /></>}</div>
    {check}</>;
}

/** Gaps in code, filled by tapping the parts one after the other. */
export function GapStep({ step, seed, done, foot, onResult }: StepProps<"luecke">) {
  const pool = useMemo(() => mixed([...step.richtig, ...step.dazu], seed), [step, seed]);
  const [filled, setFilled] = useState<(number | null)[]>(() => step.richtig.map(() => null)), words = filled.map(index => index === null ? "" : pool[index]), full = !filled.includes(null);
  const starts = useMemo(() => step.code.split("\n").map((_, line, all) => all.slice(0, line).join("\n").split(GAP).length - 1), [step]);
  return <><div className="sb-step"><h1 className="sb-prompt"><Inline text={step.frage} /></h1>
    <Code code={step.code}>{(text, line) => text.split(GAP).map((part, index) => { const gap = starts[line - 1] + index - 1, state = done && index ? words[gap] === step.richtig[gap] ? "right" : "wrong" : undefined;
      return <span key={index}>{index > 0 && <button type="button" className="lesson-gap" data-state={state} disabled={done || filled[gap] === null} aria-label={words[gap] ? `Lücke ${gap + 1}: ${words[gap]}, leeren` : `Lücke ${gap + 1}, leer`} onClick={() => setFilled(filled.map((value, at) => at === gap ? null : value))}>{state === "wrong" ? <><s>{words[gap]}</s> {step.richtig[gap]}</> : words[gap] || " "}</button>}<Tokens text={part} /></span>; })}</Code>
    {!done && <div className="lesson-parts is-words" role="group" aria-label="Teile">{pool.map((word, index) => <button key={index} type="button" disabled={full || filled.includes(index)} onClick={() => setFilled(filled.map((value, at) => at === filled.indexOf(null) ? index : value))}><code>{word}</code></button>)}</div>}</div>
    {foot(<Button disabled={!full} onClick={() => onResult(checkGaps(step, words))}>Prüfen</Button>)}</>;
}

/** First the line with the mistake, then what belongs there. */
export function BugStep({ step, seed, done, foot, onResult }: StepProps<"fehler">) {
  const [found, setFound] = useState<number | null>(null), [chosen, setChosen] = useState<string | null>(null), hit = found === step.zeile;
  const options = useMemo(() => mixed([step.richtig, ...step.falsch], seed).map(text => ({ text })), [step, seed]);
  return <><div className="sb-step"><p className="sb-origin">{hit && !done ? "Gefunden. Was gehört in diese Zeile?" : "Tippe die Zeile mit dem Fehler an"}</p><h1 className="sb-prompt"><Inline text={step.frage} /></h1>
    <Code code={step.code} state={line => found === null ? undefined : line === step.zeile ? "right" : line === found ? "wrong" : undefined} onLine={found === null ? line => { setFound(line); if (line !== step.zeile) onResult(false); } : undefined} />
    {hit ? <Choices mono options={options} right={step.richtig} chosen={chosen} onChoose={text => { setChosen(text); onResult(text === step.richtig); }} />
      : done && <><p className="lesson-solution-line">Der Fehler steht in Zeile {step.zeile}. Richtig ist</p><Code code={step.richtig} /></>}</div>{foot(null)}</>;
}

/** Two columns that belong together. A pair that does not fit costs the clean result, nothing else. */
export function PairStep({ step, seed, done, foot, onResult }: StepProps<"paare">) {
  const order = useMemo(() => [mixed(step.paare.map((_, index) => index), seed + "l"), mixed(step.paare.map((_, index) => index), seed + "r")], [step, seed]);
  const [chosen, setChosen] = useState<[number | null, number | null]>([null, null]), [matched, setMatched] = useState<number[]>([]), [failed, setFailed] = useState<[number, number] | null>(null), misses = useRef(0);
  function choose(side: 0 | 1, index: number) {
    setFailed(null);
    const next: typeof chosen = side ? [chosen[0], chosen[1] === index ? null : index] : [chosen[0] === index ? null : index, chosen[1]], [left, right] = next;
    if (left === null || right === null) { setChosen(next); return; }
    setChosen([null, null]);
    if (left !== right) { misses.current++; setFailed([left, right]); return; }
    setMatched([...matched, left]);
    if (matched.length + 1 === step.paare.length) onResult(!misses.current, true);
  }
  return <><div className="sb-step"><h1 className="sb-prompt"><Inline text={step.frage} /></h1>
    <div className="lesson-pairs">{([0, 1] as const).map(side => <div key={side} role="group" aria-label={side ? "Rechte Seite" : "Linke Seite"}>{order[side].map(index => { const place = matched.indexOf(index), state = place >= 0 ? "matched" : failed?.[side] === index ? "wrong" : undefined;
      return <button key={index} type="button" data-state={state} aria-pressed={chosen[side] === index} disabled={place >= 0} onClick={() => choose(side, index)}>{place >= 0 && <b>{place + 1}</b>}<span><Inline text={step.paare[index][side]} /></span></button>; })}</div>)}</div>
    {!done && <p className="block-message" role="status">{failed ? "Das gehört nicht zusammen." : ""}</p>}</div>{foot(null)}</>;
}

/** Every answer that fits is ticked, then all of them are checked together. */
export function SeveralStep({ step, seed, done, foot, onResult }: StepProps<"mehrfach">) {
  const options = useMemo(() => mixed([...step.richtig.map(text => ({ text, warum: undefined })), ...step.falsch], seed), [step, seed]), [chosen, setChosen] = useState<string[]>([]);
  return <><div className="sb-step"><p className="sb-origin">Tippe alles an, was stimmt</p><h1 className="sb-prompt"><Inline text={step.frage} /></h1><Shown step={step} />
    <div className="sb-options">{options.map(({ text, warum }) => { const correct = step.richtig.includes(text), mine = chosen.includes(text);
      return <button key={text} type="button" className={"sb-option is-several" + (done ? correct ? " is-right" : mine ? " is-wrong" : "" : "")} aria-pressed={mine} disabled={done} onClick={() => setChosen(mine ? chosen.filter(item => item !== text) : [...chosen, text])}>
        <i>{done ? correct ? <Check aria-hidden="true" /> : mine && <X aria-hidden="true" /> : mine && <Check aria-hidden="true" />}</i><span><Inline text={text} />{done && (correct !== mine) && <small>{correct ? "Stimmt auch" : warum && <Inline text={warum} />}</small>}</span></button>; })}</div></div>
    {foot(<Button disabled={!chosen.length} onClick={() => onResult(checkSeveral(step, chosen))}>Prüfen</Button>)}</>;
}

/** One thing after the other goes into its group with a tap. What was put wrong moves to where it belongs. */
export function SortStep({ step, seed, done, foot, onResult }: StepProps<"sortieren">) {
  const things = useMemo(() => mixed(step.dinge, seed), [step, seed]), [tapped, setTapped] = useState<number[]>([]), at = tapped.length, last = things[at - 1], current = things[at];
  function put(group: number) {
    if (!current) return;
    const next = [...tapped, group];
    setTapped(next);
    if (next.length === things.length) onResult(next.every((value, index) => value === things[index][1]), true);
  }
  const missed = !!last && tapped[at - 1] !== last[1];
  return <><div className="sb-step"><h1 className="sb-prompt"><Inline text={step.frage} /></h1><Shown step={step} />
    {current && <div className="lesson-thing"><small>{at + 1} von {things.length}</small><p key={at} aria-live="polite"><span><Inline text={current[0]} /></span></p></div>}
    <div className="lesson-groups" data-count={step.gruppen.length}>{step.gruppen.map((name, group) => <button key={name} type="button" disabled={done} aria-label={name.replaceAll("`", "")} onClick={() => put(group)}>
      <strong><Inline text={name} /></strong>{things.slice(0, at).map(([text, right], index) => right === group && <span key={text} data-state={tapped[index] === right ? "right" : "wrong"}>{tapped[index] === right ? <Check aria-label="richtig" /> : <X aria-label="war woanders" />}<span><Inline text={text} /></span></span>)}
    </button>)}</div>
    {!done && <p className="block-message" role="status">{missed && <>Gehört zu <strong><Inline text={step.gruppen[last[1]]} /></strong></>}</p>}</div>{foot(null)}</>;
}

const STAR = "M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z";
export const Star = () => <span className="sb-stars" aria-hidden="true"><svg viewBox="0 0 24 24" className="is-on"><path d={STAR} /></svg></span>;
/** Three stars, filled as far as earned. */
export function Stars({ count, className }: { count: number; className?: string }) {
  return <span className={cn("sb-stars", className)} role="img" aria-label={`${count} von 3 Sternen`}>{[1, 2, 3].map(star => <svg key={star} viewBox="0 0 24 24" aria-hidden="true" className={star <= count ? "is-on" : undefined}><path d={STAR} /></svg>)}</span>;
}
