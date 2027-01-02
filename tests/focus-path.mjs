import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { emptyWorkspace } from "../lib/brain/model.ts";
import { answer, lesson, next, verdict } from "./course-steps.mjs";
import { openView } from "./navigation.mjs";
import { settled } from "./settled.mjs";

// The focus path: one package from reading to the last question, straight on to the next, a finished one
// again, a stage left out, and the next package inside the round of the day. Writes only to localhost.
const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173", api = origin + "/api/brain", shots = process.env.BRAIN_TEST_SHOTS;
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Focus path tests may only mutate localhost.");
const past = new Date(Date.now() - 3 * 86_400_000).toISOString(), words = Array.from({ length: 60 }, (_, index) => `Gedanke${index}`).join(" ");
const play = (id, titel) => ({ id, titel, ziel: "Du probierst es aus.", schritte: [{ art: "wissen", titel: `Regel ${id}`, text: "Eine Regel." }, ...["eins", "zwei", "drei"].map(wort => ({ art: "frage", frage: `${titel} ${wort}?`, richtig: "ja", falsch: [{ text: "nein" }], warum: "Darum." }))] });
const first = play("l1", "Schleifen"), second = play("l2", "Klassen"), set = { id: "u1", titel: "Objekte üben", ziel: "Du entscheidest selbst.", uebung: true, schritte: [
  { art: "mehrfach", frage: "Was stimmt für Klassen?", richtig: ["Bauplan", "hat Methoden"], falsch: [{ text: "ist eine Zahl", warum: "Zahlen sind Objekte." }], warum: "Aus dem Bauplan entstehen Objekte." },
  { art: "sortieren", frage: "Klasse oder Objekt?", gruppen: ["Klasse", "Objekt"], dinge: [["Auto allgemein", 0], ["mein Auto", 1], ["Hund allgemein", 0], ["mein Hund", 1]], warum: "Das einzelne Ding ist das Objekt." },
  { art: "frage", frage: "Was erzeugt ein Objekt?", richtig: "Der Aufruf der Klasse", falsch: [{ text: "Ein Import" }], warum: "Die Klammern rufen die Klasse auf." }] };
const block = data => "\n\n```lektion\n" + JSON.stringify(data) + "\n```";
const note = (id, title, topicId, ...data) => ({ id, title, summary: "", content: `## Warum das zählt\n\n${words}\n\n## Wie es geht\n\n${words}${data.map(block).join("")}`, topicId, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: past, updatedAt: past });
const card = (id, noteId, reviews = 0) => ({ id, noteId, question: `Frage zu ${id}`, answer: `Antwort zu ${id}`, reviews, intervalDays: reviews ? 3 : 0, dueAt: past });
const question = (id, noteId) => ({ id, subject: "Software", concept: `Bereich ${id}`, noteIds: [noteId], difficulty: 1, prompt: `Aufgabe ${id}`, options: [{ id: "yes", text: "Richtig", feedback: "" }, { id: "no", text: "Falsch", feedback: "" }], correctOptionIds: ["yes"], explanation: "Darum.", source: "" });
const topic = (id, title) => ({ id, title, description: "", color: "blue", parentId: null });
const path = (id, title, noteId) => ({ id, title, description: "", steps: [{ id: `${id}-1`, noteId, objective: "" }] });
const workspace = { ...emptyWorkspace, topics: [topic("code", "Software"), topic("wissen", "Forschung")], dailyFocus: ["code", "wissen"],
  notes: [note("a", "Abläufe", "code", first), note("b", "Bausteine", "code", second, set), note("c", "Studien", "wissen")],
  cards: [card("a1", "a"), card("a2", "a"), card("b1", "b"), card("c1", "c", 2), card("c2", "c", 2)], quizQuestions: [question("q1", "a"), question("q2", "a"), question("q3", "c")],
  paths: [path("weg1", "Software 1 · Anfang", "a"), path("weg2", "Software 2 · Ausbau", "b")] };

