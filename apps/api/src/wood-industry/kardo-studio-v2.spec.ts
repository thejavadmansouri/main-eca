import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';
import {
  buildKardoSampleRow,
  compileStudioDraftToOrderPlan,
  computeBomTotalRawSheetAreaSqM,
  initialWorkshopStandards,
  KARDO_BUILT_IN_SAMPLES,
  type StudioDraft,
} from '@warehouse-os/wood-engine';
import { RolesGuard } from '../auth/roles.guard';
import { AppExceptionFilter } from '../common/filters/app-exception.filter';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { PostingService } from '../vouchers/posting.service';
import { DefectDossierService } from './defect-dossier.service';
import { DesignPhotoAnalyzerService } from './design-photo-analyzer.service';
import { MaintenanceReminderService } from './maintenance-reminder.service';
import { QualityKpiService } from './quality-kpi.service';
import { SheetReceiptsService } from './sheet-receipts.service';
import { StationMemoryService } from './station-memory.service';
import {
  ConvertDraftToOrderDto,
  UpdateWorkshopEngineeringSettingsDto,
} from './dto/wood-industry.dto';
import { WoodIndustryController } from './wood-industry.controller';
import { WoodIndustryService } from './wood-industry.service';
import { WorkshopCollaborationService } from './workshop-collaboration.service';
import { WorkshopPackingService } from './workshop-packing.service';
import { WorkshopPaintService } from './workshop-paint.service';
import { WorkshopSheetDeliveriesService } from './workshop-sheet-deliveries.service';
import { WorkshopTrackingService } from './workshop-tracking.service';
import { WorkshopVeneerService } from './workshop-veneer.service';

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function createInMemoryKardoStudioPrisma() {
  let seq = 0;
  let orderCounter = 0;
  const users = new Map<string, any>([
    ['u-admin', { id: 'u-admin', username: 'admin', fullName: 'مدیر کل', role: Role.ADMIN }],
    ['u-mgr', { id: 'u-mgr', username: 'mgr', fullName: 'مدیر کارگاه', role: Role.MANAGER }],
    ['u-staff-1', { id: 'u-staff-1', username: 'staff1', fullName: 'طراح یک', role: Role.STAFF }],
    ['u-staff-2', { id: 'u-staff-2', username: 'staff2', fullName: 'طراح دو', role: Role.STAFF }],
    ['u-sales-1', { id: 'u-sales-1', username: 'sales1', fullName: 'فروشنده یک', role: Role.SALES }],
  ]);

  const customers = new Map<string, any>([
    [
      'cust-test-1',
      {
        id: 'cust-test-1',
        firstName: 'مهندس',
        lastName: 'پارسا',
        address: 'تهران، سعادت‌آباد',
        isActive: true,
        phones: [{ id: 'ph-1', phone: '09121112233', isPrimary: true }],
      },
    ],
  ]);

  const products = new Map<string, any>([
    [
      'prod-mdf-18',
      {
        id: 'prod-mdf-18',
        sku: 'SKU-MDF-18-WHT',
        name: 'ورق ام‌دی‌اف ۱۸ میل سفید صابونی',
        unit: 'ورق',
        isActive: true,
        prices: [
          {
            id: 'pr-1',
            productId: 'prod-mdf-18',
            salePrice: 18500000,
            purchasePrice: 15200000,
            createdAt: new Date('2026-12-01T00:00:00Z'),
          },
        ],
        inventories: [
          { id: 'inv-1', productId: 'prod-mdf-18', locationId: 'loc-1', quantity: 24 },
          { id: 'inv-2', productId: 'prod-mdf-18', locationId: 'loc-2', quantity: 6 },
        ],
      },
    ],
  ]);

  const boms = new Map<string, any>();
  const drafts = new Map<string, any>();
  const orders = new Map<string, any>();
  const cuttingItems = new Map<string, any>();
  const templates = new Map<string, any>();
  const materials = new Map<string, any>();
  const engineeringSettings = new Map<string, any>();
  const voucherCalls: any[] = [];
  const inventoryCalls: any[] = [];

  // Pre-seed a manager-mapped profile to verify seed-defaults never overwrites manager mappings
  materials.set('mat-mapped-18', {
    id: 'mat-mapped-18',
    code: 'MAT-MDF-18-STD',
    nameFa: 'ام‌دی‌اف ۱۸ میل سفید کارخانه (نگاشت مدیر)',
    productId: 'prod-mdf-18',
    mappingStatus: 'MAPPED',
    materialKind: 'MDF',
    nominalThicknessMm: 18,
    actualThicknessMm: 18.1,
    allowedSheetSizes: [{ widthMm: 3660, heightMm: 1830, trimMm: 10 }],
    hasGrain: false,
    defaultGrain: 'NONE',
    allowRotation: true,
    veneerType: 'MELAMINE',
    colorCode: '#F8FAFC',
    bendable: false,
    minBendRadiusMm: null,
    curveMethodLimits: null,
    isExperimental: false,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  let txLockChain: Promise<void> = Promise.resolve();
  let forceMidTxError: string | null = null;

  const hydrateDraft = (row: any) => ({
    ...cloneJson(row),
    createdBy: users.get(row.createdById) ?? null,
    updatedBy: row.updatedById ? (users.get(row.updatedById) ?? null) : null,
    editingBy: row.editingById ? (users.get(row.editingById) ?? null) : null,
  });

  const hydrateMaterial = (row: any) => ({
    ...cloneJson(row),
    product: row.productId ? cloneJson(products.get(row.productId) ?? null) : null,
  });

  const hydrateSettings = (row: any) => ({
    ...cloneJson(row),
    calibratedBy: row.calibratedById ? (users.get(row.calibratedById) ?? null) : null,
  });

  const makeStoreSnapshot = () => ({
    drafts: new Map(Array.from(drafts.entries()).map(([k, v]) => [k, cloneJson(v)])),
    orders: new Map(Array.from(orders.entries()).map(([k, v]) => [k, cloneJson(v)])),
    cuttingItems: new Map(Array.from(cuttingItems.entries()).map(([k, v]) => [k, cloneJson(v)])),
    products: new Map(Array.from(products.entries()).map(([k, v]) => [k, cloneJson(v)])),
    boms: new Map(Array.from(boms.entries()).map(([k, v]) => [k, cloneJson(v)])),
  });

  const restoreStoreSnapshot = (snap: ReturnType<typeof makeStoreSnapshot>) => {
    drafts.clear();
    snap.drafts.forEach((v, k) => drafts.set(k, v));
    orders.clear();
    snap.orders.forEach((v, k) => orders.set(k, v));
    cuttingItems.clear();
    snap.cuttingItems.forEach((v, k) => cuttingItems.set(k, v));
    products.clear();
    snap.products.forEach((v, k) => products.set(k, v));
    boms.clear();
    snap.boms.forEach((v, k) => boms.set(k, v));
  };

  const matchTemplateWhere = (row: any, where: any): boolean => {
    if (!where) return true;
    if (where.isActive !== undefined && row.isActive !== where.isActive) return false;
    if (where.level !== undefined && row.level !== where.level) return false;
    if (where.category !== undefined && row.category !== where.category) return false;
    if (where.templateType !== undefined && row.templateType !== where.templateType) return false;
    if (where.displayCategory !== undefined && row.displayCategory !== where.displayCategory) return false;
    if (where.folderName !== undefined && row.folderName !== where.folderName) return false;
    if (where.ownerUserId !== undefined && row.ownerUserId !== where.ownerUserId) return false;
    if (where.isExperimental !== undefined && row.isExperimental !== where.isExperimental) return false;
    if (where.tags?.has && !(Array.isArray(row.tags) && row.tags.includes(where.tags.has))) return false;
    if (Array.isArray(where.AND)) {
      for (const c of where.AND) {
        if (!matchTemplateWhere(row, c)) return false;
      }
    }
    if (Array.isArray(where.OR)) {
      const ok = where.OR.some((c: any) => {
        if (c.nameFa?.contains) {
          return String(row.nameFa).toLowerCase().includes(String(c.nameFa.contains).toLowerCase());
        }
        if (c.code?.contains) {
          return String(row.code).toLowerCase().includes(String(c.code.contains).toLowerCase());
        }
        if (c.descriptionFa?.contains) {
          return String(row.descriptionFa ?? '').toLowerCase().includes(String(c.descriptionFa.contains).toLowerCase());
        }
        return matchTemplateWhere(row, c);
      });
      if (!ok) return false;
    }
    return true;
  };

  const db: any = {
    $queryRaw: jest.fn(async () => [{ id: 'locked' }]),
    customer: {
      findUnique: jest.fn(async ({ where }: any) => {
        const c = customers.get(where?.id);
        return c ? cloneJson(c) : null;
      }),
      create: jest.fn(async ({ data }: any) => {
        const id = `cust-${++seq}`;
        const phoneCreates = Array.isArray(data?.phones?.create)
          ? data.phones.create.map((p: any, idx: number) => ({
              id: `ph-${++seq}-${idx}`,
              customerId: id,
              ...cloneJson(p),
            }))
          : [];
        const row = {
          id,
          firstName: data.firstName,
          lastName: data.lastName,
          searchName: data.searchName,
          address: data.address ?? null,
          isActive: true,
          phones: phoneCreates,
        };
        customers.set(id, row);
        return cloneJson(row);
      }),
    },
    customerPhone: {
      findFirst: jest.fn(async ({ where }: any = {}) => {
        const targetPhone = where?.phone;
        for (const c of customers.values()) {
          const matched = (c.phones ?? []).find((p: any) => p.phone === targetPhone);
          if (matched) {
            return { ...cloneJson(matched), customer: cloneJson(c) };
          }
        }
        return null;
      }),
    },
    product: {
      findUnique: jest.fn(async ({ where }: any) => {
        const p = products.get(where?.id);
        return p ? cloneJson(p) : null;
      }),
      create: jest.fn(async ({ data }: any) => {
        const id = `prod-${++seq}`;
        const row = { id, isActive: true, prices: [], inventories: [], ...cloneJson(data) };
        products.set(id, row);
        return cloneJson(row);
      }),
    },
    billOfMaterials: {
      findUnique: jest.fn(async ({ where }: any) => {
        if (where?.id) return boms.get(where.id) ?? null;
        if (where?.code) {
          for (const b of boms.values()) {
            if (b.code === where.code) return cloneJson(b);
          }
        }
        return null;
      }),
      findFirst: jest.fn(async () => null),
      create: jest.fn(async ({ data }: any) => {
        const id = `bom-${++seq}`;
        const row = { id, isActive: true, version: 1, ...cloneJson(data) };
        boms.set(id, row);
        return cloneJson(row);
      }),
    },
    bomItem: {
      findMany: jest.fn(async () => []),
      createMany: jest.fn(async () => ({ count: 0 })),
      deleteMany: jest.fn(async () => ({ count: 0 })),
    },
    workstation: {
      findMany: jest.fn(async () => [
        { code: 'SAW', isActive: true },
        { code: 'EDGE', isActive: true },
        { code: 'CNC', isActive: true },
        { code: 'ASSM', isActive: true },
        { code: 'QC_PACK', isActive: true },
        { code: 'PAINT', isActive: true },
        { code: 'VENEER_PRESS', isActive: true },
        { code: 'TRIM', isActive: true },
        { code: 'GLASS', isActive: true },
      ]),
    },
    woodOrderDraft: {
      findMany: jest.fn(async ({ where }: any = {}) => {
        return Array.from(drafts.values())
          .filter((d) => {
            if (Array.isArray(where?.id?.in) && !where.id.in.includes(d.id)) return false;
            if (where?.isAutoSave !== undefined && d.isAutoSave !== where.isAutoSave) return false;
            if (where?.deletedAt === null && d.deletedAt !== null) return false;
            if (where?.createdById !== undefined && d.createdById !== where.createdById) return false;
            if (where?.scopeKey !== undefined && d.scopeKey !== where.scopeKey) return false;
            if (where?.isFreeEntry !== undefined && d.isFreeEntry !== where.isFreeEntry) return false;
            return true;
          })
          .map(hydrateDraft);
      }),
      findFirst: jest.fn(async ({ where }: any = {}) => {
        for (const d of drafts.values()) {
          if (where?.createdById !== undefined && d.createdById !== where.createdById) continue;
          if (where?.isAutoSave !== undefined && d.isAutoSave !== where.isAutoSave) continue;
          if (where?.scopeKey !== undefined && d.scopeKey !== where.scopeKey) continue;
          return hydrateDraft(d);
        }
        return null;
      }),
      findUnique: jest.fn(async ({ where }: any) => {
        const d = drafts.get(where?.id);
        return d ? hydrateDraft(d) : null;
      }),
      create: jest.fn(async ({ data }: any) => {
        const id = `draft-${++seq}`;
        const now = new Date();
        const row = {
          id,
          revision: 1,
          isFreeEntry: false,
          customerId: null,
          convertedOrderId: null,
          convertedAt: null,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
          ...cloneJson(data),
        };
        drafts.set(id, row);
        return hydrateDraft(row);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        if (forceMidTxError === 'draft.update') {
          throw new Error('Simulated mid-tx failure on draft update');
        }
        const cur = drafts.get(where.id);
        if (!cur) return null;
        const next = {
          ...cur,
          ...cloneJson(data),
          updatedAt: new Date(),
        };
        drafts.set(where.id, next);
        return hydrateDraft(next);
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (forceMidTxError === 'draft.update') {
          throw new Error('Simulated mid-tx failure on draft update');
        }
        const matchDraft = (cur: any, clause: any): boolean => {
          if (!clause) return true;
          if (typeof clause.id === 'string' && cur.id !== clause.id) return false;
          if (Array.isArray(clause.id?.in) && !clause.id.in.includes(cur.id)) return false;
          if (clause.isAutoSave !== undefined && cur.isAutoSave !== clause.isAutoSave) return false;
          if (clause.deletedAt === null && cur.deletedAt !== null) return false;
          if (clause.createdById !== undefined && cur.createdById !== clause.createdById) return false;
          if (clause.revision !== undefined && cur.revision !== clause.revision) return false;
          if (clause.editingById !== undefined && cur.editingById !== clause.editingById) return false;
          if (clause.editingAt === null && cur.editingAt !== null) return false;
          if (clause.editingAt?.lte) {
            if (!cur.editingAt || new Date(cur.editingAt) > new Date(clause.editingAt.lte)) return false;
          }
          if (Array.isArray(clause.OR)) {
            if (!clause.OR.some((sub: any) => matchDraft(cur, sub))) return false;
          }
          return true;
        };
        let count = 0;
        for (const [id, cur] of drafts.entries()) {
          if (!matchDraft(cur, where)) continue;
          const cloned = cloneJson(data);
          if (
            cloned.revision &&
            typeof cloned.revision === 'object' &&
            typeof cloned.revision.increment === 'number'
          ) {
            cloned.revision = (cur.revision ?? 1) + cloned.revision.increment;
          }
          drafts.set(id, {
            ...cur,
            ...cloned,
            updatedAt: new Date(),
          });
          count++;
        }
        return { count };
      }),
    },
    productionOrder: {
      findMany: jest.fn(async ({ where }: any = {}) => {
        return Array.from(orders.values())
          .filter((o) => !where?.code?.startsWith || String(o.code).startsWith(where.code.startsWith))
          .map((o) => cloneJson(o));
      }),
      findUnique: jest.fn(async ({ where }: any) => {
        let found: any = null;
        if (where?.id) found = orders.get(where.id) ?? null;
        else if (where?.clientRequestId) {
          for (const o of orders.values()) {
            if (o.clientRequestId === where.clientRequestId) {
              found = o;
              break;
            }
          }
        } else if (where?.sourceDraftId) {
          for (const o of orders.values()) {
            if (o.sourceDraftId === where.sourceDraftId) {
              found = o;
              break;
            }
          }
        }
        if (!found) return null;
        return {
          ...cloneJson(found),
          cuttingListItems: Array.from(cuttingItems.values())
            .filter((it) => it.productionOrderId === found.id)
            .map(cloneJson),
        };
      }),
      create: jest.fn(async ({ data }: any) => {
        if (forceMidTxError === 'productionOrder.create') {
          throw new Error('Simulated mid-tx failure on productionOrder create');
        }
        if (data.clientRequestId) {
          for (const o of orders.values()) {
            if (o.clientRequestId === data.clientRequestId) {
              const err: any = new Error('Unique constraint failed');
              err.code = 'P2002';
              err.meta = { target: ['clientRequestId'] };
              throw err;
            }
          }
        }
        const id = `po-${++seq}`;
        const orderNumber = ++orderCounter;
        const { cuttingListItems: nestedItems, ...rest } = data;
        const row = {
          id,
          orderNumber,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...cloneJson(rest),
        };
        orders.set(id, row);
        const createdItemRows: any[] = [];
        if (Array.isArray(nestedItems?.create)) {
          for (const itemData of nestedItems.create) {
            const itemId = `cut-${++seq}`;
            const itemRow = {
              id: itemId,
              productionOrderId: id,
              ...cloneJson(itemData),
            };
            cuttingItems.set(itemId, itemRow);
            createdItemRows.push(itemRow);
          }
        }
        return {
          ...cloneJson(row),
          cuttingListItems: cloneJson(createdItemRows),
        };
      }),
    },
    cuttingListItem: {
      findMany: jest.fn(async ({ where }: any = {}) =>
        Array.from(cuttingItems.values())
          .filter((it) => {
            if (where?.productionOrderId && it.productionOrderId !== where.productionOrderId) return false;
            if (where?.partKind && it.partKind !== where.partKind) return false;
            return true;
          })
          .map(cloneJson),
      ),
    },
    assemblyPieceBinding: {
      create: jest.fn(async ({ data }: any) => ({ id: `bind-${++seq}`, ...cloneJson(data) })),
      findMany: jest.fn(async () => []),
    },
    woodMaterialProfile: {
      findMany: jest.fn(async ({ where }: any = {}) => {
        return Array.from(materials.values())
          .filter((m) => {
            if (!where) return true;
            const clauses = Array.isArray(where.AND) ? where.AND : [where];
            for (const cl of clauses) {
              if (cl.isActive !== undefined && m.isActive !== cl.isActive) return false;
              if (cl.materialKind !== undefined && m.materialKind !== cl.materialKind) return false;
              if (cl.nominalThicknessMm !== undefined && m.nominalThicknessMm !== cl.nominalThicknessMm) return false;
              if (cl.mappingStatus !== undefined && m.mappingStatus !== cl.mappingStatus) return false;
              if (cl.isExperimental !== undefined && m.isExperimental !== cl.isExperimental) return false;
              if (Array.isArray(cl.OR)) {
                const prod = m.productId ? products.get(m.productId) : null;
                const matched = cl.OR.some((o: any) => {
                  if (o.nameFa?.contains) return m.nameFa.toLowerCase().includes(String(o.nameFa.contains).toLowerCase());
                  if (o.code?.contains) return m.code.toLowerCase().includes(String(o.code.contains).toLowerCase());
                  if (o.veneerType?.contains) return String(m.veneerType ?? '').toLowerCase().includes(String(o.veneerType.contains).toLowerCase());
                  if (o.product?.name?.contains && prod) return String(prod.name).toLowerCase().includes(String(o.product.name.contains).toLowerCase());
                  if (o.product?.sku?.contains && prod) return String(prod.sku).toLowerCase().includes(String(o.product.sku.contains).toLowerCase());
                  return false;
                });
                if (!matched) return false;
              }
            }
            return true;
          })
          .map(hydrateMaterial);
      }),
      findUnique: jest.fn(async ({ where }: any) => {
        if (where?.id) {
          const found = materials.get(where.id);
          return found ? hydrateMaterial(found) : null;
        }
        if (where?.code) {
          for (const m of materials.values()) {
            if (m.code === where.code) return hydrateMaterial(m);
          }
        }
        return null;
      }),
      create: jest.fn(async ({ data }: any) => {
        for (const m of materials.values()) {
          if (m.code === data.code || (data.productId && m.productId === data.productId)) {
            const err: any = new Error('Unique constraint failed');
            err.code = 'P2002';
            throw err;
          }
        }
        const id = `mat-${++seq}`;
        const row = { id, createdAt: new Date(), updatedAt: new Date(), ...cloneJson(data) };
        materials.set(id, row);
        return hydrateMaterial(row);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = materials.get(where.id);
        if (!cur) return null;
        const next = { ...cur, ...cloneJson(data), updatedAt: new Date() };
        materials.set(where.id, next);
        return hydrateMaterial(next);
      }),
    },
    workshopEngineeringSettings: {
      findMany: jest.fn(async () =>
        Array.from(engineeringSettings.values())
          .sort((a, b) => b.version - a.version)
          .map(hydrateSettings),
      ),
      findFirst: jest.fn(async ({ where }: any = {}) => {
        const sorted = Array.from(engineeringSettings.values()).sort((a, b) => b.version - a.version);
        const found = where?.isActive !== undefined
          ? sorted.find((r) => r.isActive === where.isActive)
          : sorted[0];
        return found ? hydrateSettings(found) : null;
      }),
      findUnique: jest.fn(async ({ where }: any) => {
        for (const r of engineeringSettings.values()) {
          if ((where?.id && r.id === where.id) || (where?.version !== undefined && r.version === where.version)) {
            return hydrateSettings(r);
          }
        }
        return null;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [k, v] of engineeringSettings.entries()) {
          if (where?.isActive === undefined || v.isActive === where.isActive) {
            engineeringSettings.set(k, { ...v, ...cloneJson(data), updatedAt: new Date() });
            count++;
          }
        }
        return { count };
      }),
      create: jest.fn(async ({ data }: any) => {
        const id = `wes-${++seq}`;
        const row = { id, createdAt: new Date(), updatedAt: new Date(), ...cloneJson(data) };
        engineeringSettings.set(id, row);
        return hydrateSettings(row);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = engineeringSettings.get(where.id);
        if (!cur) return null;
        const next = { ...cur, ...cloneJson(data), updatedAt: new Date() };
        engineeringSettings.set(where.id, next);
        return hydrateSettings(next);
      }),
    },
    studioTemplate: {
      findMany: jest.fn(async ({ where }: any = {}) =>
        Array.from(templates.values())
          .filter((t) => matchTemplateWhere(t, where))
          .map(cloneJson),
      ),
      findUnique: jest.fn(async ({ where }: any) => {
        if (where?.id) return templates.get(where.id) ? cloneJson(templates.get(where.id)) : null;
        if (where?.code) {
          for (const t of templates.values()) {
            if (t.code === where.code) return cloneJson(t);
          }
        }
        return null;
      }),
      create: jest.fn(async ({ data }: any) => {
        for (const t of templates.values()) {
          if (t.code === data.code) {
            const err: any = new Error('Unique constraint failed');
            err.code = 'P2002';
            throw err;
          }
        }
        const id = `tpl-${++seq}`;
        const now = new Date();
        const row = {
          id,
          tags: [],
          isExperimental: false,
          templateType: null,
          displayCategory: null,
          folderName: null,
          createdAt: now,
          updatedAt: now,
          ...cloneJson(data),
        };
        templates.set(id, row);
        return cloneJson(row);
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = templates.get(where.id);
        if (!cur) return null;
        const next = { ...cur, ...cloneJson(data), updatedAt: new Date() };
        templates.set(where.id, next);
        return cloneJson(next);
      }),
    },
    $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => {
      // Serialize simulated transactions like PostgreSQL row locks + rollback on throw
      const run = async () => {
        const snap = makeStoreSnapshot();
        try {
          return await cb(db);
        } catch (err) {
          restoreStoreSnapshot(snap);
          throw err;
        }
      };
      const nextPromise = txLockChain.then(run, run);
      txLockChain = nextPromise.then(
        () => undefined,
        () => undefined,
      );
      return nextPromise;
    }),
  };

  return {
    db,
    customers,
    drafts,
    orders,
    cuttingItems,
    templates,
    materials,
    engineeringSettings,
    voucherCalls,
    inventoryCalls,
    setForceMidTxError: (target: string | null) => {
      forceMidTxError = target;
    },
  };
}

