import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Package, PackageCheck, ShieldCheck } from 'lucide-react';
import { validateDesign } from '../utils/designValidation';

export function StudioVariantBottomDock({
  variant = 'current',
  wallUnits = [],
  roomConfig,
  orderList = [],
  selectedWallUnit = null,
  isOrderDrawerOpen = false,
  embedded = false,
  onOpenValidation,
  onToggleOrderDrawer,
  onSyncKitchenToOrder,
  onCommitToWizard,
}) {
  const [syncedNotice, setSyncedNotice] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const summary = useMemo(
    () => validateDesign({ wallUnits, room: roomConfig, orderList }).summary,
    [wallUnits, roomConfig, orderList],
  );

  if (variant !== 'A' && variant !== 'B') {
    return null;
  }

  const issueCount = (summary?.blockers || 0) + (summary?.warnings || 0);
  const unitCount = Array.isArray(wallUnits) ? wallUnits.length : 0;
  const orderCount = Array.isArray(orderList) ? orderList.length : 0;

  const handleSync = () => {
    onSyncKitchenToOrder?.();
    setSyncedNotice(true);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setSyncedNotice(false), 2200);
  };

  return (
    <div
      className="studio-variant-bottom-dock no-print"
      data-testid="studio-variant-bottom-dock"
      data-variant={variant}
      dir="rtl"
    >
      <div className="studio-variant-bottom-dock__summary">
        {selectedWallUnit ? (
          <>
            <span className="studio-variant-bottom-dock__unit-title">
              {selectedWallUnit.title || 'یونیت انتخاب‌شده'}
            </span>
            <bdi className="studio-variant-bottom-dock__dims tabular-nums">
              {Math.round(selectedWallUnit.width || 0)}×{Math.round(selectedWallUnit.height || 0)}×
              {Math.round(selectedWallUnit.depth || 0)} mm
            </bdi>
            <span className="studio-variant-bottom-dock__count tabular-nums">
              ({unitCount} یونیت در چیدمان)
            </span>
          </>
        ) : (
          <span className="studio-variant-bottom-dock__count tabular-nums">
            {unitCount > 0 ? `${unitCount} یونیت در پلان آشپزخانه` : 'آماده طراحی و افزودن یونیت'}
          </span>
        )}
      </div>

      <div className="studio-variant-bottom-dock__actions">
        <button
          type="button"
          onClick={onOpenValidation}
          className="studio-variant-dock-btn"
          aria-label={`بازرسی طراحی، ${issueCount} مورد`}
        >
          <ShieldCheck size={14} aria-hidden="true" />
          <span>بازرسی</span>
          {issueCount > 0 && <b className="tabular-nums">{issueCount}</b>}
        </button>

        <button
          type="button"
          onClick={onToggleOrderDrawer}
          aria-pressed={isOrderDrawerOpen}
          className="studio-variant-dock-btn"
        >
          <Package size={14} aria-hidden="true" />
          <span className="tabular-nums">سبد ({orderCount})</span>
        </button>

        <button
          type="button"
          onClick={handleSync}
          className="studio-variant-dock-btn studio-variant-dock-btn--sync"
        >
          <PackageCheck size={14} aria-hidden="true" />
          <span>{syncedNotice ? 'ثبت شد' : 'ثبت کل آشپزخانه در سفارش'}</span>
        </button>

        {embedded && typeof onCommitToWizard === 'function' && (
          <button
            type="button"
            onClick={onCommitToWizard}
            className="studio-variant-dock-btn studio-variant-dock-btn--commit"
          >
            <Check size={14} aria-hidden="true" />
            <span>ثبت و انتقال به مرحله ۳</span>
          </button>
        )}
      </div>
    </div>
  );
}
