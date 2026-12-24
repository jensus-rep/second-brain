import { useRef } from "react";

// A hit in the search opens the entry while the search is still closing: the focus then belongs to where the search was opened.
let latest: HTMLElement | null = null;

/** For a dialog that has no trigger of its own: remembers what had the focus when it opened and gives it back. */
export function useReturnFocus() {
  const origin = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus() {
      const active = document.activeElement as HTMLElement | null;
      origin.current = latest = active?.closest("[role='dialog'][data-state='closed']") ? latest : active;
    },
    onCloseAutoFocus(event: Event) { event.preventDefault(); origin.current?.focus({ preventScroll: true }); },
  };
}
