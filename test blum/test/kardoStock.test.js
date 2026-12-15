import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHEET_SKU_PREFIX,
  ERP_ENTRY_PREFIX,
  materialIdFromSku,
  isSheetSku,
  stockRowsToSheetPool,
  getErpEntries,
  mergeErpEntriesIntoInventory,
} from '../src/io/kardoStock.js';
import { MATERIALS_CATALOG } from '../src/utils/materialsConfig.js';

const row = (overrides = {}) => ({
  id: 'inv-row-1',
  quantity: 3,
  product: { sku: 'KAI-MAT-WHITE_16', name: 'ام‌دی‌اف سفید ۱۶' },
  location: { name: 'قفسه A1', warehouse: { name: 'انبار مرکزی' } },
  ...overrides,
});

test('SKU ورق شناسایی و متریال استخراج می‌شود', () => {
  assert.equal(isSheetSku('KAI-MAT-WHITE_16'), true);
  assert.equal(isSheetSku('PRD-123'), false);
  assert.equal(materialIdFromSku('KAI-MAT-WALNUT_18'), 'walnut_18');
  assert.equal(materialIdFromSku('KAI-MAT-'), null);
  assert.equal(materialIdFromSku('other'), null);
});

test('هر عدد موجودی = یک قطعه ورق با ابعاد کاتالوگ', () => {
  const { entries, skipped, rows } = stockRowsToSheetPool([row()], {});
  assert.equal(skipped.length, 0);
  assert.equal(rows.length, 1);
  assert.equal(entries.length, 3);
  const spec = MATERIALS_CATALOG.white_16;
  entries.forEach((e, i) => {
    assert.equal(e.width, spec.sheetWidth);
    assert.equal(e.height, spec.sheetHeight);
    assert.equal(e.materialId, 'white_16');
    assert.equal(e.id, `${ERP_ENTRY_PREFIX}inv-row-1-${i + 1}`);
    assert.equal(e.erp.warehouseName, 'انبار مرکزی');
  });
});

test('ردیف‌های غیرورقی و موجودی صفر رد می‌شوند', () => {
  const { entries, skipped } = stockRowsToSheetPool(
    [
      row({ id: 'r1', product: { sku: 'PRD-999', name: 'پیچ' } }),
      row({ id: 'r2', quantity: 0 }),
      row({ id: 'r3', product: { sku: 'KAI-MAT-OAK_18' }, quantity: 1 }),
    ],
    {},
  );
  assert.equal(entries.length, 1);
  assert.equal(entries[0].materialId, 'oak_18');
  assert.equal(skipped.length, 2);
  assert.ok(skipped.some((s) => s.reason === 'SKU ورق نیست'));
  assert.ok(skipped.some((s) => s.reason === 'موجودی صفر'));
});

test('متریال ناشناخته → skip با دلیل', () => {
  const { entries, skipped } = stockRowsToSheetPool(
    [row({ id: 'r9', product: { sku: 'KAI-MAT-UNKNOWN_MAT' } })],
    {},
  );
  assert.equal(entries.length, 0);
  assert.equal(skipped.length, 1);
  assert.ok(skipped[0].reason.includes('کاتالوگ'));
});

test('ادغام بدون تکرار — شناسه‌های ERP پایدار', () => {
  const entries = stockRowsToSheetPool([row()], {}).entries;
  const existing = [entries[0]]; // یکی از قبل هست
  const res = mergeErpEntriesIntoInventory(entries, existing);
  assert.equal(res.added, 2);
  assert.equal(res.skippedDuplicates, 1);
  assert.equal(res.merged.length, 3);
  assert.ok(res.merged.every((e) => String(e.id).startsWith(ERP_ENTRY_PREFIX) || e.id === existing[0].id));
});

test('getErpEntries فقط قطعات ERP را جدا می‌کند', () => {
  const entries = stockRowsToSheetPool([row()], {}).entries;
  const mixed = [{ id: 'offcut-123', width: 300, height: 500 }, ...entries];
  assert.equal(getErpEntries(mixed).length, entries.length);
  assert.equal(getErpEntries([{ id: 'offcut-1' }]).length, 0);
});

test('پیشوند‌ها ثابت‌اند (قرارداد بقا)', () => {
  assert.equal(SHEET_SKU_PREFIX, 'KAI-MAT-');
  assert.equal(ERP_ENTRY_PREFIX, 'erp-');
});
