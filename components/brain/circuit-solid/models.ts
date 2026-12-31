import { Color, Group, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, Shape, SphereGeometry, SRGBColorSpace, Vector3, type BufferGeometry, type CanvasTexture, type Material, type MeshPhysicalMaterial, type Object3D } from "three";
import { formatValue, ledColor, partLevel, partValue, type LedColor, type Part, type PartKind } from "@/lib/brain/circuit";
import { ringsOf } from "@/lib/brain/electronics-drills";
import { ACCENT, barrel, contactSpot, dome, EDGE, font, INK, material, newGlass, newMaterial, once, paint, post, pressed, rim, ringShape, slab, softSpot, tube, type Corner } from "./studio";

// Every part as a solid thing in the language of the brand mark: a black line of even width, white enamel inside it, and the accent only where
// a hand or the energy is. Colours that say something (rings of a resistor, light of an LED) stay as they are. An unturned part has its first terminal on the left; x runs right, y up, z towards the viewer.

/** What the running circuit does to a part. */
export type Live = { glow: number; angle: number; fill: number; broken: boolean };
export type Model = {
  root: Group;
  /** Takes over switch position and knob; the rest needs a new model. */ fit: (part: Part) => void;
  /** Shows the state of the circuit; true while something moves that throws a shadow. */ live: (live: Live, seconds: number) => boolean;
  /** Light that falls on the parts around it. */ light?: { color: string; height: number };
};
export const REST: Live = { glow: 0, angle: 0, fill: 0, broken: false };

/** Where the cable meets the body: distance from the centre and height above the table. */
export const PLUGS: Record<PartKind, [reach: number, height: number]> = {
  batterie: [36, 14], wechselquelle: [27, 6], schalter: [31, 5], taster: [23, 4], umschalter: [24, 6], widerstand: [26, 11], poti: [21, 4], ldr: [19, 4], ntc: [13, 6], lampe: [19, 4], led: [24, 3], motor: [21, 7],
  summer: [19, 6], kondensator: [24, 16], spule: [30, 13], diode: [21, 11], npn: [15, 5], sicherung: [28, 11], voltmeter: [28, 7], amperemeter: [28, 7],
};

const LED_BODY: Record<LedColor, [body: string, light: string]> = { rot: ["#e01d18", "#ff3322"], gelb: ["#f0ad00", "#ffc400"], gruen: ["#12a34a", "#2bea6b"], blau: ["#1c50e6", "#3b7dff"], weiss: ["#f3f1ea", "#fff0c9"] };
const RINGS = ["#141414", "#6b3a16", "#c9241a", "#ee7414", "#eec51a", "#238043", "#2256bd", "#7440ad", "#83868e", "#f7f7f7"], GOLD = "#b98a1e", PALE = "#e2e2e4";

const mesh = (shape: BufferGeometry, look: Material, x = 0, y = 0, z = 0) => { const item = new Mesh(shape, look); item.position.set(x, y, z); item.castShadow = item.receiveShadow = true; return item; };
const flat = <T extends Mesh>(item: T) => { item.castShadow = item.receiveShadow = false; return item; };
/** The dark edge where a body stands on the table. */
const contact = (width: number, height: number) => { const item = flat(mesh(once("plane", () => new PlaneGeometry(1, 1)), once("m:contact", () => new MeshBasicMaterial({ map: contactSpot(), transparent: true, opacity: 0.32, depthWrite: false })), 0, 0, 0.12)); item.scale.set(width * 1.72, height * 1.72, 1); item.renderOrder = -2; return item; };
/** Something printed on a surface. */
const print = (texture: CanvasTexture, width: number, height: number, x: number, y: number, z: number) => { const look = once("m:print:" + texture.uuid, () => { const one = newMaterial({ color: "#ffffff", rough: 0.55, map: texture }); one.transparent = true; one.depthWrite = false; return one; });
  // It receives no shadow, because what does also throws one here, and that would be a square.
  return flat(mesh(once(`plane:${width}:${height}`, () => new PlaneGeometry(width, height)), look, x, y, z)); };
