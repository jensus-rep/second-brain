"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { answerComparisonResultSchema, answerResponseFingerprint, type AnswerComparisonResult } from "@/lib/brain/answer-comparison";
import { advanceGuide, guidePosition, guidedRoute, guideTask, wordHints } from "@/lib/brain/guided-reading";
import { entryTask } from "@/lib/brain/entry-practice";
import type { EntryProgress, Note } from "@/lib/brain/model";
import { EntrySources } from "./entry-article";
import { useKnowledge } from "./knowledge-context";
import { Markdown } from "./markdown";
import { SpokenArea } from "./spoken";
import { splitSources } from "@/lib/brain/content-blocks";
import { sectionExercise } from "@/lib/brain/guide-exercises";
import { CheckExplanation, QuickCheck, SecondTry } from "./guide-exercises";
import { passageTasks } from "@/lib/brain/tap-exercises";
import { TapTask } from "./tap-task";

type Advance = (action: Parameters<typeof advanceGuide>[2], reason?: string) => void;

function Exercise({ note, progress, revision, next, advance }: {
  note: Note; progress: EntryProgress; revision: number; next: string; advance: Advance;
}) {
  const { workspace, saving } = useKnowledge()!;
  const [answer, setAnswer] = useState("");
  const [custom, setCustom] = useState(false);
  const [result, setResult] = useState<AnswerComparisonResult | "local" | "unavailable">();
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState("");
  const feedback = useRef<HTMLDivElement>(null);
  const { question, answer: reference, topic } = useMemo(() => guideTask(workspace, note), [workspace, note]);
  const exercise = useMemo(() => sectionExercise(workspace, note), [workspace, note]);
  const hints = result ? wordHints(reference, answer) : null;
  const tutor = typeof result === "object" ? result : null;
  const applying = progress.phase === "apply";
  const tap = useMemo(() => {
    if (exercise || progress.support) return;
    const { gap, order, recall } = passageTasks(note, progress.section, applying);
    return (applying ? order ?? gap : gap ?? order) ?? recall;
  }, [note, progress.section, applying, exercise, progress.support]);
  const needsHelp = tutor?.verdict === "partial" || tutor?.verdict === "needs_revision";
  useLayoutEffect(() => {
    if (result) {
      feedback.current?.focus({ preventScroll: true });
      feedback.current?.scrollIntoView({ block: "start" });
    }
  }, [result]);
  async function ask() {
    setWaiting(true);
    setError("");
    try {
      const request = await fetch("/api/tutor/compare", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision, noteId: note.id, section: progress.section, phase: progress.phase, response: answer }),
        signal: AbortSignal.timeout(16000) });
      if (request.status === 409) { setError("Der Lernstand hat sich geändert. Bitte lade die Seite neu."); return; }
      if (!request.ok) throw new Error();
      const data = answerComparisonResultSchema.parse(await request.json());
      if (data.revision !== revision || data.cardId !== note.id || data.responseFingerprint !== answerResponseFingerprint(answer)) throw new Error();
      setResult(data.source === "llm" ? data : "unavailable");
    } catch { setResult("unavailable"); }
    finally { setWaiting(false); }
  }
  if (progress.support) return <>
    <p className="guide-hint">{progress.reviews?.some(item => item.section === progress.section && item.kind === progress.phase)
      ? "Unter „Heute“ zum Wiederholen vorgemerkt." : "Die Wiederholung ist erledigt."} Du kannst jetzt noch eine andere Aufgabe ausprobieren.</p>
    {exercise && <CheckExplanation exercise={exercise} />}
    <SecondTry note={note} section={progress.section} applying={applying}>
      <div className="guide-actions"><Button disabled={saving} variant="outline" onClick={() => advance(applying ? "practiced" : "next")}>
        {applying ? "Für heute abschließen" : next}<ArrowRight size={17} />
      </Button></div>
    </SecondTry>
  </>;
  if (exercise) return <QuickCheck exercise={exercise} advance={advance} next={next} />;
  if (tap && !custom) return <TapTask task={tap} disabled={saving}
    before={<div className="guide-actions">
      <Button variant="outline" disabled={saving} onClick={() => advance("help")}>Noch unsicher</Button>
      <Button variant="ghost" disabled={saving} onClick={() => setCustom(true)}>Eigene Antwort mit Tutor</Button>
    </div>}
    after={correct => <div className="guide-actions">
      {correct !== false && <Button disabled={saving} onClick={() => advance(applying ? "confident" : "next")}>
        {applying ? "Sicher verstanden" : next}<ArrowRight size={17} />
      </Button>}
      <Button variant={correct === false ? "default" : "outline"} disabled={saving} onClick={() => advance("help")}>
        {correct === false ? "Mit Hilfestellung üben" : "Noch unsicher"}
      </Button>
    </div>} />;
  return <>
    <Button variant="ghost" disabled={waiting} onClick={() => setCustom(false)}><ArrowLeft />Zur Auswahlaufgabe</Button>
    <Markdown content={question} />
    {!result ? <>
      <label className="guide-draft">Deine Antwort
        <Textarea rows={4} maxLength={1500} placeholder="In deinen eigenen Worten …" disabled={waiting} value={answer} onChange={event => setAnswer(event.target.value)} />
      </label>
      <p className="guide-hint">Nur der Lernschritt wird gespeichert. Bei „Tutor fragen“ können Frage, Textauszug und Antwort an den eingerichteten KI-Dienst gehen.</p>
      {error && <p role="alert">{error}</p>}
      <div className="guide-actions">
        <Button disabled={waiting || !answer.trim() || saving} onClick={ask}>{waiting ? "Tutor vergleicht …" : "Tutor fragen"}</Button>
        <Button variant="outline" disabled={waiting} onClick={() => setResult("local")}>{answer.trim() ? "Selbst prüfen" : "Mündlich beantwortet"}</Button>
      </div>
    </> : <>
      {answer.trim() && <p className="guide-answer">{answer}</p>}
      <div ref={feedback} className="guide-feedback" tabIndex={-1} aria-live="polite">
        {tutor ? <>
          <h3>Rückmeldung des Tutors</h3><p>{tutor.summary}</p>
          {!!tutor.matched.length && <><strong>Das passt</strong><ul>{tutor.matched.map((text, i) => <li key={i}>{text}</li>)}</ul></>}
          {!!tutor.missing.length && <><strong>Das kannst du ergänzen</strong><ul>{tutor.missing.map((text, i) => <li key={i}>{text}</li>)}</ul></>}
        </> : <>
          <h3>Selbstcheck</h3>
          {result === "unavailable" && <p>Der Tutor ist gerade nicht verfügbar. Vergleiche deine Antwort selbst mit dem Eintrag.</p>}
          {answer.trim() && !!hints?.matched.length && <p>Diesen Begriffen begegnest du auch im Text: <strong>{hints.matched.join(", ")}</strong>.</p>}
          <p>{hints?.review.length ? `Wie würdest du „${hints.review[0]}“ in deine Erklärung einbeziehen?` : `An welchem weiteren Beispiel kannst du „${topic}“ zeigen?`}</p>
          {answer.trim() && <small>Der Wortvergleich erkennt keine Synonyme und bewertet keine fachliche Richtigkeit.</small>}
        </>}
        {reference && <details open={!tutor}><summary>Zum Vergleich</summary><Markdown content={tutor?.reference ?? reference} /></details>}
      </div>
      <Button variant="ghost" onClick={() => setResult(undefined)}>Antwort überarbeiten</Button>
      {applying && <h3>Wie sicher fühlst du dich?</h3>}
      <div className="guide-actions">
        {needsHelp && <Button disabled={saving} onClick={() => advance("help")}>Mit Hilfestellung üben</Button>}
        <Button variant={needsHelp ? "outline" : "default"} disabled={saving} onClick={() => advance(applying ? "confident" : "next")}>
          {applying ? <><Check size={17} />Sicher verstanden</> : <>{next}<ArrowRight size={17} /></>}
        </Button>
        {!needsHelp && <Button variant="outline" disabled={saving} onClick={() => advance("help")}>Noch unsicher</Button>}
      </div>
    </>}
  </>;
}

