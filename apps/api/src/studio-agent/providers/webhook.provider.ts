import { createHmac } from 'node:crypto';
import { LlmChatMessage, LlmToolSchema } from './llm-provider.interface';
import { safeParseJsonRecord } from '../studio-agent.utils';

export interface WebhookAgentPayload {
  sessionId: string;
  userId: string;
  message: string;
  history: LlmChatMessage[];
  context: {
    pathname?: string;
    draftId?: string;
    revision?: number;
  };
  mcpUrl: string;
  sessionMcpToken: string;
  tools: LlmToolSchema[];
}

export interface WebhookAgentResponse {
  reply: string;
  draftId?: string;
  revision?: number;
}

export async function invokeWebhookAgent(params: {
  webhookUrl: string;
  webhookSecret?: string;
  payload: WebhookAgentPayload;
  signal?: AbortSignal;
}): Promise<WebhookAgentResponse> {
  const bodyJson = JSON.stringify(params.payload);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.webhookSecret) {
    const sig = createHmac('sha256', params.webhookSecret)
      .update(bodyJson)
      .digest('hex');
    headers['X-Kardo-Signature'] = `sha256=${sig}`;
  }

  const res = await fetch(params.webhookUrl, {
    method: 'POST',
    headers,
    body: bodyJson,
    signal: params.signal,
  });

  const text = await res.text();
  const json = safeParseJsonRecord(text);

  if (!res.ok) {
    const detail =
      (typeof json?.error === 'string' && json.error) ||
      (typeof json?.message === 'string' && json.message) ||
      text.slice(0, 300) ||
      `HTTP ${res.status}`;
    throw new Error(`خطا در فراخوانی وب‌هوک ایجنت (${res.status}): ${detail}`);
  }

  const reply =
    typeof json?.reply === 'string'
      ? json.reply
      : typeof json?.message === 'string'
        ? json.message
        : text;
  return {
    reply: reply || 'پاسخی از ایجنت بیرونی دریافت نشد.',
    ...(typeof json?.draftId === 'string' ? { draftId: json.draftId } : {}),
    ...(typeof json?.revision === 'number' ? { revision: json.revision } : {}),
  };
}
