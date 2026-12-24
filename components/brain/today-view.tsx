"use client";

import { useState, type ReactNode } from "react";
import { Check, ChevronDown, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SheetTitle } from "@/components/ui/sheet";
import { rootTopicId, rootTopics } from "@/lib/brain/areas";
import type { CardStatus } from "@/lib/brain/card-status";
import { MIXED, type RoundStep, type RoundStepId } from "@/lib/brain/daily-round";
import { formatNumber, plural } from "@/lib/brain/format";
import { shortTitle } from "@/lib/brain/knowledge-map";
import type { Topic } from "@/lib/brain/model";
import { CardBar } from "./entry-parts";
import { useKnowledge } from "./knowledge-context";
import { SeriesCard } from "./series";
import { PageHead, ViewLink } from "./shell";
import { SideSheet } from "./side-sheet";
import type { DailyRoundState } from "./use-daily-round";

type Area = { topic: Topic; title: string; status: CardStatus; entries: number };

const cardState = ({ cards, fresh, due }: CardStatus) => due ? `${formatNumber(due)} fällig` : !cards ? "ohne Karten" : fresh === cards ? "noch nicht begonnen" : "nichts fällig";

function TopicChoice({ areas, topicId, onChoose }: { areas: Area[]; topicId: string | null; onChoose: (topicId: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const due = areas.reduce((sum, area) => sum + area.status.due, 0), chosen = areas.find(area => area.topic.id === topicId);
  const options = [{ id: null as string | null, title: MIXED, detail: `${formatNumber(due)} fällig` }, ...areas.map(({ topic, title, status, entries }) => ({
    id: topic.id as string | null, title, detail: status.due ? `${formatNumber(status.due)} fällig` : status.fresh ? `${formatNumber(status.fresh)} neu` : plural(entries, "Eintrag", "Einträge") }))];
  return <>
    <button type="button" className="sb-chip" aria-haspopup="dialog" onClick={() => setOpen(true)}><span className="sr-only">Thema für heute: </span><span>{chosen?.title ?? MIXED}</span><ChevronDown size={17} aria-hidden="true" /></button>
    <SideSheet open={open} onOpenChange={setOpen} head={<SheetTitle>Thema für heute</SheetTitle>}>
      <div className="sb-topics">{options.map(option => <button key={option.id ?? MIXED} type="button" aria-pressed={option.id === (chosen?.topic.id ?? null)} onClick={() => { setOpen(false); if (option.id !== topicId) onChoose(option.id); }}>
        <strong>{option.title}</strong><small>{option.detail}</small>
      </button>)}</div>
    </SideSheet>
  </>;
}

/** The day at a glance: its round as a chain of stations, the series and how every Gebiet stands. */
export function TodayView({ daily: { workspace, status, round, chooseTopic }, now, onStart, onReviewStep, children }: {
  daily: DailyRoundState; now: number; onStart: (options?: { step?: RoundStepId; short?: boolean }) => void;
  /** Looks at a station that is already done. */
  onReviewStep: (step: RoundStepId) => void; children?: ReactNode;
}) {
  const { status: cards } = useKnowledge()!;
  const areas = rootTopics(workspace.topics).map((topic): Area => ({ topic, title: shortTitle(topic.title), status: cards.ofTopic(topic.id),
    entries: workspace.notes.filter(note => !note.archived && rootTopicId(workspace.topics, note.topicId) === topic.id).length })).filter(area => area.entries);
  const sorted = [...areas].sort((a, b) => b.status.due - a.status.due || (b.status.cards - b.status.fresh) - (a.status.cards - a.status.fresh));
  // Rated cards come back on their own day; everything else can be looked at again.
  const closed = (step: RoundStep) => step.finished && step.id === "cards";
  const practice = areas.find(area => area.topic.id === status.topicId && area.status.cards) ?? sorted.find(area => area.status.cards);
  return <div className="sb-today">
    <PageHead title="Heute"><TopicChoice areas={areas} topicId={status.topicId} onChoose={chooseTopic} /></PageHead>
    <div className="sb-day">
      <section className="sb-round-card" aria-label="Runde für heute">
        <ol className="sb-stations">{round.steps.map((step, index) => <li key={step.id} className={step.finished ? "is-done" : step.id === round.next ? "is-current" : undefined}>
          <button type="button" aria-current={step.id === round.next ? "step" : undefined} disabled={closed(step)} onClick={() => step.finished ? onReviewStep(step.id) : onStart({ step: step.id })}>
            <b>{step.finished ? <Check role="img" aria-label="erledigt" /> : index + 1}</b><span><strong>{step.title}</strong><span>{step.detail}</span></span>{!step.finished && <em>{step.minutes} Min.</em>}
          </button>
        </li>)}</ol>
        <div className="sb-round-start">{round.finished ? <>
          {practice && <Button asChild className="sb-big"><ViewLink to={{ view: "area", topicId: practice.topic.id, tab: "practice" }}>Weiter üben</ViewLink></Button>}
          {status.proposal && <button type="button" className="sb-text-button" onClick={() => onStart()}>Noch eine Runde</button>}
        </> : <>
          <Button className="sb-big" onClick={() => onStart()}><Play aria-hidden="true" />{round.started ? "Weiter" : "Starten"} <em>{round.minutes} Min.</em></Button>
          {status.stage === "ready" && !status.completedToday && status.proposal && status.proposal.cardIds.length >= 3 && <button type="button" className="sb-text-button" onClick={() => onStart({ short: true })}>Nur 3 Karten</button>}
        </>}</div>
      </section>
      <SeriesCard workspace={workspace} now={now} />
    </div>
    {children}
    {areas.length > 0 && <section aria-labelledby="sb-area-title">
      <h2 id="sb-area-title">Gebiete</h2>
      <div className="sb-area-list">{sorted.map(({ topic, title, status: state }) => <ViewLink key={topic.id} to={{ view: "area", topicId: topic.id, tab: state.cards ? "practice" : "entries" }}>
        <span><strong>{title}</strong><span>{cardState(state)}</span></span><CardBar status={state} />
      </ViewLink>)}</div>
    </section>}
  </div>;
}
