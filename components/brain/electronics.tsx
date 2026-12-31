"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Lightbulb, Plus, Save, Trash2, X, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Empty, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { buildCircuit, MAX_GRID, PART_INFO, PART_KINDS, type Circuit, type PartKind } from "@/lib/brain/circuit";
import { partNames } from "@/lib/brain/circuit-editing";
import { deleteCircuit, finishMission, labOf, labProgress, missionAfter, missionStars, recordDrills, saveCircuit, setSymbols, type MissionRow } from "@/lib/brain/electronics";
import { DRILL_INFO, drillRound, type DrillTask } from "@/lib/brain/electronics-drills";
import { labFor, truthOf, type Goal } from "@/lib/brain/electronics-goals";
import { blinkerParts, blinkerWires, CHAPTERS, missionById, type Mission } from "@/lib/brain/electronics-missions";
import { guideOf, PART_GUIDES, type PartGuide } from "@/lib/brain/electronics-parts";
import { CIRCUIT_DRILLS, type CircuitDrill, type Electronics, type Workspace } from "@/lib/brain/model";
import type { SaveWorkspace } from "@/lib/brain/use-brain";
import { createRng } from "@/lib/brain/thinking-core";
import { Bench, useBench, type BenchState, type Look } from "./circuit-bench";
import { CircuitBoard, CircuitPicture } from "./circuit-board";
import { partCaption, PartPicture } from "./circuit-part";
import { Stars } from "./lesson-steps";
import { PageHead, ViewLink } from "./shell";

const LAB = "labor", DRILLS = "rechnen", PART = "teil-", OWN = "labor-";
const LAB_SIZE = { width: 28, height: 17 };
const BLINKER = { circuit: buildCircuit([...blinkerParts(), ["kondensator", 9, 9, 0, { value: 1e-4 }], ["kondensator", 9, 7, 0, { value: 1e-4 }]], blinkerWires()), size: { width: 15, height: 14 } };
const EMPTY: Circuit = { parts: [], wires: [] };
const clock = () => new Date();
const newId = () => crypto.randomUUID();

const Rich = ({ text }: { text: string }) => <>{text.split("**").map((piece, i) => i % 2 ? <strong key={i}>{piece}</strong> : piece)}</>;
/** Letters after an underscore stand lower, as in U_LED. */
const Formula = ({ text }: { text: string }) => <>{text.split(/_(\w+)/).map((piece, i) => i % 2 ? <sub key={i}>{piece}</sub> : piece)}</>;
type Props = { workspace: Workspace; save: SaveWorkspace; saving: boolean; itemId?: string; onOpen: (itemId?: string, replace?: boolean) => void; onLeave: () => void };

/** The electronics lab: a course of missions, a guide to the parts, a free table and calculations. */
export function ElectronicsLab({ workspace, save, saving, itemId, onOpen, onLeave }: Props) {
  const lab = labOf(workspace), [symbols, setLocalSymbols] = useState(!!lab.symbols), mission = missionById(itemId), guide = itemId?.startsWith(PART) ? guideOf(itemId.slice(PART.length)) : undefined;
  const store = useCallback((change: (state: Workspace) => Workspace, message = "") => save(change, message, { queue: true }), [save]);
  // The choice shows at once and is kept in the background.
  const look: Look = { symbols, onSymbols(next) { if (next === symbols) return; setLocalSymbols(next); void store(state => setSymbols(state, next)); } };
  if (mission) return <MissionView key={mission.id} mission={mission} look={look} next={missionAfter(workspace, mission.id)} onFinish={stars => store(state => finishMission(state, mission.id, stars, clock()))} onOpen={onOpen} onLeave={onLeave} />;
  if (guide) return <GuideView key={guide.kind} guide={guide} look={look} onOpen={onOpen} onLeave={onLeave} />;
  if (itemId === DRILLS) return <DrillView lab={lab} onFinish={answers => store(state => recordDrills(state, answers, clock()))} onLeave={onLeave} />;
  if (itemId === LAB || itemId?.startsWith(OWN)) {
    const own = lab.circuits.find(item => OWN + item.id === itemId);
    if (itemId === LAB || own) return <FreeLab key={itemId} own={own} look={look} saving={saving} store={store} onOpen={onOpen} onLeave={onLeave} />;
  }
  if (itemId) return <Empty><EmptyTitle>Das gibt es im Elektroniklabor nicht mehr</EmptyTitle><Button variant="outline" onClick={() => onOpen(undefined, true)}>Zur Übersicht</Button></Empty>;
  return <Overview workspace={workspace} symbols={symbols} onOpen={onOpen} onLeave={onLeave} />;
}

