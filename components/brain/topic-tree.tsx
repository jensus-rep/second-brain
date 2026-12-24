"use client";

import { useId, useMemo, useState, type CSSProperties } from "react";
import { ChevronDown, FolderOpen, Pencil, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Note, Topic } from "@/lib/brain/model";
import { flattenTopics, getTopicDescendantIds, getTopicPathLabel } from "@/lib/brain/topics";

export type TopicTreeProps = {
  topics: Topic[];
  notes: Note[];
  onSelect: (id: string) => void;
  onEdit?: (topic: Topic) => void;
  onCreateChild?: (parentId: string) => void;
};

type TopicNode = { topic: Topic; depth: number; children: TopicNode[] };

export function TopicTree({ topics, notes, onSelect, onEdit, onCreateChild }: TopicTreeProps) {
  const treeId = useId();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState("");
  const filter = query.trim().toLocaleLowerCase("de");
  const roots = useMemo(() => {
    const tree: TopicNode[] = [];
    const ancestors: TopicNode[] = [];
    for (const { topic, depth } of flattenTopics(topics)) {
      const node: TopicNode = { topic, depth, children: [] };
      if (depth === 0) tree.push(node);
      else ancestors[depth - 1].children.push(node);
      ancestors[depth] = node;
      ancestors.length = depth + 1;
    }
    if (!filter) return tree;
    function matching(nodes: TopicNode[]): TopicNode[] {
      return nodes.map(node => ({ ...node, children: matching(node.children) }))
        .filter(node => node.children.length > 0 || node.topic.title.toLocaleLowerCase("de").includes(filter));
    }
    return matching(tree);
  }, [topics, filter]);
  const counts = useMemo(() => {
    const directCounts = new Map<string, number>();
    for (const note of notes) if (!note.archived && note.topicId) directCounts.set(note.topicId, (directCounts.get(note.topicId) ?? 0) + 1);
    return new Map(topics.map(topic => [topic.id, [...getTopicDescendantIds(topics, topic.id)].reduce((total, id) => total + (directCounts.get(id) ?? 0), 0)]));
  }, [topics, notes]);

  function toggle(id: string) {
    setCollapsed(current => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function renderNode({ topic, depth, children }: TopicNode) {
    const isCollapsed = !filter && collapsed.has(topic.id);
    const count = counts.get(topic.id) ?? 0;
    const childId = treeId + "-" + topic.id;
    return <li key={topic.id} className="topic-tree-node">
      <div className="topic-tree-row" style={{ "--topic-depth": depth } as CSSProperties}>
        {children.length > 0 && !filter ? <button type="button" className="topic-tree-toggle" aria-label={topic.title + (isCollapsed ? ": Unterthemen anzeigen" : ": Unterthemen ausblenden")} aria-expanded={!isCollapsed} aria-controls={childId} onClick={() => toggle(topic.id)}><ChevronDown size={16} aria-hidden="true" /></button> : <span className="topic-tree-toggle-space" aria-hidden="true" />}
        <button type="button" className="topic-tree-open" onClick={() => onSelect(topic.id)} title={getTopicPathLabel(topics, topic.id)}>
          <span className={"topic-dot " + topic.color} aria-hidden="true" />
          <span className="topic-tree-copy"><strong>{topic.title}</strong>{topic.description && <span className="topic-tree-description">{topic.description}</span>}<small>{!filter && children.length > 0 && `${children.length} ${children.length === 1 ? "Unterthema" : "Unterthemen"} · `}{count} {count === 1 ? "Notiz" : "Notizen"}{(filter || children.length > 0) && " insgesamt"}</small></span>
        </button>
        {(onCreateChild || onEdit) && <div className="topic-tree-actions">{onCreateChild && <Button type="button" variant="ghost" size="icon" aria-label={"Unterthema für " + topic.title + " anlegen"} title="Unterthema anlegen" onClick={() => onCreateChild(topic.id)}><Plus size={16} /></Button>}{onEdit && <Button type="button" variant="ghost" size="icon" aria-label={topic.title + " bearbeiten"} title="Thema bearbeiten" onClick={() => onEdit(topic)}><Pencil size={15} /></Button>}</div>}
      </div>
      {children.length > 0 && <ul id={childId} className="topic-tree-children" aria-label={"Unterthemen von " + topic.title} hidden={isCollapsed}>{children.map(renderNode)}</ul>}
    </li>;
  }

  if (!topics.length) return <div className="topic-tree-empty"><FolderOpen size={24} aria-hidden="true" /><p>Lege ein Fachthema an. Unterthemen helfen dir, dein Wissen Schritt für Schritt zu ordnen.</p></div>;
  return <>
    {(topics.length > 5 || query) && <div className="search-bar">
      <Search size={20} />
      <Input type="search" aria-label="Themen durchsuchen" placeholder="Themen durchsuchen …" value={query} onChange={event => setQuery(event.target.value)} />
      {query && <button aria-label="Themensuche leeren" onClick={() => setQuery("")}><X size={18} /></button>}
    </div>}
    <nav className="topic-tree" aria-label="Themenstruktur">
      {roots.length ? <ul className="topic-tree-roots">{roots.map(renderNode)}</ul> : <p className="topic-tree-empty" role="status">Kein passendes Thema gefunden.</p>}
    </nav>
  </>;
}
