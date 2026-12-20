import {
  LlmChatMessage,
  LlmChatRequest,
  LlmChatResponse,
  LlmProvider,
} from './llm-provider.interface';
import { safeParseJsonRecord } from '../studio-agent.utils';

interface GeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: {
    id?: string;
    name?: string;
    args?: Record<string, unknown>;
  };
  [key: string]: unknown;
}

interface GeminiApiResponse {
  error?: { message?: string };
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    totalTokenCount?: number;
  };
}

const GEMINI_ALLOWED_KEYS = new Set([
  'type',
  'format',
  'description',
  'nullable',
  'enum',
  'properties',
  'required',
  'items',
  'minItems',
  'maxItems',
  'minimum',
  'maximum',
  'minLength',
  'maxLength',
  'pattern',
  'anyOf',
  'title',
  'default',
]);

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

export function cleanGeminiSchema(schema: unknown): unknown {
  if (!isPlainRecord(schema)) return schema;

  const work: Record<string, unknown> = { ...schema };

  if (typeof work.exclusiveMinimum === 'number' && work.minimum === undefined) {
    work.minimum = work.exclusiveMinimum;
  }
  if (typeof work.exclusiveMaximum === 'number' && work.maximum === undefined) {
    work.maximum = work.exclusiveMaximum;
  }

  if ('const' in work) {
    if (typeof work.const === 'string' && work.enum === undefined) {
      work.enum = [work.const];
    }
  }

  if (Array.isArray(work.type)) {
    const typeItems = work.type.filter(
      (t): t is string => typeof t === 'string',
    );
    if (typeItems.includes('null')) {
      work.nullable = true;
    }
    const nonNull = typeItems.find((t) => t !== 'null');
    if (nonNull) {
      work.type = nonNull;
    } else {
      delete work.type;
    }
  } else if (work.type === 'null') {
    work.nullable = true;
    delete work.type;
  }

  if (Array.isArray(work.oneOf) && work.anyOf === undefined) {
    work.anyOf = work.oneOf;
  }

  if (Array.isArray(work.anyOf)) {
    let hadNull = false;
    const nonNullMembers: unknown[] = [];
    for (const member of work.anyOf) {
      if (isPlainRecord(member) && member.type === 'null') {
        hadNull = true;
      } else {
        nonNullMembers.push(member);
      }
    }
    if (hadNull) {
      work.nullable = true;
    }
    if (nonNullMembers.length === 1) {
      const merged = cleanGeminiSchema(nonNullMembers[0]);
      delete work.anyOf;
      if (isPlainRecord(merged)) {
        const parentDesc = work.description;
        const parentNullable = work.nullable;
        const combined: Record<string, unknown> = { ...merged };
        if (typeof parentDesc === 'string') combined.description = parentDesc;
        if (parentNullable === true) combined.nullable = true;
        return cleanGeminiSchema(combined);
      }
    } else if (nonNullMembers.length > 1) {
      work.anyOf = nonNullMembers.map((m) => cleanGeminiSchema(m));
    } else {
      delete work.anyOf;
    }
  }

  const out: Record<string, unknown> = {};

  for (const key of GEMINI_ALLOWED_KEYS) {
    if (!(key in work)) continue;
    const val = work[key];
    if (val === undefined) continue;

    if (key === 'properties' && isPlainRecord(val)) {
      const cleanProps: Record<string, unknown> = {};
      for (const [propName, propSchema] of Object.entries(val)) {
        cleanProps[propName] = cleanGeminiSchema(propSchema);
      }
      out.properties = cleanProps;
    } else if (key === 'items') {
      const itemNode: unknown = Array.isArray(val)
        ? (val as unknown[])[0]
        : val;
      if (itemNode !== undefined) {
        out.items = cleanGeminiSchema(itemNode);
      }
    } else if (key === 'enum' && Array.isArray(val)) {
      const strEnum = val.filter(
        (item): item is string => typeof item === 'string',
      );
      if (strEnum.length > 0) {
        out.enum = strEnum;
      }
    } else if (key === 'required' && Array.isArray(val)) {
      // Defer until after properties is processed
      out.required = val;
    } else {
      out[key] = val;
    }
  }

  if (isPlainRecord(out.properties)) {
    if (!out.type) {
      out.type = 'object';
    }
    if (Array.isArray(out.required)) {
      const propKeys = new Set(Object.keys(out.properties));
      const filteredReq = out.required.filter(
        (r): r is string => typeof r === 'string' && propKeys.has(r),
      );
      if (filteredReq.length > 0) {
        out.required = filteredReq;
      } else {
        delete out.required;
      }
    }
  } else {
    delete out.required;
  }

  return out;
}

