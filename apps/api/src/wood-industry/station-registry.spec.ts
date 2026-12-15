import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { ROLES_KEY } from '../auth/roles.decorator';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { EventsGateway } from '../realtime/events.gateway';
import { PrismaService } from '../prisma/prisma.service';
import { PostingService } from '../vouchers/posting.service';
import {
  CANONICAL_STATION_ORDER,
  STATION_LABELS_FA,
  getStationLabelFa,
  getStationOrder,
  normalizeStationCode,
} from './station-registry';
import { WoodIndustryController } from './wood-industry.controller';
import { WoodIndustryService } from './wood-industry.service';

describe('station-registry & production matrix / advanceOrderStage', () => {
  describe('station-registry primitives', () => {
    it('exports all 16 stations in canonical order with Persian labels', () => {
      expect(CANONICAL_STATION_ORDER).toEqual([
        'SAW',
        'VENEER_PRESS',
        'EDGE',
        'CNC',
        'DRILL',
        'MITER',
        'SANDING',
        'GLUE',
        'VACUUM',
        'TRIM',
        'PAINT',
        'GLASS',
        'ASSM',
        'QC_PACK',
        'LOAD',
        'INST',
      ]);
      expect(CANONICAL_STATION_ORDER).toHaveLength(16);

      for (const code of CANONICAL_STATION_ORDER) {
        expect(STATION_LABELS_FA[code]).toBeTruthy();
        expect(getStationLabelFa(code)).toBe(STATION_LABELS_FA[code]);
      }

      expect(STATION_LABELS_FA).toEqual({
        SAW: 'برش ورق',
        VENEER_PRESS: 'پرس روکش',
        EDGE: 'نوار لبه',
        CNC: 'سی‌ان‌سی و ابزار',
        DRILL: 'سوراخ‌کاری و لولا',
        MITER: 'فارسی‌بر ۴۵ درجه',
        SANDING: 'سنباده و زیرسازی',
        GLUE: 'چسب وکیوم',
        VACUUM: 'پرس وکیوم ممبران',
        TRIM: 'برش نهایی / تریم',
        PAINT: 'رنگ‌کاری',
        GLASS: 'شیشه و آلومینیوم',
        ASSM: 'مونتاژ یونیت',
        QC_PACK: 'کنترل کیفیت و بسته‌بندی',
        LOAD: 'بارگیری و ارسال',
        INST: 'نصب در محل',
      });
    });

    it.each([
      ['CUTTING', 'SAW'],
      ['CUT', 'SAW'],
      ['WOOD_CUT', 'SAW'],
      ['PRESS', 'VENEER_PRESS'],
      ['VENEER', 'VENEER_PRESS'],
      ['PRESS_VENEER', 'VENEER_PRESS'],
      ['EDGE_BANDING', 'EDGE'],
      ['PVC', 'EDGE'],
      ['CNC1', 'CNC'],
      ['CNC2', 'CNC'],
      ['CNC_DRILLING', 'CNC'],
      ['SAND', 'SANDING'],
      ['VACUUM', 'VACUUM'],
      ['TRIM', 'TRIM'],
      ['TRIMMING', 'TRIM'],
      ['FINAL_TRIM', 'TRIM'],
      ['تریم', 'TRIM'],
      ['برش نهایی', 'TRIM'],
      ['PAINTING', 'PAINT'],
      ['FINISHING', 'PAINT'],
      ['COLOR', 'PAINT'],
      ['GLASS_ALUMINUM', 'GLASS'],
      ['ALUMINUM', 'GLASS'],
      ['ASSEMBLY', 'ASSM'],
      ['QC_PACKING', 'QC_PACK'],
      ['PACKING', 'QC_PACK'],
      ['PACK', 'QC_PACK'],
      ['READY_FOR_DELIVERY', 'LOAD'],
      ['READY_TO_INSTALL', 'LOAD'],
      ['DELIVERY', 'LOAD'],
      ['LOAD_DELIVERY', 'LOAD'],
      ['INSTALLATION', 'INST'],
      ['INSTALLED', 'INST'],
      ['  edge_banding ', 'EDGE'],
      ['', ''],
      [null, ''],
      [undefined, ''],
    ])('normalizes %s -> %s', (input, expected) => {
      expect(normalizeStationCode(input)).toBe(expected);
    });

    it('returns fallback Persian label for unknown codes and canonical order index', () => {
      expect(getStationLabelFa('UNKNOWN_XYZ')).toBe('ایستگاه کارگاه');
      expect(getStationLabelFa(null)).toBe('ایستگاه کارگاه');
      expect(getStationLabelFa('EDGE_BANDING')).toBe('نوار لبه');

      expect(getStationOrder('SAW')).toBe(0);
      expect(getStationOrder('EDGE_BANDING')).toBe(2);
      expect(getStationOrder('TRIM')).toBe(9);
      expect(getStationOrder('PAINT')).toBe(10);
      expect(getStationOrder('INSTALLED')).toBe(15);
      expect(getStationOrder('UNKNOWN')).toBe(-1);
    });

    it('evaluates aggregateOrderPieceMetrics hasPassed & progressPercent against non-canonical explicit routes', () => {
      const { aggregateOrderPieceMetrics } = require('./station-registry');
      const curvedRoute = ['CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'];
      const metrics = aggregateOrderPieceMetrics(
        [
          {
            quantity: 2,
            isCut: false,
            isEdged: false,
            isCncDone: false,
            isAssembled: false,
            currentStationCode: 'VENEER_PRESS',
            status: 'ACCEPTED',
            completedStations: [],
            pieceStatuses: [
              {
                index: 1,
                currentStationCode: 'VENEER_PRESS',
                status: 'ACCEPTED',
                completedStations: ['CNC', 'ASSM'],
                customWorkflowSteps: curvedRoute,
              },
              {
                index: 2,
                currentStationCode: 'TRIM',
                status: 'ACCEPTED',
                completedStations: [],
                customWorkflowSteps: curvedRoute,
              },
            ],
          },
        ],
        curvedRoute,
        'VENEER_PRESS',
        'IN_PROGRESS',
      );

      expect(metrics.piecesTotal).toBe(2);
      expect(metrics.piecesDone).toBe(0);
      expect(metrics.stationPieceCounts.VENEER_PRESS).toBe(1);
      expect(metrics.stationPieceCounts.TRIM).toBe(1);
      expect(metrics.earliestActiveStation).toBe('VENEER_PRESS');
      // Piece 1 at index 2/6, Piece 2 at index 3/6 => (2/6 + 3/6)/2 = 5/12 => 42%
      expect(metrics.progressPercent).toBe(42);
      // Both pieces have passed CNC and ASSM inside effectiveRoute even though VENEER_PRESS/TRIM have lower canonical indices than ASSM
      expect(metrics.itemPassedCounts.cncCount).toBe(1);
      expect(metrics.itemPassedCounts.assembledCount).toBe(1);
    });
  });

  describe('WoodIndustryService & Controller integration', () => {
    let service: WoodIndustryService;
    let mockPrisma: any;

    beforeEach(async () => {
      mockPrisma = {
        workstation: {
          findMany: jest.fn().mockResolvedValue([]),
          findFirst: jest.fn().mockResolvedValue(null),
        },
        productionOrder: {
          findMany: jest.fn().mockResolvedValue([]),
          findUnique: jest.fn().mockResolvedValue(null),
          update: jest.fn().mockImplementation((args) => Promise.resolve({ id: args.where.id, ...args.data })),
        },
        cuttingListItem: {
          findMany: jest.fn().mockResolvedValue([]),
          update: jest.fn().mockImplementation((args) => Promise.resolve({ id: args.where.id, ...args.data })),
        },
        stationHandoverLog: {
          create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'hl-1', ...args.data })),
        },
        productionScanLog: {
          create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'scan-1', ...args.data })),
        },
        $transaction: jest.fn().mockResolvedValue({}),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          WoodIndustryService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: PostingService, useValue: { post: jest.fn() } },
          { provide: EventsGateway, useValue: { broadcast: jest.fn() } },
          { provide: InventoryOperationService, useValue: { execute: jest.fn() } },
        ],
      }).compile();

      service = module.get<WoodIndustryService>(WoodIndustryService);
    });

    it('getShopfloorMatrix adds piece counts, totals, piece progress, and earliestActiveStation while keeping existing fields', async () => {
      mockPrisma.workstation.findMany.mockResolvedValue([
        { code: 'SAW', name: 'برش', color: '#16a34a', icon: 'Scissors', sortOrder: 1 },
        { code: 'EDGE', name: 'نوار لبه', color: '#0284c7', icon: 'Ribbon', sortOrder: 2 },
        { code: 'CNC', name: 'سی‌ان‌سی', color: '#7c3aed', icon: 'Cpu', sortOrder: 3 },
        { code: 'ASSM', name: 'مونتاژ', color: '#0891b2', icon: 'Wrench', sortOrder: 4 },
        { code: 'QC_PACK', name: 'کنترل کیفیت', color: '#059669', icon: 'PackageCheck', sortOrder: 5 },
      ]);

      mockPrisma.productionOrder.findMany.mockResolvedValue([
        {
          id: 'ord-1',
          code: '60C01K',
          customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK'],
          hardwareScope: 'WORKSHOP',
          customerName: 'مشتری نمونه',
          projectTitle: 'کابینت آشپزخانه',
          progressPercent: 10,
          currentStage: 'EDGE',
          priority: 2,
          dueDate: null,
          isDelayed: false,
          status: 'IN_PROGRESS',
          cuttingListItems: [
            {
              id: 'item-1',
              partName: 'بدنه',
              barcode: '60C01K-1',
              quantity: 4,
              currentStationCode: 'EDGE',
              status: 'ACCEPTED',
              completedStations: ['SAW'],
              pieceStatuses: [
                { index: 1, currentStationCode: 'EDGE_BANDING', status: 'ACCEPTED', completedStations: ['SAW'] },
                { index: 2, currentStationCode: 'CNC1', status: 'ACCEPTED', completedStations: ['SAW', 'EDGE'] },
                { index: 3, currentStationCode: 'QC_PACK', status: 'PACKED', completedStations: ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK'] },
                { index: 4, currentStationCode: 'SAW', status: 'PENDING', completedStations: [] },
              ],
            },
          ],
        },
      ]);

      const result = await service.getShopfloorMatrix();
      expect(result.totalActiveOrders).toBe(1);
      const row = result.matrix[0];

      // Preserved fields
      expect(row.orderId).toBe('ord-1');
      expect(row.orderCode).toBe('60C01K');
      expect(row.customRoute).toEqual(['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK']);
      expect(row.totalParts).toBe(1);
      expect(row.stationStatuses).toHaveLength(5);

      // Additive piece-based fields
      expect(row.piecesTotal).toBe(4);
      expect(row.piecesDone).toBe(1);
      expect(row.stationPieceCounts.SAW).toBe(1);
      expect(row.stationPieceCounts.EDGE).toBe(1);
      expect(row.stationPieceCounts.CNC).toBe(1);
      expect(row.stationPieceCounts.QC_PACK).toBe(0);
      expect(row.earliestActiveStation).toBe('SAW');
      // (0.2 + 0.4 + 1 + 0) / 4 = 0.4 => 40%
      expect(row.progressPercent).toBe(40);
    });

    it('getComprehensiveProductionMatrix computes counts from pieceStatuses and returns null when assignedInstaller is unset', async () => {
      mockPrisma.productionOrder.findMany.mockResolvedValue([
        {
          id: 'ord-rep-1',
          code: '60R01K',
          targetQuantity: 1,
          priority: 1,
          status: 'IN_PROGRESS',
          customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK'],
          currentStage: 'CNC',
          progressPercent: 5,
          assignedInstaller: null,
          product: { name: 'کمد', sku: 'K-1' },
          customer: null,
          referrer: null,
          cuttingListItems: [
            {
              id: 'part-1',
              quantity: 2,
              isCut: false,
              isEdged: false,
              isCncDone: false,
              isAssembled: false,
              currentStationCode: 'CNC',
              status: 'ACCEPTED',
              completedStations: ['SAW', 'EDGE'],
              pieceStatuses: [
                { index: 1, currentStationCode: 'CNC', status: 'ACCEPTED', completedStations: ['SAW', 'EDGE'] },
                { index: 2, currentStationCode: 'ASSM', status: 'ACCEPTED', completedStations: ['SAW', 'EDGE', 'CNC'] },
              ],
            },
          ],
        },
      ]);

      const report = await service.getComprehensiveProductionMatrix();
      expect(report).toHaveLength(1);
      expect(report[0].assignedInstaller).toBeNull();
      expect(report[0].cutCount).toBe(1);
      expect(report[0].edgeCount).toBe(1);
      expect(report[0].cncCount).toBe(0); // piece 1 is still at CNC
      expect(report[0].piecesTotal).toBe(2);
      expect(report[0].piecesDone).toBe(0);
      expect(report[0].stationPieceCounts.CNC).toBe(1);
      expect(report[0].stationPieceCounts.ASSM).toBe(1);
      // (2/5 + 3/5) / 2 = 0.5 => 50%
      expect(report[0].progressPercent).toBe(50);
    });

    it('enforces @Roles(ADMIN, MANAGER) on controller.advanceOrderStage and requires non-empty reason', async () => {
      const roles = Reflect.getMetadata(ROLES_KEY, WoodIndustryController.prototype.advanceOrderStage);
      expect(roles).toEqual([Role.ADMIN, Role.MANAGER]);

      await expect(
        service.advanceOrderStage('ord-1', { stage: 'CNC', reason: '   ' }),
      ).rejects.toThrow(new BadRequestException('دلیل تغییر دستی مرحله الزامی است'));

      await expect(
        service.advanceOrderStage('ord-1', { stage: 'CNC' }),
      ).rejects.toThrow(new BadRequestException('دلیل تغییر دستی مرحله الزامی است'));
    });

    it('advanceOrderStage normalizes target stage, syncs CuttingListItem + pieceStatuses, logs StationHandoverLog, and updates progressPercent', async () => {
      mockPrisma.productionOrder.findUnique.mockResolvedValue({
        id: 'ord-adv-1',
        code: '60A01K',
        status: 'IN_PROGRESS',
        currentStage: 'SAW',
        customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK'],
        progressPercent: 0,
        actualMinutes: 0,
        currentStationStartedAt: null,
        startDate: null,
      });

      mockPrisma.cuttingListItem.findMany.mockResolvedValue([
        {
          id: 'item-a1',
          barcode: '60A01K-1',
          quantity: 2,
          currentStationCode: 'SAW',
          status: 'PENDING',
          completedStations: [],
          pieceStatuses: [
            { index: 1, pieceBarcode: '60A01K-001', currentStationCode: 'SAW', status: 'PENDING', completedStations: [] },
            { index: 2, pieceBarcode: '60A01K-002', currentStationCode: 'SAW', status: 'PENDING', completedStations: [] },
          ],
        },
      ]);

      const updated = await service.advanceOrderStage(
        'ord-adv-1',
        {
          stage: 'EDGE_BANDING',
          reason: 'اپراتور برش فراموش کرد اسکن بزند',
          notes: 'تایید سرپرست',
        },
        { userId: 'mgr-1', fullName: 'مدیر تولید' },
      );

      expect(updated.currentStage).toBe('EDGE');
      // Route has 5 stations, moved to EDGE (index 1 -> 1/5 = 20%)
      expect(updated.progressPercent).toBe(20);

      expect(mockPrisma.cuttingListItem.update).toHaveBeenCalledWith({
        where: { id: 'item-a1' },
        data: expect.objectContaining({
          currentStationCode: 'EDGE',
          status: 'ACCEPTED',
          completedStations: ['SAW'],
          isCut: true,
          isEdged: false,
        }),
      });

      const syncedPieces = mockPrisma.cuttingListItem.update.mock.calls[0][0].data.pieceStatuses;
      expect(syncedPieces).toHaveLength(2);
      expect(syncedPieces[0]).toMatchObject({
        currentStationCode: 'EDGE',
        status: 'ACCEPTED',
        completedStations: ['SAW'],
      });

      expect(mockPrisma.stationHandoverLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          productionOrderId: 'ord-adv-1',
          fromStationCode: 'SAW',
          toStationCode: 'EDGE',
          operatorName: 'مدیر تولید',
          operatorUserId: 'mgr-1',
          status: 'ACCEPTED',
          disposition: 'MANUAL_STAGE_OVERRIDE',
          defectNotes: expect.stringContaining('اپراتور برش فراموش کرد اسکن بزند'),
        }),
      });
    });
  });
});