const letter = (text: string, color: string) => paint(`letter:${text}:${color}`, 128, 128, context => { context.font = font(104); context.textAlign = "center"; context.textBaseline = "middle"; context.fillStyle = color; context.fillText(text, 64, 70); });
/** Coloured light on the table and in the air. */
function halo(color: string, size: number, z: number, inAir = false) {
  const item = flat(mesh(once("plane", () => new PlaneGeometry(1, 1)), new MeshBasicMaterial({ map: softSpot(), color, transparent: true, opacity: 0, depthWrite: false, depthTest: !inAir, toneMapped: false }), 0, 0, z));
  item.scale.set(size, size, 1); item.renderOrder = inAir ? size < 60 ? 7 : 6 : -1; item.visible = false;
  return { item, set(strength: number) { (item.material as MeshBasicMaterial).opacity = strength; item.visible = strength > 0.01; } };
}
/** A round or square house: the black line and the enamel poured into it. */
const roundHouse = (radius: number, height: number) => [
  mesh(once(`house:${radius}:${height}`, () => post([[0, radius], [height, radius, 1.3], [height, radius - EDGE, 0.7], [height - 1.6, radius - EDGE], [height - 1.6, 0]], 64)), material("ink")),
  mesh(once(`enamel:${radius}:${height}`, () => post([[height - 1.6, radius - EDGE + 0.05], [height - 0.5, radius - EDGE, 0.6], [height + 0.3, radius - EDGE - 3, 1.6], [height + 0.4, 0]], 64)), material("enamel")),
];
const squareHouse = (width: number, height: number, thick: number, corner: number) => [
  mesh(once(`frame:${width}:${height}`, () => slab(width, height, thick, corner, 1.1)), material("ink")),
  mesh(once(`fill:${width}:${height}`, () => slab(width - 2 * EDGE, height - 2 * EDGE, 2, corner - EDGE, 0.8)), material("enamel"), 0, 0, thick - 1.5),
];
/** A lying body with the line round it. */
const lying = (key: string, outline: Corner[], height: number, look: Material) => [mesh(once(key, () => barrel(outline)), look, 0, 0, height), mesh(once(key + ":rim", () => rim(outline)), material("ink"), 0, 0, height)];
/** A black line round a lying body. */
const hoop = (x: number, width: number, radius: number, height: number) => mesh(once(`hoop:${width}:${radius}`, () => barrel([[-width / 2, radius - 1], [-width / 2, radius + 0.7, 0.6], [width / 2, radius + 0.7, 0.6], [width / 2, radius - 1]])), material("ink"), x, 0, height);
const stud = (radius: number, x: number, y: number, z: number) => mesh(once("stud:" + radius, () => post([[0, radius], [2.6, radius, 1.2], [3, 0]], 28)), material("ink"), x, y, z);

/** Sets down everything that has to stay readable however the part is turned. */
function upright(part: Part, ...items: Object3D[]) {
  const group = new Group();
  group.scale.x = part.turn >= 4 ? -1 : 1; group.rotation.z = (part.turn >= 4 ? -1 : 1) * (part.turn % 4) * Math.PI / 2;
  group.add(...items);
  return group;
}
/** A lever that turns between two places and takes a moment for it. */
function swing(place: (part: Part) => number, part: Part, apply: (value: number) => void) {
  let now = place(part), goal = now;
  apply(now);
  return { fit(next: Part) { goal = place(next); }, move(seconds: number) { if (Math.abs(goal - now) < 0.002) { if (now !== goal) { now = goal; apply(now); } return false; } now += (goal - now) * (1 - Math.exp(-seconds * 22)); apply(now); return true; } };
}

