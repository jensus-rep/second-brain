export type AreaTab = "entries" | "practice" | "script";
export type BrainView = "home" | "today" | "round" | "area" | "library" | "flashcards" | "quizzes" | "thinking" | "tutor" | "scripts" | "collections" | "paths" | "topics" | "connections";
/**
 * Where the learner is. A Gebiet may be opened on one of its folders; scripts, collections and
 * learning paths on one of theirs. The chapter only says where a script starts, it has no address.
 */
export type Route = { view: BrainView; topicId?: string; tab?: AreaTab; scriptId?: string; chapterId?: string; collectionId?: string; pathId?: string };

const NAMES: Partial<Record<BrainView, string>> = {
  today: "heute", round: "runde", library: "bibliothek", flashcards: "karten", quizzes: "tests", thinking: "denktraining", tutor: "tutor",
  scripts: "skripte", collections: "sammlungen", paths: "lernpfade", topics: "themen", connections: "verbindungen",
};
const TABS: Record<AreaTab, string> = { entries: "", practice: "&ueben", script: "&skript" };
const ITEMS = [["scripts", "scriptId", "#script="], ["collections", "collectionId", "#sammlung="], ["paths", "pathId", "#lernpfad="]] as const;

/** Every view has an address, so back, reload and a saved link lead to the same place. The start page has none. */
export function routeHash(route: Route): string {
  const { view, topicId, tab } = route;
  if (view === "area") return topicId ? "#gebiet=" + encodeURIComponent(topicId) + TABS[tab ?? "entries"] : "";
  for (const [owner, key, prefix] of ITEMS) if (view === owner && route[key]) return prefix + encodeURIComponent(route[key]);
  const name = NAMES[view];
  return name ? "#" + name : "";
}

const decode = (value: string) => { try { return decodeURIComponent(value); } catch { return ""; } };

export function parseRoute(hash: string): Route {
  if (hash.startsWith("#gebiet=")) {
    const [id, tab] = hash.slice(8).split("&"), topicId = decode(id);
    return topicId ? { view: "area", topicId, tab: tab === "ueben" ? "practice" : tab === "skript" ? "script" : "entries" } : { view: "home" };
  }
  for (const [view, key, prefix] of ITEMS) if (hash.startsWith(prefix)) return { view, [key]: decode(hash.slice(prefix.length)) || undefined };
  const view = (Object.keys(NAMES) as BrainView[]).find(key => "#" + NAMES[key] === hash);
  return { view: view ?? "home" };
}

/** An open entry lies above the view it was opened from and has its own address. */
export const noteHash = (id: string) => "#note=" + encodeURIComponent(id);
export const parseNoteHash = (hash: string): string | null => hash.startsWith("#note=") ? decode(hash.slice(6)) || null : null;
