import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, webkit } from "playwright";
import { MISSIONS } from "../lib/brain/electronics-missions.ts";

// The electronics lab in the browser: building by pointer, finger and keyboard, missions, guide, free table, calculations.
// BRAIN_TEST_URL=http://localhost:5291 npm run test:electronics. It changes the local test collection.
const origin = process.env.BRAIN_TEST_URL ?? "http://localhost:5173", shots = process.env.BRAIN_TEST_SHOTS;
if (!["localhost", "127.0.0.1"].includes(new URL(origin).hostname)) throw new Error("Nur gegen einen lokalen Server.");
if (shots) mkdirSync(shots, { recursive: true });
const STEP = 24, errors = [], browser = await (process.env.BRAIN_TEST_ENGINE === "webkit" ? webkit.launch() : chromium.launch({ channel: "chrome", args: process.platform === "win32" ? ["--use-angle=d3d11", "--enable-gpu"] : [] }));
const picture = (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
const open = async (page, item, inside) => { await page.goto(`${origin}/#elektronik${item ? "=" + item : ""}`); await page.reload(); await page.locator(inside).first().waitFor({ timeout: 40000 }); };
/** Screen position of a grid point on the board. */
const at = (page, [x, y]) => page.locator(".circuit-board").evaluate((svg, [px, py]) => { const p = new DOMPoint(px, py).matrixTransform(svg.getScreenCTM()); return [p.x, p.y]; }, [x * STEP, y * STEP]);
const drag = async (page, a, b) => { const from = await at(page, a), to = await at(page, b); await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 }); await page.mouse.move(...to, { steps: 4 }); await page.mouse.up(); };
const wires = page => page.locator("[data-edge]").count();
const watch = page => { page.on("pageerror", error => errors.push(error.message)); page.on("console", message => { if (message.type() === "error") errors.push(message.text()); }); return page; };
const wide = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal scrolling");
const finish = async page => {
  await page.getByText("Geschafft!", { exact: true }).waitFor({ timeout: 8000 });
  await page.getByRole("button", { name: "Was ist passiert?" }).click();
};

async function desktop() {
  const page = watch(await browser.newPage({ viewport: { width: 1440, height: 900 } })), first = MISSIONS[0];
  // Built with the mouse, answered, starred, kept after a reload.
  await open(page, first.id, ".lab-play .circuit-board");
  await drag(page, [3, 4], [13, 4]); await drag(page, [3, 8], [13, 8]);
  assert.equal(await wires(page), 2);
  await page.waitForTimeout(700); await picture(page, "mission-gewonnen");
  assert.ok(Number(await page.locator('[data-kind="lampe"]').evaluate(element => element.style.getPropertyValue("--glow"))) > 0.8, "the lamp glows");
  await finish(page);
  await page.getByRole("button", { name: first.question.options[0], exact: true }).click();
  await page.locator('.lab-done [aria-label="3 von 3 Sternen"]').waitFor(); await picture(page, "mission-frage");
  await page.getByRole("button", { name: "Weiter: " + MISSIONS[1].title }).click();
  await page.getByRole("heading", { name: MISSIONS[1].title, level: 1 }).waitFor();
  await page.waitForTimeout(1200);
  await open(page, "", ".lab"); await page.getByText(`1 von ${MISSIONS.length} Missionen`).waitFor(); await picture(page, "uebersicht");
  // Hints one after the other, then the solution; undo takes it back.
  await open(page, "treppenlicht", ".lab-truth");
  const mission = MISSIONS.find(item => item.id === "treppenlicht");
  for (let i = 0; i < mission.hints.length; i++) await page.locator(".lab-help").click();
  assert.equal(await page.locator(".lab-hints li").count(), mission.hints.length);
  await page.getByRole("button", { name: "Lösung aufbauen" }).click();
  await page.getByText("Geschafft!", { exact: true }).waitFor();
  assert.equal(await page.locator('.lab-truth svg[aria-label="stimmt"]').count(), 4); await picture(page, "treppenlicht");
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(100); assert.ok(await page.locator('.lab-truth svg[aria-label="stimmt"]').count() < 4);
  // By keyboard alone.
  await open(page, first.id, ".lab-play .circuit-board");
  for (const [end, other] of [["Plus", 1], ["Minus", 2]]) {
    await page.locator('[data-kind="batterie"]').focus(); await page.keyboard.press("Enter");
    await page.getByRole("button", { name: new RegExp(`Leitung beginnen an \\S+ ${end}`) }).focus(); await page.keyboard.press("Enter");
    await page.getByRole("button", { name: new RegExp(`Leitung verbinden mit L1 Anschluss ${other}`) }).focus(); await page.keyboard.press("Enter");
  }
  assert.equal(await wires(page), 2); await page.getByText("Geschafft!", { exact: true }).waitFor();
  await page.close();
}

