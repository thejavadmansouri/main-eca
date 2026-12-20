import { z } from 'zod';

// Vocabulary for new snapshots. Sorting legacy workflows belongs to the host app.
export const STATION_CODES = [
  'SAW', 'PLANER', 'MOLDER', 'VENEER_PRESS', 'EDGE', 'CNC', 'DRILL', 'MITER', 'SANDING', 'GLUE',
  'VACUUM', 'TRIM', 'PAINT', 'GLASS', 'ASSM', 'QC_PACK', 'LOAD', 'INST',
] as const;
export const VENEER_STATION_CODES = ['VENEER_PRESS', 'VACUUM'] as const;
export const stationSchema = z.enum(STATION_CODES);
export type Station = z.infer<typeof stationSchema>;
export const routeProfileSchema = z.enum([
  'POLYURETHANE_PAINT', 'NATURAL_VENEER_FLAT', 'NATURAL_VENEER_CURVED', 'PVC_MEMBRANE',
]);
export type RouteProfile = z.infer<typeof routeProfileSchema>;
export const routeSchema = z.strictObject({
  profile: routeProfileSchema.nullable(),
  preserveExplicitOrder: z.boolean(),
  stations: z.array(stationSchema).min(1),
}).refine(({ stations }) => !stations.includes('QC_PACK') ||
  stations.lastIndexOf('TRIM') < stations.indexOf('QC_PACK'), 'TRIM must precede QC_PACK');
export type Route = z.infer<typeof routeSchema>;

export function hasVeneerStation(stations: readonly string[]): boolean {
  return stations.includes('VENEER_PRESS') || stations.includes('VACUUM');
}

export function stripPaintForVeneeredRoute<T extends string>(stations: readonly T[]): T[] {
  if (!hasVeneerStation(stations)) return [...stations];
  return stations.filter((s) => s !== 'PAINT');
}

export const ROUTE_PROFILES: Record<RouteProfile, Route> = {
  POLYURETHANE_PAINT: {
    profile: 'POLYURETHANE_PAINT',
    preserveExplicitOrder: false,
    stations: ['SAW', 'EDGE', 'CNC', 'SANDING', 'PAINT', 'ASSM', 'QC_PACK'],
  },
  NATURAL_VENEER_FLAT: {
    profile: 'NATURAL_VENEER_FLAT',
    preserveExplicitOrder: false,
    stations: ['SAW', 'VENEER_PRESS', 'EDGE', 'CNC', 'SANDING', 'TRIM', 'ASSM', 'QC_PACK'],
  },
  NATURAL_VENEER_CURVED: {
    profile: 'NATURAL_VENEER_CURVED',
    preserveExplicitOrder: true,
    stations: ['CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK'],
  },
  PVC_MEMBRANE: {
    profile: 'PVC_MEMBRANE',
    preserveExplicitOrder: false,
    stations: ['SAW', 'CNC', 'SANDING', 'GLUE', 'VACUUM', 'TRIM', 'ASSM', 'QC_PACK'],
  },
};

export function getRouteProfile(profile: RouteProfile): Route {
  const preset = ROUTE_PROFILES[profile];
  return {
    profile: preset.profile,
    preserveExplicitOrder: preset.preserveExplicitOrder,
    stations: [...preset.stations],
  };
}
