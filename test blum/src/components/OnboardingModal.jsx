"use client";

import React, { useState } from "react";
import {
  X,
  ChevronLeft,
  ChevronRight,
  Grid,
  Box,
  Scissors,
  Package,
  Link2,
  Save,
  Lightbulb,
} from "lucide-react";

const overlay = {
  position: "fixed",
  inset: 0,
  background: "rgba(2,6,23,0.80)",
  backdropFilter: "blur(6px)",
  zIndex: 1000,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 20,
};

const modal = {
  width: "min(640px, 100%)",
  background: "var(--t-bg-app)",
  border: "1px solid var(--t-border-strong)",
  borderRadius: 20,
  overflow: "hidden",
  boxShadow: "0 32px 80px rgba(0,0,0,0.5)",
  display: "flex",
  flexDirection: "column",
};

const slideDot = (active, color) => ({
  width: 8,
  height: 8,
  borderRadius: "50%",
  background: active ? color : "var(--t-border-strong)",
  cursor: "pointer",
  transition: "background 150ms ease",
});

const STEPS = [
  {
    icon: <Grid size={28} color="#38bdf8" />,
    title: "۱. طراحی آشپزخانه",
    desc: "پلان ۲D اتوکد-مانند با ابزار ترسیم، اسنپ، اندازه‌گذاری و خروجی DXF. نمای ۳D واقعی با Three.js و چرخش/بازشدن درب‌ها. اتاق صاف، ال یا یو با پنجره و درب.",
    color: "#38bdf8",
    tip: "از نوار بالای صفحه، نمای ۲D و ۳D را جابه‌جا کنید. روی هر یونیت کلیک کنید تا ویرایشگر سمت راست باز شود.",
  },
  {
    icon: <Box size={28} color="#a78bfa" />,
    title: "۲. یونیت تک و درب",
    desc: "طراحی درب‌های CNC (۶ الگو)، کابینت ۳بعدی با کنترل ابعاد، الگوی درب و دستگیره. لیست برش و یراق محاسبه لحظه‌ای.",
    color: "#a78bfa",
    tip: "بعد از طراحی، روی «افزودن به سفارش» بزنید تا در سبد پروژه ذخیره شود.",
  },
  {
    icon: <Scissors size={28} color="#0d9488" />,
    title: "۳. ورود نقشه",
    desc: "DXF اتوکد/کورل، فایل اکسل لیست برش، SVG یا مدل سه‌بعدی (OBJ/FBX/3DS). تشخیص خودکار یونیت‌ها و BOM.",
    color: "#0d9488",
    tip: "فایل‌های نمونه در پوشه test-samples موجودند.",
  },
  {
    icon: <Package size={28} color="#22c55e" />,
    title: "۴. برش ورق و CNC",
    desc: "نستینگ گیوتینی با ۱۰ استراتژی، انبار پرتی، خروجی DXF لایه‌دار، G-Code با Tab و پاس‌ها، CSV/Excel.",
    color: "#22c55e",
    tip: "پس از نستینگ، وضعیت هر قطعه در برد تولید (⧉ مراحل تولید) قابل علامت‌زدن است.",
  },
  {
    icon: <Link2 size={28} color="#06b6d4" />,
    title: "اتصال به کاردو ERP",
    desc: "ارسال سفارش طراحی به کاردو، ثبت سند مصرف متریال و یراق با idempotencyKey، و خواندن ورق‌های موجود از انبار.",
    color: "#06b6d4",
    tip: "از منوی تنظیمات → اتصال به انبار کاردو ERP.",
  },
  {
    icon: <Save size={28} color="#f59e0b" />,
    title: "ذخیره و بازکردن پروژه",
    desc: "کل وضعیت (سفارش‌ها، یونیت‌ها، اتاق، کاتالوگ، تم) در یک فایل JSON ذخیره و بازگردانی می‌شود. بین دو دستگاه جابه‌جا شوید.",
    color: "#f59e0b",
    tip: "منوی تنظیمات → ذخیره/باز کردن پروژه (JSON).",
  },
];

