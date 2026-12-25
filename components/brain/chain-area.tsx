"use client";

import { useMemo, useRef, useState } from "react";
import { useMedia } from "@/hooks/use-media";
import type { Chain } from "@/lib/brain/content-blocks";
import { ChainView, stationNotes } from "./chain";
import { EntryPane } from "./entry-pane";
import { useKnowledge } from "./knowledge-context";
import { usePlace } from "./use-place";

/** The chain of a Gebiet. Where there is room, the chosen entry stands beside it, ready to read. */
export function ChainArea({ chain, focusTopicId }: { chain: Chain; focusTopicId: string }) {
  const { workspace } = useKnowledge()!;
  const wide = useMedia("(width >= 1240px)");
  const stations = useMemo(() => chain.stationen.flatMap(station => station.wege ?? [station]), [chain]);
  const sequence = useMemo(() => [...new Set(stations.flatMap(station => stationNotes(workspace, station)))], [stations, workspace]);
  const [selectedId, setSelectedId] = useState<string>();
  // A link to another folder of the same Gebiet starts there again.
  const [shownFocus, setShownFocus] = useState(focusTopicId);
  if (focusTopicId !== shownFocus) { setShownFocus(focusTopicId); setSelectedId(undefined); }
  const layout = useRef<HTMLDivElement>(null), rail = useRef<HTMLDivElement>(null);
  const focused = stations.find(station => station.thema === focusTopicId);
  const entry = sequence.find(note => note.id === selectedId) ?? (focused && stationNotes(workspace, focused)[0]) ?? sequence[0], next = sequence[sequence.indexOf(entry) + 1];
  usePlace(rail, entry?.id, wide);
  if (!wide || !entry) return <ChainView chain={chain} focusTopicId={focusTopicId} />;
  function select(id: string) {
    setSelectedId(id);
    if (layout.current!.getBoundingClientRect().top < 0) layout.current!.scrollIntoView({ block: "start", behavior: "instant" });
  }
  return <div ref={layout} className="chain-area">
    <div className="chain-rail"><div ref={rail}><ChainView chain={chain} focusTopicId={focusTopicId} selectedId={entry.id} onSelect={select} /></div></div>
    <EntryPane key={entry.id} note={entry} sequence={sequence.map(note => note.id)} next={next} onNext={() => select(next.id)} />
  </div>;
}
