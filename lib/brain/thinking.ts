import { methodTask } from "./mental-methods.ts";
import { PICTURE_RULES, picturePattern } from "./picture-patterns.ts";
import { METHODS, type Drill, PATTERNS, THINKING_FAMILIES, thinkingSchema, type Pattern, type Thinking, type ThinkingFamily, type ThinkingFocus, type Workspace } from "./model.ts";
import { checkAnswer, createRng, FAMILY_INFO, type ThinkingTask } from "./thinking-core.ts";
import { conditionalTask, orderingTask, syllogismTask } from "./thinking-logic.ts";
import { mentalTask, percentTask, tableTask } from "./thinking-math.ts";
import { indexSeriesTask, letterSeriesTask, matrixTask, numberSeriesTask } from "./thinking-patterns.ts";
import { codeTask, outlierTask, truthTask } from "./thinking-riddles.ts";
import { socialTask } from "./thinking-social.ts";
import type { ThinkingBranch } from "./thinking-tools.ts";
import { tutorDate } from "./learning-tutor.ts";

export const ROUND_TASKS = 6;
export const SOCIAL_ROUND_TASKS = 4;
export const START_LEVEL = 2;
// The first answers per discipline place the learner quickly: one clean answer is one level.
const PLACEMENT_ATTEMPTS = 5;

export const BRANCH_FAMILIES: Record<ThinkingBranch, ThinkingFamily[]> = {
  muster: [...PATTERNS],
  logik: ["schluesse", "wenn-dann", "anordnung", "wahrheit", "codes"],
  mathe: ["kopfrechnen", "prozent", "tabellen"],
  sozial: ["situationen"],
};

export const emptyThinking = (): Thinking => ({ levels: [], days: [], results: [], tools: [], round: null });

const average = (levels: { level: number }[]) => levels.reduce((sum, item) => sum + item.level, 0) / levels.length;
const practised = (thinking: Thinking | undefined, branch: ThinkingBranch) => (thinking?.levels ?? []).filter(item => BRANCH_FAMILIES[branch].includes(item.family));

/** A discipline that is new starts a little below the others of its branch, so it is neither dull nor a wall. */
export function familyState(thinking: Thinking | undefined, family: ThinkingFamily) {
  const known = thinking?.levels.find(item => item.family === family);
  if (known) return known;
  const others = practised(thinking, FAMILY_INFO[family].branch);
  return { family, level: others.length ? Math.max(START_LEVEL, Math.round(average(others)) - 1) : START_LEVEL, streak: 0, solved: 0, attempts: 0 };
}

export function generateTask(family: ThinkingFamily, level: number, seed: string, seen: string[] = []): ThinkingTask {
  switch (family) {
    case "zahlenreihen": return numberSeriesTask(seed, level);
    case "buchstaben": return letterSeriesTask(seed, level);
    case "matrizen": return matrixTask(seed, level);
    case "schluesse": return syllogismTask(seed, level);
    case "wenn-dann": return conditionalTask(seed, level);
    case "anordnung": return orderingTask(seed, level);
    case "kopfrechnen": return mentalTask(seed, level);
    case "prozent": return percentTask(seed, level);
    case "tabellen": return tableTask(seed, level);
    case "situationen": return socialTask(seed, level, seen);
    case "ausreisser": return outlierTask(seed, level);
    case "wahrheit": return truthTask(seed, level);
    case "codes": return codeTask(seed, level);
  }
}

/** The disciplines of a round, fixed by its id so a reload continues the same plan. */
export function roundPlan(roundId: string, focus: ThinkingFocus, total: number): ThinkingFamily[] {
  const rng = createRng(roundId + ":plan");
  if (focus !== "mix") {
    const families = BRANCH_FAMILIES[focus];
    const plan: ThinkingFamily[] = [];
    while (plan.length < total) plan.push(...rng.shuffle(families));
    return plan.slice(0, total);
  }
  const branches: ThinkingBranch[] = [...rng.shuffle(["muster", "logik", "mathe"] as const), ...rng.shuffle(["muster", "logik", "mathe"] as const)];
  if (rng.chance(0.5)) branches[rng.int(3, 5)] = "sozial";
  const used = new Set<ThinkingFamily>();
  return branches.slice(0, total).map(branch => {
    const options = BRANCH_FAMILIES[branch].filter(family => !used.has(family));
    const family = rng.pick(options.length ? options : BRANCH_FAMILIES[branch]);
    used.add(family);
    return family;
  });
}

