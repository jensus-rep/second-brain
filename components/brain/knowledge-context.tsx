"use client";

import { createContext, useContext } from "react";
import type { CardStatusIndex } from "@/lib/brain/card-status";
import type { Workspace } from "@/lib/brain/model";
import type { SaveWorkspace } from "@/lib/brain/use-brain";

/** What entries, their interactive blocks and the views around them may do with the workspace. */
export type KnowledgeApi = {
  workspace: Workspace;
  save: SaveWorkspace;
  saving: boolean;
  guide: (id: string, ids?: string[], pathId?: string) => void;
  /** How far the cards of each entry and folder are. */
  status: CardStatusIndex;
  openNote: (id: string, sequence?: string[]) => void;
  /** Shows an entry with its cards in a sheet, on request with one card opened. */
  previewNote: (id: string, options?: { cardId?: string; sequence?: string[] }) => void;
  /** Starts a card round with the cards of these notes. */
  studyNotes: (noteIds: string[]) => void;
  studyCards: (cardIds: string[]) => void;
  /** Opens a lesson of a course. */
  openLesson: (id: string) => void;
};

export const KnowledgeContext = createContext<KnowledgeApi | null>(null);
export const useKnowledge = () => useContext(KnowledgeContext);
