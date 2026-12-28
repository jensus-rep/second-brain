"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowLeftRight, Check, Volume2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { compareSpeech, isPractice, lessonSteps, practiceMinutes, wordsInOrder, type DialogLine, type LessonStep } from "@/lib/brain/lesson";
import type { Note, PracticeAttempt, PracticeTarget } from "@/lib/brain/model";
import { noteSections } from "@/lib/brain/note-sections";
import { hasGap, isSpoken, languageOf, lexiconFor, speakable, type Lexicon } from "@/lib/brain/spoken";
import { checkTyping, LANGUAGES, type Language } from "@/lib/brain/vocabulary";
import { LessonButton } from "./course-lesson";
import { useKnowledge } from "./knowledge-context";
import { Markdown } from "./markdown";
import { Microphone, Pronounce, SaidResult, voiceMissing, type Said } from "./pronounce";
import { SayButton, SpokenArea, useSpoken } from "./spoken";
import type { Speech } from "./use-speech";

// A lesson leads through an entry of a language: one thing per screen, each to hear, say or solve.

type Voice = { language: Language; lexicon: Lexicon; speech: Speech };
type Outcome = PracticeAttempt["outcome"];
type StepProps<Kind extends LessonStep["kind"]> = { step: Extract<LessonStep, { kind: Kind }>; voice: Voice; foot: (main: ReactNode) => ReactNode; onNext: () => void; record: (outcome: Outcome) => void };

/** Says a sentence as soon as its screen opens, if reading aloud is on. */
function useOpening(speech: Speech, text: string | null, language: Language) {
  const { speak, stop, auto } = speech;
  useEffect(() => { if (text && auto) speak(speakable(text), language, .85); return stop; }, [text, auto, language, speak, stop]);
}

function Player({ text, voice: { speech, language } }: { text: string; voice: Voice }) {
  return <div className="vocab-listen">
    <Button type="button" className="vocab-play" size="icon" aria-label="Anhören" data-speaking={speech.speaking === text || undefined} onClick={() => speech.speak(text, language, .85)}><Volume2 aria-hidden="true" /></Button>
    <Button type="button" variant="outline" onClick={() => speech.speak(text, language, .55)}>Langsam</Button>
  </div>;
}
const bare = (word: string) => wordsInOrder(word)[0] ?? "";
/** A sentence whose words can be tapped one by one. */
function Words({ text, voice: { lexicon, language } }: { text: string; voice: Voice }) {
  return <p className="lesson-words" lang={language}>{text.split(/\s+/).map((word, index) => <span key={index}>{index > 0 && " "}{isSpoken(lexicon, bare(word)) ? <SayButton text={bare(word)} className="spoken-term">{word}</SayButton> : word}</span>)}</p>;
}
const Next = ({ onNext, label = "Weiter", outline }: { onNext: () => void; label?: string; outline?: boolean }) => <Button variant={outline ? "outline" : "default"} onClick={onNext}>{label}</Button>;

function TextStep({ step, foot, onNext, title, onOpenNote }: StepProps<"text"> & { title?: string; onOpenNote?: () => void }) {
  return <>
    <article className="sb-step">
      {title && <p className="sb-origin">{title}</p>}
      <div className="sb-text"><Markdown content={step.content} linkTerms /></div>
      {onOpenNote && <button type="button" className="sb-text-button" onClick={onOpenNote}>Ganzer Eintrag</button>}
    </article>
    {foot(<Next onNext={onNext} />)}
  </>;
}

function RepeatStep({ step: { phrase, scene, hint }, voice, foot, onNext }: StepProps<"repeat">) {
  const text = speakable(phrase.text);
  useOpening(voice.speech, text, voice.language);
  return <>
    <div className="sb-step"><p className="sb-origin">{scene || "Hören und nachsprechen"}</p>
      <Words text={phrase.text} voice={voice} /><p className="vocab-meaning">{phrase.meaning}</p>
      <Player text={text} voice={voice} />
      {hint && <p className="lesson-hint">{hint}</p>}
      <Pronounce text={text} language={voice.language} speech={voice.speech} />
    </div>
    {foot(<Next onNext={onNext} />)}
  </>;
}

