import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject, type TouchEvent } from "react";

// Reading on a phone: a text is laid out in pages that fit the screen and is turned, not scrolled.
// The blocks stay where they are; what belongs to another page carries `data-off` and takes no room.

export const PHONE = "(width < 768px)";
/** Wrappers whose children are the blocks of the text. */
const WRAPPER = ".prose-brain, .sb-text, [data-pages]";
const isHeading = (element: HTMLElement) => /^H[1-6]$/.test(element.tagName);
/** Stays with what follows: a heading, or a line that announces a list or a figure. */
const leadsOn = (element: HTMLElement) => isHeading(element) || element.tagName === "P" && /:\s*$/.test(element.textContent ?? "");

type Block = { element: HTMLElement; top: number; bottom: number };
export type Pages = { index: number; count: number; turn: (by: 1 | -1) => boolean; show: (element: Element) => void };
type Options = { on: boolean; root: RefObject<HTMLElement | null>; /** What holds the text; a change starts at the first page. */ content: string; /** Name under which the place is remembered for a while. */ place?: string; /** The height a page may have. */ room: () => number; /** Called after a page was turned. */ onTurn?: () => void };

/** Distance to `root` without the effect of a running transition. */
function topOf(element: HTMLElement, root: HTMLElement): number {
  let top = 0;
  for (let node: HTMLElement | null = element; node && node !== root && root.contains(node); node = node.offsetParent as HTMLElement | null) top += node.offsetTop;
  return top;
}
function blocksOf(root: HTMLElement, room: number): { blocks: HTMLElement[]; wrappers: HTMLElement[] } {
  const blocks: HTMLElement[] = [], wrappers: HTMLElement[] = [];
  const add = (parent: HTMLElement) => { for (const child of parent.children) {
    if (!(child instanceof HTMLElement)) continue;
    // A table stands as a list of cards on a phone, so it may be parted between two rows.
    if (child.matches(".markdown-table") && child.offsetHeight > room * .5) {
      const rows = [...child.querySelectorAll<HTMLElement>("tbody > tr")].filter(row => getComputedStyle(row).display !== "table-row");
      if (rows.length > 1) { wrappers.push(child); blocks.push(...rows); continue; }
    }
    // A long list may go on over several pages; its numbers have to survive that.
    const list = (child.tagName === "UL" || child.tagName === "OL") && child.offsetHeight > room * .4;
    if (!list && !child.matches(WRAPPER)) { if (child.offsetHeight > 0) blocks.push(child); continue; }
    if (child.tagName === "OL") [...child.children].forEach((item, index) => { if (item instanceof HTMLLIElement) item.value = ((child as HTMLOListElement).start || 1) + index; });
    wrappers.push(child); add(child);
  } };
  add(root);
  return { blocks, wrappers };
}
/** Where pages begin. A page ends before the block that no longer fits, and never with a heading. The block `pin` keeps its place at the top. */
export function pageStarts(blocks: { top: number; bottom: number; leads: boolean; chapter: boolean }[], room: number, pin = 0): number[] {
  const starts = [0];
  for (let index = 1; index < blocks.length; index++) {
    const from = starts.at(-1)!, { top, bottom, chapter } = blocks[index];
    if (index === pin) { starts.push(index); continue; }
    if (bottom - blocks[from].top <= room && !(chapter && top - blocks[from].top > room * .5)) continue;
    let at = index;
    while (at - 1 > from && blocks[at - 1].leads) at--;
    if (at === from + 1 && blocks[from].leads) { if (index === at) continue; at = index; }
    starts.push(at);
  }
  return starts;
}

/** The block each text was left at. Who follows a link and comes back reads on there. */
const places = new Map<string, { block: number; at: number }>(), PLACE_TIME = 1_800_000;
const placeOf = (name: string | undefined) => { const place = places.get(name ?? ""); return place && Date.now() - place.at < PLACE_TIME ? place.block : 0; };

