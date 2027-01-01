"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Plus, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Workspace } from "@/lib/brain/model";
import { formatNumber, plural } from "@/lib/brain/format";
import { knowledgeMap, layoutAreas, packCircles, shortTitle } from "@/lib/brain/knowledge-map";
import { cn } from "@/lib/utils";
import { isDarkShare, shareColor } from "./entry-parts";
import { PathTrack } from "./focus-track";
import { PageHead, ViewLink } from "./shell";
import { playStartScene } from "./start-scene";
import type { FocusPath } from "@/lib/brain/focus-path";

const NUMBERS = ["kein", "ein", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"];

/** The name of a folder in lines that fit its circle; nothing where a word would be too long. */
function nameLines(title: string, radius: number, fontSize: number): string[] {
  const room = Math.floor(radius * 1.62 / (fontSize * .56)), lines: string[] = [];
  for (const word of title.split(" ")) {
    if (word.length > room) return [];
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= room) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word);
  }
  return (lines.length + 1) * fontSize * 1.25 <= radius * 1.3 ? lines : [];
}

/** The two ways into learning: the package of the day and the path through one whole Gebiet. */
function StartWays({ today, path }: { today: { label: string; done: boolean; minutes: number; stations: string[] } | null; path: FocusPath | null }) {
  const next = path?.next;
  if (!today && !next) return null;
  return <nav className="start-ways" aria-label="Lernen">
    {today && <ViewLink to={{ view: "today" }} className="start-way is-main" aria-label={today.label}>
      <span><small>Tagespaket</small><strong>{today.label.replace(/^Heute: /, "")}</strong><span>{today.done ? "Noch eine Runde ist möglich" : today.stations.join(" · ")}</span></span>{!today.done && <em>{today.minutes} Min.</em>}<ChevronRight aria-hidden="true" /></ViewLink>}
    {path && next && <ViewLink to={{ view: "focus", packageId: next.id }} className="start-way" aria-label={`Fokus ${shortTitle(path.title)}: ${next.title}, Paket starten`}>
      <span><small>Fokus · {shortTitle(path.title)}</small><strong>{next.title}</strong><PathTrack path={path} /></span><em>{next.minutes} Min.</em><ChevronRight aria-hidden="true" /></ViewLink>}
  </nav>;
}

