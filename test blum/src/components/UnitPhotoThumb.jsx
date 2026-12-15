import React, { useState } from 'react';

const UNIT_PHOTO_MAP = {
  curved_island: '/images/units/curved_island.jpg',
  ut_curved_island: '/images/units/curved_island.jpg',
  island: '/images/units/island.jpg',
  ut_island_waterfall: '/images/units/island.jpg',
  ut_island_standard: '/images/units/island.jpg',
  ut_peninsula_bar: '/images/units/island.jpg',
  coffee_bar: '/images/units/coffee_bar.jpg',
  coffee_bar_arched: '/images/units/coffee_bar.jpg',
  ut_coffee_bar_arched: '/images/units/coffee_bar.jpg',
  ut_coffee_bar_modern: '/images/units/coffee_bar.jpg',
  ut_coffee_bar_classic: '/images/units/coffee_bar.jpg',
  fridge_box: '/images/units/fridge_box.jpg',
  ut_fridge_side: '/images/units/fridge_box.jpg',
  ut_fridge_single: '/images/units/fridge_box.jpg',
  hood_unit: '/images/units/hood_unit.jpg',
  ut_hood_hidden: '/images/units/hood_unit.jpg',
  ut_hood_chimney: '/images/units/hood_unit.jpg',
  tall_oven: '/images/units/tall_oven.jpg',
  ut_tall_oven: '/images/units/tall_oven.jpg',
  wall_twotier: '/images/units/wall_twotier.jpg',
  ut_wall_twotier: '/images/units/wall_twotier.jpg',
  wall_curved_corner: '/images/units/wall_curved_corner.jpg',
  ut_wall_curved_corner: '/images/units/wall_curved_corner.jpg',
  wall_alu_glass: '/images/units/wall_alu_glass.jpg',
  ut_wall_alu_glass: '/images/units/wall_alu_glass.jpg',
  wall_glass: '/images/units/wall_alu_glass.jpg',
  ut_wall_glass: '/images/units/wall_alu_glass.jpg',
};

