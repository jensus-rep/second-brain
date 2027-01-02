import type { Topic, Workspace } from "./model.ts";
import { areaTopicId } from "./languages.ts";
import { tutorDate } from "./learning-tutor.ts";
import { branchLevel, totalRounds } from "./thinking.ts";
import { BRANCHES, THINKING_TOOLS } from "./thinking-tools.ts";

// Gamification is derived from what is already stored: nothing here needs its own data.
const dayMs = 86_400_000;
const ordinal = (date: string) => Math.floor(Date.parse(date + "T00:00:00.000Z") / dayMs);
const dateOf = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10);
// Monday-based week number; 1970-01-01 was a Thursday.
const weekOf = (day: number) => Math.floor((day + 3) / 7);
export const REST_DAYS_PER_WEEK = 2;
export const SECURE_INTERVAL_DAYS = 7;

/** A learning day includes completed optional practice, independently of the daily package. */
export function activeDates(workspace: Workspace): Set<string> {
  return new Set([
    ...(workspace.dailyPackageDays ?? []).filter(day => day.completed > 0 || !!day.languages || !!day.lessons || !!day.focus || !!day.exercises || !!day.everyday).map(day => day.date),
    ...(workspace.thinking?.days ?? []).filter(day => day.rounds > 0).map(day => day.date),
  ]);
}

export type DayState = "active" | "rest" | "missed" | "open" | "future";
export type Streak = { current: number; best: number; todayDone: boolean; restLeft: number; week: { date: string; label: string; state: DayState }[] };

/**
 * Consecutive learning days. Up to two days per week may be missed without
 * breaking the series, but never two in a row; today never breaks it.
 */
export function streakOf(active: Set<string>, today: string): Streak {
  const end = ordinal(today);
  const days = [...active].map(ordinal).filter(day => day <= end).sort((a, b) => a - b);
  let run = 0, best = 0, previousMissed = false;
  let rests = new Map<number, number>(), restDays = new Set<number>();
  if (days.length) for (let day = days[0]; day <= end; day++) {
    if (active.has(dateOf(day))) { run++; previousMissed = false; best = Math.max(best, run); continue; }
    if (day === end) break;
    const week = weekOf(day), used = rests.get(week) ?? 0;
    if (!previousMissed && used < REST_DAYS_PER_WEEK) { rests.set(week, used + 1); restDays.add(day); previousMissed = true; continue; }
    run = 0; previousMissed = false; rests = new Map(); restDays = new Set();
  }
  const monday = end - ((end + 3) % 7);
  const labels = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  const week = labels.map((label, index) => {
    const day = monday + index, date = dateOf(day);
    const state: DayState = day > end ? "future" : active.has(date) ? "active" : day === end ? "open" : restDays.has(day) && run > 0 ? "rest" : "missed";
    return { date, label, state };
  });
  return { current: run, best, todayDone: active.has(today), restLeft: Math.max(0, REST_DAYS_PER_WEEK - (run > 0 ? rests.get(weekOf(end)) ?? 0 : 0)), week };
}

export function learningStreak(workspace: Workspace, now = Date.now()): Streak {
  return streakOf(activeDates(workspace), tutorDate(now));
}

export type AreaProgress = { id: string; title: string; value: number; max: number; detail: string; kind: "thinking" | "knowledge" };