async function table() {
  const page = watch(await browser.newPage({ viewport: { width: 1440, height: 900 } }));
  await open(page, "labor", ".bench-box");
  assert.equal(await page.locator(".bench-box button").count(), 20);
  // Dragged from the box, then a direct LED burns out and is replaced.
  const box = name => page.locator(".bench-box").getByRole("button", { name, exact: true });
  const pull = async (name, point) => { const from = await box(name).boundingBox(), to = await at(page, point); await page.mouse.move(from.x + 40, from.y + 30); await page.mouse.down(); await page.mouse.move(to[0] - 30, to[1], { steps: 4 }); await page.mouse.move(...to, { steps: 3 }); await page.mouse.up(); };
  await pull("Batterie", [6, 5]); await pull("LED", [6, 11]);
  assert.equal(await page.locator("[data-part]").count(), 2);
  await drag(page, [4, 5], [4, 11]); await drag(page, [8, 5], [8, 11]);
  await page.locator('[data-kind="led"][data-broken]').waitFor({ timeout: 6000 }); await picture(page, "labor-kaputt");
  await page.locator('[data-kind="led"]').click(); await page.getByRole("button", { name: "Ersetzen" }).waitFor();
  await page.keyboard.press("Delete"); assert.equal(await page.locator("[data-part]").count(), 1);
  await page.getByRole("button", { name: "Rückgängig" }).click(); assert.equal(await page.locator("[data-part]").count(), 2);
  await page.getByRole("button", { name: "Schaltplan" }).click(); await picture(page, "labor-schaltplan"); await page.getByRole("button", { name: "Bauteile", exact: true }).click();
  // Saved under a name, opened again, deleted.
  await page.getByLabel("Name der Schaltung").fill("Prüfschaltung"); await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await page.waitForFunction(() => location.hash.includes("labor-"), null, { timeout: 8000 }); await page.waitForTimeout(800); await page.reload();
  await page.locator('[data-kind="led"]').waitFor(); assert.equal(await page.getByLabel("Name der Schaltung").inputValue(), "Prüfschaltung"); assert.equal(await wires(page), 2);
  await page.getByRole("button", { name: "Löschen", exact: true }).last().click(); await page.getByRole("button", { name: "Wirklich löschen" }).click();
  await page.locator(".lab-hero").waitFor(); assert.equal(await page.getByRole("link", { name: "Prüfschaltung" }).count(), 0);
  // The guide leads from part to part; the switch works in its circuit.
  await open(page, "teil-schalter", ".lab-pair");
  const lever = page.locator('[data-kind="schalter"]').first(), before = await lever.getAttribute("aria-pressed");
  await lever.click(); assert.notEqual(await lever.getAttribute("aria-pressed"), before);
  await page.getByRole("button", { name: /Nächstes Bauteil/ }).click(); await page.getByRole("heading", { name: "Taster", level: 1 }).waitFor();
  // Five calculations.
  await open(page, "rechnen", ".lab-drill");
  for (let i = 0; i < 5; i++) { await page.locator(".sb-option").first().click(); await page.locator(".lab-why").waitFor(); if (!i) await picture(page, "rechnen"); await page.getByRole("button", { name: i < 4 ? "Weiter" : "Auswerten" }).click(); }
  await page.getByRole("heading", { name: /von 5 richtig/ }).waitFor();
  await page.close();
}

