"use client";

import { useMemo } from "react";
import { BookOpen, ChevronLeft, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Topic, Workspace } from "@/lib/brain/model";
import { areaChain, areaTimeline } from "@/lib/brain/content-blocks";
import { TimelineView } from "./timeline";
import { ChainView } from "./chain";
import { LogicTree } from "./logic-tree";

/** One Gebiet: a chain where the order is fixed, otherwise a logic tree. */
export function AreaView({ workspace, root, focusId, onMap, onList, onNewNote }: { workspace: Workspace; root: Topic; focusId?: string; onMap: () => void; onList: () => void; onNewNote: () => void }) {
  const found = useMemo(() => areaChain(workspace.notes, workspace.topics, root.id), [workspace.notes, workspace.topics, root.id]);
  const timeline = useMemo(() => found ? null : areaTimeline(workspace.notes, workspace.topics, root.id), [found, workspace.notes, workspace.topics, root.id]);
  return <section className={found ? "area-view" : "area-view atlas-board"} aria-label={root.title}>
    <div className="k-head">
      <button type="button" className="area-back" aria-label="Landkarte" title="Landkarte" onClick={onMap}><ChevronLeft size={20} aria-hidden="true" /></button>
      <h1>{root.title}</h1>
      <div className="k-actions">
        <Button variant="outline" onClick={onList} aria-label="Alle Einträge" title="Alle Einträge"><BookOpen size={18} /><span>Alle Einträge</span></Button>
        <Button variant="outline" size="icon" onClick={onNewNote} aria-label="Neue Notiz" title="Neue Notiz"><Plus size={18} /></Button>
      </div>
    </div>
    {found ? <ChainView chain={found.chain} focusTopicId={focusId} /> : timeline ? <TimelineView key={root.id} timeline={timeline} standalone /> : <LogicTree key={root.id + focusId} rootId={root.id} focusId={focusId} />}
  </section>;
}
