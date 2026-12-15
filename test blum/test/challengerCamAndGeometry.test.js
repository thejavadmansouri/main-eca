import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

import { generateSheetGcodeString } from '../src/utils/exportNestingGcode.js';
import { generateHelicalRamp } from '../src/utils/helicalRamp.js';
import { generateCabinetSideDxfString } from '../src/utils/exportDxf.js';
import { buildUnitFromTemplate } from '../src/utils/unitTemplateEngine.js';
import { applyEdgeDeduction } from '../src/utils/applyEdgeDeduction.js';
import { calculateCabinetParts } from '../src/utils/cutlistCalculator.js';
import { doesOffcutMatchPart } from '../src/utils/offcutInventory.js';

test('CHALLENGE-1 [CAM/GCode]: G41 (left comp) must not traverse outer contour CCW (which cuts INSIDE part boundary)', () => {
  const sheet = {
    width: 1220,
    height: 2440,
    sheetNumber: 1,
    parts: [{ name: 'OuterPart', x: 100, y: 100, width: 400, height: 300, thickness: 18 }],
  };
  const gcode = generateSheetGcodeString(sheet, 'MDF', {
    profileId: 'mach3',
    bitDiameter: 6,
    useControllerComp: true,
    rampType: 'none',
  });

  // With G41 (left compensation) and CCW traversal (100,2040)->(500,2040)->(500,2340)->(100,2340),
  // left of travel is INSIDE the rectangle, undersizing the cut part by 6mm.
  // Outside compensation requires either G42 on CCW or CW traversal with G41.
  const hasG41 = /\bG41\b/.test(gcode);
  const firstSegmentIdx = gcode.indexOf('G1 X500.000 Y2040.000');
  const secondSegmentIdx = gcode.indexOf('G1 X500.000 Y2340.000');
  const isCcw = firstSegmentIdx !== -1 && secondSegmentIdx !== -1 && firstSegmentIdx < secondSegmentIdx;

  assert.equal(hasG41 && isCncTraversalCcw(isCcw), false, 'G41 on CCW outer contour cuts inside part perimeter');
});

function isCncTraversalCcw(flag) {
  return flag;
}

test('CHALLENGE-2 [CAM/HelicalRamp]: rampAngle=0 must not cause unbounded infinite loop / OOM crash', () => {
  const probeScript = `
    import { generateHelicalRamp } from './src/utils/helicalRamp.js';
    const out = generateHelicalRamp({ x: 0, y: 0, zTarget: -18, zSafe: 8, toolDiameter: 6, rampAngle: 0 });
    console.log(out.length);
  `;
  let failed = false;
  try {
    execFileSync(process.execPath, ['--max-old-space-size=32', '--input-type=module', '-e', probeScript], {
      cwd: process.cwd(),
      timeout: 5000,
      stdio: 'pipe',
    });
  } catch {
    failed = true;
  }
  assert.equal(failed, false, 'generateHelicalRamp({ rampAngle: 0 }) crashed or timed out with infinite loop');
});

test('CHALLENGE-3 [CAM/HelicalRamp]: helical ramp entry should spiral down continuously without gouging part corner', () => {
  const lines = generateHelicalRamp({
    x: 100,
    y: 100,
    zTarget: -18,
    zSafe: 8,
    toolDiameter: 6,
    rampAngle: 5,
  });
  // G3 moves should interpolate Z helically rather than plunging vertically before flat circles
  const g3Lines = lines.filter((l) => l.startsWith('G3 '));
  assert.ok(g3Lines.length >= 1);
  assert.ok(g3Lines.every((l) => /\bZ-?[\d.]+/.test(l)), 'Helical G3 arc must include Z interpolation');
});

