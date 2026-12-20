import { z } from 'zod';
import {
  identifier,
  nonNegativeMm,
  positiveMm,
} from '../../validation/geometry-validation.js';
import { doublingSpecSchema } from '../../manufacturing/doubling.js';

export const trimCategorySchema = z.enum([
  'CROWN',
  'PLINTH',
  'UNDER_LIGHT_STRIP',
  'UNDER_LIGHT_COVER',
]);
export type TrimCategory = z.infer<typeof trimCategorySchema>;

export const trimProductionMethodSchema = z.enum(['CNC_SHEET', 'MOLDER_PLANER']);
export type TrimProductionMethod = z.infer<typeof trimProductionMethodSchema>;

export const trimHeightBasisSchema = z.enum(['MAIN_BODY', 'OVERALL_FACE']);
export type TrimHeightBasis = z.infer<typeof trimHeightBasisSchema>;

export const trimLengthInputModeSchema = z.enum(['TOTAL_METERS', 'EXPLICIT_SEGMENTS']);
export type TrimLengthInputMode = z.infer<typeof trimLengthInputModeSchema>;

export const trimStickPolicySchema = z.enum([
  'MIN_STICKS_EXACT_REMAINDER',
  'EQUAL_STICKS',
  'ROUND_UP_FULL_STICKS',
]);
export type TrimStickPolicy = z.infer<typeof trimStickPolicySchema>;

export const trimBodyProfileSchema = z.enum([
  'FLAT',
  'TWO_STEP',
  'THREE_STEP',
  'ARCHED',
  'CLASSIC_OGEE',
  'FLUTED',
]);
export type TrimBodyProfile = z.infer<typeof trimBodyProfileSchema>;

export const trimEdgeCutSchema = z.enum([
  'SQUARE_90',
  'MITER_45_OUTER',
  'MITER_45_INNER',
]);
export type TrimEdgeCut = z.infer<typeof trimEdgeCutSchema>;

export const trimTopCapModeSchema = z.enum([
  'NONE',
  'SEPARATE_GLUED',
  'DOUBLED_PROCESSED',
]);
export type TrimTopCapMode = z.infer<typeof trimTopCapModeSchema>;

export const trimTopCapProfileSchema = z.enum([
  'FLAT',
  'CHAMFER_45',
  'BULLNOSE',
  'STEPPED',
  'CLASSIC_BIT',
]);
export type TrimTopCapProfile = z.infer<typeof trimTopCapProfileSchema>;

export const trimBackerModeSchema = z.enum([
  'NONE',
  'GLUED_BACK',
  'GLUED_UNDER',
  'MITER_45',
]);
export type TrimBackerMode = z.infer<typeof trimBackerModeSchema>;

export const trimUnderCrownModeSchema = z.enum([
  'NONE',
  'SEPARATE_STRIP',
  'COMBINED_L_BACKER',
]);
export type TrimUnderCrownMode = z.infer<typeof trimUnderCrownModeSchema>;

export const trimCoatingModeSchema = z.enum([
  'RAW',
  'POLYURETHANE',
  'PVC_MEMBRANE',
  'NATURAL_VENEER',
]);
export type TrimCoatingMode = z.infer<typeof trimCoatingModeSchema>;

export const trimSegmentSchema = z.strictObject({
  id: identifier,
  label: z.string().trim().min(1).optional(),
  lengthMm: positiveMm,
  leftEnd: trimEdgeCutSchema.default('SQUARE_90'),
  rightEnd: trimEdgeCutSchema.default('SQUARE_90'),
  quantity: z.int().positive().default(1),
});
export type TrimSegmentSpec = z.infer<typeof trimSegmentSchema>;
export type TrimSegmentSpecInput = z.input<typeof trimSegmentSchema>;

export const trimMainBodySchema = z.strictObject({
  heightMm: positiveMm.default(100),
  heightBasis: trimHeightBasisSchema.default('MAIN_BODY'),
  thicknessMm: positiveMm.default(18),
  profile: trimBodyProfileSchema.default('THREE_STEP'),
  profileDepthMm: nonNegativeMm.optional(),
  topEdgeCut: z.enum(['SQUARE_90', 'MITER_45']).default('SQUARE_90'),
  bottomEdgeCut: z.enum(['SQUARE_90', 'MITER_45']).default('SQUARE_90'),
  doubling: doublingSpecSchema.optional(),
});
export type TrimMainBodySpec = z.infer<typeof trimMainBodySchema>;

export const trimTopCapSchema = z.strictObject({
  mode: trimTopCapModeSchema.default('NONE'),
  depthMm: positiveMm.default(45),
  overhangFrontMm: nonNegativeMm.default(22),
  thicknessMm: positiveMm.default(18),
  profile: trimTopCapProfileSchema.default('STEPPED'),
  bitCode: z.string().trim().min(1).optional(),
  joinMethod: z.enum(['GLUE_PIN', 'GROOVE_TONGUE', 'MITER_45']).default('GLUE_PIN'),
  doubling: doublingSpecSchema.optional(),
});
export type TrimTopCapSpec = z.infer<typeof trimTopCapSchema>;

export const trimBackerSchema = z.strictObject({
  mode: trimBackerModeSchema.default('NONE'),
  widthMm: positiveMm.default(45),
  thicknessMm: positiveMm.default(18),
  visibleToFinish: z.boolean().default(false),
});
export type TrimBackerSpec = z.infer<typeof trimBackerSchema>;

