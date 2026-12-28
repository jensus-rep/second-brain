import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { formatVocabulary } from "../lib/brain/vocabulary.ts";
import { isBrainSave } from "./brain-request.mjs";

// Learns a language along its course and chooses what the packages learn in. All writes go to a local test server.
const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Language tests may only mutate localhost.");
const api = origin + "/api/brain";
const shots = process.env.BRAIN_TEST_SHOTS;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, timezoneId: "Europe/Berlin" });
page.setDefaultTimeout(15000);
page.setDefaultNavigationTimeout(90000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));

const snapshot = async () => (await page.request.get(api)).json();
async function write(workspace) {
  const { revision } = await snapshot();
  const response = await page.request.put(api, { data: { workspace, revision } });
  assert.equal(response.status(), 200, await response.text());
}
async function saved(predicate, label) {
  await expect.poll(async () => predicate((await snapshot()).workspace), { message: label, timeout: 20000 }).toBe(true);
}
const shot = async name => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${name}.png` }); } };
const fits = async label => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${label} fits the width`);
const open = async hash => { await page.goto(origin + "/" + hash, { waitUntil: "networkidle" }); await page.reload({ waitUntil: "networkidle" }); };

const stamp = new Date(Date.now() - 2 * 86_400_000).toISOString();
const text = Array.from({ length: 90 }, (_, index) => `Gedanke${index}`).join(" ");
const topic = (id, title, parentId = null) => ({ id, title, description: "", color: "blue", parentId });
const note = (id, topicId, title, sections, tags = []) => ({ id, title, summary: "", content: sections.map(name => `## ${name}\n\n${text}`).join("\n\n"), topicId, tags, relatedIds: [], favorite: false, archived: false, createdAt: stamp, updatedAt: stamp });
const sentence = (id, noteId, sprache, extra = {}) => ({ id, noteId, question: `Bedeutung ${id}`, answer: formatVocabulary({ sprache, satz: `Satz ${id}` }), reviews: 0, intervalDays: 0, dueAt: stamp, ...extra });
const card = (id, noteId) => ({ id, noteId, question: `Frage ${id}`, answer: `Antwort ${id}`, reviews: 2, intervalDays: 3, dueAt: stamp });
const step = (id, noteId, objective = "") => ({ id, noteId, objective });
const fixture = {
  schemaVersion: 1, completedStepIds: [], quizRuns: [], learningReminders: [], learningCollections: [],
  topics: [topic("sprachen", "Sprachen"), topic("id-topic", "Indonesisch", "sprachen"), topic("fr-topic", "Französisch", "sprachen"), topic("feld-a", "Feld A"), topic("feld-b", "Feld B")],
  notes: [
    note("start", "id-topic", "Indonesisch: vom ersten Satz zum Gespräch", ["Dein Weg"], ["einstieg"]),
    note("eins", "id-topic", "Indonesisch 01 · Nachfragen", ["Hören", "Sprechen"]),
    note("zwei", "id-topic", "Indonesisch 02 · Vorstellen", ["Namen"]),
    note("fr-eins", "fr-topic", "Französisch 01 · Nachfragen", ["Écouter"]),
    note("n-a", "feld-a", "Einstieg A", ["Überblick"]), note("n-b", "feld-b", "Einstieg B", ["Überblick"]),
  ],
  cards: [...["e1", "e2", "e3", "e4"].map(id => sentence(id, "eins", "id")), sentence("z1", "zwei", "id"), sentence("f1", "fr-eins", "fr", { reviews: 1, intervalDays: 1 }), card("a1", "n-a"), card("b1", "n-b")],
  quizQuestions: [{ id: "q1", subject: "Indonesisch", concept: "Nachfragen", noteIds: ["eins"], difficulty: 1, prompt: "Was passt?", options: [["yes", "Richtig"], ["no", "Falsch"]].map(([id, label]) => ({ id, text: label, feedback: "" })), correctOptionIds: ["yes"], explanation: "Darum.", source: "" }],
  paths: [{ id: "p1", title: "Indonesisch · Stufe 1 · Kontakt", description: "", steps: [step("s-start", "start"), step("s-eins", "eins", "Bitte jemanden um Wiederholung.")] },
    { id: "p2", title: "Indonesisch · Stufe 2 · Alltag", description: "", steps: [step("s-zwei", "zwei"), step("s-ende", "eins", "Erzähle drei Minuten.")] }],
};