export function OnboardingModal({ open, onClose }) {
  const [step, setStep] = useState(0);

  if (!open) return null;

  const isLast = step >= STEPS.length - 1;
  const current = STEPS[step];

  const handleNext = () => {
    if (isLast) {
      try {
        localStorage.setItem("kardo_onboarding_seen", "1");
      } catch { /* ignore */ }
      onClose();
    } else {
      setStep((v) => v + 1);
    }
  };

  return (
    <div style={overlay} onClick={onClose} dir="rtl">
      <div style={modal} role="dialog" aria-modal="true" aria-label="راهنمای شروع کاردو" onClick={(e) => e.stopPropagation()}>
        {/* هدر */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '16px 20px', borderBottom: '1px solid var(--t-border)',
          background: 'linear-gradient(135deg, var(--t-bg-panel), var(--t-bg-app))',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 40, height: 40, borderRadius: 11, display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'linear-gradient(135deg, var(--t-accent), var(--t-accent-deep))',
              color: '#fff', fontWeight: 900, fontSize: 16,
            }}>
              ک
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, color: 'var(--t-text)', fontWeight: 800 }}>
                خوش آمدید — کاردو AI
              </h3>
              <span style={{ fontSize: 11, color: 'var(--t-text-faint)' }}>
                استودیو طراحی کابینت و برش CNC
              </span>
            </div>
          </div>
          <button onClick={onClose} style={closeBtn}><X size={16} /></button>
        </div>

        {/* بدنه */}
        <div style={{ padding: '24px 24px 16px', display: 'flex', gap: 18, alignItems: 'flex-start' }}>
          <div
            style={{
              width: 64, height: 64, borderRadius: 16, flexShrink: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: `linear-gradient(135deg, ${current.color}25, ${current.color}08)`,
              border: `1px solid ${current.color}40`,
            }}
          >
            {current.icon}
          </div>
          <div style={{ flex: 1 }}>
            <h4 style={{ margin: '0 0 6px', fontSize: 16, color: 'var(--t-text)', fontWeight: 800 }}>
              {current.title}
            </h4>
            <p style={{ margin: '0 0 8px', fontSize: 12.5, color: 'var(--t-text-soft)', lineHeight: 1.7 }}>
              {current.desc}
            </p>
            <div
              style={{
                padding: '8px 12px', borderRadius: 8, fontSize: 11.5, lineHeight: 1.6,
                background: 'rgba(255,255,255,0.04)', border: '1px solid var(--t-border)',
                color: 'var(--t-text-mute)', display: 'flex', alignItems: 'center', gap: 6,
              }}
            >
              <Lightbulb size={13} style={{ flexShrink: 0, color: '#f59e0b' }} />
              <span>{current.tip}</span>
            </div>
          </div>
        </div>

        {/* فوتر */}
        <div
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '12px 20px', borderTop: '1px solid var(--t-border)',
            background: 'var(--t-bg-panel)',
          }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            {STEPS.map((_, i) => (
              <div
                key={i}
                style={slideDot(i === step, current.color)}
                onClick={() => setStep(i)}
                title={`مرحله ${i + 1}`}
              />
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((v) => v - 1)}
                style={navBtn}
              >
                <ChevronRight size={14} /> قبلی
              </button>
            )}
            <button
              type="button"
              onClick={handleNext}
              style={{ ...navBtn, background: 'var(--t-accent)', color: '#fff', borderColor: 'var(--t-accent)' }}
            >
              {isLast ? 'شروع کنید' : 'بعدی'} <ChevronLeft size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const closeBtn = {
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  width: 30, height: 30, borderRadius: 8,
  border: '1px solid var(--t-border-strong)', background: 'var(--t-bg-panel)',
  color: 'var(--t-text-mute)', cursor: 'pointer',
};

const navBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 5,
  padding: '7px 16px', borderRadius: 8,
  border: '1px solid var(--t-border-strong)', background: 'var(--t-bg-panel)',
  color: 'var(--t-text)', fontSize: 12, fontWeight: 700, cursor: 'pointer',
  transition: 'all 120ms ease',
};
