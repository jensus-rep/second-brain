"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronRight, FileText, GitBranch, GraduationCap, LayoutGrid, Link2, List, Pencil, Plus, Search, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyTitle, EmptyDescription } from "@/components/ui/empty";
import { Toaster } from "@/components/ui/sonner";
import { useBrain } from "@/lib/brain/use-brain";
import { DAILY_PACKAGE_DECK, searchNotes, pathProgress, tutorPlanSchema, type Note, type Topic, type LearningPath, type Workspace, type Flashcard } from "@/lib/brain/model";
import { NoteEditor, TopicEditor, PathEditor } from "./editors";
import { NoteReader } from "./note-reader";
import { Scripts } from "./scripts";
import { searchScripts } from "@/lib/brain/scripts";
import { KnowledgeFilters } from "./knowledge-filters";
import { TransferDialog } from "./transfer-dialog";
import { AccessKeysDialog } from "./access-keys-dialog";
import { Flashcards, FlashcardEditor, newFlashcard } from "./flashcards";
import { Quizzes, LearningReminders, type QuizLaunchRequest } from "./quizzes";
import { LearningOverview } from "./learning-overview";
import { KnowledgeLandscape } from "./knowledge-landscape";
import { AreaView } from "./area-view";
import { KnowledgeContext, type KnowledgeApi } from "./knowledge-context";
import { rootTopicId } from "@/lib/brain/areas";
import { collectionItems, learningCollections } from "@/lib/brain/learning-collections";
import { NoteRows } from "./note-rows";
import { LearningTutor, type TutorMode } from "./learning-tutor";
import { LearningTransition } from "./learning-transition";
import { recommendLearning, type LearningAction } from "@/lib/brain/learning-resume";
import { startTutorSession, tutorSessionInsights } from "@/lib/brain/tutor-session";
import { dailyPackageStatus, startDailyPackage } from "@/lib/brain/daily-package";
import { DailyPackageView, dailySentence } from "./daily-package";
import { examSimulationInsights } from "@/lib/brain/exam-simulation";
import { LearningCollectionsOverview } from "./learning-collections";
import { firstImage, noteExcerpt } from "@/lib/brain/media";
import { MobileNavigation, type BrainView } from "./mobile-navigation";
import { AtlasHeader, AtlasSubnav } from "./atlas-navigation";
import { GlossaryProvider } from "./term-preview";
import { TopicTree } from "./topic-tree";
import { flattenTopics, getTopicAncestors, getTopicDescendantIds, getTopicOptionLabel, getTopicPathLabel } from "@/lib/brain/topics";

type View = BrainView;
const labels: Record<View, string> = { scripts: "Skripte", home: "Mein Überblick", area: "Gebiet", today: "Heute", tutor: "Tutor", library: "Wissensbibliothek", topics: "Themen", collections: "Lernsammlungen", paths: "Lernpfade", connections: "Verbindungen", favorites: "Favoriten", archive: "Archiv", flashcards: "Lernkarten", quizzes: "Tests & Übungen" };
const UNASSIGNED = "::unassigned";
const STUDY_ROUND = 20;
// Event handlers read the clock; keeping the call outside the component tells the compiler it never runs during render.
const currentTime = () => Date.now();
const noteDepth = (): number => Number((window.history.state as { noteDepth?: number } | null)?.noteDepth ?? 0);
const getDate = (date: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", timeZone: "Europe/Berlin" }).format(new Date(date));

async function signOut() {
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
  window.location.assign("/login");
}

function NoteCard({ note, topics, open, toggleFavorite, saving }: { note: Note; topics: Topic[]; open: () => void; toggleFavorite: () => void; saving: boolean }) {
  const topic = topics.find(t => t.id === note.topicId);
  const cover = firstImage(note.content);
  return <article className={"note-card " + (topic?.color ?? "blue")}>
    {cover && <button className="note-cover" onClick={open} aria-label={note.title + " öffnen"}><img src={cover.src} alt={cover.alt} loading="lazy" /></button>}
    <div className="note-card-body"><div className="note-card-top"><span className="topic-caption"><span className={"topic-dot " + (topic?.color ?? "gray")} />{topic ? getTopicPathLabel(topics, topic.id) : "Ohne Thema"}</span><button className={"favorite-button " + (note.favorite ? "is-favorite" : "")} aria-label={note.favorite ? "Aus Favoriten entfernen" : "Zu Favoriten hinzufügen"} disabled={saving} onClick={toggleFavorite}><Star size={16} fill={note.favorite ? "currentColor" : "none"} /></button></div>
    <button className="note-open" onClick={open}><h3>{note.title}</h3><p>{note.summary || noteExcerpt(note.content)}</p></button><footer><span>{getDate(note.updatedAt)}</span>{cover && <span>Mit Abbildung</span>}</footer></div>
  </article>;
}

function KnowledgeMap({ workspace, open }: { workspace: Workspace; open: (id: string) => void }) {
  const all = workspace.notes.filter(n => !n.archived);
  const [selectedTopic, setSelectedTopic] = useState("");
  const scope = getTopicDescendantIds(workspace.topics, selectedTopic);
  const notes = all.filter(n => !selectedTopic || !!n.topicId && scope.has(n.topicId)).slice(0, 40);
  const points = notes.map((note, i) => ({ note, x: 350 + Math.cos(i * 2 * Math.PI / Math.max(notes.length, 1) - Math.PI / 2) * 230, y: 230 + Math.sin(i * 2 * Math.PI / Math.max(notes.length, 1) - Math.PI / 2) * 155 }));
  return <><label className="field knowledge-map-topic-picker"><span>Thema mit Unterthemen</span><select aria-label="Thema der Verbindungen" value={selectedTopic} onChange={event => setSelectedTopic(event.target.value)}><option value="">Alle Themen</option>{flattenTopics(workspace.topics).map(({ topic }) => <option key={topic.id} value={topic.id}>{getTopicOptionLabel(workspace.topics, topic.id)}</option>)}</select></label><div className="knowledge-map"><svg viewBox="0 0 700 460" role="img" aria-label="Verbindungen zwischen deinen Wissensnotizen"><defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="var(--border)" /></pattern></defs><rect width="700" height="460" fill="url(#grid)" />{points.flatMap(p => p.note.relatedIds.map(id => { const target = points.find(t => t.note.id === id); return target ? <line key={p.note.id + id} x1={p.x} y1={p.y} x2={target.x} y2={target.y} stroke="var(--accent-border)" strokeWidth="2" /> : null; }))}{points.map(p => <g key={p.note.id} className="graph-node" role="button" tabIndex={0} aria-label={p.note.title} onClick={() => open(p.note.id)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(p.note.id); } }}><circle cx={p.x} cy={p.y} r="23" fill="white" stroke="var(--primary)" strokeWidth="2" /><text x={p.x} y={p.y + 5} textAnchor="middle" fontSize="14" fill="var(--primary)">{p.note.title.slice(0, 1)}</text><text x={p.x} y={p.y + 44} textAnchor="middle" fontSize="12" fill="var(--foreground)">{p.note.title.length > 25 ? p.note.title.slice(0, 23) + "…" : p.note.title}</text></g>)}</svg><div className="map-caption"><Link2 size={14} />{notes.length} Notizen · Klicke auf einen Gedanken, um weiterzulesen.</div></div>{all.length > 40 && <p className="muted">Die Karte zeigt bis zu 40 Notizen. Grenze die Ansicht über ein Thema ein.</p>}</>;
}

