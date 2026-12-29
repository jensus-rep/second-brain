"use client";
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, Expand, Network, Pause, Play, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { parseBlock } from "@/lib/brain/content-blocks";
import { isAllowedDiagram } from "@/lib/brain/diagram";
import { drawDiagram } from "@/lib/brain/diagram-drawing";
import { diagramForm } from "@/lib/brain/diagram-graph";
import { partCount, type Drawing } from "@/lib/brain/diagram-marks";
import type { Measure } from "@/lib/brain/diagram-text";
import { buildPlan, eased, pairMarks, tweenDrawing, type BuildPlan } from "@/lib/brain/drawing-motion";
import { drawFigure, drawStates } from "@/lib/brain/figure-drawing";
import type { Figure, FigureOf } from "@/lib/brain/figure-schema";
import { DiagramViewer, useLightboxEscape } from "./diagram-viewer";
import { DrawingImage } from "./drawing-image";
import { spokenLabels, type SpokenLabel } from "@/lib/brain/drawing-labels";
import { SayButton, useLexicon } from "./spoken";
import { timelineDetails, type TimelineDetail } from "@/lib/brain/timeline-details";
import { TimelineButtons } from "./timeline-buttons";

/** The app draws its diagrams itself; Mermaid only loads for the kinds the app cannot draw. */
export function Diagram({ source }: { source: string }) {
  const form = useMemo(() => isAllowedDiagram(source) ? diagramForm(source) : null, [source]);
  const draw = useCallback<Draw>((width, measure) => drawDiagram(form!, width, measure), [form]);
  return form ? <figure className="diagram-figure" data-own="true"><Drawn draw={draw} label="Diagramm" source={source} /></figure> : <MermaidDiagram key={source} source={source} />;
}

/** Knowledge as a picture: a headline, the drawing and what it says. */
export function FigureBlock({ figure }: { figure: Figure }) {
  const details = useMemo(() => figure.form === "zeitachse" ? timelineDetails(figure) : undefined, [figure]);
  const draw = useCallback<Draw>((width, measure) => drawFigure(figure, width, measure), [figure]), source = useMemo(() => JSON.stringify(figure), [figure]);
  return <figure className="diagram-figure" data-own="true">
    {figure.form === "wandel" ? <ChangingFigure key={source} figure={figure} source={source} /> : <Drawn draw={draw} title={figure.titel} label={figure.titel ?? "Schaubild"} source={source} details={details} />}
    {figure.text && <figcaption>{figure.text}</figcaption>}
  </figure>;
}

const PLAY_TIME = 1700;
/** One picture in several states: a slider or a row of names moves it from one to the next. */
function ChangingFigure({ figure, source }: { figure: FigureOf<"wandel">; source: string }) {
  const { zustaende: states, regler } = figure, last = states.length - 1, label = figure.titel ?? "Schaubild";
  const [at, setAt] = useState(figure.anfang), [playing, setPlaying] = useState(false);
  const draw = useCallback<Draw>((width, measure) => drawStates(figure, width, measure)[at], [figure, at]);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => { if (at < last) setAt(at + 1); if (at >= last - 1) setPlaying(false); }, PLAY_TIME);
    return () => clearTimeout(timer);
  }, [playing, at, last]);
  const go = (next: number) => { setPlaying(false); setAt(next); };
  const play = () => { if (playing) { setPlaying(false); return; } setAt(at === last ? 0 : at + 1); setPlaying(at === last || at + 1 < last); };
  return <>
    {figure.titel && <p className="drawing-title">{figure.titel}</p>}
    <Drawn draw={draw} label={label} source={source} changing />
    <div className="figure-change">
      <button type="button" className="figure-round" aria-label={playing ? "Anhalten" : "Abspielen"} data-active={playing || undefined} onClick={play}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
      {regler ? <label className="figure-slider"><span>{regler}<b>{states[at].name}</b></span>
        <input type="range" min={0} max={last} step={1} value={at} aria-valuetext={states[at].name} style={{ "--share": `${at / last * 100}%`, "--steps": last } as CSSProperties} onChange={event => go(Number(event.target.value))} /></label>
        : <div className="figure-states" role="group" aria-label={label}>{states.map((state, index) => <button key={index} type="button" aria-pressed={index === at} onClick={() => go(index)}>{state.name}</button>)}</div>}
    </div>
    {/* All texts lie in one place, so the page keeps its height. */}
    {states.some(state => state.text) && <div className="figure-says" aria-live="polite">{states.map((state, index) => <p key={index} aria-hidden={index !== at} data-shown={index === at || undefined}>{state.text}</p>)}</div>}
  </>;
}

