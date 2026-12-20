import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { CALIBRATION_KEYS, initialWorkshopStandards } from '@warehouse-os/wood-engine';
import {
  CreateStudioTemplateDto,
  ListStudioTemplatesQueryDto,
  UpdateStudioTemplateDto,
} from './dto/wood-industry.dto';
import { WoodIndustryController } from './wood-industry.controller';
import { WoodIndustryService } from './wood-industry.service';
import { SheetReceiptsService } from './sheet-receipts.service';
import { WorkshopSheetDeliveriesService } from './workshop-sheet-deliveries.service';
import { WorkshopPackingService } from './workshop-packing.service';
import { WorkshopTrackingService } from './workshop-tracking.service';
import { MaintenanceReminderService } from './maintenance-reminder.service';
import { WorkshopCollaborationService } from './workshop-collaboration.service';
import { WorkshopPaintService } from './workshop-paint.service';
import { WorkshopVeneerService } from './workshop-veneer.service';
import { PrismaService } from '../prisma/prisma.service';
import { PostingService } from '../vouchers/posting.service';
import { EventsGateway } from '../realtime/events.gateway';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';

describe('StudioTemplates (Wave 1 Milestone 2.1B)', () => {
  let service: WoodIndustryService;
  let controller: WoodIndustryController;

  type TemplateRow = {
    id: string;
    code: string;
    nameFa: string;
    descriptionFa: string | null;
    level: string;
    category: string;
    schemaVersion: number;
    payload: Record<string, unknown>;
    ownerUserId: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  };

  let templatesStore: Map<string, TemplateRow>;
  let ordersStore: Map<string, any>;
  let itemsStore: Map<string, any>;
  let revisionsStore: Map<string, any>;
  let idSeq: number;

  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

  const validFaceCanvas = {
    faceId: 'face-main',
    margins: { top: 60, bottom: 60, left: 60, right: 60 },
    offsetX: 0,
    offsetY: 0,
    mirror: 'NONE',
    symmetric: true,
    split: 'VERTICAL',
    dividerMm: 0,
    zones: [
      {
        id: 'z-1',
        size: { unit: 'FLEX', weight: 1 },
        profile: 'SHAKER',
        depthMm: 6,
      },
    ],
  };

  const validColumnSpec = {
    kind: 'REGULAR',
    heightMm: 2400,
    thicknessMm: 16,
    sideCount: 4,
    diameterMm: 300,
    diameterType: 'INSCRIBED',
  };

  const validCurveSpec = {
    kind: 'SINGLE_EDGE',
    heightMm: 2400,
    arc: {
      finishedRadiusMm: 450,
      curveStartMm: 0,
      curveEndMm: 700,
      sweepDeg: 90,
      skin: { method: '5+3' },
      curvatureDirection: 'CONVEX',
    },
    seams: {
      minStaggerMm: 300,
      support: 'VERTICAL_STUD_CENTER',
    },
  };

  const validDoorStyle = {
    kind: 'FLAT_PANEL',
    label: 'درب شیکر کلاسیک',
    spec: {
      productCategory: 'DOOR',
      widthMm: 400,
      heightMm: 716,
      thicknessMm: 18,
      canvas: validFaceCanvas,
      pressOversizePerSideMm: { state: 'INHERITED' },
    },
    options: {
      'finish.coating': { state: 'VALUE', value: 'POLYURETHANE' },
      'hardware.hingeCount': { state: 'EXPLICIT_ZERO' },
    },
  };

  const validOptionBundle = {
    options: {
      'finish.coating': { state: 'VALUE', value: 'PVC_MEMBRANE' },
      'hardware.handleType': { state: 'DISABLED' },
    },
    partEdges: {
      L1: { 'edge.thicknessMm': { state: 'VALUE', value: 2 } },
    },
  };

  const matchTemplateWhere = (row: TemplateRow, where: any): boolean => {
    if (!where) return true;
    if (where.isActive !== undefined && row.isActive !== where.isActive) return false;
    if (where.level !== undefined && row.level !== where.level) return false;
    if (where.category !== undefined && row.category !== where.category) return false;
    if (where.ownerUserId !== undefined && row.ownerUserId !== where.ownerUserId) return false;
    if (Array.isArray(where.AND)) {
      for (const clause of where.AND) {
        if (!matchTemplateWhere(row, clause)) return false;
      }
    }
    if (Array.isArray(where.OR)) {
      const anyMatch = where.OR.some((clause: any) => {
        if (clause.nameFa?.contains) {
          return row.nameFa.toLowerCase().includes(String(clause.nameFa.contains).toLowerCase());
        }
        if (clause.code?.contains) {
          return row.code.toLowerCase().includes(String(clause.code.contains).toLowerCase());
        }
        if (clause.descriptionFa?.contains) {
          return (row.descriptionFa ?? '')
            .toLowerCase()
            .includes(String(clause.descriptionFa.contains).toLowerCase());
        }
        return matchTemplateWhere(row, clause);
      });
      if (!anyMatch) return false;
    }
    return true;
  };

  let pieceSeq = 0;

  const buildPrismaMock = () => {
    const txProxy: any = {
      $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...values: any[]) => {
        const sql = Array.isArray(strings) ? strings.join('') : String(strings);
        if (sql.includes('UPDATE "ProductionOrder"')) {
          const delta = Number(values[0] ?? 0);
          pieceSeq += delta;
          return [{ lastPieceNumber: pieceSeq }];
        }
        return [{ id: 'ord-1' }];
      }),
      studioTemplate: {
        findMany: jest.fn(async ({ where }: any = {}) =>
          Array.from(templatesStore.values())
            .filter((row) => matchTemplateWhere(row, where))
            .map((row) => ({ ...row, payload: clone(row.payload) })),
        ),
        findUnique: jest.fn(async ({ where }: any) => {
          if (where?.id) {
            const found = templatesStore.get(where.id);
            return found ? { ...found, payload: clone(found.payload) } : null;
          }
          if (where?.code) {
            for (const row of templatesStore.values()) {
              if (row.code === where.code) {
                return { ...row, payload: clone(row.payload) };
              }
            }
          }
          return null;
        }),
        create: jest.fn(async ({ data }: any) => {
          for (const existing of templatesStore.values()) {
            if (existing.code === data.code) {
              const err: any = new Error('Unique constraint failed');
              err.code = 'P2002';
              throw err;
            }
          }
          const id = `tpl-${++idSeq}`;
          const now = new Date();
          const row: TemplateRow = {
            id,
            code: data.code,
            nameFa: data.nameFa,
            descriptionFa: data.descriptionFa ?? null,
            level: data.level,
            category: data.category,
            schemaVersion: data.schemaVersion ?? 1,
            payload: clone(data.payload),
            ownerUserId: data.ownerUserId ?? null,
            isActive: data.isActive ?? true,
            createdAt: now,
            updatedAt: now,
          };
          templatesStore.set(id, row);
          return { ...row, payload: clone(row.payload) };
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const cur = templatesStore.get(where.id);
          if (!cur) return null;
          const next: TemplateRow = {
            ...cur,
            ...data,
            payload: data.payload !== undefined ? clone(data.payload) : clone(cur.payload),
            updatedAt: new Date(),
          };
          templatesStore.set(where.id, next);
          return { ...next, payload: clone(next.payload) };
        }),
      },
      productionOrder: {
        findUnique: jest.fn(async ({ where }: any) => {
          const o = ordersStore.get(where.id);
          if (!o) return null;
          return {
            ...clone(o),
            cuttingListItems: Array.from(itemsStore.values())
              .filter((it) => it.productionOrderId === o.id)
              .map((it) => clone(it)),
          };
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const cur = ordersStore.get(where.id);
          const next = { ...cur, ...clone(data) };
          ordersStore.set(where.id, next);
          return clone(next);
        }),
      },
      cuttingListItem: {
        findMany: jest.fn(async ({ where }: any = {}) =>
          Array.from(itemsStore.values())
            .filter((it) => !where?.productionOrderId || it.productionOrderId === where.productionOrderId)
            .map((it) => clone(it)),
        ),
        create: jest.fn(async ({ data }: any) => {
          const id = `cut-${++idSeq}`;
          const row = {
            id,
            completedStations: [],
            isCut: false,
            isEdged: false,
            isCncDone: false,
            isAssembled: false,
            ...clone(data),
          };
          itemsStore.set(id, row);
          return clone(row);
        }),
        deleteMany: jest.fn(async ({ where }: any) => {
          const ids: string[] = where?.id?.in ?? [];
          let count = 0;
          for (const id of ids) {
            if (itemsStore.delete(id)) count++;
          }
          return { count };
        }),
      },
      assemblyPieceBinding: {
        findMany: jest.fn(async () => []),
        deleteMany: jest.fn(async () => ({ count: 0 })),
      },
      productionOrderRevision: {
        findUnique: jest.fn(async () => null),
        findFirst: jest.fn(async () => null),
        create: jest.fn(async ({ data }: any) => {
          const id = `rev-${++idSeq}`;
          const r = { id, ...clone(data) };
          revisionsStore.set(id, r);
          return clone(r);
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const cur = revisionsStore.get(where.id);
          const next = { ...cur, ...clone(data) };
          revisionsStore.set(where.id, next);
          return clone(next);
        }),
      },
    };

    return {
      ...txProxy,
      $transaction: jest.fn(async (cb: any) => cb(txProxy)),
    };
  };

  beforeEach(async () => {
    templatesStore = new Map();
    ordersStore = new Map();
    itemsStore = new Map();
    revisionsStore = new Map();
    idSeq = 0;
    pieceSeq = 0;

    // Seed one KARDO_DEFAULT template directly in store (read-only system preset)
    templatesStore.set('tpl-kardo-1', {
      id: 'tpl-kardo-1',
      code: 'KD-FACE-SHAKER-DEFAULT',
      nameFa: 'قاب شیکر پیش‌فرض کاردو',
      descriptionFa: 'قاب شیکر استاندارد ۶ سانتی‌متری',
      level: 'KARDO_DEFAULT',
      category: 'FACE_CANVAS',
      schemaVersion: 1,
      payload: clone(validFaceCanvas),
      ownerUserId: null,
      isActive: true,
      createdAt: new Date('2026-12-01T00:00:00Z'),
      updatedAt: new Date('2026-12-01T00:00:00Z'),
    });

    const prismaMock = buildPrismaMock();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [WoodIndustryController],
      providers: [
        WoodIndustryService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: PostingService, useValue: { post: jest.fn() } },
        { provide: EventsGateway, useValue: { broadcast: jest.fn() } },
        { provide: InventoryOperationService, useValue: { execute: jest.fn() } },
        { provide: SheetReceiptsService, useValue: {} },
        { provide: WorkshopSheetDeliveriesService, useValue: {} },
        { provide: WorkshopPackingService, useValue: {} },
        { provide: WorkshopTrackingService, useValue: {} },
        { provide: MaintenanceReminderService, useValue: {} },
        { provide: WorkshopCollaborationService, useValue: {} },
        { provide: WorkshopPaintService, useValue: {} },
        { provide: WorkshopVeneerService, useValue: {} },
      ],
    }).compile();

    service = module.get<WoodIndustryService>(WoodIndustryService);
    controller = module.get<WoodIndustryController>(WoodIndustryController);
  });

  describe('DTO ValidationPipe strictness', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    it('rejects spoofed ownerUserId on CreateStudioTemplateDto and immutable fields on UpdateStudioTemplateDto', async () => {
      await expect(
        pipe.transform(
          {
            code: 'TPL-1',
            nameFa: 'قالب تستی',
            level: 'USER_PERSONAL',
            category: 'FACE_CANVAS',
            payload: validFaceCanvas,
            ownerUserId: 'spoofed-user',
          },
          { type: 'body', metatype: CreateStudioTemplateDto },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        pipe.transform(
          {
            nameFa: 'تغییر نام',
            level: 'WORKSHOP_SHARED',
          },
          { type: 'body', metatype: UpdateStudioTemplateDto },
        ),
      ).rejects.toThrow(BadRequestException);

      const validQuery = await pipe.transform(
        { level: 'WORKSHOP_SHARED', category: 'FACE_CANVAS' },
        { type: 'query', metatype: ListStudioTemplatesQueryDto },
      );
      expect(validQuery).toEqual({
        level: 'WORKSHOP_SHARED',
        category: 'FACE_CANVAS',
      });
    });
  });

  describe('3-Level RBAC Enforcement', () => {
    it('rejects creating, updating, or deleting KARDO_DEFAULT even for ADMIN', async () => {
      const admin = { userId: 'u-admin', role: Role.ADMIN };

      await expect(
        service.createStudioTemplate(
          {
            code: 'KD-CUSTOM',
            nameFa: 'تلاش ساخت پیش‌فرض',
            level: 'KARDO_DEFAULT',
            category: 'FACE_CANVAS',
            payload: validFaceCanvas,
          },
          admin,
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateStudioTemplate('tpl-kardo-1', { nameFa: 'ویرایش' }, admin),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.deleteStudioTemplate('tpl-kardo-1', admin),
      ).rejects.toThrow(ForbiddenException);
    });

    it('restricts WORKSHOP_SHARED mutations to ADMIN and MANAGER (403 for STAFF and SALES)', async () => {
      const manager = { userId: 'u-mgr', role: Role.MANAGER };
      const staff = { userId: 'u-staff', role: Role.STAFF };
      const sales = { userId: 'u-sales', role: Role.SALES };

      await expect(
        service.createStudioTemplate(
          {
            code: 'WS-FACE-1',
            nameFa: 'قالب کارگاه',
            level: 'WORKSHOP_SHARED',
            category: 'FACE_CANVAS',
            payload: validFaceCanvas,
          },
          staff,
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.createStudioTemplate(
          {
            code: 'WS-FACE-1',
            nameFa: 'قالب کارگاه',
            level: 'WORKSHOP_SHARED',
            category: 'FACE_CANVAS',
            payload: validFaceCanvas,
          },
          sales,
        ),
      ).rejects.toThrow(ForbiddenException);

      const created = await service.createStudioTemplate(
        {
          code: 'WS-FACE-1',
          nameFa: 'قالب کارگاه',
          level: 'WORKSHOP_SHARED',
          category: 'FACE_CANVAS',
          payload: validFaceCanvas,
        },
        manager,
      );
      expect(created.ownerUserId).toBeNull();
      expect(created.level).toBe('WORKSHOP_SHARED');

      await expect(
        service.updateStudioTemplate(created.id, { nameFa: 'تغییر غیرمجاز' }, staff),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.deleteStudioTemplate(created.id, sales),
      ).rejects.toThrow(ForbiddenException);

      const updated = await service.updateStudioTemplate(
        created.id,
        { nameFa: 'قالب اشتراکی ویرایش‌شده' },
        manager,
      );
      expect(updated.nameFa).toBe('قالب اشتراکی ویرایش‌شده');
    });

    it('forces ownerUserId on USER_PERSONAL creation and limits mutation to owner or ADMIN', async () => {
      const staffA = { userId: 'u-staff-a', role: Role.STAFF };
      const salesB = { userId: 'u-sales-b', role: Role.SALES };
      const manager = { userId: 'u-mgr', role: Role.MANAGER };
      const admin = { userId: 'u-admin', role: Role.ADMIN };

      const personalA = await service.createStudioTemplate(
        {
          code: 'USR-A-1',
          nameFa: 'قالب شخصی الف',
          level: 'USER_PERSONAL',
          category: 'FACE_CANVAS',
          payload: validFaceCanvas,
        },
        staffA,
      );
      expect(personalA.ownerUserId).toBe('u-staff-a');

      const personalB = await service.createStudioTemplate(
        {
          code: 'USR-B-1',
          nameFa: 'قالب شخصی ب',
          level: 'USER_PERSONAL',
          category: 'COLUMN_PRESET',
          payload: validColumnSpec,
        },
        salesB,
      );
      expect(personalB.ownerUserId).toBe('u-sales-b');

      // listStudioTemplates returns KARDO_DEFAULT + WORKSHOP_SHARED + actor's own USER_PERSONAL (active only)
      const listA = await service.listStudioTemplates(staffA, {});
      expect(listA.map((t) => t.code)).toContain('KD-FACE-SHAKER-DEFAULT');
      expect(listA.map((t) => t.code)).toContain('USR-A-1');
      expect(listA.map((t) => t.code)).not.toContain('USR-B-1');

      // Cross-user mutation rejected for other STAFF/SALES/MANAGER
      await expect(
        service.updateStudioTemplate(personalA.id, { nameFa: 'دستکاری' }, salesB),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.deleteStudioTemplate(personalA.id, manager),
      ).rejects.toThrow(ForbiddenException);

      // Owner can update
      const updatedByOwner = await service.updateStudioTemplate(
        personalA.id,
        { nameFa: 'قالب شخصی به‌روزرسانی‌شده' },
        staffA,
      );
      expect(updatedByOwner.nameFa).toBe('قالب شخصی به‌روزرسانی‌شده');

      // ADMIN can soft-delete any USER_PERSONAL
      const deletedByAdmin = await service.deleteStudioTemplate(personalA.id, admin);
      expect(deletedByAdmin).toEqual({
        deleted: true,
        id: personalA.id,
        isActive: false,
      });

      // Soft-deleted template disappears from listStudioTemplates
      const listAAfterDelete = await service.listStudioTemplates(staffA, {});
      expect(listAAfterDelete.map((t) => t.id)).not.toContain(personalA.id);
    });

    it('returns NotFoundException for non-existent template and ConflictException for duplicate code', async () => {
      const manager = { userId: 'u-mgr', role: Role.MANAGER };

      await expect(
        service.updateStudioTemplate('missing-id', { nameFa: 'تست' }, manager),
      ).rejects.toThrow(NotFoundException);

      await service.createStudioTemplate(
        {
          code: 'DUP-CODE-1',
          nameFa: 'قالب اول',
          level: 'WORKSHOP_SHARED',
          category: 'FACE_CANVAS',
          payload: validFaceCanvas,
        },
        manager,
      );

      await expect(
        service.createStudioTemplate(
          {
            code: 'DUP-CODE-1',
            nameFa: 'قالب تکراری',
            level: 'WORKSHOP_SHARED',
            category: 'FACE_CANVAS',
            payload: validFaceCanvas,
          },
          manager,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('controller enforces authenticated actor and delegates CRUD cleanly', async () => {
      await expect(
        controller.listStudioTemplates({ user: {} }, {}),
      ).rejects.toThrow(UnauthorizedException);

      const created = await controller.createStudioTemplate(
        { user: { userId: 'u-mgr', role: Role.MANAGER } },
        {
          code: 'CTRL-TPL-1',
          nameFa: 'قالب کنترلر',
          level: 'WORKSHOP_SHARED',
          category: 'FACE_CANVAS',
          payload: validFaceCanvas,
        },
      );
      expect(created.code).toBe('CTRL-TPL-1');

      const list = await controller.listStudioTemplates(
        { user: { userId: 'u-sales', role: Role.SALES } },
        { level: 'WORKSHOP_SHARED' },
      );
      expect(list.some((t: any) => t.code === 'CTRL-TPL-1')).toBe(true);
    });
  });

  describe('Wood-Engine Zod Payload Validation', () => {
    const manager = { userId: 'u-mgr', role: Role.MANAGER };

    it('accepts valid payloads for all 6 categories including STAVE_CHAIN, RECT_FILLETED, PARAMETRIC_COLUMN_V1, and COMPOSITE_PROJECT', async () => {
      const face = await service.createStudioTemplate(
        {
          code: 'VAL-FACE',
          nameFa: 'بوم معتبر',
          level: 'WORKSHOP_SHARED',
          category: 'FACE_CANVAS',
          payload: validFaceCanvas,
        },
        manager,
      );
      const col = await service.createStudioTemplate(
        {
          code: 'VAL-COL',
          nameFa: 'ستون معتبر',
          level: 'WORKSHOP_SHARED',
          category: 'COLUMN_PRESET',
          payload: validColumnSpec,
        },
        manager,
      );
      const colParametric = await service.createStudioTemplate(
        {
          code: 'VAL-COL-PARAM',
          nameFa: 'ستون زنجیره‌ای پارامتریک',
          level: 'WORKSHOP_SHARED',
          category: 'COLUMN_PRESET',
          schemaVersion: 2,
          payload: {
            templateFormat: 'PARAMETRIC_COLUMN_V1',
            referenceOuterWidthMm: 400,
            referenceHeightMm: 2400,
            finish: 'VENEER',
            miterTiming: 'AFTER_COATING',
            columnSpec: {
              kind: 'STAVE_CHAIN',
              dimensionBasis: 'FINISHED_FACE',
              widthDistribution: 'MANUAL_WITH_LOCKS',
              heightMm: 2400,
              thicknessMm: 16,
              staves: [
                {
                  id: 's1',
                  label: 'لت ۱',
                  quantity: 1,
                  widthMm: 200,
                  heightMm: 2400,
                  thicknessMm: 16,
                  role: 'VISIBLE_FACADE',
                  miterEdges: {
                    left: { kind: 'NONE', angleDeg: 0 },
                    right: { kind: 'MITER_45', angleDeg: 45 },
                  },
                },
                {
                  id: 's2',
                  label: 'لت ۲',
                  quantity: 1,
                  widthMm: 200,
                  heightMm: 2400,
                  thicknessMm: 16,
                  role: 'VISIBLE_FACADE',
                  jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' },
                  miterEdges: {
                    left: { kind: 'MITER_45', angleDeg: 45 },
                    right: { kind: 'NONE', angleDeg: 0 },
                  },
                },
              ],
            },
          },
        },
        manager,
      );
      const colFilleted = await service.createStudioTemplate(
        {
          code: 'VAL-COL-FILLET',
          nameFa: 'ستون مستطیلی فیلت‌دار',
          level: 'WORKSHOP_SHARED',
          category: 'COLUMN_PRESET',
          schemaVersion: 2,
          payload: {
            kind: 'RECT_FILLETED',
            widthMm: 800,
            depthMm: 400,
            heightMm: 2400,
            thicknessMm: 16,
            openBack: true,
            corners: {
              tl: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
              tr: { kind: 'FILLET', radiusMm: 100, dxMm: 0, dyMm: 0 },
              bl: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
              br: { kind: 'SHARP', radiusMm: 0, dxMm: 0, dyMm: 0 },
            },
            constructionMethod: 'AUTO',
            shellMode: 'CONTINUOUS_SHELL',
          },
        },
        manager,
      );
      const curve = await service.createStudioTemplate(
        {
          code: 'VAL-CURVE',
          nameFa: 'منحنی معتبر',
          level: 'WORKSHOP_SHARED',
          category: 'CURVE_PRESET',
          payload: validCurveSpec,
        },
        manager,
      );
      const door = await service.createStudioTemplate(
        {
          code: 'VAL-DOOR',
          nameFa: 'سبک درب معتبر',
          level: 'WORKSHOP_SHARED',
          category: 'DOOR_STYLE',
          payload: validDoorStyle,
        },
        manager,
      );
      const bundle = await service.createStudioTemplate(
        {
          code: 'VAL-OPT',
          nameFa: 'بسته گزینه معتبر',
          level: 'WORKSHOP_SHARED',
          category: 'OPTION_BUNDLE',
          payload: validOptionBundle,
        },
        manager,
      );
      const compositeProj = await service.createStudioTemplate(
        {
          code: 'VAL-COMP-PROJ',
          nameFa: 'کافی‌بار ترکیبی',
          level: 'WORKSHOP_SHARED',
          category: 'COMPOSITE_PROJECT',
          schemaVersion: 2,
          payload: {
            partName: 'کافی‌بار نمونه',
            subItems: [
              {
                subItemId: 'sub-door-1',
                kind: 'FLAT_PANEL',
                spec: { widthMm: 500, heightMm: 700, thicknessMm: 16 },
                transform3D: { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 },
              },
            ],
          },
        },
        manager,
      );

      expect(face.category).toBe('FACE_CANVAS');
      expect(col.category).toBe('COLUMN_PRESET');
      expect(colParametric.category).toBe('COLUMN_PRESET');
      expect(colFilleted.category).toBe('COLUMN_PRESET');
      expect(curve.category).toBe('CURVE_PRESET');
      expect(door.category).toBe('DOOR_STYLE');
      expect(bundle.category).toBe('OPTION_BUNDLE');
      expect(compositeProj.category).toBe('COMPOSITE_PROJECT');
    });

    it('rejects malformed payloads per category with BadRequestException', async () => {
      await expect(
        service.createStudioTemplate(
          {
            code: 'BAD-FACE',
            nameFa: 'بوم خراب',
            level: 'WORKSHOP_SHARED',
            category: 'FACE_CANVAS',
            payload: { faceId: 'f1', margins: { top: -10, bottom: 0, left: 0, right: 0 } },
          },
          manager,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createStudioTemplate(
          {
            code: 'BAD-COL',
            nameFa: 'ستون خراب',
            level: 'WORKSHOP_SHARED',
            category: 'COLUMN_PRESET',
            payload: { kind: 'REGULAR', sideCount: 2, diameterMm: 300, heightMm: 2000, thicknessMm: 16 },
          },
          manager,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createStudioTemplate(
          {
            code: 'BAD-CURVE',
            nameFa: 'منحنی خراب',
            level: 'WORKSHOP_SHARED',
            category: 'CURVE_PRESET',
            payload: { kind: 'SINGLE_EDGE', heightMm: -100 },
          },
          manager,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createStudioTemplate(
          {
            code: 'BAD-DOOR',
            nameFa: 'درب خراب',
            level: 'WORKSHOP_SHARED',
            category: 'DOOR_STYLE',
            payload: {
              kind: 'FLAT_PANEL',
              spec: { widthMm: -50, heightMm: 700 },
              unexpectedProp: true,
            },
          },
          manager,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createStudioTemplate(
          {
            code: 'BAD-OPT',
            nameFa: 'گزینه خراب',
            level: 'WORKSHOP_SHARED',
            category: 'OPTION_BUNDLE',
            payload: { 'finish.coating': 'RAW_STRING_NOT_OPTION_VALUE' },
          },
          manager,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Immutable appliedTemplateSnapshot persistence across template edits', () => {
    it('persists row.appliedTemplateSnapshot into CuttingListItem.designSnapshot and remains unchanged when the template is later edited', async () => {
      const manager = { userId: 'u-mgr', role: Role.MANAGER };

      const template = await service.createStudioTemplate(
        {
          code: 'WS-SHAKER-V1',
          nameFa: 'شیکر ۶ سانتی نسخه ۱',
          level: 'WORKSHOP_SHARED',
          category: 'FACE_CANVAS',
          payload: validFaceCanvas,
        },
        manager,
      );

      ordersStore.set('ord-snap-1', {
        id: 'ord-snap-1',
        code: '59S901',
        status: 'DRAFT',
        customRoute: [],
        currentRevisionNumber: 0,
        activeRevisionId: null,
        engineSnapshot: null,
        lastPartSeq: 0,
        lastRowSeq: 0,
      });

      const calibrated: Record<string, any> = {};
      for (const k of CALIBRATION_KEYS) {
        calibrated[k] = { status: k === 'materialLimits' ? 'MATERIAL_VERIFIED' : 'WORKSHOP_VERIFIED' };
      }

      const appliedSnapshot = {
        templateId: template.id,
        code: template.code,
        nameFa: template.nameFa,
        level: 'WORKSHOP_SHARED' as const,
        category: 'FACE_CANVAS' as const,
        schemaVersion: template.schemaVersion,
        appliedAtIso: '2026-12-13T01:40:00.000Z',
        payloadSnapshot: clone(template.payload),
      };

      const studioDraft = {
        draftVersion: 2 as const,
        workshopStandards: {
          ...initialWorkshopStandards(),
          sheetLimits: {
            sheet_std: {
              widthMm: 2800,
              heightMm: 2070,
              materialIds: ['oak_18'],
              verificationStatus: 'WORKSHOP_VERIFIED',
            },
          },
          cncBedLimits: {
            cnc_main: { widthMm: 3000, heightMm: 2100, verificationStatus: 'WORKSHOP_VERIFIED' },
          },
          materialLimits: {
            oak_18: {
              minRadiusMm: 200,
              thicknessToleranceMm: 0.2,
              adhesiveMm: 0,
              veneerMm: 0,
              bendable: true,
              verificationStatus: 'MATERIAL_VERIFIED',
            },
          },
          calibration: { standards: calibrated },
        },
        projectDefaults: {
          materialId: 'oak_18',
          materialType: 'ام‌دی‌اف بلوط ۱۸ میل',
          thicknessMm: 18,
          sheetId: 'sheet_std',
          cncBedId: 'cnc_main',
        },
        rows: [
          {
            studioRowId: 'row-door-1',
            rowOrder: 0,
            label: 'درب با قالب شیکر',
            quantity: 1,
            kind: 'FLAT_PANEL' as const,
            spec: {
              productCategory: 'DOOR',
              widthMm: 400,
              heightMm: 716,
              thicknessMm: 18,
              canvas: clone(template.payload),
            },
            appliedTemplateSnapshot: appliedSnapshot,
          },
        ],
      };

      const compileResult: any = await service.compileAndSyncStudioOrder(
        'ord-snap-1',
        { studioDraft: studioDraft as any, expectedRevision: 0, allowExperimentalMaterials: true },
        manager,
      );

      expect(compileResult.items).toHaveLength(1);
      const savedItem = itemsStore.get(compileResult.items[0].id);
      expect(savedItem.designSnapshot.appliedTemplateSnapshot).toEqual(appliedSnapshot);

      // Now mutate the workshop template to 90mm margins and a new Persian title
      const editedCanvas = {
        ...validFaceCanvas,
        margins: { top: 90, bottom: 90, left: 90, right: 90 },
      };
      const updatedTemplate = await service.updateStudioTemplate(
        template.id,
        {
          nameFa: 'شیکر ۹ سانتی نسخه ۲',
          schemaVersion: 2,
          payload: editedCanvas,
        },
        manager,
      );
      expect(updatedTemplate.nameFa).toBe('شیکر ۹ سانتی نسخه ۲');
      expect((updatedTemplate.payload as any).margins.top).toBe(90);

      // Verify the older order's persisted item snapshot STILL holds the 60mm v1 snapshot
      const olderOrderItem = itemsStore.get(compileResult.items[0].id);
      expect(olderOrderItem.designSnapshot.appliedTemplateSnapshot.nameFa).toBe('شیکر ۶ سانتی نسخه ۱');
      expect(olderOrderItem.designSnapshot.appliedTemplateSnapshot.schemaVersion).toBe(1);
      expect(olderOrderItem.designSnapshot.appliedTemplateSnapshot.payloadSnapshot.margins.top).toBe(60);
    });
  });
});
