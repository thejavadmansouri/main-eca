import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as engine from '@warehouse-os/wood-engine';

const require = createRequire(import.meta.url);

test('exact normalized color-code matching prevents A12 from matching A123 while preserving Persian color families', () => {
  const offcutA12 = {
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

  // Exact match succeeds
  const exact = engine.evaluateOffcutFit(offcutA12, {
    materialType: 'MDF A12',
    colorCode: 'a-12',
    thicknessMm: 16,
    lengthMm: 500,
    widthMm: 400,
  });
  assert.equal(exact.ok, true);

  // Prefix/substring trap: A12 MUST NOT match A123
  const prefixTrap = engine.evaluateOffcutFit(offcutA12, {
    materialType: 'MDF A123',
    colorCode: 'A123',
    thicknessMm: 16,
    lengthMm: 500,
    widthMm: 400,
  });
  assert.equal(prefixTrap.ok, false);
  assert.ok(prefixTrap.failedChecks.includes('colorCode'));

  assert.equal(engine.doesOffcutMatchMaterial(offcutA12, 'mat-a12', 'MDF A12 16mm', 16), true);
  assert.equal(engine.doesOffcutMatchMaterial(offcutA12, 'mat-a123', 'MDF A123 16mm', 16), false);

  // RAL normalization: RAL 7035 === RAL-7035, !== RAL 703
  const ralOffcut = { ...offcutA12, materialType: 'MDF RAL 7035', colorCode: 'RAL 7035' };
  assert.equal(engine.doesOffcutMatchMaterial(ralOffcut, 'ral', 'MDF RAL-7035 16mm', 16), true);
  assert.equal(engine.doesOffcutMatchMaterial(ralOffcut, 'ral', 'MDF RAL 703 16mm', 16), false);

  // Persian color-family fallback without conflicting decor code
  const whiteOffcut = {
    id: 'off-w101',
    barcode: 'OFC-W101',
    materialType: 'ام‌دی‌اف سفید صابونی',
    colorCode: 'W101',
    lengthMm: 1400,
    widthMm: 900,
    thicknessMm: 16.4,
    status: 'AVAILABLE',
  };
  assert.equal(engine.doesOffcutMatchMaterial(whiteOffcut, 'custom_generic', 'MDF سفید ۱۶ میل', 16), true);
  assert.equal(engine.doesOffcutMatchMaterial(whiteOffcut, 'custom_generic', 'ام‌دی‌اف W101', 16), true);
  assert.equal(engine.doesOffcutMatchMaterial(whiteOffcut, 'custom_generic', 'MDF سفید W202 ۱۶ میل', 16), false);
  assert.equal(engine.doesOffcutMatchMaterial(whiteOffcut, 'white_16', 'MDF طوسی مات ۱۶ میل', 16), false);

  // Explicit colorCode conflict rejects even if materialType string matches
  const explicitColorConflict = engine.evaluateOffcutFit(
    { ...whiteOffcut, materialType: 'MDF سفید صابونی ۱۶ میل', colorCode: 'سفید صابونی' },
    { materialType: 'MDF سفید صابونی ۱۶ میل', colorCode: 'گردویی', thicknessMm: 16, lengthMm: 500, widthMm: 400 },
  );
  assert.equal(explicitColorConflict.ok, false);
  assert.ok(explicitColorConflict.failedChecks.includes('colorCode'));
});

test('core material separation strictly prevents particleboard from matching structural MDF', () => {
  const particleboard = {
    id: 'off-pb',
    barcode: 'OFC-PB',
    materialType: 'نئوپان ملامینه سفید',
    colorCode: 'سفید',
    coreMaterial: 'PARTICLEBOARD',
    lengthMm: 1200,
    widthMm: 600,
    thicknessMm: 16,
    status: 'AVAILABLE',
  };

  const fit = engine.evaluateOffcutFit(particleboard, {
    materialType: 'MDF سفید',
    coreMaterial: 'STRUCTURAL_MDF',
    colorCode: 'سفید',
    thicknessMm: 16,
    lengthMm: 500,
    widthMm: 400,
  });
  assert.equal(fit.ok, false);
  assert.ok(fit.failedChecks.includes('coreMaterial'));
  assert.equal(
    engine.doesOffcutMatchMaterial(particleboard, 'white_16', 'MDF سفید ۱۶ میل', 16, {
      coreMaterial: 'STRUCTURAL_MDF',
    }),
    false,
  );
});

test('3 independent roles: VISIBLE_FACADE, HIDDEN_SUBSTRUCTURE, and LAMINATION_CORE', () => {
  const walnutMdf = {
    id: 'off-walnut',
    barcode: 'OFC-WAL',
    materialType: 'MDF گردویی',
    colorCode: 'گردویی',
    coreMaterial: 'MDF',
    grainDirection: 'WIDTHWISE',
    isBendable: false,
    lengthMm: 1200,
    widthMm: 600,
    thicknessMm: 18,
    status: 'AVAILABLE',
  };

  // VISIBLE_FACADE rejects color + grain mismatch
  const visible = engine.evaluateOffcutFit(walnutMdf, {
    role: 'VISIBLE_FACADE',
    materialType: 'MDF سفید',
    coreMaterial: 'STRUCTURAL_MDF',
    colorCode: 'سفید',
    grainDirection: 'LENGTHWISE',
    thicknessMm: 18,
    lengthMm: 500,
    widthMm: 400,
  });
  assert.equal(visible.ok, false);
  assert.ok(visible.failedChecks.includes('colorCode'));
  assert.ok(visible.failedChecks.includes('grainDirection'));

  // HIDDEN_SUBSTRUCTURE allows color/grain mismatch when structural core + thickness match
  const hidden = engine.evaluateOffcutFit(walnutMdf, {
    role: 'HIDDEN_SUBSTRUCTURE',
    materialType: 'MDF خام',
    coreMaterial: 'STRUCTURAL_MDF',
    colorCode: 'سفید',
    grainDirection: 'LENGTHWISE',
    thicknessMm: 18,
    lengthMm: 500,
    widthMm: 400,
  });
  assert.equal(hidden.ok, true);
  assert.equal(
    engine.doesOffcutMatchMaterial(walnutMdf, 'raw_mdf_18', 'MDF خام ۱۸ میل', 18, {
      role: 'HIDDEN_SUBSTRUCTURE',
      coreMaterial: 'STRUCTURAL_MDF',
    }),
    true,
  );

  // HIDDEN_SUBSTRUCTURE still rejects particleboard when structural MDF is needed
  const pbHidden = engine.evaluateOffcutFit(
    { ...walnutMdf, materialType: 'نئوپان گردویی', coreMaterial: 'PARTICLEBOARD' },
    {
      role: 'HIDDEN_SUBSTRUCTURE',
      coreMaterial: 'STRUCTURAL_MDF',
      thicknessMm: 18,
      lengthMm: 500,
      widthMm: 400,
    },
  );
  assert.equal(pbHidden.ok, false);
  assert.ok(pbHidden.failedChecks.includes('coreMaterial'));

  // LAMINATION_CORE rejects rigid cores and accepts bendable cores
  const rigidCore = engine.evaluateOffcutFit(walnutMdf, {
    role: 'LAMINATION_CORE',
    coreMaterial: 'STRUCTURAL_MDF',
    thicknessMm: 18,
    lengthMm: 500,
    widthMm: 400,
  });
  assert.equal(rigidCore.ok, false);
  assert.ok(rigidCore.failedChecks.includes('bendability'));

  const bendableCore = engine.evaluateOffcutFit(
    { ...walnutMdf, thicknessMm: 3, isBendable: true },
    {
      role: 'LAMINATION_CORE',
      coreMaterial: 'STRUCTURAL_MDF',
      thicknessMm: 3,
      lengthMm: 500,
      widthMm: 400,
    },
  );
  assert.equal(bendableCore.ok, true);
});

test('thickness verification rejects UNVERIFIED / missing thickness and enforces requireCaliperVerified', () => {
  const unverified = {
    id: 'off-unv',
    barcode: 'OFC-UNV',
    materialType: 'MDF سفید',
    colorCode: 'سفید',
    coreMaterial: 'MDF',
    measurementStatus: 'UNVERIFIED',
    nominalThicknessMm: 16,
    measuredThicknessMm: null,
    thicknessMm: null,
    lengthMm: 1200,
    widthMm: 600,
    status: 'AVAILABLE',
  };
  const unvRes = engine.evaluateOffcutFit(unverified, {
    materialType: 'MDF سفید',
    colorCode: 'سفید',
    thicknessMm: 16,
    lengthMm: 500,
    widthMm: 400,
  });
  assert.equal(unvRes.ok, false);
  assert.ok(unvRes.failedChecks.includes('thickness'));
  assert.equal(engine.doesOffcutMatchMaterial(unverified, 'white_16', 'MDF سفید ۱۶ میل', 16), false);

  // Absent thickness fields altogether -> UNVERIFIED -> rejected (never silently 16mm)
  const missingThickness = {
    id: 'off-missing',
    barcode: 'OFC-MISS',
    materialType: 'MDF سفید',
    colorCode: 'سفید',
    lengthMm: 1200,
    widthMm: 600,
    status: 'AVAILABLE',
  };
  assert.equal(engine.resolveOffcutThickness(missingThickness).measurementStatus, 'UNVERIFIED');
  assert.equal(engine.doesOffcutMatchMaterial(missingThickness, 'white_16', 'MDF سفید ۱۶ میل', 16), false);

  // Legacy numeric thicknessMm resolves as NOMINAL_ONLY
  const legacyNominal = {
    id: 'off-nom',
    barcode: 'OFC-NOM',
    materialType: 'MDF سفید',
    colorCode: 'سفید',
    thicknessMm: 18,
    lengthMm: 1200,
    widthMm: 600,
    status: 'AVAILABLE',
  };
  assert.equal(engine.resolveOffcutThickness(legacyNominal).measurementStatus, 'NOMINAL_ONLY');
  // Passes general matching, fails precision CNC caliper check
  assert.equal(
    engine.evaluateOffcutFit(legacyNominal, {
      materialType: 'MDF سفید',
      colorCode: 'سفید',
      thicknessMm: 18,
      lengthMm: 500,
      widthMm: 400,
    }).ok,
    true,
  );
  const precisionFail = engine.evaluateOffcutFit(legacyNominal, {
    materialType: 'MDF سفید',
    colorCode: 'سفید',
    thicknessMm: 18,
    requireCaliperVerified: true,
    lengthMm: 500,
    widthMm: 400,
  });
  assert.equal(precisionFail.ok, false);
  assert.ok(precisionFail.failedChecks.includes('thickness'));

  const caliperVerified = {
    ...legacyNominal,
    measurementStatus: 'CALIPER_VERIFIED',
    nominalThicknessMm: 18,
    measuredThicknessMm: 17.9,
  };
  const precisionPass = engine.evaluateOffcutFit(caliperVerified, {
    materialType: 'MDF سفید',
    colorCode: 'سفید',
    thicknessMm: 18,
    requireCaliperVerified: true,
    lengthMm: 500,
    widthMm: 400,
  });
  assert.equal(precisionPass.ok, true);
  assert.equal(precisionPass.resolvedThickness.effectiveThicknessMm, 17.9);
});

test('rotation, clearance, and ESM/CJS parity', () => {
  const cjsEngine = require('../dist/cjs/index.js');
  const offcut = {
    id: 'off-rot',
    barcode: 'OFC-ROT',
    materialType: 'MDF سفید',
    colorCode: 'سفید',
    grainDirection: 'NONE',
    thicknessMm: 16,
    lengthMm: 1000,
    widthMm: 600,
    status: 'AVAILABLE',
  };
  const req = {
    materialType: 'MDF سفید',
    colorCode: 'سفید',
    grainDirection: 'NONE',
    thicknessMm: 16,
    lengthMm: 580,
    widthMm: 980,
    clearanceMm: 10,
  };
  const esmRes = engine.evaluateOffcutFit(offcut, req);
  const cjsRes = cjsEngine.evaluateOffcutFit(offcut, req);
  assert.equal(esmRes.ok, true);
  assert.equal(esmRes.fitsRegular, false);
  assert.equal(esmRes.fitsRotated, true);
  assert.equal(esmRes.rotated, true);
  assert.deepEqual(cjsRes, esmRes);
  assert.equal(
    cjsEngine.doesOffcutMatchMaterial(offcut, 'white_16', 'MDF سفید ۱۶ میل', 16),
    engine.doesOffcutMatchMaterial(offcut, 'white_16', 'MDF سفید ۱۶ میل', 16),
  );
});
