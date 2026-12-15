import React, { useMemo } from 'react';
import * as THREE from 'three';
import { resolveHex } from '../utils/materialsConfig';

const S = 0.001;

const DESK_TYPES = new Set(['desk_office', 'desk_executive', 'desk_l_shaped']);
const TABLE_TYPES = new Set(['table_dining', 'table_meeting', 'table_bar', 'table_coffee']);
const TV_TYPES = new Set(['tv_console', 'tv_wall']);
const VANITY_SHOE_TYPES = new Set(['bathroom_vanity', 'console_vanity', 'shoe_cabinet']);

/**
 * ۱. رندر سه‌بعدی میز کار، میز مدیریت و میز ال-شکل (DeskUnit3D)
 * شامل فضای خالی پا، صفحه دوبل ۳۶mm، درپوش عبور کابل / پریز رومیزی، پیشانی میز و فایل کشودار
 */
export function DeskUnit3D({ unit, openAngle = 0 }) {
  const uType = unit.unitType || 'desk_office';
  const W = (unit.width || 1400) * S;
  const H = (unit.height || 750) * S;
  const D = (unit.depth || 650) * S;
  const topT = 0.036;
  const T = 0.018;
  const legH = Math.max(0.5, H - topT);
  const doorHex = unit.doorColorHex || resolveHex(unit.doorMaterialId, uType === 'desk_executive' ? '#5a3822' : '#c88d55');
  const carcassHex = unit.carcassColorHex || resolveHex(unit.carcassMaterialId, '#f1f5f9');
  const accentHex = unit.accentColorHex || (uType === 'desk_executive' ? '#3b2314' : doorHex);
  const topHex = unit.countertopColorHex || doorHex;
  const slideZ = (openAngle / 110) * 0.22;
  const drawerCount = Math.max(2, Math.min(4, unit.drawerCount || 3));

  const mainD = uType === 'desk_l_shaped' ? Math.min(0.68, D * 0.5) : D;
  const pedW = Math.min(0.46, W * 0.3);
  const pedD = mainD - 0.04;
  const pedX = W / 2 - pedW / 2 - 0.01;
  const kneeW = Math.max(0.5, W - pedW - T);
  const modH = legH * (uType === 'desk_executive' ? 0.72 : 0.55);

  return (
    <group>
      {/* صفحه رویه دوبل ۳۶ میل */}
      <mesh position={[0, H - topT / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W, topT, mainD]} />
        <meshStandardMaterial color={topHex} roughness={0.42} />
      </mesh>

      {/* داکت عبور کابل ۶۰ میل / پریز رومیزی CNC */}
      {uType === 'desk_executive' ? (
        <mesh position={[0, H + 0.002, -mainD / 2 + 0.16]} castShadow>
          <boxGeometry args={[0.26, 0.008, 0.11]} />
          <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.25} />
        </mesh>
      ) : (
        <mesh position={[-W * 0.26, H + 0.002, -mainD / 2 + 0.09]}>
          <cylinderGeometry args={[0.032, 0.032, 0.008, 20]} />
          <meshStandardMaterial color="#1e293b" metalness={0.75} roughness={0.3} />
        </mesh>
      )}

      {/* پایه صفحه‌ای چپ */}
      <mesh
        position={[-W / 2 + (uType === 'desk_executive' ? topT / 2 : T / 2), legH / 2, 0]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[uType === 'desk_executive' ? topT : T, legH, mainD - 0.01]} />
        <meshStandardMaterial color={doorHex} roughness={0.48} />
      </mesh>

      {/* پیشانی میز (Modesty Panel) با کرکره برای میز مدیریت */}
      <group position={[-pedW / 2, legH - modH / 2 - 0.01, -mainD / 2 + 0.08]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[kneeW, modH, T]} />
          <meshStandardMaterial color={doorHex} roughness={0.5} />
        </mesh>
        {uType === 'desk_executive' &&
          Array.from({ length: Math.max(8, Math.floor(kneeW / 0.045)) }).map((_, i, arr) => {
            const sx = -kneeW / 2 + 0.03 + (i / Math.max(1, arr.length - 1)) * (kneeW - 0.06);
            return (
              <mesh key={i} position={[sx, 0, -T / 2 - 0.005]} castShadow>
                <boxGeometry args={[0.016, modH - 0.02, 0.01]} />
                <meshStandardMaterial color={accentHex} roughness={0.65} />
              </mesh>
            );
          })}
      </group>

      {/* فایل کشودار کناری (Pedestal Drawer Bank) */}
      <group position={[pedX, legH / 2, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[pedW, legH, pedD]} />
          <meshStandardMaterial color={carcassHex} roughness={0.6} />
        </mesh>
        {Array.from({ length: drawerCount }).map((_, idx) => {
          const dh = (legH - (drawerCount + 1) * 0.004) / drawerCount;
          const dy = legH / 2 - dh / 2 - 0.004 - idx * (dh + 0.004);
          return (
            <group key={idx} position={[0, dy, pedD / 2 + T / 2 + slideZ * (1 - idx * 0.2)]}>
              <mesh castShadow>
                <boxGeometry args={[pedW - 0.006, dh, T]} />
                <meshStandardMaterial color={doorHex} roughness={0.45} />
              </mesh>
              <mesh position={[0, dh * 0.2, T / 2 + 0.008]}>
                <boxGeometry args={[0.12, 0.01, 0.012]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} />
              </mesh>
            </group>
          );
        })}
      </group>

      {/* بال کناری برای میز ال-شکل و میز مدیریت */}
      {(uType === 'desk_l_shaped' || uType === 'desk_executive') && (() => {
        const wingLen = uType === 'desk_l_shaped' ? Math.max(0.55, D - mainD) : Math.min(1.1, W * 0.55);
        const wingD = uType === 'desk_l_shaped' ? 0.55 : 0.48;
        const wingH = uType === 'desk_executive' ? H - 0.08 : H;
        return (
          <group position={[W / 2 - wingD / 2, 0, mainD / 2 + wingLen / 2]}>
            <mesh position={[0, wingH - topT / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[wingD, topT, wingLen]} />
              <meshStandardMaterial color={doorHex} roughness={0.42} />
            </mesh>
            {uType === 'desk_l_shaped' ? (
              <>
                <mesh position={[0, wingH + 0.002, 0]}>
                  <cylinderGeometry args={[0.032, 0.032, 0.008, 20]} />
                  <meshStandardMaterial color="#1e293b" metalness={0.75} roughness={0.3} />
                </mesh>
                <mesh position={[0, (wingH - topT) / 2, wingLen / 2 - T / 2]} castShadow>
                  <boxGeometry args={[wingD - 0.02, wingH - topT, T]} />
                  <meshStandardMaterial color={doorHex} roughness={0.48} />
                </mesh>
              </>
            ) : (
              <mesh position={[0, (wingH - topT) / 2, 0]} castShadow receiveShadow>
                <boxGeometry args={[wingD - 0.02, wingH - topT, wingLen - 0.04]} />
                <meshStandardMaterial color={carcassHex} roughness={0.55} />
              </mesh>
            )}
          </group>
        );
      })()}
    </group>
  );
}

/**
 * ۲. رندر سه‌بعدی میز ناهارخوری، جلسه، بار و جلو مبلی (TableUnit3D)
 */
export function TableUnit3D({ unit, openAngle = 0 }) {
  const uType = unit.unitType || 'table_dining';
  const W = (unit.width || 1800) * S;
  const H = (unit.height || (uType === 'table_bar' ? 1050 : uType === 'table_coffee' ? 420 : 750)) * S;
  const D = (unit.depth || (uType === 'table_meeting' ? 1150 : uType === 'table_dining' ? 950 : 650)) * S;
  const topT = uType === 'table_coffee' ? 0.032 : 0.036;
  const legH = Math.max(0.2, H - topT);
  const doorHex = unit.doorColorHex || resolveHex(unit.doorMaterialId, '#c88d55');
  const carcassHex = unit.carcassColorHex || resolveHex(unit.carcassMaterialId, '#334155');
  const accentHex = unit.accentColorHex || doorHex;
  const topHex = unit.countertopColorHex || doorHex;
  const isTwoTone = Boolean(unit.visualTraits?.isTwoTone && unit.accentColorHex);
  const slideZ = (openAngle / 110) * 0.16;

  return (
    <group>
      {/* صفحه رویه ضخیم ۳۶ میل */}
      <mesh position={[0, H - topT / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W, topT, D]} />
        <meshStandardMaterial color={topHex} roughness={0.4} />
      </mesh>

      {uType === 'table_dining' && (
        <group>
          {/* کلاف زیر صفحه */}
          <mesh position={[0, H - topT - 0.045, D / 2 - 0.11]} castShadow>
            <boxGeometry args={[W - 0.22, 0.09, 0.02]} />
            <meshStandardMaterial color={doorHex} roughness={0.5} />
          </mesh>
          <mesh position={[0, H - topT - 0.045, -D / 2 + 0.11]} castShadow>
            <boxGeometry args={[W - 0.22, 0.09, 0.02]} />
            <meshStandardMaterial color={doorHex} roughness={0.5} />
          </mesh>
          {unit.hasWaterfallSides || unit.visualTraits?.hasWaterfall ? (
            <>
              <mesh position={[-W / 2 + topT / 2, legH / 2, 0]} castShadow receiveShadow>
                <boxGeometry args={[topT, legH, D]} />
                <meshStandardMaterial color={topHex} roughness={0.42} />
              </mesh>
              <mesh position={[W / 2 - topT / 2, legH / 2, 0]} castShadow receiveShadow>
                <boxGeometry args={[topT, legH, D]} />
                <meshStandardMaterial color={topHex} roughness={0.42} />
              </mesh>
            </>
          ) : (
            [
              [-W / 2 + 0.09, D / 2 - 0.09],
              [W / 2 - 0.09, D / 2 - 0.09],
              [-W / 2 + 0.09, -D / 2 + 0.09],
              [W / 2 - 0.09, -D / 2 + 0.09],
            ].map(([lx, lz], i) => (
              <mesh key={i} position={[lx, legH / 2, lz]} castShadow receiveShadow>
                <boxGeometry args={[0.078, legH, 0.078]} />
                <meshStandardMaterial color={isTwoTone ? accentHex : doorHex} roughness={0.48} />
              </mesh>
            ))
          )}
        </group>
      )}

      {uType === 'table_meeting' && (
        <group>
          {/* باکس برق و شبکه وسط میز کنفرانس */}
          <mesh position={[0, H + 0.002, 0]}>
            <boxGeometry args={[0.42, 0.008, 0.14]} />
            <meshStandardMaterial color="#1e293b" metalness={0.85} roughness={0.22} />
          </mesh>
          {/* دو پایه باکس دوبل */}
          {[-W * 0.28, W * 0.28].map((px, i) => (
            <mesh key={i} position={[px, legH / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.24, legH, D - 0.28]} />
              <meshStandardMaterial color={doorHex} roughness={0.46} />
            </mesh>
          ))}
          {/* تیرک تقویتی مرکزی */}
          <mesh position={[0, H - topT - 0.09, 0]} castShadow>
            <boxGeometry args={[W * 0.56, 0.16, 0.14]} />
            <meshStandardMaterial color={carcassHex} roughness={0.55} />
          </mesh>
        </group>
      )}

      {uType === 'table_bar' && (
        <group>
          {/* دو پایه آبشاری ۳۶ میل */}
          <mesh position={[-W / 2 + topT / 2, legH / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[topT, legH, D]} />
            <meshStandardMaterial color={doorHex} roughness={0.42} />
          </mesh>
          <mesh position={[W / 2 - topT / 2, legH / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[topT, legH, D]} />
            <meshStandardMaterial color={doorHex} roughness={0.42} />
          </mesh>
          {/* قید زیر صفحه */}
          <mesh position={[0, H - topT - 0.06, 0]} castShadow>
            <boxGeometry args={[W - 2 * topT, 0.11, 0.02]} />
            <meshStandardMaterial color={doorHex} roughness={0.5} />
          </mesh>
          {/* زیرپایی استیل + چوب در ارتفاع ۳۰۰mm */}
          <mesh position={[0, 0.3, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.018, 0.018, W - 2 * topT, 16]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.18} />
          </mesh>
        </group>
      )}

      {uType === 'table_coffee' && (
        <group>
          {/* دیواره‌های کناری + طبقه باز + ۲ کشو پوش‌اپن */}
          <mesh position={[-W / 2 + 0.014, H / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.024, H - 0.04, D]} />
            <meshStandardMaterial color={doorHex} roughness={0.45} />
          </mesh>
          <mesh position={[W / 2 - 0.014, H / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.024, H - 0.04, D]} />
            <meshStandardMaterial color={doorHex} roughness={0.45} />
          </mesh>
          {/* طبقه پایینی */}
          <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
            <boxGeometry args={[W - 0.04, 0.02, D - 0.02]} />
            <meshStandardMaterial color={doorHex} roughness={0.48} />
          </mesh>
          {/* ۲ کشو مخفی پوش‌اپن */}
          {[-W * 0.24, W * 0.24].map((dx, i) => (
            <mesh key={i} position={[dx, H - topT - 0.085, D / 2 - 0.01 + slideZ]} castShadow>
              <boxGeometry args={[W * 0.45, 0.14, 0.02]} />
              <meshStandardMaterial color={doorHex} roughness={0.42} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}

/**
 * ۳. رندر سه‌بعدی میز تلویزیون و تی‌وی‌وال کامل (TvUnit3D)
 */
export function TvUnit3D({ unit, openAngle = 0 }) {
  const isWall = unit.unitType === 'tv_wall';
  const W = (unit.width || (isWall ? 2800 : 1800)) * S;
  const H = (unit.height || (isWall ? 2400 : 440)) * S;
  const D = (unit.depth || 420) * S;
  const T = 0.018;
  const doorHex = unit.doorColorHex || resolveHex(unit.doorMaterialId, '#5a3822');
  const carcassHex = unit.carcassColorHex || resolveHex(unit.carcassMaterialId, '#f1f5f9');
  const accentHex = unit.accentColorHex || '#3b2314';
  const topHex = unit.countertopColorHex || doorHex;
  const slabHex = unit.countertopColorHex || '#1e293b';
  const hasFireplace = Boolean(unit.visualTraits?.hasFireplace);
  const consoleW = isWall ? W * 0.85 : W;
  const consoleH = isWall ? 0.36 : Math.min(0.48, H - (unit.baseMode === 'floating' ? 0 : 0.08));
  const consoleY = unit.baseMode === 'floating' || isWall ? 0.22 + consoleH / 2 : 0.08 + consoleH / 2;
  const slideZ = (openAngle / 110) * 0.16;

  return (
    <group>
      {/* کنسول پایین TV */}
      <group position={[0, consoleY, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[consoleW, consoleH, D]} />
          <meshStandardMaterial color={carcassHex} roughness={0.55} />
        </mesh>
        {/* صفحه رویه */}
        <mesh position={[0, consoleH / 2 + 0.008, 0]} castShadow>
          <boxGeometry args={[consoleW + 0.006, 0.02, D + 0.008]} />
          <meshStandardMaterial color={topHex} roughness={0.42} />
        </mesh>
        {/* ۳ بخش نما: چپ و راست کشو + وسط گیرنده باز */}
        <mesh position={[-consoleW / 3, 0, D / 2 + T / 2 + slideZ]} castShadow>
          <boxGeometry args={[consoleW / 3 - 0.008, consoleH - 0.01, T]} />
          <meshStandardMaterial color={doorHex} roughness={0.44} />
        </mesh>
        <mesh position={[consoleW / 3, 0, D / 2 + T / 2 + slideZ]} castShadow>
          <boxGeometry args={[consoleW / 3 - 0.008, consoleH - 0.01, T]} />
          <meshStandardMaterial color={doorHex} roughness={0.44} />
        </mesh>
        {/* بخش باز دستگاه گیرنده یا شومینه برقی در وسط */}
        <mesh position={[0, 0, D / 2 - 0.02]}>
          <boxGeometry args={[consoleW / 3 - 0.02, consoleH - 0.05, 0.05]} />
          <meshStandardMaterial color="#0f172a" roughness={0.75} />
        </mesh>
        {hasFireplace && (
          <mesh position={[0, -consoleH * 0.14, D / 2 + 0.008]}>
            <boxGeometry args={[consoleW / 3 - 0.08, consoleH * 0.34, 0.012]} />
            <meshStandardMaterial color="#fb923c" emissive="#f97316" emissiveIntensity={1.65} />
          </mesh>
        )}
        {/* عبور کابل پشت رویه */}
        <mesh position={[0, consoleH / 2 + 0.019, -D / 2 + 0.055]}>
          <cylinderGeometry args={[0.026, 0.026, 0.006, 16]} />
          <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.25} />
        </mesh>
      </group>

      {/* پایه‌ها برای میز TV غیرمعلق */}
      {!isWall && unit.baseMode !== 'floating' && (
        <group>
          {[-consoleW / 2 + 0.08, consoleW / 2 - 0.08].map((lx, i) => (
            <mesh key={i} position={[lx, 0.04, 0]} castShadow>
              <boxGeometry args={[0.03, 0.08, D - 0.06]} />
              <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.35} />
            </mesh>
          ))}
        </group>
      )}

      {/* دیوارپوش، کرکره، نور LED عمودی، صفحه نمایش و باکس بالا برای تی‌وی‌وال */}
      {isWall && (
        <group>
          {/* پنل اسلب مرکزی */}
          <mesh position={[0, H / 2, -D / 2 + 0.02]} receiveShadow>
            <boxGeometry args={[W * 0.56, H, 0.02]} />
            <meshStandardMaterial color={slabHex} roughness={0.32} metalness={0.1} />
          </mesh>
          {/* پنل‌های کرکره‌ای طرفین */}
          {[-1, 1].map((side) => {
            const sideW = W * 0.22;
            const cx = side * (W * 0.28 + sideW / 2);
            return (
              <group key={side} position={[cx, H / 2, -D / 2 + 0.022]}>
                <mesh receiveShadow>
                  <boxGeometry args={[sideW, H, 0.018]} />
                  <meshStandardMaterial color={doorHex} roughness={0.5} />
                </mesh>
                {Array.from({ length: 6 }).map((_, si) => (
                  <mesh key={si} position={[-sideW / 2 + 0.03 + (si / 5) * (sideW - 0.06), 0, 0.012]} castShadow>
                    <boxGeometry args={[0.02, H - 0.04, 0.014]} />
                    <meshStandardMaterial color={accentHex} roughness={0.55} />
                  </mesh>
                ))}
              </group>
            );
          })}
          {/* دو نوار لاینر نوری عمودی LED */}
          {[-W * 0.275, W * 0.275].map((lx, i) => (
            <mesh key={i} position={[lx, H / 2, -D / 2 + 0.035]}>
              <boxGeometry args={[0.014, H - 0.06, 0.01]} />
              <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.6} />
            </mesh>
          ))}
          {/* نمایشگر تلویزیون دیواری */}
          <mesh position={[0, 1.25, -D / 2 + 0.055]} castShadow>
            <boxGeometry args={[Math.min(1.45, W * 0.48), 0.82, 0.03]} />
            <meshStandardMaterial color="#090d16" roughness={0.18} metalness={0.35} />
          </mesh>
          {/* باکس نمایشی معلق بالای TV */}
          <mesh position={[0, H - 0.28, -D / 2 + 0.17]} castShadow receiveShadow>
            <boxGeometry args={[W * 0.54, 0.34, 0.3]} />
            <meshStandardMaterial color={doorHex} roughness={0.45} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/**
 * ۴. رندر سه‌بعدی روشویی ضدآب، کنسول آرایش آینه‌دار و جاکفشی ورودی (VanityShoeUnit3D)
 */
export function VanityShoeUnit3D({ unit, openAngle = 0 }) {
  const uType = unit.unitType || 'bathroom_vanity';
  const W = (unit.width || 900) * S;
  const H = (unit.height || (uType === 'shoe_cabinet' ? 1850 : uType === 'console_vanity' ? 820 : 600)) * S;
  const D = (unit.depth || (uType === 'shoe_cabinet' ? 380 : 500)) * S;
  const T = 0.018;
  const doorHex = unit.doorColorHex || resolveHex(unit.doorMaterialId, uType === 'bathroom_vanity' ? '#e0f7fa' : '#c88d55');
  const carcassHex = unit.carcassColorHex || resolveHex(unit.carcassMaterialId, uType === 'bathroom_vanity' ? '#e0f7fa' : '#f1f5f9');
  const accentHex = unit.accentColorHex || doorHex;
  const topHex = unit.countertopColorHex || '#f8fafc';
  const doubleSink = Boolean(unit.visualTraits?.doubleSink);
  const slideZ = (openAngle / 110) * 0.18;
  const rad = (openAngle * Math.PI) / 180;

  if (uType === 'bathroom_vanity') {
    const mountY = 0.26;
    const boxH = Math.min(0.62, H);
    return (
      <group>
        {/* بدنه معلق PVC ضدآب */}
        <mesh position={[0, mountY + boxH / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W, boxH, D]} />
          <meshStandardMaterial color={carcassHex} roughness={0.35} />
        </mesh>
        {/* ۲ کشو با برش سیفون */}
        {[0, 1].map((idx) => {
          const dh = (boxH - 0.012) / 2;
          const dy = mountY + boxH - dh / 2 - 0.004 - idx * (dh + 0.004);
          return (
            <group key={idx} position={[0, dy, D / 2 + T / 2 + slideZ * (1 - idx * 0.25)]}>
              <mesh castShadow>
                <boxGeometry args={[W - 0.008, dh, T]} />
                <meshStandardMaterial color={doorHex} roughness={0.35} />
              </mesh>
              <mesh position={[0, dh * 0.25, T / 2 + 0.008]}>
                <boxGeometry args={[0.16, 0.01, 0.012]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.2} />
              </mesh>
            </group>
          );
        })}
        {/* صفحه و لگن سرامیکی روشویی (تک‌لگن یا دولگن) */}
        <mesh position={[0, mountY + boxH + 0.012, 0]} castShadow receiveShadow>
          <boxGeometry args={[W + 0.014, 0.024, D + 0.014]} />
          <meshStandardMaterial color={topHex} roughness={0.14} />
        </mesh>
        {(doubleSink ? [-W * 0.24, W * 0.24] : [0]).map((sx, si) => (
          <group key={si} position={[sx, 0, 0]}>
            <mesh position={[0, mountY + boxH + 0.065, 0.02]} castShadow>
              <cylinderGeometry args={[Math.min(0.22, W * (doubleSink ? 0.16 : 0.24)), Math.min(0.18, W * (doubleSink ? 0.13 : 0.2)), 0.1, 24]} />
              <meshStandardMaterial color="#ffffff" roughness={0.1} />
            </mesh>
            {/* شیر آب کروم */}
            <group position={[0, mountY + boxH + 0.09, -D / 2 + 0.09]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.014, 0.017, 0.14, 14]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.95} roughness={0.08} />
              </mesh>
              <mesh position={[0, 0.06, 0.045]} rotation={[Math.PI / 3, 0, 0]}>
                <cylinderGeometry args={[0.009, 0.009, 0.09, 12]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.95} roughness={0.08} />
              </mesh>
            </group>
          </group>
        ))}
      </group>
    );
  }

  if (uType === 'console_vanity') {
    const boxH = 0.19;
    const legH = Math.max(0.55, H - boxH);
    return (
      <group>
        {/* ۴ پایه فلزی طلایی نمایان */}
        {[
          [-W / 2 + 0.05, D / 2 - 0.05],
          [W / 2 - 0.05, D / 2 - 0.05],
          [-W / 2 + 0.05, -D / 2 + 0.05],
          [W / 2 - 0.05, -D / 2 + 0.05],
        ].map(([lx, lz], i) => (
          <mesh key={i} position={[lx, legH / 2, lz]} castShadow>
            <cylinderGeometry args={[0.014, 0.011, legH, 14]} />
            <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.22} />
          </mesh>
        ))}
        {/* باکس کشو باریک */}
        <mesh position={[0, legH + boxH / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[W, boxH, D]} />
          <meshStandardMaterial color={doorHex} roughness={0.44} />
        </mesh>
        {[-W * 0.24, W * 0.24].map((dx, i) => (
          <mesh key={i} position={[dx, legH + boxH / 2, D / 2 + T / 2 + slideZ]} castShadow>
            <boxGeometry args={[W * 0.46, boxH - 0.012, T]} />
            <meshStandardMaterial color={doorHex} roughness={0.42} />
          </mesh>
        ))}
        {/* آینه دکوراتیو با هالو نوری LED */}
        <group position={[0, H + 0.36, -D / 2 + 0.03]}>
          <mesh>
            <torusGeometry args={[Math.min(0.32, W * 0.27), 0.014, 12, 32]} />
            <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.5} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[Math.min(0.3, W * 0.25), Math.min(0.3, W * 0.25), 0.015, 28]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.08} />
          </mesh>
        </group>
      </group>
    );
  }

  // جاکفشی و رخت‌کن ورودی (shoe_cabinet)
  const hasHallTree = H >= 1.6;
  const shoeW = hasHallTree ? W * 0.56 : W;
  const benchW = W - shoeW;
  return (
    <group>
      {/* بخش کمد جاکفشی */}
      <group position={[hasHallTree ? -benchW / 2 : 0, H / 2, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[shoeW, H, D]} />
          <meshStandardMaterial color={carcassHex} roughness={0.58} />
        </mesh>
        {/* دو درب جاکفشی */}
        <group position={[-shoeW / 2 + 0.004, 0, D / 2 + T / 2]} rotation={[0, -rad, 0]}>
          <mesh position={[shoeW / 4 - 0.004, 0, 0]} castShadow>
            <boxGeometry args={[shoeW / 2 - 0.006, H - 0.02, T]} />
            <meshStandardMaterial color={doorHex} roughness={0.46} />
          </mesh>
        </group>
        <group position={[shoeW / 2 - 0.004, 0, D / 2 + T / 2]} rotation={[0, rad, 0]}>
          <mesh position={[-shoeW / 4 + 0.004, 0, 0]} castShadow>
            <boxGeometry args={[shoeW / 2 - 0.006, H - 0.02, T]} />
            <meshStandardMaterial color={doorHex} roughness={0.46} />
          </mesh>
        </group>
      </group>
      {/* بخش نیمکت نشیمن و رخت‌آویز */}
      {hasHallTree && (
        <group position={[shoeW / 2, 0, 0]}>
          {/* نیمکت پایین */}
          <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
            <boxGeometry args={[benchW, 0.44, D]} />
            <meshStandardMaterial color={doorHex} roughness={0.48} />
          </mesh>
          {/* پنل رخت‌آویز پشت */}
          <mesh position={[0, 0.44 + (H - 0.82) / 2, -D / 2 + 0.02]} receiveShadow>
            <boxGeometry args={[benchW, H - 0.82, 0.022]} />
            <meshStandardMaterial color={accentHex} roughness={0.5} />
          </mesh>
          {/* قلاب‌های لباس */}
          {[-0.28, 0, 0.28].map((f, i) => (
            <mesh key={i} position={[benchW * f, 1.28, -D / 2 + 0.05]}>
              <cylinderGeometry args={[0.012, 0.012, 0.04, 10]} />
              <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.25} />
            </mesh>
          ))}
          {/* باکس بالای سر */}
          <mesh position={[0, H - 0.19, 0]} castShadow receiveShadow>
            <boxGeometry args={[benchW, 0.38, D]} />
            <meshStandardMaterial color={doorHex} roughness={0.45} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/**
 * ۵. رندر سه‌بعدی کانتر پذیرش و کافه دوطبقه (ReceptionCounter3D)
 */
export function ReceptionCounter3D({ unit, openAngle = 0 }) {
  const W = (unit.width || 2000) * S;
  const H = (unit.height || 1150) * S;
  const D = (unit.depth || 800) * S;
  const topT = 0.036;
  const opH = 0.75;
  const ledgeD = 0.3;
  const doorHex = unit.doorColorHex || resolveHex(unit.doorMaterialId, '#5a3822');
  const carcassHex = unit.carcassColorHex || resolveHex(unit.carcassMaterialId, '#f1f5f9');
  const accentHex = unit.accentColorHex || '#3b2314';
  const topHex = unit.countertopColorHex || resolveHex(unit.countertopMaterialId, '#f8fafc');
  const slideZ = (openAngle / 110) * 0.18;

  return (
    <group>
      {/* پاخور تورفته + لاینر LED */}
      <mesh position={[0, 0.05, 0]} receiveShadow>
        <boxGeometry args={[W - 0.04, 0.1, D - 0.08]} />
        <meshStandardMaterial color="#1e293b" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.095, D / 2 - 0.035]}>
        <boxGeometry args={[W - 0.06, 0.01, 0.014]} />
        <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.7} />
      </mesh>

      {/* دیواره‌های قدی بغل */}
      <mesh position={[-W / 2 + 0.018, H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.036, H, D]} />
        <meshStandardMaterial color={doorHex} roughness={0.45} />
      </mesh>
      <mesh position={[W / 2 - 0.018, H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.036, H, D]} />
        <meshStandardMaterial color={doorHex} roughness={0.45} />
      </mesh>

      {/* نمای جلوی کرکره‌ای دکوراتیو */}
      <mesh position={[0, 0.1 + (H - 0.1 - topT) / 2, D / 2 - 0.018]} castShadow receiveShadow>
        <boxGeometry args={[W - 0.04, H - 0.1 - topT, 0.022]} />
        <meshStandardMaterial color={doorHex} roughness={0.48} />
      </mesh>
      {Array.from({ length: Math.max(10, Math.floor(W / 0.065)) }).map((_, i, arr) => {
        const sx = -W / 2 + 0.06 + (i / Math.max(1, arr.length - 1)) * (W - 0.12);
        return (
          <mesh key={i} position={[sx, 0.1 + (H - 0.1 - topT) / 2, D / 2 - 0.002]} castShadow>
            <boxGeometry args={[0.018, H - 0.14, 0.014]} />
            <meshStandardMaterial color={accentHex} roughness={0.58} />
          </mesh>
        );
      })}

      {/* پیشخوان تحویل مشتری (ارتفاع ۱۱۵۰mm) */}
      <mesh position={[0, H - topT / 2, D / 2 - ledgeD / 2 + 0.02]} castShadow receiveShadow>
        <boxGeometry args={[W + 0.02, topT, ledgeD]} />
        <meshStandardMaterial color={topHex} roughness={0.28} />
      </mesh>

      {/* صفحه کار اپراتور (ارتفاع ۷۵۰mm) + داکت کابل */}
      <mesh position={[0, opH - 0.016, -0.05]} castShadow receiveShadow>
        <boxGeometry args={[W - 0.072, 0.032, D - 0.16]} />
        <meshStandardMaterial color={carcassHex} roughness={0.45} />
      </mesh>
      <mesh position={[0, opH + 0.002, 0.08]}>
        <cylinderGeometry args={[0.03, 0.03, 0.006, 16]} />
        <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.25} />
      </mesh>

      {/* فایل کشو اپراتور */}
      <mesh position={[W / 2 - 0.25, opH / 2, -0.08 - slideZ]} castShadow>
        <boxGeometry args={[0.42, opH - 0.04, D - 0.24]} />
        <meshStandardMaterial color={carcassHex} roughness={0.55} />
      </mesh>
    </group>
  );
}

/**
 * ۶. رندر سه‌بعدی کمد دیواری درب ریلی (SlidingWardrobe3D)
 * شامل ریل آلومینیومی بالا و پایین، درب‌های هم‌پوشان متحرک، رگال و برج ۴ کشو
 */
export function SlidingWardrobe3D({ unit, openAngle = 0 }) {
  const W = (unit.width || 2000) * S;
  const H = (unit.height || 2400) * S;
  const D = (unit.depth || 640) * S;
  const T = 0.018;
  const doorCount = typeof unit.visualTraits?.slidingDoors === 'number' ? unit.visualTraits.slidingDoors : W >= 2.1 ? 3 : 2;
  const doorHex = unit.doorColorHex || resolveHex(unit.doorMaterialId, '#c88d55');
  const carcassHex = unit.carcassColorHex || resolveHex(unit.carcassMaterialId, '#f1f5f9');
  const accentHex = unit.accentColorHex || doorHex;
  const hasMirrorDoor = Boolean(unit.visualTraits?.hasMirrorDoor);
  const mirrorIdx = doorCount === 3 ? 1 : doorCount - 1;
  const doorW = (W - 2 * T + (doorCount - 1) * 0.026) / doorCount;
  const slideShift = (openAngle / 110) * (doorW * 0.72);

  return (
    <group>
      {/* بدنه اصلی کمد */}
      <mesh position={[-W / 2 + T / 2, H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, H, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.58} />
      </mesh>
      <mesh position={[W / 2 - T / 2, H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, H, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.58} />
      </mesh>
      <mesh position={[0, H - T / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W - 2 * T, T, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.58} />
      </mesh>
      <mesh position={[0, T / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W - 2 * T, T, D]} />
        <meshStandardMaterial color={carcassHex} roughness={0.58} />
      </mesh>
      {/* فیبر پشت */}
      <mesh position={[0, H / 2, -D / 2 + 0.008]} receiveShadow>
        <boxGeometry args={[W - 2 * T, H - 2 * T, 0.005]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.8} />
      </mesh>
      {/* تقسیم‌بندی داخلی: طبقه چمدان، جداکننده، رگال و برج کشو */}
      <mesh position={[0, H - 0.44, -0.04]} receiveShadow>
        <boxGeometry args={[W - 2 * T, T, D - 0.09]} />
        <meshStandardMaterial color={carcassHex} roughness={0.6} />
      </mesh>
      <mesh position={[0, (H - 0.44) / 2, -0.04]} receiveShadow>
        <boxGeometry args={[T, H - 0.46, D - 0.09]} />
        <meshStandardMaterial color={carcassHex} roughness={0.6} />
      </mesh>
      {/* لوله رگال آلومینیومی */}
      <mesh position={[-W / 4, H - 0.56, -0.04]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.013, 0.013, W / 2 - 0.06, 12]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.18} />
      </mesh>
      {/* برج ۴ کشو داخلی سمت راست */}
      <mesh position={[W / 4, 0.38, -0.05]} castShadow>
        <boxGeometry args={[W / 2 - 0.05, 0.72, D - 0.14]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
      </mesh>

      {/* ریل‌های آلومینیومی بالا و پایین */}
      <mesh position={[0, H - 0.028, D / 2 - 0.032]}>
        <boxGeometry args={[W - 2 * T, 0.028, 0.064]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} />
      </mesh>
      <mesh position={[0, 0.022, D / 2 - 0.032]}>
        <boxGeometry args={[W - 2 * T, 0.016, 0.064]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} />
      </mesh>

      {/* درب‌های ریلی هم‌پوشان (با جابه‌جایی افقی هنگام باز شدن) */}
      {Array.from({ length: doorCount }).map((_, idx) => {
        const baseX = -W / 2 + T + doorW / 2 + idx * (doorW - 0.026);
        const zTrack = idx % 2 === 0 ? D / 2 - 0.018 : D / 2 - 0.046;
        const offsetX = idx === 0 ? slideShift : 0;
        const isMirrorLeaf = hasMirrorDoor && idx === mirrorIdx;
        const leafHex = unit.visualTraits?.isTwoTone && idx % 2 === 1 ? accentHex : doorHex;
        return (
          <group key={idx} position={[baseX + offsetX, H / 2, zTrack]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[doorW, H - 0.055, T]} />
              {isMirrorLeaf ? (
                <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.08} />
              ) : (
                <meshStandardMaterial color={leafHex} roughness={0.44} />
              )}
            </mesh>
            {/* فریم آلومینیومی دستگیره قدی لبه درب ریلی */}
            <mesh position={[-doorW / 2 + 0.008, 0, T / 2 + 0.003]}>
              <boxGeometry args={[0.016, H - 0.06, 0.008]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/**
 * ۷. رندر سه‌بعدی جزیره آشپزخانه ال-شکل (LIslandUnit3D)
 */
export function LIslandUnit3D({ unit, openAngle = 0 }) {
  const W = (unit.width || 2400) * S;
  const H = (unit.height || 900) * S;
  const D = (unit.depth || 1350) * S;
  const topT = 0.036;
  const mainD = 0.6;
  const overhang = (unit.overhangDepth ?? 300) * S;
  const returnLen = Math.max(0.45, D - mainD);
  const doorHex = unit.doorColorHex || resolveHex(unit.doorMaterialId, '#5a3822');
  const accentHex = unit.accentColorHex || doorHex;
  const topHex = unit.countertopColorHex || resolveHex(unit.countertopMaterialId, '#1f2937');
  const slideZ = (openAngle / 110) * 0.2;

  return (
    <group>
      {/* بدنه بال اصلی جزیره */}
      <mesh position={[0, (H - topT) / 2, -returnLen / 2]} castShadow receiveShadow>
        <boxGeometry args={[W, H - topT, mainD]} />
        <meshStandardMaterial color={doorHex} roughness={0.48} />
      </mesh>
      {/* کشوهای جلویی */}
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[-W / 4, 0.2 + i * 0.24, -returnLen / 2 + mainD / 2 + 0.01 + slideZ * (1 - i * 0.15)]} castShadow>
          <boxGeometry args={[W * 0.46, 0.21, 0.02]} />
          <meshStandardMaterial color={unit.visualTraits?.isTwoTone && i === 2 ? accentHex : doorHex} roughness={0.44} />
        </mesh>
      ))}
      {/* صفحه رویه بال اصلی با اوورهنگ صندلی */}
      <mesh position={[0, H - topT / 2, -returnLen / 2 - overhang / 2]} castShadow receiveShadow>
        <boxGeometry args={[W + 0.02, topT, mainD + overhang]} />
        <meshStandardMaterial color={topHex} roughness={0.28} />
      </mesh>
      {/* بال عمود صندلی‌خور */}
      <group position={[W / 2 - 0.375, 0, mainD / 2]}>
        <mesh position={[0, H - topT / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.75, topT, returnLen]} />
          <meshStandardMaterial color={topHex} roughness={0.28} />
        </mesh>
        {/* پنل آبشاری ۴۵° انتهای بال */}
        <mesh position={[0, (H - topT) / 2, returnLen / 2 - topT / 2]} castShadow receiveShadow>
          <boxGeometry args={[0.75, H - topT, topT]} />
          <meshStandardMaterial color={topHex} roughness={0.28} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * ۸. رندر سه‌بعدی اختصاصی کافی‌بار آرک‌دار شیشه‌خور مشکی و بلوط (ArchedCoffeeBar3D)
 * شامل طاق قوسی CNC مشکی مات، بک‌گراند بلوط V-Groove، لاینر LED گرم زیر ۲ طبقه و آرک،
 * صفحه ۳۶ میل بلوط، ۲ کشوی شیکر توکار با دستگیره چوبی، ریل آویز گیلاس، درب شیشه‌خور ۴ و ۶ خانه توکار و پاخور قوس‌دار
 */
export function ArchedCoffeeBar3D({ unit, openAngle = 0 }) {
  const W = (unit.width || 1200) * S;
  const H = (unit.height || 2150) * S;
  const D = (unit.depth || 500) * S;
  const T = (unit.thickness || 18) * S;
  const lowerH = (unit.lowerHeight ?? 900) * S;
  const upperD = Math.min(D, (unit.upperDepth ?? 320) * S);
  const plinthH = (unit.plinthHeight ?? 100) * S;
  const topT = 0.036;
  const upperH = Math.max(0.75, H - lowerH);
  const lowerCarcassH = Math.max(0.5, lowerH - plinthH - topT);
  const innerW = Math.max(0.4, W - 2 * T);
  const drawerBandH = 0.165;
  const doorZoneH = Math.max(0.32, lowerCarcassH - drawerBandH - 0.014);

  const blackHex = unit.doorColorHex || (unit.doorMaterialId && unit.doorMaterialId !== 'raw_18' ? resolveHex(unit.doorMaterialId, '#1b1d22') : '#1b1d22');
  const oakHex = unit.accentColorHex || unit.countertopColorHex || '#c88d55';
  const oakGrooveHex = unit.accentColorHex ? '#3b2b1e' : '#8c5a2b';
  const rad = (openAngle * Math.PI) / 180;
  const slideZ = (openAngle / 110) * 0.2;

  const upperZ = -D / 2 + upperD / 2;
  const archSpanH = Math.min(0.26, upperH * 0.22);

  // هندسه قوس CNC بالای طاقچه
  const archGeo = useMemo(() => {
    const shape = new THREE.Shape();
    const hw = innerW / 2;
    const h = archSpanH;
    const openingRx = Math.max(0.15, hw - 0.055);
    const openingRy = Math.max(0.08, h - 0.05);
    shape.moveTo(-hw, 0);
    shape.lineTo(-hw, h);
    shape.lineTo(hw, h);
    shape.lineTo(hw, 0);
    shape.lineTo(openingRx, 0);
    const segs = 24;
    for (let i = 0; i <= segs; i++) {
      const theta = (i / segs) * Math.PI;
      const px = Math.cos(theta) * openingRx;
      const py = Math.sin(theta) * openingRy;
      shape.lineTo(px, py);
    }
    shape.lineTo(-hw, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false });
    geo.translate(0, 0, -T / 2);
    return geo;
  }, [innerW, archSpanH, T]);

  // هندسه پاخور قوس‌دار اسکلپ CNC پایین
  const plinthGeo = useMemo(() => {
    const shape = new THREE.Shape();
    const hw = W / 2;
    const h = plinthH;
    const footW = Math.min(0.085, W * 0.09);
    const liftH = h * 0.44;
    shape.moveTo(-hw, 0);
    shape.lineTo(-hw, h);
    shape.lineTo(hw, h);
    shape.lineTo(hw, 0);
    shape.lineTo(hw - footW, 0);
    shape.quadraticCurveTo(hw - footW - 0.04, liftH, hw - footW - 0.11, liftH);
    shape.lineTo(-(hw - footW - 0.11), liftH);
    shape.quadraticCurveTo(-(hw - footW - 0.04), liftH, -(hw - footW), 0);
    shape.lineTo(-hw, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false });
    geo.translate(0, 0, -T / 2);
    return geo;
  }, [W, plinthH, T]);

  const leftBayW = innerW * 0.41;
  const rightBayW = innerW - leftBayW - T;
  const leftDoorCenterX = -innerW / 2 + leftBayW / 2;
  const rightDoorCenterX = -innerW / 2 + leftBayW + T + rightBayW / 2;
  const doorCenterY = plinthH + T + doorZoneH / 2;
  const drawerCenterY = lowerH - topT - drawerBandH / 2 - 0.004;
  const shelf1Y = lowerH + upperH * 0.36;
  const shelf2Y = lowerH + upperH * 0.65;
  const slatCount = Math.max(8, Math.floor(innerW / 0.085));

  const renderMullionDoor = (doorW, doorH, cols, rows, hingeSide) => {
    const frameW = 0.042;
    const glassW = Math.max(0.06, doorW - 2 * frameW);
    const glassH = Math.max(0.08, doorH - 2 * frameW);
    const dir = hingeSide === 'left' ? 1 : -1;
    return (
      <group position={[dir * (doorW / 2), 0, 0]}>
        {/* کادر ۴ طرف درب */}
        <mesh position={[0, doorH / 2 - frameW / 2, 0]} castShadow>
          <boxGeometry args={[doorW, frameW, T]} />
          <meshStandardMaterial color={blackHex} roughness={0.58} />
        </mesh>
        <mesh position={[0, -doorH / 2 + frameW / 2, 0]} castShadow>
          <boxGeometry args={[doorW, frameW, T]} />
          <meshStandardMaterial color={blackHex} roughness={0.58} />
        </mesh>
        <mesh position={[-doorW / 2 + frameW / 2, 0, 0]} castShadow>
          <boxGeometry args={[frameW, doorH - 2 * frameW, T]} />
          <meshStandardMaterial color={blackHex} roughness={0.58} />
        </mesh>
        <mesh position={[doorW / 2 - frameW / 2, 0, 0]} castShadow>
          <boxGeometry args={[frameW, doorH - 2 * frameW, T]} />
          <meshStandardMaterial color={blackHex} roughness={0.58} />
        </mesh>
        {/* شیشه شفاف سکوریت داخل فاق */}
        <mesh position={[0, 0, -0.002]}>
          <boxGeometry args={[glassW, glassH, 0.005]} />
          <meshStandardMaterial color="#cbd5e1" transparent opacity={0.34} roughness={0.08} metalness={0.2} />
        </mesh>
        {/* شبکه مولیون عمودی و افقی */}
        {Array.from({ length: cols - 1 }).map((_, ci) => {
          const mx = -glassW / 2 + ((ci + 1) / cols) * glassW;
          return (
            <mesh key={`vc_${ci}`} position={[mx, 0, 0.001]}>
              <boxGeometry args={[0.014, glassH, T * 0.85]} />
              <meshStandardMaterial color={blackHex} roughness={0.58} />
            </mesh>
          );
        })}
        {Array.from({ length: rows - 1 }).map((_, ri) => {
          const my = -glassH / 2 + ((ri + 1) / rows) * glassH;
          return (
            <mesh key={`hr_${ri}`} position={[0, my, 0.001]}>
              <boxGeometry args={[glassW, 0.014, T * 0.85]} />
              <meshStandardMaterial color={blackHex} roughness={0.58} />
            </mesh>
          );
        })}
        {/* دستگیره دکمه‌ای چوب بلوط */}
        <mesh position={[dir * (doorW / 2 - 0.028), doorH * 0.25, T / 2 + 0.011]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.013, 0.01, 0.022, 16]} />
          <meshStandardMaterial color={oakHex} roughness={0.45} />
        </mesh>
      </group>
    );
  };

  return (
    <group>
      {/* ۱. پاخور قوس‌دار اسکلپ CNC پایین */}
      <mesh geometry={plinthGeo} position={[0, 0, D / 2 - 0.018]} castShadow receiveShadow>
        <meshStandardMaterial color={blackHex} roughness={0.62} />
      </mesh>
      <mesh position={[-W / 2 + T / 2, plinthH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, plinthH, D - 0.03]} />
        <meshStandardMaterial color={blackHex} roughness={0.62} />
      </mesh>
      <mesh position={[W / 2 - T / 2, plinthH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, plinthH, D - 0.03]} />
        <meshStandardMaterial color={blackHex} roughness={0.62} />
      </mesh>

      {/* ۲. بدنه پایین مشکی مات (دیواره‌ها، کف، جداکننده و فیبر پشت) */}
      <mesh position={[-W / 2 + T / 2, plinthH + lowerCarcassH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, lowerCarcassH, D]} />
        <meshStandardMaterial color={blackHex} roughness={0.6} />
      </mesh>
      <mesh position={[W / 2 - T / 2, plinthH + lowerCarcassH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[T, lowerCarcassH, D]} />
        <meshStandardMaterial color={blackHex} roughness={0.6} />
      </mesh>
      <mesh position={[0, plinthH + T / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[innerW, T, D]} />
        <meshStandardMaterial color={blackHex} roughness={0.62} />
      </mesh>
      {/* جداکننده داخلی بین بخش ۴خانه چپ و ۶خانه راست + قید زیر کشوها */}
      <mesh position={[-innerW / 2 + leftBayW + T / 2, plinthH + T + doorZoneH / 2, -0.01]} castShadow receiveShadow>
        <boxGeometry args={[T, doorZoneH, D - 0.04]} />
        <meshStandardMaterial color={blackHex} roughness={0.62} />
      </mesh>
      <mesh position={[0, plinthH + T + doorZoneH + T / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[innerW, T, D - 0.02]} />
        <meshStandardMaterial color={blackHex} roughness={0.62} />
      </mesh>
      {/* طبقه داخلی پایین دیده شده از پشت شیشه */}
      <mesh position={[0, plinthH + T + doorZoneH * 0.5, -0.02]} receiveShadow>
        <boxGeometry args={[innerW - 0.01, T, D - 0.08]} />
        <meshStandardMaterial color={oakHex} roughness={0.5} />
      </mesh>
      {/* فیبر ۳ میل پشت بخش پایین */}
      <mesh position={[0, plinthH + lowerCarcassH / 2, -D / 2 + 0.008]} receiveShadow>
        <boxGeometry args={[innerW + 0.01, lowerCarcassH - 0.01, 0.005]} />
        <meshStandardMaterial color="#111318" roughness={0.85} />
      </mesh>

      {/* ۳. دو کشوی شیکر توکار (Inset) با دستگیره دکمه‌ای بلوط */}
      {[0, 1].map((idx) => {
        const dw = (innerW - 0.01) / 2;
        const dx = idx === 0 ? -innerW / 4 - 0.001 : innerW / 4 + 0.001;
        return (
          <group key={`drw_${idx}`} position={[dx, drawerCenterY, D / 2 - T / 2 - 0.002 + slideZ]}>
            <mesh castShadow>
              <boxGeometry args={[dw - 0.004, drawerBandH - 0.006, T]} />
              <meshStandardMaterial color={blackHex} roughness={0.58} />
            </mesh>
            {/* فرورفتگی قاب شیکر */}
            <mesh position={[0, 0, T / 2 + 0.001]}>
              <boxGeometry args={[dw - 0.075, drawerBandH - 0.06, 0.003]} />
              <meshStandardMaterial color="#13151a" roughness={0.68} />
            </mesh>
            {/* دستگیره دکمه‌ای چوب بلوط */}
            <mesh position={[0, 0, T / 2 + 0.011]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.014, 0.011, 0.022, 16]} />
              <meshStandardMaterial color={oakHex} roughness={0.44} />
            </mesh>
          </group>
        );
      })}

      {/* ۴. درب شیشه‌خور ۴خانه چپ (توکار) و ۶خانه راست (توکار) */}
      <group
        position={[leftDoorCenterX - leftBayW / 2 + 0.002, doorCenterY, D / 2 - T / 2 - 0.002]}
        rotation={[0, -rad, 0]}
      >
        {renderMullionDoor(leftBayW - 0.006, doorZoneH - 0.006, 2, 2, 'left')}
      </group>
      <group
        position={[rightDoorCenterX + rightBayW / 2 - 0.002, doorCenterY, D / 2 - T / 2 - 0.002]}
        rotation={[0, rad, 0]}
      >
        {renderMullionDoor(rightBayW - 0.006, doorZoneH - 0.006, 2, 3, 'right')}
      </group>

      {/* ۵. صفحه رویه بلوط طبیعی ۳۶ میل دوبل */}
      <mesh position={[0, lowerH - topT / 2, 0.012]} castShadow receiveShadow>
        <boxGeometry args={[W + 0.028, topT, D + 0.026]} />
        <meshStandardMaterial color={oakHex} roughness={0.38} />
      </mesh>

      {/* ۶. طاقچه قوس‌دار بالای کافی‌بار (مشکی مات + بک‌گراند بلوط V-Groove + تاج بالا) */}
      <mesh position={[-W / 2 + T / 2, lowerH + upperH / 2, upperZ]} castShadow receiveShadow>
        <boxGeometry args={[T, upperH, upperD]} />
        <meshStandardMaterial color={blackHex} roughness={0.6} />
      </mesh>
      <mesh position={[W / 2 - T / 2, lowerH + upperH / 2, upperZ]} castShadow receiveShadow>
        <boxGeometry args={[T, upperH, upperD]} />
        <meshStandardMaterial color={blackHex} roughness={0.6} />
      </mesh>
      <mesh position={[0, H - T / 2, upperZ]} castShadow receiveShadow>
        <boxGeometry args={[W, T, upperD]} />
        <meshStandardMaterial color={blackHex} roughness={0.6} />
      </mesh>
      {/* تاج ظریف بالای طاقچه */}
      <mesh position={[0, H + 0.018, upperZ + 0.01]} castShadow>
        <boxGeometry args={[W + 0.036, 0.036, upperD + 0.026]} />
        <meshStandardMaterial color={blackHex} roughness={0.56} />
      </mesh>
      {/* قاب آرک قوسی CNC بالای طاقچه */}
      <mesh geometry={archGeo} position={[0, H - T - archSpanH, upperZ + upperD / 2 - T / 2]} castShadow>
        <meshStandardMaterial color={blackHex} roughness={0.58} />
      </mesh>
      {/* نور LED گرم زیر آرک بالا */}
      <mesh position={[0, H - T - 0.035, upperZ + upperD / 2 - 0.035]}>
        <boxGeometry args={[innerW * 0.72, 0.009, 0.012]} />
        <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.85} />
      </mesh>

      {/* پنل پشتی بلوط طبیعی با شیارعمودی V-Groove */}
      <mesh position={[0, lowerH + upperH / 2, -D / 2 + 0.012]} receiveShadow>
        <boxGeometry args={[innerW, upperH - T, T]} />
        <meshStandardMaterial color={oakHex} roughness={0.48} />
      </mesh>
      {Array.from({ length: slatCount }).map((_, si) => {
        const sx = -innerW / 2 + ((si + 1) / (slatCount + 1)) * innerW;
        return (
          <mesh key={`vg_${si}`} position={[sx, lowerH + upperH / 2, -D / 2 + 0.022]}>
            <boxGeometry args={[0.004, upperH - T - 0.01, 0.003]} />
            <meshStandardMaterial color={oakGrooveHex} roughness={0.75} />
          </mesh>
        );
      })}

      {/* دو طبقه نوری بلوط طبیعی + لاینر LED گرم 3000K */}
      {[shelf1Y, shelf2Y].map((sy, idx) => (
        <group key={`sh_${idx}`} position={[0, sy, upperZ - 0.006]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[innerW - 0.004, T * 1.15, upperD - 0.025]} />
            <meshStandardMaterial color={oakHex} roughness={0.42} />
          </mesh>
          <mesh position={[0, -T * 0.62, upperD / 2 - 0.055]}>
            <boxGeometry args={[innerW - 0.06, 0.008, 0.012]} />
            <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.8} />
          </mesh>
        </group>
      ))}

      {/* ۷. ریل آویز گیلاس (Stemware Rack) سمت چپ زیر طبقه اول با گیلاس‌های آویزان */}
      <group position={[-innerW * 0.26, shelf1Y - 0.024, upperZ]}>
        <mesh castShadow>
          <boxGeometry args={[innerW * 0.42, 0.016, upperD - 0.055]} />
          <meshStandardMaterial color={blackHex} roughness={0.58} />
        </mesh>
        {[-0.12, 0, 0.12].map((gx, gi) => (
          <group key={`gl_${gi}`} position={[gx, -0.075, 0.01]}>
            {/* پایه گیلاس داخل شیار */}
            <mesh position={[0, 0.064, 0]}>
              <cylinderGeometry args={[0.024, 0.024, 0.004, 14]} />
              <meshStandardMaterial color="#e2e8f0" transparent opacity={0.55} roughness={0.08} />
            </mesh>
            {/* ساقه گیلاس */}
            <mesh position={[0, 0.032, 0]}>
              <cylinderGeometry args={[0.0035, 0.0035, 0.062, 10]} />
              <meshStandardMaterial color="#e2e8f0" transparent opacity={0.55} roughness={0.08} />
            </mesh>
            {/* کاسه گیلاس */}
            <mesh position={[0, -0.015, 0]}>
              <cylinderGeometry args={[0.018, 0.03, 0.058, 16]} />
              <meshStandardMaterial color="#f8fafc" transparent opacity={0.42} roughness={0.06} metalness={0.1} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

/**
 * توزیع‌کننده یکپارچه سه‌بعدی برای تمام ۱۶ یونیت مبلمان، کافی‌بار آرک‌دار، میز، کنسول، روشویی، کانتر، کمد ریلی و جزیره L
 */
export function FurnitureUnitDispatcher3D({ unit, openAngle = 0 }) {
  const uType = unit?.unitType;
  if (uType === 'coffee_bar_arched' || unit?.templateId === 'ut_coffee_bar_arched') {
    return <ArchedCoffeeBar3D unit={unit} openAngle={openAngle} />;
  }
  if (DESK_TYPES.has(uType)) return <DeskUnit3D unit={unit} openAngle={openAngle} />;
  if (TABLE_TYPES.has(uType)) return <TableUnit3D unit={unit} openAngle={openAngle} />;
  if (TV_TYPES.has(uType)) return <TvUnit3D unit={unit} openAngle={openAngle} />;
  if (VANITY_SHOE_TYPES.has(uType)) return <VanityShoeUnit3D unit={unit} openAngle={openAngle} />;
  if (uType === 'reception_counter') return <ReceptionCounter3D unit={unit} openAngle={openAngle} />;
  if (uType === 'wardrobe_sliding') return <SlidingWardrobe3D unit={unit} openAngle={openAngle} />;
  if (uType === 'island_l_shape') return <LIslandUnit3D unit={unit} openAngle={openAngle} />;
  return null;
}

export default FurnitureUnitDispatcher3D;