function RespondStep({ step: { prompt, choices, answer, feedback }, voice, foot, onNext, record }: StepProps<"respond">) {
  const [chosen, setChosen] = useState<string | null>(null);
  const correct = chosen === answer.text;
  return <>
    <div className="sb-step"><p className="sb-origin">Was sagst du?</p>
      <h1 className="sb-prompt">{prompt}</h1>
      <div className="sb-options">{choices.map(choice => {
        const selected = chosen === choice.text;
        return <button key={choice.text} type="button" className={"sb-option" + (selected ? correct ? " is-right" : " is-wrong" : "")}
          aria-pressed={selected} disabled={correct} onClick={() => { if (!chosen) record(choice.text === answer.text ? "right" : "missed"); setChosen(choice.text); voice.speech.speak(speakable(choice.text), voice.language, .85); }}>
          <i>{selected && (correct ? <Check aria-hidden="true" /> : <X aria-hidden="true" />)}</i>
          <span><span lang={voice.language}>{choice.text}</span>{selected && <small>{choice.meaning}</small>}</span>
        </button>;
      })}</div>
      <div role="status">{chosen && <p className="lesson-hint">{correct ? <><b>Genau!</b> {feedback !== answer.meaning && feedback}</> : "Das passt hier noch nicht. Versuch es noch einmal."}</p>}</div>
    </div>
    {foot(<Button disabled={!correct} onClick={onNext}>Weiter</Button>)}
  </>;
}

function ListenStep({ step: { phrase, choices }, voice, foot, onNext, record }: StepProps<"listen">) {
  const [chosen, setChosen] = useState<string | null>(null), text = speakable(phrase.text), silent = voice.speech.missing(voice.language);
  useOpening(voice.speech, text, voice.language);
  return <>
    <div className="sb-step"><p className="sb-origin">{silent ? "Was bedeutet das?" : "Was hörst du?"}</p>
      {/* Without a voice the sentence is read instead. */}
      {(chosen || silent) && <Words text={phrase.text} voice={voice} />}
      <Player text={text} voice={voice} />
      <div className="sb-options">{choices.map(choice => { const right = choice === phrase.meaning, state = !chosen ? "" : right ? " is-right" : choice === chosen ? " is-wrong" : "";
        return <button key={choice} type="button" className={"sb-option" + state} aria-pressed={choice === chosen} disabled={!!chosen} onClick={() => { setChosen(choice); if (!silent) record(right ? "right" : "missed"); }}><i>{chosen && (right ? <Check aria-hidden="true" /> : choice === chosen && <X aria-hidden="true" />)}</i><span>{choice}</span></button>; })}</div>
      <p className="sr-only" role="status">{chosen && (chosen === phrase.meaning ? "Richtig" : `Richtig ist: ${phrase.meaning}`)}</p>
    </div>
    {foot(<Next onNext={() => { if (!chosen && !silent) record("skipped"); onNext(); }} outline={!chosen} label={chosen ? "Weiter" : "Überspringen"} />)}
  </>;
}

function BuildStep({ step: { phrase, words }, voice, foot, onNext, record }: StepProps<"build">) {
  const [used, setUsed] = useState<number[]>([]);
  const { speech, language } = voice, target = useMemo(() => wordsInOrder(phrase.text), [phrase.text]);
  const full = used.length === words.length, right = full && used.every((from, index) => words[from] === target[index]);
  function take(index: number) {
    const next = [...used, index];
    setUsed(next);
    const done = next.length === words.length && next.every((from, at) => words[from] === target[at]);
    if (next.length === words.length) record(done ? "right" : "missed");
    speech.speak(done ? speakable(phrase.text) : words[index], language, .85);
  }
  return <>
    <div className="sb-step"><p className="sb-origin">Satz bauen</p>
      <h1 className="sb-prompt">{phrase.meaning}</h1>
      <div className="lesson-line" data-state={full ? right ? "right" : "wrong" : undefined} lang={language} aria-label="Dein Satz" role="group">{used.map((from, at) => <button key={from} type="button" disabled={right} aria-label={`${words[from]} zurücklegen`} onClick={() => setUsed(used.filter((_, index) => index !== at))}>{words[from]}</button>)}</div>
      <div className="lesson-pool" lang={language}>{words.map((word, index) => <button key={index} type="button" disabled={used.includes(index)} onClick={() => take(index)}>{word}</button>)}</div>
      <p className="block-message" role="status">{full && (right ? <><b>Richtig.</b> {phrase.text}</> : "Noch nicht. Tippe ein Wort an, um es zurückzulegen.")}</p>
    </div>
    {foot(<Next onNext={() => { if (!full) record("skipped"); onNext(); }} outline={!right} label={right ? "Weiter" : "Überspringen"} />)}
  </>;
}

