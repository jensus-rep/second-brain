import type { Workspace } from "./model.ts";
import { settleFocus } from "./focus-path.ts";
import { settleRounds } from "./language-course.ts";

/** Closes whichever round the last rating or answer finished: the daily package, a round of a language or a package of the focus path. */
export const settleAllRounds = (workspace: Workspace, now = new Date()): Workspace => settleFocus(settleRounds(workspace, now), now);