const toItem = (itemId: string) => ({ view: "electronics", itemId }) as const;

function Overview({ workspace, symbols, onOpen, onLeave }: { workspace: Workspace; symbols: boolean; onOpen: Props["onOpen"]; onLeave: () => void }) {
  const progress = useMemo(() => labProgress(workspace), [workspace]), lab = labOf(workspace), [hero, setHero] = useState(BLINKER.circuit);
  const { next, done, total } = progress, sure = lab.drills.filter(item => item.strength >= 2).length;
  return <div className="lab">
    <PageHead title="Elektronik" back={{ label: "Zurück", onClick: onLeave }} account={false} />
    <section className="lab-hero" aria-label="Kurs">
      <div>
        <h2>{done === 0 ? "Bau deine erste Schaltung" : next ? next.title : "Alle Missionen geschafft"}</h2>
        <p>{done === 0 ? "Vom ersten Stromkreis bis zum selbst gebauten Netzteil. Alles, was du hier zusammensteckst, läuft wirklich: Du siehst den Strom fließen, kannst messen und darfst Bauteile durchbrennen lassen."
          : next ? <Rich text={next.task} /> : "Im freien Labor geht es weiter. Verändere den Blinker, baue das Nachtlicht um oder erfinde etwas Eigenes."}</p>
        <div className="lab-hero-actions">{next ? <Button className="sb-big" onClick={() => onOpen(next.id)}><Zap aria-hidden="true" />{done ? "Nächste Mission" : "Loslegen"}</Button> : <Button className="sb-big" onClick={() => onOpen(LAB)}>Ins Labor</Button>}
          <span>{done} von {total} Missionen</span></div>
        <span className="sb-share is-thick" aria-hidden="true"><i style={{ width: `${done / total * 100}%` }} /></span>
      </div>
      <figure><CircuitBoard circuit={hero} size={BLINKER.size} symbols={symbols} onOperate={setHero} label="Laufender Blinker aus zwei Transistoren" /><figcaption>Dieser Blinker läuft gerade. Am Ende von Kapitel 5 baust du ihn selbst.</figcaption></figure>
    </section>
    {progress.chapters.map((chapter, index) => <section key={chapter.id} aria-labelledby={"kapitel-" + chapter.id}>
      <div className="sb-section-head"><h2 id={"kapitel-" + chapter.id}>{index + 1}. {chapter.title}</h2><p>{chapter.goal}</p></div>
      <ol className="lab-missions">{chapter.missions.map(item => <li key={item.id}><MissionLink item={item} current={item.id === next?.id} /></li>)}</ol>
    </section>)}
    <section aria-labelledby="lab-frei">
      <div className="sb-section-head"><h2 id="lab-frei">Freies Labor</h2><p>Alle Bauteile, keine Vorgaben</p></div>
      <ul className="lab-own"><li><ViewLink to={toItem(LAB)} className="lab-new"><Plus aria-hidden="true" /><strong>Neue Schaltung</strong></ViewLink></li>
        {lab.circuits.map(item => <li key={item.id}><ViewLink to={toItem(OWN + item.id)}><CircuitPicture circuit={item.circuit} size={LAB_SIZE} /><strong>{item.title}</strong></ViewLink></li>)}</ul>
    </section>
    <section aria-labelledby="lab-rechnen">
      <div className="sb-section-head"><h2 id="lab-rechnen">Rechnen</h2><p>{sure ? `${sure} von ${CIRCUIT_DRILLS.length} Rechenarten sitzen` : "Ohmsches Gesetz, Farbringe, Vorwiderstand und mehr"}</p></div>
      <div className="lab-drills"><ul>{CIRCUIT_DRILLS.map(id => { const strength = lab.drills.find(item => item.id === id)?.strength ?? 0; return <li key={id} data-strength={strength}><span>{DRILL_INFO[id].title}</span><code><Formula text={DRILL_INFO[id].formula} /></code></li>; })}</ul>
        <Button onClick={() => onOpen(DRILLS)}>5 Aufgaben rechnen</Button></div>
    </section>
    <section aria-labelledby="lab-teile">
      <div className="sb-section-head"><h2 id="lab-teile">Bauteile</h2><p>Jedes mit laufender Schaltung zum Ausprobieren</p></div>
      <ul className="lab-parts">{PART_GUIDES.map(({ kind }) => <li key={kind}><ViewLink to={toItem(PART + kind)}><PartPicture kind={kind} symbols={symbols} /><span>{partCaption(kind)}</span></ViewLink></li>)}</ul>
    </section>
  </div>;
}
function MissionLink({ item, current }: { item: MissionRow; current: boolean }) {
  return <ViewLink to={toItem(item.id)} className={current ? "is-current" : undefined} aria-label={`Mission ${item.title}${item.stars ? `, ${item.stars} von 3 Sternen` : ""}`}>
    <CircuitPicture circuit={item.start} size={item.size} />
    <span><strong>{item.title}</strong>{item.stars > 0 ? <Stars count={item.stars} /> : current && <em className="sb-here">Hier weiter</em>}</span>
  </ViewLink>;
}