const RETRYABLE_STATUSES = new Set([429, 500, 503]);

export class GeminiProvider implements LlmProvider {
  readonly id = 'gemini';
  static retryDelaysMs = [800, 1600];
  static primaryTimeoutWithFallbackMs = 45_000;
  static attemptTimeoutMs = 90_000;

  constructor(
    private readonly opts: {
      apiKey: string;
      model: string;
      fallbackModel?: string;
      baseUrl?: string;
    },
  ) {}

  private async sleepWithAbort(
    ms: number,
    signal?: AbortSignal,
  ): Promise<void> {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (ms <= 0) return;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  private async requestOnce(
    model: string,
    body: Record<string, unknown>,
    signal?: AbortSignal,
    timeoutMs: number = GeminiProvider.attemptTimeoutMs,
  ): Promise<
    | { timedOut: true }
    | {
        timedOut: false;
        res: Response;
        rawText: string;
        payload: GeminiApiResponse | null;
      }
  > {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const base = (
      this.opts.baseUrl || 'https://generativelanguage.googleapis.com/v1beta'
    ).replace(/\/+$/, '');
    const url = `${base}/models/${encodeURIComponent(model)}:generateContent`;

    const ctrl = new AbortController();
    let timedOut = false;

    const onCallerAbort = () => {
      ctrl.abort();
    };
    signal?.addEventListener('abort', onCallerAbort, { once: true });

    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.opts.apiKey,
        },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });

      const rawText = await res.text();
      const payload = safeParseJsonRecord(rawText) as GeminiApiResponse | null;
      return { timedOut: false, res, rawText, payload };
    } catch (err: unknown) {
      if (signal?.aborted) {
        throw err;
      }
      if (timedOut) {
        return { timedOut: true };
      }
      throw err;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onCallerAbort);
    }
  }

  private toContents(messages: LlmChatMessage[]) {
    const contents: Array<Record<string, unknown>> = [];
    for (const msg of messages) {
      if (msg.role === 'user') {
        contents.push({ role: 'user', parts: [{ text: msg.content }] });
      } else if (msg.role === 'assistant') {
        const rawParts = msg.toolCalls?.[0]?.providerMeta?.rawParts;
        if (Array.isArray(rawParts) && rawParts.length > 0) {
          contents.push({
            role: 'model',
            parts: rawParts as Array<Record<string, unknown>>,
          });
        } else {
          const parts: Array<Record<string, unknown>> = [];
          if (msg.content) parts.push({ text: msg.content });
          if (msg.toolCalls?.length) {
            for (const tc of msg.toolCalls) {
              parts.push({
                functionCall: {
                  id: tc.id,
                  name: tc.name,
                  args: tc.arguments ?? {},
                },
              });
            }
          }
          contents.push({
            role: 'model',
            parts: parts.length ? parts : [{ text: '' }],
          });
        }
      } else if (msg.role === 'tool') {
        const parsedResp = safeParseJsonRecord(msg.content) ?? {
          result: msg.content,
        };
        const fnResp: Record<string, unknown> = {
          name: msg.name,
          response: parsedResp,
        };
        if (msg.toolCallId) {
          fnResp.id = msg.toolCallId;
        }
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: fnResp,
            },
          ],
        });
      }
    }
    return contents;
  }

  async chat(request: LlmChatRequest): Promise<LlmChatResponse> {
    const body = {
      systemInstruction: { parts: [{ text: request.system }] },
      contents: this.toContents(request.messages),
      tools: [
        {
          functionDeclarations: request.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: cleanGeminiSchema(t.parameters),
          })),
        },
      ],
      generationConfig: {
        temperature: 0.2,
      },
    };

    const hasFallback = Boolean(
      this.opts.fallbackModel && this.opts.fallbackModel !== this.opts.model,
    );
    const primaryTimeout = hasFallback
      ? GeminiProvider.primaryTimeoutWithFallbackMs
      : GeminiProvider.attemptTimeoutMs;

    let servedModel = this.opts.model;
    let attemptResult = await this.requestOnce(
      servedModel,
      body,
      request.signal,
      primaryTimeout,
    );

    const maxRetries = hasFallback
      ? Math.min(1, GeminiProvider.retryDelaysMs.length)
      : GeminiProvider.retryDelaysMs.length;

    for (let i = 0; i < maxRetries; i++) {
      if (
        attemptResult.timedOut ||
        !RETRYABLE_STATUSES.has(attemptResult.res.status)
      ) {
        break;
      }
      await this.sleepWithAbort(
        GeminiProvider.retryDelaysMs[i] ?? 800,
        request.signal,
      );
      attemptResult = await this.requestOnce(
        servedModel,
        body,
        request.signal,
        primaryTimeout,
      );
    }

    if (
      hasFallback &&
      this.opts.fallbackModel &&
      (attemptResult.timedOut ||
        RETRYABLE_STATUSES.has(attemptResult.res.status))
    ) {
      servedModel = this.opts.fallbackModel;
      attemptResult = await this.requestOnce(
        servedModel,
        body,
        request.signal,
        GeminiProvider.attemptTimeoutMs,
      );
    }

    if (attemptResult.timedOut) {
      throw new Error(
        'پاسخ سرویس Gemini بیش از حد طول کشید؛ لطفاً دوباره تلاش کنید.',
      );
    }

    const { res, rawText, payload } = attemptResult;

    if (!res.ok) {
      if (res.status === 503 || res.status === 429) {
        throw new Error(
          `سرویس Gemini در حال حاضر شلوغ است (خطای موقت ${res.status})؛ چند ثانیه دیگر دوباره تلاش کنید.`,
        );
      }
      const msg =
        payload?.error?.message ||
        rawText.slice(0, 300) ||
        `HTTP ${res.status}`;
      throw new Error(`خطای سرویس Gemini (${res.status}): ${msg}`);
    }

    const parts = payload?.candidates?.[0]?.content?.parts ?? [];
    const textChunks: string[] = [];
    const toolCalls: LlmChatResponse['toolCalls'] = [];

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part) continue;
      if (typeof part.text === 'string' && part.text && !part.thought) {
        textChunks.push(part.text);
      }
      if (part.functionCall?.name) {
        const callId =
          typeof part.functionCall.id === 'string' && part.functionCall.id
            ? part.functionCall.id
            : `gem_${Date.now()}_${i}`;
        toolCalls.push({
          id: callId,
          name: String(part.functionCall.name),
          arguments:
            part.functionCall.args && typeof part.functionCall.args === 'object'
              ? part.functionCall.args
              : {},
          ...(toolCalls.length === 0
            ? { providerMeta: { rawParts: parts } }
            : {}),
        });
      }
    }

    const um = payload?.usageMetadata;
    const inputTokens =
      typeof um?.promptTokenCount === 'number' ? um.promptTokenCount : 0;
    const candidatesTokens =
      typeof um?.candidatesTokenCount === 'number'
        ? um.candidatesTokenCount
        : 0;
    const thoughtsTokens =
      typeof um?.thoughtsTokenCount === 'number' ? um.thoughtsTokenCount : 0;
    const outputTokens = candidatesTokens + thoughtsTokens;
    const totalTokens =
      typeof um?.totalTokenCount === 'number'
        ? um.totalTokenCount
        : inputTokens + outputTokens;

    return {
      text: textChunks.join('\n'),
      toolCalls,
      model: servedModel,
      usage: um
        ? {
            inputTokens,
            outputTokens,
            thoughtsTokens,
            totalTokens,
          }
        : undefined,
    };
  }
}
