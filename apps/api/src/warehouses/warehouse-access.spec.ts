import { ForbiddenException } from '@nestjs/common';
import { WarehouseAccessService } from './warehouse-access.service';
import { InventoryService } from '../inventory/inventory.service';
import { InventoryTransferService } from '../inventory-transfer/inventory-transfer.service';
import { InventoryCountService } from '../inventory-count/inventory-count.service';
import { PurchasesService } from '../purchases/purchases.service';
import { LocationsService } from '../locations/locations.service';

describe('Multi-warehouse access control (UserWarehouseAccess)', () => {
  const WH_A = 'wh-a';
  const WH_B = 'wh-b';
  const LOC_A = 'loc-a';
  const LOC_B = 'loc-b';

  function makePrisma(accessRows: { warehouseId: string }[]): any {
    const locations: Record<string, { id: string; warehouseId: string; name: string; code: string; barcode: string }> = {
      [LOC_A]: { id: LOC_A, warehouseId: WH_A, name: 'A-01', code: 'A-01', barcode: 'LOC-A-01' },
      [LOC_B]: { id: LOC_B, warehouseId: WH_B, name: 'B-01', code: 'B-01', barcode: 'LOC-B-01' },
    };
    return {
      userWarehouseAccess: {
        findMany: jest.fn().mockResolvedValue(accessRows),
      },
      location: {
        findUnique: jest.fn(({ where }: any) => {
          if (where.id) return Promise.resolve(locations[where.id] ?? null);
          if (where.barcode) {
            return Promise.resolve(
              Object.values(locations).find((l) => l.barcode === where.barcode) ?? null,
            );
          }
          return Promise.resolve(null);
        }),
        findFirst: jest.fn(({ where }: any) => {
          if (where.barcode) {
            return Promise.resolve(
              Object.values(locations).find((l) => l.barcode === where.barcode) ?? null,
            );
          }
          return Promise.resolve(null);
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      locationType: {
        findUnique: jest.fn().mockResolvedValue({ id: 't1', warehouseId: WH_B, depth: 1 }),
      },
      inventory: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        aggregate: jest.fn().mockResolvedValue({ _sum: { quantity: 0 } }),
      },
      inventoryLog: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      inventoryCount: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue({
          id: 'cnt-b',
          locationId: LOC_B,
          status: 'FINISHED',
          location: { id: LOC_B, warehouseId: WH_B },
          items: [],
        }),
      },
      purchaseInvoice: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'pur-b',
          warehouseId: WH_B,
          workTasks: [],
        }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      $transaction: jest.fn((fn: any): Promise<any> =>
        typeof fn === 'function' ? fn(makePrisma(accessRows)) : Promise.all(fn),
      ),
    } as any;
  }

  const restrictedManager = { userId: 'mgr-1', role: 'MANAGER' };
  const adminUser = { userId: 'adm-1', role: 'ADMIN' };
  const unrestrictedStaff = { userId: 'stf-1', role: 'STAFF' };

  describe('WarehouseAccessService.resolveAllowedWarehouseIds', () => {
    it('returns null for ADMIN even if UserWarehouseAccess rows exist', async () => {
      const prisma = makePrisma([{ warehouseId: WH_A }]);
      const access = new WarehouseAccessService(prisma);
      expect(await access.resolveAllowedWarehouseIds(adminUser)).toBeNull();
      expect(prisma.userWarehouseAccess.findMany).not.toHaveBeenCalled();
    });

    it('returns null for non-ADMIN with 0 UserWarehouseAccess rows (back-compat)', async () => {
      const prisma = makePrisma([]);
      const access = new WarehouseAccessService(prisma);
      expect(await access.resolveAllowedWarehouseIds(unrestrictedStaff)).toBeNull();
    });

    it('returns allowed warehouseIds for non-ADMIN with >= 1 rows', async () => {
      const prisma = makePrisma([{ warehouseId: WH_A }]);
      const access = new WarehouseAccessService(prisma);
      expect(await access.resolveAllowedWarehouseIds(restrictedManager)).toEqual([WH_A]);
    });
  });

  describe('Enforcement across inventory, transfer, count, purchases, locations', () => {
    it('rejects out-of-scope warehouse/location reads and writes with ForbiddenException', async () => {
      const prisma = makePrisma([{ warehouseId: WH_A }]);
      const access = new WarehouseAccessService(prisma);
      const op = { execute: jest.fn().mockResolvedValue({ ok: true }) } as any;
      const reservations = { forProducts: jest.fn().mockResolvedValue(new Map()) } as any;

      const invService = new InventoryService(prisma, op, reservations, access);
      await expect(
        invService.getStock(1, 20, WH_B, undefined, restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        invService.findByLocation(LOC_B, restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        invService.create({ productId: 'p1', locationId: LOC_B, quantity: 1 }, restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        invService.adjust({ productId: 'p1', locationId: LOC_B, targetQuantity: 5 }, restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        invService.out({ productId: 'p1', locationId: LOC_B, quantity: 1 }, restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const transferService = new InventoryTransferService(op, access);
      await expect(
        transferService.transfer('p1', LOC_B, LOC_A, 1, 'mgr-1', restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        transferService.transfer('p1', LOC_A, LOC_B, 1, 'mgr-1', restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const countService = new InventoryCountService(prisma, op, reservations, access);
      await expect(countService.findOne('cnt-b', restrictedManager)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(countService.apply('cnt-b', restrictedManager)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(
        countService.startCycle({ warehouseId: WH_B }, restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const purchasesService = new PurchasesService(
        prisma,
        op,
        {} as any,
        {} as any,
        { post: jest.fn() } as any,
        undefined,
        access,
      );
      await expect(
        purchasesService.create(
          {
            idempotencyKey: 'k1',
            warehouseId: WH_B,
            supplierId: 's1',
            lines: [{ productId: 'p1', quantity: 1, unitPrice: 100 }],
          },
          'mgr-1',
          restrictedManager,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        purchasesService.findOne('pur-b', restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        purchasesService.findAll({ warehouseId: WH_B }, restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        purchasesService.cancel('pur-b', 'wrong', 'mgr-1', restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const locationsService = new LocationsService(prisma, {} as any, op, access);
      await expect(
        locationsService.findChildren(null, WH_B, restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        locationsService.getSubtreeStats(LOC_B, restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        locationsService.create({ name: 'Shelf', typeId: 't1' }, restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        locationsService.remove(LOC_B, undefined, 'mgr-1', restrictedManager),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('scopes list queries to allowed warehouses and permits ADMIN / unrestricted users', async () => {
      const prisma = makePrisma([{ warehouseId: WH_A }]);
      const access = new WarehouseAccessService(prisma);
      const op = { execute: jest.fn().mockResolvedValue({ ok: true }) } as any;
      const reservations = { forProducts: jest.fn().mockResolvedValue(new Map()) } as any;

      const invService = new InventoryService(prisma, op, reservations, access);
      await invService.getStock(1, 20, undefined, undefined, restrictedManager);
      expect(prisma.inventory.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            location: { warehouseId: { in: [WH_A] } },
          }),
        }),
      );

      // ADMIN accesses WH_B without restriction
      await expect(
        invService.getStock(1, 20, WH_B, undefined, adminUser),
      ).resolves.toBeDefined();
    });
  });
});
