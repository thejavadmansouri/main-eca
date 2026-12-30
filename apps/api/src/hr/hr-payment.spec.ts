import { postStaffPayment } from './hr-payment';

describe('postStaffPayment', () => {
  const payment = {
    id: 'slip-1',
    accountId: 'bank',
    kind: 'salary' as const,
    amount: 750,
    recovered: 250,
    date: new Date(),
    userId: 'payer',
  };
  function fixture(count = 1) {
    return {
      treasuryAccount: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ type: 'BANK', isActive: true }),
        updateMany: jest.fn().mockResolvedValue({ count }),
      },
      voucher: { create: jest.fn().mockResolvedValue({ id: 'voucher' }) },
      treasuryTransaction: { create: jest.fn() },
    };
  }
  it('balances recovery against payroll expense while withdrawing only net pay', async () => {
    const tx = fixture();
    await postStaffPayment(tx as never, payment);
    const data = tx.voucher.create.mock.calls[0][0].data;
    expect(data.sourceType).toBe('PAYROLL_SALARY');
    expect(data.idempotencyKey).toBe('HR-salary-slip-1');
    expect(data.lines.create).toEqual([
      { account: 'OPERATING_EXPENSE', amount: 1000 },
      { account: 'BANK', amount: -750, treasuryAccountId: 'bank' },
      { account: 'STAFF_ADVANCE', amount: -250 },
    ]);
    expect(tx.treasuryTransaction.create.mock.calls[0][0].data).toMatchObject({
      amount: 750,
      voucherId: 'voucher',
      sourceAccountId: 'bank',
    });
  });
  it('settles zero net without a treasury transaction or an empty voucher', async () => {
    const tx = fixture();
    const zero = { ...payment, accountId: undefined, amount: 0, recovered: 0 };
    expect(await postStaffPayment(tx as never, zero)).toBeNull();
    expect(tx.voucher.create).not.toHaveBeenCalled();
    await postStaffPayment(tx as never, { ...zero, recovered: 250 });
    expect(tx.voucher.create.mock.calls[0][0].data.lines.create).toEqual([
      { account: 'OPERATING_EXPENSE', amount: 250 },
      { account: 'STAFF_ADVANCE', amount: -250 },
    ]);
    expect(tx.treasuryAccount.updateMany).not.toHaveBeenCalled();
    expect(tx.treasuryTransaction.create).not.toHaveBeenCalled();
  });
  it('labels an advance separately and rejects a zero advance', async () => {
    const tx = fixture();
    const advance = { ...payment, kind: 'advance' as const, recovered: 0 };
    await postStaffPayment(tx as never, advance);
    expect(tx.voucher.create.mock.calls[0][0].data.sourceType).toBe(
      'PAYROLL_ADVANCE',
    );
    await expect(
      postStaffPayment(tx as never, { ...advance, amount: 0 }),
    ).rejects.toThrow();
  });
  it('rejects an insufficient balance before posting', async () => {
    const tx = fixture(0);
    await expect(postStaffPayment(tx as never, payment)).rejects.toThrow();
    expect(tx.voucher.create).not.toHaveBeenCalled();
    expect(tx.treasuryTransaction.create).not.toHaveBeenCalled();
  });
  it('requires a specific treasury account before attempting a debit', async () => {
    const tx = fixture();
    await expect(
      postStaffPayment(tx as never, { ...payment, accountId: '' }),
    ).rejects.toThrow();
    expect(tx.treasuryAccount.updateMany).not.toHaveBeenCalled();
  });
});
