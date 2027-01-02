"use client";

import { useMemo } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { areaPractice, type AreaPractice as Practice } from "@/lib/brain/area-practice";
import type { StudyRound } from "@/lib/brain/card-status";
import { practiceRoute } from "@/lib/brain/routes";
import { formatNumber, plural } from "@/lib/brain/format";
import { shortTitle } from "@/lib/brain/knowledge-map";
import type { LearningAction } from "@/lib/brain/learning-resume";
import type { Topic } from "@/lib/brain/model";
import { CardBar } from "./entry-parts";
import { useKnowledge } from "./knowledge-context";

type Row = { title: string; detail: string; label: string; minutes?: number; disabled?: boolean; run: () => void };

function rowsOf({ paused, due, fresh, ahead, subjects, openTest, full }: Practice, studyCards: (ids: string[]) => void, onAction: (action: LearningAction) => void): Row[] {
  const cards = (title: string, detail: string, round: StudyRound | null): Row[] => round
    ? [{ title, detail, label: plural(round.ids.length, "Karte", "Karten"), minutes: Math.max(1, Math.round(round.ids.length / 2)), run: () => studyCards(round.ids) }] : [];
  const of = (title: string, subject: string) => subjects.length > 1 ? `${title} ${subject}` : title;
  const blocked = !!openTest || full;
  return [
    ...(paused ? [{ title: "Angefangene Runde", detail: `noch ${plural(paused.remaining, "Karte", "Karten")}`, label: "Weiter", run: () => onAction(paused.action) }] : []),
    ...cards("Wiederholen", `${formatNumber(due?.available ?? 0)} fällig`, due),
    ...cards("Neue Karten", `${formatNumber(fresh?.available ?? 0)} noch nie gesehen`, fresh),
    ...cards("Vorausüben", "nichts fällig", ahead),
    ...(openTest && subjects.length ? [{ title: "Angefangener Test", detail: "Antworten gespeichert", label: "Weiter", run: () => onAction(openTest) }] : []),
    ...subjects.map(({ subject, questions, test }) => ({ title: of("Test", subject), detail: full ? "Grenze von 200 Runden erreicht" : plural(questions, "Frage", "Fragen"), label: plural(test.count, "Frage", "Fragen"), disabled: blocked, run: () => onAction(test.action) })),
    ...subjects.map(({ subject, simulation }) => ({ title: of("Prüfungssimulation", subject), detail: simulation.last ? `zuletzt ${simulation.last.correct} von ${simulation.last.total}` : "auf Zeit", label: "Starten", disabled: blocked, run: () => onAction(simulation.action) })),
  ];
}

/** Practising one Gebiet: how far its cards are, the rounds to start and the learning areas of its tests. */
export function AreaPractice({ area, now, saving, onAction }: { area: Topic; now: number; saving: boolean; onAction: (action: LearningAction) => void }) {
  const { workspace, studyCards, openLesson } = useKnowledge()!;
  const practice = useMemo(() => areaPractice(workspace, area.id, now), [workspace, area.id, now]);
  const { exercises, subjects } = practice, tap = exercises.cards > 0, status = tap ? exercises : practice.status, { cards, fresh, secure } = status;
  const rows = rowsOf(practice, studyCards, onAction), blocked = saving || !!practice.openTest || practice.full;
  return <div className="sb-practice">
    <section aria-label="Üben">
      {cards > 0 ? <>
        <CardBar status={status} className="is-thick" />
        <div className="sb-legend"><span><i /><b>{formatNumber(secure)}</b> sicher</span><span className="is-learning"><i /><b>{formatNumber(cards - fresh - secure)}</b> in Arbeit</span><span className="is-new"><i /><b>{formatNumber(fresh)}</b> neu</span></div>
      </> : <p className="sb-quiet">Noch nichts zum Üben in {shortTitle(area.title)}</p>}
      {tap && <div className="sb-actions"><div className="sb-action">
        <div><strong>Gemischte Übungen</strong><span>{exercises.due ? `${formatNumber(exercises.due)} zum Wiederholen` : `${plural(exercises.cards, "Aufgabe", "Aufgaben")} zum Antippen`}</span></div>
        <Button aria-label="Gemischte Übungen starten" onClick={() => openLesson(practiceRoute(area.id))}>Üben</Button>
      </div></div>}
      <div className="sb-actions">{rows.map((row, index) => <div key={row.title} className="sb-action">
        <div><strong>{row.title}</strong><span>{row.detail}</span></div>
        <Button variant={index || tap ? "outline" : "default"} disabled={saving || row.disabled} aria-label={`${row.title}: ${row.label}`} onClick={row.run}>{row.label}{row.minutes !== undefined && <em>{row.minutes} Min.</em>}</Button>
      </div>)}</div>
    </section>
    {subjects.length > 0 && <div>{subjects.map(({ subject, areas }) => <section key={subject} aria-label={`Lernbereiche ${subject}`}>
      <h2>Lernbereiche{subjects.length > 1 && ` ${subject}`}</h2>
      <ul className="sb-concepts">{areas.map(({ concept, questions, completed, action }) => <li key={concept}><button type="button" disabled={blocked} onClick={() => onAction(action)}>
        <i className={completed ? "is-done" : undefined}>{completed && <Check size={13} strokeWidth={3} role="img" aria-label="bearbeitet" />}</i><span>{concept}</span><small>{plural(questions, "Frage", "Fragen")}</small>
      </button></li>)}</ul>
    </section>)}</div>}
  </div>;
}
