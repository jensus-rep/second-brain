"use client";

import { useCallback, useMemo, useState } from "react";
import { answerDailyQuestion, dailyPackageStatus, markDailyReading, setDailyTopic, startDailyPackage, withoutDailyCards, type DailyStatus } from "@/lib/brain/daily-package";
import { dailyRound, type DailyRound } from "@/lib/brain/daily-round";
import type { Workspace } from "@/lib/brain/model";
import type { SaveWorkspace } from "@/lib/brain/use-brain";

type Step = (workspace: Workspace) => Workspace;
// Event handlers read the clock; keeping the call outside the hook keeps render pure.
const clock = () => new Date();
const applied = (workspace: Workspace, step: Step) => { try { return step(workspace); } catch { return workspace; } };

export type DailyRoundState = {
  /** The collection including everything that is still being saved. */
  workspace: Workspace; status: DailyStatus; round: DailyRound;
  chooseTopic: (topicId: string | null) => void;
  start: (short?: boolean) => Promise<boolean>;
  finishCards: () => void; finishReading: () => void; answer: (questionId: string, optionIds: string[]) => void;
};

/**
 * The round of the day. Every step shows at once and is saved in order in the background;
 * a step that could not be saved disappears again, so nothing looks done that is not.
 */
export function useDailyRound({ workspace: confirmed, save, saving, now, active }: { workspace: Workspace; save: SaveWorkspace; saving: boolean; now: number; active: boolean }): DailyRoundState | null {
  const [pending, setPending] = useState<Step[]>([]);
  // The last rating is saved by the card round itself, meanwhile the round already goes on.
  const [cardsDone, setCardsDone] = useState<string | null>(null);
  const workspace = useMemo(() => {
    const shown = pending.reduce(applied, confirmed);
    return cardsDone && saving ? withoutDailyCards(shown, cardsDone) : shown;
  }, [confirmed, pending, cardsDone, saving]);
  const status = useMemo(() => active ? dailyPackageStatus(workspace, now) : null, [active, workspace, now]);
  const round = useMemo(() => status && dailyRound(workspace, now, status), [workspace, now, status]);
  const store = useCallback((step: Step) => {
    setPending(steps => [...steps, step]);
    return save(step, "", { queue: true }).then(ok => { setPending(steps => steps.filter(item => item !== step)); return ok; });
  }, [save]);
  if (!status || !round) return null;
  const packageId = status.package?.id ?? "";
  return {
    workspace, status, round,
    chooseTopic(topicId) { const at = clock(); void store(state => setDailyTopic(state, topicId, at)); },
    start(short = false) { const id = crypto.randomUUID(), at = clock().getTime(); return store(state => startDailyPackage(state, id, short, at)); },
    finishCards() { setCardsDone(packageId); },
    finishReading() { const at = clock(); void store(state => markDailyReading(state, packageId, at)); },
    answer(questionId, optionIds) {
      const runId = crypto.randomUUID(), answer = { questionId, selectedOptionIds: optionIds, answeredAt: clock().toISOString(), reflection: "" };
      void store(state => answerDailyQuestion(state, packageId, runId, answer));
    },
  };
}
