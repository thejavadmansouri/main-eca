import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CreateAdminRequestDto,
  CreateCorrespondenceDto,
  CreateWorkflowTemplateDto,
  DecideAdminRequestDto,
  RespondReferralDto,
} from './office-automation.dto';

const check = async (cls: any, payload: any) => {
  const dto = plainToInstance(cls, payload);
  return validate(dto, { whitelist: true, forbidNonWhitelisted: true });
};

describe('office-automation DTO validation (Phase 5)', () => {
  it('قالب گردش تأیید معتبر پذیرفته و نوع تأییدکنندهٔ نامعتبر رد می‌شود', async () => {
    expect(
      (
        await check(CreateWorkflowTemplateDto, {
          code: 'GENERAL_REQ',
          name: 'درخواست عمومی',
          steps: [{ stepOrder: 1, title: 'تأیید سرپرست', approverKind: 'SUPERVISOR' }],
        })
      ).length,
    ).toBe(0);

    expect(
      (
        await check(CreateWorkflowTemplateDto, {
          code: 'BAD',
          name: 'نامعتبر',
          steps: [{ stepOrder: 1, title: 'مرحله', approverKind: 'UNKNOWN' }],
        })
      ).length,
    ).toBeGreaterThan(0);
  });

  it('تصمیم درخواست و پاسخ ارجاع دبیرخانه مقادیر مجاز را اعتبارسنجی می‌کنند', async () => {
    expect(
      (await check(DecideAdminRequestDto, { action: 'APPROVE', expectedVersion: 2 })).length,
    ).toBe(0);
    expect((await check(DecideAdminRequestDto, { action: 'MAGIC' })).length).toBeGreaterThan(0);

    expect(
      (await check(CreateAdminRequestDto, { title: 'درخواست خرید', priority: 'URGENT' })).length,
    ).toBe(0);
    expect(
      (
        await check(CreateCorrespondenceDto, {
          direction: 'INCOMING',
          subject: 'نامه رسمی',
          body: 'متن',
          confidentiality: 'CONFIDENTIAL',
        })
      ).length,
    ).toBe(0);
    expect((await check(RespondReferralDto, { status: 'DONE', responseNote: 'انجام شد' })).length).toBe(0);
    expect((await check(RespondReferralDto, { status: 'INVALID' })).length).toBeGreaterThan(0);
  });
});
