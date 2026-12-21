import { normalizeStationCode } from './station-registry';

/**
 * محاسبه‌گر خالص متراژ و ساعت کاری ماشین‌آلات و ابزارها بر اساس قطعات عبوری از ایستگاه.
 */

export const DEFAULT_FALLBACK_METERS_PER_HOUR = 60;

export const DEFAULT_STATION_METERS_PER_HOUR: Readonly<Record<string, number>> = {
  SAW: 120,
  EDGE: 180,
  CNC: 60,
  DRILL: 90,
  MITER: 80,
  SANDING: 50,
  GLUE: 60,
  VENEER_PRESS: 40,
  VACUUM: 40,
  TRIM: 100,
  PAINT: 30,
  GLASS: 40,
  ASSM: 40,
  QC_PACK: 60,
  LOAD: 60,
  INST: 60,
};

const EMPTY_EDGE_VALUES = new Set([
  '',
  'none',
  'null',
  'undefined',
  'false',
  '0',
  '0mm',
  '0 mm',
  '0میل',
  '0 میل',
  '-',
  '—',
  'no',
  'off',
  'n/a',
  'ندارد',
  'بدون',
  'بدون نوار',
  'بدون pvc',
  'بدون پی وی سی',
]);

export interface PieceMeterInput {
  lengthMm?: number | null;
  widthMm?: number | null;
  edgeL1?: string | null;
  edgeL2?: string | null;
  edgeW1?: string | null;
  edgeW2?: string | null;
  designSnapshot?: unknown;
}

export interface MachineStationMatchInput {
  id: string;
  code: string;
  status: string;
  stationCode?: string | null;
  workstationId?: string | null;
  workstation?: { id?: string | null; code?: string | null } | null;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function extractSnapshot(raw: unknown): Record<string, any> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw as Record<string, any>;
}

function isBandedEdge(value?: string | null): boolean {
  if (!value) return false;
  return !EMPTY_EDGE_VALUES.has(String(value).trim().toLowerCase());
}

