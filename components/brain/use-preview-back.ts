"use client";

import { useCallback, useEffect, useRef } from "react";

/** One browser step for a temporary view. Pop it before opening a full entry. */
export function usePreviewBack(onClose: () => void) {
  const marker = useRef<string | null>(null);
  const after = useRef<(() => void) | undefined>(undefined);
  const leaving = useRef(false);
  const begin = useCallback(() => {
    if (marker.current) return;
    marker.current = crypto.randomUUID();
    history.pushState({ ...history.state, preview: marker.current }, "");
  }, []);
  const close = useCallback((then?: () => void) => {
    // Escape can reach both a sheet's key handler and Radix's dismiss handler.
    if (leaving.current) return;
    if (marker.current && history.state?.preview === marker.current) {
      leaving.current = true;
      after.current = then;
      history.back();
    } else {
      marker.current = null;
      onClose();
      then?.();
    }
  }, [onClose]);
  useEffect(() => {
    function back() {
      if (!marker.current || history.state?.preview === marker.current) return;
      leaving.current = false;
      marker.current = null;
      const next = after.current;
      after.current = undefined;
      onClose();
      next?.();
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [onClose]);
  return { begin, close };
}
