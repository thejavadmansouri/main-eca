import { z } from 'zod';

export const positiveMm = z.number().positive();
export const nonNegativeMm = z.number().nonnegative();
export const identifier = z.string().trim().min(1);
export const pointSchema = z.strictObject({ xMm: z.number(), yMm: z.number() });
export const dimensionsSchema = z.strictObject({ widthMm: positiveMm, heightMm: positiveMm });
export type Dimensions = z.infer<typeof dimensionsSchema>;
export const edgeCodeSchema = z.enum(['L1', 'L2', 'W1', 'W2']);
export const edgeBandsSchema = z.partialRecord(edgeCodeSchema, nonNegativeMm);
export type EdgeCode = z.infer<typeof edgeCodeSchema>;
export type EdgeBands = z.infer<typeof edgeBandsSchema>;
