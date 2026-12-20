import { z } from 'zod';
import type { DfmIssue } from '../validation/dfm.js';
import type { Station } from '../routing/index.js';
import type { EdgeCode } from '../validation/geometry-validation.js';

export type OptionScope = 'PROJECT' | 'ROW' | 'FACE' | 'ZONE' | 'EDGE';

export type OptionProvenance =
  | 'WORKSHOP_STANDARD'
  | 'PROJECT_DEFAULT'
  | 'ROW'
  | 'PART_EDGE'
  | 'FACE'
  | 'FACE_EDGE'
  | 'ZONE'
  | 'ZONE_EDGE'
  | 'NONE';

export type OptionState = 'INHERITED' | 'EXPLICIT_ZERO' | 'DISABLED' | 'VALUE';

export const optionValueSchema = <T extends z.ZodTypeAny>(valueSchema: T) =>
  z.discriminatedUnion('state', [
    z.strictObject({ state: z.literal('INHERITED') }),
    z.strictObject({ state: z.literal('EXPLICIT_ZERO') }),
    z.strictObject({ state: z.literal('DISABLED') }),
    z.strictObject({ state: z.literal('VALUE'), value: valueSchema }),
  ]);

export type OptionValue<T> =
  | { state: 'INHERITED' }
  | { state: 'EXPLICIT_ZERO' }
  | { state: 'DISABLED' }
  | { state: 'VALUE'; value: T };

export type OptionRowKind = 'FLAT_PANEL' | 'COLUMN' | 'CURVE_ARCH' | 'COMPOSITE_PROJECT' | 'PARAMETRIC_ASSEMBLY' | 'LINEAR_TRIM';

export type OptionUnit = 'mm' | 'deg' | 'count' | 'enum' | 'boolean' | 'string';

export interface ResolvedOptionEntry<T = unknown> {
  optionId: string;
  state: OptionState;
  effectiveValue: T | undefined;
  enabled: boolean;
  inheritedFrom: OptionProvenance;
}

export interface OptionEvalContext {
  rowKind: OptionRowKind;
  partId?: string;
  faceId?: string;
  zoneId?: string;
  edge?: EdgeCode;
  widthMm?: number;
  heightMm?: number;
  thicknessMm?: number;
  materialId?: string;
  resolvedOptions?: Record<string, ResolvedOptionEntry>;
}

export interface EngineeringOptionDefinition<T = unknown> {
  id: string;
  schemaVersion: number;
  valueSchema: z.ZodType<T>;
  zeroValue: T;
  workshopDefault?: T;
  unit?: OptionUnit;
  scope: readonly OptionScope[];
  appliesTo: readonly OptionRowKind[];
  conflictsWith?: readonly string[];
  requires?: readonly string[];
  affectsBom: boolean;
  recomputesCutDims: boolean;
  cncOpsBuilder?: (value: T, ctx: OptionEvalContext) => Record<string, unknown>[];
  routeStations?: (value: T) => Station[];
  dfmRules?: (value: T, ctx: OptionEvalContext) => DfmIssue[];
  pricingKey?: string;
}

/**
 * 3-tier OptionValue resolution chain: row -> projectDefaults -> workshopStandards.
 * EXPLICIT_ZERO and DISABLED on row or projectDefaults short-circuit and NEVER fall through.
 */
export function resolveOptionValueChain<T>(
  rowOpt: OptionValue<T> | undefined,
  projectDefaultOpt: OptionValue<T> | undefined,
  workshopFallback: T | undefined,
  zeroValue: T,
): { enabled: boolean; value: T | undefined } {
  const resolveTier = (opt: OptionValue<T> | undefined) => {
    if (!opt || opt.state === 'INHERITED') return null;
    if (opt.state === 'DISABLED') return { enabled: false, value: undefined } as const;
    if (opt.state === 'EXPLICIT_ZERO') return { enabled: true, value: zeroValue } as const;
    return { enabled: true, value: opt.value } as const;
  };

  const fromRow = resolveTier(rowOpt);
  if (fromRow !== null) return fromRow;

  const fromProject = resolveTier(projectDefaultOpt);
  if (fromProject !== null) return fromProject;

  if (workshopFallback !== undefined) {
    return { enabled: true, value: workshopFallback };
  }
  return { enabled: false, value: undefined };
}
