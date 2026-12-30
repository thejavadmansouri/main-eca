/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/require-await */
import {
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { STUDIO_TOOL_DEFINITIONS } from '@warehouse-os/studio-agent-core';
import { AgentRunnerService } from './agent-runner.service';
import { AgentTokenService } from './agent-token.service';
import { TelegramChannelAdapter } from './channels/telegram.adapter';
import { StudioAgentChatDto } from './dto/studio-agent.dto';
import { StudioToolsService } from './studio-tools.service';

describe('StudioAgentModule', () => {
  it('exposes only safe draft-level tools and never any production conversion/authorization tools', () => {
    const names = STUDIO_TOOL_DEFINITIONS.map((t) => t.name);
    expect(names).toContain('studio_create_door_draft');
    expect(names).toContain('studio_update_door_draft');
    expect(names).toContain('studio_request_approval');
    for (const name of names) {
      expect(name).not.toMatch(/convert|authorize|production|cnc_approval/i);
    }
  });

  it('accepts long multi-paragraph kitchen design messages over 10,000 characters in StudioAgentChatDto', async () => {
    const longPlan = Array.from(
      { length: 220 },
      (_, i) => `ردیف ${i + 1}: درب شیکر سفید ۴۰×۷۲ سانتی‌متر با رگه عمودی`,
    ).join('\n');
    expect(longPlan.length).toBeGreaterThan(10_000);
    const dto = plainToInstance(StudioAgentChatDto, { message: longPlan });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('creates a valid StudioDraft, rejects revision conflict, and blocks locked drafts', async () => {
    let savedRow: any = null;
    const mockPrisma: any = {
      woodOrderDraft: {
        update: jest.fn(async ({ data }: any) => {
          savedRow = { ...savedRow, ...data };
          return savedRow;
        }),
        findUnique: jest.fn(async () => savedRow),
      },
      studioAgentAuditLog: { create: jest.fn(async () => ({})) },
    };
    const mockWoodService: any = {
      listWoodMaterials: jest.fn(async () => []),
      getWorkshopEngineeringSettings: jest.fn(async () => null),
      createOrderDraft: jest.fn(async (_uid: string, dto: any) => {
        savedRow = {
          id: 'draft-1',
          revision: 1,
          approvalStatus: 'DRAFT',
          deletedAt: null,
          createdById: 'user-1',
          scopeKey: dto.scopeKey,
          title: dto.title,
          projectTitle: dto.projectTitle,
          payload: dto.payload,
        };
        return savedRow;
      }),
      updateOrderDraft: jest.fn(),
    };
    const mockDesignLibrary: any = {
      list: jest.fn(async () => []),
    };

    const tools = new StudioToolsService(
      mockPrisma,
      mockWoodService,
      mockDesignLibrary,
    );
    const actor = { userId: 'user-1', role: Role.ADMIN };

    const created = await tools.executeTool(
      'studio_create_door_draft',
      {
        projectTitle: 'پروژه تست',
        designCode: 'shaker',
        thicknessMm: 18,
        finish: 'POLYURETHANE',
        colorRal: 'RAL 9001',
        items: [{ category: 'DOOR', widthMm: 400, heightMm: 720, quantity: 4 }],
      },
      actor,
    );

    expect(created.data.draftId).toBe('draft-1');
    expect(created.data.revision).toBe(1);
    expect(String(created.data.studioUrl)).toContain('draftId=draft-1');
    expect(mockWoodService.createOrderDraft).toHaveBeenCalledWith(
      actor.userId, expect.objectContaining({ isFreeEntry: true }), true,
    );
    expect(mockPrisma.woodOrderDraft.update).not.toHaveBeenCalled();

    // Revision conflict
    savedRow.revision = 3;
    await expect(
      tools.executeTool(
        'studio_update_door_draft',
        {
          draftId: 'draft-1',
          expectedRevision: 1,
          projectTitle: 'تغییر عنوان',
        },
        actor,
      ),
    ).rejects.toThrow(ConflictException);

    // Locked after approval
    savedRow.approvalStatus = 'CLIENT_APPROVED';
    await expect(
      tools.executeTool(
        'studio_update_door_draft',
        {
          draftId: 'draft-1',
          expectedRevision: 3,
          projectTitle: 'تغییر عنوان',
        },
        actor,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('creates a bespoke Coffee Bar parametric draft and applies live surface volumes via StudioToolsService', async () => {
    let savedRow: any = null;
    const mockPrisma: any = {
      woodOrderDraft: {
        update: jest.fn(async ({ data }: any) => {
          savedRow = { ...savedRow, ...data };
          return savedRow;
        }),
        findUnique: jest.fn(async () => savedRow),
      },
      studioAgentAuditLog: { create: jest.fn(async () => ({})) },
    };
    const mockWoodService: any = {
      listWoodMaterials: jest.fn(async () => []),
      getWorkshopEngineeringSettings: jest.fn(async () => null),
      createOrderDraft: jest.fn(async (_uid: string, dto: any) => {
        savedRow = {
          id: 'cb-draft-1',
          revision: 1,
          approvalStatus: 'DRAFT',
          deletedAt: null,
          createdById: 'user-1',
          scopeKey: dto.scopeKey,
          title: dto.title,
          projectTitle: dto.projectTitle,
          customerId: null,
          customerName: null,
          customerPhone: null,
          payload: dto.payload,
        };
        return savedRow;
      }),
      updateOrderDraft: jest.fn(async (_id: string, _uid: string, dto: any) => {
        savedRow = {
          ...savedRow,
          revision: Number(savedRow.revision) + 1,
          title: dto.title,
          projectTitle: dto.projectTitle,
          payload: dto.payload,
        };
        return savedRow;
      }),
    };
    const tools = new StudioToolsService(mockPrisma, mockWoodService, {
      list: jest.fn(async () => []),
    } as any);
    const actor = { userId: 'user-1', role: Role.ADMIN };

    const created = await tools.executeTool(
      'studio_create_parametric_furniture',
      {
        projectTitle: 'کافی‌بار اختصاصی تست',
        subKind: 'COFFEE_BAR',
        totalLengthMm: 900,
        totalDepthMm: 500,
        totalHeightMm: 2000,
        plinthHeightMm: 0,
        topStyle: { kind: 'ARCH', fasciaHeightMm: 300, ribCount: 4 },
        back: {
          mode: 'INSET',
          thicknessMm: 18,
          finish: 'WOOD_VENEER',
          exteriorVisible: true,
        },
        stemwareRacks: [
          { id: 'sw1', mode: 'INDEPENDENT_PART', yMm: 1450, railCount: 4 },
        ],
      },
      actor,
    );

    expect(created.data.draftId).toBe('cb-draft-1');
    expect(created.data.revision).toBe(1);
    expect(created.draftChanged?.draftId).toBe('cb-draft-1');

    const withVol = await tools.executeTool(
      'studio_edit_surface_volumes',
      {
        draftId: 'cb-draft-1',
        expectedRevision: 1,
        partKey: 'back-panel',
        face: 'FRONT',
        action: 'ADD',
        positiveVolumes: [
          {
            kind: 'POSITIVE_SLATS',
            orientation: 'VERTICAL',
            slatWidthMm: 24,
            gapMm: 16,
          },
        ],
        negativeFeatures: [
          { kind: 'CIRCULAR_HOLE', xMm: 200, yMm: 200, diameterMm: 60 },
        ],
      },
      actor,
    );

    expect(withVol.data.revision).toBe(2);
    expect(withVol.draftChanged?.revision).toBe(2);
    expect((withVol.data.summary as any).dfmBlockingCount).toBe(0);
  });

  it('creates a CAPSULE_ISLAND composite project draft via studio_create_composite_project', async () => {
    let savedRow: any = null;
    const mockPrisma: any = {
      studioAgentAuditLog: { create: jest.fn(async () => ({})) },
      woodOrderDraft: {
        update: jest.fn(async ({ data }: any) => {
          savedRow = { ...savedRow, ...data };
          return savedRow;
        }),
      },
    };
    const mockWoodService: any = {
      listWoodMaterials: jest.fn(async () => []),
      getWorkshopEngineeringSettings: jest.fn(async () => null),
      createOrderDraft: jest.fn(async (_uid: string, dto: any) => {
        savedRow = {
          id: 'comp-draft-1',
          revision: 1,
          approvalStatus: 'DRAFT',
          deletedAt: null,
          createdById: 'user-1',
          title: dto.title,
          projectTitle: dto.projectTitle,
          customerId: null,
          customerName: null,
          customerPhone: null,
          payload: dto.payload,
        };
        return savedRow;
      }),
    };
    const tools = new StudioToolsService(mockPrisma, mockWoodService, {
      list: jest.fn(async () => []),
    } as any);
    const actor = { userId: 'user-1', role: Role.ADMIN };

    const created = await tools.executeTool(
      'studio_create_composite_project',
      {
        projectTitle: 'جزیره کپسولی API',
        materialId: 'mdf_18_standard',
        layoutMode: 'CAPSULE_ISLAND',
        subItems: [
          {
            subItemId: 'col-left',
            label: 'سرستون چپ',
            kind: 'COLUMN',
            columnConfig: {
              variant: 'RECT_FILLETED',
              widthMm: 450,
              depthMm: 900,
              heightMm: 900,
              thicknessMm: 18,
              cornerRadiusMm: 440,
              roundedSide: 'LEFT',
              fluted: true,
            },
          },
          {
            subItemId: 'island-core',
            label: 'بدنه جزیره',
            kind: 'PARAMETRIC_ASSEMBLY',
            parametricConfig: {
              subKind: 'ISLAND',
              totalLengthMm: 1600,
              totalDepthMm: 900,
              totalHeightMm: 900,
            },
          },
          {
            subItemId: 'col-right',
            label: 'سرستون راست',
            kind: 'COLUMN',
            columnConfig: {
              variant: 'RECT_FILLETED',
              widthMm: 450,
              depthMm: 900,
              heightMm: 900,
              thicknessMm: 18,
              cornerRadiusMm: 440,
              roundedSide: 'RIGHT',
              fluted: true,
            },
          },
        ],
      },
      actor,
    );

    expect(created.data.draftId).toBe('comp-draft-1');
    expect((created.data.summary as any).dfmBlockingCount).toBe(0);
    expect(savedRow.payload.studioDraft.rows[0].kind).toBe('COMPOSITE_PROJECT');
    expect(savedRow.payload.studioDraft.rows[0].spec.subItems).toHaveLength(3);
  });

  it('strips internal pricing fields in getPublicApprovalByToken', async () => {
    const mockPrisma: any = {
      woodOrderDraft: {
        findUnique: jest.fn(async () => ({
          id: 'draft-pub',
          title: 'درب مشتری',
          projectTitle: 'درب مشتری',
          customerName: 'آقای رضایی',
          partsCount: 2,
          revision: 2,
          deletedAt: null,
          approvalStatus: 'PENDING_APPROVAL',
          approvalTokenExpiresAt: new Date(Date.now() + 60_000),
          clientApprovedName: null,
          clientApprovedAt: null,
          clientNote: null,
          managerApprovedAt: null,
          updatedAt: new Date(),
          payload: {
            internalCost: 999999,
            purchaseCost: 500000,
            wholesaleCost: 700000,
            studioDraft: {
              draftVersion: 2,
              orderId: 'agent-pub',
              projectDefaults: {},
              rows: [],
            },
          },
        })),
      },
    };
    const tools = new StudioToolsService(mockPrisma, {} as any, {} as any);
    const res = await tools.getPublicApprovalByToken('raw-secret-token');
    expect(res.draftId).toBe('draft-pub');
    expect((res as any).internalCost).toBeUndefined();
    expect((res as any).purchaseCost).toBeUndefined();
    expect((res as any).wholesaleCost).toBeUndefined();
  });

  it('rejects revoked or expired AgentAccessTokens', async () => {
    const mockPrisma: any = {
      agentAccessToken: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            id: 't1',
            revokedAt: new Date(),
            expiresAt: null,
            user: {
              id: 'u1',
              username: 'a',
              fullName: 'A',
              role: Role.ADMIN,
              isActive: true,
            },
          })
          .mockResolvedValueOnce({
            id: 't2',
            revokedAt: null,
            expiresAt: new Date(Date.now() - 10_000),
            user: {
              id: 'u1',
              username: 'a',
              fullName: 'A',
              role: Role.ADMIN,
              isActive: true,
            },
          }),
      },
    };
    const service = new AgentTokenService(mockPrisma);
    await expect(service.verifyRawToken('kardo_pat_abc_123')).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(service.verifyRawToken('kardo_pat_abc_456')).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('returns 404 for Telegram webhook when TELEGRAM_BOT_ENABLED is not true', async () => {
    const prev = process.env.TELEGRAM_BOT_ENABLED;
    process.env.TELEGRAM_BOT_ENABLED = 'false';
    try {
      const adapter = new TelegramChannelAdapter(
        {} as any,
        {} as AgentRunnerService,
      );
      await expect(
        adapter.handleInbound({ message: { text: 'سلام' } }),
      ).rejects.toThrow(NotFoundException);
    } finally {
      if (prev === undefined) delete process.env.TELEGRAM_BOT_ENABLED;
      else process.env.TELEGRAM_BOT_ENABLED = prev;
    }
  });
});
