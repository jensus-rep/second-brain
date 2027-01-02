"use client";

import { Check, ChevronDown, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { FocusPackage } from "@/lib/brain/focus-path";
import { plural } from "@/lib/brain/format";
import { shortTitle } from "@/lib/brain/knowledge-map";
import { EntryPicture } from "./entry-parts";
import { PathState } from "./focus-track";
import { Stage } from "./stage";
import { PageHead, useShell, ViewLink } from "./shell";
import type { FocusState } from "./use-rounds";

export const partOf = ({ part, parts }: FocusPackage) => parts > 1 ? `Teil ${part} von ${parts}` : "";
/** What a package still holds, in the words of its stations. */
const contents = ({ steps, lessons, sections, sets, exercises, cardIds, newCards, questionIds, finished }: FocusPackage) => steps.filter(step => finished || !step.finished).map(step =>
  step.id === "read" ? sections.length === 1 ? "Lesen" : plural(sections.length, "Abschnitt", "Abschnitte") : step.id === "lesson" ? plural(lessons.length, "Lektion", "Lektionen")
    : step.id === "practice" ? plural(sets.length ? sets.reduce((sum, set) => sum + set.exercises, 0) : exercises.length, "Übung", "Übungen")
    : step.id === "cards" ? plural(finished ? cardIds.length : newCards, "Karte", "Karten") : plural(questionIds.length, "Frage", "Fragen")).join(" · ");

function TopicSelect({ focus }: { focus: FocusState }) {
  return <label className="sb-select focus-select"><span className="sr-only">Gebiet des Fokuspfads</span>
    <select value={focus.path.topicId} onChange={event => focus.choose(event.target.value)}>{focus.topics.map(topic => <option key={topic.id} value={topic.id}>{shortTitle(topic.title)}</option>)}</select><ChevronDown size={17} aria-hidden="true" /></label>;
}

/** Heute: where the path stands, and one button into its next package. */
export function FocusCard({ focus }: { focus: FocusState }) {
  const { path } = focus, { next } = path;
  return <section className="focus-card" aria-label="Fokuspfad">
    <header><h2>Fokus</h2><TopicSelect focus={focus} /></header>
    <PathState path={path} />
    {next ? <div className="focus-next">
      <div><small>{next.begun ? "Weiter mit" : "Als Nächstes"}{partOf(next) && ` · ${partOf(next)}`}</small><strong>{next.title}</strong><span>{contents(next)}</span></div>
      <EntryPicture content={next.note.content} fallback={next.title.slice(0, 1)} />
    </div> : <p className="focus-next">{path.packages.length ? "Der ganze Pfad ist geschafft. Du kannst jedes Paket noch einmal durchgehen." : "In diesem Gebiet ist gerade nichts auf dem Pfad."}</p>}
    <div className="sb-round-start">
      {next && <Button className="sb-big" onClick={() => focus.open(next.id)}><Play aria-hidden="true" />{next.begun ? "Weiter" : "Paket starten"} <em>{next.minutes} Min.</em></Button>}
      <ViewLink to={{ view: "focus" }} className="sb-text-button">Ganzer Pfad</ViewLink>
    </div>
  </section>;
}

/** The switch that takes the next package of the path along in the daily package. */
export function FocusSwitch({ focus }: { focus: FocusState }) {
  const { path } = focus;
  if (!path.next && !path.daily) return null;
  return <label className="focus-switch"><Switch checked={path.daily} onCheckedChange={focus.setDaily} aria-label="Fokuspaket mitnehmen" />
    <span><strong>Fokuspaket mitnehmen</strong><small>{shortTitle(path.title)}{path.next && ` · ${path.next.minutes} Min.${path.daily ? "" : " mehr"}`}</small></span></label>;
}

/** The whole path: every package in its stage, each to start, and stages to leave out. */
export function FocusView({ focus }: { focus: FocusState }) {
  const { leave } = useShell(), { path } = focus, { next } = path;
  return <div className="sb-course focus-view">
    <PageHead title="Fokuspfad" back={{ label: "Zurück", onClick: () => leave({ view: "today" }) }} account={false}><TopicSelect focus={focus} /></PageHead>
    <section className="focus-card focus-summary" aria-label="Stand des Fokuspfads">
      <PathState path={path} />
      <div className="sb-round-start">{next && <Button className="sb-big" onClick={() => focus.open(next.id)}><Play aria-hidden="true" />{next.begun ? "Weiter" : "Paket starten"} <em>{next.minutes} Min.</em></Button>}
        <FocusSwitch focus={focus} /></div>
    </section>
    <div className="sb-stages">{path.stages.map(stage => <Stage key={stage.id} title={stage.title} state={stage.skipped ? "ausgelassen" : `${stage.done} von ${stage.packages.length}`} current={path.stages.length === 1 || !!next && stage.packages.includes(next)} className={stage.skipped ? "is-skipped" : undefined}>
      {!stage.skipped && <ol className="sb-way">{stage.packages.map(item => <li key={item.id} className={item.finished ? "is-done" : item === next ? "is-current" : undefined} aria-current={item === next ? "step" : undefined}>
        <span><i>{item.finished && <Check aria-hidden="true" />}</i></span>
        <button type="button" onClick={() => focus.open(item.id)}><span><strong>{item.title}</strong><small>{[partOf(item), contents(item)].filter(Boolean).join(" · ")}</small></span><small>{item.finished ? "geschafft" : `${item.minutes} Min.`}</small></button>
      </li>)}</ol>}
      <button type="button" className="sb-text-button" aria-label={`${stage.title} ${stage.skipped ? "wieder mitnehmen" : "auslassen"}`} onClick={() => focus.skip(stage.id, !stage.skipped)}>{stage.skipped ? "Wieder mitnehmen" : "Stufe auslassen"}</button>
    </Stage>)}</div>
  </div>;
}
