import { BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  CNC_REASON,
  ROUTE_PROFILES,
  WORKSHOP_STATION_ORDER,
  analyzePieceCncRequirement,
  getNextPieceStation,
  getPieceInitialStation,
  getPreviousPieceStation,
  hasAnyEdgeBanding,
  hasPiecePassedStation,
  normalizePieceStationCode,
  orderWorkshopStations,
  resolvePieceRoute,
} from './piece-routing';
import { WoodIndustryService } from './wood-industry.service';
import {
  CheckOrderMaterialsStockDto,
  CreateWoodOrderDto,
  SaveLockedNestingPlanDto,
  StationHandoverDto,
  SubmitOrderMeasurementDto,
  UpdateWorkstationDto,
  UpdateWorkstationTeamDto,
} from './dto/wood-industry.dto';
import { ApplyStationTeamCollaborationDto } from './dto/workshop-collaboration.dto';

describe('piece-routing (deterministic per-piece routing engine)', () => {
  const mixedOrderRoute = ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK'];

  describe('normalizePieceStationCode', () => {
    it('normalizes legacy English and Persian station codes to canonical workshop codes', () => {
      expect(normalizePieceStationCode('CUTTING')).toBe('SAW');
      expect(normalizePieceStationCode('EDGE_BANDING')).toBe('EDGE');
      expect(normalizePieceStationCode('ASSEMBLY')).toBe('ASSM');
      expect(normalizePieceStationCode('QC_PACKING')).toBe('QC_PACK');
      expect(normalizePieceStationCode('INSTALLED')).toBe('INST');
      expect(normalizePieceStationCode('FINISHING')).toBe('PAINT');
      expect(normalizePieceStationCode('برش')).toBe('SAW');
      expect(normalizePieceStationCode('نوار لبه')).toBe('EDGE');
      expect(normalizePieceStationCode('مونتاژ')).toBe('ASSM');
    });

    it('normalizes VENEER_PRESS, GLUE, and GLASS specialty station aliases in English and Persian', () => {
      for (const alias of [
        'VENEER_PRESS',
        'VENEER',
        'PRESS',
        'PRESS_VENEER',
        'ROOKESH',
        'پرس روکش',
        'پرس',
        'روکش',
        'روکش طبیعی',
      ]) {
        expect(normalizePieceStationCode(alias)).toBe('VENEER_PRESS');
      }

      for (const alias of [
        'GLUE',
        'VACUUM_GLUE',
        'ADHESIVE',
        'چسب وکیوم',
        'چسب',
        'زیرسازی وکیوم',
      ]) {
        expect(normalizePieceStationCode(alias)).toBe('GLUE');
      }

      for (const alias of ['GLASS', 'شیشه', 'شیشه و آلومینیوم']) {
        expect(normalizePieceStationCode(alias)).toBe('GLASS');
      }

      for (const alias of ['TRIM', 'TRIMMING', 'FINAL_TRIM', 'تریم', 'برش نهایی']) {
        expect(normalizePieceStationCode(alias)).toBe('TRIM');
      }

      expect(WORKSHOP_STATION_ORDER).toEqual([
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
    });
  });

  describe('hasAnyEdgeBanding', () => {
    it('returns false when all edge fields are empty, null, undefined, "none", "ندارد", "بدون نوار", or "0"', () => {
      expect(
        hasAnyEdgeBanding({
          partName: 'فیبر ۳ میل پشت کابینت',
          edgeL1: null,
          edgeL2: undefined,
          edgeW1: '',
          edgeW2: 'ندارد',
          edgeTop: 'none',
          edgeBottom: '0',
          edgeLeft: '0mm',
          edgeRight: 'بدون نوار',
          edges: [{ thicknessMm: 0 }, { type: 'none' }],
          pvc: false,
        }),
      ).toBe(false);
    });

    it('returns true when any standard edge field, edges array, or pvc field specifies active banding', () => {
      expect(hasAnyEdgeBanding({ edgeL1: 'PVC 2mm' })).toBe(true);
      expect(hasAnyEdgeBanding({ edgeTop: '2mm' })).toBe(true);
      expect(hasAnyEdgeBanding({ edges: [{ side: 'top', thicknessMm: 1 }] })).toBe(true);
      expect(hasAnyEdgeBanding({ pvc: { top: '2mm', bottom: '0' } })).toBe(true);
    });
  });

  describe('analyzePieceCncRequirement', () => {
    it('does NOT trigger CNC merely because partName contains "درب" or "CNC"', () => {
      const flatDoor = {
        partName: 'درب ساده CNC نما',
        edgeL1: 'PVC 2mm',
        edgeL2: 'PVC 2mm',
        edgeW1: 'PVC 2mm',
        edgeW2: 'PVC 2mm',
        doorPattern: 'flat',
      };
      const res = analyzePieceCncRequirement(flatDoor);
      expect(res.requiresCnc).toBe(false);
      expect(res.reasons).toEqual([]);
    });

    it('detects CNC from structured operations (cncOps, holes, grooves, pockets, cutouts, backGroove, glassRebate, miter45)', () => {
      expect(analyzePieceCncRequirement({ cncOps: [{ type: 'groove' }] }).requiresCnc).toBe(true);
      expect(
        analyzePieceCncRequirement({ designSnapshot: { cncOps: [{ type: 'profile' }] } }).requiresCnc,
      ).toBe(true);
      expect(analyzePieceCncRequirement({ holes: [{ d: 35, x: 100, y: 22 }] })).toEqual({
        requiresCnc: true,
        reasons: ['سوراخ‌کاری CNC لولا و پین'],
      });
      expect(analyzePieceCncRequirement({ hasBackGroove: true }).requiresCnc).toBe(true);
      expect(analyzePieceCncRequirement({ hasGlassRebate: true }).requiresCnc).toBe(true);
      expect(analyzePieceCncRequirement({ hasMiter45: true }).requiresCnc).toBe(true);
      expect(analyzePieceCncRequirement({ grooves: [{ depth: 6 }] }).requiresCnc).toBe(true);
      expect(analyzePieceCncRequirement({ pockets: [{ depth: 10 }] }).requiresCnc).toBe(true);
      expect(analyzePieceCncRequirement({ cutouts: [{ w: 200, h: 100 }] }).requiresCnc).toBe(true);
    });

    it('detects CNC from non-rectangular / curved / multi-primitive geometry, but not from a single plain rectangle', () => {
      const plainRect = {
        partName: 'طبقه ساده',
        designSnapshot: {
          geometry: {
            widthMm: 500,
            heightMm: 400,
            primitives: [{ type: 'rect', x: 0, y: 0, w: 500, h: 400 }],
          },
        },
      };
      expect(analyzePieceCncRequirement(plainRect).requiresCnc).toBe(false);

      const multiPrimitive = {
        partName: 'صفحه با برش داخلی',
        designSnapshot: {
          geometry: {
            widthMm: 500,
            heightMm: 400,
            primitives: [
              { type: 'rect', x: 0, y: 0, w: 500, h: 400 },
              { type: 'cutout', x: 50, y: 50, w: 100, h: 100 },
            ],
          },
        },
      };
      expect(analyzePieceCncRequirement(multiPrimitive).requiresCnc).toBe(true);

      const curvedPart = {
        partName: 'تاج قوسی',
        isCurved: true,
      };
      expect(analyzePieceCncRequirement(curvedPart).requiresCnc).toBe(true);
    });

    it('detects CNC from non-flat door/panel machining patterns and ignores flat/slab/plain/ساده', () => {
      for (const flat of ['flat', 'slab', 'plain', 'none', 'ساده']) {
        expect(analyzePieceCncRequirement({ partName: 'درب', doorPattern: flat }).requiresCnc).toBe(
          false,
        );
      }

      const neoclassic = analyzePieceCncRequirement({
        partName: 'درب نئوکلاسیک',
        doorPattern: 'neoclassic_frame',
      });
      expect(neoclassic.requiresCnc).toBe(true);
      expect(neoclassic.reasons.some((r) => r.includes('neoclassic_frame'))).toBe(true);
      expect(neoclassic.reasons[0]).toContain(CNC_REASON.DOOR_PATTERN);
    });

    it('skips CNC for carcass side with cncBoring: false and only manual shelf-pin/hinge holes (prevents flooding CNC with 40 pieces)', () => {
      const carcassPieces = Array.from({ length: 40 }, (_, idx) => ({
        partName: `دیواره بدنه ${idx + 1}`,
        materialType: 'ام‌دی‌اف سفید ۱۶ میل',
        edgeL1: 'PVC 2mm',
        cncBoring: false,
        holes: [
          { type: 'shelf_pin', d: 5, x: 37, y: 120 },
          { type: 'hinge_cup', d: 35, x: 22, y: 100, manual: true },
        ],
        cncOps: [
          { type: 'DRILL', label: 'سوراخ پین طبقه', depthMm: 10 },
          { type: 'hinge', label: 'لولا', isManualDrill: true },
        ],
      }));

      for (const piece of carcassPieces) {
        const analysis = analyzePieceCncRequirement(piece);
        expect(analysis.requiresCnc).toBe(false);
        expect(analysis.reasons).toEqual([]);

        const resolved = resolvePieceRoute(mixedOrderRoute, piece);
        expect(resolved.route).toEqual(['SAW', 'EDGE', 'ASSM', 'QC_PACK']);
        expect(resolved.route).not.toContain('CNC');
      }

      // Even when cncBoring is omitted, explicit manual/isManualDrill flags skip CNC
      const manualFlaggedOnly = {
        partName: 'دیواره ساده با سوراخ دستی',
        edgeL1: 'PVC 1mm',
        holes: [{ d: 5, x: 37, y: 150, isManualDrill: true }],
        cncOps: [{ type: 'DRILL', label: 'سوراخ‌کاری دستی', manual: true }],
      };
      expect(analyzePieceCncRequirement(manualFlaggedOnly)).toEqual({
        requiresCnc: false,
        reasons: [],
      });
      expect(resolvePieceRoute(mixedOrderRoute, manualFlaggedOnly).route).toEqual([
        'SAW',
        'EDGE',
        'ASSM',
        'QC_PACK',
      ]);
    });

    it('routes the same carcass side to CNC with crisp Persian reasons when it has a back groove or cncBoring: true', () => {
      const carcassWithBackGroove = {
        partName: 'دیواره بدنه',
        materialType: 'ام‌دی‌اف سفید ۱۶ میل',
        edgeL1: 'PVC 2mm',
        cncBoring: false,
        holes: [{ type: 'shelf_pin', d: 5, x: 37, y: 120 }],
        hasBackGroove: true,
      };
      const groovedRes = resolvePieceRoute(mixedOrderRoute, carcassWithBackGroove);
      expect(groovedRes.route).toEqual(['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK']);
      expect(groovedRes.cnc).toEqual({
        requiresCnc: true,
        reasons: ['شیار فیبر پشت / لاینر LED'],
      });

      const carcassWithCncBoring = {
        partName: 'دیواره بدنه',
        materialType: 'ام‌دی‌اف سفید ۱۶ میل',
        edgeL1: 'PVC 2mm',
        cncBoring: true,
        holes: [{ type: 'shelf_pin', d: 5, x: 37, y: 120 }],
      };
      const boringRes = resolvePieceRoute(mixedOrderRoute, carcassWithCncBoring);
      expect(boringRes.route).toEqual(['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK']);
      expect(boringRes.cnc).toEqual({
        requiresCnc: true,
        reasons: ['سوراخ‌کاری CNC لولا و پین'],
      });

      // Verify crisp Persian reasons across all genuine CNC machining categories
      expect(analyzePieceCncRequirement({ isCurved: true }).reasons).toEqual([
        'برش قوس / کانتور غیرمستطیلی',
      ]);
      expect(analyzePieceCncRequirement({ cutouts: [{ w: 300, h: 200 }] }).reasons).toEqual([
        'برش داخلی / پاکت',
      ]);
      expect(analyzePieceCncRequirement({ hasMiter45: true }).reasons).toEqual([
        'فارسی‌بر ۴۵ درجه',
      ]);
      expect(analyzePieceCncRequirement({ doorPattern: 'shaker_2' }).reasons).toEqual([
        'طرح ابزارزنی درب (shaker_2)',
      ]);
    });
  });

  describe('resolvePieceRoute', () => {
    it('routes 3mm back fiber (فیبر ۳ میل, no edges, no CNC) to SAW -> ASSM -> QC_PACK (skips EDGE and CNC)', () => {
      const backFiber = {
        partName: 'فیبر ۳ میل پشت یونیت',
        materialType: 'فیبر ۳ میل سفید',
        thicknessMm: 3,
        edgeL1: null,
        edgeL2: null,
        edgeW1: null,
        edgeW2: null,
      };

      const res = resolvePieceRoute(mixedOrderRoute, backFiber);
      expect(res.route).toEqual(['SAW', 'ASSM', 'QC_PACK']);
      expect(res.hasEdgeBanding).toBe(false);
      expect(res.cnc.requiresCnc).toBe(false);
      expect(res.skippedStations).toEqual([
        { code: 'EDGE', reason: 'بدون نوار PVC' },
        { code: 'CNC', reason: 'بدون عملیات CNC' },
      ]);
    });

    it('routes melamine carcass side (دیواره طرفین, PVC 2mm, no CNC ops) to SAW -> EDGE -> ASSM -> QC_PACK (skips CNC)', () => {
      const carcassSide = {
        partName: 'دیواره طرفین',
        materialType: 'ام‌دی‌اف سفید ۱۶ میل',
        edgeL1: 'PVC 2mm',
        edgeW1: 'PVC 1mm',
      };

      const res = resolvePieceRoute(mixedOrderRoute, carcassSide);
      expect(res.route).toEqual(['SAW', 'EDGE', 'ASSM', 'QC_PACK']);
      expect(res.hasEdgeBanding).toBe(true);
      expect(res.cnc.requiresCnc).toBe(false);
      expect(res.skippedStations).toEqual([{ code: 'CNC', reason: 'بدون عملیات CNC' }]);
    });

    it('routes grooved carcass side (hasBackGroove or cncOps + PVC) to SAW -> EDGE -> CNC -> ASSM -> QC_PACK', () => {
      const groovedByFlag = {
        partName: 'دیواره چپ شیاردار',
        edgeL1: 'PVC 2mm',
        hasBackGroove: true,
      };
      const res1 = resolvePieceRoute(['SAW', 'EDGE', 'ASSM', 'QC_PACK'], groovedByFlag);
      expect(res1.route).toEqual(['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK']);
      expect(res1.cnc.requiresCnc).toBe(true);
      expect(res1.cnc.reasons).toContain('شیار فیبر پشت / لاینر LED');

      const groovedByOps = {
        partName: 'دیواره راست شیاردار',
        edgeTop: 'PVC 2mm',
        cncOps: [{ type: 'groove', depthMm: 6 }],
      };
      const res2 = resolvePieceRoute(mixedOrderRoute, groovedByOps);
      expect(res2.route).toEqual(['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK']);
      expect(res2.cnc.requiresCnc).toBe(true);
    });

    it('skips CNC for a flat slab door (درب ساده, PVC 2mm, doorPattern: flat) proving "درب" alone never triggers CNC', () => {
      const flatDoor = {
        partName: 'درب ساده کابینت',
        edgeL1: 'PVC 2mm',
        edgeL2: 'PVC 2mm',
        edgeW1: 'PVC 2mm',
        edgeW2: 'PVC 2mm',
        doorPattern: 'flat',
      };

      const res = resolvePieceRoute(mixedOrderRoute, flatDoor);
      expect(res.route).toEqual(['SAW', 'EDGE', 'ASSM', 'QC_PACK']);
      expect(res.cnc.requiresCnc).toBe(false);
      expect(res.skippedStations).toEqual([{ code: 'CNC', reason: 'بدون عملیات CNC' }]);
    });

    it('includes CNC with Persian reasons for a carved door (doorPattern: neoclassic_frame or hinge holes)', () => {
      const carvedDoor = {
        partName: 'درب قاب‌دار نئوکلاسیک',
        edgeL1: 'PVC 2mm',
        doorPattern: 'neoclassic_frame',
      };
      const resCarved = resolvePieceRoute(['SAW', 'EDGE', 'ASSM', 'QC_PACK'], carvedDoor);
      expect(resCarved.route).toEqual(['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK']);
      expect(resCarved.cnc.requiresCnc).toBe(true);
      expect(resCarved.cnc.reasons[0]).toMatch(/طرح ابزارزنی درب/);

      const drilledDoor = {
        partName: 'درب لولاخور',
        edgeL1: 'PVC 2mm',
        holes: [{ d: 35, x: 100, y: 22 }],
      };
      const resDrilled = resolvePieceRoute(mixedOrderRoute, drilledDoor);
      expect(resDrilled.route).toEqual(['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK']);
      expect(resDrilled.cnc.requiresCnc).toBe(true);
      expect(resDrilled.cnc.reasons).toContain('سوراخ‌کاری CNC لولا و پین');
    });

    it('strips bogus EDGE/CNC even when supplied via customWorkflowSteps or designSnapshot.route.steps', () => {
      const backFiberWithBogusRoute = {
        partName: 'فیبر ۳ میل',
        customWorkflowSteps: ['CUTTING', 'EDGE_BANDING', 'CNC', 'ASSEMBLY', 'QC_PACKING'],
      };
      const res = resolvePieceRoute(mixedOrderRoute, backFiberWithBogusRoute);
      expect(res.route).toEqual(['SAW', 'ASSM', 'QC_PACK']);

      const snapshotPart = {
        partName: 'درب ساده',
        edgeL1: 'PVC 2mm',
        designSnapshot: {
          route: {
            steps: [
              { stationCode: 'CUTTING', required: true },
              { stationCode: 'EDGE_BANDING', required: true },
              { stationCode: 'CNC', required: true },
              { stationCode: 'PAINT', required: false },
              { stationCode: 'ASSEMBLY', required: true },
            ],
          },
        },
      };
      const resSnap = resolvePieceRoute(mixedOrderRoute, snapshotPart);
      expect(resSnap.route).toEqual(['SAW', 'EDGE', 'ASSM']);
    });

    it('orders membrane door route properly: SAW -> CNC -> SANDING -> GLUE -> VACUUM -> ASSM -> QC_PACK', () => {
      const membraneDoor = {
        partName: 'درب ممبران ابزارخورده',
        materialType: 'MDF خام ۱۸ میل',
        doorPattern: 'classic_arch',
        // Deliberately unsorted + mixed Persian/English aliases
        customWorkflowSteps: ['VACUUM', 'چسب وکیوم', 'QC_PACK', 'CNC', 'SAW', 'ASSM', 'سنباده'],
      };

      const res = resolvePieceRoute(null, membraneDoor);
      expect(res.route).toEqual(['SAW', 'CNC', 'SANDING', 'GLUE', 'VACUUM', 'ASSM', 'QC_PACK']);
      expect(getNextPieceStation(res.route, membraneDoor, 'SANDING')).toBe('GLUE');
      expect(getNextPieceStation(res.route, membraneDoor, 'GLUE')).toBe('VACUUM');
      expect(getPreviousPieceStation(res.route, membraneDoor, 'VACUUM')).toBe('GLUE');
    });

    it('orders natural veneer panel route properly without PAINT: SAW -> VENEER_PRESS -> EDGE -> CNC -> SANDING -> ASSM -> QC_PACK', () => {
      const naturalVeneerPanel = {
        partName: 'پنل روکش بلوط طبیعی',
        materialType: 'MDF با روکش طبیعی بلوط',
        edgeL1: 'نوار روکش چوب ۱ میل',
        hasBackGroove: true,
        // Deliberately unsorted + aliases + redundant PAINT that must be stripped because piece goes to veneer
        customWorkflowSteps: ['PAINT', 'EDGE', 'QC_PACK', 'پرس روکش', 'SANDING', 'SAW', 'ASSM', 'CNC'],
      };

      const res = resolvePieceRoute(null, naturalVeneerPanel);
      expect(res.route).toEqual([
        'SAW',
        'VENEER_PRESS',
        'EDGE',
        'CNC',
        'SANDING',
        'ASSM',
        'QC_PACK',
      ]);
      expect(res.route).not.toContain('PAINT');
      expect(res.skippedStations).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: 'PAINT' })]),
      );
      expect(getNextPieceStation(res.route, naturalVeneerPanel, 'SAW')).toBe('VENEER_PRESS');
      expect(getNextPieceStation(res.route, naturalVeneerPanel, 'VENEER_PRESS')).toBe('EDGE');
      expect(getPreviousPieceStation(res.route, naturalVeneerPanel, 'EDGE')).toBe('VENEER_PRESS');
    });

    it('never routes a veneered or vacuum-coated piece to PAINT even if order route contains PAINT', () => {
      const orderWithBoth = ['SAW', 'CNC', 'MITER', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'];
      const veneerPiece = {
        partName: 'ستون — strip-front',
        hasMiter45: true,
        preserveExplicitOrder: true,
      };
      const resVeneer = resolvePieceRoute(orderWithBoth, veneerPiece);
      expect(resVeneer.route).toEqual(['SAW', 'CNC', 'MITER', 'VENEER_PRESS', 'TRIM', 'QC_PACK']);
      expect(resVeneer.route).not.toContain('PAINT');
      expect(getNextPieceStation(orderWithBoth, veneerPiece, 'TRIM')).toBe('QC_PACK');

      const canonicalVeneerPiece = {
        partName: 'پنل روکش‌دار',
        hasMiter45: true,
      };
      expect(resolvePieceRoute(orderWithBoth, canonicalVeneerPiece).route).toEqual([
        'SAW',
        'VENEER_PRESS',
        'CNC',
        'MITER',
        'TRIM',
        'QC_PACK',
      ]);

      const vacuumPiece = {
        partName: 'درب ممبران',
        requiresCnc: true,
        customWorkflowSteps: ['SAW', 'CNC', 'SANDING', 'GLUE', 'VACUUM', 'PAINT', 'QC_PACK'],
      };
      const resVacuum = resolvePieceRoute(null, vacuumPiece);
      expect(resVacuum.route).toEqual(['SAW', 'CNC', 'SANDING', 'GLUE', 'VACUUM', 'QC_PACK']);
      expect(resVacuum.route).not.toContain('PAINT');
      expect(getNextPieceStation(null, vacuumPiece, 'VACUUM')).toBe('QC_PACK');

      // Paint-only piece inside a mixed order keeps PAINT
      const paintOnlyPiece = {
        partName: 'درب رنگ پلی‌اورتان',
        requiresCnc: true,
        customWorkflowSteps: ['SAW', 'CNC', 'SANDING', 'PAINT', 'QC_PACK'],
      };
      expect(resolvePieceRoute(orderWithBoth, paintOnlyPiece).route).toEqual([
        'SAW',
        'CNC',
        'SANDING',
        'PAINT',
        'QC_PACK',
      ]);
    });
  });

  describe('getNextPieceStation & getPreviousPieceStation', () => {
    it('from EDGE on a mixed order (with CNC), routes carcass to ASSM and CNC door to CNC', () => {
      const carcassSide = {
        partName: 'دیواره طرفین',
        edgeL1: 'PVC 2mm',
      };
      const cncDoor = {
        partName: 'درب نئوکلاسیک',
        edgeL1: 'PVC 2mm',
        doorPattern: 'neoclassic_frame',
      };

      expect(getNextPieceStation(mixedOrderRoute, carcassSide, 'EDGE')).toBe('ASSM');
      expect(getNextPieceStation(mixedOrderRoute, cncDoor, 'EDGE')).toBe('CNC');
    });

    it('from SAW sends 3mm back fiber straight to ASSM while sending edged carcass to EDGE', () => {
      const backFiber = { partName: 'فیبر ۳ میل' };
      const carcass = { partName: 'کف یونیت', edgeL1: 'PVC 2mm' };

      expect(getNextPieceStation(mixedOrderRoute, backFiber, 'SAW')).toBe('ASSM');
      expect(getNextPieceStation(mixedOrderRoute, carcass, 'SAW')).toBe('EDGE');
    });

    it('falls back to workshop canonical order when a legacy piece sits at a station not in its own clean route', () => {
      const plainPart = { partName: 'دیواره ساده', edgeL1: 'PVC 2mm' };
      // Clean route is SAW -> EDGE -> ASSM -> QC_PACK; if legacy piece is at CNC, next is ASSM and prev is EDGE
      expect(getNextPieceStation(mixedOrderRoute, plainPart, 'CNC')).toBe('ASSM');
      expect(getPreviousPieceStation(mixedOrderRoute, plainPart, 'CNC')).toBe('EDGE');
    });

    it('prioritizes pieceStatuses customWorkflowSteps over designSnapshot ASSM and preserves QC_PACK -> LOAD', () => {
      const orderRoute = ['SAW', 'EDGE', 'CNC', 'SANDING', 'PAINT', 'QC_PACK', 'LOAD'];
      const doorPart = {
        partName: 'درب DN 2031',
        pieceStatuses: [
          {
            index: 1,
            customWorkflowSteps: ['SAW', 'CNC', 'SANDING', 'PAINT', 'QC_PACK', 'LOAD'],
          },
        ],
        designSnapshot: {
          cncOps: [{ type: 'POCKET', label: 'پاکت‌تراشی' }],
          route: {
            steps: [
              { stationCode: 'SAW', required: true },
              { stationCode: 'CNC', required: true },
              { stationCode: 'SAND', required: true },
              { stationCode: 'PAINT', required: true },
              { stationCode: 'ASSM', required: true },
              { stationCode: 'PACK', required: true },
            ],
          },
        },
      };

      expect(resolvePieceRoute(orderRoute, doorPart).route).toEqual([
        'SAW',
        'CNC',
        'SANDING',
        'PAINT',
        'QC_PACK',
        'LOAD',
      ]);
      expect(getNextPieceStation(orderRoute, doorPart, 'PAINT')).toBe('QC_PACK');
      expect(getNextPieceStation(orderRoute, doorPart, 'QC_PACK')).toBe('LOAD');

      // Also without pieceStatuses when orderCustomRoute omits ASSM
      const doorWithoutPieceStatuses = { ...doorPart, pieceStatuses: [] };
      expect(resolvePieceRoute(orderRoute, doorWithoutPieceStatuses).route).toEqual([
        'SAW',
        'CNC',
        'SANDING',
        'PAINT',
        'QC_PACK',
        'LOAD',
      ]);
      expect(getNextPieceStation(orderRoute, doorWithoutPieceStatuses, 'PAINT')).toBe('QC_PACK');

      expect(orderWorkshopStations(['SAW', 'PAINT', 'QC_PACK', 'LOAD', 'ASSM'])).toEqual([
        'SAW',
        'PAINT',
        'ASSM',
        'QC_PACK',
        'LOAD',
      ]);
    });

    it('supports all 4 canonical route profiles and preserves explicit non-canonical routes verbatim', () => {
      expect(ROUTE_PROFILES.POLYURETHANE_PAINT.stations).toEqual([
        'SAW', 'EDGE', 'CNC', 'SANDING', 'PAINT', 'ASSM', 'QC_PACK',
      ]);
      expect(ROUTE_PROFILES.NATURAL_VENEER_FLAT.stations).toEqual([
        'SAW', 'VENEER_PRESS', 'EDGE', 'CNC', 'SANDING', 'TRIM', 'ASSM', 'QC_PACK',
      ]);
      expect(ROUTE_PROFILES.NATURAL_VENEER_CURVED).toEqual({
        profile: 'NATURAL_VENEER_CURVED',
        preserveExplicitOrder: true,
        stations: ['CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK'],
      });
      expect(ROUTE_PROFILES.PVC_MEMBRANE.stations).toEqual([
        'SAW', 'CNC', 'SANDING', 'GLUE', 'VACUUM', 'TRIM', 'ASSM', 'QC_PACK',
      ]);

      const explicitPart = {
        partName: 'آرک روکش‌کاری‌شده',
        customWorkflowSteps: ['ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK'],
        preserveExplicitOrder: true,
      };
      expect(resolvePieceRoute(null, explicitPart).route).toEqual([
        'ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK',
      ]);
      expect(getPieceInitialStation(null, explicitPart)).toBe('ASSM');
      expect(getNextPieceStation(null, explicitPart, 'ASSM')).toBe('VENEER_PRESS');
      expect(getPreviousPieceStation(null, explicitPart, 'VENEER_PRESS')).toBe('ASSM');

      // CNC auto-insertion under preserveExplicitOrder places CNC before ASSM/VENEER_PRESS/TRIM/QC_PACK (never after QC_PACK/LOAD/INST)
      const explicitWithCnc = {
        ...explicitPart,
        requiresCnc: true,
      };
      expect(resolvePieceRoute(null, explicitWithCnc).route).toEqual([
        'CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK',
      ]);
      expect(getPieceInitialStation(null, explicitWithCnc)).toBe('CNC');
      expect(
        hasPiecePassedStation(null, explicitWithCnc, { currentStationCode: 'VENEER_PRESS', status: 'ACCEPTED' }, 'ASSM'),
      ).toBe(true);
      expect(
        hasPiecePassedStation(null, explicitWithCnc, { currentStationCode: 'ASSM', status: 'ACCEPTED' }, 'VENEER_PRESS'),
      ).toBe(false);

      // SAW -> EDGE -> ASSM -> VENEER_PRESS -> QC_PACK inserts CNC after EDGE
      expect(
        resolvePieceRoute(
          ['SAW', 'EDGE', 'ASSM', 'VENEER_PRESS', 'QC_PACK'],
          { partName: 'قطعه لبه و روکش', edgeL1: '2mm', requiresCnc: true },
          { preserveExplicitOrder: true },
        ).route,
      ).toEqual(['SAW', 'EDGE', 'CNC', 'ASSM', 'VENEER_PRESS', 'QC_PACK']);

      // TRIM must precede QC_PACK
      expect(() =>
        resolvePieceRoute(
          ['SAW', 'QC_PACK', 'TRIM'],
          { partName: 'بدنه' },
          { preserveExplicitOrder: true },
        ),
      ).toThrow('TRIM must precede QC_PACK');
    });
  });
});