export function usePages({ on, root, content, place: name, room, onTurn }: Options): Pages {
  const [place, setPlace] = useState({ index: 0, count: 1 });
  const now = useRef({ element: null as HTMLElement | null, blocks: [] as Block[], wrappers: [] as HTMLElement[], starts: [0], index: 0, width: 0, room: 0, touched: false });
  const call = useRef({ room, onTurn });
  useEffect(() => { call.current = { room, onTurn }; });

  const paint = useCallback(() => {
    const { blocks, wrappers, starts, index } = now.current, from = starts[index] ?? 0, to = starts[index + 1] ?? blocks.length;
    blocks.forEach(({ element }, at) => element.toggleAttribute("data-off", at < from || at >= to));
    for (const wrapper of wrappers) wrapper.toggleAttribute("data-off", !blocks.some(({ element }, at) => at >= from && at < to && wrapper.contains(element)));
    setPlace(before => before.index === index && before.count === starts.length ? before : { index, count: starts.length });
  }, []);
  /** Lays the text out anew; the block with this number begins the page that is shown. */
  const layout = useCallback((anchor = 0) => {
    const { element } = now.current;
    if (!element) return;
    for (const node of element.querySelectorAll("[data-off]")) node.removeAttribute("data-off");
    const space = Math.max(200, call.current.room()), { blocks, wrappers } = blocksOf(element, space);
    const measured = blocks.map(block => { const top = topOf(block, element); return { element: block, top, bottom: top + block.offsetHeight }; });
    const at = Math.min(anchor, Math.max(0, measured.length - 1));
    const starts = pageStarts(measured.map(({ element: block, top, bottom }) => ({ top, bottom, leads: leadsOn(block), chapter: block.tagName === "H2" })), space, at), index = Math.max(0, starts.indexOf(at));
    Object.assign(now.current, { blocks: measured, wrappers, starts, index, width: element.clientWidth, room: space });
    paint();
  }, [paint]);

  useLayoutEffect(() => {
    const element = root.current;
    if (!on || !element) return;
    Object.assign(now.current, { element, touched: false });
    layout(placeOf(name));
    const first = () => now.current.starts[now.current.index] ?? 0;
    // Pictures arrive late and the phone may be turned. What the reader opens by hand may grow beyond the screen.
    const check = () => {
      const { width, room: space, touched, blocks, starts, index } = now.current;
      const changed = element.clientWidth !== width || Math.abs(call.current.room() - space) > 40;
      const grown = !touched && blocks.slice(starts[index], starts[index + 1]).some(({ element: block, top, bottom }) => Math.abs(block.offsetHeight - (bottom - top)) > 6);
      const replaced = blocks.slice(starts[index], starts[index + 1]).some(({ element: block }) => !block.isConnected);
      if (changed || grown || replaced) layout(first());
    };
    const observer = new ResizeObserver(check), rebuilt = new MutationObserver(check);
    const touch = () => { now.current.touched = true; }, resize = () => layout(first());
    observer.observe(element); rebuilt.observe(element, { childList: true, subtree: true }); element.addEventListener("pointerdown", touch); window.addEventListener("resize", resize);
    return () => {
      observer.disconnect(); rebuilt.disconnect(); element.removeEventListener("pointerdown", touch); window.removeEventListener("resize", resize);
      for (const node of element.querySelectorAll("[data-off]")) node.removeAttribute("data-off");
      setPlace({ index: 0, count: 1 });
    };
  }, [on, root, content, name, layout]);

  const go = useCallback((index: number) => {
    const state = now.current, by = Math.sign(index - state.index);
    state.index = index; state.touched = false;
    // A text read to its end begins anew.
    if (name) places.set(name, { block: index < state.starts.length - 1 ? state.starts[index] : 0, at: Date.now() });
    paint();
    if (by && window.matchMedia("(prefers-reduced-motion: no-preference)").matches) state.element?.animate([{ opacity: 0, translate: `${by * 26}px 0` }, { opacity: 1, translate: "0 0" }], { duration: 190, easing: "cubic-bezier(.2,.8,.25,1)" });
    call.current.onTurn?.();
  }, [paint, name]);
  const turn = useCallback((by: 1 | -1) => {
    const { index, starts } = now.current, next = index + by;
    if (next < 0 || next >= starts.length) return false;
    go(next);
    return true;
  }, [go]);
  const show = useCallback((element: Element) => {
    const { blocks, starts } = now.current, at = blocks.findIndex(block => block.element.contains(element));
    if (at >= 0) go(Math.max(0, starts.findLastIndex(start => start <= at)));
  }, [go]);
  return { ...place, turn, show };
}

/** A swipe to the side turns the page, unless what lies under the finger moves itself. */
export function useSwipe(turn: (by: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (event: TouchEvent<HTMLElement>) => {
      start.current = null;
      if (event.touches.length !== 1 || (event.target as Element).closest('input,textarea,select,video,audio,[role="slider"],.markdown-table-scroll')) return;
      for (let node: Element | null = event.target as Element; node && node !== event.currentTarget; node = node.parentElement) if (node.scrollWidth > node.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(node).overflowX)) return;
      const { clientX: x, clientY: y } = event.touches[0];
      // The edges belong to the gestures of the phone.
      if (x > 28 && x < innerWidth - 28) start.current = { x, y };
    },
    onTouchEnd: (event: TouchEvent<HTMLElement>) => {
      const from = start.current; start.current = null;
      if (!from || event.touches.length || window.getSelection()?.isCollapsed === false) return;
      const dx = event.changedTouches[0].clientX - from.x, dy = event.changedTouches[0].clientY - from.y;
      if (Math.abs(dx) >= Math.max(60, Math.abs(dy) * 2)) turn(dx < 0 ? 1 : -1);
    },
  };
}

const MODE = "sb-lesen", listeners = new Set<() => void>();
type Mode = "pages" | "scroll";
const readMode = (): Mode => { try { return localStorage.getItem(MODE) === "scroll" ? "scroll" : "pages"; } catch { return "pages"; } };
/** Whether entries are turned or scrolled on this phone. */
export function useReadingMode(): [Mode, (mode: Mode) => void] {
  const mode = useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, readMode, (): Mode => "pages");
  return [mode, next => { try { localStorage.setItem(MODE, next); } catch { /* Private windows simply forget it. */ } listeners.forEach(listener => listener()); }];
}
