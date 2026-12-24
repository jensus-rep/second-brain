/**
 * Reads the Mermaid sources that notes and cards use (flowcharts and mind maps) and picks the form
 * that shows them best. Anything outside this grammar returns null and stays with Mermaid.
 */
export type DiagramNode = { id: string; text: string; question: boolean };
export type DiagramEdge = { from: string; to: string; label: string; dashed: boolean; arrow: "none" | "end" | "both" };
/** `below` holds invisible links: they only say what stands under what. */
export type DiagramGraph = { nodes: DiagramNode[]; edges: DiagramEdge[]; below: [from: string, to: string][] };
export type DiagramForm =
  | { kind: "topics"; title: string; topics: string[] }
  | { kind: "ring"; steps: string[]; directed: boolean }
  | { kind: "steps"; steps: string[]; returns: { from: number; to: number; label: string; dashed: boolean }[] }
  | { kind: "choice"; question: string; asks: boolean; answers: { when: string; then: string }[] }
  | { kind: "flow"; parts: DiagramGraph[] };

const NODE = /^([\p{L}_][\p{L}\p{N}_]*)/u;
const SHAPES: [open: string, close: string, question: boolean][] = [["((", "))", false], ["([", "])", false], ["[", "]", false], ["(", ")", false], ["{", "}", true]];
const EDGE = /^(<-->|-->|---(?!-)|-\.->|-\.-(?!>)|==>|~~~)\s*(?:\|([^|]*)\|)?/;
const TEXT_EDGE = /^(--|-\.)\s+(.+?)\s+(-->|---|\.->|\.-)/;
const plain = (text: string) => text.trim().replace(/^"([\s\S]*)"$/, "$1").replace(/\s+/g, " ").trim();

