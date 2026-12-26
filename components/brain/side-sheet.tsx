"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent } from "@/components/ui/sheet";
import { useReturnFocus } from "@/hooks/use-return-focus";

/** A sheet beside the view on wide screens, from below on phones. The heading is part of `head` or of the content. */
export function SideSheet({ open, onOpenChange, head, children }: { open: boolean; onOpenChange: (open: boolean) => void; head: ReactNode; children: ReactNode }) {
  const focus = useReturnFocus();
  const drag = useRef<{ id: number; y: number } | null>(null);
  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || (event.target as Element).closest("button,a,input,select") || !window.matchMedia("(width < 840px)").matches) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, y: event.clientY };
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const sheet = event.currentTarget.parentElement!;
    sheet.style.translate = `0 ${Math.max(0, event.clientY - drag.current.y)}px`;
  }
  function release(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    const sheet = event.currentTarget.parentElement!;
    const distance = event.clientY - drag.current.y;
    drag.current = null;
    if (event.type === "pointerup" && distance > Math.min(96, sheet.clientHeight * .25)) onOpenChange(false);
    else {
      if (sheet.style.translate) sheet.animate([{ translate: sheet.style.translate }, { translate: "0 0" }], { duration: 180, easing: "ease-out" });
      sheet.style.removeProperty("translate");
    }
  }
  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent className="sb-sheet" showCloseButton={false} aria-describedby={undefined} {...focus}>
      <div className="sb-sheet-head" onPointerDown={start} onPointerMove={move} onPointerUp={release} onLostPointerCapture={release}>
        {head}<SheetClose asChild><Button variant="ghost" size="icon" aria-label="Schließen"><X aria-hidden="true" /></Button></SheetClose>
      </div>
      <div className="sb-sheet-body">{children}</div>
    </SheetContent>
  </Sheet>;
}