/** Which goals are met. Those about the running circuit are asked again and again, the others when the circuit has changed. */
function useGoals(goals: Goal[], bench: BenchState): boolean[] {
  const [met, setMet] = useState<boolean[]>(() => goals.map(() => false)), { circuit, engine } = bench, checked = useRef<{ circuit: Circuit; results: boolean[] } | null>(null);
  useEffect(() => {
    const look = () => {
      const simulation = engine.current;
      if (!simulation || simulation.circuit !== circuit) return;
      const lab = labFor(circuit, simulation), fresh = checked.current?.circuit !== circuit;
      if (fresh) checked.current = { circuit, results: goals.map(goal => !goal.live && goal.test(lab)) };
      setMet(old => { const next = goals.map((goal, i) => goal.once && old[i] || (goal.live ? goal.test(lab) : checked.current!.results[i])); return next.some((value, i) => value !== old[i]) ? next : old; });
    };
    const timer = setInterval(look, 250);
    return () => clearInterval(timer);
  }, [goals, circuit, engine]);
  return met;
}

function TruthTable({ mission, circuit }: { mission: Mission; circuit: Circuit }) {
  const truth = mission.truth!, rows = useMemo(() => truthOf(circuit, truth), [circuit, truth]), names = partNames(circuit);
  // Where two patterns are right, the one that already fits better is shown.
  const want = [...truth.want].sort((a, b) => b.filter((value, i) => value === rows[i]).length - a.filter((value, i) => value === rows[i]).length)[0], light = (on: boolean) => <i className={on ? "is-lit" : undefined}>{on ? "an" : "aus"}</i>;
  const changeOver = circuit.parts.find(part => part.id === truth.switches[0])?.kind === "umschalter", position = (on: boolean) => changeOver ? on ? "2" : "1" : on ? "zu" : "offen";
  const now = truth.switches.reduce((row, id) => row * 2 + Number(!!circuit.parts.find(part => part.id === id)?.on), 0);
  return <table className="lab-truth"><thead><tr>{truth.switches.map(id => <th key={id} scope="col">{names.get(id) ?? "fehlt"}</th>)}<th scope="col">Soll</th><th scope="col">Ist</th></tr></thead>
    <tbody>{rows.map((value, row) => <tr key={row} aria-current={row === now ? "true" : undefined}>{truth.switches.map((id, k) => <td key={id}>{position(!!(row >> (truth.switches.length - 1 - k) & 1))}</td>)}<td>{light(want[row])}</td><td>{light(value)}{value === want[row] ? <Check role="img" aria-label="stimmt" /> : <X role="img" aria-label="stimmt noch nicht" />}</td></tr>)}</tbody></table>;
}

function Choices({ id, prompt, options, answer, why, onAnswer }: { id: string; prompt: string; options: readonly string[]; answer: string; why: string; onAnswer: (right: boolean) => void }) {
  const [choice, setChoice] = useState(""), shown = useMemo(() => createRng(id).shuffle([...options]), [id, options]);
  return <div className="lab-question"><h3>{prompt}</h3>
    <div className="sb-options">{shown.map(option => <button key={option} type="button" disabled={!!choice} aria-pressed={choice === option} className={"sb-option" + (choice && option === answer ? " is-right" : choice === option ? " is-wrong" : "")}
      onClick={() => { setChoice(option); onAnswer(option === answer); }}><i>{choice && (option === answer ? <Check aria-hidden="true" /> : choice === option && <X aria-hidden="true" />)}</i><span>{option}</span></button>)}</div>
    <div role="status">{choice && <p className="lab-why"><strong>{choice === answer ? "Richtig." : "Nicht ganz."}</strong> {why}</p>}</div>
  </div>;
}

