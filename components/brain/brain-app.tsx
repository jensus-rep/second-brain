"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Archive, CalendarCheck, ChevronRight, FileText, Layers3, Plus, RotateCcw, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Empty, EmptyTitle } from "@/components/ui/empty";
import { LoadingLine, StartLoading, ViewLoading } from "./loading";
import { Toaster } from "@/components/ui/sonner";
import { areaScope } from "@/lib/brain/area-practice";
import { findStop, type CourseStop } from "@/lib/brain/area-course";
import { cardStatusIndex, studyRound } from "@/lib/brain/card-status";
import { chronological, noteDates } from "@/lib/brain/content-blocks";
import { dailyTopics } from "@/lib/brain/daily-package";
import { findPackage } from "@/lib/brain/focus-path";
import { startGuide } from "@/lib/brain/guided-reading";
import { roundTopic } from "@/lib/brain/daily-round";
import type { LanguageCourse } from "@/lib/brain/language-course";
import { areaTopicId, languageAreas } from "@/lib/brain/languages";
import { collectionItems, learningCollections } from "@/lib/brain/learning-collections";
import { recommendLearning, type LearningAction } from "@/lib/brain/learning-resume";
import { DAILY_PACKAGE_DECK, newFlashcard, type Flashcard, type LearningPath, type Note, type Drill, type Pattern, type ThinkingFocus, type Topic, type Workspace } from "@/lib/brain/model";
import type { RoundStepId } from "@/lib/brain/rounds";
import type { BrainView, Route } from "@/lib/brain/routes";
import { practiceTopicId } from "@/lib/brain/routes";
import { startTutorSession, tutorSessionInsights } from "@/lib/brain/tutor-session";
import { useBrain } from "@/lib/brain/use-brain";
import { clearCachedWorkspace } from "@/lib/brain/workspace-cache";
import type { AreaCourseActions } from "./area-course";
import { EntrySheet, type EntryRequest } from "./entry-parts";
import { KnowledgeContext, type KnowledgeApi } from "./knowledge-context";
import { KnowledgeLandscape } from "./knowledge-landscape";
import { LearningTransition } from "./learning-transition";
import type { TutorMode } from "./learning-tutor";
import { ALL_ENTRIES, LibraryView, type LibraryFilter } from "./library-view";
import type { QuizLaunchRequest } from "./quizzes";
import type { SearchAction } from "./search-dialog";
import { AppHeader, BottomBar, ShellProvider, ToolHead, type ShellApi } from "./shell";
import { GlossaryProvider } from "./term-preview";
import { TopicTree } from "./topic-tree";
import { useAssistantTools } from "./use-assistant-tools";
import { useNavigation } from "./use-navigation";
import { useLandscapeMotion } from "./use-landscape-motion";
import { useDailyRound, useFocus, useLanguages, useLessons, useRoundSteps } from "./use-rounds";

// Views that are not on the first screen load on demand and are fetched in the
// background once the app is idle, so switching to them stays instant.
const load = {
  today: () => import("./today-view"), round: () => import("./daily-round"), focus: () => import("./focus"), focusRound: () => import("./focus-round"), practice: () => import("./practice"), language: () => import("./language-round"), lesson: () => import("./course-lesson"), area: () => import("./area-view"), search: () => import("./search-dialog"),
  reader: () => import("./note-reader"), cards: () => import("./flashcards"), quizzes: () => import("./quizzes"), thinking: () => import("./thinking"), electronics: () => import("./electronics"),
  scripts: () => import("./scripts"), tutor: () => import("./learning-tutor"), collections: () => import("./learning-collections"),
  paths: () => import("./learning-paths"), connections: () => import("./knowledge-connections"), editors: () => import("./editors"),
  transfer: () => import("./transfer-dialog"), keys: () => import("./access-keys-dialog"),
};
const TodayView = dynamic(() => load.today().then(m => m.TodayView), { loading: ViewLoading });
const DailyRound = dynamic(() => load.round().then(m => m.DailyRound), { loading: ViewLoading });
const FocusView = dynamic(() => load.focus().then(m => m.FocusView), { loading: ViewLoading });
const FocusRound = dynamic(() => load.focusRound().then(m => m.FocusRound), { loading: ViewLoading });
const LanguageRound = dynamic(() => load.language().then(m => m.LanguageRound), { loading: ViewLoading });
const PracticeRound = dynamic(() => load.practice().then(m => m.PracticeRound), { loading: ViewLoading });
const CourseLessonView = dynamic(() => load.lesson().then(m => m.CourseLessonView), { loading: ViewLoading });
const AreaView = dynamic(() => load.area().then(m => m.AreaView), { loading: ViewLoading });
const SearchDialog = dynamic(() => load.search().then(m => m.SearchDialog));
const NoteReader = dynamic(() => load.reader().then(m => m.NoteReader));
const GuidedReader = dynamic(() => import("./guided-reader").then(m => m.GuidedReader));
const Flashcards = dynamic(() => load.cards().then(m => m.Flashcards), { loading: ViewLoading });
const FlashcardEditor = dynamic(() => load.cards().then(m => m.FlashcardEditor));
const Quizzes = dynamic(() => load.quizzes().then(m => m.Quizzes), { loading: ViewLoading });
const LearningReminders = dynamic(() => load.quizzes().then(m => m.LearningReminders));
const ThinkingTraining = dynamic(() => load.thinking().then(m => m.ThinkingTraining), { loading: ViewLoading });
const ElectronicsLab = dynamic(() => load.electronics().then(m => m.ElectronicsLab), { loading: ViewLoading });
const Scripts = dynamic(() => load.scripts().then(m => m.Scripts), { loading: ViewLoading });
const LearningTutor = dynamic(() => load.tutor().then(m => m.LearningTutor), { loading: ViewLoading });
const LearningCollectionsOverview = dynamic(() => load.collections().then(m => m.LearningCollectionsOverview), { loading: ViewLoading });
const LearningPaths = dynamic(() => load.paths().then(m => m.LearningPaths), { loading: ViewLoading });
const KnowledgeConnections = dynamic(() => load.connections().then(m => m.KnowledgeConnections), { loading: ViewLoading });
const NoteEditor = dynamic(() => load.editors().then(m => m.NoteEditor));
const TopicEditor = dynamic(() => load.editors().then(m => m.TopicEditor));
const PathEditor = dynamic(() => load.editors().then(m => m.PathEditor));
const TransferDialog = dynamic(() => load.transfer().then(m => m.TransferDialog));
const AccessKeysDialog = dynamic(() => load.keys().then(m => m.AccessKeysDialog));
function preloadViews() { for (const loader of Object.values(load)) void loader().catch(() => undefined); }

