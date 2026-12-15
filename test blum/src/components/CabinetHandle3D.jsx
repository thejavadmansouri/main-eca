import React from 'react';
import { useDoorStore } from '../store/useDoorStore';
import { resolveThemeHex } from '../utils/themeColors';

const S = 0.001;

/**
 * کامپوننت سه‌بعدی دستگیره‌های متنوع کابینت: خطی میله‌ای، دکمه‌ای، پروفیل مخفی J و مگنتی
 */
export function CabinetHandle3D({
  type = 'bar', // 'bar' | 'knob' | 'profile_j' | 'push_to_open' | 'none'
  x = 0,
  y = 0,
  z = 0,
  length = 160,
  orientation = 'vertical', // 'vertical' | 'horizontal'
  color,
  metalness = 0.85,
  roughness = 0.2,
}) {
  useDoorStore((s) => s.theme);
  if (type === 'none' || !type) return null;

  const resolvedHandleColor = resolveThemeHex(color || '--t-bg-panel', '#0f172a');
  const resolvedFaintColor = resolveThemeHex('--t-text-faint', '#64748b');
  const resolvedBorderStrongColor = resolveThemeHex('--t-border-strong', '#334155');
  const lenM = length * S;
  const isHoriz = orientation === 'horizontal';

  // ۱. دستگیره مگنتی بدون دستگیره (Tip-On / Push to open)
  if (type === 'push_to_open') {
    return (
      <group position={[x, y, z]}>
        {/* پین فنری مگنتی ظریف */}
        <mesh position={[0, 0, 0.002]}>
          <cylinderGeometry args={[0.005, 0.005, 0.004, 16]} />
          <meshStandardMaterial color={resolvedFaintColor} metalness={0.9} roughness={0.2} />
        </mesh>
      </group>
    );
  }

  // ۲. دستگیره دکمه‌ای کلاسیک (Knob)
  if (type === 'knob') {
    return (
      <group position={[x, y, z]} rotation={[Math.PI / 2, 0, 0]}>
        {/* پایه باریک */}
        <mesh position={[0, -0.01, 0]} castShadow>
          <cylinderGeometry args={[0.005, 0.007, 0.016, 20]} />
          <meshStandardMaterial color={resolvedHandleColor} metalness={metalness} roughness={roughness} />
        </mesh>
        {/* سر پهن دکمه */}
        <mesh position={[0, -0.02, 0]} castShadow>
          <cylinderGeometry args={[0.016, 0.014, 0.01, 24]} />
          <meshStandardMaterial color={resolvedHandleColor} metalness={metalness} roughness={roughness} />
        </mesh>
      </group>
    );
  }

  // ۳. پروفیل شاخه‌ای آلومینیومی مخفی (J-Profile / Gola)
  if (type === 'profile_j') {
    return (
      <group position={[x, y, z + 0.004]}>
        {/* لبه بالایی پروفیل J */}
        <mesh castShadow>
          <boxGeometry args={[lenM, 0.018, 0.012]} />
          <meshStandardMaterial color={resolvedFaintColor} metalness={0.95} roughness={0.15} />
        </mesh>
        {/* شیار انگشت‌خور */}
        <mesh position={[0, -0.006, -0.004]}>
          <boxGeometry args={[lenM, 0.006, 0.008]} />
          <meshStandardMaterial color={resolvedBorderStrongColor} metalness={0.9} roughness={0.25} />
        </mesh>
      </group>
    );
  }

  // ۴. دستگیره خطی / میله‌ای استاندارد مدرن (Bar Handle)
  return (
    <group
      position={[x, y, z + 0.014]}
      rotation={[0, 0, isHoriz ? Math.PI / 2 : 0]}
    >
      {/* میله اصلی دستگیره */}
      <mesh castShadow>
        <cylinderGeometry args={[0.006, 0.006, lenM, 16]} />
        <meshStandardMaterial color={resolvedHandleColor} metalness={metalness} roughness={roughness} />
      </mesh>

      {/* دو عدد پایه اتصال میله به درب */}
      {[-1, 1].map((dir) => (
        <mesh
          key={dir}
          position={[0, dir * (lenM / 2 - 0.02), -0.012]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
        >
          <cylinderGeometry args={[0.005, 0.005, 0.024, 16]} />
          <meshStandardMaterial color={resolvedHandleColor} metalness={metalness} roughness={roughness} />
        </mesh>
      ))}
    </group>
  );
}

export default CabinetHandle3D;
