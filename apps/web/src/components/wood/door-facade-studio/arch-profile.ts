import { samplePolyarcPoints, transformPolyarc, type PolyarcGeom } from '@warehouse-os/wood-engine';
import type { ShapeClipboardItem } from './shape-studio/shape-studio-store';
import { validProfile } from './profile-solid';
import type { Attachment } from './face-attachment';

export function archGeometry(w: number, h: number, rise: number): PolyarcGeom {
  if (![w, h, rise].every((n) => Number.isFinite(n) && n > 0) || rise >= h || rise > w / 2)
    throw Error('خیز قوس باید از ارتفاع کمتر باشد و از نصف عرض بیشتر نشود.');
  return {
    closed: true,
    nodes: [
      { xMm: -w / 2, yMm: -h / 2 },
      { xMm: w / 2, yMm: -h / 2 },
      { xMm: w / 2, yMm: h / 2 - rise },
      { xMm: -w / 2, yMm: h / 2 - rise },
    ],
    segments: [{ bulge: 0 }, { bulge: 0 }, { bulge: (-2 * rise) / w }, { bulge: 0 }],
  };
}

export function fromClipboard(clip: ShapeClipboardItem): Attachment {
  if (!clip.normGeom.closed) throw Error('اول دو سر شکل را به هم وصل کن.');
  const world = transformPolyarc(clip.normGeom, {
    xMm: 0,
    yMm: 0,
    widthMm: clip.widthMm,
    heightMm: clip.heightMm,
  });
  const raw = samplePolyarcPoints(world, 96);
  if (!validProfile(raw)) throw Error('مسیر بسته و بدون تداخل لازم است.');
  const xs = raw.map((p) => p.xMm),
    ys = raw.map((p) => p.yMm);
  const l = Math.min(...xs),
    b = Math.min(...ys),
    w = Math.max(...xs) - l,
    h = Math.max(...ys) - b;
  return {
    op: 'through',
    width: clip.widthMm,
    height: clip.heightMm,
    depth: clip.archDepth ?? 6,
    gap: 10,
    x: 'center',
    y: 'center',
    points: raw.map((p) => ({ xMm: (p.xMm - l) / w, yMm: (p.yMm - b) / h })),
  };
}
