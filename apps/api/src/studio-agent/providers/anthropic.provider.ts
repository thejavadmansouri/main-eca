import {
  LlmChatMessage,
  LlmChatRequest,
  LlmChatResponse,
  LlmProvider,
} from './llm-provider.interface';
import { safeParseJsonRecord } from '../studio-agent.utils';

interface AnthropicApiResponse {
  error?: { message?: string };
  content?: Array<{
    type?: string;
    text?: string;
    id?: string;
    name?: string;
    input?: Record<string, unknown>;
  }>;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

export class AnthropicProvider implements LlmProvider {
  readonly id = 'anthropic';

  constructor(
    private readonly opts: {
      apiKey: string;
      model: string;
      baseUrl?: string;
    },
  ) {}

  private toMessages(messages: LlmChatMessage[]) {
    const out: Array<Record<string, unknown>> = [];
    for (const msg of messages) {
      if (msg.role === 'user') {
        out.push({ role: 'user', content: msg.content });
      } else if (msg.role === 'assistant') {
        const blocks: Array<Record<string, unknown>> = [];
        if (msg.content) blocks.push({ type: 'text', text: msg.content });
        if (msg.toolCalls?.length) {
          for (const tc of msg.toolCalls) {
            blocks.push({
              type: 'tool_use',
              id: tc.id,
              name: tc.name,
              input: tc.arguments ?? {},
            });
          }
        }
        out.push({
          role: 'assistant',
          content: blocks.length ? blocks : msg.content,
        });
      } else if (msg.role === 'tool') {
        out.push({
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: msg.toolCallId,
              content: msg.content,
            },
          ],
        });
      }
    }
    return out;
  }

  async chat(request: LlmChatRequest): Promise<LlmChatResponse> {
    const base = (this.opts.baseUrl || 'https://api.anthropic.com').replace(
      /\/+$/,
      '',
    );
    const url = `${base}/v1/messages`;

    const body = {
      model: this.opts.model,
      max_tokens: 2048,
      system: request.system,
      messages: this.toMessages(request.messages),
      tools: request.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters,
      })),
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.opts.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
      signal: request.signal,
    });

    const rawText = await res.text();
    const payload = safeParseJsonRecord(rawText) as AnthropicApiResponse | null;

    if (!res.ok) {
      const msg =
        payload?.error?.message ||
        rawText.slice(0, 300) ||
        `HTTP ${res.status}`;
      throw new Error(`خطای سرویس Anthropic (${res.status}): ${msg}`);
    }

    const blocks = Array.isArray(payload?.content) ? payload.content : [];
    const textChunks: string[] = [];
    const toolCalls: LlmChatResponse['toolCalls'] = [];

    for (const block of blocks) {
      if (block.type === 'text' && typeof block.text === 'string') {
        textChunks.push(block.text);
      } else if (block.type === 'tool_use' && block.name) {
        toolCalls.push({
          id: String(block.id || `ant_${Date.now()}`),
          name: String(block.name),
          arguments:
            block.input && typeof block.input === 'object' ? block.input : {},
        });
      }
    }

    const u = payload?.usage;
    const inputTokens =
      typeof u?.input_tokens === 'number' ? u.input_tokens : 0;
    const outputTokens =
      typeof u?.output_tokens === 'number' ? u.output_tokens : 0;

    return {
      text: textChunks.join('\n'),
      toolCalls,
      usage: u
        ? {
            inputTokens,
            outputTokens,
            totalTokens: inputTokens + outputTokens,
          }
        : undefined,
    };
  }
}
