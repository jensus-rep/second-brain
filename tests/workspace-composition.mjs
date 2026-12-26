import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { seedWorkspace } from "../lib/brain/seed.ts";
import { emptyWorkspace, workspaceSchema } from "../lib/brain/model.ts";
import { brainBody, isBrainSave } from "./brain-request.mjs";
import { openView, search } from "./navigation.mjs";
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
// A chain in one note turns its Gebiet into a chain; the other Gebiete show their folders.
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

  console.log("Checking the map: keyboard, folder, chain, entry and the way back");
  const area = map().getByRole("link", { name: "Wissensarbeit, 2 Einträge", exact: true });
  await area.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wissensarbeit");
  await page.getByRole("button", { name: "Zurück", exact: true }).click();
  await map().getByRole("link", { name: "Gedanken strukturieren, 1 Eintrag", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wissensarbeit");
  // On wide screens the chain stands on the left and its first entry beside it, unfolded in its station.
  const chain = page.locator(".chain-rail");
  await expect(chain.locator(".chain-station")).toHaveCount(2);
  await chain.locator(".chain-legend").waitFor();
  await expect(chain.locator(".chain-entry[aria-pressed=true]")).toContainText(fixture.notes[0].title.split(":")[0]);
  await expect(chain.locator(".chain-node[aria-current=location]"), "The chain marks the station of the shown entry").toHaveCount(1);
  await expect(page.getByRole("region", { name: "Eintrag", exact: true }).getByRole("article", { name: fixture.notes[0].title, exact: true })).toBeVisible();
  await chain.getByRole("button", { name: "Frage", exact: true }).first().click();
  await expect(page.getByText("Der rote Faden", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1 }), "A Gebiet has its own address").toHaveText("Wissensarbeit");
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole("link", { name: "Einträge", exact: true }).click();
  await expect(page.locator(".sb-index-row")).toHaveCount(2);
  await fits(320);
  const query = page.getByRole("searchbox", { name: "Einträge durchsuchen" });
  await query.fill("strukturieren");
  await expect(page.locator(".sb-index-row")).toHaveCount(1);
  await page.locator(".sb-index-row").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(query).toHaveValue("strukturieren");
  await query.fill("");
  await page.getByRole("combobox", { name: "Thema", exact: true }).selectOption("composition-child");
  await expect(page.locator(".sb-index-row")).toHaveCount(1);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "In Bibliothek öffnen", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bibliothek");
  await expect(page.locator(".sb-row")).toHaveCount(2);
  const sheet = page.getByRole("dialog", { name: fixture.notes[0].title, exact: true });
  await page.locator(".sb-row").filter({ hasText: fixture.notes[0].title }).click();
  await sheet.getByRole("button", { name: /^Lesen/ }).click();
  await page.getByRole("button", { name: "Weitere Notizaktionen", exact: true }).click();
  await page.getByRole("menuitem", { name: "Als Favorit merken", exact: true }).click();
  await expect(page.getByText("Als Favorit gespeichert", { exact: true })).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("combobox", { name: "Zustand", exact: true }).selectOption("favorites");
  await expect(page.locator(".sb-row")).toHaveCount(1);
  assert.equal(writes, 1);
  assert.equal(workspace.notes.find(note => note.id === fixture.notes[0].id).favorite, true);

  console.log("Checking a Gebiet with entries and preview");
  await home();
  await map().getByRole("link", { name: "Lernen & Anwenden, 2 Einträge", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".sb-entry")).toHaveCount(2);
  await page.locator(".sb-entry").filter({ hasText: "Vom Sammeln ins Verstehen" }).click();
  await expect(page.getByRole("region", { name: "Eintrag", exact: true }).locator(".entry-title")).toHaveText("Vom Sammeln ins Verstehen");
  await page.getByRole("button", { name: "Zurück", exact: true }).click();
  await expect(map()).toBeVisible();

  console.log("Checking the search: keyboard, archive left out, focus back");
  const opener = page.getByRole("button", { name: "Suche öffnen", exact: true });
  await opener.click();
  const input = page.getByRole("combobox", { name: "Alles durchsuchen", exact: true }), entries = page.getByRole("dialog", { name: "Suche", exact: true }).getByRole("group", { name: "Einträge", exact: true });
  await expect(input).toBeFocused();
  await page.keyboard.type("Fundstelle", { delay: 60 });
  await expect(entries.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog").getByRole("button", { name: /^Lesen/ })).toBeVisible();
  await expect(page.locator(".sb-search")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(opener).toBeFocused();
  await search(page, "Archivierter Gedanke");
  await expect(entries).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await opener.click();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await openView(page, "Eigene Sammlungen");
  await page.locator(".collection-card").first().click();
  await expect(page.locator(".collection-detail")).toBeVisible();

  for (const width of [2545, 1440, 1240, 1024, 768, 390, 320]) {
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
  console.log("Workspace composition: map, chain, folders with preview, favorites, search, collections, empty states and seven viewport sizes passed. No database writes.");
} finally {
  await browser.close();
}
