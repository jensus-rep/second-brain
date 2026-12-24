"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { formatNumber, plural } from "@/lib/brain/format";
import type { CardStatus } from "@/lib/brain/card-status";
import { MIXED } from "@/lib/brain/daily-round";
import { SideSheet } from "./side-sheet";

/** A Gebiet as Heute shows it. */
export type TopicArea = { id: string; title: string; focused: boolean; status: CardStatus; entries: number };

const detail = ({ status, entries }: TopicArea) => status.due ? `${formatNumber(status.due)} fällig` : status.fresh ? `${formatNumber(status.fresh)} neu` : plural(entries, "Eintrag", "Einträge");

/** The Gebiet for today with one tap, and beside it the switch that keeps a Gebiet in the focus. */
export function TopicChoice({ areas, topicId, onChoose, onFocus }: { areas: TopicArea[]; topicId: string | null; onChoose: (topicId: string | null) => void; onFocus: (topicId: string, focused: boolean) => void }) {
  const [open, setOpen] = useState(false);
  // Switching must not move the rows under the finger, so the order is taken when the sheet opens.
  const [order, setOrder] = useState<string[]>([]);
  const rows = order.flatMap(id => areas.find(area => area.id === id) ?? []), chosen = areas.find(area => area.id === topicId);
  const focus = areas.filter(area => area.focused), mixed = focus.length > 1 ? focus : areas;
  const choose = (id: string | null) => { setOpen(false); if (id !== topicId) onChoose(id); };
  return <>
    <button type="button" className="sb-chip" aria-haspopup="dialog" onClick={() => { setOrder(areas.map(area => area.id)); setOpen(true); }}><span className="sr-only">Thema für heute: </span><span>{chosen?.title ?? MIXED}</span><ChevronDown size={17} aria-hidden="true" /></button>
    <SideSheet open={open} onOpenChange={setOpen} head={<SheetTitle>Thema für heute</SheetTitle>}>
      <div className="sb-topics">
        <button type="button" aria-pressed={!chosen} onClick={() => choose(null)}><strong>{MIXED}</strong><small>{formatNumber(mixed.reduce((sum, area) => sum + area.status.due, 0))} fällig</small></button>
        <span aria-hidden="true">Im Fokus</span>
        {rows.map(area => <div key={area.id}>
          <button type="button" aria-pressed={area.id === chosen?.id} onClick={() => choose(area.id)}><strong>{area.title}</strong><small>{detail(area)}</small></button>
          <Switch checked={area.focused} aria-label={`${area.title} im Fokus`} onCheckedChange={focused => onFocus(area.id, focused)} />
        </div>)}
      </div>
    </SideSheet>
  </>;
}