function GuideSheet({ kind, onClose }: { kind: PartKind | null; onClose: () => void }) {
  const guide = guideOf(kind ?? undefined);
  return <Sheet open={!!guide} onOpenChange={open => { if (!open) onClose(); }}><SheetContent className="sb-sheet" showCloseButton={false}>
    {guide && <><div className="sb-sheet-head"><SheetTitle>{PART_INFO[guide.kind].title}</SheetTitle><SheetDescription className="sr-only">Was dieses Bauteil macht</SheetDescription><Button variant="secondary" size="icon" aria-label="Schließen" onClick={onClose}><X aria-hidden="true" /></Button></div>
      <div className="sb-sheet-body"><div className="lab-pair"><PartPicture kind={guide.kind} symbols={false} /><PartPicture kind={guide.kind} symbols /></div><GuideText guide={guide} /></div></>}
  </SheetContent></Sheet>;
}
const GuideText = ({ guide }: { guide: PartGuide }) => <div className="lab-text"><p className="lab-lead">{guide.line}</p>{guide.formula && <p className="lab-formula"><Formula text={guide.formula} /></p>}<h3>So funktioniert es</h3><p>{guide.how}</p><h3>Darauf achten</h3><p>{guide.care}</p><h3>Hier steckt es drin</h3><p>{guide.use}</p></div>;

function MissionView({ mission, look, next, onFinish, onOpen, onLeave }: { mission: Mission; look: Look; next: Mission | null; onFinish: (stars: number) => Promise<unknown>; onOpen: Props["onOpen"]; onLeave: () => void }) {
  const bench = useBench(mission.start), met = useGoals(mission.goals, bench), [hints, setHints] = useState(0), [solved, setSolved] = useState(false), [phase, setPhase] = useState<"build" | "ask">("build");
  const [stars, setStars] = useState(0), [guide, setGuide] = useState<PartKind | null>(null), [failed, setFailed] = useState(false), story = useRef<HTMLDivElement>(null);
  const reached = met.every(Boolean), [won, setWon] = useState(false), chapter = CHAPTERS.findIndex(item => item.id === mission.chapter);
  // Once reached, a mission stays won, also while the learner keeps playing with the circuit.
  if (reached && !won) setWon(true);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [phase]);
  async function finish(earned: number) { setStars(earned); setFailed(false); if (await onFinish(earned) === false) setFailed(true); }
  function goOn() { setPhase("ask"); story.current?.focus({ preventScroll: true }); }
  return <section className={"lab-play" + (phase === "ask" ? " is-asking" : "")} aria-label={`Mission ${mission.title}`}>
    <div className="sb-round-head"><Button variant="ghost" size="icon" aria-label="Mission verlassen" title="Mission verlassen" onClick={onLeave}><X aria-hidden="true" /></Button><p className="lab-place">{chapter + 1}. {CHAPTERS[chapter].title}</p></div>
    <Bench bench={bench} size={mission.size} look={look} label={`Schaltung: ${mission.title}`} box={mission.box} values={mission.values} trace={mission.scope} onGuide={setGuide} onReset={() => { bench.edit(mission.start); bench.select(null); }}>
      <div ref={story} tabIndex={-1} className="lab-story">
        <h1>{mission.title}</h1>
        {phase === "build" ? <>
          <p><Rich text={mission.story} /></p>
          <p className="lab-task">{mission.task}</p>
          <ul className="lab-goals" aria-label="Ziele">{mission.goals.map((goal, i) => <li key={goal.text} className={met[i] || won ? "is-met" : undefined}><i>{(met[i] || won) && <Check role="img" aria-label="erreicht" />}</i>{goal.text}</li>)}</ul>
          {mission.truth && <TruthTable mission={mission} circuit={bench.circuit} />}
          {hints > 0 && <ol className="lab-hints" aria-label="Hinweise">{mission.hints.slice(0, hints).map(hint => <li key={hint}>{hint}</li>)}</ol>}
          {!won && <button type="button" className="sb-text-button lab-help" onClick={() => { if (hints < mission.hints.length) setHints(hints + 1); else { bench.edit(mission.solution); setSolved(true); } }} hidden={solved}><Lightbulb aria-hidden="true" />{hints < mission.hints.length ? hints ? "Noch ein Hinweis" : "Hinweis" : "Lösung aufbauen"}</button>}
          <div className="lab-won" role="status">{won && <><strong>Geschafft!</strong><Button className="sb-big" onClick={goOn}>Was ist passiert?<ArrowRight aria-hidden="true" /></Button></>}</div>
        </> : <>
          <p><Rich text={mission.insight} /></p>
          {mission.formula && <p className="lab-formula"><Formula text={mission.formula} /></p>}
          <Choices id={mission.id} prompt={mission.question.prompt} options={mission.question.options} answer={mission.question.options[0]} why={mission.question.why} onAnswer={right => void finish(missionStars({ hints, solved, right }))} />
          {stars > 0 && <div className="lab-done"><Stars count={stars} className="is-big" />
            {failed && <p role="alert">Das Speichern hat nicht geklappt. <button type="button" className="sb-text-button" onClick={() => void finish(stars)}>Noch einmal</button></p>}
            <div>{next ? <Button className="sb-big" onClick={() => onOpen(next.id, true)}>Weiter: {next.title}</Button> : <Button className="sb-big" onClick={() => onOpen(LAB, true)}>Ins freie Labor</Button>}<Button variant="outline" className="sb-big" onClick={onLeave}>Fertig</Button></div></div>}
        </>}
      </div>
    </Bench>
    <GuideSheet kind={guide} onClose={() => setGuide(null)} />
  </section>;
}

