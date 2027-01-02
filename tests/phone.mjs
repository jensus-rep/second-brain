import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { emptyWorkspace } from "../lib/brain/model.ts";
import { answer, lesson, next, verdict } from "./course-steps.mjs";
import { settled } from "./settled.mjs";

// On a phone: a text is turned page by page without losing a word, „Heute“ shows one part at a time, ways
// open only their current stage, and steps in words are ordered within one list. Writes only to localhost.
const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173", api = origin + "/api/brain", shots = process.env.BRAIN_TEST_SHOTS;
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Phone tests may only mutate localhost.");
const past = new Date(Date.now() - 3 * 86_400_000).toISOString(), text = (name, count) => Array.from({ length: count }, (_, index) => `${name}${index}`).join(" ");
const long = ["Anfang", "Mitte", "Ende"].map(title => `## ${title}\n\n${[1, 2, 3, 4].map(part => text(`${title}${part}x`, 45)).join("\n\n")}`).join("\n\n")
  + `\n\n## Liste\n\n${Array.from({ length: 24 }, (_, index) => `${index + 1}. Punkt Nummer ${index + 1} mit einigen Worten dazu`).join("\n")}\n\n| Name | Zweck |\n| --- | --- |\n${Array.from({ length: 9 }, (_, index) => `| Zeile${index} | Wofür ${index} da ist |`).join("\n")}`;