function renderArchitecturalFallbackSvg(type = 'base_standard') {
  // رندر وکتور معماری با نورپردازی استودیویی برای یونیت‌های پایه و استاندارد
  return (
    <svg viewBox="0 0 160 120" width="100%" height="100%" style={{ display: 'block' }}>
      <defs>
        <linearGradient id="bgStudio" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f1f5f9" />
          <stop offset="100%" stopColor="#e2e8f0" />
        </linearGradient>
        <linearGradient id="woodFront" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#b07d4f" />
          <stop offset="100%" stopColor="#855833" />
        </linearGradient>
        <linearGradient id="darkMatte" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="100%" stopColor="#1e293b" />
        </linearGradient>
      </defs>

      <rect width="160" height="120" fill="url(#bgStudio)" />
      {/* سایه کف */}
      <ellipse cx="80" cy="108" rx="48" ry="6" fill="rgba(15,23,42,0.14)" />

      {type.includes('gola') ? (
        <g>
          {/* صفحه سنگ */}
          <rect x="28" y="22" width="104" height="7" rx="2" fill="#1e293b" />
          {/* کانال گولای برنزی بالا */}
          <rect x="31" y="29" width="98" height="6" fill="#78350f" />
          {/* کشو بالا و پایین با کانال گولا وسط */}
          <rect x="31" y="35" width="98" height="28" rx="1" fill="url(#darkMatte)" stroke="#475569" strokeWidth="1" />
          <rect x="31" y="63" width="98" height="6" fill="#78350f" />
          <rect x="31" y="69" width="98" height="31" rx="1" fill="url(#darkMatte)" stroke="#475569" strokeWidth="1" />
          <rect x="34" y="100" width="92" height="7" fill="#0f172a" />
        </g>
      ) : type.includes('drawer') || type.includes('combo') ? (
        <g>
          <rect x="28" y="22" width="104" height="7" rx="2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
          <rect x="31" y="30" width="98" height="20" rx="1" fill="url(#woodFront)" stroke="#6b4423" strokeWidth="1" />
          <rect x="31" y="52" width="98" height="23" rx="1" fill="url(#woodFront)" stroke="#6b4423" strokeWidth="1" />
          <rect x="31" y="77" width="98" height="23" rx="1" fill="url(#woodFront)" stroke="#6b4423" strokeWidth="1" />
          <line x1="65" y1="40" x2="95" y2="40" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="65" y1="63" x2="95" y2="63" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="65" y1="88" x2="95" y2="88" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="34" y="100" width="92" height="7" fill="#334155" />
        </g>
      ) : type.includes('sink') ? (
        <g>
          {/* زیرسینک PVC سفید با لگن و شیر */}
          <path d="M 80 18 L 80 10 Q 80 6 86 11" fill="none" stroke="#475569" strokeWidth="3" strokeLinecap="round" />
          <rect x="52" y="18" width="56" height="5" rx="2" fill="#334155" />
          <rect x="28" y="23" width="104" height="7" rx="2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
          <rect x="31" y="31" width="48" height="69" rx="1" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
          <rect x="81" y="31" width="48" height="69" rx="1" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
          <line x1="74" y1="44" x2="74" y2="62" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
          <line x1="86" y1="44" x2="86" y2="62" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
          <rect x="34" y="100" width="92" height="7" fill="#38bdf8" opacity="0.35" />
        </g>
      ) : type.includes('pantry') || type.includes('wardrobe') || type.includes('patrin') || type.includes('basket') ? (
        <g>
          {/* کمد قدی سوپرمارکت با سبد ریلی */}
          <rect x="44" y="12" width="72" height="92" rx="2" fill="url(#darkMatte)" stroke="#475569" strokeWidth="1" />
          <rect x="50" y="18" width="60" height="80" fill="#f8fafc" />
          {[28, 44, 60, 76, 90].map((yPos) => (
            <g key={yPos}>
              <rect x="54" y={yPos} width="52" height="6" rx="1" fill="#94a3b8" />
              <line x1="56" y1={yPos - 2} x2="104" y2={yPos - 2} stroke="#cbd5e1" strokeWidth="1.5" />
            </g>
          ))}
          <rect x="46" y="104" width="68" height="5" fill="#0f172a" />
        </g>
      ) : type.includes('drainer') ? (
        <g>
          {/* آبچکان استیل */}
          <rect x="30" y="20" width="100" height="68" rx="2" fill="#ffffff" stroke="#94a3b8" strokeWidth="1.5" />
          {[32, 40, 48, 56, 64, 72].map((yPos) => (
            <line key={yPos} x1="38" y1={yPos} x2="122" y2={yPos} stroke="#94a3b8" strokeWidth="2" strokeDasharray="3 2" />
          ))}
          <rect x="30" y="84" width="100" height="4" fill="#cbd5e1" />
        </g>
      ) : type.includes('lift') ? (
        <g>
          {/* هوایی جک‌دار AVENTOS */}
          <rect x="30" y="20" width="100" height="66" rx="2" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1" />
          <rect x="34" y="22" width="92" height="28" rx="2" fill="url(#woodFront)" transform="rotate(-14 80 22)" />
          <line x1="42" y1="36" x2="48" y2="55" stroke="#475569" strokeWidth="2.5" />
          <line x1="118" y1="36" x2="112" y2="55" stroke="#475569" strokeWidth="2.5" />
        </g>
      ) : type.includes('corner') ? (
        <g>
          {/* کابینت کنج L */}
          <polygon points="35,24 125,24 125,52 75,52 75,100 35,100" fill="url(#woodFront)" stroke="#6b4423" strokeWidth="1.5" />
          <polygon points="32,20 128,20 128,25 32,25" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
        </g>
      ) : (
        <g>
          {/* کابینت دو درب استاندارد */}
          <rect x="28" y="22" width="104" height="7" rx="2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
          <rect x="31" y="30" width="48" height="70" rx="1" fill="url(#woodFront)" stroke="#6b4423" strokeWidth="1" />
          <rect x="81" y="30" width="48" height="70" rx="1" fill="url(#woodFront)" stroke="#6b4423" strokeWidth="1" />
          <line x1="73" y1="40" x2="73" y2="62" stroke="#f8fafc" strokeWidth="2" strokeLinecap="round" />
          <line x1="87" y1="40" x2="87" y2="62" stroke="#f8fafc" strokeWidth="2" strokeLinecap="round" />
          <rect x="34" y="100" width="92" height="7" fill="#334155" />
        </g>
      )}
    </svg>
  );
}

/**
 * نمایشگر عکس محصول برای تمام کارت‌ها، لیست‌ها، ریل ابزار، بازرس و کتابخانه قالب‌ها
 */
export function UnitPhotoThumb({
  unitType = '',
  templateId = '',
  width = 64,
  height = 48,
  radius = 6,
  alt = 'پیش‌نمایش محصول',
  style = {},
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = UNIT_PHOTO_MAP[unitType] || UNIT_PHOTO_MAP[templateId] || null;
  const effectiveType = unitType || templateId || 'base_standard';

  return (
    <div
      style={{
        width,
        height,
        minWidth: width,
        borderRadius: radius,
        overflow: 'hidden',
        background: '#f1f5f9',
        border: '1px solid var(--t-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        ...style,
      }}
    >
      {src && !imgFailed ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onError={() => setImgFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        renderArchitecturalFallbackSvg(effectiveType)
      )}
    </div>
  );
}

export default UnitPhotoThumb;
