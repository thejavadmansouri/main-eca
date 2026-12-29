import { expect, it } from 'vitest';
import { CABINET_SHAPES_LIBRARY, scalePolyarcToBox, exportShapeDocumentDxf } from '@warehouse-os/wood-engine';
import { parseFreeformDxf } from './freeform-nesting';

it('keeps the stretched arch in the actual Shape Studio to Freeform round trip', () => {
  const arch = CABINET_SHAPES_LIBRARY.find(s => s.id === 'arch_semi')!;
  const dxf = exportShapeDocumentDxf({
    id: 'm0', titleFa: 'قوس', kind: 'SHAPE_CANVAS', widthMm: 1100,
    heightMm: 700, depthMm: 18, fixedOverallWidth: true, lockLeftCabinet: false,
    lockRightCabinet: false, canvasShapeName: arch.nameFa,
    canvasGeom: scalePolyarcToBox(arch.geom, 1100, 700), layers: [],
  });
  expect(dxf).toContain('\n42\n');
  const parts = parseFreeformDxf(dxf);
  expect(parts).toHaveLength(1);
  const vertices = parts[0]!.vertices!;
  expect(vertices.length).toBeGreaterThan(4);
  for (const [axis, expected] of [['x',1100],['y',700]] as const) {
    const values = vertices.map(p=>p[axis]);
    expect(Math.abs(Math.max(...values)-Math.min(...values)-expected)).toBeLessThan(0.1);
  }
});
it('refuses unknown curve entities and non-mm drawings before nesting', () => {
  expect(()=>parseFreeformDxf('0\nSECTION\n2\nENTITIES\n0\nSPLINE')).toThrow();
  expect(()=>parseFreeformDxf('9\n$INSUNITS\n70\n1')).toThrow();
});

it('retains both signed semicircles and rejects an open path', () => {
  const dxf = '0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n70\n1\n10\n0\n20\n0\n42\n1\n10\n100\n20\n0\n42\n1\n0\nENDSEC';
  const circle = parseFreeformDxf(dxf)[0]!.vertices!;
  expect(Math.max(...circle.map(p => p.y))).toBeCloseTo(100, 1);
  expect(() => parseFreeformDxf(dxf.replace('70\n1', '70\n0'))).toThrow();
  expect(() => parseFreeformDxf(dxf.replace('70\n1', '8\nOP_SUBTRACT'))).toThrow();
});
