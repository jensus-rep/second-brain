"use client";

import { useLayoutEffect, useRef } from "react";
import { ArrowLeft, Check, ChevronRight, GraduationCap, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyTitle, EmptyDescription } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { pathProgress, type LearningPath, type Workspace } from "@/lib/brain/model";
import type { SaveWorkspace } from "@/lib/brain/use-brain";

type Props = {
  workspace: Workspace;
  selected?: LearningPath;
  onSelect: (id: string | null) => void;
  onCreate: () => void;
  onEdit: (path: LearningPath) => void;
  onOpenNote: (id: string) => void;
  save: SaveWorkspace;
  saving: boolean;
};

function PathProgress({ path, completed }: { path: LearningPath; completed: string[] }) {
  const { done, total, percent } = pathProgress(path, completed);
  return <div className="path-progress">
    <Progress value={percent} aria-label={`${done} von ${total} Schritten abgeschlossen`} />
    <span>{done} / {total}</span>
  </div>;
}

export function LearningPaths({ workspace, selected, onSelect, onCreate, onEdit, onOpenNote, save, saving }: Props) {
  const previous = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const steps = useRef<HTMLDivElement>(null);
  const selectedId = selected?.id;
  useLayoutEffect(() => {
    if (selectedId) {
      previous.current = selectedId;
      heading.current?.focus({ preventScroll: true });
      const current = steps.current?.querySelector<HTMLElement>(".learning-step:not(.completed)");
      if (current && steps.current && current !== steps.current.querySelector(".learning-step")) {
        steps.current.scrollTop = current.getBoundingClientRect().top - steps.current.getBoundingClientRect().top;
      }
    } else if (previous.current) {
      const button = list.current?.querySelector<HTMLButtonElement>(`[data-path="${CSS.escape(previous.current)}"]`);
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: "nearest", behavior: "instant" });
      previous.current = null;
    }
  }, [selectedId]);

  if (!workspace.paths.length) return <Empty><GraduationCap size={28} /><EmptyTitle>Dein nächstes Lernziel wartet</EmptyTitle><EmptyDescription>Erstelle einen Lernpfad aus deinen Notizen.</EmptyDescription></Empty>;
  if (!selected) return <section className="atlas-board path-browser" aria-label="Alle Lernpfade">
    <div className="path-cards" ref={list}>{workspace.paths.map(path =>
      <button key={path.id} type="button" className="path-card" data-path={path.id} onClick={() => onSelect(path.id)}>
        <h2>{path.title}</h2><ChevronRight size={18} aria-hidden />
        {path.description && <p>{path.description}</p>}
        <PathProgress path={path} completed={workspace.completedStepIds} />
      </button>
    )}</div>
  </section>;

  return <section className="atlas-board path-detail" aria-label={selected.title}>
    <div className="path-toolbar">
      <Button variant="ghost" onClick={() => onSelect(null)}><ArrowLeft size={16} />Alle Lernpfade</Button>
      <Button variant="outline" aria-label="Lernpfad bearbeiten" title="Lernpfad bearbeiten" onClick={() => onEdit(selected)}><Pencil size={15} /><span>Bearbeiten</span></Button>
      <Button aria-label="Neuer Lernpfad" title="Neuer Lernpfad" onClick={onCreate}><Plus size={18} /></Button>
    </div>
    <h1 ref={heading} tabIndex={-1}>{selected.title}</h1>
    <PathProgress path={selected} completed={workspace.completedStepIds} />
    <div className="learning-steps" ref={steps} key={selected.id}>
      {selected.description && <p>{selected.description}</p>}
      {selected.steps.map((step, index) => {
        const note = workspace.notes.find(item => item.id === step.noteId);
        const done = workspace.completedStepIds.includes(step.id);
        return <div className={"learning-step" + (done ? " completed" : "")} key={step.id}>
          <span className="step-number">{done ? <Check size={17} /> : index + 1}</span>
          <div>
            <button type="button" className="path-note" disabled={!note} onClick={() => onOpenNote(step.noteId)}>
              <h3>{note?.title ?? "Notiz nicht verfügbar"}{note?.archived && <span className="badge">Archiviert</span>}</h3><ChevronRight size={17} aria-hidden />
            </button>
            <p>{step.objective || "Lies die Notiz und formuliere deinen wichtigsten Gedanken."}</p>
            <label><Checkbox disabled={saving} checked={done} onCheckedChange={checked => void save(state => ({
              ...state, completedStepIds: checked ? [...state.completedStepIds, step.id] : state.completedStepIds.filter(id => id !== step.id),
            }), checked ? "Lernschritt abgeschlossen" : "Lernschritt wieder geöffnet")} />Abgeschlossen</label>
          </div>
        </div>;
      })}
    </div>
  </section>;
}