type CollectionView = "flashcards" | "quizzes";
/** What the card, test or thinking view does as soon as it opens, and the view it leads back to. */
type Launch = {
  cards?: { request: number; mode: "due" | "all"; ids?: string[] };
  resume?: number;
  quiz?: QuizLaunchRequest;
  thinking?: ThinkingFocus;
  pattern?: Pattern;
  drill?: Drill;
  result?: { id: string; runId: string; collectionId?: string };
  returnTo?: Route;
};
type Editor = { kind: "note"; note: Note } | { kind: "topic"; topic: Topic } | { kind: "path"; path: LearningPath } | { kind: "card"; card: Flashcard };

const UNASSIGNED = "::unassigned";
const STUDY_ROUND = 20;
const DAILY_VIEWS = new Set<BrainView>(["home", "today", "round"]);
const FOCUS_VIEWS = new Set<BrainView>([...DAILY_VIEWS, "focus"]);
/** Views with numbers that depend on the time, such as due cards. */
const LIVE_VIEWS = new Set<BrainView>([...FOCUS_VIEWS, "area", "library", "thinking", "tutor"]);
/** Tools and forms are easier to read at a fixed width; everything else uses the whole screen. */
const TOOL_VIEWS = new Set<BrainView>(["thinking", "tutor", "flashcards", "quizzes", "topics", "connections", "paths", "collections"]);
const LEARNING_VIEWS = new Set<BrainView>(["thinking", "tutor", "flashcards", "quizzes"]);
// Event handlers read the clock; keeping the call outside the component tells the compiler it never runs during render.
const currentTime = () => Date.now();
// Every start of a card round has its own number, so the card view answers each of them once.
let lastRequest = 0;
const nextRequest = () => ++lastRequest;

async function signOut() {
  await clearCachedWorkspace();
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
  window.location.assign("/login");
}

