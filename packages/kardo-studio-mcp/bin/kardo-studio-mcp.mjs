#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

export function resolveBridgeConfig(env = process.env) {
  const url = (env.KARDO_MCP_URL || 'http://localhost:3000/mcp').trim();
  const token = (env.KARDO_MCP_TOKEN || '').trim();
  return { url, token };
}

export async function startBridge(env = process.env) {
  const { url, token } = resolveBridgeConfig(env);
  if (!token) {
    process.stderr.write(
      '[kardo-studio-mcp] هشدار: KARDO_MCP_TOKEN تنظیم نشده است. در صورت فعال بودن احراز هویت سرور، درخواست‌ها با خطای 401 رد می‌شوند.\n',
    );
  }

  const remoteTransport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    },
  });

  const client = new Client(
    { name: 'kardo-studio-mcp-bridge', version: '0.1.0' },
    { capabilities: {} },
  );

  await client.connect(remoteTransport);

  const server = new Server(
    { name: 'kardo-studio-mcp', version: '0.1.0' },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async (req) => {
    return client.listTools(req.params);
  });

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    return client.callTool(req.params);
  });

  const stdioTransport = new StdioServerTransport();
  await server.connect(stdioTransport);

  const shutdown = async () => {
    try {
      await server.close();
      await client.close();
    } catch {
      // ignore cleanup errors
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

// Run only when executed directly as CLI
const isDirect =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isDirect) {
  startBridge().catch((err) => {
    process.stderr.write(`[kardo-studio-mcp] Fatal error: ${err?.stack || err}\n`);
    process.exit(1);
  });
}
