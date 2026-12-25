import type { NextConfig } from "next";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";

// Changes whenever the data rules may have changed; see lib/brain/schema-stamp.ts. The value is fixed at build time.
function schemaStamp(): string {
  try {
    const hash = createHash("sha256");
    for (const file of readdirSync("lib/brain").filter(name => name.endsWith(".ts")).sort()) hash.update(file).update(readFileSync("lib/brain/" + file));
    return hash.digest("hex").slice(0, 16);
  } catch { return ""; }
}

const nextConfig: NextConfig = {
  // A second local QA server can run without sharing the normal dev build.
  distDir: process.env.NODE_ENV === "development" && process.env.NEWHOPE_ISOLATED_DEV === "true"
    ? process.env.NEWHOPE_TUTOR_QA === "true" ? ".next-isolated-tutor" : ".next-isolated"
    : ".next",
  // Self-contained Node server for Azure App Service.
  output: "standalone",
  env: { BRAIN_SCHEMA_STAMP: schemaStamp() },
  serverExternalPackages: ["mssql"],
  poweredByHeader: false,
  agentRules: false,
  devIndicators: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
      ],
    }];
  },
};

export default nextConfig;
