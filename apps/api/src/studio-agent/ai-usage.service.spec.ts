/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/require-await */
import { AiUsageService } from './ai-usage.service';

describe('AiUsageService', () => {
  it('computes USD and Toman cost accurately from model price and exchange rate', async () => {
    const mockPrisma: any = {
      aiModelPrice: {
        findUnique: jest.fn(async () => ({
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          inputPer1mUsd: 0.1,
          outputPer1mUsd: 0.4,
          isEstimated: true,
        })),
        findMany: jest.fn(async () => []),
      },
    };
    const mockSettings: any = {
      getEffectiveRuntimeConfig: jest.fn(async () => ({
        usdToTomanRate: 100000,
      })),
    };

    const service = new AiUsageService(mockPrisma, mockSettings);
    const res = await service.computeCost({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      inputTokens: 1_000_000,
      outputTokens: 0,
      exchangeRate: 100_000,
    });

    expect(res.costUsd).toBe(0.1);
    expect(res.costToman).toBe(10_000);
    expect(res.isEstimated).toBe(true);

    const smallCall = await service.computeCost({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      inputTokens: 2_000,
      outputTokens: 500,
      exchangeRate: 100_000,
    });
    // (2000 * 0.1 + 500 * 0.4) / 1e6 = 0.0004 USD -> 40 Toman
    expect(smallCall.costUsd).toBe(0.0004);
    expect(smallCall.costToman).toBe(40);
  });
});
