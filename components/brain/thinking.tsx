"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowRight, ArrowUp, Brain, Check, ChevronDown, Lightbulb, Play, RotateCcw, Sparkles, Timer, Trophy, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { METHOD_NAMES, methodTask } from "@/lib/brain/mental-methods";
import { PICTURE_RULES, picturePattern } from "@/lib/brain/picture-patterns";
import { METHODS, type Drill, PATTERNS, type Pattern, type ThinkingFocus, type Workspace } from "@/lib/brain/model";
import type { SaveWorkspace } from "@/lib/brain/use-brain";
import { FAMILY_INFO, answerText, type ChoiceOption, type ThinkingTask } from "@/lib/brain/thinking-core";
import { BRANCHES, THINKING_TOOLS, toolById, type ThinkingBranch } from "@/lib/brain/thinking-tools";
import { ALPHABET, type AlphabetMode } from "@/lib/brain/alphabet";
import { indexSeriesTask } from "@/lib/brain/thinking-patterns";
import { generateTask, ROUND_TASKS, SOCIAL_ROUND_TASKS, abandonThinkingRound, answerThinkingTask, branchLevel, currentTask, startThinkingRound, thinkingToday, withPendingThinking, type PendingThinkingStep, type ThinkingAnswer, type ThinkingOutcome } from "@/lib/brain/thinking";
import { learningStreak, milestones, type Milestone } from "@/lib/brain/progress";
import { AlphabetCard, AlphabetRound } from "./alphabet";
import { FigureSvg } from "./thinking-figure";

// Event handlers read the clock; keeping the call outside the component keeps render pure.
const clock = () => Date.now();
const LETTERS = "ABCDEF";
const FOCUS: { id: ThinkingFocus; label: string }[] = [
  { id: "mix", label: "Gemischt" }, { id: "muster", label: "Muster" }, { id: "logik", label: "Logik" }, { id: "mathe", label: "Mathe" }, { id: "sozial", label: "Sozial" },
];
type RoundState = NonNullable<NonNullable<Workspace["thinking"]>["round"]>;
// The round is kept with the feedback: once the last answer is recorded, the round is already closed.
type Feedback = { task: ThinkingTask; outcome: ThinkingOutcome; response: string; hint: boolean; timedOut: boolean; round: RoundState };
type Answered = { taskId: string; outcome: ThinkingOutcome };
type Summary = { outcomes: ThinkingOutcome[]; before: Set<string> };

