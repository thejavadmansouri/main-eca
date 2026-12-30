import test from 'node:test';
import assert from 'node:assert/strict';
import { CABINET_SHAPES_LIBRARY, computePolyarcBounds, scalePolyarcToBox,
  packPartsOntoSheets, packCanonicalNestingParts } from '@warehouse-os/wood-engine';

for (const [w,h] of [[1100,700],[700,1100],[700,700],[1600,700]]) {
  test('M0 fit all preset contours to ' + w + 'x' + h, () => {
    for (const {id, geom} of CABINET_SHAPES_LIBRARY) {
      const original = structuredClone(geom);
      const fitted = scalePolyarcToBox(geom,w,h);
      assert.deepEqual(geom, original);
      const box = computePolyarcBounds(fitted);
      assert.ok(Math.abs(box.widthMm-w) < .05 && Math.abs(box.heightMm-h) < .05,id);
      if (id === 'arch_semi') assert.ok(fitted.segments.some(s=>s.bulge < 0));
    }
  });
}
const sheet = {widthMm:220,heightMm:110,kerfMm:4};
const part = {partId:'a',widthMm:100,heightMm:100,materialId:'MDF',thicknessMm:18,quantity:1};
test('M0 invalid sheet and part inputs fail before expansion',()=>{
  for (const value of [0,-50,Infinity,NaN,0.0001]) {
    for(const field of ['heightMm','widthMm','thicknessMm','quantity']) {
      assert.throws(()=>packPartsOntoSheets([{...part,[field]:value}],sheet),RangeError);
    }
  }
  assert.throws(()=>packPartsOntoSheets([{...part,quantity:1.5}],sheet),RangeError);
  for (const patch of [{kerfMm:-5},{marginMm:-1},{heightMm:Infinity},{kerfMm:NaN}]) {
    assert.throws(()=>packPartsOntoSheets([part],{...sheet,...patch}),RangeError);
  }
});
test('M0 require uniform material and thickness including canonical adapter',()=>{
  for (const patch of [{materialId:'HDF'},{thicknessMm:3}]) {
    const parts = [part,{...part,...patch,partId:'b'}];
    assert.throws(()=>packPartsOntoSheets(parts,sheet),RangeError);
    assert.throws(()=>packCanonicalNestingParts(parts.map(p=>({...p,cutDims:p})),sheet),RangeError);
  }
  const out = packPartsOntoSheets([{...part,quantity:2}],sheet);
  assert.deepEqual(out.sheets[0].placements.map(p=>p.xMm),[0,104]);
});