/** The entries around an open one: the list it was opened from, otherwise its folder. People and events are read along the timeline, all others newest first. */
function readingOrder(notes: Note[], note: Note, sequence?: string[]): Note[] {
  if (sequence?.includes(note.id)) return sequence.flatMap(id => notes.find(item => item.id === id) ?? []);
  const siblings = notes.filter(item => item.topicId === note.topicId && item.archived === note.archived), dates = noteDates(notes);
  return siblings.some(item => dates.has(item.id)) ? chronological(siblings, dates) : siblings.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function BrainApp({ cacheKey }: { cacheKey?: string }) {
  const brain = useBrain(cacheKey);
  const { workspace: w, loading, saving, save } = brain;
  const [clock, setClock] = useState(currentTime);
  const landscape = useLandscapeMotion();

  const [launch, setLaunch] = useState<Launch>({});
  const [studying, setStudying] = useState(false);
  const [collectionId, setCollectionId] = useState("");
  const [roundStep, setRoundStep] = useState<RoundStepId | null>(null);
  const [tutorMode, setTutorMode] = useState<TutorMode>("guided");
  const [tutorLaunching, setTutorLaunching] = useState(false);
  const [library, setLibrary] = useState<LibraryFilter>(ALL_ENTRIES);
  const [preview, setPreview] = useState<EntryRequest | null>(null);
  const [sequence, setSequence] = useState<string[]>();
  const [guidedId, setGuidedId] = useState<string>();
  const [readerDirection, setReaderDirection] = useState<"forward" | "backward">();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [search, setSearch] = useState<{ open: boolean; preset: { query: string } | null }>({ open: false, preset: null });
  const [showTransfer, setShowTransfer] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  // Dialogs load on first use and then stay mounted, so follow-up dialogs and close animations keep working.
  const [mounted, setMounted] = useState({ search: false, transfer: false, keys: false });
  if (search.open && !mounted.search || showTransfer && !mounted.transfer || showKeys && !mounted.keys) setMounted({ search: mounted.search || search.open, transfer: mounted.transfer || showTransfer, keys: mounted.keys || showKeys });

  // A tutor round that is still being prepared must not take over a view or a search that was opened meanwhile.
  const visits = useRef(0);
  const answersOpen = useRef(false);
  const [answersPending, setAnswersPending] = useState(false);
  const onAnswersPending = useCallback((pending: boolean) => { answersOpen.current = pending; setAnswersPending(pending); }, []);
  const { route, noteId, fromId, go, leave, openNote: showNote, backToNote, closeNote } = useNavigation({
    mayLeave() {
      if (answersOpen.current) toast.info("Speichere zuerst die offenen Antworten in deiner Lernrunde.");
      return !answersOpen.current;
    },
    onEnter(next, from) {
      landscape.depart(next, from);
      visits.current++; setClock(currentTime()); setLaunch({}); setStudying(false); setPreview(null); setSearch(current => current.open ? { ...current, open: false } : current);
      // Choosing the open library again shows everything; coming back from elsewhere keeps the choice.
      if (next.view === "library" && from.view === "library") setLibrary(ALL_ENTRIES);
    },
  });
  const { view } = route;

  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 1500));
    idle(preloadViews);
  }, []);
  useEffect(() => {
    if (!LIVE_VIEWS.has(view)) return;
    const timer = setInterval(() => setClock(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [view]);

  const editing = !!editor, note = w.notes.find(item => item.id === noteId);
  const openSearch = useCallback((query?: string) => { visits.current++; setSearch(current => ({ open: true, preset: query === undefined ? current.preset : { query } })); }, []);
  useEffect(() => {
    if (editing) return;
    const onKey = (event: KeyboardEvent) => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); openSearch(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, openSearch]);

  // Reading
  const order = useMemo(() => note ? readingOrder(w.notes, note, sequence) : [], [w.notes, note, sequence]);
  const position = note ? order.indexOf(note) : -1;
  function openNote(id: string, ids?: string[], turning = false) {
    if (id === noteId) return;
    setReaderDirection(order[position + 1]?.id === id ? "forward" : order[position - 1]?.id === id ? "backward" : undefined);
    // Following a link inside an entry keeps the order it was opened in.
    if (!noteId || ids) setSequence(ids && [...new Set(ids)]);
    setPreview(null);
    // A link can be gone back; turning to the neighbour is a step along the row.
    showNote(id, noteId && !turning ? noteId : "");
  }
  const previewNote: KnowledgeApi["previewNote"] = (id, options) => setPreview({ noteId: id, ...options });
  function openLibrary(filter: Partial<LibraryFilter>) { if (go({ view: "library" })) setLibrary({ ...ALL_ENTRIES, ...filter }); }
  const openArea = (topicId: string) => { if (topicId === UNASSIGNED) openLibrary({ areaId: UNASSIGNED }); else go({ view: "area", topicId }); };
  const openScript = (scriptId: string, chapterId?: string) => go({ view: "scripts", scriptId, chapterId });

  // Editing
  function newNote(topicId?: string | null, draft: Partial<Note> = {}) {
    const now = new Date().toISOString();
    setEditor({ kind: "note", note: { id: crypto.randomUUID(), title: "", summary: "", content: "", topicId: topicId && w.topics.some(topic => topic.id === topicId) ? topicId : null, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: now, updatedAt: now, ...draft } });
  }
  const newTopic = (parentId: string | null = null) => setEditor({ kind: "topic", topic: { id: crypto.randomUUID(), title: "", description: "", color: "blue", parentId } });
  const newPath = () => setEditor({ kind: "path", path: { id: crypto.randomUUID(), title: "", description: "", steps: [] } });
  const newCard = (from?: Note) => setEditor({ kind: "card", card: newFlashcard(from) });
  const changeNote = (target: Note, change: Partial<Note>, message: string) => void save(state => ({ ...state, notes: state.notes.map(item => item.id === target.id ? { ...item, ...change } : item) }), message);

  // Learning
  const inFlow = (view === "flashcards" || view === "quizzes") && !!launch.returnTo;
  /** Opens cards or tests with a task. It leads back to the view it was started from, also from cards on to the test. */
  function openTask(target: CollectionView, task: Launch, collection = collectionId) {
    if (!go({ view: target }, { replace: inFlow })) return;
    setCollectionId(collection);
    setLaunch({ ...task, returnTo: inFlow ? launch.returnTo : view === target ? undefined : route });
  }
  const openOverview = (target: CollectionView, collection: string) => { if (go({ view: target })) setCollectionId(collection); };
  const startCards = (collection: string | null, mode: "due" | "all", ids?: string[]) => openTask("flashcards", { cards: { request: nextRequest(), mode, ids } }, collection ?? "");
  function studyCards(ids: string[]) {
    if (!ids.length) return;
    // A round inside the matching collection keeps its history and its pause state.
    const collection = learningCollections(w).find(item => { const known = new Set(collectionItems(w, item).cards.map(card => card.id)); return ids.every(id => known.has(id)); });
    startCards(collection?.id ?? null, "all", ids);
  }
  function studyNotes(ids: string[]) {
    const wanted = new Set(ids);
    studyCards(w.cards.filter(card => card.noteId && wanted.has(card.noteId)).sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id)).slice(0, STUDY_ROUND).map(card => card.id));
  }
  const openResult = (runId: string, collection: string | null) => openTask("quizzes", { result: { id: crypto.randomUUID(), runId, collectionId: collection ?? undefined } });
  function openTutor(mode?: TutorMode) {
    if (launch.returnTo?.view === "tutor") leave(launch.returnTo); else if (!go({ view: "tutor" }, { replace: inFlow })) return;
    if (mode) setTutorMode(mode);
  }
  const tutorStarting = useRef(false);
  async function startTutor(focus: string | null) {
    if (saving || tutorStarting.current) return;
    tutorStarting.current = true;
    setTutorLaunching(true);
    const visit = visits.current, sessionId = crypto.randomUUID();
    let started: Workspace | null = null;
    try {
      const ok = await save(current => {
        const recommendation = recommendLearning(current, Date.now());
        if (recommendation.collectionId !== focus) throw new Error("Dein Lernfokus hat sich geändert. Öffne den aktuellen Tutor.");
        started = startTutorSession(current, recommendation, sessionId);
        return started;
      }, "");
      if (!ok || !started || visits.current !== visit) return;
      const next = tutorSessionInsights(started, recommendLearning(started)).action;
      if (next) onAction(next);
    } finally { tutorStarting.current = false; setTutorLaunching(false); }
  }
  function onAction(action: LearningAction) {
    const collection = action.collectionId ?? "";
    const startQuiz = (request: Omit<QuizLaunchRequest, "id" | "collectionId">) => openTask("quizzes", { quiz: { id: crypto.randomUUID(), collectionId: collection || undefined, ...request } }, collection);
    switch (action.kind) {
      case "tutor-session": void startTutor(action.collectionId); break;
      case "open-collection": if (collection) go({ view: "collections", collectionId: collection }); else go({ view: "library" }); break;
      case "review-cards": startCards(action.collectionId, action.mode, action.cardIds); break;
      case "resume-cards": if (collection === DAILY_PACKAGE_DECK) go({ view: "round" }); else openTask("flashcards", { resume: nextRequest() }, collection); break;
      case "resume-quiz": if (!resumeRound(action.runId)) openTask("quizzes", {}, collection); break;
      case "exam-simulation": setTutorMode("exam"); startQuiz({ mode: "exam-simulation", subject: action.subject, questionCount: action.questionCount, minutes: action.minutes }); break;
      case "practice": startQuiz({ mode: "practice", subject: action.subject, questionCount: action.questionCount }); break;
      case "checkpoint": startQuiz({ mode: "checkpoint", subject: action.subject, questionCount: action.questionCount, questionIds: action.questionIds, cardCheckpoint: action.cardCheckpoint, tutorWeekCheckpoint: action.tutorWeekCheckpoint, tutorSessionId: action.tutorSessionId }); break;
      case "preparation": startQuiz({ mode: "preparation", subject: action.subject, concept: action.concept, tutorWeekStartedOn: action.tutorWeekStartedOn }); break;
      case "review-concept": startQuiz({ mode: "preparation", subject: action.subject, concept: action.concept }); break;
    }
  }
  const consumeLaunch = useCallback((done: Partial<Launch>) => setLaunch(current => ({ ...current, ...done })), []);
  const onCardsStudied = useCallback((active: boolean) => { setStudying(active); if (active) consumeLaunch({ cards: undefined }); }, [consumeLaunch]);
  const onCardsResumed = useCallback(() => consumeLaunch({ resume: undefined }), [consumeLaunch]);
  const onQuizLaunched = useCallback(() => consumeLaunch({ quiz: undefined }), [consumeLaunch]);
  const onThinkingBegun = useCallback(() => consumeLaunch({ thinking: undefined, pattern: undefined, drill: undefined }), [consumeLaunch]);
  const onResultShown = useCallback(() => consumeLaunch({ result: undefined }), [consumeLaunch]);

  // The round of the day and the courses of the languages
  const steps = useRoundSteps(w, save), ready = brain.revision >= 0;
  const focus = useFocus(steps, FOCUS_VIEWS.has(view) && ready, packageId => { go({ view: "focus", packageId }, { replace: view === "focus" && !!route.packageId }); });
  const packageOpen = view === "focus" && focus ? findPackage(focus.path, route.packageId) : null;
  const daily = useDailyRound(steps, clock, DAILY_VIEWS.has(view) && ready, focus?.path ?? null);
  const languages = useLanguages(steps, clock, !ready ? null : view === "today" ? "all" : (view === "area" || view === "round") && route.topicId ? { topicId: route.topicId } : null);
  const lessons = useLessons(steps, ready && (view === "today" || view === "round" || view === "area" || view === "lesson"));
  const lessonOpen = view === "lesson" ? findStop(lessons.courses, route.lessonId) : null, practiceOpen = view === "lesson" ? w.topics.find(topic => topic.id === practiceTopicId(route.lessonId)) : undefined;
  const openLesson = (lessonId: string) => { go({ view: "lesson", lessonId }, { replace: view === "lesson" }); };
  const lessonActions: AreaCourseActions = { open: (stop: CourseStop) => stop.kind === "read" ? openNote(stop.noteId) : openLesson(stop.id), tick: lessons.tick };
  function startThinking(focus: ThinkingFocus, pattern?: Pattern, drill?: Drill) { if (go({ view: "thinking" })) setLaunch({ thinking: focus, pattern, drill }); }
  // A round of a language stays open until it is left, also with its result.
  const languageOpen = view === "round" ? languages.courses.find(course => course.topicId === route.topicId && course.latest) : undefined;
  function startLanguage({ topicId, language, round }: LanguageCourse, step: RoundStepId | null = null) {
    if (!round || !go({ view: "round", topicId }, { replace: view === "round" })) return;
    if (!round.saved) languages.start(language);
    setRoundStep(step);
  }
  /** A test that belongs to an open round goes on there. */
  function resumeRound(runId: string): boolean {
    const id = w.quizRuns.find(run => run.id === runId)?.dailyPackageId;
    const language = id && w.languageRounds?.find(item => item.id === id && !item.completedAt)?.language, area = languageAreas(w).find(item => item.language === language);
    if (id?.startsWith("fokus-")) return go({ view: "focus", packageId: id }, { replace: view === "focus" });
    if (!id || !area && w.dailyPackage?.id !== id) return false;
    setRoundStep("quiz");
    return go({ view: "round", topicId: area?.topicId }, { replace: view === "round" });
  }
  // Without a package of today the round has nothing to go on with: a new day or a start that was not saved.
  const roundOpen = view === "round" && !route.topicId && !!daily && !(daily.status.stage === "ready" && daily.status.proposal);
  function startRound({ step = null, short = false }: { step?: RoundStepId | null; short?: boolean } = {}) {
    if (!daily || !go({ view: "round" }, { replace: view === "round" })) return;
    if ((daily.status.stage === "ready" || daily.round.finished) && daily.status.proposal) void daily.start(short);
    setRoundStep(step);
  }
  function reviewStep(step: RoundStepId) {
    const item = daily?.status.package, run = item && w.quizRuns.find(entry => entry.dailyPackageId === item.id && entry.finishedAt);
    if (step === "thinking" || step === "alphabet") go({ view: "thinking" });
    else if (step === "focus") go({ view: "focus" });
    else if (step === "lesson" && item?.lessonId) openLesson(item.lessonId);
    else if (step === "read" && item?.reading) openNote(item.reading.noteId);
    else if (step === "quiz" && run) openResult(run.id, run.collectionId ?? null);
  }

  useAssistantTools({ workspace: w, revision: brain.revision, loading, saving, save, answersPending: () => answersOpen.current, editing,
    openTutor: () => openTutor(), search: openSearch, draftNote: (title, content) => newNote(view === "area" ? route.topicId : null, { title, content }) });

  const status = useMemo(() => cardStatusIndex(w, clock), [w, clock]);
  async function guide(id: string, ids?: string[], pathId?: string) {
    const target = w.notes.find(item => item.id === id);
    if (!target || saving) return;
    const list = readingOrder(w.notes, target, ids ?? (noteId === id ? sequence : undefined)).map(item => item.id);
    const selection = { ids: list.slice(list.indexOf(id)), pathId: pathId ?? (view === "paths" ? route.pathId : undefined) };
    if (await save(state => startGuide(state, selection), "")) {
      setPreview(null);
      setGuidedId(id);
    }
  }
  const knowledge: KnowledgeApi = { workspace: w, save, saving, guide, status, openNote: (id, ids) => openNote(id, ids), previewNote, studyNotes, studyCards, openLesson };
  const shell: ShellApi = {
    go, leave, openLibrary, openSearch: () => openSearch(), openTransfer: () => setShowTransfer(true), openKeys: () => setShowKeys(true),
    signOut() { if (answersOpen.current) toast.info("Speichere zuerst die offenen Antworten in deiner Lernrunde."); else void signOut(); }, transferDisabled: answersPending,
  };
  function searchActions(): SearchAction[] {
    // Due cards count where the packages learn; languages bring them back in their own rounds.
    const topics = dailyTopics(w), focused = topics.filter(item => item.focused), scope = new Set((focused.length ? focused : topics).flatMap(item => [...areaScope(w, item.topic.id)]));
    const notes = new Set(w.notes.filter(item => !item.archived && scope.has(item.topicId ?? "")).map(item => item.id));
    const due = studyRound(w.cards.filter(card => notes.has(card.noteId ?? "")), clock, "due");
    return [
      { label: "Heute lernen", icon: CalendarCheck, run: () => go({ view: "today" }) },
      ...(due ? [{ label: "Fällige Karten wiederholen", icon: RotateCcw, run: () => studyCards(due.ids) }] : []),
      { label: "Elektronik bauen", icon: Zap, run: () => go({ view: "electronics" }) },
      { label: "Neue Notiz", icon: Plus, run: () => newNote() },
      { label: "Karten verwalten", icon: Layers3, run: () => go({ view: "flashcards" }) },
      { label: "Import und Sicherung", icon: Archive, run: () => setShowTransfer(true) },
    ];
  }

  // Navigation intent already describes the learning scene on its first render.
  // Child effects report later updates, such as pausing a card round.
  const building = view === "electronics" && !!route.itemId && !/^(labor|teil-)/.test(route.itemId);
  const focused = building || roundOpen || !!languageOpen || !!lessonOpen || !!practiceOpen || !!packageOpen || view === "flashcards" && (studying || !!launch.cards || !!launch.resume)
    || view === "quizzes" && (studying || !!launch.quiz || !!launch.result || w.quizRuns.some(run => !run.finishedAt)) || view === "thinking" && (studying || !!launch.thinking);
  const createButton = (label: string, onClick: () => void) => <Button variant="outline" size="icon" aria-label={label} title={label} disabled={loading} onClick={onClick}><Plus aria-hidden="true" /></Button>;

  function today(): ReactNode {
    if (!daily) return null;
    if (roundOpen) return <DailyRound daily={daily} focus={focus} lessons={lessons} firstStep={roundStep} revision={brain.revision} save={steps.save} saving={saving} now={clock} onAction={onAction} onOpenNote={openNote} onExit={() => leave({ view: "today" })} />;
    return <TodayView daily={daily} focus={focus} courses={languages.courses} lessons={lessons.courses.filter(course => course.teaches)} now={clock} onStart={startRound} onStartLanguage={startLanguage} onStartThinking={startThinking} onOpenLesson={lessonActions.open} onReviewStep={reviewStep}><LearningReminders workspace={w} save={save} saving={saving} onOpen={() => go({ view: "quizzes" })} /></TodayView>;
  }
  function area(): ReactNode {
    const root = w.topics.find(topic => topic.id === areaTopicId(w, route.topicId));
    return root ? <AreaView key={root.id} onReady={landscape.showArea} root={root} focusId={route.topicId!} tab={route.tab} languages={languages} lessons={lessons.courses.find(course => course.teaches && course.topicId === root.id)} lessonActions={lessonActions} now={clock} saving={saving} onAction={onAction} onNewNote={() => newNote(route.topicId)} onRead={openScript} onStartLanguage={startLanguage} />
      : <Empty><EmptyTitle>Dieses Gebiet gibt es nicht mehr</EmptyTitle><Button variant="outline" onClick={() => go({ view: "home" }, { replace: true })}>Zum Start</Button></Empty>;
  }
  function content(): ReactNode {
    switch (view) {
      case "home": return <KnowledgeLandscape workspace={w} onReady={landscape.showMap} onNewNote={() => newNote()}
        today={daily && (daily.status.stage !== "ready" || daily.status.proposal) ? { label: daily.round.finished ? "Für heute geschafft" : `Heute: ${roundTopic(w, daily.status)}`, done: daily.round.finished, minutes: daily.round.minutes, stations: daily.round.steps.map(step => step.title) } : null} path={focus?.path ?? null} />;
      case "today": return today();
      // Without a round to go on with, the course of the language or Heute offers the next one.
      case "round": return !route.topicId ? today() : languageOpen ? <LanguageRound course={languageOpen} languages={languages} firstStep={roundStep} revision={brain.revision} save={steps.save} saving={saving} onAction={onAction} onOpenNote={openNote}
        onContinue={() => startLanguage(languageOpen)} onExit={() => leave({ view: "area", topicId: languageOpen.topicId })} /> : area();
      case "lesson": return lessonOpen ? <CourseLessonView key={lessonOpen.stop.id} course={lessonOpen.course} stage={lessonOpen.stage} stop={lessonOpen.stop} onFinish={(missed, exercises, results) => lessons.finish(lessonOpen.stop.id, missed, exercises, results)}
        onOpen={lessonActions.open} onOpenNote={openNote} onExit={() => leave({ view: "area", topicId: lessonOpen.course.topicId })} />
        : practiceOpen ? <PracticeRound key={practiceOpen.id} workspace={steps.workspace} area={practiceOpen} now={clock} onAnswer={lessons.practise} onOpenNote={openNote} onExit={() => leave({ view: "area", topicId: practiceOpen.id, tab: "practice" })} />
        : <Empty><EmptyTitle>Diese Lektion gibt es nicht mehr</EmptyTitle><Button variant="outline" onClick={() => go({ view: "today" }, { replace: true })}>Zu Heute</Button></Empty>;
      case "focus": return !focus ? <Empty><EmptyTitle>Für den Fokuspfad fehlt noch ein Gebiet</EmptyTitle></Empty> : packageOpen ? <FocusRound key={packageOpen.id} focus={focus} item={packageOpen} workspace={steps.workspace} revision={brain.revision} save={steps.save} saving={saving} onAction={onAction} onOpenNote={openNote} onExit={() => leave({ view: "focus" })} />
        : <FocusView focus={focus} />;
      case "library": return <LibraryView filter={library} onFilter={setLibrary} loading={loading} onNewNote={() => newNote(library.areaId)} />;
      case "area": return area();
      case "scripts": return <Scripts workspace={w} save={save} saving={saving} selectedId={route.scriptId ?? null} startChapterId={route.chapterId} onSelect={openScript} onLeave={() => leave({ view: "scripts" })} onOpenNote={openNote} />;
      case "collections": return <LearningCollectionsOverview workspace={w} save={save} saving={saving} collectionId={route.collectionId ?? ""} onCollectionChange={id => { if (id) go({ view: "collections", collectionId: id }); else leave({ view: "collections" }); }} onOpenNote={openNote}
        onOpenCards={id => openOverview("flashcards", id)} onOpenQuizzes={id => openOverview("quizzes", id)} onStartCards={id => startCards(id, "due")} onOpenPath={pathId => go({ view: "paths", pathId })} onOpenScript={openScript} />;
      case "tutor": return tutorLaunching ? <LearningTransition title="Deine kurze Lernrunde wird vorbereitet …" description="Dein Tutor stellt die passenden Karten und Fragen zusammen." />
        : <LearningTutor mode={tutorMode} onModeChange={setTutorMode} revision={brain.revision} onOpenCollections={() => go({ view: "collections" })} workspace={w} save={save} saving={saving} now={clock} onAction={onAction} onOpenNote={openNote} onOpenCollection={id => go({ view: "collections", collectionId: id })} onViewResult={openResult} />;
      case "thinking": return <ThinkingTraining workspace={w} save={save} saving={saving} now={clock} begin={launch.thinking} initialPattern={launch.pattern} initialDrill={launch.drill} onBegun={onThinkingBegun} onBack={() => leave({ view: "today" })} onStudyChange={setStudying} />;
      case "electronics": return <ElectronicsLab workspace={w} save={save} saving={saving} itemId={route.itemId} onOpen={(itemId, replace) => go({ view: "electronics", itemId }, { replace })} onLeave={() => leave(route.itemId ? { view: "electronics" } : { view: "today" })} />;
      case "flashcards": return <Flashcards revision={brain.revision} workspace={w} save={save} saving={saving} onLearningAction={onAction} onBackToTutor={() => openTutor()} onExit={launch.returnTo && (() => leave(launch.returnTo!))}
        onEdit={card => setEditor({ kind: "card", card })} onStudyChange={onCardsStudied} onOpenNote={openNote} collectionId={collectionId} onCollectionChange={setCollectionId} startRequest={launch.cards?.request} startMode={launch.cards?.mode} startCardIds={launch.cards?.ids}
        resumeRequest={launch.resume} onResumeRequestConsumed={onCardsResumed} onBackToCollection={collectionId ? () => go({ view: "collections", collectionId }) : undefined} />;
      case "quizzes": return <Quizzes onLearningAction={onAction} workspace={w} save={save} saving={saving} onStudyChange={setStudying} onOpenNote={openNote} collectionId={collectionId} onCollectionChange={setCollectionId} launchRequest={launch.quiz} onLaunchConsumed={onQuizLaunched}
        resultRequest={launch.result} onResultRequestConsumed={onResultShown} onExit={() => leave(launch.returnTo ?? { view: "home" })} onOpenTutor={openTutor} onPendingChange={onAnswersPending} />;
      case "connections": return <KnowledgeConnections workspace={w} open={openNote} />;
      case "paths": {
        const path = w.paths.find(item => item.id === route.pathId);
        return <LearningPaths workspace={w} selected={path} onSelect={pathId => { if (pathId) go({ view: "paths", pathId }); else leave({ view: "paths" }); }} onCreate={newPath} onEdit={item => setEditor({ kind: "path", path: item })} onOpenNote={id => openNote(id, path?.steps.map(step => step.noteId))} save={save} saving={saving} />;
      }
      case "topics": return <section className="topic-browser" aria-label="Themenstruktur">
        <TopicTree topics={w.topics} notes={w.notes} onSelect={openArea} onEdit={topic => setEditor({ kind: "topic", topic })} onCreateChild={newTopic} />
        <button type="button" className="unassigned-topic" onClick={() => openArea(UNASSIGNED)}><FileText size={18} aria-hidden="true" /><span>Ohne Thema</span><strong>{w.notes.filter(item => !item.archived && !item.topicId).length}</strong><ChevronRight size={16} aria-hidden="true" /></button>
      </section>;
    }
  }
  /** Scripts, collections and an open learning path bring their own title. */
  function toolHead(): ReactNode {
    switch (view) {
      case "flashcards": return <ToolHead view={view}>{createButton("Neue Lernkarte", () => newCard())}</ToolHead>;
      case "topics": return <ToolHead view={view}>{createButton("Neues Thema", () => newTopic())}</ToolHead>;
      case "paths": return route.pathId && w.paths.some(path => path.id === route.pathId) ? null : <ToolHead view={view}>{createButton("Neuer Lernpfad", newPath)}</ToolHead>;
      case "quizzes": case "thinking": case "tutor": case "connections": return <ToolHead view={view} />;
      default: return null;
    }
  }

  const waiting = loading && brain.revision < 0;
  return <KnowledgeContext.Provider value={knowledge}><ShellProvider value={shell}><GlossaryProvider notes={w.notes} topics={w.topics} onOpenNote={openNote}><div className="atlas-shell">
    <AppHeader view={view} saving={saving} saveLabel={saving ? "Speichert …" : loading ? "Lädt …" : brain.error ? "Bitte prüfen" : answersPending ? "Antworten offen" : "Gespeichert"} />
    {loading && !waiting && <LoadingLine className="sb-refresh" />}
    <main className={"brain-main" + (focused ? " is-studying" : "")}>
      <div key={view} className={"workspace-content" + (roundOpen || languageOpen || lessonOpen || practiceOpen || packageOpen || building ? " sb-round" : "") + (TOOL_VIEWS.has(view) ? " is-tool" : "") + (LEARNING_VIEWS.has(view) ? " learning-scene" : "")}>
        {!focused && toolHead()}
        {brain.error && <div className="error-banner" role="alert"><p>{brain.error}</p><Button variant="outline" size="sm" disabled={saving || loading} onClick={() => void brain.load()}>Aktuellen Stand laden</Button></div>}
        {waiting ? <StartLoading /> : content()}
      </div>
    </main>
    {!focused && <BottomBar view={view} />}
    <Toaster position="bottom-right" richColors />
    <EntrySheet request={preview} onClose={() => setPreview(null)} />
    {guidedId && <GuidedReader key={guidedId} id={guidedId} revision={brain.revision} onClose={() => setGuidedId(undefined)} />}
    {!guidedId && note && editor?.kind !== "note" && editor?.kind !== "card" && <NoteReader key={note.id} note={note} direction={readerDirection} nextNote={order[position + 1]} previousNote={order[position - 1]} position={position < 0 || order.length < 2 ? undefined : { index: position + 1, total: order.length }}
      objective={view === "paths" ? w.paths.find(path => path.id === route.pathId)?.steps.find(step => step.noteId === note.id)?.objective : undefined}
      closeLabel={focused || LEARNING_VIEWS.has(view) ? "Zurück zum Lernen" : "Zur Übersicht"} workspace={w} saving={saving} onClose={closeNote} onOpen={openNote} onTurn={id => openNote(id, undefined, true)} from={w.notes.find(item => item.id === fromId)} onBack={backToNote} onEdit={() => setEditor({ kind: "note", note })} onFlashcard={() => newCard(note)}
      onFavorite={() => changeNote(note, { favorite: !note.favorite }, note.favorite ? "Favorit entfernt" : "Als Favorit gespeichert")} onArchive={() => changeNote(note, { archived: !note.archived }, note.archived ? "Notiz wiederhergestellt" : "Notiz archiviert")}
      onTopic={openArea} onTag={tag => openLibrary({ tag, state: note.archived ? "archive" : "all" })} />}
    {editor?.kind === "card" && <FlashcardEditor card={editor.card} workspace={w} save={save} saving={saving} collectionId={view === "flashcards" ? collectionId : undefined} onClose={() => setEditor(null)} />}
    {editor?.kind === "note" && <NoteEditor note={editor.note} workspace={w} save={save} saving={saving} onClose={() => setEditor(null)} />}
    {editor?.kind === "topic" && <TopicEditor topic={editor.topic} workspace={w} save={save} saving={saving} onClose={() => setEditor(null)} />}
    {editor?.kind === "path" && <PathEditor path={editor.path} workspace={w} save={save} saving={saving} onClose={() => setEditor(null)} onSaved={() => { go({ view: "paths", pathId: editor.path.id }); setEditor(null); }} />}
    {mounted.search && <SearchDialog open={search.open} onOpenChange={open => setSearch(current => ({ ...current, open }))} preset={search.preset} actions={search.open ? searchActions() : []} openArea={openArea} openTag={tag => openLibrary({ tag })} openScript={openScript}
      openCard={card => { if (card.noteId) previewNote(card.noteId, { cardId: card.id }); else setEditor({ kind: "card", card }); }} />}
    {mounted.transfer && <TransferDialog open={showTransfer} setOpen={setShowTransfer} workspace={w} save={save} saving={saving} onImported={() => go({ view: "home" })} />}
    {mounted.keys && <AccessKeysDialog open={showKeys} setOpen={setShowKeys} />}
  </div></GlossaryProvider></ShellProvider></KnowledgeContext.Provider>;
}
