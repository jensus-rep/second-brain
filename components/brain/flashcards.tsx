"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, Clock3, Layers3, LoaderCircle, MoreHorizontal, Pencil, Play, Plus, RotateCcw, SlidersHorizontal, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { isRoundDeck, newFlashcard, reviewCard, type Flashcard, type FlashcardSession, type Note, type Workspace } from "@/lib/brain/model";
import { recordCardReview } from "@/lib/brain/learning-tutor";
import { settleRounds } from "@/lib/brain/language-course";
import type { SaveWorkspace } from "@/lib/brain/use-brain";
import { addToLearningCollection, collectionItems, flashcardPriority, learningCollections, priorityDescriptions, priorityLabels, removeFlashcard } from "@/lib/brain/learning-collections";
import { flattenTopics, getTopicDescendantIds, getTopicPathLabel } from "@/lib/brain/topics";
import { Markdown } from "./markdown";
import { MediaToolbar } from "./media-toolbar";
import { TutorCardPrompt } from "./tutor-guidance";
import { recommendLearning, type LearningAction } from "@/lib/brain/learning-resume";
import { tutorSessionInsights } from "@/lib/brain/tutor-session";
import { LearningTransition } from "./learning-transition";
import { AnswerComparisonView, useAnswerComparison } from "./answer-comparison";
import { parseFlashcardChoices } from "@/lib/brain/flashcard-choices";
import { FlashcardChoices } from "./flashcard-choices";
import { FlashcardDeckPicker } from "./flashcard-deck-picker";
import { answerParts } from "@/lib/brain/answer-parts";
import { plural } from "@/lib/brain/format";
import { exerciseFor, formatVocabulary, parseVocabulary, type Exercise, type Vocabulary } from "@/lib/brain/vocabulary";
import { ExerciseChoices, VocabularyBack, VocabularyFront } from "./vocabulary-card";
import { VocabularyFields } from "./vocabulary-fields";
import { useSpeech } from "./use-speech";
import { activateFlashcardSession, flashcardSessionForCollection, resumableDeckSession } from "@/lib/brain/flashcard-decks";

const reviewDate = (date: string) => new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" }).format(new Date(date));
const priorityLevels = [1, 2, 3] as const;
type Priority = 1 | 2 | 3 | null;
type PriorityFilter = "all" | "null" | "1" | "2" | "3";
const MAX_PENDING_RATINGS = 5;

// A persisted round is a snapshot, so a card reviewed elsewhere is never rated twice.
function sameSession(a: FlashcardSession | null | undefined, b: FlashcardSession | null | undefined) {
  if (!a || !b) return !a && !b;
  return a.id === b.id && a.index === b.index && a.updatedAt === b.updatedAt && a.startedAt === b.startedAt && a.collectionId === b.collectionId && a.mode === b.mode && a.queue.length === b.queue.length && a.queue.every((entry, index) => entry.id === b.queue[index].id && entry.reviews === b.queue[index].reviews && entry.dueAt === b.queue[index].dueAt);
}

function nextSessionIndex(session: FlashcardSession, cards: Flashcard[], from = session.index) {
  const byId = new Map(cards.map(card => [card.id, card]));
  let index = from;
  while (index < session.queue.length) {
    const entry = session.queue[index];
    const card = byId.get(entry.id);
    if (card && card.reviews === entry.reviews && card.dueAt === entry.dueAt) break;
    index++;
  }
  return index;
}

function sessionCards(workspace: Workspace, session: FlashcardSession) {
  // A round mixes cards of the whole collection.
  const collection = session.collectionId && !isRoundDeck(session.collectionId) ? learningCollections(workspace).find(collection => collection.id === session.collectionId) : undefined;
  return collection ? collectionItems(workspace, collection).cards : workspace.cards;
}

function PriorityBadge({ priority, suggested = false }: { priority: Priority; suggested?: boolean }) {
  return <span className={`flashcard-priority-badge is-priority-${priority ?? "none"}`}>{priority === null ? "Noch nicht eingestuft" : `${priority} ${priorityLabels[priority]}`}{suggested && priority !== null && <span className="flashcard-priority-suggestion"> · Vorschlag</span>}</span>;
}

function CardContext({ note, topicTitle, collectionTitles, priority, suggested, onOpenNote }: {
  note?: Note; topicTitle: string; collectionTitles: string[]; priority: Priority; suggested?: boolean; onOpenNote?: (id: string) => void;
}) {
  return <div className="flashcard-context">
    <div className="flashcard-context-tags"><PriorityBadge priority={priority} suggested={suggested} /><span className="flashcard-topic-label">{topicTitle}</span></div>
    <p className="flashcard-collection-label">{collectionTitles.length ? `${collectionTitles.length === 1 ? "Sammlung" : "Sammlungen"}: ${collectionTitles.join(" · ")}` : "Ohne Lernsammlung"}</p>
    <div className="flashcard-source"><span>{note ? `Notiz: ${note.title}` : "Eigenständige Lernkarte"}</span>{note && onOpenNote && <Button type="button" variant="outline" size="sm" onClick={() => onOpenNote(note.id)} aria-label={`Lerninhalt öffnen: ${note.title}`}><BookOpen size={14} aria-hidden="true" />Lerninhalt öffnen</Button>}</div>
  </div>;
}

