import { answerResponseFingerprint, referenceAnswer } from "./answer-comparison.ts";
import { splitSources } from "./content-blocks.ts";
import { entryTask } from "./entry-practice.ts";
import { tutorDate } from "./learning-tutor.ts";
import { weekDate } from "./tutor-week.ts";
import type { EntryProgress, Note, Workspace } from "./model.ts";
import { noteSections } from "./note-sections.ts";
import { withNoteReads } from "./rounds.ts";
import { plainText } from "./search-all.ts";
import { vocabularyOf } from "./vocabulary.ts";

type Route = NonNullable<Workspace["guidedReading"]>;
const versions = new WeakMap<Note, string>();
function version(note: Note) {
  let value = versions.get(note);
  if (!value) {
    value = answerResponseFingerprint(JSON.stringify([note.title, note.summary, note.content]));
    versions.set(note, value);
  }
  return value;
}

export function progressOf(workspace: Workspace, note: Note) {
  const saved = workspace.entryProgress?.find(item => item.id === note.id);
  return saved?.version === version(note) ? saved : undefined;
}

export function guidedRoute(workspace: Workspace, route = workspace.guidedReading): Route | undefined {
  if (!route) return;
  const available = new Set(workspace.notes.filter(note => !note.archived).map(note => note.id));
  const ids = [...new Set(route.ids)].filter(id => available.has(id));
  return ids.length ? { ...route, ids } : undefined;
}

export function guidePosition(workspace: Workspace, note: Note) {
  const sections = noteSections(note);
  const saved = progressOf(workspace, note);
  const index = Math.max(0, sections.findIndex(section => section.key === saved?.section));
  const section = sections[index];
  const progress: EntryProgress = saved ?? { id: note.id, version: version(note), section: section?.key ?? "", phase: section ? "read" : "apply", level: "started" };
  return { sections, section, index, progress };
}

function record(workspace: Workspace, progress: EntryProgress): Workspace {
  const existing = new Set(workspace.notes.map(note => note.id));
  return { ...workspace, entryProgress: [...(workspace.entryProgress ?? []).filter(item => item.id !== progress.id && existing.has(item.id)), progress] };
}

export function startGuide(workspace: Workspace, route: Route): Workspace {
  const current = guidedRoute(workspace, route);
  const note = workspace.notes.find(item => item.id === current?.ids[0]);
  if (!current || !note || note.id !== route.ids[0]) throw new Error("Dieser Eintrag ist nicht mehr verfügbar.");
  const { progress, sections } = guidePosition(workspace, note);
  return record({ ...workspace, guidedReading: current }, progress.phase === "done"
    ? { ...progress, section: sections[0]?.key ?? "", phase: sections.length ? "read" : "apply" } : progress);
}

export function markPracticed(workspace: Workspace, note: Note) {
  const { progress } = guidePosition(workspace, note);
  return record(workspace, { ...progress, level: progress.level === "confident" ? "confident" : "practiced" });
}

type Review = NonNullable<EntryProgress["reviews"]>[number];
export type GuideReview = Review & { note: Note; version: string };
const sameReview = (a: Review, b: Review) => a.section === b.section && a.kind === b.kind;

function schedule(progress: EntryProgress, kind: Review["kind"], today: string): EntryProgress {
  const review = { section: progress.section, kind, due: weekDate(today, 1) };
  return { ...progress, level: "practiced", reviews: [...(progress.reviews ?? []).filter(item => !sameReview(item, review)), review] };
}

/** Separate from the current route so that a short review never displaces a reading session. */
export function guideReviews(workspace: Workspace): GuideReview[] {
  const notes = new Map(workspace.notes.map(note => [note.id, note]));
  return (workspace.entryProgress ?? []).flatMap(progress => {
    const note = notes.get(progress.id);
    if (!progress.reviews?.length || !note || note.archived || progress.version !== version(note)) return [];
    return progress.reviews.map(item => ({ ...item, note, version: progress.version }));
  }).sort((a, b) => a.due.localeCompare(b.due));
}

export function finishGuideReview(workspace: Workspace, item: GuideReview, secure: boolean, today = tutorDate()): Workspace {
  const note = workspace.notes.find(note => note.id === item.note.id && !note.archived);
  const progress = note && progressOf(workspace, note);
  if (!progress || progress.version !== item.version || !progress.reviews?.some(row => sameReview(item, row) && row.due === item.due)) {
    throw new Error("Die Wiederholung hat sich geändert. Bitte öffne sie erneut.");
  }
  const reviews = progress.reviews.filter(row => !sameReview(item, row));
  if (!secure) reviews.push({ section: item.section, kind: item.kind, due: weekDate(today, 1) });
  const level = secure && !reviews.length && progress.phase === "done" ? "confident" : "practiced";
  return record(workspace, { ...progress, level, reviews: reviews.length ? reviews : undefined });
}

