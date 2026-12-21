'use client';

import * as React from 'react';
import {
  samplePolyarcPoints,
  transformPolyarc,
  type ShapeDocumentSpec,
} from '@warehouse-os/wood-engine';
import { RotateCcw } from 'lucide-react';
import { CAD_THEME } from '../cad-theme';

export interface ShapeStudioCanvas3DProps {
  doc: ShapeDocumentSpec;
  explodePct: number;
  showRemoved: boolean;
  onExplodeChange: (pct: number) => void;
  onShowRemovedChange: (show: boolean) => void;
}

function shadeHex(hex: string, factor: number, alpha = 1): string {
  const clean = hex.replace('#', '');
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return alpha < 1 ? `rgba(${r},${g},${b},${alpha})` : `rgb(${r},${g},${b})`;
}

export function ShapeStudioCanvas3D({
  doc,
  explodePct,
  showRemoved,
  onExplodeChange,
  onShowRemovedChange,
}: ShapeStudioCanvas3DProps): React.JSX.Element {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [cam, setCam] = React.useState({ yaw: -0.56, pitch: 0.42, zoom: 1 });
  const dragRef = React.useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const w = Math.max(260, rect.width || 480);
    const h = Math.max(240, rect.height || 360);
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // CAD_THEME exact colors
    ctx.fillStyle = CAD_THEME.canvasSurface;
    ctx.fillRect(0, 0, w, h);

    const maxDim = Math.max(doc.widthMm, doc.heightMm, doc.depthMm, 800);
    const scale = ((Math.min(w, h) * 0.54) / maxDim) * cam.zoom;
    const cy = Math.cos(cam.yaw);
    const sy = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);
    const centerY = doc.kind === 'SHAPE_CANVAS' ? 40 : doc.heightMm * 0.46;

    const proj = (p: { x: number; y: number; z: number }) => {
      const rx = p.x;
      const ry = p.y - centerY;
      const rz = p.z;
      const x1 = rx * cy - rz * sy;
      const z1 = rx * sy + rz * cy;
      const y2 = ry * cp - z1 * sp;
      const z2 = ry * sp + z1 * cp;
      const fov = maxDim * 3.8;
      const k = fov / (fov + z2 + maxDim * 0.45);
      return { x: w / 2 + x1 * scale * k, y: h / 2 - y2 * scale * k, z: z2 };
    };

    const faces: Array<{ q: Array<{ x: number; y: number; z: number }>; depth: number; fill: string; stroke: string }> = [];
    const light = { x: 0.46, y: 0.78, z: 0.42 };

    const pushQuad = (
      p0: { x: number; y: number; z: number },
      p1: { x: number; y: number; z: number },
      p2: { x: number; y: number; z: number },
      p3: { x: number; y: number; z: number },
      hex: string,
      alpha = 0.88,
      stroke = '#141517',
    ) => {
      const ux = p1.x - p0.x, uy = p1.y - p0.y, uz = p1.z - p0.z;
      const vx = p3.x - p0.x, vy = p3.y - p0.y, vz = p3.z - p0.z;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      const ndl = Math.abs((nx * light.x + ny * light.y + nz * light.z) / len);
      const q = [proj(p0), proj(p1), proj(p2), proj(p3)];
      faces.push({ q, depth: (q[0]!.z + q[1]!.z + q[2]!.z + q[3]!.z) / 4, fill: shadeHex(hex, 0.52 + 0.48 * ndl, alpha), stroke });
    };

    const pushPoly = (
      pts: Array<{ x: number; y: number; z: number }>,
      hex: string,
      alpha = 0.86,
      stroke = '#141517',
    ) => {
      if (pts.length < 3) return;
      const q = pts.map(proj);
      const depth = q.reduce((s, p) => s + p.z, 0) / q.length;
      faces.push({ q, depth, fill: shadeHex(hex, 0.86, alpha), stroke });
    };

    const extrudePlan = (
      pts2: Array<{ xMm: number; yMm: number }>,
      y0: number,
      y1: number,
      hex: string,
      alpha = 0.82,
      stroke = '#3c3e45',
    ) => {
      if (pts2.length < 3) return;
      pushPoly(pts2.map(p => ({ x: p.xMm, y: y1, z: -p.yMm })), hex, alpha, stroke);
      pushPoly(pts2.map(p => ({ x: p.xMm, y: y0, z: -p.yMm })), hex, alpha * 0.88, stroke);
      for (let i = 0; i < pts2.length; i++) {
        const a = pts2[i]!;
        const b = pts2[(i + 1) % pts2.length]!;
        pushQuad(
          { x: a.xMm, y: y0, z: -a.yMm },
          { x: b.xMm, y: y0, z: -b.yMm },
          { x: b.xMm, y: y1, z: -b.yMm },
          { x: a.xMm, y: y1, z: -a.yMm },
          hex,
          alpha,
          stroke,
        );
      }
    };

    const extrudeElev = (
      pts2: Array<{ xMm: number; yMm: number }>,
      z0: number,
      z1: number,
      hex: string,
      alpha = 0.82,
      stroke = '#3c3e45',
    ) => {
      if (pts2.length < 3) return;
      const yMid = doc.heightMm / 2;
      pushPoly(pts2.map(p => ({ x: p.xMm, y: p.yMm + yMid, z: z1 })), hex, alpha, stroke);
      pushPoly(pts2.map(p => ({ x: p.xMm, y: p.yMm + yMid, z: z0 })), hex, alpha * 0.88, stroke);
      for (let i = 0; i < pts2.length; i++) {
        const a = pts2[i]!;
        const b = pts2[(i + 1) % pts2.length]!;
        pushQuad(
          { x: a.xMm, y: a.yMm + yMid, z: z0 },
          { x: b.xMm, y: b.yMm + yMid, z: z0 },
          { x: b.xMm, y: b.yMm + yMid, z: z1 },
          { x: a.xMm, y: a.yMm + yMid, z: z1 },
          hex,
          alpha,
          stroke,
        );
      }
    };

    // Reference CAD Floor Grid
    const gSpan = Math.max(doc.widthMm, doc.depthMm, 900) * 0.8;
    const gStep = 300;
    ctx.strokeStyle = CAD_THEME.canvasGridMajor;
    ctx.lineWidth = 0.8;
    for (let x = -gSpan; x <= gSpan; x += gStep) {
      const a = proj({ x, y: 0, z: -gSpan });
      const b = proj({ x, y: 0, z: gSpan });
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (let z = -gSpan; z <= gSpan; z += gStep) {
      const a = proj({ x: -gSpan, y: 0, z });
      const b = proj({ x: gSpan, y: 0, z });
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    const ex = explodePct / 100;
    const isPlan = doc.kind === 'ISLAND' || doc.kind === 'HOOD';

    if (doc.kind === 'SHAPE_CANVAS') {
      const pts = samplePolyarcPoints(doc.canvasGeom, 12);
      extrudePlan(pts, 0, 120, '#2f7fe0', 0.88, '#5ca7f8');
    } else if (isPlan) {
      const hw = doc.widthMm / 2;
      const hd = doc.depthMm / 2;
      extrudePlan(
        [
          { xMm: -hw, yMm: -hd },
          { xMm: hw, yMm: -hd },
          { xMm: hw, yMm: hd },
          { xMm: -hw, yMm: hd },
        ],
        0,
        doc.heightMm,
        '#3b4252',
        0.72,
        '#5ca7f8',
      );
      if (doc.kind === 'HOOD') {
        extrudePlan(
          [
            { xMm: -270, yMm: hd - 20 - 280 },
            { xMm: 270, yMm: hd - 20 - 280 },
            { xMm: 270, yMm: hd - 20 },
            { xMm: -270, yMm: hd - 20 },
          ],
          140,
          doc.heightMm - 80,
          '#d89b38',
          0.36,
          '#d89b38',
        );
      }
    } else {
      const hw = doc.widthMm / 2;
      const hh = doc.heightMm / 2;
      extrudeElev(
        [
          { xMm: -hw, yMm: -hh },
          { xMm: hw, yMm: -hh },
          { xMm: hw, yMm: hh },
          { xMm: -hw, yMm: hh },
        ],
        -doc.depthMm / 2,
        doc.depthMm / 2,
        '#3b4252',
        0.74,
        '#5ca7f8',
      );
    }

    // Layers
    doc.layers
      .filter(l => l.visible)
      .forEach((l, idx) => {
        if (l.op === 'SUBTRACT' && !showRemoved) return;
        const pts = samplePolyarcPoints(transformPolyarc(l.normGeom, l), 10);
        const hex =
          l.op === 'SUBTRACT'
            ? '#dc5b5b'
            : l.op === 'ADD'
              ? '#5bb872'
              : l.op === 'FRAME'
                ? '#d89b38'
                : '#2f7fe0';
        const alpha = l.op === 'SUBTRACT' ? 0.34 : 0.84;
        const shift = ex * (160 + idx * 70);
        if (isPlan || doc.kind === 'SHAPE_CANVAS') {
          extrudePlan(
            pts,
            l.op === 'SUBTRACT' ? shift : 0,
            (doc.kind === 'SHAPE_CANVAS' ? 120 : doc.heightMm) + shift,
            hex,
            alpha,
            hex,
          );
        } else {
          extrudeElev(pts, -doc.depthMm / 2 + shift, doc.depthMm / 2 + 24 + shift, hex, alpha, hex);
        }
      });

    faces.sort((a, b) => b.depth - a.depth);
    for (const f of faces) {
      ctx.beginPath();
      ctx.moveTo(f.q[0]!.x, f.q[0]!.y);
      for (let i = 1; i < f.q.length; i++) ctx.lineTo(f.q[i]!.x, f.q[i]!.y);
      ctx.closePath();
      ctx.fillStyle = f.fill;
      ctx.fill();
      ctx.strokeStyle = f.stroke;
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }
  }, [doc, explodePct, showRemoved, cam]);

  return (
    <div
      data-testid="shape-studio-3d-panel"
      className="flex h-full min-h-0 flex-col border border-[#141517] bg-[#18191c]"
    >
      <div className="flex h-7 shrink-0 items-center justify-between border-b border-[#141517] bg-[#28292d] px-2 text-[10.5px]">
        <span className="font-semibold text-[#e8e9ec]">نمای سه‌بعدی (چرخش با ماوس)</span>
        <button
          type="button"
          onClick={() => setCam({ yaw: -0.56, pitch: 0.42, zoom: 1 })}
          className="inline-flex h-5 items-center gap-1 rounded-[2px] border border-[#4a4d55] bg-[#36383e] px-1.5 text-[10px] text-[#d4d6dc] hover:bg-[#43464e] hover:text-white"
        >
          <RotateCcw className="h-2.5 w-2.5" />
          <span>بازنشانی</span>
        </button>
      </div>

      <div className="relative min-h-[240px] flex-1 bg-[#18191c]">
        <canvas
          ref={canvasRef}
          onPointerDown={e => {
            dragRef.current = { x: e.clientX, y: e.clientY, yaw: cam.yaw, pitch: cam.pitch };
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={e => {
            const drag = dragRef.current;
            if (!drag) return;
            const nextYaw = drag.yaw + (e.clientX - drag.x) * 0.008;
            const nextPitch = Math.max(-1.25, Math.min(1.25, drag.pitch + (e.clientY - drag.y) * 0.007));
            setCam(prev => ({
              ...prev,
              yaw: nextYaw,
              pitch: nextPitch,
            }));
          }}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
          onLostPointerCapture={() => {
            dragRef.current = null;
          }}
          onWheel={e => {
            e.preventDefault();
            const deltaY = e.deltaY;
            setCam(prev => ({ ...prev, zoom: Math.max(0.45, Math.min(2.2, prev.zoom - deltaY * 0.001)) }));
          }}
          className="block h-full w-full cursor-grab active:cursor-grabbing"
        />
      </div>

      <div className="flex h-8 shrink-0 items-center justify-between gap-3 border-t border-[#141517] bg-[#28292d] px-2.5 text-[10px]">
        <label className="flex flex-1 items-center gap-2 text-[#b2b5bd]">
          <span className="shrink-0">حالت بازشده:</span>
          <input
            type="range"
            min={0}
            max={100}
            value={explodePct}
            onChange={e => onExplodeChange(Number(e.target.value))}
            className="flex-1 accent-[#2f7fe0]"
          />
          <span dir="ltr" className="w-8 font-mono text-left text-[#e8e9ec] tabular-nums">
            {explodePct}%
          </span>
        </label>
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[#b2b5bd]">
          <input
            type="checkbox"
            checked={showRemoved}
            onChange={e => onShowRemovedChange(e.target.checked)}
            className="accent-[#2f7fe0]"
          />
          <span>بخش حذف‌شده</span>
        </label>
      </div>
    </div>
  );
}