export function currentTask(workspace: Workspace): ThinkingTask | null {
  const round = workspace.thinking?.round;
  if (!round || round.answered >= round.total) return null;
  const family = round.focus === "mathe" && round.drill && round.drill !== "bilder" ? "kopfrechnen"
    : round.focus === "muster" && round.drill === "bilder" ? "matrizen"
    : round.focus === "muster" && round.pattern ? round.pattern : roundPlan(round.id, round.focus, round.total)[round.answered];
  const level = familyState(workspace.thinking, family).level, seed = `${round.id}:${round.answered}`;
  if (family === "matrizen") {
    const rng = createRng(seed + ":picture");
    if (round.drill === "bilder") return picturePattern(seed, level, PICTURE_RULES[round.answered % PICTURE_RULES.length]);
    if (round.pattern === "matrizen" ? round.answered % 2 === 1 : rng.chance(0.5)) {
      return picturePattern(seed, level, rng.pick(PICTURE_RULES.slice(0, level < 3 ? 2 : level < 6 ? 4 : 6)));
    }
  }
  if (family === "kopfrechnen" && round.focus === "mathe" && round.drill && round.drill !== "bilder") {
    const method = round.drill === "schnellrechnen" ? createRng(round.id + ":methods").shuffle(METHODS)[round.answered % METHODS.length] : round.drill;
    return methodTask(seed, level, method, round.answered, round.id);
  }
  if (family === "buchstaben" && round.focus === "muster") {
    // Alternate transfer exercises and classic series. A focused round covers every format.
    const formats = ["number", "classic", "gap", "letter", "classic", "mirror"] as const;
    const format = round.pattern ? formats[round.answered] : createRng(seed + ":format").pick(formats);
    if (format && format !== "classic") return indexSeriesTask(seed, level, format);
  }
  const seen = (workspace.thinking?.results ?? []).flatMap(result => result.item ? [result.item] : []);
  return generateTask(family, level, seed, seen);
}

/** An open round of today goes on. Only `replace` puts a new one in its place; levels and results stay. */
export function startThinkingRound(workspace: Workspace, id: string, focus: ThinkingFocus, timed: boolean, now = new Date(), replace = false, pattern?: Pattern, drill?: Drill): Workspace {
  const thinking = workspace.thinking ?? emptyThinking();
  const today = tutorDate(now);
  if (!replace && thinking.round && thinking.round.date === today && thinking.round.answered < thinking.round.total) return workspace;
  const total = focus === "sozial" ? SOCIAL_ROUND_TASKS : ROUND_TASKS;
  const round = { id, date: today, focus, timed, total, answered: 0, correct: 0, startedAt: now.toISOString(),
    ...(focus === "muster" && pattern && drill !== "bilder" && { pattern }),
    ...(drill && (drill === "bilder" ? focus === "muster" : focus === "mathe") && { drill }) };
  return { ...workspace, thinking: thinkingSchema.parse({ ...thinking, round }) };
}

export function abandonThinkingRound(workspace: Workspace): Workspace {
  if (!workspace.thinking?.round) return workspace;
  return { ...workspace, thinking: { ...workspace.thinking, round: null } };
}

export type ThinkingOutcome = {
  correct: boolean; family: ThinkingFamily; levelBefore: number; levelAfter: number; finished: boolean;
  newTools: string[]; roundCorrect: number; roundTotal: number;
};

/**
 * Records one answer. Two clean answers in a row raise the level, a wrong answer
 * lowers it (2-up-1-down keeps the learner at roughly 70 % success); answers
 * with a hint count as solved but do not raise the level.
 */
export type ThinkingAnswer = { roundId: string; taskId: string; response: string; hint: boolean; seconds: number; timedOut?: boolean };

