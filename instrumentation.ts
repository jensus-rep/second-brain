/** Opens the database connection when the server starts, so the first visit does not wait for it. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.AZURE_SQL_SERVER) return;
  const { store } = await import("@/lib/server/store");
  void store().catch(error => console.error("Database warm-up failed", error));
}
