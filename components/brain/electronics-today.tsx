"use client";

import { useMemo } from "react";
import { Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { labProgress } from "@/lib/brain/electronics";
import type { Workspace } from "@/lib/brain/model";
import { ViewLink } from "./shell";

/** Heute: one line that leads on in the course. */
export function ElectronicsToday({ workspace }: { workspace: Workspace }) {
  const { next, done, total } = useMemo(() => labProgress(workspace), [workspace]);
  return <section className="lab-today" aria-label="Elektronik"><div><Zap aria-hidden="true" /><div><h2>Elektronik</h2><p>{next ? done ? `Mission ${done + 1} von ${total} · ${next.title}` : "Schaltungen bauen und verstehen" : "Alle Missionen geschafft"}</p></div></div>
    <div><Button asChild variant="ghost"><ViewLink to={{ view: "electronics" }}>Übersicht</ViewLink></Button><Button asChild variant="outline"><ViewLink to={{ view: "electronics", itemId: next?.id ?? "labor" }}>{next ? done ? "Weiterbauen" : "Loslegen" : "Ins Labor"}</ViewLink></Button></div></section>;
}
