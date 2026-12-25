"use client";
import type { RefObject } from "react";
import { BookOpen, Check, Headphones, Mic, PencilLine, RotateCcw, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { checkTyping, EXERCISES, LANGUAGES, markMissing, type Exercise, type Vocabulary } from "@/lib/brain/vocabulary";
import { Pronounce } from "./pronounce";
import type { Speech } from "./use-speech";

const icons = { verstehen: BookOpen, sprechen: Mic, hoeren: Headphones, schreiben: PencilLine } as const;
const verdicts = { exact: "Richtig", accents: "Richtig, bis auf die Akzente", close: "Fast, schau auf die markierte Stelle", wrong: "Noch nicht" } as const;

function SayButton({ vocabulary, speech, text = vocabulary.satz }: { vocabulary: Vocabulary; speech: Speech; text?: string }) {
  return <Button type="button" className="vocab-say" size="icon" aria-label="Anhören" onClick={() => speech.speak(text, vocabulary.sprache)}><Volume2 aria-hidden="true" /></Button>;
}
function MissingVoice({ vocabulary, speech }: { vocabulary: Vocabulary; speech: Speech }) {
  return speech.missing(vocabulary.sprache) ? <p className="vocab-warning" role="status">Auf diesem Gerät fehlt eine {LANGUAGES[vocabulary.sprache].voice} Stimme.</p> : null;
}

export function VocabularyFront({ question, vocabulary, exercise, revealed, typed, onType, onSubmit, onChooseExercise, onRead, speech, disabled, inputRef }: {
  question: string; vocabulary: Vocabulary; exercise: Exercise; revealed: boolean; typed: string; onType: (value: string) => void; onSubmit: () => void;
  onChooseExercise: () => void; onRead: () => void; speech: Speech; disabled: boolean; inputRef: RefObject<HTMLInputElement | null>;
}) {
  const Icon = icons[exercise];
  const language = LANGUAGES[vocabulary.sprache];
  function insert(char: string) {
    const input = inputRef.current;
    const from = input?.selectionStart ?? typed.length, to = input?.selectionEnd ?? typed.length;
    onType(typed.slice(0, from) + char + typed.slice(to));
    requestAnimationFrame(() => { input?.focus(); input?.setSelectionRange(from + char.length, from + char.length); });
  }
  return <div className="vocab-front">
    <button type="button" className="vocab-mode" aria-label={`Übungsart: ${EXERCISES[exercise].title}. Ändern`} onClick={onChooseExercise}><Icon size={18} aria-hidden="true" />{EXERCISES[exercise].title}</button>
    {exercise === "hoeren" ? !revealed && <>
      <div className="vocab-listen">
        <Button type="button" className="vocab-play" size="icon" aria-label="Satz anhören" onClick={() => speech.speak(vocabulary.satz, vocabulary.sprache)}><Volume2 aria-hidden="true" /></Button>
        <Button type="button" variant="outline" onClick={() => speech.speak(vocabulary.satz, vocabulary.sprache, .6)}>Langsam</Button>
      </div>
      <Button type="button" variant="ghost" className="vocab-read" onClick={onRead}>Stattdessen lesen</Button>
    </> : exercise === "verstehen" ? <div className="vocab-line"><p className="vocab-prompt" lang={vocabulary.sprache}>{vocabulary.satz}</p>{revealed && <SayButton vocabulary={vocabulary} speech={speech} />}</div>
      : <>{vocabulary.situation && <p className="vocab-situation">{vocabulary.situation}</p>}<p className="vocab-prompt">{question}</p></>}
    {exercise === "schreiben" && !revealed && <form className="vocab-form" onSubmit={event => { event.preventDefault(); onSubmit(); }}>
      <Input ref={inputRef} lang={vocabulary.sprache} value={typed} maxLength={300} disabled={disabled} onChange={event => onType(event.target.value)}
        aria-label={`Auf ${language.name} schreiben`} placeholder={`Auf ${language.name}`} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
      {language.accents && <div className="vocab-keys" role="group" aria-label="Sonderzeichen">{Array.from(language.accents, char => <button type="button" key={char} disabled={disabled} onClick={() => insert(char)}>{char}</button>)}</div>}
    </form>}
  </div>;
}

export function VocabularyBack({ question, vocabulary, exercise, typed, speech }: { question: string; vocabulary: Vocabulary; exercise: Exercise; typed: string; speech: Speech }) {
  const result = exercise === "schreiben" ? checkTyping(vocabulary, typed) : null;
  const solution = result?.solution ?? vocabulary.satz;
  const meaning = vocabulary.bedeutung ?? question;
  const marked = result?.verdict === "accents" || result?.verdict === "close";
  const good = result && result.verdict !== "wrong";
  return <div className="vocab-back">
    {result && <p className="vocab-verdict" data-correct={!!good}>{good ? <Check size={20} aria-hidden="true" /> : <RotateCcw size={20} aria-hidden="true" />}{verdicts[result.verdict]}</p>}
    {exercise === "verstehen" ? <p className="vocab-solution">{meaning}</p> : <>
      <div className="vocab-line"><p className="vocab-solution" lang={vocabulary.sprache}>{marked ? markMissing(solution, typed).map((part, index) => part.missing ? <u key={index}>{part.text}</u> : part.text) : solution}</p><SayButton vocabulary={vocabulary} speech={speech} text={solution} /></div>
      <p className="vocab-meaning">{meaning}</p>
    </>}
    {result && result.verdict !== "exact" && <p className="vocab-typed"><span>Deine Eingabe</span>{typed}</p>}
    {!!vocabulary.woerter?.length && <ul className="vocab-words" aria-label="Wort für Wort">{vocabulary.woerter.map(([word, meaning], index) => <li key={index}><button type="button" onClick={() => speech.speak(word, vocabulary.sprache, .8)}><strong lang={vocabulary.sprache}>{word}</strong><span>{meaning}</span></button></li>)}</ul>}
    {vocabulary.hinweis && <p className="vocab-hint">{vocabulary.hinweis}</p>}
    <Pronounce text={solution} language={vocabulary.sprache} speech={speech} />
    <MissingVoice vocabulary={vocabulary} speech={speech} />
  </div>;
}

export function ExerciseChoices({ exercise, vocabulary, speech, onChoose }: { exercise: Exercise; vocabulary: Vocabulary; speech: Speech; onChoose: (exercise: Exercise) => void }) {
  const voiceless = speech.missing(vocabulary.sprache);
  return <>
    <div className="study-menu-group" role="group" aria-label="Übungsart"><h3>Übungsart</h3>{(Object.keys(EXERCISES) as Exercise[]).map(item => {
      const Icon = icons[item];
      return <button type="button" key={item} aria-pressed={item === exercise} disabled={item === "hoeren" && voiceless} onClick={() => onChoose(item)}><Icon size={19} aria-hidden="true" /><span>{EXERCISES[item].title}<small>{EXERCISES[item].text}</small></span>{item === exercise && <Check size={18} aria-hidden="true" />}</button>;
    })}</div>
    <div className="study-menu-group" role="group" aria-label="Ton"><h3>Ton</h3>
      <button type="button" aria-pressed={speech.auto} onClick={() => speech.setAuto(!speech.auto)}><Volume2 size={19} aria-hidden="true" /><span>Beim Aufdecken vorlesen</span>{speech.auto && <Check size={18} aria-hidden="true" />}</button>
      <p>{voiceless ? `Auf diesem Gerät fehlt eine ${LANGUAGES[vocabulary.sprache].voice} Stimme.` : speech.voiceName(vocabulary.sprache) ? `Stimme: ${speech.voiceName(vocabulary.sprache)}` : "Stimme deines Geräts"}</p>
    </div>
  </>;
}
