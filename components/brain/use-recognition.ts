"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LANGUAGES, type Language } from "@/lib/brain/vocabulary";

// Listens through the speech recognition of the browser. Chrome sends the recording to Google for that,
// so nothing is recorded before the user agreed once on this device. The app itself keeps no sound.

type Result = { isFinal: boolean; length: number; [index: number]: { transcript: string } };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number; processLocally?: boolean;
  onresult: ((event: { resultIndex: number; results: { length: number; [index: number]: Result } }) => void) | null;
  onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null;
  start: () => void; abort: () => void; stop: () => void;
};
type RecognitionClass = { new (): Recognition; available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string> };
const recognitionClass = () => {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
};

const CONSENT = "second-brain-microphone";
const listeners = new Set<() => void>();
let agreed: boolean | null = null;
const readAgreed = () => {
  if (agreed === null) { try { agreed = localStorage.getItem(CONSENT) === "on"; } catch { agreed = false; } }
  return agreed;
};
function agree() {
  agreed = true;
  try { localStorage.setItem(CONSENT, "on"); } catch { /* The answer then lasts until the page closes. */ }
  listeners.forEach(listener => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const never = () => () => {};

const PROBLEMS: Record<string, string> = {
  "not-allowed": "Das Mikrofon ist für diese Seite gesperrt. Du kannst es neben der Adresse freigeben.",
  "service-not-allowed": "Die Spracherkennung ist in diesem Browser gesperrt.",
  "audio-capture": "Es wurde kein Mikrofon gefunden.",
  "no-speech": "Es war nichts zu hören. Versuch es noch einmal.",
  "language-not-supported": "Diese Sprache versteht der Browser noch nicht.",
  network: "Die Spracherkennung ist gerade nicht erreichbar.",
};

export function useRecognition(language: Language) {
  const supported = useSyncExternalStore(never, () => !!recognitionClass(), () => false);
  const allowed = useSyncExternalStore(subscribe, readAgreed, () => false);
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState("");
  const [problem, setProblem] = useState("");
  const current = useRef<Recognition | null>(null);
  const turn = useRef(0);
  const abort = useCallback(() => { turn.current++; const recognition = current.current; current.current = null; recognition?.abort(); }, []);
  useEffect(() => abort, [abort]);

  /** Hears one sentence, or everything until `stop` with `long`. `onHeard` gets the readings of what was said. */
  const start = useCallback(async (onHeard: (readings: string[]) => void, long = false) => {
    const Recognition = recognitionClass();
    if (!Recognition) return;
    abort();
    window.speechSynthesis?.cancel();
    const own = turn.current, code = LANGUAGES[language].code, recognition = new Recognition();
    setProblem(""); setPartial(""); setListening(true);
    // Where the browser can do it on the device, the recording stays there.
    const local = await Recognition.available?.({ langs: [code], processLocally: true }).catch(() => "unavailable");
    if (own !== turn.current) return;
    if (local === "available") recognition.processLocally = true;
    Object.assign(recognition, { lang: code, continuous: long, interimResults: true, maxAlternatives: long ? 1 : 5 });
    let heard: string[] = [];
    recognition.onresult = event => {
      const results = Array.from({ length: event.results.length }, (_, index) => event.results[index]);
      setPartial(results.map(result => result[0].transcript.trim()).join(" "));
      const final = results.filter(result => result.isFinal);
      if (final.length) heard = long ? [final.map(result => result[0].transcript.trim()).join(" ")] : Array.from({ length: final[0].length }, (_, index) => final[0][index].transcript);
    };
    recognition.onerror = event => { if (own === turn.current && event.error !== "aborted") setProblem(PROBLEMS[event.error] ?? "Das hat nicht geklappt. Versuch es noch einmal."); };
    recognition.onend = () => {
      if (own !== turn.current) return;
      current.current = null; setListening(false); setPartial("");
      if (heard.length) onHeard(heard);
    };
    current.current = recognition;
    try { recognition.start(); } catch { current.current = null; setListening(false); setProblem("Das hat nicht geklappt. Versuch es noch einmal."); }
  }, [language, abort]);
  const stop = useCallback(() => { if (current.current) current.current.stop(); else { turn.current++; setListening(false); } }, []);
  return { supported, allowed, agree, listening, partial, problem, start, stop };
}
