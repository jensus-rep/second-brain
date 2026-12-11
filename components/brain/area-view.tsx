"use client";

import { useMemo } from "react";
import { ChevronLeft, List, Plus } from "lucide-react";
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
  return <section className="area-view" aria-label={root.title}>
    <button type="button" className="area-back" onClick={onMap}><ChevronLeft size={18} aria-hidden="true" />Landkarte</button>
    <div className="k-head"><h1>{root.title}</h1><div className="k-actions"><Button variant="outline" onClick={onList}><List size={16} />Alle Einträge</Button><Button variant="outline" size="icon" onClick={onNewNote} aria-label="Neue Notiz" title="Neue Notiz"><Plus size={18} /></Button></div></div>
    {found ? <ChainView chain={found.chain} focusTopicId={focusId} /> : timeline ? <TimelineView timeline={timeline} /> : <LogicTree key={root.id + focusId} rootId={root.id} focusId={focusId} />}
  </section>;
}
