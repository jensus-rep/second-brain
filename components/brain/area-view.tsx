"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { areaScope, areaStatus, subjectAreas } from "@/lib/brain/area-practice";
import { areaChain } from "@/lib/brain/content-blocks";
import { formatNumber } from "@/lib/brain/format";
import { areaHistory } from "@/lib/brain/history";
import { areaTopicId } from "@/lib/brain/languages";
import { shortTitle } from "@/lib/brain/knowledge-map";
import type { LearningAction } from "@/lib/brain/learning-resume";
import type { Topic } from "@/lib/brain/model";
import type { AreaTab, Route } from "@/lib/brain/routes";
import { getTopicAncestors } from "@/lib/brain/topics";
import type { AreaCourse } from "@/lib/brain/area-course";
import { AreaCourseView, type AreaCourseActions } from "./area-course";
import { AreaPractice } from "./area-practice";
import { AreaScript } from "./area-script";
import { ChainArea } from "./chain-area";
import { EntryTree } from "./entry-tree";
import { Gallery, galleryTopics } from "./gallery";
import { useKnowledge } from "./knowledge-context";
import { CourseList, CourseView, type StartLanguage } from "./language-course";
import { PageHead, useShell, ViewLink } from "./shell";
import { TimelineView } from "./timeline";
import type { LanguageState } from "./use-rounds";

const TAB_LABELS: Record<AreaTab, string> = { course: "Kurs", entries: "Einträge", practice: "Üben", script: "Skript" };

/**
 * One Gebiet or one language with everything that belongs to it: its entries, practising them and its script.
 * A language and a Gebiet with lessons start with their course, a Gebiet around languages with a way into each of them.
 * The entries are a chain where their order is fixed, a timeline with galleries where they have dates, otherwise folders.
 */
export function AreaView({ root, focusId, tab, languages, lessons, lessonActions, now, saving, onAction, onNewNote, onRead, onStartLanguage }: {
  root: Topic; focusId: string; tab: Route["tab"]; languages: LanguageState; lessons: AreaCourse | undefined; lessonActions: AreaCourseActions; now: number; saving: boolean;
  onAction: (action: LearningAction) => void; onNewNote: () => void; onRead: (scriptId: string, chapterId?: string) => void; onStartLanguage: StartLanguage;
}) {
  const { workspace, status } = useKnowledge()!;
  const { leave, openLibrary } = useShell();
  const { notes, topics } = workspace;
  const chain = useMemo(() => areaChain(notes, topics, root.id)?.chain, [notes, topics, root.id]);
  const timeline = useMemo(() => chain ? null : areaHistory(notes, topics, root.id), [chain, notes, topics, root.id]);
  const galleries = useMemo(() => timeline ? galleryTopics(notes, topics, root.id) : [], [timeline, notes, topics, root.id]);
  // Opened on a folder, the Gebiet starts with that folder's gallery.
  const galleryFor = (id: string) => [id, ...getTopicAncestors(topics, id).map(topic => topic.id)].find(topicId => galleries.some(topic => topic.id === topicId)) ?? "";
  const [galleryId, setGalleryId] = useState(() => galleryFor(focusId));
  const [shownFocus, setShownFocus] = useState(focusId);
  if (focusId !== shownFocus) { setShownFocus(focusId); setGalleryId(galleryFor(focusId)); }
  const gallery = galleries.find(topic => topic.id === galleryId);
  const entries = useMemo(() => { const scope = areaScope(workspace, root.id); return notes.filter(note => !note.archived && scope.has(note.topicId ?? "")).length; }, [workspace, notes, root.id]);
  const { cards, due } = areaStatus(workspace, status, root.id);
  const { courses } = languages, course = courses.find(item => item.topicId === root.id);
  const hasTests = useMemo(() => [...subjectAreas(workspace).values()].includes(root.id), [workspace, root.id]);
  const scripts = (workspace.scripts ?? []).filter(script => script.status === "ready" && areaTopicId(workspace, script.topicId) === root.id);
  const tabs: AreaTab[] = [...(courses.length || lessons ? ["course" as const] : []), ...(entries || !courses.length ? ["entries" as const] : []), ...(cards || hasTests ? ["practice" as const] : []), ...(scripts.length ? ["script" as const] : [])];
  const shown = tab && tabs.includes(tab) ? tab : tabs[0];
  // The first tab needs no address of its own.
  const addressOf = (id: AreaTab): Route["tab"] => id === "course" || id === tabs[0] ? undefined : id;
  return <section className={"area-view" + (shown === "entries" && timeline ? " atlas-board" : "")} aria-label={root.title}>
    <PageHead title={root.title} short={shortTitle(root.title)} back={{ label: "Zurück", onClick: () => leave({ view: "home" }) }} account={false}>
      {/* A timeline needs the height; without other parts of the Gebiet the line would only repeat a number. */}
      {(tabs.length > 1 || !timeline) && entries > 0 && <div className="sb-area-line">
        {tabs.length > 1 && <nav className="sb-tabs" aria-label="Bereich des Gebiets">{tabs.map(id => <ViewLink key={id} to={{ view: "area", topicId: focusId, tab: addressOf(id) }} replace aria-current={id === shown ? "page" : undefined}>{TAB_LABELS[id]}</ViewLink>)}</nav>}
        <p><button type="button" className="sb-text-link" onClick={() => openLibrary({ areaId: root.id })}><b>{formatNumber(entries)}</b> {entries === 1 ? "Eintrag" : "Einträge"}</button>{cards > 0 && <> · <b>{formatNumber(cards)}</b> {cards === 1 ? "Karte" : "Karten"}</>}{due > 0 && <> · <b>{formatNumber(due)}</b> fällig</>}</p>
      </div>}
      <Button variant="outline" size="icon" onClick={onNewNote} aria-label="Neue Notiz" title="Neue Notiz"><Plus aria-hidden="true" /></Button>
    </PageHead>
    {shown === "course" ? lessons ? <AreaCourseView course={lessons} actions={lessonActions} /> : course ? <CourseView course={course} onStart={onStartLanguage} onTick={languages.tick} /> : <CourseList courses={courses} onStart={onStartLanguage} onTick={languages.tick} />
      : shown === "practice" ? <AreaPractice area={root} now={now} saving={saving} onAction={onAction} />
      : shown === "script" ? <AreaScript scripts={scripts} onRead={onRead} />
      : chain ? <ChainArea chain={chain} focusTopicId={focusId} />
      : timeline ? <>
        {galleries.length > 0 && <div className="area-tabs" role="group" aria-label="Ansicht">
          <button type="button" aria-pressed={!gallery} onClick={() => setGalleryId("")}>Zeitstrahl</button>
          {galleries.map(topic => <button key={topic.id} type="button" aria-pressed={gallery?.id === topic.id} onClick={event => { setGalleryId(topic.id); event.currentTarget.scrollIntoView({ block: "nearest", inline: "center" }); }}>{topic.title}</button>)}
        </div>}
        {gallery ? <Gallery key={gallery.id} topic={gallery} /> : <TimelineView history={timeline} standalone />}
      </> : <EntryTree root={root} focusId={focusId} tab={addressOf("entries")} now={now} />}
  </section>;
}
