import { useCallback, useRef } from "react";
import type { KnowledgeMapData } from "@/lib/brain/knowledge-map";
import { routeHash, type Route } from "@/lib/brain/routes";
import { shareColor } from "./entry-parts";

const motionAllowed = () => window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
const timing = { duration: 340, easing: "cubic-bezier(.22,.8,.25,1)" };

function moveTitle(title: Element, from: DOMRect) {
  const to = title.getBoundingClientRect();
  if (!to.height || !from.height || from.bottom < 0) return;
  const scale = Math.min(1.7, Math.max(.5, from.height / to.height));
  const dx = from.left - to.left;
  const dy = from.top - to.top + (from.height - to.height) / 2;
  title.animate([
    { transform: `translate(${dx}px,${dy}px) scale(${scale})`, opacity: .65 },
    { transform: "none", opacity: 1 },
  ], timing);
}

/** Keep only geometry across navigation. The destination can mount after its code loads. */
export function useLandscapeMotion() {
  const origin = useRef<{ title: DOMRect; ring: DOMRect } | null>(null);
  const returning = useRef<{ id: string; title: DOMRect } | null>(null);
  const lastMap = useRef<KnowledgeMapData | null>(null);

  function depart(next: Route, from: Route) {
    origin.current = returning.current = null;
    if (!motionAllowed() || document.querySelector('[role="dialog"][data-state="open"]')) return;
    if (from.view === "home" && next.view === "area") {
      const href = routeHash({ view: "area", topicId: next.topicId });
      const group = document.querySelector(`.landscape-map a[href="${CSS.escape(href)}"]`)?.closest("g");
      const title = group?.querySelector(".landscape-title"), ring = group?.querySelector(".landscape-area");
      if (title && ring) origin.current = { title: title.getBoundingClientRect(), ring: ring.getBoundingClientRect() };
    } else if (from.view === "area" && next.view === "home") {
      const area = document.querySelector<HTMLElement>(".area-view");
      const title = area?.querySelector("h1");
      if (area?.dataset.area && title) returning.current = { id: area.dataset.area, title: title.getBoundingClientRect() };
    }
  }

  const showArea = useCallback((area: HTMLElement | null) => {
    const start = origin.current;
    if (!area || !start) return;
    origin.current = null;
    if (!motionAllowed()) return;
    const bounds = area.getBoundingClientRect();
    const { left, top, width } = start.ring;
    const x = left + width / 2 - bounds.left, y = top + width / 2 - bounds.top;
    const radius = Math.hypot(innerWidth, innerHeight);
    const heading = area.querySelector("h1");
    if (heading) moveTitle(heading, start.title);
    for (const part of area.querySelectorAll(":scope > :not(.sb-head), .sb-head > :not(h1)")) {
      part.animate([{ opacity: 0 }, { opacity: 1 }], { ...timing, delay: 145, duration: 180, fill: "backwards" });
    }
    // Continue the selected ring beyond the map, even while the layout changes.
    const ring = document.createElement("div");
    ring.className = "landscape-ripple";
    ring.setAttribute("aria-hidden", "true");
    Object.assign(ring.style, { left: left + "px", top: top + "px", width: width + "px", height: width + "px" });
    document.body.append(ring);
    const ripple = ring.animate([
      { transform: "scale(1)", opacity: .8 },
      { transform: "scale(2.4)", opacity: 0 },
    ], timing);
    ripple.onfinish = ripple.oncancel = () => ring.remove();
    area.animate([
      { clipPath: `circle(${width / 2 + 32}px at ${x}px ${y}px)` },
      { clipPath: `circle(${radius}px at ${x}px ${y}px)` },
    ], timing);
  }, []);

  const showMap = useCallback((svg: SVGSVGElement, data: KnowledgeMapData) => {
    const previous = lastMap.current, back = returning.current;
    lastMap.current = data;
    returning.current = null;
    if (!motionAllowed()) return false;
    if (!previous) return true;
    if (!back && previous === data) return false;
    const pair = (map: KnowledgeMapData, a: number, b: number) => JSON.stringify([map.areas[a].id, map.areas[b].id].sort());
    const existing = new Set(previous.links.map(([a, b]) => pair(previous, a, b)));
    const links = svg.querySelectorAll(".landscape-link");
    data.links.forEach(([a, b], i) => {
      if (!existing.has(pair(data, a, b))) links[i].animate([
        { transform: "scale(0)", stroke: "var(--accent-line)" },
        { transform: "none", stroke: "var(--k-strong)" },
      ], { ...timing, duration: 500 });
    });
    const groups = svg.querySelectorAll("g");
    data.areas.forEach((area, index) => {
      const group = groups[index];
      const before = previous.areas.find(item => item.id === area.id);
      if (back?.id === area.id) {
        moveTitle(group.querySelector(".landscape-title")!, back.title);
        group.querySelector(".landscape-area")!.animate([
          { transform: "scale(1.55)", stroke: "var(--accent-line)", opacity: .2 },
          { transform: "none", stroke: "var(--k-line)", opacity: 1 },
        ], timing);
      } else if (back) {
        group.animate([{ opacity: 0 }, { opacity: 1 }], { ...timing, duration: 240 });
      }
      if (before === area) return;
      const folders = group.querySelectorAll(".landscape-folder");
      area.folders.forEach((folder, i) => {
        const old = before?.folders.find(item => item.id === folder.id);
        if (old && old.notes === folder.notes && old.reviewed === folder.reviewed && old.cards === folder.cards) return;
        const scale = old ? Math.max(.65, Math.min(1.25, Math.sqrt(old.notes / folder.notes))) : .2;
        folders[i].animate([
          { transform: `scale(${scale})`, stroke: "var(--accent-line)", strokeWidth: 3, fill: shareColor(old?.cards ? old.reviewed / old.cards : 0) },
          { transform: "none", stroke: "var(--accent-line)", strokeWidth: 0, fill: shareColor(folder.cards ? folder.reviewed / folder.cards : 0) },
        ], { ...timing, duration: 550 });
      });
    });
    return false;
  }, []);
  return { depart, showArea, showMap };
}
