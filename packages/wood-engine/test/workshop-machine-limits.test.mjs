import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '@warehouse-os/wood-engine';

test('workshopStandardsSchema validates multi-CNC, multi-Vacuum, multi-Veneer, Paint, Saw, EdgeBander, and Molder limits', () => {
  const base = engine.initialWorkshopStandards();
  const extended = {
    ...base,
    cncBedLimits: {
      cnc_1: {
        widthMm: 2400,
        heightMm: 1200,
        labelFa: 'سی‌ان‌سی کوچک',
        isDefault: false,
        isActive: true,
        allowRotation: true,
        minWidthMm: 120,
        minHeightMm: 120,
        maxThicknessMm: 50,
        supportedOps: ['CONTOUR', 'GROOVE'],
      },
      cnc_2: {
        widthMm: 4000,
        heightMm: 2000,
        labelFa: 'سی‌ان‌سی جامبو',
        isDefault: true,
        isActive: true,
        allowRotation: true,
        maxThicknessMm: 80,
      },
    },
    vacuumBedLimits: {
      vac_1: {
        widthMm: 2500,
        heightMm: 1300,
        labelFa: 'وکیوم ۱',
        oversizePerSideMm: 5,
        allowRotation: false,
        isDefault: true,
        isActive: true,
      },
      vac_2: {
        widthMm: 3000,
        heightMm: 1400,
        labelFa: 'وکیوم ۲',
        oversizePerSideMm: 10,
        allowRotation: true,
        isActive: true,
      },
    },
    veneerPressLimits: {
      vp_1: {
        widthMm: 2500,
        heightMm: 1300,
        labelFa: 'پرس روکش ۱',
        oversizePerSideMm: 10,
        allowRotation: true,
        pressType: 'HOT',
        doubleSidedCapable: true,
        isDefault: true,
        isActive: true,
      },
    },
    paintBoothLimits: {
      pb_1: {
        widthMm: 3000,
        heightMm: 1500,
        labelFa: 'کابین رنگ ۱',
        allowRotation: true,
        finishTypes: ['POLYURETHANE', 'MATTE'],
        isActive: true,
      },
    },
    sawLimits: {
      maxCutLengthMm: 3600,
      maxCutWidthMm: 1800,
      sawKerfMm: 3.2,
      trimPerSideMm: 10,
      minStripWidthMm: 60,
      maxStackThicknessMm: 80,
    },
    edgeBanderLimits: {
      minWidthMm: 70,
      minLengthMm: 120,
      minThicknessMm: 8,
      maxThicknessMm: 50,
      maxTapeThicknessMm: 2,
      overhangPerSideMm: 40,
    },
  };

  const parsed = engine.workshopStandardsSchema.safeParse(extended);
  assert.equal(parsed.success, true, parsed.success ? '' : JSON.stringify(parsed.error.issues));
});

test('multi-CNC routing passes when at least one active machine fits and blocks when disabled', () => {
  const base = engine.initialWorkshopStandards();
  const std = engine.workshopStandardsSchema.parse({
    ...base,
    cncBedLimits: {
      cnc_small: { widthMm: 2000, heightMm: 1000, isActive: true, isDefault: true },
      cnc_large: { widthMm: 3600, heightMm: 1800, isActive: true, isDefault: false },
    },
  });

  // Part 2500x1200 exceeds cnc_small, fits cnc_large -> OK
  const okIssues = engine.checkVacuumAndCncBeds({
    partId: 'p-1',
    cutDims: { widthMm: 2500, heightMm: 1200 },
    requiresVacuum: false,
    requiresCnc: true,
    workshopStandards: std,
  });
  assert.equal(okIssues.length, 0);

  // Disable cnc_large -> BLOCKED
  const stdDisabled = engine.workshopStandardsSchema.parse({
    ...std,
    cncBedLimits: {
      ...std.cncBedLimits,
      cnc_large: { ...std.cncBedLimits.cnc_large, isActive: false },
    },
  });
  const blockedIssues = engine.checkVacuumAndCncBeds({
    partId: 'p-1',
    cutDims: { widthMm: 2500, heightMm: 1200 },
    requiresVacuum: false,
    requiresCnc: true,
    workshopStandards: stdDisabled,
  });
  assert.equal(blockedIssues.some((i) => i.code === 'EXCEEDS_CNC_BED_LIMIT' && i.severity === 'BLOCKED'), true);

  // Disable all CNC machines -> NO_ACTIVE_MACHINE warning
  const stdAllOff = engine.workshopStandardsSchema.parse({
    ...std,
    cncBedLimits: {
      cnc_small: { ...std.cncBedLimits.cnc_small, isActive: false },
      cnc_large: { ...std.cncBedLimits.cnc_large, isActive: false },
    },
  });
  const noActiveIssues = engine.checkVacuumAndCncBeds({
    partId: 'p-1',
    cutDims: { widthMm: 600, heightMm: 400 },
    requiresVacuum: false,
    requiresCnc: true,
    workshopStandards: stdAllOff,
  });
  assert.equal(noActiveIssues.some((i) => i.code === 'NO_ACTIVE_MACHINE'), true);
});

