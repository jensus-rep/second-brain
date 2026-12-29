import type { Note, QuizQuestion, Workspace } from "./model.ts";
import { isDue } from "./card-status.ts";
import { rootTopicId } from "./areas.ts";
import { tutorDate } from "./learning-tutor.ts";
import { shuffled } from "./lesson.ts";
import { pictureSeries, type Picture } from "./picture-round.ts";
import { questionNoteIds } from "./quiz-content.ts";
import { isCorrect } from "./quiz.ts";
import { splitNoteTitle } from "./glossary.ts";
import { leadImage } from "./media.ts";
import { plainText } from "./search-all.ts";

export type PauseItem = { note: Note; reason: string; picture?: Picture; question?: QuizQuestion };

export function pauseCandidate(note: Note) {
  return !note.archived && !/^Quellen:/i.test(note.title) && !!(note.summary.trim() || leadImage(note.content)
    || plainText(note.content) || pictureSeries(note.content).length);
}

/** A short, read-only selection. Use the latest attempt, never questions from an open test. */
export function knowledgePause(workspace: Workspace, now: number, topicId: string | null) {
  const day = tutorDate(now);
  const notes = shuffled(workspace.notes.filter(pauseCandidate), day);
  const available = new Map(notes.map(note => [note.id, note]));
  const result: PauseItem[] = [];
  function add(note: Note | undefined, reason: string, question?: QuizQuestion) {
    if (!note || !available.has(note.id) || result.length >= 5) return false;
    const pictures = question ? [] : pictureSeries(note.content).flatMap(group => group.scenes);
    const picture = shuffled(pictures, day + note.id)[0];
    result.push({ note, reason, picture, question });
    available.delete(note.id);
    return true;
  }
  const focus = new Set(notes.filter(note => topicId && rootTopicId(workspace.topics, note.topicId) === topicId));
  const visual = (note: Note) => note.content.includes("zeitachse") ? 2 : leadImage(note.content) ? 1 : 0;
  const pool = [...notes].sort((a, b) => Number(focus.has(b)) - Number(focus.has(a)) || visual(b) - visual(a));
  const due = new Set(workspace.cards.filter(card => isDue(card, now)).map(card => card.noteId));
  const first = pool[0];
  if (first) add(first, focus.has(first) ? "Dein Thema" : "Zum Entdecken");
  const current = new Map(workspace.quizQuestions.map(question => [question.id, question]));
  const seen = new Set(workspace.quizRuns.filter(run => !run.finishedAt).flatMap(run => run.questions.map(q => q.id)));
  for (const run of workspace.quizRuns.filter(run => run.finishedAt).sort((a, b) => Date.parse(b.finishedAt!) - Date.parse(a.finishedAt!))) {
    const answers = new Map(run.answers.map(answer => [answer.questionId, answer.selectedOptionIds]));
    for (const past of run.questions) {
      const picked = answers.get(past.id), question = current.get(past.id);
      if (!question || !picked || seen.has(past.id)) continue;
      seen.add(past.id);
      if (isCorrect(past, picked) || question.prompt !== past.prompt) continue;
      const note = questionNoteIds(question).map(id => available.get(id)).find(Boolean);
      if (note && add(note, "Noch einmal versuchen", question)) break;
    }
    if (result.some(item => item.question)) break;
  }
  if (first) {
    const related = pool.find(note => available.has(note.id) && (first.relatedIds.includes(note.id) || note.relatedIds.includes(first.id)));
    add(related, "Verknüpft mit „" + splitNoteTitle(first.title).head + "“");
  }
  pool.some(note => due.has(note.id) && add(note, "Zum Wiederholen"));
  pool.some(note => note.favorite && add(note, "Aus deinen Favoriten"));
  for (const note of pool) {
    if (result.length >= 5) break;
    add(note, focus.has(note) ? "Dein Thema" : "Zum Entdecken");
  }
  return result;
}
