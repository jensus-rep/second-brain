"use client";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { LANGUAGES, type Vocabulary } from "@/lib/brain/vocabulary";

const lines = (value: string) => value.split("\n").map(line => line.trim()).filter(Boolean);
function parseWords(value: string): [string, string][] {
  return lines(value).flatMap(line => {
    const at = line.indexOf("=");
    const word = line.slice(0, at).trim().slice(0, 300), meaning = line.slice(at + 1).trim().slice(0, 300);
    return at > 0 && word && meaning ? [[word, meaning] as [string, string]] : [];
  }).slice(0, 14);
}

export function VocabularyFields({ question, onQuestion, vocabulary, onChange }: { question: string; onQuestion: (value: string) => void; vocabulary: Vocabulary; onChange: (value: Vocabulary) => void }) {
  // Unfinished lines stay in the text while only complete ones reach the card.
  const [words, setWords] = useState(() => (vocabulary.woerter ?? []).map(pair => pair.join(" = ")).join("\n"));
  const [others, setOthers] = useState(() => (vocabulary.auch ?? []).join("\n"));
  const language = LANGUAGES[vocabulary.sprache].name;
  const field = (name: "bedeutung" | "situation" | "hinweis", label: string) => <label className="field"><span>{label}</span><Input value={vocabulary[name] ?? ""} maxLength={300} onChange={event => onChange({ ...vocabulary, [name]: event.target.value || undefined })} /></label>;
  return <>
    <label className="field"><span>Deutsch</span><Input autoFocus value={question} maxLength={300} onChange={event => onQuestion(event.target.value)} /></label>
    <label className="field"><span>{language}</span><Input lang={vocabulary.sprache} value={vocabulary.satz} maxLength={300} onChange={event => onChange({ ...vocabulary, satz: event.target.value })} /></label>
    {field("situation", "Situation (optional)")}
    {field("bedeutung", "Genauere Bedeutung (optional)")}
    {field("hinweis", "Hinweis (optional)")}
    <label className="field"><span>Wort für Wort, je Zeile „Wort = Bedeutung“ (optional)</span><Textarea rows={4} value={words} onChange={event => { setWords(event.target.value); onChange({ ...vocabulary, woerter: parseWords(event.target.value) }); }} /></label>
    <label className="field"><span>Auch richtig, je Zeile ein Satz (optional)</span><Textarea rows={2} lang={vocabulary.sprache} value={others} onChange={event => { setOthers(event.target.value); onChange({ ...vocabulary, auch: lines(event.target.value).map(line => line.slice(0, 300)).slice(0, 6) }); }} /></label>
  </>;
}
