import React from 'react';
import { CabinetBaseExtras } from './CabinetBaseExtras';
import { WallLiftDoors3D } from './WallLiftDoors3D';
import { PbrMaterial } from './PbrMaterial';
import {
  ClassicCrownCornice3D,
  ClassicPilaster3D,
  ClassicRaisedPanel3D,
} from './ClassicJoinery3D';
import { resolveHex } from '../utils/materialsConfig';

const S = 0.001;

/**
 * رندر سه‌بعدی یونیت‌های چندزونه و تخصصی آشپزخانه:
 *   ۱. کافی‌بار (coffee_bar) با نیش باز، لاینر LED، شلف لیوان و کمد بالا/پایین
 *   ۲. باکس یخچال (fridge_box) با دیواره‌های قدی، تلرانس تهویه و کمد بالاسری
 *   ۳. یونیت هود (hood_unit) با کانال دودکش، سینی مکش و درب کاور
 *   ۴. جزیره آشپزخانه (island) دوطرفه با اوورهنگ صندلی و پنل آبشاری
 *   ۵. آبچکان استیل (wall_drainer)، ویترین شیشه (wall_glass)، سوپرمارکت (tall_pantry)، کنج (corner_base)
 */
export function CoffeeBarUnit3D({ unit, openAngle = 0 }) {
  const W = (unit.width || 1200) * S;
  const H = (unit.height || 2150) * S;
  const D = (unit.depth || 560) * S;
  const T = (unit.thickness || 18) * S;
  const baseMode = unit.baseMode || 'legs_plinth';
  const backType = unit.backType || 'fiber_4';
  const coffeeStyle = unit.coffeeStyle || 'modern_liner';
  const handleStyle = unit.handleStyle || 'bar';
  const plinthH =
    baseMode === 'full_floor' || baseMode === 'floating'
      ? 0
      : baseMode === 'exposed_legs'
        ? 0.14
        : (unit.plinthHeight ?? 100) * S;
  const lowerH = (unit.lowerHeight ?? 850) * S;
  const nicheH = (unit.nicheHeight ?? 550) * S;
  const upperH = Math.max(0.25, H - lowerH - nicheH);
  const upperD = Math.min(D, (unit.upperDepth ?? 360) * S);
  const lowerCarcassH = lowerH - plinthH;
  const rad = (openAngle * Math.PI) / 180;
  const slideZ = (openAngle / 110) * (D * 0.55);

  const doorHex = resolveHex(unit.doorMaterialId, '#c88d55');
  const carcassHex = resolveHex(unit.carcassMaterialId, '#f1f5f9');
  const drawerCount = unit.drawerCount ?? 3;
  const lowerFrontType = unit.lowerFrontType || 'drawers';
  const upperFrontType = coffeeStyle === 'vitrine_glass' ? 'glass' : (unit.upperFrontType || 'door_double');
  const hasLed = unit.hasLedLiner !== false;
  const hasCupShelf = unit.hasCupShelf !== false;
  const isVitrine = upperFrontType === 'glass';
  const isFluted = unit.doorStyle === 'fluted' || coffeeStyle === 'fluted_marble';

  const lowerCenterY = plinthH + lowerCarcassH / 2;
  const nicheBottomY = lowerH;
  const upperCenterY = lowerH + nicheH + upperH / 2;
  const showHandles = handleStyle !== 'gola' && handleStyle !== 'push' && handleStyle !== 'j_pull';

  return (
    <group>
      {/* پاخور پایین / پایه دکوراتیو نمایان / پاخور LED */}
      {(baseMode === 'legs_plinth' || baseMode === 'flush_plinth' || baseMode === 'led_plinth') && plinthH > 0 && (
        <CabinetBaseExtras
          width={unit.width || 1200}
          depth={unit.depth || 560}
          plinthHeight={Math.round(plinthH / S)}
          showCountertop={false}
          plinthColor={baseMode === 'flush_plinth' ? doorHex : '#1e293b'}
        />
      )}
      {baseMode === 'led_plinth' && (
        <mesh position={[0, Math.max(0.02, plinthH - 0.008), D / 2 - 0.05]}>
          <boxGeometry args={[W - 0.04, 0.008, 0.015]} />
          <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.6} />
        </mesh>
      )}
      {baseMode === 'exposed_legs' && (
        <group>
          {[
            [-W / 2 + 0.05, D / 2 - 0.05],
            [W / 2 - 0.05, D / 2 - 0.05],
            [-W / 2 + 0.05, -D / 2 + 0.05],
            [W / 2 - 0.05, -D / 2 + 0.05],
          ].map(([lx, lz], lIdx) => (
            <mesh key={lIdx} position={[lx, plinthH / 2, lz]} castShadow>
              <cylinderGeometry args={[0.014, 0.01, plinthH, 12]} />
              <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.25} />
            </mesh>
          ))}
        </group>
      )}

      {/* دیواره‌های قدی بغل */}
      <mesh position={[-W / 2 + T / 2, plinthH + (H - plinthH) / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, H - plinthH, D]} />
        <meshStandardMaterial color={doorHex} roughness={0.55} />
      </mesh>
      <mesh position={[W / 2 - T / 2, plinthH + (H - plinthH) / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, H - plinthH, D]} />
        <meshStandardMaterial color={doorHex} roughness={0.55} />
      </mesh>

      {/* زون ۱: بدنه پایین + صفحه میز کافی‌بار */}
      <mesh position={[0, plinthH + T / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W - 2 * T, T, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.65} />
      </mesh>
      <mesh position={[0, lowerH - T / 2, 0.01]} castShadow receiveShadow>
        <boxGeometry args={[W - 2 * T, T * 1.4, D + 0.02]} />
        <meshStandardMaterial
          color={coffeeStyle === 'fluted_marble' || unit.countertopMaterialId === 'marble_black' ? '#1f2937' : doorHex}
          roughness={0.35}
        />
      </mesh>

      {/* نماهای زون پایین */}
      <group position={[0, lowerCenterY, D / 2 + T / 2 + 0.002]}>
        {lowerFrontType === 'drawers' ? (
          Array.from({ length: drawerCount }).map((_, idx) => {
            const dh = (lowerCarcassH - (drawerCount + 1) * 0.003) / drawerCount;
            const dy = lowerCarcassH / 2 - dh / 2 - 0.003 - idx * (dh + 0.003);
            return (
              <group key={idx} position={[0, dy, slideZ * (1 - idx * 0.15)]}>
                <mesh castShadow>
                  <boxGeometry args={[W - 0.008, dh, T]} />
                  <meshStandardMaterial color={doorHex} roughness={0.5} />
                </mesh>
                {isFluted && (
                  <mesh position={[0, 0, T / 2 + 0.002]}>
                    <boxGeometry args={[W - 0.04, dh - 0.02, 0.003]} />
                    <meshStandardMaterial color="#451a03" roughness={0.75} />
                  </mesh>
                )}
                {showHandles && (
                  <mesh position={[0, dh * 0.25, T / 2 + 0.009]}>
                    <boxGeometry args={[handleStyle === 'knob' ? 0.022 : Math.min(0.24, W * 0.25), 0.012, 0.014]} />
                    <meshStandardMaterial color="#fbbf24" metalness={0.85} roughness={0.25} />
                  </mesh>
                )}
              </group>
            );
          })
        ) : (
          <group>
            <group position={[-W / 2 + 0.004, 0, 0]} rotation={[0, -rad, 0]}>
              <mesh position={[(W - 0.01) / 4, 0, 0]} castShadow>
                <boxGeometry args={[(W - 0.012) / 2, lowerCarcassH - 0.008, T]} />
                <meshStandardMaterial color={doorHex} roughness={0.5} />
              </mesh>
              {showHandles && (
                <mesh position={[(W - 0.01) / 2 - 0.04, lowerCarcassH * 0.3, T / 2 + 0.009]}>
                  <boxGeometry args={[0.012, handleStyle === 'knob' ? 0.022 : 0.14, 0.014]} />
                  <meshStandardMaterial color="#fbbf24" metalness={0.85} roughness={0.25} />
                </mesh>
              )}
            </group>
            <group position={[W / 2 - 0.004, 0, 0]} rotation={[0, rad, 0]}>
              <mesh position={[-(W - 0.01) / 4, 0, 0]} castShadow>
                <boxGeometry args={[(W - 0.012) / 2, lowerCarcassH - 0.008, T]} />
                <meshStandardMaterial color={doorHex} roughness={0.5} />
              </mesh>
              {showHandles && (
                <mesh position={[-(W - 0.01) / 2 + 0.04, lowerCarcassH * 0.3, T / 2 + 0.009]}>
                  <boxGeometry args={[0.012, handleStyle === 'knob' ? 0.022 : 0.14, 0.014]} />
                  <meshStandardMaterial color="#fbbf24" metalness={0.85} roughness={0.25} />
                </mesh>
              )}
            </group>
          </group>
        )}
      </group>

      {/* زون ۲: نیش میانی کافی‌بار + دیوارپوش پشت (شیشه/آینه/سنگ/چوب/باز) + لاینر نوری LED + شلف ماگ */}
      {backType !== 'open' && (
        <mesh position={[0, nicheBottomY + nicheH / 2, -D / 2 + upperD / 2]} receiveShadow>
          <boxGeometry args={[W - 2 * T, nicheH, backType === 'mdf_20' ? 0.02 : 0.016]} />
          <meshStandardMaterial
            color={
              backType === 'glass_mirror'
                ? '#334155'
                : coffeeStyle === 'fluted_marble'
                  ? '#1e293b'
                  : doorHex
            }
            metalness={backType === 'glass_mirror' ? 0.85 : 0.05}
            roughness={backType === 'glass_mirror' ? 0.12 : 0.55}
          />
        </mesh>
      )}
      {/* درب‌های جیب‌رو (Pocket Doors) یا کرکره رولی (Tambour) کافی‌بار */}
      {coffeeStyle === 'pocket_doors' && (
        <group>
          <mesh position={[-W / 2 + T + 0.025, plinthH + (H - plinthH) / 2, D / 2 - 0.16]} castShadow>
            <boxGeometry args={[0.02, H - plinthH - 0.02, D * 0.55]} />
            <meshStandardMaterial color={doorHex} roughness={0.45} />
          </mesh>
          <mesh position={[W / 2 - T - 0.025, plinthH + (H - plinthH) / 2, D / 2 - 0.16]} castShadow>
            <boxGeometry args={[0.02, H - plinthH - 0.02, D * 0.55]} />
            <meshStandardMaterial color={doorHex} roughness={0.45} />
          </mesh>
        </group>
      )}
      {coffeeStyle === 'tambour_roll' && (
        <group>
          {[0, 1, 2, 3, 4].map((sIdx) => (
            <mesh key={`tb_${sIdx}`} position={[0, nicheBottomY + nicheH - 0.03 - sIdx * 0.035, upperD / 2 - 0.02]}>
              <boxGeometry args={[W - 2 * T - 0.01, 0.028, 0.012]} />
              <meshStandardMaterial color={doorHex} roughness={0.5} />
            </mesh>
          ))}
        </group>
      )}

      {/* دستگاه اسپرسو دکوری کوچک روی میز کافی‌بار */}
      <group position={[0, lowerH + 0.14, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.24, 0.26, 0.22]} />
          <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.3} />
        </mesh>
        <mesh position={[0.2, -0.09, 0.05]} castShadow>
          <cylinderGeometry args={[0.035, 0.03, 0.08, 16]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.3} />
        </mesh>
      </group>

      {hasCupShelf && (
        <mesh position={[0, nicheBottomY + nicheH * 0.56, -D / 2 + upperD / 2 + 0.09]} castShadow>
          <boxGeometry args={[W - 2 * T - 0.004, 0.018, 0.18]} />
          <meshStandardMaterial color={doorHex} roughness={0.5} />
        </mesh>
      )}

      {hasLed && (
        <mesh position={[0, nicheBottomY + nicheH - 0.006, -D / 2 + upperD - 0.045]}>
          <boxGeometry args={[W - 2 * T - 0.04, 0.008, 0.016]} />
          <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.6} />
        </mesh>
      )}

      {/* زون ۳: کمد بالای کافی‌بار */}
      <group position={[0, upperCenterY, -D / 2 + upperD / 2]}>
        <mesh position={[0, -upperH / 2 + T / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, upperD]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        <mesh position={[0, upperH / 2 - T / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, upperD]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        {backType !== 'open' && (
          <mesh position={[0, 0, -upperD / 2 + 0.008]}>
            <boxGeometry args={[W - 2 * T, upperH - 2 * T, backType === 'mdf_20' ? 0.02 : backType === 'mdf_16' ? 0.016 : 0.005]} />
            <meshStandardMaterial color={backType === 'mdf_16' || backType === 'mdf_20' ? carcassHex : '#cbd5e1'} roughness={0.75} />
          </mesh>
        )}

        {/* درب‌های زون بالا */}
        <group position={[0, 0, upperD / 2 + T / 2 + 0.002]}>
          <group position={[-W / 2 + 0.004, 0, 0]} rotation={[0, -rad, 0]}>
            <mesh position={[(W - 0.01) / 4, 0, 0]} castShadow>
              <boxGeometry args={[(W - 0.012) / 2, upperH - 0.008, T]} />
              <meshStandardMaterial
                color={isVitrine ? '#94a3b8' : doorHex}
                transparent={isVitrine}
                opacity={isVitrine ? 0.45 : 1}
                roughness={isVitrine ? 0.15 : 0.5}
              />
            </mesh>
          </group>
          <group position={[W / 2 - 0.004, 0, 0]} rotation={[0, rad, 0]}>
            <mesh position={[-(W - 0.01) / 4, 0, 0]} castShadow>
              <boxGeometry args={[(W - 0.012) / 2, upperH - 0.008, T]} />
              <meshStandardMaterial
                color={isVitrine ? '#94a3b8' : doorHex}
                transparent={isVitrine}
                opacity={isVitrine ? 0.45 : 1}
                roughness={isVitrine ? 0.15 : 0.5}
              />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}

/** باکس یخچال ساید و تک */
export function FridgeBoxUnit3D({ unit, openAngle = 0 }) {
  const W = (unit.width || 1000) * S;
  const H = (unit.height || 2150) * S;
  const D = (unit.depth || 650) * S;
  const T = (unit.thickness || 18) * S;
  const fridgeH = (unit.fridgeHeight ?? 1790) * S;
  const topClearance = (unit.topClearance ?? 50) * S;
  const fridgeW = Math.min(W - 0.04, (unit.fridgeWidth ?? (unit.width ? unit.width - 50 : 910)) * S);
  const topBoxH = Math.max(0.24, H - fridgeH - topClearance);
  const doorHex = unit.doorColorHex || resolveHex(unit.doorMaterialId, '#c88d55');
  const carcassHex = unit.carcassColorHex || resolveHex(unit.carcassMaterialId, '#f1f5f9');
  const patinaHex = unit.accentColorHex || '#c9ae72';
  const isClassicRaised =
    unit.doorStyle === 'raised_panel' ||
    unit.doorStyle === 'roman_vacuum' ||
    unit.doorStyle === 'double_frame';
  const rad = (openAngle * Math.PI) / 180;

  return (
    <group>
      {/* دیواره‌های کاور قدی کناری */}
      <mesh position={[-W / 2 + T / 2, H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, H, D]} />
        <meshStandardMaterial color={doorHex} roughness={0.5} />
      </mesh>
      <mesh position={[W / 2 - T / 2, H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, H, D]} />
        <meshStandardMaterial color={doorHex} roughness={0.5} />
      </mesh>

      {/* تاج هم‌ارتفاع با سایر یونیت‌ها */}
      {unit.visualTraits?.hasCrown && (
        <group position={[0, H + 0.032, 0.005]}>
          <ClassicCrownCornice3D
            widthM={W + 0.01}
            depthM={D + 0.01}
            colorHex={doorHex}
            patinaHex={patinaHex}
          />
        </group>
      )}

      {/* باکس بالای یخچال */}
      <group position={[0, fridgeH + topClearance + topBoxH / 2, 0]}>
        <mesh position={[0, -topBoxH / 2 + T / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, D]} />
          <meshStandardMaterial color={carcassHex} roughness={0.62} />
        </mesh>
        <mesh position={[0, topBoxH / 2 - T / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, D]} />
          <meshStandardMaterial color={carcassHex} roughness={0.62} />
        </mesh>
        <group position={[0, 0, D / 2 + T / 2 + 0.002]}>
          <group position={[-W / 2 + 0.004, 0, 0]} rotation={[0, -rad, 0]}>
            {isClassicRaised ? (
              <group position={[(W - 0.01) / 4, 0, 0]}>
                <ClassicRaisedPanel3D
                  widthM={(W - 0.014) / 2}
                  heightM={topBoxH - 0.006}
                  doorHex={doorHex}
                  patinaHex={patinaHex}
                  knobSide="right"
                  knobYRatio={-0.25}
                />
              </group>
            ) : (
              <mesh position={[(W - 0.01) / 4, 0, 0]} castShadow>
                <boxGeometry args={[(W - 0.012) / 2, topBoxH - 0.006, T]} />
                <meshStandardMaterial color={doorHex} roughness={0.5} />
              </mesh>
            )}
          </group>
          <group position={[W / 2 - 0.004, 0, 0]} rotation={[0, rad, 0]}>
            {isClassicRaised ? (
              <group position={[-(W - 0.01) / 4, 0, 0]}>
                <ClassicRaisedPanel3D
                  widthM={(W - 0.014) / 2}
                  heightM={topBoxH - 0.006}
                  doorHex={doorHex}
                  patinaHex={patinaHex}
                  knobSide="left"
                  knobYRatio={-0.25}
                />
              </group>
            ) : (
              <mesh position={[-(W - 0.01) / 4, 0, 0]} castShadow>
                <boxGeometry args={[(W - 0.012) / 2, topBoxH - 0.006, T]} />
                <meshStandardMaterial color={doorHex} roughness={0.5} />
              </mesh>
            )}
          </group>
        </group>
      </group>

      {/* سیلوئت یخچال استیل/سندیاژ */}
      <group position={[0, fridgeH / 2, 0.008]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[fridgeW, fridgeH, D - 0.05]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.45} roughness={0.32} />
        </mesh>
        {/* شکاف و دستگیره دو لنگه ساید‌بای‌ساید */}
        {fridgeW >= 0.72 && (
          <>
            <mesh position={[0, 0, (D - 0.05) / 2 + 0.002]}>
              <boxGeometry args={[0.006, fridgeH - 0.04, 0.004]} />
              <meshStandardMaterial color="#475569" />
            </mesh>
            <mesh position={[-0.032, 0.04, (D - 0.05) / 2 + 0.016]}>
              <boxGeometry args={[0.014, 0.56, 0.018]} />
              <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.22} />
            </mesh>
            <mesh position={[0.032, 0.04, (D - 0.05) / 2 + 0.016]}>
              <boxGeometry args={[0.014, 0.56, 0.018]} />
              <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.22} />
            </mesh>
          </>
        )}
      </group>
    </group>
  );
}