const browser = await chromium.launch({ channel: "chrome", headless: true }), page = await browser.newPage({ viewport: { width: 1440, height: 900 }, timezoneId: "Europe/Berlin" });
page.setDefaultTimeout(20000); page.setDefaultNavigationTimeout(90000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => { if (message.type() === "error" && /nested|hydrat|descendant|unique "key"|setState/i.test(message.text())) errors.push(message.text()); });
const shot = async name => { if (shots) { await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/${name}.png` }); } };
const stored = async () => { await settled(page); return (await (await page.request.get(api)).json()).workspace; };
const region = name => page.getByRole("region", { name, exact: true }), button = (name, scope = page) => scope.getByRole("button", { name, exact: true });
const here = name => expect(page.getByRole("group", { name: "Stationen", exact: true }).locator('[aria-current="step"]')).toHaveAccessibleName(name);
async function playLesson(data) { for (const step of data.schritte) { await answer(page, step); await next(page); } }
/** Works through exercises in whatever order they come; the one named `wrong` comes back at the end. */
async function practise(wrong = "") {
  for (let left = set.schritte.length, missed = false; left > 0;) {
    const asked = await lesson(page).locator(".sb-prompt").innerText(), step = set.schritte.find(item => item.frage === asked.trim());
    assert.ok(step, `no exercise "${asked}"`);
    const fail = !missed && step.frage === wrong;
    await answer(page, step, { wrong: fail });
    await expect(verdict(page)).toHaveText(fail ? "Noch nicht" : "Richtig"); await shot(`uebung-${step.art}`);
    if (fail) missed = true; else left--;
    await next(page);
  }
}
async function rate(count) { for (let at = 0; at < count; at++) { await button("Antwort aufdecken").click(); await page.getByRole("button", { name: /^Gewusst/ }).click(); } }
async function ask(ids) { for (const id of ids) { await expect(region("Fragen")).toContainText(`Aufgabe ${id}`); await page.locator(".sb-option", { hasText: "Richtig" }).click(); await button("Weiter", region("Fragen")).click(); } }

await page.goto(origin);
const { revision } = await (await page.request.get(api)).json(), saved = await page.request.put(api, { data: { workspace, revision } });
assert.equal(saved.status(), 200, await saved.text());

// Start: the day and the path are the two ways in; the scene before it ends by itself.
await page.goto(origin + "/?start");
const ways = page.getByRole("navigation", { name: "Lernen", exact: true });
await expect(ways.getByRole("link")).toHaveCount(2);
await expect(page.locator(".start-scene")).toHaveCount(0);
await shot("start");
await ways.getByRole("link", { name: /^Fokus Software: Abläufe/ }).click();
assert.match(page.url(), /#fokus=fokus-a$/);

// Reading, the lesson, the new cards and the questions follow one another.
await expect(region("Lesen")).toContainText("Wie es geht");
await here("Lesen, 0 von 2");
await shot("lesen");
await button("Weiter", region("Lesen")).click();
await expect(lesson(page)).toBeVisible(); await shot("lektion");
await playLesson(first);
await rate(2);
await ask(["q1", "q2"]);
const over = region("Fokuspaket geschafft");
await expect(over.getByRole("heading", { name: "Paket geschafft" })).toBeVisible();
await shot("geschafft");
let data = await stored();
assert.equal(data.noteReads.filter(read => read.noteId === "a").length, 2); assert.equal(data.lessonResults[0].id, "l1");
assert.ok(data.cards.filter(item => item.noteId === "a").every(item => item.reviews === 1));
assert.ok(data.focusPath.current.finishedAt); assert.equal(data.dailyPackageDays.at(-1).focus, 1);

// Once more, only to look at: nothing in the plan of the cards moves.
await button("Dieses Paket noch einmal").click();
await button("Weiter", region("Lesen")).click();
await playLesson(first);
await button("Antwort zeigen").click(); await button("Noch einmal").click();
for (let at = 0; at < 2; at++) { await button("Antwort zeigen").click(); await button("Gewusst").click(); }
await expect(over).toBeVisible();
assert.deepEqual((await stored()).cards, data.cards);

// The next package is one tap away; leaving keeps the place.
await over.getByRole("button", { name: /^Weiter: Bausteine/ }).click();
await here("Lesen, 0 von 2");
await button("Runde verlassen").click();

// The whole path: finished packages can be opened again, stages can be left out.
await page.goto(origin + "/?pfad#fokus");
await expect(page.getByRole("heading", { name: "Fokuspfad", level: 1 })).toBeVisible();
await expect(page.locator(".sb-way li")).toHaveCount(3);
await expect(page.locator(".sb-way li.is-done")).toHaveCount(1);
await shot("pfad");
await button("1 · Anfang auslassen").click();
await expect(page.locator(".sb-way li")).toHaveCount(2);
await expect.poll(async () => (await stored()).focusPath.skipped).toEqual(["weg1"]);

// Heute: the switch takes the next package along, the day itself learns in the other Gebiet.
await openView(page, "Heute");
const today = region("Runde für heute"), station = name => today.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) });
await expect(station("Lesen")).toContainText("Studien"); await expect(station("Fokus")).toHaveCount(0);
await today.getByRole("switch", { name: "Fokuspaket mitnehmen" }).click();
await expect(station("Fokus")).toContainText("Bausteine");
await shot("heute-mit-fokus");
await today.getByRole("button", { name: /^(Starten|Weiter) / }).click();
await rate(2);
// Now the package of the path, inside the same round.
await expect(region("Lesen")).toContainText("Gedanke0"); await here(/^Fokus/); await shot("runde-fokus");
await button("Weiter", region("Lesen")).click();
await playLesson(second);
await here(/^Fokus/); await practise("Was stimmt für Klassen?");
await expect(region("Lesen")).toContainText("Warum das zählt"); await here(/^Lesen/);
await button("Weiter", region("Lesen")).click();
await ask(["q3"]);
await expect(region("Denkaufgabe")).toBeVisible();
data = await stored();
assert.ok(data.dailyPackage.readAt); assert.equal(data.dailyPackage.focusId, "fokus-b"); assert.equal(data.dailyPackageDays.at(-1).focus, 2);
assert.equal(data.cards.find(item => item.id === "b1").reviews, 0, "exercises take the place of the cards");
const learned = data.exercises.filter(item => item.key.startsWith("s-"));
assert.equal(learned.filter(item => item.level === 0).length, 1, "what was wrong starts again");

// Practising the Gebiet by tapping: the exercises come first, and the answers are kept.
await page.goto(origin + "/?ueben#gebiet=code&ueben");
await button("Gemischte Übungen starten").click();
await expect(lesson(page).locator(".sb-prompt")).toBeVisible();
assert.match(page.url(), /#lektion=ueben-code$/);
await shot("uebungsrunde");
await button("Übung verlassen").click();
await expect(button("Gemischte Übungen starten")).toBeVisible();

// Another Gebiet can take the place, and on a phone nothing sticks out.
await page.setViewportSize({ width: 360, height: 740 });
for (const hash of ["", "#heute", "#fokus", "#fokus=fokus-a"]) {
  await page.goto(origin + `/?handy${hash.replace(/\W/g, "")}${hash}`);
  await expect(page.locator("h1").first()).toBeVisible();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), hash);
}
await page.goto(origin + "/?wahl#fokus");
await page.getByLabel("Gebiet des Fokuspfads").selectOption("wissen");
await expect.poll(async () => (await stored()).focusPath.topicId).toBe("wissen");
await expect(page.locator(".sb-way li")).toHaveCount(1);

assert.deepEqual(errors, []);
await browser.close();
console.log("Focus path passed.");
