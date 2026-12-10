import test from "node:test";
import assert from "node:assert/strict";
import { knowledgeMap, layoutAreas, packCircles, shortTitle } from "../lib/brain/knowledge-map.ts";

const topic = (id, parentId = null) => ({ id, title: id, description: "", color: "blue", parentId });
const note = (id, topicId, relatedIds = [], archived = false) => ({ id, topicId, relatedIds, archived });
const apart = circles => circles.every((a, i) => circles.every((b, j) => i === j || Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r - 1));

test("counts follow the topic tree and ignore archived notes", () => {
  const map = knowledgeMap({
    topics: [topic("a"), topic("a1", "a"), topic("a11", "a1"), topic("a2", "a"), topic("b"), topic("leer")],
    notes: [note("n1", "a"), note("n2", "a11", ["n4"]), note("n3", "a1", [], true), note("n4", "b", ["n2"]), note("n5", null)],
    cards: [{ noteId: "n2", reviews: 2 }, { noteId: "n2", reviews: 0 }, { noteId: "n3", reviews: 1 }, { noteId: null, reviews: 0 }],
  });
  assert.deepEqual(map.areas.map(area => [area.id, area.notes, area.cards, area.reviewed]), [["a", 2, 2, 1], ["b", 1, 0, 0]]);
  assert.deepEqual(map.areas[0].folders.map(folder => folder.id), ["a1"]);
  // A Gebiet without folders still shows something to open.
  assert.deepEqual(map.areas[1].folders.map(folder => folder.id), ["b"]);
  assert.deepEqual(map.links, [[0, 1]]);
  assert.equal(map.notes, 4);
});

test("circles never overlap and stay inside", () => {
  for (const weights of [[5], [12, 12], [11, 4, 21, 2, 9, 8, 2], [40, 2, 2, 2, 2, 2], Array(12).fill(3)]) {
    const circles = packCircles(weights, 180);
    assert.ok(apart(circles), weights.join());
    assert.ok(circles.every(circle => Math.hypot(circle.x, circle.y) + circle.r <= 182), weights.join());
  }
  for (const [width, height] of [[1320, 558], [900, 500], [358, 573], [320, 500]]) for (const notes of [[56, 6, 30, 10, 24], [1], [3, 3], [80, 5, 5, 5, 5, 5], Array(8).fill(20)]) {
    const circles = layoutAreas(notes.map(value => ({ notes: value, title: "Forschungsmethoden" })), width, height);
    const name = `${notes} on ${width}×${height}`;
    assert.ok(apart(circles), name);
    assert.ok(circles.every(circle => circle.r > 8 && circle.x >= circle.r && circle.x <= width - circle.r && circle.y >= circle.r && circle.y <= height - circle.r), name);
  }
});

test("labels use the first part of a title", () => {
  assert.equal(shortTitle("Projekte, Produkte & Zusammenarbeit"), "Projekte");
  assert.equal(shortTitle("Forschungsmethoden & wissenschaftliches Arbeiten"), "Forschungsmethoden");
  assert.equal(shortTitle("Künstliche Intelligenz"), "Künstliche Intelligenz");
});