/** A label is written for the eye: the camera looks slightly from below, so the middle of what is seen lies a little lower than the top. */
const seen = (turn: number, radius: number) => (turn === 0 ? 1 : turn === 2 ? -1 : 0) * radius * 3.8;
/** The two halves of the brand mark: one in the accent, one white. */
function cellLabel(part: Part) {
  const text = formatValue(part), { turn } = part;
  return paint(`cell:${text}:${turn}`, 670, 1040, context => {
    context.fillStyle = "#ffffff"; context.fillRect(0, 0, 670, 1040); context.fillStyle = ACCENT; context.fillRect(0, 0, (CELL_SPLIT + 32) * 10, 1040);
    const middle = 520 + seen(turn, 16.5), write = (value: string, x: number, size: number) => { context.save(); context.translate(x, middle); context.rotate(-turn * Math.PI / 2); context.font = font(size); context.textAlign = "center"; context.textBaseline = "middle"; context.fillStyle = INK; context.fillText(value, 0, size * 0.05); context.restore(); };
    write("+", 130, 200); write(text, turn % 2 ? 420 : 460, text.length > 3 ? 116 : 150); if (turn % 2) write("−", 590, 100);
  });
}
const CELL_SPLIT = -7;
const bandLabel = (value: number) => paint("bands:" + value, 520, 4, context => {
  context.fillStyle = "#ffffff"; context.fillRect(0, 0, 520, 4);
  // A fine line on both sides keeps every colour readable on white, even white itself.
  const band = (x: number, color: string) => { const at = (x + 26) * 10; context.fillStyle = INK; context.fillRect(at - 31, 0, 62, 4); context.fillStyle = color; context.fillRect(at - 24, 0, 48, 4); };
  ringsOf(value).forEach((ring, i) => band([-19, -6.5, 2.5][i], RINGS[ring])); band(19, GOLD);
});
/** Direction of the current: the triangle of the circuit symbol points to the ring. */
const arrowLabel = (turn: number) => paint("arrow:" + turn, 420, 628, context => {
  const middle = 314 + seen(turn, 10);
  context.fillStyle = "#ffffff"; context.fillRect(0, 0, 420, 628); context.fillStyle = INK; context.fillRect(296, 0, 52, 628);
  context.fillStyle = ACCENT; context.beginPath(); context.moveTo(90, middle - 92); context.lineTo(90, middle + 92); context.lineTo(262, middle); context.closePath(); context.fill();
});
const sine = () => paint("sine", 256, 256, context => {
  const wave = (from: number, to: number) => { context.beginPath(); for (let x = from; x <= to; x += 4) context.lineTo(x, 128 - 58 * Math.sin((x - 30) / 196 * Math.PI * 2)); };
  context.fillStyle = ACCENT; wave(30, 128); context.closePath(); context.fill();
  context.strokeStyle = INK; context.lineWidth = 17; context.lineCap = context.lineJoin = "round"; wave(30, 226); context.stroke();
});
const scale = () => paint("scale", 256, 256, context => {
  context.strokeStyle = INK; context.lineCap = "round";
  for (let i = 0; i <= 10; i++) { const a = (i * 27 - 135 - 90) * Math.PI / 180, big = i % 5 === 0; context.lineWidth = big ? 11 : 6; context.beginPath(); context.moveTo(128 + Math.cos(a) * (big ? 94 : 101), 128 + Math.sin(a) * (big ? 94 : 101)); context.lineTo(128 + Math.cos(a) * 114, 128 + Math.sin(a) * 114); context.stroke(); }
});
const track = (color: string) => paint("track:" + color, 256, 256, context => {
  context.strokeStyle = color; context.lineWidth = 19; context.lineJoin = context.lineCap = "round"; context.beginPath(); context.moveTo(54, 52);
  for (let row = 0; row < 5; row++) { const y = 52 + row * 38, x = row % 2 ? 54 : 202; context.lineTo(x, y); if (row < 4) context.lineTo(x, y + 38); }
  context.stroke();
});
const lcd = (text: string) => paint("lcd:" + text, 384, 176, context => { if (text) { context.font = font(100); context.textAlign = "center"; context.textBaseline = "middle"; context.fillStyle = "#ffffff"; context.fillText(text, 192, 94); } });

