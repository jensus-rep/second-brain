"use client";
import { useState } from "react";
import { Check, Mic, RotateCcw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { compareSpeech, type Heard } from "@/lib/brain/lesson";
import { LANGUAGES, type Language } from "@/lib/brain/vocabulary";
import type { Speech } from "./use-speech";
import { useRecognition } from "./use-recognition";

const VERDICTS = { clear: "Gut verstanden", close: "Fast verstanden", unclear: "Noch nicht verstanden" } as const;
export type Said = Heard & { transcript: string };

/** Asks once whether the microphone may be used, and says where the recording goes. */
function Consent({ onAgree, onClose }: { onAgree: () => void; onClose: () => void }) {
  return <div className="say-consent" role="group" aria-label="Mikrofon verwenden">
    <p>Dein Browser wandelt die Aufnahme in Text um. Chrome schickt sie dafür an Google, sofern er es nicht auf dem Gerät kann. Second Brain speichert keinen Ton.</p>
    <div><Button onClick={onAgree}>Mikrofon verwenden</Button><Button variant="outline" onClick={onClose}>Ohne Mikrofon</Button></div>
  </div>;
}

/** The microphone: listens to one sentence, or with `long` until it is stopped. Nothing shows where the browser cannot listen. */
export function Microphone({ language, label = "Sprechen", long = false, onStart, onHeard }: { language: Language; label?: string; long?: boolean; onStart?: () => void; onHeard: (readings: string[]) => void }) {
  const { supported, allowed, agree, listening, partial, problem, start, stop } = useRecognition(language);
  const [asking, setAsking] = useState(false);
  if (!supported) return null;
  const listen = () => { onStart?.(); void start(onHeard, long); };
  if (asking) return <Consent onAgree={() => { agree(); setAsking(false); listen(); }} onClose={() => setAsking(false)} />;
  return <div className="say-mic">
    <button type="button" className="say-button" data-listening={listening || undefined} onClick={() => listening ? stop() : allowed ? listen() : setAsking(true)}>
      <i>{listening ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}</i><span>{listening ? "Fertig" : label}</span>
    </button>
    <p role="status">{listening ? partial || "Ich höre zu …" : problem}</p>
  </div>;
}

/** What was understood, word by word; a missed word can be heard again slowly. */
export function SaidResult({ said, language, speech }: { said: Said; language: Language; speech: Speech }) {
  const good = said.verdict === "clear";
  return <div className="say-result">
    <p className="vocab-verdict" data-correct={good} role="status">{good ? <Check size={20} aria-hidden="true" /> : <RotateCcw size={20} aria-hidden="true" />}{VERDICTS[said.verdict]}</p>
    <p className="say-words" lang={language}>{said.words.map(({ text, heard }, index) => <button key={index} type="button" className={heard ? undefined : "is-missed"} aria-label={`${text}${heard ? "" : ", nicht verstanden"}. Langsam anhören`} onClick={() => speech.speak(text, language, .6)}>{text}</button>)}</p>
    {!good && <p className="say-heard">Gehört: <span lang={language}>{said.transcript}</span></p>}
  </div>;
}

/** Says a sentence and shows which words came across. */
export function Pronounce({ text, language, speech, label = "Nachsprechen" }: { text: string; language: Language; speech: Speech; label?: string }) {
  const [said, setSaid] = useState<Said | null>(null);
  return <div className="say">
    {said && <SaidResult said={said} language={language} speech={speech} />}
    <Microphone language={language} label={said ? "Noch einmal" : label} onStart={() => setSaid(null)} onHeard={readings => setSaid({ ...compareSpeech([text], readings), transcript: readings[0] })} />
  </div>;
}
export const voiceMissing = (language: Language) => `Auf diesem Gerät fehlt eine ${LANGUAGES[language].voice} Stimme.`;
