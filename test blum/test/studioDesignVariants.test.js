import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  STUDIO_DESIGN_VARIANTS,
  parseInitialDesignVariant,
} from '../src/design-variants/studioVariants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const TOKEN_KEYS = [
  'bg-app', 'bg-deep', 'bg-modal', 'bg-panel', 'bg-row', 'bg-row2', 'bg-canvas',
  'border', 'border-soft', 'border-strong', 'chip',
  'text', 'text-soft', 'text-soft2', 'text-mute', 'text-faint', 'text-faint2',
  'accent', 'accent-light', 'accent-deep',
  'success', 'success-light', 'warning', 'warning-light', 'danger', 'danger-light',
];

const PICTOGRAPHIC_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{2712}\u{2714}\u{2716}-\u{27BF}\u{23F0}-\u{23FF}\u{2B05}-\u{2B07}]/gu;

test('Design Variants: defines exact 6 variants (current + A..E) with full token maps', () => {
  assert.deepEqual(
    STUDIO_DESIGN_VARIANTS.map((v) => v.id),
    ['current', 'A', 'B', 'C', 'D', 'E'],
  );
  assert.equal(STUDIO_DESIGN_VARIANTS[0].shortLabel, 'طرح فعلی');
  assert.equal(parseInitialDesignVariant(''), 'current');
  assert.equal(parseInitialDesignVariant('?embed=kardo-wizard&variant=C'), 'C');
  assert.equal(parseInitialDesignVariant('?variant=INVALID'), 'current');

  const skillNames = new Set();
  for (const v of STUDIO_DESIGN_VARIANTS) {
    assert.ok(v.skillName && v.skillName.length > 4);
    assert.equal(skillNames.has(v.skillName), false, `Duplicate skillName ${v.skillName}`);
    skillNames.add(v.skillName);

    if (v.id !== 'current') {
      assert.equal(typeof v.isLight, 'boolean');
      for (const k of TOKEN_KEYS) {
        assert.ok(v.tokens[k], `Variant ${v.id} missing token --t-${k}`);
      }
    }
  }
});

test('Design Variants: zero emojis, zero input[type=number], and CSS defines A..E + reduced-motion', () => {
  for (const rel of [
    'src/design-variants/studioVariants.js',
    'src/design-variants/StudioDesignSwitcher.jsx',
    'src/design-variants/StudioVariantBottomDock.jsx',
  ]) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.deepEqual([...src.matchAll(PICTOGRAPHIC_EMOJI_RE)], [], `Zero pictographic emojis in ${rel}`);
    assert.equal(/type=["']number["']/.test(src), false, `Zero <input type="number"> in ${rel}`);
  }

  const css = fs.readFileSync(path.join(rootDir, 'src/design-variants/studio-variants.css'), 'utf8');
  for (const id of ['A', 'B', 'C', 'D', 'E']) {
    assert.ok(css.includes(`data-design-variant='${id}'`), `studio-variants.css must style variant ${id}`);
  }
  assert.ok(css.includes('prefers-reduced-motion'), 'studio-variants.css must respect prefers-reduced-motion');

  const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.jsx'), 'utf8');
  assert.ok(appSrc.includes('StudioDesignSwitcher'), 'App.jsx must render StudioDesignSwitcher');
  assert.ok(appSrc.includes('data-design-variant={designVariant}'), 'App.jsx must bind data-design-variant');
  assert.equal(/key=\{designVariant\}/.test(appSrc), false, 'App.jsx must never remount workspace on designVariant change');
});