const order = { art: "ordnen", text: true, frage: "Ordne den Weg.", zeilen: ["Frage stellen", "Daten sammeln", "Daten auswerten", "Antwort geben"], warum: "Erst die Frage." };
const ask = frage => ({ art: "frage", frage, richtig: "Ja", falsch: [{ text: "Nein" }], warum: "Darum." });
const block = data => "\n\n```lektion\n" + JSON.stringify(data) + "\n```";
const set = { id: "u1", titel: "Den Weg gehen", ziel: "Du ordnest.", uebung: true, schritte: [order, ask("Kommt die Frage zuerst?"), ask("Braucht es Daten?")] };
const play = { id: "l1", titel: "Erste Lektion", ziel: "Du probierst.", schritte: [{ art: "wissen", titel: "Regel", text: "Kurz." }, ask("Eins?"), ask("Zwei?"), ask("Drei?")] };
const note = (id, title, topicId, content) => ({ id, title, summary: "", content, topicId, tags: [], relatedIds: [], favorite: false, archived: false, createdAt: past, updatedAt: past });
const topic = (id, title) => ({ id, title, description: "", color: "blue", parentId: null });
const path = (id, title, noteId) => ({ id, title, description: "", steps: [{ id: `${id}-1`, noteId, objective: "" }] });
const workspace = { ...emptyWorkspace, topics: [topic("code", "Software"), topic("wissen", "Forschung")], dailyFocus: ["wissen", "code"],
  notes: [note("lang", "Ein langer Text", "wissen", long), note("weg", "Forschungsweg", "wissen", `## Kurz\n\n${text("kurz", 40)}${block(set)}`), note("kurs", "Programmieren", "code", `## Kurz\n\n${text("wort", 40)}${block(play)}`)],
  paths: [path("p1", "Forschung 1 · Lesen", "lang"), path("p2", "Forschung 2 · Gehen", "weg")] };

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: "Europe/Berlin" }), page = await context.newPage();
page.setDefaultTimeout(20000); page.setDefaultNavigationTimeout(90000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => { if (message.type() === "error" && /nested|hydrat|descendant|unique "key"|setState/i.test(message.text())) errors.push(message.text()); });
const shot = async name => { if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/${name}.png` }); } };
const button = (name, scope = page) => scope.getByRole("button", { name, exact: true }), bar = page.getByRole("navigation", { name: "Eintragsaktionen", exact: true }), line = bar.locator(".page-line");
const place = async () => (await line.getAttribute("aria-label")).match(/\d+/g).map(Number);
const words = () => page.evaluate(() => [...document.querySelectorAll(".entry-article :is(p, li, td)")].filter(element => element.checkVisibility()).flatMap(element => element.textContent.match(/\b(Anfang|Mitte|Ende)\dx\d+|Punkt Nummer \d+|Zeile\d+/g) ?? []));

await page.goto(origin);
const { revision } = await (await page.request.get(api)).json();
assert.equal((await page.request.put(api, { data: { revision, workspace } })).status(), 200);

console.log("Turning pages keeps every word and never needs scrolling");
await page.goto(origin + "/?lesen#note=lang");
await expect(line).toBeVisible();
await page.waitForTimeout(600);
const [, count] = await place(), seen = [];
assert.ok(count >= 5, `${count} pages`);
for (let at = 1; at <= count; at++) {
  await expect(line).toHaveAttribute("aria-label", `Seite ${at} von ${count}`);
  const { over, top, name } = await page.evaluate(() => { const box = document.querySelector(".entry-scroll"); return { over: box.scrollHeight - box.clientHeight, top: box.scrollTop, name: document.querySelector(".entry-article")?.innerText.slice(0, 30) }; });
  assert.ok(over <= 2 && top === 0, `page ${at} („${name}“) is ${over} px too long`);
  seen.push(...await words());
  if (at === 1 || at === count) await shot(`seite-${at === 1 ? "erste" : "letzte"}`);
  if (at < count) await button("Weiter", bar).click();
}
assert.equal(new Set(seen).size, seen.length, "nothing is shown twice");
assert.equal(seen.length, 3 * 4 * 45 + 24 + 9, "nothing is lost");
await expect(button("Nächster Eintrag", bar)).toBeVisible();

console.log("Back, swipe and the table of contents");
await button("Seite zurück", bar).click();
await expect(line).toHaveAttribute("aria-label", `Seite ${count - 1} von ${count}`);
const swipe = by => page.locator(".entry-scroll").evaluate((element, distance) => {
  const target = element.querySelector(".entry-article"), from = 195 - distance / 2;
  const fire = (type, x) => { const touch = new Touch({ identifier: 1, target, clientX: x, clientY: 400 }); target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === "touchend" ? [] : [touch], changedTouches: [touch] })); };
  fire("touchstart", from); fire("touchmove", from + distance / 2); fire("touchmove", from + distance); fire("touchend", from + distance);
}, by);
await swipe(-200);
await expect(line).toHaveAttribute("aria-label", `Seite ${count} von ${count}`);
await swipe(200);
await expect(line).toHaveAttribute("aria-label", `Seite ${count - 1} von ${count}`);
await button("Inhaltsübersicht öffnen", bar).click();
await page.getByRole("dialog", { name: "Inhaltsübersicht" }).getByRole("button", { name: "Mitte", exact: true }).click();
await expect(page.locator(".entry-article").getByRole("heading", { name: "Mitte", exact: true })).toBeVisible();
await expect(page.locator(".entry-article").getByRole("heading", { name: "Anfang", exact: true })).toBeHidden();

console.log("An entry left in the middle goes on there");
const left = await line.getAttribute("aria-label");
await page.evaluate(() => { location.hash = "#note=weg"; });
await expect(page.getByRole("dialog", { name: "Forschungsweg", exact: true })).toBeVisible();
await page.goBack();
await expect(page.getByRole("dialog", { name: "Ein langer Text", exact: true })).toBeVisible();
await expect(line).toHaveAttribute("aria-label", left);

console.log("Turning the phone keeps the place, reading in one piece is remembered");
await page.setViewportSize({ width: 360, height: 640 });
await expect(page.locator(".entry-article").getByRole("heading", { name: "Mitte", exact: true })).toBeVisible();
await page.setViewportSize({ width: 1280, height: 800 });
await expect(page.locator("[data-off]")).toHaveCount(0);
await page.setViewportSize({ width: 390, height: 844 });
await button("Weitere Notizaktionen", bar).click();
await page.getByRole("menuitem", { name: "Am Stück lesen" }).click();
await expect(line).toHaveCount(0);
assert.equal((await words()).length, seen.length);
await page.reload();
await expect(bar).toBeVisible();
await expect(line).toHaveCount(0);
await button("Weitere Notizaktionen", bar).click();
await page.getByRole("menuitem", { name: "Seitenweise lesen" }).click();
await expect(line).toBeVisible();

console.log("Today shows one part at a time");
await page.goto(origin + "/?heute#heute");
const tabs = page.getByRole("group", { name: "Ansicht", exact: true }), courses = page.getByRole("heading", { name: "Kurse", exact: true });
await expect(button("Heute", tabs)).toHaveAttribute("aria-pressed", "true");
await expect(courses).toHaveCount(0);
await shot("heute");
await button("Kurse", tabs).click();
await expect(courses).toBeVisible();
await expect(page.locator(".sb-courses li")).toHaveCount(1);
await expect(page.locator(".sb-courses")).toContainText("Software");
await button("Training", tabs).click();
await expect(page.getByRole("heading", { name: "Zwischendurch" })).toBeVisible();
await expect(courses).toHaveCount(0);
// The way back from a round leads to where it was started.
await button("Kurse", tabs).click();
await page.getByRole("button", { name: /^Software/ }).first().click();
await expect(lesson(page)).toBeVisible();
await button("Lektion verlassen").click();
await expect(button("Kurse", tabs)).toHaveAttribute("aria-pressed", "true");
await expect(courses).toBeVisible();
await page.getByRole("navigation", { name: "Hauptnavigation", exact: true }).getByRole("link", { name: "Heute", exact: true }).click();
await expect(button("Heute", tabs)).toHaveAttribute("aria-pressed", "true");

console.log("Only the current stage is open, exercises alone make no course");
await page.goto(origin + "/?pfad#fokus");
await page.getByLabel("Gebiet des Fokuspfads").selectOption("wissen");
const stage = name => page.getByRole("region", { name, exact: true }), head = name => stage(name).getByRole("heading", { level: 2 }).getByRole("button");
await expect(head("1 · Lesen")).toHaveAttribute("aria-expanded", "true");
await expect(head("2 · Gehen")).toHaveAttribute("aria-expanded", "false");
await expect(stage("2 · Gehen").locator("li")).toHaveCount(0);
await head("2 · Gehen").click();
await expect(stage("2 · Gehen").locator("li")).toHaveCount(1);
await expect(stage("2 · Gehen")).toContainText("3 Übungen");
await settled(page);
await page.goto(origin + "/?gebiet#gebiet=wissen");
await expect(page.getByRole("link", { name: "Üben", exact: true })).toBeVisible();
await expect(page.getByRole("link", { name: "Kurs", exact: true })).toHaveCount(0);

console.log("Steps in words are ordered within one list");
await page.goto(origin + "/?ordnen#lektion=u1");
await expect(lesson(page).locator(".sb-prompt")).toHaveText(order.frage);
const rows = lesson(page).locator(".lesson-sequence button"), check = button("Prüfen", lesson(page));
await rows.nth(0).click(); await rows.nth(1).click();
await expect(rows.nth(1).locator("b")).toHaveText("2");
await rows.nth(0).click();
await expect(rows.nth(1).locator("b")).toHaveText("1");
await rows.nth(1).click();
await expect(check).toBeDisabled();
await answer(page, order, { wrong: true });
await expect(verdict(page)).toHaveText("Noch nicht");
await expect(lesson(page).locator(".lesson-sequence li > div > span")).toHaveText(order.zeilen);
await expect(lesson(page).locator(".lesson-sequence small").first()).toHaveText("bei dir 2");
await shot("ordnen");
await next(page);
for (const step of [set.schritte[1], set.schritte[2], order]) { await expect(lesson(page).locator(".sb-prompt")).toHaveText(step.frage); await answer(page, step); await next(page); }
await expect.poll(async () => { await settled(page); return (await (await page.request.get(api)).json()).workspace.lessonResults?.some(result => result.id === "u1"); }).toBe(true);

assert.deepEqual(errors, []);
await browser.close();
console.log("Phone passed.");
