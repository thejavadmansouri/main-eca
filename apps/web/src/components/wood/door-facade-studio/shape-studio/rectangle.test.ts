import {expect,it} from 'vitest';
import {evalPolyarcSegment} from '@warehouse-os/wood-engine';
import {useShapeStudioStore as store} from './shape-studio-store';
import {roundRectangle} from './rectangle';

it('rounds all corners with equal physical radii in a single document edit',()=>{
  store.getState().addNewTab();
  const active=()=>store.getState().tabs.find(t=>t.doc.id===store.getState().activeTabId)!;
  const original=active().doc.canvasGeom;
  for(const radius of [0,-1,Infinity,NaN,99999]) store.getState().roundCanvasRectangle(radius);
  expect(active().doc.canvasGeom).toBe(original);
  store.getState().roundCanvasRectangle(20);
  const g=active().doc.canvasGeom;
  expect(g.nodes).toHaveLength(8);
  expect(g.segments.filter(s=>s.bulge)).toHaveLength(4);
  for(const i of [0,2,4,6]) {
    const arc=evalPolyarcSegment(g.nodes[i]!,g.nodes[i+1]!,g.segments[i]!.bulge);
    expect(arc.radiusMm).toBeCloseTo(20,4);
  }
  expect(roundRectangle(g,20)).toBeNull();
  store.getState().undo();
  expect(active().doc.canvasGeom).toEqual(original);
  store.getState().redo();
  expect(active().doc.canvasGeom).toEqual(g);
});
