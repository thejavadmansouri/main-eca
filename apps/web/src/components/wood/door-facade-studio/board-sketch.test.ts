import { describe, expect, it } from 'vitest';
import { studioDraftSchema } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { createStudioStore } from './studio-store';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';
import { boardOps, chordErrorMm, outline } from './panel-operations';
import { combinePanels, sketchPanel } from './panel-boolean';
import { makePanel, panelBox } from './panel-layout';
import { distance, sketchOutline, suggestSketch, validSketch } from './board-sketch';

const a = {x:100,y:100}, b = {x:300,y:100};
const host = makePanel({x:0,y:0,widthMm:600,heightMm:400});
const draft = {...createEmptyFreeEntryDraft('board-shapes'),rows:[host]};
const center = {x:300,y:200};

describe('Drawing shapes',()=>{
  it('subtracts a circular through cut without replacing it by its bounding box',()=>{
    const disc=sketchPanel(sketchOutline('circle',center,{x:450,y:200},0),'circle',host)!;
    expect(panelBox(disc)).toEqual({x:150,y:50,widthMm:300,heightMm:300});
    const result=combinePanels(draft,host,disc,'difference');
    expect(result.error).toBeUndefined();
    const cut=boardOps(result.rows[0]!)![0]!;
    expect(cut).toMatchObject({through:true,x:150,y:50,dx:300,dy:300});
    const ring=outline(cut);
    for (const [i,p] of ring.entries()) {
      const q=ring[(i+1)%ring.length]!;
      expect(Math.abs(Math.hypot(p.xMm-300,p.yMm-200)-150)).toBeLessThan(0.001);
      expect(150-Math.hypot((p.xMm+q.xMm)/2-300,(p.yMm+q.yMm)/2-200)).toBeLessThan(chordErrorMm);
    }
    const state=createStudioStore(draft).getState;
    expect(state().replaceBoardPanels(state().draft.rows,result.rows)).toBe(true);
    const nest=()=>studioPlanToWizardNestingParts(state().compiledPlan).nestableRawParts;
    const parts=nest();
    expect(JSON.stringify(parts)).toContain('CUSTOM_POLYGON');
    state().undo();
    expect(state().draft.rows).toEqual(draft.rows);
    state().redo();
    state().loadDraft(studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft))));
    expect(nest()).toEqual(parts);
    expect(boardOps(state().draft.rows[0]!)).toEqual([cut]);
  });

  it('supports an ellipse, a half circle, a square and a regular polygon',()=>{
    const end = {x:350,y:170};
    const box = (kind:'ellipse'|'semicircle'|'square') =>
      panelBox(sketchPanel(sketchOutline(kind,a,kind==='semicircle'?b:end,0),kind)!);
    expect(box('ellipse')).toMatchObject({widthMm:250,heightMm:70});
    expect(box('semicircle')).toEqual({x:-100,y:-100,widthMm:400,heightMm:200});
    expect(box('square')).toMatchObject({widthMm:250,heightMm:250});
    for (const n of [3,5,7,32]) {
      const p=sketchOutline('polygon',a,b,n);
      expect(p.length).toBe(n);
      expect(p.every(v=>Math.abs(distance(v,a)-200)<0.0001)).toBe(true);
      expect(sketchPanel(p,'polygon')).toBeTruthy();
    }
  });

  it('keeps the draft unchanged for invalid inputs',()=>{
    const before=JSON.stringify(draft);
    expect(sketchOutline('polygon',a,b,2)).toEqual([]);
    expect(sketchOutline('circle',a,a,0)).toEqual([]);
    const crossed=[a,{x:300,y:300},b,{x:100,y:250}];
    expect(validSketch(crossed)).toBe(false);
    expect(sketchPanel(crossed,'crossing',host)).toBeNull();
    expect(suggestSketch(crossed)).toEqual([]);
    expect(JSON.stringify(draft)).toBe(before);
  });
});

describe('Completion suggestions',()=>{
  it('recognizes a rectangle and keeps triangle closure as an alternative',()=>{
    const points=[a,b,{x:300,y:230}];
    const choices=suggestSketch(points);
    expect(choices[0]?.points).toEqual([...points,{x:100,y:230}]);
    expect(choices[1]?.points).toEqual(points);
    expect(points.length).toBe(3);
    expect(suggestSketch([a])).toEqual([]);
    expect(suggestSketch([a,b]).map(o=>o.points.length)).toEqual([3,4,6]);
  });
  it('proposes a right-angle correction without overwriting the original corners',()=>{
    const points=[a,b,{x:307,y:230}];
    const choices=suggestSketch(points);
    expect(choices.find(o=>o.id==='rectify')?.points[2]).toEqual({x:300,y:230});
    expect(choices.find(o=>o.id==='fourth')?.points[2]).toEqual(points[2]);
    expect(choices.find(o=>o.id==='close')?.points).toEqual(points);
    expect(sketchOutline('diamond',a,{x:300,y:200},0)[0]).toEqual({x:200,y:100});
  });
  it('completes a repeated turn in either direction, retaining the measured vertices',()=>{
    for(const sign of [1,-1]){
      const points=[a,b,{x:400,y:100+sign*170}];
      const proposal=suggestSketch(points)[0]!;
      expect(proposal.id).toBe('regular-6');
      expect(proposal.points.slice(0,3)).toEqual(points);
      expect(proposal.points.length).toBe(6);
    }
  });
});
