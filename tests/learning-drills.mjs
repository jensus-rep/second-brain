import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { DatabaseSync } from "node:sqlite";
import { ALPHABET } from "../lib/brain/alphabet.ts";
import { currentTask } from "../lib/brain/thinking.ts";
import { todayTab } from "./navigation.mjs";

const origin = process.env.BRAIN_TEST_URL, file = process.env.BRAIN_TEST_SQLITE_PATH;
if (!file || !["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("Use isolated local SQLite.");
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 360, height: 800 }, hasTouch: true, timezoneId: "Europe/Berlin" });
const errors = [], wait = { timeout: 30000 };
page.on("pageerror", e => errors.push(e.message));
page.setDefaultNavigationTimeout(120000);
const api = origin + "/api/brain", read = async () => (await page.request.get(api)).json();
const button = name => page.getByRole("button", { name, exact: true });
const shot = async name => { if (process.env.BRAIN_TEST_SHOTS) await page.screenshot({path:process.env.BRAIN_TEST_SHOTS + "/" + name + ".png"}); };
const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 &&
  [...document.querySelectorAll('[role="dialog"]')].every(d => d.scrollWidth <= d.clientWidth + 1)));
let original;
async function write(workspace) {
  const {revision} = await read(), db = new DatabaseSync(file, {readOnly:true});
  try { assert.equal(db.prepare("SELECT revision FROM newhope_workspaces WHERE owner_id = 'local_dev'").get()?.revision, revision); }
  finally { db.close(); }
  const r = await page.request.put(api, {data:{workspace, revision}});
  assert.equal(r.status(), 200, await r.text());
}
try {
  await page.goto(origin);
  original = (await read()).workspace;
  const workspace = structuredClone(original);
  delete workspace.thinking;
  delete workspace.alphabet;
  const sample = workspace.notes.find(n => n.topicId && !n.archived);
  sample.title = "Probelauf";
  sample.content = "## Zusammenhänge\n\nKausalität und Korrelation unterscheiden sich.";
  await write(workspace);
  await page.goto(origin + "/?kurse#heute");
  await todayTab(page, "Training");
  await button("Lernpaket · Alphabet A–Z").tap();
  const pack = page.getByRole("dialog", { name: "Lernpaket Alphabet" });
  await expect(pack.locator(".alphabet-strip li")).toHaveCount(5);
  await page.waitForTimeout(300);
  await fits();
  await shot("kurs-alphabet");
  await pack.getByRole("button", {name:/U – Z/}).tap();
  await expect(pack.locator(".alphabet-strip li")).toHaveCount(6);
  await pack.getByRole("button", {name:/Jetzt üben/}).tap();
  for(let i=1;i<=12;i++) {
    await expect(pack.locator(".alphabet-direction span")).toHaveText(i+" / 12");
    const q = await pack.locator(".alphabet-question h2").innerText();
    const n = Number(q) || ALPHABET.indexOf(q) + 1;
    assert.ok(n >= 21 && n <= 26);
    for(const key of Number(q) ? ALPHABET[n-1] : String(n)) await pack.getByRole("button", {name:key,exact:true}).tap();
  }
  await expect.poll(async () => (await read()).workspace.alphabet?.length, wait).toBe(12);
  await button("Fertig").tap();
  await expect(pack.getByRole("button",{name:/U – Z/})).toContainText("6 von 6");
  await pack.getByRole("button",{name:/Abschlusstest/}).tap();
  await pack.getByRole("button",{name:/Test starten/}).tap();
  await expect(pack.locator(".alphabet-direction span")).toHaveText("1 / 52");
  await button("Beenden").tap();
  await pack.getByRole("button",{name:"Schließen",exact:true}).first().tap();

  await page.getByRole("button", {name:/^Bilder kombinieren/}).tap();
  for(let i=0;i<6;i++) {
    await expect.poll(async () => (await read()).workspace.thinking?.round?.answered, wait).toBe(i);
    const task = currentTask((await read()).workspace);
    assert.ok(task.composition);
    await expect(page.locator(".thinking-matrix svg")).toHaveCount(8, wait);
    await expect(page.locator(".thinking-option svg")).toHaveCount(6);
    await fits();
    if (i===0) await shot("kurs-bilder");
    await page.getByRole("radio").nth(task.answer.options.findIndex(o => o.id === task.answer.correct)).tap();
    await button("Prüfen").tap();
    await expect(page.locator(".picture-solution .thinking-figure")).toHaveCount(3);
    await expect(page.locator(".thinking-feedback")).toContainText("Richtig!");
    if(i===5) { await page.locator(".picture-solution").scrollIntoViewIfNeeded(); await shot("kurs-loesung"); }
    await button(i===5 ? "Zur Auswertung" : "Weiter").tap();
  }
  await button("Fertig").tap();
  await page.getByRole("button", {name:/^Schnellrechnen/}).tap();
  await expect.poll(async () => (await read()).workspace.thinking?.round?.drill, wait).toBe("schnellrechnen");
  await button("Hinweis").tap();
  await expect(page.locator(".thinking-hint")).toBeVisible();
  await button("Pause").tap();
  await button("Runde abbrechen").tap();
  await page.getByRole("radio",{name:"Mathe",exact:true}).tap();
  await page.getByRole("combobox",{name:"Rechenstrategie"}).selectOption("viertel");
  await expect(page.locator(".method-example")).toContainText("Viertel");
  await button("Nächstes Beispiel").tap();
  await fits();
  await page.locator(".method-example").scrollIntoViewIfNeeded();
  await shot("kurs-kopf");
  await page.getByRole("button",{name:/^Runde starten/}).tap();
  await expect(page.locator(".thinking-prompt")).toContainText("× 25",wait);
  await expect.poll(async () => (await read()).workspace.thinking?.round?.drill, wait).toBe("viertel");
  await page.setViewportSize({width:1280,height:890});
  await page.goto(origin + "/?lesen#gebiet=" + sample.topicId + "&eintraege");
  await page.locator(".sb-entry").filter({hasText:sample.title}).first().click();
  await page.locator(".glossary-term").filter({hasText:"Kausalität"}).first().click();
  const preview = page.locator(".term-preview");
  await expect(preview.locator(".quick-source")).toContainText("Penn State");
  await shot("kurs-begriff");
  await preview.locator(".quick-example .glossary-term").filter({hasText:"Korrelation"}).click();
  await expect(preview.locator(".term-preview-title")).toHaveText("Korrelation");
  await preview.locator(".term-preview-back").click();
  await expect(preview.locator(".term-preview-title")).toHaveText("Kausalität");
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  assert.deepEqual(errors, []);
  console.log("PASS alphabet course, all visual combinations, mental methods and related quick terms.");
} catch(error) {
  await shot("kurs-fehler");
  console.log(await page.locator("body").innerText().then(s=>s.slice(0,600)),errors);
  throw error;
} finally {
  if (original) await write(original);
  await browser.close();
}
