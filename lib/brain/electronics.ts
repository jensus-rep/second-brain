import type { Circuit } from "./circuit.ts";
import { CHAPTERS, MISSIONS, type Mission } from "./electronics-missions.ts";
import { tutorDate } from "./learning-tutor.ts";
import { MAX_CIRCUITS, type CircuitDrill, type Electronics, type Workspace } from "./model.ts";
import { learningDay, withLearningDay } from "./rounds.ts";

// The state of the electronics lab in the collection: missions, own circuits and calculations.

export const EMPTY_LAB: Electronics = { missions: [], circuits: [], drills: [] };
export const labOf = (workspace: Workspace): Electronics => workspace.electronics ?? EMPTY_LAB;
const withLab = (workspace: Workspace, change: Partial<Electronics>): Workspace => ({ ...workspace, electronics: { ...labOf(workspace), ...change } });

export type MissionRow = Mission & { stars: number };
export function labProgress(workspace: Workspace) {
  const stars = new Map(labOf(workspace).missions.map(result => [result.id, result.stars]));
  const chapters = CHAPTERS.map(chapter => ({ ...chapter, missions: MISSIONS.filter(mission => mission.chapter === chapter.id).map((mission): MissionRow => ({ ...mission, stars: stars.get(mission.id) ?? 0 })) }));
  const all = chapters.flatMap(chapter => chapter.missions);
  return { chapters, total: all.length, done: all.filter(mission => mission.stars).length, stars: all.reduce((sum, mission) => sum + mission.stars, 0), next: all.find(mission => !mission.stars) ?? null };
}
/** The mission after this one that is still open, otherwise simply the next one. */
export function missionAfter(workspace: Workspace, id: string): Mission | null {
  const done = new Set(labOf(workspace).missions.map(result => result.id)), at = MISSIONS.findIndex(mission => mission.id === id);
  return MISSIONS.slice(at + 1).find(mission => !done.has(mission.id)) ?? MISSIONS.find(mission => mission.id !== id && !done.has(mission.id)) ?? null;
}

/** Three stars without help: each step of help costs one, but a finished mission keeps at least one. */
export const missionStars = ({ hints, solved, right }: { hints: number; solved: boolean; right: boolean }) => Math.max(1, 3 - (solved ? 2 : hints > 1 ? 1 : 0) - (right ? 0 : 1));

/** Counts for the day like a lesson; the best result stays. */
export function finishMission(workspace: Workspace, id: string, stars: number, now: Date): Workspace {
  const { missions } = labOf(workspace), before = missions.find(result => result.id === id), at = now.toISOString(), day = learningDay(workspace, tutorDate(now));
  const result = { id, stars: Math.max(before?.stars ?? 0, stars), count: (before?.count ?? 0) + 1, at };
  return { ...withLab(workspace, { missions: [...missions.filter(item => item.id !== id), result] }), dailyPackageDays: withLearningDay(workspace, { ...day, lessons: (day.lessons ?? 0) + 1 }) };
}

export function saveCircuit(workspace: Workspace, id: string, title: string, circuit: Circuit, now: Date): Workspace {
  const { circuits } = labOf(workspace), known = circuits.some(item => item.id === id), entry = { id, title: title.trim() || "Meine Schaltung", updatedAt: now.toISOString(), circuit };
  if (!known && circuits.length >= MAX_CIRCUITS) throw new Error(`Das Labor hält bis zu ${MAX_CIRCUITS} Schaltungen. Lösche zuerst eine alte.`);
  return withLab(workspace, { circuits: known ? circuits.map(item => item.id === id ? entry : item) : [entry, ...circuits] });
}
export const deleteCircuit = (workspace: Workspace, id: string): Workspace => withLab(workspace, { circuits: labOf(workspace).circuits.filter(item => item.id !== id) });
export const setSymbols = (workspace: Workspace, symbols: boolean): Workspace => withLab(workspace, { symbols });

/** A right answer makes a calculation sit better, a wrong one brings it back soon. */
export function recordDrills(workspace: Workspace, answers: { id: CircuitDrill; right: boolean }[], now: Date): Workspace {
  const drills = new Map(labOf(workspace).drills.map(item => [item.id, item])), at = now.toISOString(), day = learningDay(workspace, tutorDate(now));
  for (const { id, right } of answers) { const before = drills.get(id)?.strength ?? 0; drills.set(id, { id, strength: right ? Math.min(3, before + 1) : Math.max(0, before - 1), at }); }
  return { ...withLab(workspace, { drills: [...drills.values()] }), dailyPackageDays: withLearningDay(workspace, { ...day, lessons: (day.lessons ?? 0) + 1 }) };
}
