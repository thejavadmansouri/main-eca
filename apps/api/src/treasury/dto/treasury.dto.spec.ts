import { ValidationPipe } from '@nestjs/common';

import {
  BounceChequeDto,
  ClearChequeDto,
  CreateTreasuryAccountDto,
  DepositChequeDto,
  EndorseChequeDto,
  RegisterChequeDto,
  TransferFundsDto,
  UpdateSayadStatusDto,
  UpdateTreasuryAccountDto,
} from './treasury.dto';

/**
 * همان تنظیمات پایپ سراسری `main.ts`.
 *
 * با `whitelist + forbidNonWhitelisted` هر فیلد بدون decorator کل درخواست را
 * ۴۰۰ می‌کند؛ این تست جلوی تکرارِ رگرسیونِ «همهٔ اکشن‌های چک از کار افتاده» را
 * می‌گیرد.
 */
const pipe = new ValidationPipe({
  whitelist: true,
  transform: true,
  forbidNonWhitelisted: true,
});

const ACCOUNT_A = '11111111-1111-4111-8111-111111111111';
const ACCOUNT_B = '22222222-2222-4222-8222-222222222222';

async function validate<T>(
  metatype: new () => T,
  body: Record<string, unknown>,
): Promise<T> {
  return (await pipe.transform(body, { metatype, type: 'body' })) as T;
}

async function expectRejected(
  metatype: new () => unknown,
  body: Record<string, unknown>,
): Promise<void> {
  await expect(validate(metatype, body)).rejects.toMatchObject({ status: 400 });
}