export function dedicatedStationCodeForMachine(machineCode: string): string {
  const clean = String(machineCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean.startsWith('MCH-') ? clean : `MCH-${clean}`;
}

export function resolveBaseStationCode(
  stationCode?: string | null,
  fallbackStationCode?: string | null,
): string {
  const raw = String(stationCode || '').trim().toUpperCase();
  const normalized = normalizeStationCode(raw);

  if (normalized && !normalized.startsWith('MCH-')) {
    return normalized;
  }

  if (fallbackStationCode) {
    const fb = normalizeStationCode(fallbackStationCode);
    if (fb && !fb.startsWith('MCH-')) {
      return fb;
    }
  }

  const probe = raw || normalized;
  if (probe.includes('SAW') || probe.includes('CUT')) return 'SAW';
  if (probe.includes('EDGE') || probe.includes('PVC')) return 'EDGE';
  if (probe.includes('CNC')) return 'CNC';
  if (probe.includes('MITER')) return 'MITER';
  if (probe.includes('VENEER') || probe.includes('PRESS')) return 'VENEER_PRESS';
  if (probe.includes('VACUUM') || probe.includes('MEMBRANE')) return 'VACUUM';
  if (probe.includes('TRIM')) return 'TRIM';
  if (probe.includes('SAND')) return 'SANDING';
  if (probe.includes('PAINT') || probe.includes('COLOR') || probe.includes('FINISH')) return 'PAINT';
  if (probe.includes('DRILL')) return 'DRILL';
  if (probe.includes('GLUE')) return 'GLUE';
  if (probe.includes('GLASS') || probe.includes('ALUMINUM')) return 'GLASS';
  if (probe.includes('ASSM') || probe.includes('ASSEMBLY')) return 'ASSM';
  if (probe.includes('PACK') || probe.includes('QC')) return 'QC_PACK';
  if (probe.includes('LOAD') || probe.includes('DELIVER')) return 'LOAD';
  if (probe.includes('INST')) return 'INST';

  return normalized || raw;
}

export function resolveEffectiveMetersPerHour(
  stationCode?: string | null,
  customMetersPerHour?: number | null,
  fallbackStationCode?: string | null,
): { metersPerHour: number; isDefault: boolean } {
  if (
    typeof customMetersPerHour === 'number' &&
    Number.isFinite(customMetersPerHour) &&
    customMetersPerHour > 0
  ) {
    return { metersPerHour: customMetersPerHour, isDefault: false };
  }
  const base = resolveBaseStationCode(stationCode, fallbackStationCode);
  const defaultRate = DEFAULT_STATION_METERS_PER_HOUR[base] ?? DEFAULT_FALLBACK_METERS_PER_HOUR;
  return { metersPerHour: defaultRate, isDefault: true };
}

export function computePieceStationMeters(
  stationCode: string,
  part: PieceMeterInput,
): number {
  const base = resolveBaseStationCode(stationCode);
  const lengthMm = Math.max(0, Number(part.lengthMm) || 0);
  const widthMm = Math.max(0, Number(part.widthMm) || 0);
  const rectPerimeterMm = 2 * (lengthMm + widthMm);
  const snap = extractSnapshot(part.designSnapshot);

  let meters = 0;

  if (base === 'EDGE') {
    if (
      snap &&
      typeof snap.totalEdgeBandLengthMm === 'number' &&
      Number.isFinite(snap.totalEdgeBandLengthMm) &&
      snap.totalEdgeBandLengthMm > 0
    ) {
      meters = snap.totalEdgeBandLengthMm / 1000;
    } else if (snap && Array.isArray(snap.polygonEdgeSpecs) && snap.polygonEdgeSpecs.length > 0) {
      let polyTotalMm = 0;
      for (const edge of snap.polygonEdgeSpecs) {
        if (!edge || typeof edge !== 'object') continue;
        const thickness = Number((edge as any).edgeBandMm ?? (edge as any).edgeBandThicknessMm);
        const len = Number((edge as any).lengthMm);
        if (Number.isFinite(thickness) && thickness > 0 && Number.isFinite(len) && len > 0) {
          polyTotalMm += len;
        }
      }
      if (polyTotalMm > 0) {
        meters = polyTotalMm / 1000;
      } else if (
        !part.edgeL1 &&
        !part.edgeL2 &&
        !part.edgeW1 &&
        !part.edgeW2
      ) {
        meters = 0;
      } else {
        let edgeMm = 0;
        if (isBandedEdge(part.edgeL1)) edgeMm += lengthMm;
        if (isBandedEdge(part.edgeL2)) edgeMm += lengthMm;
        if (isBandedEdge(part.edgeW1)) edgeMm += widthMm;
        if (isBandedEdge(part.edgeW2)) edgeMm += widthMm;
        meters = edgeMm / 1000;
      }
    } else {
      let edgeMm = 0;
      if (isBandedEdge(part.edgeL1)) edgeMm += lengthMm;
      if (isBandedEdge(part.edgeL2)) edgeMm += lengthMm;
      if (isBandedEdge(part.edgeW1)) edgeMm += widthMm;
      if (isBandedEdge(part.edgeW2)) edgeMm += widthMm;
      meters = edgeMm / 1000;
    }
  } else if (base === 'SAW' || base === 'TRIM') {
    if (
      snap &&
      typeof snap.cutLengthMm === 'number' &&
      Number.isFinite(snap.cutLengthMm) &&
      snap.cutLengthMm > 0
    ) {
      meters = snap.cutLengthMm / 1000;
    } else if (
      snap &&
      typeof snap.linearMeters === 'number' &&
      Number.isFinite(snap.linearMeters) &&
      snap.linearMeters > 0
    ) {
      meters = snap.linearMeters;
    } else if (
      snap &&
      typeof snap.perimeterMm === 'number' &&
      Number.isFinite(snap.perimeterMm) &&
      snap.perimeterMm > 0
    ) {
      meters = snap.perimeterMm / 1000;
    } else {
      meters = rectPerimeterMm / 1000;
    }
  } else if (base === 'CNC') {
    if (
      snap &&
      typeof snap.totalToolpathLengthMm === 'number' &&
      Number.isFinite(snap.totalToolpathLengthMm) &&
      snap.totalToolpathLengthMm > 0
    ) {
      meters = snap.totalToolpathLengthMm / 1000;
    } else if (
      snap &&
      typeof snap.linearMeters === 'number' &&
      Number.isFinite(snap.linearMeters) &&
      snap.linearMeters > 0
    ) {
      meters = snap.linearMeters;
    } else if (
      snap &&
      typeof snap.perimeterMm === 'number' &&
      Number.isFinite(snap.perimeterMm) &&
      snap.perimeterMm > 0
    ) {
      meters = snap.perimeterMm / 1000;
    } else {
      meters = rectPerimeterMm / 1000;
    }
  } else if (base === 'MITER') {
    let miterMm = 0;
    if (snap && Array.isArray(snap.polygonEdgeSpecs)) {
      for (const edge of snap.polygonEdgeSpecs) {
        if (!edge || typeof edge !== 'object') continue;
        const angle = Number((edge as any).miterAngle ?? (edge as any).bevelAngle ?? 0);
        const isMiter =
          (edge as any).miter === true ||
          (edge as any).isMiter === true ||
          String((edge as any).edgeType || (edge as any).cutType || '').toLowerCase().includes('miter') ||
          String((edge as any).edgeType || (edge as any).cutType || '').includes('45') ||
          (Number.isFinite(angle) && angle > 0 && angle < 90);
        const len = Number((edge as any).lengthMm);
        if (isMiter && Number.isFinite(len) && len > 0) {
          miterMm += len;
        }
      }
    }
    meters = miterMm > 0 ? miterMm / 1000 : rectPerimeterMm / 1000;
  } else if (base === 'VENEER_PRESS' || base === 'VACUUM') {
    meters = Math.max(lengthMm, widthMm) / 1000;
  } else {
    meters = rectPerimeterMm / 1000;
  }

  return round3(Math.max(0, meters));
}

export function computePieceAreaSqM(part: {
  lengthMm?: number | null;
  widthMm?: number | null;
}): number {
  const lengthMm = Math.max(0, Number(part.lengthMm) || 0);
  const widthMm = Math.max(0, Number(part.widthMm) || 0);
  if (!(lengthMm > 0) || !(widthMm > 0)) return 0;
  return round4((lengthMm * widthMm) / 1_000_000);
}

export function computeUsageDeltaForUnit(
  meters: number,
  usageUnit: string | null | undefined,
  metersPerHour: number,
): number {
  if (!(meters > 0) || !Number.isFinite(meters)) return 0;
  const unit = String(usageUnit || 'HOURS').trim().toUpperCase();
  if (unit === 'METERS') {
    return round3(meters);
  }
  const safeRate = Number.isFinite(metersPerHour) && metersPerHour > 0
    ? metersPerHour
    : DEFAULT_FALLBACK_METERS_PER_HOUR;
  return round4(meters / Math.max(0.1, safeRate));
}

export function doesMachineMatchStation(
  machine: MachineStationMatchInput,
  stationCode?: string | null,
  workstationId?: string | null,
): boolean {
  if (String(machine.status || '').toUpperCase() !== 'ACTIVE') return false;
  if (workstationId && machine.workstationId && machine.workstationId === workstationId) {
    return true;
  }
  const normStation = normalizeStationCode(stationCode || '');
  if (!normStation) return false;

  if (machine.workstation?.code && normalizeStationCode(machine.workstation.code) === normStation) {
    return true;
  }
  if (machine.stationCode && normalizeStationCode(machine.stationCode) === normStation) {
    return true;
  }
  const dedicatedCode = dedicatedStationCodeForMachine(machine.code);
  if (normStation.startsWith('MCH-') && normStation === dedicatedCode) {
    return true;
  }
  return false;
}
