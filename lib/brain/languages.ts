import type { Topic, Workspace } from "./model.ts";
import { rootTopicId, rootTopics } from "./areas.ts";
import { getTopicAncestors, getTopicDescendantIds } from "./topics.ts";
import { LANGUAGES, vocabularyOf, type Language } from "./vocabulary.ts";

/** A language that is learned with vocabulary cards, and the folder that holds its entries. */
export type LanguageArea = { language: Language; title: string; topicId: string; topicIds: Set<string> };
type Source = Pick<Workspace, "notes" | "topics" | "cards">;

// With fewer entries that have vocabulary a folder is about something else.
const MIN_SHARE = 1 / 3;

let latest: (Source & { areas: LanguageArea[] }) | null = null;
/**
 * The languages of the collection. A language owns the highest folder that holds its vocabulary,
 * but no other language and not mainly something else: „Sprachen › Indonesisch“ or a Gebiet of its own.
 */
export function languageAreas({ notes, topics, cards }: Source): LanguageArea[] {
  if (latest?.notes !== notes || latest.topics !== topics || latest.cards !== cards) latest = { notes, topics, cards, areas: findAreas({ notes, topics, cards }) };
  return latest.areas;
}

function findAreas({ notes, topics, cards }: Source): LanguageArea[] {
  const languageOf = new Map<string, Language>();
  for (const card of cards) {
    const language = card.noteId ? vocabularyOf(card)?.sprache : undefined;
    if (language) languageOf.set(card.noteId!, language);
  }
  if (!languageOf.size) return [];
  const chains = new Map<string, string[]>(), folders = new Map<string, { entries: number; vocabulary: Map<Language, number> }>();
  for (const note of notes) {
    if (note.archived || !note.topicId) continue;
    let chain = chains.get(note.topicId);
    if (!chain) chains.set(note.topicId, chain = [...getTopicAncestors(topics, note.topicId).map(topic => topic.id), note.topicId]);
    const language = languageOf.get(note.id);
    for (const id of chain) {
      let folder = folders.get(id);
      if (!folder) folders.set(id, folder = { entries: 0, vocabulary: new Map() });
      folder.entries++;
      if (language) folder.vocabulary.set(language, (folder.vocabulary.get(language) ?? 0) + 1);
    }
  }
  return (Object.keys(LANGUAGES) as Language[]).flatMap(language => {
    const own = [...folders].map(([id, { entries, vocabulary }]) => ({ id, entries, count: vocabulary.size === 1 ? vocabulary.get(language) ?? 0 : 0 }))
      .filter(folder => folder.count > 0 && folder.count >= folder.entries * MIN_SHARE)
      .sort((a, b) => b.count - a.count || getTopicAncestors(topics, a.id).length - getTopicAncestors(topics, b.id).length)[0];
    return own ? [{ language, title: LANGUAGES[language].name, topicId: own.id, topicIds: getTopicDescendantIds(topics, own.id) }] : [];
  });
}

/** Every folder that belongs to a language. */
export const languageTopicIds = (workspace: Source): Set<string> => new Set(languageAreas(workspace).flatMap(area => [...area.topicIds]));

/** The page a folder belongs to: a language stands for itself, every other folder belongs to its Gebiet. */
export function areaTopicId(workspace: Source, topicId: string | null | undefined): string | null {
  if (!topicId) return null;
  return languageAreas(workspace).find(area => area.topicIds.has(topicId))?.topicId ?? rootTopicId(workspace.topics, topicId);
}

/** Every page with entries: each Gebiet, and each language beside or in place of the Gebiet around it. */
export function areaTopics(workspace: Source): Topic[] {
  const subjects = new Set(subjectTopics(workspace).map(topic => topic.id)), languages = new Set(languageAreas(workspace).map(area => area.topicId));
  const inside = (root: Topic) => workspace.topics.filter(topic => languages.has(topic.id) && rootTopicId(workspace.topics, topic.id) === root.id);
  return rootTopics(workspace.topics).flatMap(root => { const own = inside(root); return own.length && !subjects.has(root.id) ? own : [root, ...own]; });
}

/** The Gebiete with something besides languages, which have their own course. */
export function subjectTopics(workspace: Source): Topic[] {
  const languages = languageTopicIds(workspace), active = new Set<string | null>();
  for (const note of workspace.notes) if (!note.archived && note.topicId && !languages.has(note.topicId)) active.add(note.topicId);
  const roots = new Set([...active].map(id => rootTopicId(workspace.topics, id)));
  return rootTopics(workspace.topics).filter(topic => roots.has(topic.id));
}