/** With fast graphics the parts are solid models; without them the drawing takes over and everything still works. */
async function looks() {
  const page = watch(await browser.newPage({ viewport: { width: 1100, height: 800 } })), first = MISSIONS[0];
  await open(page, first.id, ".lab-play .circuit-board");
  const solid = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true }));
  if (solid) {
    await page.locator(".is-solid").waitFor(); await page.waitForTimeout(500);
    const covered = await page.locator(".board-view > canvas").evaluate(canvas => { const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height); let count = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 200) count++; return count / data.length * 4; });
    assert.ok(covered > 0.02, `the models are drawn: ${covered}`);
    await page.locator(".bench-look button", { hasText: "Schaltplan" }).click(); assert.equal(await page.locator(".board-view > canvas").count(), 0);
    await page.locator(".bench-look button", { hasText: "Bauteile" }).click(); await page.locator(".is-solid").waitFor();
  } else console.log("No fast graphics here: only the drawings were checked.");
  await page.close();
  const plain = watch(await browser.newPage({ viewport: { width: 1100, height: 800 } }));
  await plain.addInitScript(() => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind.startsWith("webgl") ? null : real.call(this, kind, ...rest); }; });
  await open(plain, first.id, ".lab-play .circuit-board");
  await plain.locator('.circuit-board:not(.is-waiting) [data-kind="batterie"] .cp-word').first().waitFor(); assert.equal(await plain.locator(".board-view > canvas").count(), 0);
  await drag(plain, [3, 4], [13, 4]); await drag(plain, [3, 8], [13, 8]); await plain.getByText("Geschafft!", { exact: true }).waitFor({ timeout: 8000 });
  await plain.close();
}

async function phone() {
  const page = watch(await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })), tap = async point => page.touchscreen.tap(...await at(page, point));
  for (const item of ["", "labor", "teil-npn", "rechnen", "blinker", "treppenlicht", "netzteil"]) { await open(page, item, ".lab, .lab-play, .lab-drill"); await wide(page); }
  await open(page, MISSIONS[0].id, ".lab-play .circuit-board");
  await page.locator(".circuit-board").scrollIntoViewIfNeeded();
  // Terminal after terminal, without dragging.
  await tap([3, 4]); await tap([13, 4]); await tap([3, 8]); await tap([13, 8]);
  assert.equal(await wires(page), 2);
  // The way on is in sight while the board is.
  await page.locator(".lab-won button").waitFor(); assert.ok(await page.locator(".lab-won button").evaluate(element => element.getBoundingClientRect().bottom <= innerHeight)); await page.waitForTimeout(500); await picture(page, "handy-mission");
  await finish(page); await wide(page); await page.waitForTimeout(200); await picture(page, "handy-frage");
  await open(page, "labor", ".bench-box");
  await page.locator(".bench-box button").first().tap(); await page.locator('[data-kind="batterie"]').waitFor(); await page.waitForTimeout(300); await wide(page); await picture(page, "handy-labor");
  await page.close();
}

try {
  // Pages that save run one after the other: two windows writing at once would be a conflict.
  const results = await Promise.allSettled([desktop().then(table).then(looks), phone()]), failed = results.flatMap((result, i) => result.status === "rejected" ? [`${["desktop, table and looks", "phone"][i]}: ${result.reason.stack}`] : []);
  assert.deepEqual(failed, []); assert.deepEqual(errors, []);
  console.log("Electronics lab passed: mission by mouse, finger and keyboard, free table, guide, calculations.");
} finally { await browser.close(); }
