import { ValidationPipe } from '@nestjs/common';
import { evaluateOffcutFit as engineEvaluateOffcutFit, doesOffcutMatchMaterial as engineDoesOffcutMatchMaterial } from '@warehouse-os/wood-engine';
import {
  CreateOffcutDto,
  ConsumeOffcutDto,
  UpdateOffcutMeasurementDto,
} from './dto/wood-industry.dto';
import {
  doesOffcutMatchMaterial,
  evaluateOffcutFit,
} from './offcut-matching';
import { WoodIndustryService } from './wood-industry.service';

function makePrismaMock() {
  const offcuts = new Map<string, any>();
  const orders = new Map<string, any>();
  const items = new Map<string, any>();

  const prisma: any = {
    woodOffcut: {
      findUnique: jest.fn(async ({ where }: any) => {
        if (where.id) return offcuts.get(where.id) ?? null;
        if (where.barcode) return Array.from(offcuts.values()).find((o) => o.barcode === where.barcode) ?? null;
        if (where.consumptionRequestId) {
          return Array.from(offcuts.values()).find((o) => o.consumptionRequestId === where.consumptionRequestId) ?? null;
        }
        return null;
      }),
      findUniqueOrThrow: jest.fn(async ({ where }: any) => offcuts.get(where.id)!),
      findMany: jest.fn(async () => Array.from(offcuts.values()).filter((o) => o.status === 'AVAILABLE')),
      create: jest.fn(async ({ data }: any) => {
        const created = { id: `off-${offcuts.size + 1}`, createdAt: new Date(), updatedAt: new Date(), ...data };
        offcuts.set(created.id, created);
        return created;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = offcuts.get(where.id)!;
        const next = { ...cur, ...data, updatedAt: new Date() };
        offcuts.set(where.id, next);
        return next;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const cur = offcuts.get(where.id);
        if (!cur || cur.barcode !== where.barcode) return { count: 0 };
        offcuts.set(where.id, { ...cur, ...data });
        return { count: 1 };
      }),
    },
    productionOrder: {
      findUnique: jest.fn(async ({ where, include }: any) => {
        const o = orders.get(where.id);
        if (!o) return null;
        return {
          ...o,
          ...(include?.cuttingListItems
            ? { cuttingListItems: Array.from(items.values()).filter((i) => i.productionOrderId === o.id) }
            : {}),
        };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = orders.get(where.id)!;
        const next = { ...cur, ...data };
        orders.set(where.id, next);
        return next;
      }),
    },
    cuttingListItem: {
      findUnique: jest.fn(async ({ where }: any) => items.get(where.id) ?? null),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = items.get(where.id)!;
        const next = { ...cur, ...data };
        items.set(where.id, next);
        return next;
      }),
    },
    $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma)),
  };

  return { prisma, offcuts, orders, items };
}

