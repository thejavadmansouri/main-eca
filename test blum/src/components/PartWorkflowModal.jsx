import React, { useState } from 'react';
import { generateDefaultWorkflow } from '../utils/workflowGenerator';
import { printPartLabel } from '../utils/printLabel5x5';
import {
  X,
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  Printer,
  Edit3,
  Copy,
  Layers,
} from 'lucide-react';

export function PartWorkflowModal({
  part,
  savedWorkflow,
  orderName = 'سفارش کارگاهی',
  partIndex = 1,
  totalParts = 1,
  onSave,
  onApplyToSimilar,
  onClose,
  onMarkCut,
}) {
  const [steps, setSteps] = useState(() => {
    if (!part) return [];
    return savedWorkflow && savedWorkflow.length > 0
      ? savedWorkflow
      : generateDefaultWorkflow(part);
  });
  const [isEditing, setIsEditing] = useState(false);
  const [newStepTitle, setNewStepTitle] = useState('');
  const [newStationBadge, setNewStationBadge] = useState('کارگاهی');
  const [printSuccess, setPrintSuccess] = useState(false);

  if (!part) return null;

  const toggleDone = (id) => {
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id === id) {
          const nextDone = !s.done;
          // اگر مرحله برش تیک خورد، به کامپوننت والد اطلاع بده
          if (id === 'cut' && onMarkCut) {
            onMarkCut(part.id, nextDone);
          }
          return { ...s, done: nextDone };
        }
        return s;
      })
    );
  };

  const toggleActive = (id) => {
    setSteps((prev) =>
      prev.map((s) => (s.id === id ? { ...s, active: !s.active } : s))
    );
  };

  const updateNote = (id, note) => {
    setSteps((prev) =>
      prev.map((s) => (s.id === id ? { ...s, note } : s))
    );
  };

  const deleteStep = (id) => {
    setSteps((prev) => prev.filter((s) => s.id !== id));
  };

  const addCustomStep = () => {
    if (!newStepTitle.trim()) return;
    setSteps((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        code: newStationBadge,
        title: newStepTitle.trim(),
        stationBadge: `${prev.length + 1}: ${newStationBadge}`,
        active: true,
        done: false,
        note: '',
      },
    ]);
    setNewStepTitle('');
  };

  const handlePrint = async () => {
    await printPartLabel({
      part,
      orderName,
      partIndex,
      totalParts,
      workflow: steps,
    });

    // پس از چاپ لیبل، مرحله برش را خودکار تیک می‌زنیم و وضعیت را ثبت می‌کنیم
    setSteps((prev) =>
      prev.map((s) => (s.id === 'cut' ? { ...s, done: true } : s))
    );
    if (onMarkCut) {
      onMarkCut(part.id, true);
    }

    setPrintSuccess(true);
    setTimeout(() => setPrintSuccess(false), 2500);
  };

  const handleSave = () => {
    if (onSave) {
      onSave(part.id, steps);
    }
    onClose();
  };

  const handleApplySimilar = () => {
    if (onApplyToSimilar) {
      onApplyToSimilar(part.name, steps);
    }
    if (onSave) {
      onSave(part.id, steps);
    }
    onClose();
  };

  const activeSteps = steps.filter((s) => s.active);
  const completedCount = activeSteps.filter((s) => s.done).length;
  const progressPercent = activeSteps.length > 0 ? Math.round((completedCount / activeSteps.length) * 100) : 0;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(5, 10, 20, 0.75)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        fontFamily: 'inherit',
      }}
      dir="rtl"
    >
      <div
        style={{
          width: '100%',
          maxWidth: 620,
          background: 'var(--t-bg-panel)',
          color: 'var(--t-text)',
          borderRadius: 20,
          border: '1px solid var(--t-border-strong)',
          boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.8)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '88vh',
        }}
      >
        {/* هدر مودال */}
        <div
          style={{
            padding: '16px 20px',
            background: 'var(--t-border)',
            borderBottom: '1px solid var(--t-border-strong)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: 'var(--t-accent)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Layers size={18} color="#fff" />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--t-text)' }}>
                  {part.name}
                </h3>
                <span style={{ fontSize: 12, color: 'var(--t-text-mute)' }}>
                  ابعاد: {part.width} × {part.height} mm {part.thickness ? `| ضخامت: ${part.thickness} mm` : ''}
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {/* دکمه چاپ سریع لیبل */}
            <button
              onClick={handlePrint}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 14px',
                borderRadius: 8,
                background: printSuccess ? 'var(--t-success)' : 'var(--t-accent)',
                color: '#fff',
                fontSize: 12,
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                transition: 'all 0.2s',
              }}
              title="چاپ آنی لیبل ۵×۵ سانتی‌متر برای پرینتر حرارتی"
            >
              <Printer size={15} />
              <span>{printSuccess ? 'ارسال شد!' : 'چاپ لیبل ۵×۵'}</span>
            </button>

            <button
              onClick={onClose}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--t-text-mute)',
                cursor: 'pointer',
                padding: 4,
                borderRadius: 6,
              }}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* نوار وضعیت پیشرفت مراحل */}
        <div
          style={{
            padding: '12px 20px',
            background: 'var(--t-bg-row2)',
            borderBottom: '1px solid var(--t-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 5 }}>
              <span style={{ color: 'var(--t-text-soft2)' }}>
                پیشرفت ساخت: <strong>{completedCount} از {activeSteps.length} ایستگاه</strong>
              </span>
              <strong style={{ color: progressPercent === 100 ? 'var(--t-success-light)' : 'var(--t-accent-light)' }}>
                %{progressPercent}
              </strong>
            </div>
            <div style={{ height: 6, background: 'var(--t-border)', borderRadius: 999, overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${progressPercent}%`,
                  background: progressPercent === 100 ? '#22c55e' : 'var(--t-accent)',
                  transition: 'width 0.3s ease',
                }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsEditing(!isEditing)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 11,
              fontWeight: 600,
              padding: '5px 10px',
              borderRadius: 6,
              background: isEditing ? 'var(--t-accent)' : 'var(--t-border)',
              color: isEditing ? '#fff' : 'var(--t-text-soft2)',
              border: '1px solid var(--t-border-strong)',
              cursor: 'pointer',
            }}
          >
            <Edit3 size={13} />
            <span>{isEditing ? 'پایان ویرایش' : 'ویرایش ایستگاه‌ها'}</span>
          </button>
        </div>

        {/* لیست مراحل تولید */}
        <div style={{ padding: 16, overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(isEditing ? steps : activeSteps).map((step, idx) => {
            return (
              <div
                key={step.id}
                style={{
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: step.done
                    ? 'rgba(34, 197, 94, 0.12)'
                    : step.active
                    ? 'var(--t-border)'
                    : 'rgba(30, 41, 59, 0.4)',
                  border: `1px solid ${
                    step.done
                      ? 'var(--t-success)'
                      : step.active
                      ? 'var(--t-border-strong)'
                      : 'var(--t-border)'
                  }`,
                  opacity: isEditing && !step.active ? 0.6 : 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  transition: 'all 0.15s',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {isEditing ? (
                      <input
                        type="checkbox"
                        checked={step.active}
                        onChange={() => toggleActive(step.id)}
                        style={{ width: 16, height: 16, accentColor: 'var(--t-accent)', cursor: 'pointer' }}
                        title="فعال یا غیرفعال در این قطعه"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleDone(step.id)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                          padding: 0,
                          display: 'flex',
                          alignItems: 'center',
                          color: step.done ? '#22c55e' : 'var(--t-text-faint)',
                        }}
                      >
                        {step.done ? <CheckCircle2 size={19} /> : <Circle size={19} />}
                      </button>
                    )}

                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: step.done ? 'var(--t-success-light)' : 'var(--t-text)',
                        textDecoration: step.done ? 'line-through' : 'none',
                      }}
                    >
                      {idx + 1}. {step.title}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        background: '#000',
                        color: 'var(--t-accent-light)',
                        padding: '2px 7px',
                        borderRadius: 4,
                        border: '1px solid var(--t-border-strong)',
                      }}
                    >
                      {idx + 1}: {step.code || step.stationBadge?.replace(/^\d+:\s*/, '') || step.title}
                    </span>

                    {isEditing && (
                      <button
                        type="button"
                        onClick={() => deleteStep(step.id)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--t-danger-light)',
                          cursor: 'pointer',
                          padding: 2,
                        }}
                        title="حذف این مرحله"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {/* یادداشت ایستگاه */}
                {isEditing ? (
                  <input
                    type="text"
                    value={step.note || ''}
                    onChange={(e) => updateNote(step.id, e.target.value)}
                    placeholder="توضیحات و مشخصات این ایستگاه (مثلاً: ابزار R6 یا کد رنگ)..."
                    style={{
                      background: 'var(--t-bg-panel)',
                      border: '1px solid var(--t-border-strong)',
                      borderRadius: 6,
                      color: 'var(--t-text-soft2)',
                      fontSize: 11,
                      padding: '5px 8px',
                      outline: 'none',
                      marginTop: 2,
                    }}
                  />
                ) : (
                  step.note && (
                    <span style={{ fontSize: 11, color: 'var(--t-text-mute)', marginRight: 29 }}>
                      {step.note}
                    </span>
                  )
                )}
              </div>
            );
          })}

          {/* افزودن مرحله سفارشی در حالت ویرایش */}
          {isEditing && (
            <div
              style={{
                marginTop: 8,
                padding: 10,
                borderRadius: 10,
                background: 'var(--t-bg-row2)',
                border: '1px dashed var(--t-border-strong)',
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <input
                type="text"
                placeholder="عنوان مرحله جدید (مثلاً: نصب نوار استیل طلایی)..."
                value={newStepTitle}
                onChange={(e) => setNewStepTitle(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 200,
                  background: 'var(--t-bg-panel)',
                  border: '1px solid var(--t-border-strong)',
                  borderRadius: 6,
                  color: '#fff',
                  fontSize: 12,
                  padding: '6px 10px',
                  outline: 'none',
                }}
              />
              <select
                value={newStationBadge}
                onChange={(e) => setNewStationBadge(e.target.value)}
                style={{
                  background: 'var(--t-bg-panel)',
                  border: '1px solid var(--t-border-strong)',
                  borderRadius: 6,
                  color: 'var(--t-text-soft2)',
                  fontSize: 11,
                  padding: '6px 8px',
                }}
              >
                <option value="CNC">CNC</option>
                <option value="PVC">PVC</option>
                <option value="۴۵°">۴۵°</option>
                <option value="سنباده">سنباده</option>
                <option value="وکیوم">وکیوم</option>
                <option value="رنگ">رنگ</option>
                <option value="شیار">شیار</option>
                <option value="مونتاژ">مونتاژ</option>
                <option value="کارگاهی">کارگاهی</option>
              </select>
              <button
                type="button"
                onClick={addCustomStep}
                style={{
                  background: 'var(--t-accent)',
                  border: 'none',
                  borderRadius: 6,
                  color: '#fff',
                  fontSize: 12,
                  fontWeight: 700,
                  padding: '6px 12px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Plus size={14} />
                <span>افزودن</span>
              </button>
            </div>
          )}
        </div>

        {/* فوتر مودال با دکمه اعمال به همه قطعات مشابه و ذخیره */}
        <div
          style={{
            padding: '12px 20px',
            background: 'var(--t-border)',
            borderTop: '1px solid var(--t-border-strong)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          {onApplyToSimilar ? (
            <button
              type="button"
              onClick={handleApplySimilar}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 12px',
                borderRadius: 8,
                background: 'var(--t-border-strong)',
                color: 'var(--t-text)',
                fontSize: 11,
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
              }}
              title="همین مراحل را برای تمام قطعات با نام مشابه اعمال می‌کند"
            >
              <Copy size={13} />
              <span>اعمال به تمام قطعات «{part.name}»</span>
            </button>
          ) : (
            <div />
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '7px 14px',
                borderRadius: 8,
                background: 'transparent',
                color: 'var(--t-text-mute)',
                fontSize: 12,
                border: '1px solid var(--t-border-strong)',
                cursor: 'pointer',
              }}
            >
              انصراف
            </button>
            <button
              type="button"
              onClick={handleSave}
              style={{
                padding: '7px 18px',
                borderRadius: 8,
                background: 'var(--t-success)',
                color: '#fff',
                fontSize: 12,
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              ذخیره تغییرات
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
