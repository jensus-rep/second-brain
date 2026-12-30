import type { Figure, PuzzleImage, TileImage } from "@/lib/brain/thinking-core";

const FILL = { leer: "#ffffff", grau: "#9aa3b2", voll: "#1f2633" } as const;
const NAMES = { kreis: "Kreis", quadrat: "Quadrat", dreieck: "Dreieck" } as const;
const FILL_NAMES = { leer: "leer", grau: "grau", voll: "schwarz" } as const;

function positions(count: number): [number, number, number][] {
  if (count === 1) return [[50, 50, 26]];
  if (count === 2) return [[30, 50, 17], [70, 50, 17]];
  return [[50, 30, 14], [29, 68, 14], [71, 68, 14]];
}

function Shape({ shape, x, y, r, fill }: { shape: Figure["shape"]; x: number; y: number; r: number; fill: string }) {
  const common = { fill, stroke: "#1f2633", strokeWidth: 3, strokeLinejoin: "round" as const };
  if (shape === "kreis") return <circle cx={x} cy={y} r={r} {...common} />;
  if (shape === "quadrat") return <rect x={x - r * 0.88} y={y - r * 0.88} width={r * 1.76} height={r * 1.76} {...common} />;
  return <polygon points={`${x},${y - r} ${x + r * 0.95},${y + r * 0.75} ${x - r * 0.95},${y + r * 0.75}`} {...common} />;
}

const SIDE = { oben: [20, 6, 60, 7], rechts: [87, 20, 7, 60], unten: [20, 87, 60, 7], links: [6, 20, 7, 60] } as const;

export function figureLabel(figure: Figure) {
  const base = `${figure.count} × ${NAMES[figure.shape]}, ${FILL_NAMES[figure.fill]}`;
  return figure.side ? `${base}, Markierung ${figure.side}` : base;
}

function Tiles({ image, size }: { image: TileImage; size: number }) {
  const cells = Array.from({ length: 9 }, (_, i) => !!(image.mask & (1 << i)));
  const label = ["Oben", "Mitte", "Unten"].map((row, i) => row + " " +
    (["links", "mittig", "rechts"].filter((_, j) => cells[i * 3 + j]).join(", ") || "frei")).join(". ");
  return <svg viewBox="0 0 100 100" width={size} height={size} className="thinking-figure" role="img" aria-label={label}>
    {cells.map((on, i) => <g key={i} transform={`translate(${20 + i % 3 * 30} ${20 + Math.floor(i / 3) * 30})`}
      fill={on ? "#1f2633" : "#eef0f3"} stroke={on ? "#1f2633" : "#c4c4cc"} strokeWidth={1.5}>
      {image.style === "kreise" ? <circle r={11} /> : image.style === "rauten" ? <path d="M0 -13L13 0 0 13 -13 0Z" />
        : <rect x={-12} y={-12} width={24} height={24} rx={4} />}
    </g>)}
  </svg>;
}

export function FigureSvg({ figure, size = 72 }: { figure: PuzzleImage; size?: number }) {
  if ("mask" in figure) return <Tiles image={figure} size={size} />;
  return <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={figureLabel(figure)} className="thinking-figure">
    {figure.side && <rect x={SIDE[figure.side][0]} y={SIDE[figure.side][1]} width={SIDE[figure.side][2]} height={SIDE[figure.side][3]} rx={3} className="thinking-figure-mark" />}
    {positions(figure.count).map(([x, y, r], index) => <Shape key={index} shape={figure.shape} x={x} y={y} r={r} fill={FILL[figure.fill]} />)}
  </svg>;
}
