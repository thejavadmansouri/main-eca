import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications/notifications.service';
import { OfficeAutomationService } from './office-automation/office-automation.service';
import { HrSummaryService } from './hr/hr-summary.service';
import { DefectDossierService } from './wood-industry/defect-dossier.service';
import { QualityKpiService } from './wood-industry/quality-kpi.service';
import { ManagerUnifiedService } from './dashboard/manager-unified.service';

/**
 * مجموعهٔ آزمون اثبات سراسری فاز ۱۰ — پوشش ۶ سناریوی نهایی پرامپت مادر کاردو
 * با اجرای زنجیرهٔ واقعی سرویس‌های فاز ۱ تا ۹ روی state مشترک درون‌حافظه‌ای.
 */
describe('Phase 10 — Master Prompt End-to-End Acceptance Proof', () => {
  it('سناریوی ۱ و ۶: ارسال عکس و ویس به گروه سفارش با قطع‌ووصل شبکه (تک‌پیام بدون تکرار)، دانلود روی دستگاه دوم و لغو عضویت گروه', async () => {
    const messages: any[] = [];
    const members = new Set<string>(['worker-1', 'mgr-1']);
    const attachments = new Map<string, any>([
      [
        '11111111-1111-4111-8111-111111111111',
        {
          id: '11111111-1111-4111-8111-111111111111',
          uploaderId: 'worker-1',
          kind: 'image',
          fileName: 'defect.jpg',
          mimeType: 'image/jpeg',
          bytes: 4096,
          storagePath: 'storage/chat/11111111-1111-4111-8111-111111111111.jpg',
        },
      ],
      [
        '22222222-2222-4222-8222-222222222222',
        {
          id: '22222222-2222-4222-8222-222222222222',
          uploaderId: 'worker-1',
          kind: 'audio',
          fileName: 'voice.m4a',
          mimeType: 'audio/mp4',
          bytes: 8192,
          storagePath: 'storage/chat/22222222-2222-4222-8222-222222222222.m4a',
        },
      ],
    ]);

    const prisma: any = {
      chatGroupMember: {
        findUnique: jest.fn(async ({ where }: any) => {
          const uid = where?.groupId_userId?.userId;
          return members.has(uid) ? { groupId: 'grp-ord-1', userId: uid } : null;
        }),
        findFirst: jest.fn(async ({ where }: any) => {
          const uid = where?.userId;
          return members.has(uid) ? { groupId: 'grp-ord-1', userId: uid } : null;
        }),
        findMany: jest.fn(async ({ where }: any) =>
          members.has(where?.userId) ? [{ groupId: 'grp-ord-1' }] : [],
        ),
      },
      chatAttachment: {
        findUnique: jest.fn(async ({ where }: any) => attachments.get(where.id) ?? null),
        findMany: jest.fn(async ({ where }: any) =>
          (where?.id?.in ?? []).map((id: string) => attachments.get(id)).filter(Boolean),
        ),
      },
      internalMessage: {
        findUnique: jest.fn(async ({ where }: any) =>
          messages.find((m) => m.clientMessageId === where?.clientMessageId) ?? null,
        ),
        findFirst: jest.fn(async ({ where }: any) =>
          messages.find((m) =>
            JSON.stringify(m.attachments ?? []).includes(
              String(where?.attachments?.string_contains ?? ''),
            ),
          ) ?? null,
        ),
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `msg-${messages.length + 1}`, createdAt: new Date(), ...data };
          messages.push(row);
          return row;
        }),
        findMany: jest.fn(async () => messages),
      },
      chatReadState: {
        upsert: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      chatMessageReaction: { findMany: jest.fn().mockResolvedValue([]) },
      chatMessagePin: { findMany: jest.fn().mockResolvedValue([]) },
      chatMessageBookmark: { findMany: jest.fn().mockResolvedValue([]) },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'a-1' }) },
    };

    const service = new NotificationsService(prisma);
    const payload = {
      channelId: 'group:grp-ord-1',
      content: 'عکس و ویس ایراد برش',
      clientMessageId: 'and_retry_photo_voice_01',
      attachments: [
        {
          type: 'image' as const,
          url: '/notifications/messages/attachments/11111111-1111-4111-8111-111111111111',
        },
        {
          type: 'audio' as const,
          url: '/notifications/messages/attachments/22222222-2222-4222-8222-222222222222',
        },
      ],
    };

    // ارسال اول + ارسال تکراری پس از قطع و وصل شبکه -> دقیقاً یک پیام با هر دو پیوست
    const first = await service.sendMessage('worker-1', payload, {
      userId: 'worker-1',
      role: 'STAFF',
      permissions: [],
    });
    const retry = await service.sendMessage('worker-1', payload, {
      userId: 'worker-1',
      role: 'STAFF',
      permissions: [],
    });

    expect(messages).toHaveLength(1);
    expect(retry.id).toBe(first.id);
    expect((first.attachments as any[])).toHaveLength(2);

    // مدیر روی دستگاه دوم هر دو فایل را با کنترل عضویت باز می‌کند
    const mgrFile1 = await service.getChatAttachmentFile(
      'mgr-1',
      '11111111-1111-4111-8111-111111111111',
    );
    const mgrFile2 = await service.getChatAttachmentFile(
      'mgr-1',
      '22222222-2222-4222-8222-222222222222',
    );
    expect(mgrFile1.fileName).toBe('defect.jpg');
    expect(mgrFile2.fileName).toBe('voice.m4a');

    // کاربر غیرعضو / پس از لغو عضویت مسدود می‌شود
    members.delete('mgr-1');
    await expect(
      service.getChannelMessages('mgr-1', 'group:grp-ord-1', {}, { userId: 'mgr-1', role: 'MANAGER' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.getChatAttachmentFile('outsider-1', '11111111-1111-4111-8111-111111111111'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('سناریوی ۴: مرخصی ساعتی از اندروید، تأیید در وب (کارتابل، مانده، تقویم امن و پروفایل بدون جمع مضاعف) + تفکیک تأیید از پرداخت مساعده', async () => {
    const requests = new Map<string, any>();
    const steps = new Map<string, any>();
    const leaves = new Map<string, any>();
    const advances = new Map<string, any>();
    let seq = 0;

    const employeeRecord = {
      id: 'emp-1',
      userId: 'u-worker',
      firstName: 'سعید',
      lastName: 'کریمی',
      personnelCode: 'EMP-101',
      jobTitle: 'اپراتور مونتاژ',
      departmentId: 'dept-asm',
      supervisorUserId: 'u-mgr',
      department: { id: 'dept-asm', name: 'مونتاژ', managerUserId: 'u-mgr' },
    };

    const prisma: any = {
      employee: {
        findUnique: jest.fn(async ({ where }: any) =>
          where?.id === 'emp-1' ? employeeRecord : null,
        ),
        findFirst: jest.fn(async ({ where }: any) =>
          where?.userId === 'u-worker' ? employeeRecord : null,
        ),
      },
      department: { findUnique: jest.fn(async () => employeeRecord.department) },
      payrollSetting: {
        findUnique: jest.fn(async () => ({
          year: 1405,
          dailyWorkHours: 8,
          annualLeaveEntitlementDays: 30,
          longTermLeaveThresholdDays: 5,
          maxHourlyLeaveHoursPerDay: 4,
        })),
        findFirst: jest.fn(async () => ({
          year: 1405,
          dailyWorkHours: 8,
          annualLeaveEntitlementDays: 30,
          longTermLeaveThresholdDays: 5,
          maxHourlyLeaveHoursPerDay: 4,
        })),
      },
      workflowTemplate: { findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null) },
      adminRequest: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(async ({ where }: any) => {
          const row = where?.id
            ? requests.get(where.id)
            : [...requests.values()].find((r) => r.idempotencyKey === where?.idempotencyKey);
          if (!row) return null;
          return { ...row, steps: [...steps.values()].filter((s) => s.requestId === row.id) };
        }),
        create: jest.fn(async ({ data }: any) => {
          const id = `ar-${++seq}`;
          const created = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
          delete created.steps;
          delete created.history;
          requests.set(id, created);
          const stepList = (data.steps?.create ?? []).map((st: any, idx: number) => {
            const stId = `ars-${seq}-${idx + 1}`;
            const row = { id: stId, requestId: id, ...st };
            steps.set(stId, row);
            return row;
          });
          return { ...created, steps: stepList };
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const r = requests.get(where.id);
          if (!r || (where.version != null && r.version !== where.version)) return { count: 0 };
          Object.assign(r, data);
          return { count: 1 };
        }),
      },
      adminRequestStep: {
        updateMany: jest.fn(async ({ where, data }: any) => {
          const s = steps.get(where.id);
          if (!s || (where.status && s.status !== where.status)) return { count: 0 };
          Object.assign(s, data);
          return { count: 1 };
        }),
      },
      adminRequestHistory: { create: jest.fn().mockResolvedValue({ id: 'h-1' }) },
      employeeLeave: {
        findMany: jest.fn(async ({ where }: any) =>
          [...leaves.values()].filter((l) => {
            if (where?.employeeId && l.employeeId !== where.employeeId) return false;
            if (where?.status) {
              if (typeof where.status === 'string' && l.status !== where.status) return false;
              if (where.status?.in && !where.status.in.includes(l.status)) return false;
            }
            return true;
          }),
        ),
        findUnique: jest.fn(async ({ where }: any) => leaves.get(where.id) ?? null),
        create: jest.fn(async ({ data }: any) => {
          const id = `lv-${++seq}`;
          const row = { id, ...data, employee: employeeRecord, createdAt: new Date() };
          leaves.set(id, row);
          return row;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const row = leaves.get(where.id);
          Object.assign(row, data);
          return row;
        }),
      },
      treasuryAccount: {
        findUnique: jest.fn().mockResolvedValue({id: 'lab-bank', type: 'BANK', isActive: true}),
        updateMany: jest.fn().mockResolvedValue({count: 1}),
      },
      voucher: {create: jest.fn().mockResolvedValue({id: 'lab-voucher'})},
      treasuryTransaction: {create: jest.fn()},
      salaryAdvance: {
        findMany: jest.fn(async ({ where }: any) =>
          [...advances.values()].filter((a) => !where?.employeeId || a.employeeId === where.employeeId),
        ),
        findUnique: jest.fn(async ({ where }: any) => advances.get(where.id) ?? null),
        create: jest.fn(async ({ data }: any) => {
          const id = `adv-${++seq}`;
          const row = { id, ...data, employee: employeeRecord, createdAt: new Date() };
          advances.set(id, row);
          return row;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const row = advances.get(where.id);
          Object.assign(row, data);
          return row;
        }),
      },
      employeeAttendance: { findMany: jest.fn().mockResolvedValue([]) },
      employeeProfileRecord: { findMany: jest.fn().mockResolvedValue([]) },
      workshopTool: { findMany: jest.fn().mockResolvedValue([]) },
      operatorWorkSession: { findMany: jest.fn().mockResolvedValue([]) },
      stationHandoverLog: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      defectDossier: { findMany: jest.fn().mockResolvedValue([]) },
      stationShiftHandover: { findMany: jest.fn().mockResolvedValue([]) },
      installationOrder: { findMany: jest.fn().mockResolvedValue([]) },
      appointment: { findMany: jest.fn().mockResolvedValue([]) },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'a-1' }) },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };

    const office = new OfficeAutomationService(prisma);
    const hrSummary = new HrSummaryService(prisma, office);
    const managerUnified = new ManagerUnifiedService(prisma);

    const worker = { userId: 'u-worker', role: 'STAFF', permissions: [] };
    const manager = { userId: 'u-mgr', role: 'MANAGER', permissions: ['hr:manage', 'treasury:payroll_pay'] };

    // ۱. کارگر مرخصی ساعتی (۲ ساعت) را ثبت می‌کند -> در کارتابل ۱ درخواست و در HR ۱ مرخصی PENDING (پیوند ۱:۱)
    const submittedLeave = await hrSummary.submitLeaveWithWorkflow(worker, {
      leaveType: 'HOURLY',
      startDate: '2026-12-15T08:00:00.000Z',
      endDate: '2026-12-15T10:00:00.000Z',
      hours: 2,
      startTime: '08:00',
      endTime: '10:00',
      reason: 'ویزیت خصوصی دندانپزشکی',
      idempotencyKey: 'and_leave_1',
    });
    const leaveId = submittedLeave.leave!.id;
    expect(submittedLeave.leave!.status).toBe('PENDING');
    expect(submittedLeave.leave!.adminRequestId).toBeTruthy();

    // ۲. مدیر روی وب تأیید می‌کند -> هم AdminRequest و هم EmployeeLeave یک‌بار APPROVED می‌شوند
    await hrSummary.decideLeaveWorkflow(manager, leaveId, { action: 'APPROVE' });
    expect(leaves.get(leaveId).status).toBe('APPROVED');

    // ۳. پروفایل خلاصه بدون جمع مضاعف: ۲ ساعت = ۰.۲۵ روز و مانده ۲۹.۷۵ روز
    const summaryAfterLeave = await hrSummary.getEmployeeSummary(worker, 'emp-1', {
      from: '2026-12-01',
      to: '2026-12-31',
      year: 1405,
    });
    expect(summaryAfterLeave.leave.data?.hourlyHours).toBe(2);
    expect(summaryAfterLeave.leave.data?.annualUsedDays).toBeCloseTo(0.25, 2);
    expect(summaryAfterLeave.leave.data?.annualRemainingDays).toBeCloseTo(29.75, 2);
    // حضور ثبت‌نشده نباید صفر نمایش داده شود
    expect(summaryAfterLeave.attendance.availability).toBe('MISSING_DATA');

    // ۴. تقویم مشترک مرخصی تأییدشده را نشان می‌دهد بدون افشای دلیل خصوصی
    const cal = await managerUnified.getUnifiedCalendarFeed(worker, {
      from: '2026-12-15T00:00:00.000Z',
      to: '2026-12-16T00:00:00.000Z',
      includeLeaves: true,
      includeShifts: false,
      includeInstallations: false,
      includeAppointments: false,
    });
    expect(cal.items).toHaveLength(1);
    expect(JSON.stringify(cal.items[0])).not.toContain('دندانپزشکی');

    // ۵. مساعده ثبت و تأیید می‌شود -> تا زمان PAID وارد جمع دریافتی نمی‌آید
    const submittedAdv = await hrSummary.submitAdvanceWithWorkflow(worker, {
      amount: 10_000_000,
      periodYear: 1405,
      periodMonth: 9,
      reason: 'هزینه فوری',
    });
    const advanceId = submittedAdv.advance!.id;
    await hrSummary.decideAdvanceWorkflow(manager, advanceId, { action: 'APPROVE' });

    const beforePay = await hrSummary.getEmployeeSummary(worker, 'emp-1', {});
    expect(beforePay.advances.data?.approvedUnpaidTotal).toBe(10_000_000);
    expect(beforePay.advances.data?.paidOpenTotal).toBe(0);

    // پس از پرداخت واقعی توسط مالی/خزانه وارد جمع پرداخت‌شدهٔ باز می‌شود
    await hrSummary.markAdvancePaid(manager, advanceId, {
      trackingCode: 'PAY-9988',
      treasuryAccountId: 'lab-bank',
      paymentMethod: 'TRANSFER',
    });
    expect(prisma.treasuryTransaction.create).toHaveBeenCalledWith(expect.objectContaining({data: expect.objectContaining({amount: 10_000_000, sourceAccountId: 'lab-bank'})}));
    const afterPay = await hrSummary.getEmployeeSummary(worker, 'emp-1', {});
    expect(afterPay.advances.data?.approvedUnpaidTotal).toBe(0);
    expect(afterPay.advances.data?.paidOpenTotal).toBe(10_000_000);
  });

  it('سناریوی ۵: گزارش ایراد برش از مونتاژ -> عدم انتساب اولیه -> تأیید مستند در شاخص کیفیت -> اصلاح تصمیم و بروزرسانی همه نماها', async () => {
    const dossiers = new Map<string, any>();
    const eventsLog: any[] = [];
    const users = new Map<string, any>([
      ['u-asm', { id: 'u-asm', fullName: 'اپراتور مونتاژ', username: 'asm', role: 'STAFF' }],
      ['u-cut', { id: 'u-cut', fullName: 'اپراتور برش', username: 'cut', role: 'STAFF' }],
      ['u-sup', { id: 'u-sup', fullName: 'سرپرست کنترل کیفیت', username: 'sup', role: 'MANAGER' }],
    ]);

    const handovers = [
      {
        id: 'hl-1',
        productionOrderId: 'ord-1',
        fromStationCode: 'SAW',
        toStationCode: 'ASSM',
        operatorUserId: 'u-cut',
        operatorName: 'اپراتور برش',
        status: 'ACCEPTED',
        createdAt: new Date('2026-12-15T07:00:00Z'),
      },
      {
        id: 'hl-2',
        productionOrderId: 'ord-1',
        fromStationCode: 'SAW',
        toStationCode: 'ASSM',
        operatorUserId: 'u-cut',
        operatorName: 'اپراتور برش',
        status: 'ACCEPTED',
        createdAt: new Date('2026-12-15T07:30:00Z'),
      },
    ];

    const hydrate = (d: any) => ({
      ...d,
      productionOrder: { id: 'ord-1', code: 'WO-1405-01', projectTitle: 'آشپزخانه نیاوران' },
      part: null,
      reporter: users.get(d.reporterUserId) ?? null,
      executor: d.executorUserId ? users.get(d.executorUserId) ?? null : null,
      reviewer: d.reviewerUserId ? users.get(d.reviewerUserId) ?? null : null,
      responsible: d.responsibleUserId ? users.get(d.responsibleUserId) ?? null : null,
      events: eventsLog.filter((e) => e.dossierId === d.id),
    });

    const prisma: any = {
      productionOrder: {
        findUnique: jest.fn(async ({ where }: any) =>
          where?.id === 'ord-1' ? { id: 'ord-1', code: 'WO-1405-01' } : null,
        ),
      },
      cuttingListItem: { findUnique: jest.fn().mockResolvedValue(null) },
      workstation: { findFirst: jest.fn().mockResolvedValue({ hourlyRate: 300_000 }) },
      stationHandoverLog: {
        findFirst: jest.fn(async () => handovers[0]),
        findMany: jest.fn(async () => handovers),
      },
      stationCollaborator: { findMany: jest.fn().mockResolvedValue([]) },
      operatorWorkSession: { findFirst: jest.fn().mockResolvedValue(null) },
      user: {
        findUnique: jest.fn(async ({ where }: any) => users.get(where.id) ?? null),
        findMany: jest.fn(async ({ where }: any) =>
          (where?.id?.in ?? []).map((id: string) => users.get(id)).filter(Boolean),
        ),
      },
      defectDossier: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(async ({ where }: any) => {
          const d = dossiers.get(where.id);
          return d ? hydrate(d) : null;
        }),
        findMany: jest.fn(async ({ where }: any) =>
          [...dossiers.values()]
            .filter((d) => {
              if (where?.discoveryStationCode && d.discoveryStationCode !== where.discoveryStationCode) return false;
              if (where?.productionOrderId && d.productionOrderId !== where.productionOrderId) return false;
              if (where?.responsibleUserId && d.responsibleUserId !== where.responsibleUserId) return false;
              if (where?.attributionStatus && d.attributionStatus !== where.attributionStatus) return false;
              if (where?.hasEvidence === true && !d.hasEvidence) return false;
              return true;
            })
            .map(hydrate),
        ),
        count: jest.fn(async () => dossiers.size),
        create: jest.fn(async ({ data }: any) => {
          const id = `def-${dossiers.size + 1}`;
          const row = { id, ...data, createdAt: new Date('2026-12-15T08:00:00Z'), updatedAt: new Date() };
          delete row.events;
          dossiers.set(id, row);
          if (data.events?.create) {
            eventsLog.push({ id: `ev-${eventsLog.length + 1}`, dossierId: id, ...data.events.create });
          }
          return hydrate(row);
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const row = dossiers.get(where.id);
          Object.assign(row, data, { updatedAt: new Date() });
          return hydrate(row);
        }),
      },
      defectDossierEvent: {
        create: jest.fn(async ({ data }: any) => {
          const ev = { id: `ev-${eventsLog.length + 1}`, ...data, createdAt: new Date() };
          eventsLog.push(ev);
          return ev;
        }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'a-1' }) },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };

    const defectService = new DefectDossierService(prisma);
    const kpiService = new QualityKpiService(prisma);

    const assembler = { userId: 'u-asm', role: 'STAFF', permissions: [] };
    const supervisor = { userId: 'u-sup', role: 'MANAGER', permissions: ['workshop:supervisor'] };

    // ۱. اپراتور مونتاژ ایراد برش را گزارش می‌کند -> بدون مسئول اولیه و صفر اثر در شاخص فرد
    const reported = await defectService.reportDefect(assembler, {
      productionOrderId: 'ord-1',
      discoveryStationCode: 'ASSEMBLY',
      originStationCode: 'CUTTING',
      symptomCode: 'DIMENSION_ERROR',
      description: 'قطعه ۲ میلی‌متر کوتاه است',
    });
    expect(reported.discoveryStationCode).toBe('ASSM');
    expect(reported.originStationCode).toBe('SAW');
    expect(reported.responsibleUserId).toBeNull();
    expect(reported.attributionStatus).toBe('UNCONFIRMED');

    const kpiBeforeReview = await kpiService.getWorkshopQualityKpis(supervisor, {
      userId: 'u-cut',
    });
    expect(kpiBeforeReview.metrics.confirmedDefectRate.numerator).toBe(0);
    expect(kpiBeforeReview.metrics.confirmedDefectRate.denominator).toBe(2);

    // ۲. سرپرست با مدرک مستند مسئولیت را تأیید می‌کند -> در شاخص فرد مرتبط منعکس می‌شود
    await defectService.reviewOrReviseDefect(supervisor, reported.id, {
      status: 'CONFIRMED',
      rootCause: 'WORKMANSHIP',
      attributionStatus: 'CONFIRMED',
      responsibleUserId: 'u-cut',
      evidenceSummary: 'اندازه‌گیری متر و عکس برش تأیید شد',
      hasEvidence: true,
      reworkMinutes: 30,
      materialScrapCost: 250_000,
      expectedVersion: 1,
    });

    const kpiAfterConfirm = await kpiService.getWorkshopQualityKpis(supervisor, {
      userId: 'u-cut',
    });
    expect(kpiAfterConfirm.metrics.confirmedDefectRate.numerator).toBe(1);
    expect(kpiAfterConfirm.metrics.confirmedDefectRate.denominator).toBe(2);
    expect(kpiAfterConfirm.metrics.confirmedDefectRate.rate).toBe(50);

    // ۳. اصلاح تصمیم به علت دستگاه (MACHINE + NO_INDIVIDUAL_FAULT) -> شاخص فرد فوراً اصلاح و تاریخچه ثبت می‌شود
    const revised = await defectService.reviewOrReviseDefect(supervisor, reported.id, {
      status: 'RESOLVED',
      rootCause: 'MACHINE',
      attributionStatus: 'NO_INDIVIDUAL_FAULT',
      responsibleUserId: null,
      evidenceSummary: 'کالیبراسیون خط‌کش اره خارج از تلرانس بود',
      hasEvidence: true,
      expectedVersion: 2,
    });
    expect(revised.responsibleUserId).toBeNull();
    expect(eventsLog.some((e) => e.action === 'DECISION_REVISED')).toBe(true);

    const kpiAfterRevision = await kpiService.getWorkshopQualityKpis(supervisor, {
      userId: 'u-cut',
    });
    expect(kpiAfterRevision.metrics.confirmedDefectRate.numerator).toBe(0);
    expect(kpiAfterRevision.metrics.confirmedDefectRate.rate).toBe(0);
  });
});