/** A conversation line by line: the app speaks one part, the reader the other. */
function DialogStep({ step: { lines }, voice, foot, onNext }: StepProps<"dialog">) {
  const people = useMemo(() => [...new Set(lines.map(line => line.who))], [lines]);
  const [me, setMe] = useState(people.includes("Du") ? "Du" : people[0]);
  const [at, setAt] = useState(0), [said, setSaid] = useState<Said | null>(null), [shown, setShown] = useState(false);
  const { speech, language } = voice, { speak, stop } = speech, line = lines[at] as DialogLine | undefined, mine = line?.who === me, over = !line;
  const place = useRef<HTMLDivElement>(null);
  const forward = () => { setAt(index => index + 1); setSaid(null); setShown(false); };
  // The other part is always spoken, that is the point of it; a line without a voice waits for a tap.
  useEffect(() => { if (line && !mine) speak(speakable(line.text), language, .85); return stop; }, [line, mine, language, speak, stop]);
  useEffect(() => { if (at) place.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [at, shown, said]);
  const bubble = (item: DialogLine, index: number) => <li key={index} className={item.who === me ? "is-mine" : undefined}>
    <span>{item.who === me ? "Du" : item.who.length > 1 && item.who !== "Du" ? item.who : "Gegenüber"}</span><div><SayButton text={speakable(item.text)} className="lesson-bubble">{item.text}</SayButton><small>{item.meaning}</small></div></li>;
  return <>
    <div className="sb-step"><div className="lesson-head"><p className="sb-origin">Gespräch</p>
      <Button variant="ghost" onClick={() => { setMe(people.find(who => who !== me)!); setAt(0); setSaid(null); setShown(false); }}><ArrowLeftRight size={17} aria-hidden="true" />Rollen tauschen</Button></div>
      <ol className="lesson-dialog-lines">{lines.slice(0, mine && !shown && !said ? at : at + 1).map(bubble)}</ol>
      <div ref={place} className="lesson-turn">{mine && !over && <>
        {!shown && !said && <><p className="sb-origin">Du sagst</p><p className="sb-prompt">{line.meaning}</p></>}
        {said && <SaidResult said={said} language={language} speech={speech} />}
        <Microphone language={language} label={said ? "Noch einmal" : "Sprechen"} onStart={() => setSaid(null)} onHeard={readings => setSaid({ ...compareSpeech([line.text], readings), transcript: readings[0] })} />
      </>}</div>
    </div>
    {foot(over ? <><Button variant="outline" onClick={() => setAt(0)}>Noch einmal</Button><Next onNext={onNext} /></>
      : mine && !shown && !said ? <Button variant="outline" onClick={() => { setShown(true); speak(speakable(line.text), language, .85); }}>Satz zeigen</Button>
        : at === lines.length - 1 ? <Next onNext={onNext} /> : <Button onClick={forward}>{mine ? "Weiter im Gespräch" : "Antworten"}</Button>)}
  </>;
}

/** An exercise of the entry: say or type the answer, then compare. */
function AnswerStep({ step: { instruction, prompt, solutions, open }, voice, foot, onNext, record }: StepProps<"answer">) {
  const { language, lexicon, speech } = voice, [solution] = solutions, spoken = isSpoken(lexicon, solution);
  const [typed, setTyped] = useState(""), [shown, setShown] = useState(false), [said, setSaid] = useState<Said | null>(null);
  // A pattern like „Saya tinggal di [Ort].“ has no single right sentence, so it is only shown to compare.
  const typing = shown && !said && !open ? checkTyping({ sprache: language, satz: solution, auch: solutions.slice(1) }, typed) : null;
  const good = typing && typing.verdict !== "wrong", name = LANGUAGES[language].name;
  const reveal = () => {
    const result = checkTyping({ sprache: language, satz: solution, auch: solutions.slice(1) }, typed);
    if (!open) record(!result ? "skipped" : result.verdict === "wrong" ? "missed" : "right");
    setShown(true);
    if (spoken && !hasGap(solution)) speech.speak(speakable(solution), language, .85);
  };
  return <>
    <div className="sb-step"><p className="sb-origin">{instruction || "Du bist dran"}</p>
      <h1 className="sb-prompt">{prompt}</h1>
      {!shown && <form className="vocab-form" onSubmit={event => { event.preventDefault(); reveal(); }}>
        <Input lang={language} value={typed} maxLength={300} onChange={event => setTyped(event.target.value)} aria-label={spoken ? `Auf ${name} schreiben` : "Deine Antwort"} placeholder={spoken ? `Sag es laut oder schreib es` : "Deine Antwort"} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
      </form>}
      {said && !open && <SaidResult said={said} language={language} speech={speech} />}
      {said && open && <p className="say-heard">Gehört: <span lang={language}>{said.transcript}</span></p>}
      {shown && <div className="lesson-solution">
        {typing && <p className="vocab-verdict" data-correct={!!good}>{good ? typing.verdict === "exact" ? "Richtig" : "Fast richtig" : "Vergleiche"}</p>}
        {typed.trim() && !(typing?.verdict === "exact") && <p className="vocab-typed"><span>Deine Eingabe</span>{typed}</p>}
        <p className="sb-origin">{open ? "So kann es klingen" : "Lösung"}</p>
        {solutions.map(text => <div key={text} className="vocab-line"><Words text={text} voice={voice} />{spoken && <Button type="button" className="vocab-say" size="icon" aria-label={`${text} anhören`} onClick={() => speech.speak(speakable(text), language, .85)}><Volume2 aria-hidden="true" /></Button>}</div>)}
      </div>}
      {spoken && <Microphone language={language} label={said ? "Noch einmal" : "Sprechen"} onStart={() => setSaid(null)} onHeard={readings => {
        const heard = compareSpeech(solutions, readings);
        if (!open && !shown && heard.verdict === "clear") record("right");
        setSaid({ ...heard, transcript: readings[0] }); setShown(true);
      }} />}
    </div>
    {foot(shown ? <Next onNext={onNext} /> : <Button variant={typed.trim() ? "default" : "outline"} onClick={reveal}>{typed.trim() ? "Prüfen" : "Lösung zeigen"}</Button>)}
  </>;
}

/** Speaking freely: what to do point by point, and what the microphone understood. */
export function FreeSpeech({ tasks, language }: { tasks: string[]; language: Language }) {
  const [done, setDone] = useState<number[]>([]), [parts, setParts] = useState<string[]>([]);
  return <>
    <ul className="lesson-tasks">{tasks.map((task, index) => { const ticked = done.includes(index);
      return <li key={index}><button type="button" role="checkbox" aria-checked={ticked} onClick={() => setDone(ticked ? done.filter(item => item !== index) : [...done, index])}><i>{ticked && <Check aria-hidden="true" />}</i><span>{task}</span></button></li>; })}</ul>
    <Microphone language={language} long label={parts.length ? "Weitersprechen" : "Sprechen und mitschreiben"} onHeard={readings => setParts(before => [...before, readings[0]])} />
    {parts.length > 0 && <div className="lesson-transcript"><p className="sb-origin">So wurdest du verstanden</p>{parts.map((part, index) => <p key={index} lang={language}>{part}</p>)}</div>}
  </>;
}
function FreeStep({ step, voice, foot, onNext }: StepProps<"free">) {
  return <>
    <div className="sb-step"><p className="sb-origin">Zum Abschluss</p><h1>{step.title}</h1><FreeSpeech tasks={step.tasks} language={voice.language} /></div>
    {foot(<Next onNext={onNext} />)}
  </>;
}

// Where a lesson was left. It only saves looking for the place again; what was learned is stored with the round.
const places = new Map<string, number>();

type LessonProps = { id: string; steps: LessonStep[]; title?: string; head: (done: number, position: number, total: number) => ReactNode; onDone: () => void; onOpenNote?: () => void; onAttempt?: (target: PracticeTarget, outcome: Outcome) => void };
/** One step after the other. Has to stand inside a `SpokenArea`. */
export function Lesson({ id, steps, title, head, onDone, onOpenNote, onAttempt }: LessonProps) {
  const spoken = useSpoken();
  const [position, setPosition] = useState(() => Math.min(places.get(id) ?? 0, steps.length - 1));
  const view = useRef<HTMLElement>(null), step = steps[position];
  useEffect(() => {
    places.set(id, position);
    const top = view.current?.closest(".lesson-window");
    if (top) top.scrollTo({ top: 0, behavior: "instant" }); else window.scrollTo({ top: 0, behavior: "instant" });
    view.current?.focus({ preventScroll: true });
  }, [id, position]);
  if (!spoken || !step) return null;
  const next = () => { if (position + 1 < steps.length) setPosition(position + 1); else { places.delete(id); onDone(); } };
  const foot = (main: ReactNode) => <div className="sb-round-foot">{position > 0 && <Button variant="outline" size="icon" className="lesson-back" aria-label="Zurück" onClick={() => setPosition(position - 1)}><ArrowLeft aria-hidden="true" /></Button>}{main}</div>;
  const shared = { voice: spoken, foot, onNext: next, record: (outcome: Outcome) => { if (step.target) onAttempt?.(step.target, outcome); } };
  return <section ref={view} tabIndex={-1} className="sb-station-view sb-lesson" aria-label="Lektion">
    {head(position, position + 1, steps.length)}
    <div key={position} className="lesson-step">
      {step.kind === "text" ? <TextStep step={step} {...shared} title={title} onOpenNote={onOpenNote} />
        : step.kind === "repeat" ? <RepeatStep step={step} {...shared} />
        : step.kind === "respond" ? <RespondStep step={step} {...shared} />
        : step.kind === "listen" ? <ListenStep step={step} {...shared} />
        : step.kind === "build" ? <BuildStep step={step} {...shared} />
        : step.kind === "dialog" ? <DialogStep step={step} {...shared} />
        : step.kind === "answer" ? <AnswerStep step={step} {...shared} />
        : <FreeStep step={step} {...shared} />}
    </div>
    {step.kind !== "text" && spoken.speech.missing(spoken.language) && <p className="vocab-warning" role="status">{voiceMissing(spoken.language)}</p>}
  </section>;
}

/** Opens the exercises of an entry of a language one after the other; other entries lead into their lessons. Without any it shows nothing. */
export function PracticeButton({ note }: { note: Note }) {
  const workspace = useKnowledge()?.workspace, language = workspace ? languageOf(workspace, note.topicId) : null, lexicon = workspace && language ? lexiconFor(workspace, language) : null;
  const steps = useMemo(() => lexicon ? lessonSteps(noteSections(note), lexicon).filter(isPractice) : [], [note, lexicon]);
  const [open, setOpen] = useState(false), [finished, setFinished] = useState(false);
  if (!steps.length) return <LessonButton note={note} />;
  return <Dialog open={open} onOpenChange={next => { setOpen(next); if (next) setFinished(false); }}>
    <Button onClick={() => { setFinished(false); setOpen(true); }}>Geführt üben <em>{Math.max(1, Math.round(practiceMinutes(steps)))} Min.</em></Button>
    <DialogContent className="lesson-window" showCloseButton={false} onOpenAutoFocus={event => event.preventDefault()}>
      <DialogTitle className="sr-only">Geführt üben: {note.title}</DialogTitle><DialogDescription className="sr-only">Hören, nachsprechen und die Aufgaben dieses Eintrags Schritt für Schritt lösen.</DialogDescription>
      <SpokenArea topicId={note.topicId}>
        {finished ? <div className="sb-station-view"><div className="sb-finish"><span className="sb-finish-mark is-language"><Check aria-hidden="true" /></span><h1>Geschafft</h1><p>{note.title}</p></div><div className="sb-round-foot"><Button autoFocus onClick={() => setOpen(false)}>Fertig</Button></div></div>
          : <Lesson id={`note:${note.id}`} steps={steps} onDone={() => setFinished(true)} head={(done, position, total) => <div className="sb-round-head">
            <DialogClose asChild><Button variant="ghost" size="icon" aria-label="Übung schließen"><X aria-hidden="true" /></Button></DialogClose>
            <div className="lesson-bar" role="progressbar" aria-label="Fortschritt" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}><i style={{ width: `${done / total * 100}%` }} /></div>
            <span className="sb-round-count">{position}/{total}</span>
          </div>} />}
      </SpokenArea>
    </DialogContent>
  </Dialog>;
}