export function GuidedReader({ id, revision, onClose }: { id: string; revision: number; onClose: () => void }) {
  const { workspace, saving, save, guide } = useKnowledge()!;
  const note = workspace.notes.find(item => item.id === id);
  const [failed, setFailed] = useState(false);
  const [review, setReview] = useState(false);
  const [reason, setReason] = useState<string>();
  const start = useRef<HTMLHeadingElement>(null);
  const position = note && guidePosition(workspace, note);
  const key = JSON.stringify([id, position?.index, position?.progress.phase, position?.progress.support]);
  useLayoutEffect(() => {
    start.current?.focus({ preventScroll: true });
    start.current?.parentElement?.scrollTo(0, 0);
  }, [key, review]);
  if (!note || !position) return null;
  const { sections, section, index, progress } = position;
  const { phase } = progress;
  const route = guidedRoute(workspace);
  const next = workspace.notes.find(item => item.id === route?.ids[0]);
  const step = progress.support ? "Noch einmal üben" : phase === "done" ? "Abgeschlossen" : phase === "apply" ? "Anwendung" : phase === "check" ? "Verständnisfrage" : "Lesen";
  const current = phase === "done" ? sections.length * 2 + 1 : phase === "apply" ? sections.length * 2 : index * 2 + Number(phase === "check");
  const text = section && entryTask(section.content).body;
  async function advance(action: Parameters<Advance>[0], explanation?: string) {
    setFailed(false);
    setReason(explanation);
    const ok = await save(state => advanceGuide(state, progress, action), "");
    setFailed(!ok);
  }
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="guided-reader" showCloseButton={false} onOpenAutoFocus={event => { event.preventDefault(); start.current?.focus(); }}>
      <header>
        <div><DialogDescription>Geführtes Lernen</DialogDescription><DialogTitle>{note.title}</DialogTitle></div>
        <Button size="icon" variant="ghost" aria-label="Lernmodus schließen" onClick={onClose}><X /></Button>
      </header>
      <progress aria-label="Fortschritt im Eintrag" max={sections.length * 2 + 1} value={current} />
      <article key={key} className="guide-page">
        <h2 tabIndex={-1} ref={start}>{review ? "Nachlesen" : step}{(review || phase === "read" || phase === "check") && <span>Abschnitt {index + 1} von {sections.length}</span>}</h2>
        {(phase === "read" || review) && <>
          {phase === "read" && index === 0 && progress.level === "confident" && !progress.reviews?.length &&
            <div className="guide-fast"><span>Schon sicher verstanden</span><Button variant="outline" disabled={saving} onClick={() => advance("shortcut")}>Direkt zur Anwendung</Button></div>}
          <SpokenArea topicId={note.topicId}><Markdown content={text || note.summary || note.title} /></SpokenArea>
          {index === sections.length - 1 && <EntrySources content={splitSources(note.content).sources} />}
          <div className="guide-actions"><Button disabled={saving} onClick={() => review ? setReview(false) : advance("next")}>{review ? "Zurück zur Antwort" : "Zur Verständnisfrage"}<ArrowRight size={17} /></Button></div>
        </>}
        {progress.support && !review && reason && <p className="guide-correction" role="status">{reason}</p>}
        {(phase === "check" || phase === "apply") && <div hidden={review}><Exercise note={note} progress={progress} revision={revision} advance={advance}
          next={sections[index + 1] ? "Nächster Abschnitt" : "Zur Anwendung"} /></div>}
        {phase === "done" && <>
          <h3>{progress.level === "confident" ? "Sicher verstanden" : "Geübt"}</h3>
          {!!progress.reviews?.length && <p className="guide-hint">{progress.reviews.length === 1 ? "Eine Wiederholung ist" : `${progress.reviews.length} Wiederholungen sind`} unter „Heute“ vorgemerkt.</p>}
          {route && next ? <>
            <p>Als Nächstes</p><h3>{next.title}</h3>
            <div className="guide-actions"><Button disabled={saving} onClick={() => guide(next.id, route.ids, route.pathId)}>Nächster Eintrag<ArrowRight size={17} /></Button></div>
          </> : <p>Du bist am Ende deiner Auswahl angekommen.</p>}
          <Button variant="outline" onClick={onClose}>Lernmodus beenden</Button>
        </>}
        {failed && <p role="alert">Speichern fehlgeschlagen. Dein Schritt bleibt offen. Bitte versuche es erneut.</p>}
      </article>
      <footer>
        {phase === "read" && index > 0 && <Button variant="ghost" disabled={saving} onClick={() => advance("back")}><ArrowLeft size={16} />Zurück</Button>}
        {(phase === "check" || phase === "apply") && section && <Button variant="ghost" disabled={saving} onClick={() => setReview(!review)}><ArrowLeft size={16} />{review ? "Zur Antwort" : "Nachlesen"}</Button>}
        <small role="status">{saving ? "Speichert …" : failed ? "Nicht gespeichert" : "Lernstand gespeichert"}</small>
      </footer>
    </DialogContent>
  </Dialog>;
}
