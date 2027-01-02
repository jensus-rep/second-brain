"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useMedia } from "@/hooks/use-media";

export const NARROW = "(width < 840px)";

/** One stage of a way. On a phone only the current one is open, so the whole way fits the screen; elsewhere all of them are. */
export function Stage({ title, label = title, state, detail, current = false, className, children }: { title: string; label?: string; state?: string; detail?: string; current?: boolean; className?: string; children: ReactNode }) {
  const narrow = useMedia(NARROW), [chosen, setChosen] = useState<boolean | null>(null), open = !narrow || (chosen ?? current);
  const name = <><span>{title}</span>{state && <> <small>{state}</small></>}</>;
  return <section aria-label={label} className={className}>
    <h2 className={narrow ? "stage-head" : undefined}>{narrow ? <button type="button" aria-expanded={open} onClick={() => setChosen(!open)}>{name}<ChevronDown aria-hidden="true" /></button> : name}</h2>
    {open && detail && <p className="stage-detail">{detail}</p>}
    {open && children}
  </section>;
}