describe('Treasury DTO validation (global ValidationPipe)', () => {
  describe('پذیرش payloadهای واقعی رابط کاربری', () => {
    it('CreateTreasuryAccountDto', async () => {
      const out = await validate(CreateTreasuryAccountDto, {
        name: 'بانک ملت - جاری',
        type: 'BANK',
        accountNumber: '1234567890',
        iban: 'ir062960000000100324200001',
        bankName: 'ملت',
        branchName: 'شعبه مرکزی',
        balance: 50000000,
        posTerminalId: 'P1',
        notes: 'حساب اصلی',
      });
      expect(out.iban).toBe('IR062960000000100324200001');
      expect(out.balance).toBe(50000000);
    });

    it('UpdateTreasuryAccountDto', async () => {
      const out = await validate(UpdateTreasuryAccountDto, {
        name: 'صندوق مرکزی',
        isActive: true,
        notes: 'به‌روزرسانی',
      });
      expect(out.name).toBe('صندوق مرکزی');
    });

    it('RegisterChequeDto', async () => {
      const out = await validate(RegisterChequeDto, {
        number: '123456',
        sayadId: '1234567890123456',
        chequeType: 'RECEIVABLE',
        amount: 25000000,
        bankName: 'بانک صادرات',
        branch: 'شعبه ونک',
        holderName: 'علی رضایی',
        drawerNationalId: '0012345678',
        dueDate: '2026-12-20T00:00:00.000Z',
        note: 'چک مشتری',
      });
      expect(out.number).toBe('123456');
      expect(out.amount).toBe(25000000);
    });

    it('RegisterChequeDto با فیلدهای اختیاریِ خالیِ فرم', async () => {
      const out = await validate(RegisterChequeDto, {
        number: '123456',
        sayadId: '',
        chequeType: 'RECEIVABLE',
        amount: 25000000,
        bankName: 'بانک صادرات',
        branch: '',
        holderName: '',
        drawerNationalId: '',
        dueDate: '2026-12-20T00:00:00.000Z',
        note: '',
      });
      expect(out.number).toBe('123456');
      expect(out.sayadId).toBeUndefined();
      expect(out.branch).toBeUndefined();
    });

    it('DepositChequeDto', async () => {
      const out = await validate(DepositChequeDto, {
        targetAccountId: ACCOUNT_A,
        depositDate: '2026-12-05T00:00:00.000Z',
      });
      expect(out.targetAccountId).toBe(ACCOUNT_A);
    });

    it('ClearChequeDto خالی هم معتبر است', async () => {
      const out = await validate(ClearChequeDto, {});
      expect(out).toEqual({});
    });

    it('BounceChequeDto و EndorseChequeDto', async () => {
      const bounce = await validate(BounceChequeDto, {
        bounceReason: 'کسر موجودی',
        bouncedDate: '2026-12-21T00:00:00.000Z',
      });
      expect(bounce.bounceReason).toBe('کسر موجودی');

      const endorse = await validate(EndorseChequeDto, {
        endorsedTo: 'تأمین‌کنندهٔ رنگ',
        endorsedDate: '2026-12-10T00:00:00.000Z',
        note: 'خرج شد',
      });
      expect(endorse.endorsedTo).toBe('تأمین‌کنندهٔ رنگ');
    });

    it('TransferFundsDto', async () => {
      const out = await validate(TransferFundsDto, {
        sourceAccountId: ACCOUNT_A,
        targetAccountId: ACCOUNT_B,
        amount: 5000000,
        trackingCode: 'TRX-1',
        description: 'تأمین وجه صندوق',
      });
      expect(out.amount).toBe(5000000);
    });
  });

  describe('رد payloadهای نامعتبر', () => {
    it('مبلغ صفر یا منفی', async () => {
      await expectRejected(RegisterChequeDto, {
        number: '1',
        amount: 0,
        bankName: 'ملت',
        dueDate: '2026-12-20',
      });
      await expectRejected(TransferFundsDto, {
        sourceAccountId: ACCOUNT_A,
        targetAccountId: ACCOUNT_B,
        amount: -1000,
        description: 'انتقال',
      });
    });

    it('شناسهٔ حساب نامعتبر', async () => {
      await expectRejected(DepositChequeDto, { targetAccountId: 'acc-1' });
      await expectRejected(TransferFundsDto, {
        sourceAccountId: 'acc-1',
        targetAccountId: ACCOUNT_B,
        amount: 1000,
        description: 'انتقال',
      });
    });

    it('نوع چک و نوع حساب نامعتبر', async () => {
      await expectRejected(RegisterChequeDto, {
        number: '1',
        chequeType: 'FOO',
        amount: 1000,
        bankName: 'ملت',
        dueDate: '2026-12-20',
      });
      await expectRejected(CreateTreasuryAccountDto, {
        name: 'حساب',
        type: 'FOO',
      });
    });

    it('تاریخ نامعتبر و شناسهٔ صیادی غیر ۱۶ رقمی', async () => {
      await expectRejected(RegisterChequeDto, {
        number: '1',
        amount: 1000,
        bankName: 'ملت',
        dueDate: 'not-a-date',
      });
      await expectRejected(RegisterChequeDto, {
        number: '1',
        sayadId: '123',
        amount: 1000,
        bankName: 'ملت',
        dueDate: '2026-12-20',
      });
    });

    it('شبا و موجودی منفی', async () => {
      await expectRejected(CreateTreasuryAccountDto, {
        name: 'حساب',
        type: 'BANK',
        iban: 'IR123',
      });
      await expectRejected(CreateTreasuryAccountDto, {
        name: 'حساب',
        type: 'BANK',
        balance: -1,
      });
    });

    it('شرح خالی در انتقال', async () => {
      await expectRejected(TransferFundsDto, {
        sourceAccountId: ACCOUNT_A,
        targetAccountId: ACCOUNT_B,
        amount: 1000,
        description: '',
      });
    });

    it('مبالغ اعشاری در DTOهای خزانه رد می‌شوند (#60)', async () => {
      await expectRejected(CreateTreasuryAccountDto, {
        name: 'حساب',
        type: 'BANK',
        balance: 100.5,
      });
      await expectRejected(RegisterChequeDto, {
        number: '1',
        amount: 1000.25,
        bankName: 'ملت',
        dueDate: '2026-12-20',
      });
      await expectRejected(TransferFundsDto, {
        sourceAccountId: ACCOUNT_A,
        targetAccountId: ACCOUNT_B,
        amount: 500.75,
        description: 'انتقال اعشاری',
      });
    });

    it('UpdateSayadStatusDto وضعیت و شناسه ۱۶ رقمی صیادی را اعتبارسنجی می‌کند', async () => {
      const ok = await validate(UpdateSayadStatusDto, {
        sayadStatus: 'CONFIRMED',
        sayadId: '1234567890123456',
      });
      expect(ok.sayadStatus).toBe('CONFIRMED');
      expect(ok.sayadId).toBe('1234567890123456');

      await expectRejected(UpdateSayadStatusDto, {
        sayadStatus: 'INVALID_STATUS',
      });
      await expectRejected(UpdateSayadStatusDto, {
        sayadStatus: 'REGISTERED',
        sayadId: '12345',
      });
      // 15-digit, 17-digit, and non-numeric Sayad IDs must all fail /^\d{16}$/
      for (const badSayad of ['123456789012345', '12345678901234567', '123456789012345a']) {
        await expectRejected(RegisterChequeDto, {
          number: '1',
          sayadId: badSayad,
          amount: 1000,
          bankName: 'ملت',
          dueDate: '2026-12-20',
        });
        await expectRejected(UpdateSayadStatusDto, {
          sayadStatus: 'REGISTERED',
          sayadId: badSayad,
        });
      }
    });
  });
});