export const trimUnderCrownSchema = z.strictObject({
  mode: trimUnderCrownModeSchema.default('NONE'),
  widthMm: positiveMm.default(35),
  thicknessMm: positiveMm.default(18),
  visibleToFinish: z.boolean().default(true),
});
export type TrimUnderCrownSpec = z.infer<typeof trimUnderCrownSchema>;

export const trimLinerChannelSchema = z.strictObject({
  enabled: z.boolean().default(false),
  mountMode: z.enum(['RECESSED', 'SURFACE']).default('RECESSED'),
  sectionKind: z.enum(['STRAIGHT', 'FLANGED_FLUSH', 'ANGLED_45']).default('STRAIGHT'),
  widthMm: positiveMm.default(17),
  depthMm: nonNegativeMm.default(8),
  flangeWidthMm: positiveMm.optional(),
  flangeDepthMm: nonNegativeMm.optional(),
  anchorRef: z.enum(['FROM_FRONT', 'FROM_BACK', 'CENTER', 'TOP', 'BOTTOM']).default('FROM_FRONT'),
  offsetMm: nonNegativeMm.default(70),
  endMarginMm: nonNegativeMm.default(40),
  seamContinuous: z.boolean().default(true),
  wireExitHole: z
    .strictObject({
      enabled: z.boolean().default(true),
      diameterMm: positiveMm.default(10),
      side: z.enum(['LEFT', 'RIGHT', 'BOTH']).default('RIGHT'),
    })
    .optional(),
});
export type TrimLinerChannelSpec = z.infer<typeof trimLinerChannelSchema>;

export const trimCoverPanelSchema = z.strictObject({
  depthMm: positiveMm.default(320),
  thicknessMm: positiveMm.default(18),
  frontFlushMode: z.enum(['FLUSH_CARCASS', 'FLUSH_DOOR', 'OFFSET']).default('FLUSH_CARCASS'),
  frontOffsetMm: z.number().default(0),
  backClearanceMm: nonNegativeMm.default(0),
  frontReturnLipMm: nonNegativeMm.default(0),
  frontReturnJoin: z.enum(['NONE', 'MITER_45', 'GLUED_STRIP']).default('NONE'),
  doubling: doublingSpecSchema.optional(),
});
export type TrimCoverPanelSpec = z.infer<typeof trimCoverPanelSchema>;

export const linearTrimSpecSchema = z
  .strictObject({
    schemaVersion: z.literal(1).default(1),
    trimCategory: trimCategorySchema.default('CROWN'),
    partName: z.string().trim().min(1).optional(),
    styleCode: z.string().trim().min(1).optional(),
    productionMethod: trimProductionMethodSchema.default('CNC_SHEET'),
    molderStockKind: z.enum(['SHEET_STRIP', 'SOLID_WOOD']).default('SOLID_WOOD'),
    molderSpeciesFa: z.string().trim().min(1).optional(),
    molderCutterCode: z.string().trim().min(1).optional(),
    coatingMode: trimCoatingModeSchema.default('POLYURETHANE'),

    lengthInputMode: trimLengthInputModeSchema.default('TOTAL_METERS'),
    totalLengthMm: positiveMm.optional(),
    preferredStickLengthMm: positiveMm.optional(),
    stickPolicy: trimStickPolicySchema.default('MIN_STICKS_EXACT_REMAINDER'),
    cornerCount90: z.int().nonnegative().default(0),
    cornerAllowanceMm: nonNegativeMm.default(25),
    segments: z.array(trimSegmentSchema).optional(),
    unitWidthsMm: z.array(positiveMm).optional(),

    mainBody: trimMainBodySchema.default(() => trimMainBodySchema.parse({})),
    topCap: trimTopCapSchema.default(() => trimTopCapSchema.parse({})),
    backer: trimBackerSchema.default(() => trimBackerSchema.parse({})),
    underCrown: trimUnderCrownSchema.default(() => trimUnderCrownSchema.parse({})),
    setbackFromUnitFrontMm: z.number().default(0),

    underLightOrientation: z.enum(['VERTICAL_APRON', 'HORIZONTAL_STRIP']).default('VERTICAL_APRON'),
    coverPanel: trimCoverPanelSchema.optional(),
    linerChannel: trimLinerChannelSchema.optional(),
    plinthWaterproofSeal: z.boolean().default(false),
    edgeBandThicknessMm: nonNegativeMm.default(0),
    doubleSidedFinish: z.boolean().default(false),

    materialId: identifier.optional(),
    materialType: z.string().trim().min(1).optional(),
    finish: z.string().trim().min(1).optional(),
    substructureMaterialId: identifier.optional(),
    substructureMaterialType: z.string().trim().min(1).optional(),
    sheetId: identifier.optional(),
    cncBedId: identifier.optional(),
  })
  .superRefine((spec, ctx) => {
    if (spec.lengthInputMode === 'TOTAL_METERS' && spec.totalLengthMm === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['totalLengthMm'],
        message: 'totalLengthMm is required when lengthInputMode is TOTAL_METERS.',
      });
    }
    if (
      spec.lengthInputMode === 'EXPLICIT_SEGMENTS' &&
      (!spec.segments || spec.segments.length === 0) &&
      (!spec.unitWidthsMm || spec.unitWidthsMm.length === 0)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['segments'],
        message: 'At least one segment or unit width is required when lengthInputMode is EXPLICIT_SEGMENTS.',
      });
    }
  });

export type LinearTrimSpec = z.infer<typeof linearTrimSpecSchema>;
export type LinearTrimSpecInput = z.input<typeof linearTrimSpecSchema>;
