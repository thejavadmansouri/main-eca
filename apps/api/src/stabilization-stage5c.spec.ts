import { BadRequestException } from '@nestjs/common';
import { OfficeAutomationService } from './office-automation/office-automation.service';

describe('Stage 5C Stabilization — Office Resubmit FormData Validation (Red → Green)', () => {
  it('STAB-50: resubmitRequest throws 400 BadRequest when a required template field is blank or missing', async () => {
    const prisma: any = {
      adminRequest: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'req-ret-1',
          requesterUserId: 'u-worker',
          status: 'RETURNED',
          currentStepOrder: 1,
          version: 2,
          formData: { machineCode: 'CNC-1', reason: 'تیغه کند شده' },
          template: {
            id: 'tpl-1',
            fieldSchema: [
              { key: 'machineCode', label: 'کد دستگاه', type: 'text', required: true },
              { key: 'reason', label: 'علت نیاز', type: 'text', required: true },
            ],
          },
          steps: [{ id: 'st-1', stepOrder: 1, approverUserId: 'u-mgr', status: 'RETURNED' }],
        }),
        update: jest.fn().mockResolvedValue({ id: 'req-ret-1', version: 3 }),
      },
      adminRequestStep: { update: jest.fn().mockResolvedValue({}) },
      adminRequestHistory: { create: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };

    const service = new OfficeAutomationService(prisma);

    await expect(
      service.resubmitRequest(
        { userId: 'u-worker', role: 'STAFF', permissions: [] },
        'req-ret-1',
        {
          title: 'تعمیر فوری',
          formData: { machineCode: 'CNC-1', reason: '   ' },
        },
      ),
    ).rejects.toThrow(BadRequestException);

    // وقتی فیلد اجباری تکمیل باشد، ارسال مجدد پذیرفته می‌شود
    const ok = await service.resubmitRequest(
      { userId: 'u-worker', role: 'STAFF', permissions: [] },
      'req-ret-1',
      {
        title: 'تعمیر فوری',
        formData: { machineCode: 'CNC-1', reason: 'تیغه جدید نیاز است' },
      },
    );
    expect(ok.version).toBe(3);
  });
});
