import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useShallow } from 'zustand/react/shallow';
import { useDoorStore } from '../store/useDoorStore';
import { Door3D } from './Door3D';
import { Cabinet3D } from './Cabinet3D';
import { FurnitureUnitDispatcher3D } from './FurnitureUnits3D';
import { isFurnitureUnitType } from '../utils/unitPresets';
import { Camera, RotateCcw, Eye, Layers, Maximize2, Minimize2 } from 'lucide-react';
import { resolveThemeHex } from '../utils/themeColors';
import { createStudioGlFactory } from '../utils/renderer3dFactory';

function ViewportDemandInvalidator() {
  const { invalidate } = useThree();
  const visualSlice = useDoorStore(
    useShallow((s) => ({
      mode: s.mode,
      width: s.width,
      height: s.height,
      thickness: s.thickness,
      style: s.style,
      patternParams: s.patternParams,
      frameWidth: s.frameWidth,
      innerFrameWidth: s.innerFrameWidth,
      bevelSize: s.bevelSize,
      mullions: s.mullions,
      fluteSpacing: s.fluteSpacing,
      materialType: s.materialType,
      grainDirection: s.grainDirection,
      color: s.color,
      finish: s.finish,
      handleType: s.handleType,
      handlePos: s.handlePos,
      hingeSide: s.hingeSide,
      showBack: s.showBack,
      cabType: s.cabType,
      plinthHeight: s.plinthHeight,
      cabWidth: s.cabWidth,
      cabHeight: s.cabHeight,
      cabDepth: s.cabDepth,
      cabThickness: s.cabThickness,
      cabBackThickness: s.cabBackThickness,
      cabDoorType: s.cabDoorType,
      cabDoorGap: s.cabDoorGap,
      cabOpenAngle: s.cabOpenAngle,
      cabColor: s.cabColor,
      carcassMaterial: s.carcassMaterial,
      frontType: s.frontType,
      drawerCount: s.drawerCount,
      shelvesCount: s.shelvesCount,
      hasPartition: s.hasPartition,
      topConstruction: s.topConstruction,
      explodedView: s.explodedView,
      show3DDimensions: s.show3DDimensions,
      theme: s.theme,
    })),
  );
  useEffect(() => {
    invalidate();
  }, [visualSlice, invalidate]);
  return null;
}

