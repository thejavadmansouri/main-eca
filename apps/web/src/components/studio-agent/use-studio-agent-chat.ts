"use client";

import * as React from "react";
import { apiFetch, apiUrl } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import {
  dispatchStudioAgentDraftChanged,
  useAgentContextStore,
} from "./agent-context-store";

export interface StudioAgentStatus {
  enabled: boolean;
  provider: string;
  model: string | null;
  designModel?: string | null;
  source?: "db" | "env";
  configured: boolean;
  telegramEnabled: boolean;
  mcpEndpointPath: string;
  quickAnswersEnabled?: boolean;
}

export interface StudioAgentToolTrace {
  tool: string;
  titleFa: string;
  status: "running" | "done" | "error";
  summary?: string;
}

export interface StudioAgentAnswerMeta {
  source: "quick_answer" | "ai" | "webhook";
  intent?: string;
  provider?: string;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  costToman?: number;
}

export interface StudioAgentChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools?: StudioAgentToolTrace[];
  meta?: StudioAgentAnswerMeta;
  draftId?: string;
  studioUrl?: string;
  isError?: boolean;
  createdAt: string;
}

export type ParsedSseEvent = {
  event: string;
  data: Record<string, unknown>;
};

/**
 * پارس جریانی رویدادهای SSE بدون وابستگی به EventSource (برای پشتیبانی از هدر Authorization)
 */
export function parseSseChunk(
  chunk: string,
  carry: string,
): { events: ParsedSseEvent[]; rest: string } {
  const combined = (carry + chunk).replace(/\r\n/g, "\n");
  const blocks = combined.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: ParsedSseEvent[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) continue;
    const rawJson = dataLines.join("\n");
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      events.push({ event: eventName, data: parsed });
    } catch {
      events.push({ event: eventName, data: { raw: rawJson } });
    }
  }

  return { events, rest };
}

