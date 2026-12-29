"use client";
import { Children, createContext, useContext, type ReactNode } from "react";
import { linkGlossaryTerms, mentionSentence, type Glossary, type TreeNode } from "@/lib/brain/glossary";

export type Mention = { title: string; sentence: string };
export type GlossaryApi = { glossary: Glossary; everySection?: boolean; open: (noteId: string, term: string, origin?: HTMLElement, mention?: Mention) => void };

export function mentionAt(origin: HTMLElement, title: string): Mention | undefined {
  const paragraph = origin.closest("p, li, td");
  if (!paragraph) return;
  const range = document.createRange();
  range.selectNodeContents(paragraph);
  range.setEndBefore(origin);
  const sentence = mentionSentence(paragraph.textContent ?? "", range.toString().length);
  if (sentence && sentence !== origin.textContent) return { title, sentence };
}

export function MentionQuote({ mention }: { mention: Mention }) {
  return <blockquote className="mention-quote"><small>Aus „{mention.title}“</small>{mention.sentence}</blockquote>;
}
export const GlossaryContext = createContext<GlossaryApi | null>(null);
export const useGlossary = () => useContext(GlossaryContext);

export function rehypeGlossary({ glossary, skipNoteId, everySection }: { glossary: Glossary; skipNoteId: string | null; everySection?: boolean }) {
  return (tree: unknown) => linkGlossaryTerms(tree as TreeNode, glossary, skipNoteId, everySection);
}

export function GlossaryTerm({ node, children, ...props }: { node?: { properties?: Record<string, unknown> }; children?: ReactNode; "data-note-id"?: string; "data-term"?: string }) {
  const glossary = useGlossary();
  const noteId = String(props["data-note-id"] ?? node?.properties?.dataNoteId ?? "");
  if (!glossary || !noteId) return <>{children}</>;
  const term = String(props["data-term"] ?? node?.properties?.dataTerm ?? Children.toArray(children).filter(child => typeof child === "string").join(""));
  return <button type="button" className="glossary-term" aria-haspopup="dialog" title="Abbildung und Kurzbeschreibung ansehen"
    onClick={event => { event.stopPropagation(); glossary.open(noteId, term, event.currentTarget); }}>{children}</button>;
}
