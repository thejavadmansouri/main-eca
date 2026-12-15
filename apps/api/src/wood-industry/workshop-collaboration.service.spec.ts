import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  computeEffectiveCollaboratorShares,
  WorkshopCollaborationService,
} from './workshop-collaboration.service';

describe('WorkshopCollaborationService', () => {
  describe('computeEffectiveCollaboratorShares', () => {
    it('splits equally among active collaborators when sharePercent is null', () => {
      const shares = computeEffectiveCollaboratorShares([
        { userId: 'u1', operatorName: 'مرادی', role: 'LEAD', status: 'ACTIVE', sharePercent: null },
        { userId: 'u2', operatorName: 'رضایی', role: 'HELPER', status: 'ACTIVE', sharePercent: null },
        { userId: 'u3', operatorName: 'کریمی', role: 'HELPER', status: 'FINISHED', sharePercent: null },
      ]);

      expect(shares.get('u1')).toBe(50);
      expect(shares.get('u2')).toBe(50);
      expect(shares.has('u3')).toBe(false);
    });

    it('honors custom shares like 70% lead and 30% helper', () => {
      const shares = computeEffectiveCollaboratorShares([
        { userId: 'u1', operatorName: 'مرادی', role: 'LEAD', status: 'ACTIVE', sharePercent: 70 },
        { userId: 'u2', operatorName: 'رضایی', role: 'HELPER', status: 'ACTIVE', sharePercent: 30 },
      ]);

      expect(shares.get('u1')).toBe(70);
      expect(shares.get('u2')).toBe(30);
    });
  });

  it('auto-seeds station lead and splits 50/50 when a helper self-joins by scanning part barcode', async () => {
    const rows: any[] = [];
    const prisma: any = {
      productionOrder: { findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null) },
      cuttingListItem: {
        findFirst: jest.fn().mockResolvedValue({
          productionOrder: { id: 'ord-1', code: 'MO-100', status: 'IN_PROGRESS', projectTitle: 'کابینت' },
        }),
      },
      workstation: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ws-paint',
          code: 'PAINT',
          name: 'سالن رنگ',
          assignedUserId: 'lead-1',
          assignedUserName: 'استاد مرادی',
        }),
      },
      user: {
        findUnique: jest.fn(({ where }: any) => {
          if (where.id === 'helper-1') return Promise.resolve({ id: 'helper-1', username: 'reza', fullName: 'رضا کمک‌کار', isActive: true });
          if (where.id === 'lead-1') return Promise.resolve({ id: 'lead-1', username: 'moradi', fullName: 'استاد مرادی', isActive: true });
          return Promise.resolve(null);
        }),
      },
      stationCollaborator: {
        findUnique: jest.fn(({ where }: any) => {
          const key = where.productionOrderId_stationCode_userId;
          return Promise.resolve(
            rows.find(
              (r) =>
                r.productionOrderId === key.productionOrderId &&
                r.stationCode === key.stationCode &&
                r.userId === key.userId,
            ) ?? null,
          );
        }),
        findMany: jest.fn(() => Promise.resolve([...rows])),
        updateMany: jest.fn(() => Promise.resolve({ count: rows.length })),
        create: jest.fn(({ data }: any) => {
          const created = { id: `col-${rows.length + 1}`, accumulatedMinutes: 0, weightedPieces: 0, rawPiecesCount: 0, ...data };
          rows.push(created);
          return Promise.resolve(created);
        }),
      },
      $transaction: jest.fn((fn: any) => fn(prisma)),
    };

    const service = new WorkshopCollaborationService(prisma);
    const res = await service.joinCollaborator(
      { orderOrPartBarcode: 'CUT-500-2', stationCode: 'PAINT' },
      { userId: 'helper-1', role: 'STAFF', fullName: 'رضا کمک‌کار' },
    );

    expect(res.order.id).toBe('ord-1');
    expect(res.collaborators).toHaveLength(2);
    const lead = res.collaborators.find((c: any) => c.userId === 'lead-1');
    const helper = res.collaborators.find((c: any) => c.userId === 'helper-1');
    expect(lead?.role).toBe('LEAD');
    expect(helper?.role).toBe('HELPER');
    expect(lead?.effectiveSharePercent).toBe(50);
    expect(helper?.effectiveSharePercent).toBe(50);
  });

  it('prevents non-lead staff from adding another user or changing share percentages', async () => {
    const prisma: any = {
      productionOrder: {
        findUnique: jest.fn().mockResolvedValue({ id: 'ord-1', code: 'MO-100', status: 'IN_PROGRESS' }),
      },
      workstation: {
        findFirst: jest.fn().mockResolvedValue({ code: 'PAINT', assignedUserId: 'lead-1' }),
      },
      stationCollaborator: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const service = new WorkshopCollaborationService(prisma);

    await expect(
      service.joinCollaborator(
        { productionOrderId: 'ord-1', stationCode: 'PAINT', helperUserId: 'helper-2' },
        { userId: 'helper-1', role: 'STAFF' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      service.updateShares(
        {
          productionOrderId: 'ord-1',
          stationCode: 'PAINT',
          shares: [
            { userId: 'lead-1', sharePercent: 70 },
            { userId: 'helper-1', sharePercent: 30 },
          ],
        },
        { userId: 'helper-1', role: 'STAFF' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects share updates that do not sum to 100%', async () => {
    const prisma: any = {};
    const service = new WorkshopCollaborationService(prisma);

    await expect(
      service.updateShares(
        {
          productionOrderId: 'ord-1',
          stationCode: 'PAINT',
          shares: [
            { userId: 'lead-1', sharePercent: 80 },
            { userId: 'helper-1', sharePercent: 30 },
          ],
        },
        { userId: 'admin-1', role: 'ADMIN' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accumulates elapsed minutes when finishing a collaborator session', async () => {
    const startedAt = new Date(Date.now() - 45 * 60_000);
    const row = {
      id: 'col-2',
      productionOrderId: 'ord-1',
      stationCode: 'PAINT',
      userId: 'helper-1',
      operatorName: 'رضا کمک‌کار',
      role: 'HELPER',
      status: 'ACTIVE',
      startedAt,
      accumulatedMinutes: 15,
      weightedPieces: 4.5,
      rawPiecesCount: 9,
      sharePercent: 50,
    };
    const prisma: any = {
      stationCollaborator: {
        findUnique: jest.fn().mockResolvedValue(row),
        update: jest.fn(({ data }: any) => Promise.resolve({ ...row, ...data })),
        findMany: jest.fn().mockResolvedValue([{ ...row, status: 'FINISHED', accumulatedMinutes: 60 }]),
      },
    };

    const service = new WorkshopCollaborationService(prisma);
    const res = await service.finishCollaborator('col-2', {}, { userId: 'helper-1', role: 'STAFF' });

    expect(res.finished.status).toBe('FINISHED');
    expect(res.finished.accumulatedMinutes).toBeGreaterThanOrEqual(59.9);
  });

  it('applies persisted multi-staff station team onto an order in one click with default shares and roleTitles', async () => {
    const rows: any[] = [];
    const savedPaintRoster = [
      { userId: 'u-p1', fullName: 'استاد مرادی', roleTitle: 'پاشش رنگ نهایی', role: 'LEAD', defaultSharePercent: 50, isActive: true },
      { userId: 'u-p2', fullName: 'رضا کریمی', roleTitle: 'آستر و بتونه', role: 'HELPER', defaultSharePercent: 30, isActive: true },
      { userId: 'u-p3', fullName: 'حسن حسنی', roleTitle: 'سنباده', role: 'HELPER', defaultSharePercent: 20, isActive: true },
      { userId: 'u-inactive', fullName: 'کاربر مرخصی', roleTitle: 'کمکی', role: 'HELPER', defaultSharePercent: 0, isActive: false },
    ];
    const prisma: any = {
      productionOrder: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ord-paint-1',
          code: 'MO-200',
          status: 'IN_PROGRESS',
          projectTitle: 'پروژه رنگ پلی‌اورتان',
        }),
      },
      workstation: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ws-paint',
          code: 'PAINT',
          name: 'سالن رنگ',
          assignedUserId: 'u-p1',
          assignedUserName: 'استاد مرادی',
        }),
      },
      customField: {
        findUnique: jest.fn().mockResolvedValue({ id: 'cf-teams' }),
      },
      customFieldValue: {
        findUnique: jest.fn().mockResolvedValue({ value: JSON.stringify(savedPaintRoster) }),
      },
      user: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'u-p1', username: 'moradi', fullName: 'استاد مرادی' },
          { id: 'u-p2', username: 'karimi', fullName: 'رضا کریمی' },
          { id: 'u-p3', username: 'hasani', fullName: 'حسن حسنی' },
        ]),
      },
      stationCollaborator: {
        findUnique: jest.fn(({ where }: any) => {
          const key = where.productionOrderId_stationCode_userId;
          return Promise.resolve(
            rows.find(
              (r) =>
                r.productionOrderId === key.productionOrderId &&
                r.stationCode === key.stationCode &&
                r.userId === key.userId,
            ) ?? null,
          );
        }),
        findMany: jest.fn(() => Promise.resolve([...rows])),
        updateMany: jest.fn(({ where, data }: any) => {
          for (const r of rows) {
            if (
              r.productionOrderId === where.productionOrderId &&
              r.stationCode === where.stationCode &&
              (!where.userId || r.userId === where.userId)
            ) {
              Object.assign(r, data);
            }
          }
          return Promise.resolve({ count: rows.length });
        }),
        create: jest.fn(({ data }: any) => {
          const created = {
            id: `col-${rows.length + 1}`,
            accumulatedMinutes: 0,
            weightedPieces: 0,
            rawPiecesCount: 0,
            ...data,
          };
          rows.push(created);
          return Promise.resolve(created);
        }),
        update: jest.fn(({ where, data }: any) => {
          const found = rows.find((r) => r.id === where.id);
          if (found) Object.assign(found, data);
          return Promise.resolve(found);
        }),
      },
      $transaction: jest.fn((arg: any) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg))),
    };

    const service = new WorkshopCollaborationService(prisma);
    const applied = await service.applyStationTeam(
      { productionOrderId: 'ord-paint-1', stationCode: 'PAINT' },
      { userId: 'mgr-1', role: 'MANAGER', fullName: 'مدیر کارگاه' },
    );

    expect(applied.appliedCount).toBe(3);
    expect(applied.collaborators).toHaveLength(3);
    expect(applied.collaborators.find((c: any) => c.userId === 'u-p1')?.effectiveSharePercent).toBe(50);
    expect(applied.collaborators.find((c: any) => c.userId === 'u-p1')?.role).toBe('LEAD');
    expect(applied.collaborators.find((c: any) => c.userId === 'u-p1')?.notes).toBe('پاشش رنگ نهایی');
    expect(applied.collaborators.find((c: any) => c.userId === 'u-p2')?.effectiveSharePercent).toBe(30);
    expect(applied.collaborators.find((c: any) => c.userId === 'u-p3')?.effectiveSharePercent).toBe(20);
    expect(applied.collaborators.find((c: any) => c.userId === 'u-inactive')).toBeUndefined();

    // Manager can subsequently adjust shares via updateShares
    const adjusted = await service.updateShares(
      {
        productionOrderId: 'ord-paint-1',
        stationCode: 'PAINT',
        shares: [
          { userId: 'u-p1', sharePercent: 40 },
          { userId: 'u-p2', sharePercent: 35 },
          { userId: 'u-p3', sharePercent: 25 },
        ],
      },
      { userId: 'mgr-1', role: 'MANAGER' },
    );
    expect(adjusted.find((c: any) => c.userId === 'u-p1')?.effectiveSharePercent).toBe(40);
    expect(adjusted.find((c: any) => c.userId === 'u-p2')?.effectiveSharePercent).toBe(35);
    expect(adjusted.find((c: any) => c.userId === 'u-p3')?.effectiveSharePercent).toBe(25);
  });

  it('prevents non-lead staff from calling applyStationTeam', async () => {
    const prisma: any = {
      productionOrder: {
        findUnique: jest.fn().mockResolvedValue({ id: 'ord-1', code: 'MO-100', status: 'IN_PROGRESS' }),
      },
      workstation: {
        findFirst: jest.fn().mockResolvedValue({ code: 'PAINT', assignedUserId: 'u-p1' }),
      },
      stationCollaborator: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const service = new WorkshopCollaborationService(prisma);

    await expect(
      service.applyStationTeam(
        { productionOrderId: 'ord-1', stationCode: 'PAINT' },
        { userId: 'u-random', role: 'STAFF' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('computes collaborator shares independently per station when listOrderCollaborators is called without stationCode', async () => {
    const now = new Date();
    const multiStationRows = [
      {
        id: 'col-paint-1',
        productionOrderId: 'ord-multi',
        stationCode: 'PAINT',
        userId: 'u-shared',
        operatorName: 'استاد مرادی',
        role: 'LEAD',
        status: 'ACTIVE',
        sharePercent: null,
        startedAt: now,
        accumulatedMinutes: 10,
      },
      {
        id: 'col-paint-2',
        productionOrderId: 'ord-multi',
        stationCode: 'paint',
        userId: 'u-paint-helper',
        operatorName: 'رضا نقاش',
        role: 'HELPER',
        status: 'ACTIVE',
        sharePercent: null,
        startedAt: now,
        accumulatedMinutes: 5,
      },
      {
        id: 'col-assm-1',
        productionOrderId: 'ord-multi',
        stationCode: 'ASSM',
        userId: 'u-shared',
        operatorName: 'استاد مرادی',
        role: 'HELPER',
        status: 'ACTIVE',
        sharePercent: null,
        startedAt: now,
        accumulatedMinutes: 8,
      },
      {
        id: 'col-assm-2',
        productionOrderId: 'ord-multi',
        stationCode: 'ASSM',
        userId: 'u-assm-lead',
        operatorName: 'علی مونتاژکار',
        role: 'LEAD',
        status: 'ACTIVE',
        sharePercent: null,
        startedAt: now,
        accumulatedMinutes: 12,
      },
    ];

    const prisma: any = {
      stationCollaborator: {
        findMany: jest.fn().mockResolvedValue(multiStationRows),
      },
    };
    const service = new WorkshopCollaborationService(prisma);

    const res = await service.listOrderCollaborators('ord-multi');

    expect(res).toHaveLength(4);
    const paintRows = res.filter((r: any) => r.stationCode.toUpperCase() === 'PAINT');
    const assmRows = res.filter((r: any) => r.stationCode.toUpperCase() === 'ASSM');

    expect(paintRows.map((r: any) => r.effectiveSharePercent)).toEqual([50, 50]);
    expect(assmRows.map((r: any) => r.effectiveSharePercent)).toEqual([50, 50]);
    expect(paintRows.reduce((s: number, r: any) => s + r.effectiveSharePercent, 0)).toBe(100);
    expect(assmRows.reduce((s: number, r: any) => s + r.effectiveSharePercent, 0)).toBe(100);

    // Also verify no userId collision when the same operator has distinct custom shares across stations
    const customRows = [
      { ...multiStationRows[0], sharePercent: 70 },
      { ...multiStationRows[1], sharePercent: 30 },
      { ...multiStationRows[2], sharePercent: 40 },
      { ...multiStationRows[3], sharePercent: 60 },
    ];
    prisma.stationCollaborator.findMany.mockResolvedValueOnce(customRows);

    const customRes = await service.listOrderCollaborators('ord-multi');
    const sharedOnPaint = customRes.find((r: any) => r.id === 'col-paint-1');
    const sharedOnAssm = customRes.find((r: any) => r.id === 'col-assm-1');
    expect(sharedOnPaint?.effectiveSharePercent).toBe(70);
    expect(sharedOnAssm?.effectiveSharePercent).toBe(40);
  });
});