const region = name => page.getByRole("region", { name, exact: true });
const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
const course = region("Nächste Runde"), done = region("Runde geschafft"), task = region("Aufgabe"), reading = region("Lesen"), questions = region("Fragen");
const stations = page.getByRole("group", { name: "Stationen", exact: true });
const titles = scope => scope.getByRole("listitem").locator("strong").allTextContents();
const tick = name => page.getByRole("checkbox", { name: `${name}: geschafft`, exact: true });
const lesson = region("Lektion");
async function practisePair(first, second) {
  for (const word of [first, second]) {
    await expect(lesson.locator(".lesson-words")).toHaveText("Satz " + word);
    await button("Weiter", lesson).click();
  }
  await expect(lesson.locator(".sb-option")).toHaveCount(2);
  if (await lesson.getByRole("heading").count()) {
    const meaning = await lesson.getByRole("heading").innerText();
    await button(meaning.replace("Bedeutung", "Satz"), lesson).click();
  } else {
    await lesson.locator(".sb-option").first().click();
    await expect(lesson.locator(".sb-option.is-right")).toHaveCount(1);
  }
  await button("Weiter", lesson).click();
  for (const word of ["Satz", first]) await button(word, lesson).click();
  await button("Weiter", lesson).click();
}
async function rateSentences(count) {
  for (let index = 1; index <= count; index++) {
    if (count > 1) await expect(page.locator(".sb-round-count")).toHaveText(`${index}/${count}`);
    await button("Antwort aufdecken").click();
    await page.getByRole("button", { name: /^Gewusst/ }).click();
  }
}

const initial = await (async () => {
  for (let attempt = 0; attempt < 40; attempt++) {
    try { await page.goto(origin, { waitUntil: "domcontentloaded" }); return await snapshot(); }
    catch (error) { if (attempt === 39) throw error; await new Promise(resume => setTimeout(resume, 1500)); }
  }
})();

