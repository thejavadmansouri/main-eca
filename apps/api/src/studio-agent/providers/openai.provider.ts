import {
  LlmChatMessage,
  LlmChatRequest,
  LlmChatResponse,
  LlmProvider,
} from './llm-provider.interface';
import { safeParseJsonRecord } from '../studio-agent.utils';

interface OpenAiApiResponse {
  error?: { message?: string };
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: Array<{
        id?: string;
        function?: {
          name?: string;
          arguments?: string | Record<string, unknown>;
        };
      }>;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

export class OpenAiCompatibleProvider implements LlmProvider {
  readonly id: string;

  constructor(
    private readonly opts: {
      id?: string;
      baseUrl: string;
      apiKey?: string;
      model: string;
    },
  ) {
    this.id = opts.id ?? 'openai';
  }

  private toApiMessages(system: string, messages: LlmChatMessage[]) {
    const out: Array<Record<string, unknown>> = [
      { role: 'system', content: system },
    ];
    for (const msg of messages) {
      if (msg.role === 'user') {
        out.push({ role: 'user', content: msg.content });
      } else if (msg.role === 'assistant') {
        const entry: Record<string, unknown> = {
          role: 'assistant',
          content: msg.content || null,
        };
        if (msg.toolCalls?.length) {
          entry.tool_calls = msg.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function',
            function: {
              name: tc.name,
              arguments: JSON.stringify(tc.arguments ?? {}),
            },
          }));
        }
        out.push(entry);
      } else if (msg.role === 'tool') {
        out.push({
          role: 'tool',
          tool_call_id: msg.toolCallId,
          content: msg.content,
        });
      }
    }
    return out;
  }

  async chat(request: LlmChatRequest): Promise<LlmChatResponse> {
    const base = this.opts.baseUrl.replace(/\/+$/, '');
    const url = `${base}/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.opts.apiKey) {
      headers.Authorization = `Bearer ${this.opts.apiKey}`;
    }

    const body = {
      model: this.opts.model,
      messages: this.toApiMessages(request.system, request.messages),
      tools: request.tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      })),
      tool_choice: 'auto',
      temperature: 0.2,
    };

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: request.signal,
    });

    const rawText = await res.text();
    const payload = safeParseJsonRecord(rawText) as OpenAiApiResponse | null;

    if (!res.ok) {
      const msg =
        payload?.error?.message ||
        rawText.slice(0, 300) ||
        `HTTP ${res.status}`;
      throw new Error(`خطای سرویس OpenAI-compatible (${res.status}): ${msg}`);
    }

    const choice = payload?.choices?.[0]?.message;
    const text = typeof choice?.content === 'string' ? choice.content : '';
    const rawToolCalls = Array.isArray(choice?.tool_calls)
      ? choice.tool_calls
      : [];
    const toolCalls = rawToolCalls.map((tc, idx) => {
      let args: Record<string, unknown> = {};
      const argStr = tc.function?.arguments;
      if (typeof argStr === 'string' && argStr.trim()) {
        args = safeParseJsonRecord(argStr) ?? {};
      } else if (argStr && typeof argStr === 'object') {
        args = argStr;
      }
      return {
        id: String(tc.id || `call_${Date.now()}_${idx}`),
        name: String(tc.function?.name || ''),
        arguments: args,
      };
    });

    const u = payload?.usage;
    const inputTokens =
      typeof u?.prompt_tokens === 'number' ? u.prompt_tokens : 0;
    const outputTokens =
      typeof u?.completion_tokens === 'number' ? u.completion_tokens : 0;
    const totalTokens =
      typeof u?.total_tokens === 'number'
        ? u.total_tokens
        : inputTokens + outputTokens;

    return {
      text,
      toolCalls,
      usage: u ? { inputTokens, outputTokens, totalTokens } : undefined,
    };
  }
}