test('CHALLENGE-4 [Geometry/EdgeDeduction]: unitTemplateEngine Gables must band top+bottom+front (not both front & back L+R)', () => {
  const unit = buildUnitFromTemplate('ut_base_standard', {
    width: 600,
    height: 820,
    depth: 560,
    thickness: 18,
    plinthHeight: 100,
  });
  const gable = unit.parts.find((p) => p.name.includes('Gables'));
  assert.ok(gable);
  const [deducted] = applyEdgeDeduction([gable], { enabled: true, defaultThickness: 2 });

  // Gable finished dims: width=D=560, height=carcassH=720.
  // 3 banded edges = top (1mm), bottom (1mm), front (1mm) -> cut width=559, cut height=718.
  assert.equal(deducted.width, 559, 'Only front edge of depth D should be deducted');
  assert.equal(deducted.height, 718, 'Both top and bottom ends of carcassH should be deducted');
});

test('CHALLENGE-5 [Geometry/cutlistCalculator]: Deck/Shelves must deduct front PVC from D (not bottomW) and honor plinthHeight=0', () => {
  const calc = calculateCabinetParts({
    cabWidth: 800,
    cabHeight: 850,
    cabDepth: 560,
    cabThickness: 18,
    plinthHeight: 0,
    cabType: 'base',
    topConstruction: 'full_top',
    shelvesCount: 1,
  });

  const gable = calc.parts.find((p) => p.name.includes('Gables'));
  assert.equal(gable.length, 850, 'plinthHeight=0 should not fall back to 100mm');

  const deck = calc.parts.find((p) => p.name.includes('Deck') && !p.name.includes('Top'));
  const [deductedDeck] = applyEdgeDeduction([deck], { enabled: true });
  const bottomW = 800 - 2 * 18; // 764
  assert.equal(deductedDeck.width, bottomW, 'Deck span between gables (bottomW) must not shrink from front PVC');
  assert.equal(deductedDeck.height, 558, 'Front 2mm PVC must deduct from depth D (560 -> 558)');

  const sideDxf = generateCabinetSideDxfString({
    cabType: 'base',
    cabWidth: 600,
    cabHeight: 820,
    cabDepth: 560,
    plinthHeight: 0,
  });
  assert.ok(sideDxf.includes('820.000'), 'exportDxf generateCabinetSideDxfString should honor plinthHeight=0');
});

test('CHALLENGE-6 [Offcut/Grain]: doesOffcutMatchPart must reject LENGTHWISE offcut for WIDTHWISE part', () => {
  const offcutLengthwise = {
    id: 'o-len',
    width: 1000,
    height: 700,
    materialId: 'oak_18',
    thicknessMm: 18,
    grainDirection: 'LENGTHWISE',
  };
  const partWidthwise = {
    id: 'p-wid',
    width: 600,
    height: 500,
    materialId: 'oak_18',
    thickness: 18,
    grainDirection: 'WIDTHWISE',
  };
  assert.equal(
    doesOffcutMatchPart(offcutLengthwise, partWidthwise),
    false,
    'Orthogonal grain directions (LENGTHWISE vs WIDTHWISE) must not match',
  );
});

test('CHALLENGE-7 [CAM/GCode]: multi-hole G81 cycle must respect hole.depth and pocket large holes (d>=35mm)', () => {
  const sheet = {
    width: 1220,
    height: 2440,
    sheetNumber: 1,
    parts: [
      {
        name: 'HoodTopWithTwoDucts',
        x: 50,
        y: 50,
        width: 800,
        height: 400,
        thickness: 18,
        holes: [
          { x: 200, y: 200, d: 150, depth: 'عبور' },
          { x: 500, y: 200, d: 150, depth: 'عبور' },
        ],
      },
    ],
  };
  const gcode = generateSheetGcodeString(sheet, 'MDF', {
    profileId: 'mach3',
    bitDiameter: 6,
    useControllerComp: false,
    rampType: 'none',
  });
  // Large 150mm through-holes should use circular pocket/contour milling, not a 12.5mm-deep G81 peck drill
  assert.ok(!/G98 G81[^\n]*Z-12\.500/.test(gcode), '150mm through-cutouts must not be drilled as 12.5mm G81 cycles');
});
