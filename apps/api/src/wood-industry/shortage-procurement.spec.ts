import { ValidationPipe } from '@nestjs/common';
import {
  DEFAULT_WORKSHOP_WORKSTATIONS,
  WoodIndustryService,
} from './wood-industry.service';
import {
  CheckOrderMaterialsStockDto,
  ProcureOrderShortagesDto,
} from './dto/wood-industry.dto';

function makeEventsMock() {
  return { broadcast: jest.fn() } as any;
}

describe('Squad A: Multi-material Auto-BOM, Shortage Procurement & Regressions', () => {
  it('BUG #7: includes GLASS (شیشه و آلومینیوم) in DEFAULT_WORKSHOP_WORKSTATIONS', () => {
    const glass = DEFAULT_WORKSHOP_WORKSTATIONS.find((w) => w.code === 'GLASS');
    expect(glass).toBeDefined();
    expect(glass).toMatchObject({
      code: 'GLASS',
      name: 'شیشه و آلومینیوم',
      color: '#06b6d4',
      icon: 'Layers',
      sortOrder: 9,
    });
  });

  it('BUG #3: builds multi-material auto-BOM with 3 BomItems from 3 materials and never blocks release', async () => {
    const products = [
      {
        id: 'prod-mdf-16',
        sku: 'MDF-16-WHT',
        name: 'ام‌دی‌اف سفید ۱۶ میل',
        unit: 'ورق',
        thicknessMm: 16,
        dimensions: '3660x1830',
        isActive: true,
      },
      {
        id: 'prod-hg-18',
        sku: 'HG-18-AGT',
        name: 'هایگلاس سفید ۱۸ میل',
        unit: 'ورق',
        thicknessMm: 18,
        dimensions: '2800x1220',
        isActive: true,
      },
      {
        id: 'prod-fib-3',
        sku: 'FIB-3-WHT',
        name: 'فیبر سفید ۳ میل',
        unit: 'ورق',
        thicknessMm: 3,
        dimensions: '2440x1220',
        isActive: true,
      },
    ];
    const bomItems: any[] = [];
    const cuttingItems = [
      // ~8.06 m2 of 16mm MDF => 3660*1830*0.82 = 5.492m2 => ceil(8.06/5.492) = 2 sheets
      {
        materialType: 'ام‌دی‌اف سفید ۱۶ میل',
        lengthMm: 720,
        widthMm: 560,
        thicknessMm: 16,
        quantity: 20,
      },
      // ~3.2 m2 of 18mm Highgloss => 2800*1220*0.82 = 2.801m2 => ceil(3.2/2.801) = 2 sheets
      {
        materialType: 'هایگلاس سفید ۱۸ میل',
        lengthMm: 716,
        widthMm: 446,
        thicknessMm: 18,
        quantity: 10,
      },
      // ~2.88 m2 of 3mm Fiber => 2440*1220*0.82 = 2.441m2 => ceil(2.88/2.441) = 2 sheets
      {
        materialType: 'فیبر سفید ۳ میل',
        lengthMm: 720,
        widthMm: 800,
        thicknessMm: 3,
        quantity: 5,
      },
    ];

    const tx: any = {
      bomItem: {
        findMany: jest.fn(async ({ where }: any) =>
          bomItems.filter((bi) => bi.bomId === where.bomId),
        ),
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `bi-${bomItems.length + 1}`, scrapPercentage: 0, ...data };
          bomItems.push(row);
          return row;
        }),
      },
      billOfMaterials: {
        findUnique: jest.fn(async ({ where }: any) => ({
          id: where.id,
          quantity: 1,
          items: bomItems.map((bi) => ({
            ...bi,
            material: products.find((p) => p.id === bi.materialId),
          })),
        })),
      },
      product: {
        findMany: jest.fn(async () => products),
      },
      cuttingListItem: {
        findMany: jest.fn(async () => cuttingItems),
      },
      warehouse: {
        findFirst: jest.fn(async () => ({ id: 'wh-main' })),
      },
      productionOrder: {
        update: jest.fn(async () => ({})),
      },
      inventory: {
        groupBy: jest.fn(async () => [
          { productId: 'prod-mdf-16', _sum: { quantity: 10 } },
          { productId: 'prod-hg-18', _sum: { quantity: 10 } },
          { productId: 'prod-fib-3', _sum: { quantity: 10 } },
        ]),
        findMany: jest.fn(async () => []),
      },
    };

    const service = new WoodIndustryService(tx, {} as any, makeEventsMock(), {} as any);
    const order = {
      id: 'ord-multi',
      bomId: 'bom-multi',
      warehouseId: null as string | null,
      targetQuantity: 1,
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
    };

    await (service as any).ensureOrderBomAndWarehouse(tx, order);

    expect(bomItems).toHaveLength(3);
    expect(bomItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ materialId: 'prod-mdf-16', quantity: 2, unit: 'ورق' }),
        expect.objectContaining({ materialId: 'prod-hg-18', quantity: 2, unit: 'ورق' }),
        expect.objectContaining({ materialId: 'prod-fib-3', quantity: 2, unit: 'ورق' }),
      ]),
    );

    const stockCheck = await service.checkBomStock('bom-multi', 1, 'wh-main', tx);
    expect(stockCheck.feasibilityStatus).toBe('READY_FOR_PRODUCTION');
    expect(stockCheck.materials).toHaveLength(3);
  });

  it('BUG #3 (lockedNestingPlan): prefers exact sheet counts from lockedNestingPlan.result.groups', async () => {
    const products = [
      { id: 'p-body', sku: 'B16', name: 'MDF سفید ۱۶ میل', unit: 'ورق', thicknessMm: 16, isActive: true },
      { id: 'p-door', sku: 'D18', name: 'هایگلاس کرم ۱۸ میل', unit: 'ورق', thicknessMm: 18, isActive: true },
    ];
    const bomItems: any[] = [];
    const tx: any = {
      bomItem: {
        findMany: jest.fn(async () => bomItems),
        create: jest.fn(async ({ data }: any) => {
          bomItems.push(data);
          return data;
        }),
      },
      billOfMaterials: { findUnique: jest.fn(async () => ({ id: 'bom-1', quantity: 1 })) },
      product: { findMany: jest.fn(async () => products) },
      cuttingListItem: { findMany: jest.fn(async () => []) },
    };

    const service = new WoodIndustryService(tx, {} as any, makeEventsMock(), {} as any);
    await service.syncAutoBomItemsFromOrder(tx, {
      id: 'ord-nest',
      bomId: 'bom-1',
      targetQuantity: 1,
      initialMaterials: {
        materialMappings: [
          { rawMaterial: 'بدنه سفید', productId: 'p-body' },
          { rawMaterial: 'درب کرم', productId: 'p-door' },
        ],
        lockedNestingPlan: {
          version: 1,
          result: {
            groups: [
              {
                materialName: 'بدنه سفید',
                totalSheetsCount: 4,
                sheets: [{ isOffcut: false }, { isOffcut: false }, { isOffcut: false }, { isOffcut: true }],
              },
              {
                materialName: 'درب کرم',
                totalSheetsCount: 2,
                sheets: [{ isOffcut: false }, { isOffcut: false }],
              },
            ],
          },
        },
      },
    });

    expect(bomItems).toEqual([
      { bomId: 'bom-1', materialId: 'p-body', quantity: 3, unit: 'ورق' },
      { bomId: 'bom-1', materialId: 'p-door', quantity: 2, unit: 'ورق' },
    ]);
  });

  it('Shortage Procurement: getOrderShortageProcurement & procureOrderShortages increment inventory, log IN, dismiss ProductShortage, and auto-release', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });
    const validatedDto = await pipe.transform(
      {
        warehouseId: 'wh-1',
        autoRelease: true,
        items: [
          { productId: 'prod-mdf-16', materialName: 'ام‌دی‌اف سفید ۱۶ میل', quantity: 4, unit: 'ورق', unitPrice: 12000000 },
          { materialName: 'روکش چوب خاص سفارش', quantity: 2, unit: 'ورق', note: 'خرید مستقیم' },
        ],
      },
      { type: 'body', metatype: ProcureOrderShortagesDto },
    );
    expect(validatedDto.items).toHaveLength(2);

    const products: any[] = [
      { id: 'prod-mdf-16', sku: 'MDF-16', name: 'ام‌دی‌اف سفید ۱۶ میل', unit: 'ورق', thicknessMm: 16, isActive: true },
    ];
    const bomItems: any[] = [
      {
        id: 'bi-1',
        bomId: 'bom-1',
        materialId: 'prod-mdf-16',
        quantity: 5,
        unit: 'ورق',
        scrapPercentage: 0,
      },
    ];
    const inventoryRows: Array<{ productId: string; locationId: string; quantity: number }> = [
      { productId: 'prod-mdf-16', locationId: 'loc-1', quantity: 1 },
    ];
    const inventoryLogs: any[] = [];
    const shortages: any[] = [
      { id: 'wood:ord-1:prod-mdf-16', productId: 'prod-mdf-16', status: 'OPEN', quantity: 4 },
    ];
    let orderStatus = 'DRAFT';

    const orderRecord = () => ({
      id: 'ord-1',
      code: '59C01K',
      bomId: 'bom-1',
      customerName: 'علی رضایی',
      status: orderStatus,
      intakeStage: 'CONFIRMED',
      warehouseId: 'wh-1',
      targetQuantity: 1,
      customRoute: ['SAW', 'EDGE', 'QC_PACK'],
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
      cuttingListItems: [
        { materialType: 'ام‌دی‌اف سفید ۱۶ میل', lengthMm: 2000, widthMm: 1000, thicknessMm: 16, quantity: 1 },
        { materialType: 'روکش چوب خاص سفارش', lengthMm: 1500, widthMm: 1000, thicknessMm: 16, quantity: 1 },
      ],
      bom: {
        id: 'bom-1',
        code: 'BOM-59C01K',
        quantity: 1,
        items: bomItems.map((bi) => ({
          ...bi,
          material: products.find((p) => p.id === bi.materialId),
        })),
      },
    });

    const db: any = {
      $transaction: jest.fn(async (fn: any) => fn(db)),
      $executeRaw: jest.fn(async () => 1),
      productionOrder: {
        findUnique: jest.fn(async () => orderRecord()),
        findMany: jest.fn(async () => []),
        update: jest.fn(async () => orderRecord()),
      },
      warehouse: {
        findMany: jest.fn(async () => [{ id: 'wh-1', code: 'MDF-MAIN', name: 'انبار مرکزی' }]),
        findFirst: jest.fn(async ({ where }: any) =>
          where?.id === 'wh-1' || where?.code === 'MDF-MAIN'
            ? { id: 'wh-1', code: 'MDF-MAIN', name: 'انبار مرکزی' }
            : null,
        ),
      },
      location: {
        findFirst: jest.fn(async () => ({ id: 'loc-1' })),
      },
      product: {
        findMany: jest.fn(async () => products),
        findFirst: jest.fn(async ({ where }: any) => {
          if (where?.id) return products.find((p) => p.id === where.id) ?? null;
          if (where?.name) return products.find((p) => p.name === where.name) ?? null;
          return null;
        }),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `prod-new-${products.length + 1}`, ...data };
          products.push(created);
          return created;
        }),
      },
      billOfMaterials: {
        findUnique: jest.fn(async () => orderRecord().bom),
      },
      bomItem: {
        findMany: jest.fn(async () =>
          bomItems.map((bi) => ({
            ...bi,
            material: products.find((p) => p.id === bi.materialId),
          })),
        ),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `bi-${bomItems.length + 1}`, scrapPercentage: 0, ...data };
          bomItems.push(created);
          return created;
        }),
      },
      inventory: {
        groupBy: jest.fn(async ({ where }: any) => {
          const ids: string[] = where?.productId?.in ?? [];
          return ids.map((pid) => ({
            productId: pid,
            _sum: {
              quantity: inventoryRows
                .filter((r) => r.productId === pid)
                .reduce((s, r) => s + r.quantity, 0),
            },
          }));
        }),
        findMany: jest.fn(async ({ where }: any) => {
          const ids: string[] = where?.productId?.in ?? [];
          return inventoryRows
            .filter((r) => ids.includes(r.productId) && r.quantity > 0)
            .map((r) => ({
              productId: r.productId,
              quantity: r.quantity,
              location: {
                warehouseId: 'wh-1',
                warehouse: { id: 'wh-1', name: 'انبار مرکزی' },
              },
            }));
        }),
        upsert: jest.fn(async ({ where, create, update }: any) => {
          const existing = inventoryRows.find(
            (r) =>
              r.productId === where.productId_locationId.productId &&
              r.locationId === where.productId_locationId.locationId,
          );
          if (existing) {
            existing.quantity += update.quantity.increment;
            return existing;
          }
          const created = { ...create };
          inventoryRows.push(created);
          return created;
        }),
      },
      inventoryLog: {
        create: jest.fn(async ({ data }: any) => {
          inventoryLogs.push(data);
          return data;
        }),
      },
      productionMaterialIssue: {
        groupBy: jest.fn(async () => []),
      },
      productShortage: {
        upsert: jest.fn(async () => ({})),
        updateMany: jest.fn(async ({ where, data }: any) => {
          for (const s of shortages) {
            if (
              where?.id?.startsWith &&
              s.id.startsWith(where.id.startsWith) &&
              !(where.id.notIn ?? []).includes(s.id)
            ) {
              s.status = data.status;
            }
          }
          return { count: 1 };
        }),
      },
      staffNotification: {
        updateMany: jest.fn(async () => ({ count: 1 })),
        createMany: jest.fn(async () => ({ count: 0 })),
      },
      shopSettings: { findUnique: jest.fn(async () => null) },
      user: { findMany: jest.fn(async () => []) },
    };

    const events = makeEventsMock();
    const service = new WoodIndustryService(db, {} as any, events, {} as any);
    const authSpy = jest
      .spyOn(service, 'authorizeProductionRelease')
      .mockImplementation(async () => {
        orderStatus = 'IN_PROGRESS';
        return { ...orderRecord(), status: 'IN_PROGRESS' } as any;
      });

    // 1. Before procurement: 1 SHORTAGE + 1 UNMAPPED
    const before = await service.getOrderShortageProcurement('ord-1');
    expect(before.hasShortage).toBe(true);
    expect(before.shortageCount).toBe(1);
    expect(before.unmappedCount).toBe(1);
    expect(before.canReleaseNow).toBe(false);
    expect(before.defaultWarehouseId).toBe('wh-1');
    expect(before.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          productId: 'prod-mdf-16',
          requiredQty: 5,
          currentStockQty: 1,
          shortageQty: 4,
          status: 'SHORTAGE',
          warehouseBreakdown: [{ warehouseId: 'wh-1', warehouseName: 'انبار مرکزی', qty: 1 }],
        }),
        expect.objectContaining({
          productId: null,
          materialName: 'روکش چوب خاص سفارش',
          status: 'UNMAPPED',
        }),
      ]),
    );

    // 2. Procure both items with autoRelease: true
    const after = await service.procureOrderShortages('ord-1', validatedDto, {
      userId: 'mgr-1',
      fullName: 'مدیر کارگاه',
      role: 'MANAGER',
    });

    expect(after.receivedCount).toBe(2);
    expect(after.released).toBe(true);
    expect(after.hasShortage).toBe(false);
    expect(after.shortageCount).toBe(0);
    expect(after.unmappedCount).toBe(0);
    expect(inventoryLogs).toHaveLength(2);
    expect(inventoryLogs[0]).toMatchObject({
      productId: 'prod-mdf-16',
      locationId: 'loc-1',
      quantity: 4,
      action: 'IN',
      userId: 'mgr-1',
    });
    expect(inventoryLogs[0].note).toContain('تأمین کسری سفارش 59C01K');
    expect(shortages[0].status).toBe('DISMISSED');
    expect(authSpy).toHaveBeenCalledTimes(1);
    expect(events.broadcast).toHaveBeenCalledWith({ type: 'stock.changed' });
  });

  it('BUG #2: accepts thicknessMm in CheckMaterialStockItemDto and returns warehouseId in warehouses[]', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });
    const dto = await pipe.transform(
      {
        warehouseId: 'ALL',
        materials: [{ name: 'ام‌دی‌اف سفید', thicknessMm: 16, quantity: 3, unit: 'ورق' }],
      },
      { type: 'body', metatype: CheckOrderMaterialsStockDto },
    );
    expect(dto.materials[0].thicknessMm).toBe(16);

    const db: any = {
      product: {
        findMany: jest.fn(async () => [
          { id: 'p-16', name: 'ام‌دی‌اف سفید ۱۶ میل', sku: 'MDF-16', unit: 'ورق', thicknessMm: 16 },
          { id: 'p-18', name: 'ام‌دی‌اف سفید ۱۸ میل', sku: 'MDF-18', unit: 'ورق', thicknessMm: 18 },
        ]),
      },
      inventory: {
        groupBy: jest.fn(async () => [{ productId: 'p-16', _sum: { quantity: 7 } }]),
        findMany: jest.fn(async () => [
          {
            productId: 'p-16',
            quantity: 7,
            location: { warehouseId: 'wh-central', warehouse: { id: 'wh-central', name: 'انبار مرکزی' } },
          },
        ]),
      },
    };
    const service = new WoodIndustryService(db, {} as any, makeEventsMock(), {} as any);
    const res = await service.checkOrderMaterialsStock(dto);
    expect(res.materials[0]).toMatchObject({
      productId: 'p-16',
      stockQty: 7,
      status: 'OK',
      warehouses: [{ warehouseId: 'wh-central', warehouseName: 'انبار مرکزی', qty: 7 }],
    });
  });

  it('BUG #5: 4-piece row stays at EDGE when only Piece #1 moves EDGE -> ASSM, advancing only after all 4 finish EDGE', async () => {
    const partState: any = {
      id: 'part-4pcs',
      productionOrderId: 'ord-5',
      partName: 'دیواره کابینت',
      materialType: 'MDF ۱۶ میل',
      lengthMm: 720,
      widthMm: 560,
      thicknessMm: 16,
      quantity: 4,
      edgeL1: '2mm سفید',
      edgeL2: null,
      edgeW1: null,
      edgeW2: null,
      barcode: 'CUT-500',
      status: 'PENDING',
      currentStationCode: 'SAW',
      completedStations: [] as string[],
      pieceStatuses: [1, 2, 3, 4].map((index) => ({
        index,
        pieceBarcode: `59C05K-P${index}`,
        currentStationCode: 'SAW',
        status: 'PENDING',
        completedStations: [] as string[],
      })),
    };
    const orderState: any = {
      id: 'ord-5',
      code: '59C05K',
      status: 'IN_PROGRESS',
      customRoute: ['SAW', 'EDGE', 'ASSM', 'QC_PACK'],
      currentStage: 'SAW',
      progressPercent: 0,
      actualMinutes: 0,
      currentStationStartedAt: new Date(),
      cuttingListItems: [partState],
    };

    const db: any = {
      $transaction: jest.fn(async (fn: any) => fn(db)),
      $queryRaw: jest.fn(async (strings: TemplateStringsArray) => {
        const sql = strings.join('');
        if (sql.includes('"ProductionOrder"')) return [orderState];
        if (sql.includes('"CuttingListItem"')) return [partState];
        return [];
      }),
      workstation: {
        findMany: jest.fn(async () => [
          { code: 'SAW', name: 'برش', assignedUserId: null },
          { code: 'EDGE', name: 'نوار لبه', assignedUserId: null },
          { code: 'ASSM', name: 'مونتاژ', assignedUserId: null },
          { code: 'QC_PACK', name: 'کنترل کیفیت', assignedUserId: null },
        ]),
        findFirst: jest.fn(async () => null),
      },
      productionOrder: {
        findUnique: jest.fn(async () => ({ ...orderState, cuttingListItems: [partState] })),
        update: jest.fn(async ({ data }: any) => {
          Object.assign(orderState, data);
          return orderState;
        }),
      },
      cuttingListItem: {
        findUnique: jest.fn(async () => partState),
        findMany: jest.fn(async () => [partState]),
        update: jest.fn(async ({ data }: any) => {
          Object.assign(partState, data);
          return partState;
        }),
      },
      stationHandoverLog: {
        findFirst: jest.fn(async () => null),
        create: jest.fn(async ({ data }: any) => ({ id: 'h-log', ...data })),
      },
      productionScanLog: { create: jest.fn(async () => ({})) },
      staffNotification: { create: jest.fn(async () => ({})) },
    };

    const service = new WoodIndustryService(db, {} as any, makeEventsMock(), {} as any);
    const manager = { userId: 'u-1', fullName: 'مدیر', role: 'MANAGER' };

    // Step 1: Move all 4 pieces SAW -> EDGE
    for (const idx of [1, 2, 3, 4]) {
      await service.processStationHandover(
        {
          productionOrderId: 'ord-5',
          partId: 'part-4pcs',
          pieceIndex: idx,
          fromStationCode: 'SAW',
          toStationCode: 'EDGE',
          status: 'ACCEPTED',
        },
        manager,
      );
      if (idx < 4) {
        expect(partState.currentStationCode).toBe('SAW');
        expect(orderState.currentStage).toBe('SAW');
      }
    }
    expect(partState.currentStationCode).toBe('EDGE');
    expect(partState.completedStations).toEqual(['SAW']);
    expect(orderState.currentStage).toBe('EDGE');

    // Step 2: Move ONLY Piece #1 from EDGE -> ASSM (note: sibling pieces #2..#4 already have status === 'ACCEPTED' from SAW!)
    await service.processStationHandover(
      {
        productionOrderId: 'ord-5',
        partId: 'part-4pcs',
        pieceIndex: 1,
        fromStationCode: 'EDGE',
        toStationCode: 'ASSM',
        status: 'ACCEPTED',
      },
      manager,
    );

    // CRITICAL BUG #5 ASSERTION: row and order MUST stay on EDGE until all 4 pieces finish EDGE!
    expect(partState.currentStationCode).toBe('EDGE');
    expect(partState.completedStations).toEqual(['SAW']);
    expect(partState.completedStations).not.toContain('EDGE');
    expect(orderState.currentStage).toBe('EDGE');

    // Step 3: Move remaining pieces #2, #3, #4 from EDGE -> ASSM
    for (const idx of [2, 3, 4]) {
      await service.processStationHandover(
        {
          productionOrderId: 'ord-5',
          partId: 'part-4pcs',
          pieceIndex: idx,
          fromStationCode: 'EDGE',
          toStationCode: 'ASSM',
          status: 'ACCEPTED',
        },
        manager,
      );
    }
    expect(partState.currentStationCode).toBe('ASSM');
    expect(partState.completedStations).toEqual(['SAW', 'EDGE']);
    expect(orderState.currentStage).toBe('ASSM');
  });

  it('BUG #6: hardwareScope NONE ALWAYS strips ASSM on createWoodProductionOrder even when client sends ASSM in customRoute', async () => {
    const db: any = {
      $transaction: jest.fn(async (fn: any) => fn(db)),
      customer: {
        findUnique: jest.fn(async () => ({
          id: 'cust-1',
          firstName: 'تست',
          lastName: 'کاربر',
          phones: [],
        })),
      },
      product: {
        create: jest.fn(async () => ({ id: 'prod-custom' })),
        findMany: jest.fn(async () => []),
      },
      billOfMaterials: {
        findUnique: jest.fn(async () => ({ quantity: 1, items: [] })),
        create: jest.fn(async ({ data }: any) => ({ id: 'bom-custom', ...data })),
      },
      productionOrder: {
        findMany: jest.fn(async () => []),
        create: jest.fn(async ({ data }: any) => ({ id: 'ord-none', ...data })),
      },
      workstation: {
        findMany: jest.fn(async () => [
          { code: 'SAW' },
          { code: 'EDGE' },
          { code: 'ASSM' },
          { code: 'QC_PACK' },
        ]),
      },
      staffNotification: { createMany: jest.fn(async () => ({ count: 0 })) },
    };

    const service = new WoodIndustryService(db, {} as any, makeEventsMock(), {} as any);
    const created = await service.createWoodProductionOrder({
      customerId: 'cust-1',
      hardwareScope: 'NONE',
      customRoute: ['SAW', 'EDGE', 'ASSM', 'QC_PACK'],
    });

    expect(created.hardwareScope).toBe('NONE');
    expect(created.customRoute).toEqual(['SAW', 'EDGE', 'QC_PACK']);
    expect(created.customRoute).not.toContain('ASSM');
  });

  it('BUG #8: updateOrderCustomRoute recomputes stale frozen pieceStatuses.customWorkflowSteps on DRAFT orders', async () => {
    const updatedParts: any[] = [];
    const order = {
      id: 'ord-draft',
      code: '59C08K',
      status: 'DRAFT',
      updatedAt: new Date(),
      customRoute: ['SAW', 'EDGE', 'ASSM', 'QC_PACK'],
      currentStage: 'SAW',
      currentStationStartedAt: null,
      notes: null,
      cuttingListItems: [
        {
          id: 'part-1',
          partName: 'دیواره راست',
          quantity: 2,
          edgeL1: '2mm سفید',
          status: 'PENDING',
          currentStationCode: 'SAW',
          completedStations: [],
          designSnapshot: {
            customWorkflowSteps: ['SAW', 'EDGE', 'ASSM', 'QC_PACK'],
            route: { steps: ['SAW', 'EDGE', 'ASSM', 'QC_PACK'] },
          },
          pieceStatuses: [
            {
              index: 1,
              pieceBarcode: '59C08K-P1',
              currentStationCode: 'SAW',
              status: 'PENDING',
              completedStations: [],
              customWorkflowSteps: ['SAW', 'EDGE', 'ASSM', 'QC_PACK'],
            },
            {
              index: 2,
              pieceBarcode: '59C08K-P2',
              currentStationCode: 'SAW',
              status: 'PENDING',
              completedStations: [],
              customWorkflowSteps: ['SAW', 'EDGE', 'ASSM', 'QC_PACK'],
            },
          ],
        },
      ],
    };

    const db: any = {
      $transaction: jest.fn(async (fn: any) => fn(db)),
      productionOrder: {
        findUnique: jest.fn(async () => order),
        update: jest.fn(async ({ data }: any) => ({ ...order, ...data })),
      },
      workstation: {
        findMany: jest.fn(async () => [
          { code: 'SAW', name: 'برش', assignedUserId: null },
          { code: 'EDGE', name: 'نوار لبه', assignedUserId: null },
          { code: 'GLASS', name: 'شیشه و آلومینیوم', assignedUserId: null },
          { code: 'QC_PACK', name: 'کنترل کیفیت', assignedUserId: null },
        ]),
      },
      cuttingListItem: {
        update: jest.fn(async ({ where, data }: any) => {
          updatedParts.push({ id: where.id, ...data });
          return { id: where.id, ...data };
        }),
      },
      productionStageUpdate: { create: jest.fn(async () => ({})) },
      staffNotification: { createMany: jest.fn(async () => ({ count: 0 })) },
    };

    const service = new WoodIndustryService(db, {} as any, makeEventsMock(), {} as any);
    await service.updateOrderCustomRoute(
      'ord-draft',
      { customRoute: ['SAW', 'EDGE', 'GLASS', 'QC_PACK'] },
      { userId: 'mgr-1', fullName: 'مدیر', role: 'MANAGER' },
    );

    expect(updatedParts).toHaveLength(1);
    expect(updatedParts[0].pieceStatuses[0].customWorkflowSteps).toEqual([
      'SAW',
      'EDGE',
      'GLASS',
      'QC_PACK',
    ]);
    expect(updatedParts[0].pieceStatuses[1].customWorkflowSteps).toEqual([
      'SAW',
      'EDGE',
      'GLASS',
      'QC_PACK',
    ]);
    expect(updatedParts[0].designSnapshot.customWorkflowSteps).toEqual([
      'SAW',
      'EDGE',
      'GLASS',
      'QC_PACK',
    ]);
  });

  it('BUG-04: defaults getOrderShortageProcurement and procureOrderShortages to order target/MDF-MAIN warehouse instead of WTS', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });
    const dtoWithoutWarehouse = await pipe.transform(
      {
        items: [{ productId: 'prod-1', materialName: 'MDF سفید', quantity: 2, unit: 'ورق' }],
      },
      { type: 'body', metatype: ProcureOrderShortagesDto },
    );

    const warehouses = [
      { id: 'wh-wts', code: 'WTS', name: 'انبار خراب WTS' },
      { id: 'wh-mdf', code: 'MDF-MAIN', name: 'انبار اصلی MDF' },
    ];
    const order = {
      id: 'ord-wh',
      code: '59C09K',
      bomId: 'bom-wh',
      customerName: 'مشتری تست',
      status: 'DRAFT',
      intakeStage: 'CONFIRMED',
      warehouseId: null as string | null,
      targetQuantity: 1,
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
      cuttingListItems: [],
      bom: {
        id: 'bom-wh',
        code: 'BOM-WH',
        quantity: 1,
        items: [
          {
            id: 'bi-wh',
            bomId: 'bom-wh',
            materialId: 'prod-1',
            quantity: 3,
            unit: 'ورق',
            scrapPercentage: 0,
            material: { id: 'prod-1', name: 'MDF سفید', sku: 'MDF-1', unit: 'ورق', thicknessMm: 16 },
          },
        ],
      },
    };
    const inventoryLogs: any[] = [];
    const upserts: any[] = [];

    const db: any = {
      $transaction: jest.fn(async (fn: any) => fn(db)),
      $executeRaw: jest.fn(async () => 1),
      productionOrder: {
        findUnique: jest.fn(async () => order),
        findMany: jest.fn(async () => []),
      },
      warehouse: {
        findMany: jest.fn(async () => warehouses),
        findFirst: jest.fn(async ({ where }: any) => {
          if (where?.id) return warehouses.find((w) => w.id === where.id) ?? null;
          if (where?.code === 'MDF-MAIN') return warehouses.find((w) => w.code === 'MDF-MAIN') ?? null;
          if (where?.code?.not) return warehouses.find((w) => w.code !== where.code.not) ?? null;
          return warehouses[0] ?? null;
        }),
      },
      location: {
        findFirst: jest.fn(async ({ where }: any) => ({
          id: `loc-${where.warehouseId}`,
        })),
      },
      product: {
        findMany: jest.fn(async () => [{ id: 'prod-1', name: 'MDF سفید', unit: 'ورق', isActive: true }]),
        findFirst: jest.fn(async () => ({ id: 'prod-1', name: 'MDF سفید', unit: 'ورق', isActive: true })),
      },
      billOfMaterials: { findUnique: jest.fn(async () => order.bom) },
      bomItem: {
        findMany: jest.fn(async () => order.bom.items),
      },
      inventory: {
        groupBy: jest.fn(async () => [{ productId: 'prod-1', _sum: { quantity: 0 } }]),
        findMany: jest.fn(async () => []),
        upsert: jest.fn(async (args: any) => {
          upserts.push(args);
          return {};
        }),
      },
      inventoryLog: {
        create: jest.fn(async ({ data }: any) => {
          inventoryLogs.push(data);
          return data;
        }),
      },
      productionMaterialIssue: { groupBy: jest.fn(async () => []) },
      productShortage: {
        upsert: jest.fn(async () => ({})),
        updateMany: jest.fn(async () => ({ count: 0 })),
      },
      staffNotification: {
        updateMany: jest.fn(async () => ({ count: 0 })),
        createMany: jest.fn(async () => ({ count: 0 })),
      },
      shopSettings: { findUnique: jest.fn(async () => null) },
      user: { findMany: jest.fn(async () => []) },
    };

    const service = new WoodIndustryService(db, {} as any, makeEventsMock(), {} as any);

    const res = await service.getOrderShortageProcurement('ord-wh');
    expect(res.defaultWarehouseId).toBe('wh-mdf');
    expect((res as any).defaultWarehouseName).toBe('انبار اصلی MDF');
    expect(res.warehouses[0].id).toBe('wh-mdf');

    await service.procureOrderShortages('ord-wh', dtoWithoutWarehouse, {
      userId: 'mgr-1',
      role: 'MANAGER',
    });
    expect(upserts[0].where.productId_locationId.locationId).toBe('loc-wh-mdf');
    expect(inventoryLogs[0].locationId).toBe('loc-wh-mdf');
  });
});
