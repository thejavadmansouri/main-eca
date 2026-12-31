import { expect, it } from 'vitest';
import { Box3, Object3D, Vector3 } from 'three';
import { studioDraftSchema } from '@warehouse-os/wood-engine';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { makePanel, pasteRow } from './panel-layout';
import { buildSurface, outline, type PanelOperation } from './panel-operations';
import { applyRowOptionPatch } from './row-option-helpers';
import { createStudioStore } from './studio-store';
import { studioPlanToWizardNestingParts } from './studio-wizard-adapter';
import { buildStudioScene, disposeThreeHierarchy } from './three-scene-builder';

it.each([
  ['SHELF', [700, 16, 400], [0, 1, 0], 'طبقه'],
  ['COUNTERTOP', [700, 16, 400], [0, 1, 0], 'صفحه رویی'],
  ['SIDE_LEFT', [16, 400, 700], [-1, 0, 0], 'دیواره چپ'],
  ['SIDE_RIGHT', [16, 400, 700], [1, 0, 0], 'دیواره راست'],
  ['DOOR', [700, 400, 16], [0, 0, 1], 'درب'],
] as const)('mounts %s in 3D without rotating the cut file or losing a blind groove', (role, size, normal, label) => {
  const piece = makePanel({ x: 25, y: 45, widthMm: 700, heightMm: 400 });
  const groove: PanelOperation = {
    kind: 'groove', id: 'arc', x: 100, y: 200, dx: 400, dy: 0,
    width: 20, rise: 100, through: false, depth: 6,
  };
  Object.assign(piece.spec, buildSurface([groove], 700, 400, 16).spec,
    { boardRotationDeg: 35, grainDirection: 'LENGTHWISE' });
  piece.label = 'A';
  piece.quantity = 2;
  const state = createStudioStore({ ...createEmptyFreeEntryDraft('roles'), rows: [piece] }).getState;
  const plan = () => state().compiledPlan;
  const part = () => plan().rows[0].bomItems[0];
  const original = part();
  const change = (value: string) => state().updateRow(piece.studioRowId, row =>
    applyRowOptionPatch(row, 'spec.productCategory', { state: 'VALUE', value }));
  change(role);
  const row = state().draft.rows[0];
  expect(row.spec.boardRotationDeg).toBe(35);
  expect(pasteRow(state().draft, row).spec.panelRole).toBe(row.spec.panelRole);
  expect(part()).toMatchObject({ partName: 'A · ' + label, quantity: 2, finishedDims: original.finishedDims,
    cutDims: original.cutDims, cncOps: original.cncOps, thicknessMm: 16, grainDirection: 'LENGTHWISE' });
  const placements = plan().rows[0].placements3D;
  expect(placements).toHaveLength(2);
  expect(placements[1].positionMm.x - placements[0].positionMm.x).toBe(size[0] + 40);
  expect(placements[0].grainAxis).toBe(normal[1] ? 'Z' : 'Y');
  const scene = buildStudioScene(plan(), { draft: state().draft });
  const node: Object3D = scene.rootGroup.getObjectByName(placements[0].pieceInstanceId)!;
  expect(node).toBeTruthy();
  const bounds = new Box3(new Vector3(-350,-200,-8), new Vector3(350,200,8));
  node.updateMatrix();
  bounds.applyMatrix4(node.matrix);
  expect(bounds.min.y).toBeCloseTo(0);
  const actual = bounds.getSize(new Vector3()).toArray();
  const direction = new Vector3(0,0,1).applyEuler(node.rotation).toArray();
  size.forEach((mm,i) => expect(actual[i]).toBeCloseTo(mm));
  normal.forEach((value,i) => expect(direction[i]).toBeCloseTo(value));
  disposeThreeHierarchy(scene.scene);
  const nesting = () => studioPlanToWizardNestingParts(plan()).nestableRawParts;
  const raw = nesting();
  expect(raw[0].cncOps).toContainEqual(expect.objectContaining({ opId: 'arc', depthMm: 6, through: false, vertices: outline(groove) }));
  change('PANEL');
  expect(state().draft.rows[0].spec.panelRole).toBeUndefined();
  expect(state().undo()).toBe(true);
  expect(nesting()).toEqual(raw);
  const parsed = studioDraftSchema.parse(JSON.parse(JSON.stringify(state().draft)));
  state().loadDraft(parsed);
  expect(plan().rows[0].placements3D).toEqual(placements);
  expect(nesting()).toEqual(raw);
  expect(applyRowOptionPatch(row, 'spec.productCategory', { state: 'VALUE', value: 'BAD' })).toBe(row);
});