function GuideView({ guide, look, onOpen, onLeave }: { guide: PartGuide; look: Look; onOpen: Props["onOpen"]; onLeave: () => void }) {
  const { circuit, size, focus, tip } = guide.demo, bench = useBench(circuit), at = PART_GUIDES.indexOf(guide), other = (step: number) => PART_GUIDES[(at + step + PART_GUIDES.length) % PART_GUIDES.length];
  const turn = (step: number, icon: ReactNode) => <Button variant="secondary" size="icon" aria-label={`${step < 0 ? "Voriges" : "Nächstes"} Bauteil: ${PART_INFO[other(step).kind].title}`} title={PART_INFO[other(step).kind].title} onClick={() => onOpen(PART + other(step).kind, true)}>{icon}</Button>;
  return <div className="lab">
    <PageHead title={PART_INFO[guide.kind].title} back={{ label: "Zurück", onClick: onLeave }} account={false}>{turn(-1, <ChevronLeft aria-hidden="true" />)}{turn(1, <ChevronRight aria-hidden="true" />)}</PageHead>
    <Bench bench={bench} size={size} look={look} label={`Schaltung mit ${PART_INFO[guide.kind].title}`} trace={focus} onReset={() => { bench.edit(circuit); bench.select(null); }}>
      <div className="lab-story"><div className="lab-pair"><figure><PartPicture kind={guide.kind} symbols={false} /><figcaption>Bauteil</figcaption></figure><figure><PartPicture kind={guide.kind} symbols /><figcaption>Schaltzeichen</figcaption></figure></div>
        <p className="lab-task">{tip}</p><GuideText guide={guide} /></div>
    </Bench>
  </div>;
}

/** The free table is wide on a screen and upright on a phone; a circuit that needs more room gets it. */
function labSize({ parts, wires }: Circuit) {
  const xs = [...parts.map(part => part.x + 2), ...wires.flatMap(wire => [wire.a[0], wire.b[0]])], ys = [...parts.map(part => part.y + 2), ...wires.flatMap(wire => [wire.a[1], wire.b[1]])], small = window.innerWidth < 700;
  return { width: Math.min(MAX_GRID, Math.max(small ? 15 : LAB_SIZE.width, ...xs)), height: Math.min(MAX_GRID, Math.max(small ? 16 : LAB_SIZE.height, ...ys)) };
}
function FreeLab({ own, look, saving, store, onOpen, onLeave }: { own?: Electronics["circuits"][number]; look: Look; saving: boolean; store: (change: (state: Workspace) => Workspace, message?: string) => Promise<unknown>; onOpen: Props["onOpen"]; onLeave: () => void }) {
  const bench = useBench(own?.circuit ?? EMPTY), [title, setTitle] = useState(own?.title ?? ""), [guide, setGuide] = useState<PartKind | null>(null), [stored, setStored] = useState(own?.circuit ?? EMPTY), [removing, setRemoving] = useState(false), [size] = useState(() => labSize(own?.circuit ?? EMPTY));
  const changed = bench.circuit !== stored || title !== (own?.title ?? "");
  async function keep() {
    const id = own?.id ?? newId(), { circuit } = bench;
    if (await store(state => saveCircuit(state, id, title, circuit, clock()), "Schaltung gespeichert") === false) return;
    setStored(circuit);
    if (!own) onOpen(OWN + id, true);
  }
  async function remove() { if (own && await store(state => deleteCircuit(state, own.id), "Schaltung gelöscht") !== false) onOpen(undefined, true); }
  useEffect(() => {
    if (!changed || !bench.circuit.parts.length) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed, bench.circuit]);
  return <div className="lab">
    <PageHead title="Freies Labor" back={{ label: "Zurück", onClick: onLeave }} account={false} />
    <Bench bench={bench} size={size} look={look} label="Freie Schaltung" box={PART_KINDS} roomy onGuide={setGuide} onReset={() => { bench.edit(EMPTY); bench.select(null); }}>
      <div className="lab-story"><form className="lab-save" onSubmit={event => { event.preventDefault(); void keep(); }}><Input aria-label="Name der Schaltung" placeholder="Name der Schaltung" maxLength={160} value={title} onChange={event => setTitle(event.target.value)} />
          <Button type="submit" disabled={saving || !changed || !bench.circuit.parts.length}><Save aria-hidden="true" />Speichern</Button>
          {own && (removing ? <><Button type="button" variant="destructive" onClick={() => void remove()}>Wirklich löschen</Button><Button type="button" variant="outline" onClick={() => setRemoving(false)}>Behalten</Button></> : <Button type="button" variant="outline" onClick={() => setRemoving(true)}><Trash2 aria-hidden="true" />Löschen</Button>)}</form></div>
    </Bench>
    <GuideSheet kind={guide} onClose={() => setGuide(null)} />
  </div>;
}

