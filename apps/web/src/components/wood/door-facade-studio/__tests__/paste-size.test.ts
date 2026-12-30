import { expect, it } from 'vitest';
import { pasteSize } from '../paste-size';

it('preserves small and fractional dimensions', () => {
  const clip = { widthMm: 35, heightMm: 35.25 };
  expect(pasteSize(clip, 600, 900, false)).toEqual(clip);
  expect(pasteSize(clip, 600, 900, true)).toEqual(clip);
});

it('scales proportionally only on request', () => {
  const clip = { widthMm: 800, heightMm: 400 };
  expect(pasteSize(clip, 300, 100, false)).toEqual(clip);
  expect(pasteSize(clip, 300, 100, true)).toEqual({ widthMm: 200, heightMm: 100 });
});

it('rejects invalid dimensions', () => {
  expect(pasteSize({ widthMm: NaN, heightMm: 35 }, 600, 900, true)).toBeNull();
});
