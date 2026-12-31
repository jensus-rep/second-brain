"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Circuit, Nets } from "@/lib/brain/circuit";
import type { Stage } from "./stage";
import type { Frame } from "./studio";

/** Makes solid circuits. The code for it is only loaded where circuits are shown. */
export type Solid = {
  stage: () => Stage;
  /** A still picture of a circuit; `lit` lets lamps shine although nothing runs. */ picture: (target: HTMLCanvasElement, circuit: Circuit, nets: Nets, frame: Frame, lit: boolean) => void;
};
/** `null` where the device cannot draw them; then the flat drawings take over. */
let solid: Solid | null | undefined, asked = false;
const listeners = new Set<() => void>(), tell = (next: Solid | null) => { solid = next; for (const listener of listeners) listener(); };

async function load() {
  try {
    const [{ Stage }, { Studio }] = await Promise.all([import("./stage"), import("./studio")]), studio = new Studio(), photo = new Stage(studio, true);
    studio.renderer.domElement.addEventListener("webglcontextlost", () => tell(null));
    tell({
      stage: () => new Stage(studio),
      // One table for all pictures; a second is more than any lever needs to come to rest.
      picture(target, circuit, nets, frame, lit) { photo.table(frame, null); photo.show(circuit, nets); photo.live(part => ({ glow: lit && (part.kind === "lampe" || part.kind === "led") ? 0.62 : 0, angle: 0, fill: 0, broken: false }), 1); photo.draw(target, frame); },
    });
  } catch { tell(null); }
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** Undefined while loading. */
export function useSolid(): Solid | null | undefined {
  useEffect(() => { if (!asked) { asked = true; void load(); } }, []);
  return useSyncExternalStore(subscribe, () => solid, () => undefined);
}
