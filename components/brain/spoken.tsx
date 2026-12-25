"use client";
import { createContext, useContext, useId, useMemo, useState, type ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { glosses } from "@/lib/brain/lesson";
import { languageOf, lexiconFor, translate, type Lexicon } from "@/lib/brain/spoken";
import type { Language } from "@/lib/brain/vocabulary";
import { useKnowledge } from "./knowledge-context";
import { useSpeech, type Speech } from "./use-speech";

/** In an entry of a language its words can be heard, in the text and in the drawings. */
type Spoken = { language: Language; lexicon: Lexicon; speech: Speech; active: string | null; setActive: (id: string | null) => void };
const SpokenContext = createContext<Spoken | null>(null);
export const useSpoken = () => useContext(SpokenContext);
// Texts and drawings only need the words. With the voice they would be built anew at every sound.
const LexiconContext = createContext<Lexicon | null>(null);
export const useLexicon = () => useContext(LexiconContext);

/** Gives everything inside a voice if the folder belongs to a language; otherwise nothing changes. */
export function SpokenArea({ topicId, children }: { topicId: string | null | undefined; children: ReactNode }) {
  const workspace = useKnowledge()?.workspace;
  const language = workspace ? languageOf(workspace, topicId) : null, lexicon = workspace && language ? lexiconFor(workspace, language) : null;
  return lexicon ? <Voice lexicon={lexicon}>{children}</Voice> : <>{children}</>;
}
function Voice({ lexicon, children }: { lexicon: Lexicon; children: ReactNode }) {
  const speech = useSpeech(), [active, setActive] = useState<string | null>(null);
  const value = useMemo(() => ({ language: lexicon.language, lexicon, speech, active, setActive }), [lexicon, speech, active]);
  return <LexiconContext.Provider value={lexicon}><SpokenContext.Provider value={value}><TooltipProvider>{children}</TooltipProvider></SpokenContext.Provider></LexiconContext.Provider>;
}

/** What a phrase means: as a whole, or word by word if every word is known. */
export function explain(lexicon: Lexicon, text: string): string | null {
  const whole = translate(lexicon, text);
  if (whole) return whole;
  const words = glosses(lexicon, text);
  return words.length > 1 && words.length <= 6 && words.every(([, meaning]) => meaning) ? words.map(([word, meaning]) => `${word}: ${meaning}`).join(" · ") : null;
}

/** Says its text and shows what it means. */
export function SayButton({ text, className, style, children }: { text: string; className: string; style?: React.CSSProperties; children?: ReactNode }) {
  const id = useId(), spoken = useSpoken()!, { lexicon, language, speech, active, setActive } = spoken;
  const meaning = explain(lexicon, text), missing = speech.missing(language), open = active === id;
  const hint = [meaning, missing && "Auf diesem Gerät fehlt eine Stimme für diese Sprache."].filter(Boolean).join(" ");
  return <Tooltip open={open && !!hint} onOpenChange={next => { if (!next && open) setActive(null); }}>
    <TooltipTrigger asChild>
      <button type="button" className={className} style={style} lang={children ? language : undefined} aria-label={children ? undefined : `${text} anhören`} data-speaking={speech.speaking === text || undefined}
        // The tooltip would close on the press that asks for it.
        // Hovering must not open it either: that opening comes late and would close the one asked for.
        onPointerMove={event => event.preventDefault()}
        onPointerDown={event => event.preventDefault()}
        onClick={event => { event.preventDefault(); event.stopPropagation(); setActive(id); speech.speak(text, language, .85); }}>{children}</button>
    </TooltipTrigger>
    <TooltipContent className="translation-tooltip" sideOffset={7} collisionPadding={12} lang="de" onEscapeKeyDown={event => event.stopPropagation()}>{hint}</TooltipContent>
  </Tooltip>;
}

/** A word of the language in the running text. */
export function SpokenTerm({ node, children }: { node?: { properties?: Record<string, unknown> }; children?: ReactNode }) {
  const spoken = useSpoken(), text = String(node?.properties?.dataText ?? "");
  return spoken && text ? <SayButton text={text} className="spoken-term">{children}</SayButton> : <>{children}</>;
}
