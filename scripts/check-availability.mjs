// Public probes only. Never send an account cookie or access key, or print response bodies.
const origin = new URL(process.argv[2]);
if ((origin.protocol !== "https:" && !(origin.protocol === "http:" && origin.hostname === "127.0.0.1"))
  || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
  throw new Error("Als Ziel ist die HTTPS-Basisadresse der App erforderlich.");
}

async function check(path, expected) {
  const start = performance.now();
  const response = await fetch(new URL(path, origin), {
    redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(30_000),
  });
  console.log(`${path} HTTP ${response.status} (${Math.round(performance.now() - start)} ms bis zur Antwort)`);
  if (response.status !== expected) {
    await response.body?.cancel();
    throw new Error(`${path} erwartet HTTP ${expected}, erhalten wurde HTTP ${response.status}.`);
  }
  return response;
}

try {
  // Rendering this field requires a successful user count in SQL. An error
  // page or an unexpected first-account setup can both arrive with HTTP 200.
  const login = await check("/login", 200);
  if (!/<input\b[^>]*\bautocomplete="current-password"/i.test(await login.text())) {
    throw new Error("Anmeldeformular fehlt. Bitte App und Datenbankzugang prüfen.");
  }
  const api = await check("/api/brain", 401);
  if (!api.headers.get("content-type")?.includes("application/json") || typeof (await api.json()).error !== "string") {
    throw new Error("Die geschützte Daten-API hat unerwartet geantwortet.");
  }
} catch (error) {
  // A malformed JSON response can contain private text in the parser error.
  console.error(error instanceof SyntaxError ? "Die Daten-API liefert kein gültiges JSON." : error.message);
  process.exitCode = 1;
}