describe('Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14)', () => {
  let app: INestApplication;
  let service: WoodIndustryService;
  let store: ReturnType<typeof createInMemoryKardoStudioPrisma>;
  const userRef: { current: { userId: string; username?: string; fullName?: string; role: Role } } = {
    current: { userId: 'u-staff-1', username: 'staff1', fullName: 'طراح یک', role: Role.STAFF },
  };

  beforeEach(async () => {
    store = createInMemoryKardoStudioPrisma();
    userRef.current = {
      userId: 'u-staff-1',
      username: 'staff1',
      fullName: 'طراح یک',
      role: Role.STAFF,
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [WoodIndustryController],
      providers: [
        WoodIndustryService,
        { provide: PrismaService, useValue: store.db },
        {
          provide: PostingService,
          useValue: {
            post: jest.fn((...args: any[]) => {
              store.voucherCalls.push(args);
            }),
          },
        },
        { provide: EventsGateway, useValue: { broadcast: jest.fn() } },
        {
          provide: InventoryOperationService,
          useValue: {
            execute: jest.fn((...args: any[]) => {
              store.inventoryCalls.push(args);
            }),
          },
        },
        { provide: SheetReceiptsService, useValue: {} },
        { provide: WorkshopSheetDeliveriesService, useValue: {} },
        { provide: WorkshopPackingService, useValue: {} },
        { provide: WorkshopTrackingService, useValue: {} },
        { provide: MaintenanceReminderService, useValue: {} },
        { provide: WorkshopCollaborationService, useValue: {} },
        { provide: WorkshopPaintService, useValue: {} },
        { provide: WorkshopVeneerService, useValue: {} },
        { provide: DesignPhotoAnalyzerService, useValue: {} },
        { provide: DefectDossierService, useValue: {} },
        { provide: StationMemoryService, useValue: {} },
        { provide: QualityKpiService, useValue: {} },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalFilters(new AppExceptionFilter());
    app.use((req: any, _res: any, next: () => void) => {
      req.user = userRef.current;
      next();
    });
    await app.init();
    service = moduleRef.get(WoodIndustryService);
  });

  afterEach(async () => {
    await app.close();
  });

  // ───────────────────────────────────────────────────────────────────────────
  // E02: Free-entry lifecycle, rename, concurrency, assign-customer, atomic convert & RBAC
  // ───────────────────────────────────────────────────────────────────────────
  describe('E02: Free-Entry Draft Lifecycle, Assign-Customer, Atomic Convert & RBAC', () => {
    const sampleStudioDraft: StudioDraft = {
      draftVersion: 2,
      projectDefaults: {
        materialId: 'mdf_18_standard',
        materialType: 'ام‌دی‌اف ۱۸ میل استاندارد کاردو',
        thicknessMm: 18,
      },
      rows: [buildKardoSampleRow('KS10', 'row-ks10-free')],
    };

    it('creates free-entry draft without customer, enforces meta validation & concurrency, assigns customer with 0 orders, and converts atomically on double-submit', async () => {
      // 1. Create free-entry draft with Persian title and no customer
      const createRes = await request(app.getHttpServer())
        .post('/wood-industry/order-drafts')
        .send({
          title: 'طرح آزمایشی کافی‌بار ورودی',
          isFreeEntry: true,
          scopeKey: 'free:proj-1',
          partsCount: 6,
          payload: { studioDraft: sampleStudioDraft },
        })
        .expect(201);

      const draftId = createRes.body.id;
      expect(createRes.body.isFreeEntry).toBe(true);
      expect(createRes.body.customerId).toBeNull();
      expect(createRes.body.revision).toBe(1);

      // 2. Reject empty/whitespace title in PATCH meta with 400
      await request(app.getHttpServer())
        .patch(`/wood-industry/order-drafts/${draftId}/meta`)
        .send({ title: '   ', expectedRevision: 1 })
        .expect(400);

      // 3. Valid Persian rename updates title & projectTitle and increments revision without touching payload
      const metaRes = await request(app.getHttpServer())
        .patch(`/wood-industry/order-drafts/${draftId}/meta`)
        .send({ title: 'کتابخانه مرجع کاردو — ویرایش‌شده', expectedRevision: 1 })
        .expect(200);
      expect(metaRes.body.title).toBe('کتابخانه مرجع کاردو — ویرایش‌شده');
      expect(metaRes.body.revision).toBe(2);

      // 4. Stale expectedRevision returns 409 DRAFT_REVISION_CONFLICT
      const conflictRes = await request(app.getHttpServer())
        .patch(`/wood-industry/order-drafts/${draftId}`)
        .send({
          expectedRevision: 1,
          payload: { studioDraft: sampleStudioDraft },
        })
        .expect(409);
      expect(conflictRes.body.code).toBe('DRAFT_REVISION_CONFLICT');
      expect(conflictRes.body.serverRevision).toBe(2);

      // 5. Assign customer to draft ONLY: 0 ProductionOrder, 0 vouchers, 0 inventory side effects
      const assignRes = await request(app.getHttpServer())
        .post(`/wood-industry/order-drafts/${draftId}/assign-customer`)
        .send({ customerId: 'cust-test-1', expectedRevision: 2 })
        .expect(201);
      expect(assignRes.body.customerId).toBe('cust-test-1');
      expect(assignRes.body.customerName).toBe('مهندس پارسا');
      expect(assignRes.body.revision).toBe(3);
      expect(store.orders.size).toBe(0);
      expect(store.voucherCalls).toHaveLength(0);
      expect(store.inventoryCalls).toHaveLength(0);

      // 6. Unauthorized non-owner STAFF gets 403 Forbidden on read, assign-customer & convert-to-order
      userRef.current = { userId: 'u-staff-2', username: 'staff2', fullName: 'طراح دو', role: Role.STAFF };
      await request(app.getHttpServer()).get(`/wood-industry/order-drafts/${draftId}`).expect(403);
      await request(app.getHttpServer())
        .post(`/wood-industry/order-drafts/${draftId}/assign-customer`)
        .send({ customerId: 'cust-test-1', expectedRevision: 3 })
        .expect(403);
      await request(app.getHttpServer())
        .post(`/wood-industry/order-drafts/${draftId}/convert-to-order`)
        .send({ idempotencyKey: 'unauth-conv', expectedRevision: 3 })
        .expect(403);

      // 7. Owner converts with concurrent double-submit -> exactly 1 ProductionOrder created
      userRef.current = { userId: 'u-staff-1', username: 'staff1', fullName: 'طراح یک', role: Role.STAFF };
      const [conv1, conv2] = await Promise.all([
        request(app.getHttpServer())
          .post(`/wood-industry/order-drafts/${draftId}/convert-to-order`)
          .send({ idempotencyKey: 'conv-key-1', expectedRevision: 3 }),
        request(app.getHttpServer())
          .post(`/wood-industry/order-drafts/${draftId}/convert-to-order`)
          .send({ idempotencyKey: 'conv-key-1', expectedRevision: 3 }),
      ]);

      expect(conv1.status).toBe(201);
      expect(conv2.status).toBe(201);
      expect(store.orders.size).toBe(1);
      expect(conv1.body.order.id).toBe(conv2.body.order.id);
      expect(conv1.body.order.sourceDraftId).toBe(draftId);
      expect(store.drafts.get(draftId).convertedOrderId).toBe(conv1.body.order.id);
      expect(store.drafts.get(draftId).convertedAt).toBeTruthy();
      expect(store.cuttingItems.size).toBe(7); // KS10: 1 SUB_ASSEMBLY + 6 sheet parts
      const sheetCuttingItems = Array.from(store.cuttingItems.values()).filter((it) => it.sheetNestable !== false);
      expect(sheetCuttingItems).toHaveLength(6);
    });

    it('rolls back cleanly on mid-transaction failure leaving draft intact with convertedOrderId = null', async () => {
      const created = await service.createOrderDraft('u-staff-1', {
        title: 'پروژه تست رول‌بک',
        isFreeEntry: true,
        customerId: 'cust-test-1',
        customerName: 'مهندس پارسا',
        customerPhone: '09121112233',
        payload: { studioDraft: sampleStudioDraft },
      });

      store.setForceMidTxError('draft.update');
      await expect(
        service.convertOrderDraftToOrder(
          created.id,
          'u-staff-1',
          { idempotencyKey: 'rollback-test-1', expectedRevision: 1 },
          { userId: 'u-staff-1', role: Role.STAFF },
        ),
      ).rejects.toThrow('Simulated mid-tx failure');

      store.setForceMidTxError(null);
      expect(store.orders.size).toBe(0);
      expect(store.cuttingItems.size).toBe(0);
      expect(store.drafts.get(created.id).convertedOrderId).toBeNull();
      expect(store.drafts.get(created.id).convertedAt).toBeNull();
    });

    it('supports newCustomer assignment (0 orders/vouchers/stock) and extracts doorFacadeStudioDraft & draft payloads on convert-to-order', async () => {
      const createRes = await request(app.getHttpServer())
        .post('/wood-industry/order-drafts')
        .send({
          title: 'طرح وب استودیو',
          isFreeEntry: true,
          scopeKey: 'free:web-1',
          payload: { doorFacadeStudioDraft: sampleStudioDraft },
        })
        .expect(201);

      const draftId = createRes.body.id;

      // Reject empty assign-customer body
      await request(app.getHttpServer())
        .post(`/wood-industry/order-drafts/${draftId}/assign-customer`)
        .send({})
        .expect(400);

      // Assign via newCustomer without customerId -> creates Customer + CustomerPhone with zero order/voucher/inventory side effects
      const assignNewRes = await request(app.getHttpServer())
        .post(`/wood-industry/order-drafts/${draftId}/assign-customer`)
        .send({
          newCustomer: { fullName: 'سارا محمدی', phone: '09123334455' },
          expectedRevision: 1,
        })
        .expect(201);

      expect(assignNewRes.body.customerId).toBeTruthy();
      expect(assignNewRes.body.customerName).toBe('سارا محمدی');
      expect(assignNewRes.body.customerPhone).toBe('09123334455');
      expect(store.customers.size).toBe(2);
      expect(store.orders.size).toBe(0);
      expect(store.voucherCalls).toHaveLength(0);
      expect(store.inventoryCalls).toHaveLength(0);

      // Reusing same phone in newCustomer on another draft reuses the existing Customer record
      const secondDraft = await service.createOrderDraft('u-staff-1', {
        title: 'طرح دوم با کلید draft',
        isFreeEntry: true,
        payload: { draft: sampleStudioDraft },
      });
      const assignReuse = await request(app.getHttpServer())
        .post(`/wood-industry/order-drafts/${secondDraft.id}/assign-customer`)
        .send({ newCustomer: { fullName: 'سارا محمدی', phone: '09123334455' }, expectedRevision: 1 })
        .expect(201);
      expect(assignReuse.body.customerId).toBe(assignNewRes.body.customerId);
      expect(store.customers.size).toBe(2);

      // Converting doorFacadeStudioDraft payload compiles all KS10 items server-side
      const convDoorFacade = await request(app.getHttpServer())
        .post(`/wood-industry/order-drafts/${draftId}/convert-to-order`)
        .send({ idempotencyKey: 'conv-door-facade-1', expectedRevision: 2 })
        .expect(201);
      expect(convDoorFacade.body.order.sourceDraftId).toBe(draftId);
      expect(convDoorFacade.body.order.cuttingListItems).toHaveLength(7);

      // Converting `draft` payload key also compiles server-side
      const convDraftKey = await request(app.getHttpServer())
        .post(`/wood-industry/order-drafts/${secondDraft.id}/convert-to-order`)
        .send({ idempotencyKey: 'conv-draft-key-1', expectedRevision: 2 })
        .expect(201);
      expect(convDraftKey.body.order.sourceDraftId).toBe(secondDraft.id);
      expect(convDraftKey.body.order.cuttingListItems).toHaveLength(7);
    });

    it('accepts optional projectTitle in ConvertDraftToOrderDto under strict ValidationPipe and applies it on convert-to-order', async () => {
      const strictPipe = new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      });
      const validatedDto = await strictPipe.transform(
        { idempotencyKey: 'strict-pipe-1', expectedRevision: 1, projectTitle: '  کافی‌بار سفارشی تاییدشده  ' },
        { type: 'body', metatype: ConvertDraftToOrderDto },
      );
      expect(validatedDto).toBeInstanceOf(ConvertDraftToOrderDto);
      expect(validatedDto.projectTitle).toBe('  کافی‌بار سفارشی تاییدشده  ');

      const draftRes = await request(app.getHttpServer())
        .post('/wood-industry/order-drafts')
        .send({
          title: 'عنوان اولیه پیش‌نویس',
          isFreeEntry: true,
          customerId: 'cust-test-1',
          customerName: 'مهندس پارسا',
          customerPhone: '09121112233',
          payload: { studioDraft: sampleStudioDraft },
        })
        .expect(201);

      const convRes = await request(app.getHttpServer())
        .post(`/wood-industry/order-drafts/${draftRes.body.id}/convert-to-order`)
        .send({
          idempotencyKey: 'conv-project-title-1',
          expectedRevision: 1,
          projectTitle: '  کافی‌بار نهایی مشتری پارسا  ',
        })
        .expect(201);

      expect(convRes.body.order.projectTitle).toBe('کافی‌بار نهایی مشتری پارسا');
      expect(convRes.body.draft.title).toBe('کافی‌بار نهایی مشتری پارسا');
      expect(convRes.body.draft.projectTitle).toBe('کافی‌بار نهایی مشتری پارسا');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // E07: Server Compile Parity & Zero Cumulative Drift
  // ───────────────────────────────────────────────────────────────────────────
  describe('E07: Server studio-compile vs @warehouse-os/wood-engine Parity', () => {
    it('matches engine BOM parts, hardware, glass, per-part dimensions, and deterministic experimental pricing across repeated runs', async () => {
      const studioDraft: StudioDraft = {
        draftVersion: 2,
        projectDefaults: {
          materialId: 'mdf_18_standard',
          materialType: 'ام‌دی‌اف ۱۸ میل استاندارد کاردو',
          thicknessMm: 18,
        },
        rows: [
          buildKardoSampleRow('KS03', 'row-ks03'),
          buildKardoSampleRow('KS11', 'row-ks11'),
        ],
      };

      const directPlan = compileStudioDraftToOrderPlan(
        {
          ...studioDraft,
          workshopStandards: initialWorkshopStandards(),
        },
        { orderId: 'e07-parity-order' },
      );

      const res1 = await request(app.getHttpServer())
        .post('/wood-industry/studio-compile')
        .send({
          studioDraft,
          orderId: 'e07-parity-order',
          experimentalRatePerSqM: 1_000_000,
        })
        .expect(201);

      const res2 = await request(app.getHttpServer())
        .post('/wood-industry/studio-compile')
        .send({
          studioDraft,
          orderId: 'e07-parity-order',
          experimentalRatePerSqM: 1_000_000,
        })
        .expect(201);

      const serverPlan = res1.body.plan;
      expect(serverPlan.bomItems).toHaveLength(directPlan.bomItems.length);
      expect(serverPlan.nestingParts).toHaveLength(directPlan.nestingParts.length);

      // Glass (KS03) & hardware stemware rack (KS11) are excluded from MDF nesting
      const glassBoms = serverPlan.bomItems.filter((b: any) => b.bomKind === 'GLASS' || b.materialType?.includes('شیشه'));
      expect(glassBoms.length).toBeGreaterThanOrEqual(1);
      for (const gb of glassBoms) {
        expect(gb.sheetNestable).toBe(false);
      }
      const hardwareBoms = serverPlan.bomItems.filter(
        (b: any) =>
          b.bomKind === 'HARDWARE_ACCESSORY' ||
          b.accessoryMeta?.mode === 'HARDWARE_ACCESSORY',
      );
      expect(hardwareBoms.length).toBeGreaterThanOrEqual(1);
      for (const hb of hardwareBoms) {
        expect(hb.sheetNestable).toBe(false);
      }

      // Per-ID dimensions match engine directly
      for (const directBom of directPlan.bomItems) {
        const srvBom = serverPlan.bomItems.find((b: any) => b.partId === directBom.partId);
        expect(srvBom).toBeDefined();
        expect(srvBom.cutDims).toEqual(directBom.cutDims);
        expect(srvBom.finishedDims).toEqual(directBom.finishedDims);
      }

      // Deterministic experimental pricing & zero cumulative drift across runs
      const expectedArea = computeBomTotalRawSheetAreaSqM(directPlan.bomItems);
      expect(res1.body.pricing.totalRawSheetAreaSqM).toBeCloseTo(expectedArea, 6);
      expect(res1.body.pricing.estimatedMaterialTotal).toBe(Math.round(expectedArea * 1_000_000));
      expect(res1.body.pricing.isExperimental).toBe(true);
      expect(res2.body).toEqual(res1.body);

      // Free-entry -> convert-to-order produces identical sheet dimensions & route as studio-compile
      const draftForConvert = await service.createOrderDraft('u-staff-1', {
        title: 'تست هم‌ارزی سفارش با استودیو',
        isFreeEntry: true,
        customerId: 'cust-test-1',
        customerName: 'مهندس پارسا',
        customerPhone: '09121112233',
        payload: { studioDraft },
      });
      const parityCompileForDraft = await service.compileStudioDraftPreview({
        studioDraft: studioDraft as any,
        orderId: draftForConvert.id,
      });
      const convRes = await service.convertOrderDraftToOrder(
        draftForConvert.id,
        'u-staff-1',
        { idempotencyKey: 'e07-parity-conv', expectedRevision: 1, allowExperimentalMaterials: true },
        { userId: 'u-staff-1', role: Role.STAFF },
      );
      expect(convRes.order.customRoute).toEqual(parityCompileForDraft.plan.orderRoute);
      expect(convRes.order.cuttingListItems).toHaveLength(parityCompileForDraft.plan.bomItems.length);
      for (const bom of parityCompileForDraft.plan.bomItems) {
        const matchedRow = convRes.order.cuttingListItems.find((it: any) => it.partIdKey === bom.partId);
        expect(matchedRow).toBeDefined();
        expect(matchedRow.widthMm).toBe(bom.cutDims.widthMm);
        expect(matchedRow.lengthMm).toBe(bom.cutDims.heightMm);
      }
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // E10: Material Bank, Versioned Workshop Settings, Calibration RBAC & Diff Preview
  // ───────────────────────────────────────────────────────────────────────────
  describe('E10: Material Bank, Versioned Settings, Calibration RBAC & Diff Preview', () => {
    it('seeds default experimental materials idempotently without overwriting manager-mapped profiles, joins Product, and preserves NEEDS_MAPPING', async () => {
      const seed1 = await service.ensureDefaultExperimentalMaterials();
      expect(seed1.seeded).toBeGreaterThan(0);
      const seed2 = await service.ensureDefaultExperimentalMaterials();
      expect(seed2.seeded).toBe(0);

      // Manager-mapped MAT-MDF-18-STD must stay MAPPED to prod-mdf-18
      const matRes = await request(app.getHttpServer())
        .get('/wood-industry/materials')
        .query({ thicknessMm: '18', mappingStatus: 'MAPPED' })
        .expect(200);
      expect(matRes.body.total).toBe(1);
      expect(matRes.body.items[0].grainDirection).toBe('NONE');
      expect(matRes.body.items[0].product.sku).toBe('SKU-MDF-18-WHT');
      expect(matRes.body.items[0].product.latestPrice.salePrice).toBe(18500000);
      expect(matRes.body.items[0].product.inventorySummary.totalQuantity).toBe(30);

      // Resolve legacy + unknown materials (NEVER coerce unknown ID to default MDF)
      const resolveRes = await request(app.getHttpServer())
        .post('/wood-industry/materials/resolve')
        .send({ materialIds: ['mdf_18_standard', 'mdf_raw_18', 'unknown_exotic_99'] })
        .expect(201);
      expect(resolveRes.body.items[0].mappingStatus).toBe('MAPPED');
      expect(resolveRes.body.items[0].profile.productId).toBe('prod-mdf-18');
      expect(resolveRes.body.items[1].mappingStatus).toBe('EXPERIMENTAL');
      expect(resolveRes.body.items[2].materialId).toBe('unknown_exotic_99');
      expect(resolveRes.body.items[2].mappingStatus).toBe('NEEDS_MAPPING');
      expect(resolveRes.body.items[2].profile).toBeNull();

      // Draft referencing unknown/deleted material cannot convert to order
      const draftWithUnknownMat = await service.createOrderDraft('u-staff-1', {
        title: 'طرح با متریال نامعتبر',
        isFreeEntry: true,
        customerId: 'cust-test-1',
        payload: {
          studioDraft: {
            draftVersion: 2,
            projectDefaults: { materialId: 'deleted_material_xyz', thicknessMm: 18 },
            rows: [buildKardoSampleRow('KS01', 'row-ks01-bad-mat')],
          },
        },
      });
      await expect(
        service.convertOrderDraftToOrder(
          draftWithUnknownMat.id,
          'u-staff-1',
          { idempotencyKey: 'bad-mat-conv', expectedRevision: 1 },
          { userId: 'u-staff-1', role: Role.STAFF },
        ),
      ).rejects.toThrow();

      // RBAC for POST/PATCH /wood-industry/materials: STAFF gets 403, MANAGER succeeds
      await request(app.getHttpServer())
        .post('/wood-industry/materials')
        .send({
          code: 'MAT-CUSTOM-25',
          nameFa: 'ام‌دی‌اف ۲۵ میل تست',
          materialKind: 'MDF',
          nominalThicknessMm: 25,
          allowedSheetSizes: [{ widthMm: 3660, heightMm: 1830 }],
        })
        .expect(403);

      userRef.current = { userId: 'u-mgr', username: 'mgr', fullName: 'مدیر کارگاه', role: Role.MANAGER };
      const createdMatRes = await request(app.getHttpServer())
        .post('/wood-industry/materials')
        .send({
          code: 'MAT-CUSTOM-25',
          nameFa: 'ام‌دی‌اف ۲۵ میل تست',
          materialKind: 'MDF',
          nominalThicknessMm: 25,
          allowedSheetSizes: [{ widthMm: 3660, heightMm: 1830 }],
        })
        .expect(201);
      expect(createdMatRes.body.mappingStatus).toBe('EXPERIMENTAL');

      const patchedMatRes = await request(app.getHttpServer())
        .patch(`/wood-industry/materials/${createdMatRes.body.id}`)
        .send({ nameFa: 'ام‌دی‌اف ۲۵ میل به‌روزرسانی‌شده' })
        .expect(200);
      expect(patchedMatRes.body.nameFa).toBe('ام‌دی‌اف ۲۵ میل به‌روزرسانی‌شده');
    });

    it('enforces RBAC (403 for STAFF/SALES) on settings mutation & calibration, versions immutably, and previews standards diff without mutating draft', async () => {
      // 1. Default safe experimental settings when DB is empty
      const initialGet = await request(app.getHttpServer())
        .get('/wood-industry/engineering-settings')
        .expect(200);
      expect(initialGet.body.active.isExperimental).toBe(true);
      expect(initialGet.body.active.calibrationStatus).toBe('DEFAULT');

      // 2. Unauthorized STAFF gets 403 Forbidden on PUT and POST /calibrate
      await request(app.getHttpServer())
        .put('/wood-industry/engineering-settings')
        .send({ settingsJson: initialWorkshopStandards(), expectedVersion: 0 })
        .expect(403);
      await request(app.getHttpServer())
        .post('/wood-industry/engineering-settings/calibrate')
        .send({ calibrationStatus: 'WORKSHOP_VERIFIED', calibrationNote: 'تست غیرمجاز' })
        .expect(403);

      // 3. MANAGER creates v1 and v2 immutably
      userRef.current = { userId: 'u-mgr', username: 'mgr', fullName: 'مدیر کارگاه', role: Role.MANAGER };
      const v1Settings = { ...initialWorkshopStandards(), sawKerfMm: 3.2 };
      const v1Res = await request(app.getHttpServer())
        .put('/wood-industry/engineering-settings')
        .send({ settingsJson: v1Settings, expectedVersion: 0, note: 'نسخه اولیه' })
        .expect(200);
      expect(v1Res.body.active.version).toBe(1);

      const v2Settings = { ...initialWorkshopStandards(), sawKerfMm: 4.0, pressOversizePerSideMm: 12 };
      const v2Res = await request(app.getHttpServer())
        .put('/wood-industry/engineering-settings')
        .send({ settingsJson: v2Settings, expectedVersion: 1, note: 'تیغ اره ۴ میلی‌متری' })
        .expect(200);
      expect(v2Res.body.active.version).toBe(2);
      expect(v2Res.body.active.isActive).toBe(true);
      expect(v2Res.body.versions).toHaveLength(2);
      const prevV1 = v2Res.body.versions.find((v: any) => v.version === 1);
      expect(prevV1.isActive).toBe(false);

      // 4. Calibrate v2 -> records calibratedById, calibratedAt, clears isExperimental, and updates settingsJson.calibration.standards
      const calSheetRes = await request(app.getHttpServer())
        .post('/wood-industry/engineering-settings/calibrate')
        .send({
          target: 'sheetLimits',
          caliperReadingMm: 18.1,
          calibrationStatus: 'MATERIAL_VERIFIED',
          calibrationNote: 'کالیبراسیون ورق با کولیس',
        })
        .expect(201);
      expect(calSheetRes.body.settingsJson.calibration.standards.sheetLimits).toEqual(
        expect.objectContaining({
          status: 'MATERIAL_VERIFIED',
          verifiedBy: 'u-mgr',
          note: expect.stringContaining('18.1mm'),
        }),
      );
      expect(calSheetRes.body.settingsJson.calibration.standards.cncBedLimits).toEqual({
        status: 'DEFAULT',
      });

      const calRes = await request(app.getHttpServer())
        .post('/wood-industry/engineering-settings/calibrate')
        .send({
          target: 'all',
          calibrationStatus: 'WORKSHOP_VERIFIED',
          calibrationNote: 'اندازه‌گیری شده با کولیس کالیبره کارگاه',
        })
        .expect(201);
      expect(calRes.body.calibrationStatus).toBe('WORKSHOP_VERIFIED');
      expect(calRes.body.calibratedById).toBe('u-mgr');
      expect(calRes.body.calibratedAt).toBeTruthy();
      expect(calRes.body.isExperimental).toBe(false);
      expect(calRes.body.settingsJson.calibration.standards.cncBedLimits).toEqual(
        expect.objectContaining({
          status: 'WORKSHOP_VERIFIED',
          verifiedBy: 'u-mgr',
        }),
      );
      expect(calRes.body.settingsJson.calibration.standards.minEdgeBearingMm).toEqual(
        expect.objectContaining({
          status: 'WORKSHOP_VERIFIED',
        }),
      );

      // 5. Preview upgrade diff against a saved draft without mutating the draft's embedded standards
      const savedDraft: StudioDraft = {
        draftVersion: 2,
        workshopStandards: v1Settings,
        projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18 },
        rows: [buildKardoSampleRow('KS10', 'row-ks10-snap')],
      };
      const diffRes = await request(app.getHttpServer())
        .post('/wood-industry/engineering-settings/preview-upgrade')
        .send({ studioDraft: savedDraft })
        .expect(201);

      expect(diffRes.body.hasChanges).toBe(true);
      expect(diffRes.body.diffs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ path: 'sawKerfMm', before: 3.2, after: 4 }),
          expect.objectContaining({ path: 'pressOversizePerSideMm', before: 10, after: 12 }),
        ]),
      );
      // Verify savedDraft was NOT mutated and compiles with its own snapshot despite active v2 change
      expect(savedDraft.workshopStandards?.sawKerfMm).toBe(3.2);
      const compiledSaved = await service.compileStudioDraftPreview({ studioDraft: savedDraft as any });
      expect(compiledSaved.plan.workshopStandards.sawKerfMm).toBe(3.2);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // KS01-KS14 Idempotent Template Seeding & Customer PII Stripping
  // ───────────────────────────────────────────────────────────────────────────
  describe('StudioTemplate Extensions, KS01-KS14 Idempotent Seed & PII Stripping', () => {
    it('upserts KS01-KS14 idempotently without duplicates and never overwrites USER_PERSONAL templates', async () => {
      // Create a personal template first
      const personal = await service.createStudioTemplate(
        {
          code: 'USR-PARAM-1',
          nameFa: 'کافی‌بار شخصی من',
          level: 'USER_PERSONAL',
          category: 'PARAMETRIC_ASSEMBLY',
          templateType: 'PARAMETRIC_ASSEMBLY',
          displayCategory: 'COFFEE_BAR',
          folderName: 'پروژه‌های من',
          tags: ['کافی‌بار', 'شخصی'],
          payload: buildKardoSampleRow('KS11', 'personal-ks11') as unknown as Record<string, unknown>,
        },
        { userId: 'u-staff-1', role: Role.STAFF },
      );
      expect(personal.displayCategory).toBe('COFFEE_BAR');

      // Seed KS01..KS20 twice
      const run1 = await service.ensureKardoBuiltInSampleTemplates();
      expect(run1.total).toBe(KARDO_BUILT_IN_SAMPLES.length);
      expect(run1.created).toBe(KARDO_BUILT_IN_SAMPLES.length);

      const run2 = await service.ensureKardoBuiltInSampleTemplates();
      expect(run2.created).toBe(0);
      expect(store.templates.size).toBe(KARDO_BUILT_IN_SAMPLES.length + 1); // KS samples + 1 USER_PERSONAL

      // Personal template remains untouched
      const personalAfter = store.templates.get(personal.id);
      expect(personalAfter.nameFa).toBe('کافی‌بار شخصی من');
      expect(personalAfter.level).toBe('USER_PERSONAL');

      // Query filtering by displayCategory works
      const coffeeBars = await service.listStudioTemplates(
        { userId: 'u-staff-1', role: Role.STAFF },
        { displayCategory: 'COFFEE_BAR' },
      );
      const codes = coffeeBars.map((t: any) => t.code);
      expect(codes).toContain('KS11');
      expect(codes).toContain('KS12');
      expect(codes).toContain('USR-PARAM-1');
    });

    it('strips customer PII (customerId, customerName, customerPhone, deliveryAddress) whenever saving a StudioTemplate', async () => {
      const created = await service.createStudioTemplate(
        {
          code: 'PII-CHECK-1',
          nameFa: 'الگوی بدون اطلاعات مشتری',
          level: 'USER_PERSONAL',
          category: 'PARAMETRIC_ASSEMBLY',
          payload: {
            ...(buildKardoSampleRow('KS10', 'pii-row') as unknown as Record<string, unknown>),
            customerId: 'cust-secret',
            customerName: 'مشتری محرمانه',
            customerPhone: '09129998877',
            deliveryAddress: 'آدرس محرمانه مشتری',
          },
        },
        { userId: 'u-staff-1', role: Role.STAFF },
      );

      const serialized = JSON.stringify(created.payload);
      expect(serialized).not.toContain('cust-secret');
      expect(serialized).not.toContain('مشتری محرمانه');
      expect(serialized).not.toContain('09129998877');
      expect(serialized).not.toContain('آدرس محرمانه مشتری');
    });

    it('seeds KS01-KS20 with canonical { studioRow } payloads, preserves metadata, and round-trips through studio-compile', async () => {
      userRef.current = { userId: 'u-mgr', username: 'mgr', fullName: 'مدیر کارگاه', role: Role.MANAGER };

      const seedRes1 = await request(app.getHttpServer())
        .post('/wood-industry/studio-templates/seed-kardo-samples')
        .expect(201);
      expect(seedRes1.body.total).toBe(KARDO_BUILT_IN_SAMPLES.length);
      expect(seedRes1.body.created).toBe(KARDO_BUILT_IN_SAMPLES.length);

      const seedRes2 = await request(app.getHttpServer())
        .post('/wood-industry/studio-templates/seed-kardo-samples')
        .expect(201);
      expect(seedRes2.body.created).toBe(0);
      expect(seedRes2.body.updated).toBe(KARDO_BUILT_IN_SAMPLES.length);

      const listRes = await request(app.getHttpServer())
        .get('/wood-industry/studio-templates')
        .query({ level: 'KARDO_DEFAULT' })
        .expect(200);

      expect(listRes.body).toHaveLength(KARDO_BUILT_IN_SAMPLES.length);
      const seededRows: any[] = [];
      for (const sampleDef of KARDO_BUILT_IN_SAMPLES) {
        const found = listRes.body.find((t: any) => t.code === sampleDef.code);
        expect(found).toBeDefined();
        expect(found.level).toBe('KARDO_DEFAULT');
        expect(found.category).toBe(sampleDef.templateType);
        expect(found.templateType).toBe(sampleDef.templateType);
        expect(found.displayCategory).toBe(sampleDef.displayCategory);
        expect(found.folderName).toBe(sampleDef.folderName);
        expect(found.tags).toEqual(sampleDef.tags);
        expect(found.payload).toBeDefined();
        expect(found.payload.studioRow).toBeDefined();
        expect(found.payload.studioRow.kind).toBe(sampleDef.buildRow().kind);
        expect(found.payload.studioRow.spec).toBeDefined();
        seededRows.push({
          ...found.payload.studioRow,
          studioRowId: `rt-${sampleDef.code.toLowerCase()}`,
        });
      }

      const compileRes = await request(app.getHttpServer())
        .post('/wood-industry/studio-compile')
        .send({
          studioDraft: {
            draftVersion: 2,
            projectDefaults: {
              materialId: 'mdf_18_standard',
              materialType: 'ام‌دی‌اف ۱۸ میل استاندارد کاردو',
              thicknessMm: 18,
            },
            rows: seededRows,
          },
        })
        .expect(201);
      expect(compileRes.body.plan.bomItems.length).toBeGreaterThanOrEqual(14);
    });

    it('accepts wrapped { studioRow } and unwrapped payloads for PARAMETRIC_ASSEMBLY, COMPOSITE_PROJECT, CURVE_PRESET, DOOR_STYLE, FACE_CANVAS, and COLUMN_PRESET while stripping PII', async () => {
      const ks11Row = buildKardoSampleRow('KS11', 'ks11-wrapped');
      const ks06Row = buildKardoSampleRow('KS06', 'ks06-wrapped');
      const ks08Row = buildKardoSampleRow('KS08', 'ks08-wrapped');

      // 1. Wrapped { studioRow } for PARAMETRIC_ASSEMBLY with PII inside studioRow + metadata persistence
      const wrappedParam = await request(app.getHttpServer())
        .post('/wood-industry/studio-templates')
        .send({
          code: 'USR-PARAM-WRAP-1',
          nameFa: 'کافی‌بار ذخیره از ردیف',
          level: 'USER_PERSONAL',
          category: 'PARAMETRIC_ASSEMBLY',
          templateType: 'PARAMETRIC_ASSEMBLY',
          displayCategory: 'COFFEE_BAR',
          folderName: 'سفارشی کارگاه',
          tags: ['کافی‌بار', 'شخصی'],
          payload: {
            studioRow: {
              ...(ks11Row as unknown as Record<string, unknown>),
              customerId: 'cust-hidden-1',
              customerName: 'مشتری مخفی',
              customerPhone: '09120001122',
              deliveryAddress: 'تهران پنهان',
            },
          },
        })
        .expect(201);
      expect(wrappedParam.body.templateType).toBe('PARAMETRIC_ASSEMBLY');
      expect(wrappedParam.body.displayCategory).toBe('COFFEE_BAR');
      expect(wrappedParam.body.folderName).toBe('سفارشی کارگاه');
      expect(wrappedParam.body.tags).toEqual(['کافی‌بار', 'شخصی']);
      expect(wrappedParam.body.payload.studioRow.kind).toBe('PARAMETRIC_ASSEMBLY');
      const wrappedSerialized = JSON.stringify(wrappedParam.body.payload);
      expect(wrappedSerialized).not.toContain('cust-hidden-1');
      expect(wrappedSerialized).not.toContain('مشتری مخفی');
      expect(wrappedSerialized).not.toContain('09120001122');
      expect(wrappedSerialized).not.toContain('تهران پنهان');

      // 2. Unwrapped ParametricAssemblySpec for PARAMETRIC_ASSEMBLY
      await request(app.getHttpServer())
        .post('/wood-industry/studio-templates')
        .send({
          code: 'USR-PARAM-RAW-SPEC',
          nameFa: 'اسپک پارامتریک خالص',
          level: 'USER_PERSONAL',
          category: 'PARAMETRIC_ASSEMBLY',
          payload: ks11Row.spec,
        })
        .expect(201);

      // 3. Wrapped { studioRow } and raw StudioRow for COMPOSITE_PROJECT
      const compositeRow = {
        studioRowId: 'comp-row-1',
        label: 'پروژه ترکیبی تست',
        quantity: 1,
        kind: 'COMPOSITE_PROJECT',
        spec: {
          partName: 'پروژه ترکیبی',
          subItems: [
            {
              subItemId: 'sub-1',
              kind: 'FLAT_PANEL',
              spec: { widthMm: 500, heightMm: 700, thicknessMm: 18 },
              transform3D: { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 },
            },
          ],
        },
      };
      const compWrapped = await request(app.getHttpServer())
        .post('/wood-industry/studio-templates')
        .send({
          code: 'USR-COMP-WRAP-1',
          nameFa: 'پروژه ترکیبی رپ‌شده',
          level: 'USER_PERSONAL',
          category: 'COMPOSITE_PROJECT',
          payload: { studioRow: compositeRow },
        })
        .expect(201);
      expect(compWrapped.body.payload.studioRow.kind).toBe('COMPOSITE_PROJECT');

      await request(app.getHttpServer())
        .post('/wood-industry/studio-templates')
        .send({
          code: 'USR-COMP-UNWRAPPED-ROW',
          nameFa: 'پروژه ترکیبی خام',
          level: 'USER_PERSONAL',
          category: 'COMPOSITE_PROJECT',
          payload: compositeRow,
        })
        .expect(201);

      // 3b. Wrapped { studioRow } and unwrapped LinearTrimSpec for TRIM_STYLE (Phase 14)
      const ks16Row = buildKardoSampleRow('KS16', 'trim-tpl-1');
      const trimWrapped = await request(app.getHttpServer())
        .post('/wood-industry/studio-templates')
        .send({
          code: 'USR-TRIM-WRAP-1',
          nameFa: 'سبک تاج کلاسیک رپ‌شده',
          level: 'USER_PERSONAL',
          category: 'TRIM_STYLE',
          templateType: 'TRIM_STYLE',
          payload: { studioRow: ks16Row },
        })
        .expect(201);
      expect(trimWrapped.body.category).toBe('TRIM_STYLE');
      expect(trimWrapped.body.payload.studioRow.kind).toBe('LINEAR_TRIM');

      const trimRaw = await request(app.getHttpServer())
        .post('/wood-industry/studio-templates')
        .send({
          code: 'USR-TRIM-RAW-1',
          nameFa: 'سبک تاج خام',
          level: 'USER_PERSONAL',
          category: 'TRIM_STYLE',
          payload: ks16Row.spec,
        })
        .expect(201);
      expect(trimRaw.body.payload.trimCategory).toBe('CROWN');

      await request(app.getHttpServer())
        .post('/wood-industry/studio-templates')
        .send({
          code: 'USR-TRIM-BAD-1',
          nameFa: 'قالب نامعتبر',
          level: 'USER_PERSONAL',
          category: 'TRIM_STYLE',
          payload: { trimCategory: 'INVALID_TRIM_KIND' },
        })
        .expect(400);

      // 4. Wrapped { studioRow }, raw CURVE_ARCH row, and { curveArchSpec } for CURVE_PRESET
      const curveArchSpec = {
        kind: 'SINGLE_EDGE',
        heightMm: 2400,
        arc: {
          finishedRadiusMm: 450,
          curveStartMm: 0,
          curveEndMm: 707,
          sweepDeg: 90,
          skin: { method: '5+3' },
          curvatureDirection: 'CONVEX',
        },
        seams: {
          minStaggerMm: 300,
          support: 'VERTICAL_STUD_CENTER',
        },
      };
      const curveRow = {
        studioRowId: 'curve-row-1',
        label: 'قوس تست',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: { curveArchSpec },
      };
      const curveWrapped = await request(app.getHttpServer())
        .post('/wood-industry/studio-templates')
        .send({
          code: 'USR-CURVE-WRAP-1',
          nameFa: 'قوس رپ‌شده',
          level: 'USER_PERSONAL',
          category: 'CURVE_PRESET',
          payload: { studioRow: curveRow },
        })
        .expect(201);
      expect(curveWrapped.body.payload.studioRow.kind).toBe('CURVE_ARCH');

      await request(app.getHttpServer())
        .post('/wood-industry/studio-templates')
        .send({
          code: 'USR-CURVE-RAW-ROW',
          nameFa: 'قوس ردیف خام',
          level: 'USER_PERSONAL',
          category: 'CURVE_PRESET',
          payload: curveRow,
        })
        .expect(201);

      await request(app.getHttpServer())
        .post('/wood-industry/studio-templates')
        .send({
          code: 'USR-CURVE-SPEC-WRAP',
          nameFa: 'قوس با کلید curveArchSpec',
          level: 'USER_PERSONAL',
          category: 'CURVE_PRESET',
          payload: { curveArchSpec },
        })
        .expect(201);

      // 5. Wrapped { studioRow } for FACE_CANVAS and COLUMN_PRESET
      const faceWrapped = await request(app.getHttpServer())
        .post('/wood-industry/studio-templates')
        .send({
          code: 'USR-FACE-WRAP-1',
          nameFa: 'پنل فیلت رپ‌شده',
          level: 'USER_PERSONAL',
          category: 'FACE_CANVAS',
          payload: { studioRow: ks06Row },
        })
        .expect(201);
      expect(faceWrapped.body.payload.studioRow.kind).toBe('FLAT_PANEL');

      const colWrapped = await request(app.getHttpServer())
        .post('/wood-industry/studio-templates')
        .send({
          code: 'USR-COL-WRAP-1',
          nameFa: 'ستون رپ‌شده',
          level: 'USER_PERSONAL',
          category: 'COLUMN_PRESET',
          payload: { studioRow: ks08Row },
        })
        .expect(201);
      expect(colWrapped.body.payload.studioRow.kind).toBe('COLUMN');
    });

    it('accepts optional supportedCncExportOps in workshop engineering settings', async () => {
      userRef.current = { userId: 'u-mgr', username: 'mgr', fullName: 'مدیر کارگاه', role: Role.MANAGER };
      const res = await request(app.getHttpServer())
        .put('/wood-industry/engineering-settings')
        .send({
          settingsJson: {
            ...initialWorkshopStandards(),
            supportedCncExportOps: ['POCKET_RECT', 'DRILL_THROUGH', 'GROOVE_LINEAR'],
          },
          expectedVersion: 0,
          note: 'تنظیم عملیات CNC مجاز',
        })
        .expect(200);
      expect(res.body.active.settingsJson.supportedCncExportOps).toEqual([
        'POCKET_RECT',
        'DRILL_THROUGH',
        'GROOVE_LINEAR',
      ]);
    });

    it('accepts expectedVersion in UpdateWorkshopEngineeringSettingsDto under strict ValidationPipe, returns 409 on stale version, and forces isExperimental=true on DEFAULT settings', async () => {
      const strictPipe = new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      });
      const validated = await strictPipe.transform(
        {
          settingsJson: initialWorkshopStandards(),
          expectedVersion: 1,
          isExperimental: false,
        },
        { type: 'body', metatype: UpdateWorkshopEngineeringSettingsDto },
      );
      expect(validated).toBeInstanceOf(UpdateWorkshopEngineeringSettingsDto);
      expect(validated.expectedVersion).toBe(1);

      userRef.current = { userId: 'u-mgr', username: 'mgr', fullName: 'مدیر کارگاه', role: Role.MANAGER };
      const v1Res = await request(app.getHttpServer())
        .put('/wood-industry/engineering-settings')
        .send({
          settingsJson: initialWorkshopStandards(),
          expectedVersion: 0,
          isExperimental: false,
          note: 'تلاش غیرفعال‌سازی حالت آزمایشی پیش از کالیبراسیون',
        })
        .expect(200);
      expect(v1Res.body.active.version).toBe(1);
      expect(v1Res.body.active.calibrationStatus).toBe('DEFAULT');
      expect(v1Res.body.active.isExperimental).toBe(true);
      expect(v1Res.body.active.settingsJson.isExperimental).toBe(true);

      const v2Res = await request(app.getHttpServer())
        .put('/wood-industry/engineering-settings')
        .send({
          settingsJson: { ...initialWorkshopStandards(), sawKerfMm: 3.5 },
          expectedVersion: 1,
          isExperimental: false,
        })
        .expect(200);
      expect(v2Res.body.active.version).toBe(2);
      expect(v2Res.body.active.isExperimental).toBe(true);

      const staleRes = await request(app.getHttpServer())
        .put('/wood-industry/engineering-settings')
        .send({
          settingsJson: { ...initialWorkshopStandards(), sawKerfMm: 4.1 },
          expectedVersion: 1,
        })
        .expect(409);
      expect(staleRes.body.code).toBe('WORKSHOP_SETTINGS_VERSION_CONFLICT');
    });

    it('enforces horizontal RBAC (403) on order-drafts lock, restore, bulk-delete, and bulk-restore', async () => {
      userRef.current = { userId: 'u-staff-1', username: 'staff1', fullName: 'طراح یک', role: Role.STAFF };
      const createdRes = await request(app.getHttpServer())
        .post('/wood-industry/order-drafts')
        .send({
          title: 'پیش‌نویس تست دسترسی افقی',
          isFreeEntry: true,
          payload: { studioDraft: { draftVersion: 2, projectDefaults: { thicknessMm: 18 }, rows: [] } },
        })
        .expect(201);
      const draftId = createdRes.body.id;

      // Non-owner STAFF gets 403 on lock, bulk-delete, restore, bulk-restore
      userRef.current = { userId: 'u-staff-2', username: 'staff2', fullName: 'طراح دو', role: Role.STAFF };
      await request(app.getHttpServer())
        .post(`/wood-industry/order-drafts/${draftId}/lock`)
        .expect(403);
      await request(app.getHttpServer())
        .post('/wood-industry/order-drafts/bulk-delete')
        .send({ ids: [draftId] })
        .expect(403);
      expect(store.drafts.get(draftId).deletedAt).toBeNull();

      // Owner soft-deletes -> non-owner gets 403 on restore and bulk-restore
      userRef.current = { userId: 'u-staff-1', username: 'staff1', fullName: 'طراح یک', role: Role.STAFF };
      await request(app.getHttpServer())
        .post('/wood-industry/order-drafts/bulk-delete')
        .send({ ids: [draftId] })
        .expect(201);
      expect(store.drafts.get(draftId).deletedAt).toBeTruthy();

      userRef.current = { userId: 'u-staff-2', username: 'staff2', fullName: 'طراح دو', role: Role.STAFF };
      await request(app.getHttpServer())
        .post(`/wood-industry/order-drafts/${draftId}/restore`)
        .expect(403);
      await request(app.getHttpServer())
        .post('/wood-industry/order-drafts/bulk-restore')
        .send({ ids: [draftId] })
        .expect(403);
      expect(store.drafts.get(draftId).deletedAt).toBeTruthy();

      // Owner can restore and lock cleanly
      userRef.current = { userId: 'u-staff-1', username: 'staff1', fullName: 'طراح یک', role: Role.STAFF };
      await request(app.getHttpServer())
        .post('/wood-industry/order-drafts/bulk-restore')
        .send({ ids: [draftId] })
        .expect(201);
      expect(store.drafts.get(draftId).deletedAt).toBeNull();

      const lockRes = await request(app.getHttpServer())
        .post(`/wood-industry/order-drafts/${draftId}/lock`)
        .expect(201);
      expect(lockRes.body.draft.id).toBe(draftId);
    });
  });
});
