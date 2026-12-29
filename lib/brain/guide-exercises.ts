import { referenceAnswer } from "./answer-comparison.ts";
import { practiceProse } from "./entry-practice.ts";
import { parseFlashcardChoices } from "./flashcard-choices.ts";
import { guidePosition, guideTask } from "./guided-reading.ts";
import type { Note, QuizQuestion, Workspace } from "./model.ts";
import { noteSections } from "./note-sections.ts";
import { questionNoteIds } from "./quiz-content.ts";
import { plainText } from "./search-all.ts";
import { vocabularyOf } from "./vocabulary.ts";

type Choice = Pick<QuizQuestion, "prompt" | "options" | "correctOptionIds" | "explanation">;
type Pair = { question: string; answer: string };
export type SectionExercise = { kind: "choice"; task: Choice } | { kind: "pairs"; pairs: Pair[] };

const words = (text: string) => new Set(plainText(text).toLocaleLowerCase("de").match(/[\p{L}\d-]{5,}/gu) ?? []);
const overlap = (left: Set<string>, right: Set<string>) => [...left].filter(word => right.has(word)).length;

export function keyedChoice(question: string, answer: string): Extract<SectionExercise, { kind: "choice" }> | undefined {
  const parsed = parseFlashcardChoices(question, answer);
  if (!parsed?.correctIds?.length || !parsed.prompt.trim()) return;
  return { kind: "choice", task: {
    prompt: [parsed.prompt, parsed.suffix].filter(Boolean).join("\n\n"),
    options: parsed.choices.map(option => ({ id: option.id, text: option.content, feedback: "" })),
    correctOptionIds: parsed.correctIds, explanation: answer,
  } };
}

/** Use only authored links and answer keys. Assign each quiz to its closest section once. */
export function sectionExercise(workspace: Workspace, note: Note): SectionExercise | undefined {
  const { progress, sections, index } = guidePosition(workspace, note);
  if (progress.phase !== "check") return;
  const passages = sections.map(section => words(practiceProse(section.content)));
  const linked = workspace.quizQuestions.filter(item => questionNoteIds(item).includes(note.id));
  const matches = linked.flatMap(task => {
    const terms = words(task.concept + " " + task.prompt);
    const scores = passages.map(passage => overlap(terms, passage));
    const best = Math.max(...scores);
    if (sections.length > 1 && (!best || scores.indexOf(best) !== index)) return [];
    return [{ task, score: best }];
  }).sort((a, b) => b.score - a.score || a.task.difficulty - b.task.difficulty);
  if (matches.length) return { kind: "choice", task: matches[0].task };

  const task = guideTask(workspace, note);
  const choice = keyedChoice(task.question, task.answer);
  if (choice) return choice;

  const pairs: Pair[] = [];
  for (const card of workspace.cards) {
    if (card.noteId !== note.id) continue;
    const question = plainText(card.question), answer = vocabularyOf(card)?.satz ?? plainText(card.answer);
    if (!question || question.length > 110 || !answer || answer.length > 90 || parseFlashcardChoices(card.question, card.answer)) continue;
    if (sections.length > 1 && !overlap(words(question + " " + answer), passages[index])) continue;
    if (pairs.some(pair => pair.question === question || pair.answer === answer)) continue;
    pairs.push({ question, answer });
    if (pairs.length === 3) break;
  }
  if (pairs.length > 1) return { kind: "pairs", pairs };
}

/** Short help and a second retrieval prompt come from the entry itself. */
export function guideAid(note: Note, sectionKey: string, applying: boolean) {
  const section = noteSections(note).find(item => item.key === sectionKey);
  const paragraphs = practiceProse(section?.content ?? note.content)
    .replace(/^#{1,6}\s+((?:Praxis|Fall)?Beispiel)\s*\n+/gim, "$1: ")
    .split(/\n\s*\n/).map(part => plainText(part.replace(/^#{1,6}\s+.*$/gm, ""))).filter(Boolean);
  const sentences = paragraphs.flatMap(text => text.split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ])/u));
  const example = paragraphs.find(text => /^(?:Praxis|Fall)?Beispiel\b|\bzum Beispiel\b/i.test(text));
  const focus = sentences.find(text => text.length >= 35 && text.length <= 240 && /\b(ist|sind|bedeutet|beschreibt|bezeichnet|entsteht|hilft|besteht|braucht)\b/i.test(text));
  const main = (applying && note.summary) || focus || note.summary || paragraphs[0];
  const summary = main ? referenceAnswer(main, 280) : "";
  const topic = !applying && section?.title && section.title !== "Einführung" ? section.title : note.title;
  const sample = example && !example.startsWith(summary) ? referenceAnswer(example.replace(/^(?:Praxis|Fall)?Beispiel\s*[:–-]\s*/i, ""), 340) : "";
  const concepts = words([topic, note.title, note.summary].join(" "));
  const prompts = sentences.filter(text => text.length >= 25 && text.length <= 210 && !text.includes("|") && !text.endsWith("?"));
  const candidates = prompts.flatMap(sentence => [...sentence.matchAll(/(?<=\s)\p{Lu}[\p{L}-]{4,}(?![\p{L}-])/gu)]
    .map(match => match[0])
    .filter(term => !/^(Diese|Damit|Dabei|Beispiel|Welche|Jedes|Einem|Einer|Durch|Unter|Keine)/.test(term)
      && sentence.indexOf(term) === sentence.lastIndexOf(term))
    .map(term => ({ term, sentence, score: (concepts.has(term.toLocaleLowerCase("de")) ? 4 : 0) +
      (sentence === focus ? 2 : 0) + (sentence.includes("Beispiel:") ? 0 : 1) })));
  const best = candidates.sort((a, b) => b.score - a.score || b.term.length - a.term.length)[0];
  return { topic, summary, sample, text: paragraphs.join("\n"), gap: best ? best.sentence.replace(best.term, "____") : "", answer: best?.term ?? "" };
}
