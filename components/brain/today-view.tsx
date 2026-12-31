"use client";

import type { ReactNode } from "react";
import { useMedia } from "@/hooks/use-media";
import { Button } from "@/components/ui/button";
import type { AreaCourse } from "@/lib/brain/area-course";
import { areaStatus } from "@/lib/brain/area-practice";
import { dailyTopics } from "@/lib/brain/daily-package";
import { roundTopic } from "@/lib/brain/daily-round";
import { formatNumber, plural } from "@/lib/brain/format";
import { shortTitle } from "@/lib/brain/knowledge-map";
import type { LanguageCourse } from "@/lib/brain/language-course";
import { areaTopicId } from "@/lib/brain/languages";
import type { RoundStepId } from "@/lib/brain/rounds";
import type { Drill, Pattern, ThinkingFocus } from "@/lib/brain/model";
import { AreaCourseRows, type AreaCourseActions } from "./area-course";
import { CardBar, EntryPicture, GuideResume } from "./entry-parts";
import { AlphabetToday } from "./alphabet";
import { ElectronicsToday } from "./electronics-today";
import { EverydayPractice } from "./everyday";
import { GuideReviews } from "./guide-reviews";
import { KnowledgePause } from "./knowledge-pause";
import { useKnowledge } from "./knowledge-context";
import { CourseList, type StartLanguage } from "./language-course";
import { StartButton, Stations } from "./round-parts";
import { SeriesCard } from "./series";
import { PageHead, ViewLink } from "./shell";
import { ThinkingPaths } from "./thinking-paths";
import { TopicChoice, type TopicArea } from "./topic-choice";
import type { DailyRoundState } from "./use-rounds";

/** Only the Gebiete in focus count what is due; the others wait without a reminder. */
function cardState({ status: { cards, fresh, due }, focused }: TopicArea): string {
  if (!cards) return "ohne Karten";
  if (!focused) return plural(cards, "Karte", "Karten");
  return due ? `${formatNumber(due)} fällig` : fresh === cards ? plural(cards, "neue Karte", "neue Karten") : "nichts fällig";
}

/** The day at a glance: its round as a chain of stations, the series, then the ways to train something of one's own choice: thinking, the courses and every Gebiet. */
export function TodayView({ daily: { workspace, status, round, chooseTopic, changeFocus, save }, courses, lessons, now, onStart, onStartLanguage, onStartThinking, onOpenLesson, onReviewStep, children }: {
  daily: DailyRoundState; courses: LanguageCourse[]; lessons: AreaCourse[]; now: number; onStart: (options?: { step?: RoundStepId; short?: boolean }) => void; onStartLanguage: StartLanguage; onStartThinking: (focus: ThinkingFocus, pattern?: Pattern, drill?: Drill) => void; onOpenLesson: AreaCourseActions["open"];
  /** Looks at a station that is already done. */
  onReviewStep: (step: RoundStepId) => void; children?: ReactNode;
}) {
  const { status: cards } = useKnowledge()!;
  const topics = dailyTopics(workspace), chosen = topics.some(item => item.focused);
  const areas = topics.map(({ topic, focused }): TopicArea => ({ id: topic.id, title: shortTitle(topic.title), focused: focused || !chosen, status: areaStatus(workspace, cards, topic.id),
    entries: workspace.notes.filter(note => !note.archived && areaTopicId(workspace, note.topicId) === topic.id).length }));
  const sorted = [...areas].sort((a, b) => Number(b.focused) - Number(a.focused) || (a.focused ? b.status.due - a.status.due : 0) || (b.status.cards - b.status.fresh) - (a.status.cards - a.status.fresh));
  const practice = areas.find(area => area.id === status.topicId && area.status.cards) ?? sorted.find(area => area.status.cards);
  // Where there is room, the round shows what today's text is about.
  const pictured = useMedia("(width >= 1240px)"), readingId = (status.package ?? status.proposal)?.reading?.noteId;
  const reading = pictured && readingId ? workspace.notes.find(note => note.id === readingId && !note.archived) : undefined;
  const next = status.nextTopicId === status.topicId ? "" : `: ${roundTopic(workspace, { topicId: status.nextTopicId })}`;
  return <div className="sb-today">
    <PageHead title="Heute"><TopicChoice areas={areas.map(area => ({ ...area, focused: area.focused && chosen }))} topicId={status.topicId} onChoose={chooseTopic} onFocus={changeFocus} /></PageHead>
    <GuideResume />
    <GuideReviews now={now} />
    <div className="sb-day">
      <section className={"sb-round-card" + (reading ? " is-pictured" : "")} aria-label="Runde für heute">
        {/* Rated cards come back on their own day; everything else can be looked at again. */}
        <Stations steps={round.steps} next={round.next} closed={step => step.finished && step.id === "cards"} onStep={step => step.finished ? onReviewStep(step.id) : onStart({ step: step.id })} />
        <div className="sb-round-start">{round.finished ? <>
          {practice && <Button asChild className="sb-big"><ViewLink to={{ view: "area", topicId: practice.id, tab: "practice" }}>Weiter üben</ViewLink></Button>}
          {status.proposal && <button type="button" className="sb-text-button" onClick={() => onStart()}>Noch eine Runde{next}</button>}
        </> : <>
          <StartButton started={round.started} minutes={round.minutes} onStart={() => onStart()} />
          {status.stage === "ready" && !status.completedToday && status.proposal && status.proposal.cardIds.length >= 3 && <button type="button" className="sb-text-button" onClick={() => onStart({ short: true })}>Nur 3 Karten</button>}
        </>}</div>
        {reading && <EntryPicture content={reading.content} fallback={reading.title.slice(0, 1)} />}
      </section>
      <SeriesCard workspace={workspace} now={now} />
    </div>
    <AlphabetToday workspace={workspace} save={save} now={now} onPatterns={() => onStartThinking("muster", "buchstaben")} />
    <KnowledgePause now={now} topicId={status.topicId} />
    <EverydayPractice workspace={workspace} save={save} now={now} />
    <ElectronicsToday workspace={workspace} />
    {children}
    {courses.length + lessons.length > 0 && <section className="sb-today-side" aria-labelledby="sb-course-title"><h2 id="sb-course-title">Kurse</h2><CourseList courses={courses} onStart={onStartLanguage}><AreaCourseRows courses={lessons} onOpen={onOpenLesson} /></CourseList></section>}
    <ThinkingPaths workspace={workspace} now={now} onStart={onStartThinking} />
    {sorted.length > 0 && <section aria-labelledby="sb-area-title">
      <h2 id="sb-area-title">Gebiete</h2>
      <div className="sb-area-list">{sorted.map(area => <ViewLink key={area.id} to={{ view: "area", topicId: area.id, ...(area.status.cards && { tab: "practice" as const }) }}>
        <span><strong>{area.title}</strong><span>{cardState(area)}</span></span><CardBar status={area.status} />
      </ViewLink>)}</div>
    </section>}
  </div>;
}
