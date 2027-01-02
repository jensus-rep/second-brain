import { useSyncExternalStore } from "react";

// The part of „Heute“ a phone shows. Who comes back from a round is where it was started; the way
// over the navigation always leads to the day itself.

export const TODAY_TABS = [["day", "Heute"], ["courses", "Kurse"], ["training", "Training"]] as const;
export type TodayTab = (typeof TODAY_TABS)[number][0];

const KEY = "sb-heute", LASTS = 3_600_000, listeners = new Set<() => void>();
const read = (): TodayTab => {
  try { const [tab, at] = (sessionStorage.getItem(KEY) ?? "").split(":"); return TODAY_TABS.find(([id]) => id === tab && Date.now() - Number(at) < LASTS)?.[0] ?? "day"; } catch { return "day"; }
};
export function showTodayTab(tab: TodayTab) {
  try { sessionStorage.setItem(KEY, `${tab}:${Date.now()}`); } catch { /* Then the day stays in front. */ }
  listeners.forEach(listener => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useTodayTab = (): TodayTab => useSyncExternalStore(subscribe, read, () => "day");
