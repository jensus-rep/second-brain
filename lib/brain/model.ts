import { z } from "zod";
import { answerComparisonSchema } from "./answer-comparison.ts";
import { LED_COLORS, MAX_GRID, MAX_PARTS, MAX_WIRES, PART_KINDS } from "./circuit.ts";
import { languageSchema, type Language } from "./vocabulary.ts";

const id = z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/);
const title = z.string().trim().min(1, "Bitte einen Titel eingeben.").max(160);
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const timestamp = Date.parse(value + "T00:00:00.000Z");
  return value.slice(0, 4) !== "0000" && Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}, "Bitte ein gültiges Kalenderdatum angeben.");
export const topicSchema = z.object({ id, title, description: z.string().max(600), color: z.enum(["blue", "purple", "orange", "green"]), parentId: id.nullable().optional() });
export const noteSchema = z.object({
  id, title, summary: z.string().max(600), content: z.string().max(80000),
  topicId: id.nullable(), tags: z.array(z.string().trim().min(1).max(40)).max(20),
  relatedIds: z.array(id).max(100), favorite: z.boolean(), archived: z.boolean(),
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
  // Further terms under which learning material links to this note.
  terms: z.array(z.string().trim().min(2).max(60)).max(20).optional(),
});
export const pathSchema = z.object({
  id, title, description: z.string().max(600),
  steps: z.array(z.object({ id, noteId: id, objective: z.string().max(300) })).max(100),
});
export const flashcardSchema = z.object({
  id, question: z.string().trim().min(1, "Bitte eine Frage eingeben.").max(12000),
  answer: z.string().trim().min(1, "Bitte eine Antwort eingeben.").max(20000),
  noteId: id.nullable(), dueAt: z.string().datetime(),
  intervalDays: z.number().int().min(0).max(30), reviews: z.number().int().min(0),
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().optional(),
});
export const quizQuestionSchema = z.object({
  id, subject: title, concept: title, difficulty: z.number().int().min(1).max(3),
  noteIds: z.array(id).max(4).optional(),
  prompt: z.string().trim().min(1).max(3000),
  options: z.array(z.object({ id, text: z.string().trim().min(1).max(1000), feedback: z.string().max(2000) })).min(2).max(6),
  correctOptionIds: z.array(id).min(1).max(6), explanation: z.string().trim().min(1).max(4000),
  source: z.string().max(1000).refine(value => !value || /^https?:\/\//i.test(value), "Bitte eine HTTP- oder HTTPS-Quelle angeben."),
}).superRefine((question, ctx) => {
  if (question.noteIds && new Set(question.noteIds).size !== question.noteIds.length) {
    ctx.addIssue({ code: "custom", message: "Verknüpfte Lernnotizen müssen eindeutig sein." });
  }
  const ids = new Set(question.options.map(option => option.id));
  if (ids.size !== question.options.length || new Set(question.correctOptionIds).size !== question.correctOptionIds.length || question.correctOptionIds.some(option => !ids.has(option))) {
    ctx.addIssue({ code: "custom", message: "Antwortmöglichkeiten und richtige Antworten müssen eindeutig und gültig sein." });
  }
});
export const quizRunSchema = z.object({
  id, subject: title, mode: z.enum(["practice", "exam"]), startedAt: z.string().datetime(),
  preparationConcept: title.optional(),
  collectionId: id.optional(),
  cardCheckpoint: z.object({ sessionId: id, reviewedAt: z.string().datetime() }).optional(),
  tutorWeekStartedOn: calendarDate.optional(),
  tutorWeekCheckpoint: z.object({ startedOn: calendarDate, stage: z.enum(["baseline", "midpoint", "final"]) }).optional(),
  tutorSessionId: id.optional(),
  // The round it belongs to: a daily package or a language round.
  dailyPackageId: id.optional(),
  examSimulation: z.literal(true).optional(),
  deadlineAt: z.string().datetime().nullable(), finishedAt: z.string().datetime().nullable(),
  questions: z.array(quizQuestionSchema).min(1).max(30),
  answers: z.array(z.object({ questionId: id, selectedOptionIds: z.array(id).min(1).max(6), answeredAt: z.string().datetime(), reflection: z.string().max(1500) })).max(30),
}).superRefine((run, ctx) => {
  if (run.tutorSessionId && (run.mode !== "exam" || run.questions.length > 3 || run.cardCheckpoint || run.tutorWeekCheckpoint || run.preparationConcept || run.questions.some(question => question.subject !== run.subject))) {
    ctx.addIssue({ code: "custom", path: ["tutorSessionId"], message: "Eine Tutor-Einheit braucht einen eigenen Kurztest mit höchstens drei Aufgaben." });
  }
  // Rounds saved by earlier versions of the daily package are exams; new ones answer right away.
  if (run.dailyPackageId && (run.questions.length > 3 || run.tutorSessionId || run.cardCheckpoint || run.tutorWeekCheckpoint || run.tutorWeekStartedOn || run.preparationConcept || run.examSimulation || run.questions.some(question => question.subject !== run.subject))) {
    ctx.addIssue({ code: "custom", path: ["dailyPackageId"], message: "Die Fragen einer Lernrunde brauchen einen eigenen Test mit höchstens drei Aufgaben." });
  }
  if (run.cardCheckpoint && (run.mode !== "exam" || Date.parse(run.cardCheckpoint.reviewedAt) > Date.parse(run.startedAt))) {
    ctx.addIssue({ code: "custom", path: ["cardCheckpoint"], message: "Ein Kartentest braucht einen Testmodus und bereits gespeicherte Bewertungen." });
  }
  if (run.tutorWeekCheckpoint && (run.mode !== "exam" || run.cardCheckpoint || run.questions.length > 6 || run.questions.some(question => question.subject !== run.subject))) {
    ctx.addIssue({ code: "custom", message: "Ein Wochentest braucht einen eigenen Testmodus." });
  }
  if (run.tutorWeekStartedOn && (run.mode !== "practice" || !run.preparationConcept || run.tutorWeekCheckpoint)) {
    ctx.addIssue({ code: "custom", message: "Eine Wocheneinheit braucht einen passenden Lernbereich." });
  }
  if (run.examSimulation && (run.mode !== "exam" || run.tutorSessionId || run.cardCheckpoint || run.tutorWeekCheckpoint || run.tutorWeekStartedOn || run.preparationConcept || run.questions.some(question => question.subject !== run.subject))) {
    ctx.addIssue({ code: "custom", path: ["examSimulation"], message: "Eine Prüfungssimulation braucht einen eigenen Prüfungsmodus zu einem Fachthema." });
  }
  if (run.preparationConcept && (run.mode !== "practice" || run.questions.some(question => question.subject !== run.subject || question.concept !== run.preparationConcept))) {
    ctx.addIssue({ code: "custom", message: "Eine Vorbereitungseinheit muss zu ihrem Fachthema und Lernbereich gehören." });
  }
  if (new Set(run.questions.map(q => q.id)).size !== run.questions.length || new Set(run.answers.map(a => a.questionId)).size !== run.answers.length || run.answers.some(a => {
    const q = run.questions.find(q => q.id === a.questionId);
    return !q || new Set(a.selectedOptionIds).size !== a.selectedOptionIds.length || a.selectedOptionIds.some(id => !q.options.some(o => o.id === id));
  }) || (run.mode === "practice" && run.deadlineAt !== null) || (run.deadlineAt !== null && Date.parse(run.deadlineAt) <= Date.parse(run.startedAt))) {
    ctx.addIssue({ code: "custom", message: "Die Testrunde enthält ungültige Antworten oder Zeiten." });
  }
});
export const learningReminderSchema = z.object({ id, subject: title, dueAt: z.string().datetime(), completed: z.boolean() });
export const learningFocusSchema = z.object({
  collectionId: id.nullable(), subject: title.nullable(), updatedAt: z.string().datetime(),
});
export const tutorPlanSchema = z.object({
  goal: z.string().trim().max(300), targetDate: calendarDate.nullable(),
  weeklyDays: z.number().int().min(1).max(7), updatedAt: z.string().datetime(),
  instructions: z.string().trim().max(2000).optional(),
  conceptOrder: z.array(title).max(100).optional(),
}).superRefine((plan, ctx) => {
  if (plan.conceptOrder && new Set(plan.conceptOrder).size !== plan.conceptOrder.length) {
    ctx.addIssue({ code: "custom", path: ["conceptOrder"], message: "Jeder Lernbereich darf im Plan nur einmal vorkommen." });
  }
});
export const tutorSessionSchema = z.object({
  id, collectionId: id.nullable(), subject: title.nullable(), concept: title.nullable(),
  reason: z.enum(["repair", "foundation", "practice", "refresh"]),
  cardIds: z.array(id).max(5), questionIds: z.array(id).max(3), startedAt: z.string().datetime(),
}).superRefine((session, ctx) => {
  if (!session.cardIds.length && !session.questionIds.length || session.questionIds.length && !session.subject) {
    ctx.addIssue({ code: "custom", message: "Eine Tutor-Einheit braucht Lernkarten oder passende Testaufgaben." });
  }
  if (new Set(session.cardIds).size !== session.cardIds.length || new Set(session.questionIds).size !== session.questionIds.length) {
    ctx.addIssue({ code: "custom", message: "Die Aufgaben einer Tutor-Einheit müssen eindeutig sein." });
  }
});
// Cards of a daily package or a language round form their own round beside the saved
// decks, so they never replace a paused round and never change the learning focus.
export const DAILY_PACKAGE_DECK = "daily-package";
/** The new cards of a package on the focus path. */
export const FOCUS_DECK = "focus-path";
const LANGUAGE_DECK = "language-round-";
export const languageDeck = (language: Language) => LANGUAGE_DECK + language;
export const isRoundDeck = (deck: string | null | undefined) => deck === DAILY_PACKAGE_DECK || deck === FOCUS_DECK || !!deck?.startsWith(LANGUAGE_DECK);
export const dailyPackageSchema = z.object({
  id, date: calendarDate, number: z.number().int().min(1).max(100), short: z.boolean(),
  // The Gebiet it learns in; null mixes several. Packages of earlier versions name none.
  topicId: id.nullable().optional(),
  cardIds: z.array(id).max(10), newCards: z.number().int().min(0).max(10),
  // Short sections are read together; `section` is the first of them.
  reading: z.object({ noteId: id, section: z.string().max(200), sections: z.array(z.string().max(200)).max(8).optional() }).nullable(),
  // Where an entry has no questions, a lesson takes their place. The package of the focus path is an extra station.
  lessonId: id.nullable().optional(), focusId: id.nullable().optional(),
  // Exercises to tap, by the names their results are kept under. With them a package has no cards.
  exercises: z.array(id).max(20).optional(),
  subject: title.nullable(), questionIds: z.array(id).max(3),
  startedAt: z.string().datetime(), readAt: z.string().datetime().nullable(), completedAt: z.string().datetime().nullable(),
}).superRefine((item, ctx) => {
  if (!item.cardIds.length && !item.reading && !item.questionIds.length && !item.exercises?.length || item.questionIds.length && !item.subject || item.newCards > item.cardIds.length) {
    ctx.addIssue({ code: "custom", message: "Ein Tagespaket braucht Karten, einen Inhalt oder passende Fragen." });
  }
  if (new Set(item.cardIds).size !== item.cardIds.length || new Set(item.questionIds).size !== item.questionIds.length) {
    ctx.addIssue({ code: "custom", message: "Die Inhalte eines Tagespakets müssen eindeutig sein." });
  }
});
// The Gebiet chosen for one day; null mixes them. Without a choice the packages take turns in the Gebiete of the focus.
export const dailyTopicSchema = z.object({ topicId: id.nullable(), updatedAt: z.string().datetime() });
export const dailyPackageDaySchema = z.object({ date: calendarDate, completed: z.number().int().min(0), newCards: z.number().int().min(0), languages: z.number().int().min(0).optional(), lessons: z.number().int().min(0).optional(), everyday: z.number().int().nonnegative().optional(), focus: z.number().int().nonnegative().optional(), exercises: z.number().int().nonnegative().optional() });
/** One exercise and when it is due again: the level says how often in a row it went well on time. */
export const exerciseRecordSchema = z.object({ key: id, level: z.number().int().min(0).max(5), due: calendarDate, at: z.string().datetime() });
/** A finished lesson of a course: its best stars and when it was last played. The lesson itself is a block in a note. */
export const lessonResultSchema = z.object({ id, stars: z.number().int().min(1).max(3), count: z.number().int().min(1), at: z.string().datetime() });
const practiceMode = z.enum(["listen", "respond", "build", "recall"]);
const practiceTarget = z.object({ cardId: id, mode: practiceMode });
const practiceAttempt = practiceTarget.extend({
  roundId: id, outcome: z.enum(["right", "missed", "skipped"]), at: z.string().datetime(),
  fingerprint: z.string().regex(/^[a-f0-9]{16}$/),
});
export type PracticeTarget = z.infer<typeof practiceTarget>;
export type PracticeAttempt = z.infer<typeof practiceAttempt>;
const languageDrill = practiceTarget.extend({ kind: z.enum(["review", "challenge"]), otherId: id.optional() });
export type LanguageDrill = z.infer<typeof languageDrill>;
/** One round of a language course: a part of one step, or only sentences to repeat. The last round of a step closes it. */
export const languageRoundSchema = z.object({
  drill: languageDrill.optional(),
  id, language: languageSchema, noteId: id.nullable(), stepId: id.nullable(), last: z.boolean(),
  sections: z.array(z.string().max(200)).max(100), cardIds: z.array(id).max(30), newCards: z.number().int().min(0).max(30),
  subject: title.nullable(), questionIds: z.array(id).max(3),
  startedAt: z.string().datetime(), readAt: z.string().datetime().nullable(), taskAt: z.string().datetime().nullable(), completedAt: z.string().datetime().nullable(),
}).superRefine((round, ctx) => {
  // The task that closes a stage can stand alone: it belongs to the last round of its step.
  if (!round.cardIds.length && !round.sections.length && !round.questionIds.length && !(round.last && round.stepId) || round.sections.length && !round.noteId || round.questionIds.length && !round.subject || round.newCards > round.cardIds.length) {
    ctx.addIssue({ code: "custom", message: "Eine Sprachrunde braucht Sätze, einen Text, passende Fragen oder eine Aufgabe." });
  }
  if ([round.sections, round.cardIds, round.questionIds].some(list => new Set<string>(list).size !== list.length)) {
    ctx.addIssue({ code: "custom", message: "Die Inhalte einer Sprachrunde müssen eindeutig sein." });
  }
});
export const noteReadSchema = z.object({ noteId: id, section: z.string().max(200), readAt: z.string().datetime() });
export const entryProgressSchema = z.object({
  id, version: z.string().regex(/^[a-f0-9]{16}$/), section: z.string().max(200),
  phase: z.enum(["read", "check", "apply", "done"]),
  level: z.enum(["started", "read", "practiced", "confident"]),
  support: z.literal(true).optional(),
  reviews: z.array(z.object({ section: z.string().max(200), kind: z.enum(["check", "apply"]), due: calendarDate }))
    .max(1000).refine(items => new Set(items.map(item => JSON.stringify([item.section, item.kind]))).size === items.length).optional(),
});
export const tutorWeekSchema = z.object({
  startedOn: calendarDate, collectionId: id.nullable(), subject: title,
  checkpointQuestionIds: z.array(id).min(1).max(6),
  topicOrder: z.array(title).max(100).optional(),
}).superRefine((week, ctx) => {
  if (new Set(week.checkpointQuestionIds).size !== week.checkpointQuestionIds.length) {
    ctx.addIssue({ code: "custom", message: "Die Aufgaben des Wochentests müssen eindeutig sein." });
  }
  if (week.topicOrder && new Set(week.topicOrder).size !== week.topicOrder.length) {
    ctx.addIssue({ code: "custom", path: ["topicOrder"], message: "Jeder Lernbereich darf in der Lernwoche nur einmal vorkommen." });
  }
});
export const cardReviewDaySchema = z.object({
  date: calendarDate, collectionId: id.nullable(),
  reviewed: z.number().int().min(0), known: z.number().int().min(0),
}).superRefine((day, ctx) => {
  if (day.known > day.reviewed) ctx.addIssue({ code: "custom", path: ["known"], message: "Die sicheren Selbsteinschätzungen dürfen die Wiederholungen nicht übersteigen." });
});
export const MAX_CARD_REVIEW_EVENTS = 1500;
export const cardReviewEventSchema = z.object({
  cardId: id, sessionId: id, collectionId: id.nullable(), noteId: id.nullable(),
  known: z.boolean(), reviewedAt: z.string().datetime(),
  contentFingerprint: z.string().regex(/^[a-f0-9]{16}$/),
  response: z.string().max(1500).optional(),
  comparison: answerComparisonSchema.optional(),
}).superRefine((event, ctx) => {
  if (event.comparison && !event.response?.trim()) {
    ctx.addIssue({ code: "custom", path: ["comparison"], message: "Ein Antwortvergleich braucht die eigene Antwort." });
  }
});
export const tutorCheckpointDecisionSchema = z.object({
  sessionId: id, reviewedAt: z.string().datetime(),
  decision: z.enum(["later", "started"]), decidedAt: z.string().datetime(),
}).superRefine((decision, ctx) => {
  if (Date.parse(decision.decidedAt) < Date.parse(decision.reviewedAt)) {
    ctx.addIssue({ code: "custom", path: ["decidedAt"], message: "Die Entscheidung muss nach der Kartenbewertung liegen." });
  }
});
export const flashcardSessionSchema = z.object({
  id, collectionId: id.nullable(), mode: z.enum(["due", "all"]),
  queue: z.array(z.object({ id, reviews: z.number().int().min(0), dueAt: z.string().datetime() })).max(3000),
  index: z.number().int().min(0), startedAt: z.string().datetime(), updatedAt: z.string().datetime(),
}).superRefine((session, ctx) => {
  if (new Set(session.queue.map(card => card.id)).size !== session.queue.length) {
    ctx.addIssue({ code: "custom", path: ["queue"], message: "Die Karten einer Lernrunde müssen eindeutig sein." });
  }
  if (session.index > session.queue.length) {
    ctx.addIssue({ code: "custom", path: ["index"], message: "Die Position muss innerhalb der Lernrunde liegen." });
  }
});
export const scriptChapterSchema = z.object({
  id, title, content: z.string().max(80000),
  sources: z.array(z.object({ noteId: id, fingerprint: z.string().regex(/^[a-f0-9]{8}$/) })).max(100),
}).superRefine((chapter, ctx) => {
  if (new Set(chapter.sources.map(source => source.noteId)).size !== chapter.sources.length) {
    ctx.addIssue({ code: "custom", message: "Eine Fachnotiz darf pro Kapitel nur einmal verknüpft sein." });
  }
});
export const scriptSchema = z.object({
  id, title, summary: z.string().max(600), introduction: z.string().max(12000),
  topicId: id.nullable(), tags: z.array(z.string().trim().min(1).max(40)).max(20),
  status: z.enum(["draft", "ready"]), chapters: z.array(scriptChapterSchema).min(1).max(100),
  readingPosition: z.object({ chapterId: id, offset: z.number().min(0).max(1), updatedAt: z.string().datetime() }).nullable(),
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
}).superRefine((script, ctx) => {
  if (new Set(script.chapters.map(chapter => chapter.id)).size !== script.chapters.length) {
    ctx.addIssue({ code: "custom", message: "Kapitel brauchen eindeutige IDs." });
  }
  if (script.readingPosition && !script.chapters.some(chapter => chapter.id === script.readingPosition?.chapterId)) {
    ctx.addIssue({ code: "custom", path: ["readingPosition"], message: "Die Leseposition muss zu einem vorhandenen Kapitel gehören." });
  }
});
export const learningCollectionSchema = z.object({
  id, title, description: z.string().max(600),
  noteIds: z.array(id).max(1000), questionIds: z.array(id).max(1000),
  cardIds: z.array(id).max(3000), pathIds: z.array(id).max(100),
  scriptIds: z.array(id).max(100).optional(),
}).superRefine((collection, ctx) => {
  for (const key of ["noteIds", "questionIds", "cardIds", "pathIds"] as const) {
    if (new Set(collection[key]).size !== collection[key].length) {
      ctx.addIssue({ code: "custom", path: [key], message: "Die Verknüpfungen einer Lernsammlung müssen eindeutig sein." });
    }
  }
  if (collection.scriptIds && new Set(collection.scriptIds).size !== collection.scriptIds.length) {
    ctx.addIssue({ code: "custom", path: ["scriptIds"], message: "Skriptverknüpfungen müssen eindeutig sein." });
  }
});
// Denktraining: tasks are generated, so only levels, day totals and a short
// result log are stored. The workspace is close to its size limit.
export const THINKING_FAMILIES = ["zahlenreihen", "buchstaben", "matrizen", "schluesse", "wenn-dann", "anordnung", "kopfrechnen", "prozent", "tabellen", "situationen", "ausreisser", "wahrheit", "codes"] as const;
export const THINKING_FOCUS = ["mix", "muster", "logik", "mathe", "sozial"] as const;
export const PATTERNS = ["zahlenreihen", "buchstaben", "matrizen", "ausreisser"] as const;
export type Pattern = (typeof PATTERNS)[number];
export const METHODS = ["ausgleich", "halbieren", "viertel", "prozent", "mitte", "quadrat"] as const;
export type Method = (typeof METHODS)[number];
export const DRILLS = ["bilder", "schnellrechnen", ...METHODS] as const;
export type Drill = (typeof DRILLS)[number];
const thinkingFamily = z.enum(THINKING_FAMILIES);
export const thinkingSchema = z.object({
  levels: z.array(z.object({
    family: thinkingFamily, level: z.number().int().min(1).max(10), streak: z.number().int().min(0).max(10),
    solved: z.number().int().min(0), attempts: z.number().int().min(0),
  })).max(THINKING_FAMILIES.length),
  days: z.array(z.object({ date: calendarDate, rounds: z.number().int().min(0), solved: z.number().int().min(0), tasks: z.number().int().min(0) })).max(800),
  results: z.array(z.object({
    family: thinkingFamily, level: z.number().int().min(1).max(10), correct: z.boolean(), hint: z.boolean(),
    seconds: z.number().int().min(0).max(3600), item: z.string().max(40).optional(), at: z.string().datetime(),
  })).max(300),
  tools: z.array(z.string().regex(/^[a-z0-9-]{1,40}$/)).max(100),
  round: z.object({
    id, date: calendarDate, focus: z.enum(THINKING_FOCUS), timed: z.boolean(),
    pattern: z.enum(PATTERNS).optional(),
    drill: z.enum(DRILLS).optional(),
    total: z.number().int().min(1).max(12), answered: z.number().int().min(0), correct: z.number().int().min(0), startedAt: z.string().datetime(),
  }).nullable(),
}).superRefine((value, ctx) => {
  if (new Set(value.levels.map(level => level.family)).size !== value.levels.length) ctx.addIssue({ code: "custom", message: "Jede Denkdisziplin hat nur eine Stufe." });
  if (new Set(value.days.map(day => day.date)).size !== value.days.length) ctx.addIssue({ code: "custom", message: "Pro Tag gibt es nur einen Eintrag im Denktraining." });
  if (value.round && (value.round.answered > value.round.total || value.round.correct > value.round.answered)) ctx.addIssue({ code: "custom", message: "Die Denkrunde enthält ungültige Zähler." });
});
// Alphabet with positions: one entry per letter and way (letter to number, number to letter).
export const alphabetSchema = z.array(z.object({
  n: z.number().int().min(1).max(26), way: z.enum(["zahl", "buchstabe"]), strength: z.number().int().min(0).max(3), at: z.string().datetime(),
})).max(52).refine(items => new Set(items.map(item => item.way + item.n)).size === items.length, "Jeder Buchstabe steht je Richtung nur einmal im Alphabet-Training.");
export const EVERYDAY_SKILLS = ["alphabet", "zeit", "richtung", "preis", "kalender", "menge"] as const;
export type EverydaySkill = (typeof EVERYDAY_SKILLS)[number];
const everydayResultSchema = z.object({
  id: z.enum(EVERYDAY_SKILLS), date: calendarDate, level: z.number().int().min(0).max(3),
  rounds: z.number().int().positive(), correct: z.number().int().min(0).max(3),
});
// Elektronik: results of the missions, own circuits and how well the calculations sit.
const grid = z.number().int().min(0).max(MAX_GRID);
const gridPoint = z.tuple([grid, grid]);
export const circuitSchema = z.object({
  parts: z.array(z.object({
    id, kind: z.enum(PART_KINDS), x: grid, y: grid, turn: z.number().int().min(0).max(7),
    value: z.number().positive().finite().optional(), level: z.number().min(0).max(1).optional(), on: z.boolean().optional(), color: z.enum(LED_COLORS).optional(),
  })).max(MAX_PARTS),
  wires: z.array(z.object({ id, a: gridPoint, b: gridPoint, bend: z.enum(["h", "v"]) })).max(MAX_WIRES),
}).superRefine((circuit, ctx) => {
  for (const list of [circuit.parts, circuit.wires]) if (new Set(list.map(item => item.id)).size !== list.length) ctx.addIssue({ code: "custom", message: "Bauteile und Leitungen einer Schaltung brauchen eindeutige IDs." });
});
export const MAX_CIRCUITS = 24;
export const CIRCUIT_DRILLS = ["strom", "widerstand", "reihe", "parallel", "farbcode", "vorwiderstand", "teiler", "leistung", "zeitkonstante", "knoten"] as const;
export type CircuitDrill = (typeof CIRCUIT_DRILLS)[number];
export const electronicsSchema = z.object({
  missions: z.array(lessonResultSchema).max(100),
  circuits: z.array(z.object({ id, title, updatedAt: z.string().datetime(), circuit: circuitSchema })).max(MAX_CIRCUITS),
  drills: z.array(z.object({ id: z.enum(CIRCUIT_DRILLS), strength: z.number().int().min(0).max(3), at: z.string().datetime() })).max(CIRCUIT_DRILLS.length),
  // Parts as symbols of a circuit diagram instead of their real look.
  symbols: z.boolean().optional(),
}).superRefine((value, ctx) => {
  for (const list of [value.missions, value.circuits, value.drills]) if (new Set(list.map(item => item.id)).size !== list.length) ctx.addIssue({ code: "custom", message: "Einträge im Elektroniklabor müssen eindeutig sein." });
});
export type Electronics = z.infer<typeof electronicsSchema>;
export const workspaceSchema = z.object({
  schemaVersion: z.literal(1), topics: z.array(topicSchema).max(100),
  notes: z.array(noteSchema).max(1000), paths: z.array(pathSchema).max(100),
  completedStepIds: z.array(id).max(10000),
  cards: z.array(flashcardSchema).max(3000).default([]),
  quizQuestions: z.array(quizQuestionSchema).max(1000).default([]),
  quizRuns: z.array(quizRunSchema).max(200).default([]),
  learningReminders: z.array(learningReminderSchema).max(100).default([]),
  learningCollections: z.array(learningCollectionSchema).max(100).default([]),
  scripts: z.array(scriptSchema).max(100).optional(),
  learningFocus: learningFocusSchema.nullable().optional(),
  flashcardSession: flashcardSessionSchema.nullable().optional(),
  pausedFlashcardSessions: z.array(flashcardSessionSchema).max(100).optional(),
  tutorPlan: tutorPlanSchema.optional(),
  tutorSession: tutorSessionSchema.optional(),
  tutorWeek: tutorWeekSchema.optional(),
  dailyPackage: dailyPackageSchema.optional(),
  dailyTopic: dailyTopicSchema.optional(),
  // The Gebiete the packages learn in, one after the other.
  dailyFocus: z.array(id).max(100).optional(),
  dailyPackageDays: z.array(dailyPackageDaySchema).max(800).optional(),
  // The way through one whole Gebiet; null takes the first of the focus.
  focusPath: z.object({
    topicId: id.nullable(), daily: z.boolean(), skipped: z.array(id).max(100),
    current: z.object({ id, startedAt: z.string().datetime(), finishedAt: z.string().datetime().nullable() }).nullable(),
  }).optional(),
  // The latest round of every language.
  languageRounds: z.array(languageRoundSchema).max(20).optional(),
  languagePractice: z.array(practiceAttempt).max(300).optional(),
  noteReads: z.array(noteReadSchema).max(1000).optional(),
  entryProgress: z.array(entryProgressSchema).max(1000).refine(rows => new Set(rows.map(row => row.id)).size === rows.length).optional(),
  guidedReading: z.object({ ids: z.array(id).min(1).max(1000), pathId: id.optional() }).optional(),
  cardReviewDays: z.array(cardReviewDaySchema).max(3000).optional(),
  cardReviewEvents: z.array(cardReviewEventSchema).max(MAX_CARD_REVIEW_EVENTS).optional(),
  tutorCheckpointDecisions: z.array(tutorCheckpointDecisionSchema).max(300).optional(),
  thinking: thinkingSchema.optional(),
  lessonResults: z.array(lessonResultSchema).max(500).refine(items => new Set(items.map(item => item.id)).size === items.length, "Jede Lektion hat nur ein Ergebnis.").optional(),
  exercises: z.array(exerciseRecordSchema).max(3000).refine(items => new Set(items.map(item => item.key)).size === items.length, "Jede Übung hat nur einen Lernstand.").optional(),
  alphabet: alphabetSchema.optional(),
  alphabetDaily: z.boolean().optional(),
  electronics: electronicsSchema.optional(),
  everyday: z.array(everydayResultSchema).max(EVERYDAY_SKILLS.length).refine(rows => new Set(rows.map(row => row.id)).size === rows.length, "Pro Alltagstrick gibt es nur einen Lernstand.").optional(),
}).superRefine((data, ctx) => {
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  for (const list of [data.notes, data.topics, data.paths, data.cards, data.quizQuestions, data.quizRuns, data.learningReminders, data.learningCollections, data.scripts ?? []]) {
    if (new Set(list.map(item => item.id)).size !== list.length) issue("IDs müssen eindeutig sein.");
  }
  if (data.quizRuns.filter(run => !run.finishedAt).length > 1) issue("Bitte die laufende Testrunde zuerst beenden.");
  const cardSessions = [...(data.pausedFlashcardSessions ?? []), ...(data.flashcardSession ? [data.flashcardSession] : [])];
  if (new Set(cardSessions.map(session => session.id)).size !== cardSessions.length) issue("Gespeicherte Kartenrunden müssen eindeutige IDs haben.");
  if (new Set(cardSessions.map(session => session.collectionId)).size !== cardSessions.length) issue("Pro Lernsammlung darf nur eine Kartenrunde gespeichert sein.");
  const roundLanguages = (data.languageRounds ?? []).map(round => round.language);
  if (new Set(roundLanguages).size !== roundLanguages.length) issue("Pro Sprache wird nur die letzte Runde gespeichert.");
  const reviewKeys = (data.cardReviewDays ?? []).map(day => JSON.stringify([day.date, day.collectionId]));
  if (new Set(reviewKeys).size !== reviewKeys.length) issue("Kartenwiederholungen pro Tag und Lernsammlung müssen eindeutig sein.");
  const notes = new Set(data.notes.map(n => n.id));
  // Historical evidence may outlive its sources; the tutor checks current
  // membership, links and wording before using it for a recommendation.
  const eventKeys = (data.cardReviewEvents ?? []).map(event => JSON.stringify([event.sessionId, event.cardId, event.reviewedAt]));
  if (new Set(eventKeys).size !== eventKeys.length) issue("Einzelne Kartenbewertungen müssen eindeutig sein.");
  const decisionSessions = (data.tutorCheckpointDecisions ?? []).map(decision => decision.sessionId);
  if (new Set(decisionSessions).size !== decisionSessions.length) issue("Pro Kartenrunde wird nur die letzte Testentscheidung gespeichert.");
  const tutorSession = data.tutorSession;
  if (tutorSession) {
    const cards = data.flashcardSession;
    if (cards?.id === tutorSession.id && (cards.collectionId !== tutorSession.collectionId || JSON.stringify(cards.queue.map(card => card.id)) !== JSON.stringify(tutorSession.cardIds))) {
      issue("Die gespeicherte Kartenrunde muss zur Tutor-Einheit gehören.");
    }
    if (data.quizRuns.some(run => run.tutorSessionId === tutorSession.id && (run.subject !== tutorSession.subject ||
      (run.collectionId ?? null) !== tutorSession.collectionId || Date.parse(run.startedAt) < Date.parse(tutorSession.startedAt) ||
      JSON.stringify(run.questions.map(question => question.id)) !== JSON.stringify(tutorSession.questionIds)))) {
      issue("Der gespeicherte Kurztest muss zur Tutor-Einheit gehören.");
    }
  }
  const topics = new Set(data.topics.map(t => t.id));
  const topicsById = new Map(data.topics.map(topic => [topic.id, topic]));
  for (const [index, topic] of data.topics.entries()) {
    const topicIssue = (message: string) => ctx.addIssue({ code: "custom", path: ["topics", index, "parentId"], message });
    if (!topic.parentId) continue;
    if (!topics.has(topic.parentId)) {
      topicIssue("Das übergeordnete Thema fehlt.");
      continue;
    }
    if (topic.parentId === topic.id) {
      topicIssue("Ein Thema kann nicht sich selbst untergeordnet sein.");
      continue;
    }
    const visited = new Set([topic.id]);
    let parentId: string | null | undefined = topic.parentId;
    while (parentId) {
      if (visited.has(parentId)) {
        topicIssue("Die Themenhierarchie darf keine Kreisverknüpfungen enthalten.");
        break;
      }
      visited.add(parentId);
      parentId = topicsById.get(parentId)?.parentId;
    }
  }
  const questions = new Set(data.quizQuestions.map(question => question.id));
  const cards = new Set(data.cards.map(card => card.id));
  const paths = new Set(data.paths.map(path => path.id));
  const scripts = new Set((data.scripts ?? []).map(script => script.id));
  for (const script of data.scripts ?? []) {
    if (script.topicId && !topics.has(script.topicId)) issue("Ein Skript verweist auf ein fehlendes Thema.");
    // Source references survive deleted notes so the reader can report a missing source.
  }
  const steps = data.paths.flatMap(p => p.steps);
  const stepIds = new Set(steps.map(s => s.id));
  if (data.cards.some(card => card.noteId && !notes.has(card.noteId))) issue("Eine Lernkarte verweist auf eine fehlende Notiz.");
  if (data.quizQuestions.some(question => question.noteIds?.some(noteId => !notes.has(noteId)))) issue("Eine Testaufgabe verweist auf eine fehlende Lernnotiz.");
  for (const collection of data.learningCollections) {
    if (collection.noteIds.some(id => !notes.has(id))) issue("Eine Lernsammlung verweist auf eine fehlende Notiz.");
    if (collection.questionIds.some(id => !questions.has(id))) issue("Eine Lernsammlung verweist auf eine fehlende Testaufgabe.");
    if (collection.cardIds.some(id => !cards.has(id))) issue("Eine Lernsammlung verweist auf eine fehlende Lernkarte.");
    if (collection.pathIds.some(id => !paths.has(id))) issue("Eine Lernsammlung verweist auf einen fehlenden Lernpfad.");
    if (collection.scriptIds?.some(id => !scripts.has(id))) issue("Eine Lernsammlung verweist auf ein fehlendes Skript.");
  }
  if (stepIds.size !== steps.length) issue("Lernschritte müssen eindeutige IDs haben.");
  for (const n of data.notes) {
    if (n.topicId && !topics.has(n.topicId)) issue("Eine Notiz verweist auf ein fehlendes Thema.");
    if (n.relatedIds.some(related => !notes.has(related) || related === n.id)) issue("Ungültige Notizverknüpfung.");
  }
  if (steps.some(s => !notes.has(s.noteId))) issue("Ein Lernschritt verweist auf eine fehlende Notiz.");
  if (data.completedStepIds.some(step => !stepIds.has(step))) issue("Der Lernfortschritt enthält fehlende Schritte.");
});
export type Topic = z.infer<typeof topicSchema>;
export type Note = z.infer<typeof noteSchema>;
export type EntryProgress = z.infer<typeof entryProgressSchema>;
export type LearningPath = z.infer<typeof pathSchema>;
export type Flashcard = z.infer<typeof flashcardSchema>;
export type FlashcardPriority = NonNullable<Flashcard["priority"]>;
export type LearningCollection = z.infer<typeof learningCollectionSchema>;
export type Script = z.infer<typeof scriptSchema>;
export type ScriptChapter = z.infer<typeof scriptChapterSchema>;
export type LearningFocus = z.infer<typeof learningFocusSchema>;
export type FlashcardSession = z.infer<typeof flashcardSessionSchema>;
export type TutorPlan = z.infer<typeof tutorPlanSchema>;
export type TutorSession = z.infer<typeof tutorSessionSchema>;
export type TutorWeek = z.infer<typeof tutorWeekSchema>;
export type DailyPackage = z.infer<typeof dailyPackageSchema>;
export type LearningDay = z.infer<typeof dailyPackageDaySchema>;
export type ExerciseRecord = z.infer<typeof exerciseRecordSchema>;
export type LessonResult = z.infer<typeof lessonResultSchema>;
export type LanguageRound = z.infer<typeof languageRoundSchema>;
export type CardReviewDay = z.infer<typeof cardReviewDaySchema>;
export type CardReviewEvent = z.infer<typeof cardReviewEventSchema>;
export type TutorCheckpointDecision = z.infer<typeof tutorCheckpointDecisionSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
export type Thinking = z.infer<typeof thinkingSchema>;
export type AlphabetItem = z.infer<typeof alphabetSchema>[number];
export type AlphabetWay = AlphabetItem["way"];
export type ThinkingFamily = (typeof THINKING_FAMILIES)[number];
export type ThinkingFocus = (typeof THINKING_FOCUS)[number];
export type QuizQuestion = z.infer<typeof quizQuestionSchema>;
export type QuizRun = z.infer<typeof quizRunSchema>;
export type LearningReminder = z.infer<typeof learningReminderSchema>;
export type Snapshot = { workspace: Workspace; revision: number };
export const emptyWorkspace: Workspace = { schemaVersion: 1, notes: [], topics: [], paths: [], completedStepIds: [], cards: [], quizQuestions: [], quizRuns: [], learningReminders: [], learningCollections: [] };

/** A new card, on request prepared from an entry. */
export function newFlashcard(note?: Note): Flashcard {
  return { id: crypto.randomUUID(), question: note?.title ?? "", answer: note?.summary ?? "", noteId: note?.id ?? null, priority: null, dueAt: new Date().toISOString(), intervalDays: 0, reviews: 0 };
}

export function reviewCard(card: Flashcard, known: boolean, now = new Date()): Flashcard {
  // An overdue card that is still known has proven the whole gap since its last
  // review, so the next step starts from that gap instead of the planned interval.
  const elapsedDays = card.reviews > 0 ? Math.floor((now.getTime() - (Date.parse(card.dueAt) - card.intervalDays * 86400000)) / 86400000) : 0;
  const reached = Math.max(card.intervalDays, elapsedDays);
  const intervalDays = known ? [1, 3, 7, 14, 30].find(days => days > reached) ?? 30 : 0;
  return { ...card, intervalDays, reviews: card.reviews + 1, dueAt: new Date(now.getTime() + (known ? intervalDays * 86400000 : 600000)).toISOString() };
}

export function normalizeTags(value: string): string[] {
  return [...new Set(value.split(",").map(s => s.trim().toLocaleLowerCase("de")).filter(Boolean))];
}
export function pathProgress(path: LearningPath, completed: string[]) {
  const done = path.steps.filter(step => completed.includes(step.id)).length;
  return { done, total: path.steps.length, percent: path.steps.length ? Math.round(done / path.steps.length * 100) : 0 };
}
