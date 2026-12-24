import assert from "node:assert/strict";
import test from "node:test";
import { ORDER, SOLID, bridge, judge, letterAt, letterStrength, planAlphabet, recordAlphabet, repeatMissed, solidLetters, solution } from "../lib/brain/alphabet.ts";
import { emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";

const day = 86400000, start = Date.parse("2026-12-24T09:00:00.000Z");
const play = (workspace, answer, at, seed = "s" + at) => recordAlphabet(workspace, planAlphabet(workspace.alphabet, seed, new Date(at)).map(question => ({ ...question, ...answer(question) })), new Date(at));
const fast = () => ({ correct: true, seconds: 1.5 });

test("every letter has its position in both ways", () => {
  assert.deepEqual([...ORDER].sort((a, b) => a - b), Array.from({ length: 26 }, (_, index) => index + 1));
  assert.deepEqual([letterAt(1), letterAt(10), letterAt(19), letterAt(26)], ["A", "J", "S", "Z"]);
  assert.equal(solution({ n: 19, way: "zahl" }), "19");
  assert.equal(solution({ n: 19, way: "buchstabe" }), "S");
});

test("typing is judged as soon as it is clear", () => {
  const s = { n: 19, way: "zahl" };
  assert.deepEqual(["1", "19", "18", "2"].map(typed => judge(s, typed)), ["open", "right", "wrong", "wrong"]);
  assert.deepEqual(["S", "T"].map(typed => judge({ n: 19, way: "buchstabe" }, typed)), ["right", "wrong"]);
});

test("the bridge leads from the nearest fixed point, at most two steps", () => {
  assert.equal(bridge(19), "T ist 20, S eins davor.");
  assert.equal(bridge(17), "O ist 15, Q zwei danach.");
  assert.equal(bridge(20), "");
  for (const n of ORDER) if (bridge(n)) {
    const [, anchor, at, letter, steps, side] = bridge(n).match(/^(\w) ist (\d+), (\w) (eins|zwei) (davor|danach)\.$/);
    assert.equal(letterAt(Number(at)), anchor);
    assert.equal(letterAt(Number(at) + (steps === "eins" ? 1 : 2) * (side === "davor" ? -1 : 1)), letter);
    assert.equal(letter, letterAt(n));
  }
});

test("the first round holds only the fixed points, letters first and never twice in a row", () => {
  for (let seed = 0; seed < 200; seed++) {
    const plan = planAlphabet(undefined, "r" + seed, new Date(start));
    assert.equal(plan.length, 20);
    assert.deepEqual([...new Set(plan.map(item => letterAt(item.n)))].sort(), ["E", "J", "O", "T", "Y"]);
    assert.deepEqual(plan.map(item => item.way), [...Array(10).fill("zahl"), ...Array(10).fill("buchstabe")]);
    assert.ok(plan.every((item, index) => !index || item.n !== plan[index - 1].n || item.way !== plan[index - 1].way));
  }
});

test("new letters wait while the fixed points are still wrong", () => {
  const missed = play(emptyWorkspace, () => ({ correct: false, seconds: 2 }), start);
  assert.equal(new Set(planAlphabet(missed.alphabet, "x", new Date(start)).map(item => item.n)).size, 5);
  const known = play(missed, fast, start + 60000);
  assert.equal(new Set(planAlphabet(known.alphabet, "x", new Date(start)).map(item => item.n)).size, 10);
});

test("a missed letter returns before the keys change and only once", () => {
  const queue = ["zahl", "buchstabe"].flatMap(way => [1, 2, 3, 4, 5, 6].map(n => ({ n, way })));
  assert.deepEqual(repeatMissed(queue, 0).slice(0, 7).map(item => item.n), [1, 2, 3, 4, 1, 5, 6]);
  const late = repeatMissed(queue, 5);
  assert.deepEqual(late[6], { n: 6, way: "zahl" });
  assert.equal(late[7].way, "buchstabe");
  const again = repeatMissed(queue, 0);
  assert.equal(repeatMissed(again, 0), again);
});

test("only the first answer counts, slow answers stay below, the last step needs another day", () => {
  const say = (workspace, answers, at) => recordAlphabet(workspace, answers.map(([correct, seconds]) => ({ n: 7, way: "zahl", correct, seconds })), new Date(at));
  const strength = workspace => workspace.alphabet[0].strength;
  let data = say(emptyWorkspace, [[false, 1], [true, 1]], start);
  assert.equal(strength(data), 0);
  data = say(data, [[true, 9]], start); assert.equal(strength(data), 1);
  data = say(data, [[true, 1]], start); assert.equal(strength(data), 2);
  data = say(data, [[true, 1]], start + 3600000); assert.equal(strength(data), 2, "still the same day");
  data = say(data, [[true, 1]], start + day); assert.equal(strength(data), SOLID);
  assert.equal(strength(say(data, [[true, 9]], start + day)), 2);
  assert.equal(strength(say(data, [[false, 1]], start + day)), 1);
  assert.equal(letterStrength(data.alphabet, 7), 0, "a letter needs both ways");
  assert.equal(letterStrength(data.alphabet, 8), null);
  assert.equal(recordAlphabet(data, []), data);
});

test("a learner who answers fast knows the alphabet within days, and every state is valid", () => {
  let data = emptyWorkspace, rounds = 0;
  while (solidLetters(data.alphabet) < 26 && rounds < 100) { data = play(data, fast, start + Math.floor(rounds / 3) * day + rounds % 3 * 90000); rounds++; workspaceSchema.parse(data); }
  assert.ok(rounds <= 24, `${rounds} rounds`);
  assert.equal(data.alphabet.length, 52);
  assert.equal(planAlphabet(data.alphabet, "x").length, 20);
  assert.throws(() => workspaceSchema.parse({ ...data, alphabet: [...data.alphabet.slice(0, 5), data.alphabet[0]] }));
  console.log(`# ${rounds} rounds`);
});
