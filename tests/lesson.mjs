import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { formatVocabulary } from "../lib/brain/vocabulary.ts";

// Learns with ears and voice: words and drawings that speak, and the lesson that leads through an entry.
// Voice and recogniser are replaced, so the test needs no sound. All writes go to a local test server.
const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Lesson tests may only mutate localhost.");
const api = origin + "/api/brain";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await context.addInitScript(() => {
  window.said = []; window.answers = []; window.recordings = 0;
  const synthesis = { getVoices: () => [{ name: "Test", lang: "id-ID" }], cancel() {}, addEventListener() {}, removeEventListener() {},
    speak(utterance) { window.said.push(utterance.text); setTimeout(() => utterance.onstart?.({}), 5); setTimeout(() => utterance.onend?.({}), 60); } };
  Object.defineProperty(window, "speechSynthesis", { value: synthesis, configurable: true });
  Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { constructor(text) { this.text = text; } }, configurable: true, writable: true });
  window.SpeechRecognition = class {
    start() {
      window.recordings++;
      const transcript = window.answers.shift();
      setTimeout(() => { if (transcript) this.onresult?.({ resultIndex: 0, results: { length: 1, 0: { isFinal: true, length: 1, 0: { transcript } } } }); else this.onerror?.({ error: "no-speech" }); this.onend?.(); }, 40);
    }
    stop() { this.onend?.(); } abort() {}
  };
});
const page = await context.newPage();
page.setDefaultTimeout(15000);
page.setDefaultNavigationTimeout(90000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => { if (message.type() === "error" && /nested|hydrat|descendant/i.test(message.text())) errors.push(message.text()); });

const snapshot = async () => (await page.request.get(api)).json();
async function write(workspace) {
  const { revision } = await snapshot(), response = await page.request.put(api, { data: { workspace, revision } });
  assert.equal(response.status(), 200, await response.text());
}
const open = async hash => { await page.goto(origin + "/" + hash); await page.reload({ waitUntil: "networkidle" }); };
const said = () => page.evaluate(() => window.said.splice(0));
const button = (name, scope) => scope.getByRole("button", { name, exact: true });

const stamp = new Date(Date.now() - 2 * 86_400_000).toISOString();
const content = `## Bausteine

- **Apa arti kata ini?** – Was bedeutet dieses Wort?
- **Bisa diulangi?** – Können Sie das wiederholen?
- **Saya tidak tahu.** – Ich weiß es nicht.
- **Saya lelah.** – Ich bin müde.

Das klingt wie in **singen**.

\`\`\`mermaid
flowchart TD
  A{"Was ist unklar?"} -->|"ein Wort"| B["Apa arti kata ini?"]
  A -->|"zu schnell"| C["Bisa diulangi?"]
\`\`\`

## Gespräch

Du: *Apa arti kata ini?* – Was bedeutet dieses Wort?

Tutor: *Saya lelah.* – Ich bin müde.

Du: *Saya tidak tahu.* – Ich weiß es nicht.

## Aktiv üben

Ergänze:

1. „Ich weiß es nicht.“ → *Saya ___ tahu.*
2. Bitte um Wiederholung.

**Lösung:** 1. *tidak* 2. *Bisa diulangi?*

**Sprechauftrag:** Begrüße den Tutor. Frage nach einem Wort.`;
const fixture = {
  schemaVersion: 1, completedStepIds: [], quizRuns: [], quizQuestions: [], learningReminders: [], learningCollections: [],
  topics: [{ id: "id-topic", title: "Indonesisch", description: "", color: "blue", parentId: null }, { id: "fach", title: "Fach", description: "", color: "blue", parentId: null }],
  notes: [["eins", "id-topic", "Indonesisch 01 · Nachfragen", content], ["fach-1", "fach", "Fachliches", content]].map(([id, topicId, title, text]) => ({ id, title, summary: "", content: text, topicId, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: stamp, updatedAt: stamp })),
  cards: [{ id: "k1", noteId: "eins", question: "Ich bin müde.", answer: formatVocabulary({ sprache: "id", satz: "Saya lelah.", woerter: [["Saya", "ich"], ["lelah", "müde"]] }), reviews: 0, intervalDays: 0, dueAt: stamp }],
  paths: [{ id: "p1", title: "Indonesisch · Stufe 1", description: "", steps: [{ id: "s-eins", noteId: "eins", objective: "Bitte um Wiederholung. Bedanke dich." }] }],
};

