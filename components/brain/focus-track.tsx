"use client";

import { plural } from "@/lib/brain/format";
import type { FocusPath } from "@/lib/brain/focus-path";

/** „5 Std. 5 Min.“: what is left of a path. */
export function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return [hours && `${hours} Std.`, (rest || !hours) && `${rest} Min.`].filter(Boolean).join(" ");
}

/** The whole path as one line, a mark for every package. */
export function PathTrack({ path }: { path: FocusPath }) {
  return <span className="sb-way-bar focus-track" role="img" aria-label={`${path.done} von ${path.packages.length} Paketen geschafft`}>{path.stages.filter(stage => !stage.skipped).map(stage =>
    <span key={stage.id} style={{ flexGrow: stage.packages.length }}>{stage.packages.map(item => <i key={item.id} className={item.finished ? "is-done" : item === path.next ? "is-next" : undefined} />)}</span>)}</span>;
}

/** How far the path is and how long the rest takes. */
export const PathState = ({ path }: { path: FocusPath }) => <div className="focus-state"><p><strong>{path.done}</strong> von {plural(path.packages.length, "Paket", "Paketen")}{path.minutes > 0 && <span>noch {duration(path.minutes)}</span>}</p><PathTrack path={path} /></div>;