function Visual({ task, reveal, hint }: { task: ThinkingTask; reveal: boolean; hint?: boolean }) {
  const visual = task.visual;
  if (!visual) return null;
  if (visual.kind === "sequence") {
    const indexed = task.family === "buchstaben" && (hint || reveal);
    return <ol className={"thinking-sequence" + (indexed ? " is-indexed" : "")} aria-label="Reihe">{visual.items.map((item, index) => {
      const shown = item === "?" && reveal ? answerText(task) : item;
      return <li key={index} className={item === "?" ? "is-gap" : undefined}>{shown}
        {indexed && <small>{/^[A-Z]$/.test(shown) ? ALPHABET.indexOf(shown) + 1 : shown}</small>}
      </li>;
    })}</ol>;
  }
  if (visual.kind === "matrix") {
    const answer = task.answer.kind === "choice" ? task.answer.options.find(option => option.id === (task.answer as { correct: string }).correct)?.figure : undefined;
    return <div className="thinking-matrix" role="group" aria-label="Figurenmatrix mit einem leeren Feld">{visual.cells.map((cell, index) =>
      <div key={index} className={cell ? "thinking-cell" : "thinking-cell is-gap"}>{cell ? <FigureSvg figure={cell} /> : reveal && answer ? <FigureSvg figure={answer} /> : <span aria-label="leeres Feld">?</span>}</div>)}</div>;
  }
  if (visual.kind === "table") return <div className="thinking-table-wrap"><table className="thinking-table"><caption>{visual.caption}</caption>
    <thead><tr>{visual.head.map(cell => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
    <tbody>{visual.rows.map(row => <tr key={row[0]}>{row.map((cell, index) => index === 0 ? <th key={index} scope="row">{cell}</th> : <td key={index}>{cell}</td>)}</tr>)}</tbody></table></div>;
  if (task.family === "situationen") return <blockquote className="thinking-situation">{visual.items[0]}</blockquote>;
  return <div className="thinking-statements">
    <ul>{visual.items.map(item => <li key={item}>{item}</li>)}</ul>
    {visual.conclusion && <p className="thinking-conclusion"><span>Schluss</span>{visual.conclusion}</p>}
  </div>;
}

function PictureSolution({ task }: { task: ThinkingTask }) {
  const part = task.composition;
  if (!part) return null;
  return <figure className="picture-solution">
    <figcaption>{part.operation}</figcaption>
    <div><FigureSvg figure={part.first} size={62} /><span>und</span><FigureSvg figure={part.second} size={62} />
      <ArrowRight size={17} aria-label="ergibt" /><FigureSvg figure={part.result} size={62} /></div>
  </figure>;
}

function OptionContent({ option, index }: { option: ChoiceOption; index: number }) {
  return <>{option.figure ? <FigureSvg figure={option.figure} size={64} /> : null}<span className="thinking-option-key" aria-hidden="true">{LETTERS[index]}</span>{option.text && <span className="thinking-option-text">{option.text}</span>}</>;
}

function ToolChips({ ids }: { ids: string[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const tool = open ? toolById.get(open) : null;
  return <div className="thinking-tools-inline">
    <div className="thinking-chip-row">{ids.map(id => <button key={id} type="button" className={"thinking-chip" + (open === id ? " is-open" : "")} aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}><Sparkles size={13} aria-hidden="true" />{toolById.get(id)?.title}</button>)}</div>
    {tool && <div className="thinking-tool-card"><p>{tool.summary}</p><p className="thinking-tool-example">Beispiel: {tool.example}</p></div>}
  </div>;
}

/** `head` replaces the own header where the tasks are one station of a longer round. */
export function TaskView({ workspace, head, onAnswer, onPause, onFinished }: {
  workspace: Workspace; head?: (done: number, position: number, total: number, tools: ReactNode) => ReactNode; onAnswer: (input: ThinkingAnswer) => void; onPause: () => void; onFinished: (answered: Answered) => void;
}) {
  const liveTask = useMemo(() => currentTask(workspace), [workspace]);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const storedRound = workspace.thinking?.round ?? null;
  const round = feedback?.round ?? storedRound;
  const [response, setResponse] = useState("");
  const [hint, setHint] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const shownAt = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const taskRef = useRef<HTMLElement>(null);
  const task = feedback?.task ?? liveTask;
  // The next task is ready while the feedback is still open; its clock starts when it is shown.
  const shownTaskId = feedback ? null : liveTask?.id;

  useEffect(() => {
    if (!shownTaskId) return;
    shownAt.current = clock();
    if (taskRef.current && taskRef.current.getBoundingClientRect().top < 0) taskRef.current.scrollIntoView({ block: "start" });
    queueMicrotask(() => { setElapsed(0); inputRef.current?.focus({ preventScroll: true }); });
  }, [shownTaskId]);

  function submit(value: string, timedOut = false) {
    if (!liveTask || feedback || !round) return;
    if (!timedOut && !value.trim()) return;
    const input = { roundId: round.id, taskId: liveTask.id, response: value, hint, seconds: (clock() - shownAt.current) / 1000, timedOut };
    let outcome: ThinkingOutcome;
    try { outcome = answerThinkingTask(workspace, input).outcome; }
    catch (error) { toast.error(error instanceof Error ? error.message : "Antwort konnte nicht geprüft werden."); return; }
    setFeedback({ task: liveTask, outcome, response: value, hint, timedOut, round });
    onAnswer(input);
    queueMicrotask(() => nextRef.current?.focus({ preventScroll: true }));
  }

  function next() {
    if (!feedback) return;
    const answered = { taskId: feedback.task.id, outcome: feedback.outcome };
    setFeedback(null); setResponse(""); setHint(false);
    onFinished(answered);
  }

  const submitRef = useRef(submit);
  const nextHandler = useRef(next);
  useEffect(() => { submitRef.current = submit; nextHandler.current = next; });

  const timed = !!round?.timed && !feedback && !!liveTask;
  const limit = task?.seconds ?? 0;
  useEffect(() => {
    if (!timed) return;
    const timer = setInterval(() => {
      const seconds = (clock() - shownAt.current) / 1000;
      setElapsed(seconds);
      if (seconds >= limit) submitRef.current("", true);
    }, 250);
    return () => clearInterval(timer);
  }, [timed, limit, shownTaskId]);

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement && event.key !== "Enter") return;
      if (event.key === "Enter" && feedback) { event.preventDefault(); nextHandler.current(); return; }
      if (!task || task.answer.kind !== "choice" || feedback) return;
      const index = Number(event.key) - 1;
      if (index >= 0 && index < task.answer.options.length) setResponse(task.answer.options[index].id);
      else if (event.key.length === 1 && LETTERS.toLowerCase().indexOf(event.key.toLowerCase()) >= 0 && LETTERS.toLowerCase().indexOf(event.key.toLowerCase()) < task.answer.options.length) setResponse(task.answer.options[LETTERS.toLowerCase().indexOf(event.key.toLowerCase())].id);
      else if (event.key === "Enter" && response) submitRef.current(response);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [task, feedback, response]);

  useEffect(() => { if (!storedRound && !feedback) onPause(); }, [storedRound, feedback, onPause]);
  if (!task || !round) return null;
  const info = FAMILY_INFO[task.family];
  const answered = feedback ? feedback.round.answered + 1 : round.answered;
  const outcome = feedback?.outcome;
  const remaining = Math.max(0, Math.ceil(limit - elapsed));
  const choice = task.answer.kind === "choice" ? task.answer : null;
  const figures = !!choice?.options[0]?.figure;
  const position = feedback ? answered : answered + 1;
  const timer = round.timed && !feedback && <span className={"thinking-timer" + (remaining <= 10 ? " is-low" : "")} role="timer" aria-label={`Noch ${remaining} Sekunden`}><Timer size={15} aria-hidden="true" />{remaining} s</span>;
  const family = <span className="thinking-family">{info.title} · Stufe {task.level}</span>;
  const nextButton = outcome && <Button ref={nextRef} className="thinking-next" onClick={next}>{outcome.finished && !head ? "Zur Auswertung" : "Weiter"}<ArrowRight size={16} /></Button>;
  return <section ref={taskRef} className="thinking-task" aria-label="Denkaufgabe">
    {head ? <>{head(answered, position, round.total, timer)}{family}</> : <header className="thinking-task-head">
      <div className="thinking-task-meta">{family}
        <ol className="thinking-dots" aria-label={`Aufgabe ${position} von ${round.total}`}>{Array.from({ length: round.total }, (_, index) =>
          <li key={index} className={index < answered ? "is-done" : index === answered && !feedback ? "is-current" : ""} />)}</ol></div>
      <div className="thinking-task-tools">{timer}<Button variant="ghost" size="sm" onClick={onPause}>Pause</Button></div>
    </header>}
    <h2 className="thinking-prompt">{task.prompt}</h2>
    <Visual task={task} reveal={!!feedback} hint={hint} />
    {choice ? <div className={"thinking-options" + (figures ? " is-figures" : choice.options.length === 2 ? " is-binary" : "")} role="radiogroup" aria-label="Antwortmöglichkeiten">
      {choice.options.map((option, index) => {
        const state = feedback ? (option.id === choice.correct ? " is-correct" : option.id === feedback.response ? " is-wrong" : " is-muted") : response === option.id ? " is-selected" : "";
        return <button key={option.id} type="button" role="radio" aria-checked={response === option.id} className={"thinking-option" + state} disabled={!!feedback}
          onClick={() => setResponse(option.id)} onDoubleClick={() => submit(option.id)}><OptionContent option={option} index={index} /></button>;
      })}
    </div> : <form className="thinking-number" onSubmit={event => { event.preventDefault(); submit(response); }}>
      <Input ref={inputRef} inputMode="decimal" autoComplete="off" aria-label="Deine Antwort" placeholder="Deine Antwort" value={feedback ? feedback.response : response} disabled={!!feedback} onChange={event => setResponse(event.target.value)} />
      {task.answer.kind === "number" && task.answer.unit && <span className="thinking-unit">{task.answer.unit}</span>}
    </form>}
    {!feedback && <div className="thinking-actions">
      <Button onClick={() => submit(response)} disabled={!response.trim()}><Check size={16} />Prüfen</Button>
      {!hint ? <Button variant="ghost" onClick={() => setHint(true)}><Lightbulb size={16} />Hinweis</Button> : <p className="thinking-hint" role="status"><Lightbulb size={15} aria-hidden="true" />{task.hint}</p>}
    </div>}
    {feedback && outcome && <div className={"thinking-feedback" + (outcome.correct ? " is-correct" : " is-wrong")} role="status">
      <div className="thinking-feedback-head">
        <span className="thinking-feedback-mark">{outcome.correct ? <Check size={20} aria-hidden="true" /> : <X size={20} aria-hidden="true" />}</span>
        <div><strong>{outcome.correct ? (feedback.hint ? "Richtig, mit Hinweis" : "Richtig!") : feedback.timedOut ? "Die Zeit ist um." : "Nicht ganz."}</strong>
          {!outcome.correct && <span> {choice && (choice.options[0]?.figure || answerText(task).length > 40) ? "Richtig ist die grün markierte Antwort." : `Richtig ist: ${answerText(task)}`}</span>}</div>
        {outcome.levelAfter !== outcome.levelBefore && <span className={"thinking-level-change" + (outcome.levelAfter > outcome.levelBefore ? " is-up" : " is-down")}>
          {outcome.levelAfter > outcome.levelBefore ? <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" />}Stufe {outcome.levelAfter}</span>}
      </div>
      <ol className="thinking-steps">{task.steps.map(step => <li key={step}>{step}</li>)}</ol>
      <PictureSolution task={task} />
      <ToolChips ids={task.tools} />
      {outcome.newTools.length > 0 && <p className="thinking-new-tools"><Sparkles size={14} aria-hidden="true" />Neu entdeckt: {outcome.newTools.map(id => toolById.get(id)?.title).join(", ")}</p>}
      {!head && nextButton}
    </div>}
    {head && nextButton && <div className="sb-round-foot">{nextButton}</div>}
  </section>;
}

function RoundSummary({ workspace, summary, now, onAgain, onBack }: { workspace: Workspace; summary: Summary; now: number; onAgain: () => void; onBack: () => void }) {
  const streak = learningStreak(workspace, now);
  const { achieved, next } = milestones(workspace, now);
  const fresh = achieved.filter(item => !summary.before.has(item.id));
  const correct = summary.outcomes.filter(item => item.correct).length;
  const changes = new Map<string, { before: number; after: number }>();
  for (const item of summary.outcomes) { const entry = changes.get(item.family); changes.set(item.family, { before: entry?.before ?? item.levelBefore, after: item.levelAfter }); }
  const tools = [...new Set(summary.outcomes.flatMap(item => item.newTools))];
  const ratio = summary.outcomes.length ? correct / summary.outcomes.length : 0;
  const praise = ratio === 1 ? "Alles richtig. Die nächste Runde wird anspruchsvoller." : ratio >= 0.6 ? "Gut gemacht. Genau in diesem Bereich lernst du am meisten." : "Das war fordernd. Lies dir die Erklärungen in Ruhe durch, das zahlt sich aus.";
  return <section className="thinking-summary" aria-label="Auswertung der Denkrunde">
    <div className="thinking-summary-hero"><span className="thinking-summary-mark"><Trophy size={26} aria-hidden="true" /></span>
      <div><h2>{correct} von {summary.outcomes.length} richtig</h2><p>{praise}</p></div></div>
    <div className="thinking-summary-grid">
      <div className="thinking-summary-box"><h3>Serie</h3><p className="thinking-big">{streak.current} {streak.current === 1 ? "Tag" : "Tage"}</p><p>Heute gesichert{streak.best > streak.current ? ` · Rekord ${streak.best}` : streak.current > 1 ? " · neuer Rekord" : ""}</p></div>
      <div className="thinking-summary-box"><h3>Stufen</h3><ul className="thinking-changes">{[...changes.entries()].map(([family, change]) =>
        <li key={family}><span>{FAMILY_INFO[family as keyof typeof FAMILY_INFO].title}</span><span className={change.after > change.before ? "is-up" : change.after < change.before ? "is-down" : ""}>{change.before === change.after ? `Stufe ${change.after}` : `${change.before} → ${change.after}`}</span></li>)}</ul></div>
    </div>
    {(fresh.length > 0 || tools.length > 0) && <div className="thinking-summary-new">
      {fresh.map(item => <span key={item.id} className="thinking-badge is-new"><Trophy size={14} aria-hidden="true" />{item.title}</span>)}
      {tools.map(id => <span key={id} className="thinking-badge"><Sparkles size={14} aria-hidden="true" />{toolById.get(id)?.title}</span>)}
    </div>}
    {next[0] && <NextMilestone item={next[0]} />}
    <div className="thinking-summary-actions"><Button onClick={onAgain}><RotateCcw size={16} />Noch eine Runde</Button><Button variant="outline" onClick={onBack}>Fertig</Button></div>
  </section>;
}

export function NextMilestone({ item, prefix = true }: { item: Milestone; prefix?: boolean }) {
  return <div className="thinking-next-milestone"><span>{prefix && "Nächstes Ziel: "}<strong>{item.title}</strong></span>
    <Progress value={Math.round(item.current / item.target * 100)} aria-label={`${item.title}: ${item.current} von ${item.target}`} /><span className="thinking-next-count">{item.current}/{item.target}</span></div>;
}

function BranchCard({ workspace, branch }: { workspace: Workspace; branch: ThinkingBranch }) {
  const info = BRANCHES.find(item => item.id === branch)!;
  const { level, families } = branchLevel(workspace.thinking, branch);
  return <details className="thinking-branch">
    <summary><span className="thinking-branch-title"><strong>{info.title}</strong><small>{info.description}</small></span>
      <span className="thinking-branch-level">Stufe {level.toLocaleString("de-DE")}</span><ChevronDown size={16} aria-hidden="true" />
      <Progress value={level * 10} aria-label={`${info.title}: Stufe ${level} von 10`} /></summary>
    <ul>{families.map(family => <li key={family.family}><span>{family.title}</span><span>Stufe {family.level}{family.attempts ? ` · ${family.solved}/${family.attempts} gelöst` : " · noch nicht geübt"}</span></li>)}</ul>
  </details>;
}

function ToolLibrary({ workspace }: { workspace: Workspace }) {
  const found = new Set(workspace.thinking?.tools ?? []);
  return <section className="thinking-library" aria-labelledby="thinking-library-title">
    <h2 id="thinking-library-title">Denkwerkzeuge <small>{found.size} von {THINKING_TOOLS.length} entdeckt</small></h2>
    <p className="thinking-muted">Jede Aufgabe trainiert eine oder mehrere Strategien. Wenn du sie kennst, erkennst du Muster schneller, auch in echten Tests.</p>
    {BRANCHES.map(branch => {
      const tools = THINKING_TOOLS.filter(tool => tool.branch === branch.id);
      return <details key={branch.id} className="thinking-library-group"><summary>{branch.title}<span>{tools.filter(tool => found.has(tool.id)).length}/{tools.length}</span><ChevronDown size={16} aria-hidden="true" /></summary>
        <ul>{tools.map(tool => <li key={tool.id} className={found.has(tool.id) ? "is-found" : ""}><strong>{tool.title}</strong><p>{tool.summary}</p><p className="thinking-tool-example">Beispiel: {tool.example}</p></li>)}</ul></details>;
    })}
  </section>;
}

/** Plays thinking rounds: starts and answers show at once and are saved in the background, one after another. */
export function useThinkingPlay(confirmed: Workspace, save: SaveWorkspace) {
  const [playing, setPlaying] = useState(false);
  const [outcomes, setOutcomes] = useState<Answered[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [pending, setPending] = useState<PendingThinkingStep[]>([]);
  // A failed save brings the unsaved task back with a fresh task view.
  const [attempt, setAttempt] = useState(0);
  const workspace = useMemo(() => withPendingThinking(confirmed, pending), [confirmed, pending]);
  const before = useRef<Set<string>>(new Set());
  const reached = () => new Set(milestones(workspace, clock()).achieved.map(item => item.id));

  function store(step: PendingThinkingStep, update: (current: Workspace) => Workspace, failed: () => void) {
    setPending(list => [...list, step]);
    void save(update, "", { queue: true }).then(ok => {
      setPending(list => list.filter(item => item !== step));
      if (!ok) failed();
    });
  }
  function resume() {
    if (!outcomes.length) before.current = reached();
    setPlaying(true);
  }
  /** Goes on with the open round of today, otherwise starts a new one. With `only` an open round of another kind makes room. */
  function start(focus: ThinkingFocus = "mix", timed = false, only = false, pattern?: Pattern, drill?: Drill) {
    const open = thinkingToday(workspace, clock()).openRound;
    if (open && !(only && open.focus !== focus)) { resume(); return; }
    const step: PendingThinkingStep = { kind: "start", id: crypto.randomUUID(), focus, timed, pattern, drill, at: new Date(), replace: !!open };
    before.current = reached();
    setOutcomes([]); setSummary(null); setPlaying(true);
    store(step, current => startThinkingRound(current, step.id, step.focus, step.timed, step.at, step.replace, step.pattern, step.drill), () => {
      setPlaying(false);
      toast.error("Die Runde konnte nicht gestartet werden. Bitte versuche es noch einmal.", { id: "thinking-unsaved" });
    });
  }
  function answer(input: ThinkingAnswer) {
    const step: PendingThinkingStep = { kind: "answer", input, at: new Date() };
    store(step, current => answerThinkingTask(current, input, step.at).workspace, () => {
      setOutcomes(list => list.filter(item => item.taskId !== input.taskId));
      setSummary(null); setPlaying(true); setAttempt(value => value + 1);
      toast.error("Deine Antwort wurde nicht gespeichert. Bitte löse die Aufgabe noch einmal.", { id: "thinking-unsaved" });
    });
  }
  const pause = useCallback(() => setPlaying(false), []);
  function finished(answered: Answered) {
    const list = [...outcomes, answered];
    setOutcomes(list);
    if (answered.outcome.finished) { setSummary({ outcomes: list.map(item => item.outcome), before: before.current }); setPlaying(false); }
  }
  return { workspace, active: playing && !summary, summary, attempt, start, resume, answer, pause, finished };
}

type PatternChoiceId = Pattern | "bilder";
function PatternExample({ pattern }: { pattern?: PatternChoiceId }) {
  const [index, setIndex] = useState(0);
  const [reveal, setReveal] = useState(false);
  const family = pattern ?? PATTERNS[index % PATTERNS.length];
  const turn = pattern ? index : Math.floor(index / PATTERNS.length);
  const seed = "example-" + family + "-" + turn;
  const task = useMemo(() => family === "bilder"
    ? picturePattern(seed, 3, PICTURE_RULES[turn % PICTURE_RULES.length])
    : family === "buchstaben"
    ? indexSeriesTask(seed, 2 + turn % 5, (["number", "gap", "mirror", "letter"] as const)[turn % 4])
    : generateTask(family, 2 + turn % 6, seed), [family, seed, turn]);
  const choice = task.answer.kind === "choice" ? task.answer : null;
  return <div className="pattern-example">
    <strong>{task.prompt}</strong>
    <Visual task={task} reveal={reveal} />
    {family === "ausreisser" && choice && <div className="example-figures">
      {choice.options.map((option, i) => <span key={option.id} className={reveal && choice.correct === option.id ? "is-answer" : ""}><OptionContent option={option} index={i} /></span>)}
    </div>}
    {reveal && <PictureSolution task={task} />}
    {reveal && <ol className="thinking-steps">{task.steps.map(step => <li key={step}>{step}</li>)}</ol>}
    <div><button type="button" className="sb-text-button" aria-expanded={reveal} onClick={() => setReveal(!reveal)}>{reveal ? "Lösung ausblenden" : "Lösung zeigen"}</button>
      <button type="button" className="sb-text-button" onClick={() => { setIndex(index + 1); setReveal(false); }}>Nächstes Beispiel</button></div>
  </div>;
}

function PatternChoice({ value, change }: { value?: PatternChoiceId; change: (value?: PatternChoiceId) => void }) {
  const [example, setExample] = useState(false);
  return <div className="pattern-choice">
    <label>Muster auswählen
      <select value={value ?? ""} onChange={event => change(event.target.value === "bilder" ? "bilder" : PATTERNS.find(id => id === event.target.value))}>
        <option value="">Alle Muster im Wechsel</option>
        <option value="bilder">Bilder kombinieren · 6 Regeln</option>
        {PATTERNS.map(id => <option key={id} value={id}>{id === "buchstaben" ? "Buchstaben & Stellen" : FAMILY_INFO[id].title}</option>)}
      </select>
    </label>
    <button type="button" className="sb-text-button" aria-expanded={example} onClick={() => setExample(!example)}>{example ? "Beispiel schließen" : "Beispiel ohne Wertung"}</button>
    {value === "bilder" && <p className="drill-intro">Zwei Bilder ergeben ein drittes. Beginne mit Überlagern und Schnittmengen. Am Ende kommen Drehen und Spiegeln dazu.</p>}
    {example && <PatternExample key={value ?? "all"} pattern={value} />}
  </div>;
}

type Arithmetic = Exclude<Drill, "bilder">;
const drillTitle = (drill: Drill) => drill === "bilder" ? "Bilder kombinieren" : drill === "schnellrechnen" ? "Schnellrechnen" : METHOD_NAMES[drill];

function MethodChoice({ value, change }: { value?: Arithmetic; change: (method?: Arithmetic) => void }) {
  const [index, setIndex] = useState(0);
  const method = value && value !== "schnellrechnen" ? value : METHODS[index % METHODS.length];
  const example = methodTask("preview-" + index, 2, method, index, "preview-" + Math.floor(index / 6));
  return <div className="pattern-choice">
    <label>Rechenstrategie
      <select value={value ?? ""} onChange={event => {
        setIndex(0);
        change(event.target.value === "schnellrechnen" ? "schnellrechnen" : METHODS.find(id => id === event.target.value));
      }}>
        <option value="">Alle Matheaufgaben</option>
        <option value="schnellrechnen">Alle 6 Rechenstrategien</option>
        {METHODS.map(id => <option key={id} value={id}>{METHOD_NAMES[id]}</option>)}
      </select>
    </label>
    {value && <div className="method-example">
      <small>{METHOD_NAMES[method]}</small><strong>{example.prompt} = {answerText(example)}</strong>
      <p>{example.hint}</p>
      <ol className="thinking-steps">{example.steps.map(step => <li key={step}>{step}</li>)}</ol>
      <button type="button" className="sb-text-button" onClick={() => setIndex(index + 1)}>Nächstes Beispiel</button>
    </div>}
  </div>;
}

export function ThinkingTraining({ workspace: confirmed, save, saving, now, begin, initialPattern, initialDrill, onBegun, onBack, onStudyChange }: {
  workspace: Workspace; save: SaveWorkspace; saving: boolean; now: number;
  /** The kind of round to start with, chosen before the training was opened. */
  begin?: ThinkingFocus; initialPattern?: Pattern; initialDrill?: Drill; onBegun: () => void; onBack: () => void; onStudyChange: (active: boolean) => void;
}) {
  const [focus, setFocus] = useState<ThinkingFocus>(begin ?? confirmed.thinking?.round?.focus ?? "mix");
  const [timed, setTimed] = useState(false);
  const [spelling, setSpelling] = useState<AlphabetMode | null>(null);
  const chosen = initialDrill ?? confirmed.thinking?.round?.drill;
  const [kind, setKind] = useState<PatternChoiceId | undefined>(chosen === "bilder" ? "bilder" : initialPattern ?? confirmed.thinking?.round?.pattern);
  const [method, setMethod] = useState<Arithmetic | undefined>(chosen === "bilder" ? undefined : chosen);
  const pattern = focus === "muster" && kind !== "bilder" ? kind : undefined;
  const drill = focus === "mathe" ? method : focus === "muster" && kind === "bilder" ? "bilder" : undefined;
  const { workspace, active, summary, attempt, start, resume, answer, pause, finished } = useThinkingPlay(confirmed, save);
  const today = thinkingToday(workspace, now);
  const round = today.openRound;
  useEffect(() => { onStudyChange(active || !!summary || !!spelling); }, [active, summary, spelling, onStudyChange]);
  useEffect(() => () => onStudyChange(false), [onStudyChange]);
  useEffect(() => {
    if (!begin) return;
    let current = true;
    queueMicrotask(() => { if (current) { onBegun(); start(begin, false, true, initialPattern, initialDrill); } });
    return () => { current = false; };
  }, [begin, initialPattern, initialDrill, onBegun, start]);
  // Nothing of the overview flashes up on the way into a round.
  if (begin) return null;

  if (spelling) return <div className="thinking-view"><AlphabetRound mode={spelling} workspace={workspace} save={save} onClose={() => setSpelling(null)} /></div>;
  if (summary) return <div className="thinking-view"><RoundSummary workspace={workspace} summary={summary} now={now} onAgain={() => start(focus, timed, false, pattern, drill)} onBack={onBack} /></div>;
  if (active) return <div className="thinking-view"><TaskView key={attempt} workspace={workspace} onAnswer={answer} onPause={pause} onFinished={finished} /></div>;
  const total = focus === "sozial" ? SOCIAL_ROUND_TASKS : ROUND_TASKS;
  return <div className="thinking-view">
    <section className="thinking-start" aria-label="Denkrunde starten">
      <span className="thinking-start-mark"><Brain size={26} aria-hidden="true" /></span>
      <div className="thinking-start-copy">
        <h2>{round ? `Deine Runde wartet (${round.answered} von ${round.total})` : "Trainiere Muster, Logik und Zahlen"}</h2>
        <p>Die Aufgaben passen sich an: Triffst du sicher, wird es schwerer, sonst leichter. Nach jeder Aufgabe erfährst du, nach welcher Regel sie gebaut ist.</p>
        {today.rounds > 0 && <p className="thinking-today-status"><Check size={14} aria-hidden="true" />Heute {today.rounds} {today.rounds === 1 ? "Runde" : "Runden"}, {today.solved} von {today.tasks} richtig</p>}
        {round?.drill && <p>Schwerpunkt · {drillTitle(round.drill)}</p>}
        {round?.pattern && <p>Schwerpunkt · {FAMILY_INFO[round.pattern].title}</p>}
        {round ? <div className="thinking-start-actions">
          <Button onClick={resume}><Play size={16} />Weitermachen</Button>
          <Button variant="ghost" disabled={saving} onClick={() => void save(abandonThinkingRound, "Runde beendet")}>Runde abbrechen</Button>
        </div> : <>
          <div className="thinking-focus" role="radiogroup" aria-label="Schwerpunkt">{FOCUS.map(item =>
            <button key={item.id} type="button" role="radio" aria-checked={focus === item.id} className={focus === item.id ? "is-active" : undefined} onClick={() => setFocus(item.id)}>{item.label}</button>)}</div>
          {focus === "muster" && <PatternChoice value={kind} change={setKind} />}
          {focus === "mathe" && <MethodChoice value={method} change={setMethod} />}
          <label className="thinking-timed"><Switch checked={timed} onCheckedChange={setTimed} />Mit Zeitlimit, wie im echten Test</label>
          <div className="thinking-start-actions"><Button onClick={() => start(focus, timed, false, pattern, drill)}><Play size={16} />Runde starten · {total} Aufgaben</Button></div>
        </>}
      </div>
    </section>
    <section className="thinking-branches" aria-label="Deine Stufen">{BRANCHES.map(branch => <BranchCard key={branch.id} workspace={workspace} branch={branch.id} />)}</section>
    <AlphabetCard workspace={workspace} save={save} onStart={setSpelling} />
    <ToolLibrary workspace={workspace} />
  </div>;
}
