/**
 * Shared naming helpers for 3D scene parts (used by the 3D viewer and the project outliner)
 * so a part is called the same thing everywhere.
 */

/** Isolation key that keeps a whole row (all of its parts) visible in 3D. */
export const ROW_ISOLATION_PART_KEY = '*';

export type ParametricFaceKey = 'FRONT' | 'BACK' | 'BOTTOM' | 'INNER';

export const PARAMETRIC_FACE_KEYS: ReadonlyArray<{
  key: ParametricFaceKey;
  labelFa: string;
  shortFa: string;
}> = [
  { key: 'FRONT', labelFa: 'رو / جلو', shortFa: 'FRONT' },
  { key: 'BACK', labelFa: 'پشت', shortFa: 'BACK' },
  { key: 'BOTTOM', labelFa: 'زیر / کف', shortFa: 'BOTTOM' },
  { key: 'INNER', labelFa: 'داخل', shortFa: 'INNER' },
];

export function resolveParametricFaceKey(faceKey?: string | null): ParametricFaceKey {
  if (faceKey === 'BACK' || faceKey === 'BOTTOM' || faceKey === 'INNER') {
    return faceKey;
  }
  return 'FRONT';
}

export function isParametricFacePopulated(faceSpec: unknown): boolean {
  if (!faceSpec || typeof faceSpec !== 'object') return false;
  const f = faceSpec as Record<string, unknown>;
  if (f.canvas) return true;
  if (Array.isArray(f.features) && f.features.length > 0) return true;
  if (Array.isArray(f.cncOps) && f.cncOps.length > 0) return true;
  const surf = f.surface as { machiningOperations?: unknown[]; surfaceElements?: unknown[] } | undefined;
  return Boolean((surf?.machiningOperations?.length ?? 0) > 0 || (surf?.surfaceElements?.length ?? 0) > 0);
}

export function isPlate3DPartKey(partKey: string): boolean {
  return (
    partKey === 'top-cap' ||
    partKey === 'bottom-cap' ||
    partKey === 'bulkhead' ||
    partKey.startsWith('bulkhead-') ||
    partKey.startsWith('bh-')
  );
}

export function deriveFaceIdFrom3DPartKey(partKey: string): string | null {
  if (isPlate3DPartKey(partKey)) return partKey;
  const numMatch = /^(?:stave|face)-(\d+)$/.exec(partKey);
  if (numMatch) return `face-${numMatch[1]}`;
  if (partKey.startsWith('stave-')) return partKey.slice('stave-'.length);
  if (partKey.startsWith('flat-')) return partKey.slice('flat-'.length);
  const sm = /^strip-(.+)$/.exec(partKey);
  if (sm) return sm[1]!;
  return null;
}

export function format3DPartLabelFa(partKey: string, faceId: string | null, zMm?: number): string {
  if (partKey === 'top-cap') return 'سقف / درپوش بالای ستون';
  if (partKey === 'bottom-cap') return 'کف / درپوش پایین ستون';
  if (isPlate3DPartKey(partKey)) {
    return typeof zMm === 'number'
      ? `قید داخلی (${partKey}) — ارتفاع ${Math.round(zMm)}mm`
      : `قید داخلی (${partKey})`;
  }
  const faceIdxMatch = /^face-(\d+)$/.exec(faceId ?? '');
  if (faceIdxMatch) return `ضلع ${Number(faceIdxMatch[1]) + 1} (${faceId})`;
  if (faceId) return `بخش ${faceId}`;
  return `قطعه ${partKey}`;
}
