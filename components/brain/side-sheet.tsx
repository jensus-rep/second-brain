"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent } from "@/components/ui/sheet";
import { useReturnFocus } from "@/hooks/use-return-focus";

/** A sheet beside the view on wide screens, from below on phones. The heading is part of `head` or of the content. */
export function SideSheet({ open, onOpenChange, head, children }: { open: boolean; onOpenChange: (open: boolean) => void; head: ReactNode; children: ReactNode }) {
  const focus = useReturnFocus();
  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent className="sb-sheet" showCloseButton={false} aria-describedby={undefined} {...focus}>
      <div className="sb-sheet-head">{head}<SheetClose asChild><Button variant="ghost" size="icon" aria-label="Schließen"><X aria-hidden="true" /></Button></SheetClose></div>
      <div className="sb-sheet-body">{children}</div>
    </SheetContent>
  </Sheet>;
}
