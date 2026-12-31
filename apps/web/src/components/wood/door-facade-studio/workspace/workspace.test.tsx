import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DoorFacadeStudio } from '../DoorFacadeStudio';
import { StudioInspector } from '../StudioInspector';
import { useStudioStore } from '../studio-store';
import { createPreviewSampleDraft } from '@/app/admin/wood-industry/studio-preview/preview-drafts';
import { current } from './useWorkspace';
import { decode } from './layout';

it('imports only the workspace, rejects malformed files and keeps previous workspace available', async () => {
  click('manager');
  const upload = async (text: string) => {
    const file = new File([text], 'layout.json', { type: 'application/json' });
    const input = document.querySelector<HTMLInputElement>('.kw-library input[type=file]')!;
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
  };
  flush();
  const state = saved();
  await upload('{"version":8}');
  expect(screen.getByText('فایل چیدمان معتبر نیست.')).toBeTruthy();
  await upload(
    JSON.stringify({ name: 'Imported', version: 2, layout: { ...current(state).layout, draft: 'secret' } }),
  );
  flush();
  expect(current(saved()).name).toBe('Imported');
  expect(current(saved()).layout).toEqual(current(state).layout);
  expect(saved().profiles[0]).toEqual(state.profiles[0]);
});

it('resizes groups and floating panels from keyboard, then restores from focus over a maximized panel', () => {
  const divider = document.querySelector('.kw-divider')!;
  flush();
  const tree = current(saved()).layout.tree;
  fireEvent.keyDown(divider, { key: 'ArrowLeft' });
  flush();
  expect(current(saved()).layout.tree).not.toEqual(tree);
  click('options-tools');
  click('float-tools');
  flush();
  const old = current(saved()).layout.items.tools.float!.w;
  fireEvent.keyDown(document.querySelector('.kw-grip')!, { key: 'ArrowRight' });
  flush();
  expect(current(saved()).layout.items.tools.float!.w).toBe(old + 16);
  fireEvent.pointerDown(get('slot-tools'));
  fireEvent.keyDown(window, { altKey: true, shiftKey: true, code: 'KeyM' });
  click('edge');
  fireEvent.keyDown(window, { key: 'Escape' });
  flush();
  expect(current(saved()).layout.max).toBe('tools');
  fireEvent.keyDown(window, { altKey: true, shiftKey: true, code: 'KeyR' });
  flush();
  expect(current(saved()).layout.max).toBeUndefined();
});

