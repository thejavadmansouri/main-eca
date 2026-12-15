import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const readSrc = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

// Pictographic emoji ranges (incl. ⛶, ⏱, ⬅/➡, ❌, ⚠); plain typographic glyphs (✓ \u2713, ✕ \u2715, ×, ⌀, ◀) allowed.
const PICTOGRAPHIC_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{2712}\u{2714}\u{2716}-\u{27BF}\u23F0-\u23FF\u2B05-\u2B07]/gu;

const PHASE5_COMPONENT_FILES = [
  'src/components/TopNavbar.jsx',
  'src/components/WallLayoutToolbar.jsx',
  'src/components/SimpleKitchenSidebar.jsx',
  'src/components/DoorControls.jsx',
  'src/components/DesignLibraryModal.jsx',
  'src/components/OnboardingModal.jsx',
  'src/components/DesignValidationPanel.jsx',
  'src/components/NestingPanel.jsx',
  'src/components/ImportPanel.jsx',
  'src/components/CncSuggestionsPanel.jsx',
  'src/components/CustomPatternPanel.jsx',
  'src/components/ProductionBoard.jsx',
  'src/components/KardoSyncModal.jsx',
  'src/components/NestingExportModal.jsx',
  'src/components/PhotoToUnitModal.jsx',
];

const DIALOG_MODAL_FILES = [
  'src/components/DesignLibraryModal.jsx',
  'src/components/OnboardingModal.jsx',
  'src/components/DesignValidationPanel.jsx',
  'src/components/KardoSyncModal.jsx',
  'src/components/NestingExportModal.jsx',
  'src/components/PhotoToUnitModal.jsx',
];

test('Phase 5 UI: zero pictographic emojis across all 15 redesigned studio components', () => {
  const offenders = [];
  for (const rel of PHASE5_COMPONENT_FILES) {
    const src = readSrc(rel);
    const matches = [...src.matchAll(PICTOGRAPHIC_EMOJI_RE)].map((m) => m[0]);
    if (matches.length > 0) {
      offenders.push(`${rel}: ${[...new Set(matches)].join(' ')}`);
    }
  }
  assert.deepEqual(offenders, [], `Found pictographic emojis:\n${offenders.join('\n')}`);
});

test('Phase 5 UI: WallLayoutToolbar uses DEFAULT_WALL_MOUNT_HEIGHT_MM and exposes Room Utilities + Skew Wall', () => {
  const src = readSrc('src/components/WallLayoutToolbar.jsx');
  assert.ok(src.includes('DEFAULT_WALL_MOUNT_HEIGHT_MM'), 'WallLayoutToolbar must import/use DEFAULT_WALL_MOUNT_HEIGHT_MM');
  assert.equal(/\?\?\s*1450\b/.test(src), false, 'WallLayoutToolbar must not hardcode ?? 1450');
  assert.ok(src.includes('addRoomUtility'), 'WallLayoutToolbar RoomInspector must wire addRoomUtility');
  assert.ok(src.includes('addSkewWallFromTriangle'), 'WallLayoutToolbar RoomInspector must wire addSkewWallFromTriangle');
});

test('Phase 5 UI: all 6 studio modals declare role="dialog" and aria-modal="true"', () => {
  for (const rel of DIALOG_MODAL_FILES) {
    const src = readSrc(rel);
    assert.ok(src.includes('role="dialog"'), `${rel} must include role="dialog"`);
    assert.ok(src.includes('aria-modal="true"'), `${rel} must include aria-modal="true"`);
  }
});

test('Phase 5 UI: KitchenPlan2D handles ArrowUp and ArrowDown nudging for side-wall units', () => {
  const src = readSrc('src/components/KitchenPlan2D.jsx');
  assert.ok(src.includes("e.key === 'ArrowDown'"), 'KitchenPlan2D must handle ArrowDown for side-wall units');
  assert.ok(src.includes("e.key === 'ArrowUp'"), 'KitchenPlan2D must handle ArrowUp for side-wall units');
  assert.ok(src.includes("side === 'left' || side === 'right'"), 'KitchenPlan2D must branch ArrowUp/Down on left/right walls');
  assert.ok(src.includes('nudgeWallUnitGap?.(selectedUnit.id, 10)'), 'KitchenPlan2D must nudge +10mm via nudgeWallUnitGap');
  assert.ok(src.includes('nudgeWallUnitGap?.(selectedUnit.id, -10)'), 'KitchenPlan2D must nudge -10mm via nudgeWallUnitGap');
});

test('Phase 5 UI: index.css enforces B Nazanin typography and tabular numerals', () => {
  const css = readSrc('src/index.css');
  assert.ok(css.includes('B Nazanin'), 'index.css must define/use B Nazanin font');
  assert.ok(
    css.includes('tabular-nums') || css.includes('"tnum"') || css.includes("'tnum'"),
    'index.css must enable tabular numerals (tabular-nums / tnum)',
  );
});
