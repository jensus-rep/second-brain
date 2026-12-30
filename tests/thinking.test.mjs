import test from "node:test";
import assert from "node:assert/strict";
import { THINKING_FAMILIES, emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";
import { answerText, checkAnswer, parseNumber } from "../lib/brain/thinking-core.ts";
import { indexSeriesTask } from "../lib/brain/thinking-patterns.ts";
import { picturePattern, PICTURE_RULES, combineImages } from "../lib/brain/picture-patterns.ts";
import { methodTask } from "../lib/brain/mental-methods.ts";
import { METHODS } from "../lib/brain/model.ts";
import { ALPHABET_LESSONS, planTraining } from "../lib/brain/alphabet.ts";
import { buildGlossary, findGlossaryTerms } from "../lib/brain/glossary.ts";
import { withQuickTerms, quickTerms } from "../lib/brain/quick-glossary.ts";
import { TEMPLATES, conditionalVerdict, syllogismVerdict } from "../lib/brain/thinking-logic.ts";
import { SCENARIOS } from "../lib/brain/thinking-social.ts";
import { THINKING_TOOLS, toolById } from "../lib/brain/thinking-tools.ts";
import { ROUND_TASKS, START_LEVEL, abandonThinkingRound, answerThinkingTask, currentTask, familyState, generateTask, roundPlan, startThinkingRound, withPendingThinking } from "../lib/brain/thinking.ts";
import { activeDates, areaProgress, milestones, streakOf } from "../lib/brain/progress.ts";

const now = new Date("2026-12-22T09:00:00.000Z");
const correctResponse = task => task.answer.kind === "choice" ? task.answer.correct : String(task.answer.value);
const wrongResponse = task => task.answer.kind === "choice" ? task.answer.options.find(option => option.id !== task.answer.correct).id : String(task.answer.value + 1);

test("every discipline produces sound tasks on every level", () => {
  for (const family of THINKING_FAMILIES) for (let level = 1; level <= 10; level++) for (let seed = 0; seed < 25; seed++) {
    const task = generateTask(family, level, `${family}-${level}-${seed}`);
    const label = `${family} L${level} #${seed}`;
    assert.equal(task.family, family, label);
    assert.ok(task.prompt.length > 3, label);
    assert.ok(task.steps.length > 0 && task.steps.every(step => typeof step === "string" && step.length > 0 && !step.includes("undefined") && !step.includes("NaN")), label + " steps");
    assert.ok(task.tools.length > 0 && task.tools.every(tool => toolById.has(tool)), label + " tools");
    assert.ok(task.seconds >= 20, label);
    if (task.answer.kind === "number") {
      assert.ok(Number.isFinite(task.answer.value), label + " value");
      assert.ok(Math.abs(task.answer.value) < 1e7, label + " size");
    } else {
      const { options, correct } = task.answer;
      assert.ok(options.length >= 2 && options.length <= 6, label + " option count");
      assert.equal(new Set(options.map(option => option.id)).size, options.length, label + " ids");
      const keys = options.map(option => option.text ?? JSON.stringify(option.figure));
      assert.equal(new Set(keys).size, keys.length, label + " distinct options " + keys.join(" / "));
      assert.ok(options.some(option => option.id === correct), label + " correct option");
    }
    assert.ok(checkAnswer(task, correctResponse(task)), label + " accepts its answer");
    assert.ok(!checkAnswer(task, wrongResponse(task)), label + " rejects a wrong answer");
    assert.ok(!JSON.stringify(task).includes("undefined"), label + " no undefined text");
    assert.deepEqual(generateTask(family, level, `${family}-${level}-${seed}`), task, label + " deterministic");
  }
});

test("alphabet transfer tasks have one matching answer and preserve the rule through every gap", () => {
  for (const format of ["number", "letter", "gap", "mirror"]) for (let i = 0; i < 250; i++) {
    const task = indexSeriesTask("series" + i, 1 + i % 10, format);
    assert.equal(new Set(task.answer.options.map(o => o.text)).size, 5);
    const solution = answerText(task);
    assert.match(solution, format === "number" ? /^\d+$/ : /^[A-Z]$/);
    const values = task.visual.items.map(s => s === "?" ? solution : s).map(s => Number(s) || s.charCodeAt(0) - 64);
    assert.ok(values.every(n => n >= 1 && n <= 26));
    if (format === "mirror") for (let j = 0; j < 6; j += 2) assert.equal(values[j] + values[j + 1], 27);
    else for (let j = 2; j < 6; j++) assert.equal(values[j] - values[j - 1], values[1] - values[0]);
  }
});

test("focused pattern rounds survive pending saves and reloads without granting speed credit", () => {
  for (const pattern of ["buchstaben", "matrizen", "ausreisser", "zahlenreihen"]) {
    const step = { kind: "start", id: "drill", focus: "muster", pattern, timed: false, at: now };
    let data = withPendingThinking(emptyWorkspace, [step]);
    for (let i = 0; i < 6; i++) {
      const task = currentTask(data);
      assert.equal(task.family, pattern);
      assert.deepEqual(currentTask(workspaceSchema.parse(data)), task);
      const input = { roundId: step.id, taskId: task.id, response: correctResponse(task), hint: i === 1, seconds: 4 };
      data = answerThinkingTask(data, input, now).workspace;
    }
    assert.equal(currentTask(data), null);
    assert.equal(data.alphabet, undefined);
  }
});

test("the alphabet course covers each position in both directions and separates the anchor lesson", () => {
  const all = Array.from({ length: 26 }, (_, i) => i + 1);
  assert.deepEqual(ALPHABET_LESSONS[0].positions, [5, 10, 15, 20, 25]);
  assert.deepEqual(ALPHABET_LESSONS.slice(1, -1).flatMap(l => l.positions), all);
  assert.deepEqual(ALPHABET_LESSONS.at(-1).positions, all);
  for (const lesson of ALPHABET_LESSONS) {
    const list = planTraining([], "letters", lesson);
    for (const way of ["zahl", "buchstabe"]) assert.deepEqual(list.filter(q => q.way === way).map(q => q.n).sort((a,b) => a - b), lesson.positions);
    assert.ok(list.every((q,i) => q.n !== list[i-1]?.n));
  }
});

test("picture puzzles have a single rule, a single matching image and a faithful visual solution", () => {
  assert.equal(combineImages(1, 0, "rotate"), 4);
  assert.equal(combineImages(8, 0, "mirror"), 32);
  for (const rule of PICTURE_RULES) for (let i = 0; i < 180; i++) {
    const task = picturePattern("image" + i, 1 + i % 10, rule);
    const cells = task.visual.cells.map(c => c?.mask);
    const matches = [];
    for (const vertical of [true, false]) for (const candidate of PICTURE_RULES) {
      const read = (r,c) => cells[vertical ? c * 3 + r : r * 3 + c];
      if ([0,1].every(r => combineImages(read(r,0), read(r,1), candidate) === read(r,2))) {
        matches.push([candidate, combineImages(read(2,0), read(2,1), candidate)]);
      }
    }
    const correct = task.answer.options.find(o => o.id === task.answer.correct).figure;
    assert.deepEqual(matches, [[rule, correct.mask]]);
    assert.deepEqual(correct, task.composition.result);
    assert.equal(new Set(task.answer.options.map(o => o.figure.mask)).size, 6);
    assert.ok(task.tools.every(t => toolById.has(t)));
  }
});

test("all six mental strategies give the exact result for the displayed operands", () => {
  for (const method of METHODS) for (let i = 0; i < 120; i++) {
    const task = methodTask("m" + i, i % 10 + 1, method, i, "math");
    const [a,b] = task.prompt.match(/\d+/g).map(Number);
    const expected = method === "quadrat" ? a * a : method === "prozent" ? a * b / 100 : a * b;
    assert.equal(parseNumber(answerText(task)), expected);
    assert.equal(new Set(task.answer.options.map(o => o.text)).size, 4);
    assert.ok(task.tools.every(t => toolById.has(t)));
  }
});

test("new drills resume deterministically through queued and confirmed rounds", () => {
  for (const drill of ["bilder", "schnellrechnen", ...METHODS]) {
    const focus = drill === "bilder" ? "muster" : "mathe";
    let data = withPendingThinking(emptyWorkspace, [{ kind:"start", id:"resume", at:now, timed:false, focus, drill }]);
    const examples = new Set();
    for (let i=0; i<6; i++) {
      const task = currentTask(data);
      assert.deepEqual(currentTask(workspaceSchema.parse(data)), task);
      assert.equal(task.family, drill === "bilder" ? "matrizen" : "kopfrechnen");
      examples.add(drill === "bilder" ? task.steps[1] : drill === "schnellrechnen" ? task.tools[0] : task.prompt);
      data = answerThinkingTask(data, { roundId:"resume", taskId:task.id, response:correctResponse(task), hint:false, seconds:4 }, now).workspace;
    }
    assert.equal(examples.size, 6);
    assert.equal(data.thinking.days[0].solved, 6);
  }
});

test("short explanations keep the learner's own terms and longer phrases first", () => {
  const glossary = withQuickTerms(buildGlossary([{ id:"own", title:"Korrelation", terms:["REST-API","Kritischer Rationalismus"], archived:false }]));
  const matches = findGlossaryTerms("Korrelation, REST-API, der Kritische Rationalismus, Kausalität, Algorithmen und API", glossary);
  assert.deepEqual(matches.slice(0,3).map(m => m.noteId), ["own","own","own"]);
  assert.deepEqual(matches.slice(3).map(m => quickTerms.get(m.noteId).name), ["Kausalität","Algorithmus","API"]);
  for (const term of quickTerms.values()) assert.equal(new URL(term.url).protocol, "https:");
});

test("number series continue their own rule", () => {
  for (let seed = 0; seed < 200; seed++) {
    const task = generateTask("zahlenreihen", 1, "plus" + seed);
    const items = task.visual.items.slice(0, -1).map(item => parseNumber(item));
    const d = items[1] - items[0];
    if (items.every((value, index) => index === 0 || value - items[index - 1] === d)) assert.equal(task.answer.value, items.at(-1) + d);
  }
});

test("syllogisms are judged by every possible world", () => {
  const A = (x, y) => ({ form: "A", x, y }), I = (x, y) => ({ form: "I", x, y }), E = (x, y) => ({ form: "E", x, y }), O = (x, y) => ({ form: "O", x, y });
  assert.equal(syllogismVerdict([A(0, 1), A(1, 2)], A(0, 2), 3).valid, true, "Alle A sind B, alle B sind C → alle A sind C");
  assert.equal(syllogismVerdict([A(0, 1)], A(1, 0), 2).valid, false, "Umkehrfehler");
  assert.equal(syllogismVerdict([I(0, 1), I(1, 2)], I(0, 2), 3).valid, false, "zwei Einige");
  assert.equal(syllogismVerdict([A(0, 1), A(2, 1)], A(0, 2), 3).valid, false, "gemeinsame Obermenge");
  assert.equal(syllogismVerdict([E(0, 1), A(2, 1)], E(2, 0), 3).valid, true, "Kein A ist B, alle C sind B → kein C ist A");
  assert.equal(syllogismVerdict([I(0, 1)], I(1, 0), 2).valid, true, "Einige darf man umdrehen");
  assert.equal(syllogismVerdict([A(0, 1)], I(0, 1), 2).valid, true, "nicht leere Begriffe");
  assert.equal(syllogismVerdict([O(0, 1)], O(1, 0), 2).valid, false);
  assert.equal(syllogismVerdict([A(0, 1), A(1, 2), A(2, 3)], A(0, 3), 4).valid, true);
});

test("syllogism tasks are balanced and explain invalid answers with a counterexample", () => {
  let valid = 0;
  for (let seed = 0; seed < 120; seed++) {
    const task = generateTask("schluesse", 4 + seed % 6, "bal" + seed);
    if (task.answer.correct === "ja") valid++;
    else assert.ok(task.steps.some(step => step.startsWith("Gegenbeispiel")), "counterexample");
  }
  assert.ok(valid > 35 && valid < 85, `valid share ${valid}/120`);
});

test("conditional templates are valid exactly when they say so", () => {
  const lits = [false, true];
  for (const template of TEMPLATES) for (const a of lits) for (const b of lits) for (const c of lits) {
    const built = template.build({ v: 0, neg: a }, { v: 1, neg: b }, { v: 2, neg: c });
    assert.equal(conditionalVerdict(built.premises, built.conclusion, 3).valid, template.valid, template.name);
  }
});

test("conditional sentences read naturally", () => {
  for (let seed = 0; seed < 60; seed++) {
    const task = generateTask("wenn-dann", 1 + seed % 10, "satz" + seed);
    for (const line of [...task.visual.items, task.visual.conclusion]) {
      assert.match(line, /^[A-ZÄÖÜ].*\.$/, line);
      assert.doesNotMatch(line, /  |nicht nicht|keine nicht/, line);
    }
  }
});

test("ordering tasks have exactly one consistent order", () => {
  for (let seed = 0; seed < 60; seed++) {
    const task = generateTask("anordnung", 1 + seed % 10, "ord" + seed);
    const name = task.answer.options.find(option => option.id === task.answer.correct).text;
    assert.ok(task.steps[2].startsWith(name + " ist also"), task.steps[2]);
    assert.ok(task.steps[1].includes(name));
    assert.ok(task.visual.items.length >= 2, "enough clues");
  }
});

test("social scenarios are complete and rotate", () => {
  for (const scenario of SCENARIOS) {
    assert.equal(scenario.options.length, 4, scenario.id);
    assert.ok(scenario.best >= 0 && scenario.best < 4, scenario.id);
    assert.ok(scenario.tools.every(tool => toolById.has(tool)), scenario.id);
  }
  const first = generateTask("situationen", 2, "rot-1");
  const second = generateTask("situationen", 2, "rot-1", [first.item]);
  assert.notEqual(second.item, first.item);
  assert.match(answerText(first), /\w/);
});

test("typed numbers accept German and English notation", () => {
  assert.equal(parseNumber("1.250"), 1250);
  assert.equal(parseNumber("12,5"), 12.5);
  assert.equal(parseNumber("12.5"), 12.5);
  assert.equal(parseNumber(" −4,0 % "), -4);
  assert.equal(parseNumber("10,50 €"), 10.5);
  assert.equal(parseNumber("abc"), null);
  assert.equal(parseNumber(""), null);
});

test("a round adapts levels, stores results and finishes the day", () => {
  let workspace = startThinkingRound(structuredClone(emptyWorkspace), "round-1", "mix", false, now);
  assert.equal(workspace.thinking.round.total, ROUND_TASKS);
  assert.equal(startThinkingRound(workspace, "round-2", "mix", false, now), workspace, "an open round is resumed, not replaced");
  const plan = roundPlan("round-1", "mix", ROUND_TASKS);
  assert.ok(new Set(plan).size === ROUND_TASKS, "six different disciplines");
  for (let i = 0; i < ROUND_TASKS; i++) {
    const task = currentTask(workspace);
    assert.equal(task.family, plan[i]);
    const result = answerThinkingTask(workspace, { roundId: "round-1", taskId: task.id, response: correctResponse(task), hint: false, seconds: 20 }, now);
    assert.equal(result.outcome.correct, true);
    assert.equal(result.outcome.levelAfter, START_LEVEL + 1, "placement: one clean answer is one level");
    assert.throws(() => answerThinkingTask(result.workspace, { roundId: "round-1", taskId: task.id, response: correctResponse(task), hint: false, seconds: 20 }, now), /schon beantwortet/);
    workspace = result.workspace;
  }
  assert.equal(workspace.thinking.round, null);
  assert.deepEqual(workspace.thinking.days, [{ date: "2026-12-22", rounds: 1, solved: 6, tasks: 6 }]);
  assert.equal(workspace.thinking.results.length, 6);
  assert.ok(workspace.thinking.tools.length > 0);
  assert.doesNotThrow(() => workspaceSchema.parse(workspace));
});

test("answers still being saved show the next task without counting twice", () => {
  const confirmed = structuredClone(emptyWorkspace);
  const start = { kind: "start", id: "round-p", focus: "mix", timed: false, at: now };
  const steps = [start];
  let view = withPendingThinking(confirmed, steps);
  assert.equal(view.thinking.round.id, "round-p", "a pending start shows the round at once");
  for (let index = 0; index < 2; index++) {
    const task = currentTask(view);
    steps.push({ kind: "answer", input: { roundId: "round-p", taskId: task.id, response: correctResponse(task), hint: false, seconds: 5 }, at: now });
    view = withPendingThinking(confirmed, steps);
  }
  assert.equal(view.thinking.round.answered, 2);
  // The server confirmed the start and the first answer; the view must not replay them.
  const saved = answerThinkingTask(startThinkingRound(confirmed, "round-p", "mix", false, now), steps[1].input, now).workspace;
  const merged = withPendingThinking(saved, steps);
  assert.equal(merged.thinking.round.answered, 2);
  assert.equal(merged.thinking.results.length, 2);
  assert.deepEqual(withPendingThinking(abandonThinkingRound(saved), steps.slice(2)).thinking.round, null, "answers for a closed round are dropped");
});

test("wrong answers, hints and time-outs change levels as intended", () => {
  let workspace = startThinkingRound(structuredClone(emptyWorkspace), "round-x", "muster", true, now);
  const task = currentTask(workspace);
  const wrong = answerThinkingTask(workspace, { roundId: "round-x", taskId: task.id, response: wrongResponse(task), hint: false, seconds: 5 }, now);
  assert.equal(wrong.outcome.levelAfter, START_LEVEL - 1);
  const next = currentTask(wrong.workspace);
  const hinted = answerThinkingTask(wrong.workspace, { roundId: "round-x", taskId: next.id, response: correctResponse(next), hint: true, seconds: 5 }, now);
  assert.equal(hinted.outcome.correct, true);
  assert.equal(hinted.outcome.levelAfter, hinted.outcome.levelBefore, "a hint does not raise the level");
  const third = currentTask(hinted.workspace);
  const late = answerThinkingTask(hinted.workspace, { roundId: "round-x", taskId: third.id, response: correctResponse(third), hint: false, seconds: 999, timedOut: true }, now);
  assert.equal(late.outcome.correct, false);
  workspace = abandonThinkingRound(late.workspace);
  assert.equal(workspace.thinking.round, null);
  assert.equal(workspace.thinking.days.length, 0, "an abandoned round does not count as a learning day");
  assert.equal(familyState(workspace.thinking, "situationen").level, START_LEVEL);
});

test("after placement two clean answers are needed for the next level", () => {
  const thinking = { levels: [{ family: "kopfrechnen", level: 5, streak: 0, solved: 10, attempts: 10 }], days: [], results: [], tools: [], round: null };
  let workspace = startThinkingRound({ ...structuredClone(emptyWorkspace), thinking }, "round-m", "mathe", false, now);
  const levels = [];
  for (let i = 0; i < 6; i++) {
    const task = currentTask(workspace);
    const result = answerThinkingTask(workspace, { roundId: "round-m", taskId: task.id, response: correctResponse(task), hint: false, seconds: 5 }, now);
    if (task.family === "kopfrechnen") levels.push(result.outcome.levelAfter);
    workspace = result.workspace;
  }
  assert.deepEqual(levels, [5, 6]);
});

test("the streak forgives up to two single missed days per week", () => {
  const set = dates => new Set(dates);
  assert.equal(streakOf(set(["2026-12-20", "2026-12-21", "2026-12-22"]), "2026-12-22").current, 3);
  assert.equal(streakOf(set(["2026-12-20", "2026-12-21"]), "2026-12-22").current, 2, "today is still open");
  assert.equal(streakOf(set(["2026-12-19", "2026-12-21"]), "2026-12-22").current, 2, "one rest day");
  assert.equal(streakOf(set(["2026-12-18", "2026-12-21"]), "2026-12-22").current, 1, "two missed days in a row start a new series");
  // Week of 14–20 Dec: three single gaps, only two are forgiven.
  const s = streakOf(set(["2026-12-14", "2026-12-16", "2026-12-18", "2026-12-20", "2026-12-21"]), "2026-12-22");
  assert.equal(s.current, 2);
  assert.equal(s.best, 3);
  const week = streakOf(set(["2026-12-19", "2026-12-21"]), "2026-12-22").week;
  assert.deepEqual(week.map(day => day.state), ["active", "open", "future", "future", "future", "future", "future"]);
  const rest = streakOf(set(["2026-12-21", "2026-12-23"]), "2026-12-24");
  assert.deepEqual(rest.week.slice(0, 4).map(day => day.state), ["active", "rest", "active", "open"]);
  assert.equal(rest.restLeft, 1);
});

test("progress and milestones come from stored learning data", () => {
  const workspace = { ...structuredClone(emptyWorkspace),
    dailyPackageDays: [{ date: "2026-12-21", completed: 1, newCards: 0 }],
    thinking: { levels: [{ family: "matrizen", level: 5, streak: 0, solved: 4, attempts: 6 }], days: [{ date: "2026-12-22", rounds: 1, solved: 4, tasks: 6 }], results: [], tools: ["differenzen"], round: null } };
  assert.deepEqual([...activeDates(workspace)].sort(), ["2026-12-21", "2026-12-22"]);
  const areas = areaProgress(workspace);
  assert.equal(areas.find(area => area.id === "denken-muster").value, 5, "only practised disciplines count");
  const result = milestones(workspace, now.getTime());
  assert.ok(result.achieved.some(item => item.title === "Erste Denkrunde"));
  assert.ok(result.achieved.some(item => item.title === "Erste Tagesrunde"));
  assert.ok(result.next.some(item => item.group === "Serie" && item.target === 3 && item.current === 2));
  assert.ok(THINKING_TOOLS.length >= 30);
});