export function answerThinkingTask(workspace: Workspace, input: ThinkingAnswer, now = new Date()): { workspace: Workspace; outcome: ThinkingOutcome } {
  const thinking = workspace.thinking;
  const round = thinking?.round;
  const task = currentTask(workspace);
  if (!thinking || !round || round.id !== input.roundId || !task || task.id !== input.taskId) throw new Error("Diese Aufgabe ist schon beantwortet. Die Runde wird neu geladen.");
  const correct = !input.timedOut && checkAnswer(task, input.response);
  const state = familyState(thinking, task.family);
  let { level, streak } = state;
  const placing = state.attempts < PLACEMENT_ATTEMPTS;
  if (correct && !input.hint) {
    streak += 1;
    if (placing || streak >= 2) { level = Math.min(10, level + 1); streak = 0; }
  } else if (!correct) { level = Math.max(1, level - 1); streak = 0; }
  const levels = [...thinking.levels.filter(item => item.family !== task.family), { family: task.family, level, streak, solved: state.solved + Number(correct), attempts: state.attempts + 1 }]
    .sort((a, b) => THINKING_FAMILIES.indexOf(a.family) - THINKING_FAMILIES.indexOf(b.family));
  const newTools = task.tools.filter(tool => !thinking.tools.includes(tool));
  const result = { family: task.family, level: task.level, correct, hint: input.hint, seconds: Math.max(0, Math.min(3600, Math.round(input.seconds))), at: now.toISOString(), ...(task.item ? { item: task.item } : {}) };
  const answered = round.answered + 1, roundCorrect = round.correct + Number(correct);
  const finished = answered >= round.total;
  let days = thinking.days;
  if (finished) {
    const today = tutorDate(now);
    const entry = days.find(day => day.date === today) ?? { date: today, rounds: 0, solved: 0, tasks: 0 };
    days = [...days.filter(day => day.date !== today), { ...entry, rounds: entry.rounds + 1, solved: entry.solved + roundCorrect, tasks: entry.tasks + round.total }]
      .sort((a, b) => a.date.localeCompare(b.date)).slice(-800);
  }
  const next = thinkingSchema.parse({
    levels, days, results: [...thinking.results, result].slice(-300), tools: [...thinking.tools, ...newTools].slice(-100),
    round: finished ? null : { ...round, answered, correct: roundCorrect },
  });
  return { workspace: { ...workspace, thinking: next }, outcome: { correct, family: task.family, levelBefore: state.level, levelAfter: level, finished, newTools, roundCorrect, roundTotal: round.total } };
}

/** A step of a round that is shown at once while it is still being saved. */
export type PendingThinkingStep =
  | { kind: "start"; id: string; focus: ThinkingFocus; timed: boolean; at: Date; replace?: boolean; pattern?: Pattern; drill?: Drill }
  | { kind: "answer"; input: ThinkingAnswer; at: Date };

/**
 * Lays steps that are still being saved over the confirmed state, so the next
 * task appears at once. A step the confirmed state already holds is skipped.
 */
export function withPendingThinking(workspace: Workspace, steps: PendingThinkingStep[]): Workspace {
  let result = workspace;
  for (const step of steps) {
    if (step.kind === "start") {
      if (result.thinking?.round?.id !== step.id) result = startThinkingRound(result, step.id, step.focus, step.timed, step.at, step.replace, step.pattern, step.drill);
      continue;
    }
    if (result.thinking?.round?.id !== step.input.roundId || currentTask(result)?.id !== step.input.taskId) continue;
    result = answerThinkingTask(result, step.input, step.at).workspace;
  }
  return result;
}

/** The level of a branch: the average of what was practised in it. */
export function branchLevel(thinking: Thinking | undefined, branch: ThinkingBranch) {
  const known = practised(thinking, branch);
  return { level: known.length ? Math.round(average(known) * 10) / 10 : START_LEVEL, practised: known.length > 0,
    families: BRANCH_FAMILIES[branch].map(family => ({ title: FAMILY_INFO[family].title, ...familyState(thinking, family) })) };
}

export function thinkingToday(workspace: Workspace, now = Date.now()) {
  const today = tutorDate(now);
  const day = workspace.thinking?.days.find(item => item.date === today);
  const round = workspace.thinking?.round;
  return { today, rounds: day?.rounds ?? 0, solved: day?.solved ?? 0, tasks: day?.tasks ?? 0, openRound: round && round.date === today && round.answered < round.total ? round : null };
}

export function totalRounds(thinking: Thinking | undefined) {
  return (thinking?.days ?? []).reduce((sum, day) => sum + day.rounds, 0);
}
