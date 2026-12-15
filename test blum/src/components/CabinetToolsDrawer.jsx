import React, { useState } from 'react';
import {
  Check,
  Copy,
  ClipboardPaste,
  Layers,
  Ruler,
  Scissors,
  Sliders,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { NumericInput } from './NumericInput';
import { useDoorStore } from '../store/useDoorStore';
import {
  CABINET_TOOL_CATALOG,
  CABINET_TOOL_CATEGORIES,
  CORNER_TYPES,
  DOOR_SWING_MODES,
  UNIT_PANEL_FACES,
  computeLedGrooveMetrics,
  computeTrimAndMiterSpecs,
  cycleEdgeThicknessMm,
  normalizeEdgeBanding4,
} from '../utils/cabinetToolsEngine';
import { computeKitchenLayout } from '../utils/kitchenLayoutEngine';
import { computeKitchenErgonomics } from '../utils/iranDesignRulesEngine';
import { CORNER_KEYS, CORNER_LABELS_FA, normalizeRectCorners } from '../utils/cornerCurveEngine';

/**
 * جعبه ابزار یکپارچه ۲۰گانه طراحی کابینت (۴ دسته × ۵ ابزار)
 * فوق‌ساده (Caveman-simple)، بدون شلوغ کردن هدر، تمام ورودی‌های عددی با NumericInput
 */
export function CabinetToolsDrawer({ open, onClose }) {
  const [activeCategory, setActiveCategory] = useState('layout');
  const [feedback, setFeedback] = useState('');
  const [divideCount, setDivideCount] = useState(2);
  const [arrayCount, setArrayCount] = useState(2);
  const [alignHeight, setAlignHeight] = useState(720);
  const [stepHeightMm, setStepHeightMm] = useState(100);
  const [skewAngle, setSkewAngle] = useState(12);
  const [dnaName, setDnaName] = useState('روح پروژه مدرن');
  const [activeCornerKey, setActiveCornerKey] = useState('tr');
  const [cornerRadius, setCornerRadius] = useState(150);
  const [curveStart, setCurveStart] = useState(50);
  const [cornerType, setCornerType] = useState('fillet');
  const [panelFace, setPanelFace] = useState('left_side');
  const [panelThick, setPanelThick] = useState(18);
  const [bulkToMat, setBulkToMat] = useState('mdf_16_white');

  const store = useDoorStore();
  const {
    wallUnits = [],
    selectedWallUnitId,
    roomConfig,
    catalogs,
    copiedUnitRules,
    projectDnaPresets = [],
  } = store;

  if (!open) return null;

  const selectedUnit = wallUnits.find((u) => u.id === selectedWallUnitId) || wallUnits[0] || null;
  const layout = computeKitchenLayout(wallUnits, roomConfig);
  const ergonomics = computeKitchenErgonomics(layout);
  const ledMetrics = computeLedGrooveMetrics(wallUnits);
  const trimMetrics = computeTrimAndMiterSpecs(layout, wallUnits, roomConfig);
  const materials = catalogs?.materials || [];

  const notify = (msg) => {
    setFeedback(msg);
  };

  const toolsInCat = CABINET_TOOL_CATALOG.filter((t) => t.category === activeCategory);

  const cardStyle = {
    border: '1px solid var(--t-border-soft)',
    borderRadius: 10,
    padding: 10,
    background: 'var(--t-bg-soft)',
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  };

  const rowStyle = {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  };

  const renderToolControls = (tool) => {
    switch (tool.id) {
      case 'smart_appliances':
        return (
          <div style={rowStyle}>
            <button
              type="button"
              className="studio-btn-primary"
              onClick={() => {
                const res = store.applySmartApplianceLayout({ wallSide: 'back', replace: true });
                notify(`${res.length} یونیت لوازم کلیدی با استاندارد ایران چیده شد ✓`);
              }}
            >
              چیدمان خودکار کل آشپزخانه
            </button>
            <button
              type="button"
              className="studio-btn-ghost"
              onClick={() => {
                const res = store.applySmartApplianceLayout({ wallSide: 'back', replace: false });
                notify(`${res.length} یونیت به انتهای ردیف اضافه شد ✓`);
              }}
            >
              افزودن به چیدمان فعلی
            </button>
          </div>
        );

      case 'column_auto_cover': {
        const cols = roomConfig?.columns || [];
        return (
          <div style={rowStyle}>
            <button
              type="button"
              className="studio-btn-ghost"
              onClick={() => {
                store.addRoomColumn({ wallSide: 'floor', planX: 0, planY: 1200, widthMm: 350, depthMm: 350 });
                notify('ستون آزاد وسط آشپزخانه اضافه شد ✓');
              }}
            >
              + ستون آزاد کف
            </button>
            <button
              type="button"
              className="studio-btn-ghost"
              onClick={() => {
                store.addRoomColumn({ wallSide: 'back', widthMm: 350, depthMm: 350 });
                notify('ستون دیواری اضافه شد ✓');
              }}
            >
              + ستون دیواری
            </button>
            {cols.length > 0 && (
              <button
                type="button"
                className="studio-btn-primary"
                onClick={() => {
                  store.addColumnAutoCoverToOrder(cols[0].id);
                  notify(`کاور ۴ طرفه «${cols[0].label}» به لیست برش اضافه شد ✓`);
                }}
              >
                تولید کاور ستون ({cols[0].label})
              </button>
            )}
          </div>
        );
      }

      case 'smart_space_divider':
        return (
          <div style={rowStyle}>
            <span style={{ fontSize: 11 }}>تعداد یونیت هم‌عرض:</span>
            <NumericInput value={divideCount} min={2} max={8} step={1} style={{ width: 54 }} onChange={setDivideCount} />
            <button
              type="button"
              className="studio-btn-primary"
              onClick={() => {
                const res = store.divideEmptySpace({ wallSide: 'back', count: divideCount });
                notify(res.length > 0 ? `فضای خالی به ${res.length} یونیت هم‌عرض تقسیم شد ✓` : 'فضای خالی کافی روی دیوار نیست');
              }}
            >
              تقسیم فضای خالی ({Math.round(layout.remainingBackWallMm || 0)}mm)
            </button>
          </div>
        );

      case 'mirror_array_clone':
        return (
          <div style={rowStyle}>
            <button
              type="button"
              className="studio-btn-ghost"
              onClick={() => {
                store.mirrorWallLayout('back', { invertSwing: true });
                notify('ردیف دیوار پشت با قرینه‌سازی جهت بازشو آینه شد ✓');
              }}
            >
              آینه ردیف دیوار (Mirror)
            </button>
            <span style={{ fontSize: 11 }}>تعداد کپی:</span>
            <NumericInput value={arrayCount} min={1} max={8} step={1} style={{ width: 48 }} onChange={setArrayCount} />
            <button
              type="button"
              className="studio-btn-primary"
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                const res = store.arrayCloneWallUnit(selectedUnit.id, arrayCount, { alternateSwing: true });
                notify(`${res.length} کپی ردیفی ساخته شد ✓`);
              }}
            >
              کپی ردیفی یونیت
            </button>
          </div>
        );

      case 'align_stepper':
        return (
          <div style={rowStyle}>
            <span style={{ fontSize: 11 }}>ارتفاع هدف:</span>
            <NumericInput value={alignHeight} min={300} max={2400} step={20} style={{ width: 64 }} onChange={setAlignHeight} />
            <button
              type="button"
              className="studio-btn-primary"
              onClick={() => {
                store.alignOrStepWallUnits({ category: 'wall', mode: 'align', targetHeightMm: alignHeight });
                notify(`همه کابینت‌های هوایی روی ${alignHeight}mm تراز شدند ✓`);
              }}
            >
              تراز هوایی‌ها
            </button>
            <span style={{ fontSize: 11 }}>گام:</span>
            <NumericInput value={stepHeightMm} min={-300} max={300} step={20} style={{ width: 56 }} onChange={setStepHeightMm} />
            <button
              type="button"
              className="studio-btn-ghost"
              onClick={() => {
                store.alignOrStepWallUnits({ category: 'wall', mode: 'step', targetHeightMm: alignHeight, stepMm: stepHeightMm });
                notify(`پله‌ای کردن هوایی‌ها با گام ${stepHeightMm}mm انجام شد ✓`);
              }}
            >
              پله‌ای کن
            </button>
          </div>
        );

      case 'boolean_cutout':
        return (
          <div style={rowStyle}>
            <button
              type="button"
              className="studio-btn-primary"
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                store.addUnitHoodChimneyCutout(selectedUnit.id, { shape: 'rect', widthMm: 220, depthMm: 220 });
                notify('حجم منفی دودکش هود به یونیت و CNC متصل شد ✓');
              }}
            >
              برش دودکش هود
            </button>
            <button
              type="button"
              className="studio-btn-ghost"
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                store.addUnitPanelCutout(selectedUnit.id, { targetPanel: 'back', shape: 'circle', diameterMm: 150, label: 'گردبر لوله ۱۵۰' });
                notify('سوراخ گردبر ۱۵۰mm روی ورق پشتی ثبت شد ✓');
              }}
            >
              + گردبر پشتی
            </button>
            <button
              type="button"
              className="studio-btn-ghost"
              onClick={() => {
                store.setActiveUtilityDrawTool('negative_volume');
                notify('روی بوم ۲D کلیک کنید تا حجم منفی قرار گیرد');
                onClose?.();
              }}
            >
              رسم حجم منفی روی بوم
            </button>
          </div>
        );

      case 'corner_curve_chamfer': {
        const curCorners = normalizeRectCorners(selectedUnit?.category === 'island' ? selectedUnit?.islandCorners : selectedUnit?.doorCorners);
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={rowStyle}>
              {CORNER_KEYS.map((ck) => (
                <button
                  key={ck}
                  type="button"
                  className={activeCornerKey === ck ? 'studio-btn-primary' : 'studio-btn-ghost'}
                  style={{ fontSize: 11, padding: '2px 8px' }}
                  onClick={() => setActiveCornerKey(ck)}
                >
                  {CORNER_LABELS_FA[ck]} ({curCorners[ck]?.type === 'square' ? '90°' : `R${curCorners[ck]?.radiusMm}`})
                </button>
              ))}
            </div>
            <div style={rowStyle}>
              <select value={cornerType} onChange={(e) => setCornerType(e.target.value)} style={{ padding: '4px 6px', borderRadius: 6, fontSize: 11 }}>
                <option value="fillet">قوس نرم (Fillet / ARC)</option>
                <option value="chamfer">پخ اریب (Chamfer)</option>
                <option value="square">گوشه ۹۰ درجه</option>
              </select>
              <span style={{ fontSize: 11 }}>شعاع R:</span>
              <NumericInput value={cornerRadius} min={0} max={800} step={10} style={{ width: 58 }} onChange={setCornerRadius} />
              <span style={{ fontSize: 11 }}>شروع قوس:</span>
              <NumericInput value={curveStart} min={0} max={800} step={10} style={{ width: 58 }} onChange={setCurveStart} />
              <button
                type="button"
                className="studio-btn-primary"
                disabled={!selectedUnit}
                onClick={() => {
                  if (!selectedUnit) return;
                  const targetKey = selectedUnit.category === 'island' ? 'islandCorners' : 'doorCorners';
                  store.updateUnitCorners(selectedUnit.id, targetKey, {
                    [activeCornerKey]: { type: cornerType, radiusMm: cornerRadius, curveStartMm: curveStart },
                  });
                  notify(`گوشه ${CORNER_LABELS_FA[activeCornerKey]} با شروع قوس ${curveStart}mm و R=${cornerRadius}mm ثبت شد ✓`);
                }}
              >
                اعمال روی گوشه
              </button>
            </div>
          </div>
        );
      }

      case 'smart_corner_manager':
        return (
          <div style={rowStyle}>
            {CORNER_TYPES.map((ct) => (
              <button
                key={ct.id}
                type="button"
                className="studio-btn-ghost"
                disabled={!selectedUnit}
                onClick={() => {
                  if (!selectedUnit) return;
                  store.convertUnitToSmartCorner(selectedUnit.id, ct.id);
                  notify(`یونیت به «${ct.labelFa}» تبدیل شد ✓`);
                }}
              >
                {ct.labelFa}
              </button>
            ))}
          </div>
        );

      case 'per_panel_editor':
        return (
          <div style={rowStyle}>
            <select value={panelFace} onChange={(e) => setPanelFace(e.target.value)} style={{ padding: '4px 6px', borderRadius: 6, fontSize: 11 }}>
              {UNIT_PANEL_FACES.map((f) => (
                <option key={f.id} value={f.id}>{f.labelFa}</option>
              ))}
            </select>
            <span style={{ fontSize: 11 }}>ضخامت (mm):</span>
            <NumericInput value={panelThick} min={4} max={36} step={2} style={{ width: 52 }} onChange={setPanelThick} />
            <button
              type="button"
              className="studio-btn-primary"
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                store.updateUnitPanelOverride(selectedUnit.id, panelFace, { thicknessMm: panelThick });
                notify(`ضخامت ورق ${panelFace} به ${panelThick}mm تغییر کرد ✓`);
              }}
            >
              ثبت ورق
            </button>
          </div>
        );

      case 'skew_cabinet_cutter':
        return (
          <div style={rowStyle}>
            <span style={{ fontSize: 11 }}>زاویه قناسی (درجه):</span>
            <NumericInput value={skewAngle} min={-40} max={40} step={1} style={{ width: 56 }} onChange={setSkewAngle} />
            <button
              type="button"
              className="studio-btn-primary"
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                store.applyUnitSkewCut(selectedUnit.id, { side: 'back', angleDeg: skewAngle });
                notify(`برش اریب ${skewAngle}° روی بدنه و لیست برش اعمال شد ✓`);
              }}
            >
              اعمال برش اریب
            </button>
          </div>
        );

      case 'door_swing_switcher':
        return (
          <div style={rowStyle}>
            {DOOR_SWING_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={(selectedUnit?.doorSwing || selectedUnit?.hingeSide) === m.id ? 'studio-btn-primary' : 'studio-btn-ghost'}
                disabled={!selectedUnit}
                onClick={() => {
                  if (!selectedUnit) return;
                  store.setUnitDoorSwing(selectedUnit.id, m.id);
                  notify(`بازشو به «${m.labelFa}» تغییر یافت ✓`);
                }}
              >
                {m.labelFa}
              </button>
            ))}
          </div>
        );

      case 'interior_organizer': {
        const ic = selectedUnit?.interiorConfig || {};
        return (
          <div style={rowStyle}>
            <button
              type="button"
              className="studio-btn-ghost"
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                store.updateUnitInterior(selectedUnit.id, { hiddenDrawersCount: (ic.hiddenDrawersCount || 0) + 1 });
                notify('کشوی مخفی اضافه شد ✓');
              }}
            >
              + کشوی مخفی ({ic.hiddenDrawersCount || 0})
            </button>
            <button
              type="button"
              className="studio-btn-ghost"
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                store.updateUnitInterior(selectedUnit.id, { verticalDividersCount: (ic.verticalDividersCount || 0) + 1 });
                notify('جداکننده عمودی اضافه شد ✓');
              }}
            >
              + جداکننده ({ic.verticalDividersCount || 0})
            </button>
            <button
              type="button"
              className={ic.hasPullOutTrash ? 'studio-btn-primary' : 'studio-btn-ghost'}
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                store.updateUnitInterior(selectedUnit.id, { hasPullOutTrash: !ic.hasPullOutTrash });
                notify('سطل زباله ریلی به‌روزرسانی شد ✓');
              }}
            >
              سطل زباله ریلی
            </button>
            <button
              type="button"
              className={ic.hasSuperPantry ? 'studio-btn-primary' : 'studio-btn-ghost'}
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                store.updateUnitInterior(selectedUnit.id, { hasSuperPantry: !ic.hasSuperPantry });
                notify('سوپری ریلی به‌روزرسانی شد ✓');
              }}
            >
              سوپری ریلی
            </button>
          </div>
        );
      }

      case 'led_groove_liner':
        return (
          <div style={rowStyle}>
            <button
              type="button"
              className={selectedUnit?.hasUnderCabinetLed ? 'studio-btn-primary' : 'studio-btn-ghost'}
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                store.updateUnitLedConfig(selectedUnit.id, { underCabinet: !selectedUnit.hasUnderCabinetLed });
                notify('شیار LED زیرکابینتی متصل به CNC به‌روز شد ✓');
              }}
            >
              شیار LED زیرکابینتی
            </button>
            <button
              type="button"
              className={selectedUnit?.ledConfig?.toeKick ? 'studio-btn-primary' : 'studio-btn-ghost'}
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                store.updateUnitLedConfig(selectedUnit.id, { toeKick: !selectedUnit.ledConfig?.toeKick });
                notify('نور مخفی پاخور به‌روز شد ✓');
              }}
            >
              نور پاخور
            </button>
            <span style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>
              جمع کل لاین نوری: <bdi>{ledMetrics.totalMeters} m</bdi>
            </span>
          </div>
        );

      case 'crown_plinth_miter':
        return (
          <div style={rowStyle}>
            <button
              type="button"
              className={roomConfig?.crownEnabled ? 'studio-btn-primary' : 'studio-btn-ghost'}
              onClick={() => store.updateRoomConfig({ crownEnabled: !roomConfig?.crownEnabled })}
            >
              تاج ({trimMetrics.crownMeters}m)
            </button>
            <button
              type="button"
              className={roomConfig?.plinthEnabled !== false ? 'studio-btn-primary' : 'studio-btn-ghost'}
              onClick={() => store.updateRoomConfig({ plinthEnabled: roomConfig?.plinthEnabled === false })}
            >
              پاخور ({trimMetrics.plinthMeters}m)
            </button>
            <button
              type="button"
              className={selectedUnit?.trimConfig?.leftEndPanel ? 'studio-btn-primary' : 'studio-btn-ghost'}
              disabled={!selectedUnit}
              onClick={() => selectedUnit && store.updateUnitTrimConfig(selectedUnit.id, { leftEndPanel: !selectedUnit.trimConfig?.leftEndPanel, miter45: true })}
            >
              پنل نما چپ (فارسی۴۵)
            </button>
            <button
              type="button"
              className={selectedUnit?.trimConfig?.rightEndPanel ? 'studio-btn-primary' : 'studio-btn-ghost'}
              disabled={!selectedUnit}
              onClick={() => selectedUnit && store.updateUnitTrimConfig(selectedUnit.id, { rightEndPanel: !selectedUnit.trimConfig?.rightEndPanel, miter45: true })}
            >
              پنل نما راست (فارسی۴۵)
            </button>
          </div>
        );

      case 'visual_edge_banding': {
        const eb = normalizeEdgeBanding4(selectedUnit?.edgeBanding);
        return (
          <div style={rowStyle}>
            {(['top', 'right', 'bottom', 'left']).map((sideKey) => {
              const labels = { top: 'بالا', right: 'راست', bottom: 'پایین', left: 'چپ' };
              const val = eb[sideKey];
              return (
                <button
                  key={sideKey}
                  type="button"
                  className={val === 2 ? 'studio-btn-primary' : 'studio-btn-ghost'}
                  disabled={!selectedUnit}
                  onClick={() => {
                    if (!selectedUnit) return;
                    const nextVal = cycleEdgeThicknessMm(val);
                    store.updateUnitEdgeBanding(selectedUnit.id, { [sideKey]: nextVal });
                    notify(`نوارلبه ${labels[sideKey]}: ${nextVal === 0 ? 'بدون نوار' : `PVC ${nextVal}mm`} ✓`);
                  }}
                >
                  {labels[sideKey]}: {val === 0 ? '۰' : `${val}mm`}
                </button>
              );
            })}
          </div>
        );
      }

      case 'project_dna_preset':
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={rowStyle}>
              <input
                type="text"
                value={dnaName}
                onChange={(e) => setDnaName(e.target.value)}
                placeholder="نام قالب روح پروژه"
                style={{ flex: 1, minWidth: 120, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--t-border)', fontSize: 12 }}
              />
              <button
                type="button"
                className="studio-btn-primary"
                onClick={() => {
                  store.saveProjectDnaPreset(dnaName || 'قالب سفارشی');
                  notify(`قالب «${dnaName}» ذخیره شد ✓`);
                }}
              >
                ذخیره روح پروژه
              </button>
            </div>
            {projectDnaPresets.length > 0 && (
              <div style={rowStyle}>
                {projectDnaPresets.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="studio-btn-ghost"
                    onClick={() => {
                      store.applyProjectDnaPreset(p.id);
                      notify(`قالب «${p.name}» روی کل پروژه اعمال شد ✓`);
                    }}
                  >
                    اعمال: {p.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        );

      case 'bulk_material_replace':
        return (
          <div style={rowStyle}>
            <select value={bulkToMat} onChange={(e) => setBulkToMat(e.target.value)} style={{ padding: '4px 6px', borderRadius: 6, fontSize: 11 }}>
              {materials.slice(0, 20).map((m) => (
                <option key={m.id} value={m.id}>{m.label || m.id}</option>
              ))}
            </select>
            <button
              type="button"
              className="studio-btn-primary"
              onClick={() => {
                const res = store.bulkReplaceMaterial({ targetField: 'doorMaterialId', toMaterialId: bulkToMat, respectExceptions: true });
                notify(`${res.updatedCount} یونیت تغییر رنگ داد (${res.skippedExceptionCount} استثنا حفظ شد) ✓`);
              }}
            >
              تغییر گروهی درب‌ها
            </button>
            <button
              type="button"
              className={selectedUnit?.materialException ? 'studio-btn-primary' : 'studio-btn-ghost'}
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                store.toggleUnitMaterialException(selectedUnit.id);
                notify('وضعیت استثنای رنگ این یونیت تغییر کرد ✓');
              }}
            >
              {selectedUnit?.materialException ? 'استثنا فعال ✓' : 'قفل استثنای این یونیت'}
            </button>
          </div>
        );

      case 'chain_ruler_ergonomics':
        return (
          <div style={rowStyle}>
            <button
              type="button"
              className="studio-btn-primary"
              onClick={() => {
                store.setActiveUtilityDrawTool('chain_measure');
                notify('روی بوم ۲D کلیک کنید تا خط‌کش زنجیره‌ای ثبت شود');
                onClose?.();
              }}
            >
              <Ruler size={13} /> شروع خط‌کش زنجیره‌ای
            </button>
            <button
              type="button"
              className="studio-btn-ghost"
              onClick={() => {
                store.clearChainRuler();
                notify('خط‌کش زنجیره‌ای پاک شد');
              }}
            >
              پاک‌کردن خط‌کش
            </button>
            <span style={{ fontSize: 11, color: 'var(--t-text-soft)' }}>
              مثلث کار: {ergonomics.trianglePerimeterMm ? `${ergonomics.trianglePerimeterMm}mm` : 'ناقص'} | سینک تا گاز: {ergonomics.sinkToStoveMm ?? '—'}mm
            </span>
          </div>
        );

      case 'copy_paste_rules':
        return (
          <div style={rowStyle}>
            <button
              type="button"
              className="studio-btn-ghost"
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                store.copyUnitRules(selectedUnit.id);
                notify(`قوانین و مشخصات «${selectedUnit.title}» کپی شد ✓`);
              }}
            >
              <Copy size={13} /> کپی از یونیت فعلی
            </button>
            <button
              type="button"
              className="studio-btn-primary"
              disabled={!copiedUnitRules || wallUnits.length === 0}
              onClick={() => {
                const targets = wallUnits.filter((u) => u.id !== copiedUnitRules?.sourceUnitId).map((u) => u.id);
                const cnt = store.pasteUnitRules(targets);
                notify(`قوانین روی ${cnt} یونیت دیگر اعمال شد ✓`);
              }}
            >
              <ClipboardPaste size={13} /> اعمال روی همه یونیت‌ها
            </button>
          </div>
        );

      case 'cnc_hardware_template':
        return (
          <div style={rowStyle}>
            <button
              type="button"
              className="studio-btn-primary"
              disabled={!selectedUnit}
              onClick={() => {
                if (!selectedUnit) return;
                const ops = store.applyCncHardwareTemplate(selectedUnit.id, { handlePitchMm: 128, includeSystem32: true });
                notify(`${ops.length} عملیات سوراخ‌کاری گازور/سیستم۳۲/دستگیره به CNC متصل شد ✓`);
              }}
            >
              اعمال شابلون CNC (گازور ۳۵ + سیستم ۳۲ + دستگیره ۱۲۸)
            </button>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="جعبه ابزار ۲۰گانه طراحی کابینت"
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 900,
        background: 'rgba(15, 23, 42, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        style={{
          width: 'min(820px, 96vw)',
          maxHeight: '86vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--t-bg-panel)',
          border: '1px solid var(--t-border-strong)',
          borderRadius: 14,
          overflow: 'hidden',
          boxShadow: '0 20px 50px rgba(0,0,0,0.38)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderBottom: '1px solid var(--t-border-soft)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Wrench size={17} />
            <strong style={{ fontSize: 15 }}>جعبه ابزار طراحی کابینت (۲۰ ابزار تخصصی)</strong>
            {selectedUnit && (
              <span style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>
                — یونیت فعال: {selectedUnit.title || selectedUnit.id}
              </span>
            )}
          </div>
          <button type="button" className="studio-btn-ghost" onClick={onClose} aria-label="بستن">
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6, padding: '10px 16px', borderBottom: '1px solid var(--t-border-soft)', flexWrap: 'wrap' }}>
          {CABINET_TOOL_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={activeCategory === cat.id ? 'studio-btn-primary' : 'studio-btn-ghost'}
              onClick={() => setActiveCategory(cat.id)}
            >
              {cat.id === 'layout' && <Layers size={13} />}
              {cat.id === 'geometry' && <Scissors size={13} />}
              {cat.id === 'doors_interior' && <Sliders size={13} />}
              {cat.id === 'pro_standards' && <Sparkles size={13} />}
              <span>{cat.labelFa}</span>
            </button>
          ))}
        </div>

        {feedback && (
          <div
            role="status"
            style={{
              padding: '6px 16px',
              background: 'rgba(16, 185, 129, 0.14)',
              color: 'var(--t-text)',
              fontSize: 12,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Check size={14} /> {feedback}
          </div>
        )}

        <div style={{ padding: 16, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {toolsInCat.map((tool) => (
            <div key={tool.id} style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                <strong style={{ fontSize: 13 }}>
                  {tool.number}. {tool.titleFa}
                </strong>
                <span style={{ fontSize: 11, color: 'var(--t-text-mute)' }}>{tool.descFa}</span>
              </div>
              {renderToolControls(tool)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
