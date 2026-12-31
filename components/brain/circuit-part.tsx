import { memo, useMemo, type ReactNode } from "react";
import { formatValue, LED_COLORS, ledColor, partLevel, partValue, PART_INFO, turned, type Circuit, type LedColor, type Part, type Point } from "@/lib/brain/circuit";
import { ntcCelsius } from "@/lib/brain/circuit-simulation";
import { ringsOf } from "@/lib/brain/electronics-drills";
import { DISPLAY, LEAN, NAME_ABOVE } from "./circuit-solid/measure";
import { SolidPicture } from "./circuit-solid/solid-picture";

// Every part is drawn twice: as it looks on the table and as its symbol in a circuit diagram. On the table a solid
// model usually takes the place of the drawing, see circuit-solid. All share their terminals. What moves or glows follows CSS variables that the board sets.

/** Drawing units per grid step; the pearls on the wires keep the same distance. */
export const STEP = 24;
const INK = "#17181c", ACCENT = "var(--accent-line)", PAPER = "#fff", SHADE = "#ececf0", METAL = "#c9cad2";
export const LED_LIGHT: Record<LedColor, string> = { rot: "#f0312b", gelb: "#f5b700", gruen: "#1faa59", blau: "#2f6bff", weiss: "#ffe9b8" };
const RINGS = ["#17181c", "#7a4a22", "#d3311f", "#f07c1c", "#f3c614", "#2f8f46", "#2d62c4", "#7d4bb3", "#8b8d94", "#ffffff"], GOLD = "#c2992a";

/** How far the body reaches from the centre, so the leads end at it: table look, symbol. */
const REACH: Partial<Record<Part["kind"], [number, number]>> = {
  batterie: [40, 5], wechselquelle: [25, 25], schalter: [24, 24], taster: [22, 16], widerstand: [30, 26], ldr: [21, 26], ntc: [15, 26], lampe: [23, 22], led: [18, 13], motor: [25, 23],
  summer: [21, 16], kondensator: [23, 5], spule: [31, 28], diode: [22, 12], sicherung: [28, 26], voltmeter: [29, 23], amperemeter: [29, 23],
};
/** From every terminal to the body, in drawing units around the centre of an unturned part. */
export function leadsOf(part: Part, symbols: boolean): Point[][] {
  if (part.kind === "umschalter") return [[[-48, 0], [-24, 0]], [[48, -24], [24, -24]], [[48, 24], [24, 24]]];
  if (part.kind === "poti") return [[[-48, 0], [symbols ? -26 : -22, 0]], [[48, 0], [symbols ? 26 : 22, 0]], [[0, -48], [0, symbols ? -9 : -22]]];
  if (part.kind === "npn") return symbols ? [[[-48, 0], [-10, 0]], [[0, -48], [0, -18], [-10, -7]], [[0, 48], [0, 18], [-10, 7]]] : [[[-48, 0], [-17, 0]], [[0, -48], [0, -20]], [[0, 48], [0, 20]]];
  const reach = REACH[part.kind]![symbols ? 1 : 0];
  return [[[-48, 0], [-reach, 0]], [[48, 0], [reach, 0]]];
}
export const partTransform = ({ x, y, turn }: Pick<Part, "x" | "y" | "turn">) => `translate(${x * STEP} ${y * STEP}) rotate(${turn % 4 * 90})${turn >= 4 ? " scale(-1 1)" : ""}`;

/** Text inside a turned part that still stands upright. */
function Upright({ part, x = 0, y = 0, children }: { part: Part; x?: number; y?: number; children: ReactNode }) {
  return <g transform={`translate(${x} ${y})${part.turn >= 4 ? " scale(-1 1)" : ""} rotate(${-(part.turn % 4) * 90})`}>{children}</g>;
}
const Word = ({ part, x, y, size = 13, fill = INK, live, children }: { part: Part; x?: number; y?: number; size?: number; fill?: string; live?: string; children?: ReactNode }) =>
  <Upright part={part} x={x} y={y}><text className="cp-word" fontSize={size} fill={fill} dy=".35em" data-live={live}>{children}</text></Upright>;
