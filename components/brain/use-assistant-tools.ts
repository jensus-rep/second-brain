"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { examSimulationInsights } from "@/lib/brain/exam-simulation";
import { recommendLearning } from "@/lib/brain/learning-resume";
import { tutorPlanSchema, type Workspace } from "@/lib/brain/model";
import { searchAll } from "@/lib/brain/search-all";
import { tutorSessionInsights } from "@/lib/brain/tutor-session";
import type { SaveWorkspace } from "@/lib/brain/use-brain";

type App = {
  workspace: Workspace; revision: number; loading: boolean; saving: boolean; save: SaveWorkspace;
  answersPending: () => boolean; editing: boolean;
  openTutor: () => void; search: (query: string) => void; draftNote: (title: string, content: string) => void;
};
type ToolHost = { registerTool: (tool: unknown, options: { signal: AbortSignal }) => unknown };

function record(input: unknown): Record<string, unknown> { return input && typeof input === "object" ? input as Record<string, unknown> : {}; }

/** What an assistant in the browser may do with the open app: read the tutor, save a plan, search and prepare a note. */
export function useAssistantTools(app: App) {
  // The tools are registered once and always work on the current state.
  const current = useRef(app);
  useLayoutEffect(() => { current.current = app; });
  useEffect(() => {
    const host = (document as Document & { modelContext?: ToolHost }).modelContext;
    if (!host?.registerTool) return;
    const controller = new AbortController();
    const tools = [
      {
        name: "get_tutor_state", description: "Read the saved learning plan, available learning areas, actual progress and the tutor's next step to prepare or refine a plan together.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true, untrustedContentHint: true },
        execute() {
          const { workspace, revision, loading } = current.current, now = Date.now();
          if (loading || revision < 0) throw new Error("Der Lernstand wird noch geladen.");
          const recommendation = recommendLearning(workspace, now);
          const tutor = tutorSessionInsights(workspace, recommendation, now);
          const exam = examSimulationInsights(workspace, recommendation, now);
          return { revision, focus: { collectionId: recommendation.collectionId, title: recommendation.title, subject: recommendation.subject },
            plan: workspace.tutorPlan ?? null, availableConcepts: recommendation.areas.map(area => area.concept),
            phase: tutor.phase, progress: tutor.progress, cards: tutor.cardProgress, result: tutor.result,
            untouched: tutor.untouched, weakConcepts: tutor.weakConcepts,
            next: tutor.next ?? tutor.proposal, feedback: tutor.description,
            examSimulations: { completed: [...exam.history].reverse().map(({ number, correct, total, percent, finishedAt }) => ({ number, correct, total, percent, finishedAt })), coverage: exam.coverage, running: !!exam.active } };
        },
      },
      {
        name: "save_tutor_plan", description: "Save an agreed tutor plan for the current learning focus using the revision from get_tutor_state. conceptOrder orders existing learning areas; the tutor interleaves repairs based on results. instructions are context, not executable rules.",
        inputSchema: { type: "object", properties: {
          revision: { type: "integer", minimum: 0 }, goal: { type: "string", maxLength: 300 },
          targetDate: { type: ["string", "null"] }, weeklyDays: { type: "integer", minimum: 1, maximum: 7 },
          instructions: { type: "string", maxLength: 2000 }, conceptOrder: { type: "array", maxItems: 100, uniqueItems: true, items: { type: "string", minLength: 1, maxLength: 160 } },
        }, required: ["revision", "goal", "targetDate", "weeklyDays"], additionalProperties: false },
        annotations: { readOnlyHint: false, destructiveHint: false, untrustedContentHint: false },
        async execute(input: unknown) {
          const { workspace, revision, loading, saving, save, answersPending, openTutor } = current.current, plan = record(input);
          if (!Number.isSafeInteger(plan.revision) || plan.revision !== revision) throw new Error("Der Lernstand hat sich geändert. Lies den aktuellen Tutor erneut.");
          if (loading || saving || answersPending()) throw new Error("Speichere zuerst deine laufenden Änderungen.");
          const agreed = tutorPlanSchema.parse({ ...plan, updatedAt: new Date().toISOString() });
          const saved = await save(state => {
            if (JSON.stringify(state) !== JSON.stringify(workspace)) throw new Error("Der Lernstand hat sich geändert. Lies den aktuellen Tutor erneut.");
            const available = new Set(recommendLearning(state).areas.map(area => area.concept));
            if (agreed.conceptOrder?.some(concept => !available.has(concept))) throw new Error("Die Themenreihenfolge enthält einen Lernbereich außerhalb des aktuellen Lernfokus.");
            return { ...state, tutorPlan: agreed };
          }, "Vereinbarter Lernplan gespeichert");
          if (!saved) throw new Error("Der Lernplan konnte nicht gespeichert werden. Prüfe den Speicherhinweis und lies den aktuellen Tutor erneut.");
          openTutor();
          return { saved: true, revision: revision + 1, plan: agreed };
        },
      },
      {
        name: "search_knowledge", description: "Search saved entries, cards and script chapters and show the results.",
        inputSchema: { type: "object", properties: { query: { type: "string", maxLength: 500 } }, required: ["query"], additionalProperties: false },
        annotations: { readOnlyHint: true, untrustedContentHint: true },
        execute(input: unknown) {
          const { query } = record(input), { workspace, search } = current.current;
          if (typeof query !== "string" || query.length > 500) throw new Error("query must be a string of at most 500 characters");
          search(query);
          const { notes, chapters } = searchAll(workspace, query);
          const scripts = new Map(chapters.map(({ script }) => [script.id, script]));
          return [...notes.map(note => ({ id: note.id, title: note.title, summary: note.summary, type: "note" })), ...[...scripts.values()].map(script => ({ id: script.id, title: script.title, summary: script.summary, type: "script" }))];
        },
      },
      {
        name: "start_note_creation", description: "Open an unsaved note draft for the user to review and save.",
        inputSchema: { type: "object", properties: { title: { type: "string", maxLength: 160 }, content: { type: "string", maxLength: 80000 } }, required: ["title", "content"], additionalProperties: false },
        annotations: { readOnlyHint: false, untrustedContentHint: false },
        execute(input: unknown) {
          const { title, content } = record(input), { editing, draftNote } = current.current;
          if (typeof title !== "string" || typeof content !== "string" || title.length > 160 || content.length > 80000) throw new Error("Invalid note draft");
          if (editing) throw new Error("Please finish the open editor first.");
          draftNote(title, content);
          return { status: "draft_opened", saved: false };
        },
      },
    ];
    for (const tool of tools) { try { void Promise.resolve(host.registerTool(tool, { signal: controller.signal })).catch(() => {}); } catch {} }
    return () => controller.abort();
  }, []);
}
