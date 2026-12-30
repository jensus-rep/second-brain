"use client";

import type { ReactNode } from "react";
import type { Drill, Pattern, ThinkingFocus, Workspace } from "@/lib/brain/model";
import { branchLevel, START_LEVEL, thinkingToday } from "@/lib/brain/thinking";
import { BRANCHES } from "@/lib/brain/thinking-tools";
import { plural } from "@/lib/brain/format";
import { ViewLink } from "./shell";

/** What each kind of thinking is about, as one small drawing: black lines, and the accent on the part that is asked for. */
const DRAWINGS: Record<ThinkingFocus, ReactNode> = {
  mix: <><circle cx="18" cy="24" r="11" /><rect x="39" y="13" width="22" height="22" rx="2" /><path d="M71 35l12-22 12 22z" className="is-accent" /></>,
  muster: <><circle cx="16" cy="24" r="6" /><circle cx="41" cy="24" r="9" /><circle cx="76" cy="24" r="13" strokeDasharray="4 5" className="is-accent" /></>,
  logik: <><circle cx="38" cy="24" r="18" /><circle cx="62" cy="24" r="18" /><path d="M50 10.6a18 18 0 0 1 0 26.8a18 18 0 0 1 0-26.8z" className="is-accent is-filled" /></>,
  mathe: <><path d="M12 41h78" /><rect x="20" y="28" width="13" height="13" /><rect x="44" y="19" width="13" height="22" /><rect x="68" y="8" width="13" height="33" className="is-accent" /></>,
  sozial: <><path d="M10 8h44a5 5 0 0 1 5 5v12a5 5 0 0 1-5 5H26l-9 8v-8h-7a5 5 0 0 1-5-5V13a5 5 0 0 1 5-5z" /><path d="M67 17h23a5 5 0 0 1 5 5v11a5 5 0 0 1-5 5h-4v7l-8-7H67a5 5 0 0 1-5-5V22a5 5 0 0 1 5-5z" className="is-accent" /></>,
};
const Drawing = ({ focus }: { focus: ThinkingFocus }) => <svg viewBox="0 0 100 48" aria-hidden="true">{DRAWINGS[focus]}</svg>;

const level = (value: number) => `Stufe ${value.toLocaleString("de-DE")}`;

/** The ways into the thinking training: mixed or one kind only. A tap starts its round, the open one goes on. */
export function ThinkingPaths({ workspace, now, onStart }: { workspace: Workspace; now: number; onStart: (focus: ThinkingFocus, pattern?: Pattern, drill?: Drill) => void }) {
  const { openRound, rounds } = thinkingToday(workspace, now);
  const paths = [{ id: "mix" as ThinkingFocus, title: "Gemischt", value: null as number | null }, ...BRANCHES.map(({ id, title }) => { const { level: value, practised } = branchLevel(workspace.thinking, id); return { id: id as ThinkingFocus, title, value: practised ? value : null }; })];
  return <section aria-labelledby="sb-thinking-title">
    <div className="sb-section-head"><h2 id="sb-thinking-title">Denktraining</h2>
      <p>{rounds > 0 && <span>Heute {plural(rounds, "Runde", "Runden")}</span>}<ViewLink to={{ view: "thinking" }} className="sb-text-button">Stufen und Werkzeuge</ViewLink></p></div>
    <ul className="sb-thinking">{paths.map(({ id, title, value }) => { const open = openRound?.focus === id ? openRound : null, state = open ? `Weiter, ${open.answered} von ${open.total}` : value ? level(value) : id === "mix" ? "Alles im Wechsel" : level(START_LEVEL);
      return <li key={id}><button type="button" className={open ? "is-open" : undefined} onClick={() => onStart(id)} aria-label={`${title}: ${open ? state : `Runde starten, ${state}`}`}>
        <Drawing focus={id} /><span><strong>{title}</strong><small>{state}</small></span>
        {id !== "mix" && <span className="sb-share" aria-hidden="true"><i style={{ width: `${(value ?? START_LEVEL) * 10}%` }} /></span>}
      </button></li>; })}</ul>
      {!openRound && <div className="training-shortcuts">
      <button type="button" onClick={() => onStart("muster", undefined, "bilder")}>
        <strong>Bilder kombinieren</strong><small>6 Regeln bis zur Spiegelung</small>
      </button>
      <button type="button" onClick={() => onStart("mathe", undefined, "schnellrechnen")}>
        <strong>Schnellrechnen</strong><small>6 Strategien im Wechsel</small>
      </button>
    </div>}
  </section>;
}