describe('1B.2 Unified 3-Role Offcut Engine & Caliper Thickness Verification (API)', () => {
  it('delegates offcut-matching directly to @warehouse-os/wood-engine with identical results', () => {
    expect(evaluateOffcutFit).toBe(engineEvaluateOffcutFit);
    expect(doesOffcutMatchMaterial).toBe(engineDoesOffcutMatchMaterial);

    const a12Offcut = {
      id: 'off-a12',
      barcode: 'OFC-A12',
      materialType: 'MDF A12',
      colorCode: 'A12',
      coreMaterial: 'MDF',
      grainDirection: 'NONE',
      lengthMm: 1200,
      widthMm: 600,
      thicknessMm: 16,
      status: 'AVAILABLE',
    };

    expect(
      evaluateOffcutFit(a12Offcut, {
        materialType: 'MDF A123',
        colorCode: 'A123',
        thicknessMm: 16,
        lengthMm: 500,
        widthMm: 400,
      }),
    ).toMatchObject({ ok: false, failedChecks: expect.arrayContaining(['colorCode']) });
  });

  it('does NOT invent 16mm when createOffcut omits thicknessMm and rejects UNVERIFIED offcuts in suggestions/consume', async () => {
    const { prisma, orders, items } = makePrismaMock();
    const service = new WoodIndustryService(prisma, {} as any, {} as any, {} as any);

    const unverified = await service.createOffcut({
      materialType: 'MDF سفید صابونی',
      colorCode: 'سفید',
      lengthMm: 1200,
      widthMm: 600,
    });

    expect(unverified.thicknessMm).toBeNull();
    expect(unverified.nominalThicknessMm).toBeNull();
    expect(unverified.measuredThicknessMm).toBeNull();
    expect(unverified.measurementStatus).toBe('UNVERIFIED');

    orders.set('ord-1', {
      id: 'ord-1',
      code: '60U01K',
      totalMaterialCost: 5_000_000,
      totalCost: 8_000_000,
    });
    items.set('item-1', {
      id: 'item-1',
      productionOrderId: 'ord-1',
      partName: 'بدنه',
      materialType: 'MDF سفید صابونی',
      colorCode: 'سفید',
      thicknessMm: 16,
      lengthMm: 500,
      widthMm: 400,
      quantity: 1,
      grainDirection: 'NONE',
    });

    const suggestions = await service.suggestOffcutsForOrder('ord-1');
    expect(suggestions.suggestions).toHaveLength(0);
    expect(suggestions.unmatched).toHaveLength(1);

    await expect(
      service.consumeOffcut(unverified.id, {
        barcode: unverified.barcode,
        consumedInOrderId: 'ord-1',
        cuttingListItemId: 'item-1',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        error: 'OFFCUT_DOES_NOT_FIT',
        failedChecks: expect.arrayContaining(['thickness']),
      }),
    });
  });

  it('enforces all 3 roles (VISIBLE_FACADE, HIDDEN_SUBSTRUCTURE, LAMINATION_CORE), PARTICLEBOARD != STRUCTURAL_MDF, and requireCaliperVerified', async () => {
    const { prisma, orders, items } = makePrismaMock();
    const service = new WoodIndustryService(prisma, {} as any, {} as any, {} as any);

    const walnutMdf = await service.createOffcut({
      barcode: 'OFC-WAL-18',
      materialType: 'MDF گردویی',
      colorCode: 'گردویی',
      coreMaterial: 'STRUCTURAL_MDF',
      grainDirection: 'WIDTHWISE',
      lengthMm: 1200,
      widthMm: 600,
      nominalThicknessMm: 18,
      measurementStatus: 'NOMINAL_ONLY',
      isBendable: false,
    });

    const particleboard = await service.createOffcut({
      barcode: 'OFC-PB-18',
      materialType: 'نئوپان سفید',
      colorCode: 'سفید',
      coreMaterial: 'PARTICLEBOARD',
      grainDirection: 'NONE',
      lengthMm: 1200,
      widthMm: 600,
      nominalThicknessMm: 18,
      measurementStatus: 'NOMINAL_ONLY',
    });

    const bendableCore = await service.createOffcut({
      barcode: 'OFC-FLEX-3',
      materialType: 'MDF منعطف ۳ میل',
      coreMaterial: 'STRUCTURAL_MDF',
      lengthMm: 1200,
      widthMm: 600,
      measuredThicknessMm: 3.1,
      nominalThicknessMm: 3,
      measurementStatus: 'CALIPER_VERIFIED',
      isBendable: true,
    });

    orders.set('ord-roles', { id: 'ord-roles', code: '60R01K', totalMaterialCost: 0, totalCost: 0 });
    items.set('item-hidden', {
      id: 'item-hidden',
      productionOrderId: 'ord-roles',
      partName: 'پشت‌بند داخلی (کلاف مخفی)',
      materialRole: 'HIDDEN_SUBSTRUCTURE',
      materialType: 'MDF خام سفید',
      colorCode: 'سفید',
      coreMaterial: 'STRUCTURAL_MDF',
      grainDirection: 'LENGTHWISE',
      thicknessMm: 18,
      lengthMm: 500,
      widthMm: 400,
      quantity: 1,
    });
    items.set('item-lam', {
      id: 'item-lam',
      productionOrderId: 'ord-roles',
      partName: 'لایه قوس ۳ میل',
      materialRole: 'LAMINATION_CORE',
      materialType: 'MDF خام',
      coreMaterial: 'STRUCTURAL_MDF',
      thicknessMm: 3,
      requireCaliperVerified: true,
      lengthMm: 500,
      widthMm: 400,
      quantity: 1,
    });

    const res = await service.suggestOffcutsForOrder('ord-roles');
    expect(res.suggestions).toHaveLength(2);
    // HIDDEN_SUBSTRUCTURE matches walnutMdf despite color/grain mismatch, and rejects particleboard
    expect(res.suggestions[0]).toMatchObject({
      cuttingListItemId: 'item-hidden',
      role: 'HIDDEN_SUBSTRUCTURE',
      offcut: { barcode: walnutMdf.barcode },
    });
    // LAMINATION_CORE picks bendable CALIPER_VERIFIED core
    expect(res.suggestions[1]).toMatchObject({
      cuttingListItemId: 'item-lam',
      role: 'LAMINATION_CORE',
      offcut: {
        barcode: bendableCore.barcode,
        measurementStatus: 'CALIPER_VERIFIED',
        measuredThicknessMm: 3.1,
        isBendable: true,
      },
    });

    // Precision CNC slot (requireCaliperVerified: true) rejects NOMINAL_ONLY offcut on consume
    await expect(
      service.consumeOffcut(walnutMdf.id, {
        barcode: walnutMdf.barcode,
        consumedInOrderId: 'ord-roles',
        role: 'HIDDEN_SUBSTRUCTURE',
        coreMaterial: 'STRUCTURAL_MDF',
        thicknessMm: 18,
        requireCaliperVerified: true,
        lengthMm: 500,
        widthMm: 400,
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        error: 'OFFCUT_DOES_NOT_FIT',
        failedChecks: expect.arrayContaining(['thickness']),
      }),
    });

    // PARTICLEBOARD cannot be consumed for STRUCTURAL_MDF even on HIDDEN_SUBSTRUCTURE
    await expect(
      service.consumeOffcut(particleboard.id, {
        barcode: particleboard.barcode,
        consumedInOrderId: 'ord-roles',
        cuttingListItemId: 'item-hidden',
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        error: 'OFFCUT_DOES_NOT_FIT',
        failedChecks: expect.arrayContaining(['coreMaterial']),
      }),
    });
  });

  it('updateOffcutMeasurement updates caliper thickness and marks coupled CNC slots REVALIDATION_REQUIRED', async () => {
    const { prisma, offcuts, orders, items } = makePrismaMock();
    const service = new WoodIndustryService(prisma, {} as any, {} as any, {} as any);

    offcuts.set('off-slot-1', {
      id: 'off-slot-1',
      barcode: 'OFC-SLOT-1',
      materialType: 'MDF خام ۱۶ میل',
      coreMaterial: 'STRUCTURAL_MDF',
      grainDirection: 'NONE',
      lengthMm: 1200,
      widthMm: 600,
      thicknessMm: 16.1,
      nominalThicknessMm: 16,
      measuredThicknessMm: 16.1,
      measurementStatus: 'CALIPER_VERIFIED',
      isBendable: false,
      status: 'CONSUMED',
      consumedInOrderId: 'ord-slot-1',
      reservedForOrderId: null,
      notes: null,
    });

    orders.set('ord-slot-1', {
      id: 'ord-slot-1',
      code: '60S01K',
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
    });

    items.set('item-rib-1', {
      id: 'item-rib-1',
      productionOrderId: 'ord-slot-1',
      partName: 'ریب قوسی شیاردار',
      materialType: 'MDF خام ۱۶ میل',
      thicknessMm: 16,
      designSnapshot: {
        slotCouplings: [
          {
            jointId: 'rib-slot-1',
            partId: 'item-rib-1',
            allocatedMaterialId: 'raw_mdf_16',
            allocatedOffcutId: 'off-slot-1',
            thicknessStatus: 'CALIPER_VERIFIED',
            nominalThicknessMm: 16,
            measuredThicknessMm: 16.1,
            slotClearanceMm: 0.3,
            computedSlotWidthMm: 16.4,
            state: 'VALID',
          },
        ],
      },
    });

    const result = await service.updateOffcutMeasurement('off-slot-1', {
      measuredThicknessMm: 16.5,
      measurementStatus: 'CALIPER_VERIFIED',
      notes: 'اندازه‌گیری مجدد کولیس',
    });

    expect(result.offcut).toMatchObject({
      thicknessMm: 16.5,
      measuredThicknessMm: 16.5,
      measurementStatus: 'CALIPER_VERIFIED',
    });
    expect(result.revalidation.invalidatedJointIds).toEqual(['rib-slot-1']);
    expect(result.revalidation.affectedPartIds).toEqual(['item-rib-1']);
    expect(result.revalidation.issues[0].code).toBe('SLOT_REVALIDATION_REQUIRED');

    const updatedItem = items.get('item-rib-1')!;
    expect(updatedItem.designSnapshot.slotRevalidationRequired).toBe(true);
    expect(updatedItem.designSnapshot.slotCouplings[0]).toMatchObject({
      jointId: 'rib-slot-1',
      measuredThicknessMm: 16.5,
      computedSlotWidthMm: 16.8,
      state: 'REVALIDATION_REQUIRED',
    });
  });

  it('preserves new caliper/role fields under NestJS ValidationPipe whitelist', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    const createDto = await pipe.transform(
      {
        materialType: 'MDF خام ۱۸ میل',
        lengthMm: 1200,
        widthMm: 600,
        nominalThicknessMm: 18,
        measuredThicknessMm: 17.9,
        measurementStatus: 'CALIPER_VERIFIED',
        isBendable: true,
      },
      { type: 'body', metatype: CreateOffcutDto },
    );
    expect(createDto.measuredThicknessMm).toBe(17.9);
    expect(createDto.measurementStatus).toBe('CALIPER_VERIFIED');
    expect(createDto.isBendable).toBe(true);

    const consumeDto = await pipe.transform(
      {
        barcode: 'OFC-1',
        consumedInOrderId: 'ord-1',
        role: 'HIDDEN_SUBSTRUCTURE',
        requireCaliperVerified: true,
        part: {
          role: 'HIDDEN_SUBSTRUCTURE',
          coreMaterial: 'STRUCTURAL_MDF',
          requireCaliperVerified: true,
          thicknessToleranceMm: 0.2,
        },
      },
      { type: 'body', metatype: ConsumeOffcutDto },
    );
    expect(consumeDto.role).toBe('HIDDEN_SUBSTRUCTURE');
    expect(consumeDto.requireCaliperVerified).toBe(true);
    expect(consumeDto.part?.thicknessToleranceMm).toBe(0.2);

    const measureDto = await pipe.transform(
      {
        measuredThicknessMm: 16.3,
        measurementStatus: 'CALIPER_VERIFIED',
        isBendable: false,
      },
      { type: 'body', metatype: UpdateOffcutMeasurementDto },
    );
    expect(measureDto.measuredThicknessMm).toBe(16.3);
    expect(measureDto.measurementStatus).toBe('CALIPER_VERIFIED');
  });
});
