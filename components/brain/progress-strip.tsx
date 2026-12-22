"use client";

import { useState } from "react";
import { Brain, Flame, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { Workspace } from "@/lib/brain/model";
import { REST_DAYS_PER_WEEK, areaProgress, learningStreak, milestones, type DayState } from "@/lib/brain/progress";
import { NextMilestone } from "./thinking";

const DAY_TITLE: Record<DayState, string> = { active: "gelernt", rest: "Ruhetag, die Serie hält", missed: "nicht gelernt", open: "heute noch offen", future: "" };

/** Serie, Woche und nächstes Ziel oben in „Heute“. */
export function ProgressStrip({ workspace, now, onOpenThinking }: { workspace: Workspace; now: number; onOpenThinking: () => void }) {
  const [open, setOpen] = useState(false);
  const streak = learningStreak(workspace, now);
  const { achieved, next, total } = milestones(workspace, now);
  const areas = areaProgress(workspace);
  const status = streak.todayDone ? "Heute gesichert" : streak.current ? "Heute noch offen: ein Tagespaket oder eine Denkrunde" : "Ein Tagespaket oder eine Denkrunde startet deine Serie";
  return <section className="progress-strip" aria-label="Dein Fortschritt">
    <div className="progress-streak">
      <span className={"progress-flame" + (streak.todayDone ? " is-lit" : "")}><Flame size={22} aria-hidden="true" /></span>
      <div><p><strong>{streak.current}</strong> {streak.current === 1 ? "Tag" : "Tage"} in Serie</p>
        <small>{status}{streak.best > streak.current ? ` · Rekord ${streak.best}` : ""}</small></div>
    </div>
    <ol className="progress-week" aria-label="Diese Woche">{streak.week.map(day =>
      <li key={day.date} className={"is-" + day.state} title={DAY_TITLE[day.state] || undefined}><span>{day.label}</span><i aria-label={DAY_TITLE[day.state] || "kommt noch"} /></li>)}</ol>
    <div className="progress-goal">
      {next[0] && <NextMilestone item={next[0]} />}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild><Button variant="outline" size="sm" className="progress-open"><Trophy size={15} aria-hidden="true" />Erfolge {achieved.length}/{total}</Button></SheetTrigger>
        <SheetContent side="right" className="progress-sheet">
          <SheetHeader><SheetTitle>Dein Fortschritt</SheetTitle><SheetDescription>Alles hier wird aus deinem echten Lernstand berechnet.</SheetDescription></SheetHeader>
          <div className="progress-sheet-body">
            <section><h3>Serie</h3>
              <p><strong>{streak.current}</strong> {streak.current === 1 ? "Tag" : "Tage"} · Rekord {streak.best}</p>
              <p className="progress-note">Ein Tag zählt, sobald du ein Tagespaket oder eine Denkrunde abschließt. Bis zu {REST_DAYS_PER_WEEK} einzelne Ruhetage pro Woche unterbrechen die Serie nicht. Diese Woche sind noch {streak.restLeft} frei.</p></section>
            <section><h3>Bereiche</h3><ul className="progress-areas">{areas.map(area => <li key={area.id}>
              <span className="progress-area-label"><span>{area.kind === "thinking" && <Brain size={13} aria-hidden="true" />}{area.title}</span><small>{area.detail}</small></span>
              <Progress value={area.max ? Math.round(area.value / area.max * 100) : 0} aria-label={`${area.title}: ${area.detail}`} /></li>)}</ul>
              <Button variant="ghost" size="sm" onClick={() => { setOpen(false); onOpenThinking(); }}>Zum Denktraining</Button></section>
            <section><h3>Nächste Ziele</h3><div className="progress-next">{next.map(item => <NextMilestone key={item.id} item={item} prefix={false} />)}</div></section>
            <section><h3>Erreicht</h3>{achieved.length ? <ul className="progress-badges">{achieved.map(item => <li key={item.id}><Trophy size={13} aria-hidden="true" />{item.title}</li>)}</ul> : <p className="progress-note">Dein erster Meilenstein wartet.</p>}</section>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  </section>;
}
