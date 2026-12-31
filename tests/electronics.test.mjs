import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildCircuit, PART_INFO, PART_KINDS, terminalsOf } from "../lib/brain/circuit.ts";
import { addPart, fits, freePlace, partNames, placePart, turnPart } from "../lib/brain/circuit-editing.ts";
import { Simulation } from "../lib/brain/circuit-simulation.ts";
import { labFor, truthOf } from "../lib/brain/electronics-goals.ts";
import { CHAPTERS, MISSIONS } from "../lib/brain/electronics-missions.ts";
import { deleteCircuit, finishMission, labProgress, missionAfter, missionStars, recordDrills, saveCircuit } from "../lib/brain/electronics.ts";
import { drillRound, drillTask } from "../lib/brain/electronics-drills.ts";
import { PART_GUIDES } from "../lib/brain/electronics-parts.ts";
import { CIRCUIT_DRILLS, circuitSchema, emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";

const reached = circuit => goal => goal.test(labFor(circuit, new Simulation(circuit).run(1)));

test("every mission is open at the start and done with its sample solution", () => {
  for (const { id, start, solution, goals, truth } of MISSIONS) {
    const lasting = goals.filter(goal => !goal.once);
    assert.ok(lasting.length, id);
    assert.ok(!lasting.every(reached(start)), `${id}: the start is already the solution`);
    assert.deepEqual(lasting.filter(goal => !reached(solution)(goal)).map(goal => goal.text), [], `${id}: goals the solution misses, ${truth ? JSON.stringify(truthOf(solution, truth)) : ""}`);
  }
});

test("what has to be done once can be done in the sample solution", () => {
  const operated = circuit => ["schalter", "taster", "umschalter"].flatMap(kind => circuit.parts.filter(part => part.kind === kind)).reduce((all, part) => [...all, { ...circuit, parts: circuit.parts.map(item => item.id === part.id ? { ...item, on: !item.on } : item) }],
    [circuit, ...[0.05, 0.95].map(level => ({ ...circuit, parts: circuit.parts.map(part => PART_INFO[part.kind].levelName ? { ...part, level } : part) }))]);
  for (const { id, solution, goals } of MISSIONS) for (const goal of goals.filter(item => item.once)) {
    assert.ok(operated(solution).some(circuit => goal.test(labFor(circuit, new Simulation(circuit).run(1.5)))), `${id}: ${goal.text}`);
  }
});

test("all circuits lie on their board, do not overlap and can be saved", () => {
  for (const { id, start, solution, size, scope } of MISSIONS) {
    for (const circuit of [start, solution]) {
      circuitSchema.parse(circuit);
      for (const part of circuit.parts) assert.ok(fits(circuit, part, size), `${id}: ${part.kind} ${part.id} at ${part.x},${part.y}`);
      for (const { id: wire, a, b } of circuit.wires) assert.ok([a, b].every(([x, y]) => x >= 0 && y >= 0 && x <= size.width && y <= size.height), `${id}: ${wire}`);
      const ends = new Set(circuit.parts.flatMap(terminalsOf).map(String));
      assert.ok(ends.size > 1);
    }
    if (scope) assert.ok(start.parts.some(part => part.id === scope), id);
  }
});

test("missions are complete, unique and belong to a chapter", () => {
  assert.equal(new Set(MISSIONS.map(item => item.id)).size, MISSIONS.length);
  for (const item of MISSIONS) {
    assert.ok(CHAPTERS.some(chapter => chapter.id === item.chapter), item.id);
    assert.ok(/^[a-z-]+$/.test(item.id) && item.hints.length >= 2 && new Set(item.question.options).size === 3, item.id);
  }
});

const DAY = new Date("2026-12-30T10:00:00Z");
const run = (circuit, seconds = 1) => new Simulation(circuit).run(seconds);
const near = (value, expected, share = 0.03) => assert.ok(Math.abs(value - expected) <= Math.abs(expected) * share, `${value} instead of ${expected}`);

test("the laws hold: Ohm, voltage divider, parallel branches, charging, short", () => {
  const ohm = run(buildCircuit([["batterie", 2, 4, 1, { value: 9 }], ["widerstand", 10, 4, 1, { value: 470 }]], [[2, 2, 10, 2], [2, 6, 10, 6]]));
  near(Math.abs(ohm.reading("t2").current), 9 / 470); near(Math.abs(ohm.reading("t2").voltage), 9);
  const branches = run(buildCircuit([["batterie", 2, 4, 1, { value: 9 }], ["widerstand", 7, 4, 1, { value: 1000 }], ["widerstand", 12, 4, 1, { value: 220 }]], [[2, 2, 7, 2], [7, 2, 12, 2], [2, 6, 7, 6], [7, 6, 12, 6]]));
  near(Math.abs(branches.reading("t1").current), 9 / 1000 + 9 / 220);
  // One time constant charges a capacitor to 63 percent.
  const charging = run(buildCircuit([["batterie", 2, 6, 1, { value: 9 }], ["widerstand", 6, 2, 0, { value: 1000 }], ["kondensator", 10, 6, 1, { value: 1e-3 }]], [[2, 4, 4, 2, "v"], [8, 2, 10, 4, "h"], [2, 8, 10, 8]]), 1);
  near(Math.abs(charging.reading("t3").voltage), 9 * (1 - Math.exp(-1)), 0.05);
  const short = run(buildCircuit([["batterie", 2, 4, 1, { value: 9 }]], [[2, 2, 6, 2], [6, 2, 6, 6], [2, 6, 6, 6]]));
  assert.ok(short.shorted());
  assert.ok(!ohm.shorted());
});

test("an LED without a resistor burns out and can be replaced, with one it lives", () => {
  const led = extra => buildCircuit([["batterie", 2, 6, 1, { value: 9 }], ["led", 10, 6, 1], ...extra], [[2, 8, 10, 8], ...(extra.length ? [[2, 4, 4, 2, "v"], [8, 2, 10, 4, "h"]] : [[2, 4, 10, 4]])]);
  const dead = run(led([]), 2), alive = run(led([["widerstand", 6, 2, 0, { value: 470 }]]), 5);
  assert.ok(dead.isBroken("t2")); assert.ok(!alive.isBroken("t2"));
  dead.repair("t2");
  assert.ok(!dead.isBroken("t2"));
});

test("wires follow a moved part and nothing overlaps", () => {
  const size = { width: 16, height: 12 }, circuit = buildCircuit([["batterie", 3, 6, 1], ["lampe", 13, 6, 1]], [[3, 4, 13, 4], [3, 8, 13, 8]]);
  const moved = placePart(circuit, "t2", { x: 11, y: 7 }, size);
  assert.ok(Math.abs(run(moved).reading("t2").current) > 0.05);
  assert.equal(placePart(circuit, "t2", { x: 3, y: 6 }, size), null);
  assert.ok(turnPart(circuit, "t2", size));
  let filled = { parts: [], wires: [] };
  for (const kind of PART_KINDS) { const spot = freePlace(filled, kind, { width: 28, height: 17 }); assert.ok(spot, kind); filled = addPart(filled, spot, { width: 28, height: 17 }).circuit; }
  assert.equal(filled.parts.length, PART_KINDS.length);
  circuitSchema.parse(filled);
  assert.equal(new Set(partNames(filled).values()).size, PART_KINDS.length);
});

test("the guide covers every part with a running circuit that survives", () => {
  assert.deepEqual([...PART_GUIDES.map(guide => guide.kind)].sort(), [...PART_KINDS].sort());
  for (const { kind, line, how, care, use, demo: { circuit, size, focus, tip } } of PART_GUIDES) {
    assert.ok([line, how, care, use, tip].every(text => text.length > 10), kind);
    circuitSchema.parse(circuit);
    // The curve may be that of a meter beside the part, so the part itself only has to be there.
    assert.ok(circuit.parts.some(part => part.kind === kind) && circuit.parts.some(part => part.id === focus), kind);
    assert.ok(circuit.parts.every(part => fits(circuit, part, size)), `${kind}: overlap or outside`);
    const simulation = run(circuit, 3);
    assert.ok(!simulation.shorted(), `${kind}: short`);
    assert.deepEqual(circuit.parts.filter(part => simulation.isBroken(part.id)).map(part => part.id), [], kind);
  }
});

test("calculations offer four different answers with the right one among them", () => {
  for (const id of CIRCUIT_DRILLS) for (let seed = 0; seed < 150; seed++) {
    const task = drillTask(id, `s${seed}`);
    assert.equal(new Set(task.options).size, 4, `${id} ${seed}: ${task.options}`);
    assert.ok(task.options.includes(task.answer), `${id} ${seed}`);
    assert.ok(!/NaN|undefined|Infinity/.test(JSON.stringify(task)), `${id} ${seed}`);
  }
  const weak = { missions: [], circuits: [], drills: CIRCUIT_DRILLS.map((id, i) => ({ id, strength: i < 5 ? 3 : 0, at: DAY.toISOString() })) };
  const round = drillRound(weak, "r");
  assert.equal(round.length, 5);
  assert.ok(round.filter(task => CIRCUIT_DRILLS.indexOf(task.id) >= 5).length >= 4, "weak ones come first");
});

test("progress is kept in the collection and counts for the day", () => {
  let state = finishMission(emptyWorkspace, MISSIONS[0].id, 2, DAY);
  state = finishMission(state, MISSIONS[0].id, 1, DAY);
  assert.deepEqual(labProgress(state).done, 1); assert.equal(labProgress(state).stars, 2);
  assert.equal(labProgress(state).next.id, MISSIONS[1].id);
  assert.equal(missionAfter(state, MISSIONS[1].id).id, MISSIONS[2].id);
  assert.equal(state.dailyPackageDays.at(-1).lessons, 2);
  assert.deepEqual([missionStars({ hints: 0, solved: false, right: true }), missionStars({ hints: 2, solved: false, right: true }), missionStars({ hints: 3, solved: true, right: false })], [3, 2, 1]);
  state = saveCircuit(state, "eigene", "  ", MISSIONS[0].solution, DAY);
  state = saveCircuit(state, "eigene", "Licht", MISSIONS[0].solution, DAY);
  assert.deepEqual(state.electronics.circuits.map(item => item.title), ["Licht"]);
  state = recordDrills(state, [{ id: "strom", right: true }, { id: "reihe", right: false }], DAY);
  assert.deepEqual(state.electronics.drills.map(item => item.strength), [1, 0]);
  workspaceSchema.parse(state);
  assert.equal(deleteCircuit(state, "eigene").electronics.circuits.length, 0);
  // Every mission done must reach the last milestone.
  const all = MISSIONS.reduce((now, mission) => finishMission(now, mission.id, 3, DAY), emptyWorkspace), group = readFileSync(new URL("../lib/brain/progress.ts", import.meta.url), "utf8").match(/"Schaltungen", steps: \[([\d, ]+)\]/)[1].split(",").map(Number);
  assert.equal(group.at(-1), MISSIONS.length); assert.equal(labProgress(all).next, null); assert.equal(missionAfter(all, MISSIONS[0].id), null);
});
