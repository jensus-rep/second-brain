import {
  BackSide, BoxGeometry, BufferGeometry, CanvasTexture, Color, DirectionalLight, ExtrudeGeometry, Float32BufferAttribute, HemisphereLight, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, NeutralToneMapping,
  OrthographicCamera, PMREMGenerator, Path, RepeatWrapping, Scene, Shape, SRGBColorSpace, Vector3, VSMShadowMap, WebGLRenderer, type Material, type Object3D, type Texture,
} from "three";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LEAN } from "./measure";

// The room the parts are photographed in: one renderer for all pictures, its light, its materials and the tools to shape things.
// Lengths are the drawing units of the board; x runs right, y up the screen, z towards the viewer.

const COS = 1 / Math.hypot(1, LEAN), SIN = LEAN * COS;

const kept = new Map<string, unknown>();
/** Shapes, textures and materials are made once and shared by all parts. */
export function once<T>(key: string, make: () => T): T {
  if (!kept.has(key)) kept.set(key, make());
  return kept.get(key) as T;
}

// Materials
type Look = { color: string; metal?: number; rough?: number; coat?: number; map?: Texture; glow?: string; env?: number };
export const newMaterial = ({ color, metal = 0, rough = 0.5, coat = 0, map, glow, env = 1 }: Look) => new MeshPhysicalMaterial({ color, metalness: metal, roughness: rough, clearcoat: coat, clearcoatRoughness: 0.12, envMapIntensity: env, ...(map && { map }), ...(glow && { emissive: new Color(glow), emissiveIntensity: 0 }) });
// The look of the brand mark as a thing: an even black line, white enamel inside it and a single accent.
export const INK = "#111113", ACCENT = "#ff6b35";
/** Width of the line that goes round every part; the cables carry it on from part to part. */
export const EDGE = 3;
const LOOKS = {
  ink: { color: "#0b0b0c", rough: 0.46, coat: 0.22, env: 0.62 }, enamel: { color: "#ffffff", rough: 0.3, coat: 0.8 }, accent: { color: ACCENT, rough: 0.34, coat: 0.6 },
} satisfies Record<string, Look>;
export const material = (name: keyof typeof LOOKS) => once("m:" + name, () => newMaterial(LOOKS[name]));

