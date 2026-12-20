/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-base-to-string, @typescript-eslint/require-await */
import { BadRequestException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { StudioVoiceService } from './studio-voice.service';

describe('StudioVoiceService', () => {
  const originalFetch = global.fetch;
  const actor = { userId: 'u-1', role: Role.ADMIN };

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function buildService() {
    const aiSettings: any = {
      getEffectiveRuntimeConfig: jest.fn(async () => ({
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        apiKey: 'secret-gemini-key',
        usdToTomanRate: 100000,
        monthlyBudgetToman: null,
      })),
    };
    const aiUsage: any = {
      isOverBudget: jest.fn(async () => ({
        over: false,
        spentToman: 0,
        budgetToman: null,
      })),
      computeCost: jest.fn(async () => ({
        costUsd: 0.0005,
        costToman: 50,
        isEstimated: true,
      })),
      record: jest.fn(async () => undefined),
    };
    return {
      service: new StudioVoiceService(aiSettings, aiUsage),
      aiUsage,
    };
  }

  it('transcribes audio via Gemini inlineData using x-goog-api-key, normalizes MIME, and logs usage', async () => {
    const mockFetch = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: 'شش درب شیکر سفید ۴۰ در ۷۲ سانت بساز' }],
              },
            },
          ],
          usageMetadata: {
            promptTokenCount: 400,
            candidatesTokenCount: 25,
            thoughtsTokenCount: 0,
            totalTokenCount: 425,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    global.fetch = mockFetch;

    const { service, aiUsage } = buildService();
    const fakeFile = {
      originalname: 'voice.webm',
      mimetype: 'audio/webm;codecs=opus',
      size: 16,
      buffer: Buffer.from('fake-audio-bytes'),
    } as Express.Multer.File;

    const res = await service.transcribeAudio(fakeFile, actor, 'draft-77');
    expect(res.text).toBe('شش درب شیکر سفید ۴۰ در ۷۲ سانت بساز');
    expect(res.costToman).toBe(50);

    const url = String(mockFetch.mock.calls[0]?.[0] ?? '');
    const init = mockFetch.mock.calls[0]?.[1] as RequestInit;
    expect(url).not.toContain('key=');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'secret-gemini-key',
    );
    const body = JSON.parse(String(init.body));
    expect(body.contents[0].parts[1].inlineData.mimeType).toBe('audio/webm');

    expect(aiUsage.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u-1',
        draftId: 'draft-77',
        intent: 'voice_transcribe',
        costToman: 50,
        ok: true,
      }),
    );
  });

  it('rejects empty buffers and unsupported MIME types', async () => {
    const { service } = buildService();
    await expect(service.transcribeAudio(undefined, actor)).rejects.toThrow(
      BadRequestException,
    );

    const badMime = {
      originalname: 'doc.pdf',
      mimetype: 'application/pdf',
      size: 10,
      buffer: Buffer.from('pdf'),
    } as Express.Multer.File;
    await expect(service.transcribeAudio(badMime, actor)).rejects.toThrow(
      BadRequestException,
    );
  });
});
