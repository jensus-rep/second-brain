"use client";

import { createContext, useContext } from "react";
import type { Workspace } from "@/lib/brain/model";

/** What interactive blocks in notes and the Gebiet pages may do with the workspace. */
export type KnowledgeApi = {
  workspace: Workspace;
  openNote: (id: string, sequence?: string[]) => void;
  /** Starts a card round with the cards of these notes. */
  studyNotes: (noteIds: string[]) => void;
};

export const KnowledgeContext = createContext<KnowledgeApi | null>(null);
export const useKnowledge = () => useContext(KnowledgeContext);
