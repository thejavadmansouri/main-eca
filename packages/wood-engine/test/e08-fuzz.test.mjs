import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '@warehouse-os/wood-engine';

const SEED = 20261215;

function mulberry32(seed) {
  let t = seed >>> 0;
  return function next() {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

test('E08: Seeded reproducible fuzz test (>=100 valid dim/thickness combos + invalid combos + shrink/restore)', () => {
  const rand = mulberry32(SEED);
  const thicknesses = [16, 18, 25, 32, 36];

  for (let i = 0; i < 120; i++) {
    const tL = thicknesses[Math.floor(rand() * thicknesses.length)];
    const tR = thicknesses[Math.floor(rand() * thicknesses.length)];
    const tTop = thicknesses[Math.floor(rand() * thicknesses.length)];
    const tBot = thicknesses[Math.floor(rand() * thicknesses.length)];
    const clearance = Math.floor(rand() * 5); // 0..4mm per side
    const lengthMm = Math.round(400 + rand() * 2000);
    const depthMm = Math.round(300 + rand() * 600);
    const heightMm = Math.round(400 + rand() * 2000);
    const shelfCount = 1 + Math.floor(rand() * 3);

    const spec = engine.createCarcassAssemblySpec({
      lengthMm,
      depthMm,
      heightMm,
      leftWallThicknessMm: tL,
      rightWallThicknessMm: tR,
      topPanelThicknessMm: tTop,
      bottomPanelThicknessMm: tBot,
      shelfThicknessMm: 18,
      shelfCount,
      shelfClearancePerSideMm: clearance,
    });

    const solved = engine.solveParametricAssembly(spec);
    assert.equal(solved.status, 'OK', `Seeded combo #${i} failed: ${JSON.stringify(solved.issues)}`);

    const leftP = solved.parts.find(p => p.partId === 'part-side-left');
    const rightP = solved.parts.find(p => p.partId === 'part-side-right');
    const shelf1 = solved.parts.find(p => p.partId === 'part-shelf-1');

    const totalCheck =
      leftP.effectiveThicknessMm +
      rightP.effectiveThicknessMm +
      2 * clearance +
      shelf1.computedFinishedDimsMm.widthMm;

    assert.ok(
      Math.abs(totalCheck - lengthMm) <= 0.01,
      `Combo #${i}: ${leftP.effectiveThicknessMm} + ${rightP.effectiveThicknessMm} + 2*${clearance} + ${shelf1.computedFinishedDimsMm.widthMm} !== ${lengthMm}`,
    );

    // Shrink then restore initial geometry
    const shrunkSpec = {
      ...spec,
      overallDimsMm: { ...spec.overallDimsMm, lengthMm: Math.max(200, lengthMm - 150) },
    };
    const shrunk = engine.solveParametricAssembly(shrunkSpec);
    assert.equal(shrunk.status, 'OK');

    const restored = engine.solveParametricAssembly({
      ...shrunk.spec,
      overallDimsMm: { ...shrunk.spec.overallDimsMm, lengthMm },
    });
    assert.equal(restored.status, 'OK');
    const restoredShelf = restored.parts.find(p => p.partId === 'part-shelf-1');
    assert.ok(
      Math.abs(restoredShelf.computedFinishedDimsMm.widthMm - shelf1.computedFinishedDimsMm.widthMm) <= 0.01,
      `Combo #${i}: shrink/restore did not recover original shelf width`,
    );
  }

  // Invalid combinations where walls + clearances exceed total length -> BLOCKED
  const invalidCombos = [
    { lengthMm: 50, tL: 32, tR: 32, clearance: 0 },
    { lengthMm: 100, tL: 36, tR: 36, clearance: 15 },
    { lengthMm: 20, tL: 18, tR: 18, clearance: 0 },
  ];
  for (const inv of invalidCombos) {
    const spec = engine.createCarcassAssemblySpec({
      lengthMm: inv.lengthMm,
      depthMm: 400,
      heightMm: 700,
      leftWallThicknessMm: inv.tL,
      rightWallThicknessMm: inv.tR,
      shelfCount: 1,
      shelfClearancePerSideMm: inv.clearance,
    });
    const res = engine.solveParametricAssembly(spec);
    assert.equal(res.status, 'BLOCKED', `Invalid combo ${JSON.stringify(inv)} should be BLOCKED`);
    assert.ok(res.issues.some(iss => iss.code === 'NEGATIVE_OR_ZERO_DIMENSION'));
  }
});
