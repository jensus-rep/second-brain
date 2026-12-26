"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { noteHash, parseNoteHash, parseRoute, routeHash, type Route } from "@/lib/brain/routes";

/** What the browser keeps with every address: how many places lie behind it and, for an open entry, how many entries it is above which view and from which entry a link led to it. */
type Place = { step: number; noteDepth: number; below: string; from: string };
function place(): Place {
  const { step = 0, noteDepth = 0, below = "", from = "" } = (window.history.state ?? {}) as Partial<Place>;
  return { step, noteDepth, below, from };
}
// The start page has no hash; its bare address keeps the query of the page.
const address = (hash: string) => hash || window.location.pathname + window.location.search;
const push = (hash: string, noteDepth = 0, below = "", from = "") => window.history.pushState({ step: place().step + 1, noteDepth, below, from }, "", address(hash));
const replaceWith = (hash: string) => window.history.replaceState({ step: place().step, noteDepth: 0, below: "", from: "" }, "", address(hash));

/**
 * The place in the app: a view and, above it, an open entry. Both have an address, so back, reload
 * and a saved link work. `mayLeave` can hold the learner while answers are not saved yet.
 */
export function useNavigation({ mayLeave, onEnter }: { mayLeave: () => boolean; onEnter: (route: Route, from: Route) => void }) {
  const [route, setRoute] = useState<Route>({ view: "home" });
  const [noteId, setNoteId] = useState<string | null>(null);
  /** The entry whose link led to the open one. */
  const [fromId, setFromId] = useState("");
  const shown = useRef(route);
  const handlers = useRef({ mayLeave, onEnter });
  useLayoutEffect(() => { handlers.current = { mayLeave, onEnter }; });

  const enter = useCallback((next: Route) => {
    const from = shown.current;
    shown.current = next;
    setRoute(next);
    handlers.current.onEnter(next, from);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  /** `replace` takes the place of the current address; within the same view everything else stays as it is. */
  const go = useCallback((target: Route, { replace = false }: { replace?: boolean } = {}): boolean => {
    if (!handlers.current.mayLeave()) return false;
    const hash = routeHash(target), sameView = target.view === shown.current.view;
    // The same place twice in a row would make the back button look broken.
    if (replace || hash === routeHash(shown.current) && !parseNoteHash(window.location.hash)) replaceWith(hash);
    else push(hash);
    setNoteId(null);
    if (replace && sameView) { shown.current = target; setRoute(target); } else enter(target);
    return true;
  }, [enter]);

  /** Back to where the learner came from; without such a step to the fallback. */
  const leave = useCallback((fallback: Route) => {
    if (!handlers.current.mayLeave()) return;
    if (place().step > 0) window.history.back();
    else go(fallback, { replace: true });
  }, [go]);

  const openNote = useCallback((id: string, from = "") => {
    push(noteHash(id), place().noteDepth + 1, routeHash(shown.current), from);
    setNoteId(id);
    setFromId(from);
  }, []);
  const backToNote = useCallback(() => window.history.back(), []);

  /** Back to the view below, past all entries that were opened one from another. */
  const closeNote = useCallback(() => {
    const { noteDepth } = place();
    if (noteDepth > 0) { window.history.go(-noteDepth); return; }
    replaceWith(routeHash(shown.current));
    setNoteId(null);
  }, []);

  useEffect(() => {
    function read() {
      const id = parseNoteHash(window.location.hash), { noteDepth, below } = place();
      // An entry comes back above the view it was opened from; a saved link to it changes nothing below.
      const hash = id ? noteDepth ? below : routeHash(shown.current) : window.location.hash;
      const target = parseRoute(hash);
      if (routeHash(target) !== routeHash(shown.current)) {
        // Unsaved answers stay on screen, and so does their address.
        if (!handlers.current.mayLeave()) { push(routeHash(shown.current)); return; }
        enter(target);
      }
      setNoteId(id);
      setFromId(id ? place().from : "");
    }
    read();
    window.addEventListener("popstate", read);
    window.addEventListener("hashchange", read);
    return () => { window.removeEventListener("popstate", read); window.removeEventListener("hashchange", read); };
  }, [enter]);

  return { route, noteId, fromId, go, leave, openNote, backToNote, closeNote };
}
