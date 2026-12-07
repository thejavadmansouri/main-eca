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
});
