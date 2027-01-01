import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { emptyWorkspace } from "../lib/brain/model.ts";
import { answer, lesson, next, verdict } from "./course-steps.mjs";
import { openView } from "./navigation.mjs";

// The way through a course: from „Heute“ into the first lesson, every kind of screen, a mistake that
// returns, the stars and the course page. Then the thinking training of one's own choice. Writes only to localhost.
const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173", api = origin + "/api/brain", shots = process.env.BRAIN_TEST_SHOTS;
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Course tests may only mutate localhost.");
const code = "for preis in [4, 12]:\n    if preis > 5:\n        print(preis)";
const main = { id: "l1", titel: "Zeile für Zeile", ziel: "Du liest ein kleines Programm.", schritte: [
  { art: "wissen", titel: "Von oben nach unten", text: "Eine **Zeile** nach der anderen.", code: "print(1)", ausgabe: "1", bild: { form: "gleichung", zeilen: [["preis", "=", "* 4"]] } },
  { art: "ablauf", titel: "Zwei Zeilen", code: "a = 1\nprint(a)", bilder: [{ zeile: 1, text: "a bekommt 1.", werte: [["a", "1"]], ausgabe: "" }, { zeile: 2, text: "a wird ausgegeben.", werte: [["a", "1"]], ausgabe: "1" }] },
  { art: "frage", frage: "Was gibt `print(2)` aus?", richtig: "`2`", falsch: [{ text: "1", warum: "Das wäre `print(1)`." }, { text: "nichts" }], warum: "`print` zeigt den **Wert**." },
  { art: "eingabe", frage: "Was ist 2 + 2?", richtig: ["4"], warum: "Zwei und zwei." },
  { art: "ordnen", frage: "Baue die Schleife.", zeilen: code.split("\n"), dazu: ["    pass"], warum: "Innen steht eingerückt." },
  { art: "luecke", frage: "Fülle die Lücken.", code: "___ preis > 5:\n    ___(preis)", richtig: ["if", "print"], dazu: ["for"], warum: "Erst prüfen." },
  { art: "fehler", frage: "Python bricht ab.", code: "for a in [1]:\nprint(a)", zeile: 2, richtig: "    print(a)", falsch: ["print(b)"], warum: "Die Einrückung fehlt." },
  { art: "paare", frage: "Was gehört zusammen?", paare: [["`if`", "prüfen"], ["`for`", "wiederholen"], ["`print`", "zeigen"]], warum: "Drei Wörter." },
] };
const second = { id: "l2", titel: "Funktionen", ziel: "Du baust eine Funktion.", schritte: [{ art: "wissen", titel: "def", text: "Baut eine Funktion." }, ...["eins", "zwei", "drei"].map(wort => ({ art: "frage", frage: `Frage ${wort}`, richtig: "ja", falsch: [{ text: "nein" }], warum: "Darum." }))] };
const at = new Date(Date.now() - 86_400_000).toISOString(), block = data => "```lektion\n" + JSON.stringify(data) + "\n```";
const workspace = { ...emptyWorkspace, topics: [{ id: "swe", title: "Software", description: "", color: "blue", parentId: null }],
  notes: [{ id: "grund", title: "Grundlagen des Programmierens", summary: "Zeilen und Schleifen.", content: `## Verstehen\n\nEin Programm läuft von oben nach unten.\n\n${block(main)}\n\n## Mehr\n\n${block(second)}`, topicId: "swe", tags: [], relatedIds: [], favorite: false, archived: false, createdAt: at, updatedAt: at }],
  paths: [{ id: "weg", title: "Software 1 · Grundlagen", description: "", steps: [{ id: "weg-1", noteId: "grund", objective: "" }] }] };

const browser = await chromium.launch({ channel: "chrome", headless: true }), page = await browser.newPage({ viewport: { width: 1280, height: 900 }, timezoneId: "Europe/Berlin" });
page.setDefaultTimeout(15000); page.setDefaultNavigationTimeout(90000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => { if (message.type() === "error" && /nested|hydrat|descendant|unique "key"/i.test(message.text())) errors.push(message.text()); });
const shot = async name => { if (shots) { await page.waitForTimeout(400); await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); } };
const stored = async () => (await (await page.request.get(api)).json()).workspace;
const button = (name, scope = page) => scope.getByRole("button", { name, exact: true });

await page.goto(origin);
const { revision } = await (await page.request.get(api)).json(), saved = await page.request.put(api, { data: { workspace, revision } });
assert.equal(saved.status(), 200, await saved.text());
await page.goto(origin + "/?kurs#gebiet=swe");

