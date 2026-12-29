import test from "node:test";
import assert from "node:assert/strict";
import { MAX_CARD_REVIEW_EVENTS, workspaceSchema } from "../lib/brain/model.ts";
import { seedWorkspace } from "../lib/brain/seed.ts";
import { applyWorkspaceChanges, workspaceChanges, workspaceDeltaSchema } from "../lib/brain/workspace-delta.ts";

const base = () => workspaceSchema.parse(structuredClone(seedWorkspace));
// The server writes only when its rebuilt workspace serializes exactly like the client's.
function roundTrip(previous, next) {
  const changes = JSON.parse(JSON.stringify(workspaceChanges(previous, next)));
  const merged = applyWorkspaceChanges(JSON.parse(JSON.stringify(previous)), changes);
  assert.ok(merged, "the delta applies");
  assert.equal(JSON.stringify(workspaceSchema.parse(merged)), JSON.stringify(workspaceSchema.parse(next)));
  return changes;
}

test("a changed entry sends only that entry", () => {
  const previous = base();
  const [first] = previous.notes;
  const next = { ...previous, notes: previous.notes.map(note => note.id === first.id ? { ...note, favorite: !note.favorite } : note) };
  const changes = roundTrip(previous, next);
  assert.deepEqual(Object.keys(changes.items), ["notes"]);
  assert.equal(changes.items.notes.items.length, 1);
  assert.equal(changes.items.notes.ids, undefined, "unchanged order needs no id list");
  assert.deepEqual(changes.set, {});
});

test("added, removed and moved entries carry the new order", () => {
  const previous = base();
  const extra = { ...previous.notes[0], id: "note-new", title: "Neu" };
  const next = { ...previous, notes: [extra, ...[...previous.notes].reverse()] };
  const changes = roundTrip(previous, next);
  assert.equal(changes.items.notes.items.length, 1);
  assert.equal(changes.items.notes.ids.length, next.notes.length);
  const list = { entries: [{ id: "a", v: 1 }, { id: "b", v: 2 }, { id: "c", v: 3 }] };
  const shorter = { entries: [list.entries[2], { id: "d", v: 4 }] };
  assert.deepEqual(applyWorkspaceChanges(list, workspaceChanges(list, shorter)), shorter, "removed entries disappear");
});

test("small values, removed keys and unchanged workspaces", () => {
  const previous = { ...base(), flashcardSession: null, learningFocus: { collectionId: null, subject: null, updatedAt: new Date(0).toISOString() } };
  const withoutFocus = { ...previous };
  delete withoutFocus.learningFocus;
  const next = { ...withoutFocus, flashcardSession: null, thinking: { levels: [], days: [], results: [], tools: [], round: null } };
  const changes = roundTrip(previous, next);
  assert.deepEqual(changes.unset, ["learningFocus"]);
  assert.ok("thinking" in changes.set);
  const same = workspaceChanges(previous, previous);
  assert.deepEqual(same, { set: {}, items: {}, unset: [] });
});

test("deltas that do not fit are refused, never guessed", () => {
  const previous = base();
  assert.equal(applyWorkspaceChanges(previous, { set: JSON.parse('{"__proto__":{"polluted":true}}'), items: {}, unset: [] }), null);
  assert.equal({}.polluted, undefined);
  assert.equal(applyWorkspaceChanges(previous, { set: {}, items: {}, unset: ["constructor"] }), null);
  assert.equal(applyWorkspaceChanges(previous, { set: {}, items: { notes: { items: [], ids: ["fehlt"] } }, unset: [] }), null, "unknown ids");
  assert.equal(applyWorkspaceChanges(previous, { set: {}, items: { notes: { items: [{ id: "x" }], ids: previous.notes.map(note => note.id) } }, unset: [] }), null, "sent entries outside the order");
  assert.equal(applyWorkspaceChanges(previous, { set: {}, items: { schemaVersion: { items: [] } }, unset: [] }), null, "not a list");
  const ids = previous.notes.map(note => note.id);
  assert.equal(applyWorkspaceChanges(previous, { set: {}, items: { notes: { items: [], ids: [...ids, ids[0]] } }, unset: [] }), null, "duplicate ids");
});

const review = index => ({
  sessionId: "session", cardId: "card-" + index, collectionId: null, noteId: null, known: true,
  reviewedAt: new Date(index).toISOString(), contentFingerprint: "abcd1234abcd1234",
});

test("new ratings send only appended events, including batched writes at the history limit", () => {
  for (const count of [3, MAX_CARD_REVIEW_EVENTS - 1, MAX_CARD_REVIEW_EVENTS]) {
    const events = Array.from({ length: count }, (_, i) => review(i));
    const previous = { ...base(), cardReviewEvents: events };
    const added = [review(count), review(count + 1)];
    const next = { ...previous, cardReviewEvents: [...events, ...added].slice(-MAX_CARD_REVIEW_EVENTS) };
    const changes = roundTrip(previous, next);
    assert.deepEqual(changes.appendCardReviews, added);
    assert.equal(changes.set.cardReviewEvents, undefined);
    const wire = workspaceDeltaSchema.parse({ revision: 3, sha256: "0".repeat(64), ...changes });
    assert.deepEqual(applyWorkspaceChanges(previous, wire), next);
    assert.equal(previous.cardReviewEvents.length, count);
  }
});

test("history replacements, deletions and edits stay explicit and never mix with appends", () => {
  const events = [review(1), review(2)];
  const previous = { ...base(), cardReviewEvents: events };
  for (const replacement of [[], [events[1]], [events[1], events[0], review(3)], [review(5), events[1], review(6)]]) {
    const changes = roundTrip(previous, { ...previous, cardReviewEvents: replacement });
    assert.equal(changes.appendCardReviews, undefined);
    assert.deepEqual(changes.set.cardReviewEvents, replacement);
    assert.equal(applyWorkspaceChanges(previous, { ...changes, appendCardReviews: [review(4)] }), null);
  }
  const append = { set: {}, items: {}, unset: [], appendCardReviews: [review(3)] };
  assert.equal(applyWorkspaceChanges(base(), append), null);
  assert.equal(applyWorkspaceChanges(previous, { ...append, unset: ["cardReviewEvents"] }), null);
  assert.equal(workspaceSchema.safeParse(applyWorkspaceChanges(previous, { ...append, appendCardReviews: [events[0]] })).success, false);
});
