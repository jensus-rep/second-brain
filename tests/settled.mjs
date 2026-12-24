/**
 * The app shows a tap first and saves right after it. Waits until that save is through, so a test reads
 * and writes the state it just caused. A save that a test holds back on purpose only delays it briefly.
 */
export async function settled(page) {
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 60))).catch(() => {});
  await page.waitForFunction(() => !document.body.textContent.includes("Speichert …"), null, { timeout: 2000 }).catch(() => {});
}