describe('WoodIndustryService per-piece routing & lockedNestingPlan integration', () => {
  function createMockPrisma() {
    const orders = new Map<string, any>();
    const parts = new Map<string, any>();
    const handoverLogs: any[] = [];
    const workstations = [
      { id: 'ws-saw', code: 'SAW', name: 'برش', isActive: true, assignedUserId: null },
      { id: 'ws-edge', code: 'EDGE', name: 'نوار', isActive: true, assignedUserId: null },
      { id: 'ws-cnc', code: 'CNC', name: 'CNC', isActive: true, assignedUserId: null },
      { id: 'ws-assm', code: 'ASSM', name: 'مونتاژ', isActive: true, assignedUserId: null },
      { id: 'ws-qc', code: 'QC_PACK', name: 'بسته‌بندی', isActive: true, assignedUserId: null },
    ];
    let seq = 0;

    const tx: any = {
      productionOrder: {
        findUnique: jest.fn(async ({ where, include }: any) => {
          const o = orders.get(where.id);
          if (!o) return null;
          return {
            ...o,
            ...(include?.cuttingListItems
              ? { cuttingListItems: Array.from(parts.values()).filter((p) => p.productionOrderId === o.id) }
              : {}),
          };
        }),
        findMany: jest.fn(async () => Array.from(orders.values())),
        create: jest.fn(async ({ data }: any) => {
          const id = `ord-${++seq}`;
          const { cuttingListItems, ...rest } = data;
          const ord = { id, status: 'DRAFT', ...rest };
          orders.set(id, ord);
          const createdItems: any[] = [];
          if (cuttingListItems?.create) {
            for (const row of cuttingListItems.create) {
              const p = { id: `part-${++seq}`, productionOrderId: id, ...row };
              parts.set(p.id, p);
              createdItems.push(p);
            }
          }
          return { ...ord, cuttingListItems: createdItems };
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const cur = orders.get(where.id)!;
          const { cuttingListItems, ...rest } = data;
          const next = { ...cur, ...rest };
          orders.set(where.id, next);
          if (cuttingListItems?.create) {
            for (const row of cuttingListItems.create) {
              const p = { id: `part-${++seq}`, productionOrderId: where.id, ...row };
              parts.set(p.id, p);
            }
          }
          return next;
        }),
      },
      cuttingListItem: {
        findUnique: jest.fn(async ({ where }: any) => parts.get(where.id) ?? null),
        findFirst: jest.fn(async ({ where }: any) => parts.get(where.id) ?? null),
        findMany: jest.fn(async ({ where }: any) =>
          Array.from(parts.values()).filter(
            (p) => !where?.productionOrderId || p.productionOrderId === where.productionOrderId,
          ),
        ),
        create: jest.fn(async ({ data }: any) => {
          const p = { id: `part-${++seq}`, ...data };
          parts.set(p.id, p);
          return p;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const cur = parts.get(where.id)!;
          const next = { ...cur, ...data };
          parts.set(where.id, next);
          return next;
        }),
      },
      workstation: {
        findUnique: jest.fn(async ({ where }: any) => workstations.find((w) => w.code === where.code) ?? null),
        findFirst: jest.fn(async ({ where }: any) => {
          const codes = where?.code?.in ?? [where?.code];
          return workstations.find((w) => codes.includes(w.code)) ?? null;
        }),
        findMany: jest.fn(async () => workstations),
      },
      customer: {
        findUnique: jest.fn(async () => ({
          id: 'cust-1',
          firstName: 'علی',
          lastName: 'رضایی',
          phones: [{ phone: '09121234567' }],
          address: null,
        })),
      },
      product: {
        create: jest.fn(async ({ data }: any) => ({ id: `prod-${++seq}`, ...data })),
      },
      billOfMaterials: {
        findUnique: jest.fn(async () => null),
        findFirst: jest.fn(async () => null),
        create: jest.fn(async ({ data }: any) => ({ id: `bom-${++seq}`, ...data })),
      },
      warehouse: {
        findFirst: jest.fn(async () => null),
      },
      productShortage: {
        findMany: jest.fn(async () => []),
      },
      staffNotification: {
        create: jest.fn(async () => ({})),
        createMany: jest.fn(async () => ({ count: 0 })),
      },
      stationHandoverLog: {
        findFirst: jest.fn(async () => null),
        findUnique: jest.fn(async ({ where }: any) => handoverLogs.find((l) => l.id === where.id) ?? null),
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `hlog-${++seq}`, createdAt: new Date(), ...data };
          handoverLogs.push(row);
          return row;
        }),
      },
      productionScanLog: {
        create: jest.fn(async ({ data }: any) => ({ id: `slog-${++seq}`, ...data })),
      },
      $queryRaw: jest.fn(async (strings: TemplateStringsArray, id: string) => {
        const sql = strings.join('?');
        if (sql.includes('"ProductionOrder"')) {
          const o = orders.get(id);
          return o ? [o] : [];
        }
        if (sql.includes('"CuttingListItem"')) {
          const p = parts.get(id);
          return p ? [p] : [];
        }
        return [];
      }),
      $transaction: jest.fn(async (cb: (client: any) => Promise<any>) => cb(tx)),
    };

    return { prisma: tx, orders, parts, handoverLogs };
  }

  it('auto-populates clean per-piece routes on createOrder and preserves initialMaterials.lockedNestingPlan across create, update, and patch', async () => {
    const { prisma, orders } = createMockPrisma();
    const service = new WoodIndustryService(prisma, {} as any, { broadcast: jest.fn() } as any, {} as any);

    const lockedPlan = {
      version: 1,
      lockedAt: '2026-12-09T10:00:00.000Z',
      source: '3d-designer',
      sawState: { kerfMm: 4, trimMm: 10 },
      sheets: [{ sheetIndex: 1, material: 'MDF 16mm', placements: 12 }],
    };

    const created = await service.createWoodProductionOrder({
      customerId: 'cust-1',
      projectTitle: 'کابینت تست مسیریابی',
      customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK'],
      initialMaterials: {
        technicalReadinessStatus: 'READY_DESIGN',
        lockedNestingPlan: lockedPlan,
      },
      cuttingRows: [
        {
          partName: 'فیبر ۳ میل',
          materialType: 'فیبر ۳ میل سفید',
          lengthMm: 700,
          widthMm: 500,
          thicknessMm: 3,
          quantity: 1,
          customWorkflowSteps: ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK'],
        },
        {
          partName: 'درب ساده',
          materialType: 'هایگلاس سفید',
          lengthMm: 716,
          widthMm: 396,
          thicknessMm: 16,
          quantity: 1,
          edgeL1: 'PVC 2mm',
          doorPattern: 'flat',
        },
        {
          partName: 'درب نئوکلاسیک',
          materialType: 'MDF خام ۱۸ میل',
          lengthMm: 716,
          widthMm: 396,
          thicknessMm: 18,
          quantity: 1,
          edgeL1: 'PVC 2mm',
          doorPattern: 'neoclassic_frame',
        },
      ],
    });

    // 1. lockedNestingPlan persisted on create
    expect((created.initialMaterials as any).lockedNestingPlan).toEqual(lockedPlan);

    // 2. Per-piece routes stripped bogus EDGE/CNC cleanly
    const [fiber, flatDoor, cncDoor] = created.cuttingListItems;
    expect((fiber.pieceStatuses as any[])[0].customWorkflowSteps).toEqual(['SAW', 'ASSM', 'QC_PACK']);
    expect((flatDoor.pieceStatuses as any[])[0].customWorkflowSteps).toEqual(['SAW', 'EDGE', 'ASSM', 'QC_PACK']);
    expect((cncDoor.pieceStatuses as any[])[0].customWorkflowSteps).toEqual(['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK']);

    // 3. Updating order without resending lockedNestingPlan preserves existing lockedNestingPlan
    const updated = await service.createWoodProductionOrder({
      id: created.id,
      customerId: 'cust-1',
      projectTitle: 'کابینت تست (ویرایش‌شده)',
      initialMaterials: {
        technicalReadinessStatus: 'READY_DESIGN',
        totalMeters: 6.5,
      },
    });
    expect((updated.initialMaterials as any).lockedNestingPlan).toEqual(lockedPlan);
    expect((updated.initialMaterials as any).totalMeters).toBe(6.5);

    // 4. Dedicated saveOrderLockedNestingPlan updates lockedNestingPlan without wiping other initialMaterials keys
    const updatedPlan = { ...lockedPlan, lockedAt: '2026-12-09T12:00:00.000Z', source: 'saw-station' };
    await service.saveOrderLockedNestingPlan(created.id, { lockedNestingPlan: updatedPlan });
    expect((orders.get(created.id)!.initialMaterials as any).lockedNestingPlan).toEqual(updatedPlan);
    expect((orders.get(created.id)!.initialMaterials as any).totalMeters).toBe(6.5);
  });

  it('enforces per-piece routing in processStationHandover (auto-routing & rejecting non-applicable EDGE/CNC) and QC approval', async () => {
    const { prisma, orders, parts } = createMockPrisma();
    const service = new WoodIndustryService(prisma, {} as any, { broadcast: jest.fn() } as any, {} as any);

    const created = await service.createWoodProductionOrder({
      customerId: 'cust-1',
      projectTitle: 'سفارش مختلط',
      customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK'],
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
      cuttingRows: [
        {
          partName: 'فیبر ۳ میل',
          materialType: 'فیبر ۳ میل',
          lengthMm: 700,
          widthMm: 500,
          thicknessMm: 3,
          quantity: 1,
        },
        {
          partName: 'دیواره طرفین',
          materialType: 'MDF سفید',
          lengthMm: 720,
          widthMm: 560,
          thicknessMm: 16,
          quantity: 1,
          edgeL1: 'PVC 2mm',
        },
        {
          partName: 'درب نئوکلاسیک',
          materialType: 'MDF خام',
          lengthMm: 716,
          widthMm: 396,
          thicknessMm: 18,
          quantity: 1,
          edgeL1: 'PVC 2mm',
          doorPattern: 'neoclassic_frame',
        },
      ],
    });

    // Release order to IN_PROGRESS
    orders.get(created.id)!.status = 'IN_PROGRESS';
    const [fiber, carcass, cncDoor] = created.cuttingListItems;
    const manager = { userId: 'mgr-1', role: 'MANAGER', fullName: 'مدیر کارگاه' };

    // A. Explicitly sending 3mm back fiber to EDGE is rejected with helpful Persian error naming ASSM
    await expect(
      service.processStationHandover(
        {
          productionOrderId: created.id,
          partId: fiber.id,
          pieceIndex: 1,
          fromStationCode: 'SAW',
          toStationCode: 'EDGE',
          status: 'ACCEPTED',
        },
        manager,
      ),
    ).rejects.toThrow(/ASSM/);

    // B. Auto-routing (omitting toStationCode) sends 3mm back fiber directly from SAW -> ASSM
    const fiberLog = await service.processStationHandover(
      {
        productionOrderId: created.id,
        partId: fiber.id,
        pieceIndex: 1,
        fromStationCode: 'SAW',
        status: 'ACCEPTED',
      },
      manager,
    );
    expect(fiberLog.toStationCode).toBe('ASSM');
    expect(parts.get(fiber.id)!.pieceStatuses[0].currentStationCode).toBe('ASSM');

    // C. Carcass side moves SAW -> EDGE, then explicitly sending it to CNC is rejected (naming ASSM)
    await service.processStationHandover(
      {
        productionOrderId: created.id,
        partId: carcass.id,
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'EDGE',
        status: 'ACCEPTED',
      },
      manager,
    );
    await expect(
      service.processStationHandover(
        {
          productionOrderId: created.id,
          partId: carcass.id,
          pieceIndex: 1,
          fromStationCode: 'EDGE',
          toStationCode: 'CNC',
          status: 'ACCEPTED',
        },
        manager,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // D. Escalating carcass at EDGE and manager approving APPROVE_TO_NEXT routes directly to ASSM (skipping CNC!)
    const escLog = await service.processStationHandover(
      {
        productionOrderId: created.id,
        partId: carcass.id,
        pieceIndex: 1,
        fromStationCode: 'EDGE',
        toStationCode: 'EDGE',
        status: 'MANAGER_REVIEW',
        disposition: 'ESCALATED_TO_MANAGER',
        defectReason: 'EDGE_PEEL',
      },
      manager,
    );
    await service.resolveControlCenterQc(escLog.id, { decision: 'APPROVE_TO_NEXT' }, manager);
    expect(parts.get(carcass.id)!.pieceStatuses[0].currentStationCode).toBe('ASSM');

    // E. CNC door moves SAW -> EDGE -> auto-routes to CNC!
    await service.processStationHandover(
      {
        productionOrderId: created.id,
        partId: cncDoor.id,
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'AUTO',
        status: 'ACCEPTED',
      },
      manager,
    );
    expect(parts.get(cncDoor.id)!.pieceStatuses[0].currentStationCode).toBe('EDGE');

    const cncLog = await service.processStationHandover(
      {
        productionOrderId: created.id,
        partId: cncDoor.id,
        pieceIndex: 1,
        fromStationCode: 'EDGE',
        status: 'ACCEPTED',
      },
      manager,
    );
    expect(cncLog.toStationCode).toBe('CNC');
    expect(parts.get(cncDoor.id)!.pieceStatuses[0].currentStationCode).toBe('CNC');
  });

  it('routes CNC-started explicit pieces via getPieceInitialStation, updates isAssembled on ASSM->VENEER_PRESS, and sends SCRAP_REMAKE back to CNC', async () => {
    const { prisma, orders, parts } = createMockPrisma();
    const extraWorkstations = [
      { id: 'ws-saw', code: 'SAW', name: 'برش', isActive: true, assignedUserId: null },
      { id: 'ws-cnc', code: 'CNC', name: 'CNC', isActive: true, assignedUserId: null },
      { id: 'ws-assm', code: 'ASSM', name: 'مونتاژ', isActive: true, assignedUserId: null },
      { id: 'ws-vp', code: 'VENEER_PRESS', name: 'پرس روکش', isActive: true, assignedUserId: null },
      { id: 'ws-trim', code: 'TRIM', name: 'تریم', isActive: true, assignedUserId: null },
      { id: 'ws-paint', code: 'PAINT', name: 'رنگ', isActive: true, assignedUserId: null },
      { id: 'ws-qc', code: 'QC_PACK', name: 'بسته‌بندی', isActive: true, assignedUserId: null },
    ];
    prisma.workstation.findMany.mockResolvedValue(extraWorkstations);
    prisma.workstation.findUnique.mockImplementation(async ({ where }: any) =>
      extraWorkstations.find((w) => w.code === where.code) ?? null,
    );
    prisma.workstation.findFirst.mockImplementation(async ({ where }: any) => {
      const codes = where?.code?.in ?? [where?.code];
      return extraWorkstations.find((w) => codes.includes(w.code)) ?? null;
    });

    const service = new WoodIndustryService(prisma, {} as any, { broadcast: jest.fn() } as any, {} as any);

    const created = await service.createWoodProductionOrder({
      customerId: 'cust-1',
      projectTitle: 'سفارش قوس روکش طبیعی',
      customRoute: ['SAW', 'CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'],
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
      cuttingRows: [
        {
          partName: 'استاد قوسی CNC',
          materialType: 'MDF خام ۱۶ میل',
          lengthMm: 700,
          widthMm: 120,
          thicknessMm: 16,
          quantity: 1,
          requiresCnc: true,
          routeProfile: 'NATURAL_VENEER_CURVED',
          preserveExplicitOrder: true,
          customWorkflowSteps: ['CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'],
        } as any,
        {
          partName: 'ریل ساده برشی',
          materialType: 'MDF سفید ۱۶ میل',
          lengthMm: 600,
          widthMm: 100,
          thicknessMm: 16,
          quantity: 1,
          customWorkflowSteps: ['SAW', 'ASSM', 'QC_PACK'],
        },
      ],
    });

    const [cncStartedPart, sawStartedPart] = created.cuttingListItems;
    expect(cncStartedPart.currentStationCode).toBe('CNC');
    expect((cncStartedPart.pieceStatuses as any[])[0].currentStationCode).toBe('CNC');
    expect((cncStartedPart.pieceStatuses as any[])[0].customWorkflowSteps).toEqual([
      'CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK',
    ]);
    expect(sawStartedPart.currentStationCode).toBe('SAW');
    expect((sawStartedPart.pieceStatuses as any[])[0].currentStationCode).toBe('SAW');

    orders.get(created.id)!.status = 'IN_PROGRESS';

    await service.processStationHandover(
      {
        productionOrderId: created.id,
        partId: cncStartedPart.id,
        pieceIndex: 1,
        fromStationCode: 'CNC',
        toStationCode: 'AUTO',
        status: 'ACCEPTED',
      },
      { userId: 'mgr-1', role: 'ADMIN', fullName: 'مدیر' },
    );
    expect(parts.get(cncStartedPart.id)!.currentStationCode).toBe('ASSM');

    await service.processStationHandover(
      {
        productionOrderId: created.id,
        partId: cncStartedPart.id,
        pieceIndex: 1,
        fromStationCode: 'ASSM',
        toStationCode: 'AUTO',
        status: 'ACCEPTED',
      },
      { userId: 'mgr-1', role: 'ADMIN', fullName: 'مدیر' },
    );
    const afterAssm = parts.get(cncStartedPart.id)!;
    expect(afterAssm.currentStationCode).toBe('VENEER_PRESS');
    expect(afterAssm.isAssembled).toBe(true);

    // Veneered piece must NEVER be accepted into PAINT
    await expect(
      service.processStationHandover(
        {
          productionOrderId: created.id,
          partId: cncStartedPart.id,
          pieceIndex: 1,
          fromStationCode: 'VENEER_PRESS',
          toStationCode: 'PAINT',
          status: 'ACCEPTED',
        },
        { userId: 'mgr-1', role: 'ADMIN', fullName: 'مدیر' },
      ),
    ).rejects.toThrow(/روکش/);

    const escLog = await service.processStationHandover(
      {
        productionOrderId: created.id,
        partId: cncStartedPart.id,
        pieceIndex: 1,
        fromStationCode: 'VENEER_PRESS',
        toStationCode: 'VENEER_PRESS',
        status: 'MANAGER_REVIEW',
        disposition: 'ESCALATED_TO_MANAGER',
        defectReason: 'VENEER_BUBBLE',
      },
      { userId: 'mgr-1', role: 'ADMIN', fullName: 'مدیر' },
    );

    await service.resolveControlCenterQc(
      escLog.id,
      { decision: 'SCRAP_REMAKE', managerNotes: 'تولید مجدد از CNC' },
      { userId: 'mgr-1', role: 'ADMIN', fullName: 'مدیر' },
    );

    const remadePiece = (parts.get(cncStartedPart.id)!.pieceStatuses as any[])[0];
    expect(remadePiece.currentStationCode).toBe('CNC');
    expect(remadePiece.disposition).toBe('SCRAP_REMAKE_ORDERED');
  });

  it('preserves initialMaterials.lockedNestingPlan and optional handover/routing fields under strict ValidationPipe', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    const lockedNestingPlan = {
      version: 1,
      lockedAt: '2026-12-09T14:00:00.000Z',
      source: '3d-designer',
      sawState: { kerfMm: 4, grainLock: true },
      result: { totalSheets: 3, wastePercent: 11.4 },
      sheets: [{ index: 1, material: 'MDF 16mm', cuts: [] }],
    };

    const validatedCreate = await pipe.transform(
      {
        customerId: 'cust-1',
        initialMaterials: {
          technicalReadinessStatus: 'READY_DESIGN',
          lockedNestingPlan,
        },
        cuttingRows: [
          {
            partName: 'درب نئوکلاسیک',
            materialType: 'MDF 18mm',
            lengthMm: 716,
            widthMm: 396,
            thicknessMm: 18,
            quantity: 2,
            edgeL1: 'PVC 2mm',
            doorPattern: 'neoclassic_frame',
            customWorkflowSteps: ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK'],
          },
        ],
      },
      { type: 'body', metatype: CreateWoodOrderDto },
    );
    expect(validatedCreate.initialMaterials.lockedNestingPlan).toEqual(lockedNestingPlan);
    expect(validatedCreate.cuttingRows[0].doorPattern).toBe('neoclassic_frame');

    const validatedMeasurement = await pipe.transform(
      {
        technicalReadinessStatus: 'READY_DESIGN',
        cuttingRows: [
          {
            partName: 'فیبر ۳ میل',
            materialType: 'فیبر',
            lengthMm: 700,
            widthMm: 500,
            thicknessMm: 3,
            quantity: 1,
          },
        ],
        initialMaterialsPatch: { lockedNestingPlan },
      },
      { type: 'body', metatype: SubmitOrderMeasurementDto },
    );
    expect(validatedMeasurement.initialMaterialsPatch.lockedNestingPlan).toEqual(lockedNestingPlan);

    const validatedSavePlan = await pipe.transform(
      { lockedNestingPlan },
      { type: 'body', metatype: SaveLockedNestingPlanDto },
    );
    expect(validatedSavePlan.lockedNestingPlan).toEqual(lockedNestingPlan);

    const validatedHandover = await pipe.transform(
      {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 1,
        fromStationCode: 'EDGE',
        autoRoute: true,
      },
      { type: 'body', metatype: StationHandoverDto },
    );
    expect(validatedHandover.toStationCode).toBeUndefined();
    expect(validatedHandover.autoRoute).toBe(true);

    const validatedTeam = await pipe.transform(
      {
        teamMembers: [
          {
            userId: 'u-paint-lead',
            fullName: 'استاد مرادی',
            roleTitle: 'پاشش رنگ نهایی',
            role: 'LEAD',
            defaultSharePercent: 50,
            isActive: true,
          },
          {
            userId: 'u-paint-helper',
            fullName: 'رضا کریمی',
            roleTitle: 'آستر و بتونه',
            role: 'HELPER',
            defaultSharePercent: 50,
          },
        ],
      },
      { type: 'body', metatype: UpdateWorkstationTeamDto },
    );
    expect(validatedTeam.teamMembers).toHaveLength(2);
    expect(validatedTeam.teamMembers[0].role).toBe('LEAD');

    const validatedWsPatch = await pipe.transform(
      {
        name: 'سالن رنگ',
        teamMembers: [{ userId: 'u-paint-lead', role: 'LEAD', defaultSharePercent: 100 }],
      },
      { type: 'body', metatype: UpdateWorkstationDto },
    );
    expect(validatedWsPatch.teamMembers).toHaveLength(1);

    const validatedApplyTeam = await pipe.transform(
      {
        productionOrderId: 'ord-1',
        stationCode: 'PAINT',
        notes: 'اعمال تیم رنگ',
      },
      { type: 'body', metatype: ApplyStationTeamCollaborationDto },
    );
    expect(validatedApplyTeam.stationCode).toBe('PAINT');
  });

  it('persists multi-staff workstation team rosters, enriches getWorkstations with backfill, and syncs assignedUserId/Name', async () => {
    const stations = new Map<string, any>([
      [
        'ws-saw',
        {
          id: 'ws-saw',
          code: 'SAW',
          name: 'برش',
          isActive: true,
          sortOrder: 1,
          assignedUserId: 'u-saw',
          assignedUserName: 'علی اره‌کار',
          assignedUser: { id: 'u-saw', username: 'ali', fullName: 'علی اره‌کار', role: 'STAFF' },
          machines: [],
        },
      ],
      [
        'ws-paint',
        {
          id: 'ws-paint',
          code: 'PAINT',
          name: 'سالن رنگ',
          isActive: true,
          sortOrder: 9,
          assignedUserId: null,
          assignedUserName: null,
          assignedUser: null,
          machines: [],
        },
      ],
    ]);
    const users = new Map<string, any>([
      ['u-saw', { id: 'u-saw', username: 'ali', fullName: 'علی اره‌کار', role: 'STAFF' }],
      ['u-p1', { id: 'u-p1', username: 'moradi', fullName: 'استاد مرادی', role: 'STAFF' }],
      ['u-p2', { id: 'u-p2', username: 'karimi', fullName: 'رضا کریمی', role: 'STAFF' }],
      ['u-p3', { id: 'u-p3', username: 'hasani', fullName: 'حسن حسنی', role: 'STAFF' }],
    ]);
    const cfFields = new Map<string, any>();
    const cfValues = new Map<string, any>();

    const prisma: any = {
      workstation: {
        findMany: jest.fn(async () => Array.from(stations.values())),
        findUnique: jest.fn(async ({ where }: any) => {
          if (where.id) return stations.get(where.id) ?? null;
          return Array.from(stations.values()).find((s) => s.code === where.code) ?? null;
        }),
        findFirst: jest.fn(async ({ where }: any) => {
          for (const cond of where.OR ?? []) {
            for (const s of stations.values()) {
              if ((cond.code && s.code === cond.code) || (cond.id && s.id === cond.id)) {
                return s;
              }
            }
          }
          return null;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const cur = stations.get(where.id);
          const next = { ...cur, ...data };
          stations.set(where.id, next);
          return next;
        }),
      },
      productionOrder: {
        groupBy: jest.fn(async () => []),
      },
      cuttingListItem: {
        groupBy: jest.fn(async () => []),
      },
      user: {
        findMany: jest.fn(async ({ where }: any) =>
          (where?.id?.in ?? []).map((id: string) => users.get(id)).filter(Boolean),
        ),
        findUnique: jest.fn(async ({ where }: any) => users.get(where.id) ?? null),
      },
      customField: {
        findUnique: jest.fn(async ({ where, include }: any) => {
          const key = `${where.entityType_name.entityType}:${where.entityType_name.name}`;
          const field = cfFields.get(key);
          if (!field) return null;
          if (!include?.values) return field;
          return {
            ...field,
            values: Array.from(cfValues.values()).filter((v) => v.customFieldId === field.id),
          };
        }),
        upsert: jest.fn(async ({ where, create }: any) => {
          const key = `${where.entityType_name.entityType}:${where.entityType_name.name}`;
          let field = cfFields.get(key);
          if (!field) {
            field = { id: 'cf-workstation-teams', ...create };
            cfFields.set(key, field);
          }
          return field;
        }),
      },
      customFieldValue: {
        findUnique: jest.fn(async ({ where }: any) => {
          const k = `${where.customFieldId_entityId.customFieldId}:${where.customFieldId_entityId.entityId}`;
          return cfValues.get(k) ?? null;
        }),
        upsert: jest.fn(async ({ where, create, update }: any) => {
          const k = `${where.customFieldId_entityId.customFieldId}:${where.customFieldId_entityId.entityId}`;
          const existing = cfValues.get(k);
          const next = existing ? { ...existing, ...update } : { ...create };
          cfValues.set(k, next);
          return next;
        }),
      },
    };

    const service = new WoodIndustryService(prisma, {} as any, { broadcast: jest.fn() } as any, {} as any);

    // 1. Before saving any explicit roster, SAW backfills from assignedUserId and PAINT is empty
    const initialList = await service.getWorkstations();
    const sawInitial = initialList.find((w: any) => w.code === 'SAW');
    const paintInitial = initialList.find((w: any) => w.code === 'PAINT');
    expect(sawInitial?.teamMembers).toEqual([
      {
        userId: 'u-saw',
        fullName: 'علی اره‌کار',
        role: 'LEAD',
        roleTitle: 'مسئول ایستگاه',
        defaultSharePercent: 100,
        isActive: true,
      },
    ]);
    expect(paintInitial?.teamMembers).toEqual([]);

    // 2. Save 3-person paint team via PUT /workstations/:code/team
    const updatedPaint = await service.updateWorkstationTeam('PAINT', {
      teamMembers: [
        { userId: 'u-p2', fullName: '', roleTitle: 'آستر و بتونه', role: 'HELPER', defaultSharePercent: 30 },
        { userId: 'u-p1', fullName: '', roleTitle: 'پاشش رنگ نهایی', role: 'LEAD', defaultSharePercent: 50 },
        { userId: 'u-p3', fullName: '', roleTitle: 'سنباده', role: 'HELPER', defaultSharePercent: 20 },
      ],
    });
    expect(updatedPaint.assignedUserId).toBe('u-p1');
    expect(updatedPaint.assignedUserName).toBe('استاد مرادی');
    expect(updatedPaint.teamMembers).toHaveLength(3);

    // 3. GET /workstations returns the persisted 3-person PAINT roster
    const afterList = await service.getWorkstations();
    const paintAfter = afterList.find((w: any) => w.code === 'PAINT');
    expect(paintAfter?.teamMembers).toHaveLength(3);
    expect(paintAfter?.teamMembers.find((m: any) => m.userId === 'u-p1')?.roleTitle).toBe('پاشش رنگ نهایی');
    expect(paintAfter?.teamMembers.find((m: any) => m.userId === 'u-p2')?.fullName).toBe('رضا کریمی');

    // 4. Rejects total active defaultSharePercent > 100
    await expect(
      service.updateWorkstationTeam('PAINT', {
        teamMembers: [
          { userId: 'u-p1', role: 'LEAD', defaultSharePercent: 70 },
          { userId: 'u-p2', role: 'HELPER', defaultSharePercent: 50 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // 5. PATCH /workstations/:id with teamMembers also persists & falls back to first active member if no LEAD
    const patchedPaint = await service.updateWorkstation('ws-paint', {
      teamMembers: [
        { userId: 'u-p2', roleTitle: 'آستر و بتونه', role: 'HELPER', defaultSharePercent: 60 },
        { userId: 'u-p3', roleTitle: 'سنباده', role: 'HELPER', defaultSharePercent: 40 },
      ],
    });
    expect(patchedPaint.assignedUserId).toBe('u-p2');
    expect(patchedPaint.assignedUserName).toBe('رضا کریمی');
    expect(patchedPaint.teamMembers).toHaveLength(2);
  });
});

describe('All-warehouses aggregated stock checks (checkBomStock, feasibility, check-materials)', () => {
  const whMain = { id: 'wh-main', name: 'انبار مرکزی ورق', isActive: true };
  const whWorkshop = { id: 'wh-shop', name: 'انبار کارگاه', isActive: true };
  const whInactive = { id: 'wh-archived', name: 'انبار غیرفعال', isActive: false };

  function createMultiWarehousePrisma() {
    const products = [
      { id: 'prod-mdf-16', name: 'ام‌دی‌اف سفید ۱۶ میل', sku: 'MDF-W16', unit: 'ورق', thicknessMm: 16, isActive: true },
      { id: 'prod-pvc-2', name: 'نوار PVC ۲ میل سفید', sku: 'PVC-W2', unit: 'متر', thicknessMm: 2, isActive: true },
      { id: 'prod-mdf-18', name: 'ام‌دی‌اف خام ۱۸ میل', sku: 'MDF-R18', unit: 'ورق', thicknessMm: 18, isActive: true },
    ];

    const inventoryRows = [
      { productId: 'prod-mdf-16', quantity: 6, location: { isActive: true, deletedAt: null, warehouseId: whMain.id, warehouse: whMain } },
      { productId: 'prod-mdf-16', quantity: 4, location: { isActive: true, deletedAt: null, warehouseId: whMain.id, warehouse: whMain } },
      { productId: 'prod-mdf-16', quantity: 5, location: { isActive: true, deletedAt: null, warehouseId: whWorkshop.id, warehouse: whWorkshop } },
      // Inactive warehouse must be ignored
      { productId: 'prod-mdf-16', quantity: 99, location: { isActive: true, deletedAt: null, warehouseId: whInactive.id, warehouse: whInactive } },
      { productId: 'prod-pvc-2', quantity: 20, location: { isActive: true, deletedAt: null, warehouseId: whMain.id, warehouse: whMain } },
      { productId: 'prod-pvc-2', quantity: 15, location: { isActive: true, deletedAt: null, warehouseId: whWorkshop.id, warehouse: whWorkshop } },
    ];

    const filterInventory = (where: any) => {
      const ids: string[] | undefined = where?.productId?.in;
      const whId: string | undefined = where?.location?.warehouseId;
      const requireActiveWh = where?.location?.warehouse?.isActive === true;
      return inventoryRows.filter((row) => {
        if (ids && !ids.includes(row.productId)) return false;
        if (requireActiveWh && !row.location.warehouse.isActive) return false;
        if (whId && row.location.warehouseId !== whId) return false;
        return true;
      });
    };

    const prisma: any = {
      product: {
        findMany: jest.fn(async ({ where }: any = {}) => {
          return products.filter((p) => {
            if (where?.isActive && !p.isActive) return false;
            if (where?.id?.in && !where.id.in.includes(p.id)) return false;
            return true;
          });
        }),
      },
      billOfMaterials: {
        findUnique: jest.fn(async () => ({
          quantity: 1,
          items: [
            {
              materialId: 'prod-mdf-16',
              quantity: 12,
              unit: 'ورق',
              scrapPercentage: 0,
              material: { name: 'ام‌دی‌اف سفید ۱۶ میل', unit: 'ورق' },
            },
          ],
        })),
      },
      inventory: {
        groupBy: jest.fn(async ({ where }: any) => {
          const matched = filterInventory(where);
          const byProd = new Map<string, number>();
          for (const row of matched) {
            byProd.set(row.productId, (byProd.get(row.productId) ?? 0) + row.quantity);
          }
          return Array.from(byProd.entries()).map(([productId, quantity]) => ({
            productId,
            _sum: { quantity },
          }));
        }),
        findMany: jest.fn(async ({ where }: any) => filterInventory(where)),
      },
      productionOrder: {
        findUnique: jest.fn(async () => ({
          id: 'ord-all-wh',
          code: '59C100',
          bomId: 'bom-1',
          targetQuantity: 1,
          intakeStage: 'CONFIRMED',
          initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
          warehouseId: null,
          priority: 1,
          dueDate: null,
          createdAt: new Date('2026-12-01T00:00:00Z'),
        })),
        findMany: jest.fn(async () => []),
      },
      productionMaterialIssue: {
        groupBy: jest.fn(async () => []),
      },
    };

    return prisma;
  }

  it('sums BOM stock across ALL active warehouses when warehouseId is omitted, empty, or "ALL" (case-insensitive), and filters for a specific warehouse UUID', async () => {
    const prisma = createMultiWarehousePrisma();
    const service = new WoodIndustryService(prisma, {} as any, { broadcast: jest.fn() } as any, {} as any);

    for (const whParam of [undefined, '', 'ALL', 'all', 'All']) {
      const res = await service.checkBomStock('bom-1', 1, whParam);
      expect(res.warehouseScope).toBe('ALL');
      expect(res.hasShortage).toBe(false);
      expect(res.feasibilityStatus).toBe('READY_FOR_PRODUCTION');
      // 6 + 4 (whMain) + 5 (whWorkshop) = 15 (inactive warehouse 99 ignored)
      expect(res.materials[0]).toMatchObject({
        productId: 'prod-mdf-16',
        requiredQty: 12,
        stockQty: 15,
        shortageQty: 0,
        status: 'AVAILABLE',
        warehouses: [
          { warehouseName: 'انبار مرکزی ورق', qty: 10 },
          { warehouseName: 'انبار کارگاه', qty: 5 },
        ],
      });
    }

    // Single warehouse filtering still works cleanly when a specific warehouse ID is passed
    const mainOnly = await service.checkBomStock('bom-1', 1, whMain.id);
    expect(mainOnly.warehouseScope).toBe(whMain.id);
    expect(mainOnly.hasShortage).toBe(true);
    expect(mainOnly.materials[0]).toMatchObject({
      requiredQty: 12,
      stockQty: 10,
      shortageQty: 2,
      status: 'SHORTAGE',
      warehouses: [{ warehouseName: 'انبار مرکزی ورق', qty: 10 }],
    });
  });

  it('aggregates stock across all active warehouses in checkOrderMaterialsFeasibility when order.warehouseId is null', async () => {
    const prisma = createMultiWarehousePrisma();
    const service = new WoodIndustryService(prisma, {} as any, { broadcast: jest.fn() } as any, {} as any);

    const res = await service.checkOrderMaterialsFeasibility('ord-all-wh');
    expect(res.warehouseScope).toBe('ALL');
    expect(res.hasShortage).toBe(false);
    expect(res.feasibilityStatus).toBe('READY_FOR_PRODUCTION');
    expect(res.materials[0]).toMatchObject({
      productId: 'prod-mdf-16',
      requiredQty: 12,
      stockQty: 15,
      shortageQty: 0,
      status: 'AVAILABLE',
    });
  });

  it('checks designed Step-2 materials directly without a bomId via checkOrderMaterialsStock (ALL warehouses + single warehouse + ValidationPipe)', async () => {
    const prisma = createMultiWarehousePrisma();
    const service = new WoodIndustryService(prisma, {} as any, { broadcast: jest.fn() } as any, {} as any);

    // 1. Validate DTO under strict ValidationPipe
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });
    const dto = await pipe.transform(
      {
        warehouseId: 'all',
        materials: [
          { name: 'ام‌دی‌اف سفید ۱۶ میل', quantity: 14, unit: 'ورق' },
          { name: 'نوار PVC ۲ میل سفید', productId: 'prod-pvc-2', quantity: 50, unit: 'متر' },
          { name: 'روکش بلوط سفارشی خارج از کاتالوگ', quantity: 3, unit: 'ورق' },
        ],
      },
      { type: 'body', metatype: CheckOrderMaterialsStockDto },
    );

    // 2. Aggregated across ALL active warehouses
    const allRes = await service.checkOrderMaterialsStock(dto);
    expect(allRes.warehouseScope).toBe('ALL');
    expect(allRes.hasShortage).toBe(true);
    expect(allRes.materials).toEqual([
      {
        materialName: 'ام‌دی‌اف سفید ۱۶ میل',
        productId: 'prod-mdf-16',
        unit: 'ورق',
        requiredQty: 14,
        stockQty: 15,
        shortageQty: 0,
        status: 'OK',
        warehouses: [
          { warehouseId: whMain.id, warehouseName: 'انبار مرکزی ورق', qty: 10 },
          { warehouseId: whWorkshop.id, warehouseName: 'انبار کارگاه', qty: 5 },
        ],
      },
      {
        materialName: 'نوار PVC ۲ میل سفید',
        productId: 'prod-pvc-2',
        unit: 'متر',
        requiredQty: 50,
        stockQty: 35,
        shortageQty: 15,
        status: 'SHORTAGE',
        warehouses: [
          { warehouseId: whMain.id, warehouseName: 'انبار مرکزی ورق', qty: 20 },
          { warehouseId: whWorkshop.id, warehouseName: 'انبار کارگاه', qty: 15 },
        ],
      },
      {
        materialName: 'روکش بلوط سفارشی خارج از کاتالوگ',
        productId: null,
        unit: 'ورق',
        requiredQty: 3,
        stockQty: 0,
        shortageQty: 0,
        status: 'UNMAPPED',
        warehouses: [],
      },
    ]);

    // 3. Single warehouse filter still works when specific UUID passed
    const workshopOnly = await service.checkOrderMaterialsStock({
      warehouseId: whWorkshop.id,
      materials: [{ name: 'ام‌دی‌اف سفید ۱۶ میل', quantity: 14, unit: 'ورق', thicknessMm: 16 }],
    });
    expect(workshopOnly.warehouseScope).toBe(whWorkshop.id);
    expect(workshopOnly.hasShortage).toBe(true);
    expect(workshopOnly.materials[0]).toEqual({
      materialName: 'ام‌دی‌اف سفید ۱۶ میل',
      productId: 'prod-mdf-16',
      unit: 'ورق',
      requiredQty: 14,
      stockQty: 5,
      shortageQty: 9,
      status: 'SHORTAGE',
      warehouses: [{ warehouseId: whWorkshop.id, warehouseName: 'انبار کارگاه', qty: 5 }],
    });
  });
});
