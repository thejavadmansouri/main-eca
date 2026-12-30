import { describe, expect, it } from 'vitest';
import { studioDraftSchema, validPanelOutline, type StudioRow } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { makePanel, panelBox, panelAngle, resizeRotated, wrapDegrees, centerOf, turnPoint } from './panel-layout';
import { boardOps } from './panel-operations';
import { boardRegion, combinePanels, panelRegion, shapePanel } from './panel-boolean';
import { createStudioStore } from './studio-store';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';

const panel = (x: number, y: number, widthMm = 400, heightMm = 300) =>
  makePanel({ x, y, widthMm, heightMm });
const a = panel(0, 0);
const b = panel(200, 100);
const draft = { ...createEmptyFreeEntryDraft('boolean-board'), rows: [a, b] };

function area(row: StudioRow) {
  return panelRegion(row).reduce((sum, ring, i) => sum + (i ? -1 : 1) * Math.abs(
    ring.reduce((v, [x,y], j) => {
      const [u,w] = ring[(j+1) % ring.length]!;
      return v + x*w - y*u;
    }, 0) / 2), 0);
}

describe('Panel combinations', () => {
  it.each([
    ['union', 200000, 1, 0, 0],
    ['intersection', 40000, 1, 200, 100],
    ['difference', 80000, 1, 0, 0],
    ['reverse', 80000, 1, 200, 100],
    ['xor', 160000, 2, 0, 0],
  ] as const)('computes %s in board coordinates', (mode, total, count, x, y) => {
    const result = combinePanels(draft, a, b, mode);
    expect(result.error).toBeUndefined();
    expect(new Set(result.rows.map(r=>r.studioRowId)).size).toBe(count);
    expect(result.rows.reduce((n,r) => n+area(r),0)).toBe(total);
    expect(panelBox(result.rows[0]!)).toMatchObject({x, y});
  });

  it('retains real inner loops and keeps blind depth separate from through cuts', () => {
    const inner = panel(20, 30, 50, 80);
    const through = combinePanels(draft, a, inner, 'difference').rows[0]!;
    expect(area(through)).toBe(116000);
    expect(boardOps(through)?.[0]).toMatchObject({ through:true, x:20, y:190, dx:50, dy:80 });
    expect(combinePanels(draft, through, inner, 'intersection').rows).toEqual([]);
    const blind = combinePanels(draft, a, inner, 'pocket', {x:10,y:5}, 6).rows[0]!;
    expect(boardOps(blind)?.[0]).toMatchObject({through:false, depth:6, x:30, y:185});
    expect(combinePanels(draft, blind, b, 'union').error).toBeTruthy();
    for (const invalid of [0, -1, 50, NaN]) {
      expect(combinePanels(draft, a, inner, 'pocket', undefined, invalid).error).toBeTruthy();
    }
  });

  it('rejects empty intersections, invalid contours and incompatible stock without mutating sources', () => {
    const before = JSON.stringify(draft);
    expect(combinePanels(draft, a, b, 'intersection', {x:200,y:0}).rows).toEqual([]);
    expect(combinePanels(draft, a, {...b,spec:{...b.spec,thicknessMm:44}}, 'union').rows).toEqual([]);
    expect(validPanelOutline([{xMm:0,yMm:0},{xMm:4,yMm:3},{xMm:0,yMm:3},{xMm:3,yMm:0}],4,3)).toBe(false);
    expect(JSON.stringify(draft)).toBe(before);
  });

  it('converts an advanced arc into a closed cut at its physical size', () => {
    const normGeom = {closed:true, nodes:[{xMm:-0.5,yMm:0},{xMm:0.5,yMm:0}],
      segments:[{bulge:1},{bulge:1}]};
    const clip = {nameFa:'circle',sourceTabTitle:'test',widthMm:100,heightMm:100,normGeom};
    const disc = shapePanel(clip,{x:100,y:150})!;
    expect(panelBox(disc)).toEqual({x:50,y:100,widthMm:100,heightMm:100});
    expect(Math.abs(area(disc)-Math.PI*2500)).toBeLessThan(16);
    const result = combinePanels(draft,a,disc,'difference');
    expect(result.error).toBeUndefined();
    expect(area(result.rows[0]!)).toBeCloseTo(area(a)-area(disc),1);
    expect(shapePanel({...clip,normGeom:{...normGeom,closed:false}},{x:0,y:0})).toBeNull();
  });

  it('commits as one undo step and preserves the CNC outline on reopen', () => {
    const state = createStudioStore(draft).getState;
    const sources = state().draft.rows;
    const result = combinePanels(state().draft,sources[0]!,sources[1]!,'union');
    expect(state().replaceBoardPanels(sources,result.rows)).toBe(true);
    expect(state().replaceBoardPanels(sources,result.rows)).toBe(false);
    const nest = () => studioPlanToWizardNestingParts(state().compiledPlan).nestableRawParts;
    const parts = nest();
    expect(JSON.stringify(parts)).toContain('PANEL_OUTLINE');
    state().undo();
    expect(state().draft.rows).toEqual(sources);
    state().redo();
    state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft))));
    expect(nest()).toEqual(parts);
    expect(area(state().draft.rows[0]!)).toBe(200000);
  });
});

