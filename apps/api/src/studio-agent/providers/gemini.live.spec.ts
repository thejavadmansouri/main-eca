import { STUDIO_TOOL_DEFINITIONS } from '@warehouse-os/studio-agent-core';
import { GENERAL_TOOL_DEFINITIONS } from '../quick-answers/general-tools';
import { GeminiProvider } from './gemini.provider';

const LIVE_KEY = process.env.GEMINI_LIVE_KEY?.trim();
const describeLive = LIVE_KEY ? describe : describe.skip;

describeLive('GeminiProvider live multi-turn tool call', () => {
  jest.setTimeout(120000);

  it('completes a two-turn functionCall + functionResponse cycle with Gemini 3.5', async () => {
    const provider = new GeminiProvider({
      apiKey: LIVE_KEY!,
      model: 'gemini-3.5-flash-lite',
    });

    const tools = [
      {
        name: 'get_studio_note',
        description: 'Returns a fixed short studio note.',
        parameters: {
          type: 'object',
          properties: {
            topic: { type: 'string' },
          },
          required: ['topic'],
        },
      },
    ];

    const turn1 = await provider.chat({
      system:
        'You must always call the get_studio_note tool first before answering.',
      messages: [
        { role: 'user', content: 'Call get_studio_note with topic="door".' },
      ],
      tools,
    });

    expect(turn1.toolCalls.length).toBeGreaterThan(0);
    expect(turn1.usage?.inputTokens).toBeGreaterThan(0);

    const tc = turn1.toolCalls[0];
    const turn2 = await provider.chat({
      system: 'Summarize the tool result briefly in Persian.',
      messages: [
        { role: 'user', content: 'Call get_studio_note with topic="door".' },
        { role: 'assistant', content: turn1.text, toolCalls: turn1.toolCalls },
        {
          role: 'tool',
          toolCallId: tc.id,
          name: tc.name,
          content: JSON.stringify({ note: 'کد رنگ سفید مات آماده است' }),
        },
      ],
      tools,
    });

    expect(turn2.text.trim().length).toBeGreaterThan(0);
  });

  it('accepts full STUDIO_TOOL_DEFINITIONS + GENERAL_TOOL_DEFINITIONS on gemini-3.5-flash-lite without HTTP 400', async () => {
    const provider = new GeminiProvider({
      apiKey: LIVE_KEY!,
      model: 'gemini-3.5-flash-lite',
    });

    const realTools = [
      ...STUDIO_TOOL_DEFINITIONS.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.jsonSchema,
      })),
      ...GENERAL_TOOL_DEFINITIONS,
    ];

    const resp = await provider.chat({
      system: 'تو دستیار استودیوی طراحی کاردو هستی.',
      messages: [{ role: 'user', content: 'طرح‌های درب موجود رو لیست کن' }],
      tools: realTools,
    });

    expect(resp.text.trim().length > 0 || resp.toolCalls.length > 0).toBe(true);
  });

  it('accepts full STUDIO_TOOL_DEFINITIONS on gemini-3.5-flash (design model) without HTTP 400', async () => {
    const provider = new GeminiProvider({
      apiKey: LIVE_KEY!,
      model: 'gemini-3.5-flash',
      fallbackModel: 'gemini-3.5-flash-lite',
    });

    const studioTools = STUDIO_TOOL_DEFINITIONS.map((t) => ({
      name: t.name,
      description: t.description,
      parameters: t.jsonSchema,
    }));

    const resp = await provider.chat({
      system: 'تو دستیار مهندسی و طراحی استودیوی کاردو هستی.',
      messages: [{ role: 'user', content: 'طرح‌های درب موجود رو لیست کن' }],
      tools: studioTools,
    });

    expect(resp.text.trim().length > 0 || resp.toolCalls.length > 0).toBe(true);
  });
});
