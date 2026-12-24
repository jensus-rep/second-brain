"use client";

import { useState } from "react";
import { Brain, Flame, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { SheetTitle } from "@/components/ui/sheet";
import { plural } from "@/lib/brain/format";
import type { Workspace } from "@/lib/brain/model";
import { areaProgress, learningStreak, milestones, type DayState, type Streak } from "@/lib/brain/progress";
import { useShell } from "./shell";
import { SideSheet } from "./side-sheet";
import { NextMilestone } from "./thinking";

const DAY_TITLE: Record<DayState, string> = { active: "gelernt", rest: "Ruhetag", missed: "nicht gelernt", open: "noch offen", future: "" };

/** The current week as seven circles; learned days are filled. */
export function Week({ days }: { days: Streak["week"] }) {
  const label = days.filter(day => DAY_TITLE[day.state]).map(day => `${day.label} ${DAY_TITLE[day.state]}`).join(", ");
  return <span className="sb-week" role="img" aria-label={`Diese Woche: ${label}`}>{days.map(day => <span key={day.date} className={"is-" + day.state}>{day.label}<i /></span>)}</span>;
}

/** The series beside the round; it opens everything reached so far. */
export function SeriesCard({ workspace, now }: { workspace: Workspace; now: number }) {
  const { go } = useShell();
  const [open, setOpen] = useState(false);
  const streak = learningStreak(workspace, now), { achieved, next, total } = milestones(workspace, now), goal = next[0];
  const days = streak.current === 1 ? "Tag" : "Tage";
  return <>
    <button type="button" className="sb-series" aria-haspopup="dialog" aria-label={`${streak.current} ${days} in Serie, Fortschritt ansehen`} onClick={() => setOpen(true)}>
      <span className="sb-series-days"><Flame aria-hidden="true" /><strong>{streak.current}</strong><span>{days} in Serie</span></span>
      <Week days={streak.week} />
      {goal && <span className="sb-goal"><b>{goal.title}</b><span>{goal.current}/{goal.target}</span><span className="sb-share"><i style={{ width: `${goal.current / goal.target * 100}%` }} /></span></span>}
    </button>
    <SideSheet open={open} onOpenChange={setOpen} head={<SheetTitle>Dein Fortschritt</SheetTitle>}>
      <div className="sb-progress">
        <section aria-label="Serie">
          <p className="sb-series-days"><Flame aria-hidden="true" /><strong>{streak.current}</strong><span>{days} in Serie · Rekord {streak.best}</span></p>
          <Week days={streak.week} />
          <p className="sb-hint">Ein Tag zählt mit einer Runde aus „Heute“, einer Sprachrunde oder einer Denkrunde. Diese Woche {streak.restLeft === 1 ? "ist" : "sind"} noch {plural(streak.restLeft, "Ruhetag", "Ruhetage")} frei.</p>
        </section>
        {next.length > 0 && <section aria-labelledby="sb-goals"><h3 id="sb-goals">Nächste Ziele</h3>{next.map(item => <NextMilestone key={item.id} item={item} prefix={false} />)}</section>}
        <section aria-labelledby="sb-areas"><h3 id="sb-areas">Bereiche</h3>
          <ul className="progress-areas">{areaProgress(workspace).map(area => <li key={area.id}>
            <span className="progress-area-label"><span>{area.kind === "thinking" && <Brain size={13} aria-hidden="true" />}{area.title}</span><small>{area.detail}</small></span>
            <Progress value={area.max ? Math.round(area.value / area.max * 100) : 0} aria-label={`${area.title}: ${area.detail}`} />
          </li>)}</ul>
          <Button variant="outline" onClick={() => { setOpen(false); go({ view: "thinking" }); }}>Denktraining</Button>
        </section>
        <section aria-labelledby="sb-reached"><h3 id="sb-reached">Erreicht {achieved.length}/{total}</h3>
          {achieved.length > 0 && <ul className="progress-badges">{achieved.map(item => <li key={item.id}><Trophy size={13} aria-hidden="true" />{item.title}</li>)}</ul>}
        </section>
      </div>
    </SideSheet>
  </>;
}
