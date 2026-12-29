import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { workspaceSchema } from "../lib/brain/model.ts";
import { seedWorkspace } from "../lib/brain/seed.ts";
import { changedRecords, joinWorkspace, MAX_RECORD_BYTES, MAX_WORKSPACE_BYTES, splitWorkspace, workspaceSizeError } from "../lib/brain/workspace-parts.ts";
import { createSqliteStore } from "../lib/server/store-sqlite.ts";

const at = new Date(0).toISOString();
const script = (id = "script-a", content = "Text") => ({
  id, title: "Skript", summary: "", topicId: null, tags: [], status: "draft", introduction: "",
  chapters: [{ id: id + "-1", title: "Kapitel", content, sources: [] }], readingPosition: null, createdAt: at, updatedAt: at,
});
const base = () => workspaceSchema.parse({ ...structuredClone(seedWorkspace), scripts: [script()] });
const text = workspace => JSON.stringify(workspace);
const again = stored => workspaceSchema.parse(joinWorkspace(stored));

test("a split collection comes back unchanged, byte for byte", () => {
  const workspace = base(), stored = splitWorkspace(workspace);
  assert.deepEqual(Object.keys(stored.parts), ["scripts", "quizRuns", "notes", "quizQuestions"]);
  for (const key of Object.keys(stored.parts)) assert.equal(key in JSON.parse(stored.body).core, false);
  assert.equal(text(again(stored)), text(workspace));
  const without = base();
  delete without.scripts;
  const older = splitWorkspace(without);
  assert.deepEqual(Object.keys(older.parts), ["quizRuns", "notes", "quizQuestions"], "A collection without Skripte stays without them.");
  assert.equal(again(older).scripts, undefined);
});

test("a whole collection from before the split is read as it is, leftover parts are ignored", () => {
  const workspace = base();
  assert.equal(text(again({ body: text(workspace), parts: { scripts: "[]", quizRuns: "kaputt" } })), text(workspace));
});

test("the first confirmed write upgrades a two-part collection without losing notes or questions", async () => {
  const workspace = base();
  const { scripts, quizRuns, ...core } = workspace;
  const parts = { scripts: text(scripts), quizRuns: text(quizRuns) };
  const body = text({ format: 2, parts: Object.keys(parts), core });
  const db = createSqliteStore(":memory:");
  await db.createWorkspace("test", body);
  await db.updateWorkspace("test", { parts }, 0);
  const before = await db.getWorkspace("test");
  assert.deepEqual(again(before), workspace);
  const next = splitWorkspace(again(before));
  const upgrade = changedRecords(before, next);
  assert.deepEqual(Object.keys(upgrade.parts), ["notes", "quizQuestions"]);
  assert.equal(await db.updateWorkspace("test", upgrade, 0), false);
  assert.deepEqual(await db.getWorkspace("test"), before);
  assert.equal(await db.updateWorkspace("test", upgrade, 1), true);
  const after = await db.getWorkspace("test");
  assert.deepEqual(after, { ...next, revision: 2 });
  assert.equal(text(again(after)), text(workspace));
});

test("missing parts and unknown formats are refused, never replaced by empty lists", () => {
  const { body, parts } = splitWorkspace(base());
  assert.throws(() => joinWorkspace({ body, parts: { quizRuns: parts.quizRuns } }), /scripts/);
  assert.throws(() => joinWorkspace({ body: body.replace('"format":2', '"format":3'), parts }), /Speicherformat/);
  assert.equal(workspaceSchema.safeParse(JSON.parse(body)).success, false, "An older app version refuses the split body instead of losing the parts.");
});

test("a save writes only the records it changed", () => {
  const workspace = base(), stored = splitWorkspace(workspace);
  assert.deepEqual(changedRecords(stored, splitWorkspace(workspace)), { parts: {} });
  const read = splitWorkspace({ ...workspace, notes: workspace.notes.map((note, index) => index ? note : { ...note, favorite: !note.favorite }) });
  assert.deepEqual(changedRecords(stored, read), { parts: { notes: read.parts.notes } });
  const questions = splitWorkspace({ ...workspace, quizQuestions: [...workspace.quizQuestions, { id: "changed" }] });
  assert.deepEqual(changedRecords(stored, questions), { parts: { quizQuestions: questions.parts.quizQuestions } });
  const progress = splitWorkspace({ ...workspace, cardReviewDays: [{ date: "2026-12-29", collectionId: null, reviewed: 1, known: 1 }] });
  assert.deepEqual(changedRecords(stored, progress), { body: progress.body, parts: {} });
  const written = splitWorkspace({ ...workspace, scripts: [script("script-a", "Neu")] });
  assert.deepEqual(changedRecords(stored, written), { parts: { scripts: written.parts.scripts } });
  assert.deepEqual(changedRecords(undefined, stored), { body: stored.body, parts: stored.parts }, "Without a known state everything is written.");
  assert.deepEqual(changedRecords({ body: text(workspace), parts: {} }, stored), { body: stored.body, parts: stored.parts }, "The first save after the change moves everything.");
});

