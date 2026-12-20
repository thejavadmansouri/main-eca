import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveBridgeConfig } from '../bin/kardo-studio-mcp.mjs';

test('resolveBridgeConfig uses defaults and trims env values', () => {
  const def = resolveBridgeConfig({});
  assert.equal(def.url, 'http://localhost:3000/mcp');
  assert.equal(def.token, '');

  const custom = resolveBridgeConfig({
    KARDO_MCP_URL: ' https://kardo.example.com/mcp ',
    KARDO_MCP_TOKEN: ' kardo_pat_abc_123 ',
  });
  assert.equal(custom.url, 'https://kardo.example.com/mcp');
  assert.equal(custom.token, 'kardo_pat_abc_123');
});
