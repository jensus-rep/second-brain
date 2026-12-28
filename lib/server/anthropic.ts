import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";

// Server only. Azure supplies an app setting. On the Windows development machine,
// PowerShell can open the user's existing DPAPI SecureString without a plaintext file.
const run = promisify(execFile);
const decrypt = `
$ErrorActionPreference = 'Stop'
try {
  $path = Join-Path $env:LOCALAPPDATA 'adrm02-studie\\anthropic-api-key.dpapi'
  $secure = ConvertTo-SecureString -String ([IO.File]::ReadAllText($path).Trim())
  [Console]::Out.Write([Net.NetworkCredential]::new('', $secure).Password)
} catch { exit 1 }`;

async function apiKey() {
  const configured = process.env.ANTHROPIC_API_KEY?.trim();
  if (configured) return configured;
  if (process.platform !== "win32" || process.env.NODE_ENV !== "development" || !process.env.SystemRoot) return null;
  try {
    const shell = join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const result = await run(shell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", decrypt],
      { windowsHide: true, timeout: 15000, maxBuffer: 4096, encoding: "utf8" });
    return result.stdout.trim() || null;
  } catch { return null; }
}

/** Fixed endpoint, no redirects and no provider diagnostics in logs or in client responses. */
export async function claudeMessage(system: string, data: string, dependencies: { key?: () => Promise<string | null>; fetch?: typeof fetch } = {}) {
  try {
    const key = await (dependencies.key ?? apiKey)();
    if (!key) return null;
    const response = await (dependencies.fetch ?? fetch)("https://api.anthropic.com/v1/messages", {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12000),
      headers: { "content-type": "application/json", "anthropic-version": "2023-06-01", "x-api-key": key },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL?.trim() || "claude-haiku-4-5-20251001", max_tokens: 300,
        system, messages: [{ role: "user", content: data }] }),
    });
    if (!response.ok) return null;
    const result = await response.json();
    const text = result.content?.find((item: { type: string }) => item.type === "text")?.text;
    return result.stop_reason === "end_turn" && typeof text === "string" && !text.includes(key) ? text : null;
  } catch { return null; }
}