const percent = (value: number, whole: number) => `${value / whole * 100}%`;
type Draw = (width: number, measure: Measure) => Drawing;
const widths = new Map<string, number>();
let canvas: CanvasRenderingContext2D | null = null;
/** Measures with the font of the page; the widths repeat a lot between diagrams. */
function measureIn(family: string): Measure {
  canvas ??= document.createElement("canvas").getContext("2d");
  return (text, size, weight) => {
    const key = `${family}|${weight}|${size}|${text}`, known = widths.get(key);
    if (known !== undefined) return known;
    if (!canvas) return text.length * size * .56;
    canvas.font = `${weight} ${size}px ${family}`;
    const width = canvas.measureText(text).width;
    if (widths.size > 20000) widths.clear();
    widths.set(key, width);
    return width;
  };
}

const WEIGHTS = ["400", "600", "700"];
const hasFont = (family: string) => WEIGHTS.every(weight => document.fonts.check(`${weight} 17px ${family}`));
/** Text measured before the font has arrived would not fit its boxes. */
async function fontReady(family: string) {
  if (hasFont(family)) return;
  await Promise.all(WEIGHTS.map(weight => document.fonts.load(`${weight} 17px ${family}`)));
  widths.clear();
}

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Figures that have built themselves up since the app was opened; coming back shows them at once. */
const built = new Set<string>();
const CHANGE_TIME = 520;

