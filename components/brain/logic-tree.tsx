"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { splitNoteTitle } from "@/lib/brain/glossary";
import type { Note, Topic, Workspace } from "@/lib/brain/model";
import { getTopicAncestors, getTopicDescendantIds } from "@/lib/brain/topics";
import { useKnowledge } from "./knowledge-context";

type Node = { id: string; title: string; topic?: Topic; note?: Note };

function children(workspace: Workspace, topicId: string): Node[] {
  const topics = workspace.topics.filter(topic => topic.parentId === topicId).map(topic => ({ id: topic.id, title: topic.title, topic }));
  const notes = workspace.notes.filter(note => !note.archived && note.topicId === topicId)
    .sort((a, b) => Number(b.tags.includes("einstieg")) - Number(a.tags.includes("einstieg")) || a.title.localeCompare(b.title, "de"))
    .map(note => { const { head, subtitle } = splitNoteTitle(note.title); return { id: note.id, title: /\d$/.test(head) && subtitle ? `${head.match(/\d+$/)![0]} · ${subtitle}` : head, note }; });
  return [...topics, ...notes];
}

/** A Gebiet from left to right: topic, subtopic, entry. Reads like a driver tree. */
export function LogicTree({ rootId, focusId }: { rootId: string; focusId?: string }) {
  const knowledge = useKnowledge()!;
  const { workspace } = knowledge;
  const [path, setPath] = useState<string[]>(() => {
    const focus = focusId && focusId !== rootId ? workspace.topics.find(topic => topic.id === focusId) : undefined;
    return focus ? [...getTopicAncestors(workspace.topics, focus.id).map(topic => topic.id), focus.id].slice(1) : [];
  });
  const treeRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<{ d: string; active: boolean }[]>([]);
  const columns = useMemo(() => {
    const result: Node[][] = [];
    for (const id of [rootId, ...path]) {
      if (id !== rootId && !result.at(-1)?.some(node => node.id === id && node.topic)) break;
      const nodes = children(workspace, id);
      if (nodes.length) result.push(nodes);
    }
    return result;
  }, [workspace, rootId, path]);
  const selected = path.length ? columns[path.length - 1]?.find(node => node.id === path.at(-1)) : undefined;

  useLayoutEffect(() => {
    const tree = treeRef.current;
    if (!tree) return;
    const draw = () => {
      if (window.matchMedia("(max-width: 767px)").matches) return;
      const base = tree.getBoundingClientRect();
      const cols = [...tree.querySelectorAll<HTMLElement>(".tree-column")];
      setLines(cols.flatMap((column, index) => {
        const from = column.querySelector<HTMLElement>('[aria-pressed="true"]'), next = cols[index + 1];
        if (!from || !next) return [];
        const a = from.getBoundingClientRect(), x = a.right - base.left, y = a.top + a.height / 2 - base.top;
        return [...next.querySelectorAll<HTMLElement>(".tree-node")].map(node => {
          const b = node.getBoundingClientRect(), endX = b.left - base.left, endY = b.top + b.height / 2 - base.top, middle = (x + endX) / 2;
          return { d: `M${x} ${y}C${middle} ${y} ${middle} ${endY} ${endX} ${endY}`, active: node.getAttribute("aria-pressed") === "true" };
        });
      }));
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(tree);
    if (scrollRef.current) observer.observe(scrollRef.current);
    return () => observer.disconnect();
  }, [columns, path]);

  function choose(depth: number, id: string) {
    setPath([...path.slice(0, depth), id]);
    requestAnimationFrame(() => {
      const scroll = scrollRef.current;
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
      if (!scroll) return;
      if (window.matchMedia("(max-width: 767px)").matches && scroll.querySelectorAll(".tree-column").length > depth + 1) {
        scroll.scrollTop = 0;
        scroll.querySelector<HTMLElement>(".tree-column:last-child button")?.focus({ preventScroll: true });
      } else {
        scroll.scrollTo({ left: scroll.scrollWidth, behavior });
        scroll.querySelector<HTMLElement>('.tree-column:last-child [aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest", behavior });
      }
    });
  }

  const scope = selected?.topic ? getTopicDescendantIds(workspace.topics, selected.topic.id) : null;
  const scopeNotes = selected?.note ? [selected.note] : scope ? workspace.notes.filter(note => !note.archived && note.topicId && scope.has(note.topicId)) : [];
  const noteIds = new Set(scopeNotes.map(note => note.id));
  const cardCount = workspace.cards.filter(card => card.noteId && noteIds.has(card.noteId)).length;
  const sequence = columns.at(-1)?.flatMap(node => node.note?.id ?? []);
  const parentIndex = columns.at(-2)?.findIndex(node => node.id === path[columns.length - 2]) ?? -1;
  const parent = columns.at(-2)?.[parentIndex];
  return <div className="logic-tree">
    {parent && <button className="tree-return" type="button" aria-label={`Zurück aus ${parent.title}`} onClick={() => {
      setPath(path.slice(0, columns.length - 2));
      requestAnimationFrame(() => scrollRef.current?.querySelectorAll<HTMLElement>(".tree-column:last-child button")[parentIndex]?.focus());
    }}><ChevronLeft size={18} aria-hidden="true" />{parent.title}</button>}
    <div className="tree-scroll" ref={scrollRef}>
      <div className="tree" ref={treeRef}>
        <svg aria-hidden="true">{lines.map((line, index) => <path key={index} d={line.d} className={line.active ? "is-active" : undefined} />)}</svg>
        {columns.map((nodes, depth) => <div className="tree-column" key={depth}>{nodes.map(node => <button key={node.id} type="button" className={"tree-node" + (node.note ? " is-leaf" : "")} aria-pressed={path[depth] === node.id} onClick={() => choose(depth, node.id)}><span>{node.title}</span>{node.topic && <ChevronRight size={16} aria-hidden="true" />}</button>)}</div>)}
      </div>
    </div>
    {selected && (selected.note || selected.topic?.description || cardCount > 0) && <section className="tree-detail" aria-live="polite">
      <div><h2>{selected.note?.title ?? selected.title}</h2><p>{selected.note ? selected.note.summary : selected.topic?.description}</p></div>
      <div className="k-actions">
        {cardCount > 0 && <Button variant="outline" onClick={() => knowledge.studyNotes([...noteIds])}>{cardCount} {cardCount === 1 ? "Karte" : "Karten"} üben</Button>}
        {selected.note && <Button onClick={() => knowledge.openNote(selected.note!.id, sequence)}>Öffnen</Button>}
      </div>
    </section>}
  </div>;
}
