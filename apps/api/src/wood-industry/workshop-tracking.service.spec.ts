import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { WorkshopTrackingService } from './workshop-tracking.service';

const serviceWith = (prisma: any) =>
  new WorkshopTrackingService(prisma as any);

const openSession = (overrides: Record<string, any> = {}) => ({
  id: 'session-1',
  productionOrderId: 'order-1',
  partId: null,
  stationCode: 'CNC',
  operatorUserId: 'operator-1',
  operatorName: 'Operator',
  notes: null,
  status: 'ACTIVE',
  startedAt: new Date(Date.now() - 30 * 60 * 1000),
  endedAt: null,
  durationMinutes: null,
  ...overrides,
});

describe('WorkshopTrackingService', () => {
  describe('startWorkSession', () => {
    it('locks the operator row before looking for active sessions', async () => {
      const created = { id: 'session-new' };
      const tx = {
        operatorWorkSession: {
          findUnique: jest.fn().mockResolvedValue(null),
          findFirst: jest.fn().mockResolvedValue(null),
          findMany: jest.fn().mockResolvedValue([]),
          create: jest.fn().mockResolvedValue(created),
        },
        $queryRaw: jest.fn().mockResolvedValue([{ id: 'operator-1' }]),
      };
      const prisma = { $transaction: jest.fn((fn: any) => fn(tx)) };

      const result = await serviceWith(prisma).startWorkSession(
        { requestId: 'request-1', stationCode: 'CNC' },
        { userId: 'operator-1' },
      );

      expect(result).toBe(created);
      const lockCall = tx.$queryRaw.mock.calls.find(([strings]: any[]) =>
        strings.join('').includes('"User"'),
      );
      expect(lockCall).toBeDefined();
      expect(lockCall[0].join('')).toContain('FOR UPDATE');
      expect(lockCall![1]).toBe('operator-1');
      expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        tx.operatorWorkSession.findFirst.mock.invocationCallOrder[0],
      );
    });

    it('returns the original session for an identical replay', async () => {
      const replay = openSession({
        requestId: 'request-1',
        productionOrderId: null,
      });
      const tx = {
        operatorWorkSession: {
          findUnique: jest.fn().mockResolvedValue(replay),
          create: jest.fn(),
        },
        $queryRaw: jest.fn(),
      };
      const prisma = { $transaction: jest.fn((fn: any) => fn(tx)) };

      const result = await serviceWith(prisma).startWorkSession(
        { requestId: 'request-1', stationCode: 'CNC' },
        { userId: 'operator-1' },
      );

      expect(result).toBe(replay);
      expect(tx.operatorWorkSession.create).not.toHaveBeenCalled();
      expect(tx.$queryRaw).not.toHaveBeenCalled();
    });

    it('rejects a replay whose part differs', async () => {
      const replay = openSession({ partId: 'part-1' });
      const tx = {
        operatorWorkSession: { findUnique: jest.fn().mockResolvedValue(replay) },
      };
      const prisma = { $transaction: jest.fn((fn: any) => fn(tx)) };

      await expect(
        serviceWith(prisma).startWorkSession(
          { requestId: 'request-1', stationCode: 'CNC', partId: 'part-2' },
          { userId: 'operator-1' },
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects a replay from a different actor', async () => {
      const replay = openSession({ operatorUserId: 'operator-2' });
      const tx = {
        operatorWorkSession: { findUnique: jest.fn().mockResolvedValue(replay) },
      };
      const prisma = { $transaction: jest.fn((fn: any) => fn(tx)) };

      await expect(
        serviceWith(prisma).startWorkSession(
          { requestId: 'request-1', stationCode: 'CNC' },
          { userId: 'operator-1' },
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('validates the replay even on a unique-conflict fallback', async () => {
      const replay = openSession({ partId: 'part-2' });
      const error = new Prisma.PrismaClientKnownRequestError('duplicate', {
        code: 'P2002',
        clientVersion: 'test',
      });
      const prisma = {
        $transaction: jest.fn().mockRejectedValue(error),
        operatorWorkSession: { findUnique: jest.fn().mockResolvedValue(replay) },
      };

      await expect(
        serviceWith(prisma).startWorkSession(
          { requestId: 'request-1', stationCode: 'CNC', partId: 'part-1' },
          { userId: 'operator-1' },
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('finishWorkSession', () => {
    it('locks the order and preserves a larger historical actualMinutes', async () => {
      const session = openSession();
      const closed = { ...session, status: 'CLOSED', durationMinutes: 30 };
      const tx = {
        $queryRaw: jest
          .fn()
          .mockResolvedValueOnce([{ id: 'session-1' }])
          .mockResolvedValueOnce([{ id: 'order-1', actualMinutes: 120 }]),
        operatorWorkSession: {
          findUnique: jest.fn().mockResolvedValue(session),
          update: jest.fn().mockResolvedValue(closed),
          aggregate: jest.fn().mockResolvedValue({
            _sum: { durationMinutes: 30 },
          }),
        },
        productionOrder: { update: jest.fn() },
      };
      const prisma = { $transaction: jest.fn((fn: any) => fn(tx)) };

      await serviceWith(prisma).finishWorkSession('session-1', {
        userId: 'operator-1',
      });

      const orderLock = tx.$queryRaw.mock.calls.find(([strings]: any[]) =>
        strings.join('').includes('"ProductionOrder"'),
      );
      expect(orderLock).toBeDefined();
      expect(orderLock![0].join('')).toContain('FOR UPDATE');
      expect(tx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
        tx.operatorWorkSession.aggregate.mock.invocationCallOrder[0],
      );
      expect(tx.productionOrder.update).not.toHaveBeenCalled();
    });

    it('updates actualMinutes when the aggregate exceeds the historical value', async () => {
      const session = openSession();
      const tx = {
        $queryRaw: jest
          .fn()
          .mockResolvedValueOnce([{ id: 'session-1' }])
          .mockResolvedValueOnce([{ id: 'order-1', actualMinutes: 10 }]),
        operatorWorkSession: {
          findUnique: jest.fn().mockResolvedValue(session),
          update: jest.fn().mockResolvedValue({ ...session, status: 'CLOSED' }),
          aggregate: jest.fn().mockResolvedValue({
            _sum: { durationMinutes: 45 },
          }),
        },
        productionOrder: { update: jest.fn() },
      };
      const prisma = { $transaction: jest.fn((fn: any) => fn(tx)) };

      await serviceWith(prisma).finishWorkSession('session-1', {
        userId: 'operator-1',
      });

      expect(tx.productionOrder.update).toHaveBeenCalledWith({
        where: { id: 'order-1' },
        data: { actualMinutes: 45 },
      });
    });
  });

  describe('issuePieceLabel', () => {
    const part = {
      id: 'part-1',
      quantity: 2,
      barcode: 'PART',
      partName: 'Leaf',
      lengthMm: 100,
      widthMm: 50,
      thicknessMm: 18,
      edgeL1: null,
      edgeL2: null,
      edgeW1: null,
      edgeW2: null,
      designSnapshot: null,
      productionOrderId: 'order-1',
      productionOrder: { id: 'order-1', code: 'ORD', customerName: 'C' },
    };

    const labelTx = (replay: Record<string, any>) => ({
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'part-1' }]),
      cuttingListItem: { findUnique: jest.fn().mockResolvedValue(part) },
      partBarcodePrintLog: {
        findUnique: jest.fn().mockResolvedValue(replay),
        count: jest.fn(),
        create: jest.fn(),
      },
    });

    const baseReplay = {
      partId: 'part-1',
      pieceIndex: 1,
      action: 'ISSUE',
      reason: 'INITIAL',
      notes: null,
      printedBy: 'Operator',
      userId: 'operator-1',
    };

    it('rejects a replay bound to another part', async () => {
      const tx = labelTx({ ...baseReplay, partId: 'part-2' });
      const prisma = { $transaction: jest.fn((fn: any) => fn(tx)) };

      await expect(
        serviceWith(prisma).issuePieceLabel(
          'part-1',
          { requestId: 'request-1' },
          { userId: 'operator-1', fullName: 'Operator' },
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(tx.partBarcodePrintLog.create).not.toHaveBeenCalled();
    });

    it('rejects a replay bound to another actor or payload', async () => {
      const otherActor = labelTx({ ...baseReplay, userId: 'operator-2' });
      const otherNotes = labelTx({ ...baseReplay });
      const prisma = (tx: any) => ({
        $transaction: jest.fn((fn: any) => fn(tx)),
      });

      await expect(
        serviceWith(prisma(otherActor)).issuePieceLabel(
          'part-1',
          { requestId: 'request-1' },
          { userId: 'operator-1' },
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      await expect(
        serviceWith(prisma(otherNotes)).issuePieceLabel(
          'part-1',
          { requestId: 'request-1', notes: 'different' },
          { userId: 'operator-1' },
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('05.04-F02: prioritizes verified kiosk operator identity over client dto.printedBy and station user name', async () => {
      const createdLogs: any[] = [];
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue([{ id: 'part-1' }]),
        cuttingListItem: {
          findUnique: jest.fn().mockResolvedValue(part),
          findUniqueOrThrow: jest.fn().mockResolvedValue(part),
          update: jest.fn().mockResolvedValue(part),
        },
        partBarcodePrintLog: {
          findUnique: jest.fn().mockResolvedValue(null),
          count: jest.fn().mockResolvedValue(0),
          create: jest.fn(async ({ data }: any) => {
            createdLogs.push(data);
            return data;
          }),
          findMany: jest.fn(async () => createdLogs),
        },
      };
      const prisma = { $transaction: jest.fn((fn: any) => fn(tx)) };

      await serviceWith(prisma).issuePieceLabel(
        'part-1',
        { requestId: 'request-kiosk-1', pieceIndex: 1, printedBy: 'تبلت ایستگاه ۱' },
        {
          userId: 'u-op-a',
          fullName: 'تبلت ایستگاه ۱',
          kioskOperator: {
            employeeId: 'emp-a',
            linkedUserId: 'u-op-a',
            stationUserId: 'u-station-1',
            personnelCode: '1001',
            fullName: 'رضا احمدی',
          },
        } as any,
      );

      expect(createdLogs).toHaveLength(1);
      expect(createdLogs[0].printedBy).toBe('رضا احمدی');
    });

    it('QA Gate 2 hygiene: rejects missing operator identity without falling back to placeholder operator names', async () => {
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue([{ id: 'part-1' }]),
        cuttingListItem: {
          findUnique: jest.fn().mockResolvedValue(part),
        },
        partBarcodePrintLog: {
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn(),
        },
        productionScanLog: {
          create: jest.fn(),
        },
      };
      const prisma = { $transaction: jest.fn((fn: any) => fn(tx)) };

      await expect(
        serviceWith(prisma).issuePieceLabel(
          'part-1',
          { requestId: 'request-anon-1', pieceIndex: 1 },
          {} as any,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        serviceWith(prisma).startWorkSession(
          { requestId: 'request-anon-sess', stationCode: 'SAW' },
          {} as any,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(tx.partBarcodePrintLog.create).not.toHaveBeenCalled();
    });
  });
});
