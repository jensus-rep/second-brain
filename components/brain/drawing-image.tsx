import type { Drawing } from "@/lib/brain/diagram-marks";

const COLORS = { paper: "#fff", ink: "#111", accent: "#ff6b35" };

export function DrawingImage({ drawing, label = "Diagramm", ...size }: { drawing: Drawing; label?: string; width?: number | string; height?: number | string }) {
  return <svg role="img" aria-label={label} className="drawing" viewBox={`0 0 ${drawing.width} ${drawing.height}`} {...size}>
    {drawing.marks.map((mark, index) => mark.kind === "text"
      ? <text key={index} x={mark.x} y={mark.y} fontSize={mark.size} fontWeight={mark.weight} textAnchor={mark.anchor} fill={COLORS.ink}>{mark.text}</text>
      : <path key={index} d={mark.d} fill={mark.fill ? COLORS[mark.fill] : "none"} stroke={mark.line && COLORS[mark.line]} strokeWidth={mark.line && (mark.width ?? 2)} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={mark.dashed ? `.1 ${(mark.width ?? 2) * 2.6 + 1}` : undefined} />)}
  </svg>;
}