const get = (id: string) => screen.getByTestId('kw-' + id);
const click = (id: string) => fireEvent.click(get(id));
const command = (id: string) => fireEvent.click(screen.getByTestId(id));
const saved = () => decode(localStorage.getItem('kardo.studio.workspace.local')!);
const flush = () => fireEvent(window, new Event('pagehide'));
const mount = async () => {
  render(<DoorFacadeStudio />);
  await act(async () => {
    await Promise.resolve();
  });
};
beforeEach(async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  localStorage.clear();
  useStudioStore.getState().loadDraft(createPreviewSampleDraft());
  useStudioStore.setState({ isBottomDrawerOpen: true, isInspectorOpen: false });
  await mount();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('opens the clicked SVG face in the inspector without editing the model', () => {
  cleanup();
  const before = useStudioStore.getState();
  const rowId = before.draft.rows[0].studioRowId;
  render(<DoorFacadeStudio inspectorSlot={<StudioInspector />} stage2DSlot={
    <svg data-ctx-row-id={rowId}><g data-face-id="side-2"><path data-testid="face-path" /></g></svg>
  } />);
  fireEvent.contextMenu(screen.getByTestId('face-path'));
  command('ctx-section-options');
  expect(screen.getByTestId('ctx-editor')).toBeTruthy();
  command('ctx-editor-inspector');
  const state = useStudioStore.getState();
  expect(state.activeRowId).toBe(rowId);
  expect(state.activeFaceId).toBe('side-2');
  expect(state.activeInspectorTab).toBe('options');
  expect(state.isInspectorOpen).toBe(true);
  expect(state.draft).toBe(before.draft);
  expect(state.undoStack).toBe(before.undoStack);
  expect(screen.getByTestId('inspector-section-toggle-options').getAttribute('aria-expanded')).toBe('true');
});

it('commits dimensions to the clicked grid row and rejects invalid input', () => {
  const state = useStudioStore.getState;
  const row = state().draft.rows.find(r => r.kind === 'FLAT_PANEL')!;
  const spec = () => state().draft.rows.find(r => r.studioRowId === row.studioRowId)!.spec as {widthMm: number};
  fireEvent.contextMenu(document.querySelector('tr[data-row-id="' + row.studioRowId + '"]')!);
  command('ctx-section-dimensions');
  const before = spec().widthMm;
  const edit = (value: string) => {
    const input = screen.getByTestId('ctx-dim-0');
    fireEvent.focus(input);
    fireEvent.change(input, {target: {value}});
    fireEvent.blur(input);
  };
  edit('-2');
  expect(spec().widthMm).toBe(before);
  edit('577');
  expect(spec().widthMm).toBe(577);
  expect(screen.getByTestId('ctx-editor')).toBeTruthy();
  fireEvent.mouseDown(document.body);
  expect(screen.queryByTestId('ctx-editor')).toBeNull();
});

it('edits only the targeted stave inline and returns to the menu on Escape', () => {
  cleanup();
  const state = useStudioStore.getState;
  const staves = () => (state().draft.rows[0].spec as unknown as {
    columnSpec: { staves: { id: string; heightMm: number; materialId?: string }[] }
  }).columnSpec.staves;
  const initial = staves();
  const rowId = state().draft.rows[0].studioRowId;
  render(<DoorFacadeStudio stage2DSlot={
    <svg data-ctx-row-id={rowId}><path data-ctx-part-key={initial[1].id} data-face-id="face-2" data-testid="clicked-stave" /></svg>
  } />);
  fireEvent.contextMenu(screen.getByTestId('clicked-stave'));
  command('ctx-section-dimensions');
  const input = screen.getByTestId('ctx-dim-1');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '2134' } });
  fireEvent.blur(input);
  expect(staves()[1].heightMm).toBe(2134);
  expect(staves()[0]).toEqual(initial[0]);
  command('ctx-section-options');
  const choice = screen.getAllByTestId(/^ctx-material-option-/).find(el =>
    el.dataset.testid !== 'ctx-material-option-' + initial[1].materialId)!;
  fireEvent.click(choice);
  expect(staves()[1].materialId).toBe(choice.dataset.testid?.slice('ctx-material-option-'.length));
  expect(staves()[0]).toEqual(initial[0]);
  expect(state().isInspectorOpen).toBe(false);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByTestId('ctx-editor')).toBeNull();
  expect(screen.getByTestId('studio-context-menu')).toBeTruthy();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByTestId('studio-context-menu')).toBeNull();
  act(() => state().undo());
  expect(staves()[1].materialId).toEqual(initial[1].materialId);
  expect(staves()[1].heightMm).toBe(2134);
});

it('opens row details idempotently and ignores the previous selection on empty space', () => {
  const row = document.querySelector<HTMLElement>('tr[data-row-id]')!;
  for (let n = 0; n < 2; n++) {
    fireEvent.contextMenu(row);
    command('ctx-row-details');
    expect(screen.getByTestId('bom-subrows-' + row.dataset.rowId)).toBeTruthy();
  }
  fireEvent.contextMenu(get('canvas'));
  expect(screen.queryByTestId('ctx-part-settings')).toBeNull();
});