/** Only explicit advances count. Drafts and tutor replies are never part of a save. */
export function advanceGuide(workspace: Workspace, expected: EntryProgress, action: "next" | "back" | "practiced" | "confident" | "help" | "shortcut", today = tutorDate()): Workspace {
  const route = guidedRoute(workspace);
  const note = workspace.notes.find(item => item.id === route?.ids[0]);
  if (!note || !route) throw new Error("Dieser Eintrag ist nicht mehr verfügbar.");
  const { sections, section, index, progress } = guidePosition(workspace, note);
  if (progress.id !== expected.id || progress.version !== expected.version || progress.phase !== expected.phase || progress.section !== expected.section || progress.support !== expected.support) {
    throw new Error("Der Lernstand hat sich geändert. Öffne den Eintrag erneut.");
  }
  if (action === "help") {
    if (progress.phase !== "check" && progress.phase !== "apply") throw new Error("Öffne zuerst eine Aufgabe.");
    return record(workspace, { ...schedule(progress, progress.phase, today), support: true });
  }
  if (action === "shortcut") {
    if (progress.phase !== "read" || progress.level !== "confident" || progress.reviews?.length) throw new Error("Dieser Eintrag ist noch offen.");
    return record(workspace, { ...progress, phase: "apply", section: sections.at(-1)?.key ?? "" });
  }
  if (action === "back") {
    const previous = progress.phase === "read" ? index - 1 : index;
    if (!sections[previous]) return workspace;
    return record(workspace, { ...progress, phase: "read", section: sections[previous].key, support: undefined });
  }
  if (progress.phase === "apply" && action !== "next") {
    const finished = action === "practiced" && !progress.support ? schedule(progress, "apply", today) : progress;
    return record({ ...workspace, guidedReading: route.ids.length > 1 ? { ...route, ids: route.ids.slice(1) } : undefined },
      { ...finished, phase: "done", support: undefined, level: finished.reviews?.length ? "practiced" : action });
  }
  if (action !== "next") throw new Error("Schließe zuerst die Anwendung ab.");
  if (progress.phase === "read" && section) {
    const noteReads = withNoteReads(workspace, note.id, [section.key], new Date().toISOString());
    const level = index === sections.length - 1 && progress.level === "started" ? "read" : progress.level;
    return record({ ...workspace, noteReads }, { ...progress, phase: "check", level });
  }
  if (progress.phase === "check") {
    const next = sections[index + 1];
    return record(workspace, { ...progress, support: undefined, phase: next ? "read" : "apply", section: next?.key ?? progress.section,
      level: progress.level === "confident" ? "confident" : "practiced" });
  }
  throw new Error("Bitte schätze deine Antwort ein.");
}

const filler = new Set("diese dieser dieses einem einer einen dabei durch unter damit welche welcher werden wird sind nicht immer dafür sowie können eines ohne ihren seine erste haben beispiel oder bitte beschreibe erkläre warum nenne".split(" "));
function terms(text: string) {
  return [...new Set(text.match(/\p{Lu}[\p{L}\d-]{3,}/gu) ?? [])].filter(word => !filler.has(word.toLowerCase()));
}

/** Both the UI and the server derive the task from the same saved note. */
export function guideTask(workspace: Workspace, note: Note) {
  const { section, progress } = guidePosition(workspace, note);
  const body = splitSources(note.content).body;
  const assigned = entryTask(body);
  const applying = progress.phase === "apply";
  const sectionBody = section ? entryTask(section.content).body : assigned.body;
  const text = plainText((applying ? assigned.body : sectionBody).replace(/^#{1,6}\s+.*$/gm, ""));
  const topic = !applying && section?.title && section.title !== "Einführung" ? section.title : note.title;
  const objective = workspace.paths.find(path => path.id === workspace.guidedReading?.pathId)?.steps.find(step => step.noteId === note.id)?.objective;
  const excerpt = text ? referenceAnswer(text, 520) : note.summary;
  const reference = assigned.solution || note.summary || excerpt;
  if (applying) return { question: objective || assigned.prompt || `Wende „${note.title}“ auf einen eigenen Fall an. Was würdest du tun und warum?`,
    answer: objective ? note.summary || excerpt : reference, topic };
  const words = new Set(terms(text));
  const cards = workspace.cards.filter(card => card.noteId === note.id).map(card => ({
    card, score: terms(plainText(card.question)).filter(term => words.has(term)).length,
  })).sort((a, b) => b.score - a.score);
  const match = cards[0];
  if (match?.score) return { question: match.card.question, answer: vocabularyOf(match.card)?.satz ?? match.card.answer, topic };
  const anchor = [...words].find(word => !topic.toLowerCase().includes(word.toLowerCase()));
  return { question: anchor ? `Wie hängt „${anchor}“ mit dem Thema „${topic}“ zusammen? Erkläre den Zusammenhang in eigenen Worten.`
    : `Was ist die wichtigste Aussage zu „${topic}“? Erkläre sie in eigenen Worten.`, answer: excerpt, topic };
}

/** A reading aid, never a semantic grade. Synonyms need not match literally. */
export function wordHints(reference: string, response: string) {
  const used = new Set(response.toLowerCase().match(/[\p{L}\d-]+/gu));
  const words = terms(plainText(reference));
  return { matched: words.filter(word => used.has(word.toLowerCase())).slice(0, 3),
    review: words.filter(word => !used.has(word.toLowerCase())).slice(0, 2) };
}
