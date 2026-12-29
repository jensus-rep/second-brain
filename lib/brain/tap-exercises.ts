import type { Flashcard, Note, Workspace } from "./model.ts";
import { guideAid, keyedChoice, type SectionExercise } from "./guide-exercises.ts";
import { noteSections } from "./note-sections.ts";
import { questionNoteIds } from "./quiz-content.ts";
import { plainText } from "./search-all.ts";
import { shuffled } from "./lesson.ts";
import { vocabularyOf } from "./vocabulary.ts";

type Choice = Extract<SectionExercise, { kind: "choice" }>;
export type TapExercise = Choice
  | { kind: "gap"; sentence: string; options: string[]; answer: string }
  | { kind: "order"; pieces: string[]; options: string[] }
  | { kind: "recall"; prompt: string; reference: string };

const clean = (line: string) => line.length <= 190 && !/https?:|___|[{}|]|^\d+[.)]\s|^(\w[.):]\s)|[?]$/u.test(line);
const term = /(?<![\p{L}\d-])\p{Lu}[\p{L}-]{3,}(?![\p{L}\d-])/gu;
const filler = /^(?:Dieser?|Diesen|Dieses|Dabei|Damit|Denn|Durch|Eine[nrms]?|Wenn|Welche[rns]?|Beispiel|Unter|Ohne|Aber|Auch|Dazu|Beim|Nach|Dann|Daher|Hier|Weil|Jede[rns]?|Deine|Aufgabe|Erkläre|Schreibe|Beschreibe|Nenne|Warum|Über|Oder|Wird|Sind|Haben)$/u;

// Only the original wording is checked. Other words are from the same material.
function gapTask(gap: string, answer: string, text: string): TapExercise | undefined {
  if (!gap || !clean(gap.replace("____", answer)) || gap.split("____").length !== 2 || filler.test(answer)) return;
  const pool = new Set<string>();
  for (const word of text.match(term) ?? []) {
    if (word.toLowerCase() !== answer.toLowerCase() && !filler.test(word) && !gap.includes(word) && word.length <= 28) pool.add(word);
  }
  const others = [...pool].sort((a, b) => Math.abs(a.length - answer.length) - Math.abs(b.length - answer.length)).slice(0, 2);
  if (others.length) return { kind: "gap", sentence: gap, answer, options: shuffled([answer, ...others], gap) };
}

// Three or four short chunks fit under a thumb. Never grade an invented paraphrase.
function orderTask(text: string, avoid: string): TapExercise | undefined {
  for (const line of text.split(/(?<=[.!?])\s+|\n+/).map(item => item.trim())) {
    if (!clean(line) || line === avoid || line.length > 140 || !/[.!]$/.test(line)) continue;
    const words = line.split(/\s+/);
    if (words.length < 5 || words.length > 18) continue;
    const count = words.length >= 10 ? 4 : 3;
    const pieces = Array.from({ length: count }, (_, i) =>
      words.slice(Math.round(i * words.length / count), Math.round((i + 1) * words.length / count)).join(" "));
    if (new Set(pieces).size !== count) continue;
    const options = shuffled(pieces, line);
    if (options.every((part, i) => part === pieces[i])) options.push(options.shift()!);
    return { kind: "order", pieces, options };
  }
}

export function passageTasks(note: Note, sectionKey: string, applying: boolean) {
  const aid = guideAid(note, sectionKey, applying);
  const gap = gapTask(aid.gap, aid.answer, [aid.text, note.summary, note.title].join(" "));
  const text = applying ? [plainText(note.summary), aid.text].join("\n") : aid.text;
  const order = orderTask(text, gap ? aid.gap.replace("____", aid.answer) : "");
  const recall: TapExercise = { kind: "recall", prompt: "Was ist die Kernaussage dieses Abschnitts?", reference: aid.summary || note.summary || note.title };
  return { aid, gap, order, recall };
}

export function entryExercises(questions: Workspace["quizQuestions"], note: Note, cards: Flashcard[]): TapExercise[] {
  const linked = questions.find(q => questionNoteIds(q).includes(note.id));
  const keyed = cards.map(card => keyedChoice(card.question, card.answer)).find(task => task !== undefined);
  const { gap, order, recall } = passageTasks(note, noteSections(note)[0]?.key ?? "", true);
  const tasks: TapExercise[] = [];
  if (linked) tasks.push({ kind: "choice", task: linked });
  if (gap) tasks.push(gap);
  if (keyed && keyed.task.prompt !== linked?.prompt) tasks.push(keyed);
  if (order && tasks.length < 3) tasks.push(order);
  if (cards.length && tasks.length < 3) {
    const card = cards[0];
    if (!keyedChoice(card.question, card.answer)) tasks.push({
      kind: "recall", prompt: card.question, reference: vocabularyOf(card)?.satz ?? card.answer,
    });
  }
  return tasks.length ? tasks : [recall];
}
