import assert from "node:assert/strict";
import { chromium, expect, webkit } from "@playwright/test";
import { workspaceSchema } from "../lib/brain/model.ts";
import { seedWorkspace } from "../lib/brain/seed.ts";
import { accountItem, openView } from "./navigation.mjs";

const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Layout tests require localhost.");
const engine = process.env.BRAIN_TEST_ENGINE === "webkit" ? webkit : chromium;
const seed = structuredClone(seedWorkspace);
const root = seed.topics[0];
seed.topics.push(...Array.from({ length: 6 }, (_, index) => ({
  ...root, id: "child-" + index, title: "Unterthema " + index, parentId: root.id,
})));
seed.notes[1].relatedIds = [];
seed.notes[0].relatedIds = [seed.notes[1].id];
seed.quizQuestions = seed.notes.map((note, i) => ({
  id: "question-" + i, subject: root.title, concept: note.title, difficulty: 1, prompt: "Was bedeutet " + note.title + "?",
  noteIds: [note.id], options: [{ id: "a", text: "Erklären", feedback: "" }, { id: "b", text: "Lesen", feedback: "" }],
  correctOptionIds: ["a"], explanation: note.summary, source: "",
}));
const workspace = workspaceSchema.parse(seed);
const browser = await engine.launch(engine === chromium ? { channel: "chrome" } : { executablePath: process.env.BRAIN_TEST_WEBKIT_PATH });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.setDefaultTimeout(8000);
await page.route("**/*", route => {
  const request = route.request();
  const url = new URL(request.url());
  if (url.origin !== origin) return route.abort();
  if (url.pathname === "/api/brain") {
    assert.equal(request.method(), "GET", "The layout fixture must remain read-only");
    return route.fulfill({ json: { workspace, revision: 1 } });
  }
  if (url.pathname.startsWith("/api/tutor")) return route.fulfill({ json: { enabled: false } });
  return route.continue();
});
const button = name => page.getByRole("button", { name, exact: true });
const tab = name => page.getByRole("tab", { name, exact: true });
async function fits(name) {
  await expect.poll(() => page.evaluate(() => {
    const doc = document.documentElement;
    return Math.max(doc.scrollWidth - innerWidth, doc.scrollHeight - innerHeight);
  }), { message: name + " should fit the viewport" }).toBeLessThanOrEqual(1);
}
async function reachable(locator) {
  await expect(locator).toBeVisible();
  await expect.poll(() => locator.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    return rect.left >= -1 && rect.right <= innerWidth + 1 && rect.top >= -1 && rect.bottom <= innerHeight + 1 &&
      [rect.top + 4, rect.bottom - 4].every(y => {
        const hit = document.elementFromPoint(x, y);
        // Empty drafts disable save, which sends pointer events to the action bar.
        return el.contains(hit) || (el.disabled && hit === el.parentElement);
      });
  }), { message: String(locator) + " is reachable without scrolling" }).toBe(true);
}
async function closeDialog() {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function editor(view, action) {
  await openView(page, view);
  if (view === "Tests & Übungen") await tab("Aufgaben").click();
  await button(action).first().click();
  const dialog = page.getByRole("dialog");
  const form = dialog.locator(".editor-form");
  const save = form.locator(".dialog-actions button[type=submit]");
  await reachable(form.getByRole("button", { name: "Abbrechen", exact: true }));
  await reachable(save);
  await expect(dialog).toBeInViewport({ ratio: .99 });
  await form.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect.poll(() => form.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThanOrEqual(1);
  await reachable(save);
  await closeDialog();
}

try {
  await page.goto(origin + "/login", { waitUntil: "networkidle" });
  for (const [width, height] of [[320, 568], [667, 375]]) {
    await page.setViewportSize({ width, height });
    await fits("Login " + width);
    await reachable(page.locator(".auth-form button[type=submit]"));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin, { waitUntil: "networkidle" });
  await openView(page, "Themen");
  const tree = page.locator(".topic-tree");
  await tree.locator(".topic-tree-toggle").first().click();
  await page.getByLabel("Themen durchsuchen").fill("unterthema 4");
  await expect(tree.locator(".topic-tree-open")).toHaveCount(2);
  await expect(tree).toContainText(root.title);
  await button("Themensuche leeren").click();
  await expect(tree.locator(".topic-tree-toggle").first()).toHaveAttribute("aria-expanded", "false");
  await tree.locator(".topic-tree-open").first().click();
  await expect(page.locator(".topic-child-links")).toBeHidden();
  await reachable(page.locator(".note-open").first());
  await page.locator(".topic-disclosure summary").click();
  await expect(page.locator(".topic-child-links button")).toHaveCount(6);

  await openView(page, "Verbindungen");
  await expect(tab("Verbindungen als Liste")).toHaveAttribute("aria-selected", "true");
  const row = page.locator(".connection-list article").nth(1);
  await row.locator(".connection-count").click();
  await expect(row.locator("ul")).toContainText(seed.notes[0].title);
  await tab("Verbindungen als Grafik").click();
  await page.locator(".graph-node").first().press("Enter");
  await expect(page.getByRole("dialog", { name: seed.notes[0].title })).toBeVisible();
  await closeDialog();

  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [667, 375], [768, 1024], [1366, 768]]) {
    await page.setViewportSize({ width, height });
    await openView(page, "Tests & Übungen");
    await fits("Tests " + width);
    await reachable(button("Übungsrunde starten"));
    for (const label of ["Verlauf", "Vorbereitung", "Aufgaben", "Üben"]) {
      await tab(label).click();
      await expect(tab(label)).toHaveAttribute("aria-selected", "true");
      await expect(page.locator(".quiz-scroll > [role=tabpanel]:visible")).toHaveCount(1);
      await fits(label + " " + width);
    }
    await openView(page, "Lernpfade");
    const path = page.locator(".path-card").first();
    await path.click();
    await expect(page.locator(".path-card")).toHaveCount(0);
    await fits("Lernschritte " + width);
    await reachable(button("Alle Lernpfade"));
    await button("Alle Lernpfade").click();
    await expect(path).toBeFocused();
    await openView(page, "Verbindungen");
    await fits("Verbindungen " + width);
    if (width === 320 || width === 667) {
      await (await accountItem(page, "Import & Datensicherung")).click();
      const transfer = page.getByRole("dialog");
      await expect(transfer).toBeInViewport({ ratio: .99 });
      await transfer.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await reachable(transfer.locator(".transfer-option button").last());
      await closeDialog();
      for (const args of [
        ["Wissensbibliothek", "Neue Notiz"], ["Themen", "Neues Thema"], ["Skripte", "Neues Skript"],
        ["Lernsammlungen", "Neue Lernsammlung"], ["Lernpfade", "Neuer Lernpfad"],
        ["Lernkarten", "Neue Lernkarte"], ["Tests & Übungen", "Neue Testaufgabe"],
      ]) await editor(...args);
      await expect(tab("Aufgaben")).toHaveAttribute("aria-selected", "true");
      await tab("Üben").click();
    }
  }
  assert.deepEqual(errors, []);
  console.log("PASS (" + engine.name() + "): account form, topic search, linked notes, quiz tabs, paths, seven editors and backup.");
} finally {
  await browser.close();
}