function readFlowchart(lines: string[]): DiagramGraph | null {
  const nodes = new Map<string, DiagramNode>(), edges: DiagramEdge[] = [], below: DiagramGraph["below"] = [];
  for (const line of lines) {
    let rest = line.trim().replace(/;$/, ""), previous = "", pending: Omit<DiagramEdge, "from" | "to"> | "hidden" | null = null;
    if (/^(?:subgraph|end|classDef|class|style|linkStyle|click|direction)\b/.test(rest) || rest.includes("%%")) return null;
    while (rest) {
      const id = NODE.exec(rest)?.[1];
      if (!id) return null;
      rest = rest.slice(id.length);
      const shape = SHAPES.find(([open]) => rest.startsWith(open));
      if (shape) {
        const [open, close, question] = shape, quoted = rest.slice(open.length).trimStart().startsWith('"');
        const end = quoted ? rest.indexOf('"' + close, rest.indexOf('"') + 1) + 1 : rest.indexOf(close, open.length);
        if (end <= 0) return null;
        const text = plain(rest.slice(open.length, end));
        // Entities and nested brackets have their own rules in Mermaid.
        if (!text || /#\w+;|^`/.test(text) || (!quoted && /[[\](){}]/.test(text))) return null;
        nodes.set(id, { id, text, question });
        rest = rest.slice(end + close.length);
      } else if (!nodes.has(id)) nodes.set(id, { id, text: id, question: false });
      if (previous === id && pending) return null;
      if (pending === "hidden") below.push([previous, id]); else if (pending) edges.push({ from: previous, to: id, ...pending });
      previous = id; pending = null; rest = rest.trimStart();
      if (!rest) break;
      const edge = EDGE.exec(rest), inline = edge ? null : TEXT_EDGE.exec(rest);
      if (edge) {
        const [all, line, label = ""] = edge;
        pending = line === "~~~" ? "hidden" : { label: plain(label), dashed: line.includes("."), arrow: line === "<-->" ? "both" : line.endsWith(">") ? "end" : "none" };
        rest = rest.slice(all.length).trimStart();
      } else if (inline) {
        pending = { label: plain(inline[2]), dashed: inline[1] === "-.", arrow: inline[3].endsWith(">") ? "end" : "none" };
        rest = rest.slice(inline[0].length).trimStart();
      } else return null;
      if (!rest) return null;
    }
  }
  return nodes.size ? { nodes: [...nodes.values()], edges, below } : null;
}

type Topic = { text: string; depth: number };
function readMindmap(lines: string[]): Topic[] | null {
  const topics: Topic[] = [];
  for (const line of lines) {
    if (line.includes("%%") || line.includes(":::")) return null;
    const depth = line.length - line.trimStart().length, raw = line.trim();
    const match = /^[\p{L}_][\p{L}\p{N}_]*(\(\(|\[|\(|\{\{)([\s\S]*?)(\)\)|\]|\)|\}\})$/u.exec(raw);
    topics.push({ text: plain(match ? match[2] : raw), depth });
  }
  return topics.length > 1 && topics.every(topic => topic.text) ? topics : null;
}

/** Splits graphs without a connection between them, in the order of the source. */
function connectedParts({ nodes, edges, below }: DiagramGraph): DiagramGraph[] {
  const group = new Map(nodes.map(node => [node.id, node.id]));
  const find = (id: string): string => group.get(id) === id ? id : find(group.get(id)!);
  for (const edge of edges) group.set(find(edge.to), find(edge.from));
  return [...new Set(nodes.map(node => find(node.id)))].map(root => ({ nodes: nodes.filter(node => find(node.id) === root), edges: edges.filter(edge => find(edge.from) === root), below: below.filter(([from, to]) => find(from) === root && find(to) === root) }));
}

export function diagramForm(source: string): DiagramForm | null {
  const [head, ...rest] = source.trim().split(/\r?\n/), lines = rest.filter(line => line.trim());
  if (/^mindmap\s*$/.test(head)) {
    const topics = readMindmap(lines);
    if (!topics) return null;
    const [root, ...others] = topics;
    if (others.some(topic => topic.depth <= root.depth)) return null;
    if (others.every(topic => topic.depth === others[0].depth)) return { kind: "topics", title: root.text, topics: others.map(topic => topic.text) };
    const nodes = topics.map((topic, index) => ({ id: "n" + index, text: topic.text, question: false }));
    const edges = others.map((topic, index): DiagramEdge => ({ from: "n" + topics.slice(0, index + 1).findLastIndex(earlier => earlier.depth < topic.depth), to: "n" + (index + 1), label: "", dashed: false, arrow: "none" }));
    return { kind: "flow", parts: [{ nodes, edges, below: [] }] };
  }
  if (!/^(?:flowchart|graph)(?:\s+(?:TD|TB|LR|RL|BT))?\s*;?\s*$/.test(head)) return null;
  const graph = readFlowchart(lines);
  if (!graph) return null;
  const parts = connectedParts(graph);
  return parts.length === 1 ? formOf(parts[0]) : { kind: "flow", parts };
}

function formOf(graph: DiagramGraph): DiagramForm {
  const { nodes, edges } = graph, text = new Map(nodes.map(node => [node.id, node.text]));
  const flow: DiagramForm = { kind: "flow", parts: [graph] };
  const outgoing = (id: string) => edges.filter(edge => edge.from === id), incoming = (id: string) => edges.filter(edge => edge.to === id);
  const roots = nodes.filter(node => !incoming(node.id).length);

  if (roots.length === 1 && nodes.length > 2 && edges.length === nodes.length - 1 && edges.every(edge => edge.from === roots[0].id && !edge.dashed))
    return { kind: "choice", question: roots[0].text, asks: roots[0].question, answers: edges.map(edge => ({ when: edge.label, then: text.get(edge.to)! })) };
  if (nodes.some(node => node.question)) return flow;

  // One path through every node, in the order of the source; other edges may only lead back.
  const first = roots.length === 1 ? roots[0] : roots.length ? null : nodes[0];
  if (!first) return flow;
  const path = [first.id], used = new Set<DiagramEdge>();
  for (;;) {
    const next = outgoing(path.at(-1)!).filter(edge => !path.includes(edge.to));
    if (next.length > 1) return flow;
    if (!next.length) break;
    if (next[0].label || next[0].dashed) return flow;
    used.add(next[0]); path.push(next[0].to);
  }
  if (path.length !== nodes.length) return flow;
  const steps = path.map(id => text.get(id)!), back = edges.filter(edge => !used.has(edge)), arrows = new Set(edges.map(edge => edge.arrow));
  if (arrows.has("none") && arrows.size > 1) return flow;
  const directed = arrows.has("end") && arrows.size === 1;
  if (back.length === 1 && back[0].from === path.at(-1) && back[0].to === path[0] && !back[0].label && !back[0].dashed && steps.length >= 3 && steps.length <= 6) return { kind: "ring", steps, directed };
  if ((edges.length && !directed) || back.some(edge => edge.from === edge.to)) return flow;
  const place = (id: string) => path.indexOf(id);
  return { kind: "steps", steps, returns: back.map(edge => ({ from: place(edge.from), to: place(edge.to), label: edge.label, dashed: edge.dashed })) };
}
