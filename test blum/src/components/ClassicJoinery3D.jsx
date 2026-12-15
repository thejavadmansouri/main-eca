import React from 'react';

/**
 * ستون شیاردار کلاسیک با سرستون منبت‌کاری‌شده و پاخور پله‌ای (Fluted Pilaster + Carved Gold Capital)
 */
export function ClassicPilaster3D({
  position = [0, 0, 0],
  heightM = 0.85,
  widthM = 0.13,
  depthM = 0.055,
  colorHex = '#e4d8c4',
  patinaHex = '#c6a25c',
  hasCapital = true,
  hasPlinthBase = true,
}) {
  const capH = hasCapital ? Math.min(0.16, heightM * 0.22) : 0;
  const footH = hasPlinthBase ? Math.min(0.085, heightM * 0.12) : 0;
  const shaftH = Math.max(0.08, heightM - capH - footH);
  const shaftCenterY = -heightM / 2 + footH + shaftH / 2;
  const capBaseY = heightM / 2 - capH;
  const footCenterY = -heightM / 2 + footH / 2;
  const fluteCount = 4;
  const fluteSpan = widthM * 0.64;

  return (
    <group position={position}>
      {/* پاخور / پایه پله‌ای ستون */}
      {hasPlinthBase && (
        <group position={[0, footCenterY, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[widthM + 0.018, footH * 0.65, depthM + 0.016]} />
            <meshStandardMaterial color={colorHex} roughness={0.55} />
          </mesh>
          <mesh position={[0, footH * 0.42, 0]} castShadow>
            <boxGeometry args={[widthM + 0.008, footH * 0.28, depthM + 0.008]} />
            <meshStandardMaterial color={patinaHex} metalness={0.45} roughness={0.38} />
          </mesh>
        </group>
      )}

      {/* بدنه اصلی ستون */}
      <mesh position={[0, shaftCenterY, 0]} castShadow receiveShadow>
        <boxGeometry args={[widthM, shaftH, depthM]} />
        <meshStandardMaterial color={colorHex} roughness={0.52} />
      </mesh>

      {/* قاب حاشیه برجسته ستون */}
      <mesh position={[-widthM * 0.42, shaftCenterY, depthM / 2 + 0.002]} castShadow>
        <boxGeometry args={[widthM * 0.12, shaftH * 0.94, 0.005]} />
        <meshStandardMaterial color={colorHex} roughness={0.48} />
      </mesh>
      <mesh position={[widthM * 0.42, shaftCenterY, depthM / 2 + 0.002]} castShadow>
        <boxGeometry args={[widthM * 0.12, shaftH * 0.94, 0.005]} />
        <meshStandardMaterial color={colorHex} roughness={0.48} />
      </mesh>

      {/* شیارهای عمودی نرم CNC (Flutes) */}
      {Array.from({ length: fluteCount }).map((_, idx) => {
        const fx = -fluteSpan / 2 + (fluteSpan / Math.max(1, fluteCount - 1)) * idx;
        return (
          <mesh key={idx} position={[fx, shaftCenterY, depthM / 2 + 0.001]}>
            <boxGeometry args={[Math.max(0.004, widthM * 0.055), shaftH * 0.88, 0.0025]} />
            <meshStandardMaterial color="#cfc2ac" roughness={0.68} />
          </mesh>
        );
      })}

      {/* سرستون منبت کلاسیک چندپله (Sculpted Corbel / Acanthus Capital) */}
      {hasCapital && (
        <group position={[0, capBaseY + capH / 2, 0.005]}>
          {/* طوقه و گلوگاه ظریف */}
          <mesh position={[0, -capH * 0.39, 0]} castShadow>
            <boxGeometry args={[widthM + 0.012, capH * 0.14, depthM + 0.01]} />
            <meshStandardMaterial color={patinaHex} metalness={0.38} roughness={0.42} />
          </mesh>
          {/* بدنه منبت مرکزی سرستون */}
          <mesh position={[0, -capH * 0.04, 0.005]} castShadow>
            <boxGeometry args={[widthM + 0.022, capH * 0.54, depthM + 0.02]} />
            <meshStandardMaterial color={colorHex} roughness={0.48} />
          </mesh>
          {/* نقش مرکزی کنسول کلاسیک پله‌ای */}
          <mesh position={[0, -capH * 0.03, depthM / 2 + 0.017]} castShadow>
            <boxGeometry args={[widthM * 0.42, capH * 0.42, 0.012]} />
            <meshStandardMaterial color={patinaHex} metalness={0.36} roughness={0.38} />
          </mesh>
          <mesh position={[0, 0.004, depthM / 2 + 0.022]} castShadow>
            <boxGeometry args={[widthM * 0.24, capH * 0.28, 0.008]} />
            <meshStandardMaterial color={colorHex} roughness={0.44} />
          </mesh>
          {/* اسکرول‌های گوشه سرستون */}
          {[-1, 1].map((sx) => (
            <mesh
              key={sx}
              position={[sx * (widthM * 0.44), capH * 0.1, depthM / 2 + 0.014]}
              rotation={[Math.PI / 2, 0, sx * 0.25]}
              castShadow
            >
              <cylinderGeometry args={[widthM * 0.085, widthM * 0.085, 0.016, 12]} />
              <meshStandardMaterial color={patinaHex} metalness={0.38} roughness={0.38} />
            </mesh>
          ))}
          {/* کلاهک تاج سرستون */}
          <mesh position={[0, capH * 0.36, 0.007]} castShadow>
            <boxGeometry args={[widthM + 0.032, capH * 0.22, depthM + 0.028]} />
            <meshStandardMaterial color={colorHex} roughness={0.45} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/**
 * پنل / درب قاب‌دار ابزارخورده ممبران کلاسیک با خط پتینه طلایی ظریف و دستگیره دکمه‌ای برنجی
 */
export function ClassicRaisedPanel3D({
  widthM = 0.5,
  heightM = 0.72,
  thicknessM = 0.018,
  doorHex = '#e4d8c4',
  patinaHex = '#c9ae72',
  isGlass = false,
  glassTintHex = '#e0f2fe',
  knobSide = 'left', // 'left' | 'right' | 'center'
  knobYRatio = 0.34,
  showKnob = true,
}) {
  const frameBorder = Math.min(0.056, widthM * 0.17, heightM * 0.17);
  const innerW = Math.max(0.04, widthM - frameBorder * 2);
  const innerH = Math.max(0.04, heightM - frameBorder * 2);
  const raisedW = Math.max(0.025, innerW - 0.02);
  const raisedH = Math.max(0.025, innerH - 0.02);
  const goldStripT = 0.0035;
  const knobX =
    knobSide === 'center'
      ? 0
      : knobSide === 'right'
        ? widthM / 2 - Math.min(0.038, widthM * 0.12)
        : -widthM / 2 + Math.min(0.038, widthM * 0.12);
  const knobY = knobSide === 'center' ? 0 : heightM * knobYRatio;

  return (
    <group>
      {isGlass ? (
        <>
          {/* کلاف ۴ طرف درب شیشه‌خور کلاسیک */}
          <mesh position={[-widthM / 2 + frameBorder / 2, 0, 0]} castShadow>
            <boxGeometry args={[frameBorder, heightM, thicknessM]} />
            <meshStandardMaterial color={doorHex} roughness={0.48} />
          </mesh>
          <mesh position={[widthM / 2 - frameBorder / 2, 0, 0]} castShadow>
            <boxGeometry args={[frameBorder, heightM, thicknessM]} />
            <meshStandardMaterial color={doorHex} roughness={0.48} />
          </mesh>
          <mesh position={[0, heightM / 2 - frameBorder / 2, 0]} castShadow>
            <boxGeometry args={[innerW, frameBorder, thicknessM]} />
            <meshStandardMaterial color={doorHex} roughness={0.48} />
          </mesh>
          <mesh position={[0, -heightM / 2 + frameBorder / 2, 0]} castShadow>
            <boxGeometry args={[innerW, frameBorder, thicknessM]} />
            <meshStandardMaterial color={doorHex} roughness={0.48} />
          </mesh>
          {/* شیشه شفاف ویترینی */}
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[innerW, innerH, 0.005]} />
            <meshStandardMaterial color={glassTintHex} transparent opacity={0.3} roughness={0.08} metalness={0.06} />
          </mesh>
          {/* نوار ظریف پتینه دور قاب شیشه */}
          <mesh position={[0, innerH / 2, thicknessM / 2 + 0.001]}>
            <boxGeometry args={[innerW + 0.004, goldStripT, 0.002]} />
            <meshStandardMaterial color={patinaHex} metalness={0.4} roughness={0.38} />
          </mesh>
          <mesh position={[0, -innerH / 2, thicknessM / 2 + 0.001]}>
            <boxGeometry args={[innerW + 0.004, goldStripT, 0.002]} />
            <meshStandardMaterial color={patinaHex} metalness={0.4} roughness={0.38} />
          </mesh>
        </>
      ) : (
        <>
          {/* بدنه اصلی کلاف درب */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[widthM, heightM, thicknessM]} />
            <meshStandardMaterial color={doorHex} roughness={0.48} />
          </mesh>
          {/* فرورفتگی نرم سایه ابزار CNC */}
          <mesh position={[0, 0, thicknessM / 2 + 0.001]}>
            <boxGeometry args={[innerW, innerH, 0.002]} />
            <meshStandardMaterial color="#cbbda7" roughness={0.62} />
          </mesh>
          {/* مغزی برجسته میانی (Raised Center Panel) */}
          <mesh position={[0, 0, thicknessM / 2 + 0.004]} castShadow receiveShadow>
            <boxGeometry args={[raisedW, raisedH, 0.005]} />
            <meshStandardMaterial color="#ece3d2" roughness={0.44} />
          </mesh>
          {/* خطوط ظریف پتینه طلایی دور مغزی داخلی (بدون سطح یکسره تند) */}
          <mesh position={[0, raisedH / 2 + goldStripT / 2, thicknessM / 2 + 0.0042]}>
            <boxGeometry args={[raisedW + goldStripT * 2, goldStripT, 0.002]} />
            <meshStandardMaterial color={patinaHex} metalness={0.38} roughness={0.4} />
          </mesh>
          <mesh position={[0, -raisedH / 2 - goldStripT / 2, thicknessM / 2 + 0.0042]}>
            <boxGeometry args={[raisedW + goldStripT * 2, goldStripT, 0.002]} />
            <meshStandardMaterial color={patinaHex} metalness={0.38} roughness={0.4} />
          </mesh>
          <mesh position={[-raisedW / 2 - goldStripT / 2, 0, thicknessM / 2 + 0.0042]}>
            <boxGeometry args={[goldStripT, raisedH, 0.002]} />
            <meshStandardMaterial color={patinaHex} metalness={0.38} roughness={0.4} />
          </mesh>
          <mesh position={[raisedW / 2 + goldStripT / 2, 0, thicknessM / 2 + 0.0042]}>
            <boxGeometry args={[goldStripT, raisedH, 0.002]} />
            <meshStandardMaterial color={patinaHex} metalness={0.38} roughness={0.4} />
          </mesh>
        </>
      )}

      {/* دستگیره دکمه‌ای برنجی آنتیک طلایی */}
      {showKnob && (
        <group position={[knobX, knobY, thicknessM / 2 + 0.005]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.009, 0.011, 0.005, 14]} />
            <meshStandardMaterial color={patinaHex} metalness={0.8} roughness={0.28} />
          </mesh>
          <mesh position={[0, 0, 0.011]} castShadow>
            <sphereGeometry args={[0.011, 14, 12]} />
            <meshStandardMaterial color="#d4af37" metalness={0.86} roughness={0.22} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/**
 * تاج سه‌پله کلاسیک با نوار دنده‌ای پتینه طلایی
 */
export function ClassicCrownCornice3D({
  widthM = 1.8,
  depthM = 0.36,
  colorHex = '#e4d8c4',
  patinaHex = '#c6a25c',
}) {
  return (
    <group>
      {/* پله پایه تاج */}
      <mesh position={[0, -0.022, 0.006]} castShadow>
        <boxGeometry args={[widthM + 0.012, 0.028, depthM + 0.016]} />
        <meshStandardMaterial color={colorHex} roughness={0.48} />
      </mesh>
      {/* خط منبت دنده‌ای / پتینه میانی */}
      <mesh position={[0, 0.002, 0.016]} castShadow>
        <boxGeometry args={[widthM + 0.028, 0.018, depthM + 0.032]} />
        <meshStandardMaterial color={patinaHex} metalness={0.48} roughness={0.34} />
      </mesh>
      {/* لبه پیش‌آمده بالایی تاج کلاسیک */}
      <mesh position={[0, 0.024, 0.026]} castShadow>
        <boxGeometry args={[widthM + 0.054, 0.028, depthM + 0.056]} />
        <meshStandardMaterial color={colorHex} roughness={0.45} />
      </mesh>
    </group>
  );
}

/**
 * لوستر کریستالی ۶ شاخه طلایی آویز سقف (تکمیل‌کننده فضای آشپزخانه سلطنتی)
 */
export function ClassicChandelier3D({ position = [0, 2.38, 0.55] }) {
  const arms = 6;
  return (
    <group position={position}>
      {/* پایه سقفی و زنجیر آویز برنجی */}
      <mesh position={[0, 0.36, 0]}>
        <cylinderGeometry args={[0.075, 0.045, 0.04, 16]} />
        <meshStandardMaterial color="#c6a25c" metalness={0.82} roughness={0.26} />
      </mesh>
      <mesh position={[0, 0.16, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 0.4, 10]} />
        <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.22} />
      </mesh>
      {/* ستون کریستال مرکزی */}
      <mesh position={[0, -0.09, 0]}>
        <cylinderGeometry args={[0.035, 0.055, 0.22, 12]} />
        <meshStandardMaterial color="#f8fafc" transparent opacity={0.78} roughness={0.08} metalness={0.15} />
      </mesh>
      <mesh position={[0, -0.22, 0]}>
        <sphereGeometry args={[0.038, 12, 10]} />
        <meshStandardMaterial color="#e2e8f0" transparent opacity={0.82} roughness={0.06} />
      </mesh>

      {/* شاخه‌ها، شمع‌ها و آویزهای کریستالی */}
      {Array.from({ length: arms }).map((_, idx) => {
        const a = (idx / arms) * Math.PI * 2;
        const r = 0.28;
        const ax = Math.cos(a) * r;
        const az = Math.sin(a) * r;
        return (
          <group key={idx}>
            <mesh position={[ax * 0.52, -0.1, az * 0.52]} rotation={[0, -a, Math.PI / 2.2]}>
              <cylinderGeometry args={[0.008, 0.008, r * 1.04, 8]} />
              <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.25} />
            </mesh>
            {/* پیاله کریستالی زیر شمع */}
            <mesh position={[ax, -0.07, az]}>
              <cylinderGeometry args={[0.038, 0.02, 0.016, 12]} />
              <meshStandardMaterial color="#f1f5f9" transparent opacity={0.78} roughness={0.1} />
            </mesh>
            {/* پایه شمع */}
            <mesh position={[ax, -0.025, az]}>
              <cylinderGeometry args={[0.011, 0.012, 0.07, 10]} />
              <meshStandardMaterial color="#fef9c3" roughness={0.4} />
            </mesh>
            {/* شعله نورانی لامپ شمعی */}
            <mesh position={[ax, 0.032, az]}>
              <sphereGeometry args={[0.016, 10, 10]} />
              <meshStandardMaterial color="#fef08a" emissive="#fbbf24" emissiveIntensity={1.9} />
            </mesh>
            {/* آویز کریستالی اشکی */}
            <mesh position={[ax * 0.85, -0.15, az * 0.85]}>
              <octahedronGeometry args={[0.024, 0]} />
              <meshStandardMaterial color="#f8fafc" transparent opacity={0.8} roughness={0.05} />
            </mesh>
          </group>
        );
      })}
      <pointLight position={[0, -0.06, 0]} intensity={0.48} distance={5.2} color="#fff1d6" />
    </group>
  );
}

/**
 * اجاق گاز صفحه‌ای توکار ۵ شعله روی کانترتاپ (مقابل هود شومینه‌ای)
 */
export function ClassicGasHob3D({ position = [0, 0, 0], widthM = 0.86, depthM = 0.5 }) {
  const burnerCoords = [
    [-widthM * 0.28, -depthM * 0.2, 0.042],
    [-widthM * 0.28, depthM * 0.2, 0.046],
    [0, 0, 0.062],
    [widthM * 0.28, -depthM * 0.2, 0.042],
    [widthM * 0.28, depthM * 0.2, 0.036],
  ];

  return (
    <group position={position}>
      {/* شیشه و فریم مشکی اجاق گاز */}
      <mesh position={[0, 0.008, 0]} castShadow receiveShadow>
        <boxGeometry args={[widthM, 0.016, depthM]} />
        <meshStandardMaterial color="#18181b" metalness={0.35} roughness={0.18} />
      </mesh>
      {/* شبکه‌های چدنی روی گاز */}
      {[-widthM * 0.27, 0, widthM * 0.27].map((gx, idx) => (
        <mesh key={idx} position={[gx, 0.022, 0]} castShadow>
          <boxGeometry args={[widthM * 0.25, 0.01, depthM * 0.78]} />
          <meshStandardMaterial color="#27272a" roughness={0.78} metalness={0.4} />
        </mesh>
      ))}
      {/* سرشعله‌های گرد چدنی */}
      {burnerCoords.map(([bx, bz, r], idx) => (
        <mesh key={idx} position={[bx, 0.024, bz]}>
          <cylinderGeometry args={[r, r * 1.08, 0.014, 14]} />
          <meshStandardMaterial color="#451a03" metalness={0.55} roughness={0.45} />
        </mesh>
      ))}
    </group>
  );
}
