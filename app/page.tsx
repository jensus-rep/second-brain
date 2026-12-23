import { createHash } from "node:crypto";
import { requireUser } from "@/lib/server/auth";
import { BrainApp } from "@/components/brain/brain-app";
export const dynamic = "force-dynamic";
export default async function Page() {
  const user = await requireUser("/");
  // Names the local copy of the collection per account without exposing the id.
  return <BrainApp cacheKey={createHash("sha256").update(user.userId).digest("hex").slice(0, 32)} />;
}
