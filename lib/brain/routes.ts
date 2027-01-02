/** The parts of a Gebiet; a language starts with its course. */
export type AreaTab = "course" | "entries" | "list" | "practice" | "script";
export type BrainView = "home" | "today" | "round" | "area" | "library" | "flashcards" | "quizzes" | "thinking" | "electronics" | "lesson" | "focus" | "tutor" | "scripts" | "collections" | "paths" | "topics" | "connections";
/**
 * Where the learner is. A Gebiet may be opened on one of its folders and on one of its tabs, without
 * one it shows the first; the round of a language names its folder. Scripts, collections and learning
 * paths open on one of theirs, a lesson is always a certain one, the focus path opens as a whole or on a package. The chapter only says where a script starts, it has no address.
 */
export type Route = { view: BrainView; topicId?: string; tab?: Exclude<AreaTab, "course">; scriptId?: string; chapterId?: string; collectionId?: string; pathId?: string; lessonId?: string; packageId?: string; /** A mission, a part or a table of the electronics lab. */ itemId?: string };

const NAMES: Partial<Record<BrainView, string>> = {
  today: "heute", round: "runde", focus: "fokus", library: "bibliothek", flashcards: "karten", quizzes: "tests", thinking: "denktraining", electronics: "elektronik", tutor: "tutor",
  scripts: "skripte", collections: "sammlungen", paths: "lernpfade", topics: "themen", connections: "verbindungen",
};
const TABS = { entries: "eintraege", list: "liste", practice: "ueben", script: "skript" } satisfies Record<NonNullable<Route["tab"]>, string>;
const ITEMS = [["scripts", "scriptId", "#script="], ["collections", "collectionId", "#sammlung="], ["paths", "pathId", "#lernpfad="], ["lesson", "lessonId", "#lektion="], ["focus", "packageId", "#fokus="], ["electronics", "itemId", "#elektronik="]] as const;

/** Every view has an address, so back, reload and a saved link lead to the same place. The start page has none. */
export function routeHash(route: Route): string {
  const { view, topicId, tab } = route;
  if (view === "area") return topicId ? "#gebiet=" + encodeURIComponent(topicId) + (tab ? "&" + TABS[tab] : "") : "";
  if (view === "round" && topicId) return "#runde=" + encodeURIComponent(topicId);
  for (const [owner, key, prefix] of ITEMS) if (view === owner && route[key]) return prefix + encodeURIComponent(route[key]);
  const name = NAMES[view];
  return name ? "#" + name : "";
}

const decode = (value: string) => { try { return decodeURIComponent(value); } catch { return ""; } };

export function parseRoute(hash: string): Route {
  if (hash.startsWith("#gebiet=")) {
    const [id, name] = hash.slice(8).split("&"), topicId = decode(id), tab = (Object.keys(TABS) as (keyof typeof TABS)[]).find(key => TABS[key] === name);
    return topicId ? { view: "area", topicId, ...(tab && { tab }) } : { view: "home" };
  }
  if (hash.startsWith("#runde=")) { const topicId = decode(hash.slice(7)); return topicId ? { view: "round", topicId } : { view: "round" }; }
  for (const [view, key, prefix] of ITEMS) if (hash.startsWith(prefix)) return { view, [key]: decode(hash.slice(prefix.length)) || undefined };
  const view = (Object.keys(NAMES) as BrainView[]).find(key => "#" + NAMES[key] === hash);
  return { view: view ?? "home" };
}

/** The mixed exercises of one Gebiet have the address of a lesson. */
const PRACTICE = "ueben-";
export const practiceRoute = (topicId: string) => PRACTICE + topicId;
export const practiceTopicId = (lessonId: string | undefined) => lessonId?.startsWith(PRACTICE) ? lessonId.slice(PRACTICE.length) : null;

/** An open entry lies above the view it was opened from and has its own address. */
export const noteHash = (id: string) => "#note=" + encodeURIComponent(id);
export const parseNoteHash = (hash: string): string | null => hash.startsWith("#note=") ? decode(hash.slice(6)) || null : null;