test("every record has its own limit", () => {
  const size = workspace => Buffer.byteLength(text(workspace));
  const long = "ä".repeat(39_000);
  const scripts = count => Array.from({ length: count }, (_, index) => script("script-" + index, long));
  const roomy = { ...base(), scripts: scripts(40) };
  roomy.notes = Array.from({ length: 25 }, (_, index) => ({ ...roomy.notes[0], id: "note-" + index, content: long }));
  assert.ok(size(roomy) > MAX_RECORD_BYTES, "Together the records exceed one limit.");
  assert.equal(workspaceSizeError(roomy, size(roomy)), null);
  const heavy = { ...base(), scripts: scripts(60) };
  assert.equal(workspaceSizeError(heavy, size(heavy)), "Die Skripte sind zu groß (maximal 4 MB).");
  const full = { ...base() };
  full.notes = Array.from({ length: 60 }, (_, index) => ({ ...full.notes[0], id: "note-" + index, content: long }));
  assert.equal(workspaceSizeError(full, size(full)), "Die Notizen sind zu groß (maximal 4 MB).");
  const bank = { ...base(), quizQuestions: Array(60).fill(long) };
  assert.equal(workspaceSizeError(bank, size(bank)), "Die Testfragen sind zu groß (maximal 4 MB).");
  assert.equal(MAX_WORKSPACE_BYTES, 12_000_000);
  assert.match(workspaceSizeError(roomy, MAX_WORKSPACE_BYTES + 1), /12 MB/);
});

test("the remaining core fits exactly at the UTF-8 byte limit with and without optional parts", () => {
  for (const scripts of [undefined, [script()]]) {
    const workspace = { ...base(), scripts, cards: ["ä😊"] };
    const coreBytes = Buffer.byteLength(text(JSON.parse(splitWorkspace(workspace).body).core));
    workspace.cards[0] += "x".repeat(MAX_RECORD_BYTES - coreBytes);
    for (const expected of [null, "Die Sammlung ist zu groß (maximal 4 MB)."]) {
      const size = Buffer.byteLength(text(workspace));
      assert.equal(workspaceSizeError(workspace, size), expected);
      assert.equal(workspaceSizeError(workspace, size, splitWorkspace(workspace)), expected);
      workspace.cards[0] += "x";
    }
  }
});

test("the local store keeps body and parts of one revision together", async () => {
  const folder = mkdtempSync(join(tmpdir(), "second-brain-parts-")), path = join(folder, "test.sqlite");
  const store = createSqliteStore(path), direct = new DatabaseSync(path);
  try {
    const workspace = base(), stored = splitWorkspace(workspace);
    assert.equal(await store.getWorkspace("a"), null);
    await store.createWorkspace("a", text(workspace));
    await store.createWorkspace("b", text(workspace));
    assert.deepEqual(await store.getWorkspace("a"), { body: text(workspace), revision: 0, parts: {} });

    assert.equal(await store.updateWorkspace("a", changedRecords(await store.getWorkspace("a"), stored), 0), true);
    assert.deepEqual(await store.getWorkspace("a"), { ...stored, revision: 1 });
    assert.deepEqual((await store.getWorkspace("b")).parts, {}, "Another owner is not touched.");

    const next = splitWorkspace({ ...workspace, scripts: [script("script-a", "Neu")] });
    assert.equal(await store.updateWorkspace("a", changedRecords(stored, next), 0), false, "An outdated revision writes nothing.");
    assert.deepEqual(await store.getWorkspace("a"), { ...stored, revision: 1 });
    assert.equal(await store.updateWorkspace("a", changedRecords(stored, next), 1), true);
    assert.deepEqual(await store.getWorkspace("a"), { body: stored.body, parts: next.parts, revision: 2 }, "Only the changed part was needed.");
    assert.equal(await store.getWorkspaceRevision("a"), 2);

    // A whole collection written directly, as a restore does, is complete by itself.
    direct.prepare("UPDATE newhope_workspaces SET body = ?, revision = revision + 1 WHERE owner_id = 'a'").run(text(workspace));
    const restored = await store.getWorkspace("a");
    assert.equal(text(again(restored)), text(workspace));
    assert.equal(await store.updateWorkspace("a", changedRecords(restored, stored), 3), true);
    assert.equal(text(again(await store.getWorkspace("a"))), text(workspace));

    // A failing part leaves the body and the revision as they were.
    await assert.rejects(store.updateWorkspace("a", { body: "neu", parts: { scripts: null } }, 4));
    assert.equal((await store.getWorkspace("a")).revision, 4);
    assert.equal(text(again(await store.getWorkspace("a"))), text(workspace));
  } finally {
    direct.close();
    try { rmSync(folder, { recursive: true, force: true }); } catch { /* Windows keeps the open database file until the process ends. */ }
  }
});
