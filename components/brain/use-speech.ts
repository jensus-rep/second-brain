"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { LANGUAGES, type Language } from "@/lib/brain/vocabulary";

const AUTO_KEY = "second-brain-read-aloud";
const synthesis = () => typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;

function voiceFor(voices: SpeechSynthesisVoice[], language: Language) {
  const code = LANGUAGES[language].code;
  const matching = voices.filter(voice => voice.lang.replace("_", "-").toLowerCase().split("-")[0] === language);
  return matching.find(voice => /natural|premium|enhanced|google/i.test(voice.name))
    ?? matching.find(voice => voice.lang.replace("_", "-") === code) ?? matching[0];
}

const listeners = new Set<() => void>();
let readAloud: boolean | null = null;
const readAloudSetting = () => {
  if (readAloud === null) { try { readAloud = localStorage.getItem(AUTO_KEY) !== "off"; } catch { readAloud = true; } }
  return readAloud;
};
function setReadAloud(value: boolean) {
  readAloud = value;
  try { localStorage.setItem(AUTO_KEY, value ? "on" : "off"); } catch { /* The setting then lasts until the page closes. */ }
  listeners.forEach(listener => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** Reads sentences with a voice of the device; nothing leaves the browser through this code. */
export function useSpeech() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [failed, setFailed] = useState<Language[]>([]);
  const auto = useSyncExternalStore(subscribe, readAloudSetting, () => true);
  useEffect(() => {
    const synth = synthesis();
    if (!synth) return;
    const load = () => setVoices(synth.getVoices());
    load();
    synth.addEventListener?.("voiceschanged", load);
    return () => { synth.removeEventListener?.("voiceschanged", load); synth.cancel(); };
  }, []);
  const fail = useCallback((language: Language) => setFailed(current => current.includes(language) ? current : [...current, language]), []);
  const speak = useCallback((text: string, language: Language, rate = .95) => {
    const synth = synthesis();
    if (!synth) { fail(language); return; }
    // Some browsers fill the list late, so ask again at the moment of speaking.
    const available = synth.getVoices();
    const voice = voiceFor(available, language);
    if (available.length && !voice) { fail(language); return; }
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/\s*…\s*/g, " "));
    utterance.lang = LANGUAGES[language].code;
    utterance.rate = rate;
    if (voice) utterance.voice = voice;
    utterance.onstart = () => setFailed(current => current.includes(language) ? current.filter(item => item !== language) : current);
    utterance.onerror = event => { if (event.error !== "interrupted" && event.error !== "canceled" && event.error !== "not-allowed") fail(language); };
    synth.speak(utterance);
  }, [fail]);
  const stop = useCallback(() => synthesis()?.cancel(), []);
  const missing = useCallback((language: Language) => failed.includes(language) || voices.length > 0 && !voiceFor(voices, language), [failed, voices]);
  const voiceName = useCallback((language: Language) => voiceFor(voices, language)?.name ?? null, [voices]);
  return { speak, stop, missing, voiceName, auto, setAuto: setReadAloud };
}
export type Speech = ReturnType<typeof useSpeech>;
