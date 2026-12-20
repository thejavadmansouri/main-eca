/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-base-to-string */
import { GeminiProvider } from './gemini.provider';

describe('GeminiProvider', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('sends x-goog-api-key header, preserves thoughtSignature & functionCall.id, and counts thoughtsTokenCount', async () => {
    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    { thought: true, text: 'hidden thinking' },
                    {
                      thoughtSignature: 'sig_abc123',
                      functionCall: {
                        id: 'fc_1',
                        name: 'studio_get_catalog',
                        args: { limit: 5 },
                      },
                    },
                  ],
                },
              },
            ],
            usageMetadata: {
              promptTokenCount: 120,
              candidatesTokenCount: 30,
              thoughtsTokenCount: 45,
              totalTokenCount: 195,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: 'طرح‌های آماده بارگذاری شد.' }],
                },
              },
            ],
            usageMetadata: {
              promptTokenCount: 220,
              candidatesTokenCount: 20,
              thoughtsTokenCount: 10,
              totalTokenCount: 250,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    global.fetch = mockFetch;

    const provider = new GeminiProvider({
      apiKey: 'test-gemini-key',
      model: 'gemini-3.5-flash-lite',
    });

    const first = await provider.chat({
      system: 'system prompt',
      messages: [{ role: 'user', content: 'کاتالوگ رو بیار' }],
      tools: [
        {
          name: 'studio_get_catalog',
          description: 'catalog',
          parameters: {
            type: 'object',
            properties: { limit: { type: 'number' } },
          },
        },
      ],
    });

    expect(first.text).toBe('');
    expect(first.toolCalls).toHaveLength(1);
    expect(first.toolCalls[0].id).toBe('fc_1');
    expect(first.usage).toEqual({
      inputTokens: 120,
      outputTokens: 75,
      thoughtsTokens: 45,
      totalTokens: 195,
    });

    const firstCallUrl = String(mockFetch.mock.calls[0]?.[0] ?? '');
    const firstCallInit = mockFetch.mock.calls[0]?.[1] as RequestInit;
    expect(firstCallUrl).not.toContain('key=');
    expect(
      (firstCallInit.headers as Record<string, string>)['x-goog-api-key'],
    ).toBe('test-gemini-key');

    const second = await provider.chat({
      system: 'system prompt',
      messages: [
        { role: 'user', content: 'کاتالوگ رو بیار' },
        {
          role: 'assistant',
          content: first.text,
          toolCalls: first.toolCalls,
        },
        {
          role: 'tool',
          toolCallId: first.toolCalls[0].id,
          name: first.toolCalls[0].name,
          content: JSON.stringify({ ok: true, count: 2 }),
        },
      ],
      tools: [
        {
          name: 'studio_get_catalog',
          description: 'catalog',
          parameters: {
            type: 'object',
            properties: { limit: { type: 'number' } },
          },
        },
      ],
    });

    expect(second.text).toBe('طرح‌های آماده بارگذاری شد.');
    expect(second.usage).toEqual({
      inputTokens: 220,
      outputTokens: 30,
      thoughtsTokens: 10,
      totalTokens: 250,
    });

    const secondBody = JSON.parse(
      String((mockFetch.mock.calls[1]?.[1] as RequestInit).body),
    ) as {
      contents: Array<{ role: string; parts: Array<Record<string, unknown>> }>;
    };
    expect(secondBody.contents[1].role).toBe('model');
    expect(secondBody.contents[1].parts[1].thoughtSignature).toBe('sig_abc123');
    expect(secondBody.contents[2].role).toBe('user');
    expect(
      (secondBody.contents[2].parts[0].functionResponse as { id?: string }).id,
    ).toBe('fc_1');
  });

  it('retries 503 once on primary model with fallback enabled then falls back to fallbackModel', async () => {
    const prevDelays = GeminiProvider.retryDelaysMs;
    const prevPrimaryTimeout = GeminiProvider.primaryTimeoutWithFallbackMs;
    const prevAttemptTimeout = GeminiProvider.attemptTimeoutMs;
    GeminiProvider.retryDelaysMs = [0, 0];
    GeminiProvider.primaryTimeoutWithFallbackMs = 50;
    GeminiProvider.attemptTimeoutMs = 50;

    const busyRes = () =>
      new Response(JSON.stringify({ error: { message: 'high demand' } }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });

    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce(busyRes())
      .mockResolvedValueOnce(busyRes())
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: 'پاسخ از مدل جایگزین' }] } },
            ],
            usageMetadata: {
              promptTokenCount: 50,
              candidatesTokenCount: 15,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    global.fetch = mockFetch;

    try {
      const provider = new GeminiProvider({
        apiKey: 'test-key',
        model: 'gemini-3.5-flash',
        fallbackModel: 'gemini-3.5-flash-lite',
      });

      const resp = await provider.chat({
        system: 'sys',
        messages: [{ role: 'user', content: 'سلام' }],
        tools: [],
      });

      expect(resp.text).toBe('پاسخ از مدل جایگزین');
      expect(resp.model).toBe('gemini-3.5-flash-lite');
      expect(mockFetch).toHaveBeenCalledTimes(3);
      expect(String(mockFetch.mock.calls[2]?.[0] ?? '')).toContain(
        'gemini-3.5-flash-lite',
      );
    } finally {
      GeminiProvider.retryDelaysMs = prevDelays;
      GeminiProvider.primaryTimeoutWithFallbackMs = prevPrimaryTimeout;
      GeminiProvider.attemptTimeoutMs = prevAttemptTimeout;
    }
  });

  it('falls back immediately when primary model times out', async () => {
    const prevPrimaryTimeout = GeminiProvider.primaryTimeoutWithFallbackMs;
    const prevAttemptTimeout = GeminiProvider.attemptTimeoutMs;
    GeminiProvider.primaryTimeoutWithFallbackMs = 50;
    GeminiProvider.attemptTimeoutMs = 200;

    const mockFetch = jest
      .fn()
      .mockImplementationOnce(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) => {
            init.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'));
            });
          }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: 'پاسخ سریع پس از تایم‌اوت' }] } },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    global.fetch = mockFetch;

    try {
      const provider = new GeminiProvider({
        apiKey: 'test-key',
        model: 'gemini-3.5-flash',
        fallbackModel: 'gemini-3.5-flash-lite',
      });

      const resp = await provider.chat({
        system: 'sys',
        messages: [{ role: 'user', content: 'سلام' }],
        tools: [],
      });

      expect(resp.text).toBe('پاسخ سریع پس از تایم‌اوت');
      expect(resp.model).toBe('gemini-3.5-flash-lite');
      expect(mockFetch).toHaveBeenCalledTimes(2);
    } finally {
      GeminiProvider.primaryTimeoutWithFallbackMs = prevPrimaryTimeout;
      GeminiProvider.attemptTimeoutMs = prevAttemptTimeout;
    }
  });

  it('propagates caller AbortSignal immediately without falling back', async () => {
    const prevPrimaryTimeout = GeminiProvider.primaryTimeoutWithFallbackMs;
    GeminiProvider.primaryTimeoutWithFallbackMs = 500;
    const mockFetch = jest.fn();
    global.fetch = mockFetch;

    try {
      const provider = new GeminiProvider({
        apiKey: 'test-key',
        model: 'gemini-3.5-flash',
        fallbackModel: 'gemini-3.5-flash-lite',
      });
      const callerCtrl = new AbortController();
      callerCtrl.abort();

      await expect(
        provider.chat({
          system: 'sys',
          messages: [{ role: 'user', content: 'سلام' }],
          tools: [],
          signal: callerCtrl.signal,
        }),
      ).rejects.toThrow(/Aborted/i);
      expect(mockFetch).not.toHaveBeenCalled();
    } finally {
      GeminiProvider.primaryTimeoutWithFallbackMs = prevPrimaryTimeout;
    }
  });

  it('does not retry HTTP 400 errors', async () => {
    const mockFetch = jest.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: 'Invalid JSON' } }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    global.fetch = mockFetch;

    const provider = new GeminiProvider({
      apiKey: 'test-key',
      model: 'gemini-3.5-flash',
      fallbackModel: 'gemini-3.5-flash-lite',
    });

    await expect(
      provider.chat({
        system: 'sys',
        messages: [{ role: 'user', content: 'سلام' }],
        tools: [],
      }),
    ).rejects.toThrow(/400/);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
