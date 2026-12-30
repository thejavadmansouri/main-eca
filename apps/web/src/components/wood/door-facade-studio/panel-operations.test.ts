import { expect, it } from 'vitest';
import { compileStudioDraftToOrderPlan, studioDraftSchema } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';
import { makePanel, panelBox, pasteRow } from './panel-layout';
import { boardOps, buildSurface, chordErrorMm, crown, outline, type PanelOperation } from './panel-operations';

const groove: PanelOperation = {
  kind: 'groove', id: 'arc', x: 100, y: 200, dx: 400, dy: 0,
  width: 20, rise: 100, through: false, depth: 6,
};
const pad: PanelOperation = { ...groove, id: 'pad', kind: 'pad', x: 100, y: 40, dx: 200, dy: 90, depth: 16 };
const cut: PanelOperation = { ...pad, id: 'cut', kind: 'pocket', x: 400, through: true };
const box = { x: 15, y: 60, widthMm: 700, heightMm: 400 };

it('samples the two sides of a constant width groove with bounded chord error', () => {
  expect(crown(groove)).toEqual({ x: 300, y: 300 });
  const points = outline(groove);
  expect(points.length).toBeGreaterThan(20);
  expect(points).toContainEqual({ xMm: 300, yMm: 310 });
  expect(points).toContainEqual({ xMm: 300, yMm: 290 });
  let area = 0;
  for (const [i, p] of points.entries()) {
    const q = points[(i+1) % points.length]!;
    area += (p.xMm*q.yMm - q.xMm*p.yMm)/2;
    if ((i+1) % (points.length/2) === 0) continue;
    const r = Math.hypot((p.xMm+q.xMm)/2-300, (p.yMm+q.yMm)/2-50);
    expect(Math.abs(r - (i < points.length/2 ? 240 : 260))).toBeLessThanOrEqual(chordErrorMm);
  }
  const volume = 6*20*250*4*Math.atan(0.5);
  expect(Math.abs(area*6-volume)/volume).toBeLessThan(0.001);
  expect(crown({ ...groove, rise: -100 }).y).toBe(100);
});

it('keeps blind, through and raised operations on the same panel through copy, reopen and nesting', () => {
  const operations = [groove, cut, pad];
  const result = buildSurface(operations, 700,400,16);
  expect(result.error).toBeUndefined();
  const row = makePanel(box);
  Object.assign(row.spec, result.spec);
  const draft = studioDraftSchema.parse({ ...createEmptyFreeEntryDraft('free-profile'), rows: [row] });
  const reopened = JSON.parse(JSON.stringify(draft));
  expect(panelBox(reopened.rows[0])).toEqual(box);
  expect(boardOps(pasteRow(draft,row))).toEqual(operations);
  const plan = compileStudioDraftToOrderPlan(reopened, { orderId: 'free-profile' });
  expect(plan.dfm.status).not.toEqual('BLOCKED');
  const parts = studioPlanToWizardNestingParts(plan).nestableRawParts;
  const host = parts.find(p => p.cncOps?.length)!;
  expect(host.cncOps).toContainEqual(expect.objectContaining({ opId: 'arc', vertices: outline(groove), depthMm: 6, through: false }));
  expect(host.cncOps).toContainEqual(expect.objectContaining({ opId: 'cut', depthMm: 16, through: true }));
  expect(parts.some(p => p.width === 200 && p.height === 90)).toBe(true);
  reopened.rows[0].spec.surface.faceFeatures[0].depthMm = 8;
  expect(panelBox(reopened.rows[0])).toBeNull();
});

it('rejects edge contact, failing web, overlapping operations and impossible curvature without altering the input', () => {
  for (const ops of [[{...groove, depth: 13}], [{...groove, rise: 220}], [{...cut,x:0}], [pad,{...cut,x:150}]]) {
    const saved = JSON.stringify(ops);
    expect(buildSurface(ops,700,400,16).error).toBeTruthy();
    expect(JSON.stringify(ops)).toEqual(saved);
  }
});
