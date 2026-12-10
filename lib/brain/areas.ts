import type { Topic } from "./model.ts";

/** Top-level topics („Gebiete“); a topic whose parent is missing counts as one, too. */
export function rootTopics(topics: Topic[]): Topic[] {
  const ids = new Set(topics.map(topic => topic.id));
  return topics.filter(topic => !topic.parentId || !ids.has(topic.parentId));
}

export function rootTopicId(topics: Topic[], topicId: string | null | undefined): string | null {
  if (!topicId) return null;
  const byId = new Map(topics.map(topic => [topic.id, topic]));
  let current = byId.get(topicId);
  const seen = new Set<string>();
  while (current?.parentId && byId.has(current.parentId) && !seen.has(current.id)) {
    seen.add(current.id);
    current = byId.get(current.parentId);
  }
  return current?.id ?? null;
}
