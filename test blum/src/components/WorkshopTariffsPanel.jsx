import React, { useState } from 'react';
import {
  DEFAULT_TARIFFS,
  getSavedTariffs,
  saveTariffs,
} from '../utils/pricingEngine';
import { useDoorStore } from '../store/useDoorStore';
import { NumericInput } from './NumericInput';
import {
  Coins,
  Scissors,
  Wrench,
  Percent,
  RotateCcw,
  Save,
  Check,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';

export function WorkshopTariffsPanel({ onClose }) {
  const [tariffs, setTariffs] = useState(() => getSavedTariffs());
  const [activeSubTab, setActiveSubTab] = useState('materials'); // 'materials' | 'services' | 'hardware' | 'financial'
  const [savedNotice, setSavedNotice] = useState(false);

  const [showNewServiceForm, setShowNewServiceForm] = useState(false);
  const [newSvcName, setNewSvcName] = useState('');
  const [newSvcCat, setNewSvcCat] = useState('CNC');
  const [newSvcUnit, setNewSvcUnit] = useState('مترمربع');
  const [newSvcRate, setNewSvcRate] = useState('');
  const [newSvcQty, setNewSvcQty] = useState('0');
  const [newSvcNote, setNewSvcNote] = useState('');

  const [showNewSheetForm, setShowNewSheetForm] = useState(false);
  const [newSheetName, setNewSheetName] = useState('');
  const [newSheetThickness, setNewSheetThickness] = useState('16');
  const [newSheetPrice, setNewSheetPrice] = useState('');
  const [newSheetColor, setNewSheetColor] = useState('#e2e8f0');

  const persistTariffs = (nextTariffs) => {
    setTariffs(nextTariffs);
    saveTariffs(nextTariffs);
  };

  const handleAddCustomService = (e) => {
    e.preventDefault();
    const title = newSvcName.trim();
    if (!title) return;
    const item = {
      id: `svc_${Date.now().toString(36)}`,
      name: title,
      category: newSvcCat,
      unit: newSvcUnit,
      rate: Math.max(0, Number(newSvcRate) || 0),
      quantity: Math.max(0, Number(newSvcQty) || 0),
      note: newSvcNote.trim(),
      enabled: true,
    };
    const next = {
      ...tariffs,
      customServices: [...(tariffs.customServices || []), item],
    };
    persistTariffs(next);
    setNewSvcName('');
    setNewSvcRate('');
    setNewSvcQty('0');
    setNewSvcNote('');
    setShowNewServiceForm(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleUpdateCustomService = (id, patch) => {
    const next = {
      ...tariffs,
      customServices: (tariffs.customServices || []).map((s) =>
        s.id === id ? { ...s, ...patch } : s,
      ),
    };
    persistTariffs(next);
  };

  const handleRemoveCustomService = (id) => {
    const next = {
      ...tariffs,
      customServices: (tariffs.customServices || []).filter((s) => s.id !== id),
    };
    persistTariffs(next);
  };

  const handleAddCustomSheet = (e) => {
    e.preventDefault();
    const label = newSheetName.trim();
    if (!label) return;
    const id = `sheet_${Date.now().toString(36)}`;
    const pricePerSheet = Math.max(0, Number(newSheetPrice) || 0);
    const thickness = Math.max(3, Number(newSheetThickness) || 16);
    const sheetEntry = {
      id,
      label,
      thickness,
      pricePerSheet,
      color: newSheetColor || '#e2e8f0',
    };
    const next = {
      ...tariffs,
      sheetPrices: { ...tariffs.sheetPrices, [id]: pricePerSheet },
      customSheets: [...(tariffs.customSheets || []), sheetEntry],
    };
    persistTariffs(next);

    // ثبت هم‌زمان ورق جدید در کاتالوگ طراحی استودیو برای انتخاب مستقیم روی یونیت‌ها
    try {
      const store = useDoorStore.getState();
      store.upsertCatalogItem?.('materials', {
        id,
        label: `${label} (${thickness} میل)`,
        thickness,
        sheetWidth: 2440,
        sheetHeight: 1220,
        kerf: 4,
        trim: 10,
        defaultAllowRotation: true,
        color: newSheetColor || '#e2e8f0',
        badgeColor: newSheetColor || '#e2e8f0',
        pricePerSqm: Math.round(pricePerSheet / 2.977),
        stockCount: null,
        active: true,
      });
    } catch {
      // ignore if store unavailable in isolated render
    }

    setNewSheetName('');
    setNewSheetPrice('');
    setShowNewSheetForm(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleRemoveCustomSheet = (id) => {
    const nextPrices = { ...tariffs.sheetPrices };
    delete nextPrices[id];
    const next = {
      ...tariffs,
      sheetPrices: nextPrices,
      customSheets: (tariffs.customSheets || []).filter((s) => s.id !== id),
    };
    persistTariffs(next);
  };

  const handleUpdate = (category, field, value) => {
    setTariffs((prev) => ({
      ...prev,
      [category]: {
        ...prev[category],
        [field]: Number(value) || 0,
      },
    }));
  };

  const handleSave = () => {
    saveTariffs(tariffs);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleReset = () => {
    if (window.confirm('آیا مایل به بازنشانی تمام تعرفه‌ها به نرخ‌های استاندارد کارگاهی هستید؟')) {
      setTariffs(DEFAULT_TARIFFS);
      saveTariffs(DEFAULT_TARIFFS);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    }
  };

  return (
    <div style={panelContainer}>
      {/* سربرگ پنل تنظیمات تعرفه */}
      <div style={headerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={iconBadgeStyle}>
            <Coins size={22} color="#fff" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, color: 'var(--t-text)', fontWeight: 800 }}>
              تنظیمات تعرفه خدمات، مصالح و قوانین مالی کارگاه
            </h2>
            <span style={{ fontSize: 12, color: 'var(--t-text-mute)' }}>
              مبنای محاسبات فاکتور رسمی، بهای تمام‌شده مستقیم و حاشیه سود کارگاه (Warehouse OS)
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {savedNotice && (
            <div style={toastBadge}>
              <Check size={14} color="var(--t-success)" />
              <span>ذخیره شد</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setActiveSubTab('services');
              setShowNewServiceForm(true);
            }}
            style={addActionBtnStyle}
          >
            <Plus size={15} />
            <span>اضافه کردن اجرت یا خدمات جدید</span>
          </button>

          <button onClick={handleReset} style={resetBtnStyle} title="بازگرداندن به حالت پیش‌فرض">
            <RotateCcw size={15} />
            <span>نرخ پیش‌فرض</span>
          </button>

          <button onClick={handleSave} style={saveBtnStyle}>
            <Save size={15} />
            <span>ذخیره دائمی تعرفه‌ها</span>
          </button>

          {onClose && (
            <button onClick={onClose} style={closeBtnStyle}>
              بستن
            </button>
          )}
        </div>
      </div>

      {/* تب‌های دسته‌بندی نرخ‌ها */}
      <div style={subTabsNav}>
        <button
          onClick={() => setActiveSubTab('materials')}
          style={{
            ...subTabBtn,
            background: activeSubTab === 'materials' ? 'var(--t-accent)' : 'transparent',
            color: activeSubTab === 'materials' ? '#fff' : 'var(--t-text-mute)',
          }}
        >
          <Layers size={16} />
          <span>۱. نرخ خرید هر ورق خام (MDF & Wood)</span>
        </button>

        <button
          onClick={() => setActiveSubTab('services')}
          style={{
            ...subTabBtn,
            background: activeSubTab === 'services' ? 'var(--t-accent)' : 'transparent',
            color: activeSubTab === 'services' ? '#fff' : 'var(--t-text-mute)',
          }}
        >
          <Scissors size={16} />
          <span>۲. اجرت برش، نوار PVC، CNC و خدمات</span>
        </button>

        <button
          onClick={() => setActiveSubTab('hardware')}
          style={{
            ...subTabBtn,
            background: activeSubTab === 'hardware' ? 'var(--t-accent)' : 'transparent',
            color: activeSubTab === 'hardware' ? '#fff' : 'var(--t-text-mute)',
          }}
        >
          <Wrench size={16} />
          <span>۳. نرخ واحد یراق‌آلات مصرفی (BOM)</span>
        </button>

        <button
          onClick={() => setActiveSubTab('financial')}
          style={{
            ...subTabBtn,
            background: activeSubTab === 'financial' ? 'var(--t-accent)' : 'transparent',
            color: activeSubTab === 'financial' ? '#fff' : 'var(--t-text-mute)',
          }}
        >
          <Percent size={16} />
          <span>۴. ضرایب سود، سربار کارگاه و اجرت نصب</span>
        </button>
      </div>

      {/* بدنه ورودی‌های تنظیمات */}
      <div style={bodyContent}>
        {/* ۱. متریال و ورق‌ها */}
        {activeSubTab === 'materials' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 13, color: 'var(--t-text-mute)' }}>
                نرخ خرید ورق‌های خام و افزودن بار جدید به کاتالوگ طراحی
              </span>
              <button
                type="button"
                onClick={() => setShowNewSheetForm((v) => !v)}
                style={addActionBtnStyle}
              >
                <Plus size={14} />
                <span>اضافه کردن ورق خام جدید</span>
              </button>
            </div>

            {showNewSheetForm && (
              <form onSubmit={handleAddCustomSheet} style={newItemFormCard}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--t-text)', marginBottom: 8 }}>
                  تعریف ورق خام جدید (افزودن خودکار به کاتالوگ کارگاه)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                  <label style={formFieldCol}>
                    <span>نام ورق خام</span>
                    <input
                      required
                      type="text"
                      placeholder="مثلاً: ام‌دی‌اف پویا طرح چوب"
                      value={newSheetName}
                      onChange={(e) => setNewSheetName(e.target.value)}
                      style={formTextInput}
                    />
                  </label>
                  <label style={formFieldCol}>
                    <span>ضخامت (mm)</span>
                    <NumericInput
                      min={3}
                      max={40}
                      value={newSheetThickness}
                      onChange={(val) => setNewSheetThickness(String(val))}
                      style={formTextInput}
                      dir="ltr"
                    />
                  </label>
                  <label style={formFieldCol}>
                    <span>قیمت هر ورق (تومان)</span>
                    <NumericInput
                      required
                      min={0}
                      step={50000}
                      emptyValue=""
                      placeholder="۲۵۰۰۰۰۰"
                      value={newSheetPrice}
                      onChange={(val) => setNewSheetPrice(val === '' ? '' : String(val))}
                      style={formTextInput}
                      dir="ltr"
                    />
                  </label>
                  <label style={formFieldCol}>
                    <span>رنگ نمایشی</span>
                    <input
                      type="color"
                      value={newSheetColor}
                      onChange={(e) => setNewSheetColor(e.target.value)}
                      style={{ ...formTextInput, padding: 2, height: 34 }}
                    />
                  </label>
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
                  <button type="button" onClick={() => setShowNewSheetForm(false)} style={closeBtnStyle}>
                    انصراف
                  </button>
                  <button type="submit" style={saveBtnStyle}>
                    <Plus size={14} />
                    <span>ثبت ورق جدید</span>
                  </button>
                </div>
              </form>
            )}

            {(tariffs.customSheets || []).length > 0 && (
              <div style={gridTwoCols}>
                {(tariffs.customSheets || []).map((cs) => (
                  <div key={cs.id} style={{ ...fieldCard, borderColor: 'var(--t-accent)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label style={fieldLabel}>
                        {cs.label} ({cs.thickness} میل)
                      </label>
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomSheet(cs.id)}
                        style={{ ...resetBtnStyle, padding: '4px 8px', color: 'var(--t-danger-light)' }}
                        title="حذف ورق سفارشی"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div style={inputWrapper}>
                      <NumericInput
                        min={0}
                        step={50000}
                        value={tariffs.sheetPrices[cs.id] ?? cs.pricePerSheet ?? 0}
                        onChange={(val) => handleUpdate('sheetPrices', cs.id, val)}
                        style={numberInput}
                      />
                      <span style={inputUnit}>تومان / ورق</span>
                    </div>
                    <span style={hintText}>ورق سفارشی اضافه‌شده به انبار و کاتالوگ طراحی</span>
                  </div>
                ))}
              </div>
            )}

          <div style={gridTwoCols}>
            <div style={fieldCard}>
              <label style={fieldLabel}>ام‌دی‌اف سفید صابونی ۱۶ میل (۲۴۴×۱۲۲):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={50000}
                  value={tariffs.sheetPrices.white_16}
                  onChange={(val) => handleUpdate('sheetPrices', 'white_16', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / ورق</span>
              </div>
              <span style={hintText}>مخصوص بدنه اصلی یونیت، طبقات و قیدها</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>ام‌دی‌اف روکش بلوط ۱۸ میل (۲۴۴×۱۲۲):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={50000}
                  value={tariffs.sheetPrices.oak_18}
                  onChange={(val) => handleUpdate('sheetPrices', 'oak_18', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / ورق</span>
              </div>
              <span style={hintText}>مخصوص درب‌های سی‌ان‌سی و نماهای کلاسیک</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>ام‌دی‌اف روکش گردو ۱۸ میل (۲۴۴×۱۲۲):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={50000}
                  value={tariffs.sheetPrices.walnut_18}
                  onChange={(val) => handleUpdate('sheetPrices', 'walnut_18', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / ورق</span>
              </div>
              <span style={hintText}>روکش طبیعی با جهت رگه چوب ثابت</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>ورق هایگلاس براق ۱۶ میل (۲۴۴×۱۲۲):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={50000}
                  value={tariffs.sheetPrices.highgloss_16}
                  onChange={(val) => handleUpdate('sheetPrices', 'highgloss_16', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / ورق</span>
              </div>
              <span style={hintText}>روکش‌های پلیمری ضدخش مدرن</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>فیبر پشت ۳ یا ۴ میل سفید (۲۴۴×۱۲۲):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={20000}
                  value={tariffs.sheetPrices.fiber_4}
                  onChange={(val) => handleUpdate('sheetPrices', 'fiber_4', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / ورق</span>
              </div>
              <span style={hintText}>پشت‌بند یونیت‌های کابینت و کفی کشوها</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>نرخ پایه سایر ورق‌های سفارشی:</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={50000}
                  value={tariffs.sheetPrices.default_sheet}
                  onChange={(val) => handleUpdate('sheetPrices', 'default_sheet', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / ورق</span>
              </div>
              <span style={hintText}>برای قطعات ورودی سریع با جنس متفرقه</span>
            </div>
          </div>
          </div>
        )}

        {/* ۲. اجرت‌ها و خدمات کارگاه */}
        {activeSubTab === 'services' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 13, color: 'var(--t-text-mute)' }}>
                اجرت‌های ثابت برش، نوار و خدمات متنوع CNC (حک، کف‌تراش، برش خاص و ...)
              </span>
              <button
                type="button"
                onClick={() => setShowNewServiceForm((v) => !v)}
                style={addActionBtnStyle}
              >
                <Plus size={14} />
                <span>اضافه کردن اجرت یا خدمات جدید</span>
              </button>
            </div>

            {showNewServiceForm && (
              <form onSubmit={handleAddCustomService} style={newItemFormCard}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--t-text)', marginBottom: 8 }}>
                  تعریف اجرت یا خدمت جدید (CNC / برش / کارگاهی)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                  <label style={formFieldCol}>
                    <span>نام خدمت / اجرت</span>
                    <input
                      required
                      type="text"
                      placeholder="مثلاً: سی‌ان‌سی کف‌تراش یا حکاکی"
                      value={newSvcName}
                      onChange={(e) => setNewSvcName(e.target.value)}
                      style={formTextInput}
                    />
                  </label>
                  <label style={formFieldCol}>
                    <span>دسته</span>
                    <select value={newSvcCat} onChange={(e) => setNewSvcCat(e.target.value)} style={formTextInput}>
                      <option value="CNC">خدمات CNC (حک / کف‌تراش / خاص)</option>
                      <option value="برش">اجرت برش موردی</option>
                      <option value="پرداخت">رنگ و وکیوم</option>
                      <option value="سایر">سایر خدمات</option>
                    </select>
                  </label>
                  <label style={formFieldCol}>
                    <span>واحد محاسبه</span>
                    <select value={newSvcUnit} onChange={(e) => setNewSvcUnit(e.target.value)} style={formTextInput}>
                      <option value="مترمربع">مترمربع</option>
                      <option value="متر طول">متر طول</option>
                      <option value="ورق">ورق</option>
                      <option value="عدد">عدد</option>
                      <option value="پروژه">پروژه</option>
                    </select>
                  </label>
                  <label style={formFieldCol}>
                    <span>نرخ واحد (تومان)</span>
                    <NumericInput
                      required
                      min={0}
                      step={10000}
                      emptyValue=""
                      placeholder="۱۵۰۰۰۰"
                      value={newSvcRate}
                      onChange={(val) => setNewSvcRate(val === '' ? '' : String(val))}
                      style={formTextInput}
                      dir="ltr"
                    />
                  </label>
                  <label style={formFieldCol}>
                    <span>مقدار پیش‌فرض در فاکتور</span>
                    <NumericInput
                      min={0}
                      step={0.5}
                      allowDecimal
                      value={newSvcQty}
                      onChange={(val) => setNewSvcQty(String(val))}
                      style={formTextInput}
                      dir="ltr"
                    />
                  </label>
                </div>
                <label style={{ ...formFieldCol, marginTop: 8 }}>
                  <span>توضیحات (اختیاری)</span>
                  <input
                    type="text"
                    placeholder="جزئیات ابزار، عمق تراش یا نوع برش..."
                    value={newSvcNote}
                    onChange={(e) => setNewSvcNote(e.target.value)}
                    style={formTextInput}
                  />
                </label>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
                  <button type="button" onClick={() => setShowNewServiceForm(false)} style={closeBtnStyle}>
                    انصراف
                  </button>
                  <button type="submit" style={saveBtnStyle}>
                    <Plus size={14} />
                    <span>ثبت خدمت جدید</span>
                  </button>
                </div>
              </form>
            )}

            {(tariffs.customServices || []).length > 0 && (
              <div style={gridTwoCols}>
                {(tariffs.customServices || []).map((svc) => (
                  <div key={svc.id} style={{ ...fieldCard, borderColor: svc.enabled === false ? 'var(--t-border)' : 'var(--t-accent)', opacity: svc.enabled === false ? 0.65 : 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <label style={fieldLabel}>
                        [{svc.category || 'CNC'}] {svc.name}
                      </label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--t-text-mute)', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={svc.enabled !== false}
                            onChange={(e) => handleUpdateCustomService(svc.id, { enabled: e.target.checked })}
                          />
                          <span>فعال</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => handleRemoveCustomService(svc.id)}
                          style={{ ...resetBtnStyle, padding: '4px 8px', color: 'var(--t-danger-light)' }}
                          title="حذف خدمت"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 8 }}>
                      <div style={inputWrapper}>
                        <NumericInput
                          min={0}
                          step={10000}
                          value={svc.rate ?? 0}
                          onChange={(val) => handleUpdateCustomService(svc.id, { rate: Math.max(0, Number(val) || 0) })}
                          style={numberInput}
                        />
                        <span style={inputUnit}>تومان / {svc.unit}</span>
                      </div>
                      <div style={inputWrapper}>
                        <NumericInput
                          min={0}
                          step={0.5}
                          allowDecimal
                          value={svc.quantity ?? 0}
                          onChange={(val) => handleUpdateCustomService(svc.id, { quantity: Math.max(0, Number(val) || 0) })}
                          style={numberInput}
                        />
                        <span style={inputUnit}>مقدار</span>
                      </div>
                    </div>
                    {svc.note && <span style={hintText}>{svc.note}</span>}
                  </div>
                ))}
              </div>
            )}

          <div style={gridTwoCols}>
            <div style={fieldCard}>
              <label style={fieldLabel}>اجرت برش با دستگاه پانل‌بر یا دورکن:</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={10000}
                  value={tariffs.workshopServices.cutPerSheet}
                  onChange={(val) => handleUpdate('workshopServices', 'cutPerSheet', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر ورق</span>
              </div>
              <span style={hintText}>محاسبه مستقیم بر اساس تعداد ورق‌های چیده‌شده Nesting</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>نوار لبه پی‌وی‌سی ۲ میل (شامل نوار و چسب حرارتی):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={2000}
                  value={tariffs.workshopServices.pvc2mmPerMeter}
                  onChange={(val) => handleUpdate('workshopServices', 'pvc2mmPerMeter', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر متر طول</span>
              </div>
              <span style={hintText}>مخصوص لبه‌های بیرونی نمایان و دور درب‌ها</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>نوار لبه پی‌وی‌سی ۱ میل (نوارکاری بدنه داخلی):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={2000}
                  value={tariffs.workshopServices.pvc1mmPerMeter}
                  onChange={(val) => handleUpdate('workshopServices', 'pvc1mmPerMeter', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر متر طول</span>
              </div>
              <span style={hintText}>مخصوص لبه‌های بالا و پایین دیواره‌ها</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>ضریب پرتی و خاک‌خور نوار PVC:</label>
              <div style={inputWrapper}>
                <NumericInput
                  step={1}
                  min={0}
                  max={50}
                  value={tariffs.workshopServices.pvcWastePercent}
                  onChange={(val) => handleUpdate('workshopServices', 'pvcWastePercent', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>درصد اضافه (%)</span>
              </div>
              <span style={hintText}>سر و ته نوار و برش‌های دستگاه لبه‌چسبان (پیش‌فرض: ۱۵٪)</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>اجرت فارسی‌بر کردن لبه‌ها (۴۵ درجه):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={5000}
                  value={tariffs.workshopServices.miter45PerMeter}
                  onChange={(val) => handleUpdate('workshopServices', 'miter45PerMeter', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر متر طول</span>
              </div>
              <span style={hintText}>مخصوص نماهای بدون نوار و اتصال فارسی</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>اجرت فرزکاری شیار لاینر نوری توکار:</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={5000}
                  value={tariffs.workshopServices.lightLinerGroovePerMeter}
                  onChange={(val) => handleUpdate('workshopServices', 'lightLinerGroovePerMeter', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر متر طول</span>
              </div>
              <span style={hintText}>شیار با عمق و عرض استاندارد نور مخفی زیر کابینت هوایی</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>اجرت شیار و نصب نوار استیل / طلایی (T-profile):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={5000}
                  value={tariffs.workshopServices.steelStripPerMeter}
                  onChange={(val) => handleUpdate('workshopServices', 'steelStripPerMeter', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر متر طول</span>
              </div>
              <span style={hintText}>شیار تیغ اره و کوبیدن نوار استیل تزیینی</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>اجرت ماشین‌کاری CNC درب و نماهای طرح‌دار:</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={20000}
                  value={tariffs.workshopServices.cncDoorPerSqm}
                  onChange={(val) => handleUpdate('workshopServices', 'cncDoorPerSqm', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر مترمربع</span>
              </div>
              <span style={hintText}>کدزنی، حکاکی و ابزارخوری درب‌های شیکر و قاب دوبل</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>اجرت سنباده‌کاری و روکش وکیوم / رنگ پلی‌اورتان:</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={30000}
                  value={tariffs.workshopServices.sandingVacuumPerSqm}
                  onChange={(val) => handleUpdate('workshopServices', 'sandingVacuumPerSqm', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر مترمربع</span>
              </div>
              <span style={hintText}>چسب وکیوم، پرس روکش ممبران PVC یا رنگ مات/براق</span>
            </div>
          </div>
          </div>
        )}

        {/* ۳. یراق‌آلات (Hardware BOM) */}
        {activeSubTab === 'hardware' && (
          <div style={gridTwoCols}>
            <div style={fieldCard}>
              <label style={fieldLabel}>لولا گازور پمپی آرام‌بند کلیپسی (Soft-Close):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={5000}
                  value={tariffs.hardwareBOM.hingeSoftClose}
                  onChange={(val) => handleUpdate('hardwareBOM', 'hingeSoftClose', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر عدد</span>
              </div>
              <span style={hintText}>پایه کلیپسی ۴ سوراخ با پیچ ریگلاژ</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>ریل تاندم مخفی فول‌اکستنشن با آرام‌بند (جفت):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={20000}
                  value={tariffs.hardwareBOM.drawerSlideTandem}
                  onChange={(val) => handleUpdate('hardwareBOM', 'drawerSlideTandem', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر جفت کشو</span>
              </div>
              <span style={hintText}>ریل‌های مخفی زیر کشو یا ساچمه‌ای ۳ تیکه سنگین</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>جک اتوبوسی دو لنگه تاشو (Aventos HF):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={100000}
                  value={tariffs.hardwareBOM.liftAventosHF}
                  onChange={(val) => handleUpdate('hardwareBOM', 'liftAventosHF', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر پکیج</span>
              </div>
              <span style={hintText}>مکانیزم تاشوی بالارو مخصوص یونیت‌های هوایی عریض</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>جک پمپی گازی تک‌لنگه (۱۰۰ یا ۱۲۰ نیوتن):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={10000}
                  value={tariffs.hardwareBOM.liftGasPiston}
                  onChange={(val) => handleUpdate('hardwareBOM', 'liftGasPiston', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر عدد</span>
              </div>
              <span style={hintText}>جک ساده برای درب‌های داشبوردی یا بالارو ساده</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>پایه رگلاژی قابل تنظیم (همراه با بست پاخور):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={2000}
                  value={tariffs.hardwareBOM.cabinetLeg}
                  onChange={(val) => handleUpdate('hardwareBOM', 'cabinetLeg', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر عدد</span>
              </div>
              <span style={hintText}>پایه پلاستیکی مشکی مقاوم ۱۰۰ تا ۱۴۰ میلیمتری</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>دستگیره فلزی استاندارد (استیل، مشکی مات یا طلایی):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={5000}
                  value={tariffs.hardwareBOM.handleStandard}
                  onChange={(val) => handleUpdate('hardwareBOM', 'handleStandard', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر عدد</span>
              </div>
              <span style={hintText}>شامل پیچ‌های نصب و دستگیره خطی یا دکمه‌ای</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>پروفیل دستگیره مخفی شاخه‌ای (Gola J/L):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={10000}
                  value={tariffs.hardwareBOM.handleProfileGola}
                  onChange={(val) => handleUpdate('hardwareBOM', 'handleProfileGola', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر متر طول</span>
              </div>
              <span style={hintText}>پروفیل آلومینیومی شاخه‌ای افقی یا عمودی</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>پین فلزی طبقه و یراق‌آویز دیواری (کلیپس):</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={1000}
                  value={tariffs.hardwareBOM.hangingBracket}
                  onChange={(val) => handleUpdate('hardwareBOM', 'hangingBracket', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان / هر عدد</span>
              </div>
              <span style={hintText}>براکت مخفی نگه‌دارنده دیواری و پین‌های فولادی</span>
            </div>
          </div>
        )}

        {/* ۴. قوانین مالی و ضرایب سود */}
        {activeSubTab === 'financial' && (
          <div style={gridTwoCols}>
            <div style={fieldCard}>
              <label style={fieldLabel}>درصد سربار و هزینه‌های جاری کارگاه (Overhead):</label>
              <div style={inputWrapper}>
                <NumericInput
                  step={1}
                  min={0}
                  max={40}
                  value={tariffs.financialRules.workshopOverheadPercent}
                  onChange={(val) => handleUpdate('financialRules', 'workshopOverheadPercent', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>درصد (%)</span>
              </div>
              <span style={hintText}>پوشش استهلاک تیغ اره، برق، چسب، پیچ و فرسایش ابزارها</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>درصد حاشیه سود خالص کارگاه (Profit Margin):</label>
              <div style={inputWrapper}>
                <NumericInput
                  step={1}
                  min={5}
                  max={60}
                  value={tariffs.financialRules.profitMarginPercent}
                  onChange={(val) => handleUpdate('financialRules', 'profitMarginPercent', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>درصد سود (%)</span>
              </div>
              <span style={hintText}>سود مستقیم کارگاه که به بهای تمام‌شده اضافه می‌شود</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>درصد اجرت حمل، طبقات و نصب کامل در محل پروژه:</label>
              <div style={inputWrapper}>
                <NumericInput
                  step={1}
                  min={0}
                  max={35}
                  value={tariffs.financialRules.installationPercent}
                  onChange={(val) => handleUpdate('financialRules', 'installationPercent', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>درصد نصب (%)</span>
              </div>
              <span style={hintText}>محاسبه بر روی کل مبلغ ساخت یونیت‌ها (پیش‌فرض: ۱۵٪)</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>کرایه ثابت بارگیری و وانت/نیسان حمل به پروژه:</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={100000}
                  value={tariffs.financialRules.transportFlatCost}
                  onChange={(val) => handleUpdate('financialRules', 'transportFlatCost', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان ثابت</span>
              </div>
              <span style={hintText}>هزینه کرایه خودروی باربری شهری</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>درصد پیش‌پرداخت بیعانه جهت آغاز ساخت:</label>
              <div style={inputWrapper}>
                <NumericInput
                  step={5}
                  min={20}
                  max={90}
                  value={tariffs.financialRules.advancePaymentPercent}
                  onChange={(val) => handleUpdate('financialRules', 'advancePaymentPercent', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>درصد بیعانه (%)</span>
              </div>
              <span style={hintText}>مبلغی که در فاکتور رسمی به عنوان پیش‌پرداخت درج می‌گردد</span>
            </div>

            <div style={fieldCard}>
              <label style={fieldLabel}>مبلغ تخفیف ویژه ریالی روی کل فاکتور:</label>
              <div style={inputWrapper}>
                <NumericInput
                  min={0}
                  step={100000}
                  value={tariffs.financialRules.discountAmount}
                  onChange={(val) => handleUpdate('financialRules', 'discountAmount', val)}
                  style={numberInput}
                />
                <span style={inputUnit}>تومان تخفیف</span>
              </div>
              <span style={hintText}>کسر مستقیم از مانده قابل پرداخت مشتری</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const panelContainer = {
  background: 'var(--t-bg-deep)',
  color: 'var(--t-text)',
  padding: '24px',
  height: '100%',
  overflowY: 'auto',
  direction: 'rtl',
  fontFamily: 'inherit',
};

const headerStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  paddingBottom: 20,
  borderBottom: '1px solid var(--t-border)',
  flexWrap: 'wrap',
  gap: 14,
};

const iconBadgeStyle = {
  width: 44,
  height: 44,
  borderRadius: 10,
  background: 'linear-gradient(135deg, var(--t-accent), var(--t-accent-light))',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxShadow: '0 4px 14px rgba(14, 165, 233, 0.3)',
};

const saveBtnStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '8px 16px',
  background: 'var(--t-success)',
  color: '#fff',
  border: 'none',
  borderRadius: 8,
  fontSize: 13,
  fontWeight: 'bold',
  cursor: 'pointer',
  boxShadow: '0 2px 10px rgba(5, 150, 105, 0.3)',
};

const resetBtnStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '8px 14px',
  background: 'var(--t-border)',
  color: 'var(--t-text-mute)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 8,
  fontSize: 12,
  cursor: 'pointer',
};

const closeBtnStyle = {
  padding: '8px 16px',
  background: 'transparent',
  color: 'var(--t-text-soft2)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 8,
  fontSize: 13,
  cursor: 'pointer',
};

const toastBadge = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  background: '#064e3b',
  color: '#6ee7b7',
  padding: '4px 10px',
  borderRadius: 6,
  fontSize: 12,
  fontWeight: 'bold',
  border: '1px solid var(--t-success)',
};

const subTabsNav = {
  display: 'flex',
  gap: 8,
  marginTop: 20,
  padding: 4,
  background: 'var(--t-bg-panel)',
  borderRadius: 10,
  border: '1px solid var(--t-border)',
  flexWrap: 'wrap',
};

const subTabBtn = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '10px 16px',
  border: 'none',
  borderRadius: 8,
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  transition: 'all 0.2s ease',
};

const bodyContent = {
  marginTop: 24,
  maxWidth: 1100,
};

const gridTwoCols = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(460px, 1fr))',
  gap: 16,
};

const fieldCard = {
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-border)',
  borderRadius: 10,
  padding: '14px 18px',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
};

const fieldLabel = {
  fontSize: 13,
  fontWeight: 600,
  color: 'var(--t-text-soft)',
};

const inputWrapper = {
  display: 'flex',
  alignItems: 'center',
  background: 'var(--t-bg-app)',
  border: '1px solid var(--t-border-strong)',
  borderRadius: 6,
  overflow: 'hidden',
  padding: '4px 8px',
};

const numberInput = {
  flex: 1,
  background: 'transparent',
  border: 'none',
  color: 'var(--t-accent-light)',
  fontSize: 15,
  fontWeight: 'bold',
  fontFamily: 'monospace',
  outline: 'none',
  textAlign: 'left',
  direction: 'ltr',
};

const inputUnit = {
  fontSize: 12,
  color: 'var(--t-text-mute)',
  marginRight: 6,
};

const hintText = {
  fontSize: 11,
  color: 'var(--t-text-faint)',
};

const addActionBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '7px 13px',
  background: 'rgba(2, 132, 199, 0.16)',
  color: 'var(--t-accent-light)',
  border: '1px solid var(--t-accent)',
  borderRadius: 8,
  fontSize: 12.5,
  fontWeight: 700,
  cursor: 'pointer',
};

const newItemFormCard = {
  background: 'var(--t-bg-panel)',
  border: '1px solid var(--t-accent)',
  borderRadius: 10,
  padding: 16,
};

const formFieldCol = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  fontSize: 11.5,
  fontWeight: 600,
  color: 'var(--t-text-mute)',
};

const formTextInput = {
  width: '100%',
  padding: '6px 9px',
  borderRadius: 6,
  border: '1px solid var(--t-border-strong)',
  background: 'var(--t-bg-app)',
  color: 'var(--t-text)',
  fontSize: 12,
  outline: 'none',
};