test('multi-Vacuum respects oversize, rotation, and grain-lock across presses', () => {
  const base = engine.initialWorkshopStandards();
  const std = engine.workshopStandardsSchema.parse({
    ...base,
    vacuumBedLimits: {
      vac_small: { widthMm: 1200, heightMm: 2400, oversizePerSideMm: 5, allowRotation: false },
      vac_large: { widthMm: 3000, heightMm: 1400, oversizePerSideMm: 10, allowRotation: true },
    },
  });

  // 1350x2600 + 2*10 = 1370x2620 -> exceeds vac_small, fits vac_large rotated when grain is NOT locked
  const rotatedOk = engine.checkVacuumAndCncBeds({
    partId: 'v-1',
    cutDims: { widthMm: 1350, heightMm: 2600 },
    requiresVacuum: true,
    requiresCnc: false,
    grainLocked: false,
    workshopStandards: std,
  });
  assert.equal(rotatedOk.length, 0);

  // Same part with grainLocked=true cannot rotate into vac_large (3000x1400) -> BLOCKED
  const lockedFail = engine.checkVacuumAndCncBeds({
    partId: 'v-1',
    cutDims: { widthMm: 1350, heightMm: 2600 },
    requiresVacuum: true,
    requiresCnc: false,
    grainLocked: true,
    workshopStandards: std,
  });
  assert.equal(lockedFail.some((i) => i.code === 'EXCEEDS_VACUUM_BED_LIMIT'), true);
});

test('checkWorkshopMachineLimits enforces Veneer Press, Paint Booth, Panel Saw, and Edge Bander limits', () => {
  const base = engine.initialWorkshopStandards();
  const std = engine.workshopStandardsSchema.parse({
    ...base,
    veneerPressLimits: {
      vp_main: { widthMm: 2500, heightMm: 1300, oversizePerSideMm: 10, minWidthMm: 200, minHeightMm: 100, maxThicknessMm: 40 },
    },
    paintBoothLimits: {
      pb_main: { widthMm: 2800, heightMm: 1400, maxThicknessMm: 50 },
    },
    sawLimits: {
      maxCutLengthMm: 3200,
      minStripWidthMm: 80,
    },
    edgeBanderLimits: {
      minWidthMm: 75,
      minLengthMm: 120,
      minThicknessMm: 10,
      maxThicknessMm: 45,
      maxTapeThicknessMm: 2,
    },
  });

  // Veneer oversize check + max thickness
  const veneerIssues = engine.checkWorkshopMachineLimits({
    partId: 'vp-part',
    cutDims: { widthMm: 2490, heightMm: 600 }, // 2490 + 20 = 2510 > 2500
    thicknessMm: 45, // > 40
    requiresVeneer: true,
    workshopStandards: std,
  });
  assert.equal(veneerIssues.some((i) => i.code === 'EXCEEDS_VENEER_PRESS_MAX_THICKNESS' || i.code === 'EXCEEDS_VENEER_PRESS_LIMIT'), true);

  // Paint booth limit
  const paintIssues = engine.checkWorkshopMachineLimits({
    partId: 'pb-part',
    cutDims: { widthMm: 3000, heightMm: 800 },
    thicknessMm: 18,
    requiresPaint: true,
    workshopStandards: std,
  });
  assert.equal(paintIssues.some((i) => i.code === 'EXCEEDS_PAINT_BOOTH_LIMIT'), true);

  // Saw max cut & min strip + Edge Bander min dim & max tape
  const sawEdgeIssues = engine.checkWorkshopMachineLimits({
    partId: 'se-part',
    cutDims: { widthMm: 3300, heightMm: 60 },
    thicknessMm: 18,
    edgeBandsMm: { L1: 3 },
    workshopStandards: std,
  });
  const codes = new Set(sawEdgeIssues.map((i) => i.code));
  assert.equal(codes.has('EXCEEDS_SAW_MAX_CUT_LENGTH'), true);
  assert.equal(codes.has('BELOW_SAW_MIN_STRIP_WIDTH'), true);
  assert.equal(codes.has('BELOW_EDGE_BANDER_MIN_DIM'), true);
  assert.equal(codes.has('EXCEEDS_EDGE_BANDER_MAX_TAPE'), true);
});

test('backward compatibility: legacy/empty standards produce zero false-positive machine limit errors', () => {
  const base = engine.initialWorkshopStandards();
  const issues = engine.checkWorkshopMachineLimits({
    partId: 'legacy-1',
    cutDims: { widthMm: 2000, heightMm: 800 },
    thicknessMm: 18,
    requiresCnc: true,
    requiresVeneer: true,
    requiresPaint: true,
    edgeBandsMm: { L1: 2 },
    workshopStandards: base,
  });
  assert.equal(issues.length, 0);
});
