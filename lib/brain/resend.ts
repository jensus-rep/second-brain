/** Pauses before the second and each further attempt; together about ten seconds. */
export const RESEND_WAITS = [400, 1200, 3000, 6000];
export const CONNECTION_LOST = "Keine Verbindung zum Server. Bitte versuche es gleich noch einmal.";

/** The connection broke on every attempt. Whether the server received one of them is unknown. */
export class ConnectionLost extends Error {
  constructor() { super(CONNECTION_LOST); }
}

/** Waits for the given time, or less when the device comes back online. */
const pause = (ms: number) => new Promise<void>(resolve => {
  const target = typeof window === "undefined" ? undefined : window;
  const done = () => { clearTimeout(timer); target?.removeEventListener("online", done); resolve(); };
  const timer = setTimeout(done, ms);
  target?.addEventListener("online", done);
});

/**
 * Repeats a request whose connection broke. Any answer of the server, also an error, ends the attempts.
 * `attempt` must read the whole answer, since a connection can also break halfway through it.
 * `interrupted` tells that an earlier attempt may have reached the server without us hearing back.
 */
export async function resend<T>(attempt: () => Promise<T>, waits = RESEND_WAITS, wait = pause): Promise<{ answer: T; interrupted: boolean }> {
  for (let round = 0; ; round++) {
    try { return { answer: await attempt(), interrupted: round > 0 }; }
    catch (error) {
      if (!isConnectionError(error)) throw error;
      if (round >= waits.length) throw new ConnectionLost();
      await wait(waits[round]);
    }
  }
}

/** Browsers report a broken connection as TypeError ("Failed to fetch"), a time limit as TimeoutError. */
export function isConnectionError(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof Error || error instanceof DOMException) && ["TimeoutError", "AbortError", "NetworkError"].includes(error.name);
}
