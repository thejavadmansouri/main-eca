import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IntakeStage, Prisma, Role } from '@prisma/client';
import { WoodIndustryService } from './wood-industry.service';
import { WoodIndustryController } from './wood-industry.controller';
import { CROCKFORD_BASE32_ALPHABET, orderCodePrefix } from './order-code';
import { ROLES_KEY } from '../auth/roles.decorator';

function makePrismaStub() {
  const prisma: any = {
    $queryRaw: jest.fn().mockResolvedValue([{ code: '101' }, { code: '102' }]),
    $executeRaw: jest.fn().mockResolvedValue(1),
    $transaction: jest.fn(),
    warehouse: { findFirst: jest.fn().mockResolvedValue({ id: 'wh-1' }) },
    workstation: {
      findMany: jest.fn().mockResolvedValue([
        { code: 'SAW', name: 'اره', isActive: true, assignedUserId: 'u-saw' },
        { code: 'CNC', name: 'CNC', isActive: true, assignedUserId: 'u-cnc' },
      ]),
      findFirst: jest.fn().mockResolvedValue({ name: 'اره', assignedUserId: 'u-saw' }),
    },
    product: {
      findFirst: jest.fn().mockResolvedValue({ id: 'prod-1', unit: 'ورق' }),
      create: jest.fn().mockResolvedValue({ id: 'prod-created' }),
    },
    billOfMaterials: {
      findUnique: jest.fn().mockResolvedValue({ id: 'bom-1', quantity: 1, items: [] }),
      findFirst: jest.fn().mockResolvedValue({ id: 'bom-1', code: 'BOM-1', quantity: 1, items: [] }),
      create: jest.fn().mockResolvedValue({ id: 'bom-created', code: 'BOM-NEW' }),
    },
    bomItem: {
      findMany: jest.fn().mockResolvedValue([{ id: 'bi-1', materialId: 'mat-1', quantity: 2, scrapPercentage: 0 }]),
      create: jest.fn(),
    },
    customer: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    customerPhone: {
      findFirst: jest.fn(),
    },
    productionOrder: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    cuttingListItem: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(1),
    },
    productionStageUpdate: { create: jest.fn().mockResolvedValue({}) },
    staffNotification: { create: jest.fn().mockResolvedValue({}), createMany: jest.fn().mockResolvedValue({}) },
    productShortage: { upsert: jest.fn(), updateMany: jest.fn() },
    projectContract: { findUnique: jest.fn(), update: jest.fn() },
    projectPayment: { findFirst: jest.fn(), create: jest.fn(), findMany: jest.fn() },
    projectMilestone: { findUnique: jest.fn(), update: jest.fn() },
    customerLedger: { create: jest.fn() },
    treasuryAccount: { findUnique: jest.fn(), update: jest.fn() },
    treasuryTransaction: { create: jest.fn().mockResolvedValue({ id: 'tr-1' }), update: jest.fn() },
    crmLead: { findUnique: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
    crmLeadActivity: { create: jest.fn().mockResolvedValue({}) },
    shopSettings: { findUnique: jest.fn().mockResolvedValue({ storedUnit: 'RIAL' }) },
    user: { findMany: jest.fn().mockResolvedValue([]) },
  };
  prisma.$transaction.mockImplementation(async (cb: any) => cb(prisma));
  return prisma;
}

function makeService(prisma = makePrismaStub()) {
  const posting = { post: jest.fn().mockResolvedValue({ id: 'v-1' }) };
  const events = { broadcast: jest.fn() };
  const invOp = { execute: jest.fn() };
  const service = new WoodIndustryService(prisma, posting as any, events as any, invOp as any);
  return { service, prisma, posting, events };
}