it('keeps layout in View and editable defaults in Settings without changing the model', () => {
  const before = useStudioStore.getState();
  expect(screen.getByTestId('fullscreen-toggle')).toBeTruthy();
  expect(screen.queryByTestId('kw-focus')).toBeNull();
  expect(screen.queryByTestId('layout-mode-fast_80_20')).toBeNull();
  expect(screen.getByTestId('project-defaults-bar').parentElement?.hidden).toBe(true);
  command('studio-menu-view');
  expect(screen.getByTestId('layout-mode-fast_80_20')).toBeTruthy();
  expect(screen.queryByTestId('studio-settings-btn')).toBeNull();
  command('studio-menu-settings');
  expect(screen.queryByTestId('layout-mode-fast_80_20')).toBeNull();
  fireEvent.change(screen.getByLabelText('دقت اسنپ'), { target: { value: '5' } });
  expect(useStudioStore.getState().snapToMm).toBe(5);
  command('menu-toggle-defaults');
  expect(screen.getByTestId('project-defaults-bar').parentElement?.hidden).toBe(false);
  expect(useStudioStore.getState().draft).toBe(before.draft);
  expect(useStudioStore.getState().undoStack).toBe(before.undoStack);
});

it.each(['file', 'edit', 'insert', 'tools', 'view', 'manufacture', 'settings', 'windows'])(
  'restores the %s popup without changing the document',
  (id) => {
    const before = useStudioStore.getState();
    command(id === 'windows' ? 'kw-manager' : 'studio-menu-' + id);
    const popup = screen.getByTestId('studio-menu-dropdown-' + id);
    command('popup-maximize');
    expect(popup.dataset.mode).toBe('max');
    command('popup-minimize');
    expect(popup.dataset.mode).toBe('min');
    expect(popup.querySelector('.ks-scroll')?.hasAttribute('hidden')).toBe(true);
    command('popup-minimize');
    expect(popup.dataset.mode).toBe('max');
    command('popup-maximize');
    expect(popup.dataset.mode).toBe('normal');
    command(id === 'settings' ? 'menu-customize' : 'popup-customize');
    fireEvent.click(within(popup).getByLabelText('عرض بیشتر'));
    expect(popup.dataset.wide).toBe('true');
    command('popup-close');
    expect(screen.queryByTestId('studio-menu-dropdown-' + id)).toBeNull();
    expect(useStudioStore.getState().draft).toBe(before.draft);
    expect(useStudioStore.getState().undoStack).toBe(before.undoStack);
  },
);
it('saves independent menu spacing and resets only the active menu', async () => {
  command('studio-menu-view');
  command('popup-customize');
  fireEvent.click(screen.getByLabelText('فاصله بیشتر'));
  fireEvent.click(screen.getByLabelText('نمایش میانبرها'));
  flush();
  cleanup();
  await mount();
  command('studio-menu-edit');
  expect(screen.getByTestId('studio-menu-dropdown-edit').dataset.relaxed).toBe('false');
  command('studio-menu-view');
  const popup = screen.getByTestId('studio-menu-dropdown-view');
  expect(popup.dataset.relaxed).toBe('true');
  expect(popup.dataset.hints).toBe('false');
  command('popup-customize');
  command('popup-reset');
  expect(popup.dataset.relaxed).toBe('false');
  expect(popup.dataset.hints).toBe('true');
});
it('persists order and overflow per workspace and keeps Settings recoverable', async () => {
  command('studio-menu-settings');
  command('menu-customize');
  expect((screen.getByTestId('menu-check-settings') as HTMLInputElement).disabled).toBe(true);
  fireEvent.click(screen.getByLabelText('جلوتر بردن ویرایش'));
  command('menu-check-insert');
  flush();
  expect(current(saved()).layout.menus?.order[0]).toBe('edit');
  expect(saved().profiles[1].layout.menus?.more).toEqual([]);
  cleanup();
  await mount();
  expect(screen.queryByTestId('studio-menu-insert')).toBeNull();
  command('studio-menu-more');
  command('popup-minimize');
  expect(screen.getByTestId('studio-menu-dropdown-more').dataset.mode).toBe('min');
  command('popup-minimize');
  fireEvent.click(within(screen.getByTestId('studio-menu-dropdown-more')).getByText('درج'));
  expect(screen.getByRole('menu')).toBeTruthy();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('menu')).toBeNull();
  command('studio-menu-settings');
  command('menu-customize');
  command('menu-reset');
  expect(screen.getByTestId('studio-menu-insert')).toBeTruthy();
  expect(screen.queryByTestId('studio-menu-more')).toBeNull();
});
it('preserves live canvas, model, plan and history through focus, resize, floating, pagehide and reload', async () => {
  const canvas = screen.getByTestId('visual-panel-wrapper');
  const initial = useStudioStore.getState();
  click('options-tools');
  click('float-tools');
  click('close-grid');
  flush();
  const before = saved();
  expect(current(before).layout.items.tools.float).toBeDefined();
  expect(current(before).layout.items.grid.mode).toBe('closed');
  for (let i = 0; i < 6; i++) {
    click('edge');
    expect(get('slot-tools').hidden).toBe(true);
    fireEvent.resize(window);
    click('edge');
    expect(get('slot-tools').hidden).toBe(false);
  }
  expect(screen.getByTestId('visual-panel-wrapper')).toBe(canvas);
  for (const key of ['draft', 'compiledPlan', 'undoStack', 'redoStack', 'selectedRowIds'] as const)
    expect(useStudioStore.getState()[key]).toBe(initial[key]);
  click('edge');
  flush();
  cleanup();
  await mount();
  expect(get('edge').getAttribute('aria-pressed')).toBe('false');
  expect(get('slot-tools').dataset.floating).toBe('true');
  flush();
  expect(saved()).toEqual(before);
  click('restore-grid');
  expect(get('slot-grid').hidden).toBe(false);
});
it('exercises collapse, maximize, auto hide, pin, minimize, close and center tabs', () => {
  const option = (name: string) => {
    click('options-tools');
    fireEvent.click(within(screen.getByRole('dialog')).getByText(name));
  };
  option('جمع کردن');
  expect(get('slot-tools').querySelector('.kw-body')?.hasAttribute('hidden')).toBe(true);
  option('گسترش');
  option('بزرگ کردن');
  expect(get('canvas').style.visibility).toBe('hidden');
  option('بازگردانی');
  option('پنهان‌سازی خودکار');
  fireEvent.mouseEnter(get('restore-tools'));
  expect(get('slot-tools').dataset.floating).toBe('true');
  option('سنجاق کردن');
  option('کوچک کردن');
  click('restore-tools');
  // Compact tools expose Close in the panel menu.
  option('بستن پنل');
  expect(get('slot-tools').hidden).toBe(true);
  click('restore-tools');
  click('options-tools');
  click('dock-center');
  fireEvent.click(document.querySelector('[data-dock-tab=canvas]')!);
  expect(get('canvas').style.visibility).toBe('visible');
});
it('keeps custom profiles independent, handles shortcuts and ignores input', () => {
  click('manager');
  const name = () => screen.getByLabelText('نام محیط');
  fireEvent.keyDown(name(), { key: 'F8' });
  expect(get('edge').getAttribute('aria-pressed')).toBe('false');
  fireEvent.change(name(), { target: { value: 'My layout' } });
  fireEvent.click(screen.getByText('ذخیره با نام'));
  fireEvent.change(name(), { target: { value: 'Renamed' } });
  fireEvent.click(screen.getByText('تغییر نام'));
  click('toggle-tools');
  flush();
  expect(current(saved()).name).toBe('Renamed');
  expect(saved().profiles[0].layout.items.tools.mode).toBe('open');
  fireEvent.click(screen.getByText('بازگشت به نسخه ذخیره‌شده'));
  flush();
  expect(current(saved()).layout.items.tools.mode).toBe('open');
  fireEvent.click(screen.getByText('تکثیر'));
  flush();
  expect(saved().profiles.length).toBe(8);
  fireEvent.click(screen.getByText('حذف محیط'));
  fireEvent.click(screen.getByText('تأیید حذف محیط'));
  flush();
  expect(saved().active).toBe('default');
  click('manager');
  fireEvent.keyDown(window, { key: 'F8' });
  expect(get('edge').getAttribute('aria-pressed')).toBe('true');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(get('edge').getAttribute('aria-pressed')).toBe('false');
});
