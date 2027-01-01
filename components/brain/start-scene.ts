import type { KnowledgeMapData } from "@/lib/brain/knowledge-map";

// The entrance: everything that was collected stands as one dot each in the app's mark, a thought runs
// through it, and then every dot flies to the Gebiet it belongs to. It plays once after the app was opened.

/** One half of the mark in a box of 64; the second half is its mirror image. */
export const MARK_HALF = "M29 14 Q29 6.5 21.5 6.5 A10 10 0 0 0 11.5 18 A15.5 15.5 0 0 0 11.5 46 A10 10 0 0 0 21.5 57.5 Q29 57.5 29 50 Z";
const INK = "#111113", ACCENT = "#ff6b35";
const GROW = 620, THINK = 1180, FLIGHT = 760, AREA_STEP = 75, MAX_DOTS = 1100;

type Dot = { x: number; y: number; r: number; half: 0 | 1; toX: number; toY: number; delay: number; bend: number; lag: number };

// The same picture every time: a small generator with a fixed seed.
function random(seed: number) {
  return () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const outBack = (t: number) => 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2;
const inOut = (t: number) => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

/** Evenly scattered places inside one half of the mark. */
function placesInHalf(context: CanvasRenderingContext2D, count: number, rng: () => number): [number, number][] {
  const path = new Path2D(MARK_HALF);
  for (let gap = Math.sqrt(1050 / Math.max(1, count)); ; gap *= .96) {
    const places: [number, number][] = [];
    for (let row = 0, y = 7; y < 57; y += gap * .87, row++) for (let x = 2 + (row % 2 ? gap / 2 : 0); x < 29; x += gap) {
      const px = x + (rng() - .5) * gap * .5, py = y + (rng() - .5) * gap * .5;
      if (context.isPointInPath(path, px, py)) places.push([px, py]);
    }
    if (places.length >= count) { for (let i = places.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [places[i], places[j]] = [places[j], places[i]]; } return places.slice(0, count); }
  }
}

/** Plays the entrance over the finished map. Any touch, key or wheel ends it at once. */
export function playStartScene(svg: SVGSVGElement, data: KnowledgeMapData) {
  const width = svg.clientWidth, height = svg.clientHeight, canvas = document.createElement("canvas"), context = canvas.getContext("2d");
  const groups = [...svg.querySelectorAll<SVGGElement>("g")];
  if (!context || !groups.length || !width || !height) return;
  const rng = random(218), size = Math.min(width * .74, height * .9, 620), unit = size / 64, left = (width - size) / 2, top = (height - size) / 2;
  const density = Math.min(1, MAX_DOTS / Math.max(1, data.areas.reduce((sum, area) => sum + area.folders.reduce((all, folder) => all + folder.notes + folder.cards, 0), 0)));

  const dots: Dot[] = [];
  groups.forEach((group, index) => {
    const folders = group.querySelectorAll<SVGCircleElement>(".landscape-folder");
    data.areas[index].folders.forEach((folder, position) => {
      const circle = folders[position], cx = circle.cx.baseVal.value, cy = circle.cy.baseVal.value, radius = circle.r.baseVal.value;
      // Entries are the large dots, their cards the fine ones.
      const add = (count: number, r: number) => { for (let i = 0; i < Math.round(count); i++) {
        const angle = rng() * Math.PI * 2, distance = Math.sqrt(rng()) * radius * .82;
        dots.push({ x: 0, y: 0, r: r * (.85 + rng() * .3), half: 0, toX: cx + Math.cos(angle) * distance, toY: cy + Math.sin(angle) * distance, delay: THINK + index * AREA_STEP + rng() * 210, bend: (rng() - .5) * .55, lag: rng() });
      } };
      add(Math.max(1, folder.notes), Math.max(2.1, unit * .34)); add(folder.cards * density, Math.max(1.2, unit * .19));
    });
  });
  // Shuffled, so both halves hold a bit of everything.
  for (let i = dots.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [dots[i], dots[j]] = [dots[j], dots[i]]; }
  const halves = [placesInHalf(context, Math.ceil(dots.length / 2), rng), placesInHalf(context, Math.ceil(dots.length / 2), rng)];
  dots.forEach((dot, index) => { const half = (index % 2) as 0 | 1, [x, y] = halves[half][index >> 1]; dot.half = half; dot.x = left + (half ? 64 - x : x) * unit; dot.y = top + y * unit; });
  // Short ways between neighbours carry the thought.
  const ways: [Dot, Dot][] = [];
  for (let i = 0; i < dots.length && ways.length < 260; i += 2) {
    const near = dots.slice(i + 1, i + 260).find(other => { const distance = Math.hypot(other.x - dots[i].x, other.y - dots[i].y); return distance > unit * 2 && distance < unit * 7; });
    if (near) ways.push([dots[i], near]);
  }

  const scale = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = width * scale; canvas.height = height * scale;
  canvas.className = "start-scene"; canvas.setAttribute("aria-hidden", "true");
  svg.after(canvas);
  const animations: Animation[] = [], play = (element: Element | null, frames: Keyframe[], options: KeyframeAnimationOptions) => { if (element) animations.push(element.animate(frames, { fill: "backwards", ...options })); };
  const spring = "cubic-bezier(.2,1.25,.35,1)", calm = "cubic-bezier(.2,.8,.25,1)";
  groups.forEach((group, index) => {
    const delay = THINK + index * AREA_STEP;
    play(group.querySelector(".landscape-area"), [{ transform: "scale(.5)", opacity: 0 }, { transform: "none", opacity: 1 }], { delay: delay + 330, duration: 620, easing: calm });
    play(group.querySelector(".landscape-title"), [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { delay: delay + 720, duration: 380, easing: calm });
    group.querySelectorAll(".landscape-folder").forEach((folder, position) => play(folder.parentElement, [{ transform: "scale(0)" }, { transform: "none" }], { delay: delay + 480 + Math.min(position, 8) * 32, duration: 560, easing: spring }));
  });
  svg.querySelectorAll(".landscape-link").forEach(link => play(link, [{ opacity: 0, transform: "scale(0)" }, { opacity: 1, transform: "none" }], { delay: THINK + FLIGHT + 300, duration: 520, easing: calm }));
  const end = THINK + FLIGHT + 220 + (groups.length - 1) * AREA_STEP;

  const outline = new Path2D(MARK_HALF);
  function draw(time: number) {
    const ctx = context!;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    // The mark itself: its line closes around the dots and opens again when they leave.
    const shown = Math.min(clamp((time - 220) / 380), 1 - clamp((time - THINK) / 190));
    if (shown > 0) for (const half of [0, 1]) {
      const grown = (.9 + .1 * outBack(clamp(time / GROW))) * (1 + .05 * clamp((time - THINK) / 190));
      ctx.save();
      ctx.globalAlpha = shown;
      ctx.translate(width / 2, height / 2); ctx.scale(unit * grown * (half ? -1 : 1), unit * grown); ctx.translate(-32, -32);
      ctx.lineWidth = 1.5; ctx.lineJoin = "round"; ctx.strokeStyle = half ? ACCENT : INK;
      ctx.setLineDash([150]); ctx.lineDashOffset = 150 * (1 - clamp((time - 200) / 460));
      ctx.stroke(outline);
      ctx.restore();
    }
    // A thought runs through both halves, twice.
    const wave = (x: number, y: number) => {
      const place = (x - left) / size + (y - top) / size * .35, at = (time - GROW + 130) / 400;
      return Math.max(0, 1 - Math.abs(at - place) * 6, 1 - Math.abs(at - .62 - place) * 6) * (1 - clamp((time - THINK) / 120));
    };
    ctx.lineWidth = Math.max(1, unit * .15);
    for (const [a, b] of ways) {
      const strength = wave((a.x + b.x) / 2, (a.y + b.y) / 2);
      if (strength < .04) continue;
      ctx.globalAlpha = strength * .85; ctx.strokeStyle = a.half ? INK : ACCENT;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const half of [0, 1]) {
      ctx.fillStyle = half ? ACCENT : INK;
      ctx.beginPath();
      for (const dot of dots) {
        if (dot.half !== half) continue;
        const grown = outBack(clamp((time - dot.lag * 170) / (GROW - 170))), spread = .15 + .85 * grown;
        let x = width / 2 + (dot.x - width / 2) * spread, y = height / 2 + (dot.y - height / 2) * spread, r = dot.r * Math.min(1, .35 + grown) * (1 + .9 * wave(dot.x, dot.y));
        const way = clamp((time - dot.delay) / FLIGHT);
        if (way > 0) {
          const t = inOut(way), dx = dot.toX - x, dy = dot.toY - y, arc = Math.sin(t * Math.PI) * dot.bend;
          x += dx * t - dy * arc; y += dy * t + dx * arc;
          r *= 1 - clamp((way - .8) / .2);
        }
        if (r > .1) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }
      }
      ctx.fill();
    }
  }

  let frame = 0, began = 0;
  const stops = ["pointerdown", "keydown", "wheel"] as const;
  function finish() {
    cancelAnimationFrame(frame);
    canvas.remove();
    for (const stop of stops) window.removeEventListener(stop, skip);
  }
  function skip() { for (const animation of animations) if (animation.playState !== "finished") animation.finish(); finish(); }
  function tick(now: number) {
    began ||= now;
    if (!canvas.isConnected || now - began > end) { finish(); return; }
    draw(now - began);
    frame = requestAnimationFrame(tick);
  }
  for (const stop of stops) window.addEventListener(stop, skip, { passive: true });
  frame = requestAnimationFrame(tick);
}