describe('Free board rotation', () => {
  const oriented = (row: StudioRow, angle: number) => ({
    ...row, spec:{...row.spec,boardRotationDeg:angle},
  });

  it('keeps a fixed center, and the opposite corner during resize', () => {
    const box = panelBox(a)!;
    expect(wrapDegrees(-22.75)).toBe(337.25);
    expect(wrapDegrees(720)).toBe(0);
    expect(boardRegion(oriented(a,90))[0]![0]).toEqual([50,50]);
    const anchor = {x:400,y:300};
    const fixed = turnPoint(anchor,centerOf(box),32.5);
    const next = resizeRotated(box,anchor,{x:-75,y:-26},32.5);
    const newCorner = turnPoint({x:next.x+next.widthMm,y:next.y+next.heightMm},centerOf(next),32.5);
    expect(newCorner.x).toBeCloseTo(fixed.x,6);
    expect(newCorner.y).toBeCloseTo(fixed.y,6);
  });

  it('projects the tool into a turned host and retains pocket depth and contour', () => {
    const host = oriented(a,30);
    const tool = panel(150,130,100,40);
    const cut = combinePanels(draft,host,tool,'pocket',undefined,6,75).rows[0]!;
    expect(panelAngle(cut)).toBe(30);
    const operation = boardOps(cut)![0]!;
    expect(operation.depth).toBe(6);
    expect(operation.dx).toBeCloseTo(140/Math.sqrt(2),2);
    expect(operation.dy).toBeCloseTo(140/Math.sqrt(2),2);
    const through = combinePanels(draft,host,tool,'difference',undefined,6,75).rows[0]!;
    expect(Math.abs(area(through)-116000)).toBeLessThan(0.15);
    const hole = boardRegion(through)[1]!;
    for (const [x,y] of boardRegion(oriented(tool,75))[0]!) {
      expect(hole.some(([u,v]) => Math.hypot(u-x,v-y)<0.005)).toBe(true);
    }
    expect(combinePanels(draft,host,tool,'union',undefined,6,NaN).rows).toEqual([]);
    expect(tool.spec.boardRotationDeg).toBeUndefined();
  });

  it('uses the selected B orientation for reverse cuts and preserves production dimensions on reopen', () => {
    const state = createStudioStore(draft).getState;
    const nest = () => studioPlanToWizardNestingParts(state().compiledPlan).nestableRawParts;
    const before = nest();
    state().updateRow(a.studioRowId,{spec:{boardRotationDeg:27.25}});
    expect(nest()).toEqual(before);
    state().undo();
    expect(panelAngle(state().draft.rows[0]!)).toBe(0);
    state().redo();
    state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft))));
    const turned = state().draft.rows[0]!;
    expect(panelAngle(turned)).toBe(27.25);
    expect(nest()).toEqual(before);
    const reversed = combinePanels(draft,turned,b,'reverse',undefined,6,60);
    expect(panelAngle(reversed.rows[0]!)).toBe(60);
    const overlap = combinePanels(draft,turned,b,'intersection',undefined,6,60);
    const total = [...reversed.rows,...overlap.rows].reduce((sum,r)=>sum+area(r),0);
    expect(Math.abs(total-area(b))).toBeLessThan(1);
  });
});
