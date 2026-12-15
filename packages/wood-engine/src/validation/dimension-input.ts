import { z } from 'zod';
import { dimensionsSchema, edgeBandsSchema, nonNegativeMm } from './geometry-validation.js';

export const dimensionInputSchema = z.strictObject({
  finishedDims: dimensionsSchema,
  edgeBandsMm: edgeBandsSchema.optional(),
  pressOversizePerSideMm: nonNegativeMm.optional(),
  cncTrimOversizePerSideMm: nonNegativeMm.optional(),
  cncOversizeMm: nonNegativeMm.optional(),
  ignoreUnderMm: nonNegativeMm.optional(),
});
