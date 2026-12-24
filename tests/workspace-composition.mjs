import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { seedWorkspace } from "../lib/brain/seed.ts";
import { emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";
import { brainBody, isBrainSave } from "./brain-request.mjs";
import { openView } from "./navigation.mjs";
import { applyWorkspaceChanges } from "../lib/brain/workspace-delta.ts";

const origin = process.env.BRAIN_TEST_URL ?? "http://127.0.0.1:5173";
if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname)) throw new Error("UI checks must use localhost.");
// The browser exercises the real app with intercepted workspace requests.
// This check never writes to a database, including another local QA session.
const fixture = structuredClone(seedWorkspace);
fixture.topics.push({ id: "composition-child", title: "Gedanken strukturieren", description: "Zusammenhänge", color: "blue", parentId: fixture.topics[0].id });
fixture.notes[0].topicId = "composition-child";
fixture.notes[0].relatedIds = [fixture.notes[1].id];
fixture.notes.push({ ...fixture.notes[0], id: "composition-archive", title: "Archivierter Gedanke", archived: true });
// A chain in one note turns its Gebiet into a chain; the other Gebiete stay logic trees.
fixture.notes[0].content = "## Ablauf\n\n```kette\n" + JSON.stringify({ begriffe: [{ name: "Frage", typ: "konstrukt", text: "Der rote Faden" }], stationen: [
  { id: "1", titel: "Gedanken ordnen", thema: "composition-child", ergebnis: ["Frage"] },
  { id: "2", titel: "Weiterdenken", eingabe: ["Frage"] },
] }) + "\n```";
let workspace = workspaceSchema.parse(fixture);
let revision = 7;
let writes = 0;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.setDefaultTimeout(15000);
await page.route("**/*", async route => {
  const url = new URL(route.request().url());
  if (["http:", "https:"].includes(url.protocol) && url.origin !== origin) return route.abort();
  if (url.pathname === "/api/brain") {
    if (isBrainSave(route.request())) {
      const submitted = brainBody(route.request());
      if (submitted.revision !== revision) return route.fulfill({ status: 409, json: { error: "Revision geändert" } });
      workspace = workspaceSchema.parse(submitted.workspace ?? applyWorkspaceChanges(workspace, submitted.changes));
      revision++;
      writes++;
    }
    return route.fulfill({ json: { workspace, revision } });
  }
  if (url.pathname.startsWith("/api/tutor")) return route.fulfill({ json: { enabled: false } });
  return route.continue();
});
const map = () => page.getByRole("region", { name: "Wissenslandkarte", exact: true });
async function home() {
  await page.goto(origin, { waitUntil: "networkidle" });
  await expect(map()).toBeVisible();
}
async function fits(width) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Page fits ${width}px`);
}
try {
  await mkdir(".sites-runtime/qa", { recursive: true });
  await home();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("6 Einträge, drei Gebiete");
  await page.screenshot({ path: ".sites-runtime/qa/workspace-composition-desktop.png", fullPage: true });

  console.log("Checking the map: zoom in, Escape, folder, chain, entry and the way back");
  const area = map().getByRole("button", { name: "Wissensarbeit, 2 Einträge", exact: true });
  await area.focus();
  await page.keyboard.press("Enter");
  const folder = map().getByRole("button", { name: "Gedanken strukturieren, 1 Eintrag", exact: true });
  await expect(folder).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(area).toBeVisible();
  await area.click();
  await folder.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wissensarbeit");
  await expect(page.locator(".chain-station")).toHaveCount(2);
  await page.locator(".chain-legend").waitFor();
  await page.getByRole("button", { name: "Frage", exact: true }).first().click();
  await expect(page.getByText("Der rote Faden", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1 }), "A Gebiet has its own address").toHaveText("Wissensarbeit");
  await page.getByRole("button", { name: "Alle Einträge", exact: true }).click();
  await expect(page.locator(".note-card")).toHaveCount(2);
  await page.locator(".note-card").filter({ hasText: fixture.notes[0].title }).getByRole("button", { name: "Zu Favoriten hinzufügen", exact: true }).click();
  await expect(page.getByRole("button", { name: "Aus Favoriten entfernen", exact: true })).toBeVisible();
  assert.equal(writes, 1);
  assert.equal(workspace.notes.find(note => note.id === fixture.notes[0].id).favorite, true);

  console.log("Checking the logic tree");
  await home();
  await map().getByRole("button", { name: "Lernen & Anwenden, 2 Einträge", exact: true }).click();
  await page.getByRole("button", { name: "Öffnen", exact: true }).click();
  await expect(page.locator(".tree-node")).toHaveCount(2);
  await page.locator(".tree-node").filter({ hasText: "Vom Sammeln ins Verstehen" }).click();
  await expect(page.locator(".tree-detail h2")).toHaveText("Vom Sammeln ins Verstehen");
  await page.getByRole("button", { name: "Landkarte", exact: true }).click();
  await expect(map()).toBeVisible();

  await page.keyboard.press("Control+k");
  await expect(page.getByRole("textbox", { name: "Wissen durchsuchen", exact: true })).toBeFocused();
  await page.keyboard.type("Fundstelle", { delay: 60 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wissensbibliothek");
  await expect(page.locator(".note-card")).toHaveCount(1);
  await openView(page, "Lernsammlungen");
  await page.locator(".collection-card").first().click();
  await expect(page.locator(".collection-detail")).toBeVisible();

  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const hash of ["", "#gebiet=wissen", "#gebiet=lernen"]) {
      await page.goto("about:blank");
      await page.goto(origin + "/" + hash, { waitUntil: "networkidle" });
      await expect(page.locator(hash ? ".area-view" : ".landscape")).toBeVisible();
      await fits(width);
    }
    await openView(page, "Heute");
    await fits(width);
  }
  workspace = workspaceSchema.parse({ ...emptyWorkspace, notes: [{ ...fixture.notes[0], id: "unassigned", title: "Ein freier Gedanke", topicId: null, relatedIds: [] }] });
  await home();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1 Eintrag");
  await fits(320);
  workspace = structuredClone(emptyWorkspace);
  await home();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("0 Einträge");
  await fits(320);
  assert.deepEqual(errors, []);
  console.log("Workspace composition: map, chain, logic tree, favorites, search, collections, empty states and five viewport sizes passed. No database writes.");
} finally {
  await browser.close();
}
