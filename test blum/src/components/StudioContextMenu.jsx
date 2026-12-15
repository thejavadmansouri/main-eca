import React, { useEffect, useRef } from 'react';
import {
  Copy,
  ClipboardPaste,
  DoorOpen,
  FlipHorizontal2,
  Grid2X2,
  Layers,
  Maximize2,
  Plus,
  Ruler,
  Scissors,
  Sliders,
  SquareDashedBottom,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import { DOOR_SWING_MODES, PLINTH_PRESETS_MM } from '../utils/cabinetToolsEngine';

/**
 * منوی راست‌کلیک اختصاصی کل استودیو کاردو (جایگزین کامل منوی پیش‌فرض مرورگر)
 * پشتیبانی از: یونیت، درب، دیوار، ستون (دیواری و آزاد)، تأسیسات، حجم منفی و بوم خالی
 */
export function StudioContextMenu({
  menu,
  onClose,
  onOpenUnitPopup,
  onInspectUnit,
  onInspectDoor,
  onInspectRoom,
  onOpenTools,
  onOpenValidation,
}) {
  const menuRef = useRef(null);
  const {
    wallUnits,
    copiedUnitRules,
    setActiveUnitEditScope,
    updateWallUnitDetails,
    setUnitDoorSwing,
    duplicateWallUnit,
    removeWallUnit,
    copyUnitRules,
    pasteUnitRules,
    mirrorWallLayout,
    arrayCloneWallUnit,
    addUnitHoodChimneyCutout,
    updateUnitCorners,
    updateRoomColumn,
    removeRoomColumn,
    addColumnAutoCoverToOrder,
    updateRoomUtility,
    removeRoomUtility,
    applyRoomUtilityPolicies,
    updateNegativeVolume,
    removeNegativeVolume,
    addRoomColumn,
    addNegativeVolume,
    applySmartApplianceLayout,
    divideEmptySpace,
    setActiveUtilityDrawTool,
    setCanvas2dView,
  } = useDoorStore();

  useEffect(() => {
    if (!menu) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    const handlePointer = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('pointerdown', handlePointer);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('pointerdown', handlePointer);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const menuW = 248;
  const menuH = 420;
  const left = Math.max(8, Math.min(vw - menuW - 8, menu.x || 120));
  const top = Math.max(8, Math.min(vh - menuH - 8, menu.y || 120));

  const run = (fn) => {
    fn?.();
    onClose?.();
  };

  const targetUnit =
    menu.targetType === 'unit' || menu.targetType === 'door'
      ? wallUnits.find((u) => u.id === menu.targetId) || menu.data
      : null;

  const targetCol = menu.targetType === 'column' ? menu.data : null;
  const targetUt = menu.targetType === 'utility' ? menu.data : null;
  const targetNv = menu.targetType === 'negative_volume' ? menu.data : null;

  const itemStyle = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    width: '100%',
    padding: '6px 10px',
    border: 'none',
    background: 'transparent',
    color: 'var(--t-text)',
    fontSize: 12,
    fontWeight: 700,
    borderRadius: 7,
    cursor: 'pointer',
    textAlign: 'right',
  };

  const sepStyle = {
    height: 1,
    margin: '4px 6px',
    background: 'var(--t-border-soft)',
  };

  const chipRowStyle = {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 4,
    padding: '4px 8px 6px',
  };

  const chipBtn = {
    padding: '2px 7px',
    fontSize: 11,
    fontWeight: 700,
    borderRadius: 6,
    border: '1px solid var(--t-border)',
    background: 'var(--t-bg-soft)',
    color: 'var(--t-text)',
    cursor: 'pointer',
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="منوی راست‌کلیک کاردو"
      dir="rtl"
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: 'fixed',
        left,
        top,
        width: menuW,
        maxHeight: '80vh',
        overflowY: 'auto',
        zIndex: 9999,
        background: 'var(--t-bg-panel)',
        border: '1px solid var(--t-border-strong)',
        borderRadius: 12,
        padding: 6,
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.34)',
        backdropFilter: 'blur(14px)',
      }}
    >
      <div
        style={{
          padding: '4px 8px 6px',
          fontSize: 11,
          fontWeight: 700,
          color: 'var(--t-text-mute)',
          borderBottom: '1px solid var(--t-border-soft)',
          marginBottom: 4,
        }}
      >
        {targetUnit
          ? `یونیت: ${targetUnit.title || targetUnit.id}`
          : targetCol
            ? `ستون: ${targetCol.label || 'ستون'}`
            : targetUt
              ? `تأسیسات: ${targetUt.label || targetUt.kind}`
              : targetNv
                ? `حجم منفی: ${targetNv.label || 'برش'}`
                : menu.targetType === 'wall'
                  ? `دیوار (${menu.targetId === 'left' ? 'چپ' : menu.targetId === 'right' ? 'راست' : 'پشت'})`
                  : 'بوم آشپزخانه کاردو'}
      </div>

      {/* ── منوی یونیت و درب ── */}
      {targetUnit && (
        <>
          <button
            type="button"
            role="menuitem"
            style={{ ...itemStyle, background: 'rgba(2,132,199,0.14)', color: 'var(--t-accent-light)' }}
            onClick={() => run(() => onOpenUnitPopup?.(targetUnit.id))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Maximize2 size={14} /> ویرایش پاپ‌آپ زنده (کنار یونیت + CNC + مراحل تولید)
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => { setActiveUnitEditScope?.('door'); onInspectDoor?.(targetUnit.id); })}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <DoorOpen size={14} /> ویرایش مستقیم درب این یونیت
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => { setActiveUnitEditScope?.('unit'); onInspectUnit?.(targetUnit.id); })}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Sliders size={14} /> ابعاد ۴ وجه، ورق‌ها و قفسه
            </span>
          </button>

          {targetUnit.category !== 'wall' && (
            <>
              <div style={{ padding: '4px 8px 0', fontSize: 10, color: 'var(--t-text-mute)', fontWeight: 700 }}>
                ارتفاع پایه سریع (mm):
              </div>
              <div style={chipRowStyle}>
                {PLINTH_PRESETS_MM.map((p) => (
                  <button
                    key={p}
                    type="button"
                    style={{
                      ...chipBtn,
                      background: Number(targetUnit.plinthHeightMm ?? 100) === p ? 'var(--t-accent)' : 'var(--t-bg-soft)',
                      color: Number(targetUnit.plinthHeightMm ?? 100) === p ? '#fff' : 'var(--t-text)',
                    }}
                    onClick={() => run(() => updateWallUnitDetails?.(targetUnit.id, { plinthHeightMm: p }))}
                  >
                    {p === 0 ? '۰ (کف)' : `${p}`}
                  </button>
                ))}
              </div>
            </>
          )}

          <div style={{ padding: '2px 8px 0', fontSize: 10, color: 'var(--t-text-mute)', fontWeight: 700 }}>
            بازشوی سریع درب:
          </div>
          <div style={chipRowStyle}>
            {DOOR_SWING_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                style={{
                  ...chipBtn,
                  background: (targetUnit.doorSwing || targetUnit.hingeSide) === m.id ? 'var(--t-accent)' : 'var(--t-bg-soft)',
                  color: (targetUnit.doorSwing || targetUnit.hingeSide) === m.id ? '#fff' : 'var(--t-text)',
                }}
                onClick={() => run(() => setUnitDoorSwing?.(targetUnit.id, m.id))}
              >
                {m.id === 'left' ? 'چپ' : m.id === 'right' ? 'راست' : m.id === 'double' ? 'دودرب' : m.id === 'lift_blum' ? 'جکی بلوم' : 'پمپی'}
              </button>
            ))}
          </div>

          <div style={sepStyle} />

          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => copyUnitRules?.(targetUnit.id))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Copy size={14} /> کپی قوانین و مشخصات (Copy Rules)
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!copiedUnitRules}
            style={{ ...itemStyle, opacity: copiedUnitRules ? 1 : 0.45 }}
            onClick={() => copiedUnitRules && run(() => pasteUnitRules?.([targetUnit.id]))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <ClipboardPaste size={14} /> اعمال قوانین کپی‌شده (Paste Rules)
            </span>
          </button>

          <div style={sepStyle} />

          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => addUnitHoodChimneyCutout?.(targetUnit.id))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Scissors size={14} /> افزودن برش دودکش هود / حجم منفی
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() =>
              updateUnitCorners?.(
                targetUnit.id,
                targetUnit.category === 'island' ? 'islandCorners' : 'doorCorners',
                { tr: { type: 'fillet', radiusMm: 120, curveStartMm: 40 } },
              ),
            )}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <SquareDashedBottom size={14} /> کِرو کردن گوشه (R=120mm)
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => arrayCloneWallUnit?.(targetUnit.id, 1, { alternateSwing: true }))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Grid2X2 size={14} /> کپی ردیفی با قرینه بازشو
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => duplicateWallUnit?.(targetUnit.id))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Copy size={14} /> تکثیر یونیت
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            style={{ ...itemStyle, color: '#ef4444' }}
            onClick={() => run(() => removeWallUnit?.(targetUnit.id))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Trash2 size={14} /> حذف یونیت
            </span>
          </button>
        </>
      )}

      {/* ── منوی ستون ── */}
      {targetCol && (
        <>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => updateRoomColumn?.(targetCol.id, { integrationMode: 'notch_wrap' }))}
          >
            حالت برش بدنه دور ستون (هم‌تراز درب)
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => updateRoomColumn?.(targetCol.id, { integrationMode: 'shallow_cabinet', shallowShelvesCount: 3 }))}
          >
            تبدیل به کابینت کم‌عمق با قفسه
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => { updateRoomColumn?.(targetCol.id, { integrationMode: 'filler_cover' }); addColumnAutoCoverToOrder?.(targetCol.id); })}
          >
            تولید کاور و فیلر ثابت در لیست برش
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => updateRoomColumn?.(targetCol.id, { wallSide: targetCol.wallSide === 'floor' ? 'back' : 'floor' }))}
          >
            {targetCol.wallSide === 'floor' ? 'چسباندن به دیوار پشت' : 'تبدیل به ستون آزاد وسط کف'}
          </button>
          <div style={sepStyle} />
          <button
            type="button"
            role="menuitem"
            style={{ ...itemStyle, color: '#ef4444' }}
            onClick={() => run(() => removeRoomColumn?.(targetCol.id))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Trash2 size={14} /> حذف ستون
            </span>
          </button>
        </>
      )}

      {/* ── منوی تأسیسات ── */}
      {targetUt && (
        <>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => updateRoomUtility?.(targetUt.id, { depthFromWallMm: Math.round((Number(targetUt.depthFromWallMm) || 45) + 100) }))}
          >
            بیرون‌آمدن +100mm از دیوار (۳D)
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => applyRoomUtilityPolicies?.())}
          >
            اعمال سیاست برخورد روی یونیت‌ها
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => onInspectRoom?.())}
          >
            ویرایش کامل مسیر سه‌بعدی در بازرس
          </button>
          <div style={sepStyle} />
          <button
            type="button"
            role="menuitem"
            style={{ ...itemStyle, color: '#ef4444' }}
            onClick={() => run(() => removeRoomUtility?.(targetUt.id))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Trash2 size={14} /> حذف تأسیسات
            </span>
          </button>
        </>
      )}

      {/* ── منوی حجم منفی ── */}
      {targetNv && (
        <>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => updateNegativeVolume?.(targetNv.id, { shape: targetNv.shape === 'circle' ? 'rect' : 'circle' }))}
          >
            تغییر فرم ({targetNv.shape === 'circle' ? 'مستطیل' : 'دایره / گردبر'})
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => updateNegativeVolume?.(targetNv.id, { cornerRadiusMm: 25 }))}
          >
            کِرو کردن گوشه‌های برش (R=25mm)
          </button>
          <div style={sepStyle} />
          <button
            type="button"
            role="menuitem"
            style={{ ...itemStyle, color: '#ef4444' }}
            onClick={() => run(() => removeNegativeVolume?.(targetNv.id))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Trash2 size={14} /> حذف حجم منفی
            </span>
          </button>
        </>
      )}

      {/* ── منوی دیوار و بوم خالی ── */}
      {!targetUnit && !targetCol && !targetUt && !targetNv && (
        <>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => applySmartApplianceLayout?.({ replace: false }))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Plus size={14} /> جانمایی هوشمند لوازم کلیدی
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => addRoomColumn?.({ wallSide: 'floor', planX: Math.round(menu.data?.worldPt?.x || 0), planY: Math.round(menu.data?.worldPt?.y || 1200) }))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Maximize2 size={14} /> افزودن ستون آزاد در این نقطه
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => addNegativeVolume?.({ label: 'حجم منفی جدید', planX: Math.round(menu.data?.worldPt?.x || 0), planY: Math.round(menu.data?.worldPt?.y || 200) }))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Scissors size={14} /> افزودن حجم منفی برش
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => divideEmptySpace?.({ wallSide: menu.data?.wallSide || 'back', count: 2 }))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Grid2X2 size={14} /> تقسیم هوشمند فضای خالی دیوار
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => mirrorWallLayout?.(menu.data?.wallSide || 'back'))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <FlipHorizontal2 size={14} /> آینه کردن ردیف دیوار (Mirror)
            </span>
          </button>
          <div style={sepStyle} />
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => setActiveUtilityDrawTool?.('chain_measure'))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Ruler size={14} /> خط‌کش زنجیره‌ای زنده
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => setCanvas2dView?.(menu.targetId === 'left' ? 'elev_left' : menu.targetId === 'right' ? 'elev_right' : 'elev_back'))}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Layers size={14} /> نمای روبه‌روی دیوار (۲D)
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => onOpenTools?.())}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Wrench size={14} /> جعبه ابزار طراحی (۲۰ ابزار)
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            style={itemStyle}
            onClick={() => run(() => onOpenValidation?.())}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Sliders size={14} /> قوانین استاندارد ایران و بازرسی
            </span>
          </button>
        </>
      )}
    </div>
  );
}
