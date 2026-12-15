import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { EventsGateway } from '../realtime/events.gateway';
import { PrismaService } from '../prisma/prisma.service';
import { PostingService } from '../vouchers/posting.service';
import { buildStationHistory } from './station-history';
import { getStationAliases } from './station-registry';
import { WoodIndustryService } from './wood-industry.service';

describe('station-history (تاریخچه هر ایستگاه کاری)', () => {
  describe('getStationAliases', () => {
    it('returns canonical code and all known aliases for SAW and custom stations', () => {
      const sawAliases = getStationAliases('CUTTING');
      expect(sawAliases).toContain('SAW');
      expect(sawAliases).toContain('CUTTING');
      expect(sawAliases).toContain('برش');
      expect(sawAliases).toContain('برش ورق');

      const customAliases = getStationAliases('MCH-CNC-02');
      expect(customAliases).toEqual(['MCH-CNC-02']);
    });
  });

  describe('buildStationHistory', () => {
    const fixedNow = new Date('2026-12-13T12:00:00.000Z');

    it('tracks passed orders & individual physical pieces via StationHandoverLog including partial vs complete progress', () => {
      const result = buildStationHistory({
        stationCode: 'SAW',
        workstations: [
          { code: 'SAW', name: 'برش ورق' },
          { code: 'EDGE', name: 'نوار لبه' },
          { code: 'CNC', name: 'سی‌ان‌سی و ابزار' },
        ],
        orders: [
          {
            id: 'ord-1',
            code: '69C001',
            customerName: 'آقای رضایی',
            projectTitle: 'آشپزخانه هایگلاس سفید',
            status: 'IN_PROGRESS',
            currentStage: 'EDGE',
            progressPercent: 50,
            customRoute: ['SAW', 'EDGE', 'QC_PACK'],
            updatedAt: '2026-12-13T10:00:00.000Z',
            cuttingListItems: [
              {
                id: 'part-1',
                productionOrderId: 'ord-1',
                partName: 'دیواره چپ کابینت',
                materialType: 'MDF سفید ۱۶ میل',
                lengthMm: 720,
                widthMm: 560,
                thicknessMm: 16,
                quantity: 2,
                barcode: '69C001-R01',
                pieceBarcodes: ['69C001-001', '69C001-002'],
                edgeL1: '2mm سفید',
                currentStationCode: 'EDGE',
                completedStations: ['SAW'],
                pieceStatuses: [
                  {
                    index: 1,
                    pieceBarcode: '69C001-001',
                    currentStationCode: 'EDGE',
                    status: 'ACCEPTED',
                    completedStations: ['SAW'],
                    updatedAt: '2026-12-13T09:15:00.000Z',
                  },
                  {
                    index: 2,
                    pieceBarcode: '69C001-002',
                    currentStationCode: 'SAW',
                    status: 'PENDING',
                    completedStations: [],
                    updatedAt: '2026-12-13T08:00:00.000Z',
                  },
                ],
              },
            ],
          },
          {
            id: 'ord-2',
            code: '69C002',
            customerName: 'خانم کریمی',
            projectTitle: 'کمد دیواری اتاق خواب',
            status: 'IN_PROGRESS',
            currentStage: 'EDGE',
            progressPercent: 40,
            customRoute: ['SAW', 'EDGE', 'QC_PACK'],
            updatedAt: '2026-12-12T14:00:00.000Z',
            cuttingListItems: [
              {
                id: 'part-2',
                productionOrderId: 'ord-2',
                partName: 'طبقه کمد',
                materialType: 'MDF گردویی ۱۶ میل',
                lengthMm: 900,
                widthMm: 500,
                thicknessMm: 16,
                quantity: 1,
                barcode: '69C002-001',
                edgeL1: '2mm گردویی',
                currentStationCode: 'EDGE',
                completedStations: ['SAW'],
                pieceStatuses: [
                  {
                    index: 1,
                    pieceBarcode: '69C002-001',
                    currentStationCode: 'EDGE',
                    status: 'ACCEPTED',
                    completedStations: ['SAW'],
                    updatedAt: '2026-12-12T14:00:00.000Z',
                  },
                ],
              },
            ],
          },
          {
            // پیش‌فاکتور نباید در تاریخچه ایستگاه نمایش داده شود
            id: 'ord-draft',
            code: '69C999',
            customerName: 'مشتری پیش‌فاکتور',
            status: 'DRAFT',
            currentStage: 'SAW',
            customRoute: ['SAW', 'EDGE'],
            cuttingListItems: [],
          },
        ],
        handoverLogs: [
          {
            id: 'h-1',
            productionOrderId: 'ord-1',
            partId: 'part-1',
            pieceIndex: 1,
            fromStationCode: 'SAW',
            toStationCode: 'EDGE',
            operatorName: 'علی برشکار',
            status: 'ACCEPTED',
            disposition: 'ACCEPTED',
            createdAt: '2026-12-13T09:15:00.000Z',
            part: {
              id: 'part-1',
              partName: 'دیواره چپ کابینت',
              materialType: 'MDF سفید ۱۶ میل',
              lengthMm: 720,
              widthMm: 560,
              thicknessMm: 16,
              quantity: 2,
              barcode: '69C001-R01',
              pieceBarcodes: ['69C001-001', '69C001-002'],
            },
          },
          {
            id: 'h-2',
            productionOrderId: 'ord-2',
            partId: 'part-2',
            pieceIndex: 1,
            fromStationCode: 'SAW',
            toStationCode: 'EDGE',
            operatorName: 'رضا اره',
            status: 'ACCEPTED',
            disposition: 'ACCEPTED',
            createdAt: '2026-12-12T14:00:00.000Z',
            part: {
              id: 'part-2',
              partName: 'طبقه کمد',
              materialType: 'MDF گردویی ۱۶ میل',
              lengthMm: 900,
              widthMm: 500,
              thicknessMm: 16,
              quantity: 1,
              barcode: '69C002-001',
            },
          },
        ],
        scanLogs: [],
        now: fixedNow,
      });

      expect(result.stationCode).toBe('SAW');
      expect(result.stationLabel).toBe('برش ورق');
      expect(result.summary.totalOrders).toBe(2);
      expect(result.summary.completedOrders).toBe(1);
      expect(result.summary.partialOrders).toBe(1);
      expect(result.summary.totalPassedPieces).toBe(2);
      expect(result.summary.todayOrders).toBe(1);
      expect(result.summary.todayPieces).toBe(1);

      // سفارش اول جدیدتر است و عبور جزئی دارد (۱ از ۲ قطعه)
      expect(result.orders[0].orderCode).toBe('69C001');
      expect(result.orders[0].stationApplicablePieces).toBe(2);
      expect(result.orders[0].passedPiecesCount).toBe(1);
      expect(result.orders[0].remainingPiecesCount).toBe(1);
      expect(result.orders[0].isStationComplete).toBe(false);
      expect(result.orders[0].pieces).toHaveLength(1);
      expect(result.orders[0].pieces[0]).toMatchObject({
        partName: 'دیواره چپ کابینت',
        pieceIndex: 1,
        pieceBarcode: '69C001-001',
        eventKind: 'PASSED',
        operatorName: 'علی برشکار',
        nextStationCode: 'EDGE',
        nextStationLabel: 'نوار لبه',
        currentStationCode: 'EDGE',
      });

      // سفارش دوم کامل از برش گذشته (۱ از ۱ قطعه)
      expect(result.orders[1].orderCode).toBe('69C002');
      expect(result.orders[1].isStationComplete).toBe(true);
      expect(result.orders[1].passedPiecesCount).toBe(1);
      expect(result.orders[1].remainingPiecesCount).toBe(0);
    });

    it('captures final-station packing completion (QC_PACK) without requiring a StationHandoverLog', () => {
      const result = buildStationHistory({
        stationCode: 'QC_PACK',
        orders: [
          {
            id: 'ord-packed',
            code: '69C050',
            customerName: 'شرکت دکور',
            projectTitle: 'پروژه زعفرانیه',
            status: 'COMPLETED',
            currentStage: 'READY_FOR_DELIVERY',
            progressPercent: 100,
            customRoute: ['SAW', 'EDGE', 'QC_PACK'],
            actualEndDate: '2026-12-13T10:30:00.000Z',
            stageUpdates: [
              {
                id: 'su-1',
                productionOrderId: 'ord-packed',
                stationCode: 'READY_FOR_DELIVERY',
                title: 'تأیید نهایی کیفیت و بسته‌بندی',
                operatorName: 'حسین کنترل کیفیت',
                createdAt: '2026-12-13T10:30:00.000Z',
              },
            ],
            cuttingListItems: [
              {
                id: 'p-pack-1',
                productionOrderId: 'ord-packed',
                partName: 'درب کابینت بالا',
                materialType: 'هایگلاس سفید',
                lengthMm: 700,
                widthMm: 450,
                thicknessMm: 18,
                quantity: 1,
                barcode: '69C050-001',
                currentStationCode: 'READY_FOR_DELIVERY',
                completedStations: ['SAW', 'EDGE', 'QC_PACK'],
                pieceStatuses: [
                  {
                    index: 1,
                    pieceBarcode: '69C050-001',
                    currentStationCode: 'READY_FOR_DELIVERY',
                    status: 'ACCEPTED',
                    completedStations: ['SAW', 'EDGE', 'QC_PACK'],
                  },
                ],
              },
            ],
          },
        ],
        handoverLogs: [],
        scanLogs: [],
        now: fixedNow,
      });

      expect(result.orders).toHaveLength(1);
      expect(result.orders[0].isStationComplete).toBe(true);
      expect(result.orders[0].currentStageLabel).toBe('آماده تحویل');
      expect(result.orders[0].pieces[0]).toMatchObject({
        eventKind: 'PASSED',
        source: 'FINAL_PACK',
        operatorName: 'حسین کنترل کیفیت',
        nextStationCode: 'READY_FOR_DELIVERY',
        nextStationLabel: 'آماده تحویل',
      });
      expect(result.events).toHaveLength(1);
      expect(result.events[0].source).toBe('STAGE_UPDATE');
    });

    it('respects per-piece routing so non-CNC pieces do not appear in CNC history', () => {
      const result = buildStationHistory({
        stationCode: 'CNC',
        orders: [
          {
            id: 'ord-mix',
            code: '69C077',
            customerName: 'مهندس نوری',
            status: 'IN_PROGRESS',
            currentStage: 'ASSM',
            progressPercent: 75,
            customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK'],
            cuttingListItems: [
              {
                // بدون عملیات CNC — نباید در تاریخچه CNC بیاید
                id: 'plain-shelf',
                productionOrderId: 'ord-mix',
                partName: 'طبقه ساده',
                materialType: 'MDF سفید',
                lengthMm: 600,
                widthMm: 400,
                thicknessMm: 16,
                quantity: 3,
                barcode: '69C077-R01',
                edgeL1: '2mm',
                currentStationCode: 'ASSM',
                completedStations: ['SAW', 'EDGE'],
                pieceStatuses: [
                  { index: 1, currentStationCode: 'ASSM', status: 'ACCEPTED', completedStations: ['SAW', 'EDGE'] },
                  { index: 2, currentStationCode: 'ASSM', status: 'ACCEPTED', completedStations: ['SAW', 'EDGE'] },
                  { index: 3, currentStationCode: 'ASSM', status: 'ACCEPTED', completedStations: ['SAW', 'EDGE'] },
                ],
              },
              {
                // دارای عملیات CNC — باید در تاریخچه CNC بیاید
                id: 'cnc-door',
                productionOrderId: 'ord-mix',
                partName: 'درب ممبران ابزارخور',
                materialType: 'MDF خام ۱۶ میل',
                lengthMm: 716,
                widthMm: 446,
                thicknessMm: 16,
                quantity: 1,
                barcode: '69C077-R02',
                currentStationCode: 'ASSM',
                completedStations: ['SAW', 'CNC'],
                designSnapshot: {
                  cncOps: [{ id: 'op1', type: 'GROOVE', depthMm: 4 }],
                },
                pieceStatuses: [
                  {
                    index: 1,
                    pieceBarcode: '69C077-004',
                    currentStationCode: 'ASSM',
                    status: 'ACCEPTED',
                    completedStations: ['SAW', 'CNC'],
                    updatedAt: '2026-12-13T11:00:00.000Z',
                  },
                ],
              },
            ],
          },
        ],
        handoverLogs: [],
        scanLogs: [],
        now: fixedNow,
      });

      expect(result.orders).toHaveLength(1);
      expect(result.orders[0].stationApplicablePieces).toBe(1);
      expect(result.orders[0].passedPiecesCount).toBe(1);
      expect(result.orders[0].isStationComplete).toBe(true);
      expect(result.orders[0].pieces).toHaveLength(1);
      expect(result.orders[0].pieces[0].partName).toBe('درب ممبران ابزارخور');
    });

    it('tracks returned rework defects and supports status + Persian-digit search filtering', () => {
      const baseInput = {
        stationCode: 'SAW',
        orders: [
          {
            id: 'ord-def',
            code: '69C090',
            customerName: 'آقای شریفی',
            projectTitle: 'کابینت کلاسیک',
            status: 'IN_PROGRESS',
            currentStage: 'SAW',
            customRoute: ['SAW', 'EDGE', 'QC_PACK'],
            cuttingListItems: [
              {
                id: 'p-def',
                productionOrderId: 'ord-def',
                partName: 'ستون کناری',
                materialType: 'MDF ۱۶ میل',
                lengthMm: 2100,
                widthMm: 120,
                thicknessMm: 16,
                quantity: 1,
                barcode: '69C090-001',
                currentStationCode: 'SAW',
                status: 'DEFECT_REPORTED',
                pieceStatuses: [
                  {
                    index: 1,
                    pieceBarcode: '69C090-001',
                    currentStationCode: 'SAW',
                    status: 'DEFECT_REPORTED',
                    defectReason: 'SAW_CHIP',
                    defectNotes: 'لب‌پریدگی لبه بالا',
                    completedStations: ['SAW'],
                  },
                ],
              },
            ],
          },
        ],
        handoverLogs: [
          {
            id: 'h-pass',
            productionOrderId: 'ord-def',
            partId: 'p-def',
            pieceIndex: 1,
            fromStationCode: 'SAW',
            toStationCode: 'EDGE',
            operatorName: 'علی برشکار',
            status: 'ACCEPTED',
            createdAt: '2026-12-13T08:00:00.000Z',
            part: { id: 'p-def', partName: 'ستون کناری', lengthMm: 2100, widthMm: 120, thicknessMm: 16, quantity: 1, barcode: '69C090-001' },
          },
          {
            id: 'h-ret',
            productionOrderId: 'ord-def',
            partId: 'p-def',
            pieceIndex: 1,
            fromStationCode: 'EDGE',
            toStationCode: 'SAW',
            operatorName: 'مهدی نوارکار',
            status: 'DEFECT_REPORTED',
            defectReason: 'SAW_CHIP',
            defectNotes: 'لب‌پریدگی لبه بالا',
            disposition: 'REWORK_IN_PROGRESS',
            createdAt: '2026-12-13T09:30:00.000Z',
            part: { id: 'p-def', partName: 'ستون کناری', lengthMm: 2100, widthMm: 120, thicknessMm: 16, quantity: 1, barcode: '69C090-001' },
          },
        ],
        scanLogs: [
          {
            id: 's-dup',
            productionOrderId: 'ord-def',
            barcode: 'p-def#P1',
            operatorName: 'علی برشکار',
            stationCode: 'SAW',
            action: 'HANDOVER_ACCEPTED_FROM_SAW',
            scannedAt: '2026-12-13T08:00:01.000Z',
            isSuccess: true,
          },
          {
            id: 's-real',
            productionOrderId: 'ord-def',
            barcode: '69C090-001',
            operatorName: 'علی برشکار',
            stationCode: 'SAW',
            action: 'اسکن قطعهٔ فیزیکی 1 در ایستگاه SAW',
            scannedAt: '2026-12-13T07:55:00.000Z',
            isSuccess: true,
          },
        ],
        now: fixedNow,
      };

      // جستجو با ارقام فارسی «۶۹» و فیلتر ایرادها
      const defectOnly = buildStationHistory({
        ...baseInput,
        query: { q: '۶۹c090', status: 'DEFECT' },
      });

      expect(defectOnly.summary.defectEventsCount).toBe(1);
      // اسکن تکراری HANDOVER_ACCEPTED_FROM_ باید حذف و اسکن واقعی حفظ شود
      expect(defectOnly.summary.scanEventsCount).toBe(1);
      expect(defectOnly.orders).toHaveLength(1);
      expect(defectOnly.orders[0].pieces[0].eventKind).toBe('RETURNED_FOR_REWORK');
      expect(defectOnly.orders[0].pieces[0].defectReason).toBe('SAW_CHIP');
      expect(defectOnly.events).toHaveLength(1);
      expect(defectOnly.events[0].eventKind).toBe('RETURNED_FOR_REWORK');

      // فیلتر اسکن‌ها باید قطعه را از لیست برش پیدا کند
      const scanOnly = buildStationHistory({
        ...baseInput,
        query: { status: 'SCAN' },
      });
      expect(scanOnly.events).toHaveLength(1);
      expect(scanOnly.events[0].partName).toBe('ستون کناری');
      expect(scanOnly.events[0].dimensions).toBe('2100 × 120 × 16 mm');
    });

    it('filters by date range (from / to) and supports legacy isCut flag', () => {
      const result = buildStationHistory({
        stationCode: 'SAW',
        orders: [
          {
            id: 'ord-old',
            code: 'MO-1404-0001',
            customerName: 'سفارش قدیمی',
            status: 'IN_PROGRESS',
            currentStage: 'EDGE',
            customRoute: ['SAW', 'EDGE'],
            updatedAt: '2026-11-01T10:00:00.000Z',
            cuttingListItems: [
              {
                id: 'old-part',
                productionOrderId: 'ord-old',
                partName: 'بدنه قدیمی',
                materialType: 'MDF سفید',
                lengthMm: 720,
                widthMm: 560,
                thicknessMm: 16,
                quantity: 1,
                barcode: 'CUT-00001',
                isCut: true,
                status: 'CUT',
                updatedAt: '2026-11-01T10:00:00.000Z',
              },
            ],
          },
        ],
        handoverLogs: [],
        scanLogs: [],
        query: { from: '2026-12-01', to: '2026-12-31' },
        now: fixedNow,
      });

      expect(result.orders).toHaveLength(0);
      expect(result.summary.totalOrders).toBe(0);

      const allTime = buildStationHistory({
        stationCode: 'SAW',
        orders: [
          {
            id: 'ord-old',
            code: 'MO-1404-0001',
            customerName: 'سفارش قدیمی',
            status: 'IN_PROGRESS',
            currentStage: 'EDGE',
            customRoute: ['SAW', 'EDGE'],
            updatedAt: '2026-11-01T10:00:00.000Z',
            cuttingListItems: [
              {
                id: 'old-part',
                productionOrderId: 'ord-old',
                partName: 'بدنه قدیمی',
                materialType: 'MDF سفید',
                lengthMm: 720,
                widthMm: 560,
                thicknessMm: 16,
                quantity: 1,
                barcode: 'CUT-00001',
                isCut: true,
                status: 'CUT',
                updatedAt: '2026-11-01T10:00:00.000Z',
              },
            ],
          },
        ],
        handoverLogs: [],
        scanLogs: [],
        now: fixedNow,
      });

      expect(allTime.orders).toHaveLength(1);
      expect(allTime.orders[0].pieces[0].partName).toBe('بدنه قدیمی');
      expect(allTime.orders[0].pieces[0].eventKind).toBe('PASSED');
    });
  });

  describe('WoodIndustryService.getStationHistory', () => {
    it('throws BadRequestException when stationCode is empty', async () => {
      const mockPrisma = {
        workstation: { findMany: jest.fn(), findFirst: jest.fn() },
        stationHandoverLog: { findMany: jest.fn() },
        productionScanLog: { findMany: jest.fn() },
        productionOrder: { findMany: jest.fn(), findFirst: jest.fn() },
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          WoodIndustryService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: PostingService, useValue: {} },
          { provide: EventsGateway, useValue: { broadcast: jest.fn() } },
          { provide: InventoryOperationService, useValue: {} },
        ],
      }).compile();

      const service = module.get(WoodIndustryService);

      await expect(service.getStationHistory('   ')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('queries Prisma with station aliases and returns unified station history', async () => {
      const mockPrisma = {
        workstation: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'ws-saw',
              code: 'SAW',
              name: 'برش ورق',
              isActive: true,
            },
          ]),
        },
        stationHandoverLog: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'hl-1',
              productionOrderId: 'o-1',
              partId: 'p-1',
              pieceIndex: 1,
              fromStationCode: 'SAW',
              toStationCode: 'EDGE',
              operatorName: 'محمد',
              status: 'ACCEPTED',
              disposition: 'ACCEPTED',
              createdAt: new Date('2026-12-13T09:00:00.000Z'),
              productionOrder: {
                id: 'o-1',
                code: '69C101',
                customerName: 'آقای حسینی',
                status: 'IN_PROGRESS',
                currentStage: 'EDGE',
              },
              part: {
                id: 'p-1',
                partName: 'بدنه راست',
                materialType: 'MDF سفید',
                lengthMm: 720,
                widthMm: 560,
                thicknessMm: 16,
                quantity: 1,
                barcode: '69C101-001',
              },
            },
          ]),
        },
        productionScanLog: {
          findMany: jest.fn().mockResolvedValue([]),
        },
        productionOrder: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'o-1',
              code: '69C101',
              customerName: 'آقای حسینی',
              projectTitle: 'کابینت آشپزخانه',
              status: 'IN_PROGRESS',
              currentStage: 'EDGE',
              progressPercent: 40,
              customRoute: ['SAW', 'EDGE', 'QC_PACK'],
              updatedAt: new Date('2026-12-13T09:00:00.000Z'),
              cuttingListItems: [
                {
                  id: 'p-1',
                  productionOrderId: 'o-1',
                  partName: 'بدنه راست',
                  materialType: 'MDF سفید',
                  lengthMm: 720,
                  widthMm: 560,
                  thicknessMm: 16,
                  quantity: 1,
                  barcode: '69C101-001',
                  edgeL1: '2mm',
                  currentStationCode: 'EDGE',
                  completedStations: ['SAW'],
                  pieceStatuses: [
                    {
                      index: 1,
                      pieceBarcode: '69C101-001',
                      currentStationCode: 'EDGE',
                      status: 'ACCEPTED',
                      completedStations: ['SAW'],
                    },
                  ],
                },
              ],
              stageUpdates: [],
            },
          ]),
        },
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          WoodIndustryService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: PostingService, useValue: {} },
          { provide: EventsGateway, useValue: { broadcast: jest.fn() } },
          { provide: InventoryOperationService, useValue: {} },
        ],
      }).compile();

      const service = module.get(WoodIndustryService);
      const res = await service.getStationHistory('CUTTING');

      expect(res.stationCode).toBe('SAW');
      expect(res.stationLabel).toBe('برش ورق');
      expect(res.orders).toHaveLength(1);
      expect(res.orders[0].orderCode).toBe('69C101');
      expect(res.orders[0].pieces[0].partName).toBe('بدنه راست');
      expect(res.orders[0].pieces[0].operatorName).toBe('محمد');

      // اطمینان از ارسال aliasها به Prisma
      const handoverCallArgs = mockPrisma.stationHandoverLog.findMany.mock.calls[0][0];
      expect(handoverCallArgs.where.OR[0].fromStationCode.in).toContain('SAW');
      expect(handoverCallArgs.where.OR[0].fromStationCode.in).toContain('CUTTING');
    });
  });
});
