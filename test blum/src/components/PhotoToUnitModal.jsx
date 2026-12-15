import React, { useRef, useState } from 'react';
import {
  X,
  Camera,
  Upload,
  Sparkles,
  CheckCircle2,
  Loader2,
  Box,
} from 'lucide-react';
import { useDoorStore } from '../store/useDoorStore';
import {
  PHOTO_FEATURE_CHIPS,
  ANALYZER_TEMPLATE_OPTIONS,
  extractImageVisualHints,
  analyzeDesignPhotoClient,
  recomputePhotoAnalysisWithFeatures,
} from '../utils/photoAnalyzer';
import { DesignRealThumb } from './DesignRealThumb';
import { NumericInput } from './NumericInput';

const OVERLAY_OPTIONS = [
  { id: 'full_overlay', labelFa: 'روبند کامل (Full Overlay)' },
  { id: 'half_overlay', labelFa: 'نیم‌روبند (Half Overlay)' },
  { id: 'inset', labelFa: 'توکار داخل بدنه (Inset)' },
];

export function PhotoToUnitModal({ onClose, onCreatedUnit }) {
  const { addUnitFromTemplate, setParam } = useDoorStore();
  const fileRef = useRef(null);

  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
  const [photoBase64, setPhotoBase64] = useState('');
  const [photoMime, setPhotoMime] = useState('image/jpeg');
  const [visualHints, setVisualHints] = useState(null);
  const [hintText, setHintText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [error, setError] = useState('');

  const runAnalysis = async ({
    base64 = photoBase64,
    mime = photoMime,
    hint = hintText,
    vHints = visualHints,
  } = {}) => {
    setAnalyzing(true);
    setError('');
    try {
      const res = await analyzeDesignPhotoClient({
        imageBase64: base64,
        mimeType: mime,
        hint,
        visualHints: vHints || {},
      });
      setAnalysis(res);
    } catch (e) {
      setError(e?.message || 'خطا در تحلیل عکس');
    } finally {
      setAnalyzing(false);
    }
  };

  const handlePhotoFile = async (file) => {
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type || '') && !/\.(jpe?g|png|webp)$/i.test(file.name || '')) {
      setError('لطفاً یک تصویر معتبر با فرمت JPG، PNG یا WEBP انتخاب کنید.');
      return;
    }
    setError('');
    setPhotoMime(file.type || 'image/jpeg');

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    setPhotoPreviewUrl(dataUrl);
    const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    setPhotoBase64(b64);

    const vHints = await extractImageVisualHints(dataUrl);
    setVisualHints(vHints);
    await runAnalysis({ base64: b64, mime: file.type || 'image/jpeg', hint: hintText, vHints });
  };

  const handleToggleFeature = (featureId) => {
    if (!analysis) return;
    const cur = Boolean(analysis.features?.[featureId]);
    const patch = { [featureId]: !cur };
    if (featureId === 'vacuum_membrane' && !cur) {
      patch.polyurethane_paint = false;
    } else if (featureId === 'polyurethane_paint' && !cur) {
      patch.vacuum_membrane = false;
    }
    setAnalysis((prev) => recomputePhotoAnalysisWithFeatures(prev, patch));
  };

  const handleDimOrTemplateChange = (patch) => {
    if (!analysis) return;
    if (patch.templateId && patch.templateId !== analysis.templateId) {
      const meta = ANALYZER_TEMPLATE_OPTIONS.find((t) => t.id === patch.templateId);
      setAnalysis((prev) =>
        recomputePhotoAnalysisWithFeatures(prev, null, {
          templateId: patch.templateId,
          titleFa: meta?.labelFa || prev.titleFa,
          width: meta?.defaultW || prev.width,
          height: meta?.defaultH || prev.height,
          depth: meta?.defaultD || prev.depth,
        }),
      );
      return;
    }
    setAnalysis((prev) => recomputePhotoAnalysisWithFeatures(prev, null, patch));
  };

  const handleCreateUnit = () => {
    if (!analysis) return;
    const cfg = analysis.unitConfig || {};
    const tplId = analysis.templateId || 'ut_coffee_bar_arched';

    // ۱. ثبت فوری در لیست سفارش (با لیست برش، یراق بلوم و مسیرهای تولید دقیق)
    const orderItem = addUnitFromTemplate(tplId, {
      ...cfg,
      title: analysis.titleFa,
      width: analysis.width,
      height: analysis.height,
      depth: analysis.depth,
      overlayMode: analysis.overlayMode,
      finishId: analysis.finishId,
      requiresVeneerPress: analysis.requiresVeneerPress,
      doorMaterialId: analysis.doorMaterialId,
      carcassMaterialId: analysis.carcassMaterialId,
      doorStyle: analysis.doorStyle,
    });

    // ۲. افزودن به چیدمان سه‌بعدی پروژه و انتخاب آن
    const newWallUnit = {
      ...cfg,
      id: `photo_${Date.now()}`,
      templateId: tplId,
      unitType: analysis.unitType,
      category: analysis.category === 'special' ? 'tall' : (analysis.category || 'tall'),
      title: analysis.titleFa,
      width: analysis.width,
      height: analysis.height,
      depth: analysis.depth,
      wallSide: 'back',
      linkedOrderId: orderItem?.id || null,
    };

    useDoorStore.setState((state) => ({
      wallUnits: [...state.wallUnits, newWallUnit],
      selectedWallUnitId: newWallUnit.id,
      activeTab: 'wall_layout',
    }));

    setParam('selectedWallUnitId', newWallUnit.id);
    if (typeof onCreatedUnit === 'function') {
      onCreatedUnit(newWallUnit, orderItem);
    }
    onClose?.();
  };

  return (
    <div style={overlay} onClick={onClose} dir="rtl">
      <div style={modal} role="dialog" aria-modal="true" aria-label="تحلیل عکس و ساخت یونیت" onClick={(e) => e.stopPropagation()}>
        {/* هدر */}
        <div style={header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div style={headerIcon}>
              <Camera size={17} color="#fff" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: 'var(--t-text)' }}>
                تحلیل عکس و تبدیل فوری به یونیت ۳D + لیست برش کارگاهی
              </h3>
              <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
                عکس کافی‌بار، میز، روشویی یا کمد را آپلود کنید تا ابعاد، یراق بلوم و ایستگاه‌های کارگاه آماده شوند
              </span>
            </div>
          </div>
          <button type="button" onClick={onClose} style={iconBtn} title="بستن">
            <X size={16} />
          </button>
        </div>

        {/* نوار راهنمای فارسی یک‌خطی + دکمه تحلیل */}
        <div style={hintBar}>
          <input
            type="text"
            value={hintText}
            onChange={(e) => setHintText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runAnalysis({ hint: e.target.value });
            }}
            placeholder="توضیح کوتاه اختیاری (مثلاً: کافی‌بار آرک‌دار مشکی و بلوط عرض ۱۲۰)"
            style={hintInput}
          />
          <button
            type="button"
            disabled={analyzing}
            onClick={() => runAnalysis({ hint: hintText })}
            style={analyzeBtn}
          >
            {analyzing ? <Loader2 size={14} /> : <Sparkles size={14} />}
            <span>{analyzing ? 'در حال تحلیل…' : 'تحلیل هوشمند'}</span>
          </button>
        </div>

        {error && (
          <div style={errorBox}>{error}</div>
        )}

        {/* بدنه دو ستونه: پیش‌نمایش عکس / کارت یونیت تشخیص‌داده‌شده */}
        <div style={bodyGrid}>
          {/* ستون عکس و ناحیه Drag & Drop */}
          <div style={leftCol}>
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer?.files?.[0];
                if (f) handlePhotoFile(f);
              }}
              onClick={() => fileRef.current?.click()}
              style={{
                ...dropZone,
                borderColor: dragOver ? 'var(--t-accent)' : 'var(--t-border-strong)',
                background: dragOver ? 'rgba(56,189,248,0.08)' : 'var(--t-bg-deep)',
              }}
            >
              {photoPreviewUrl ? (
                <img
                  src={photoPreviewUrl}
                  alt="پیش‌نمایش عکس آپلودشده"
                  style={{ width: '100%', maxHeight: 320, objectFit: 'contain', borderRadius: 8 }}
                />
              ) : (
                <div style={{ textAlign: 'center', padding: '32px 16px' }}>
                  <Upload size={32} color="var(--t-accent-light)" style={{ marginBottom: 10 }} />
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--t-text)', marginBottom: 5 }}>
                    عکس محصول را اینجا بکشید یا کلیک کنید
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
                    پشتیبانی از JPG، PNG و WEBP — یا فقط توضیح فارسی بالا را بنویسید
                  </div>
                </div>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) handlePhotoFile(f);
                }}
              />
            </div>

            {visualHints && (
              <div style={hintsStrip}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <i style={{ width: 11, height: 11, borderRadius: 3, background: visualHints.dominantHex, display: 'inline-block', border: '1px solid rgba(255,255,255,0.25)' }} />
                  رنگ غالب
                </span>
                <span>{visualHints.widthPx}×{visualHints.heightPx}px</span>
                {visualHints.isDarkDominant && <span style={hintTag}>تیره/مشکی</span>}
                {visualHints.hasWarmWood && <span style={{ ...hintTag, color: '#fbbf24' }}>چوب گرم بلوط</span>}
                {visualHints.isWhiteDominant && <span style={hintTag}>سفید/روشن</span>}
              </div>
            )}

            {/* پیش‌نمایش وکتور زنده یونیت تشخیص‌داده‌شده */}
            {analysis && (
              <div style={{ marginTop: 4 }}>
                <div style={{ fontSize: 10.5, color: 'var(--t-text-faint)', marginBottom: 4 }}>
                  پیش‌نمایش مهندسی یونیت انتخابی:
                </div>
                <DesignRealThumb
                  design={{ scope: 'unit', unitSpec: analysis.unitConfig }}
                  height={118}
                  radius={9}
                />
              </div>
            )}
          </div>

          {/* ستون کارت یونیت تشخیص‌داده‌شده */}
          <div style={rightCol}>
            {!analysis ? (
              <div style={emptyResultCard}>
                <Sparkles size={28} color="var(--t-accent-light)" style={{ marginBottom: 10 }} />
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--t-text)', marginBottom: 6 }}>
                  آمادهٔ تحلیل عکس شما
                </div>
                <p style={{ margin: 0, fontSize: 11.5, color: 'var(--t-text-mute)', lineHeight: 1.7, textAlign: 'center' }}>
                  یک عکس آپلود کنید یا یکی از نمونه‌های سریع زیر را بزنید تا بلافاصله مدل ۳D، ابعاد، یراق بلوم و مسیر کارگاه آماده شود:
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 12 }}>
                  {[
                    'کافی‌بار آرک‌دار مشکی و بلوط عرض ۱۲۰',
                    'میز کار کشودار بلوط عرض ۱۴۰',
                    'میز ناهارخوری دوبل ۱۸۰×۹۵',
                    'روشویی ضدآب سفید عرض ۹۰',
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => {
                        setHintText(sample);
                        runAnalysis({ hint: sample });
                      }}
                      style={sampleBtn}
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div style={resultCard}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 13.5, color: 'var(--t-text)' }}>{analysis.titleFa}</strong>
                  <span style={confBadge}>
                    اطمینان {Math.round((analysis.confidence || 0.85) * 100)}٪
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--t-text-mute)', lineHeight: 1.55 }}>
                  {analysis.rationaleFa}
                </div>

                {/* انتخاب قالب و نوع اورلی Polyboard */}
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 8 }}>
                  <div style={fieldCol}>
                    <label style={fieldLbl}>قالب مهندسی یونیت</label>
                    <select
                      value={analysis.templateId}
                      onChange={(e) => handleDimOrTemplateChange({ templateId: e.target.value })}
                      style={selectStyle}
                    >
                      {ANALYZER_TEMPLATE_OPTIONS.map((t) => (
                        <option key={t.id} value={t.id}>{t.labelFa}</option>
                      ))}
                    </select>
                  </div>
                  <div style={fieldCol}>
                    <label style={fieldLbl}>اورلی درب (Polyboard)</label>
                    <select
                      value={analysis.overlayMode}
                      onChange={(e) => handleDimOrTemplateChange({ overlayMode: e.target.value })}
                      style={selectStyle}
                    >
                      {OVERLAY_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>{o.labelFa}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* ابعاد قابل ویرایش W / H / D */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                  <div style={fieldCol}>
                    <label style={fieldLbl}>عرض (mm)</label>
                    <NumericInput
                      min={50}
                      max={10000}
                      step={10}
                      value={analysis.width}
                      onChange={(val) => handleDimOrTemplateChange({ width: val })}
                      style={numStyle}
                    />
                  </div>
                  <div style={fieldCol}>
                    <label style={fieldLbl}>ارتفاع (mm)</label>
                    <NumericInput
                      min={100}
                      max={5000}
                      step={10}
                      value={analysis.height}
                      onChange={(val) => handleDimOrTemplateChange({ height: val })}
                      style={numStyle}
                    />
                  </div>
                  <div style={fieldCol}>
                    <label style={fieldLbl}>عمق (mm)</label>
                    <NumericInput
                      min={50}
                      max={3000}
                      step={10}
                      value={analysis.depth}
                      onChange={(val) => handleDimOrTemplateChange({ depth: val })}
                      style={numStyle}
                    />
                  </div>
                </div>

                {/* چیپ‌های ویژگی قابل روشن/خاموش‌کردن توسط استادکار */}
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--t-text-mute)', marginBottom: 5 }}>
                    ویژگی‌های تشخیص‌داده‌شده (قابل تغییر با یک کلیک):
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {PHOTO_FEATURE_CHIPS.map((chip) => {
                      const active = Boolean(analysis.features?.[chip.id]);
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => handleToggleFeature(chip.id)}
                          style={{
                            ...featureChip,
                            background: active ? 'rgba(56,189,248,0.18)' : 'var(--t-bg-deep)',
                            borderColor: active ? 'var(--t-accent)' : 'var(--t-border-strong)',
                            color: active ? 'var(--t-accent-light)' : 'var(--t-text-faint)',
                          }}
                        >
                          {active && <CheckCircle2 size={11} />}
                          <span>{chip.labelFa}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* مسیر زنده ایستگاه‌های کارگاه */}
                <div style={routeBox}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--t-text-faint)', marginBottom: 5 }}>
                    ایستگاه‌های کارگاه برای این یونیت:
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
                    {(analysis.workshopStationsFa || []).map((st, idx) => (
                      <React.Fragment key={`${st}_${idx}`}>
                        {idx > 0 && <span style={{ color: 'var(--t-text-faint2)', fontSize: 11 }}>←</span>}
                        <span style={stationPill}>{st}</span>
                      </React.Fragment>
                    ))}
                  </div>
                </div>

                {/* دکمه اصلی ساخت ۳D و افزودن به سفارش */}
                <button type="button" onClick={handleCreateUnit} style={createBtn}>
                  <Box size={16} />
                  <span>ساخت یونیت ۳D و افزودن به سفارش</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const overlay = {
  position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.78)', backdropFilter: 'blur(3px)',
  zIndex: 1180, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14,
  fontFamily: 'inherit',
};
const modal = {
  width: 'min(980px, 96vw)', maxHeight: '92vh', background: 'var(--t-bg-modal)',
  border: '1px solid var(--t-border-strong)', borderRadius: 14, display: 'flex',
  flexDirection: 'column', overflowY: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,0.55)',
};
const header = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10,
  padding: '13px 18px', borderBottom: '1px solid var(--t-border)',
};
const headerIcon = {
  width: 34, height: 34, borderRadius: 9,
  background: 'linear-gradient(135deg, #0284c7, #7c3aed)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
};
const iconBtn = {
  width: 30, height: 30, borderRadius: 7, border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)', color: 'var(--t-text-soft)', display: 'flex',
  alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
};
const hintBar = {
  display: 'flex', gap: 8, padding: '10px 18px', borderBottom: '1px solid var(--t-border)',
  background: 'var(--t-bg-panel)',
};
const hintInput = {
  flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)', color: 'var(--t-text)', fontSize: 12,
};
const analyzeBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8,
  border: 'none', background: 'linear-gradient(135deg, #0284c7, #7c3aed)', color: '#fff',
  fontSize: 12, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap',
};
const errorBox = {
  margin: '10px 18px 0', padding: '8px 12px', borderRadius: 8,
  background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.35)',
  color: '#fca5a5', fontSize: 11.5,
};
const bodyGrid = {
  display: 'grid', gridTemplateColumns: '0.95fr 1.25fr', gap: 16, padding: 18,
};
const leftCol = { display: 'flex', flexDirection: 'column', gap: 10 };
const rightCol = { display: 'flex', flexDirection: 'column' };
const dropZone = {
  border: '2px dashed', borderRadius: 12, minHeight: 220, display: 'flex',
  alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 10,
};
const hintsStrip = {
  display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
  fontSize: 10.5, color: 'var(--t-text-mute)', padding: '6px 10px',
  background: 'var(--t-bg-deep)', borderRadius: 8, border: '1px solid var(--t-border)',
};
const hintTag = {
  padding: '2px 7px', borderRadius: 999, background: 'rgba(255,255,255,0.06)',
  color: 'var(--t-text-soft)', fontWeight: 700,
};
const emptyResultCard = {
  flex: 1, background: 'var(--t-bg-deep)', border: '1px solid var(--t-border)',
  borderRadius: 12, padding: 24, display: 'flex', flexDirection: 'column',
  alignItems: 'center', justifyContent: 'center',
};
const sampleBtn = {
  padding: '5px 10px', borderRadius: 999, border: '1px solid rgba(56,189,248,0.35)',
  background: 'rgba(56,189,248,0.1)', color: 'var(--t-accent-light)',
  fontSize: 11, fontWeight: 700, cursor: 'pointer',
};
const resultCard = {
  background: 'var(--t-bg-panel)', border: '1px solid var(--t-border)', borderRadius: 12,
  padding: 14, display: 'flex', flexDirection: 'column', gap: 11,
};
const confBadge = {
  padding: '3px 8px', borderRadius: 999, background: 'rgba(16,185,129,0.16)',
  border: '1px solid rgba(16,185,129,0.4)', color: '#34d399', fontSize: 10.5, fontWeight: 800,
};
const fieldCol = { display: 'flex', flexDirection: 'column', gap: 4 };
const fieldLbl = { fontSize: 10.5, fontWeight: 700, color: 'var(--t-text-faint)' };
const selectStyle = {
  padding: '6px 8px', borderRadius: 7, border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)', color: 'var(--t-text)', fontSize: 11.5,
};
const numStyle = {
  ...selectStyle, fontFamily: 'monospace', direction: 'ltr', textAlign: 'center',
};
const featureChip = {
  display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 9px',
  borderRadius: 999, border: '1px solid', fontSize: 11, fontWeight: 700, cursor: 'pointer',
};
const routeBox = {
  padding: '9px 11px', borderRadius: 9, background: 'var(--t-bg-deep)',
  border: '1px solid var(--t-border)',
};
const stationPill = {
  fontSize: 10.5, fontWeight: 700, padding: '3px 8px', borderRadius: 999,
  background: 'rgba(56,189,248,0.12)', border: '1px solid rgba(56,189,248,0.35)',
  color: 'var(--t-accent-light)',
};
const createBtn = {
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
  padding: '10px 16px', borderRadius: 9, border: 'none',
  background: 'var(--t-success)', color: '#fff', fontSize: 13, fontWeight: 800,
  cursor: 'pointer',
};

export default PhotoToUnitModal;
