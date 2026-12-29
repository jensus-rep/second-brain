import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";
import { brainBody, isBrainSave } from "./brain-request.mjs";
import { openView } from "./navigation.mjs";

const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Save compression tests only mutate localhost.");
const api = origin + "/api/brain";
const sqlitePath = resolve(process.env.BRAIN_TEST_SQLITE_PATH ?? process.env.NEWHOPE_SQLITE_PATH ?? ".data/newhope.sqlite");
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(20000);
page.setDefaultNavigationTimeout(90000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
let initial;

async function snapshot() {
  const response = await page.request.get(api);
  assert.equal(response.status(), 200);
  return response.json();
}
async function verifyLocal(current) {
  assert.equal((await realpath(sqlitePath)).toLowerCase(), sqlitePath.toLowerCase());
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    const row = db.prepare("SELECT body, revision FROM newhope_workspaces WHERE owner_id = ?").get("local_dev");
    assert.equal(row?.revision, current.revision, "API and local SQLite must match before writes.");
  } finally { db.close(); }
}
// The core and the large lists are separate records under one revision.
function records() {
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    const row = db.prepare("SELECT body, updated_at FROM newhope_workspaces WHERE owner_id = ?").get("local_dev");
    const parts = db.prepare("SELECT part, updated_at FROM newhope_workspace_parts WHERE owner_id = ?").all("local_dev");
    return { body: JSON.parse(row.body), at: row.updated_at, parts: Object.fromEntries(parts.map(({ part, updated_at }) => [part, updated_at])) };
  } finally { db.close(); }
}
async function write(workspace) {
  const before = await snapshot();
  await verifyLocal(before);
  // Access-key clients keep sending plain JSON.
  const response = await page.request.put(api, { data: { revision: before.revision, workspace } });
  assert.equal(response.status(), 200, await response.text());
}
async function putRaw(body) {
  return page.request.put(api, { headers: { "Content-Type": "application/json", "Content-Encoding": "gzip" }, data: body });
}

const dueAt = new Date(Date.now() - 60000).toISOString();
// A collection above the compression threshold, like a real one.
const cards = Array.from({ length: 40 }, (_, index) => ({
  id: "compressed-card-" + String(index).padStart(2, "0"),
  question: `Wie erklärst du Gedanke ${index + 1} in eigenen Worten?`,
  answer: `Gedanke ${index + 1}: ` + "Ein Beispiel verbindet die Erklärung mit einer Handlung und macht sie überprüfbar. ".repeat(18),
  noteId: null, reviews: 0, intervalDays: 0, dueAt: new Date(Date.parse(dueAt) + index).toISOString(), priority: 1,
}));
const fixture = { schemaVersion: 1, topics: [], notes: [], paths: [], completedStepIds: [], cards, quizQuestions: [], quizRuns: [], learningReminders: [], learningCollections: [] };
const reveal = () => page.getByRole("button", { name: "Antwort aufdecken", exact: true });
const rating = known => page.getByRole("group", { name: "Bewertung der Lernkarte", exact: true }).getByRole("button", { name: known ? /^Gewusst/ : /^Noch üben/ });

