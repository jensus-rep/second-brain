import { getSessionUser, sameOrigin } from "@/lib/server/auth";
import { readWorkspace } from "@/lib/brain/storage";
import { createCoach } from "@/lib/server/language-coach";

const coach = createCoach();
const reply = (body: unknown, status: number) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return reply(null, 401);
  if (!sameOrigin(request) || request.headers.get("x-language-coach") !== "1") return reply(null, 403);
  const id = new URL(request.url).searchParams.get("round");
  if (!id || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) return reply(null, 400);
  try {
    const { workspace } = await readWorkspace(user.userId);
    const exercise = await coach(user.userId, workspace, id);
    return exercise ? reply(exercise, 200) : reply(null, 503);
  } catch { return reply(null, 503); }
}