/** The start page: every Gebiet is a ground, every folder a circle in it, and each of them opens with one tap. */
export function KnowledgeLandscape({ workspace, today, path, onNewNote, onReady }: {
  workspace: Workspace; today: { label: string; done: boolean; minutes: number; stations: string[] } | null; path: FocusPath | null; onNewNote: () => void;
  onReady: (svg: SVGSVGElement, data: ReturnType<typeof knowledgeMap>) => boolean;
}) {
  const data = useMemo(() => knowledgeMap(workspace), [workspace]);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hovered, setHovered] = useState<{ title: string; notes: number } | null>(null);
  // The drawing uses screen pixels, so the map fills whatever room it gets.
  const width = size.width || 1200, height = size.height || 560;
  const circles = useMemo(() => layoutAreas(data.areas, width, height), [data.areas, width, height]);
  const packs = useMemo(() => data.areas.map((area, index) => packCircles(area.folders.map(folder => Math.max(folder.notes, 2)), circles[index].r)), [data.areas, circles]);
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => setSize({ width: svg.clientWidth, height: svg.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [data.areas.length]);

  const count = data.areas.length;
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (svg && size.width && size.height && onReady(svg, data)) playStartScene(svg, data);
  }, [onReady, size, data]);
  const hover = (target: { title: string; notes: number }) => ({ onPointerEnter: () => setHovered(target), onPointerLeave: () => setHovered(null), onFocus: () => setHovered(target), onBlur: () => setHovered(null) });
  // A dotted way runs from edge to edge, never through a ring.
  const way = (from: number, to: number) => {
    const a = circles[from], b = circles[to], x = b.x - a.x, y = b.y - a.y, length = Math.hypot(x, y) || 1;
    return { x1: a.x + x / length * (a.r + 6), y1: a.y + y / length * (a.r + 6), x2: b.x - x / length * (b.r + 6), y2: b.y - y / length * (b.r + 6) };
  };
  return <section className="atlas-board landscape" aria-label="Wissenslandkarte">
    <PageHead title={plural(data.notes, "Eintrag", "Einträge") + (count > 0 ? `, ${NUMBERS[count] ?? count} ${count === 1 ? "Gebiet" : "Gebiete"}` : "")}>
      <div className="landscape-actions">
        <Button asChild variant="outline" size="icon"><ViewLink to={{ view: "electronics" }} aria-label="Elektronik" title="Elektronik"><Zap aria-hidden="true" /></ViewLink></Button>
        <Button variant="outline" size="icon" aria-label="Neue Notiz" title="Neue Notiz" onClick={onNewNote}><Plus aria-hidden="true" /></Button>
      </div>
    </PageHead>
    {count > 0 && <>
      <div className="landscape-stage"><svg ref={svgRef} className="landscape-map" viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Alle Gebiete"
        onFocusCapture={event => {
          if (event.target.matches(":focus-visible")) {
            for (const animation of event.currentTarget.getAnimations({ subtree: true })) animation.finish();
          }
        }}>
        {data.links.map(([a, b]) => <line key={`${a}-${b}`} {...way(a, b)} className="landscape-link" />)}
        {data.areas.map((area, index) => {
          const circle = circles[index];
          return <g key={area.id}>
            <ViewLink to={{ view: "area", topicId: area.id }} aria-label={`${area.title}, ${plural(area.notes, "Eintrag", "Einträge")}`} {...hover(area)}>
              <circle cx={circle.x} cy={circle.y} r={circle.r} pathLength={1} className="landscape-area" />
              <text x={circle.x} y={circle.y - circle.r - 10} fontSize={width < 560 ? 14 : 17} className="landscape-title">{shortTitle(area.title)}</text>
            </ViewLink>
            {area.folders.map((folder, folderIndex) => {
              const spot = packs[index][folderIndex], x = circle.x + spot.x, y = circle.y + spot.y, share = folder.cards ? folder.reviewed / folder.cards : 0;
              const wideLines = nameLines(folder.title, spot.r, 15), lines = wideLines.length ? wideLines : nameLines(folder.title, spot.r, 13), dark = isDarkShare(share) ? "is-dark" : undefined;
              // Entries directly in the Gebiet lead to the same place as its ring, so the keyboard stops there only once.
              const repeated = folder.id === area.id ? { "aria-hidden": true, tabIndex: -1 } as const : {};
              return <ViewLink key={folder.id} to={{ view: "area", topicId: folder.id }} aria-label={`${folder.title}, ${plural(folder.notes, "Eintrag", "Einträge")}`} {...repeated} {...hover(folder)}>
                <circle cx={x} cy={y} r={spot.r} className="landscape-folder" style={{ fill: shareColor(share) }} />
                {lines.length > 0 && <text x={x} y={y + 5 - lines.length * 9.5} fontSize={lines === wideLines ? 15 : 13} className={dark}>{lines.map((line, i) => <tspan key={i} x={x} dy={i ? 19 : 0}>{line}</tspan>)}</text>}
                {spot.r > 11 && <text x={x} y={lines.length ? y + 7 + lines.length * 9.5 : y + 5} fontSize={width < 560 ? 13 : 15} className={cn(dark, lines.length > 0 && "is-count")}>{folder.notes}</text>}
              </ViewLink>;
            })}
          </g>;
        })}
      </svg></div>
      <div className="landscape-info">
        <p aria-live="polite">{hovered ? <><strong>{hovered.title}</strong> {plural(hovered.notes, "Eintrag", "Einträge")}</> : data.cards > 0 && `${formatNumber(data.reviewed)} von ${formatNumber(data.cards)} Karten wiederholt`}</p>
        {data.cards > 0 && <div className="landscape-key" aria-hidden="true">neu<i />wiederholt</div>}
      </div>
    </>}
    <StartWays today={today} path={path} />
  </section>;
}