/** A circle with one flat side; the flat side is on the right, or on the left if the cut is negative. */
const dShape = (radius: number, cut: number) => { const shape = new Shape(), a = Math.acos(Math.abs(cut) / radius), from = cut < 0 ? Math.PI : 0; shape.absarc(0, 0, radius, from + a, from + Math.PI * 2 - a); shape.closePath(); return shape; };
const line = (points: [number, number, number][]) => points.map(point => new Vector3(...point));

type Body = Omit<Model, "root" | "fit" | "live"> & { items: Object3D[]; fit?: Model["fit"]; live?: Model["live"] };
function body(part: Part, still: boolean): Body {
  switch (part.kind) {
    case "batterie": {
      const outline: Corner[] = [[-32, 0], [-32, 16.5, 5], [35, 16.5, 5], [35, 0]], look = once(`m:cell:${partValue(part)}:${part.turn}`, () => newMaterial({ color: "#ffffff", rough: 0.6, env: 0.6, map: cellLabel(part) }));
      return { items: [contact(78, 40), ...lying("cell", outline, 17.5, look), hoop(CELL_SPLIT, EDGE, 16.5, 17.5), mesh(once("cell-cap", () => barrel([[-39, 0], [-39, 7, 1.6], [-31, 7], [-31, 0]])), material("ink"), 0, 0, 17.5)] };
    }
    case "wechselquelle": {
      const wheel = new Group(), ball = mesh(once("ac-ball", () => new SphereGeometry(4.4, 24, 16)), material("accent"), 0, 25.4, 10.6);
      // What turns all the time throws no shadow, so the shadows need not be drawn again for every picture.
      ball.castShadow = false;
      wheel.add(ball);
      return { items: [contact(56, 56), ...roundHouse(27, 9), upright(part, print(sine(), 40, 40, 0, 0, 9.6)), wheel],
        live: ({ angle }) => { wheel.rotation.z = -angle * MathUtils.DEG2RAD; return false; } };
    }
    case "schalter": case "umschalter": {
      const both = part.kind === "umschalter", reach = both ? 53.7 : 48, lever = new Group(), ends = both ? [[24, 24], [24, -24]] : [[24, 0]];
      lever.position.set(-24, 0, 9.4);
      lever.add(mesh(once("blade:" + reach, () => slab(reach + 5, 5.8, 3, 2.8, 0.9).translate((reach + 1) / 2, 0, 0)), material("ink")), mesh(once("switch-knob", () => post([[0, 7.6], ...dome(2, 7.6, 9)])), material("accent"), 29, 0, 2));
      const clamp = ([x, y]: number[]) => mesh(once("clamp", () => post([[0, 6.4], [4.4, 6.4, 1], [4.4, 0]], 36)), material("ink"), x, y, 5), dish = ([x, y]: number[]) => mesh(once("dish", () => post([[0, 3.4], [0.3, 3.2, 0.2], [0.3, 0]], 28)), material("enamel"), x, y, 9.4);
      const angle = both ? 26.57 : 34, motion = swing(next => (both ? next.on ? -angle : angle : next.on ? 0 : angle) * MathUtils.DEG2RAD, part, value => { lever.rotation.z = value; });
      return { items: [contact(both ? 70 : 68, both ? 70 : 34), ...squareHouse(both ? 70 : 68, both ? 70 : 34, 5.5, 11), mesh(once("switch-post", () => post([[0, 6.4], ...dome(6, 6.4, 9)], 32)), material("ink"), -24, 0, 5), ...ends.map(clamp), ...ends.map(dish), lever], fit: motion.fit, live: (_, seconds) => motion.move(seconds) };
    }
    case "taster": {
      const cap = mesh(once("push-cap", () => post([[0, 12.2], ...dome(4.5, 12.2, 10)])), material("accent")), motion = swing(next => next.on ? 2.6 : 7, part, value => { cap.position.z = value; });
      return { items: [contact(46, 46), ...squareHouse(46, 46, 7, 11), mesh(once("push-ring", () => pressed(ringShape(12.4 + EDGE, 12.4), 3, 0.7)), material("ink"), 0, 0, 6.6), cap], fit: motion.fit, live: (_, seconds) => motion.move(seconds) };
    }
    case "widerstand": return { items: [contact(56, 18), ...lying("bone", [[-26, 0], [-26, 10.6, 4.4], [-13, 10.6, 3.4], [-11, 8.5, 3], [11, 8.5, 3], [13, 10.6, 3.4], [26, 10.6, 4.4], [26, 0]], 11, once("m:bands:" + partValue(part), () => newMaterial({ color: "#ffffff", rough: 0.32, coat: 0.7, map: bandLabel(partValue(part)) })))] };
    case "poti": {
      const knob = new Group(), motion = swing(next => -(partLevel(next) * 270 - 135) * MathUtils.DEG2RAD, part, value => { knob.rotation.z = value; });
      const grip = once("knob", () => { const shape = new Shape(); for (let i = 0; i <= 144; i++) { const a = i / 144 * Math.PI * 2, r = 11.4 + 0.45 * Math.cos(a * 24); if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r); else shape.moveTo(r, 0); } return pressed(shape, 11, 1.4); });
      knob.position.z = 7;
      knob.add(mesh(grip, material("ink")), mesh(once("knob-mark", () => slab(3.4, 10, 1.4, 1.6, 0.4)), material("accent"), 0, 4.6, 10.6));
      return { items: [contact(46, 46), ...roundHouse(23, 7), print(scale(), 43, 43, 0, 0, 7.55), knob], fit: motion.fit, live: (_, seconds) => motion.move(seconds) };
    }
    case "ldr": {
      // The more light falls on it, the higher the accent rises in its track.
      const lit = new MeshBasicMaterial({ color: ACCENT, map: track("#ffffff"), transparent: true, depthWrite: false, toneMapped: false }), light = halo("#ff9a4a", still ? 80 : 92, 0.4), rise = new PlaneGeometry(30, 30), show = (next: Part) => { const level = partLevel(next); for (const corner of [0, 1]) { rise.attributes.position.setY(corner, level * 30 - 15); rise.attributes.uv.setY(corner, level); } rise.attributes.position.needsUpdate = rise.attributes.uv.needsUpdate = true; light.set(level * 0.45); };
      show(part);
      return { items: [contact(42, 42), light.item, ...roundHouse(20.5, 8), upright(part, print(track(INK), 30, 30, 0, 0, 8.55), flat(mesh(rise, lit, 0, 0, 8.65)))], fit: show };
    }
    case "ntc": {
      const skin = newMaterial({ color: "#fff", rough: 0.26, coat: 0.9, glow: ACCENT }), warm = new Color(ACCENT).convertLinearToSRGB(), show = (next: Part) => { const level = partLevel(next); skin.color.setRGB(1, 1 - (1 - warm.g) * level, 1 - (1 - warm.b) * level ** 0.6, SRGBColorSpace); skin.emissiveIntensity = Math.max(0, level - 0.6) * 0.7; };
      show(part);
      return { items: [contact(32, 32), mesh(once("bead-ring", () => post([[0, 14.6], [6, 14.6, 1.4], [6, 11], [0, 11]], 48)), material("ink")), mesh(once("bead", () => post([[3, 11.6], ...dome(4.5, 11.6, 13)])), skin)], fit: show };
    }
    case "lampe": {
      const wire = newMaterial({ color: INK, rough: 0.4, glow: "#ff5a1f" }), glass = newGlass("#ffffff", 0.08, "#ffb347"), floor = halo("#ff9d2e", still ? 84 : 170, 0.4), air = halo("#ffb84d", 78, 27, true), heart = halo("#fff6d2", 56, 19), coil: [number, number, number][] = [];
      for (let i = 0; i <= 60; i++) { const t = i / 60; coil.push([-8 + 16 * t, Math.sin(t * Math.PI * 8) * 2.6, 23 + Math.sin(t * Math.PI) * 3]); }
      const filament = mesh(once("coil", () => tube(line(coil), 1, 8)), wire), posts = [-8, 8].map(x => mesh(once("coil-post:" + x, () => tube(line([[x * 0.5, 0, 6], [x * 0.7, 0, 15], [x, 0, 23]]), 1, 8)), material("ink")));
      const bulb = flat(mesh(once("bulb", () => post([[6, 11], [12, 13, 3], [18, 17, 5], ...dome(23, 18, 40)], 48)), glass));
      bulb.renderOrder = 3;
      return { items: [contact(44, 44), floor.item, ...roundHouse(21, 6), filament, ...posts, bulb, air.item, heart.item], light: { color: "#ffa945", height: 34 },
        live: ({ glow, broken }) => { wire.emissiveIntensity = glow * 2.4; glass.emissiveIntensity = glow * 0.12; floor.set(glow * 0.85); air.set(glow * 0.2); heart.set(Math.min(1, glow * 1.5)); filament.visible = !broken; return false; } };
    }
    case "led": {
      const [tint, light] = LED_BODY[ledColor(part)], lens = newGlass(tint, 0.7, light), sign = (text: string, x: number) => { const item = upright(part, print(letter(text, INK), 12, 12, 0, 0, 0)); item.position.set(x, 12, 6.7); return item; }, core = newMaterial({ color: "#ffffff", rough: 0.3, glow: light }), floor = halo(light, still ? 84 : 165, 6.6), air = halo(light, 66, 17, true), heart = halo("#ffffff", 30, 20, true);
      const shell = flat(mesh(once("led-dome", () => post([[7, 12.6], ...dome(14, 12.6, 26.5)], 44)), lens));
      shell.renderOrder = 3; shell.castShadow = true; let burnt = false;
      return { items: [contact(54, 44), ...squareHouse(54, 44, 6, 11), sign("+", -18.5), sign("−", 18.5), floor.item, mesh(once("led-rim", () => pressed(dShape(15.4, 12.6), 3, 0.8)), material("ink"), 0, 0, 6), mesh(once("led-cup", () => post([[8, 3], [12, 5.4, 0.6], [12.4, 4.2], [11, 0]], 24)), core, -1.5, 0, 0), shell, air.item, heart.item], light: { color: light, height: 30 },
        live: ({ glow, broken }) => { lens.emissiveIntensity = glow * 1.15; core.emissiveIntensity = glow * 5; floor.set(glow * 0.62); air.set(glow * 0.6); heart.set(glow * 0.72); if (broken !== burnt) { burnt = broken; lens.color.set(broken ? "#2a2523" : tint); } return false; } };
    }
    case "motor": {
      const blades = new Group(), wing = once("wing", () => { const shape = new Shape(); shape.moveTo(-1.5, 3); shape.bezierCurveTo(-8, 8, -8.5, 20, -1, 24.5); shape.bezierCurveTo(5.5, 23, 5, 9, 1.5, 3); return pressed(shape, 1.8, 0.5).rotateY(0.3); });
      // One wing in the accent shows how fast it turns.
      for (let i = 0; i < 3; i++) { const one = mesh(wing, material(i ? "ink" : "accent")); one.castShadow = false; one.rotation.z = i * Math.PI * 2 / 3; blades.add(one); }
      blades.position.z = 15; blades.add(mesh(once("hub", () => post([[-1.5, 5], [3, 4.8, 1.6], [4.4, 0]], 28)), material("ink")));
      return { items: [contact(46, 46), ...roundHouse(22, 8), mesh(once("shaft", () => post([[8, 2.4], [15, 2.4]], 16)), material("ink")), blades],
        live: ({ angle }) => { blades.rotation.z = -angle * MathUtils.DEG2RAD; return false; } };
    }
    case "summer": {
      const waves = [0, 1].map(() => { const look = new MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), item = flat(mesh(once("wave", () => pressed(ringShape(10, 8.8), 0.1, 0)), look, 0, 0, 12)); item.renderOrder = 5; item.visible = false; return item; });
      let clock = 0;
      return { items: [contact(44, 44), ...roundHouse(21, 8), stud(4.4, 0, 0, 8), mesh(once("buzz-ring", () => pressed(ringShape(10.6, 8.6), 1.2, 0.4)), material("ink"), 0, 0, 8.1), print(letter("+", INK), 9, 9, -14, 0, 8.6), ...waves],
        live: ({ glow }, seconds) => { clock += seconds; waves.forEach((item, i) => { const t = (clock * 1.5 + i / 2) % 1; item.visible = glow > 0.02; item.scale.setScalar(0.8 + t * 3); item.scale.z = 1; (item.material as MeshBasicMaterial).opacity = glow * (1 - t) * 0.9; }); return false; } };
    }
    case "kondensator": {
      // Two plates, and between them the charge as eight bars; they rise from below or from the left, however the part is turned.
      const bars = Array.from({ length: 8 }, (_, i) => flat(mesh(once("cap-bar:" + i, () => barrel([[-14.4 + i * 3.7, 15.75], [-11.6 + i * 3.7, 15.75]], 12, 1.25)), newMaterial({ color: PALE, rough: 0.55, env: 0.7, glow: ACCENT }), 0, 0, 16))), backwards = part.turn % 4 === 1 || part.turn % 4 === 2, off = new Color(PALE), on = new Color(ACCENT);
      if (part.turn % 2 === 0) for (const bar of bars) bar.rotation.x = part.turn % 4 ? -0.36 : 0.36;
      return { items: [contact(52, 32), ...lying("cap", [[-23, 0], [-23, 15.6, 3], [23, 15.6, 3], [23, 0]], 16, material("enamel")), hoop(-18, EDGE, 15.6, 16), hoop(18, EDGE, 15.6, 16), ...bars],
        live: ({ fill }) => { bars.forEach((bar, i) => { const lit = MathUtils.clamp(fill * 8 - (backwards ? 7 - i : i), 0, 1), look = bar.material as MeshPhysicalMaterial; look.color.copy(off).lerp(on, lit); look.emissiveIntensity = lit * 0.25; }); return false; } };
    }
    case "spule": {
      const turns = 9, wind = once("winding", () => { const points: Vector3[] = [], steps = turns * 28; for (let i = 0; i <= steps; i++) { const t = i / steps, a = t * turns * Math.PI * 2; points.push(new Vector3(-21 + 42 * t, Math.sin(a) * 10.4, Math.cos(a) * 10.4)); } return tube(points, 2.2, 10); });
      const field = new MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), loops = [1, -1].map(side => { const item = flat(mesh(once("field:" + side, () => tube(Array.from({ length: 65 }, (_, i) => { const a = i / 64 * Math.PI * 2; return new Vector3(Math.cos(a) * 38, side * 19 + Math.sin(a) * 13, 1.4); }), 1, 6)), field)); item.visible = false; return item; });
      return { items: [contact(66, 26), mesh(once("rod", () => barrel([[-31, 0], [-31, 8.6, 1.4], [31, 8.6, 1.4], [31, 0]])), material("ink"), 0, 0, 13), ...[-26, 26].map(x => mesh(once("flange", () => barrel([[-1.6, 0], [-1.6, 14.4, 0.9], [1.6, 14.4, 0.9], [1.6, 0]])), material("ink"), x, 0, 13)), mesh(wind, material("accent"), 0, 0, 13), ...loops],
        live: ({ glow }) => { field.opacity = glow * 0.9; for (const item of loops) item.visible = glow > 0.02; return false; } };
    }
    case "diode": return { items: [contact(46, 18), ...lying("diode", [[-21, 0], [-21, 10, 2.4], [21, 10, 2.4], [21, 0]], 11, once("m:diode:" + part.turn, () => newMaterial({ color: "#ffffff", rough: 0.3, coat: 0.8, map: arrowLabel(part.turn) })))] };
    case "npn": {
      const bridge = newMaterial({ color: INK, rough: 0.4, glow: ACCENT }), dark = new Color(INK), bright = new Color(ACCENT);
      const name = (text: string, x: number, y: number) => { const item = upright(part, print(letter(text, INK), 10.4, 10.4, 0, 0, 0)); item.position.set(x, y, 9.7); return item; };
      return { items: [contact(40, 42), mesh(once("npn-frame", () => pressed(dShape(20, -14), 9, 1.1)), material("ink")), mesh(once("npn-fill", () => pressed(dShape(20 - EDGE, EDGE - 14), 2, 0.8)), material("enamel"), 0, 0, 7.6), flat(mesh(once("bridge", () => slab(2.8, 24, 1.2, 1.3, 0.3)), bridge, 1, 0, 9.2)), name("B", -5.4, 0), name("C", 8.4, 7), name("E", 8.4, -7)], live: ({ glow }) => { bridge.color.copy(dark).lerp(bright, glow); bridge.emissiveIntensity = glow * 0.6; return false; } };
    }
    case "sicherung": {
      const strip = mesh(once("fuse-wire", () => tube(line(Array.from({ length: 40 }, (_, i) => [-17 + i / 39 * 34, Math.sin(i / 39 * Math.PI * 4) * 2.4, 11])), 1.3, 9)), material("accent")), soot = flat(mesh(once("fuse-soot", () => barrel([[-13, 8], [13, 8]], 28)), once("m:soot", () => newGlass("#1a1512", 0.62)), 0, 0, 11)), glass = flat(mesh(once("fuse-glass", () => barrel([[-17, 9.4], [17, 9.4]])), once("m:clear", () => newGlass("#ffffff", 0.08)), 0, 0, 11));
      soot.visible = false; glass.renderOrder = 3;
      return { items: [contact(58, 18), ...[-22, 22].map(x => mesh(once("fuse-cap", () => barrel([[-6, 0], [-6, 11, 1.6], [6, 11, 1.6], [6, 0]])), material("ink"), x, 0, 11)), strip, soot, glass], live: ({ broken }) => { strip.visible = !broken; soot.visible = broken; return false; } };
    }
    case "voltmeter": case "amperemeter": {
      const volts = part.kind === "voltmeter";
      return { items: [contact(60, 60), ...squareHouse(58, 58, 8, 13), upright(part, mesh(once("meter-screen", () => slab(47, 23, 1.8, 6, 0.6)), material("ink"), 0, 8, 8), print(lcd(still ? volts ? "0,00" : "0,0" : ""), 45, 20.6, 0, 8, 9.95), print(letter(volts ? "V" : "A", ACCENT), 18, 18, 0, -15, 8.65), ...[-17, 17].map(x => stud(3.2, x, -15.5, 8)))] };
    }
  }
}

/** Which models can stay when a part changes. */
export const modelKey = ({ kind, turn, value, color }: Part) => [kind, turn, value, color].join();
export function buildModel(part: Part, still = false): Model {
  const root = new Group(), { items, fit, live, light } = body(part, still), hold = new Group();
  // A mirrored part is built from the same shapes; the inner group is swapped left and right before it is turned.
  hold.scale.x = part.turn >= 4 ? -1 : 1;
  hold.add(...items); root.add(hold);
  root.rotation.z = -(part.turn % 4) * Math.PI / 2;
  const model: Model = { root, light, fit(next) { root.position.set(next.x * 24, -next.y * 24, 0); fit?.(next); }, live: (state, seconds) => live?.(state, seconds) ?? false };
  model.fit(part); model.live(REST, 0);
  return model;
}
