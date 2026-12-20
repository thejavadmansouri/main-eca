import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '@warehouse-os/wood-engine';

const ASYM_SETTINGS = {
  leftWallThicknessMm: 32,
  rightWallThicknessMm: 25,
  topPanelThicknessMm: 36,
  bottomPanelThicknessMm: 22,
  backPanelThicknessMm: 8,
};

test('Gate 2 Regression (Bug 2A): Asymmetric top/bottom thicknesses must not cause BACK panel to overlap TOP or BOTTOM in KS12/KS13/KS11', () => {
  for (const code of ['KS11', 'KS12', 'KS13']) {
    const row = engine.buildKardoSampleRow(code, `asym-back-${code}`);
    const solved = engine.solveParametricAssembly(row.spec, {
      projectSettings: ASYM_SETTINGS,
      checkCollisions: true,
    });

    const top = solved.parts.find(p => p.semanticRole === 'TOP');
    const bottom = solved.parts.find(p => p.semanticRole === 'BOTTOM');
    const backs = solved.parts.filter(p => p.semanticRole === 'BACK');

    assert.ok(top && bottom && backs.length > 0, `${code}: missing TOP/BOTTOM/BACK parts`);

    const topBottomEdgeY = top.localTransformMm.yMm - top.dimsMm.thicknessMm / 2;
    const bottomTopEdgeY = bottom.localTransformMm.yMm + bottom.dimsMm.thicknessMm / 2;

    for (const back of backs) {
      const backMinY = back.localTransformMm.yMm - back.dimsMm.heightMm / 2;
      const backMaxY = back.localTransformMm.yMm + back.dimsMm.heightMm / 2;

      assert.ok(
        backMaxY <= topBottomEdgeY + 0.01,
        `${code} ${back.partId} top edge (${backMaxY}mm) penetrates TOP bottom edge (${topBottomEdgeY}mm)`,
      );
      assert.ok(
        backMinY >= bottomTopEdgeY - 0.01,
        `${code} ${back.partId} bottom edge (${backMinY}mm) penetrates BOTTOM top edge (${bottomTopEdgeY}mm)`,
      );
    }

    const backTopBotCollisions = solved.issues.filter(
      i =>
        i.code === 'PART_COLLISION' &&
        (i.message.includes('سقف بدنه') || i.message.includes('کف بدنه')) &&
        i.message.includes('پشتی'),
    );
    assert.equal(
      backTopBotCollisions.length,
      0,
      `${code}: unexpected TOP/BOTTOM vs BACK PART_COLLISION: ${backTopBotCollisions.map(i => i.message).join('; ')}`,
    );
  }
});

test('Gate 2 Regression (Bug 2B): KS12 innerSpanMm.widthMm must account for curved/volumetric wall occupiedWidthMm (1750mm, not 2143mm)', () => {
  const ks12 = engine.buildKardoSampleRow('KS12', 'ks12-innerspan');
  const solved = engine.solveParametricAssembly(ks12.spec, {
    projectSettings: ASYM_SETTINGS,
  });

  const top = solved.parts.find(p => p.semanticRole === 'TOP');
  assert.ok(top);
  assert.equal(top.computedFinishedDimsMm.widthMm, 1750);
  assert.equal(
    solved.innerSpanMm.widthMm,
    1750,
    `Expected innerSpanMm.widthMm = 1750 (2200 - 200 curved - 250 volumetric), got ${solved.innerSpanMm.widthMm}`,
  );
});
