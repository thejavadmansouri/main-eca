import React, { useEffect, useRef, useState } from 'react';
import { useDoorStore } from '../store/useDoorStore';
import { BACK_TYPE_OPTIONS } from '../utils/designCatalogEngine';
import { getLang, setLang as setAppLang } from '../utils/i18n';
import { detectKardoEmbed } from '../utils/kardoWizardBridge';
import { isDesignerDesktop } from '../utils/desktopBridge';
import { openProjectFromDesktop } from '../utils/projectIo';
import { ThemeBar } from './ThemeBar';
import { NumericInput } from './NumericInput';
import {
  Layers,
  Grid,
  Box,
  Scissors,
  Upload,
  FileText,
  Settings,
  ClipboardList,
  Database,
  Coins,
  Keyboard,
  Link2,
  RotateCcw,
  Save,
  FolderOpen,
  Loader2,
  FilePlus2,
  Globe,
  Check,
  BookOpen,
  Camera,
  Maximize2,
  Minimize2,
  Monitor,
  Drill,
  FileCode2,
} from 'lucide-react';

const WORKFLOW_TABS = [
  { id: 'wall_layout', label: '۱. آشپزخانه (یونیت و درب)', Icon: Grid },
  { id: 'import', label: '۲. ورود نقشه', Icon: Upload },
  { id: 'nesting', label: '۳. برش و CNC', Icon: Scissors },
];

/**
 * نوار بالای تک‌ردیفه و خلوت کاردو (Apple HIG Persian — ۴۸px)
 */
