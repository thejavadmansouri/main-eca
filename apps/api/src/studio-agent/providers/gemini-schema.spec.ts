import { STUDIO_TOOL_DEFINITIONS } from '@warehouse-os/studio-agent-core';
import { GENERAL_TOOL_DEFINITIONS } from '../quick-answers/general-tools';
import { cleanGeminiSchema } from './gemini.provider';

const ALLOWED_KEYS = new Set([
  'type',
  'format',
  'description',
  'nullable',
  'enum',
  'properties',
  'required',
  'items',
  'minItems',
  'maxItems',
  'minimum',
  'maximum',
  'minLength',
  'maxLength',
  'pattern',
  'anyOf',
  'title',
  'default',
]);

function assertOnlyAllowedSchemaKeys(node: unknown, path = 'root'): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((item, idx) =>
      assertOnlyAllowedSchemaKeys(item, `${path}[${idx}]`),
    );
    return;
  }
  const obj = node as Record<string, unknown>;
  for (const [k, v] of Object.entries(obj)) {
    if (!ALLOWED_KEYS.has(k)) {
      throw new Error(`Disallowed Gemini schema key "${k}" at ${path}`);
    }
    if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [propName, propSchema] of Object.entries(
        v as Record<string, unknown>,
      )) {
        assertOnlyAllowedSchemaKeys(
          propSchema,
          `${path}.properties.${propName}`,
        );
      }
    } else if (k === 'items') {
      assertOnlyAllowedSchemaKeys(v, `${path}.items`);
    } else if (k === 'anyOf') {
      assertOnlyAllowedSchemaKeys(v, `${path}.anyOf`);
    }
  }
}

describe('cleanGeminiSchema', () => {
  it('converts exclusiveMinimum/exclusiveMaximum to minimum/maximum and strips unsupported keys', () => {
    const cleaned = cleanGeminiSchema({
      type: 'number',
      exclusiveMinimum: 0,
      exclusiveMaximum: 100,
      additionalProperties: false,
      $schema: 'https://json-schema.org/draft/2020-12/schema',
    });

    expect(cleaned).toEqual({
      type: 'number',
      minimum: 0,
      maximum: 100,
    });
  });

  it('merges nullable anyOf single-type union while preserving parent description', () => {
    const cleaned = cleanGeminiSchema({
      anyOf: [{ type: 'string' }, { type: 'null' }],
      description: 'x',
    });

    expect(cleaned).toEqual({
      type: 'string',
      nullable: true,
      description: 'x',
    });
  });

  it('sanitizes all STUDIO_TOOL_DEFINITIONS and GENERAL_TOOL_DEFINITIONS to Gemini-allowed keys only', () => {
    const allTools = [
      ...STUDIO_TOOL_DEFINITIONS.map((t) => ({
        name: t.name,
        parameters: t.jsonSchema,
      })),
      ...GENERAL_TOOL_DEFINITIONS.map((t) => ({
        name: t.name,
        parameters: t.parameters,
      })),
    ];

    expect(allTools.length).toBeGreaterThanOrEqual(13);

    for (const tool of allTools) {
      const cleaned = cleanGeminiSchema(tool.parameters);
      assertOnlyAllowedSchemaKeys(cleaned, tool.name);
      const serialized = JSON.stringify(cleaned);
      expect(serialized).not.toContain('exclusiveMinimum');
      expect(serialized).not.toContain('exclusiveMaximum');
      expect(serialized).not.toContain('$schema');
      expect(serialized).not.toContain('additionalProperties');
    }
  });
});