// The course says where to begin.
await expect(page.getByText("Hier anfangen").first()).toBeVisible();
await expect(page.locator(".sb-way li")).toHaveCount(3);
await shot("kurs-anfang");
await openView(page, "Heute");
await expect(page.getByText("Erste Lektion: Zeile für Zeile")).toBeVisible();
await page.locator("li, article, div").filter({ hasText: /^Software/ }).getByRole("button", { name: /^Software|^Starten/ }).first().click();
await expect(lesson(page)).toBeVisible();
assert.match(page.url(), /#lektion=l1$/);

// Every screen once; the question is answered wrongly and returns at the end.
for (const step of main.schritte) {
  const wrong = step.art === "frage";
  await answer(page, step, { wrong });
  if (wrong) { await expect(verdict(page)).toHaveText("Noch nicht"); await expect(lesson(page).locator(".sb-option small code")).toHaveText("print(1)"); }
  else if (step.art !== "wissen" && step.art !== "ablauf") await expect(verdict(page)).toHaveText("Richtig");
  await shot(`schritt-${step.art}`);
  await next(page);
}
await expect(lesson(page).getByText("Noch einmal", { exact: true })).toBeVisible();
await answer(page, main.schritte[2]); await next(page);
const finish = page.getByRole("region", { name: "Lektion geschafft" });
await expect(finish.getByRole("img", { name: "2 von 3 Sternen" })).toBeVisible();
await expect(finish).toContainText("5/6"); await expect(finish).toContainText("1/3");
await shot("fertig");
await expect.poll(async () => (await stored()).lessonResults?.map(({ id, stars }) => [id, stars])).toEqual([["l1", 2]]);

// Straight on to the next one, leaving in the middle keeps the place.
await finish.getByRole("button", { name: "Weiter: Funktionen" }).click();
await next(page); await answer(page, second.schritte[1]); await next(page);
await button("Lektion verlassen").click();
await openView(page, "Heute");
await page.getByRole("region", { name: "Kurse", exact: true }).getByRole("button", { name: /Weiter/ }).click();
await expect(lesson(page).getByRole("heading", { name: "Frage zwei" })).toBeVisible();
for (const step of second.schritte.slice(2)) { await answer(page, step); await next(page); }
await expect(page.getByRole("heading", { name: "Ohne Fehler" })).toBeVisible();
await expect.poll(async () => (await stored()).completedStepIds).toEqual(["weg-1"]);

// The test at the end of the stage mixes both lessons.
await page.getByRole("button", { name: "Weiter: Abschluss" }).click();
const steps = [...main.schritte, ...second.schritte], title = text => text.replace(/`/g, "");
for (let index = 0; index < 8; index++) {
  const heading = await lesson(page).getByRole("heading").innerText(), step = steps.find(item => item.frage && title(item.frage) === heading);
  assert.ok(step, `an exercise of the stage: ${heading}`);
  await answer(page, step); await expect(verdict(page)).toHaveText("Richtig"); await next(page);
}
await expect(page.getByRole("heading", { name: "Stufe geschafft" })).toBeVisible();
await shot("stufe-geschafft");

// The entry shows its lessons where they belong, with their stars.
await page.goto(origin + "/?eintrag#note=grund");
const card = page.getByRole("region", { name: "Lektion Zeile für Zeile" });
await expect(card.getByRole("img", { name: "2 von 3 Sternen" })).toBeVisible();
await shot("eintrag");
await card.getByRole("button", { name: /^Wiederholen/ }).click();
await expect(lesson(page)).toBeVisible();

// The thinking training is a way of its own: each kind starts its round at once, another kind replaces it.
await page.goto(origin + "/?denken#heute");
for (const [kind, focus] of [["Logik", "logik"], ["Muster", "muster"]]) {
  await page.getByRole("button", { name: new RegExp(`^${kind}: Runde starten`) }).click();
  await expect(page.getByRole("region", { name: "Denkaufgabe" })).toBeVisible();
  await expect.poll(async () => (await stored()).thinking?.round?.focus).toBe(focus);
  await page.goto(origin + `/?${focus}#heute`);
  await expect(page.getByRole("button", { name: new RegExp(`^${kind}: Weiter, 0 von`) })).toBeVisible();
}
await shot("heute-denken");

// On a phone nothing sticks out, on any screen.
await page.setViewportSize({ width: 360, height: 740 });
await page.goto(origin + "/?handy#lektion=l1");
for (const step of main.schritte) { await answer(page, step); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), step.art); await next(page); }
await page.goto(origin + "/?handy2#gebiet=swe"); await expect(page.locator(".sb-way li")).toHaveCount(3);
assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await shot("kurs-handy");

assert.deepEqual(errors, []);
await browser.close();
console.log("Course and thinking paths passed.");