await page.goto(origin, { waitUntil: "domcontentloaded" });
const initial = await snapshot();
try {
  await write(fixture);

  console.log("Checking words and drawings speak in an entry of a language only");
  await open("#note=eins");
  const reader = page.locator(".entry-reader"), tooltip = page.locator(".translation-tooltip");
  const word = reader.locator(".spoken-term", { hasText: "Saya tidak tahu." }).first();
  // Scrolling closes a meaning, so the entry has to rest before the tap.
  await word.click({ trial: true });
  await page.waitForTimeout(400);
  await word.click();
  await expect(tooltip).toContainText("Ich weiß es nicht.");
  assert.deepEqual(await said(), ["Saya tidak tahu."]);
  await page.waitForTimeout(400);
  await expect(tooltip, "the meaning stays when the voice has ended").toContainText("Ich weiß es nicht.");
  await expect(reader.locator(".spoken-term", { hasText: "singen" })).toHaveCount(0);
  const label = button("Bisa diulangi? anhören", reader);
  await label.click();
  assert.deepEqual(await said(), ["Bisa diulangi?"]);
  await expect(page.locator(".lightbox")).toHaveCount(0);
  await expect(button("Was ist unklar? anhören", reader)).toHaveCount(0);
  await button("Diagramm vergrößern", reader).click({ position: { x: 6, y: 6 } });
  await expect(page.locator(".lightbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".lightbox")).toHaveCount(0);

  console.log("Checking the exercises open from the entry and close without closing it");
  await reader.getByRole("button", { name: /^Geführt üben/ }).click();
  const lesson = page.locator(".lesson-window");
  await expect(lesson).toContainText("Hören und nachsprechen");
  await button("Übung schließen", lesson).click();
  await expect(lesson).toHaveCount(0);
  await expect(reader).toBeVisible();
  await open("#note=fach-1");
  await expect(reader).toContainText("Bausteine");
  await expect(reader.locator(".spoken-term, .drawing-voice")).toHaveCount(0);
  await expect(reader.getByRole("button", { name: /^Geführt üben/ })).toHaveCount(0);

  console.log("Checking a round leads through text and exercises");
  await open("#gebiet=id-topic");
  const next = page.getByRole("region", { name: "Nächste Runde", exact: true });
  await expect(next).toContainText("Lektion");
  await next.getByRole("button", { name: /^Starten/ }).click();
  const round = page.getByRole("region", { name: "Lektion", exact: true }), on = button("Weiter", round);
  await expect(round.getByRole("heading", { name: "Bausteine", exact: true })).toBeVisible();
  await on.click();

  // The microphone waits for the user to agree, and then shows what came across.
  await said();
  await button("Nachsprechen", round).click();
  await expect(round.getByRole("group", { name: "Mikrofon verwenden", exact: true })).toContainText("Google");
  assert.equal(await page.evaluate(() => window.recordings), 0, "nothing is recorded before the user agreed");
  const sentence = (await round.locator(".lesson-words").innerText()).trim();
  await page.evaluate(text => { window.answers.push(text.split(" ").slice(0, -1).join(" ")); }, sentence);
  await button("Mikrofon verwenden", round).click();
  await expect(round.locator(".say-words .is-missed")).toHaveCount(1);
  await page.evaluate(text => { window.answers.push(text); }, sentence);
  await button("Noch einmal", round).click();
  await expect(round.locator(".say-result")).toContainText("Gut verstanden");
  await button("Noch einmal", round).click();
  await expect(round).toContainText("Es war nichts zu hören");

  const place = round.locator(".sb-round-count"), kind = round.locator(".sb-origin").first();
  for (let index = 0; index < 12 && !(await kind.innerText()).startsWith("Was hörst"); index++) await on.click();
  await expect(round.locator(".lesson-words")).toHaveCount(0);
  await button("Überspringen", round).waitFor();
  const options = round.locator(".sb-option");
  await options.first().click();
  await expect(round.locator(".sb-option.is-right")).toHaveCount(1);
  await expect(round.locator(".lesson-words")).toBeVisible();
  while (!(await kind.innerText()).startsWith("Satz bauen")) await round.locator(".sb-round-foot button").last().click();
  const meaning = await round.getByRole("heading").innerText(), target = { "Was bedeutet dieses Wort?": "Apa arti kata ini", "Ich weiß es nicht.": "Saya tidak tahu" }[meaning];
  await said();
  for (const part of target.split(" ")) await round.locator(".lesson-pool").getByRole("button", { name: part, exact: true, disabled: false }).click();
  await expect(round.getByRole("status")).toContainText("Richtig.");
  assert.ok((await said()).at(-1).startsWith(target), "the finished sentence is heard");
  await on.click();
  await expect(round.getByRole("heading", { name: "Gespräch", exact: true })).toBeVisible();
  const before = await place.innerText();

  // Leaving keeps the place.
  await page.getByRole("button", { name: "Runde verlassen", exact: true }).click();
  await next.getByRole("button", { name: /^Weiter/ }).click();
  await expect(place).toHaveText(before);
  await on.click();

  console.log("Checking the conversation and the written exercises");
  await expect(round).toContainText("Du sagst");
  await page.evaluate(() => window.answers.push("apa arti kata ini"));
  await button("Sprechen", round).click();
  await expect(round.locator(".say-result")).toContainText("Gut verstanden");
  await said();
  await button("Weiter im Gespräch", round).click();
  await expect(round.locator(".lesson-dialog-lines li")).toHaveCount(2);
  await expect.poll(said).toContain("Saya lelah.");
  await button("Antworten", round).click();
  await button("Satz zeigen", round).click();
  await expect(round.locator(".lesson-dialog-lines li")).toHaveCount(3);
  await on.click();
  await expect(round.getByRole("heading")).toContainText("Ich weiß es nicht.");
  await round.getByRole("textbox").fill("saya tidak tahu");
  await button("Prüfen", round).click();
  await expect(round.locator(".vocab-verdict")).toHaveText("Richtig");
  await on.click();
  await round.getByRole("textbox").fill("terima kasih");
  await button("Prüfen", round).click();
  await expect(round.locator(".vocab-verdict")).toHaveText("Vergleiche");
  await on.click();
  await round.getByRole("checkbox", { name: "Begrüße den Tutor.", exact: true }).click();
  await expect(round.getByRole("checkbox", { name: "Begrüße den Tutor.", exact: true })).toBeChecked();
  await page.evaluate(() => window.answers.push("permisi pak"));
  await button("Sprechen und mitschreiben", round).click();
  await expect(round).toContainText("permisi pak");
  await on.click();
  await expect.poll(async () => !!(await snapshot()).workspace.languageRounds?.[0].readAt, { message: "the lesson counts as read" }).toBe(true);
  await expect(page.locator(".study-session")).toBeVisible();
  // The back of a card can be said as well.
  await page.getByRole("button", { name: /Antwort/ }).first().click();
  await page.evaluate(() => window.answers.push("saya lelah"));
  await button("Nachsprechen", page.locator(".vocab-back")).click();
  await expect(page.locator(".vocab-back .say-result")).toContainText("Gut verstanden");
  if (process.env.BRAIN_TEST_SHOTS) await page.screenshot({ path: process.env.BRAIN_TEST_SHOTS + "/lesson-karte.png" });

  console.log("Checking phones");
  await page.setViewportSize({ width: 320, height: 640 });
  await open("#note=eins");
  await reader.getByRole("button", { name: /^Geführt üben/ }).click();
  for (let index = 0; index < 40 && await lesson.locator(".sb-lesson").count(); index++) {
    const { over, foot } = await lesson.evaluate(view => ({ over: view.scrollWidth - view.clientWidth, foot: view.querySelector(".sb-round-foot").getBoundingClientRect().bottom }));
    assert.ok(over <= 0, "the exercise fits the width");
    assert.ok(foot <= 641 && foot > 600, "the way on stays at the bottom edge");
    await lesson.locator(".sb-round-foot button").last().click();
  }
  await expect(lesson).toContainText("Geschafft");
  await button("Fertig", lesson).click();
  await expect(lesson).toHaveCount(0);

  assert.deepEqual(errors, []);
  console.log("PASS: speaking words and drawings, consent, microphone, listening, building, conversation, exercises, place kept and phone layout.");
} finally {
  await write(initial.workspace).catch(error => console.error("restore failed", error));
  await browser.close();
}