export function BrainApp() {
  const brain = useBrain();
  const { workspace: w, loading, saving, save } = brain;
  const [view, setView] = useState<View>("home");
  const [studying, setStudying] = useState(false);
  const quizPending = useRef(false);
  const tutorStarting = useRef(false);
  const dailyStarting = useRef(false);
  const [tutorLaunching, setTutorLaunching] = useState(false);
  const navigationVersion = useRef(0);
  const [hasQuizPending, setHasQuizPending] = useState(false);
  const onQuizPendingChange = useCallback((pending: boolean) => { quizPending.current = pending; setHasQuizPending(pending); }, []);
  const [learningCollectionId, setLearningCollectionId] = useState("");
  const [cardStartRequest, setCardStartRequest] = useState(0);
  const [cardStartMode, setCardStartMode] = useState<"due" | "all">("due");
  const [cardStartIds, setCardStartIds] = useState<string[] | undefined>();
  const [cardResumeRequest, setCardResumeRequest] = useState(0);
  const [quizLaunchRequest, setQuizLaunchRequest] = useState<QuizLaunchRequest | undefined>();
  const [quizResultRequest, setQuizResultRequest] = useState<{ id: string; runId: string; collectionId?: string } | undefined>();
  const [learningReturnView, setLearningReturnView] = useState<"today" | "tutor">("today");
  const [tutorMode, setTutorMode] = useState<TutorMode>("guided");
  const consumeCardResume = useCallback(() => setCardResumeRequest(0), []);
  const consumeQuizLaunch = useCallback(() => setQuizLaunchRequest(undefined), []);
  const consumeQuizResult = useCallback(() => setQuizResultRequest(undefined), []);
  const onCardStudyChange = useCallback((active: boolean) => { setStudying(active); if (active) setCardStartRequest(0); }, []);
  const [overviewClock, setOverviewClock] = useState(() => Date.now());
  useEffect(() => {
    if (view !== "home" && view !== "today" && view !== "tutor") return;
    const timer = setInterval(() => setOverviewClock(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [view]);
  const [topicId, setTopicId] = useState("");
  const [areaTopicId, setAreaTopicId] = useState("");
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedScriptId, setSelectedScriptId] = useState<string | null>(null);
  const [readingNoteIds, setReadingNoteIds] = useState<string[] | undefined>();
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [editingTopic, setEditingTopic] = useState<Topic | null>(null);
  const [editingPath, setEditingPath] = useState<LearningPath | null>(null);
  const [editingCard, setEditingCard] = useState<Flashcard | null>(null);
  const [selectedPathId, setSelectedPathId] = useState<string | null>(null);
  const [showTransfer, setShowTransfer] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const note = w.notes.find(n => n.id === selectedId);
  const selectedPath = w.paths.find(p => p.id === selectedPathId);
  const topic = w.topics.find(t => t.id === topicId);
  const topicScope = getTopicDescendantIds(w.topics, topicId);
  const matchesTopic = (n: Note) => !topicId || (topicId === UNASSIGNED ? n.topicId === null : !!n.topicId && topicScope.has(n.topicId));
  const topicAncestors = topic ? getTopicAncestors(w.topics, topic.id) : [];
  const areaRoot = w.topics.find(t => t.id === rootTopicId(w.topics, areaTopicId));
  const childTopics = w.topics.filter(t => t.parentId === topicId);
  const activeNotes = w.notes.filter(n => !n.archived);
  const scopeNotes = w.notes.filter(n => n.archived === (view === "archive") && (view !== "favorites" || n.favorite));
  const matched = searchNotes(scopeNotes.filter(n => matchesTopic(n) && (!tag || n.tags.includes(tag))), query, w.topics);
  // A topic opens with its entry notes (tag „einstieg“) first; search results keep their ranking.
  const entryFirst = !!topicId && !query && matched.some(n => n.tags.includes("einstieg"));
  const filtered = entryFirst ? [...matched].sort((a, b) => Number(b.tags.includes("einstieg")) - Number(a.tags.includes("einstieg"))) : matched;
  const readingIds = readingNoteIds ?? (note ? searchNotes(w.notes.filter(n => n.topicId === note.topicId && n.archived === note.archived), "", w.topics).map(n => n.id) : []);
  const readingIndex = note ? readingIds.indexOf(note.id) : -1;
  const nextNote = readingIndex < 0 ? undefined : readingIds.slice(readingIndex + 1).map(id => w.notes.find(n => n.id === id)).find(n => n !== undefined);
  const allTags = [...new Set(scopeNotes.filter(matchesTopic).flatMap(n => n.tags))].sort();
  const freshNote = (): Note => ({ id: crypto.randomUUID(), title: "", summary: "", content: "", topicId: topicId && topicId !== UNASSIGNED ? topicId : null, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  function go(v: View) { if (quizPending.current) { toast.info("Speichere zuerst die offenen Antworten in deiner Lernrunde."); return false; } setSelectedScriptId(null); if (/^#(script|gebiet)=/.test(window.location.hash)) window.history.replaceState(null, "", window.location.pathname + window.location.search); navigationVersion.current += 1; setOverviewClock(currentTime()); setStudying(false); setCardStartRequest(0); setCardResumeRequest(0); setQuizLaunchRequest(undefined); setQuizResultRequest(undefined); if (v === "collections") setLearningCollectionId(""); setView(v); setTopicId(""); setTag(""); setQuery(""); setSelectedPathId(null); window.scrollTo({ top: 0, behavior: "instant" }); return true; }
  function openNote(id: string, sequence?: string[]) {
    if (id === selectedId) return;
    if (!selectedId || sequence) {
      const target = w.notes.find(n => n.id === id);
      const ids = sequence ?? (view === "paths" && selectedPath ? selectedPath.steps.map(step => step.noteId)
        : ["home", "library", "favorites", "archive"].includes(view) && filtered.some(n => n.id === id) ? filtered.map(n => n.id)
          : searchNotes(w.notes.filter(n => n.topicId === target?.topicId && n.archived === target?.archived), "", w.topics).map(n => n.id));
      setReadingNoteIds([...new Set(ids)]);
    }
    setSelectedId(id); window.history.pushState({ noteDepth: noteDepth() + 1 }, "", "#note=" + encodeURIComponent(id));
  }
  function closeNote() { setSelectedId(null); setReadingNoteIds(undefined); window.history.replaceState(null, "", selectedScriptId ? "#script=" + encodeURIComponent(selectedScriptId) : view === "area" ? "#gebiet=" + encodeURIComponent(areaTopicId) : window.location.pathname + window.location.search); }
  // Back from a Gebiet leads to the map again, not through the entries that were closed in between.
  function leaveNote() { if (view === "area" && noteDepth() > 0) window.history.go(-noteDepth()); else closeNote(); }
  function selectScript(id: string | null) { setSelectedScriptId(id); window.history.pushState(null, "", id ? "#script=" + encodeURIComponent(id) : window.location.pathname + window.location.search); }
  function openScript(id: string) { if (go("scripts")) selectScript(id); }
  function openArea(id: string) { if (!go("area")) return; setAreaTopicId(id); window.history.pushState(null, "", "#gebiet=" + encodeURIComponent(id)); }
  function studyNotes(noteIds: string[]) {
    const ids = new Set(noteIds);
    const cards = w.cards.filter(card => card.noteId && ids.has(card.noteId)).sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id)).slice(0, STUDY_ROUND);
    if (!cards.length) return;
    // A round inside the matching collection keeps its history and its pause state.
    const collection = learningCollections(w).find(item => { const known = new Set(collectionItems(w, item).cards.map(card => card.id)); return cards.every(card => known.has(card.id)); });
    setSelectedId(null); setReadingNoteIds(undefined);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    startCollectionCards(collection?.id ?? null, "all", cards.map(card => card.id));
  }
  function setTopic(id: string) { if (go("library")) setTopicId(id); }
  function openCollection(id: string) { go("collections"); setLearningCollectionId(id); }
  function startCollectionCards(id: string | null, mode: "due" | "all" = "due", cardIds?: string[]) { if (!go("flashcards")) return; setLearningCollectionId(id ?? ""); setCardStartMode(mode); setCardStartIds(cardIds); setCardStartRequest(value => value + 1); }
  async function handleLearningAction(action: LearningAction) {
    if (quizPending.current) { toast.info("Speichere zuerst die offenen Antworten in deiner Lernrunde."); return; }
    const dailyFlow = action.kind === "daily-package" || action.kind === "resume-cards" && action.collectionId === DAILY_PACKAGE_DECK || action.kind === "checkpoint" && !!action.dailyPackageId || action.kind === "resume-quiz" && !!w.quizRuns.find(run => run.id === action.runId)?.dailyPackageId;
    setLearningReturnView(!dailyFlow && (view === "tutor" || view === "flashcards" || action.kind === "tutor-session" || action.kind === "exam-simulation" || action.kind === "checkpoint" && action.tutorSessionId) ? "tutor" : "today");
    if (action.kind === "daily-package") {
      if (saving || dailyStarting.current) return;
      dailyStarting.current = true;
      const packageId = crypto.randomUUID();
      let started: Workspace | null = null;
      try {
        const ok = await save(current => {
          started = startDailyPackage(current, packageId, action.short ?? false);
          return started;
        }, "");
        if (ok && started) continueDaily(started);
      } finally { dailyStarting.current = false; }
      return;
    }
    if (action.kind === "tutor-session") {
      if (saving || tutorStarting.current) return;
      tutorStarting.current = true;
      setTutorLaunching(true);
      const entryNavigation = navigationVersion.current;
      const sessionId = crypto.randomUUID();
      let started: Workspace | null = null;
      try {
        const ok = await save(current => {
          const recommendation = recommendLearning(current, Date.now());
          if (recommendation.collectionId !== action.collectionId) throw new Error("Dein Lernfokus hat sich geändert. Öffne den aktuellen Tutor.");
          started = startTutorSession(current, recommendation, sessionId);
          return started;
        }, "");
        if (!ok || !started || navigationVersion.current !== entryNavigation) return;
        const next = tutorSessionInsights(started, recommendLearning(started)).action;
        if (next) void handleLearningAction(next);
      } finally { tutorStarting.current = false; setTutorLaunching(false); }
      return;
    }
    if (action.kind === "open-collection") { if (action.collectionId) openCollection(action.collectionId); else go("library"); return; }
    if (action.kind === "review-cards") { startCollectionCards(action.collectionId, action.mode, action.cardIds); return; }
    if (action.kind === "resume-cards") { if (!go("flashcards")) return; setLearningCollectionId(action.collectionId ?? ""); setCardResumeRequest(value => value + 1); return; }
    if (!go("quizzes")) return;
    setLearningCollectionId(action.collectionId ?? "");
    if (action.kind === "resume-quiz") return;
    if (action.kind === "exam-simulation") {
      setTutorMode("exam");
      setQuizLaunchRequest({ id: crypto.randomUUID(), subject: action.subject, collectionId: action.collectionId ?? undefined, mode: "exam-simulation", questionCount: action.questionCount, minutes: action.minutes });
      return;
    }
    setQuizLaunchRequest({ id: crypto.randomUUID(), subject: action.subject, collectionId: action.collectionId ?? undefined, mode: action.kind === "checkpoint" ? "checkpoint" : "preparation", ...(action.kind === "checkpoint" ? { questionCount: action.questionCount, questionIds: action.questionIds, cardCheckpoint: action.cardCheckpoint, tutorWeekCheckpoint: action.tutorWeekCheckpoint, tutorSessionId: action.tutorSessionId, dailyPackageId: action.dailyPackageId } : { concept: action.concept, ...(action.kind === "preparation" ? { tutorWeekStartedOn: action.tutorWeekStartedOn } : {}) }) });
  }
  function continueDaily(state: Workspace) {
    const next = dailyPackageStatus(state, currentTime()).action;
    if (next) void handleLearningAction(next);
    else go("today");
  }
  function viewLearningResult(runId: string, collectionId: string | null) { setLearningReturnView(view === "tutor" ? "tutor" : "today"); go("quizzes"); setQuizResultRequest({ id: crypto.randomUUID(), runId, collectionId: collectionId ?? undefined }); }
  function openSearch() { if (quizPending.current) { toast.info("Speichere zuerst die offenen Antworten in deiner Lernrunde."); return; } navigationVersion.current += 1; setSelectedId(null); window.history.replaceState(null, "", window.location.pathname + window.location.search); setView("library"); requestAnimationFrame(() => searchRef.current?.focus()); }
  function createTopic(parentId: string | null = null) { setEditingTopic({ id: crypto.randomUUID(), title: "", description: "", color: "blue", parentId }); }
  function toggleFavorite(n: Note) { void save(state => ({ ...state, notes: state.notes.map(item => item.id === n.id ? { ...item, favorite: !item.favorite } : item) }), n.favorite ? "Favorit entfernt" : "Als Favorit gespeichert"); }
  useEffect(() => {
    const readHash = () => { try { const hash = window.location.hash; const id = hash.startsWith("#note=") ? decodeURIComponent(hash.slice(6)) : null; setSelectedId(id); if (!id) setReadingNoteIds(undefined); if (hash.startsWith("#script=")) { setSelectedScriptId(decodeURIComponent(hash.slice(8))); setView("scripts"); } else if (hash.startsWith("#gebiet=")) { setSelectedScriptId(null); setAreaTopicId(decodeURIComponent(hash.slice(8))); setView("area"); } else if (!id) { setSelectedScriptId(null); setView(current => current === "area" ? "home" : current); } } catch { setSelectedId(null); setSelectedScriptId(null); setReadingNoteIds(undefined); } };
    readHash(); window.addEventListener("hashchange", readHash); window.addEventListener("popstate", readHash);
    const keyboard = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === "k") { e.preventDefault(); openSearch(); } };
    window.addEventListener("keydown", keyboard);
    return () => { window.removeEventListener("hashchange", readHash); window.removeEventListener("popstate", readHash); window.removeEventListener("keydown", keyboard); };
  }, []);
  useEffect(() => {
    const context = (document as Document & { modelContext?: { registerTool: (tool: unknown, options: { signal: AbortSignal }) => unknown } }).modelContext;
    if (!context?.registerTool) return;
    const controller = new AbortController();
    const tools = [
      {
        name: "get_tutor_state", description: "Read the saved learning plan, available learning areas, actual progress and the tutor's next step to prepare or refine a plan together.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true, untrustedContentHint: true },
        execute() {
          if (loading || brain.revision < 0) throw new Error("Der Lernstand wird noch geladen.");
          const recommendation = recommendLearning(w, Date.now());
          const tutor = tutorSessionInsights(w, recommendation, Date.now());
          const exam = examSimulationInsights(w, recommendation, Date.now());
          return { revision: brain.revision, focus: { collectionId: recommendation.collectionId, title: recommendation.title, subject: recommendation.subject },
            plan: w.tutorPlan ?? null, availableConcepts: recommendation.areas.map(area => area.concept),
            phase: tutor.phase, progress: tutor.progress, cards: tutor.cardProgress, result: tutor.result,
            untouched: tutor.untouched, weakConcepts: tutor.weakConcepts,
            next: tutor.next ?? tutor.proposal, feedback: tutor.description,
            examSimulations: { completed: [...exam.history].reverse().map(({ number, correct, total, percent, finishedAt }) => ({ number, correct, total, percent, finishedAt })), coverage: exam.coverage, running: !!exam.active } };
        },
      },
      {
        name: "save_tutor_plan", description: "Save an agreed tutor plan for the current learning focus using the revision from get_tutor_state. conceptOrder orders existing learning areas; the tutor interleaves repairs based on results. instructions are context, not executable rules.",
        inputSchema: { type: "object", properties: {
          revision: { type: "integer", minimum: 0 }, goal: { type: "string", maxLength: 300 },
          targetDate: { type: ["string", "null"] }, weeklyDays: { type: "integer", minimum: 1, maximum: 7 },
          instructions: { type: "string", maxLength: 2000 }, conceptOrder: { type: "array", maxItems: 100, uniqueItems: true, items: { type: "string", minLength: 1, maxLength: 160 } },
        }, required: ["revision", "goal", "targetDate", "weeklyDays"], additionalProperties: false },
        annotations: { readOnlyHint: false, destructiveHint: false, untrustedContentHint: false },
        async execute(input: unknown) {
          if (!input || typeof input !== "object" || !("revision" in input) || !Number.isSafeInteger(input.revision) || input.revision !== brain.revision) throw new Error("Der Lernstand hat sich geändert. Lies den aktuellen Tutor erneut.");
          if (loading || saving || quizPending.current) throw new Error("Speichere zuerst deine laufenden Änderungen.");
          const plan = tutorPlanSchema.parse({ ...input, updatedAt: new Date().toISOString() });
          const saved = await save(current => {
            if (JSON.stringify(current) !== JSON.stringify(w)) throw new Error("Der Lernstand hat sich geändert. Lies den aktuellen Tutor erneut.");
            const available = new Set(recommendLearning(current).areas.map(area => area.concept));
            if (plan.conceptOrder?.some(concept => !available.has(concept))) throw new Error("Die Themenreihenfolge enthält einen Lernbereich außerhalb des aktuellen Lernfokus.");
            return { ...current, tutorPlan: plan };
          }, "Vereinbarter Lernplan gespeichert");
          if (!saved) throw new Error("Der Lernplan konnte nicht gespeichert werden. Prüfe den Speicherhinweis und lies den aktuellen Tutor erneut.");
          go("tutor");
          return { saved: true, revision: brain.revision + 1, plan };
        },
      },
      { name: "search_knowledge", description: "Search saved notes by title, content or tags and show the results.", inputSchema: { type: "object", properties: { query: { type: "string", maxLength: 500 } }, required: ["query"], additionalProperties: false }, annotations: { readOnlyHint: true, untrustedContentHint: true }, execute(input: unknown) { if (!input || typeof input !== "object" || !("query" in input) || typeof input.query !== "string" || input.query.length > 500) throw new Error("query must be a string of at most 500 characters"); go("library"); setQuery(input.query); return [...searchNotes(w.notes.filter(n => !n.archived), input.query, w.topics).map(n => ({ id: n.id, title: n.title, summary: n.summary, type: "note" })), ...searchScripts(w.scripts ?? [], input.query, w.topics).map(script => ({ id: script.id, title: script.title, summary: script.summary, type: "script" }))]; } },
      { name: "start_note_creation", description: "Open an unsaved note draft for the user to review and save.", inputSchema: { type: "object", properties: { title: { type: "string", maxLength: 160 }, content: { type: "string", maxLength: 80000 } }, required: ["title", "content"], additionalProperties: false }, annotations: { readOnlyHint: false, untrustedContentHint: false }, execute(input: unknown) { if (!input || typeof input !== "object" || !("title" in input) || !("content" in input) || typeof input.title !== "string" || typeof input.content !== "string" || input.title.length > 160 || input.content.length > 80000) throw new Error("Invalid note draft"); if (editingNote || editingPath || editingTopic || editingCard) throw new Error("Please finish the open editor first."); setEditingNote({ ...freshNote(), title: input.title, content: input.content }); return { status: "draft_opened", saved: false }; } },
    ];
    for (const tool of tools) { try { void Promise.resolve(context.registerTool(tool, { signal: controller.signal })).catch(() => {}); } catch {} }
    return () => controller.abort();
  }, [w, topicId, editingNote, editingPath, editingTopic, editingCard, brain.revision, loading, saving, save]);

  // Navigation intent already describes the learning scene on its first render.
  // Child effects report later updates, such as pausing a card round.
  const focusedLearning = view === "flashcards" && (studying || !!cardStartRequest || !!cardResumeRequest)
    || view === "quizzes" && (studying || !!quizLaunchRequest || !!quizResultRequest || w.quizRuns.some(run => !run.finishedAt));
  const learningScene = view === "today" || view === "tutor" || view === "flashcards" || view === "quizzes";
  const guardedSignOut = () => { if (quizPending.current) toast.info("Speichere zuerst die offenen Antworten in deiner Lernrunde."); else void signOut(); };
  const knowledge: KnowledgeApi = { workspace: w, openNote, studyNotes };
  const daily = view === "home" || view === "today" ? dailyPackageStatus(w, overviewClock) : null;
  const startToday = () => { if (daily?.stage === "ready" && daily.proposal) void handleLearningAction({ kind: "daily-package", collectionId: null }); else if (daily?.action) void handleLearningAction(daily.action); else go("today"); };
  return <KnowledgeContext.Provider value={knowledge}><GlossaryProvider notes={w.notes} topics={w.topics} onOpenNote={openNote}><div className="atlas-shell">
    <AtlasHeader view={view} go={go} saving={saving} saveLabel={saving ? "Speichert …" : loading ? "Lädt …" : brain.error ? "Bitte prüfen" : hasQuizPending ? "Antworten offen" : "Gespeichert"} transferDisabled={hasQuizPending} onSearch={openSearch} openTransfer={() => setShowTransfer(true)} openKeys={() => setShowKeys(true)} signOut={guardedSignOut} />
    <main className={"brain-main" + (focusedLearning ? " is-studying" : "")}>
    {!focusedLearning && <AtlasSubnav view={view} go={go} />}
    <div key={view} className={"workspace-content" + (learningScene ? " learning-scene" : "")}>
      {!focusedLearning && view !== "home" && view !== "area" && <><div className="page-heading"><div><h1>{topic?.title ?? (topicId === UNASSIGNED ? "Ohne Thema" : labels[view])}</h1>{topic?.description && <p>{topic.description}</p>}</div><div className="heading-actions">{topic && <Button variant="outline" onClick={() => setEditingTopic(topic)} aria-label="Thema bearbeiten"><Pencil size={16} /></Button>}{view !== "quizzes" && view !== "collections" && view !== "tutor" && view !== "today" && view !== "scripts" && <Button className="primary-action" disabled={loading} onClick={() => view === "flashcards" ? setEditingCard(newFlashcard()) : view === "topics" ? createTopic() : view === "paths" ? setEditingPath({ id: crypto.randomUUID(), title: "", description: "", steps: [] }) : setEditingNote(freshNote())}><Plus size={18} />{view === "flashcards" ? "Neue Lernkarte" : view === "topics" ? "Neues Thema" : view === "paths" ? "Neuer Lernpfad" : "Neue Notiz"}</Button>}</div></div>
      {topic && <div className="topic-context">
        <nav className="topic-breadcrumbs" aria-label="Themenpfad"><button onClick={() => go("topics")}>Alle Themen</button>{[...topicAncestors, topic].map(t => <span key={t.id}><ChevronRight size={14} />{t.id === topic.id ? <strong aria-current="page">{t.title}</strong> : <button onClick={() => setTopic(t.id)}>{t.title}</button>}</span>)}</nav>
        <div className="topic-scope-summary"><Button variant="ghost" size="sm" onClick={() => createTopic(topic.id)}><Plus size={15} />Unterthema anlegen</Button></div>
        {childTopics.length > 0 && <div className="topic-child-links" aria-label="Direkte Unterthemen">{childTopics.map(t => <button key={t.id} onClick={() => setTopic(t.id)}><span className={"topic-dot " + t.color} /><span>{t.title}</span><ChevronRight size={14} /></button>)}</div>}
      </div>}
      {["library", "favorites", "archive", "scripts"].includes(view) && <div className="search-bar"><Search size={20} /><Input ref={searchRef} aria-label="Wissen durchsuchen" placeholder="Suche nach Gedanken, Themen oder Tags …" value={query} onChange={e => { setQuery(e.target.value); }} />{query ? <button aria-label="Suche leeren" onClick={() => setQuery("")}><X size={18} /></button> : <kbd>Strg K</kbd>}</div>}
      </>}
      {brain.error && <div className="error-banner" role="alert"><p>{brain.error}</p><Button variant="outline" size="sm" disabled={saving || loading} onClick={() => void brain.load()}>Aktuellen Stand laden</Button></div>}
      {loading && brain.revision < 0 ? <div className="card-grid loading-grid" aria-label="Wissenssammlung wird geladen">{[1, 2, 3].map(i => <Skeleton key={i} className="h-56 rounded-xl" />)}</div> : <>
      {view === "tutor" && (tutorLaunching ? <LearningTransition title="Deine kurze Lernrunde wird vorbereitet …" description="Dein Tutor stellt die passenden Karten und Fragen zusammen." /> : <LearningTutor mode={tutorMode} onModeChange={setTutorMode} revision={brain.revision} onOpenCollections={() => go("collections")} workspace={w} save={save} saving={saving} now={overviewClock} onAction={handleLearningAction} onOpenNote={openNote} onOpenCollection={openCollection} onViewResult={viewLearningResult} />)}
      {view === "scripts" && <Scripts workspace={w} save={save} saving={saving} query={query} selectedId={selectedScriptId} onSelect={selectScript} onOpenNote={openNote} />}
      {view === "today" && <DailyPackageView workspace={w} save={save} saving={saving} now={overviewClock} onAction={handleLearningAction} onContinue={continueDaily} onOpenNote={openNote} />}
      {view === "today" && daily?.stage !== "read" && <><LearningOverview workspace={w} save={save} saving={saving} now={overviewClock} onAction={handleLearningAction} onOpenNote={openNote} onOpenCollection={openCollection} onViewResult={viewLearningResult} /><LearningReminders workspace={w} save={save} saving={saving} onOpen={() => go("quizzes")} /></>}
      {view === "home" && <KnowledgeLandscape workspace={w} onOpenArea={openArea} actions={<div className="k-actions"><Button variant="outline" size="icon" aria-label="Neue Notiz" title="Neue Notiz" onClick={() => setEditingNote(freshNote())}><Plus size={18} /></Button>{daily && (daily.stage !== "ready" || daily.proposal) && <Button className="today-start" disabled={saving} onClick={startToday}><span>{dailySentence(daily)}</span><ChevronRight size={18} /></Button>}</div>} />}
      {view === "area" && (areaRoot ? <AreaView workspace={w} root={areaRoot} focusId={areaTopicId} onMap={() => go("home")} onList={() => setTopic(areaRoot.id)} onNewNote={() => setEditingNote({ ...freshNote(), topicId: areaTopicId })} /> : <Empty><EmptyTitle>Dieses Gebiet gibt es nicht mehr</EmptyTitle><Button variant="outline" onClick={() => go("home")}>Zur Landkarte</Button></Empty>)}
      {view === "collections" && <LearningCollectionsOverview workspace={w} save={save} saving={saving} collectionId={learningCollectionId} onCollectionChange={setLearningCollectionId} onOpenNote={openNote} onOpenCards={id => { setLearningCollectionId(id); go("flashcards"); }} onOpenQuizzes={id => { setLearningCollectionId(id); go("quizzes"); }} onOpenPath={id => { go("paths"); setSelectedPathId(id); }} onOpenScript={openScript} onOpenCollection={openCollection} onStartCards={startCollectionCards} onOpenAllCollections={() => go("collections")} />}
      {view === "topics" && <section className="topic-browser" aria-label="Themenstruktur"><TopicTree topics={w.topics} notes={w.notes} onSelect={setTopic} onEdit={setEditingTopic} onCreateChild={parentId => createTopic(parentId)} /><button className="unassigned-topic" onClick={() => setTopic(UNASSIGNED)}><FileText size={18} /><span>Ohne Thema<small>Einträge, die noch einen Platz suchen.</small></span><strong>{activeNotes.filter(n => !n.topicId).length}</strong><ChevronRight size={16} /></button>{!w.topics.length && <p className="topic-empty-hint">Lege ein Fachthema an und ergänze darunter passende Unterthemen.</p>}<div className="structure-collection-link"><div><h3>Für ein Lernziel bündeln</h3><p>Lernsammlungen verbinden Inhalte aus mehreren Themen mit Karten und Übungen.</p></div><Button variant="outline" onClick={() => go("collections")}>Lernsammlungen öffnen<ChevronRight size={16} /></Button></div></section>}
      {view === "quizzes" && <Quizzes onLearningAction={handleLearningAction} workspace={w} save={save} saving={saving} onStudyChange={setStudying} onOpenNote={openNote} collectionId={learningCollectionId} onCollectionChange={setLearningCollectionId} launchRequest={quizLaunchRequest} onLaunchConsumed={consumeQuizLaunch} resultRequest={quizResultRequest} onResultRequestConsumed={consumeQuizResult} onBackToOverview={() => go(learningReturnView)} onOpenTutor={mode => { if (go("tutor")) setTutorMode(mode); }} onPendingChange={onQuizPendingChange} />}
      {view === "flashcards" && <Flashcards revision={brain.revision} onLearningAction={handleLearningAction} onBackToTutor={() => go("tutor")} onDailyContinue={() => continueDaily(w)} onBackToDaily={() => go("today")} workspace={w} save={save} saving={saving} onEdit={setEditingCard} onStudyChange={onCardStudyChange} onOpenNote={openNote} collectionId={learningCollectionId} onCollectionChange={setLearningCollectionId} startRequest={cardStartRequest} startMode={cardStartMode} startCardIds={cardStartIds} resumeRequest={cardResumeRequest} onResumeRequestConsumed={consumeCardResume} onBackToCollection={learningCollectionId ? () => openCollection(learningCollectionId) : undefined} />}
      {["library", "favorites", "archive"].includes(view) && <section className="library-section">
        <div className="section-heading"><h2>{query ? "Suchergebnisse" : topic ? "Notizen in diesem Thema" : view === "archive" ? "Archivierte Notizen" : view === "favorites" ? "Deine Favoriten" : "Alle Notizen"} <span>{filtered.length}</span></h2></div>
        <Tabs defaultValue="cards"><div className="library-toolbar"><div className="library-controls"><KnowledgeFilters topics={w.topics} tags={allTags} topicId={topicId} tag={tag} onTopic={id => { setTopicId(id); setTag(""); }} onTag={setTag} reset={() => { setTopicId(""); setTag(""); }} /><span className="result-order">{query ? `Ergebnisse für „${query}“` : entryFirst ? "Einstieg zuerst, dann zuletzt bearbeitet" : "Zuletzt bearbeitet"}</span></div><TabsList aria-label="Darstellung"><TabsTrigger value="cards" aria-label="Kartenansicht"><LayoutGrid size={16} /></TabsTrigger><TabsTrigger value="list" aria-label="Listenansicht"><List size={16} /></TabsTrigger></TabsList></div>
        {(tag || topicId) && <div className="applied-filters" aria-label="Aktive Filter">{topicId && <button onClick={() => { setTopicId(""); setTag(""); }} aria-label="Themenfilter entfernen"><span className={"topic-dot " + (topic?.color ?? "gray")} />{topic?.title ?? "Ohne Thema"}<X size={14} /></button>}{tag && <button onClick={() => setTag("")} aria-label="Tagfilter entfernen">#{tag}<X size={14} /></button>}<button className="clear-filter" onClick={() => { setTopicId(""); setTag(""); }}>Zurücksetzen</button></div>}
        <TabsContent value="cards"><div className="card-grid">{filtered.map(n => <NoteCard key={n.id} note={n} topics={w.topics} open={() => openNote(n.id)} toggleFavorite={() => toggleFavorite(n)} saving={saving} />)}</div></TabsContent>
        <TabsContent value="list"><NoteRows notes={filtered} topics={w.topics} saving={saving} onOpen={openNote} onFavorite={toggleFavorite} /></TabsContent></Tabs>
        {!filtered.length && <Empty><Search size={30} /><EmptyTitle>{query || tag || topicId ? "Keine passenden Einträge" : view === "favorites" ? "Deine wichtigsten Gedanken an einem Ort" : view === "archive" ? "Dein Archiv ist leer" : "Platz für deinen ersten Gedanken"}</EmptyTitle><EmptyDescription>{query || tag || topicId ? "Versuche einen anderen Suchbegriff oder setze die Filter zurück." : view === "favorites" ? "Markiere eine Notiz mit dem Stern, um sie hier wiederzufinden." : view === "archive" ? "Archivierte Notizen lassen sich hier jederzeit wiederherstellen." : "Beginne mit einer Frage, einer Idee oder einer interessanten Fundstelle."}</EmptyDescription>{(query || tag || topicId) ? <Button variant="outline" onClick={() => { setQuery(""); setTag(""); setTopicId(""); }}>Filter zurücksetzen</Button> : view === "library" ? <Button onClick={() => setEditingNote(freshNote())}>Erste Notiz anlegen</Button> : null}</Empty>}
      </section>}
      {view === "library" && !tag && searchScripts(w.scripts ?? [], query, w.topics).some(script => !topicId || !!script.topicId && topicScope.has(script.topicId)) && <section className="collection-scripts" aria-label="Skripte in der Wissenssuche"><h2>Passende Skripte</h2>{searchScripts(w.scripts ?? [], query, w.topics).filter(script => !topicId || !!script.topicId && topicScope.has(script.topicId)).map(script => <Button variant="outline" key={script.id} onClick={() => openScript(script.id)}><FileText size={16} />{script.title} · {script.chapters.length} Kapitel</Button>)}</section>}
      {view === "connections" && <KnowledgeMap workspace={w} open={openNote} />}
      {view === "paths" && <div className="learning-layout"><div className="path-cards">{w.paths.map(p => { const progress = pathProgress(p, w.completedStepIds); return <button key={p.id} className={"path-card " + (selectedPathId === p.id ? "selected" : "")} onClick={() => setSelectedPathId(p.id)}><span className="path-icon"><GitBranch size={22} /></span><h2>{p.title}</h2><p>{p.description}</p><Progress value={progress.percent} aria-label={`${progress.done} von ${progress.total} Schritten abgeschlossen`} /><footer><span>{progress.done} von {progress.total} Schritten</span><strong>{progress.percent} %</strong></footer></button>; })}{!w.paths.length && <Empty><GraduationCap size={28} /><EmptyTitle>Dein nächstes Lernziel wartet</EmptyTitle><EmptyDescription>Erstelle einen Lernpfad aus deinen Notizen.</EmptyDescription></Empty>}</div>{selectedPath && <section className="path-detail"><div className="section-heading"><h2>{selectedPath.title}</h2><Button variant="outline" size="sm" onClick={() => setEditingPath(selectedPath)}><Pencil size={14} />Bearbeiten</Button></div><p>{selectedPath.description}</p><div className="learning-steps">{selectedPath.steps.map((step, i) => { const target = w.notes.find(n => n.id === step.noteId); const done = w.completedStepIds.includes(step.id); return <div className={"learning-step " + (done ? "completed" : "")} key={step.id}><span className="step-number">{done ? <Check size={17} /> : i + 1}</span><div><button onClick={() => openNote(step.noteId)}><h3>{target?.title ?? "Notiz nicht verfügbar"}{target?.archived && <span className="badge">Archiviert</span>}</h3></button><p>{step.objective || "Lies die Notiz und formuliere deinen wichtigsten Gedanken."}</p><label><Checkbox disabled={saving} checked={done} onCheckedChange={checked => void save(state => ({ ...state, completedStepIds: checked ? [...state.completedStepIds, step.id] : state.completedStepIds.filter(id => id !== step.id) }), checked ? "Lernschritt abgeschlossen" : "Lernschritt wieder geöffnet")} />Abgeschlossen</label></div></div>; })}</div></section>}</div>}
      </>}
    </div>
  </main>{!focusedLearning && !note && !editingNote && !editingTopic && !editingPath && !editingCard && !showTransfer && !showKeys && <MobileNavigation view={view} go={go} loading={loading} newNote={() => setEditingNote(freshNote())} openTransfer={() => setShowTransfer(true)} openKeys={() => setShowKeys(true)} signOut={guardedSignOut} />}<Toaster position="bottom-right" richColors />
  {note && !editingNote && !editingCard && <NoteReader key={note.id} note={note} nextNote={nextNote} closeLabel={view === "flashcards" || view === "quizzes" ? "Zurück zum Lernen" : "Zur Übersicht"} workspace={w} saving={saving} onClose={leaveNote} onOpen={openNote} onEdit={() => setEditingNote(note)} onFlashcard={() => setEditingCard(newFlashcard(note))} onFavorite={() => toggleFavorite(note)} onArchive={() => void save(state => ({ ...state, notes: state.notes.map(n => n.id === note.id ? { ...n, archived: !n.archived } : n) }), note.archived ? "Notiz wiederhergestellt" : "Notiz archiviert")} onTopic={id => { closeNote(); go(note.archived ? "archive" : "library"); setTopicId(id); }} onTag={value => { closeNote(); go(note.archived ? "archive" : "library"); setTag(value); }} />}
  {editingCard && <FlashcardEditor card={editingCard} workspace={w} save={save} saving={saving} collectionId={view === "flashcards" ? learningCollectionId : undefined} onClose={() => setEditingCard(null)} />}
  {editingNote && <NoteEditor note={editingNote} workspace={w} save={save} saving={saving} onClose={() => setEditingNote(null)} />}
  {editingTopic && <TopicEditor topic={editingTopic} workspace={w} save={save} saving={saving} onClose={() => setEditingTopic(null)} />}
  {editingPath && <PathEditor path={editingPath} workspace={w} save={save} saving={saving} onClose={() => setEditingPath(null)} />}
  <TransferDialog open={showTransfer} setOpen={setShowTransfer} workspace={w} save={save} saving={saving} onImported={() => go("home")} />
  <AccessKeysDialog open={showKeys} setOpen={setShowKeys} />
  </div></GlossaryProvider></KnowledgeContext.Provider>;
}