const line = { fill: "none", stroke: INK, strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const solid = { fill: PAPER, stroke: INK, strokeWidth: 3, strokeLinejoin: "round" } as const;

function Lever({ part, reach, angle }: { part: Part; reach: number; angle: number }) {
  return <g className="cp-lever" style={{ transform: `rotate(${angle}deg)`, transformOrigin: "-24px 0" }}>
    <line x1={-24} y1={0} x2={reach - 24} y2={0} {...line} strokeWidth={5} /><circle cx={reach - 24} r={7} fill={part.kind === "umschalter" || part.on ? ACCENT : PAPER} stroke={INK} strokeWidth={3} />
  </g>;
}

/** A capacitor fills from below, however it is turned. */
const RISES = [["Y", "50% 100%"], ["X", "100% 50%"], ["Y", "50% 0%"], ["X", "0% 50%"]].map(([axis, transformOrigin]) => ({ transform: `scale${axis}(var(--fill, 0))`, transformOrigin }));
function table(part: Part): ReactNode {
  switch (part.kind) {
    case "batterie": return <>
      <rect x={-40} y={-8} width={8} height={16} rx={2} fill={METAL} stroke={INK} strokeWidth={3} /><rect x={-34} y={-18} width={74} height={36} rx={7} fill={INK} stroke={INK} strokeWidth={3} />
      <path d="M-27-18H-12V18H-27a7 7 0 0 1-7-7V-11a7 7 0 0 1 7-7z" fill={ACCENT} /><Word part={part} x={-23} size={19}>+</Word><Word part={part} x={12} size={formatValue(part).length > 3 ? 12 : 15} fill={PAPER}>{formatValue(part)}</Word></>;
    case "wechselquelle": return <><circle r={25} {...solid} /><path d="M-14 0c4-13 10-13 14 0s10 13 14 0" {...line} /><g className="cp-spin"><circle cy={-25} r={5} fill={ACCENT} stroke={INK} strokeWidth={2.5} /></g></>;
    case "schalter": return <><rect x={-32} y={-13} width={64} height={26} rx={9} fill={SHADE} /><circle cx={-24} r={5} fill={INK} /><circle cx={24} r={5} fill={INK} /><Lever part={part} reach={48} angle={part.on ? 0 : -32} /></>;
    case "taster": return <><rect x={-22} y={-22} width={44} height={44} rx={9} fill={SHADE} stroke={INK} strokeWidth={3} /><circle className="cp-cap" r={13} fill={ACCENT} stroke={INK} strokeWidth={3} style={{ transform: `scale(${part.on ? 0.8 : 1})` }} /></>;
    case "umschalter": return <><rect x={-33} y={-33} width={66} height={66} rx={12} fill={SHADE} /><circle cx={-24} r={5} fill={INK} /><circle cx={24} cy={-24} r={5} fill={INK} /><circle cx={24} cy={24} r={5} fill={INK} /><Lever part={part} reach={53.7} angle={part.on ? 26.57 : -26.57} /></>;
    case "widerstand": { const rings = ringsOf(partValue(part)); return <><path d="M-24-12c5 0 7 3 11 3h26c4 0 6-3 11-3a6 6 0 0 1 6 6V6a6 6 0 0 1-6 6c-5 0-7-3-11-3h-26c-4 0-6 3-11 3a6 6 0 0 1-6-6V-6a6 6 0 0 1 6-6z" fill="#f4e4cd" stroke={INK} strokeWidth={3} />
      {rings.map((ring, i) => <rect key={i} x={[-23, -10, -1][i]} y={i ? -7.5 : -10} width={5} height={i ? 15 : 20} fill={RINGS[ring]} stroke={ring === 9 ? INK : "none"} strokeWidth={0.8} />)}<rect x={17.5} y={-10} width={4.5} height={20} fill={GOLD} /></>; }
    case "poti": return <><circle r={22} {...solid} /><path d="M-11.3 11.3A16 16 0 1 1 11.3 11.3" {...line} stroke={METAL} strokeWidth={4} /><g className="cp-lever" style={{ transform: `rotate(${partLevel(part) * 270 - 135}deg)` }}><line y2={-14} {...line} stroke={ACCENT} strokeWidth={5} /></g><circle r={4} fill={INK} /></>;
    case "ldr": return <><circle r={21} fill={`color-mix(in srgb, #ffd34d ${Math.round(partLevel(part) * 85)}%, #d9dae0)`} stroke={INK} strokeWidth={3} /><path d="M-11-9H9a3 3 0 0 1 0 6H-8a3 3 0 0 0 0 6H9a3 3 0 0 1 0 6H-11" {...line} strokeWidth={2.5} /></>;
    case "ntc": return <><circle r={15} fill={`color-mix(in srgb, ${"#ff6b35"} ${Math.round(partLevel(part) * 100)}%, #4d7dd8)`} stroke={INK} strokeWidth={3} /><path d="M-5-5a8 8 0 0 1 5-3" {...line} stroke={PAPER} strokeWidth={2.5} /></>;
    case "lampe": return <><circle className="cp-halo" r={58} fill="url(#cp-warm)" /><circle r={23} {...solid} /><circle className="cp-glow" r={21.5} fill="#ffb648" /><path className="cp-wire" d="M-23 0H-13l4-9 6 18 6-18 6 18 4-9H23" {...line} strokeWidth={2.5} /></>;
    case "led": { const light = LED_LIGHT[ledColor(part)]; return <><circle className="cp-halo" r={50} fill={`url(#cp-${ledColor(part)})`} /><path d="M12.7-12.7a18 18 0 1 0 0 25.4z" fill={`color-mix(in srgb, ${light} 28%, #fff)`} stroke={INK} strokeWidth={3} strokeLinejoin="round" /><path className="cp-glow" d="M11.2-11.8a16.4 16.4 0 1 0 0 23.6z" fill={light} /><path d="M-10-3a10 10 0 0 1 6-7" {...line} stroke={PAPER} strokeWidth={2.5} /></>; }
    case "motor": return <><circle r={25} fill={INK} /><g className="cp-spin">{[0, 120, 240].map(angle => <path key={angle} transform={`rotate(${angle})`} d="M0 0C-9-6-8-19 0-21 5-15 5-6 0 0z" fill={PAPER} />)}</g><circle r={5} fill={ACCENT} /></>;
    case "summer": return <><circle r={21} fill={INK} /><circle r={6} fill={METAL} /><g className="cp-waves"><path d="M-9-29a30 30 0 0 1 18 0M-13-37a40 40 0 0 1 26 0" {...line} stroke={ACCENT} /></g></>;
    case "kondensator": return <><rect x={-23} y={-17} width={46} height={34} rx={6} {...solid} /><rect className="cp-fill" style={RISES[part.turn % 4]} x={-21} y={-15} width={42} height={30} rx={4.5} fill={ACCENT} /><path d="M-23-10V10M23-10V10" {...line} strokeWidth={5} /></>;
    case "spule": return <><rect className="cp-field" x={-40} y={-25} width={80} height={50} rx={25} fill="none" stroke={ACCENT} strokeWidth={3} strokeDasharray="7 7" /><rect x={-31} y={-7} width={62} height={14} rx={4} fill={METAL} stroke={INK} strokeWidth={3} />{[-21, -10.5, 0, 10.5, 21].map(x => <path key={x} d={`M${x - 3}-14 L${x + 3} 14`} {...line} stroke="#c96a2b" strokeWidth={6} />)}</>;
    case "diode": return <><rect x={-22} y={-11} width={44} height={22} rx={5} fill={INK} /><rect x={10} y={-11} width={6} height={22} fill={PAPER} /></>;
    case "npn": return <><path d="M-17-13a21 21 0 1 1 0 26z" fill={INK} stroke={INK} strokeWidth={3} strokeLinejoin="round" /><path className="cp-glow" d="M1-15V15" {...line} stroke={ACCENT} strokeWidth={5} /><Word part={part} x={-9} size={10} fill={PAPER}>B</Word><Word part={part} x={11} y={-10} size={10} fill={PAPER}>C</Word><Word part={part} x={11} y={10} size={10} fill={PAPER}>E</Word></>;
    case "sicherung": return <><rect x={-28} y={-10} width={56} height={20} rx={4} {...solid} /><path className="cp-wire" d="M-16 0c5-6 9-6 16 0s11 6 16 0" {...line} strokeWidth={2.5} /><rect x={-28} y={-10} width={12} height={20} rx={3} fill={METAL} stroke={INK} strokeWidth={3} /><rect x={16} y={-10} width={12} height={20} rx={3} fill={METAL} stroke={INK} strokeWidth={3} /></>;
    case "voltmeter": case "amperemeter": return <><rect x={-29} y={-29} width={58} height={58} rx={12} fill={INK} /><Upright part={part}><rect x={-23} y={-19} width={46} height={22} rx={5} fill="#fff1ea" /></Upright><Display part={part} /></>;
  }
}
/** The number of a meter stays level, however the meter is turned. */
const Display = ({ part }: { part: Part }) => <Upright part={part}><text className="cp-word" y={-8} dy=".35em" fontSize={11.5} fill={INK} data-live="display" /><text className="cp-word" y={15} dy=".35em" fontSize={15} fill={ACCENT}>{part.kind === "voltmeter" ? "V" : "A"}</text></Upright>;
const Box = () => <rect x={-26} y={-9} width={52} height={18} {...solid} />;
const Arrow = ({ from: [ax, ay], to: [bx, by] }: { from: Point; to: Point }) => { const a = Math.atan2(by - ay, bx - ax), wing = (turn: number) => `${bx - 7 * Math.cos(a + turn)} ${by - 7 * Math.sin(a + turn)}`; return <path d={`M${ax} ${ay}L${bx} ${by}M${wing(0.5)}L${bx} ${by}L${wing(-0.5)}`} {...line} strokeWidth={2} />; };

function symbol(part: Part): ReactNode {
  switch (part.kind) {
    case "batterie": return <><path d="M-5-19V19" {...line} /><path d="M5-10V10" {...line} strokeWidth={6} strokeLinecap="butt" /><Word part={part} x={-15} y={-14} size={15}>+</Word></>;
    case "wechselquelle": return <><circle r={25} {...solid} /><path d="M-13 0c4-12 9-12 13 0s9 12 13 0" {...line} /></>;
    case "schalter": return <><circle cx={-24} r={3.5} fill={INK} /><circle cx={24} r={3.5} fill={INK} /><line className="cp-lever" x1={-24} x2={24} {...line} style={{ transform: `rotate(${part.on ? 0 : -28}deg)`, transformOrigin: "-24px 0" }} /></>;
    case "taster": return <g className="cp-cap" style={{ transform: `translateY(${part.on ? 0 : -9}px)` }}><path d="M-18-2H18M0-2V-17M-7-17H7" {...line} /></g>;
    case "umschalter": return <><circle cx={-24} r={3.5} fill={INK} /><circle cx={24} cy={-24} r={3.5} fill={INK} /><circle cx={24} cy={24} r={3.5} fill={INK} /><line className="cp-lever" x1={-24} x2={29} {...line} style={{ transform: `rotate(${part.on ? 26.57 : -26.57}deg)`, transformOrigin: "-24px 0" }} /></>;
    case "widerstand": return <Box />;
    case "poti": return <><Box /><Arrow from={[0, -24]} to={[0, -10]} /></>;
    case "ldr": return <><Box /><Arrow from={[-20, -30]} to={[-9, -14]} /><Arrow from={[-6, -30]} to={[5, -14]} /></>;
    case "ntc": return <><Box /><path d="M-24 17H-15L17-17" {...line} strokeWidth={2} /><Word part={part} x={26} y={-19} size={13}>ϑ</Word></>;
    case "lampe": return <><circle className="cp-halo" r={56} fill="url(#cp-warm)" /><circle r={22} {...solid} /><circle className="cp-glow" r={20.5} fill="#ffb648" /><path d="M-15.5-15.5l31 31M15.5-15.5l-31 31" {...line} /></>;
    case "led": { const light = LED_LIGHT[ledColor(part)]; return <><circle className="cp-halo" r={46} fill={`url(#cp-${ledColor(part)})`} /><path d="M-13-14V14L13 0z" {...solid} /><path className="cp-glow" d="M-11.5-11.5V11.5L10 0z" fill={light} /><path d="M13-14V14" {...line} /><Arrow from={[-2, -17]} to={[7, -30]} /><Arrow from={[9, -15]} to={[18, -28]} /></>; }
    case "motor": return <><circle r={23} {...solid} /><g className="cp-spin"><circle cy={-23} r={4.5} fill={ACCENT} stroke={INK} strokeWidth={2} /></g><Word part={part} size={20}>M</Word></>;
    case "summer": return <><path d="M-16 8a16 16 0 0 1 32 0z" transform="translate(0 -3)" {...solid} /><g className="cp-waves"><path d="M-9-27a30 30 0 0 1 18 0M-13-35a40 40 0 0 1 26 0" {...line} stroke={ACCENT} /></g></>;
    case "kondensator": return <><path d="M-5-18V18M5-18V18" {...line} strokeWidth={4} /><g className="cp-fill-fade" fill="none" stroke={ACCENT} strokeWidth={2.5} strokeLinecap="round"><path d="M-17-12h7M-13.5-15.5v7M-17 12h7M-13.5 8.5v7M10-12h7M10 12h7" /></g></>;
    case "spule": return <><path d="M-28 0a7 7 0 0 1 14 0a7 7 0 0 1 14 0a7 7 0 0 1 14 0a7 7 0 0 1 14 0" {...line} /><path className="cp-field" d="M-28-15H28" {...line} stroke={ACCENT} /></>;
    case "diode": return <><path d="M-12-13V13L12 0z" {...solid} /><path d="M12-13V13" {...line} /></>;
    case "npn": return <><circle r={25} fill="none" stroke={INK} strokeWidth={2} /><path d="M-10-14V14" {...line} strokeWidth={5} /><path d="M0 18L-9.500 14.500M0 18L-4 8.500" {...line} strokeWidth={2.5} /></>;
    case "sicherung": return <><Box /><path className="cp-wire" d="M-26 0H26" {...line} strokeWidth={2.500} /></>;
    case "voltmeter": case "amperemeter": return <><circle r={23} {...solid} /><Word part={part} size={18}>{part.kind === "voltmeter" ? "V" : "A"}</Word></>;
  }
}

/** Colours of light that several drawings share; once per picture. */
export const PartDefs = () => <defs>
  {[["warm", "#ffab2e"], ...LED_COLORS.map(color => [color, LED_LIGHT[color]])].map(([id, color]) => <radialGradient key={id} id={`cp-${id}`}><stop offset=".3" stopColor={color} stopOpacity=".75" /><stop offset=".62" stopColor={color} stopOpacity=".24" /><stop offset="1" stopColor={color} stopOpacity="0" /></radialGradient>)}
</defs>;
export const PartBody = memo(function PartBody({ part, symbols, solid = false }: { part: Part; symbols: boolean; /** The body itself is a solid model below. */ solid?: boolean }) { return <>{symbols ? symbol(part) : solid ? (part.kind === "voltmeter" || part.kind === "amperemeter") && <Upright part={part}><text className="cp-word" y={-8 - DISPLAY * LEAN} dy=".35em" fontSize={11.5} fill="#ffffff" data-live="display" /></Upright> : table(part)}<g className="cp-broken"><path d="M-15-15L15 15M15-15L-15 15" stroke="var(--bad)" strokeWidth={6} strokeLinecap="round" /></g></>; });

const caption = (part: Part, symbols: boolean) => part.kind === "ntc" ? `${Math.round(ntcCelsius(partLevel(part)))} °C` : part.kind === "ldr" ? `${Math.round(partLevel(part) * 100)} % Licht`
  : ["widerstand", "poti", "kondensator", "spule", "sicherung"].includes(part.kind) || symbols && ["batterie", "wechselquelle"].includes(part.kind) ? formatValue(part) : "";
/** Space between the centre of an upright part and its name. */
const BESIDE: Partial<Record<Part["kind"], number>> = { batterie: 25, widerstand: 19, sicherung: 18, diode: 19, ntc: 22, kondensator: 25, led: 25, ldr: 28, taster: 29, lampe: 30, motor: 32 };
/** Name and value beside the part, on the side where no terminal is. */
export function PartLabel({ part, name, symbols, solid = false }: { part: Part; name: string; symbols: boolean; solid?: boolean }) {
  const upright = part.turn % 2 === 1, value = caption(part, symbols), meter = symbols && (part.kind === "voltmeter" || part.kind === "amperemeter");
  // The third terminal of a knob takes one side, so its name goes to the other.
  const side = part.kind === "poti" ? turned([0, 1], part.turn) : part.kind === "npn" ? turned([1, 0], part.turn) : [upright ? 1 : 0, upright ? 0 : -1] as Point;
  const far = solid && !side[0] && side[1] < 0 ? NAME_ABOVE[part.kind] ?? 34 : part.kind === "umschalter" ? 44 : part.kind === "summer" || symbols && (part.kind === "ldr" || part.kind === "led") ? 40 : side[0] && BESIDE[part.kind] || 34, x = part.x * STEP + side[0] * far, y = part.y * STEP + side[1] * far;
  // A battery carries its voltage and needs no name on the table.
  if (part.kind === "batterie" && !symbols) return null;
  const anchor = side[0] > 0 ? "start" : side[0] < 0 ? "end" : "middle", two = !!(value || meter) && side[0] !== 0;
  return <text className="cp-label" x={x} y={y} textAnchor={anchor} dy={two ? "-.25em" : ".35em"}><tspan>{name}</tspan>{(value || meter) && <tspan className="cp-value" {...(two ? { x, dy: "1.2em" } : { dx: 5 })} data-live={meter ? "display" : undefined}>{value}</tspan>}</text>;
}

const PART_FRAME = { left: -60, top: -45, width: 120, height: 82 }, TALL_FRAME = { left: -80, top: -58, width: 160, height: 116 };
/** A single part as a picture, for the box of parts and the guide. */
export function PartPicture({ kind, symbols, value, color, className }: { kind: Part["kind"]; symbols: boolean; value?: number; color?: LedColor; className?: string }) {
  const circuit = useMemo<Circuit>(() => ({ parts: [{ id: "bild", kind, x: 0, y: 0, turn: 0, on: false, value, color }], wires: [] }), [kind, value, color]), part = circuit.parts[0];
  const drawing = <svg viewBox="-50 -34 100 68" className={className ?? "cp-picture"} aria-hidden="true">{leadsOf(part, symbols).map((lead, i) => <polyline key={i} points={lead.join(" ")} {...line} strokeWidth={4} />)}<PartBody part={part} symbols={symbols} /></svg>;
  return symbols ? drawing : <SolidPicture circuit={circuit} frame={PART_INFO[kind].terminals.length > 2 ? TALL_FRAME : PART_FRAME} lit className={className ?? "cp-picture"}>{drawing}</SolidPicture>;
}
/** Long names may break before their last word. */
export const partCaption = (kind: Part["kind"]) => PART_INFO[kind].title.replace(/(sensor|messer|quelle)$/, "\u00ad$1");
export const partTitle = (part: Part) => PART_INFO[part.kind].title;
