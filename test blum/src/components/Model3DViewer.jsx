import React, { useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid, Edges } from '@react-three/drei';
import { RotateCcw, Layers, Box, Eye } from 'lucide-react';
import { PART_ROLE_META_MAP, UNIT_TYPE_META_MAP } from '../utils/importClassifier';
import { generateProductionRoute } from '../utils/workflowGenerator';

/**
 * نمایشگر تعاملی مدل سه‌بعدی واردشده از 3ds Max (OBJ / FBX / 3DS)
 * قابلیت چرخش آزاد، زوم، رنگ‌بندی بر اساس نقش قطعه یا یونیت مادر، حالت X-Ray و انتخاب کلیک دوطرفه
 */
export function Model3DViewer({
  parts = [],
  boxes3d = [],
  selectedPartId = null,
  onSelectPart,
  height = 380,
}) {
  const controlsRef = useRef(null);
  const [colorMode, setColorMode] = useState('role'); // 'role' | 'unit'
  const [xray, setXray] = useState(false);

  // همگام‌سازی نقش و یونیت به‌روزشده کاربر از لیست parts روی باکس‌های ۳D
  const syncedBoxes = useMemo(() => {
    const partMap = new Map(parts.map((p) => [p.id, p]));
    const source = boxes3d?.length
      ? boxes3d
      : parts.filter((p) => p.box3d).map((p) => ({
          partId: p.id,
          center: p.box3d.center,
          size: p.box3d.size,
          role: p.role,
          parentUnitType: p.parentUnitType,
          name: p.name,
        }));

    if (!source.length) return { items: [], spanM: 3 };

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    source.forEach((b) => {
      minX = Math.min(minX, b.center.x - b.size.x / 2);
      maxX = Math.max(maxX, b.center.x + b.size.x / 2);
      minY = Math.min(minY, b.center.y - b.size.y / 2);
      maxY = Math.max(maxY, b.center.y + b.size.y / 2);
      minZ = Math.min(minZ, b.center.z - b.size.z / 2);
      maxZ = Math.max(maxZ, b.center.z + b.size.z / 2);
    });

    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const floorY = minY;
    const spanM = Math.max(1.2, Math.max(maxX - minX, maxY - minY, maxZ - minZ) / 1000);

    const items = source.map((b) => {
      const livePart = partMap.get(b.partId);
      const role = livePart?.role || b.role || 'carcass';
      const unitType = livePart?.parentUnitType || b.parentUnitType || 'misc';
      return {
        partId: b.partId,
        name: livePart?.name || b.name,
        role,
        unitType,
        part: livePart,
        pos: [
          (b.center.x - cx) / 1000,
          (b.center.y - floorY) / 1000,
          (b.center.z - cz) / 1000,
        ],
        args: [
          Math.max(0.004, b.size.x / 1000),
          Math.max(0.004, b.size.y / 1000),
          Math.max(0.004, b.size.z / 1000),
        ],
      };
    });

    return { items, spanM, heightM: Math.max(0.8, (maxY - minY) / 1000) };
  }, [parts, boxes3d]);

  const selectedPart = useMemo(
    () => parts.find((p) => p.id === selectedPartId) || null,
    [parts, selectedPartId],
  );

  const selectedRoute = useMemo(
    () => (selectedPart ? generateProductionRoute(selectedPart) : []),
    [selectedPart],
  );

  if (!syncedBoxes.items.length) {
    return (
      <div
        style={{
          height,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--t-bg-deep)',
          borderRadius: 10,
          border: '1px solid var(--t-border)',
          color: 'var(--t-text-faint)',
          fontSize: 12,
        }}
      >
        مدل سه‌بعدی برای نمایش وجود ندارد.
      </div>
    );
  }

  const camDist = syncedBoxes.spanM * 1.45;

  return (
    <div
      style={{
        position: 'relative',
        height,
        borderRadius: 10,
        overflow: 'hidden',
        border: '1px solid var(--t-border-strong)',
        background: '#090f1d',
      }}
    >
      {/* نوار کنترل بالای ویوئر ۳D */}
      <div
        style={{
          position: 'absolute',
          top: 8,
          right: 8,
          left: 8,
          zIndex: 10,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 6,
          pointerEvents: 'none',
        }}
      >
        <div style={{ display: 'flex', gap: 5, pointerEvents: 'auto' }}>
          <button
            type="button"
            onClick={() => setColorMode('role')}
            style={{
              ...chipBtn,
              background: colorMode === 'role' ? '#7c3aed' : 'rgba(15,23,42,0.82)',
            }}
          >
            <Layers size={12} />
            رنگ نقش قطعه (درب/بدنه/کشو)
          </button>
          <button
            type="button"
            onClick={() => setColorMode('unit')}
            style={{
              ...chipBtn,
              background: colorMode === 'unit' ? '#0284c7' : 'rgba(15,23,42,0.82)',
            }}
          >
            <Box size={12} />
            رنگ یونیت مادر (کافی‌بار/هود/...)
          </button>
          <button
            type="button"
            onClick={() => setXray((v) => !v)}
            style={{
              ...chipBtn,
              background: xray ? '#0d9488' : 'rgba(15,23,42,0.82)',
            }}
          >
            <Eye size={12} />
            دید داخلی (X-Ray)
          </button>
        </div>

        <button
          type="button"
          onClick={() => controlsRef.current?.reset()}
          style={{ ...chipBtn, pointerEvents: 'auto', background: 'rgba(15,23,42,0.82)' }}
        >
          <RotateCcw size={12} />
          ریست دوربین
        </button>
      </div>

      {/* بوم سه‌بعدی WebGL */}
      <Canvas
        camera={{ position: [camDist * 0.7, syncedBoxes.heightM * 0.85, camDist], fov: 42 }}
        onPointerMissed={() => onSelectPart?.(null)}
      >
        <ambientLight intensity={0.75} />
        <directionalLight position={[4, 6, 5]} intensity={1.1} />
        <directionalLight position={[-4, 3, -3]} intensity={0.45} />

        <Grid
          position={[0, -0.002, 0]}
          args={[12, 12]}
          cellSize={0.2}
          sectionSize={1}
          cellColor="#1e293b"
          sectionColor="#334155"
          fadeDistance={12}
        />

        {syncedBoxes.items.map((item) => {
          const isSel = item.partId === selectedPartId;
          const baseCol =
            colorMode === 'unit'
              ? UNIT_TYPE_META_MAP[item.unitType]?.color || '#64748b'
              : PART_ROLE_META_MAP[item.role]?.color || '#3b82f6';

          return (
            <mesh
              key={item.partId}
              position={item.pos}
              onClick={(e) => {
                e.stopPropagation();
                onSelectPart?.(item.partId);
              }}
            >
              <boxGeometry args={item.args} />
              <meshStandardMaterial
                color={isSel ? '#facc15' : baseCol}
                roughness={0.42}
                metalness={0.08}
                transparent={xray && !isSel}
                opacity={xray && !isSel ? 0.32 : 0.96}
              />
              <Edges color={isSel ? '#ffffff' : '#0f172a'} threshold={15} />
            </mesh>
          );
        })}

        <OrbitControls
          ref={controlsRef}
          target={[0, syncedBoxes.heightM * 0.45, 0]}
          makeDefault
        />
      </Canvas>

      {/* اطلاعات قطعه انتخاب‌شده در پایین ویوئر ۳D */}
      {selectedPart && (
        <div
          style={{
            position: 'absolute',
            bottom: 8,
            right: 8,
            left: 8,
            zIndex: 10,
            background: 'rgba(15, 23, 42, 0.92)',
            border: '1px solid rgba(56, 189, 248, 0.4)',
            borderRadius: 8,
            padding: '7px 12px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            fontSize: 11.5,
            color: '#f8fafc',
          }}
        >
          <div>
            <strong style={{ color: '#facc15' }}>{selectedPart.name}</strong>
            <span style={{ color: '#94a3b8', marginRight: 8 }}>
              ({Math.round(selectedPart.length)}×{Math.round(selectedPart.width)}×{selectedPart.thickness}mm)
            </span>
            {selectedPart.parentUnitTitle && (
              <span style={{ color: '#38bdf8', marginRight: 8 }}>
                • یونیت مادر: {selectedPart.parentUnitTitle}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {selectedRoute.map((st, idx) => (
              <span
                key={st.id + idx}
                style={{
                  fontSize: 10,
                  padding: '2px 7px',
                  borderRadius: 5,
                  background: idx === 0 ? '#0284c7' : 'rgba(255,255,255,0.1)',
                  color: '#fff',
                }}
              >
                {idx + 1}. {st.code}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const chipBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '4px 9px',
  borderRadius: 6,
  border: '1px solid rgba(255,255,255,0.14)',
  color: '#f8fafc',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};
