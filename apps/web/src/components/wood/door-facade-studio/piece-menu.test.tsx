import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createEmptyFreeEntryDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { makePanel } from './panel-layout';
import { useStudioStore } from './studio-store';
import { boardRef } from './piece-pair';
import { StudioContextMenu } from './StudioContextMenu';
import { createBoardBody, bodyDefaults } from './board-furniture';

const state = useStudioStore.getState;
afterEach(cleanup);

function panels() {
  const rows = [0,1,2].map(i => makePanel({x:600*i,y:0,widthMm:600,heightMm:400}));
  rows[0].spec.panelRole = 'SIDE_LEFT';
  rows[1].spec.panelRole = 'SHELF';
  state().loadDraft({...createEmptyFreeEntryDraft('menu'),rows});
  return rows.map(boardRef);
}
function menu(rowId:string,partKey='panel',partId?:string) {
  return <StudioContextMenu target={{rowId,partKey,partId,x:300,y:300,surface:'canvas-3d',faceId:null}} onClose={vi.fn()}/>;
}

it('limits the menu to the pieces under the pointer and can start a fresh pair from another panel', () => {
  const [wall,shelf,other] = panels();
  state().setSelectedParts([wall,shelf]);
  const {rerender} = render(menu(wall.rowId));
  expect(screen.getByTestId('pair-board-mate')).toBeTruthy();
  for (const name of ['pair-merge','ctx-cutout-sink','ctx-section-dimensions','ctx-delete-row','ctx-isolate'])
    expect(screen.queryByTestId(name)).toBeNull();
  rerender(menu(other.rowId));
  expect(screen.queryByTestId('pair-board-mate')).toBeNull();
  expect(screen.getByTestId('ctx-section-dimensions')).toBeTruthy();
  expect(screen.queryByTestId('ctx-drawer-split')).toBeNull();
  fireEvent.click(screen.getByTestId('ctx-pair'));
  expect(state().pairAnchorPart).toEqual(other);
  expect(state().selectedParts).toEqual([]);
});

it('never merges the first two of a three-part selection', () => {
  const refs = panels();
  state().setSelectedParts(refs);
  const {rerender} = render(menu(refs[2].rowId));
  expect(screen.queryByTestId('pair-board-mate')).toBeNull();
  expect(screen.queryByTestId('pair-merge')).toBeNull();
  fireEvent.click(screen.getByTestId('ctx-remove-part'));
  expect(state().selectedParts).toEqual(refs.slice(0,2));
  expect(screen.queryByTestId('pair-board-mate')).toBeNull();
  rerender(menu(refs[0].rowId));
  expect(screen.getByTestId('pair-board-mate')).toBeTruthy();
});

it('distinguishes two selected parts from the other wall of the same parametric assembly', () => {
  const draft = createEmptyFreeEntryDraft('body-menu');
  const body = createBoardBody(bodyDefaults('COFFEE_BAR',16),draft);
  const rowId = body.studioRowId;
  state().loadDraft({...draft,rows:[body]});
  state().setSelectedParts(['part-side-left','part-shelf-work'].map(partId => ({
    rowId,partId,partKey:partId.slice(5),faceId:'part:'+partId+':FRONT',kind:'PARAMETRIC_PART',labelFa:partId,
  })));
  const {rerender} = render(menu(rowId,'side-left','part-side-left'));
  expect(screen.getByTestId('pair-contact').textContent).toContain('0 mm');
  rerender(menu(rowId,'side-right','part-side-right'));
  expect(screen.queryByTestId('pair-contact')).toBeNull();
  expect(screen.getByTestId('ctx-section-dimensions')).toBeTruthy();
  expect(screen.queryByTestId('ctx-section-parametric_builder')).toBeNull();
});
