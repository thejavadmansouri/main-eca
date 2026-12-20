import { All, Controller, HttpCode, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import {
  getStudioToolDefinition,
  STUDIO_TOOL_DEFINITIONS,
} from '@warehouse-os/studio-agent-core';
import type { Response } from 'express';
import { Public } from '../../auth/decorators/public.decorator';
import { AgentAccessTokenGuard } from '../agent-token.guard';
import {
  type AuthenticatedRequest,
  extractActorFromRequest,
  extractToolErrorPayload,
} from '../studio-agent.utils';
import { StudioToolsService } from '../studio-tools.service';

@Controller('mcp')
@Public()
@UseGuards(AgentAccessTokenGuard)
@Throttle({ default: { limit: 60, ttl: 60_000 } })
export class McpController {
  constructor(private readonly toolsService: StudioToolsService) {}

  private createMcpServerForRequest(req: AuthenticatedRequest) {
    const server = new Server(
      { name: 'kardo-studio-mcp', version: '0.1.0' },
      { capabilities: { tools: {} } },
    );

    const scopes = new Set<string>(req.agentToken?.scopes ?? []);

    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: STUDIO_TOOL_DEFINITIONS.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.jsonSchema,
      })),
    }));

    server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const toolName = request.params.name;
      const def = getStudioToolDefinition(toolName);
      if (!def) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({ error: `ابزار ناشناخته: ${toolName}` }),
            },
          ],
        };
      }

      if (!scopes.has(def.scope)) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: `دسترسی توکن ناکافی است. این ابزار نیاز به scope "${def.scope}" دارد.`,
              }),
            },
          ],
        };
      }

      try {
        const actor = extractActorFromRequest(req);
        const res = await this.toolsService.executeTool(
          def.name,
          request.params.arguments ?? {},
          actor,
        );
        return {
          content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }],
        };
      } catch (err: unknown) {
        const payload = extractToolErrorPayload(err);
        return {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        };
      }
    });

    return server;
  }

  @All()
  @HttpCode(200)
  async handleMcp(@Req() req: AuthenticatedRequest, @Res() res: Response) {
    const server = this.createMcpServerForRequest(req);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on('close', () => {
      void transport.close().catch(() => {});
      void server.close().catch(() => {});
    });

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  }
}
