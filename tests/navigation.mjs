// Shared navigation for browser tests: three sections (Start, Heute, Bibliothek) and the tools behind the account button.
const SECTIONS = ["Start", "Heute", "Bibliothek"];

/** The visible section switcher: the header on wide screens, the bar on phones. */
export async function sections(page) {
  const header = page.getByRole("navigation", { name: "Hauptbereiche", exact: true });
  const bar = page.getByRole("navigation", { name: "Hauptnavigation", exact: true });
  // A closing dialog keeps the page inert for a moment; wait until one switcher is reachable again.
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await header.isVisible()) return header;
    if (await bar.isVisible()) return bar;
    await page.waitForTimeout(100);
  }
  throw new Error("No navigation is visible.");
}

/** Opens a section or a tool by its label, e.g. openView(page, "Karten verwalten"). */
export async function openView(page, label) {
  if (SECTIONS.includes(label)) await (await sections(page)).getByRole("link", { name: label, exact: true }).click();
  else await (await accountItem(page, label)).click();
}

/** Opens the account menu and returns the menu item, e.g. accountItem(page, "Import und Sicherung"). */
export async function accountItem(page, name) {
  // A menu that is just closing still shows its items for a moment.
  const item = page.locator('[role="menu"][data-state="open"]').getByRole("menuitem", { name, exact: true });
  if (!await item.isVisible()) {
    const navigation = await sections(page), account = page.getByRole("button", { name: "Konto und Einstellungen", exact: true });
    // On phones the button belongs to the three sections; a tool or a Gebiet only leads back.
    if (!await account.isVisible()) await navigation.getByRole("link", { name: "Start", exact: true }).click();
    await account.click();
  }
  await item.waitFor();
  return item;
}

/** Opens the search and types into it; returns the dialog. */
export async function search(page, text) {
  const dialog = page.getByRole("dialog", { name: "Suche", exact: true });
  if (!await dialog.isVisible()) await page.keyboard.press("Control+k");
  await dialog.getByRole("combobox", { name: "Alles durchsuchen", exact: true }).fill(text);
  return dialog;
}

export async function closeAccountMenu(page) {
  if (await page.getByRole("menu").isVisible()) await page.keyboard.press("Escape");
}

/** The own-answer field of a study card; it stays folded until the learner wants to write. */
export async function ownAnswer(page) {
  const field = page.getByLabel("Deine Antwort in eigenen Worten", { exact: true });
  await page.locator(".study-session .study-reveal-controls").waitFor();
  if (!await field.isVisible()) await page.getByRole("button", { name: /^(Antwort notieren|Erklärung ergänzen)$/ }).click();
  await field.waitFor();
  return field;
}

/** Opens "Diese Karte" with exercise, sound, source and deck; returns the dialog. */
export async function cardMenu(page) {
  const menu = page.getByRole("dialog", { name: "Diese Karte", exact: true });
  if (!await menu.isVisible()) await page.getByRole("button", { name: "Mehr zur Karte", exact: true }).click();
  await menu.waitFor();
  return menu;
}

/** „Heute“ on a phone shows one part at a time: Heute, Kurse or Training. */
export const todayTab = async (page, name) => { if (page.viewportSize().width < 840) await page.getByRole("group", { name: "Ansicht", exact: true }).getByRole("button", { name, exact: true }).click(); };

/** Turns the pages of an entry on a phone until `target` is on the one that is shown. */
export async function turnTo(page, target) {
  const forward = page.locator(".reader-forward").filter({ hasText: /^Weiter$/ });
  for (let turns = 0; turns < 60 && !await target.isVisible(); turns++) { await forward.click(); await page.waitForTimeout(60); }
}
