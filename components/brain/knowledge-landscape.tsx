"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ChevronRight, List, Map as MapIcon } from "lucide-react";
import type { Workspace } from "@/lib/brain/model";
import { knowledgeMap, layoutAreas, packCircles, shortTitle, type MapFolder } from "@/lib/brain/knowledge-map";

type Box = [number, number, number, number];
const NUMBERS = ["kein", "ein", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"];
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const onActivate = (event: KeyboardEvent, action: () => void) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); action(); } };
const clock = () => performance.now();

function labelLines(title: string, radius: number, unit: number): { lines: string[]; size: number } {
  const words = title.split(/\s+/);
  const lines: string[] = [];
  // "Führung & / Zusammenarbeit": connectors stay on the line before the break.
  for (const word of words) {
    const last = lines.at(-1);
    if (last && (/^(&|und)$/i.test(word) || (last + " " + word).length * 8.6 * unit < radius * 1.5)) lines[lines.length - 1] = last + " " + word;
    else lines.push(word);
  }
  const longest = Math.max(...lines.map(line => line.length));
  return { lines, size: Math.min(16 * unit, radius * 1.8 / (longest * .56)) };
}

export function KnowledgeLandscape({ workspace, actions, onOpenArea }: { workspace: Workspace; actions?: ReactNode; onOpenArea: (topicId: string) => void }) {
  const data = useMemo(() => knowledgeMap(workspace), [workspace]);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoomed, setZoomed] = useState<string | null>(null);
  const [list, setList] = useState(false);
  const [hovered, setHovered] = useState<MapFolder | null>(null);
  const [animated, setAnimated] = useState<Box | null>(null);
  const frame = useRef(0);
  // The drawing uses screen pixels, so the map fills whatever room it gets.
  const width = size.width || 1200, height = size.height || 560;
  const circles = useMemo(() => layoutAreas(data.areas, width, height), [data.areas, width, height]);
  const packs = useMemo(() => data.areas.map((area, index) => packCircles(area.folders.map(folder => Math.max(folder.notes, 2)), circles[index].r)), [data.areas, circles]);
  const zoomIndex = data.areas.findIndex(area => area.id === zoomed);
  const area = data.areas[zoomIndex];

  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => setSize({ width: svg.clientWidth, height: svg.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [data.areas.length, list]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const boxFor = (index: number): Box => {
    if (index < 0) return [0, 0, width, height];
    const circle = circles[index], reach = circle.r * 1.08;
    return [circle.x - reach, circle.y - reach, reach * 2, reach * 2];
  };
  const box = animated ?? boxFor(zoomIndex);
  // One unit of the drawing per screen pixel, so labels keep their size while zooming.
  const unit = size.width ? Math.max(box[2] / size.width, box[3] / size.height) : 1;

  function zoomTo(id: string | null) {
    const from = box, to = boxFor(data.areas.findIndex(item => item.id === id));
    cancelAnimationFrame(frame.current);
    setZoomed(id);
    setHovered(null);
    // The activated circle stops being a button; the drawing keeps the focus so Escape and Tab go on from here.
    svgRef.current?.focus({ preventScroll: true });
    if (reducedMotion()) { setAnimated(null); return; }
    const start = clock();
    const step = (time: number) => {
      const progress = Math.min(1, (time - start) / 480), eased = 1 - Math.pow(1 - progress, 3);
      if (progress >= 1) { setAnimated(null); return; }
      setAnimated(from.map((value, index) => value + (to[index] - value) * eased) as Box);
      frame.current = requestAnimationFrame(step);
    };
    setAnimated(from);
    frame.current = requestAnimationFrame(step);
  }

  const shown = hovered ?? area ?? null;
  const count = data.areas.length;
  return <section className={"atlas-board landscape" + (area ? " is-zoomed" : "")} aria-label="Wissenslandkarte">
    <div className="k-head">
      <h1>{data.notes} {data.notes === 1 ? "Eintrag" : "Einträge"}{count > 0 && `, ${NUMBERS[count] ?? count} ${count === 1 ? "Gebiet" : "Gebiete"}`}</h1>
      {count > 0 && <Button variant="ghost" className="landscape-switch" aria-label={list ? "Landkarte anzeigen" : "Gebiete als Liste anzeigen"} onClick={() => setList(!list)}>
        {list ? <MapIcon size={18} /> : <List size={18} />}<span>{list ? "Karte" : "Liste"}</span>
      </Button>}
      {actions}
    </div>
    {list ? <div className="landscape-list" role="group" aria-label="Alle Gebiete">
      {data.areas.map(item => <button key={item.id} type="button" onClick={() => onOpenArea(item.id)}>
        <span><strong>{item.title}</strong><small>{item.notes} {item.notes === 1 ? "Eintrag" : "Einträge"}{item.cards > 0 && ` · ${item.reviewed} von ${item.cards} Karten wiederholt`}</small></span>
        <ChevronRight size={18} aria-hidden="true" />
      </button>)}
    </div> : count > 0 && <>
      <svg ref={svgRef} className="landscape-map" tabIndex={-1} viewBox={box.join(" ")} role="group" aria-label={area ? area.title : "Alle Gebiete"} onKeyDown={event => { if (event.key === "Escape" && zoomed) zoomTo(null); }}>
        {!zoomed && data.links.map(([a, b]) => <line key={`${a}-${b}`} x1={circles[a].x} y1={circles[a].y} x2={circles[b].x} y2={circles[b].y} className="landscape-link" />)}
        {data.areas.map((item, index) => {
          const circle = circles[index], active = item.id === zoomed;
          const open = () => zoomTo(item.id);
          return <g key={item.id} className={zoomed && !active ? "is-hidden" : undefined} {...(!zoomed ? { role: "button", tabIndex: 0, "aria-label": `${item.title}, ${item.notes} Einträge`, onClick: open, onKeyDown: (event: KeyboardEvent) => onActivate(event, open) } : {})}>
            <circle cx={circle.x} cy={circle.y} r={circle.r} className="landscape-area" strokeWidth={1.5 * unit} />
            {item.folders.map((folder, folderIndex) => {
              const spot = packs[index][folderIndex], x = circle.x + spot.x, y = circle.y + spot.y;
              const share = folder.cards ? folder.reviewed / folder.cards : 0;
              const openFolder = () => onOpenArea(folder.id);
              const label = active && !animated ? labelLines(folder.title, spot.r, unit) : null;
              const tone = share > .45 ? "is-dark" : "";
              return <g key={folder.id} className={tone} {...(active ? { role: "button", tabIndex: 0, "aria-label": `${folder.title}, ${folder.notes} ${folder.notes === 1 ? "Eintrag" : "Einträge"}`, onClick: openFolder, onKeyDown: (event: KeyboardEvent) => onActivate(event, openFolder), onPointerEnter: () => setHovered(folder), onPointerLeave: () => setHovered(null), onFocus: () => setHovered(folder), onBlur: () => setHovered(null) } : {})}>
                <circle cx={x} cy={y} r={spot.r} className="landscape-folder" style={{ fill: `color-mix(in srgb, var(--foreground) ${Math.round(share * 100)}%, var(--k-soft))` }} />
                {label && label.size / unit >= 9.5 ? <>
                  {label.lines.map((line, lineIndex) => <text key={line + lineIndex} x={x} y={y + (lineIndex - (label.lines.length - 1) / 2) * label.size * 1.15 - label.size * .2} fontSize={label.size} className="landscape-label">{line}</text>)}
                  <text x={x} y={y + (label.lines.length - .5) / 2 * label.size * 1.15 + label.size * .95} fontSize={label.size * .88} className="landscape-count">{folder.notes}</text>
                </> : label && <text x={x} y={y + 5 * unit} fontSize={14 * unit} className="landscape-label">{folder.notes}</text>}
                {!zoomed && !animated && spot.r / unit > 13 && <text x={x} y={y + 5 * unit} fontSize={14 * unit} className="landscape-label">{folder.notes}</text>}
              </g>;
            })}
            {!zoomed && !animated && <text x={circle.x} y={circle.y - circle.r - 10 * unit} fontSize={(width < 560 ? 14 : 17) * unit} className="landscape-title">{shortTitle(item.title)}</text>}
          </g>;
        })}
      </svg>
      <div className="landscape-info">
        <p aria-live="polite">{shown ? <><strong>{shown.title}</strong> <span>{shown.cards ? `${shown.reviewed} von ${shown.cards} Karten wiederholt` : "noch keine Karten"}</span></> : <span>{data.reviewed} von {data.cards} Karten wiederholt</span>}</p>
        {area ? <div className="k-actions"><Button variant="outline" onClick={() => zoomTo(null)}>Ganze Karte</Button><Button onClick={() => onOpenArea(area.id)}>Öffnen</Button></div> : <div className="landscape-key" aria-hidden="true">neu<i />wiederholt</div>}
      </div>
    </>}
  </section>;
}
