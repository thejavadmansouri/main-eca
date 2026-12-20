/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { json } from 'express';
import supertest from 'supertest';
import { AgentAccessTokenGuard } from './agent-token.guard';
import { AgentTokenService } from './agent-token.service';
import { McpController } from './mcp/mcp.controller';
import { StudioToolsService } from './studio-tools.service';

function parseMcpResponseBody(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed) as Record<string, unknown>;
  }
  const dataLines = trimmed
    .split(/\r?\n/)
    .filter((l) => l.startsWith('data:'))
    .map((l) => l.slice(5).trim())
    .filter(Boolean);
  const last = dataLines[dataLines.length - 1] ?? '{}';
  return JSON.parse(last) as Record<string, unknown>;
}

describe('McpController (Streamable HTTP runtime integration)', () => {
  it('handles initialize, tools/list (11 tools), tools/call, scope enforcement, and missing auth (401)', async () => {
    const executeTool = jest.fn().mockResolvedValue({
      tool: 'studio_list_designs',
      data: { designs: [{ code: 'shaker', nameFa: 'شیکر' }] },
    });

    const verifyRawToken = jest.fn((raw: string) => {
      if (raw === 'kardo_pat_readonly_secret') {
        return Promise.resolve({
          tokenId: 'tok-ro',
          userId: 'u1',
          scopes: ['studio:read'],
          user: {
            id: 'u1',
            userId: 'u1',
            username: 'ro',
            fullName: 'ReadOnly',
            role: Role.STAFF,
          },
        });
      }
      return Promise.resolve({
        tokenId: 'tok-rw',
        userId: 'u1',
        scopes: ['studio:read', 'studio:write'],
        user: {
          id: 'u1',
          userId: 'u1',
          username: 'admin',
          fullName: 'Admin',
          role: Role.ADMIN,
        },
      });
    });

    const moduleRef = await Test.createTestingModule({
      controllers: [McpController],
      providers: [
        { provide: StudioToolsService, useValue: { executeTool } },
        { provide: AgentTokenService, useValue: { verifyRawToken } },
        AgentAccessTokenGuard,
      ],
    }).compile();

    const app = moduleRef.createNestApplication();
    app.use(json());
    await app.init();

    const server = app.getHttpServer();

    try {
      // 5. Missing Authorization -> 401
      await supertest(server)
        .post('/mcp')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({ jsonrpc: '2.0', id: 0, method: 'tools/list', params: {} })
        .expect(401);

      // 1. initialize -> 200
      const initRes = await supertest(server)
        .post('/mcp')
        .set('Authorization', 'Bearer kardo_pat_rw_secret')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'jest-mcp-client', version: '1.0.0' },
          },
        })
        .expect(200);
      const initBody = parseMcpResponseBody(initRes.text);
      expect(initBody.result).toBeDefined();

      // 2. tools/list -> 11 tools
      const listRes = await supertest(server)
        .post('/mcp')
        .set('Authorization', 'Bearer kardo_pat_rw_secret')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })
        .expect(200);
      const listBody = parseMcpResponseBody(listRes.text);
      const tools = ((listBody.result as any)?.tools ?? []) as Array<{
        name: string;
      }>;
      expect(tools).toHaveLength(12);
      const toolNames = tools.map((t) => t.name);
      expect(toolNames).toContain('studio_create_door_draft');
      expect(toolNames).toContain('studio_create_parametric_furniture');
      expect(toolNames).toContain('studio_update_parametric_furniture');
      expect(toolNames).toContain('studio_create_composite_project');
      expect(toolNames).toContain('studio_edit_surface_volumes');
      for (const t of tools) {
        expect(t.name.startsWith('erp_')).toBe(false);
        expect(t.name).not.toMatch(/convert|authorize|production/i);
      }

      // 3. tools/call studio_list_designs -> calls executeTool
      const callRes = await supertest(server)
        .post('/mcp')
        .set('Authorization', 'Bearer kardo_pat_rw_secret')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: { name: 'studio_list_designs', arguments: { query: 'شیکر' } },
        })
        .expect(200);
      const callBody = parseMcpResponseBody(callRes.text);
      expect((callBody.result as any)?.isError).not.toBe(true);
      expect(executeTool).toHaveBeenCalledWith(
        'studio_list_designs',
        { query: 'شیکر' },
        expect.objectContaining({ userId: 'u1', role: Role.ADMIN }),
      );

      // 4. studio:read token calling write tool studio_create_door_draft -> isError: true
      const deniedRes = await supertest(server)
        .post('/mcp')
        .set('Authorization', 'Bearer kardo_pat_readonly_secret')
        .set('Content-Type', 'application/json')
        .set('Accept', 'application/json, text/event-stream')
        .send({
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: { name: 'studio_create_door_draft', arguments: {} },
        })
        .expect(200);
      const deniedBody = parseMcpResponseBody(deniedRes.text);
      expect((deniedBody.result as any)?.isError).toBe(true);
    } finally {
      await app.close();
    }
  });
});
