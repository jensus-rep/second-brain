import { buildStep, shuffled, wordsInOrder, type LessonStep } from "./lesson.ts";
import { tutorCardContentFingerprint } from "./learning-tutor.ts";
import type { Flashcard, LanguageDrill, PracticeAttempt, PracticeTarget, Workspace } from "./model.ts";
import { normalized, vocabularyOf, type Language } from "./vocabulary.ts";

type Mode = PracticeTarget["mode"];
export const practiceNames: Record<Mode, string> = {
  respond: "Die passende Antwort wählen", listen: "Hörverstehen", build: "Wortstellung", recall: "Frei antworten",
};

/** Only the first try counts. Corrections, navigation and retries must not overwrite it. */
export function recordPractice(workspace: Workspace, roundId: string, target: PracticeTarget, outcome: PracticeAttempt["outcome"], at: Date): Workspace {
  const round = workspace.languageRounds?.find(item => item.id === roundId);
  const card = workspace.cards.find(item => item.id === target.cardId);
  if (!round || !card || vocabularyOf(card)?.sprache !== round.language) return workspace;
  if ((round.readAt || round.completedAt) && !(round.completedAt && target.mode === "recall")) return workspace;
  if (round.drill?.cardId !== card.id && !round.cardIds.includes(card.id)) return workspace;
  const attempts = workspace.languagePractice ?? [];
  if (attempts.some(item => item.roundId === roundId && item.cardId === card.id && item.mode === target.mode)) return workspace;
  const attempt = { ...target, roundId, outcome, at: at.toISOString(), fingerprint: tutorCardContentFingerprint(card) };
  return { ...workspace, languagePractice: [...attempts.slice(-299), attempt] };
}

function phraseOf(card: Flashcard) {
  const word = vocabularyOf(card)!;
  return { text: word.satz, meaning: word.bedeutung ?? card.question };
}

/** Choose one change per lesson. Never mix languages or add unseen distractors. */
export function planDrill(workspace: Workspace, cards: Flashcard[], fresh: Flashcard[], language: Language): LanguageDrill | undefined {
  const known = cards.filter(card => card.reviews > 0 && vocabularyOf(card)?.sprache === language);
  const byId = new Map(known.map(card => [card.id, tutorCardContentFingerprint(card)]));
  const recent = (workspace.languagePractice ?? []).filter(a => byId.get(a.cardId) === a.fingerprint).slice(-12).reverse();
  const ratings = (workspace.cardReviewEvents ?? []).filter(e => byId.get(e.cardId) === e.contentFingerprint).slice(-8).reverse();
  const unresolved = recent.filter((a, i) => a.outcome !== "right" && recent.findIndex(b => b.cardId === a.cardId && b.mode === a.mode) === i);
  const missed = unresolved.find(a => a.outcome === "missed") ?? unresolved[0];
  const weak = ratings.find((e, i) => !e.known && ratings.findIndex(b => b.cardId === e.cardId) === i
    && !recent.some(a => a.cardId === e.cardId && a.outcome === "right" && a.at >= e.reviewedAt));
  const card = known.find(item => item.id === (missed?.cardId ?? weak?.cardId));
  if (card) {
    const phrase = phraseOf(card);
    const other = known.find(item => item.id !== card.id && item.noteId === card.noteId
      && normalized(phraseOf(item).text) !== normalized(phrase.text) && phraseOf(item).meaning !== phrase.meaning);
    let mode: Mode = missed?.mode ?? "respond";
    if (!other && (mode === "respond" || mode === "listen")) {
      const length = wordsInOrder(phrase.text).length;
      mode = length > 1 && length <= 7 ? "build" : "recall";
    }
    return { kind: "review", mode, cardId: card.id, ...(other && { otherId: other.id }) };
  }
  // Two or more good rounds unlock unaided production, with the solution always within reach.
  const strong = recent.slice(0, 4);
  if (fresh.length && strong.length === 4 && strong.every(a => a.outcome === "right") &&
    new Set(strong.map(a => a.roundId)).size >= 2 && ratings.slice(0, 4).every(e => e.known)) {
    return { kind: "challenge", mode: "recall", cardId: fresh.at(-1)!.id };
  }
}

export function adaptLesson(steps: LessonStep[], drill: LanguageDrill | undefined, workspace: Workspace, language: Language): LessonStep[] {
  if (!drill || !steps.length) return steps;
  const lookup = (id?: string) => workspace.cards.find(card => card.id === id && vocabularyOf(card)?.sprache === language);
  const card = lookup(drill.cardId), other = lookup(drill.otherId);
  if (!card || (drill.kind === "review" && !card.reviews)) return steps;
  const phrase = phraseOf(card), target = { cardId: card.id, mode: drill.mode };
  let exercise: LessonStep;
  if (drill.mode === "build") exercise = { ...buildStep(phrase), target };
  else if (drill.mode === "recall") {
    exercise = { kind: "answer", instruction: drill.kind === "challenge" ? "Jetzt ohne Auswahl" : "Noch einmal aus dem Kopf",
      prompt: phrase.meaning, solutions: [phrase.text, ...vocabularyOf(card)?.auch ?? []], open: false, target };
  } else {
    if (!other?.reviews) return steps;
    const choices = shuffled([phrase, phraseOf(other)], card.id);
    exercise = drill.mode === "listen" ? { kind: "listen", phrase, choices: choices.map(choice => choice.meaning), target }
      : { kind: "respond", prompt: phrase.meaning, answer: phrase, choices, feedback: vocabularyOf(card)?.hinweis ?? phrase.meaning, target };
  }
  if (drill.kind === "review") return [exercise, ...steps];
  const index = steps.findIndex(step => step.kind === "respond" || step.kind === "listen");
  return index < 0 ? [...steps, exercise] : steps.map((step, at) => at === index ? exercise : step);
}
