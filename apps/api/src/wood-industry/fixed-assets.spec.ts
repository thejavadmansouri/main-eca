import { accrued, postAsset } from './fixed-assets';

describe('fixed asset ledger', () => {
  it('rounds cumulative depreciation without losing the residual', () => {
    expect([1, 2, 3].map((m) => accrued(1100, 100, m, 3))).toEqual([
      333, 667, 1000,
    ]);
  });
  const asset = {
    id: 'a',
    number: 1,
    cost: 1100,
    residual: 100,
    usefulMonths: 3,
    postedMonths: 1,
    accumulated: 333,
    startedAt: new Date('2020-01-31'),
  };
  function fixture() {
    return {
      $queryRaw: jest.fn(),
      fixedAsset: {
        findUnique: jest.fn().mockResolvedValue(asset),
        update: jest.fn(),
      },
      voucher: { create: jest.fn() },
    };
  }
  it.each(['SCRAP', 'DEPRECIATE'])('balances %s', async (action) => {
    const tx = fixture();
    await postAsset(tx as never, 'admin', 'a', { action, postedMonths: 1 });
    const lines = tx.voucher.create.mock.calls[0][0].data.lines.create;
    expect(
      lines.reduce((n: number, l: { amount: number }) => n + l.amount, 0),
    ).toBe(0);
    expect(tx.fixedAsset.update).toHaveBeenCalled();
  });
  it('rejects a replay of an already posted month', async () => {
    const tx = fixture();
    await expect(
      postAsset(tx as never, 'admin', 'a', {
        action: 'DEPRECIATE',
        postedMonths: 0,
      }),
    ).rejects.toThrow();
    expect(tx.voucher.create).not.toHaveBeenCalled();
  });
});