function Drawn({ draw: drawAt, label, title, source, details, changing = false }: { draw: Draw; label: string; title?: string; source: string; details?: (TimelineDetail | undefined)[]; changing?: boolean }) {
  const frameRef = useRef<HTMLDivElement>(null), shownRef = useRef<{ drawing: Drawing; width: number } | null>(null);
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [phase, setPhase] = useState<"wait" | "build" | "done">(() => typeof window !== "undefined" && (built.has(source) || still() || !("IntersectionObserver" in window)) ? "done" : "wait");
  const [step, setStep] = useState<number | null>(null);
  const [labels, setLabels] = useState<SpokenLabel[]>([]);
  const lexicon = useLexicon();
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let drawn = 0, active = true, moving = 0;
    const draw = (again = false) => {
      const width = Math.floor(frame.clientWidth);
      if (!active || !width || (width === drawn && !again)) return;
      drawn = width;
      const measure = measureIn(getComputedStyle(frame).fontFamily), next = drawAt(width, measure);
      cancelAnimationFrame(moving);
      const before = shownRef.current;
      const show = (drawing: Drawing) => { shownRef.current = { drawing, width }; setDrawing(drawing); };
      if (changing && before?.width === width && !again && !still()) {
        const pairs = pairMarks(before.drawing.marks, next.marks), start = performance.now();
        const move = (now: number) => { const time = Math.min(1, Math.max(0, now - start) / CHANGE_TIME); show(tweenDrawing(before.drawing, next, eased(time), pairs)); if (time < 1) moving = requestAnimationFrame(move); };
        moving = requestAnimationFrame(move);
      } else show(next);
      setLabels(lexicon ? spokenLabels(next, lexicon, measure) : []);
    };
    draw();
    const family = getComputedStyle(frame).fontFamily;
    if (!hasFont(family)) void fontReady(family).then(() => draw(true), () => {});
    const observer = new ResizeObserver(() => draw());
    observer.observe(frame);
    return () => { active = false; cancelAnimationFrame(moving); observer.disconnect(); };
  }, [drawAt, lexicon, changing]);

  const ready = !!drawing;
  // The drawing builds itself up once it can be seen.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!ready || !frame || phase !== "wait") return;
    // Even a small fraction of a long flowchart can fill the whole screen.
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { observer.disconnect(); built.add(source); setPhase("build"); } });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [ready, source, phase]);
  const plan = useMemo<BuildPlan | undefined>(() => phase === "build" && drawing ? buildPlan(drawing) : undefined, [phase, drawing]);
  useEffect(() => { if (!plan) return; const timer = setTimeout(() => setPhase("done"), plan.end + 60); return () => clearTimeout(timer); }, [plan]);

  const count = drawing && !changing ? partCount(drawing.marks) : 0, now = step === null ? undefined : Math.min(step, count - 1);
  const go = (next: number | null) => setStep(next !== null && next >= count ? null : next);
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const viewport = frame?.querySelector<HTMLElement>(".drawing-window");
    if (now === undefined || !frame || !viewport) return;
    const reveal = () => {
      // The first mark can be a long incoming arrow. Follow the actual label instead.
      const labels = viewport.querySelectorAll('text[data-place="now"]');
      const marks = labels.length ? labels : viewport.querySelectorAll('[data-place="now"]');
      if (!marks.length) return;
      if (viewport.scrollHeight <= viewport.clientHeight + 1) {
        const stage = viewport.parentElement;
        const target = stage && stage.clientHeight <= innerHeight * .7 ? stage : marks[0];
        target.scrollIntoView({ block: "nearest" });
        return;
      }
      const bounds = Array.from(marks, mark => mark.getBoundingClientRect());
      const top = Math.min(...bounds.map(box => box.top)), bottom = Math.max(...bounds.map(box => box.bottom));
      const space = Math.max(12, (viewport.clientHeight - (bottom - top)) / 2);
      viewport.scrollTop += top - viewport.getBoundingClientRect().top - space;
      frame.querySelector(".drawing-stage")?.scrollIntoView({ block: "center" });
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [now, drawing]);
  const tap = (event: MouseEvent) => {
    const part = Number((event.target as Element).closest("[data-part]")?.getAttribute("data-part") ?? NaN);
    go(Number.isNaN(part) || part === now ? now! + 1 : part);
  };
  const walk = count > 2 && now === undefined && <button type="button" className="figure-round" aria-label="Schritt für Schritt" title="Schritt für Schritt" onClick={() => { setPhase("done"); setStep(0); }}><Play size={18} /></button>;
  const interactive = now === undefined && !!details && details.some(Boolean);
  const speechInCards = interactive && lexicon && details.every(item => item?.language === lexicon.language);
  const preview = drawing && <DrawingImage drawing={drawing} label={label} width={drawing.width} plan={plan} step={now} />;
  return <div ref={frameRef} className="drawing-frame" data-phase={phase} data-changing={changing || undefined} data-walk={now !== undefined || undefined}>
    {title && <div className="drawing-head"><p className="drawing-title">{title}</p>{walk}</div>}
    {interactive && <div className="timeline-hint">{details.every(Boolean) ? "Station antippen und mehr erfahren" : "Markierte Stationen antippen"}</div>}
    <div className="drawing-stage">
      {drawing && <div className="drawing-window"><div className="drawing-sheet" style={{ width: drawing.width }}>
        {interactive && details.every(Boolean) ? preview : <Zoomable title={label} onTap={now === undefined ? undefined : tap} preview={preview} viewer={<DiagramViewer drawing={drawing} />} />}
        {interactive && <TimelineButtons drawing={drawing} details={details} />}
        {/* Illustrated language cards have their own playback button. */}
        {!speechInCards &&
          labels.map((item, index) => <SayButton key={index} text={item.text} className="drawing-voice" style={{ left: percent(item.x - 6, drawing.width), top: percent(item.y - 3, drawing.height), width: percent(item.width + 12, drawing.width), height: percent(item.height + 6, drawing.height) }} />)}
      </div></div>}
      {!title && walk && <div className="drawing-foot">{walk}</div>}
      {now !== undefined && <div className="figure-walk" role="group" aria-label="Schritt für Schritt">
        <button type="button" className="figure-round" aria-label="Zurück" disabled={!now} onClick={() => go(now - 1)}><ChevronLeft size={20} /></button>
        {count <= 12 && <span className="figure-dots" aria-hidden="true">{Array.from({ length: count }, (_, index) => <i key={index} data-place={index === now ? "now" : index < now ? "before" : undefined} />)}</span>}
        <span className="figure-count" aria-live="polite"><span className="sr-only">Schritt </span>{now + 1} von {count}</span>
        <button type="button" className="figure-round" aria-label={now === count - 1 ? "Alles zeigen" : "Weiter"} data-active="true" onClick={() => go(now + 1)}>{now === count - 1 ? <Check size={20} /> : <ChevronRight size={20} />}</button>
        <button type="button" className="figure-round is-quiet" aria-label="Beenden" onClick={() => go(null)}><X size={18} /></button>
      </div>}
    </div>
  </div>;
}

function Zoomable({ preview, viewer, title = "Diagramm", onTap }: { preview: ReactNode; viewer: ReactNode; title?: string; onTap?: (event: MouseEvent) => void }) {
  const [open, setOpen] = useState(false);
  const zoomRef = useRef<HTMLButtonElement>(null);
  useLightboxEscape(open, () => setOpen(false));
  return <>
    <button ref={zoomRef} type="button" className="diagram-zoom" aria-label={onTap ? "Nächster Schritt" : title + " vergrößern"} onClick={onTap ?? (() => setOpen(true))}>{preview}{!onTap && <span className="expand-label"><Expand size={16} /></span>}</button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="lightbox diagram-lightbox zoom-lightbox" onCloseAutoFocus={event => { event.preventDefault(); zoomRef.current?.focus(); }}><DialogTitle className="zoom-lightbox-title">{title}</DialogTitle><DialogDescription className="sr-only">Mit zwei Fingern oder den Zoomtasten vergrößern und durch Ziehen verschieben. Mit Escape schließen.</DialogDescription>{viewer}</DialogContent></Dialog>
  </>;
}

