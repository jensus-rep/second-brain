"use client";
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Expand, Network } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { parseBlock } from "@/lib/brain/content-blocks";
import { isAllowedDiagram } from "@/lib/brain/diagram";
import { drawDiagram } from "@/lib/brain/diagram-drawing";
import { diagramForm } from "@/lib/brain/diagram-graph";
import type { Drawing } from "@/lib/brain/diagram-marks";
import type { Measure } from "@/lib/brain/diagram-text";
import { drawFigure } from "@/lib/brain/figure-drawing";
import type { Figure } from "@/lib/brain/figure-schema";
import { DiagramViewer, useLightboxEscape } from "./diagram-viewer";
import { DrawingImage } from "./drawing-image";
import { spokenLabels, type SpokenLabel } from "@/lib/brain/drawing-labels";
import { SayButton, useLexicon } from "./spoken";

/** The app draws its diagrams itself; Mermaid only loads for the kinds the app cannot draw. */
export function Diagram({ source }: { source: string }) {
  const form = useMemo(() => isAllowedDiagram(source) ? diagramForm(source) : null, [source]);
  const draw = useCallback<Draw>((width, measure) => drawDiagram(form!, width, measure), [form]);
  return form ? <figure className="diagram-figure" data-own="true"><Drawn draw={draw} label="Diagramm" /></figure> : <MermaidDiagram key={source} source={source} />;
}

/** Knowledge as a picture: a headline, the drawing and what it says. */
export function FigureBlock({ figure }: { figure: Figure }) {
  const draw = useCallback<Draw>((width, measure) => drawFigure(figure, width, measure), [figure]);
  return <figure className="diagram-figure" data-own="true">
    {figure.titel && <p className="drawing-title">{figure.titel}</p>}
    <Drawn draw={draw} label={figure.titel ?? "Schaubild"} />
    {figure.text && <figcaption>{figure.text}</figcaption>}
  </figure>;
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

function Drawn({ draw: drawAt, label }: { draw: Draw; label: string }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [labels, setLabels] = useState<SpokenLabel[]>([]);
  const lexicon = useLexicon();
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let drawn = 0, active = true;
    const draw = (again = false) => {
      const width = Math.floor(frame.clientWidth);
      if (!active || !width || (width === drawn && !again)) return;
      drawn = width;
      const measure = measureIn(getComputedStyle(frame).fontFamily), next = drawAt(width, measure);
      setDrawing(next);
      setLabels(lexicon ? spokenLabels(next, lexicon, measure) : []);
    };
    draw();
    const family = getComputedStyle(frame).fontFamily;
    if (!hasFont(family)) void fontReady(family).then(() => draw(true), () => {});
    const observer = new ResizeObserver(() => draw());
    observer.observe(frame);
    return () => { active = false; observer.disconnect(); };
  }, [drawAt, lexicon]);
  return <div ref={frameRef} className="drawing-frame">
    {drawing && <div className="drawing-sheet" style={{ width: drawing.width }}>
      <Zoomable title={label} preview={<DrawingImage drawing={drawing} label={label} width={drawing.width} />} viewer={<DiagramViewer drawing={drawing} />} />
      {/* What a voice can say lies above the picture; a tap beside it still enlarges the drawing. */}
      {labels.map((item, index) => <SayButton key={index} text={item.text} className="drawing-voice" style={{ left: percent(item.x - 6, drawing.width), top: percent(item.y - 3, drawing.height), width: percent(item.width + 12, drawing.width), height: percent(item.height + 6, drawing.height) }} />)}
    </div>}
  </div>;
}

function Zoomable({ preview, viewer, title = "Diagramm" }: { preview: ReactNode; viewer: ReactNode; title?: string }) {
  const [open, setOpen] = useState(false);
  const zoomRef = useRef<HTMLButtonElement>(null);
  useLightboxEscape(open, () => setOpen(false));
  return <>
    <button ref={zoomRef} type="button" className="diagram-zoom" aria-label={title + " vergrößern"} onClick={() => setOpen(true)}>{preview}<span className="expand-label"><Expand size={16} /></span></button>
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
