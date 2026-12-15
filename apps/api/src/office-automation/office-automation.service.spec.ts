import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { OfficeAutomationService } from './office-automation.service';

describe('OfficeAutomationService (Phase 5)', () => {
  const makeService = () => {
    const prisma: any = {
      workflowTemplate: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      workflowStepTemplate: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      employee: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      department: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      user: {
        findUnique: jest.fn(),
      },
      adminRequest: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      adminRequestStep: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      adminRequestHistory: {
        create: jest.fn().mockResolvedValue({ id: 'h-1' }),
      },
      correspondence: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
      },
      correspondenceReferral: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'a-1' }),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };
    const events = {
      sendToUsers: jest.fn(),
      broadcast: jest.fn(),
    };
    const service = new OfficeAutomationService(prisma, events as any);
    return { prisma, events, service };
  };

  it('قالب قابل تنظیم ۲مرحله‌ای، اعتبارسنجی فیلد الزامی، idempotency، قفل تک‌اجرایی و بازگشت/ارسال مجدد', async () => {
    const { prisma, events, service } = makeService();
    const manager = { userId: 'mgr-1', role: 'MANAGER', permissions: [] };
    const supervisor = { userId: 'sup-1', role: 'STAFF', permissions: ['workshop:supervisor'] };
    const worker = { userId: 'u-1', role: 'STAFF', permissions: [] };

    // ۱. تعریف قالب ۲ مرحله‌ای (سرپرست -> مدیر)
    prisma.workflowTemplate.create.mockResolvedValueOnce({
      id: 'tpl-1',
      code: 'TOOL_PURCHASE',
      name: 'خرید ابزار کارگاه',
      category: 'PURCHASE',
      confidentiality: 'NORMAL',
      isActive: true,
      fieldSchema: [{ key: 'costEstimate', label: 'برآورد هزینه', type: 'number', required: true }],
      steps: [
        { stepOrder: 1, title: 'تأیید سرپرست', approverKind: 'SUPERVISOR' },
        { stepOrder: 2, title: 'تأیید مدیر', approverKind: 'ROLE', approverRole: 'MANAGER' },
      ],
    });
    const tpl = await service.createWorkflowTemplate(manager, {
      code: 'tool_purchase',
      name: 'خرید ابزار کارگاه',
      category: 'PURCHASE',
      fieldSchema: [{ key: 'costEstimate', label: 'برآورد هزینه', type: 'number', required: true }],
      steps: [
        { stepOrder: 1, title: 'تأیید سرپرست', approverKind: 'SUPERVISOR' },
        { stepOrder: 2, title: 'تأیید مدیر', approverKind: 'ROLE', approverRole: 'MANAGER' },
      ],
    });
    expect(tpl.code).toBe('TOOL_PURCHASE');

    // ۲. نبود فیلد الزامی فرم خطای ۴۰۰ می‌دهد
    prisma.workflowTemplate.findUnique.mockResolvedValueOnce(tpl);
    await expect(
      service.createRequest(worker, {
        templateId: 'tpl-1',
        title: 'خرید تیغه ۳۰۰ میلی‌متر',
        formData: {},
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // ۳. ثبت موفق با idempotencyKey و ارجاع خودکار به سرپرست مستقیم کارمند (بدون انبار)
    prisma.adminRequest.findUnique.mockResolvedValueOnce(null);
    prisma.workflowTemplate.findUnique.mockResolvedValueOnce(tpl);
    prisma.employee.findFirst.mockResolvedValueOnce({
      id: 'emp-1',
      supervisorUserId: 'sup-1',
      departmentId: 'dept-cut',
      department: { id: 'dept-cut', managerUserId: 'mgr-1' },
    });
    prisma.adminRequest.create.mockResolvedValueOnce({
      id: 'req-1',
      requestNumber: 'REQ-1405-0001',
      title: 'خرید تیغه ۳۰۰ میلی‌متر',
      status: 'PENDING',
      currentStepOrder: 1,
      version: 1,
      requesterUserId: 'u-1',
      steps: [
        { id: 'st-1', stepOrder: 1, status: 'PENDING', approverUserId: 'sup-1' },
        { id: 'st-2', stepOrder: 2, status: 'WAITING', approverRole: 'MANAGER' },
      ],
    });

    const created = await service.createRequest(worker, {
      templateId: 'tpl-1',
      title: 'خرید تیغه ۳۰۰ میلی‌متر',
      formData: { costEstimate: 1200000 },
      idempotencyKey: 'idem-1',
    });
    expect(created.deduplicated).toBe(false);
    expect(created.requestNumber).toBe('REQ-1405-0001');

    // ارسال تکراری با همان idempotencyKey ردیف دوم نمی‌سازد
    prisma.adminRequest.findUnique.mockResolvedValueOnce({
      id: 'req-1',
      requestNumber: 'REQ-1405-0001',
      requesterUserId: 'u-1',
      steps: [],
    });
    const dup = await service.createRequest(worker, {
      title: 'خرید تیغه ۳۰۰ میلی‌متر',
      idempotencyKey: 'idem-1',
    });
    expect(dup.deduplicated).toBe(true);
    expect(prisma.adminRequest.create).toHaveBeenCalledTimes(1);

    // ۴. مرحله ۱: سرپرست تأیید می‌کند -> می‌رود به مرحله ۲ (IN_REVIEW)
    prisma.adminRequest.findUnique.mockResolvedValueOnce({
      id: 'req-1',
      requestNumber: 'REQ-1405-0001',
      status: 'PENDING',
      currentStepOrder: 1,
      version: 1,
      requesterUserId: 'u-1',
      steps: [
        { id: 'st-1', stepOrder: 1, status: 'PENDING', approverUserId: 'sup-1' },
        { id: 'st-2', stepOrder: 2, status: 'WAITING', approverRole: 'MANAGER', approverUserId: null },
      ],
    });
    prisma.adminRequestStep.updateMany.mockResolvedValue({ count: 1 });
    prisma.adminRequest.updateMany.mockResolvedValue({ count: 1 });

    const step1Res = await service.decideRequest(supervisor, 'req-1', {
      action: 'APPROVE',
      expectedVersion: 1,
    });
    expect(step1Res.status).toBe('IN_REVIEW');
    expect(step1Res.currentStepOrder).toBe(2);
    expect(step1Res.version).toBe(2);
    expect(events.sendToUsers).toHaveBeenCalled();

    // ۵. تضمین تک‌اجرایی: تلاش مجدد با نسخهٔ قدیمی (expectedVersion=1) خطای ۴۰۹ می‌دهد
    prisma.adminRequest.findUnique.mockResolvedValueOnce({
      id: 'req-1',
      status: 'IN_REVIEW',
      currentStepOrder: 2,
      version: 2,
      requesterUserId: 'u-1',
      steps: [
        { id: 'st-1', stepOrder: 1, status: 'APPROVED', approverUserId: 'sup-1' },
        { id: 'st-2', stepOrder: 2, status: 'PENDING', approverRole: 'MANAGER', approverUserId: null },
      ],
    });
    await expect(
      service.decideRequest(manager, 'req-1', { action: 'APPROVE', expectedVersion: 1 }),
    ).rejects.toBeInstanceOf(ConflictException);

    // ۶. بازگشت بدون دلیل خطای ۴۰۰ می‌دهد و با دلیل وضعیت RETURNED ثبت می‌شود
    await expect(
      service.decideRequest(manager, 'req-1', { action: 'RETURN', comment: '   ' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.adminRequest.findUnique.mockResolvedValueOnce({
      id: 'req-1',
      requestNumber: 'REQ-1405-0001',
      status: 'IN_REVIEW',
      currentStepOrder: 2,
      version: 2,
      requesterUserId: 'u-1',
      steps: [
        { id: 'st-1', stepOrder: 1, status: 'APPROVED', approverUserId: 'sup-1' },
        { id: 'st-2', stepOrder: 2, status: 'PENDING', approverRole: 'MANAGER', approverUserId: null },
      ],
    });
    const returned = await service.decideRequest(manager, 'req-1', {
      action: 'RETURN',
      comment: 'پیش‌فاکتور پیوست شود',
      expectedVersion: 2,
    });
    expect(returned.status).toBe('RETURNED');

    // ۷. ارسال مجدد توسط متقاضی پس از اصلاح
    prisma.adminRequest.findUnique.mockResolvedValueOnce({
      id: 'req-1',
      requesterUserId: 'u-1',
      status: 'RETURNED',
      currentStepOrder: 2,
      version: 3,
      steps: [{ id: 'st-2', stepOrder: 2, status: 'RETURNED', approverUserId: null }],
    });
    prisma.adminRequest.update.mockResolvedValueOnce({
      id: 'req-1',
      status: 'PENDING',
      version: 4,
    });
    const resubmitted = await service.resubmitRequest(worker, 'req-1', {
      description: 'پیش‌فاکتور ثبت شد',
    });
    expect(resubmitted.status).toBe('PENDING');
  });

  it('کنترل محرمانگی و مجوزها: درخواست محرمانه برای مدیر نامرتبط و کاربر notifications:manage مسدود است', async () => {
    const { prisma, service } = makeService();
    const otherManager = { userId: 'mgr-other', role: 'MANAGER', permissions: [] };
    const notifStaff = {
      userId: 'staff-notif',
      role: 'STAFF',
      permissions: ['notifications:manage'],
    };
    const admin = { userId: 'admin-1', role: 'ADMIN', permissions: ['*'] };

    const confidentialReq = {
      id: 'req-conf',
      requesterUserId: 'u-emp',
      confidentiality: 'CONFIDENTIAL',
      status: 'PENDING',
      currentStepOrder: 1,
      department: { managerUserId: 'mgr-other' },
      steps: [{ stepOrder: 1, status: 'PENDING', approverUserId: 'u-hr-boss' }],
      history: [],
    };

    prisma.adminRequest.findUnique.mockResolvedValue(confidentialReq);
    await expect(service.getRequestDetail(otherManager, 'req-conf')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.getRequestDetail(notifStaff, 'req-conf')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const adminView = await service.getRequestDetail(admin, 'req-conf');
    expect(adminView.id).toBe('req-conf');

    // کاربر بدون مجوز office:manage نمی‌تواند قالب بسازد و بدون correspondence:register نامه وارده ثبت کند
    await expect(
      service.createWorkflowTemplate(notifStaff, {
        code: 'X',
        name: 'X',
        steps: [{ stepOrder: 1, title: 'S1', approverKind: 'ROLE', approverRole: 'MANAGER' }],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      service.createCorrespondence(notifStaff, {
        direction: 'INCOMING',
        subject: 'نامه بیرونی',
        body: 'متن',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('دبیرخانه: شماره ثبت یکتا، ارجاع، پاسخ زنجیره‌ای و بایگانی با ممیزی کامل', async () => {
    const { prisma, service } = makeService();
    const secretary = {
      userId: 'sec-1',
      role: 'STAFF',
      permissions: ['correspondence:register'],
    };
    const engineer = { userId: 'eng-1', role: 'STAFF', permissions: [] };
    const outsider = { userId: 'out-1', role: 'STAFF', permissions: [] };

    // ثبت نامه وارده با ارجاع اولیه به eng-1
    prisma.correspondence.create.mockResolvedValueOnce({
      id: 'cor-1',
      registryNumber: 'SEC-1405-0001',
      direction: 'INCOMING',
      subject: 'نامه شهرداری',
      status: 'IN_PROGRESS',
      confidentiality: 'NORMAL',
      createdById: 'sec-1',
      referrals: [{ id: 'ref-1', fromUserId: 'sec-1', toUserId: 'eng-1', status: 'OPEN' }],
    });
    const letter = await service.createCorrespondence(secretary, {
      direction: 'INCOMING',
      subject: 'نامه شهرداری',
      body: 'متن نامه رسمی',
      senderName: 'شهرداری منطقه ۱',
      initialReferToUserIds: ['eng-1'],
      initialInstruction: 'بررسی فنی و پاسخ تا فردا',
    });
    expect(letter.registryNumber).toMatch(/^SEC-/);

    // پاسخ به ارجاع فقط برای گیرنده (eng-1) مجاز است
    prisma.correspondenceReferral.findUnique.mockResolvedValueOnce({
      id: 'ref-1',
      correspondenceId: 'cor-1',
      fromUserId: 'sec-1',
      toUserId: 'eng-1',
      status: 'OPEN',
      seenAt: null,
    });
    await expect(
      service.respondToReferral(outsider, 'ref-1', { status: 'DONE' }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    prisma.correspondenceReferral.findUnique.mockResolvedValueOnce({
      id: 'ref-1',
      correspondenceId: 'cor-1',
      fromUserId: 'sec-1',
      toUserId: 'eng-1',
      status: 'OPEN',
      seenAt: null,
    });
    prisma.correspondenceReferral.update.mockResolvedValueOnce({
      id: 'ref-1',
      status: 'DONE',
      responseNote: 'بررسی شد و آماده پاسخ است',
    });
    const refDone = await service.respondToReferral(engineer, 'ref-1', {
      status: 'DONE',
      responseNote: 'بررسی شد و آماده پاسخ است',
    });
    expect(refDone.status).toBe('DONE');

    // ثبت نامه پاسخ با parentId -> نامه والد به ANSWERED تغییر می‌کند
    prisma.correspondence.findUnique.mockResolvedValueOnce({
      id: 'cor-1',
      status: 'IN_PROGRESS',
      confidentiality: 'NORMAL',
      createdById: 'sec-1',
      departmentId: null,
      referrals: [{ fromUserId: 'sec-1', toUserId: 'eng-1' }],
    });
    prisma.correspondence.create.mockResolvedValueOnce({
      id: 'cor-2',
      registryNumber: 'SEC-1405-0002',
      direction: 'INTERNAL',
      parentId: 'cor-1',
      status: 'REGISTERED',
    });
    await service.createCorrespondence(engineer, {
      direction: 'INTERNAL',
      parentId: 'cor-1',
      subject: 'پاسخ نامه شهرداری',
      body: 'موارد فنی تأیید شد.',
    });
    expect(prisma.correspondence.update).toHaveBeenCalledWith({
      where: { id: 'cor-1' },
      data: { status: 'ANSWERED' },
    });

    // بایگانی و مسدودشدن ارجاع مجدد پس از بایگانی
    prisma.correspondence.findUnique.mockResolvedValueOnce({
      id: 'cor-1',
      registryNumber: 'SEC-1405-0001',
      status: 'ANSWERED',
      confidentiality: 'NORMAL',
      createdById: 'sec-1',
      referrals: [],
    });
    prisma.correspondence.update.mockResolvedValueOnce({
      id: 'cor-1',
      status: 'ARCHIVED',
      archiveCode: 'ARC-SEC-1405-0001',
    });
    const archived = await service.archiveCorrespondence(secretary, 'cor-1', {});
    expect(archived.status).toBe('ARCHIVED');

    prisma.correspondence.findUnique.mockResolvedValueOnce({
      id: 'cor-1',
      status: 'ARCHIVED',
      confidentiality: 'NORMAL',
      createdById: 'sec-1',
      referrals: [],
    });
    await expect(
      service.referCorrespondence(secretary, 'cor-1', {
        toUserIds: ['eng-1'],
        instruction: 'ارجاع تکراری',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('کارتابل یکپارچه اداری بدون انبار ساختگی و بدون دوگانه‌شماری عمل می‌کند', async () => {
    const { prisma, service } = makeService();
    const actor = { userId: 'sup-1', role: 'STAFF', permissions: ['workshop:supervisor'] };

    prisma.adminRequestStep.findMany.mockResolvedValueOnce([
      {
        id: 'st-1',
        requestId: 'req-1',
        stepOrder: 1,
        title: 'تأیید سرپرست',
        approverUserId: 'sup-1',
        request: {
          id: 'req-1',
          requestNumber: 'REQ-1405-0001',
          title: 'تعمیر نوارزن',
          category: 'MAINTENANCE',
          priority: 'URGENT',
          confidentiality: 'NORMAL',
          status: 'PENDING',
          currentStepOrder: 1,
          version: 1,
          requesterUserId: 'u-2',
          steps: [{ stepOrder: 1, approverUserId: 'sup-1' }],
        },
      },
    ]);
    prisma.correspondenceReferral.findMany.mockResolvedValueOnce([
      { id: 'ref-1', correspondenceId: 'cor-1', toUserId: 'sup-1', status: 'OPEN', instruction: 'بررسی شود' },
    ]);
    prisma.adminRequest.findMany.mockResolvedValueOnce([
      { id: 'req-mine', status: 'RETURNED', requesterUserId: 'sup-1' },
    ]);

    const kartabl = await service.getKartabl(actor);
    expect(kartabl.counts).toEqual({
      pendingApprovals: 1,
      openReferrals: 1,
      myReturned: 1,
      myActiveRequests: 1,
      totalActionRequired: 3,
    });
  });
});
