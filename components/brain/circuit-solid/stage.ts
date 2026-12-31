import { Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, ShadowMaterial, SphereGeometry, Vector3, type DirectionalLight, type MeshPhysicalMaterial, type Object3D, type Scene } from "three";
import { pointKey, terminalsOf, turned, type Circuit, type Nets, type Part, type Point } from "@/lib/brain/circuit";
import { buildModel, modelKey, PLUGS, REST, type Live, type Model } from "./models";
import { boardHoles, INK, material, newMaterial, once, post, release, type Studio, tiled, tube, type Frame } from "./studio";

const STEP = 24, CABLE = 2.9, LOW = 3.1, HOP = 7.5, LAMPS = 3;
const place = ([x, y]: Point) => new Vector3(x * STEP, -y * STEP, 0);

/** One cable with the light that travels along it. */
type Strand = { shade: string; cable: Mesh; look: MeshPhysicalMaterial; travel: { value: number }; bright: { value: number } };
function cableLook(length: number) {
  const look = newMaterial({ color: INK, rough: 0.42, coat: 0.45 }), travel = { value: 0 }, bright = { value: 0 };
  look.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { travel, bright, reach: { value: length } });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying float gone;").replace("#include <begin_vertex>", "#include <begin_vertex>\ngone = uv.x;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float gone; uniform float travel, bright, reach;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        float apart = abs(fract((gone * reach - travel) / ${STEP}.0 + 0.5) - 0.5) * ${STEP}.0;
        // A drop of light on the side of the cable that faces the viewer.
        float across = acos(clamp(normal.z, 0.0, 1.0)) * ${CABLE.toFixed(1)}, away = length(vec2(max(0.0, apart - 2.2), across));
        float spark = smoothstep(2.1, 1.1, away) * bright, shimmer = smoothstep(4.6, 1.0, away) * bright;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), spark);
        totalEmissiveRadiance += vec3(1.0, 0.96, 0.92) * spark + vec3(1.0, 0.15, 0.035) * shimmer * 0.2;`);
  };
  look.customProgramCacheKey = () => "cable";
  return { look, travel, bright };
}
function strand(points: Vector3[], length: number): Strand {
  const { look, travel, bright } = cableLook(length), cable = new Mesh(tube(points, CABLE, 12), look);
  cable.castShadow = cable.receiveShadow = true;
  return { shade: "", cable, look, travel, bright };
}
const paintCable = (item: Strand, color: string, shift: number, flowing: boolean) => { if (item.shade !== color) { item.shade = color; item.look.color.set(color).offsetHSL(0.01, 0, 0); } item.travel.value = shift; item.bright.value = flowing ? 1 : 0; };

/** The way of a cable over the table, with a round corner and a bridge over every cable it only crosses. */
function route(path: Point[], bridges: Point[]): Vector3[] {
  const corners = path.map(place), dense: Vector3[] = [], step = 3;
  corners.forEach((corner, i) => {
    const before = corners[i - 1], after = corners[i + 1];
    if (!before) { dense.push(corner.clone()); return; }
    const to = after ? corner.clone().addScaledVector(corner.clone().sub(before).normalize(), -Math.min(9, corner.distanceTo(before) / 2)) : corner, from = dense.at(-1)!.clone(), count = Math.max(1, Math.round(from.distanceTo(to) / step));
    for (let k = 1; k <= count; k++) dense.push(from.clone().lerp(to, k / count));
    if (after) { const exit = corner.clone().addScaledVector(after.clone().sub(corner).normalize(), Math.min(9, corner.distanceTo(after) / 2)); for (let k = 1; k <= 7; k++) { const t = k / 7; dense.push(to.clone().multiplyScalar((1 - t) ** 2).addScaledVector(corner, 2 * t * (1 - t)).addScaledVector(exit, t * t)); } }
  });
  const humps = bridges.map(place);
  for (const point of dense) point.z = LOW + Math.max(0, ...humps.map(hump => { const away = Math.hypot(hump.x - point.x, hump.y - point.y); return away < 14 ? HOP * (0.5 + 0.5 * Math.cos(away / 14 * Math.PI)) : 0; }));
  return dense;
}
/** Where an upright cable passes over a level one without being connected to it. */
function bridgesOf(nets: Nets, index: number): Point[] {
  const found: Point[] = [], edge = nets.edges[index];
  for (let i = 1; i < edge.path.length; i++) {
    const [ax, ay] = edge.path[i - 1], [bx, by] = edge.path[i];
    if (ax !== bx) continue;
    for (const other of nets.edges) for (let k = 1; k < other.path.length; k++) {
      const [cx, cy] = other.path[k - 1], [dx, dy] = other.path[k];
      if (other !== edge && cy === dy && cy > Math.min(ay, by) && cy < Math.max(ay, by) && ax > Math.min(cx, dx) && ax < Math.max(cx, dx)) found.push([ax, cy]);
    }
  }
  return found;
}
/** From a terminal on the table up to the body of the part. */
function plugLine(part: Part, terminal: Point, index: number): Vector3[] {
  const [reach, height] = PLUGS[part.kind], [tx, ty] = terminal, length = Math.hypot(tx, ty);
  let end: Point = [tx * reach / STEP / length, ty * reach / STEP / length];
  if (part.kind === "umschalter") end = index ? [reach / STEP, ty] : [-reach / STEP, 0];
  const from = place([part.x + turned(terminal, part.turn)[0], part.y + turned(terminal, part.turn)[1]]), to = place([part.x + turned(end, part.turn)[0], part.y + turned(end, part.turn)[1]]);
  return Array.from({ length: 13 }, (_, i) => { const t = i / 12, ease = Math.min(1, Math.max(0, (t - 0.25) / 0.6)); return from.clone().lerp(to, t).setZ(LOW + (height - LOW) * ease * ease * (3 - 2 * ease)); });
}

/** A circuit as a solid model. The board keeps it up to date; a picture uses it once. */
export class Stage {
  private readonly scene: Scene;
  private readonly models = new Map<string, { key: string; model: Model }>();
  private readonly lamps = Array.from({ length: LAMPS }, () => new PointLight("#ffffff", 0, 190, 1.7));
  private wiring = new Group(); private edges: Strand[] = []; private leads: Strand[][] = []; private parts: Part[] = [];
  private carried: { key: string; model: Model } | null = null;
  private ground: Mesh | null = null; private holes: Mesh | null = null;
  private readonly chosen: Mesh;
  /** Something has changed since the last picture; `solid` when the shadows have changed as well. */
  private fresh = true; private solid = true;
  /** What has left the table goes after the next picture, so that its successor can take over the compiled looks. */
  private readonly trash: Object3D[] = [];
  constructor(private readonly studio: Studio, private readonly still = false) {
    this.scene = studio.scene(still);
    this.scene.add(this.wiring, ...this.lamps);
    this.chosen = new Mesh(once("chosen", () => new PlaneGeometry(1, 1)), new MeshBasicMaterial({ color: "#ff6b35", transparent: true, opacity: 0.13, depthWrite: false, toneMapped: false }));
    this.chosen.visible = false; this.scene.add(this.chosen);
  }
  wake(solid = false) { this.fresh = true; if (solid) this.solid = true; }

  /** The table below the circuit; its holes are the grid that can be built on. */
  table(extent: Frame, holes: { width: number; height: number } | null) {
    for (const old of [this.ground, this.holes]) if (old) { this.scene.remove(old); old.geometry.dispose(); }
    const ground = new Mesh(new PlaneGeometry(extent.width + 120, extent.height + 120), once("m:ground", () => new ShadowMaterial({ color: INK, opacity: 0.3 })));
    ground.position.set(extent.left + extent.width / 2, -(extent.top + extent.height / 2), 0); ground.receiveShadow = true; ground.renderOrder = -3;
    this.ground = ground; this.scene.add(ground); this.scene.userData.extent = extent;
    this.holes = null;
    if (holes) {
      const plate = new Mesh(new PlaneGeometry((holes.width + 1) * STEP, (holes.height + 1) * STEP), new MeshBasicMaterial({ map: tiled(boardHoles(), holes.width + 1, holes.height + 1), transparent: true, depthWrite: false, toneMapped: false }));
      plate.position.set(holes.width * STEP / 2, -holes.height * STEP / 2, -0.05); plate.renderOrder = -4;
      this.holes = plate; this.scene.add(plate);
    }
    this.wake(true);
  }

  show(circuit: Circuit, nets: Nets) {
    const seen = new Set<string>();
    for (const part of circuit.parts) {
      const key = modelKey(part), old = this.models.get(part.id);
      seen.add(part.id);
      if (old?.key === key) { old.model.fit(part); continue; }
      if (old) this.drop(old.model.root);
      const model = buildModel(part, this.still);
      this.models.set(part.id, { key, model }); this.scene.add(model.root);
    }
    for (const [id, { model }] of this.models) if (!seen.has(id)) { this.drop(model.root); this.models.delete(id); }
    this.drop(this.wiring);
    this.wiring = new Group(); this.parts = circuit.parts;
    this.edges = nets.edges.map((edge, i) => strand(route(edge.path, bridgesOf(nets, i)), edge.length * STEP));
    this.leads = circuit.parts.map(part => { const middle = terminalsOf({ ...part, x: 0, y: 0, turn: 0 }); return middle.map((terminal, i) => { const way = plugLine(part, terminal, i); return strand(way, way[0].distanceTo(new Vector3(way[12].x, way[12].y, way[0].z))); }); });
    const joints = new Set(nets.joints.map(pointKey)), socket = once("socket", () => post([[0, 5.4], [6.4, 5.4, 1.2], [6.4, 0]], 32)), dish = once("socket-dish", () => post([[0, 2.9], [0.3, 2.7, 0.2], [0.3, 0]], 28)), blob = once("joint", () => new SphereGeometry(5.3, 28, 18).scale(1, 1, 1.25));
    for (const point of nets.points) {
      const joint = joints.has(pointKey(point)), item = new Mesh(joint ? blob : socket, material("ink"));
      item.position.copy(place(point)); item.castShadow = item.receiveShadow = true; this.wiring.add(item);
      // An open end is a ring, a joint a full dot, as in the circuit diagram.
      if (!joint) { const white = new Mesh(dish, material("enamel")); white.position.copy(item.position).setZ(6.4); this.wiring.add(white); }
    }
    for (const { cable } of [...this.edges, ...this.leads.flat()]) this.wiring.add(cable);
    this.scene.add(this.wiring); this.wake(true);
  }
  private drop(root: Object3D) { this.scene.remove(root); this.trash.push(root); }

  /** A part held over the table while it is dragged from the box. */
  carry(part: Omit<Part, "id"> | null, fits: boolean) {
    const key = part ? modelKey({ ...part, id: "" }) : "";
    if (this.carried && this.carried.key !== key) { this.drop(this.carried.model.root); this.carried = null; }
    if (part) {
      if (!this.carried) { this.carried = { key, model: buildModel({ ...part, id: "" }, true) }; this.scene.add(this.carried.model.root); }
      this.carried.model.fit({ ...part, id: "" }); this.carried.model.root.position.z = 16;
    }
    this.mark(part ? { x: part.x, y: part.y, good: fits } : null);
  }
  private mark(spot: { x: number; y: number; good: boolean } | null) {
    this.chosen.visible = !!spot;
    if (spot) { this.chosen.position.set(spot.x * STEP, -spot.y * STEP, 0.3); this.chosen.scale.set(4 * STEP, 3 * STEP, 1); const look = this.chosen.material as MeshBasicMaterial; look.color.set(spot.good ? "#ff6b35" : "#d92d20"); look.opacity = spot.good ? 0.16 : 0.3; }
    this.wake(true);
  }

  cable(kind: "edge" | "lead", index: number, terminal: number, color: string, shift: number, flowing: boolean) {
    const item = kind === "edge" ? this.edges[index] : this.leads[index]?.[terminal];
    if (!item) return;
    if (flowing || item.bright.value) this.fresh = true;
    paintCable(item, color, shift, flowing);
  }
  /** Brings the parts to the state of the running circuit. */
  live(stateOf: ((part: Part) => Live) | null, seconds: number) {
    const lights: { model: Model; power: number }[] = [];
    for (const part of this.parts) {
      const held = this.models.get(part.id);
      if (!held) continue;
      const state = stateOf?.(part) ?? REST, before = held.model.root.userData.state as Live | undefined;
      if (held.model.live(state, seconds)) this.wake(true);
      if (!before || Math.abs(before.glow - state.glow) + Math.abs(before.fill - state.fill) > 0.002 || before.angle !== state.angle || part.kind === "summer" && state.glow > 0.02 || before.broken !== state.broken) { held.model.root.userData.state = { ...state }; this.wake(); }
      if (held.model.light && state.glow > 0.04 && !state.broken) lights.push({ model: held.model, power: state.glow });
    }
    lights.sort((a, b) => b.power - a.power);
    this.lamps.forEach((lamp, i) => { const source = lights[i]; lamp.intensity = source ? source.power ** 1.5 * 1500 : 0; if (source) { lamp.color = new Color(source.model.light!.color); lamp.position.copy(source.model.root.position).setZ(source.model.light!.height); } });
  }
  /** Takes the picture if anything has changed. */
  draw(target: HTMLCanvasElement, frame: Frame): boolean {
    if (!this.fresh) return false;
    this.studio.shoot(this.scene, frame, target, this.solid);
    this.fresh = this.solid = false;
    for (const old of this.trash.splice(0)) release(old);
    return true;
  }
  dispose() {
    for (const root of [...this.trash.splice(0), this.scene]) release(root);
    (this.holes?.material as MeshBasicMaterial | undefined)?.map?.dispose(); (this.scene.userData.sun as DirectionalLight).dispose(); this.models.clear();
  }
}