export function FlashcardEditor({ card, workspace, save, saving, onClose, collectionId }: { card: Flashcard; workspace: Workspace; save: SaveWorkspace; saving: boolean; onClose: () => void; collectionId?: string }) {
  const [draft, setDraft] = useState<Flashcard>(() => ({ ...card }));
  const [side, setSide] = useState("question");
  const [vocabulary, setVocabulary] = useState<Vocabulary | null>(() => parseVocabulary(card.answer));
  // A language card is edited in fields and stored as one block in the answer.
  const answer = vocabulary ? formatVocabulary(vocabulary) : draft.answer;
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const busy = saving || uploading;
  const dirty = draft.question !== card.question || (vocabulary ? answer !== card.answer : draft.answer !== card.answer) || draft.noteId !== card.noteId || draft.priority !== card.priority;
  const draftPriority = flashcardPriority(draft);
  const exists = workspace.cards.some(c => c.id === card.id);
  const collection = !exists && collectionId ? learningCollections(workspace).find(item => item.id === collectionId) : undefined;
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => { if (dirty || busy) event.preventDefault(); };
    window.addEventListener("beforeunload", guard); return () => window.removeEventListener("beforeunload", guard);
  }, [dirty, busy]);
  function close() { if (!busy && (!dirty || window.confirm("Nicht gespeicherte Änderungen verwerfen?"))) onClose(); }
  function insert(text: string) { const key = side === "question" ? "question" : "answer"; setDraft(d => ({ ...d, [key]: d[key] + text })); }
  return <><Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent className="editor-dialog flashcard-editor" onInteractOutside={e => e.preventDefault()} onEscapeKeyDown={e => { if (document.querySelector(".lightbox")) e.preventDefault(); }}><DialogHeader><DialogTitle>{exists ? "Lernkarte bearbeiten" : "Ein Gedanke zum Behalten"}</DialogTitle><DialogDescription>Eine klare Frage. Eine Antwort in deinen Worten.</DialogDescription></DialogHeader>
    <form className="editor-form" inert={busy} aria-busy={busy} onSubmit={async event => { event.preventDefault(); const ok = await save(w => {
      const updated = { ...w, cards: exists ? w.cards.map(c => c.id === card.id ? { ...c, question: draft.question, answer, noteId: draft.noteId, priority: draft.priority } : c) : [...w.cards, { ...draft, answer }] };
      return !exists && collectionId ? addToLearningCollection(updated, collectionId, "cardIds", draft.id) : updated;
    }, "Lernkarte gespeichert"); if (ok) onClose(); }}>
      {collection && <p className="small-note">Die neue Karte gehört zur Lernsammlung „{collection.title}“.</p>}
      <label className="field"><span>Kartenart</span><select className="flashcard-priority-select" aria-label="Kartenart" value={vocabulary?.sprache ?? "wissen"} onChange={event => { const sprache = event.target.value; if (sprache === "wissen") { setDraft({ ...draft, answer: vocabulary ? [vocabulary.satz, vocabulary.hinweis].filter(Boolean).join("\n\n") : draft.answer }); setVocabulary(null); } else setVocabulary({ ...(vocabulary ?? { satz: draft.answer.trim().slice(0, 300) }), sprache: sprache as Vocabulary["sprache"] }); }}><option value="wissen">Wissen</option><option value="id">Vokabel Indonesisch</option><option value="fr">Vokabel Französisch</option></select></label>
      {vocabulary ? <VocabularyFields question={draft.question} onQuestion={question => setDraft({ ...draft, question })} vocabulary={vocabulary} onChange={setVocabulary} /> : <>
      <Tabs value={side} onValueChange={setSide}><TabsList aria-label="Lernkartenseite"><TabsTrigger value="question">Frage</TabsTrigger><TabsTrigger value="answer">Antwort</TabsTrigger><TabsTrigger value="preview">Vorschau</TabsTrigger></TabsList>
        <TabsContent value="question"><label className="field"><span>Frage</span><Textarea autoFocus value={draft.question} maxLength={12000} onChange={e => setDraft({ ...draft, question: e.target.value })} placeholder="Was möchtest du später aus dem Gedächtnis erklären können?" rows={7} /></label></TabsContent>
        <TabsContent value="answer"><label className="field"><span>Antwort</span><Textarea value={draft.answer} maxLength={20000} onChange={e => setDraft({ ...draft, answer: e.target.value })} placeholder="Die Kernaussage, ein Beispiel oder eine erklärende Abbildung …" rows={9} /></label></TabsContent>
        <TabsContent value="preview"><div className="card-preview"><span className="eyebrow">FRAGE</span><Markdown content={draft.question || "Deine Frage"} /><hr /><span className="eyebrow">ANTWORT</span><Markdown content={draft.answer || "Deine Antwort"} /></div></TabsContent>
      </Tabs>
      {side !== "preview" && <MediaToolbar insert={insert} onBusy={setUploading} />}
      </>}
      <label className="field"><span>Zugehörige Notiz</span><Select value={draft.noteId ?? "none"} onValueChange={value => setDraft({ ...draft, noteId: value === "none" ? null : value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Eigenständige Lernkarte</SelectItem>{workspace.notes.map(note => <SelectItem key={note.id} value={note.id}>{note.title}</SelectItem>)}</SelectContent></Select></label>
      <label className="field"><span>Priorität der Lernkarte</span><select className="flashcard-priority-select" aria-label="Priorität der Lernkarte" value={draft.priority === undefined ? "automatic" : draft.priority ?? "null"} onChange={event => setDraft({ ...draft, priority: event.target.value === "automatic" ? undefined : event.target.value === "null" ? null : Number(event.target.value) as 1 | 2 | 3 })}>{draft.priority === undefined && <option value="automatic">{draftPriority === null ? "Priorität selbst wählen" : `Vorschlag: ${draftPriority} ${priorityLabels[draftPriority]}`}</option>}<option value="null">Noch nicht eingestuft</option>{priorityLevels.map(priority => <option key={priority} value={priority}>{priority} {priorityLabels[priority]}</option>)}</select><small>{draft.priority === undefined && draftPriority !== null ? "Dieser Vorschlag ist noch nicht übernommen. Wähle eine Prioritätsstufe, um die Einstufung festzulegen." : draftPriority === null ? "Ordne die Karte nach ihrer Bedeutung für deinen Lernstoff ein. Du kannst die Einstufung jederzeit bearbeiten." : `${priorityDescriptions[draftPriority]} Du kannst die Einstufung jederzeit bearbeiten.`}</small></label>
      <div className="dialog-actions">{exists && <Button type="button" variant="ghost" aria-label="Lernkarte löschen" onClick={() => setDeleting(true)}><Trash2 size={16} /></Button>}<Button type="button" variant="outline" onClick={close}>Abbrechen</Button><Button disabled={!draft.question.trim() || (vocabulary ? !parseVocabulary(answer) : !draft.answer.trim()) || busy} type="submit">{saving ? "Speichert …" : "Lernkarte speichern"}</Button></div>
    </form></DialogContent></Dialog>
    <AlertDialog open={deleting} onOpenChange={setDeleting}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Lernkarte löschen?</AlertDialogTitle><AlertDialogDescription>Die Karte und ihr Lernfortschritt werden entfernt. Die zugehörige Notiz bleibt erhalten.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={saving}>Abbrechen</AlertDialogCancel><AlertDialogAction disabled={saving} onClick={async e => { e.preventDefault(); if (await save(w => removeFlashcard(w, card.id), "Lernkarte gelöscht")) { setDeleting(false); onClose(); } }}>Löschen</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </>;
}

/** The cards as one station of a round: `head` replaces the own top line; the round goes on by itself after the last rating. */
export type CardStation = { head: (done: number, position: number, total: number, tools: ReactNode) => ReactNode };
/** The active round of a deck, if it can go on right where it stands. */
function standingSession(workspace: Workspace, deck: string) {
  const session = workspace.flashcardSession;
  return session?.collectionId === deck && session.index < session.queue.length && nextSessionIndex(session, sessionCards(workspace, session)) === session.index ? session : null;
}

const CARD_PORTION = 60;
export function Flashcards({ workspace, revision = -1, save, saving, onEdit, onStudyChange, collectionId, onCollectionChange, onOpenNote, onBackToCollection, onBackToTutor, station, onExit, onLearningAction, startRequest, startMode = "due", startCardIds, resumeRequest, onResumeRequestConsumed }: {
  workspace: Workspace; save: SaveWorkspace; saving: boolean; onEdit?: (card: Flashcard) => void; onStudyChange?: (studying: boolean) => void;
  revision?: number; onLearningAction?: (action: LearningAction) => void; station?: CardStation;
  /** Back to where the round was started, for example a Gebiet; without it the overview of all cards follows. */
  onExit?: () => void;
  collectionId?: string; onCollectionChange?: (id: string) => void; onOpenNote?: (id: string) => void; onBackToCollection?: () => void; onBackToTutor?: () => void; startRequest?: number; startMode?: "due" | "all"; startCardIds?: string[]; resumeRequest?: number; onResumeRequestConsumed?: () => void;
}) {
  // A round shows its card in the first frame; nothing has to be saved to go on with it.
  const [standing] = useState(() => station && collectionId ? standingSession(workspace, collectionId) : null);
  const [queue, setQueue] = useState<{ id: string; reviews: number; dueAt: string }[] | null>(standing?.queue ?? null);
  const [index, setIndex] = useState(standing?.index ?? 0);
  const [revealed, setRevealed] = useState(false);
  const [response, setResponse] = useState("");
  const [choiceSelection, setChoiceSelection] = useState<{ key: string; ids: string[] } | null>(null);
  const [chosenExercise, setChosenExercise] = useState<{ key: string; exercise: Exercise } | null>(null);
  const [notingKey, setNotingKey] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const speech = useSpeech();
  const [startError, setStartError] = useState("");
  // Ratings advance at once and save in order in the background.
  const [pendingReviews, setPendingReviews] = useState(0);
  const pendingReview = pendingReviews > 0;
  // A slow connection holds the learner at most a few cards ahead of the server.
  const ratingsFull = pendingReviews >= MAX_PENDING_RATINGS;
  const [ratingError, setRatingError] = useState("");
  const ratedKeys = useRef(new Set<string>());
  const failedRating = useRef<{ key: string; index: number; session: FlashcardSession; response: string; choiceSelection: typeof choiceSelection } | null>(null);
  const [pendingStart, setPendingStart] = useState(false);
  const [externalLaunch, setExternalLaunch] = useState<"start" | "resume" | null>(() => standing ? null : resumeRequest ? "resume" : startRequest ? "start" : null);
  const [settledLaunch, setSettledLaunch] = useState<string | null>(() => standing ? `resume:${resumeRequest}` : null);
  const [replacement, setReplacement] = useState<{ cards: Flashcard[]; mode: "due" | "all"; collectionId: string | null; previousSession: FlashcardSession } | null>(null);
  const [deckSwitch, setDeckSwitch] = useState<string | null>(null);
  const [sessionCollectionId, setSessionCollectionId] = useState<string | null>(standing?.collectionId ?? null);
  const [currentSession, setCurrentSession] = useState<FlashcardSession | null>(standing);
  const [studiedSessionId, setStudiedSessionId] = useState<string | undefined>(standing?.id);
  const ratingRef = useRef(false);
  const startingRef = useRef(false);
  const [clock, setClock] = useState(() => Date.now());
  const [filter, setFilter] = useState("");
  const [localCollectionId, setLocalCollectionId] = useState("");
  const [topicSelection, setTopicSelection] = useState({ collectionId: "", value: "" });
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [listLimit, setListLimit] = useState(CARD_PORTION);
  const [studyMode, setStudyMode] = useState<"due" | "all">("due");
  const consumedStartRequest = useRef<number | undefined>(undefined);
  const consumedResumeRequest = useRef<number | undefined>(standing ? resumeRequest : undefined);
  const advancedTutorSession = useRef<string | null>(null);
  const revealRef = useRef<HTMLButtonElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<HTMLElement>(null);
  const questionRef = useRef<HTMLDivElement>(null);
  const typingRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const presentedCard = useRef<string | null>(null);
  const notesById = useMemo(() => new Map(workspace.notes.map(note => [note.id, note])), [workspace.notes]);
  // While cards are studied the overview is hidden, so its lists and numbers wait. A round names decks and priority only in the menu of a card.
  const overview = queue === null, classified = overview || menuOpen, named = !station || menuOpen;
  const priorities = useMemo(() => new Map(classified ? workspace.cards.map(card => [card.id, flashcardPriority(card)]) : []), [workspace.cards, classified]);
  const collections = useMemo(() => named ? learningCollections(workspace).map(collection => ({ collection, cards: collectionItems(workspace, collection).cards })) : [], [workspace, named]);
  const memberships = useMemo(() => {
    const result = new Map<string, string[]>();
    for (const { collection, cards } of collections) for (const card of cards) result.set(card.id, [...result.get(card.id) ?? [], collection.title]);
    return result;
  }, [collections]);
  const selectedCollection = collections.find(item => item.collection.id === (collectionId ?? localCollectionId));
  const activeCollectionId = selectedCollection?.collection.id ?? "";
  const collectionCards = overview ? selectedCollection?.cards ?? workspace.cards : [];
  const cardTopicIds = new Set(collectionCards.map(card => card.noteId ? notesById.get(card.noteId)?.topicId ?? null : null));
  const availableTopics = flattenTopics(workspace.topics).filter(({ topic }) => [...getTopicDescendantIds(workspace.topics, topic.id)].some(id => cardTopicIds.has(id)));
  const chosenTopic = topicSelection.collectionId === activeCollectionId ? topicSelection.value : "";
  const topicFilter = chosenTopic === "::unassigned" && cardTopicIds.has(null) || availableTopics.some(({ topic }) => topic.id === chosenTopic) ? chosenTopic : "";
  const selectedTopicIds = topicFilter && topicFilter !== "::unassigned" ? getTopicDescendantIds(workspace.topics, topicFilter) : null;
  const topicCards = collectionCards.filter(card => {
    const topicId = card.noteId ? notesById.get(card.noteId)?.topicId ?? null : null;
    return !topicFilter || (topicFilter === "::unassigned" ? topicId === null : !!topicId && selectedTopicIds?.has(topicId));
  });
  const layerCounts = priorityLevels.map(priority => ({ priority, count: topicCards.filter(card => priorities.get(card.id) === priority).length }));
  const unclassifiedCount = topicCards.filter(card => priorities.get(card.id) === null).length;
  const searchTerms = filter.trim().toLocaleLowerCase("de").split(/\s+/).filter(Boolean);
  const visibleCards = topicCards.filter(card => {
    const priority = priorities.get(card.id) ?? null;
    if (priorityFilter !== "all" && (priorityFilter === "null" ? priority !== null : priority !== Number(priorityFilter))) return false;
    if (!searchTerms.length) return true;
    const linked = card.noteId ? notesById.get(card.noteId) : undefined;
    const text = [card.question, card.answer, linked?.title ?? "", linked?.topicId ? getTopicPathLabel(workspace.topics, linked.topicId) : "", ...memberships.get(card.id) ?? []].join(" ").toLocaleLowerCase("de");
    return searchTerms.every(term => text.includes(term));
  });
  const due = visibleCards.filter(card => Date.parse(card.dueAt) <= clock).sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id));
  const entry = queue?.[index];
  const card = entry ? (currentSession ? sessionCards(workspace, currentSession) : workspace.cards).find(c => c.id === entry.id) : null;
  const changed = !!(card && entry && (card.reviews !== entry.reviews || card.dueAt !== entry.dueAt));
  const currentCardKey = queue && card ? `${studiedSessionId ?? "local"}:${index}:${card.id}` : null;
  const choices = useMemo(() => card ? parseFlashcardChoices(card.question, card.answer) : null, [card]);
  const vocabulary = useMemo(() => card ? parseVocabulary(card.answer) : null, [card]);
  const parts = useMemo(() => card && !vocabulary ? answerParts(card.answer) : null, [card, vocabulary]);
  const plannedExercise = card && vocabulary ? chosenExercise?.key === currentCardKey ? chosenExercise.exercise : exerciseFor(card) : null;
  // Without a voice there is nothing to listen to, so the sentence is shown instead.
  const exercise = plannedExercise === "hoeren" && vocabulary && speech.missing(vocabulary.sprache) ? "verstehen" : plannedExercise;
  const noting = notingKey === currentCardKey || !!response;
  const selectedChoiceIds = choiceSelection?.key === currentCardKey ? choiceSelection.ids : [];
  const responseLimit = choices ? 1500 - `Auswahl: ${choices.choices.map(choice => choice.id).join(", ")}\n\n`.length : 1500;
  const reviewResponse = selectedChoiceIds.length ? `Auswahl: ${selectedChoiceIds.join(", ")}${response.trim() ? `\n\n${response.trim()}` : ""}` : response;
  const answerComparison = useAnswerComparison({ revision, sessionId: currentSession?.id, cardId: card?.id,
    question: card?.question ?? "", answer: card?.answer ?? "", response,
    active: !vocabulary && !selectedChoiceIds.length && !!queue && !!card && !changed && !!currentSession && (pendingReview || sameSession(workspace.flashcardSession, currentSession)),
    revealed,
    // The server compares against its saved round, so wait for pending ratings.
    requestEnabled: !saving,
  });
  const next = [...visibleCards].sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
  const launchRequestKey = resumeRequest ? `resume:${resumeRequest}` : startRequest ? `start:${startRequest}` : null;
  const launchMode = externalLaunch ?? (launchRequestKey && launchRequestKey !== settledLaunch ? resumeRequest ? "resume" : "start" : null);
  const studying = queue !== null || !!launchMode || pendingStart;
  const guidedSession = studiedSessionId && workspace.tutorSession?.id === studiedSessionId ? workspace.tutorSession : null;
  const guided = guidedSession ? tutorSessionInsights(workspace, recommendLearning(workspace, clock), clock) : null;
  const hasFilters = !!topicFilter || priorityFilter !== "all" || !!filter.trim();
  const activeFilterCount = Number(!!topicFilter) + Number(priorityFilter !== "all") + Number(!!filter.trim());
  const scopeTitle = queue ? (sessionCollectionId ? collections.find(item => item.collection.id === sessionCollectionId)?.collection.title ?? "Gespeicherte Lernrunde" : "Alle Lernkarten") : selectedCollection?.collection.title ?? "Alle Lernkarten";
  const pausedSession = flashcardSessionForCollection(workspace, activeCollectionId || null);
  const pausedCards = pausedSession ? sessionCards(workspace, pausedSession) : [];
  const pausedCardsById = new Map(pausedCards.map(card => [card.id, card]));
  const pausedRemaining = pausedSession ? pausedSession.queue.slice(pausedSession.index).filter(entry => { const card = pausedCardsById.get(entry.id); return card && card.reviews === entry.reviews && card.dueAt === entry.dueAt; }).length : 0;
  const pausedTitle = pausedSession?.collectionId ? collections.find(item => item.collection.id === pausedSession.collectionId)?.collection.title ?? "Gespeicherte Lernrunde" : "Alle Lernkarten";
  const switchBusy = saving || pendingReview || pendingStart;
  const deckOptions = station ? [] : [{ id: "", title: "Alle Lernkarten", description: "Der gesamte Lernkartenbestand", cards: workspace.cards }, ...collections.map(({ collection, cards }) => ({ id: collection.id, title: collection.title, description: collection.description, cards }))].map(deck => {
    const session = flashcardSessionForCollection(workspace, deck.id || null);
    const cards = new Map(deck.cards.map(card => [card.id, card]));
    return { id: deck.id, title: deck.title, description: deck.description, count: deck.cards.length,
      due: deck.cards.filter(card => Date.parse(card.dueAt) <= clock).length,
      remaining: session?.queue.slice(session.index).filter(entry => { const card = cards.get(entry.id); return card && card.reviews === entry.reviews && card.dueAt === entry.dueAt; }).length ?? 0 };
  });
  function selectCollection(id: string) {
    setLocalCollectionId(id);
    onCollectionChange?.(id);
    setTopicSelection({ collectionId: id, value: "" });
    setPriorityFilter("all");
    setFilter("");
    setStartError("");
  }
  const start = useCallback(async (cards: Flashcard[], mode: "due" | "all" = "due", replace = false, requestedCollectionId?: string | null, expectedSession?: FlashcardSession) => {
    if (!cards.length || saving || startingRef.current) return;
    const requestedId = requestedCollectionId === undefined ? collectionId ?? localCollectionId : requestedCollectionId;
    if (requestedId && !learningCollections(workspace).some(collection => collection.id === requestedId)) {
      setStartError("Diese Lernsammlung ist nicht mehr verfügbar. Wähle ein anderes Deck.");
      return;
    }
    const targetCollectionId = requestedId && learningCollections(workspace).some(collection => collection.id === requestedId) ? requestedId : null;
    const previousActive = workspace.flashcardSession;
    const previousSession = expectedSession ?? flashcardSessionForCollection(workspace, targetCollectionId);
    if (previousSession && !replace) { setReplacement({ cards, mode, collectionId: targetCollectionId, previousSession }); return; }
    startingRef.current = true;
    setPendingStart(true);
    const now = new Date().toISOString();
    const session: FlashcardSession = { id: crypto.randomUUID(), collectionId: targetCollectionId, mode, queue: cards.map(card => ({ id: card.id, reviews: card.reviews, dueAt: card.dueAt })), index: 0, startedAt: now, updatedAt: now };
    const ok = await save(w => {
      if (!sameSession(w.flashcardSession, previousActive) || !sameSession(flashcardSessionForCollection(w, targetCollectionId), previousSession)) throw new Error("Die Lernrunde wurde inzwischen geändert. Bitte lade den aktuellen Lernstand neu.");
      const scopedCards = sessionCards(w, session);
      if (session.queue.some(entry => !scopedCards.some(card => card.id === entry.id && card.reviews === entry.reviews && card.dueAt === entry.dueAt))) throw new Error("Die ausgewählten Karten wurden inzwischen geändert. Bitte wähle die Lernrunde erneut aus.");
      return { ...activateFlashcardSession(w, session), learningFocus: { collectionId: targetCollectionId, subject: w.learningFocus?.collectionId === targetCollectionId ? w.learningFocus.subject : null, updatedAt: now } };
    }, "");
    if (ok) {
      setExternalLaunch(null);
      setSettledLaunch(launchRequestKey);
      setStartError("");
      setCurrentSession(session);
      setStudiedSessionId(session.id);
      setSessionCollectionId(session.collectionId);
      setQueue(session.queue);
      setIndex(0);
      setRevealed(false);
      setResponse("");
      setChoiceSelection(null);
      setStudyMode(mode);
      setReplacement(null);
    }
    else setStartError("Die Lernrunde konnte nicht gestartet werden. Prüfe den Speicherhinweis und versuche es erneut.");
    startingRef.current = false;
    setPendingStart(false);
  }, [collectionId, localCollectionId, save, saving, workspace, launchRequestKey]);
  const resume = useCallback(async () => {
    if (saving || startingRef.current) return;
    const previousActive = workspace.flashcardSession;
    const stored = flashcardSessionForCollection(workspace, (collectionId ?? localCollectionId) || null) ?? (resumeRequest ? workspace.flashcardSession : null);
    if (!stored) { setStartError("Die gespeicherte Kartenrunde ist nicht mehr verfügbar. Kehre zum Tutor zurück und wähle die nächste Einheit."); onResumeRequestConsumed?.(); return; }
    startingRef.current = true;
    setPendingStart(true);
    const nextIndex = nextSessionIndex(stored, sessionCards(workspace, stored));
    const now = new Date().toISOString();
    const resumed = nextIndex < stored.queue.length ? { ...stored, index: nextIndex, updatedAt: now } : null;
    const targetCollectionId = collections.some(item => item.collection.id === stored.collectionId) ? stored.collectionId : null;
    const ok = await save(w => {
      if (!sameSession(w.flashcardSession, previousActive) || !sameSession(flashcardSessionForCollection(w, stored.collectionId), stored)) throw new Error("Die Lernrunde wurde inzwischen geändert. Bitte lade den aktuellen Lernstand neu.");
      const updated = resumed ? activateFlashcardSession(w, resumed) : { ...w,
        ...(w.pausedFlashcardSessions ? { pausedFlashcardSessions: w.pausedFlashcardSessions.filter(session => session.id !== stored.id) } : {}),
        ...(w.flashcardSession?.id === stored.id ? { flashcardSession: null } : {}) };
      if (isRoundDeck(stored.collectionId)) return updated;
      return { ...updated, learningFocus: { collectionId: targetCollectionId, subject: w.learningFocus?.collectionId === targetCollectionId ? w.learningFocus.subject : null, updatedAt: now } };
    }, "");
    if (ok && resumed) {
      setExternalLaunch(null);
      setSettledLaunch(launchRequestKey);
      setStartError("");
      setCurrentSession(resumed);
      setStudiedSessionId(resumed.id);
      setSessionCollectionId(stored.collectionId);
      setLocalCollectionId(targetCollectionId ?? "");
      onCollectionChange?.(targetCollectionId ?? "");
      setQueue(stored.queue);
      setIndex(nextIndex);
      setRevealed(false);
      setResponse("");
      setChoiceSelection(null);
      setStudyMode(stored.mode);
    }
    else setStartError(ok ? "Alle Karten dieser gespeicherten Runde wurden inzwischen bearbeitet. Kehre zum Tutor zurück und wähle die nächste Einheit." : "Die Kartenrunde konnte nicht fortgesetzt werden. Prüfe den Speicherhinweis und versuche es erneut.");
    onResumeRequestConsumed?.();
    startingRef.current = false;
    setPendingStart(false);
  }, [saving, workspace, save, collections, onCollectionChange, onResumeRequestConsumed, launchRequestKey, collectionId, localCollectionId, resumeRequest]);
  async function switchDeck(id: string) {
    if (switchBusy || startingRef.current || id === (sessionCollectionId ?? "")) return;
    const collection = collections.find(item => item.collection.id === id);
    if (id && !collection) return;
    const cards = collection ? collection.cards : workspace.cards;
    if (!cards.length) return;
    const previousActive = workspace.flashcardSession;
    const storedTarget = flashcardSessionForCollection(workspace, id || null);
    const now = new Date();
    const dueCards = cards.filter(card => Date.parse(card.dueAt) <= now.getTime()).sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id));
    const mode = studyMode === "due" && dueCards.length ? "due" : "all";
    const target = resumableDeckSession(workspace, id || null, now) ?? {
      id: crypto.randomUUID(), collectionId: id || null, mode,
      queue: (mode === "due" ? dueCards : cards).map(card => ({ id: card.id, reviews: card.reviews, dueAt: card.dueAt })),
      index: 0, startedAt: now.toISOString(), updatedAt: now.toISOString(),
    };
    startingRef.current = true;
    setPendingStart(true);
    const ok = await save(w => {
      if (!sameSession(w.flashcardSession, previousActive) || !sameSession(flashcardSessionForCollection(w, id || null), storedTarget)) throw new Error("Die Lernrunde wurde inzwischen geändert. Bitte lade den aktuellen Lernstand neu.");
      const available = sessionCards(w, target);
      if (target.queue.slice(target.index).some(entry => !available.some(card => card.id === entry.id && card.reviews === entry.reviews && card.dueAt === entry.dueAt))) {
        // Previously changed entries may remain later in a resumed snapshot;
        // the normal round skips them when they are reached.
        if (!storedTarget || target.id !== storedTarget.id) throw new Error("Die ausgewählten Karten wurden inzwischen geändert. Bitte wähle das Deck erneut aus.");
      }
      return { ...activateFlashcardSession(w, target), learningFocus: { collectionId: target.collectionId,
        subject: w.learningFocus?.collectionId === target.collectionId ? w.learningFocus.subject : collection?.collection.questionIds.length ? w.quizQuestions.find(question => collection.collection.questionIds.includes(question.id))?.subject ?? null : null,
        updatedAt: now.toISOString() } };
    }, "");
    if (ok) {
      selectCollection(id);
      setCurrentSession(target); setStudiedSessionId(target.id); setSessionCollectionId(target.collectionId);
      setQueue(target.queue); setIndex(target.index); setStudyMode(target.mode); setRevealed(false); setResponse(""); setChoiceSelection(null); setNotingKey(null);
      setExternalLaunch(null); setSettledLaunch(launchRequestKey); setRatingError(""); setReplacement(null); setDeckSwitch(null);
    } else { setDeckSwitch(null); setRatingError("Das Deck konnte nicht gewechselt werden. Deine bisherige Runde bleibt geöffnet. Versuche es erneut, sobald das Speichern wieder möglich ist."); }
    startingRef.current = false;
    setPendingStart(false);
  }
  function chooseDeck(id: string) {
    if (switchBusy || startingRef.current) return;
    if (!queue) { selectCollection(id); return; }
    if (id === (sessionCollectionId ?? "")) return;
    setMenuOpen(false);
    if (response.trim() || selectedChoiceIds.length) setDeckSwitch(id);
    else void switchDeck(id);
  }
  const deckPicker = <FlashcardDeckPicker decks={deckOptions} selectedId={queue ? sessionCollectionId ?? "" : activeCollectionId} disabled={switchBusy} studying={!!queue} onSelect={chooseDeck} />;
  const launchCards = useCallback(async () => {
    const selectedScope = learningCollections(workspace).find(item => item.id === (collectionId ?? localCollectionId));
    const availableCards = selectedScope ? collectionItems(workspace, selectedScope).cards : workspace.cards;
    setTopicSelection({ collectionId: selectedScope?.id ?? "", value: "" });
    setPriorityFilter("all");
    setFilter("");
    setStartError("");
    if (startCardIds) {
      const selected = startCardIds.map(id => availableCards.find(card => card.id === id));
      if (!selected.length || new Set(startCardIds).size !== startCardIds.length || selected.some(card => !card) || collectionId && !selectedScope) {
        setStartError("Die Karten für diese Einheit sind nicht mehr vollständig verfügbar. Wähle die Einheit im Tutor erneut aus.");
        return;
      }
      await start(selected as Flashcard[], "all");
      return;
    }
    const collectionDue = availableCards.filter(card => Date.parse(card.dueAt) <= clock).sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id));
    const selected = startMode === "all" ? availableCards : collectionDue.length ? collectionDue : availableCards;
    if (!selected.length) { setStartError("Für diese Einheit sind keine Lernkarten mehr verfügbar. Wähle den nächsten Schritt im Tutor."); return; }
    await start(selected, startMode === "all" ? "all" : collectionDue.length ? "due" : "all");
  }, [startMode, startCardIds, collectionId, localCollectionId, workspace, clock, start]);
  useEffect(() => {
    if (!startRequest || consumedStartRequest.current === startRequest || saving || startingRef.current) return;
    consumedStartRequest.current = startRequest;
    queueMicrotask(() => { setExternalLaunch("start"); void launchCards(); });
  }, [startRequest, launchCards, saving]);
  useEffect(() => {
    if (!resumeRequest || consumedResumeRequest.current === resumeRequest || saving || startingRef.current) return;
    consumedResumeRequest.current = resumeRequest;
    queueMicrotask(() => { setExternalLaunch("resume"); setStartError(""); void resume(); });
  }, [resumeRequest, resume, saving]);
  useEffect(() => { onStudyChange?.(studying); }, [studying, onStudyChange]);
  useEffect(() => () => onStudyChange?.(false), [onStudyChange]);
  useEffect(() => {
    if (!queue || card || pendingReview || saving || !guidedSession || guided?.phase !== "quiz" || guided.action?.kind !== "checkpoint" || !onLearningAction || advancedTutorSession.current === guidedSession.id) return;
    advancedTutorSession.current = guidedSession.id;
    onLearningAction(guided.action);
  }, [queue, card, pendingReview, saving, guidedSession, guided, onLearningAction]);
  useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 30000); return () => clearInterval(timer); }, []);
  useLayoutEffect(() => {
    if (!currentCardKey) { presentedCard.current = null; return; }
    if (presentedCard.current === currentCardKey) return;
    presentedCard.current = currentCardKey;
    if (revealed) return;
    revealRef.current?.focus({ preventScroll: true });
    const bounds = questionRef.current?.getBoundingClientRect();
    if (bounds && (bounds.top < 24 || bounds.top > window.innerHeight - 120)) {
      sessionRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [currentCardKey, revealed]);
  // The answer has to be on screen right after revealing it, also below a long question.
  useLayoutEffect(() => {
    if (!revealed || !currentCardKey) return;
    const feedback = questionRef.current?.querySelector(".study-choice-feedback");
    if (feedback) { feedback.scrollIntoView({ block: "nearest", behavior: "instant" }); return; }
    sessionRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
    const top = answerRef.current?.getBoundingClientRect().top ?? 0;
    if (top > window.innerHeight * .5) answerRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [revealed, currentCardKey]);
  const { speak, stop } = speech;
  const heardSentence = exercise === "hoeren" && !revealed ? vocabulary?.satz : undefined;
  const heardLanguage = vocabulary?.sprache;
  useEffect(() => { if (heardSentence && heardLanguage) speak(heardSentence, heardLanguage); }, [heardSentence, heardLanguage, currentCardKey, speak]);
  useEffect(() => stop, [currentCardKey, stop]);
  useEffect(() => { if (exercise === "schreiben" && !revealed && window.matchMedia("(pointer: fine)").matches) typingRef.current?.focus({ preventScroll: true }); }, [exercise, revealed, currentCardKey]);
  useEffect(() => {
    if (!pendingReview && !pendingStart) return;
    const guard = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [pendingReview, pendingStart]);
  function reveal() {
    if (pendingStart || revealed) return;
    setRevealed(true);
    requestAnimationFrame(() => answerRef.current?.focus({ preventScroll: true }));
    if (vocabulary && speech.auto) speech.speak(vocabulary.satz, vocabulary.sprache);
  }
  function chooseExercise(next: Exercise) {
    if (!currentCardKey) return;
    setChosenExercise({ key: currentCardKey, exercise: next });
    setRevealed(false); setResponse(""); setMenuOpen(false);
  }
  function pause() {
    setMenuOpen(false);
    if (onExit) { onExit(); return; }
    setNotingKey(null);
    setQueue(null);
    setRevealed(false);
    setCurrentSession(null);
  }
  function leaveLaunch() {
    setExternalLaunch(null);
    setSettledLaunch(launchRequestKey);
    setStartError("");
    setReplacement(null);
    onResumeRequestConsumed?.();
    if (onExit) onExit();
    else if (onBackToTutor) onBackToTutor();
    else pause();
  }
  async function skipUnavailable() {
    const session = currentSession;
    if (!session || saving || ratingRef.current) return;
    ratingRef.current = true;
    setPendingReviews(count => count + 1);
    const nextIndex = nextSessionIndex(session, sessionCards(workspace, session), index + 1);
    const updatedAt = new Date().toISOString();
    const advanced = nextIndex < session.queue.length ? { ...session, index: nextIndex, updatedAt } : null;
    const ok = await save(w => {
      if (!sameSession(w.flashcardSession, session)) throw new Error("Die Lernrunde wurde inzwischen geändert. Bitte lade den aktuellen Lernstand neu.");
      const skipped = { ...w, flashcardSession: advanced };
      return isRoundDeck(session.collectionId) ? settleRounds(skipped) : skipped;
    }, "");
    if (ok) { setCurrentSession(advanced); setIndex(nextIndex); setRevealed(false); setResponse(""); setChoiceSelection(null); }
    setPendingReviews(count => count - 1);
    ratingRef.current = false;
  }
  function earliestFailedRating(rating: NonNullable<typeof failedRating.current>) {
    if (!failedRating.current || rating.index < failedRating.current.index) failedRating.current = rating;
    return failedRating.current;
  }
  async function rate(known: boolean) {
    const session = currentSession;
    if (!card || !entry || !session || changed || ratingsFull || pendingStart || startingRef.current) return;
    // Two clicks in one event turn still see this card; only the first rates it.
    const key = `${session.id}:${index}`;
    if (ratedKeys.current.has(key)) return;
    ratedKeys.current.add(key);
    const rating = { key, index, session, response, choiceSelection };
    const comparison = answerComparison.result;
    const nextIndex = nextSessionIndex(session, sessionCards(workspace, session), index + 1);
    const reviewTime = new Date();
    const updatedAt = reviewTime.toISOString();
    const advanced = nextIndex < session.queue.length ? { ...session, index: nextIndex, updatedAt } : null;
    failedRating.current = null;
    setRatingError("");
    setPendingReviews(count => count + 1);
    // Show the next card at once. The queue saves each rating against the
    // confirmed revision before the next one, so the order stays intact.
    setCurrentSession(advanced); setIndex(nextIndex); setRevealed(false); setResponse(""); setChoiceSelection(null);
    const ok = await save(w => {
      if (!sameSession(w.flashcardSession, session)) throw new Error("Die Lernrunde wurde inzwischen geändert. Bitte lade den aktuellen Lernstand neu.");
      const currentCard = sessionCards(w, session).find(c => c.id === entry.id);
      if (!currentCard || currentCard.reviews !== entry.reviews || currentCard.dueAt !== entry.dueAt) throw new Error("Diese Karte wurde inzwischen geändert. Bitte lade den aktuellen Lernstand neu.");
      const focusCollectionId = collections.some(item => item.collection.id === session.collectionId) ? session.collectionId : null;
      const recorded = recordCardReview(w, { collectionId: session.collectionId, known, cardId: card.id, sessionId: session.id, response: reviewResponse, ...(comparison ? { comparison } : {}) }, reviewTime);
      const reviewed = { ...recorded, cards: recorded.cards.map(c => c.id === card.id ? reviewCard(c, known, reviewTime) : c), flashcardSession: advanced };
      if (isRoundDeck(session.collectionId)) return settleRounds(reviewed, reviewTime);
      return { ...reviewed, learningFocus: { collectionId: focusCollectionId, subject: w.learningFocus?.collectionId === focusCollectionId ? w.learningFocus.subject : null, updatedAt } };
    }, "", { queue: true });
    if (!ok) {
      // A failed write cancels the ratings queued after it. Return to the
      // earliest unsaved card with its answer, so nothing is silently lost.
      ratedKeys.current.delete(key);
      const restore = earliestFailedRating(rating);
      setCurrentSession(restore.session); setIndex(restore.index); setRevealed(true); setResponse(restore.response);
      setChoiceSelection(restore.choiceSelection);
      setRatingError("Deine Bewertung wurde nicht gespeichert. Bewerte die Karte bitte erneut.");
    }
    setClock(Date.now());
    setPendingReviews(count => count - 1);
  }
  const replacementDialog = <AlertDialog open={replacement !== null} onOpenChange={open => {
    if (!open && !pendingStart) {
      setReplacement(null);
      if (launchMode) setStartError("Deine bisherige Kartenrunde bleibt gespeichert. Du kannst den Start erneut versuchen oder zurückgehen.");
    }
  }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Pausierte Lernrunde ersetzen?</AlertDialogTitle><AlertDialogDescription>Deine bisherige Runde in „{pausedTitle}“ wird durch die neue Auswahl ersetzt. Bereits gespeicherte Bewertungen und Wiederholungstermine bleiben erhalten.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={saving || pendingStart}>Abbrechen</AlertDialogCancel><AlertDialogAction disabled={saving || pendingStart} onClick={event => { event.preventDefault(); if (replacement) void start(replacement.cards, replacement.mode, true, replacement.collectionId, replacement.previousSession); }}>{pendingStart ? "Wird vorbereitet …" : "Neue Runde beginnen"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>;
  const deckSwitchDialog = <AlertDialog open={deckSwitch !== null} onOpenChange={open => { if (!open && !pendingStart) setDeckSwitch(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Antwort noch nicht bewertet</AlertDialogTitle><AlertDialogDescription>Deine unbewertete Antwort wird beim Deckwechsel verworfen. Du kannst sie zuerst prüfen und bewerten. Deine bisherigen Bewertungen und die Position dieser Runde bleiben gespeichert.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={switchBusy}>Weiterlernen</AlertDialogCancel><AlertDialogAction disabled={switchBusy} onClick={event => { event.preventDefault(); if (deckSwitch !== null) void switchDeck(deckSwitch); }}>{pendingStart ? "Wird gewechselt …" : "Deck wechseln"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>;
  const deckNavigation = station ? null : <div className="study-deck-switch">{deckPicker}{deckSwitchDialog}</div>;
  if (!queue && launchMode) return <LearningTransition title={startError ? "Die Kartenrunde wartet auf dich" : launchMode === "resume" ? "Deine Kartenrunde wird fortgesetzt" : "Deine Kartenrunde wird vorbereitet"} description={startError || "Gleich geht es mit deiner nächsten Karte weiter. Dein Lernstand bleibt gespeichert."} error={!!startError}>
    {startError && <><Button disabled={saving || pendingStart} onClick={() => { setStartError(""); if (launchMode === "resume") void resume(); else void launchCards(); }}>Erneut versuchen</Button><Button variant="outline" disabled={saving || pendingStart} onClick={leaveLaunch}>{onExit ? "Zurück" : onBackToTutor ? "Zum Tutor" : "Zur Kartenübersicht"}</Button></>}
    {replacementDialog}
  </LearningTransition>;
  if (queue) {
    const tutorPrompt = !guidedSession && !station && !pendingReview && onLearningAction && studiedSessionId
      ? <TutorCardPrompt workspace={workspace} revision={revision} save={save} saving={saving} sessionId={studiedSessionId} now={clock} onAction={onLearningAction} /> : null;
    if (!pendingReview && currentSession && !sameSession(workspace.flashcardSession, currentSession)) return <section className="study-finished"><Clock3 size={30} /><h2>Deine Lernrunde hat sich geändert.</h2><p>Der aktuelle Lernstand wurde in einem anderen Fenster gespeichert. Öffne die gespeicherte Runde erneut.</p><Button onClick={pause}>{onExit ? "Zurück" : "Zur Kartenübersicht"}</Button></section>;
    if (changed || entry && !card) return <>{deckNavigation}<section className="study-finished"><Clock3 size={30} /><h2>{changed ? "Dieser Gedanke wurde schon wiederholt." : "Diese Karte ist nicht mehr verfügbar."}</h2><p>Geänderte oder entfernte Karten werden übersprungen. Der gespeicherte Lernstand bleibt erhalten.</p><div className="study-finished-actions"><Button disabled={saving || pendingReview} onClick={() => void skipUnavailable()}>Mit nächster Karte fortfahren</Button><Button variant="outline" disabled={saving || pendingReview} onClick={pause}>Beenden</Button></div></section></>;
    // The next station takes over within the same frame.
    if (!card && station) return null;
    if (!card && guidedSession) return <section className="study-finished" aria-busy={pendingReview || guided?.phase === "quiz"}><span className="study-complete-icon">{pendingReview || guided?.phase === "quiz" ? <LoaderCircle size={32} className="animate-spin" /> : <Check size={32} />}</span><h2>{pendingReview ? "Dein Fortschritt wird gespeichert …" : guided?.phase === "quiz" ? "Weiter zum Kurztest …" : "Deine Kartenrunde ist gespeichert."}</h2><p>{pendingReview ? "Deine letzte Bewertung wird gespeichert. Danach geht deine Lernrunde weiter." : guided?.phase === "quiz" ? `Jetzt prüfen wir mit ${guidedSession.questionIds.length} Aufgaben, was hängen geblieben ist.` : guided?.description}</p>{onBackToTutor && guided?.phase !== "quiz" && <Button disabled={saving || pendingReview} onClick={onBackToTutor}>Rückmeldung im Tutor ansehen<ArrowRight size={16} /></Button>}</section>;
    if (!card) return <>{deckNavigation}<section className="study-finished" aria-busy={pendingReview}><span className="study-complete-icon">{pendingReview ? <LoaderCircle size={32} className="animate-spin" /> : <Check size={32} />}</span><h2>{pendingReview ? "Dein Fortschritt wird gespeichert …" : "Ein Stück Wissen bleibt."}</h2><p>Lernrunde mit {queue.length} {queue.length === 1 ? "Karte" : "Karten"} in „{scopeTitle}“ abgeschlossen. {pendingReview ? "Einen Moment, die letzte Bewertung wird noch gespeichert." : "Dein Fortschritt ist gespeichert."}</p>{tutorPrompt}<div className="study-finished-actions">{onExit ? <Button disabled={pendingReview} onClick={onExit}>Fertig</Button> : <><Button disabled={pendingReview} onClick={pause}>Zur Kartenübersicht</Button>{onBackToTutor && <Button variant="outline" disabled={saving || pendingReview} onClick={onBackToTutor}>Zum Tutor<ArrowRight size={16} /></Button>}{selectedCollection && onBackToCollection && <Button variant="outline" disabled={saving || pendingReview} onClick={onBackToCollection}><ArrowLeft size={16} />Zur Lernsammlung</Button>}</>}</div></section></>;
    const linked = card.noteId ? notesById.get(card.noteId) : undefined;
    const compact = revealed && !choices && card.question.length <= 320;
    const rateButtons = <><Button className="rate-again" variant="outline" disabled={ratingsFull || pendingStart} onClick={() => void rate(false)}><span>Noch üben<small>in 10 Minuten</small></span></Button><Button className="rate-known" disabled={ratingsFull || pendingStart} onClick={() => void rate(true)}><span>Gewusst<small>{reviewCard(card, true).intervalDays === 1 ? "morgen" : "in " + reviewCard(card, true).intervalDays + " Tagen"}</small></span></Button></>;
    const tools = <>
      {pendingReview && <span className="study-save-status" role="status"><LoaderCircle size={15} className="animate-spin" aria-hidden="true" /><span className="sr-only">Speichert …</span></span>}
      <Button variant="ghost" size="icon" aria-label="Mehr zur Karte" onClick={() => setMenuOpen(true)}><MoreHorizontal aria-hidden="true" /></Button>
    </>;
    return <section ref={sessionRef} className={"study-session" + (revealed ? " is-revealed" : "") + (compact ? " is-compact" : "") + (vocabulary ? " is-vocabulary" : "") + (pendingReview ? " is-saving" : "")}>
      {station ? station.head(index, index + 1, queue.length, tools) : <div className="study-topline">
        <Button variant="ghost" size="icon" aria-label="Beenden" disabled={saving && !pendingReview} onClick={pause} title="Lernrunde pausieren; dein Stand bleibt gespeichert"><ArrowLeft aria-hidden="true" /></Button>
        <Progress value={index / queue.length * 100} aria-label="Fortschritt dieser Lernrunde" />
        <span key={currentCardKey} className="study-position">{index + 1} von {queue.length}</span>
        {tools}
      </div>}
      {ratingError && <p className="study-rating-error" role="status">{ratingError}</p>}
      {tutorPrompt}
      <article key={currentCardKey} className={"study-card " + (revealed ? "revealed" : "")}><div ref={questionRef} className="study-question">
        {vocabulary && exercise ? <VocabularyFront question={card.question} vocabulary={vocabulary} exercise={exercise} revealed={revealed} typed={response} onType={setResponse} onSubmit={reveal} onChooseExercise={() => setMenuOpen(true)} onRead={() => chooseExercise("verstehen")} speech={speech} disabled={pendingStart} inputRef={typingRef} />
          : <Markdown content={choices?.prompt ?? card.question} translations={revealed} linkTerms skipTermNoteId={revealed ? null : card.noteId} />}
        {choices && <><FlashcardChoices choices={choices} selectedIds={selectedChoiceIds} revealed={revealed} onToggle={id => {
          if (revealed || pendingStart || startingRef.current || !currentCardKey) return;
          setChoiceSelection(previous => {
            const selected = previous?.key === currentCardKey ? previous.ids : [];
            const ids = selected.includes(id) ? selected.filter(value => value !== id) : choices.choices.filter(choice => selected.includes(choice.id) || choice.id === id).map(choice => choice.id);
            return { key: currentCardKey, ids };
          });
        }} />{choices.suffix && <Markdown content={choices.suffix} translations={revealed} linkTerms skipTermNoteId={revealed ? null : card.noteId} />}</>}
      </div>
        {!vocabulary && (noting ? <label className="field study-recall"><span>{choices ? "Eigene Erklärung" : "Deine Antwort"}</span><Textarea ref={noteRef} aria-label="Deine Antwort in eigenen Worten" value={response} maxLength={responseLimit} rows={choices ? 2 : 3} disabled={revealed || pendingStart} placeholder={choices ? "Warum passt deine Auswahl?" : "Erkläre den Gedanken oder nenne ein Praxisbeispiel, bevor du die Antwort aufdeckst."} onChange={event => setResponse(event.target.value)} /></label>
          : !revealed && <Button type="button" variant="outline" className="study-note-button" onClick={() => { setNotingKey(currentCardKey); requestAnimationFrame(() => noteRef.current?.focus()); }}>{choices ? "Erklärung ergänzen" : "Antwort notieren"}</Button>)}
        {revealed && <div ref={answerRef} tabIndex={-1} className="study-answer" aria-label="Antwort">{vocabulary && exercise ? <VocabularyBack question={card.question} vocabulary={vocabulary} exercise={exercise} typed={response} speech={speech} />
          : answerComparison.result ? <AnswerComparisonView comparison={answerComparison.result} pending={answerComparison.pending} answer={card.answer} onRetry={!saving ? answerComparison.retry : undefined} />
          : parts?.core ? <><div className="study-core"><Markdown content={parts.core} linkTerms /></div>{parts.visual && <Markdown content={parts.visual} linkTerms />}<details className="study-more"><summary>Ausführlich<ChevronDown size={18} aria-hidden="true" /></summary><Markdown content={parts.rest} linkTerms /></details></>
          : <Markdown content={card.answer} linkTerms />}</div>}
      </article>
      {!revealed && <div className="study-session-controls study-reveal-controls" role="group" aria-label="Aktionen für die Lernkarte"><Button ref={revealRef} className="reveal-button" disabled={pendingStart} onClick={reveal}>{selectedChoiceIds.length ? "Auswahl prüfen" : exercise === "schreiben" && response.trim() ? "Prüfen" : "Antwort aufdecken"}</Button></div>}
      {revealed && <div className="study-rating study-session-controls" role="group" aria-label="Bewertung der Lernkarte">{rateButtons}</div>}
      <Dialog open={menuOpen} onOpenChange={setMenuOpen}><DialogContent className="study-menu"><DialogHeader><DialogTitle>Diese Karte</DialogTitle><DialogDescription className="sr-only">Übungsart, Ton, Einordnung und Deck</DialogDescription></DialogHeader>
        {vocabulary && exercise && <ExerciseChoices exercise={exercise} vocabulary={vocabulary} speech={speech} onChoose={chooseExercise} />}
        <div className="study-menu-group"><h3>Einordnung</h3><CardContext note={linked} topicTitle={linked?.topicId ? getTopicPathLabel(workspace.topics, linked.topicId) : "Ohne Thema"} collectionTitles={memberships.get(card.id) ?? []} priority={priorities.get(card.id) ?? null} suggested={card.priority === undefined && priorities.get(card.id) != null} onOpenNote={onOpenNote} /></div>
        {!station && <div className="study-menu-group"><h3>Deck</h3><p>{scopeTitle}</p>{deckPicker}</div>}
      </DialogContent></Dialog>
      {deckSwitchDialog}
    </section>;
  }
  return <section className="flashcards-home">
    {startError && <p role="alert" className="error-banner">{startError}</p>}
    {pausedSession && <section className="flashcard-paused-round" aria-label="Gespeicherte Lernrunde"><div className="flashcard-paused-icon"><Clock3 size={22} /></div><div className="flashcard-paused-copy"><span className="eyebrow">HIER GEHT ES WEITER</span><h2>{pausedTitle}</h2><p>{pausedRemaining ? `${pausedRemaining} ${pausedRemaining === 1 ? "Karte wartet" : "Karten warten"} noch auf dich. Dein Stand bleibt auch nach dem Schließen der App gespeichert.` : "Alle verbleibenden Karten wurden inzwischen wiederholt oder entfernt. Du kannst die gespeicherte Runde abschließen."}</p><span className="flashcard-paused-position">Stand: {pausedSession.index} von {pausedSession.queue.length} · Zuletzt am {reviewDate(pausedSession.updatedAt)}</span></div><div className="flashcard-paused-actions"><Button disabled={saving || pendingStart} onClick={() => void resume()}><Play size={16} />{pausedRemaining ? "Lernrunde fortsetzen" : "Gespeicherte Runde abschließen"}</Button><Button variant="outline" disabled={saving || pendingStart || !visibleCards.length} onClick={() => void start(due.length ? due : visibleCards, due.length ? "due" : "all")}><RotateCcw size={16} />Neue Runde beginnen</Button></div></section>}
    <section className="flashcard-filter-panel flashcard-start-panel" aria-label="Lernkarten auswählen">
      {selectedCollection && onBackToCollection && <Button type="button" variant="ghost" size="sm" className="flashcard-collection-back" onClick={onBackToCollection}><ArrowLeft size={16} />Zur Lernsammlung</Button>}
      <div className="flashcard-filter-heading"><div><span className="eyebrow"><Layers3 size={15} />DEIN WISSEN FESTIGEN</span><h2>{scopeTitle}</h2>{selectedCollection?.collection.description && <p>{selectedCollection.collection.description}</p>}</div>{deckPicker}</div>
      <div className="flashcard-start-grid">
        <label className="field flashcard-collection-picker"><span>Lernsammlung</span><select aria-label="Lernsammlung für Lernkarten" value={activeCollectionId} disabled={switchBusy} onChange={event => selectCollection(event.target.value)}><option value="">Alle Lernkarten ({workspace.cards.length})</option>{collections.map(({ collection, cards }) => <option key={collection.id} value={collection.id}>{collection.title} ({cards.length})</option>)}</select></label>
        <div className="flashcard-start-actions" role="group" aria-label="Lernrunde für die aktuelle Auswahl starten">
          {workspace.cards.length ? <><Button className={due.length ? "primary-action" : "flashcard-due-action"} variant={due.length ? "default" : "outline"} disabled={saving || pendingStart || !due.length} onClick={() => void start(due)}><Play size={16} />Lernrunde starten</Button><Button className={!due.length ? "primary-action" : ""} variant={due.length ? "outline" : "default"} disabled={saving || pendingStart || !visibleCards.length} onClick={() => void start(visibleCards, "all")}><RotateCcw size={16} />Alle Karten üben</Button></> : <Button disabled={saving || pendingStart} onClick={() => onEdit?.(newFlashcard())}><Plus size={17} />Erste Lernkarte</Button>}
        </div>
      </div>
      {pendingStart && <p className="flashcard-start-status" role="status"><LoaderCircle size={15} className="animate-spin" />Deine Lernrunde wird gespeichert und vorbereitet …</p>}
      <dl className="flashcard-scope-counts" aria-label="Gesamter Bestand und aktuelle Auswahl">
        <div><dt>{selectedCollection ? "In dieser Sammlung" : "Gesamter Bestand"}</dt><dd>{collectionCards.length}<small> Karten</small></dd></div>
        <div><dt>Aktuelle Auswahl</dt><dd>{visibleCards.length}<small> Karten</small></dd></div>
        <div className="flashcard-due-count"><dt>Fällig oder neu</dt><dd>{due.length}<small> Karten</small></dd></div>
      </dl>
      <p className="flashcard-round-hint" role="status">{due.length ? `Die Lernrunde enthält ${due.length} ${due.length === 1 ? "fällige oder neue Karte" : "fällige oder neue Karten"} aus deiner aktuellen Auswahl.` : next ? `Aktuell keine Karten fällig. Die nächste Karte wird am ${reviewDate(next.dueAt)} fällig. Du kannst vorher alle Karten üben.` : collectionCards.length ? "Keine Karte passt zu deinen Filtern. Passe deine Auswahl an, um zu starten." : "In dieser Auswahl gibt es noch keine Lernkarten."} {visibleCards.length > 0 && "Beim Üben wird dein Lernfortschritt gespeichert."}</p>
      {hasFilters && <div className="flashcard-active-filters" aria-label="Aktive Lernkartenfilter">{topicFilter && <span>{topicFilter === "::unassigned" ? "Ohne Thema" : `${getTopicPathLabel(workspace.topics, topicFilter)} · mit Unterthemen`}</span>}{priorityFilter !== "all" && <span>{priorityFilter === "null" ? "Noch nicht eingestuft" : `${priorityFilter} ${priorityLabels[Number(priorityFilter) as 1 | 2 | 3]}`}</span>}{filter.trim() && <span>Suche: „{filter.trim()}“</span>}<Button type="button" variant="ghost" size="sm" onClick={() => { setTopicSelection({ collectionId: activeCollectionId, value: "" }); setPriorityFilter("all"); setFilter(""); }}><X size={14} />Filter zurücksetzen</Button></div>}
      <details className="flashcard-filters-disclosure">
        <summary><SlidersHorizontal size={16} /><span>Auswahl eingrenzen<small>{activeFilterCount ? `${activeFilterCount} Filter aktiv` : "Thema, Priorität und Suche"}</small></span><ChevronDown size={16} className="flashcard-filter-chevron" /></summary>
        <div className="flashcard-filters">
          <label className="field"><span>Thema mit Unterthemen</span><select aria-label="Thema der Lernkarten" value={topicFilter} onChange={event => setTopicSelection({ collectionId: activeCollectionId, value: event.target.value })}><option value="">Alle Themen</option>{availableTopics.map(({ topic, depth }) => <option key={topic.id} value={topic.id}>{`${"— ".repeat(depth)}${topic.title}`}</option>)}{cardTopicIds.has(null) && <option value="::unassigned">Ohne Thema</option>}</select></label>
          <label className="field"><span>Prioritätsstufe</span><select aria-label="Prioritätsstufe" value={priorityFilter} onChange={event => setPriorityFilter(event.target.value as PriorityFilter)}><option value="all">Alle Prioritäten</option>{priorityLevels.map(priority => <option key={priority} value={priority}>{priority} {priorityLabels[priority]}</option>)}<option value="null">Noch nicht eingestuft</option></select></label>
          <label className="field"><span>Suche</span><Input className="card-search" aria-label="Lernkarten durchsuchen" placeholder="Frage, Antwort oder Notiz …" value={filter} onChange={event => setFilter(event.target.value)} /></label>
        </div>
        <section className="flashcard-priority-overview" aria-label="Prioritäten in Sammlung und Thema"><h3>Nach Bedeutung für deinen Lernstoff</h3><p>Die Zahlen zeigen alle {topicCards.length} Karten der gewählten Sammlung und des gewählten Themas. Du kannst die Priorität jeder Karte bearbeiten; Wiederholungen folgen deinem Lernfortschritt.</p><div className="flashcard-priority-layers">{layerCounts.map(({ priority, count }) => <Button type="button" variant="ghost" key={priority} className={`flashcard-priority-layer is-priority-${priority}`} aria-pressed={priorityFilter === String(priority)} onClick={() => setPriorityFilter(current => current === String(priority) ? "all" : String(priority) as PriorityFilter)}><span className="flashcard-priority-layer-title">{priority} {priorityLabels[priority]}</span><span className="flashcard-priority-layer-description">{priorityDescriptions[priority]}</span><strong>{count}<small> Karten</small></strong></Button>)}</div><Button type="button" variant="ghost" className="flashcard-unclassified" aria-pressed={priorityFilter === "null"} onClick={() => setPriorityFilter(current => current === "null" ? "all" : "null")}>Noch nicht eingestuft <strong>{unclassifiedCount}</strong></Button></section>
      </details>
    </section>
    {workspace.cards.length > 0 && <><div className="section-heading"><h2>Lernkarten in deiner Auswahl</h2><span className="flashcard-visible-count">{visibleCards.length} sichtbar · {due.length} fällig oder neu</span></div><div className="flashcard-list">{visibleCards.slice(0, listLimit).map(card => {
      const linked = card.noteId ? notesById.get(card.noteId) : undefined;
      return <article key={card.id}><span className="flashcard-list-icon"><Layers3 size={20} /></span><div className="flashcard-list-body"><h3>{card.question.replace(/!\[[^\]]*\]\([^)]*\)/g, "Abbildung").replace(/[#*`]/g, "").slice(0, 160)}</h3><p>{Date.parse(card.dueAt) <= clock ? "Bereit zum Lernen" : `Nächste Wiederholung: ${reviewDate(card.dueAt)}`} · {plural(card.reviews, "Wiederholung", "Wiederholungen")}</p><CardContext note={linked} topicTitle={linked?.topicId ? getTopicPathLabel(workspace.topics, linked.topicId) : "Ohne Thema"} collectionTitles={memberships.get(card.id) ?? []} priority={priorities.get(card.id) ?? null} suggested={card.priority === undefined && priorities.get(card.id) != null} onOpenNote={onOpenNote} /></div><Button type="button" variant="ghost" size="icon" aria-label="Lernkarte bearbeiten" onClick={() => onEdit?.(card)}><Pencil size={16} /></Button></article>;
    })}</div>{visibleCards.length > listLimit && <Button type="button" variant="outline" className="flashcard-more" onClick={() => setListLimit(limit => limit + CARD_PORTION)}>Weitere {Math.min(CARD_PORTION, visibleCards.length - listLimit)} von {visibleCards.length - listLimit} anzeigen</Button>}{!visibleCards.length && <p className="flashcard-empty-selection">Keine Karte passt zu diesen Filtern. Wähle eine andere Sammlung, ein anderes Thema oder eine andere Priorität, oder ändere die Suche.</p>}</>}
    {replacementDialog}
  </section>;
}