/** یونیت هود مخفی / شومینه‌ای / کلاسیک منبت‌دار */
export function HoodUnit3D({ unit, openAngle = 0, countertopTopMm = 882 }) {
  const W = (unit.width || 900) * S;
  const H = (unit.height || 720) * S;
  const D = (unit.depth || 340) * S;
  const T = (unit.thickness || 18) * S;
  const overhang = (unit.doorOverhang ?? 30) * S;
  const ductR = ((unit.ductDiameter ?? 150) / 2) * S;
  const doorHex = unit.doorColorHex || resolveHex(unit.doorMaterialId, '#c88d55');
  const carcassHex = unit.carcassColorHex || resolveHex(unit.carcassMaterialId, '#f1f5f9');
  const patinaHex = unit.accentColorHex || '#c9ae72';
  const rad = (openAngle * Math.PI) / 180;
  const isClassicMantle =
    unit.hoodStyle === 'classic_mantle' || unit.templateId === 'ut_classic_mantle_hood';

  if (isClassicMantle) {
    const mountBottomMm = Number(unit.mountHeightMm) || 1550;
    const dropToCounterM = Math.max(0.45, (mountBottomMm - countertopTopMm) * S);
    const mantleD = D;
    const colW = 0.14;
    const fasciaH = H * 0.56;
    const fullH = H + dropToCounterM;
    const nicheBackW = Math.max(0.4, W - colW * 2);
    const hearthH = dropToCounterM + 0.08;
    const hearthCenterY = -H / 2 - dropToCounterM + hearthH / 2;
    return (
      <group>
        {/* دیواره هود بالا */}
        <mesh position={[0, H * 0.21, 0]} castShadow receiveShadow>
          <boxGeometry args={[W, H * 0.58, mantleD]} />
          <meshStandardMaterial color={doorHex} roughness={0.5} />
        </mesh>

        {/* تاج پله‌ای سه‌لایه هم‌ارتفاع با سایر یونیت‌ها */}
        <group position={[0, H / 2 + 0.032, 0.012]}>
          <ClassicCrownCornice3D
            widthM={W + 0.04}
            depthM={mantleD + 0.03}
            colorHex={doorHex}
            patinaHex={patinaHex}
          />
        </group>

        {/* نمای قاب‌دار برجسته پیشانی هود (Mantle Fascia) */}
        <group position={[0, H * 0.22, mantleD / 2 + 0.011]}>
          <ClassicRaisedPanel3D
            widthM={nicheBackW - 0.008}
            heightM={fasciaH * 0.88}
            thicknessM={0.02}
            doorHex={doorHex}
            patinaHex={patinaHex}
            showKnob={false}
          />
        </group>

        {/* نور خطی گرم زیر هود */}
        <mesh position={[0, -H * 0.08, 0.02]}>
          <boxGeometry args={[nicheBackW - 0.08, 0.008, 0.018]} />
          <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.4} />
        </mesh>

        {/* بک‌گراند معرق / موزائیک گرم چسبیده به دیوار پشتی از کانترتاپ تا هود */}
        <mesh position={[0, hearthCenterY, -D / 2 + 0.008]} receiveShadow>
          <boxGeometry args={[nicheBackW + 0.02, hearthH, 0.014]} />
          <meshStandardMaterial color="#96744c" roughness={0.58} metalness={0.06} />
        </mesh>

        {/* ستون‌های شیاردار چپ و راست از بالای هود تا دقیقاً روی سطح کانترتاپ */}
        <ClassicPilaster3D
          position={[-W / 2 + colW / 2, H / 2 - fullH / 2, mantleD / 2 - 0.022]}
          heightM={fullH}
          widthM={colW}
          depthM={mantleD * 0.52}
          colorHex={doorHex}
          patinaHex={patinaHex}
          hasPlinthBase={true}
        />
        <ClassicPilaster3D
          position={[W / 2 - colW / 2, H / 2 - fullH / 2, mantleD / 2 - 0.022]}
          heightM={fullH}
          widthM={colW}
          depthM={mantleD * 0.52}
          colorHex={doorHex}
          patinaHex={patinaHex}
          hasPlinthBase={true}
        />
      </group>
    );
  }

  return (
    <group>
      {/* دیواره و سقف کارکاس */}
      <mesh position={[-W / 2 + T / 2, 0, 0]} castShadow>
        <boxGeometry args={[T, H, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.65} />
      </mesh>
      <mesh position={[W / 2 - T / 2, 0, 0]} castShadow>
        <boxGeometry args={[T, H, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.65} />
      </mesh>
      <mesh position={[0, H / 2 - T / 2, 0]} castShadow>
        <boxGeometry args={[W - 2 * T, T, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.65} />
      </mesh>
      {/* کف برش‌خورده و فریم استیل هود زیر */}
      <mesh position={[0, -H / 2 + 0.008, 0]}>
        <boxGeometry args={[W - 0.04, 0.016, D - 0.04]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.3} />
      </mesh>
      {/* لوله دودکش هود */}
      {unit.hasDuctCutout !== false && (
        <mesh position={[0, 0.05, 0]}>
          <cylinderGeometry args={[ductR, ductR, H + 0.08, 20]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.6} roughness={0.35} />
        </mesh>
      )}
      {/* درب جلو با پوشش پایین */}
      <group position={[0, -overhang / 2, D / 2 + T / 2 + 0.002]}>
        <group position={[-W / 2 + 0.003, 0, 0]} rotation={[0, -rad, 0]}>
          <mesh position={[(W - 0.008) / 4, 0, 0]} castShadow>
            <boxGeometry args={[(W - 0.01) / 2, H + overhang - 0.004, T]} />
            <meshStandardMaterial color={doorHex} roughness={0.5} />
          </mesh>
        </group>
        <group position={[W / 2 - 0.003, 0, 0]} rotation={[0, rad, 0]}>
          <mesh position={[-(W - 0.008) / 4, 0, 0]} castShadow>
            <boxGeometry args={[(W - 0.01) / 2, H + overhang - 0.004, T]} />
            <meshStandardMaterial color={doorHex} roughness={0.5} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/** جزیره آشپزخانه (دوطرفه + پیشخوان صندلی + آبشاری + جزیره سلطنتی ستون‌دار کلاسیک) */
export function IslandUnit3D({ unit, openAngle = 0 }) {
  const W = (unit.width || 1800) * S;
  const H = (unit.height || 900) * S;
  const D = (unit.depth || 950) * S;
  const T = (unit.thickness || 18) * S;
  const plinthH = (unit.plinthHeight ?? 100) * S;
  const overhang = (unit.overhangDepth ?? 300) * S;
  const hasWaterfall = Boolean(unit.hasWaterfallSides);
  const topT = 0.036;
  const carcassD = Math.max(0.4, D - overhang);
  const carcassH = Math.max(0.4, H - plinthH - topT);
  const doorHex = unit.doorColorHex || resolveHex(unit.doorMaterialId, '#c88d55');
  const carcassHex = unit.carcassColorHex || resolveHex(unit.carcassMaterialId, '#f1f5f9');
  const patinaHex = unit.accentColorHex || '#c6a25c';
  const ctHex = unit.countertopColorHex || resolveHex(unit.countertopMaterialId, '#6e4f37');
  const drawerCount = unit.drawerCount ?? 3;
  const slideZ = (openAngle / 110) * (carcassD * 0.5);
  const rad = (openAngle * Math.PI) / 180;
  const bayW = W - (hasWaterfall ? 2 * T : 0);
  const isRoyalClassic =
    unit.islandStyle === 'royal_classic' || unit.templateId === 'ut_island_royal_classic';

  if (isRoyalClassic) {
    const pilW = 0.13;
    const innerW = Math.max(0.8, W - pilW * 2);
    const sideComboW = innerW * 0.255;
    const midBayW = innerW - sideComboW * 2;
    const midDoorW = (midBayW - 0.006) / 2;
    const drawerH = carcassH * 0.22;
    const lowerDoorH = carcassH - drawerH - 0.008;
    const bodyCenterY = plinthH + carcassH / 2;
    const hasSink = unit.hasIslandSink !== false;

    return (
      <group>
        {/* صفحه گرانیت قهوه‌ای طلایی پله‌دار روی جزیره */}
        <mesh position={[0, H - 0.02, 0]} castShadow receiveShadow>
          <boxGeometry args={[W + 0.05, 0.04, D + 0.05]} />
          <PbrMaterial id={unit.countertopMaterialId || 'granite_brown_gold'} fallbackHex={ctHex} kindOverride="stone" />
        </mesh>
        {/* لبه ابزارخورده پیش‌آمدگی گرانیت بالای ستون‌های جلو و بغل */}
        {[
          { pos: [-W / 2 + pilW / 2, H - 0.02, D / 2 + 0.018], args: [pilW + 0.045, 0.044, 0.07] },
          { pos: [W / 2 - pilW / 2, H - 0.02, D / 2 + 0.018], args: [pilW + 0.045, 0.044, 0.07] },
          { pos: [-W / 2 - 0.018, H - 0.02, D / 2 - pilW * 1.4], args: [0.07, 0.044, pilW + 0.045] },
          { pos: [W / 2 + 0.018, H - 0.02, D / 2 - pilW * 1.4], args: [0.07, 0.044, pilW + 0.045] },
        ].map((cap, idx) => (
          <mesh key={`cap_st_${idx}`} position={cap.pos} castShadow receiveShadow>
            <boxGeometry args={cap.args} />
            <PbrMaterial id={unit.countertopMaterialId || 'granite_brown_gold'} fallbackHex={ctHex} kindOverride="stone" />
          </mesh>
        ))}

        {/* سینک توکار استیل و شیر آب کلاسیک روی گرانیت جزیره */}
        {hasSink && (
          <group position={[0, H, -0.05]}>
            <mesh position={[0, 0.003, 0]}>
              <boxGeometry args={[0.56, 0.008, 0.44]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.22} />
            </mesh>
            <mesh position={[0, 0.005, 0]}>
              <boxGeometry args={[0.5, 0.006, 0.38]} />
              <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.3} />
            </mesh>
            {/* شیر شاوان قوسی کروم/برنز */}
            <mesh position={[0, 0.11, -0.21]}>
              <cylinderGeometry args={[0.014, 0.018, 0.22, 12]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.18} />
            </mesh>
            <mesh position={[0, 0.21, -0.15]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.011, 0.011, 0.13, 12]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.18} />
            </mesh>
          </group>
        )}

        {/* باکس مرکزی جزیره */}
        <mesh position={[0, bodyCenterY, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 0.02, carcassH, D - 0.04]} />
          <meshStandardMaterial color={carcassHex} roughness={0.62} />
        </mesh>

        {/* پاخور پله‌ای هم‌رنگ بدنه ممبران کرم */}
        <mesh position={[0, plinthH / 2, 0]} receiveShadow>
          <boxGeometry args={[W - 0.01, plinthH, D - 0.02]} />
          <meshStandardMaterial color={doorHex} roughness={0.5} />
        </mesh>

        {/* ستون‌های شیاردار و سرستون‌های منبت طلایی کنج (مطابق نمای عکس) */}
        <ClassicPilaster3D
          position={[-W / 2 + pilW / 2, bodyCenterY, D / 2 + 0.004]}
          heightM={carcassH}
          widthM={pilW}
          depthM={0.055}
          colorHex={doorHex}
          patinaHex={patinaHex}
        />
        <ClassicPilaster3D
          position={[W / 2 - pilW / 2, bodyCenterY, D / 2 + 0.004]}
          heightM={carcassH}
          widthM={pilW}
          depthM={0.055}
          colorHex={doorHex}
          patinaHex={patinaHex}
        />
        {/* ستون‌های جانبی پله‌ای جلو و عقب دو طرف بدنه */}
        <group position={[-W / 2 - 0.004, bodyCenterY, D / 2 - pilW * 1.4]} rotation={[0, -Math.PI / 2, 0]}>
          <ClassicPilaster3D heightM={carcassH} widthM={pilW} depthM={0.05} colorHex={doorHex} patinaHex={patinaHex} />
        </group>
        <group position={[W / 2 + 0.004, bodyCenterY, D / 2 - pilW * 1.4]} rotation={[0, Math.PI / 2, 0]}>
          <ClassicPilaster3D heightM={carcassH} widthM={pilW} depthM={0.05} colorHex={doorHex} patinaHex={patinaHex} />
        </group>
        <group position={[-W / 2 - 0.004, bodyCenterY, -D / 2 + pilW * 0.85]} rotation={[0, -Math.PI / 2, 0]}>
          <ClassicPilaster3D heightM={carcassH} widthM={pilW * 0.9} depthM={0.045} colorHex={doorHex} patinaHex={patinaHex} />
        </group>
        <group position={[W / 2 + 0.004, bodyCenterY, -D / 2 + pilW * 0.85]} rotation={[0, Math.PI / 2, 0]}>
          <ClassicPilaster3D heightM={carcassH} widthM={pilW * 0.9} depthM={0.045} colorHex={doorHex} patinaHex={patinaHex} />
        </group>

        {/* پنل‌های قاب‌دار کلاسیک دو بغل جزیره (بدون دستگیره) */}
        <group position={[-W / 2 - 0.002, bodyCenterY, -pilW * 0.28]} rotation={[0, -Math.PI / 2, 0]}>
          <ClassicRaisedPanel3D
            widthM={Math.max(0.32, D - pilW * 3.1)}
            heightM={carcassH - 0.02}
            doorHex={doorHex}
            patinaHex={patinaHex}
            showKnob={false}
          />
        </group>
        <group position={[W / 2 + 0.002, bodyCenterY, -pilW * 0.28]} rotation={[0, Math.PI / 2, 0]}>
          <ClassicRaisedPanel3D
            widthM={Math.max(0.32, D - pilW * 3.1)}
            heightM={carcassH - 0.02}
            doorHex={doorHex}
            patinaHex={patinaHex}
            showKnob={false}
          />
        </group>

        {/* نمای جلو ۴ دهنه: چپ (کشو+درب) | وسط (دودرب قدی) | راست (کشو+درب) */}
        <group position={[0, bodyCenterY, D / 2 - 0.006]}>
          {/* دهنه ۱ (چپ): کشو بالا + درب قاب‌دار */}
          <group position={[-innerW / 2 + sideComboW / 2, 0, 0]}>
            <group position={[0, carcassH / 2 - drawerH / 2 - 0.003, slideZ * 0.7]}>
              <ClassicRaisedPanel3D
                widthM={sideComboW - 0.008}
                heightM={drawerH}
                doorHex={doorHex}
                patinaHex={patinaHex}
                knobSide="center"
              />
            </group>
            <group position={[-(sideComboW - 0.008) / 2, -drawerH / 2 - 0.002, 0]} rotation={[0, -rad, 0]}>
              <group position={[(sideComboW - 0.008) / 2, 0, 0]}>
                <ClassicRaisedPanel3D
                  widthM={sideComboW - 0.008}
                  heightM={lowerDoorH}
                  doorHex={doorHex}
                  patinaHex={patinaHex}
                  knobSide="right"
                />
              </group>
            </group>
          </group>

          {/* دهنه ۲ و ۳ (وسط): دو درب بلند قاب‌دار جفت با دستگیره دکمه‌ای طلایی */}
          <group position={[-midDoorW - 0.002, 0, 0]} rotation={[0, -rad, 0]}>
            <group position={[midDoorW / 2, 0, 0]}>
              <ClassicRaisedPanel3D
                widthM={midDoorW}
                heightM={carcassH - 0.006}
                doorHex={doorHex}
                patinaHex={patinaHex}
                knobSide="right"
              />
            </group>
          </group>
          <group position={[midDoorW + 0.002, 0, 0]} rotation={[0, rad, 0]}>
            <group position={[-midDoorW / 2, 0, 0]}>
              <ClassicRaisedPanel3D
                widthM={midDoorW}
                heightM={carcassH - 0.006}
                doorHex={doorHex}
                patinaHex={patinaHex}
                knobSide="left"
              />
            </group>
          </group>

          {/* دهنه ۴ (راست): کشو بالا + درب قاب‌دار */}
          <group position={[innerW / 2 - sideComboW / 2, 0, 0]}>
            <group position={[0, carcassH / 2 - drawerH / 2 - 0.003, slideZ * 0.7]}>
              <ClassicRaisedPanel3D
                widthM={sideComboW - 0.008}
                heightM={drawerH}
                doorHex={doorHex}
                patinaHex={patinaHex}
                knobSide="center"
              />
            </group>
            <group position={[(sideComboW - 0.008) / 2, -drawerH / 2 - 0.002, 0]} rotation={[0, rad, 0]}>
              <group position={[-(sideComboW - 0.008) / 2, 0, 0]}>
                <ClassicRaisedPanel3D
                  widthM={sideComboW - 0.008}
                  heightM={lowerDoorH}
                  doorHex={doorHex}
                  patinaHex={patinaHex}
                  knobSide="left"
                />
              </group>
            </group>
          </group>
        </group>

        {/* نمای پشت جزیره (سمت صندلی/آشپزخانه): دو پنل قاب‌دار متقارن */}
        <group position={[0, bodyCenterY, -D / 2 + 0.006]} rotation={[0, Math.PI, 0]}>
          <group position={[-W * 0.24, 0, 0]}>
            <ClassicRaisedPanel3D widthM={W * 0.44} heightM={carcassH - 0.02} doorHex={doorHex} patinaHex={patinaHex} showKnob={false} />
          </group>
          <group position={[W * 0.24, 0, 0]}>
            <ClassicRaisedPanel3D widthM={W * 0.44} heightM={carcassH - 0.02} doorHex={doorHex} patinaHex={patinaHex} showKnob={false} />
          </group>
        </group>
      </group>
    );
  }

  return (
    <group>
      {/* صفحه روی جزیره (شامل پیشخوان نشستن) */}
      <mesh position={[0, H - topT / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W, topT, D]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.35} />
      </mesh>

      {/* پنل‌های آبشاری بغل تا کف */}
      {hasWaterfall && (
        <>
          <mesh position={[-W / 2 + T / 2, (H - topT) / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[T, H - topT, D]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.35} />
          </mesh>
          <mesh position={[W / 2 - T / 2, (H - topT) / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[T, H - topT, D]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.35} />
          </mesh>
        </>
      )}

      {/* باکس بدنه جزیره (سمت کار) */}
      <group position={[0, plinthH + carcassH / 2, -overhang / 2]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[bayW, carcassH, carcassD]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>

        {/* پنل دکوراتیو پشت جزیره (سمت صندلی/پذیرایی) */}
        <mesh position={[0, 0, carcassD / 2 + 0.009]} castShadow>
          <boxGeometry args={[bayW, carcassH, 0.018]} />
          <meshStandardMaterial color={doorHex} roughness={0.55} />
        </mesh>

        {/* کشوهای سمت کار */}
        <group position={[0, 0, -carcassD / 2 - T / 2 - 0.002]}>
          {Array.from({ length: drawerCount }).map((_, idx) => {
            const dh = (carcassH - (drawerCount + 1) * 0.004) / drawerCount;
            const dy = carcassH / 2 - dh / 2 - 0.004 - idx * (dh + 0.004);
            return (
              <mesh key={idx} position={[0, dy, -slideZ * (1 - idx * 0.15)]} castShadow>
                <boxGeometry args={[bayW - 0.008, dh, T]} />
                <meshStandardMaterial color={doorHex} roughness={0.5} />
              </mesh>
            );
          })}
        </group>
      </group>

      {/* پاخور زیر جزیره */}
      <mesh position={[0, plinthH / 2, -overhang / 2]} receiveShadow>
        <boxGeometry args={[bayW - 0.02, plinthH, carcassD - 0.05]} />
        <meshStandardMaterial color="#1e293b" roughness={0.7} />
      </mesh>
    </group>
  );
}

/** آبچکان دیواری استیل با جک اونتوس HF */
export function WallDrainerUnit3D({ unit, openAngle = 0 }) {
  const W = (unit.width || 800) * S;
  const H = (unit.height || 720) * S;
  const D = (unit.depth || 340) * S;
  const T = (unit.thickness || 18) * S;
  const carcassHex = resolveHex(unit.carcassMaterialId, '#f1f5f9');

  return (
    <group>
      <mesh position={[-W / 2 + T / 2, 0, 0]} castShadow>
        <boxGeometry args={[T, H, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.65} />
      </mesh>
      <mesh position={[W / 2 - T / 2, 0, 0]} castShadow>
        <boxGeometry args={[T, H, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.65} />
      </mesh>
      <mesh position={[0, H / 2 - T / 2, 0]} castShadow>
        <boxGeometry args={[W - 2 * T, T, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.65} />
      </mesh>
      {/* سبد استیل آبچکان داخلی */}
      <mesh position={[0, -H / 4, 0]}>
        <boxGeometry args={[W - 2 * T - 0.01, 0.02, D - 0.06]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} />
      </mesh>
      <mesh position={[0, H / 12, 0]}>
        <boxGeometry args={[W - 2 * T - 0.01, 0.02, D - 0.06]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} />
      </mesh>
      <WallLiftDoors3D width={unit.width || 800} height={unit.height || 720} depth={unit.depth || 340} openAngle={openAngle} liftType="aventos_hf" />
    </group>
  );
}

/**
 * هوایی دوطبقه پله‌ای + نور LED زیرکابینتی (Wall Two-Tier)
 * طبقه بالایی عمیق تا سقف (مثلاً ۵۶۰mm) و طبقه پایینی کم‌عمق‌تر (۳۴۰mm)
 */
export function WallTwoTier3D({ unit, openAngle = 0 }) {
  const W = (unit.width || 900) * S;
  const rawUpperH = (unit.upperTierHeight ?? 400) * S;
  const rawLowerH = (unit.lowerTierHeight ?? 550) * S;
  const tierSum = rawUpperH + rawLowerH || 0.95;
  const H = (unit.height || 950) * S;
  const upperH = (rawUpperH / tierSum) * H;
  const lowerH = (rawLowerH / tierSum) * H;

  const D = (unit.depth || unit.upperTierDepth || 560) * S;
  const upperD = Math.min(D, Math.max(0.32, (unit.upperTierDepth ?? unit.depth ?? 560) * S));
  const lowerD = Math.min(upperD, (unit.lowerTierDepth ?? 340) * S);
  const T = (unit.thickness || 18) * S;

  const doorHex = resolveHex(unit.doorMaterialId, '#c88d55');
  const carcassHex = resolveHex(unit.carcassMaterialId, '#f1f5f9');
  const hasLed = unit.hasUnderCabinetLed !== false;
  const rad = (openAngle * Math.PI) / 180;
  const liftRad = Math.min(1, Math.max(0, openAngle / 90)) * (Math.PI * 0.42);

  const upperCenterY = H / 2 - upperH / 2;
  const lowerCenterY = -H / 2 + lowerH / 2;
  const upperCenterZ = -D / 2 + upperD / 2;
  const lowerCenterZ = -D / 2 + lowerD / 2;

  return (
    <group>
      {/* طبقه بالا (عمیق تا سقف) */}
      <group position={[0, upperCenterY, upperCenterZ]}>
        <mesh position={[-W / 2 + T / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[T, upperH, upperD]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        <mesh position={[W / 2 - T / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[T, upperH, upperD]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        <mesh position={[0, upperH / 2 - T / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, upperD]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        <mesh position={[0, -upperH / 2 + T / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, upperD]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        <mesh position={[0, 0, -upperD / 2 + 0.008]}>
          <boxGeometry args={[W - 2 * T, upperH - 2 * T, 0.004]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.8} />
        </mesh>

        {/* درب جک‌دار سقفی طبقه بالا */}
        <group position={[0, upperH / 2, upperD / 2 + T / 2 + 0.002]} rotation={[liftRad, 0, 0]}>
          <mesh position={[0, -upperH / 2, 0]} castShadow>
            <boxGeometry args={[W - 0.004, upperH - 0.004, T]} />
            <meshStandardMaterial color={doorHex} roughness={0.48} />
          </mesh>
        </group>
      </group>

      {/* طبقه پایین (کم‌عمق‌تر برای ارگونومی کار) */}
      <group position={[0, lowerCenterY, lowerCenterZ]}>
        <mesh position={[-W / 2 + T / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[T, lowerH, lowerD]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        <mesh position={[W / 2 - T / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[T, lowerH, lowerD]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        <mesh position={[0, lowerH / 2 - T / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, lowerD]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        <mesh position={[0, -lowerH / 2 + T / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, lowerD]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        <mesh position={[0, 0, -lowerD / 2 + 0.008]}>
          <boxGeometry args={[W - 2 * T, lowerH - 2 * T, 0.004]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.8} />
        </mesh>

        {/* درب‌های دولنگه طبقه پایین */}
        <group position={[0, 0, lowerD / 2 + T / 2 + 0.002]}>
          <group position={[-W / 2 + 0.003, 0, 0]} rotation={[0, -rad, 0]}>
            <mesh position={[(W - 0.008) / 4, 0, 0]} castShadow>
              <boxGeometry args={[(W - 0.01) / 2, lowerH - 0.004, T]} />
              <meshStandardMaterial color={doorHex} roughness={0.48} />
            </mesh>
          </group>
          <group position={[W / 2 - 0.003, 0, 0]} rotation={[0, rad, 0]}>
            <mesh position={[-(W - 0.008) / 4, 0, 0]} castShadow>
              <boxGeometry args={[(W - 0.01) / 2, lowerH - 0.004, T]} />
              <meshStandardMaterial color={doorHex} roughness={0.48} />
            </mesh>
          </group>
        </group>

        {/* پروفیل و نوار نوری LED زیرکابینتی گرم */}
        {hasLed && (
          <group position={[0, -lowerH / 2 - 0.003, lowerD / 2 - 0.04]}>
            <mesh>
              <boxGeometry args={[W - 0.03, 0.006, 0.022]} />
              <meshStandardMaterial color="#3b332b" metalness={0.75} roughness={0.3} />
            </mesh>
            <mesh position={[0, -0.003, 0]}>
              <boxGeometry args={[W - 0.04, 0.005, 0.014]} />
              <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.65} />
            </mesh>
          </group>
        )}
      </group>
    </group>
  );
}

/**
 * هوایی کنج قوس‌دار + شلف باز نوری گردو (Wall Curved Corner)
 * بخش بالا: کابینت قوس‌دار ربع‌استوانه با درب خم
 * بخش پایین: شلف‌های باز قوس‌دار گردویی همراه با هالوژن/نور LED
 */
export function WallCurvedCorner3D({ unit, openAngle = 0 }) {
  const W = (unit.width || 650) * S;
  const H = (unit.height || 1350) * S;
  const D = (unit.depth || 360) * S;
  const T = (unit.thickness || 18) * S;
  const nicheH = Math.min(H * 0.52, Math.max(0.28, (unit.nicheHeight ?? 500) * S));
  const upperH = Math.max(0.32, H - nicheH);

  const doorHex = resolveHex(unit.doorMaterialId, '#5a3822');
  const carcassHex = resolveHex(unit.carcassMaterialId, '#f1f5f9');
  const walnutHex = resolveHex('walnut_18', '#5a3822');
  const hasLed = unit.hasUnderCabinetLed !== false;
  const rad = (openAngle * Math.PI) / 180;

  const upperCenterY = H / 2 - upperH / 2;
  const nicheBottomY = -H / 2;
  const arcOriginX = -W / 2;
  const arcOriginZ = -D / 2;

  return (
    <group>
      {/* دیواره پشتی و کناری چپ (محور راست‌گوشه کنج) */}
      <mesh position={[0, 0, -D / 2 + T / 2]} castShadow receiveShadow>
        <boxGeometry args={[W, H, T]} />
        <meshStandardMaterial color={walnutHex} roughness={0.62} />
      </mesh>
      <mesh position={[-W / 2 + T / 2, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, H, D]} />
        <meshStandardMaterial color={walnutHex} roughness={0.62} />
      </mesh>

      {/* ۱. بخش بالای قوس‌دار بسته (ربع استوانه) */}
      <group position={[arcOriginX, upperCenterY, arcOriginZ]}>
        {/* بدنه داخلی ربع استوانه‌ای */}
        <mesh scale={[W - 0.01, 1, D - 0.01]} castShadow receiveShadow>
          <cylinderGeometry args={[1, 1, upperH - 0.01, 28, 1, false, 0, Math.PI / 2]} />
          <meshStandardMaterial color={carcassHex} roughness={0.6} />
        </mesh>

        {/* درب خم بیرونی قوس‌دار با بازشو لولایی حول ستون چپ */}
        <group position={[0, 0, D]} rotation={[0, -rad * 0.85, 0]}>
          <group position={[0, 0, -D]}>
            <mesh scale={[W, 1, D]} castShadow>
              <cylinderGeometry args={[1, 1, upperH, 32, 1, true, 0.02, Math.PI / 2 - 0.04]} />
              <meshStandardMaterial color={doorHex} roughness={0.45} side={2} />
            </mesh>
            {/* قوس سقف و کف درب برای ضخامت */}
            <mesh position={[0, upperH / 2 - T / 2, 0]} scale={[W, 1, D]} castShadow>
              <cylinderGeometry args={[1, 1, T, 28, 1, false, 0, Math.PI / 2]} />
              <meshStandardMaterial color={doorHex} roughness={0.45} />
            </mesh>
            <mesh position={[0, -upperH / 2 + T / 2, 0]} scale={[W, 1, D]} castShadow>
              <cylinderGeometry args={[1, 1, T, 28, 1, false, 0, Math.PI / 2]} />
              <meshStandardMaterial color={doorHex} roughness={0.45} />
            </mesh>
          </group>
        </group>
      </group>

      {/* ۲. بخش پایین: شلف‌های باز قوس‌دار گردویی + نور نقطه‌ای LED */}
      {[0.02, nicheH * 0.48, nicheH - T].map((offsetY, sIdx) => (
        <group key={sIdx} position={[arcOriginX, nicheBottomY + offsetY, arcOriginZ]}>
          <mesh scale={[W, 1, D]} castShadow receiveShadow>
            <cylinderGeometry args={[1, 1, T, 28, 1, false, 0, Math.PI / 2]} />
            <meshStandardMaterial color={walnutHex} roughness={0.5} />
          </mesh>
          {hasLed && sIdx > 0 && (
            <mesh position={[W * 0.36, -T / 2 - 0.002, D * 0.36]}>
              <cylinderGeometry args={[0.026, 0.026, 0.004, 16]} />
              <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.8} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

/**
 * یونیت زمینی مدرن بدون دستگیره با پروفیل آلومینیومی گولا (Base Gola L/C)
 */
export function BaseGolaUnit3D({ unit, openAngle = 0 }) {
  const W = (unit.width || 800) * S;
  const H = (unit.height || 850) * S;
  const D = (unit.depth || 560) * S;
  const T = (unit.thickness || 18) * S;
  const plinthH = (unit.plinthHeight ?? 100) * S;
  const carcassH = Math.max(0.35, H - plinthH);

  const golaProfile = unit.golaProfile || 'L';
  const golaHex = resolveHex('alum_bronze', '#3b332b');
  const doorHex = resolveHex(unit.doorMaterialId, '#c88d55');
  const carcassHex = resolveHex(unit.carcassMaterialId, '#f1f5f9');
  const frontType = unit.frontType || 'drawers';
  const drawerCount = unit.drawerCount ?? 3;
  const rad = (openAngle * Math.PI) / 180;
  const slideZ = (openAngle / 110) * (D * 0.65);

  const topGolaH = 0.036;
  const midGolaH = golaProfile === 'C' ? 0.034 : 0;
  const frontAreaH = carcassH - topGolaH;
  const frontCenterY = plinthH + frontAreaH / 2;

  return (
    <group>
      {/* پاخور تورفته تیره */}
      <mesh position={[0, plinthH / 2, -0.022]} castShadow receiveShadow>
        <boxGeometry args={[W - 0.01, plinthH, D - 0.045]} />
        <meshStandardMaterial color="#1e293b" roughness={0.7} />
      </mesh>

      {/* بدنه اصلی کارکاس */}
      <group position={[0, plinthH + carcassH / 2, 0]}>
        <mesh position={[-W / 2 + T / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[T, carcassH, D]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        <mesh position={[W / 2 - T / 2, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[T, carcassH, D]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        <mesh position={[0, -carcassH / 2 + T / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, D]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        <mesh position={[0, carcassH / 2 - T / 2, -0.015]} castShadow receiveShadow>
          <boxGeometry args={[W - 2 * T, T, D - 0.03]} />
          <meshStandardMaterial color={carcassHex} roughness={0.65} />
        </mesh>
        <mesh position={[0, 0, -D / 2 + 0.008]}>
          <boxGeometry args={[W - 2 * T, carcassH - 2 * T, 0.004]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.8} />
        </mesh>
      </group>

      {/* کانال L-پروفیل گولا زیر صفحه رویه */}
      <group position={[0, H - topGolaH / 2, D / 2 - 0.012]}>
        <mesh>
          <boxGeometry args={[W, topGolaH, 0.024]} />
          <meshStandardMaterial color={golaHex} metalness={0.85} roughness={0.25} />
        </mesh>
        <mesh position={[0, topGolaH / 2 - 0.003, 0.008]}>
          <boxGeometry args={[W, 0.004, 0.018]} />
          <meshStandardMaterial color={golaHex} metalness={0.9} roughness={0.2} />
        </mesh>
      </group>

      {/* نماهای بدون دستگیره + کانال C میانی در صورت انتخاب */}
      <group position={[0, frontCenterY, D / 2 + T / 2 + 0.002]}>
        {frontType === 'drawers' ? (
          <group>
            {Array.from({ length: drawerCount }).map((_, idx) => {
              const gap = 0.004;
              const usableH = frontAreaH - midGolaH - (drawerCount - 1) * gap;
              const dh = usableH / drawerCount;
              const extraShift = golaProfile === 'C' && idx > 0 ? midGolaH : 0;
              const dy = frontAreaH / 2 - dh / 2 - idx * (dh + gap) - extraShift;
              return (
                <mesh key={idx} position={[0, dy, slideZ * (1 - idx * 0.16)]} castShadow>
                  <boxGeometry args={[W - 0.004, dh, T]} />
                  <meshStandardMaterial color={doorHex} roughness={0.45} />
                </mesh>
              );
            })}
            {golaProfile === 'C' && drawerCount >= 2 && (
              <mesh
                position={[
                  0,
                  frontAreaH / 2 - (frontAreaH - midGolaH - (drawerCount - 1) * 0.004) / drawerCount - midGolaH / 2 - 0.002,
                  -T / 2 - 0.01,
                ]}
              >
                <boxGeometry args={[W, midGolaH, 0.024]} />
                <meshStandardMaterial color={golaHex} metalness={0.88} roughness={0.22} />
              </mesh>
            )}
          </group>
        ) : frontType === 'door_single' ? (
          <group position={[-W / 2 + 0.002, 0, 0]} rotation={[0, -rad, 0]}>
            <mesh position={[(W - 0.004) / 2, 0, 0]} castShadow>
              <boxGeometry args={[W - 0.004, frontAreaH - 0.004, T]} />
              <meshStandardMaterial color={doorHex} roughness={0.45} />
            </mesh>
          </group>
        ) : (
          <group>
            <group position={[-W / 2 + 0.002, 0, 0]} rotation={[0, -rad, 0]}>
              <mesh position={[(W - 0.004) / 4, 0, 0]} castShadow>
                <boxGeometry args={[(W - 0.006) / 2, frontAreaH - 0.004, T]} />
                <meshStandardMaterial color={doorHex} roughness={0.45} />
              </mesh>
            </group>
            <group position={[W / 2 - 0.002, 0, 0]} rotation={[0, rad, 0]}>
              <mesh position={[-(W - 0.004) / 4, 0, 0]} castShadow>
                <boxGeometry args={[(W - 0.006) / 2, frontAreaH - 0.004, T]} />
                <meshStandardMaterial color={doorHex} roughness={0.45} />
              </mesh>
            </group>
          </group>
        )}
      </group>
    </group>
  );
}

/**
 * ویترین هوایی فریم آلومینیوم برنز + شیشه دودی + نور LED داخلی (Wall Alu Glass)
 */
export function WallAluGlass3D({ unit, openAngle = 0 }) {
  const W = (unit.width || 800) * S;
  const H = (unit.height || 720) * S;
  const D = (unit.depth || 340) * S;
  const T = (unit.thickness || 18) * S;
  const shelvesCount = Math.max(1, unit.shelvesCount ?? 2);

  const carcassHex = resolveHex(unit.carcassMaterialId, '#5a3822');
  const aluHex = resolveHex('alum_bronze', '#3b332b');
  const glassHex = resolveHex('glass_smoked', '#334155');
  const hasLed = unit.hasUnderCabinetLed !== false;
  const rad = (openAngle * Math.PI) / 180;
  const frameBar = 0.022;
  const doorThick = 0.02;

  const renderAluGlassLeaf = (leafW, leafH) => (
    <group>
      {/* چهارچوب باریک آلومینیوم برنز */}
      <mesh position={[-leafW / 2 + frameBar / 2, 0, 0]} castShadow>
        <boxGeometry args={[frameBar, leafH, doorThick]} />
        <meshStandardMaterial color={aluHex} metalness={0.88} roughness={0.24} />
      </mesh>
      <mesh position={[leafW / 2 - frameBar / 2, 0, 0]} castShadow>
        <boxGeometry args={[frameBar, leafH, doorThick]} />
        <meshStandardMaterial color={aluHex} metalness={0.88} roughness={0.24} />
      </mesh>
      <mesh position={[0, leafH / 2 - frameBar / 2, 0]} castShadow>
        <boxGeometry args={[leafW - 2 * frameBar, frameBar, doorThick]} />
        <meshStandardMaterial color={aluHex} metalness={0.88} roughness={0.24} />
      </mesh>
      <mesh position={[0, -leafH / 2 + frameBar / 2, 0]} castShadow>
        <boxGeometry args={[leafW - 2 * frameBar, frameBar, doorThick]} />
        <meshStandardMaterial color={aluHex} metalness={0.88} roughness={0.24} />
      </mesh>
      {/* شیشه دودی شفاف */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[leafW - 2 * frameBar, leafH - 2 * frameBar, 0.005]} />
        <meshStandardMaterial
          color={glassHex}
          transparent
          opacity={0.44}
          roughness={0.08}
          metalness={0.22}
        />
      </mesh>
    </group>
  );

  const isDouble = W >= 0.55;
  const leafW = isDouble ? (W - 0.006) / 2 : W - 0.004;

  return (
    <group>
      {/* کارکاس چوبی / گردویی داخلی */}
      <mesh position={[-W / 2 + T / 2, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, H, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.6} />
      </mesh>
      <mesh position={[W / 2 - T / 2, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, H, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.6} />
      </mesh>
      <mesh position={[0, H / 2 - T / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W - 2 * T, T, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.6} />
      </mesh>
      <mesh position={[0, -H / 2 + T / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W - 2 * T, T, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0, -D / 2 + 0.008]} receiveShadow>
        <boxGeometry args={[W - 2 * T, H - 2 * T, 0.006]} />
        <meshStandardMaterial color={carcassHex} roughness={0.7} />
      </mesh>

      {/* طبقات شیشه‌ای داخلی */}
      {Array.from({ length: shelvesCount }).map((_, idx) => {
        const sy = -H / 2 + ((idx + 1) / (shelvesCount + 1)) * H;
        return (
          <mesh key={idx} position={[0, sy, 0]}>
            <boxGeometry args={[W - 2 * T - 0.004, 0.008, D - 0.05]} />
            <meshStandardMaterial color={glassHex} transparent opacity={0.55} roughness={0.1} metalness={0.15} />
          </mesh>
        );
      })}

      {/* نور خطی LED عمودی و سقفی داخل ویترین */}
      {hasLed && (
        <>
          <mesh position={[-W / 2 + T + 0.005, 0, D / 2 - 0.03]}>
            <boxGeometry args={[0.006, H - 2 * T - 0.02, 0.008]} />
            <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.65} />
          </mesh>
          <mesh position={[W / 2 - T - 0.005, 0, D / 2 - 0.03]}>
            <boxGeometry args={[0.006, H - 2 * T - 0.02, 0.008]} />
            <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.65} />
          </mesh>
          <mesh position={[0, -H / 2 - 0.003, D / 2 - 0.04]}>
            <boxGeometry args={[W - 0.04, 0.005, 0.014]} />
            <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.5} />
          </mesh>
        </>
      )}

      {/* درب‌های فریم آلومینیوم و شیشه دودی */}
      <group position={[0, 0, D / 2 + doorThick / 2 + 0.002]}>
        {isDouble ? (
          <>
            <group position={[-W / 2 + 0.002, 0, 0]} rotation={[0, -rad, 0]}>
              <group position={[leafW / 2, 0, 0]}>{renderAluGlassLeaf(leafW, H - 0.004)}</group>
            </group>
            <group position={[W / 2 - 0.002, 0, 0]} rotation={[0, rad, 0]}>
              <group position={[-leafW / 2, 0, 0]}>{renderAluGlassLeaf(leafW, H - 0.004)}</group>
            </group>
          </>
        ) : (
          <group position={[-W / 2 + 0.002, 0, 0]} rotation={[0, -rad, 0]}>
            <group position={[leafW / 2, 0, 0]}>{renderAluGlassLeaf(leafW, H - 0.004)}</group>
          </group>
        )}
      </group>
    </group>
  );
}
