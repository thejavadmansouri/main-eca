import {
  calculateCutDimensions, dimensionInputSchema, validDimensions,
} from '@warehouse-os/wood-engine';

const fixtures = require('../../../../packages/wood-engine/test/dimensions.json') as Array<{
  name: string;
  input: unknown;
  cutDims: { widthMm: number; heightMm: number };
}>;

describe('wood-engine CommonJS dimensions', () => {
  it.each(fixtures)('$name', ({ input, cutDims }) => {
    const result = calculateCutDimensions(dimensionInputSchema.parse(input));
    expect(result.status).toBe('OK');
    expect(result.cutDims).toEqual(cutDims);
    expect(validDimensions(cutDims)).toBe(true);
  });
});
