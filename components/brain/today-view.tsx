"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useMedia } from "@/hooks/use-media";
import type { AreaCourse } from "@/lib/brain/area-course";
import { areaStatus } from "@/lib/brain/area-practice";
import { dailyTopics } from "@/lib/brain/daily-package";
import { roundTopic } from "@/lib/brain/daily-round";
import { shortTitle } from "@/lib/brain/knowledge-map";
import type { LanguageCourse } from "@/lib/brain/language-course";
import { areaTopicId } from "@/lib/brain/languages";
import type { RoundStepId } from "@/lib/brain/rounds";
import type { Drill, Pattern, ThinkingFocus } from "@/lib/brain/model";
import { AreaCourseRows, type AreaCourseActions } from "./area-course";
import { GuideResume } from "./entry-parts";
import { AlphabetToday } from "./alphabet";
import { ElectronicsToday } from "./electronics-today";
import { FocusCard, FocusSwitch } from "./focus";
import { EverydayPractice } from "./everyday";
import { GuideReviews } from "./guide-reviews";
import { KnowledgePause } from "./knowledge-pause";
import { useKnowledge } from "./knowledge-context";
import { CourseList, type StartLanguage } from "./language-course";
import { StartButton, Stations } from "./round-parts";
import { SeriesCard } from "./series";
import { PageHead, ViewLink } from "./shell";
import { NARROW } from "./stage";
import { showTodayTab, TODAY_TABS, useTodayTab, type TodayTab } from "./today-place";
import { ThinkingPaths } from "./thinking-paths";
import { TopicChoice, type TopicArea } from "./topic-choice";
import type { DailyRoundState, FocusState } from "./use-rounds";

/** The day at a glance: the package of the day and the focus path side by side, then the series and the ways to train something of one's own choice. */
export function TodayView({ daily: { workspace, status, round, chooseTopic, changeFocus, save }, focus, courses, lessons, now, onStart, onStartLanguage, onStartThinking, onOpenLesson, onReviewStep, children }: {
  daily: DailyRoundState; focus: FocusState | null; courses: LanguageCourse[]; lessons: AreaCourse[]; now: number; onStart: (options?: { step?: RoundStepId; short?: boolean }) => void; onStartLanguage: StartLanguage; onStartThinking: (focus: ThinkingFocus, pattern?: Pattern, drill?: Drill) => void; onOpenLesson: AreaCourseActions["open"];
  /** Looks at a station that is already done. */
  onReviewStep: (step: RoundStepId) => void; children?: ReactNode;
}) {
  const { status: cards } = useKnowledge()!;
  const topics = dailyTopics(workspace), chosen = topics.some(item => item.focused);
  const areas = topics.map(({ topic, focused }): TopicArea => ({ id: topic.id, title: shortTitle(topic.title), focused: focused || !chosen, status: areaStatus(workspace, cards, topic.id),
    entries: workspace.notes.filter(note => !note.archived && areaTopicId(workspace, note.topicId) === topic.id).length }));
  const practice = areas.find(area => area.id === status.topicId && area.status.cards) ?? areas.find(area => area.status.cards), short = status.proposal?.exercises.length ? "Nur 4 Übungen" : (status.proposal?.cardIds.length ?? 0) >= 3 ? "Nur 3 Karten" : "";
  const next = status.nextTopicId === status.topicId ? "" : `: ${roundTopic(workspace, { topicId: status.nextTopicId })}`;
  // A phone shows one part at a time: the day itself, the courses or the training.
  const narrow = useMedia(NARROW), tab = useTodayTab(), shows = (name: TodayTab) => !narrow || tab === name;
  const series = <SeriesCard workspace={workspace} now={now} />, upcoming = round.steps.find(step => step.id === round.next);
  return <div className="sb-today">
    <PageHead title="Heute" />
    {narrow && <div className="today-tabs" role="group" aria-label="Ansicht">{TODAY_TABS.map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => { showTodayTab(id); window.scrollTo({ top: 0, behavior: "instant" }); }}>{label}</button>)}</div>}
    {shows("day") && <><div className={"sb-day" + (focus ? " has-focus" : "")}>
      <section className="sb-round-card" aria-label="Runde für heute">
        <header><h2>Tagespaket</h2><TopicChoice areas={areas.map(area => ({ ...area, focused: area.focused && chosen }))} topicId={status.topicId} onChoose={chooseTopic} onFocus={changeFocus} /></header>
        {/* Rated cards and exercises come back on their own day; everything else can be looked at again. */}
        <Stations steps={round.steps} next={round.next} closed={step => step.finished && (step.id === "cards" || step.id === "practice")} onStep={step => step.finished ? onReviewStep(step.id) : onStart({ step: step.id })} />
        {narrow && upcoming && <p className="round-now"><strong>{upcoming.title}</strong> {upcoming.detail}</p>}
        {focus && !status.package?.short && <FocusSwitch focus={focus} />}
        <div className="sb-round-start">{round.finished ? <>
          {practice && <Button asChild className="sb-big"><ViewLink to={{ view: "area", topicId: practice.id, tab: "practice" }}>Weiter üben</ViewLink></Button>}
          {status.proposal && <button type="button" className="sb-text-button" onClick={() => onStart()}>Noch eine Runde{next}</button>}
        </> : <>
          <StartButton started={round.started} minutes={round.minutes} onStart={() => onStart()} />
          {status.stage === "ready" && !status.completedToday && short && <button type="button" className="sb-text-button" onClick={() => onStart({ short: true })}>{short}</button>}
        </>}</div>
      </section>
      {focus && <FocusCard focus={focus} />}
    </div>
    {!narrow && series}
    <GuideResume besides={focus?.path.topicId} />
    <GuideReviews now={now} />
    {children}</>}
    {shows("courses") && courses.length + lessons.length > 0 && <section aria-labelledby="sb-course-title"><h2 id="sb-course-title">Kurse</h2><CourseList courses={courses} onStart={onStartLanguage}><AreaCourseRows courses={lessons} onOpen={onOpenLesson} /></CourseList></section>}
    {shows("training") && <>{narrow && series}<ThinkingPaths workspace={workspace} now={now} onStart={onStartThinking} />
    <section aria-labelledby="sb-between-title">
      <h2 id="sb-between-title">Zwischendurch</h2>
      <div className="sb-between">
        <AlphabetToday workspace={workspace} save={save} now={now} onPatterns={() => onStartThinking("muster", "buchstaben")} />
        <div><KnowledgePause now={now} topicId={status.topicId} /><EverydayPractice workspace={workspace} save={save} now={now} /><ElectronicsToday workspace={workspace} /></div>
      </div>
    </section></>}
  </div>;
}