export function Viewport3D({ previewUnit = null }) {
  const { mode, width, height, thickness, cabWidth, cabHeight, cabDepth, cabOpenAngle, showBack, setParam } = useDoorStore(
    useShallow((s) => ({
      mode: s.mode,
      width: s.width,
      height: s.height,
      thickness: s.thickness,
      cabWidth: s.cabWidth,
      cabHeight: s.cabHeight,
      cabDepth: s.cabDepth,
      cabOpenAngle: s.cabOpenAngle,
      showBack: s.showBack,
      theme: s.theme,
      setParam: s.setParam,
    })),
  );
  const containerRef = useRef(null);
  const controlsRef = useRef();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [renderBackend, setRenderBackend] = useState(null);
  const glFactory = useMemo(
    () =>
      createStudioGlFactory({
        preserveDrawingBuffer: true,
        onBackendSelected: setRenderBackend,
      }),
    [],
  );
  const gridSectionHex = resolveThemeHex('--t-border-strong', '#334155');
  const gridCellHex = resolveThemeHex('--t-border', '#1e293b');

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el || typeof document === 'undefined') return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen?.();
      } else {
        await el.requestFullscreen?.();
      }
    } catch {
      // ignore fullscreen errors in restricted iframes
    }
  };

  const handleResetCamera = () => {
    if (controlsRef.current) {
      if (mode === 'door') {
        controlsRef.current.reset();
        controlsRef.current.target.set(0, 0, 0);
      } else {
        controlsRef.current.reset();
        controlsRef.current.target.set(0, (cabHeight * 0.001) / 2, 0);
      }
    }
  };

  const handleTakeSnapshot = () => {
    const canvas = containerRef.current?.querySelector('canvas') || document.querySelector('canvas');
    if (!canvas) return;
    const image = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `3D_${mode === 'door' ? 'Door' : 'Cabinet'}_${Date.now()}.png`;
    link.href = image;
    link.click();
  };

  const currentW = mode === 'door' ? width : cabWidth;
  const currentH = mode === 'door' ? height : cabHeight;
  const currentD = mode === 'door' ? thickness : cabDepth;

  return (
    <div
      ref={containerRef}
      style={{ position: 'relative', width: '100%', height: '100%', background: 'var(--t-bg-row)', overflow: 'hidden' }}
    >
      {/* نوار ابزار شناور روی ویوپورت */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          left: 16,
          zIndex: 10,
          display: 'flex',
          gap: 8,
          background: 'rgba(15, 23, 42, 0.92)',
          padding: '6px 10px',
          borderRadius: 10,
          border: '1px solid rgba(255, 255, 255, 0.12)',
        }}
      >
        <button
          onClick={handleTakeSnapshot}
          title="عکس‌برداری سه بعدی (PNG)"
          style={toolBtnStyle}
        >
          <Camera size={16} />
          <span>اسکرین‌شات 3D</span>
        </button>

        <button
          onClick={handleResetCamera}
          title="تنظیم مجدد زاویه دوربین"
          style={toolBtnStyle}
        >
          <RotateCcw size={16} />
          <span>دید پیش‌فرض</span>
        </button>

        <button
          onClick={handleToggleFullscreen}
          title={isFullscreen ? 'خروج از حالت تمام صفحه' : 'نمایش تمام صفحه ویوپورت سه‌بعدی'}
          style={{
            ...toolBtnStyle,
            background: isFullscreen ? '#3b82f6' : 'rgba(255, 255, 255, 0.1)',
          }}
        >
          {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          <span>{isFullscreen ? 'خروج تمام صفحه' : 'تمام صفحه'}</span>
        </button>

        {mode === 'door' && (
          <button
            onClick={() => setParam('showBack', !showBack)}
            title="چرخش برای دیدن سوراخ‌های گازور ۳۵mm"
            style={{
              ...toolBtnStyle,
              background: showBack ? '#3b82f6' : 'rgba(255, 255, 255, 0.06)',
              color: '#fff',
            }}
          >
            <Eye size={16} />
            <span>{showBack ? 'نمای جلو' : 'پشت درب (سوراخ گازور)'}</span>
          </button>
        )}
      </div>

      {/* بج نمایش ابعاد جاری در گوشه پایین چپ */}
      <div
        style={{
          position: 'absolute',
          bottom: 16,
          left: 16,
          zIndex: 10,
          background: 'rgba(15, 23, 42, 0.92)',
          padding: '8px 14px',
          borderRadius: 8,
          border: '1px solid rgba(255, 255, 255, 0.12)',
          fontSize: 12,
          color: '#e2e8f0',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          direction: 'ltr',
          fontFamily: 'monospace',
        }}
      >
        <Layers size={14} color="var(--t-accent-light)" />
        <span>
          W: <strong style={{ color: '#fff' }}>{currentW}</strong>mm × H:{' '}
          <strong style={{ color: '#fff' }}>{currentH}</strong>mm × D:{' '}
          <strong style={{ color: '#fff' }}>{currentD}</strong>mm
        </span>
        {renderBackend && (
          <span
            data-render-backend={renderBackend}
            style={{
              padding: '2px 6px',
              borderRadius: 4,
              fontSize: 10,
              fontWeight: 700,
              background: renderBackend === 'webgpu' ? 'rgba(16, 185, 129, 0.22)' : 'rgba(56, 189, 248, 0.18)',
              color: renderBackend === 'webgpu' ? '#6ee7b7' : '#7dd3fc',
              border: '1px solid rgba(255, 255, 255, 0.14)',
            }}
          >
            {renderBackend === 'webgpu' ? 'WebGPU' : 'WebGL2'}
          </span>
        )}
      </div>

      {/* موتور سه بعدی Three.js (WebGPU با بازگشت خودکار به WebGL2) */}
      <Canvas
        frameloop="demand"
        dpr={[1, 1.25]}
        shadows={false}
        gl={glFactory}
        camera={{
          position: mode === 'door' ? [0, 0, 1.3] : [1.3, 1.1, 1.4],
          fov: 42,
        }}
      >
        <ViewportDemandInvalidator />
        {/* نورپردازی معماری سه‌نقطه‌ای سبک و شفاف (بدون Shadow Map) */}
        <ambientLight intensity={0.75} />
        <hemisphereLight intensity={0.7} color="#ffffff" groundColor="#475569" />
        <directionalLight position={[4, 5, 5]} intensity={1.25} />
        <directionalLight position={[-4, 3, -3]} intensity={0.55} />
        <directionalLight position={[0, -3, 2]} intensity={0.28} />

        {/* مدل سه‌بعدی */}
        {previewUnit && (isFurnitureUnitType(previewUnit.unitType) || previewUnit.templateId === 'ut_coffee_bar_arched')
          ? <FurnitureUnitDispatcher3D unit={previewUnit} openAngle={cabOpenAngle || 0} />
          : mode === 'door'
            ? <Door3D />
            : <Cabinet3D />}

        {/* شبکه شطرنجی کف (سازگار با WebGPU و WebGL2) */}
        <gridHelper
          position={[0, mode === 'door' ? -0.45 : 0, 0]}
          args={[6, 60, gridSectionHex, gridCellHex]}
        />

        <OrbitControls
          ref={controlsRef}
          makeDefault
          enableDamping
          dampingFactor={0.06}
          minDistance={0.4}
          maxDistance={4.5}
          target={mode === 'door' ? [0, 0, 0] : [0, (cabHeight * 0.001) / 2, 0]}
        />
      </Canvas>
    </div>
  );
}

const toolBtnStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  background: 'rgba(255, 255, 255, 0.1)',
  color: '#f8fafc',
  border: '1px solid rgba(255, 255, 255, 0.18)',
  padding: '6px 12px',
  borderRadius: 6,
  cursor: 'pointer',
  fontSize: 12,
  transition: 'all 0.15s ease',
};