export function TopNavbar({
  onOpenInvoice,
  onOpenCatalog,
  onOpenProduction,
  onOpenKardoBridge,
  onOpenDesignLibrary,
  onOpenPhotoAnalyzer,
  embedded = false,
  isFullscreen: isFullscreenProp,
  onCommitToWizard,
  onToggleFullscreen,
}) {
  const {
    activeTab,
    orderList,
    basePricePerSqm,
    cncBoringEnabled,
    setCncBoringEnabled,
    setParam,
    resetAll,
    newProject,
    exportProject,
    exportProjectDxf,
    importProject,
    catalogs,
    projectMaterials,
    setProjectMaterials,
  } = useDoorStore();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const activeFullscreen = typeof isFullscreenProp === 'boolean' ? isFullscreenProp : isFullscreen;
  const [newProjectConfirmOpen, setNewProjectConfirmOpen] = useState(false);
  const [projectBusy, setProjectBusy] = useState(''); // '' | 'save' | 'open' | 'dxf'
  const [projectStatus, setProjectStatus] = useState(null); // { kind: 'ok'|'err', text }
  const [lang, setLangState] = useState(() => getLang());
  const projectFileRef = useRef(null);
  const settingsRef = useRef(null);

  useEffect(() => {
    if (!settingsOpen) return undefined;
    const close = (e) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [settingsOpen]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const syncFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    syncFs();
    document.addEventListener('fullscreenchange', syncFs);
    return () => document.removeEventListener('fullscreenchange', syncFs);
  }, []);

  const handleToggleFullscreen = async () => {
    const nextFs = !activeFullscreen;
    onToggleFullscreen?.(nextFs);
    if (embedded && typeof onToggleFullscreen !== 'function' && typeof window !== 'undefined' && window.parent && window.parent !== window) {
      try {
        const { channel } = detectKardoEmbed();
        window.parent.postMessage(
          {
            type: 'KARDO_STEP2_TOGGLE_FULLSCREEN',
            channel,
            payload: { fullscreen: nextFs },
          },
          '*',
        );
      } catch {
        // ignore cross-origin postMessage errors
      }
    }
    try {
      if (typeof document !== 'undefined') {
        if (nextFs && !document.fullscreenElement && document.documentElement?.requestFullscreen) {
          await document.documentElement.requestFullscreen();
          setIsFullscreen(true);
        } else if (!nextFs && document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
          setIsFullscreen(false);
        } else {
          setIsFullscreen(nextFs);
        }
      }
    } catch {
      // اگر iframe اجازه Fullscreen نداشت، والد یا App.jsx وضعیت تمام‌صفحه را مدیریت می‌کند
      setIsFullscreen(nextFs);
    }
  };

  const handleToggleCncBoring = () => {
    const next = !cncBoringEnabled;
    if (typeof setCncBoringEnabled === 'function') {
      setCncBoringEnabled(next);
    } else {
      setParam('cncBoringEnabled', next);
    }
  };

  /* ─────── ذخیره / بازکردن فایل پروژه ─────── */
  const doExportProject = async () => {
    if (projectBusy) return;
    setProjectBusy('save');
    setProjectStatus(null);
    try {
      const ok = await exportProject();
      setProjectStatus(
        ok
          ? { kind: 'ok', text: 'فایل پروژه ذخیره شد.' }
          : { kind: 'err', text: 'ذخیره انجام نشد — پنجرهٔ دانلود ممکن است مسدود شده باشد.' },
      );
    } catch (e) {
      setProjectStatus({ kind: 'err', text: e?.message || 'خطای نامشخص در ذخیرهٔ پروژه' });
    } finally {
      setProjectBusy('');
    }
  };

  const doExportProjectDxf = async () => {
    if (projectBusy) return;
    setProjectBusy('dxf');
    setProjectStatus(null);
    try {
      const ok = await exportProjectDxf();
      setProjectStatus(
        ok
          ? { kind: 'ok', text: 'فایل نقشه DXF پروژه ذخیره شد.' }
          : { kind: 'err', text: 'ذخیرهٔ DXF انجام نشد — پنجرهٔ دانلود ممکن است مسدود شده باشد.' },
      );
    } catch (e) {
      setProjectStatus({ kind: 'err', text: e?.message || 'خطا در خروجی DXF پروژه' });
    } finally {
      setProjectBusy('');
    }
  };

  const handleProjectFileChange = async (event) => {
    const file = event.target?.files?.[0];
    event.target.value = '';
    if (!file) return;
    setProjectBusy('open');
    setProjectStatus(null);
    try {
      const res = await importProject(file);
      const warnCount = res?.warnings?.length || 0;
      setProjectStatus({
        kind: 'ok',
        text: warnCount
          ? `پروژه باز شد — ${warnCount} هشدار (جزئیات در کنسول مرورگر).`
          : 'پروژه با موفقیت باز شد.',
      });
    } catch (e) {
      setProjectStatus({ kind: 'err', text: e?.message || 'خطای نامشخص در بازکردن پروژه' });
    } finally {
      setProjectBusy('');
    }
  };

  const doOpenProject = async () => {
    if (projectBusy) return;
    if (!isDesignerDesktop()) {
      projectFileRef.current?.click();
      return;
    }
    setProjectBusy('open');
    setProjectStatus(null);
    try {
      const parsed = await openProjectFromDesktop();
      if (parsed?.cancelled) return;
      const res = await importProject(parsed);
      if (res?.cancelled) return;
      const warnCount = res?.warnings?.length || 0;
      setProjectStatus({
        kind: 'ok',
        text: warnCount
          ? `پروژه باز شد — ${warnCount} هشدار (جزئیات در کنسول مرورگر).`
          : 'پروژه با موفقیت باز شد.',
      });
    } catch (e) {
      setProjectStatus({ kind: 'err', text: e?.message || 'خطای نامشخص در بازکردن پروژه' });
    } finally {
      setProjectBusy('');
    }
  };

  const doNewProject = () => {
    if (orderList.length === 0) {
      newProject();
      setProjectStatus({ kind: 'ok', text: 'پروژهٔ تازه آماده شد.' });
      return;
    }
    setSettingsOpen(false);
    setNewProjectConfirmOpen(true);
  };

  const confirmNewProject = () => {
    setNewProjectConfirmOpen(false);
    newProject();
    setProjectStatus({ kind: 'ok', text: 'پروژهٔ تازه آماده شد — سفارش‌ها پاک شدند.' });
  };

  const totalUnits = orderList.reduce((sum, item) => sum + (item.quantity || 1), 0);
  const desktopMode = isDesignerDesktop();

  return (
    <header className="studio-topbar" dir="rtl">
      {!embedded && (
        <div className="studio-topbar-brand">
          <div className="studio-topbar-logo">
            <Layers size={15} color="#fff" />
          </div>
          <strong>کاردو</strong>
        </div>
      )}

      <nav className="studio-topbar-nav" aria-label="مراحل طراحی و تولید">
        {WORKFLOW_TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className="studio-topbar-tab"
            aria-pressed={activeTab === id}
            title={label}
            data-tooltip={label}
            onClick={() => setParam('activeTab', id)}
          >
            <Icon size={14} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="studio-topbar-actions">
        {typeof onOpenDesignLibrary === 'function' && (
          <button
            type="button"
            className="studio-topbar-btn studio-topbar-btn--library"
            onClick={onOpenDesignLibrary}
            title="باز کردن کتابخانه ۵۵۰۰+ یونیت و مبلمان آماده"
            data-tooltip="کتابخانه طرح‌های آماده"
          >
            <BookOpen size={14} />
            <span>کتابخانه</span>
          </button>
        )}

        {typeof onOpenPhotoAnalyzer === 'function' && (
          <button
            type="button"
            className="studio-topbar-btn studio-topbar-btn--accent"
            onClick={onOpenPhotoAnalyzer}
            title="آپلود عکس محصول و ساخت فوری یونیت ۳D + لیست برش"
            data-tooltip="تحلیل عکس محصول (تبدیل به ۳D)"
          >
            <Camera size={14} />
            <span>تحلیل عکس</span>
          </button>
        )}

        <button
          type="button"
          className="studio-topbar-icon-btn"
          onClick={handleToggleFullscreen}
          title={activeFullscreen ? 'خروج از حالت تمام‌صفحه (Escape)' : 'نمایش تمام‌صفحه خالص استودیو'}
          data-tooltip={activeFullscreen ? 'خروج از تمام‌صفحه (Esc)' : 'حالت تمام‌صفحه خالص'}
          aria-label={activeFullscreen ? 'خروج از تمام صفحه' : 'تمام صفحه'}
          aria-pressed={activeFullscreen}
        >
          {activeFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>

        <button
          type="button"
          className="studio-topbar-pill"
          onClick={onOpenInvoice}
          title={embedded ? 'پیش‌فاکتور سفارش' : 'فاکتور و ریز قطعات'}
          data-tooltip={embedded ? `پیش‌فاکتور سفارش (${totalUnits})` : `فاکتور و ریز قطعات (${totalUnits})`}
        >
          <FileText size={14} />
          <span>{embedded ? `پیش‌فاکتور (${totalUnits})` : `فاکتور (${totalUnits})`}</span>
        </button>

        <div className="studio-topbar-theme-wrap">
          <ThemeBar />
        </div>

        <div style={{ position: 'relative' }} ref={settingsRef}>
          <button
            type="button"
            className="studio-topbar-icon-btn"
            onClick={() => setSettingsOpen((v) => !v)}
            aria-expanded={settingsOpen}
            aria-label="تنظیمات کارگاه، کاتالوگ و تعرفه‌ها"
            title="تنظیمات کارگاه، کاتالوگ و تعرفه‌ها"
            data-tooltip="تنظیمات کارگاه، کاتالوگ و تعرفه‌ها"
          >
            <Settings size={15} />
          </button>
          {settingsOpen && (
            <div className="studio-topbar-dropdown">
              {desktopMode && (
                <>
                  <div
                    role="status"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '6px 9px',
                      borderRadius: 8,
                      background: 'rgba(22, 163, 74, 0.12)',
                      color: 'var(--t-success-light)',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  >
                    <Monitor size={13} />
                    <span>حالت دسکتاپ آفلاین</span>
                  </div>
                  <div className="studio-topbar-drop-divider" />
                </>
              )}
              {!embedded && typeof onOpenProduction === 'function' && (
                <button
                  type="button"
                  onClick={() => { setSettingsOpen(false); onOpenProduction(); }}
                  className="studio-topbar-drop-item"
                >
                  <ClipboardList size={14} color="var(--t-success-light)" />
                  <span>مراحل تولید</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleCncBoring}
                className="studio-topbar-drop-item"
                aria-pressed={Boolean(cncBoringEnabled)}
                title="در حالت خاموش فقط طرح درب، قوس، شیار و برش داخلی به CNC می‌رود"
              >
                <Drill size={14} color={cncBoringEnabled ? 'var(--t-accent-light)' : 'var(--t-text-mute)'} />
                <span style={{ flex: 1 }}>سوراخ‌کاری CNC (لولا و پین): {cncBoringEnabled ? 'روشن' : 'خاموش'}</span>
                <span
                  className="studio-status-chip"
                  data-state={cncBoringEnabled ? 'on' : 'off'}
                >
                  {cncBoringEnabled ? 'روشن' : 'خاموش'}
                </span>
              </button>

              <div className="studio-topbar-drop-divider" />

              <button
                type="button"
                onClick={() => { setSettingsOpen(false); setParam('activeTab', 'designer'); }}
                className="studio-topbar-drop-item"
              >
                <Box size={14} color="var(--t-accent)" />
                <span>آزمایشگاه تک‌یونیت / درب مجزا</span>
              </button>
              <button
                type="button"
                onClick={() => { setSettingsOpen(false); onOpenCatalog(); }}
                className="studio-topbar-drop-item"
              >
                <Database size={14} color="var(--t-accent)" />
                <span>کاتالوگ متریال و یراق</span>
              </button>
              <button
                type="button"
                onClick={() => { setSettingsOpen(false); setParam('activeTab', 'tariffs'); }}
                className="studio-topbar-drop-item"
              >
                <Coins size={14} color="var(--t-warning)" />
                <span>تعرفه دستمزد و ورق</span>
              </button>
              <button
                type="button"
                onClick={() => { setSettingsOpen(false); setParam('activeTab', 'quick_entry'); }}
                className="studio-topbar-drop-item"
              >
                <Keyboard size={14} color="var(--t-accent-light)" />
                <span>ورود سریع جدولی (کیبورد)</span>
              </button>
              {!embedded && (
                <button
                  type="button"
                  onClick={() => { setSettingsOpen(false); onOpenKardoBridge(); }}
                  className="studio-topbar-drop-item"
                >
                  <Link2 size={14} color="var(--t-accent-light)" />
                  <span>اتصال به انبار کاردو ERP</span>
                </button>
              )}

              <div className="studio-topbar-drop-divider" />

              <button
                type="button"
                onClick={doExportProject}
                disabled={projectBusy !== ''}
                className="studio-topbar-drop-item"
                style={{ opacity: projectBusy ? 0.55 : 1 }}
              >
                {projectBusy === 'save' ? (
                  <Loader2 size={14} color="var(--t-accent)" />
                ) : (
                  <Save size={14} color="var(--t-success)" />
                )}
                <span>{projectBusy === 'save' ? 'در حال ذخیره…' : 'ذخیرهٔ پروژه (JSON)'}</span>
              </button>
              <button
                type="button"
                onClick={doExportProjectDxf}
                disabled={projectBusy !== ''}
                className="studio-topbar-drop-item"
                style={{ opacity: projectBusy ? 0.55 : 1 }}
              >
                {projectBusy === 'dxf' ? (
                  <Loader2 size={14} color="var(--t-accent)" />
                ) : (
                  <FileCode2 size={14} color="var(--t-accent-light)" />
                )}
                <span>{projectBusy === 'dxf' ? 'در حال تولید DXF…' : 'ذخیرهٔ پروژه (DXF)'}</span>
              </button>
              <button
                type="button"
                onClick={doOpenProject}
                disabled={projectBusy !== ''}
                className="studio-topbar-drop-item"
                style={{ opacity: projectBusy ? 0.55 : 1 }}
              >
                {projectBusy === 'open' ? (
                  <Loader2 size={14} color="var(--t-accent)" />
                ) : (
                  <FolderOpen size={14} color="var(--t-accent-light)" />
                )}
                <span>{projectBusy === 'open' ? 'در حال بازکردن…' : 'باز کردن پروژه (JSON)'}</span>
              </button>
              <input
                ref={projectFileRef}
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={handleProjectFileChange}
              />
              {projectStatus && (
                <div
                  style={{
                    margin: '4px 8px 2px',
                    padding: '5px 8px',
                    borderRadius: 8,
                    fontSize: 10.5,
                    fontWeight: 600,
                    lineHeight: 1.5,
                    background:
                      projectStatus.kind === 'ok' ? 'rgba(22,163,74,0.12)' : 'rgba(239,68,68,0.12)',
                    color: projectStatus.kind === 'ok' ? 'var(--t-success-light)' : 'var(--t-danger-light)',
                  }}
                >
                  {projectStatus.text}
                </div>
              )}

              <div className="studio-topbar-drop-divider" />

              <button
                type="button"
                onClick={() => {
                  const next = lang === 'fa' ? 'en' : 'fa';
                  setLangState(next);
                  setAppLang(next);
                }}
                className="studio-topbar-drop-item"
              >
                <Globe size={14} color="var(--t-accent)" />
                <span>{lang === 'fa' ? 'English' : 'فارسی'}</span>
              </button>

              <div className="studio-topbar-drop-divider" />

              <div style={{ padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--t-text)' }}>
                  جنس و متریال کابینت (پیش‌فرض پروژه)
                </div>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 10.5, color: 'var(--t-text-mute)' }}>
                  <span>جنس بدنه (کارکاس):</span>
                  <select
                    value={projectMaterials?.carcassMaterialId || 'white_16'}
                    onChange={(e) => setProjectMaterials?.({ carcassMaterialId: e.target.value })}
                    style={matSelect}
                  >
                    {(catalogs?.materials || [])
                      .filter((m) => m.id !== 'fiber_4')
                      .map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 10.5, color: 'var(--t-text-mute)' }}>
                  <span>جنس جلو / درب و نما:</span>
                  <select
                    value={projectMaterials?.doorMaterialId || 'oak_18'}
                    onChange={(e) => setProjectMaterials?.({ doorMaterialId: e.target.value })}
                    style={matSelect}
                  >
                    {(catalogs?.materials || [])
                      .filter((m) => m.id !== 'fiber_4')
                      .map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 10.5, color: 'var(--t-text-mute)' }}>
                  <span>جنس پشت کابینت:</span>
                  <select
                    value={projectMaterials?.backType || 'fiber_4'}
                    onChange={(e) => setProjectMaterials?.({ backType: e.target.value })}
                    style={matSelect}
                  >
                    {BACK_TYPE_OPTIONS.map((b) => (
                      <option key={b.id} value={b.id}>{b.label}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setProjectMaterials?.({}, { applyToAll: true });
                    setProjectStatus({ kind: 'ok', text: 'متریال بدنه، جلو و پشت روی کل یونیت‌ها اعمال شد.' });
                  }}
                  style={applyAllMatBtn}
                >
                  اعمال به کل یونیت‌های آشپزخانه
                </button>
              </div>

              <div className="studio-topbar-drop-divider" />

              <div style={{ padding: '4px 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11 }}>
                <span style={{ color: 'var(--t-text-mute)' }}>نرخ پایه (m²):</span>
                <NumericInput
                  min={100000}
                  step={100000}
                  value={basePricePerSqm}
                  onChange={(val) => setParam('basePricePerSqm', val)}
                  style={rateInput}
                />
              </div>
              <button
                type="button"
                onClick={() => { setSettingsOpen(false); resetAll(); }}
                className="studio-topbar-drop-item"
                style={{ color: 'var(--t-danger-light)' }}
              >
                <RotateCcw size={14} />
                <span>بازنشانی کل پروژه</span>
              </button>
              <button
                type="button"
                onClick={doNewProject}
                className="studio-topbar-drop-item"
                style={{ color: 'var(--t-danger-light)' }}
              >
                <FilePlus2 size={14} />
                <span>پروژهٔ تازه (پاک‌کردن سفارش‌ها)</span>
              </button>
            </div>
          )}
        </div>

        {embedded && typeof onCommitToWizard === 'function' && (
          <button type="button" onClick={onCommitToWizard} className="studio-topbar-commit">
            <Check size={14} />
            <span>ثبت و انتقال به مرحله ۳</span>
          </button>
        )}
      </div>

      {newProjectConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-project-confirm-title"
          style={confirmOverlay}
          onClick={() => setNewProjectConfirmOpen(false)}
        >
          <div style={confirmCard} onClick={(e) => e.stopPropagation()}>
            <h4 id="new-project-confirm-title" style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--t-text)' }}>
              ایجاد پروژهٔ تازه؟
            </h4>
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.7, color: 'var(--t-text-mute)' }}>
              همهٔ سفارش‌ها و یونیت‌های دیوار پاک می‌شوند. کاتالوگ‌ها، طرح‌های سفارشی و تم حفظ می‌شوند.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                onClick={() => setNewProjectConfirmOpen(false)}
                style={confirmCancelBtn}
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={confirmNewProject}
                style={confirmDangerBtn}
              >
                پاک‌کردن و شروع پروژهٔ تازه
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

const matSelect = {
  width: '100%',
  padding: '5px 7px',
  borderRadius: 8,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  fontSize: 11,
  outline: 'none',
};

const applyAllMatBtn = {
  marginTop: 2,
  padding: '6px 9px',
  borderRadius: 8,
  border: '1px solid var(--t-accent)',
  background: 'rgba(2, 132, 199, 0.14)',
  color: 'var(--t-accent-light)',
  fontSize: 11,
  fontWeight: 600,
  cursor: 'pointer',
  textAlign: 'center',
};

const rateInput = {
  width: 86,
  padding: '3px 7px',
  borderRadius: 7,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-deep)',
  color: 'var(--t-accent-light)',
  fontSize: 11,
  textAlign: 'left',
};

const confirmOverlay = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(2, 6, 23, 0.72)',
  backdropFilter: 'blur(6px)',
  zIndex: 1200,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 16,
  direction: 'rtl',
};

const confirmCard = {
  width: 'min(420px, 100%)',
  background: 'var(--t-bg-modal)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 14,
  padding: '18px 20px',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  boxShadow: '0 20px 50px rgba(0,0,0,0.45)',
};

const confirmCancelBtn = {
  padding: '6px 13px',
  borderRadius: 8,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-panel)',
  color: 'var(--t-text)',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
};

const confirmDangerBtn = {
  padding: '6px 13px',
  borderRadius: 8,
  border: 'none',
  background: 'var(--t-danger, #ef4444)',
  color: '#fff',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};

export default TopNavbar;
