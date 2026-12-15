import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { RolesGuard } from '../auth/roles.guard';
import { SuppliersController } from '../suppliers/suppliers.controller';
import { DriversService } from '../drivers/drivers.service';
import { LocationsService } from './locations.service';

describe('Locations, Drivers & Suppliers (#44, #45, #49)', () => {
  describe('SuppliersController RBAC (#45)', () => {
    it('restricts all SuppliersController routes to ADMIN and MANAGER', () => {
      const reflector = new Reflector();
      const guard = new RolesGuard(reflector);

      const makeCtx = (role: Role): ExecutionContext =>
        ({
          getHandler: () => SuppliersController.prototype.findAll,
          getClass: () => SuppliersController,
          switchToHttp: () => ({
            getRequest: () => ({ user: { userId: 'u1', role } }),
          }),
        }) as unknown as ExecutionContext;

      expect(guard.canActivate(makeCtx(Role.ADMIN))).toBe(true);
      expect(guard.canActivate(makeCtx(Role.MANAGER))).toBe(true);
      expect(guard.canActivate(makeCtx(Role.STAFF))).toBe(false);
      expect(guard.canActivate(makeCtx(Role.SALES))).toBe(false);
    });
  });

  describe('DriversService code generation (#49)', () => {
    it('uses MAX numeric suffix after deletion and retries on P2002', async () => {
      const prisma: any = {
        driver: {
          // Even though only 2 drivers remain (after deleting DRV-102), max is 105 -> next is DRV-106
          findMany: jest.fn().mockResolvedValue([{ code: 'DRV-101' }, { code: 'DRV-105' }]),
          create: jest
            .fn()
            .mockRejectedValueOnce({ code: 'P2002' })
            .mockImplementationOnce(async ({ data }: any) => ({ id: 'd1', ...data })),
        },
      };

      const service = new DriversService(prisma);
      const created = await service.create({
        fullName: 'Ali',
        mobile: '09120000000',
        plateNumber: '12A345',
        vehicleType: 'وانت',
      });

      expect(prisma.driver.create).toHaveBeenCalledTimes(2);
      expect(prisma.driver.create.mock.calls[0][0].data.code).toBe('DRV-106');
      expect(prisma.driver.create.mock.calls[1][0].data.code).toBe('DRV-107');
      expect(created?.code).toBe('DRV-107');
    });
  });

  describe('LocationsService atomicity & code-gen (#44 & #49)', () => {
    it('reads subtree stock and history inside $transaction after locking in remove() (#44)', async () => {
      const callOrder: string[] = [];
      const tx: any = {
        $queryRaw: jest.fn().mockImplementation(async () => {
          callOrder.push('LOCK');
          return [];
        }),
        location: {
          findMany: jest.fn().mockResolvedValue([]),
          findFirst: jest.fn().mockResolvedValue({ id: 'dest-1' }),
          updateMany: jest.fn().mockImplementation(async () => {
            callOrder.push('DEACTIVATE');
            return { count: 1 };
          }),
          deleteMany: jest.fn(),
        },
        inventory: {
          count: jest.fn().mockResolvedValue(1),
          findMany: jest.fn().mockImplementation(async () => {
            callOrder.push('READ_STOCK');
            return [{ productId: 'p1', locationId: 'loc-1', quantity: 4 }];
          }),
        },
        inventoryLog: { count: jest.fn().mockResolvedValue(0) },
        pendingOperation: { count: jest.fn().mockResolvedValue(0) },
        inventoryCount: { count: jest.fn().mockResolvedValue(0) },
        inventorySessionLocation: { count: jest.fn().mockResolvedValue(0) },
        printJobItem: { count: jest.fn().mockResolvedValue(0) },
        productCreationRequest: { count: jest.fn().mockResolvedValue(0) },
      };

      const prisma: any = {
        location: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'loc-1',
            name: 'Shelf 1',
            warehouseId: 'wh-1',
          }),
        },
        $transaction: jest.fn(async (fn: any) => {
          callOrder.push('TX_START');
          return fn(tx);
        }),
      };

      const op: any = {
        execute: jest.fn().mockImplementation(async () => {
          callOrder.push('MOVE_STOCK');
          return { success: true };
        }),
      };

      const service = new LocationsService(prisma, {} as any, op);
      const res = await service.remove('loc-1', {
        stockAction: 'transfer',
        destinationLocationId: 'dest-1',
      });

      expect(callOrder[0]).toBe('TX_START');
      expect(callOrder.indexOf('LOCK')).toBeLessThan(callOrder.indexOf('READ_STOCK'));
      expect(callOrder.indexOf('READ_STOCK')).toBeLessThan(callOrder.indexOf('MOVE_STOCK'));
      expect(callOrder.indexOf('MOVE_STOCK')).toBeLessThan(callOrder.indexOf('DEACTIVATE'));
      expect(res.mode).toBe('deactivated');
      expect(res.movedUnits).toBe(4);
    });

    it('retries auto-generated sibling location code on P2002 inside $transaction (#49)', async () => {
      const tx: any = {
        location: {
          findMany: jest.fn().mockResolvedValue([{ code: 'WH-01' }, { code: 'WH-03' }]),
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest
            .fn()
            .mockRejectedValueOnce({ code: 'P2002' })
            .mockImplementationOnce(async ({ data }: any) => data),
        },
      };
      const prisma: any = {
        locationType: {
          findUnique: jest.fn().mockResolvedValue({ id: 't1', warehouseId: 'wh-1', depth: 0 }),
        },
        warehouse: {
          findUnique: jest.fn().mockResolvedValue({ code: 'WH' }),
        },
        $transaction: jest.fn((fn: any) => fn(tx)),
      };

      const service = new LocationsService(prisma, {} as any, {} as any);
      const created = await service.create({ name: 'Row', typeId: 't1' });

      expect(tx.location.create).toHaveBeenCalledTimes(2);
      expect(tx.location.create.mock.calls[0][0].data.code).toBe('WH-04');
      expect(tx.location.create.mock.calls[1][0].data.code).toBe('WH-05');
      expect(created?.code).toBe('WH-05');
    });
  });
});