const THUMB_WIDTH = 380;
/** A figure as a small picture: the whole drawing, fitted into its frame. */
export const FigureThumb = memo(function FigureThumb({ source, figure }: { source?: string; figure?: Figure }) {
  const frameRef = useRef<HTMLSpanElement>(null);
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  useEffect(() => {
    const parsed = source ? parseBlock("schaubild", source) : null, shown = figure ?? (parsed?.ok ? parsed.data as Figure : null), frame = frameRef.current;
    if (!shown || !frame) return;
    let active = true;
    const family = getComputedStyle(frame).fontFamily;
    const draw = () => { if (active) setDrawing(drawFigure(shown, THUMB_WIDTH, measureIn(family))); };
    void fontReady(family).then(draw, draw);
    return () => { active = false; };
  }, [source, figure]);
  return <span ref={frameRef} className="figure-thumb" aria-hidden="true">{drawing && <DrawingImage drawing={drawing} width="100%" height="100%" />}</span>;
});

let renderQueue: Promise<unknown> = Promise.resolve();
function MermaidDiagram({ source }: { source: string }) {
  const elementId = "diagram-" + useId().replace(/[^a-z0-9]/gi, "");
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    const job = async () => {
      try {
        if (!isAllowedDiagram(source)) throw new Error("Bitte ein eigenständiges Ablaufdiagramm, Sequenzdiagramm oder eine Mindmap verwenden.");
        const [{ default: mermaid }, { default: DOMPurify }] = await Promise.all([import("mermaid"), import("dompurify")]);
        if (cancelled) return;
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict", htmlLabels: false, suppressErrorRendering: true, theme: "base", look: "classic", themeCSS: ".node rect, rect.actor { rx: 14px; ry: 14px; } .node rect, .node polygon, .node circle, .node path, rect.actor { filter: none; stroke-width: 2px; }", fontFamily: "Segoe UI, sans-serif", themeVariables: { primaryColor: "#ffffff", primaryTextColor: "#111111", primaryBorderColor: "#111111", secondaryColor: "#ffffff", secondaryTextColor: "#111111", secondaryBorderColor: "#111111", lineColor: "#111111", tertiaryColor: "#ffffff", tertiaryTextColor: "#111111", tertiaryBorderColor: "#111111", noteBkgColor: "#ff6b35", noteBorderColor: "#111111", noteTextColor: "#111111", background: "#ffffff" }, flowchart: { htmlLabels: false, useMaxWidth: true }, maxTextSize: 12000, maxEdges: 150 });
        const { svg: raw } = await mermaid.render(elementId, source);
        const clean = DOMPurify.sanitize(raw, { USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ["foreignObject", "script", "a", "image"], FORBID_ATTR: ["href", "xlink:href"] });
        // Mermaid uses percentage dimensions for inline SVG. An SVG loaded as an
        // image needs intrinsic dimensions, especially in mobile WebKit.
        const document = new DOMParser().parseFromString(clean, "image/svg+xml");
        const root = document.documentElement;
        const bounds = root.getAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number);
        if (root.localName !== "svg" || !bounds || bounds.length !== 4 || !bounds.every(Number.isFinite) || bounds[2] <= 0 || bounds[3] <= 0) throw new Error("Invalid diagram dimensions");
        root.setAttribute("width", String(bounds[2]));
        root.setAttribute("height", String(bounds[3]));
        root.setAttribute("preserveAspectRatio", "xMidYMid meet");
        root.removeAttribute("style");
        if (!cancelled) setSvg("data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(root)));
      } catch { if (!cancelled) setError("Das Diagramm konnte nicht dargestellt werden. Prüfe die Schreibweise in der Bearbeitung."); }
    };
    renderQueue = renderQueue.then(job, job);
    return () => { cancelled = true; };
  }, [source, elementId]);
  return <figure className="diagram-figure">
    {error ? <div className="diagram-error"><Network size={20} /><p>{error}</p><details><summary>Diagrammtext anzeigen</summary><pre>{source}</pre></details></div>
      : svg ? <Zoomable preview={<img src={svg} alt="Diagramm" />} viewer={<DiagramViewer src={svg} />} />
        : <div className="diagram-loading" role="status">Diagramm wird aufgebaut …</div>}
  </figure>;
}
