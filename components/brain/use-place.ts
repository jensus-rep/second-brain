import { useEffect, type RefObject } from "react";

/** Keeps the shown entry in sight in the list or chain beside it. What is already visible stays where it is. */
export function usePlace(railRef: RefObject<HTMLElement | null>, entryId: string | undefined, wide: boolean) {
  useEffect(() => {
    const rail = railRef.current, row = rail?.querySelector('[aria-pressed="true"]');
    if (!wide || !entryId || !rail || !row) return;
    const frame = rail.getBoundingClientRect(), place = row.getBoundingClientRect();
    const top = Math.max(frame.top, 0), bottom = Math.min(frame.bottom, window.innerHeight);
    if (place.top >= top && place.bottom <= bottom) return;
    rail.scrollBy({ top: (place.top + place.bottom - top - bottom) / 2, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [railRef, entryId, wide]);
}
