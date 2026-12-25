import test from "node:test";
import assert from "node:assert/strict";
import { CONNECTION_LOST, ConnectionLost, RESEND_WAITS, resend } from "../lib/brain/resend.ts";

const failing = (times, answer, error = () => new TypeError("Failed to fetch")) => {
  let calls = 0;
  return { attempt: async () => { if (calls++ < times) throw error(); return answer; }, get calls() { return calls; } };
};

test("an answer on the first attempt is passed through", async () => {
  const request = failing(0, 200), waited = [];
  assert.deepEqual(await resend(request.attempt, RESEND_WAITS, async ms => { waited.push(ms); }), { answer: 200, interrupted: false });
  assert.equal(request.calls, 1);
  assert.deepEqual(waited, []);
});

test("a broken connection is repeated with growing pauses and reported", async () => {
  const request = failing(2, 200), waited = [];
  assert.deepEqual(await resend(request.attempt, RESEND_WAITS, async ms => { waited.push(ms); }), { answer: 200, interrupted: true });
  assert.equal(request.calls, 3);
  assert.deepEqual(waited, RESEND_WAITS.slice(0, 2));
});

test("a time limit counts as a broken connection", async () => {
  const request = failing(1, 200, () => new DOMException("signal timed out", "TimeoutError"));
  assert.equal((await resend(request.attempt, [0])).interrupted, true);
});

test("the attempts end with a readable message", async () => {
  const request = failing(9, 200);
  await assert.rejects(resend(request.attempt, [0, 0]), error => error instanceof ConnectionLost && error.message === CONNECTION_LOST);
  assert.equal(request.calls, 3);
});

test("other errors are not repeated", async () => {
  const request = failing(1, 200, () => new RangeError("defekt"));
  await assert.rejects(resend(request.attempt, [0]), RangeError);
  assert.equal(request.calls, 1);
});