export function areaProgress(workspace: Workspace): AreaProgress[] {
  const thinking = BRANCHES.map(branch => {
    const { level } = branchLevel(workspace.thinking, branch.id);
    return { id: "denken-" + branch.id, title: branch.title, value: level, max: 10, detail: `Stufe ${level.toLocaleString("de-DE")} von 10`, kind: "thinking" as const };
  });
  const notes = new Map(workspace.notes.map(note => [note.id, note]));
  const domains = new Map<string, { title: string; secure: number; total: number }>(), areas = new Map<string, Topic | undefined>();
  for (const card of workspace.cards) {
    const topicId = card.noteId ? notes.get(card.noteId)?.topicId : null;
    if (!topicId) continue;
    // Every language counts for itself, everything else for its Gebiet.
    if (!areas.has(topicId)) { const id = areaTopicId(workspace, topicId); areas.set(topicId, workspace.topics.find(topic => topic.id === id)); }
    const area = areas.get(topicId);
    if (!area) continue;
    const entry = domains.get(area.id) ?? { title: area.title, secure: 0, total: 0 };
    entry.total++;
    if (card.reviews > 0 && card.intervalDays >= SECURE_INTERVAL_DAYS) entry.secure++;
    domains.set(area.id, entry);
  }
  const knowledge = [...domains.entries()].filter(([, entry]) => entry.total >= 5).sort((a, b) => b[1].total - a[1].total).slice(0, 6)
    .map(([id, entry]) => ({ id, title: entry.title, value: entry.secure, max: entry.total, detail: `${entry.secure} von ${entry.total} Karten sicher`, kind: "knowledge" as const }));
  return [...thinking, ...knowledge];
}

export type Milestone = { id: string; group: string; title: string; current: number; target: number; done: boolean };

const GROUPS: { group: string; steps: number[]; title: (n: number, last: boolean) => string; value: (workspace: Workspace, best: number) => number }[] = [
  { group: "Serie", steps: [3, 7, 14, 30, 60, 100, 200, 365], title: n => `${n} Tage in Serie`, value: (_, best) => best },
  { group: "Karten", steps: [25, 50, 100, 250, 500, 1000, 2000], title: n => `${n} Karten sicher`, value: workspace => workspace.cards.filter(card => card.reviews > 0 && card.intervalDays >= SECURE_INTERVAL_DAYS).length },
  { group: "Tagesrunden", steps: [1, 10, 50, 100, 250], title: n => n === 1 ? "Erste Tagesrunde" : `${n} Tagesrunden`, value: workspace => (workspace.dailyPackageDays ?? []).reduce((sum, day) => sum + day.completed, 0) },
  { group: "Lektionen", steps: [1, 5, 10, 25, 50], title: n => n === 1 ? "Erste Lektion" : `${n} Lektionen`, value: workspace => workspace.lessonResults?.length ?? 0 },
  { group: "Schaltungen", steps: [1, 5, 10, 20, 28], title: (n, last) => n === 1 ? "Erste Schaltung" : last ? "Alle Elektronik-Missionen" : `${n} Schaltungen`, value: workspace => workspace.electronics?.missions.length ?? 0 },
  { group: "Denkrunden", steps: [1, 10, 25, 50, 100, 250], title: n => n === 1 ? "Erste Denkrunde" : `${n} Denkrunden`, value: workspace => totalRounds(workspace.thinking) },
  { group: "Denkstufe", steps: [3, 5, 7, 9, 10], title: n => `Stufe ${n} in einer Disziplin`, value: workspace => Math.max(0, ...(workspace.thinking?.levels ?? []).map(level => level.level)) },
  { group: "Werkzeuge", steps: [5, 10, 20, THINKING_TOOLS.length], title: (n, last) => last ? "Alle Denkwerkzeuge entdeckt" : `${n} Denkwerkzeuge entdeckt`, value: workspace => workspace.thinking?.tools.length ?? 0 },
];

export function milestones(workspace: Workspace, now = Date.now()) {
  const { best } = learningStreak(workspace, now);
  const all: Milestone[] = GROUPS.flatMap(group => {
    const current = group.value(workspace, best);
    return group.steps.map((target, index) => ({ id: `${group.group}-${target}`, group: group.group, title: group.title(target, index === group.steps.length - 1), current: Math.min(current, target), target, done: current >= target }));
  });
  const achieved = all.filter(item => item.done);
  const next = GROUPS.map(group => all.find(item => item.group === group.group && !item.done)).filter((item): item is Milestone => !!item);
  // The closest open milestone is the one worth showing first.
  next.sort((a, b) => b.current / b.target - a.current / a.target);
  return { achieved, next, total: all.length };
}
