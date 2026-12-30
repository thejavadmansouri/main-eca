import * as React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { BlueprintMeasure, measure, snapAxis } from './BlueprintMeasure';

it('measures with Y positive up and converts area quadratically', () => {
  const a = { x: 10, y: 40 }, b = { x: 40, y: 0 };
  expect(measure(a, b, false)).toMatchObject({ distance: 50, area: 1200, perimeter: 140 });
  expect(measure(a, b, true)).toMatchObject({ distance: 5, area: 12, perimeter: 14 });
  expect(measure(a, b, true).angle).toBeCloseTo(53.13);
});

it('prioritizes midpoint and exact ends over grid', () => {
  expect([1, 23, 49, 100].map(x => snapAxis(x, 101, 10, 2))).toEqual([0, 20, 50.5, 101]);
});

it('maps two clicks into panel coordinates, locks axis and exits', () => {
  vi.stubGlobal('DOMPoint', class {
    constructor(public x: number, public y: number) {}
    matrixTransform() { return this; }
  });
  const ui = render(<BlueprintMeasure width={100} height={100} left={10} top={20}
    step={1} cm={false} disabled={false} viewBox="0 0 240 240" scale={2}>
    <div>drawing</div>
  </BlueprintMeasure>);
  try {
    fireEvent.click(ui.getAllByRole('button')[0]!);
    fireEvent.click(ui.getByText('افقی یا عمودی'));
    const svg = ui.container.querySelector('svg')!;
    Object.assign(svg, { getScreenCTM: () => ({ a: 1, b: 0, inverse: () => ({}) }) });
    for (const [clientX, clientY] of [[10, 20], [70, 100]] as const) {
      fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX, clientY }));
    }
    expect(ui.getByRole('status').textContent).toContain('L = 40 mm');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(ui.container.querySelector('svg')).toBeNull();
  } finally {
    ui.unmount();
    vi.unstubAllGlobals();
  }
});