function DrillView({ lab, onFinish, onLeave }: { lab: Electronics; onFinish: (answers: { id: CircuitDrill; right: boolean }[]) => Promise<unknown>; onLeave: () => void }) {
  const [tasks, setTasks] = useState<DrillTask[]>(() => drillRound(lab, newId())), [answers, setAnswers] = useState<{ id: CircuitDrill; right: boolean }[]>([]), [at, setAt] = useState(0), [formula, setFormula] = useState(false);
  const task = tasks[at], answered = answers.length > at, right = answers.filter(answer => answer.right).length;
  function goOn() { setFormula(false); setAt(at + 1); window.scrollTo({ top: 0, behavior: "instant" }); if (at + 1 === tasks.length) void onFinish(answers).then(ok => { if (ok === false) toast.error("Das Ergebnis wurde nicht gespeichert."); }); }
  return <section className="lab-drill sb-station-view" aria-label="Rechnen">
    <div className="sb-round-head"><Button variant="ghost" size="icon" aria-label="Rechnen verlassen" title="Rechnen verlassen" onClick={onLeave}><X aria-hidden="true" /></Button>
      <div className="lesson-bar" role="progressbar" aria-label="Aufgaben" aria-valuemin={0} aria-valuemax={tasks.length} aria-valuenow={answers.length}><i style={{ width: `${answers.length / tasks.length * 100}%` }} /></div><span className="sb-round-count">{Math.min(at + 1, tasks.length)}/{tasks.length}</span></div>
    {task ? <div key={at} className="sb-step"><p className="sb-origin">{DRILL_INFO[task.id].title}</p>
      {task.rings && <PartPicture kind="widerstand" symbols={false} value={task.rings} className="lab-rings" />}
      {task.circuit && <CircuitPicture circuit={task.circuit} size={task.size!} className="lab-drill-picture" />}
      <Choices id={task.id + at} prompt={task.prompt} options={task.options} answer={task.answer} why={task.why} onAnswer={ok => setAnswers([...answers, { id: task.id, right: ok }])} />
      {!answered && (formula ? <p className="lab-formula"><Formula text={DRILL_INFO[task.id].formula} /></p> : <button type="button" className="sb-text-button" onClick={() => setFormula(true)}>Formel anzeigen</button>)}
    </div> : <div className="sb-finish"><Stars count={right === tasks.length ? 3 : right >= tasks.length - 1 ? 2 : 1} className="is-big" /><h1>{right} von {tasks.length} richtig</h1><p>{right === tasks.length ? "Alles richtig. Beim nächsten Mal kommen andere Rechenarten dran." : "Was noch wackelt, kommt in der nächsten Runde zuerst."}</p></div>}
    <div className="sb-round-foot">{task ? <Button disabled={!answered} onClick={goOn}>{at + 1 === tasks.length ? "Auswerten" : "Weiter"}</Button>
      : <><Button variant="outline" onClick={onLeave}>Fertig</Button><Button onClick={() => { setTasks(drillRound(lab, newId())); setAnswers([]); setAt(0); }}>Noch fünf</Button></>}</div>
  </section>;
}
