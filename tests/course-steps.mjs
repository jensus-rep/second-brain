// Works through the screens of a course lesson in a browser, right or wrong on purpose.
const css = text => JSON.stringify(text), exactly = text => new RegExp(`^${plain(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
/** The words of a short text as they appear on the page. */
export const plain = text => text.replace(/`([^`]+)`|\*\*([^*]+)\*\*/g, "$1$2");
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
export const lesson = page => page.locator(".sb-lesson");
export const verdict = page => lesson(page).locator(".lesson-verdict [data-correct] strong");

/** Answers the open screen; does not leave it. `shot` is called when an answer is laid out. */
export async function answer(page, step, { wrong = false } = {}) {
  const root = lesson(page);
  switch (step.art) {
    case "wissen": return;
    case "ablauf": for (let at = 1; at < step.bilder.length; at++) await button(root, at === 1 ? "Los" : "Nächster Schritt").click(); return;
    case "frage": return void await root.locator(".sb-option").filter({ has: page.locator("> span", { hasText: exactly(wrong ? step.falsch[0].text : step.richtig) }) }).click();
    case "eingabe": await root.getByLabel("Deine Antwort").fill(wrong ? "ganz falsch" : step.richtig[0]); return void await button(root, "Prüfen").click();
    case "ordnen": {
      const parts = root.getByRole("group", { name: "Teile" }), lines = wrong ? [step.zeilen.at(-1), ...step.zeilen.slice(0, -1)] : step.zeilen;
      for (const line of lines) await parts.locator("button:enabled").filter({ has: page.locator(`code:text-is(${css(line.trim())})`) }).first().click();
      return void await button(root, "Prüfen").click();
    }
    case "luecke": {
      const parts = root.getByRole("group", { name: "Teile" }), words = wrong ? [step.dazu[0] ?? step.richtig.at(-1), ...step.richtig.slice(step.dazu.length ? 1 : 0, step.dazu.length ? undefined : -1)] : step.richtig;
      for (const word of words) await parts.locator("button:enabled").filter({ has: page.locator(`code:text-is(${css(word)})`) }).first().click();
      return void await button(root, "Prüfen").click();
    }
    case "fehler": {
      const line = wrong ? step.zeile === 1 ? 2 : 1 : step.zeile;
      await root.locator(".lesson-code li").nth(line - 1).getByRole("button").click();
      if (!wrong) await root.locator(".sb-option").filter({ has: page.locator(`code:text-is(${css(step.richtig)})`) }).click();
      return;
    }
    case "paare": {
      const sides = [root.getByRole("group", { name: "Linke Seite" }), root.getByRole("group", { name: "Rechte Seite" })], tap = (side, text) => sides[side].locator("button:enabled").filter({ has: page.locator("> span", { hasText: exactly(text) }) }).first().click();
      if (wrong) { await tap(0, step.paare[0][0]); await tap(1, step.paare[1][1]); }
      for (const [left, right] of step.paare) { await tap(0, left); await tap(1, right); }
    }
  }
}
export const next = page => button(lesson(page), "Weiter").click();