export function useStudioAgentChat(pathname: string) {
  const [status, setStatus] = React.useState<StudioAgentStatus | null>(null);
  const [statusLoading, setStatusLoading] = React.useState(true);
  const [messages, setMessages] = React.useState<StudioAgentChatMessage[]>([]);
  const [sessionId, setSessionId] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);

  const abortRef = React.useRef<AbortController | null>(null);

  const refreshStatus = React.useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await apiFetch<StudioAgentStatus>("/studio-agent/status");
      setStatus(res);
    } catch {
      setStatus({
        enabled: false,
        provider: "disabled",
        model: null,
        configured: false,
        telegramEnabled: false,
        mcpEndpointPath: "/mcp",
        quickAnswersEnabled: true,
      });
    } finally {
      setStatusLoading(false);
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    apiFetch<StudioAgentStatus>("/studio-agent/status")
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch(() => {
        if (active) {
          setStatus({
            enabled: false,
            provider: "disabled",
            model: null,
            configured: false,
            telegramEnabled: false,
            mcpEndpointPath: "/mcp",
            quickAnswersEnabled: true,
          });
        }
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const stopGeneration = React.useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
  }, []);

  const clearSession = React.useCallback(async () => {
    const curId = sessionId;
    setMessages([]);
    setSessionId(null);
    if (curId) {
      try {
        await apiFetch(`/studio-agent/sessions/${encodeURIComponent(curId)}`, {
          method: "DELETE",
        });
      } catch {
        // ignore missing session
      }
    }
  }, [sessionId]);

  const sendMessage = React.useCallback(
    async (
      rawText: string,
      options?: { modeOverride?: "general" | "design" | "project_brief" },
    ) => {
      const text = rawText.trim();
      if (!text || sending) return;

      const userMsg: StudioAgentChatMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        content: text,
        createdAt: new Date().toISOString(),
      };
      const assistantId = `a-${Date.now() + 1}`;
      const placeholderAssistant: StudioAgentChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        tools: [],
        createdAt: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, userMsg, placeholderAssistant]);
      setSending(true);

      const controller = new AbortController();
      abortRef.current = controller;

      const ctx = useAgentContextStore.getState();
      const token = useAuthStore.getState().token;
      const resolvedMode = options?.modeOverride ?? ctx.mode ?? "general";

      try {
        const res = await fetch(`${apiUrl()}/studio-agent/chat`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            ...(sessionId ? { sessionId } : {}),
            message: text,
            context: {
              pathname: pathname || ctx.pathname,
              mode: resolvedMode,
              ...(ctx.draftId ? { draftId: ctx.draftId } : {}),
              ...(ctx.revision ? { revision: ctx.revision } : {}),
              ...(ctx.selectedRowIds.length
                ? { selectedRowIds: ctx.selectedRowIds }
                : {}),
            },
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          const errText = await res.text().catch(() => "");
          throw new Error(errText || `خطای ارتباط با دستیار (${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let carry = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          const parsed = parseSseChunk(chunk, carry);
          carry = parsed.rest;

          for (const ev of parsed.events) {
            const d = ev.data;
            const evType = String(d.type ?? ev.event);

            if (evType === "session" && typeof d.sessionId === "string") {
              setSessionId(d.sessionId);
            } else if (evType === "tool_start") {
              const toolName = String(d.tool ?? "");
              const titleFa = String(d.titleFa ?? toolName);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        tools: [
                          ...(m.tools ?? []),
                          { tool: toolName, titleFa, status: "running" },
                        ],
                      }
                    : m,
                ),
              );
            } else if (evType === "tool_result") {
              const toolName = String(d.tool ?? "");
              const ok = Boolean(d.ok);
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id !== assistantId) return m;
                  const nextTools = [...(m.tools ?? [])];
                  for (let i = nextTools.length - 1; i >= 0; i--) {
                    if (nextTools[i]?.tool === toolName && nextTools[i]?.status === "running") {
                      nextTools[i] = {
                        ...nextTools[i]!,
                        status: ok ? "done" : "error",
                      };
                      break;
                    }
                  }
                  return { ...m, tools: nextTools };
                }),
              );
            } else if (evType === "draft_changed" && typeof d.draftId === "string") {
              const detail = {
                draftId: d.draftId,
                revision: Number(d.revision ?? 1),
                studioUrl: String(
                  d.studioUrl ??
                    `/admin/wood-industry/studio-preview?draftId=${encodeURIComponent(d.draftId)}`,
                ),
                approvalStatus: String(d.approvalStatus ?? "DRAFT"),
              };
              dispatchStudioAgentDraftChanged(detail);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        draftId: detail.draftId,
                        studioUrl: `/admin/wood-industry/studio-preview?draftId=${encodeURIComponent(detail.draftId)}`,
                      }
                    : m,
                ),
              );
            } else if (evType === "message" && typeof d.text === "string") {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, content: d.text as string } : m)),
              );
            } else if (evType === "answer_meta") {
              const meta: StudioAgentAnswerMeta = {
                source:
                  d.source === "quick_answer" || d.source === "webhook"
                    ? d.source
                    : "ai",
                intent: typeof d.intent === "string" ? d.intent : undefined,
                provider: typeof d.provider === "string" ? d.provider : undefined,
                model: typeof d.model === "string" ? d.model : undefined,
                inputTokens:
                  typeof d.inputTokens === "number" ? d.inputTokens : undefined,
                outputTokens:
                  typeof d.outputTokens === "number" ? d.outputTokens : undefined,
                costUsd: typeof d.costUsd === "number" ? d.costUsd : undefined,
                costToman:
                  typeof d.costToman === "number" ? d.costToman : undefined,
              };
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, meta } : m)),
              );
            } else if (evType === "error" && typeof d.message === "string") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: d.message as string, isError: true }
                    : m,
                ),
              );
            } else if (evType === "done" && typeof d.reply === "string") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId && !m.content
                    ? { ...m, content: d.reply as string }
                    : m,
                ),
              );
            }
          }
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          const msg = err?.message || "خطا در برقراری ارتباط با دستیار طراحی";
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: msg, isError: true } : m,
            ),
          );
        }
      } finally {
        abortRef.current = null;
        setSending(false);
      }
    },
    [pathname, sending, sessionId],
  );

  return {
    status,
    statusLoading,
    refreshStatus,
    messages,
    sending,
    sessionId,
    sendMessage,
    stopGeneration,
    clearSession,
  };
}
