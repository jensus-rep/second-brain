import type { CSSProperties } from "react";
import type { Drawing, Mark } from "@/lib/brain/diagram-marks";
import type { BuildPlan } from "@/lib/brain/drawing-motion";

const COLORS = { paper: "#fff", ink: "#111", accent: "#ff6b35" };
/** In a walk through the parts the accent goes with the reader: the current shape carries it, all others give it back. */
const filled = (mark: Extract<Mark, { kind: "path" }>, step: number | undefined) =>
  step !== undefined && mark.part !== undefined && !mark.keep && mark.line && mark.fill && mark.fill !== "ink" ? mark.part === step ? "accent" : "paper" : mark.fill;

type Props = { drawing: Drawing; label?: string; width?: number | string; height?: number | string; plan?: BuildPlan; step?: number };
export function DrawingImage({ drawing, label = "Diagramm", plan, step, ...size }: Props) {
  const place = (mark: Mark) => step === undefined || mark.part === undefined ? undefined : mark.part === step ? "now" : mark.part < step ? "before" : "later";
  const start = (index: number): CSSProperties | undefined => plan && { animationDelay: `${plan.at[index]}ms` };
  return <svg role="img" aria-label={label} className="drawing" viewBox={`0 0 ${drawing.width} ${drawing.height}`} {...size}>
    {drawing.marks.map((mark, index) => {
      const common = { "data-part": mark.part, "data-place": place(mark), opacity: mark.alpha };
      if (mark.kind === "text") return <text key={index} {...common} data-build={plan && "text"} style={start(index)} x={mark.x} y={mark.y} fontSize={mark.size} fontWeight={mark.weight} textAnchor={mark.anchor} fill={COLORS.ink}>{mark.text}</text>;
      const fill = filled(mark, step), width = mark.width ?? 2, drawn = plan && !mark.fill && !mark.dashed;
      return <path key={index} {...common} data-build={plan && (drawn ? "line" : mark.fill === "accent" ? "accent" : "shape")} style={start(index)} pathLength={drawn ? 1 : undefined}
        d={mark.d} fill={fill ? COLORS[fill] : "none"} stroke={mark.line && COLORS[mark.line]} strokeWidth={mark.line && width} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={mark.dashed ? `.1 ${width * 2.6 + 1}` : undefined} />;
    })}
    {/* A point runs along the way that leads to the current part. */}
    {drawing.marks.map((mark, index) => mark.kind === "path" && mark.run && (plan || (step !== undefined && mark.part === step))
      ? <path key={`run-${step}-${index}`} className="drawing-run" style={start(index)} d={mark.d} pathLength={1} fill="none" stroke={COLORS.accent} strokeWidth={13} strokeLinecap="round" /> : null)}
  </svg>;
}