try {
  await write(fixture);
  await page.goto(origin, { waitUntil: "networkidle" });
  await open("#heute");

  console.log("Checking the packages leave languages to their course");
  const today = region("Runde für heute"), languages = region("Kurse"), areas = region("Gebiete");
  await expect(today.getByRole("listitem").filter({ hasText: "Karten" })).toContainText("2 fällig");
  await expect(languages.getByRole("listitem")).toHaveCount(2);
  assert.deepEqual(await areas.getByRole("link").locator("strong").allTextContents(), ["Feld A", "Feld B"], "languages are no Gebiet of the packages");

  console.log("Checking the switches choose what the packages learn in");
  await button("Thema für heute: Gemischt").click();
  const sheet = page.getByRole("dialog", { name: "Thema für heute", exact: true }), inFocus = name => sheet.getByRole("switch", { name: `${name} im Fokus`, exact: true });
  await expect(sheet.getByRole("switch")).toHaveCount(2);
  await inFocus("Feld B").click();
  await expect(inFocus("Feld B")).toBeChecked();
  await saved(data => data.dailyFocus?.join() === "feld-b", "the focus is stored");
  await inFocus("Feld A").click();
  await saved(data => data.dailyFocus?.join() === "feld-b,feld-a", "several Gebiete take turns");
  await inFocus("Feld A").click();
  await button("Schließen", sheet).click();
  await expect(button("Thema für heute: Feld B")).toBeVisible();
  await expect(today.getByRole("listitem").filter({ hasText: "Lesen" })).toContainText("Einstieg B");
  assert.deepEqual(await areas.getByRole("link").allInnerTexts().then(list => list.map(item => item.replace(/\s+/g, " ").trim())), ["Feld B 1 fällig", "Feld A 1 Karte"], "only the focus reminds of due cards");
  await shot("focus");

  console.log("Checking a language is learned step by step");
  await languages.getByRole("button", { name: /^Indonesisch: Starten/ }).click();
  assert.equal(new URL(page.url()).hash, "#runde=id-topic");
  await expect(page.getByRole("navigation", { name: "Hauptbereiche", exact: true })).toBeHidden();
  await expect(reading.getByRole("heading", { name: "Dein Weg", exact: true })).toBeVisible();
  await button("Weiter", reading).click();
  await expect(done.getByRole("img", { name: "1 von 2 geschafft", exact: true })).toBeVisible();
  await expect(done).not.toContainText("Sätzen gelernt");
  await saved(data => data.completedStepIds.includes("s-start") && !!data.languageRounds?.[0].completedAt, "a step without a task is ticked by itself");

  console.log("Checking the next round follows at once while ratings are still being saved");
  await done.getByRole("button", { name: /^Weiter lernen/ }).click();
  await expect(lesson).not.toContainText("Gedanke0");
  await practisePair("e1", "e2");
  const slow = async route => { if (isBrainSave(route.request())) await new Promise(resume => setTimeout(resume, 1500)); await route.fallback(); };
  await page.route("**/api/brain", slow);
  await rateSentences(2);
  await expect(done).toContainText("2 von 4 Sätzen in diesem Abschnitt geübt", { timeout: 700 });
  await expect(done.locator("dl")).toContainText("2/2", { timeout: 300 });
  await done.getByRole("button", { name: /^Weiter lernen/ }).click();
  await expect(lesson.locator(".lesson-words")).toHaveText("Satz e3", { timeout: 700 });
  await expect(stations.getByRole("button")).toHaveCount(2);
  await saved(data => data.languageRounds?.[0].cardIds.join() === "e3,e4", "the new round holds the sentences that follow");
  await page.unroute("**/api/brain", slow);
  await shot("language-reading");

  // The round survives a reload, and the way out leads back to where it was started.
  await page.reload({ waitUntil: "networkidle" });
  await practisePair("e3", "e4");
  await button("Runde verlassen").click();
  await expect(languages.getByRole("button", { name: /^Indonesisch: Weiter/ })).toBeVisible();
  await languages.getByRole("link", { name: /^Indonesisch/ }).click();
  assert.equal(new URL(page.url()).hash, "#gebiet=id-topic");
  await expect(course.getByRole("heading")).toContainText("01 · Nachfragen");
  assert.deepEqual(await titles(course), ["Ausprobieren", "Sätze"]);
  await shot("course");
  await course.getByRole("button", { name: /^Weiter/ }).click();
  await rateSentences(2);
  await done.getByRole("button", { name: /^Weiter lernen/ }).click();
  await button("Richtig", questions).click();
  await expect(questions).toContainText("Darum.");
  await button("Weiter", questions).click();
  await expect(task.getByRole("heading", { name: "Aufgabe", exact: true })).toBeVisible();
  await task.getByRole("checkbox", { name: "Bitte jemanden um Wiederholung.", exact: true }).click();
  await button("Später", task).click();
  await expect(done.locator("dl")).toContainText("1/1");
  await saved(data => !data.completedStepIds.includes("s-eins") && !!data.languageRounds?.[0].completedAt, "a task put off is not ticked");
  await button("Fertig", done).click();

  console.log("Checking the way with its stages");
  const page1 = region("Indonesisch");
  await expect(page1.getByRole("link", { name: "Kurs", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(region("Fortschritt")).toContainText("4 von 5 Sätzen gelernt");
  await page.getByText("Lernweg und Nachschlagewerk", { exact: true }).click();
  await expect(region("Stufe 1 · Kontakt")).toContainText("Bitte jemanden um Wiederholung.");
  await expect(course.getByRole("heading")).toContainText("02 · Vorstellen");
  await expect(tick("01 · Nachfragen")).not.toBeChecked();
  await tick("01 · Nachfragen").click();
  await expect(tick("01 · Nachfragen")).toBeChecked();
  await saved(data => data.completedStepIds.join() === "s-start,s-eins", "a step can be ticked by hand");
  await page1.getByRole("button", { name: /^02 · Vorstellen/ }).click();
  await expect(page.getByRole("dialog", { name: /Indonesisch 02/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // The task that closes a stage follows right after the step before it.
  await course.getByRole("button", { name: /^Starten/ }).click();
  await button("Weiter", reading).click();
  await rateSentences(1);
  await expect(done.getByRole("img", { name: "1 von 2 geschafft", exact: true })).toBeVisible();
  await button("Fertig", done).click();
  await expect(course.getByRole("heading")).toContainText("Stufe abschließen");
  await course.getByRole("button", { name: /^Starten/ }).click();
  await expect(task).toContainText("Stufe 2 · Alltag");
  await saved(data => data.languageRounds?.find(round => round.language === "id").stepId === "s-ende", "the closing round is stored");
  const closing = (await snapshot()).workspace;
  await button("Geschafft", task).click();
  await expect(done.getByRole("img", { name: "2 von 2 geschafft", exact: true })).toBeVisible();
  await expect(done.getByRole("button", { name: /^Weiter lernen/ })).toHaveCount(0);
  await button("Fertig", done).click();
  await expect(course.getByRole("heading")).toHaveText("Nichts offen");

  // A round that only waits for its task also ends with the tick on the way.
  await write(closing);
  await open("#gebiet=id-topic");
  await page.getByText("Lernweg und Nachschlagewerk", { exact: true }).click();
  await expect(course.getByRole("button", { name: /^Weiter/ })).toBeVisible();
  await tick("Erzähle drei Minuten.").click();
  await expect(course.getByRole("heading")).toHaveText("Nichts offen");
  await saved(data => !!data.languageRounds?.find(round => round.language === "id").completedAt, "the tick closes the round");

  console.log("Checking the page around the languages and the addresses");
  await open("#gebiet=sprachen");
  await expect(region("Sprachen").getByRole("listitem").getByRole("link")).toHaveCount(2);
  await expect(page.getByRole("navigation", { name: "Bereich des Gebiets", exact: true })).toHaveCount(0);
  await region("Sprachen").getByRole("link", { name: /^Französisch/ }).click();
  assert.equal(new URL(page.url()).hash, "#gebiet=fr-topic");
  await expect(course.getByRole("heading")).toContainText("01 · Nachfragen");
  await open("#runde=fr-topic");
  await expect(region("Französisch")).toBeVisible();
  await expect(course.getByRole("button", { name: /^Starten/ })).toBeVisible();

  console.log("Checking phones");
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    for (const hash of ["#heute", "#gebiet=sprachen", "#gebiet=id-topic"]) { await open(hash); await fits(`${hash} at ${width}px`); }
    await shot(`course-${width}`);
  }
  await open("#gebiet=fr-topic");
  await course.getByRole("button", { name: /^Starten/ }).click();
  await expect(reading).toBeVisible();
  await fits("The language round");
  const foot = await button("Weiter", reading).boundingBox();
  assert.ok(foot.y + foot.height <= 700 && foot.y > 560, "the way on stays at the bottom edge");

  console.log("Checking the first French conversation on a small phone");
  const french = structuredClone(fixture);
  french.notes.find(note => note.id === "fr-eins").content = "## Zwölf hilfreiche Bausteine\n\n" + text;
  french.cards = french.cards.filter(card => card.id !== "f1");
  for (const [id, question, satz] of [["f1", "Guten Tag!", "Bonjour !"], ["f2", "Hallo!", "Salut !"], ["f3", "Ich heiße Lou.", "Je m’appelle Lou."], ["f4", "Guten Abend!", "Bonsoir !"]]) {
    french.cards.push(sentence(id, "fr-eins", "fr", { question, answer: formatVocabulary({ sprache: "fr", satz }) }));
  }
  await write(french);
  await open("#gebiet=fr-topic");
  await expect(course).toContainText("Jemanden kennenlernen");
  await course.getByRole("button", { name: /^Starten/ }).click();
  await expect(lesson.locator(".lesson-words")).toHaveText("Bonjour !");
  await expect(lesson).not.toContainText("Zwölf");
  await button("Weiter", lesson).click();
  await expect(lesson.locator(".lesson-words")).toHaveText("Je m’appelle Lou.");
  await button("Weiter", lesson).click();
  await button("Bonjour !", lesson).click();
  await expect(lesson).toContainText("Versuch es noch einmal");
  await expect(button("Weiter", lesson)).toBeDisabled();
  await button("Je m’appelle Lou.", lesson).click();
  await expect(lesson).toContainText("deinen eigenen Namen");
  await fits("French choice at 320px");
  await shot("french-choice");
  await button("Weiter", lesson).click();
  for (const word of ["Je", "m’appelle", "Lou"]) await button(word, lesson).click();
  await expect(lesson).toContainText("Richtig.");
  await button("Weiter", lesson).click();
  await rateSentences(2);
  await expect(done).toContainText("Zum Auffrischen");
  await saved(data => !!data.languageRounds?.[0].completedAt && !data.noteReads?.some(item => item.noteId === "fr-eins"), "the reference stays unread");
  await saved(data => data.languagePractice?.some(a => a.cardId === "f3" && a.mode === "respond" && a.outcome === "missed"), "the first attempt stays wrong after correction");
  const coach = page.getByRole("dialog", { name: "Extraübung" });
  let calls = 0;
  await page.route("**/api/language-coach?*", route => {
    calls++;
    assert.equal(route.request().postData(), null);
    return route.fulfill({ json: { cardId: "f3", situation: "Stelle dich als Lou vor.", tipp: "Beginne mit dem Wort für ich." } });
  });
  assert.equal(calls, 0);
  await button("Extraübung mit Claude", done).click();
  await expect(coach).toContainText("Stelle dich als Lou vor.");
  await coach.getByRole("textbox").fill("Je m’appelle Lou");
  await button("Prüfen", coach).click();
  await expect(coach).toContainText("Richtig");
  await button("Weiter", coach).click();
  await expect(coach).toBeHidden();
  assert.equal(calls, 1);
  await done.getByRole("button", { name: /^Weiter lernen/ }).click();
  await expect(lesson.getByRole("heading")).toHaveText("Ich heiße Lou.");
  await button("Je m’appelle Lou.", lesson).click();
  await button("Weiter", lesson).click();
  await expect(lesson.locator(".lesson-words")).toHaveText("Salut !");
  await saved(data => data.languageRounds?.[0].drill?.cardId === "f3", "the targeted review is frozen at round start");
  assert.deepEqual(errors, []);
  console.log("PASS: focus of the packages, languages with their own course, rounds, stages, tasks, quick saves and phone layout.");
} finally {
  await write(initial.workspace).catch(error => console.error("restore failed", error));
  await browser.close();
}
