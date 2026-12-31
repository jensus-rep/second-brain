"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { netsOf, type Circuit } from "@/lib/brain/circuit";
import type { Frame } from "./studio";
import { useSolid, type Solid } from "./use-solid";

// Pictures are taken one per frame, so that a page full of them still scrolls smoothly.
const waiting: (() => void)[] = [];
let busy = false;
function next() { const job = waiting.shift(); if (!job) { busy = false; return; } job(); requestAnimationFrame(next); }
function enqueue(job: () => void) { waiting.push(job); if (!busy) { busy = true; requestAnimationFrame(next); } return () => { const at = waiting.indexOf(job); if (at >= 0) waiting.splice(at, 1); }; }

/** A circuit as a still picture of the solid models. It is taken when it comes into view. */
export function SolidPicture({ circuit, frame, lit = false, className, children }: { circuit: Circuit; frame: Frame; lit?: boolean; className?: string; /** Drawn instead where solid models are not possible. */ children: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null), solid = useSolid(), nets = useMemo(() => netsOf(circuit), [circuit]), { left, top, width, height } = frame;
  useEffect(() => {
    const element = canvas.current;
    if (!element || !solid) return;
    let cancel = () => {}, seen = false;
    const order = () => { cancel(); cancel = enqueue(() => take(solid, element)); };
    const take = (studio: Solid, target: HTMLCanvasElement) => {
      const style = getComputedStyle(target), w = target.clientWidth - parseFloat(style.paddingLeft) * 2, h = target.clientHeight - parseFloat(style.paddingTop) * 2, ratio = Math.min(2, window.devicePixelRatio || 1);
      if (w < 2 || h < 2) return;
      target.width = Math.round(w * ratio); target.height = Math.round(h * ratio);
      const scale = Math.min(w / width, h / height), all = { width: w / scale, height: h / scale };
      studio.picture(target, circuit, nets, { left: left + (width - all.width) / 2, top: top + (height - all.height) / 2, ...all }, lit);
      target.dataset.ready = "";
    };
    const watcher = new IntersectionObserver(entries => { if (!seen && entries.at(-1)!.isIntersecting) { seen = true; order(); } }, { rootMargin: "400px" });
    let size = "";
    const resizer = new ResizeObserver(() => { const now = `${element.clientWidth}x${element.clientHeight}`; if (size && size !== now && seen) order(); size = now; });
    watcher.observe(element); resizer.observe(element);
    return () => { cancel(); watcher.disconnect(); resizer.disconnect(); };
  }, [solid, circuit, nets, left, top, width, height, lit]);
  if (solid === null) return children;
  return <canvas ref={canvas} className={"solid-picture " + (className ?? "")} width={Math.round(width * 2)} height={Math.round(height * 2)} aria-hidden="true" />;
}