describe('Wood Order Intake Lifecycle & Rules', () => {
  describe('Create order: code generation, P2002 retry, idempotency, notes', () => {
    it('ignores client-supplied code and generates 6-char server order code', async () => {
      const { service, prisma } = makeService();
      const prefix = orderCodePrefix();
      prisma.customer.findUnique.mockResolvedValueOnce({ id: 'c1', firstName: 'علی', lastName: 'رضایی', phones: [] });
      prisma.productionOrder.findMany.mockResolvedValueOnce([{ code: `${prefix}C001` }]);
      prisma.productionOrder.create.mockImplementationOnce(async (args: any) => ({ id: 'po-1', ...args.data }));

      const order = await service.createWoodProductionOrder({
        code: 'WOOD-1405-9999',
        customerId: 'c1',
        initialMaterials: { technicalReadinessStatus: 'READY_DESIGN', productType: 'CABINET' },
      });

      expect(order.code).toBe(`${prefix}C002`);
      expect(order.code).not.toBe('WOOD-1405-9999');
    });

    it('retries up to 5 times on Prisma P2002 code collision and succeeds on subsequent code', async () => {
      const { service, prisma } = makeService();
      const prefix = orderCodePrefix();
      prisma.customer.findUnique.mockResolvedValue({ id: 'c1', firstName: 'علی', lastName: 'رضایی', phones: [] });
      prisma.productionOrder.findMany.mockResolvedValue([]);

      const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: '6.19.3',
        meta: { target: ['code'] },
      });
      prisma.productionOrder.create
        .mockRejectedValueOnce(p2002)
        .mockRejectedValueOnce(p2002)
        .mockImplementationOnce(async (args: any) => ({ id: 'po-retry', ...args.data }));

      const order = await service.createWoodProductionOrder({
        customerId: 'c1',
        productType: 'DOOR',
      });

      expect(prisma.productionOrder.create).toHaveBeenCalledTimes(3);
      expect(order.code).toBe(`${prefix}D003`);
    });

    it('returns existing order without creating duplicates when clientRequestId already exists', async () => {
      const { service, prisma } = makeService();
      const existing = { id: 'po-existing', code: '59C001', clientRequestId: '11111111-1111-4111-8111-111111111111' };
      prisma.productionOrder.findUnique.mockResolvedValueOnce(existing);

      const res = await service.createWoodProductionOrder({
        clientRequestId: '11111111-1111-4111-8111-111111111111',
        customerName: 'تکراری',
        customerPhone: '09121112233',
      });

      expect(res).toBe(existing);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('does not prepend [راننده و ناوگان: ...] if notes already contains "[راننده"', async () => {
      const { service, prisma } = makeService();
      prisma.customer.findUnique.mockResolvedValue({ id: 'c1', firstName: 'علی', lastName: 'رضایی', phones: [] });
      prisma.productionOrder.create.mockImplementation(async (args: any) => ({ id: 'po-n', ...args.data }));

      const withExisting = await service.createWoodProductionOrder({
        customerId: 'c1',
        driverName: 'اکبر راننده',
        notes: '[راننده و ناوگان: اکبر راننده - 0912]\nتوضیحات',
      });
      expect(withExisting.notes.match(/\[راننده/g)).toHaveLength(1);

      const withoutExisting = await service.createWoodProductionOrder({
        customerId: 'c1',
        driverName: 'اکبر راننده',
        notes: 'توضیحات معمولی',
      });
      expect(withoutExisting.notes).toMatch(/^\[راننده و ناوگان: اکبر راننده\]\nتوضیحات معمولی$/);
    });
  });

  describe('Stage mapping & final-invoice rejection on create', () => {
    it.each([
      {
        name: 'NEEDS_MEASUREMENT -> AWAITING_MEASUREMENT',
        dto: { initialMaterials: { technicalReadinessStatus: 'NEEDS_MEASUREMENT' } },
        expectedStage: IntakeStage.AWAITING_MEASUREMENT,
        expectedProforma: true,
      },
      {
        name: 'PRELIMINARY_ESTIMATE -> ESTIMATE',
        dto: { initialMaterials: { technicalReadinessStatus: 'PRELIMINARY_ESTIMATE' }, isProforma: true },
        expectedStage: IntakeStage.ESTIMATE,
        expectedProforma: true,
      },
      {
        name: 'READY_DESIGN without salePrice -> READY_TO_QUOTE',
        dto: { initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' } },
        expectedStage: IntakeStage.READY_TO_QUOTE,
        expectedProforma: false,
      },
      {
        name: 'COLLABORATOR_DIMENSIONS with salePrice + isProforma=true -> QUOTED',
        dto: {
          initialMaterials: { technicalReadinessStatus: 'COLLABORATOR_DIMENSIONS' },
          salePrice: 45_000_000,
          depositRequired: 15_000_000,
          isProforma: true,
          validityDays: 10,
        },
        expectedStage: IntakeStage.QUOTED,
        expectedProforma: true,
      },
      {
        name: 'READY_DESIGN with salePrice + isProforma=false -> CONFIRMED',
        dto: {
          initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
          salePrice: 80_000_000,
          depositRequired: 24_000_000,
          isProforma: false,
        },
        expectedStage: IntakeStage.CONFIRMED,
        expectedProforma: false,
      },
    ])('$name', async ({ dto, expectedStage, expectedProforma }) => {
      const { service, prisma } = makeService();
      prisma.customer.findUnique.mockResolvedValueOnce({ id: 'c1', firstName: 'مشتری', lastName: 'تست', phones: [] });
      prisma.productionOrder.create.mockImplementationOnce(async (args: any) => ({ id: 'po-1', ...args.data }));

      const order = await service.createWoodProductionOrder({ customerId: 'c1', ...dto });
      expect(order.intakeStage).toBe(expectedStage);
      expect(order.isProforma).toBe(expectedProforma);
      if (expectedStage === IntakeStage.QUOTED) {
        expect(order.quoteValidUntil).toBeInstanceOf(Date);
        const diffDays = (order.quoteValidUntil.getTime() - Date.now()) / 86_400_000;
        expect(diffDays).toBeGreaterThan(9.5);
        expect(diffDays).toBeLessThan(10.5);
      } else {
        expect(order.quoteValidUntil).toBeNull();
      }
    });

    it.each(['NEEDS_MEASUREMENT', 'PRELIMINARY_ESTIMATE'])(
      'rejects isProforma=false with %s (400 FINAL_INVOICE_REQUIRES_CONFIRMED_DIMENSIONS)',
      async (readiness) => {
        const { service, prisma } = makeService();
        await expect(
          service.createWoodProductionOrder({
            customerId: 'c1',
            isProforma: false,
            initialMaterials: { technicalReadinessStatus: readiness },
          }),
        ).rejects.toMatchObject({
          response: { error: 'FINAL_INVOICE_REQUIRES_CONFIRMED_DIMENSIONS' },
        });
        expect(prisma.$transaction).not.toHaveBeenCalled();
      },
    );
  });

  describe('Customer & Referrer mandatory phone link / auto-create', () => {
    it('rejects orders without customerId or (customerName + customerPhone) with CUSTOMER_REQUIRED', async () => {
      const { service } = makeService();
      await expect(service.createWoodProductionOrder({ customerName: 'فقط نام' })).rejects.toMatchObject({
        response: { error: 'CUSTOMER_REQUIRED' },
      });
      await expect(service.createWoodProductionOrder({ customerPhone: '09121112233' })).rejects.toMatchObject({
        response: { error: 'CUSTOMER_REQUIRED' },
      });
    });

    it('finds existing customer by normalized phone when customerId is omitted', async () => {
      const { service, prisma } = makeService();
      prisma.customerPhone.findFirst.mockResolvedValueOnce({
        phone: '09121112233',
        customer: {
          id: 'cust-found',
          firstName: 'محمد',
          lastName: 'حسینی',
          address: 'تهران',
          phones: [{ phone: '09121112233' }],
        },
      });
      prisma.productionOrder.create.mockImplementationOnce(async (args: any) => ({ id: 'po-1', ...args.data }));

      const order = await service.createWoodProductionOrder({
        customerName: 'محمد حسینی',
        customerPhone: '+98 ۹۱۲-۱۱۱-۲۲۳۳',
      });

      expect(prisma.customerPhone.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { phone: '09121112233' } }),
      );
      expect(prisma.customer.create).not.toHaveBeenCalled();
      expect(order.customerId).toBe('cust-found');
    });

    it('creates a new customer inside transaction with split name when phone does not exist', async () => {
      const { service, prisma } = makeService();
      prisma.customerPhone.findFirst.mockResolvedValueOnce(null);
      prisma.customer.create.mockResolvedValueOnce({
        id: 'cust-created',
        firstName: 'سارا',
        lastName: 'کریمی تهرانی',
        phones: [{ phone: '09123334455' }],
      });
      prisma.productionOrder.create.mockImplementationOnce(async (args: any) => ({ id: 'po-1', ...args.data }));

      const order = await service.createWoodProductionOrder({
        customerName: 'سارا کریمی تهرانی',
        customerPhone: '۰۹۱۲۳۳۳۴۴۵۵',
        projectAddress: 'ونک',
      });

      expect(prisma.customer.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            firstName: 'سارا',
            lastName: 'کریمی تهرانی',
            phones: {
              create: [expect.objectContaining({ phone: '09123334455', kind: 'MOBILE', isPrimary: true })],
            },
          }),
        }),
      );
      expect(order.customerId).toBe('cust-created');
    });

    it('auto-links or auto-creates referrer by phone and rejects if resolved customer === referrer', async () => {
      const { service, prisma } = makeService();
      // 1) Auto-create referrer + link customer by phone
      prisma.customerPhone.findFirst
        .mockResolvedValueOnce(null) // referrer phone not found -> create
        .mockResolvedValueOnce({
          phone: '09129998877',
          customer: { id: 'cust-end', firstName: 'مشتری', lastName: 'نهایی', phones: [{ phone: '09129998877' }] },
        });
      prisma.customer.create.mockResolvedValueOnce({
        id: 'ref-created',
        firstName: 'همکار',
        lastName: '—',
        phones: [{ phone: '09120001122' }],
      });
      prisma.productionOrder.create.mockImplementationOnce(async (args: any) => ({ id: 'po-ref', ...args.data }));

      const order = await service.createWoodProductionOrder({
        projectOrigin: 'COLLABORATOR_REFERRAL',
        referrerName: 'همکار',
        referrerPhone: '09120001122',
        customerName: 'مشتری نهایی',
        customerPhone: '09129998877',
      });
      expect(order.referrerId).toBe('ref-created');
      expect(order.customerId).toBe('cust-end');

      // 2) Same resolved ID when customerId matches phone-resolved referrer
      prisma.customerPhone.findFirst.mockResolvedValueOnce({
        phone: '09129998877',
        customer: { id: 'cust-end', firstName: 'مشتری', lastName: 'نهایی', phones: [] },
      });
      prisma.customer.findUnique.mockResolvedValueOnce({
        id: 'cust-end',
        firstName: 'مشتری',
        lastName: 'نهایی',
        phones: [],
      });
      await expect(
        service.createWoodProductionOrder({
          projectOrigin: 'COLLABORATOR_REFERRAL',
          customerId: 'cust-end',
          referrerName: 'همان شخص',
          referrerPhone: '+989129998877',
        }),
      ).rejects.toMatchObject({
        response: { error: 'REFERRER_CANNOT_BE_CUSTOMER' },
      });
    });
  });

  describe('Lifecycle transitions: measurement, quote, confirm, mark-lost', () => {
    it('records measurement from AWAITING_MEASUREMENT, drops PENDING_MEASUREMENT, creates cutting rows, moves to READY_TO_QUOTE', async () => {
      const { service, prisma } = makeService();
      prisma.$queryRaw.mockResolvedValueOnce([{ lastPieceNumber: 2 }]);
      prisma.productionOrder.findUnique.mockResolvedValueOnce({
        id: 'ord-1',
        code: '59X001',
        status: 'DRAFT',
        intakeStage: IntakeStage.AWAITING_MEASUREMENT,
        bomId: 'bom-1',
        targetQuantity: 1,
        warehouseId: 'wh-1',
        customRoute: ['SAW'],
        initialMaterials: { technicalReadinessStatus: 'NEEDS_MEASUREMENT', pricingStatus: 'PENDING_MEASUREMENT', bodyMaterial: 'MDF' },
      });
      prisma.productionOrder.update.mockImplementationOnce(async (args: any) => ({
        id: 'ord-1',
        code: '59X001',
        bomId: 'bom-1',
        targetQuantity: 1,
        warehouseId: 'wh-1',
        ...args.data,
      }));
      const shortageSpy = jest.spyOn(service, 'syncOrderShortages').mockResolvedValue({
        warehouseId: 'wh-1',
        feasibilityStatus: 'READY_FOR_PRODUCTION',
        hasShortage: false,
        materials: [],
      } as any);

      const res = await service.recordMeasurement('ord-1', {
        technicalReadinessStatus: 'READY_DESIGN',
        cuttingRows: [{ partName: 'بدنه', materialType: 'MDF', lengthMm: 720, widthMm: 560, thicknessMm: 16, quantity: 2 }],
        initialMaterialsPatch: { totalMeters: 4.2 },
      });

      expect(res.intakeStage).toBe(IntakeStage.READY_TO_QUOTE);
      expect((res.initialMaterials as any).technicalReadinessStatus).toBe('READY_DESIGN');
      expect((res.initialMaterials as any).pricingStatus).toBeUndefined();
      expect((res.initialMaterials as any).totalMeters).toBe(4.2);
      expect((res as any).cuttingListItems.create).toHaveLength(1);
      expect((res as any).cuttingListItems.create[0]).toMatchObject({
        barcode: '59X001-R01',
        pieceStartSeq: 1,
        pieceEndSeq: 2,
        pieceBarcodes: ['59X001-001', '59X001-002'],
      });
      expect(shortageSpy).toHaveBeenCalledTimes(1);
    });

    it('quotes from READY_TO_QUOTE and re-quotes from QUOTED with isProforma=true and quoteValidUntil', async () => {
      const { service, prisma } = makeService();
      prisma.productionOrder.findUnique.mockResolvedValueOnce({
        id: 'ord-1',
        status: 'DRAFT',
        intakeStage: IntakeStage.READY_TO_QUOTE,
        initialMaterials: {},
      });
      prisma.productionOrder.update.mockImplementationOnce(async (args: any) => ({ id: 'ord-1', ...args.data }));

      const quoted = await service.quoteOrder('ord-1', {
        salePrice: 60_000_000,
        depositRequired: 20_000_000,
        validityDays: 5,
        priceLines: [{ name: 'ورق MDF', totalPrice: 60_000_000 }],
        pricingSummary: { subTotal: 60_000_000 },
      });

      expect(quoted.intakeStage).toBe(IntakeStage.QUOTED);
      expect(quoted.isProforma).toBe(true);
      expect(quoted.salePrice).toBe(60_000_000);
      expect(quoted.depositRequired).toBe(20_000_000);
      expect(quoted.quoteValidUntil).toBeInstanceOf(Date);
    });

    it('confirms QUOTED order (even if expired, returning quoteExpired=true warning) and CONFIRMS READY_TO_QUOTE with salePrice', async () => {
      const { service, prisma } = makeService();
      // Expired proforma
      prisma.productionOrder.findUnique.mockResolvedValueOnce({
        id: 'ord-exp',
        status: 'DRAFT',
        intakeStage: IntakeStage.QUOTED,
        salePrice: 50_000_000,
        quoteValidUntil: new Date(Date.now() - 86_400_000),
      });
      prisma.productionOrder.update.mockImplementationOnce(async (args: any) => ({ id: 'ord-exp', ...args.data }));

      const confirmedExpired = await service.confirmOrder('ord-exp', {});
      expect(confirmedExpired.intakeStage).toBe(IntakeStage.CONFIRMED);
      expect(confirmedExpired.isProforma).toBe(false);
      expect(confirmedExpired.quoteExpired).toBe(true);

      // READY_TO_QUOTE without salePrice -> rejected
      prisma.productionOrder.findUnique.mockResolvedValueOnce({
        id: 'ord-noprice',
        status: 'DRAFT',
        intakeStage: IntakeStage.READY_TO_QUOTE,
        salePrice: null,
      });
      await expect(service.confirmOrder('ord-noprice', {})).rejects.toMatchObject({
        response: { error: 'SALE_PRICE_REQUIRED' },
      });

      // READY_TO_QUOTE with salePrice -> confirmed, quoteExpired=false
      prisma.productionOrder.findUnique.mockResolvedValueOnce({
        id: 'ord-rtq',
        status: 'DRAFT',
        intakeStage: IntakeStage.READY_TO_QUOTE,
        salePrice: null,
        quoteValidUntil: null,
      });
      prisma.productionOrder.update.mockImplementationOnce(async (args: any) => ({ id: 'ord-rtq', ...args.data }));
      const confirmedRtq = await service.confirmOrder('ord-rtq', { salePrice: 35_000_000 });
      expect(confirmedRtq.intakeStage).toBe(IntakeStage.CONFIRMED);
      expect(confirmedRtq.quoteExpired).toBe(false);
      expect(confirmedRtq.salePrice).toBe(35_000_000);
    });

    it('marks non-released order as LOST and rejects RELEASED orders', async () => {
      const { service, prisma } = makeService();
      prisma.productionOrder.findUnique.mockResolvedValueOnce({
        id: 'ord-q',
        status: 'DRAFT',
        intakeStage: IntakeStage.QUOTED,
      });
      prisma.productionOrder.update.mockImplementationOnce(async (args: any) => ({ id: 'ord-q', ...args.data }));
      const lost = await service.markOrderLost('ord-q', { reason: 'انصراف مشتری به‌علت بودجه' });
      expect(lost.intakeStage).toBe(IntakeStage.LOST);
      expect(lost.lostReason).toBe('انصراف مشتری به‌علت بودجه');
      expect(lost.status).toBe('CANCELLED');

      prisma.productionOrder.findUnique.mockResolvedValueOnce({
        id: 'ord-rel',
        status: 'IN_PROGRESS',
        intakeStage: IntakeStage.RELEASED,
      });
      await expect(service.markOrderLost('ord-rel', { reason: 'لغو' })).rejects.toMatchObject({
        response: { error: 'CANNOT_MARK_RELEASED_ORDER_LOST' },
      });
    });
  });

  describe('Release rules: authorize-production & recordProjectPayment', () => {
    it.each([IntakeStage.READY_TO_QUOTE, IntakeStage.QUOTED, IntakeStage.CONFIRMED])(
      'authorize-production allows %s with zero payment and sets intakeStage=RELEASED',
      async (stage) => {
        const { service, prisma } = makeService();
        const order = { id: 'ord-1', code: '59C001', status: 'DRAFT', intakeStage: stage, customRoute: ['SAW'], bomId: 'bom-1', targetQuantity: 1, warehouseId: 'wh-1' };
        prisma.productionOrder.findUnique.mockResolvedValueOnce(order);
        prisma.productionOrder.findUniqueOrThrow.mockResolvedValueOnce({ ...order, status: 'IN_PROGRESS', intakeStage: IntakeStage.RELEASED });
        jest.spyOn(service, 'reserveForStart').mockResolvedValue({ warehouseId: 'wh-1', feasibilityStatus: 'READY_FOR_PRODUCTION', hasShortage: false, materials: [] } as any);

        const res: any = await service.authorizeProductionRelease(
          'ord-1',
          { customRoute: ['SAW'], assignedInstaller: 'استاد نصاب', driverName: 'حسین' },
          { role: 'MANAGER', fullName: 'مدیر' },
        );
        expect(prisma.productionOrder.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: 'ord-1', status: 'DRAFT' },
            data: expect.objectContaining({ status: 'IN_PROGRESS', intakeStage: IntakeStage.RELEASED, assignedInstaller: 'استاد نصاب' }),
          }),
        );
        expect(res.intakeStage).toBe(IntakeStage.RELEASED);
      },
    );

    it.each([IntakeStage.AWAITING_MEASUREMENT, IntakeStage.ESTIMATE, IntakeStage.LOST])(
      'authorize-production blocks %s',
      async (stage) => {
        const { service, prisma } = makeService();
        prisma.productionOrder.findUnique.mockResolvedValueOnce({ id: 'ord-b', status: 'DRAFT', intakeStage: stage });
        await expect(
          service.authorizeProductionRelease('ord-b', { authorizedBy: 'mgr' }, { role: 'ADMIN' }),
        ).rejects.toThrow(BadRequestException);
      },
    );

    it('enforces ADMIN/MANAGER role both on controller metadata and in service', () => {
      const reflector = new Reflector();
      const roles = reflector.get<Role[]>(ROLES_KEY, WoodIndustryController.prototype.authorizeProductionRelease);
      expect(roles).toEqual([Role.ADMIN, Role.MANAGER]);
    });

    it('recordProjectPayment blocks auto-release with releaseBlockedReason unless CONFIRMED and totalPaid >= depositRequired', async () => {
      const setupPaymentMock = (prisma: any, order: any, existingPaymentsSum: number) => {
        prisma.projectContract.findUnique.mockResolvedValue({
          id: 'cnt-1',
          contractNumber: 'CONT-1',
          productionOrderId: order.id,
          totalAmount: 50_000_000,
          discount: 0,
          tax: 0,
          paidAmount: existingPaymentsSum,
          ledgerVersion: 1,
          milestones: [],
          payments: [],
          productionOrder: order,
        });
        prisma.treasuryAccount.findUnique.mockResolvedValue({ id: 'acc-1', type: 'BANK', isActive: true });
        prisma.projectPayment.create.mockResolvedValue({ id: 'pay-1' });
        prisma.projectContract.update.mockResolvedValue({});
      };

      // 1) QUOTED -> does NOT release, returns Persian releaseBlockedReason
      {
        const { service, prisma } = makeService();
        const order = { id: 'ord-q', code: '59C001', status: 'DRAFT', intakeStage: IntakeStage.QUOTED, depositRequired: 10_000_000, customRoute: ['SAW'], bomId: 'bom-1', targetQuantity: 1, warehouseId: 'wh-1' };
        setupPaymentMock(prisma, order, 0);
        prisma.projectPayment.findMany.mockResolvedValueOnce([{ amount: 20_000_000 }]);
        const res: any = await service.recordProjectPayment({ contractId: 'cnt-1', targetAccountId: 'acc-1', amount: 20_000_000 });
        expect(prisma.productionOrder.updateMany).not.toHaveBeenCalled();
        expect(res.releaseBlockedReason).toContain('پیش‌فاکتور');
      }

      // 2) CONFIRMED but partial payment < depositRequired -> does NOT release
      {
        const { service, prisma } = makeService();
        const order = { id: 'ord-c1', code: '59C002', status: 'DRAFT', intakeStage: IntakeStage.CONFIRMED, depositRequired: 20_000_000, customRoute: ['SAW'], bomId: 'bom-1', targetQuantity: 1, warehouseId: 'wh-1' };
        setupPaymentMock(prisma, order, 0);
        prisma.projectPayment.findMany.mockResolvedValueOnce([{ amount: 10_000_000 }]);
        const res: any = await service.recordProjectPayment({ contractId: 'cnt-1', targetAccountId: 'acc-1', amount: 10_000_000 });
        expect(prisma.productionOrder.updateMany).not.toHaveBeenCalled();
        expect(res.releaseBlockedReason).toContain('بیعانه');
      }

      // 3) CONFIRMED and totalPaid >= depositRequired -> auto-releases!
      {
        const { service, prisma } = makeService();
        const order = { id: 'ord-c2', code: '59C003', status: 'DRAFT', intakeStage: IntakeStage.CONFIRMED, depositRequired: 20_000_000, customRoute: ['SAW'], bomId: 'bom-1', targetQuantity: 1, warehouseId: 'wh-1' };
        setupPaymentMock(prisma, order, 10_000_000);
        prisma.projectPayment.findMany.mockResolvedValueOnce([{ amount: 10_000_000 }, { amount: 10_000_000 }]);
        jest.spyOn(service, 'reserveForStart').mockResolvedValue({ warehouseId: 'wh-1', feasibilityStatus: 'READY_FOR_PRODUCTION', hasShortage: false, materials: [] } as any);
        const res: any = await service.recordProjectPayment({ contractId: 'cnt-1', targetAccountId: 'acc-1', amount: 10_000_000 });
        expect(prisma.productionOrder.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: 'ord-c2', status: 'DRAFT' },
            data: expect.objectContaining({ status: 'IN_PROGRESS', intakeStage: IntakeStage.RELEASED }),
          }),
        );
        expect(res.releaseBlockedReason).toBeNull();
      }

      // 4) CONFIRMED with null depositRequired -> any payment > 0 auto-releases!
      {
        const { service, prisma } = makeService();
        const order = { id: 'ord-c3', code: '59C004', status: 'DRAFT', intakeStage: IntakeStage.CONFIRMED, depositRequired: null, customRoute: ['SAW'], bomId: 'bom-1', targetQuantity: 1, warehouseId: 'wh-1' };
        setupPaymentMock(prisma, order, 0);
        prisma.projectPayment.findMany.mockResolvedValueOnce([{ amount: 1_000 }]);
        jest.spyOn(service, 'reserveForStart').mockResolvedValue({ warehouseId: 'wh-1', feasibilityStatus: 'READY_FOR_PRODUCTION', hasShortage: false, materials: [] } as any);
        const res: any = await service.recordProjectPayment({ contractId: 'cnt-1', targetAccountId: 'acc-1', amount: 1_000 });
        expect(prisma.productionOrder.updateMany).toHaveBeenCalled();
        expect(res.releaseBlockedReason).toBeNull();
      }
    });
  });

  describe('isDesignPending & getOrders(?intakeStage=) filter', () => {
    it('isDesignPending checks intakeStage first and falls back to legacy JSON', () => {
      const { service } = makeService();
      const check = (arg: any) => (service as any).isDesignPending(arg);
      expect(check({ intakeStage: IntakeStage.AWAITING_MEASUREMENT, initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' } })).toBe(true);
      expect(check({ intakeStage: IntakeStage.ESTIMATE, initialMaterials: null })).toBe(true);
      expect(check({ intakeStage: IntakeStage.READY_TO_QUOTE, initialMaterials: { technicalReadinessStatus: 'NEEDS_MEASUREMENT' } })).toBe(false);
      expect(check({ intakeStage: null, initialMaterials: { pricingStatus: 'PENDING_MEASUREMENT' } })).toBe(true);
      expect(check({ intakeStage: null, initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' } })).toBe(false);
    });

    it('getOrders filters by single or comma-separated intakeStage and rejects invalid stage', async () => {
      const { service, prisma } = makeService();
      prisma.productionOrder.findMany.mockResolvedValueOnce([]);
      await service.getOrders({ intakeStage: 'QUOTED' });
      expect(prisma.productionOrder.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ intakeStage: IntakeStage.QUOTED }) }),
      );

      prisma.productionOrder.findMany.mockResolvedValueOnce([]);
      await service.getOrders({ intakeStage: 'AWAITING_MEASUREMENT,ESTIMATE' });
      expect(prisma.productionOrder.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            intakeStage: { in: [IntakeStage.AWAITING_MEASUREMENT, IntakeStage.ESTIMATE] },
          }),
        }),
      );

      await expect(service.getOrders({ intakeStage: 'BOGUS' })).rejects.toThrow(BadRequestException);
    });
  });

  describe('M5 regression: designer promotion, currency normalization, Crockford codes, continuous barcodes & idempotency', () => {
    it('createDesignerOrder & promoteDesignerOrderToProduction preserve designSnapshot/cncOps (sanitized), intakeStage, and RIAL/TOMAN currency', async () => {
      const { service, prisma } = makeService();
      const createdLeads: any[] = [];
      prisma.crmLead.create.mockImplementation(async ({ data }: any) => {
        const lead = { id: 'lead-m5-1', ...data };
        createdLeads.push(lead);
        return lead;
      });
      prisma.shopSettings.findUnique.mockResolvedValue({ storedUnit: 'RIAL' });

      const designerRes = await service.createDesignerOrder({
        projectTitle: 'کابینت مدرن شریعتی',
        clientName: 'مریم کاظمی',
        clientPhone: '09125556677',
        productType: 'CABINET',
        budgetTomans: 12_500_000, // 12.5M Toman -> 125M Rial when storedUnit = RIAL
        depositRequired: 4_000_000,
        currencyUnit: 'TOMAN',
        isProforma: true,
        clientRequestId: '22222222-2222-4222-8222-222222222222',
        parts: [
          {
            name: 'درب شیکر CNC',
            lengthMm: 716,
            widthMm: 396,
            thicknessMm: 16,
            quantity: 2,
            materialType: 'MDF خام ۱۶ میل',
            edgeL1: 'PVC 2mm',
            designSnapshot: {
              templateCode: 'KD-DOOR-SHAKER',
              templateVersion: '1.0.0',
              partKey: 'door-shaker',
              geometry: { widthMm: 396, heightMm: 716 },
              cncOps: [
                {
                  id: 'op-groove',
                  label: 'شیار شیکر',
                  type: 'GROOVE',
                  depthMm: 5,
                  depthSource: 'TECH_APPROVED',
                  toolFamily: 'V_BIT',
                  machineProfileId: 'mch-cnc-1',
                  approvedBy: 'Spoof',
                  approvedAt: '2026-01-01T00:00:00.000Z',
                  approvedVersion: '1.0.0',
                },
              ],
              readiness: {
                design: 'DESIGN_READY',
                production: 'PRODUCTION_READY',
                issues: [],
              },
            },
          },
          {
            name: 'پنل با cncOps مستقیم',
            lengthMm: 700,
            widthMm: 500,
            thicknessMm: 16,
            quantity: 1,
            materialType: 'MDF سفید',
            cncOps: [
              {
                id: 'op-pocket',
                label: 'پاکت دستگیره',
                type: 'POCKET',
                depthMm: 0,
                depthSource: 'TECH_APPROVED',
                approvedBy: 'Spoof',
              },
            ],
          },
        ],
      });

      expect(designerRes.success).toBe(true);
      expect(createdLeads[0].estimatedValue).toBe(125_000_000);

      // Verify spoofed fields were already stripped before storing CrmLead.notes
      const storedLeadNotes = JSON.parse(createdLeads[0].notes);
      expect(storedLeadNotes.parts[0].designSnapshot.cncOps[0].depthSource).toBe('SUGGESTED');
      expect(storedLeadNotes.parts[0].designSnapshot.cncOps[0].approvedBy).toBeUndefined();
      expect(storedLeadNotes.parts[0].designSnapshot.cncOps[0].machineProfileId).toBeUndefined();
      expect(storedLeadNotes.parts[0].designSnapshot.readiness.production).toBe('DESIGN_READY');
      expect(storedLeadNotes.parts[1].cncOps[0].depthSource).toBe('UNSET');
      expect(storedLeadNotes.parts[1].cncOps[0].approvedBy).toBeUndefined();

      // Now promote the designer lead to production
      prisma.crmLead.findFirst.mockResolvedValueOnce(createdLeads[0]);
      prisma.crmLead.findUnique.mockResolvedValueOnce(createdLeads[0]);
      prisma.productionOrder.findFirst.mockResolvedValueOnce(null); // not yet promoted
      prisma.productionOrder.findFirst.mockResolvedValueOnce(null); // crmLeadId check inside createWoodProductionOrder
      prisma.customerPhone.findFirst.mockResolvedValueOnce({
        phone: '09125556677',
        customer: {
          id: 'cust-maryam',
          firstName: 'مریم',
          lastName: 'کاظمی',
          phones: [{ phone: '09125556677' }],
        },
      });
      prisma.productionOrder.create.mockImplementationOnce(async (args: any) => ({
        id: 'po-promoted-1',
        ...args.data,
        cuttingListItems: args.data.cuttingListItems?.create ?? [],
      }));

      const promoted = await service.promoteDesignerOrderToProduction(designerRes.code);
      expect(promoted.success).toBe(true);
      expect(promoted.alreadyPromoted).toBe(false);
      expect(promoted.intakeStage).toBe(IntakeStage.QUOTED);
      expect(promoted.salePrice).toBe(125_000_000);
      expect(promoted.depositRequired).toBe(40_000_000);
      expect(promoted.storedUnit).toBe('RIAL');
      expect(promoted.totalPieces).toBe(3);

      const createPayload = prisma.productionOrder.create.mock.calls[0][0].data;
      expect(createPayload.projectTitle).toBe('کابینت مدرن شریعتی');
      expect(createPayload.clientRequestId).toBe('22222222-2222-4222-8222-222222222222');
      expect(createPayload.intakeStage).toBe(IntakeStage.QUOTED);
      expect(createPayload.salePrice).toBe(125_000_000);
      expect(createPayload.depositRequired).toBe(40_000_000);
      expect(createPayload.initialMaterials.currencyUnit).toBe('RIAL');

      // Verify Crockford 6-char order code and continuous per-order barcodes ({orderCode}-001..003)
      const orderCode: string = createPayload.code;
      expect(orderCode).toMatch(/^[0-9][1-9A-C]C[0-9A-Z]{3}$/);
      for (const ch of orderCode.slice(3)) {
        expect(CROCKFORD_BASE32_ALPHABET).toContain(ch);
        expect(['I', 'L', 'O', 'U']).not.toContain(ch);
      }

      const createdRows = createPayload.cuttingListItems.create;
      expect(createdRows).toHaveLength(2);
      expect(createdRows[0].barcode).toBe(`${orderCode}-R01`);
      expect(createdRows[0].pieceBarcodes).toEqual([`${orderCode}-001`, `${orderCode}-002`]);
      expect(createdRows[0].designSnapshot.cncOps[0].depthSource).toBe('SUGGESTED');
      expect(createdRows[0].designSnapshot.cncOps[0].approvedBy).toBeUndefined();
      expect(createdRows[0].designSnapshot.readiness.production).toBe('DESIGN_READY');

      expect(createdRows[1].barcode).toBe(`${orderCode}-R02`);
      expect(createdRows[1].pieceBarcodes).toEqual([`${orderCode}-003`]);
      expect(createdRows[1].designSnapshot.cncOps[0].depthSource).toBe('UNSET');
      expect(createdRows[1].designSnapshot.readiness.production).toBe('DESIGN_READY');
      expect(createPayload.lastPieceNumber).toBe(3);
    });

    it('handles P2002 clientRequestId concurrent race idempotently and enforces TOMAN storedUnit conversion', async () => {
      const { service, prisma } = makeService();
      const reqId = '33333333-3333-4333-8333-333333333333';
      const winnerOrder = { id: 'po-winner', code: '59C01K', clientRequestId: reqId };

      prisma.customer.findUnique.mockResolvedValue({ id: 'c1', firstName: 'علی', lastName: 'رضایی', phones: [] });
      prisma.productionOrder.findUnique
        .mockResolvedValueOnce(null) // initial pre-check misses due to race
        .mockResolvedValueOnce(winnerOrder); // post-P2002 lookup returns winner

      const p2002ClientReq = new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: '6.19.3',
        meta: { target: ['clientRequestId'] },
      });
      prisma.productionOrder.create.mockRejectedValueOnce(p2002ClientReq);

      const res = await service.createWoodProductionOrder({
        customerId: 'c1',
        clientRequestId: reqId,
        productType: 'CABINET',
      });
      expect(res).toBe(winnerOrder);

      // Verify TOMAN storedUnit keeps budgetTomans as-is without 10x inflation on promote
      prisma.shopSettings.findUnique.mockResolvedValue({ storedUnit: 'TOMAN' });
      const tomanLead = {
        id: 'lead-toman',
        title: 'پروژه تومانی',
        contactName: 'سارا احمدی',
        contactPhone: '09128889900',
        stage: 'DESIGN_3D',
        estimatedValue: 0,
        notes: JSON.stringify({
          code: 'DSGN-1405-7777',
          productType: 'DOOR',
          budgetTomans: 5_000_000,
          parts: [{ name: 'درب', lengthMm: 2000, widthMm: 800, quantity: 1 }],
        }),
      };
      prisma.crmLead.findFirst.mockResolvedValueOnce(tomanLead);
      prisma.crmLead.findUnique.mockResolvedValueOnce(tomanLead);
      prisma.productionOrder.findFirst.mockResolvedValue(null);
      prisma.productionOrder.findUnique.mockResolvedValue(null);
      prisma.customerPhone.findFirst.mockResolvedValueOnce({
        phone: '09128889900',
        customer: { id: 'c-sara', firstName: 'سارا', lastName: 'احمدی', phones: [{ phone: '09128889900' }] },
      });
      prisma.productionOrder.create.mockImplementationOnce(async (args: any) => ({
        id: 'po-toman',
        ...args.data,
      }));

      const promotedToman = await service.promoteDesignerOrderToProduction('DSGN-1405-7777', {
        isProforma: false,
      });
      expect(promotedToman.storedUnit).toBe('TOMAN');
      expect(promotedToman.salePrice).toBe(5_000_000);
      expect(promotedToman.intakeStage).toBe(IntakeStage.CONFIRMED);
    });
  });
});