try {
  await page.goto(origin, { waitUntil: "networkidle" });
  initial = (await snapshot()).workspace;
  await write(fixture);
  assert.ok(JSON.stringify(fixture).length > 32_768, "The fixture exceeds the compression threshold.");

  console.log("Checking compressed uploads and batched background ratings");
  const writes = [];
  page.on("request", request => {
    if (request.url() !== api || !isBrainSave(request)) return;
    const raw = request.postDataBuffer();
    writes.push({ method: request.method(), encoding: request.headers()["content-encoding"], gzip: raw[0] === 0x1f && raw[1] === 0x8b, bytes: raw.length, body: brainBody(request) });
  });
  await page.goto(origin, { waitUntil: "networkidle" });
  await openView(page, "Karten verwalten");
  await page.getByRole("button", { name: "Lernrunde starten", exact: true }).click();
  await expect(reveal()).toBeVisible();
  await expect(page.locator(".save-state")).toHaveText("Gespeichert");
  assert.equal(writes.length, 1);
  assert.equal(writes[0].method, "PATCH", "The app sends only what changed.");
  assert.ok(writes[0].bytes < 4000, `A started round uploads a few bytes, not the collection (${writes[0].bytes} B).`);
  assert.ok("flashcardSession" in writes[0].body.changes.set);
  const started = await snapshot();
  assert.equal(started.workspace.flashcardSession.index, 0);
  const separate = records();
  assert.deepEqual([separate.body.format, separate.body.parts], [2, ["scripts", "quizRuns", "notes", "quizQuestions"]]);
  assert.equal(separate.body.core.cards.length, 40);
  for (const key of separate.body.parts) assert.ok(!(key in separate.body.core));

  let release, arrived;
  const gate = new Promise(done => { release = done; });
  const held = new Promise(done => { arrived = done; });
  await page.route(api, async route => {
    arrived();
    await gate;
    await route.fulfill({ response: await route.fetch() });
  }, { times: 1 });
  await reveal().click();
  await rating(true).click();
  await held;
  // The learner continues while the first rating waits for the server.
  await expect(page.locator(".study-topline")).toContainText("2 von 40", { timeout: 1000 });
  await reveal().click();
  await rating(false).click();
  await expect(page.locator(".study-topline")).toContainText("3 von 40", { timeout: 1000 });
  await reveal().click();
  await rating(true).click();
  await expect(page.locator(".study-topline")).toContainText("4 von 40", { timeout: 1000 });
  await expect(page.locator(".study-save-status")).toBeVisible();
  assert.equal((await snapshot()).revision, started.revision, "No rating is confirmed while the first write is held.");
  release();
  await expect(page.locator(".study-save-status")).toHaveCount(0);
  await expect(page.locator(".save-state")).toHaveText("Gespeichert");
  const saved = await snapshot();
  assert.equal(saved.revision, started.revision + 2, "Ratings that queued up behind the first one share one write.");
  assert.equal(writes.length, 3);
  assert.ok(writes.every(item => item.method === "PATCH" && item.bytes < 8000), "Ratings upload only the changed cards.");
  assert.equal(writes[2].body.changes.set.cardReviewEvents, undefined);
  assert.deepEqual(writes[2].body.changes.appendCardReviews.map(event => event.cardId), cards.slice(1, 3).map(card => card.id));
  assert.deepEqual(saved.workspace.cardReviewEvents.map(event => event.cardId), cards.slice(0, 3).map(card => card.id));
  assert.equal(saved.workspace.flashcardSession.index, 3);
  assert.deepEqual(saved.workspace.cards.slice(0, 4).map(card => card.reviews), [1, 1, 1, 0]);
  assert.deepEqual(saved.workspace.cards.slice(0, 3).map(card => card.intervalDays), [1, 0, 1]);
  assert.deepEqual(records().parts, separate.parts, "Ratings leave all four large lists untouched.");
  assert.ok(records().at > separate.at);
  await verifyLocal(saved);

  console.log("Checking the fallback to a complete, compressed upload");
  // A delta the server cannot confirm is never guessed: the app sends the whole collection instead.
  await page.route(api, route => route.request().method() === "PATCH"
    ? route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ error: "Die Änderung passt nicht zum gespeicherten Stand.", fallback: true }) })
    : route.fallback(), { times: 1 });
  await reveal().click();
  await rating(true).click();
  await expect(page.locator(".study-topline")).toContainText("5 von 40");
  await expect(page.locator(".save-state")).toHaveText("Gespeichert");
  const fallback = writes.slice(3);
  assert.deepEqual(fallback.map(item => item.method), ["PATCH", "PUT"]);
  assert.equal(fallback[1].encoding, "gzip");
  assert.ok(fallback[1].gzip, "The complete collection is uploaded gzip-compressed.");
  assert.ok(fallback[1].bytes * 3 < JSON.stringify(fallback[1].body).length, "Compression shrinks the upload clearly.");
  const afterFallback = await snapshot();
  assert.equal(afterFallback.revision, saved.revision + 1);
  assert.equal(afterFallback.workspace.cards[3].reviews, 1);
  await verifyLocal(afterFallback);

  console.log("Checking broken connections");
  const broken = page.locator("[data-sonner-toast][data-type=error], .error-banner");
  // The request never reaches the server: the app sends it again.
  await page.route(api, route => isBrainSave(route.request()) ? route.abort("connectionreset") : route.fallback(), { times: 2 });
  await reveal().click();
  await rating(true).click();
  await expect(page.locator(".study-topline")).toContainText("6 von 40");
  await expect(page.locator(".save-state")).toHaveText("Gespeichert");
  const afterBreak = await snapshot();
  assert.equal(afterBreak.revision, afterFallback.revision + 1);
  assert.equal(afterBreak.workspace.cards[4].reviews, 1);
  await expect(broken).toHaveCount(0);
  // The server saves, but its answer gets lost: the repeated save is recognised and counted once.
  await page.route(api, async route => { await route.fetch(); await route.abort("connectionreset"); }, { times: 1 });
  await reveal().click();
  await rating(true).click();
  await expect(page.locator(".study-topline")).toContainText("7 von 40");
  await expect(page.locator(".save-state")).toHaveText("Gespeichert");
  const afterLoss = await snapshot();
  assert.equal(afterLoss.revision, afterBreak.revision + 1);
  assert.equal(afterLoss.workspace.cards[5].reviews, 1);
  assert.equal(afterLoss.workspace.cardReviewEvents.length, 6);
  await expect(broken).toHaveCount(0);
  // The next save continues on the confirmed revision.
  await reveal().click();
  await rating(true).click();
  await expect(page.locator(".study-topline")).toContainText("8 von 40");
  await expect(page.locator(".save-state")).toHaveText("Gespeichert");
  const continued = await snapshot();
  assert.equal(continued.revision, afterLoss.revision + 1);
  // The same loss followed by a save from another window stays a conflict and overwrites nothing.
  await page.route(api, async route => {
    await route.fetch();
    const foreign = await snapshot();
    await write({ ...foreign.workspace, topics: [{ id: "foreign", title: "Aus dem anderen Fenster", description: "", color: "blue" }] });
    await route.abort("connectionreset");
  }, { times: 1 });
  await reveal().click();
  await rating(true).click();
  await expect(page.locator(".error-banner")).toContainText("in einem anderen Fenster geändert");
  const foreign = await snapshot();
  assert.equal(foreign.revision, continued.revision + 2);
  assert.equal(foreign.workspace.topics[0]?.id, "foreign");

  console.log("Checking damaged and oversized compressed uploads");
  const damaged = await putRaw(Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0x01, 0x02, 0x03]));
  assert.equal(damaged.status(), 415);
  const expanding = await putRaw(gzipSync(JSON.stringify({ revision: foreign.revision, workspace: fixture, padding: " ".repeat(13_000_000) })));
  assert.equal(expanding.status(), 413, "Decompression stops at the collection limit.");
  assert.equal((await snapshot()).revision, foreign.revision, "Rejected uploads do not change the collection.");
  console.log("Checking what the start shows while the server is slow");
  const stamped = await page.request.get(api);
  assert.match(stamped.headers()["x-brain-schema"] ?? "", /^[0-9a-f]{16}$/, "The server names the data rules it checked with.");
  let answer;
  const slow = async route => { await new Promise(done => { answer = done; }); await route.continue(); };
  // With the copy from the last visit the content stands at once and a line shows the running check.
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.locator(".sb-refresh")).toHaveCount(0);
  await page.route(api, slow, { times: 1 });
  await page.reload();
  await expect(page.locator(".sb-refresh")).toBeVisible();
  await expect(page.locator(".sb-start")).toHaveCount(0);
  await expect.poll(() => Boolean(answer)).toBe(true);
  answer();
  await expect(page.locator(".sb-refresh")).toHaveCount(0);
  // Without a copy the mark of the app runs until the collection arrives.
  await page.evaluate(() => new Promise(done => { indexedDB.deleteDatabase("second-brain").onsuccess = done; }));
  answer = undefined;
  await page.route(api, slow, { times: 1 });
  await page.reload();
  await expect(page.getByRole("status", { name: "Wissenssammlung wird geladen", exact: true })).toBeVisible();
  await expect.poll(() => Boolean(answer)).toBe(true);
  answer();
  await expect(page.locator(".sb-start")).toHaveCount(0);
  await expect(page.locator(".save-state")).toHaveText("Gespeichert");
  assert.deepEqual(errors, [], "No browser runtime errors.");
  console.log("PASS: gzip uploads above the threshold, plain JSON for access keys, batched background ratings in order, broken connections repeated and counted once, damaged and oversized gzip rejected.");
} finally {
  await page.unroute(api).catch(() => {});
  if (initial) await write(initial);
  await browser.close();
}