/** Glass and clear plastic: hardly any body, but full reflections. Where it turns away from the viewer, it draws its own line. */
export function newGlass(color: string, body: number, glow?: string) {
  const glass = newMaterial({ color, rough: 0.06, coat: 1, glow, env: 1.15 });
  glass.transparent = true; glass.opacity = body; glass.depthWrite = false;
  glass.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
      vec3 shine = max(outgoingLight - totalDiffuse, vec3(0.0));
      float body = clamp(diffuseColor.a + rim * rim * 0.5, 0.0, 1.0), cover = clamp(body + max(shine.r, max(shine.g, shine.b)) * 0.9, 0.0, 1.0);
      float turn = max(fwidth(rim), 0.02), outline = smoothstep(0.56 - turn, 0.56 + turn, rim) * 0.94;
      gl_FragColor = vec4(mix((totalDiffuse * body + shine) / max(cover, 0.001), vec3(0.0056) + shine * 0.12, outline), max(cover, outline));`);
  };
  glass.customProgramCacheKey = () => "glass";
  return glass;
}

// Textures
export function paint(key: string, width: number, height: number, draw: (context: CanvasRenderingContext2D) => void): CanvasTexture {
  return once("t:" + key, () => {
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    draw(canvas.getContext("2d")!);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8;
    return texture;
  });
}
export const font = (size: number, weight = 700) => `${weight} ${size}px ${getComputedStyle(document.body).fontFamily || "sans-serif"}`;
/** Light that fades to the edge; coloured by the material that uses it. */
export const softSpot = () => paint("spot", 128, 128, context => {
  const fade = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, alpha] of [[0, 1], [0.25, 0.72], [0.5, 0.3], [0.75, 0.08], [1, 0]]) fade.addColorStop(at, `rgba(255,255,255,${alpha})`);
  context.fillStyle = fade; context.fillRect(0, 0, 128, 128);
});
/** The darkness right below a thing that stands on the table. */
export const contactSpot = () => paint("contact", 128, 128, context => { context.filter = "blur(11px)"; context.fillStyle = INK; context.beginPath(); context.roundRect(28, 28, 72, 72, 16); context.fill(); });
/** One hole of the board, repeated on every grid point. */
export const boardHoles = () => paint("holes", 96, 96, context => {
  const hole = (dy: number, radius: number, style: string) => { context.fillStyle = style; context.beginPath(); context.arc(48, 48 + dy, radius, 0, 7); context.fill(); };
  hole(1.6, 8.6, "#ffffff"); hole(0, 7.6, "#c3c5cc"); hole(1.3, 6.3, "#d5d7dd");
});

// Shapes
const ROUND = 40;
export type Corner = [along: number, radius: number, soft?: number];
/** Rounds the corners of an outline that ask for it. */
function softened(outline: Corner[]): [number, number][] {
  return outline.flatMap(([x, y, soft = 0], i): [number, number][] => {
    const before = outline[i - 1], after = outline[i + 1];
    if (!soft || !before || !after) return [[x, y]];
    const toward = ([ax, ay]: Corner): [number, number] => { const length = Math.hypot(ax - x, ay - y) || 1, reach = Math.min(soft, length / 2) / length; return [x + (ax - x) * reach, y + (ay - y) * reach]; };
    const a = toward(before), b = toward(after);
    return [0, 0.2, 0.4, 0.6, 0.8, 1].map(t => [0, 1].map(k => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * [x, y][k] + t * t * b[k]) as [number, number]);
  });
}
/**
 * A turned body that lies along x. Its outline is a list of places along the axis with their radius. Labels wrap around it:
 * the middle of the picture lies on top, its left edge at the start.
 */
export function barrel(outline: Corner[], round = ROUND, span = 2 * Math.PI): BufferGeometry {
  const line = softened(outline), position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [], start = line[0][0], length = line.at(-1)![0] - start || 1;
  const slopes = line.slice(1).map(([x, r], i) => { const dx = x - line[i][0], dr = r - line[i][1], size = Math.hypot(dx, dr) || 1; return [-dr / size, dx / size]; });
  // Neighbouring faces blend into each other unless they meet at a real edge.
  const blend = (i: number, k: number) => { const a = slopes[i], b = slopes[k]; if (!b || a[0] * b[0] + a[1] * b[1] < 0.8) return a; const x = a[0] + b[0], y = a[1] + b[1], size = Math.hypot(x, y); return [x / size, y / size]; };
  slopes.forEach((_, i) => {
    const first = position.length / 3;
    for (const [[x, r], [nx, nr]] of [[line[i], blend(i, i - 1)], [line[i + 1], blend(i, i + 1)]]) for (let k = 0; k <= round; k++) {
      const angle = (k / round - 0.5) * span, up = Math.cos(angle), side = Math.sin(angle);
      position.push(x, r * side, r * up); normal.push(nx, nr * side, nr * up); uv.push((x - start) / length, k / round);
    }
    for (let k = 0; k < round; k++) { const a = first + k, b = a + round + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  });
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(position, 3)); shape.setAttribute("normal", new Float32BufferAttribute(normal, 3)); shape.setAttribute("uv", new Float32BufferAttribute(uv, 2)); shape.setIndex(index);
  return shape;
}
/** The round top of an upright body, from its widest place up to the tip. */
export const dome = (from: number, radius: number, top: number, to = 90): Corner[] => Array.from({ length: 13 }, (_, i) => { const a = i / 12 * to * Math.PI / 180; return [from + (top - from) * Math.sin(a), i === 12 && to === 90 ? 0 : radius * Math.cos(a)]; });
/** The same standing upright: places are heights above the table. */
export const post = (outline: Corner[], round = ROUND) => barrel(outline, round).rotateY(-Math.PI / 2);
/** A plate or box with round corners and soft edges, standing on the table. */
export function slab(width: number, height: number, thick: number, corner: number, edge = 0.8): BufferGeometry {
  const w = width / 2 - edge, h = height / 2 - edge, r = Math.max(0.1, corner - edge), shape = new Shape();
  shape.moveTo(-w + r, -h); shape.lineTo(w - r, -h); shape.absarc(w - r, -h + r, r, -Math.PI / 2, 0); shape.lineTo(w, h - r); shape.absarc(w - r, h - r, r, 0, Math.PI / 2);
  shape.lineTo(-w + r, h); shape.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI); shape.lineTo(-w, -h + r); shape.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5);
  return pressed(shape, thick, edge, 10);
}
export function pressed(shape: Shape, thick: number, edge = 0.8, smooth = 48): BufferGeometry {
  const body = new ExtrudeGeometry(shape, { depth: Math.max(0.05, thick - 2 * edge), bevelEnabled: edge > 0, bevelSize: edge, bevelThickness: edge, bevelSegments: 3, curveSegments: smooth });
  return toCreasedNormals(body.translate(0, 0, edge), 0.75);
}
/** The black line round a turned body that lies on the table, at the height where the body is widest; below it the body is black as well. */
export function rim(outline: Corner[]): BufferGeometry {
  const line = softened(outline), shape = new Shape();
  [...line, ...line.slice(1, -1).reverse().map(([x, r]) => [x, -r])].forEach(([x, y], i) => { if (i) shape.lineTo(x, y); else shape.moveTo(x, y); });
  shape.closePath();
  const bead = toCreasedNormals(new ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: true, bevelSize: EDGE, bevelThickness: 1.4, bevelSegments: 4 }).translate(0, 0, -0.3), 0.75), end = outline.length - 1;
  const belly = barrel(outline.map(([x, r, soft], i) => [x + (i === 0 ? -0.3 : i === end ? 0.3 : i === 1 ? -0.3 : i === end - 1 ? 0.3 : 0), r && r + 0.3, soft]), 24, Math.PI).rotateX(Math.PI).toNonIndexed();
  return mergeGeometries([bead, belly]);
}
export function ringShape(outer: number, inner: number): Shape { const shape = new Shape(); shape.absarc(0, 0, outer, 0, Math.PI * 2); const hole = new Path(); hole.absarc(0, 0, inner, 0, Math.PI * 2, true); shape.holes.push(hole); return shape; }

/** A cable or wire along dense points. Its length is written into the picture coordinate, so that light can travel along it. */
export function tube(line: Vector3[], radius: number, round = 10): BufferGeometry {
  const position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [], up = new Vector3(0, 0, 1), steep = new Vector3(0, 1, 0);
  let gone = 0;
  line.forEach((point, i) => {
    const along = new Vector3().subVectors(line[Math.min(i + 1, line.length - 1)], line[Math.max(i - 1, 0)]).normalize();
    const side = new Vector3().crossVectors(along, Math.abs(along.z) > 0.98 ? steep : up).normalize(), top = new Vector3().crossVectors(side, along);
    if (i) gone += point.distanceTo(line[i - 1]);
    for (let k = 0; k <= round; k++) {
      const angle = k / round * 2 * Math.PI, out = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(top, Math.sin(angle));
      position.push(point.x + out.x * radius, point.y + out.y * radius, point.z + out.z * radius); normal.push(out.x, out.y, out.z); uv.push(gone, k / round);
    }
    if (i) for (let k = 0; k < round; k++) { const b = i * (round + 1) + k, a = b - round - 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  });
  // Measured from 0 to 1, because a bent wire is a little shorter than its way on the grid.
  for (let i = 0; i < uv.length; i += 2) uv[i] /= gone || 1;
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(position, 3)); shape.setAttribute("normal", new Float32BufferAttribute(normal, 3)); shape.setAttribute("uv", new Float32BufferAttribute(uv, 2)); shape.setIndex(index);
  return shape;
}

/** Everything a scene owned alone; shared shapes and materials stay. */
export function release(root: Object3D) {
  const shared = new Set(kept.values());
  root.traverse(item => { if (!(item instanceof Mesh)) return; if (!shared.has(item.geometry)) item.geometry.dispose(); for (const one of [item.material].flat() as Material[]) if (!shared.has(one)) one.dispose(); });
}

// Camera and light
/** The part of the board that fills the picture, in drawing units with y downwards as on the board. */
export type Frame = { left: number; top: number; width: number; height: number };

export class Studio {
  readonly renderer: WebGLRenderer;
  private readonly camera = new OrthographicCamera();
  private readonly surroundings: Texture;
  /** Throws where the device has no fast enough graphics; asked here first, so that nothing is reported as an error. */
  constructor() {
    const canvas = document.createElement("canvas"), context = canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
    if (!context) throw new Error("no fast graphics");
    const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
    this.renderer = renderer;
    renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = VSMShadowMap; renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0, 0);
    // Large soft lamps in a bright room: they draw the long highlights on metal, glass and lacquer.
    const room = new Scene(), lamp = (x: number, y: number, z: number, w: number, h: number, d: number, power: number) => { const box = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: new Color(power, power, power) })); box.position.set(x, y, z); room.add(box); };
    room.add(new Mesh(new BoxGeometry(40, 40, 40), new MeshBasicMaterial({ color: "#8f929b", side: BackSide })));
    lamp(-7, 9, 14, 9, 5, 0.5, 11); lamp(10, 2, 14, 3, 14, 0.5, 5); lamp(0, -17, 6, 26, 0.5, 5, 1.6); lamp(-18, 0, 5, 0.5, 20, 6, 2.2); lamp(0, 0, -19, 40, 40, 0.5, 0.75); lamp(2, 18, 6, 22, 0.5, 5, 0.12);
    const oven = new PMREMGenerator(renderer);
    this.surroundings = oven.fromScene(room, 0.025).texture;
    oven.dispose(); release(room);
  }
  /** A scene with light, ready for parts. */
  scene(still: boolean): Scene {
    const scene = new Scene(), sun = new DirectionalLight("#fffdfa", 2.15);
    scene.environment = this.surroundings; scene.environmentIntensity = 0.62;
    sun.castShadow = true; sun.shadow.mapSize.setScalar(still ? 1024 : 2048); sun.shadow.radius = 5; sun.shadow.blurSamples = 14; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
    scene.add(sun, sun.target, new HemisphereLight("#ffffff", "#c9ccd6", 0.55));
    scene.userData.sun = sun;
    return scene;
  }
  /** Photographs a scene into a canvas of the page. */
  shoot(scene: Scene, frame: Frame, target: HTMLCanvasElement, shadows: boolean) {
    const { width, height } = target, { renderer, camera } = this, x = frame.left + frame.width / 2, y = -(frame.top + frame.height / 2);
    if (!width || !height) return;
    // One canvas serves all pictures, so it only ever grows.
    const have = renderer.domElement, needW = Math.max(have.width, width), needH = Math.max(have.height, height);
    if (needW !== have.width || needH !== have.height) renderer.setSize(needW, needH, false);
    renderer.setViewport(0, 0, width, height); renderer.setScissor(0, 0, width, height); renderer.setScissorTest(true);
    camera.left = -frame.width / 2; camera.right = frame.width / 2; camera.top = frame.height / 2 * COS; camera.bottom = -frame.height / 2 * COS; camera.near = 1; camera.far = 4000;
    camera.up.set(0, 1, 0); camera.position.set(x, y - 2000 * SIN, 2000 * COS); camera.lookAt(x, y, 0); camera.updateProjectionMatrix();
    if (shadows) this.aim(scene.userData.sun as DirectionalLight, scene.userData.extent as Frame ?? frame);
    renderer.shadowMap.needsUpdate = shadows;
    renderer.render(scene, camera);
    const context = target.getContext("2d")!;
    context.clearRect(0, 0, width, height);
    context.drawImage(have, 0, have.height - height, width, height, 0, 0, width, height);
  }
  private aim(sun: DirectionalLight, extent: Frame) {
    const x = extent.left + extent.width / 2, y = -(extent.top + extent.height / 2), reach = Math.hypot(extent.width, extent.height) / 2 + 30, { camera } = sun.shadow;
    sun.position.set(x - 330, y + 420, 700); sun.target.position.set(x, y, 0);
    camera.left = camera.bottom = -reach; camera.right = camera.top = reach; camera.near = 100; camera.far = 1700; camera.updateProjectionMatrix();
  }
}

/** Repeats a texture over a plane that covers the board. */
export function tiled(texture: Texture, across: number, down: number): Texture { const copy = texture.clone(); copy.wrapS = copy.wrapT = RepeatWrapping; copy.repeat.set(across, down); copy.needsUpdate = true; return copy; }
