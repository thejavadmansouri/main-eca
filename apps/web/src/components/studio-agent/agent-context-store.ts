"use client";

import { create } from "zustand";

export type StudioAgentUiMode = "general" | "design";

export interface StudioAgentUiContext {
  pathname: string;
  mode: StudioAgentUiMode;
  draftId: string | null;
  revision: number | null;
  approvalStatus: string | null;
  projectTitle: string | null;
  selectedRowIds: string[];
}

interface AgentContextStoreState extends StudioAgentUiContext {
  setContext: (patch: Partial<StudioAgentUiContext>) => void;
  setMode: (mode: StudioAgentUiMode) => void;
  setSelectedRowIds: (rowIds: string[]) => void;
  clearStudioDraftContext: () => void;
}

export const useAgentContextStore = create<AgentContextStoreState>((set) => ({
  pathname: "",
  mode: "general",
  draftId: null,
  revision: null,
  approvalStatus: null,
  projectTitle: null,
  selectedRowIds: [],
  setContext: (patch) => set((state) => ({ ...state, ...patch })),
  setMode: (mode) => set({ mode }),
  setSelectedRowIds: (selectedRowIds) => set({ selectedRowIds }),
  clearStudioDraftContext: () =>
    set({
      mode: "general",
      draftId: null,
      revision: null,
      approvalStatus: null,
      projectTitle: null,
      selectedRowIds: [],
    }),
}));

export const STUDIO_AGENT_DRAFT_CHANGED_EVENT = "kardo:studio-agent:draft-changed";

export interface StudioAgentDraftChangedDetail {
  draftId: string;
  revision: number;
  studioUrl: string;
  approvalStatus: string;
}

export function dispatchStudioAgentDraftChanged(detail: StudioAgentDraftChangedDetail): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<StudioAgentDraftChangedDetail>(STUDIO_AGENT_DRAFT_CHANGED_EVENT, {
        detail,
      }),
    );
  }
}
