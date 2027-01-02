import assert from "node:assert/strict";
import test from "node:test";
import { pageStarts } from "../components/brain/use-pages.ts";

/** Blocks below one another: [height, kind], a heading leads on to what follows. */
const stack = (...parts) => { let top = 0; return parts.map(([height, kind]) => { const block = { top, bottom: top + height, leads: kind === "heading" || kind === "chapter", chapter: kind === "chapter" }; top += height; return block; }); };

test("a text that fits is one page", () => {
  assert.deepEqual(pageStarts(stack([100], [200], [150]), 600), [0]);
  assert.deepEqual(pageStarts([], 600), [0]);
});
test("a page ends before the block that no longer fits", () => {
  assert.deepEqual(pageStarts(stack([300], [250], [200], [300], [400]), 600), [0, 2, 4]);
});
test("a heading goes over to the page of its text", () => {
  assert.deepEqual(pageStarts(stack([400], [40, "heading"], [300], [100]), 600), [0, 1]);
  assert.deepEqual(pageStarts(stack([400], [40, "heading"], [40, "heading"], [300]), 600), [0, 1]);
});
test("a chapter begins a new page once half of one is filled", () => {
  assert.deepEqual(pageStarts(stack([350], [40, "chapter"], [100]), 600), [0, 1]);
  assert.deepEqual(pageStarts(stack([200], [40, "chapter"], [100]), 600), [0]);
});
test("a block taller than the screen stands alone with its heading", () => {
  assert.deepEqual(pageStarts(stack([40, "heading"], [900], [100]), 600), [0, 2]);
});
test("the block being read stays at the top when the text is laid out anew", () => {
  assert.deepEqual(pageStarts(stack([100], [100], [100], [100]), 600, 2), [0, 2]);
});
test("no block is lost or shown twice", () => {
  for (let seed = 1; seed < 60; seed++) {
    let value = seed; const next = () => (value = value * 16807 % 2147483647) / 2147483647;
    const blocks = stack(...Array.from({ length: 30 }, () => [20 + next() * 500, next() < .2 ? "chapter" : next() < .2 ? "heading" : "text"])), starts = pageStarts(blocks, 620, seed % 30);
    assert.equal(starts[0], 0);
    assert.ok(starts.every((start, index) => !index || start > starts[index - 1]), `seed ${seed}: ${starts}`);
    assert.ok(seed % 30 === 0 || starts.includes(seed % 30));
  }
});
