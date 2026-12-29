import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import {
  applyDoorPatch,
  applyParametricFurniturePatch,
  applySurfaceVolumesPatch,
  buildCompositeProjectDraft,
  buildParametricFurnitureDraft,
  buildStudioDraftFromSpec,
  BUILTIN_DOOR_DESIGNS,
  BUILTIN_RAL_COLORS,
  createCompositeProjectInputSchema,
  createDoorDraftInputSchema,
  createParametricFurnitureInputSchema,
  editSurfaceVolumesInputSchema,
  getDraftInputSchema,
  listDesignsInputSchema,
  listMaterialsInputSchema,
  requestApprovalInputSchema,
  searchCustomersInputSchema,
  StudioCatalogContext,
  StudioToolName,
  summarizeCompiledDraft,
  updateDoorDraftInputSchema,
  updateParametricFurnitureInputSchema,
  validateAndEstimateInputSchema,
} from '@warehouse-os/studio-agent-core';
import {
  compileStudioDraftToOrderPlan,
  initialWorkshopStandards,
  KARDO_BUILT_IN_SAMPLES,
  resolveCabinetCalcSettings,
  type StudioDraft,
  studioDraftSchema,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import { DesignLibraryService } from '../design-library/design-library.service';
import { PrismaService } from '../prisma/prisma.service';
import { WoodIndustryService } from '../wood-industry/wood-industry.service';

export interface StudioToolActor {
  userId: string;
  role: string;
  username?: string;
  fullName?: string;
}

export interface StudioToolExecutionResult {
  tool: StudioToolName;
  data: Record<string, unknown>;
  draftChanged?: {
    draftId: string;
    revision: number;
    studioUrl: string;
    approvalStatus: string;
  };
}

interface RawDesignRecord {
  code?: unknown;
  nameFa?: unknown;
  family?: unknown;
  style?: unknown;
  description?: unknown;
  spec?: unknown;
  params?: unknown;
  defaults?: unknown;
}

interface RawMaterialRecord {
  id?: unknown;
  code?: unknown;
  nameFa?: unknown;
  materialKind?: unknown;
  nominalThicknessMm?: unknown;
  colorCode?: unknown;
  defaultGrain?: unknown;
  product?: { inventorySummary?: { totalQuantity?: number } | null } | null;
}

interface RawWorkshopSettingsResponse {
  active?: {
    settingsJson?: unknown;
    standards?: unknown;
  } | null;
}

const APPROVAL_LOCKED_STATUSES = new Set([
  'CLIENT_APPROVED',
  'MANAGER_APPROVED',
]);

function approvalWriteFailed(error: unknown): never {
  if ((error as { code?: string } | null)?.code === 'P2025') {
    throw new ConflictException('نسخه یا وضعیت تأیید تغییر کرده است. طرح را دوباره باز کنید.');
  }
  throw error;
}

function approvalWhere(
  row: { id: string; revision: number; approvalStatus: string; updatedAt: Date },
  expectedRevision?: number,
) {
  if (expectedRevision !== undefined && expectedRevision !== row.revision) {
    throw new ConflictException('نسخه نمایش داده شده قدیمی است. طرح را دوباره باز کنید.');
  }
  return {
    id: row.id, revision: row.revision, approvalStatus: row.approvalStatus,
    updatedAt: row.updatedAt, deletedAt: null, convertedOrderId: null, isAutoSave: false,
  };
}

function hashApprovalToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

function stripInternalPricingFromPayload(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const clone: Record<string, unknown> = { ...payload };
  delete clone.internalCost;
  delete clone.purchaseCost;
  delete clone.wholesaleCost;
  return clone;
}

@Injectable()
export class StudioToolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly woodService: WoodIndustryService,
    private readonly designLibrary: DesignLibraryService,
  ) {}

  getWebPublicUrl(): string {
    return (process.env.WEB_PUBLIC_URL || 'http://localhost:3001').replace(
      /\/+$/,
      '',
    );
  }

  buildStudioDraftUrl(draftId: string): string {
    return `${this.getWebPublicUrl()}/admin/wood-industry/studio-preview?draftId=${encodeURIComponent(draftId)}`;
  }

  buildClientApprovalUrl(rawToken: string): string {
    return `${this.getWebPublicUrl()}/portal/studio-approval/${encodeURIComponent(rawToken)}`;
  }

  private assertDesignerOrManager(actor: StudioToolActor): void {
    const allowed = new Set<string>([
      Role.ADMIN,
      Role.MANAGER,
      Role.STAFF,
      Role.SALES,
    ]);
    if (!allowed.has(String(actor.role ?? '').toUpperCase())) {
      throw new ForbiddenException(
        'نقش کاربری شما اجازه دسترسی به ابزارهای استودیو را ندارد.',
      );
    }
  }

  private async loadCatalogContext(): Promise<StudioCatalogContext> {
    const [designsRaw, materialsRaw, settingsRes] = await Promise.all([
      this.designLibrary.list({}).catch(() => [] as RawDesignRecord[]),
      this.woodService
        .listWoodMaterials({})
        .catch(() => [] as RawMaterialRecord[]),
      this.woodService.getWorkshopEngineeringSettings().catch(() => null),
    ]);

    const materialsContainer = materialsRaw as
      RawMaterialRecord[] | { items?: RawMaterialRecord[] };
    const materialsList: RawMaterialRecord[] = Array.isArray(materialsContainer)
      ? materialsContainer
      : Array.isArray(materialsContainer?.items)
        ? materialsContainer.items
        : [];

    const activeSettings = (settingsRes as RawWorkshopSettingsResponse | null)
      ?.active;
    const workshopStandards =
      (activeSettings?.settingsJson as WorkshopStandards | undefined) ??
      (activeSettings?.standards as WorkshopStandards | undefined) ??
      initialWorkshopStandards();

    const designsArr: RawDesignRecord[] = Array.isArray(designsRaw)
      ? (designsRaw as RawDesignRecord[])
      : [];

    return {
      designs: designsArr.map((d) => ({
        code: typeof d.code === 'string' ? d.code : '',
        nameFa: typeof d.nameFa === 'string' ? d.nameFa : '',
        family: typeof d.family === 'string' ? d.family : undefined,
        style: typeof d.style === 'string' ? d.style : undefined,
        spec:
          d.spec && typeof d.spec === 'object'
            ? (d.spec as Record<string, unknown>)
            : null,
        params:
          d.params && typeof d.params === 'object'
            ? (d.params as Record<string, unknown>)
            : null,
        defaults:
          d.defaults && typeof d.defaults === 'object'
            ? (d.defaults as Record<string, unknown>)
            : null,
      })),
      materials: materialsList.map((m) => ({
        id: typeof m.id === 'string' ? m.id : undefined,
        code: typeof m.code === 'string' ? m.code : '',
        nameFa: typeof m.nameFa === 'string' ? m.nameFa : '',
        nominalThicknessMm:
          typeof m.nominalThicknessMm === 'number'
            ? m.nominalThicknessMm
            : undefined,
        colorCode: typeof m.colorCode === 'string' ? m.colorCode : null,
        grainDirection:
          m.defaultGrain === 'LENGTHWISE' || m.defaultGrain === 'WIDTHWISE'
            ? m.defaultGrain
            : 'NONE',
      })),
      workshopStandards,
    };
  }

  private extractStudioDraftFromRow(row: {
    id: string;
    title: string;
    projectTitle: string | null;
    payload: unknown;
  }): StudioDraft | null {
    const payload = (row.payload ?? {}) as Record<string, unknown>;
    const rawDraft =
      payload.studioDraft ?? payload.doorFacadeStudioDraft ?? payload.draft;
    if (!rawDraft || typeof rawDraft !== 'object') return null;
    const parsed = studioDraftSchema.safeParse(rawDraft);
    if (parsed.success) return parsed.data;
    return null;
  }

  private async loadEditableDraftOrThrow(
    draftId: string,
    expectedRevision: number,
  ) {
    const row = await this.prisma.woodOrderDraft.findUnique({
      where: { id: draftId },
      select: {
        id: true,
        title: true,
        projectTitle: true,
        customerId: true,
        customerName: true,
        customerPhone: true,
        revision: true,
        deletedAt: true,
        createdById: true,
        approvalStatus: true,
        scopeKey: true,
        payload: true,
      },
    });
    if (!row || row.deletedAt) {
      throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
    }
    if (APPROVAL_LOCKED_STATUSES.has(row.approvalStatus)) {
      throw new ConflictException({
        code: 'DRAFT_LOCKED',
        message:
          'این پیش‌نویس تأیید و قفل شده است. برای تغییر، ابتدا مدیر باید داخل استودیو قفل را بازگشایی کند.',
        approvalStatus: row.approvalStatus,
      });
    }
    if (row.revision !== expectedRevision) {
      throw new ConflictException({
        code: 'REVISION_CONFLICT',
        message: `نسخه پیش‌نویس تغییر کرده است (نسخه سرور: ${row.revision}، نسخه درخواستی: ${expectedRevision}). ابتدا با studio_get_draft نسخه جدید را بخوانید.`,
        serverRevision: row.revision,
      });
    }
    const existingDraft = this.extractStudioDraftFromRow(row);
    if (!existingDraft) {
      throw new BadRequestException(
        'ساختار StudioDraft در این پیش‌نویس یافت نشد.',
      );
    }
    return { row, existingDraft };
  }

  private async persistPatchedDraft(params: {
    toolName: StudioToolName;
    row: {
      id: string;
      title: string;
      projectTitle: string | null;
      customerId: string | null;
      customerName: string | null;
      customerPhone: string | null;
      revision: number;
      approvalStatus: string;
      scopeKey: string;
      payload: unknown;
    };
    nextDraft: StudioDraft;
    expectedRevision: number;
    actor: StudioToolActor;
    changeSummaryFa: string[];
    extraData?: Record<string, unknown>;
    customerOverride?: {
      customerId?: string;
      customerName?: string;
      customerPhone?: string;
    };
  }): Promise<{
    draftId: string;
    revisionBefore: number;
    revisionAfter: number;
    toolResult: StudioToolExecutionResult;
  }> {
    const {
      toolName,
      row,
      nextDraft,
      expectedRevision,
      actor,
      changeSummaryFa,
      extraData,
      customerOverride,
    } = params;
    const plan = compileStudioDraftToOrderPlan(nextDraft, {
      orderId: nextDraft.orderId ?? row.id,
      revision: row.revision + 1,
    });
    const summary = summarizeCompiledDraft(nextDraft, plan);
    const prevPayload =
      row.payload && typeof row.payload === 'object'
        ? (row.payload as Record<string, unknown>)
        : {};

    const updated = await this.woodService.updateOrderDraft(
      row.id,
      actor.userId,
      {
        title: nextDraft.projectTitle ?? row.title,
        projectTitle: nextDraft.projectTitle ?? row.projectTitle ?? row.title,
        customerId: customerOverride?.customerId ?? row.customerId ?? undefined,
        customerName:
          customerOverride?.customerName ?? row.customerName ?? undefined,
        customerPhone:
          customerOverride?.customerPhone ?? row.customerPhone ?? undefined,
        partsCount: summary.totalQuantity,
        scopeKey: row.scopeKey,
        isFreeEntry: true,
        expectedRevision,
        payload: {
          ...prevPayload,
          studioDraft: nextDraft,
          doorFacadeStudioDraft: nextDraft,
          isFreeEntry: true,
        },
      },
      actor,
    );

    // updateOrderDraft invalidates pending approvals atomically.
    const nextApprovalStatus = 'DRAFT';

    const revisionAfter = Number(updated.revision ?? row.revision + 1);
    const studioUrl = this.buildStudioDraftUrl(row.id);

    return {
      draftId: row.id,
      revisionBefore: row.revision,
      revisionAfter,
      toolResult: {
        tool: toolName,
        data: {
          draftId: row.id,
          revision: revisionAfter,
          approvalStatus: nextApprovalStatus,
          changeSummaryFa,
          studioUrl,
          summary,
          ...(extraData ?? {}),
        },
        draftChanged: {
          draftId: row.id,
          revision: revisionAfter,
          studioUrl,
          approvalStatus: nextApprovalStatus,
        },
      },
    };
  }

  private async writeAuditLog(params: {
    sessionId?: string;
    userId: string;
    tool: StudioToolName;
    input: unknown;
    resultSummary: unknown;
    draftId?: string;
    revisionBefore?: number;
    revisionAfter?: number;
  }): Promise<void> {
    try {
      await this.prisma.studioAgentAuditLog.create({
        data: {
          sessionId: params.sessionId ?? null,
          userId: params.userId,
          tool: params.tool,
          input: params.input ?? {},
          resultSummary: params.resultSummary ?? {},
          draftId: params.draftId ?? null,
          revisionBefore: params.revisionBefore ?? null,
          revisionAfter: params.revisionAfter ?? null,
        },
      });
    } catch {
      // Audit logging must not crash tool execution if DB fails mid-flight
    }
  }

  async executeTool(
    toolName: StudioToolName,
    rawArgs: unknown,
    actor: StudioToolActor,
    sessionId?: string,
  ): Promise<StudioToolExecutionResult> {
    this.assertDesignerOrManager(actor);

    let result: StudioToolExecutionResult;
    let draftId: string | undefined;
    let revisionBefore: number | undefined;
    let revisionAfter: number | undefined;

    switch (toolName) {
      case 'studio_list_designs': {
        const input = listDesignsInputSchema.parse(rawArgs ?? {});
        const dbDesigns = await this.designLibrary
          .list({ family: input.family, q: input.query })
          .catch(() => []);
        const qLower = (input.query ?? '').trim().toLowerCase();

        const builtin = BUILTIN_DOOR_DESIGNS.filter(
          (b) =>
            !qLower ||
            b.nameFa.toLowerCase().includes(qLower) ||
            b.code.toLowerCase().includes(qLower) ||
            b.aliases.some((a) => a.toLowerCase().includes(qLower)),
        ).map((b) => ({
          code: b.code,
          nameFa: b.nameFa,
          family: b.family,
          source: 'STUDIO_BUILTIN',
          description: b.description,
        }));

        const samples = KARDO_BUILT_IN_SAMPLES.filter(
          (s) =>
            s.displayCategory === 'FLAT_DOOR_FACADE' ||
            s.displayCategory === 'ASYMMETRIC_PANEL',
        )
          .filter(
            (s) =>
              !qLower ||
              s.code.toLowerCase().includes(qLower) ||
              s.nameFa.toLowerCase().includes(qLower) ||
              s.tags.some((t) => t.toLowerCase().includes(qLower)),
          )
          .map((s) => ({
            code: s.code,
            nameFa: s.nameFa,
            family: s.templateType,
            source: 'KARDO_SAMPLE',
            dimensionsSummaryMm: s.dimensionsSummaryMm,
            description: s.descriptionFa,
          }));

        const catalogDesigns = (
          Array.isArray(dbDesigns) ? (dbDesigns as RawDesignRecord[]) : []
        ).map((d) => ({
          code: typeof d.code === 'string' ? d.code : '',
          nameFa: typeof d.nameFa === 'string' ? d.nameFa : '',
          family: typeof d.family === 'string' ? d.family : undefined,
          style: typeof d.style === 'string' ? d.style : undefined,
          source: 'DESIGN_LIBRARY',
          description: typeof d.description === 'string' ? d.description : null,
        }));

        result = {
          tool: toolName,
          data: {
            designs: [...builtin, ...catalogDesigns, ...samples],
          },
        };
        break;
      }

      case 'studio_list_materials': {
        const input = listMaterialsInputSchema.parse(rawArgs ?? {});
        const catalog = await this.loadCatalogContext();
        const qLower = (input.query ?? '').trim().toLowerCase();

        const rawList = await this.woodService
          .listWoodMaterials({
            search: input.query || undefined,
          })
          .catch(() => [] as RawMaterialRecord[]);
        const materialsArr: RawMaterialRecord[] = Array.isArray(rawList)
          ? rawList
          : [];

        const materials = materialsArr.map((m) => ({
          code: typeof m.code === 'string' ? m.code : '',
          nameFa: typeof m.nameFa === 'string' ? m.nameFa : '',
          materialKind:
            typeof m.materialKind === 'string' ? m.materialKind : 'MDF',
          nominalThicknessMm:
            typeof m.nominalThicknessMm === 'number'
              ? m.nominalThicknessMm
              : 18,
          colorCode: typeof m.colorCode === 'string' ? m.colorCode : null,
          stockQuantity: m.product?.inventorySummary?.totalQuantity ?? null,
        }));

        const fallbackMaterials =
          materials.length > 0
            ? materials
            : [
                {
                  code: 'mdf_raw_18',
                  nameFa: 'ام‌دی‌اف خام ۱۸ میل',
                  materialKind: 'MDF',
                  nominalThicknessMm: 18,
                  colorCode: null,
                  stockQuantity: null,
                },
                {
                  code: 'raw_mdf_16',
                  nameFa: 'ام‌دی‌اف خام ۱۶ میل',
                  materialKind: 'MDF',
                  nominalThicknessMm: 16,
                  colorCode: null,
                  stockQuantity: null,
                },
              ];

        const ralColors = BUILTIN_RAL_COLORS.filter(
          (r) =>
            !qLower ||
            r.code.toLowerCase().includes(qLower) ||
            r.nameFa.toLowerCase().includes(qLower),
        );

        result = {
          tool: toolName,
          data: {
            materials: fallbackMaterials,
            ralColors,
            finishes: [
              {
                code: 'POLYURETHANE',
                nameFa: 'پلی‌اورتان (رنگ پوششی مات/براق)',
              },
              { code: 'MEMBRANE', nameFa: 'وکیوم / ممبران (PVC)' },
              { code: 'HIGHGLOSS', nameFa: 'های‌گلاس' },
              { code: 'VENEER', nameFa: 'روکش چوب طبیعی' },
              { code: 'RAW', nameFa: 'خام / ملامینه آماده' },
            ],
            catalogLoaded: Boolean(catalog.materials?.length),
          },
        };
        break;
      }

      case 'studio_search_customers': {
        const input = searchCustomersInputSchema.parse(rawArgs ?? {});
        const q = input.query.trim();
        const customers = await this.prisma.customer.findMany({
          where: {
            isActive: true,
            OR: [
              { firstName: { contains: q, mode: 'insensitive' } },
              { lastName: { contains: q, mode: 'insensitive' } },
              { phones: { some: { phone: { contains: q } } } },
            ],
          },
          take: 10,
          orderBy: { updatedAt: 'desc' },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phones: {
              select: { phone: true, isPrimary: true },
              orderBy: { isPrimary: 'desc' },
              take: 2,
            },
          },
        });
        result = {
          tool: toolName,
          data: {
            customers: customers.map((c) => ({
              id: c.id,
              fullName:
                `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || c.id,
              phone: c.phones?.[0]?.phone || '',
            })),
          },
        };
        break;
      }

      case 'studio_create_door_draft': {
        const input = createDoorDraftInputSchema.parse(rawArgs ?? {});
        const catalog = await this.loadCatalogContext();
        const projectId = `agent-${randomUUID()}`;
        const studioDraft = buildStudioDraftFromSpec(input, catalog, projectId);
        const plan = compileStudioDraftToOrderPlan(studioDraft, {
          orderId: projectId,
          revision: 1,
        });
        const summary = summarizeCompiledDraft(studioDraft, plan);

        const created = await this.woodService.createOrderDraft(actor.userId, {
          title: input.projectTitle.trim(),
          projectTitle: input.projectTitle.trim(),
          customerId: input.customerId,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          productType: 'CABINET_DOORS',
          partsCount: summary.totalQuantity,
          handoverNote: input.handoverNote,
          currentStep: 2,
          hasCustomerInfo: Boolean(input.customerId || input.customerName),
          hasSpecsInfo: true,
          hasPricingInfo: false,
          isFreeEntry: true,
          scopeKey: `free_entry:${projectId}`,
          payload: {
            studioDraft,
            doorFacadeStudioDraft: studioDraft,
            isFreeEntry: true,
            projectId,
          },
        }, true);

        draftId = created.id;
        revisionAfter = Number(created.revision ?? 1);
        const studioUrl = this.buildStudioDraftUrl(created.id);

        result = {
          tool: toolName,
          data: {
            draftId: created.id,
            revision: revisionAfter,
            approvalStatus: 'DRAFT',
            studioUrl,
            summary,
          },
          draftChanged: {
            draftId: created.id,
            revision: revisionAfter,
            studioUrl,
            approvalStatus: 'DRAFT',
          },
        };
        break;
      }

      case 'studio_get_draft': {
        const input = getDraftInputSchema.parse(rawArgs ?? {});
        const row = await this.prisma.woodOrderDraft.findUnique({
          where: { id: input.draftId },
          select: {
            id: true,
            title: true,
            projectTitle: true,
            customerId: true,
            customerName: true,
            customerPhone: true,
            revision: true,
            deletedAt: true,
            createdById: true,
            approvalStatus: true,
            clientApprovedName: true,
            clientApprovedAt: true,
            clientNote: true,
            managerApprovedAt: true,
            managerNote: true,
            payload: true,
          },
        });
        if (!row || row.deletedAt) {
          throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
        }
        const existingDraft = this.extractStudioDraftFromRow(row);
        let summary: ReturnType<typeof summarizeCompiledDraft> | null = null;
        if (existingDraft && existingDraft.rows.length > 0) {
          const plan = compileStudioDraftToOrderPlan(existingDraft, {
            orderId: existingDraft.orderId ?? row.id,
            revision: row.revision,
          });
          summary = summarizeCompiledDraft(existingDraft, plan);
        }
        draftId = row.id;
        result = {
          tool: toolName,
          data: {
            draftId: row.id,
            revision: row.revision,
            projectTitle: row.projectTitle ?? row.title,
            approvalStatus: row.approvalStatus,
            clientApprovedName: row.clientApprovedName,
            clientApprovedAt: row.clientApprovedAt,
            clientNote: row.clientNote,
            managerApprovedAt: row.managerApprovedAt,
            managerNote: row.managerNote,
            studioUrl: this.buildStudioDraftUrl(row.id),
            summary,
          },
        };
        break;
      }

      case 'studio_update_door_draft': {
        const input = updateDoorDraftInputSchema.parse(rawArgs ?? {});
        const { row, existingDraft } = await this.loadEditableDraftOrThrow(
          input.draftId,
          input.expectedRevision,
        );
        const catalog = await this.loadCatalogContext();
        const { nextDraft, changeSummaryFa } = applyDoorPatch(
          existingDraft,
          input,
          catalog,
        );
        const persisted = await this.persistPatchedDraft({
          toolName,
          row,
          nextDraft,
          expectedRevision: input.expectedRevision,
          actor,
          changeSummaryFa,
          customerOverride: {
            customerId: input.customerId,
            customerName: input.customerName,
            customerPhone: input.customerPhone,
          },
        });
        draftId = persisted.draftId;
        revisionBefore = persisted.revisionBefore;
        revisionAfter = persisted.revisionAfter;
        result = persisted.toolResult;
        break;
      }

      case 'studio_create_parametric_furniture': {
        const input = createParametricFurnitureInputSchema.parse(rawArgs ?? {});
        const catalog = await this.loadCatalogContext();

        if (input.draftId) {
          const existingRow = await this.prisma.woodOrderDraft.findUnique({
            where: { id: input.draftId },
            select: {
              id: true,
              title: true,
              projectTitle: true,
              customerId: true,
              customerName: true,
              customerPhone: true,
              revision: true,
              deletedAt: true,
              createdById: true,
              approvalStatus: true,
              scopeKey: true,
              payload: true,
            },
          });
          if (!existingRow || existingRow.deletedAt) {
            throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
          }
          if (APPROVAL_LOCKED_STATUSES.has(existingRow.approvalStatus)) {
            throw new ConflictException({
              code: 'DRAFT_LOCKED',
              message:
                'این پیش‌نویس تأیید و قفل شده است. برای افزودن یونیت جدید، مدیر باید قفل را بازگشایی کند.',
              approvalStatus: existingRow.approvalStatus,
            });
          }
          const existingDraft =
            this.extractStudioDraftFromRow(existingRow) ?? undefined;
          const nextDraft = buildParametricFurnitureDraft(
            input,
            catalog,
            existingDraft?.orderId ?? existingRow.id,
            existingDraft,
          );
          const persisted = await this.persistPatchedDraft({
            toolName,
            row: existingRow,
            nextDraft,
            expectedRevision: existingRow.revision,
            actor,
            changeSummaryFa: [
              `یونیت پارامتریک «${input.label ?? input.projectTitle}» به پیش‌نویس اضافه شد`,
            ],
            customerOverride: {
              customerId: input.customerId,
              customerName: input.customerName,
              customerPhone: input.customerPhone,
            },
          });
          draftId = persisted.draftId;
          revisionBefore = persisted.revisionBefore;
          revisionAfter = persisted.revisionAfter;
          result = persisted.toolResult;
          break;
        }

        const projectId = `agent-${randomUUID()}`;
        const studioDraft = buildParametricFurnitureDraft(
          input,
          catalog,
          projectId,
        );
        const plan = compileStudioDraftToOrderPlan(studioDraft, {
          orderId: projectId,
          revision: 1,
        });
        const summary = summarizeCompiledDraft(studioDraft, plan);

        const created = await this.woodService.createOrderDraft(actor.userId, {
          title: input.projectTitle.trim(),
          projectTitle: input.projectTitle.trim(),
          customerId: input.customerId,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          productType: 'CABINET_DOORS',
          partsCount: summary.totalQuantity,
          handoverNote: input.handoverNote,
          currentStep: 2,
          hasCustomerInfo: Boolean(input.customerId || input.customerName),
          hasSpecsInfo: true,
          hasPricingInfo: false,
          isFreeEntry: true,
          scopeKey: `free_entry:${projectId}`,
          payload: {
            studioDraft,
            doorFacadeStudioDraft: studioDraft,
            isFreeEntry: true,
            projectId,
          },
        }, true);

        draftId = created.id;
        revisionAfter = Number(created.revision ?? 1);
        const studioUrl = this.buildStudioDraftUrl(created.id);

        result = {
          tool: toolName,
          data: {
            draftId: created.id,
            revision: revisionAfter,
            approvalStatus: 'DRAFT',
            dfmStatus: summary.dfmStatus,
            studioUrl,
            summary,
          },
          draftChanged: {
            draftId: created.id,
            revision: revisionAfter,
            studioUrl,
            approvalStatus: 'DRAFT',
          },
        };
        break;
      }

      case 'studio_update_parametric_furniture': {
        const input = updateParametricFurnitureInputSchema.parse(rawArgs ?? {});
        const { row, existingDraft } = await this.loadEditableDraftOrThrow(
          input.draftId,
          input.expectedRevision,
        );
        const catalog = await this.loadCatalogContext();
        const { nextDraft, changeSummaryFa } = applyParametricFurniturePatch(
          existingDraft,
          input,
          catalog,
        );
        const persisted = await this.persistPatchedDraft({
          toolName,
          row,
          nextDraft,
          expectedRevision: input.expectedRevision,
          actor,
          changeSummaryFa,
        });
        draftId = persisted.draftId;
        revisionBefore = persisted.revisionBefore;
        revisionAfter = persisted.revisionAfter;
        result = persisted.toolResult;
        break;
      }

      case 'studio_edit_surface_volumes': {
        const input = editSurfaceVolumesInputSchema.parse(rawArgs ?? {});
        const { row, existingDraft } = await this.loadEditableDraftOrThrow(
          input.draftId,
          input.expectedRevision,
        );
        const { nextDraft, changeSummaryFa, targetLabel } =
          applySurfaceVolumesPatch(existingDraft, input);
        const persisted = await this.persistPatchedDraft({
          toolName,
          row,
          nextDraft,
          expectedRevision: input.expectedRevision,
          actor,
          changeSummaryFa,
          extraData: { targetLabel },
        });
        draftId = persisted.draftId;
        revisionBefore = persisted.revisionBefore;
        revisionAfter = persisted.revisionAfter;
        result = persisted.toolResult;
        break;
      }

      case 'studio_create_composite_project': {
        const input = createCompositeProjectInputSchema.parse(rawArgs ?? {});
        const catalog = await this.loadCatalogContext();

        if (input.draftId) {
          const existingRow = await this.prisma.woodOrderDraft.findUnique({
            where: { id: input.draftId },
            select: {
              id: true,
              title: true,
              projectTitle: true,
              customerId: true,
              customerName: true,
              customerPhone: true,
              revision: true,
              deletedAt: true,
              createdById: true,
              approvalStatus: true,
              scopeKey: true,
              payload: true,
            },
          });
          if (!existingRow || existingRow.deletedAt) {
            throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
          }
          if (APPROVAL_LOCKED_STATUSES.has(existingRow.approvalStatus)) {
            throw new ConflictException({
              code: 'DRAFT_LOCKED',
              message:
                'این پیش‌نویس تأیید و قفل شده است. برای افزودن پروژه ترکیبی جدید، مدیر باید قفل را بازگشایی کند.',
              approvalStatus: existingRow.approvalStatus,
            });
          }
          const existingDraft =
            this.extractStudioDraftFromRow(existingRow) ?? undefined;
          const nextDraft = buildCompositeProjectDraft(
            input,
            catalog,
            existingDraft?.orderId ?? existingRow.id,
            existingDraft,
          );
          const persisted = await this.persistPatchedDraft({
            toolName,
            row: existingRow,
            nextDraft,
            expectedRevision: existingRow.revision,
            actor,
            changeSummaryFa: [
              `پروژه ترکیبی «${input.label ?? input.projectTitle}» با چیدمان ${input.layoutMode} به پیش‌نویس اضافه شد`,
            ],
            customerOverride: {
              customerId: input.customerId,
              customerName: input.customerName,
              customerPhone: input.customerPhone,
            },
          });
          draftId = persisted.draftId;
          revisionBefore = persisted.revisionBefore;
          revisionAfter = persisted.revisionAfter;
          result = persisted.toolResult;
          break;
        }

        const projectId = `agent-${randomUUID()}`;
        const studioDraft = buildCompositeProjectDraft(
          input,
          catalog,
          projectId,
        );
        const plan = compileStudioDraftToOrderPlan(studioDraft, {
          orderId: projectId,
          revision: 1,
        });
        const summary = summarizeCompiledDraft(studioDraft, plan);

        const created = await this.woodService.createOrderDraft(actor.userId, {
          title: input.projectTitle.trim(),
          projectTitle: input.projectTitle.trim(),
          customerId: input.customerId,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          productType: 'CABINET_DOORS',
          partsCount: summary.totalQuantity,
          handoverNote: input.handoverNote,
          currentStep: 2,
          hasCustomerInfo: Boolean(input.customerId || input.customerName),
          hasSpecsInfo: true,
          hasPricingInfo: false,
          isFreeEntry: true,
          scopeKey: `free_entry:${projectId}`,
          payload: {
            studioDraft,
            doorFacadeStudioDraft: studioDraft,
            isFreeEntry: true,
            projectId,
          },
        }, true);

        draftId = created.id;
        revisionAfter = Number(created.revision ?? 1);
        const studioUrl = this.buildStudioDraftUrl(created.id);

        result = {
          tool: toolName,
          data: {
            draftId: created.id,
            revision: revisionAfter,
            approvalStatus: 'DRAFT',
            dfmStatus: summary.dfmStatus,
            studioUrl,
            summary,
          },
          draftChanged: {
            draftId: created.id,
            revision: revisionAfter,
            studioUrl,
            approvalStatus: 'DRAFT',
          },
        };
        break;
      }

      case 'studio_validate_and_estimate': {
        const input = validateAndEstimateInputSchema.parse(rawArgs ?? {});
        const row = await this.prisma.woodOrderDraft.findUnique({
          where: { id: input.draftId },
          select: {
            id: true,
            title: true,
            projectTitle: true,
            revision: true,
            deletedAt: true,
            payload: true,
          },
        });
        if (!row || row.deletedAt) {
          throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
        }
        const existingDraft = this.extractStudioDraftFromRow(row);
        if (!existingDraft) {
          throw new BadRequestException(
            'ساختار StudioDraft در این پیش‌نویس یافت نشد.',
          );
        }
        const plan = compileStudioDraftToOrderPlan(existingDraft, {
          orderId: existingDraft.orderId ?? row.id,
          revision: row.revision,
        });
        const summary = summarizeCompiledDraft(existingDraft, plan);

        // Estimate approximate 1220x2440 standard sheet count (excluding kerf/nesting details done in UI)
        const stdSheetSqm = 1.22 * 2.44;
        const estimatedSheets = Math.max(
          1,
          Math.ceil((summary.totalAreaSqm * 1.15) / stdSheetSqm),
        );

        draftId = row.id;
        result = {
          tool: toolName,
          data: {
            draftId: row.id,
            revision: row.revision,
            summary,
            estimatedStandardSheets122x244: estimatedSheets,
            note: 'چیدمان دقیق برش (نستینگ) در تب چیدمان و برش داخل استودیو قابل مشاهده است.',
          },
        };
        break;
      }

      case 'studio_request_approval': {
        const input = requestApprovalInputSchema.parse(rawArgs ?? {});
        if (input.mode === 'client') {
          const linkRes = await this.createApprovalLink(input.draftId, actor, {
            note: input.note,
          });
          draftId = input.draftId;
          result = {
            tool: toolName,
            data: {
              mode: 'client',
              ...linkRes,
            },
            draftChanged: {
              draftId: input.draftId,
              revision: linkRes.revision,
              studioUrl: this.buildStudioDraftUrl(input.draftId),
              approvalStatus: linkRes.approvalStatus,
            },
          };
        } else {
          const row = await this.prisma.woodOrderDraft.findUnique({
            where: { id: input.draftId },
            select: {
              id: true,
              revision: true,
              deletedAt: true,
              approvalStatus: true,
              updatedAt: true,
            },
          });
          if (!row || row.deletedAt) {
            throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
          }
          if (APPROVAL_LOCKED_STATUSES.has(row.approvalStatus)) {
            throw new ConflictException(
              'این پیش‌نویس قبلاً توسط مدیر تأیید شده است.',
            );
          }
          await this.prisma.woodOrderDraft.update({
            where: approvalWhere(row),
            data: {
              approvalStatus: 'PENDING_APPROVAL',
              approvalTokenHash: null,
              approvalTokenExpiresAt: null,
              ...(input.note ? { managerNote: input.note } : {}),
            },
          }).catch(approvalWriteFailed);
          draftId = row.id;
          result = {
            tool: toolName,
            data: {
              mode: 'manager',
              draftId: row.id,
              revision: row.revision,
              approvalStatus: 'PENDING_APPROVAL',
              studioUrl: this.buildStudioDraftUrl(row.id),
            },
            draftChanged: {
              draftId: row.id,
              revision: row.revision,
              studioUrl: this.buildStudioDraftUrl(row.id),
              approvalStatus: 'PENDING_APPROVAL',
            },
          };
        }
        break;
      }
    }

    await this.writeAuditLog({
      sessionId,
      userId: actor.userId,
      tool: toolName,
      input: rawArgs,
      resultSummary: result.data,
      draftId,
      revisionBefore,
      revisionAfter,
    });

    return result;
  }

  // ── Approval Workflow inside Studio & Public Client Link ────────────────────

  async createApprovalLink(
    draftId: string,
    actor: StudioToolActor,
    opts?: { expiresInDays?: number; note?: string; expectedRevision?: number },
  ) {
    this.assertDesignerOrManager(actor);
    const existing = await this.prisma.woodOrderDraft.findUnique({
      where: { id: draftId },
      select: {
        id: true,
        revision: true,
        deletedAt: true,
        approvalStatus: true,
        updatedAt: true,
      },
    });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
    }
    if (APPROVAL_LOCKED_STATUSES.has(existing.approvalStatus)) {
      throw new ConflictException(
        'پیش‌نویس تأیید مدیر دارد و نیازی به لینک جدید نیست.',
      );
    }

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = hashApprovalToken(rawToken);
    const expiresDays = Math.min(30, Math.max(1, opts?.expiresInDays ?? 7));
    const expiresAt = new Date(Date.now() + expiresDays * 86_400_000);

    await this.prisma.woodOrderDraft.update({
      where: approvalWhere(existing, opts?.expectedRevision),
      data: {
        approvalStatus: 'PENDING_APPROVAL',
        approvalTokenHash: tokenHash,
        approvalTokenExpiresAt: expiresAt,
        ...(opts?.note ? { handoverNote: opts.note } : {}),
      },
    }).catch(approvalWriteFailed);

    return {
      draftId,
      revision: existing.revision,
      approvalStatus: 'PENDING_APPROVAL',
      expiresAt: expiresAt.toISOString(),
      approvalUrl: this.buildClientApprovalUrl(rawToken),
      studioUrl: this.buildStudioDraftUrl(draftId),
    };
  }

  async getPublicApprovalByToken(rawToken: string) {
    const tokenHash = hashApprovalToken(String(rawToken ?? '').trim());
    const draft = await this.prisma.woodOrderDraft.findUnique({
      where: { approvalTokenHash: tokenHash },
      select: {
        id: true,
        title: true,
        projectTitle: true,
        customerName: true,
        partsCount: true,
        revision: true,
        deletedAt: true,
        approvalStatus: true,
        approvalTokenExpiresAt: true,
        clientApprovedName: true,
        clientApprovedAt: true,
        clientNote: true,
        managerApprovedAt: true,
        payload: true,
        updatedAt: true,
      },
    });

    if (!draft || draft.deletedAt) {
      throw new NotFoundException('لینک تأیید طرح معتبر نیست.');
    }
    if (
      draft.approvalTokenExpiresAt &&
      draft.approvalTokenExpiresAt.getTime() <= Date.now() &&
      draft.approvalStatus === 'PENDING_APPROVAL'
    ) {
      throw new BadRequestException(
        'مهلت این لینک تأیید به پایان رسیده است. لطفاً لینک جدید دریافت کنید.',
      );
    }

    const sanitizedPayload = stripInternalPricingFromPayload(
      (draft.payload && typeof draft.payload === 'object'
        ? draft.payload
        : {}) as Record<string, unknown>,
    );
    const parsedDraft = this.extractStudioDraftFromRow({
      id: draft.id,
      title: draft.title,
      projectTitle: draft.projectTitle,
      payload: sanitizedPayload,
    });
    let summary: ReturnType<typeof summarizeCompiledDraft> | null = null;
    if (parsedDraft && parsedDraft.rows.length > 0) {
      const plan = compileStudioDraftToOrderPlan(parsedDraft, {
        orderId: parsedDraft.orderId ?? draft.id,
        revision: draft.revision,
      });
      summary = summarizeCompiledDraft(parsedDraft, plan);
    }

    return {
      draftId: draft.id,
      projectTitle: draft.projectTitle ?? draft.title,
      customerName: draft.customerName,
      revision: draft.revision,
      approvalStatus: draft.approvalStatus,
      expiresAt: draft.approvalTokenExpiresAt,
      clientApprovedName: draft.clientApprovedName,
      clientApprovedAt: draft.clientApprovedAt,
      clientNote: draft.clientNote,
      managerApprovedAt: draft.managerApprovedAt,
      updatedAt: draft.updatedAt,
      studioDraft: parsedDraft,
      summary,
    };
  }

  async respondPublicApproval(
    rawToken: string,
    body: {
      decision: 'approve' | 'changes';
      name: string;
      signature?: string;
      note?: string;
    },
  ) {
    const tokenHash = hashApprovalToken(String(rawToken ?? '').trim());
    const draft = await this.prisma.woodOrderDraft.findUnique({
      where: { approvalTokenHash: tokenHash },
      select: {
        id: true,
        deletedAt: true,
        approvalStatus: true,
        approvalTokenExpiresAt: true,
        revision: true,
        updatedAt: true,
      },
    });
    if (!draft || draft.deletedAt) {
      throw new NotFoundException('لینک تأیید طرح معتبر نیست.');
    }
    if (
      draft.approvalTokenExpiresAt &&
      draft.approvalTokenExpiresAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException('مهلت این لینک تأیید منقضی شده است.');
    }
    if (draft.approvalStatus !== 'PENDING_APPROVAL') {
      throw new ConflictException(
        'این لینک دیگر در انتظار پاسخ نیست.',
      );
    }

    const nextStatus =
      body.decision === 'approve' ? 'CLIENT_APPROVED' : 'CHANGES_REQUESTED';
    const updated = await this.prisma.woodOrderDraft.update({
      where: {
        ...approvalWhere(draft), approvalTokenHash: tokenHash,
        approvalTokenExpiresAt: { gt: new Date() },
      },
      data: {
        approvalStatus: nextStatus,
        clientApprovedName: body.name.trim(),
        clientApprovedAt: new Date(),
        clientSignature:
          body.decision === 'approve' ? (body.signature ?? null) : null,
        clientNote: body.note?.trim() || null,
      },
      select: {
        id: true,
        revision: true,
        approvalStatus: true,
        clientApprovedName: true,
        clientApprovedAt: true,
        clientNote: true,
      },
    }).catch(approvalWriteFailed);

    return updated;
  }

  async managerApproveDraft(
    draftId: string,
    actor: StudioToolActor,
    note?: string,
    expectedRevision?: number,
  ) {
    const role = String(actor.role ?? '').toUpperCase();
    if (role !== Role.ADMIN && role !== Role.MANAGER) {
      throw new ForbiddenException(
        'فقط مدیر یا ادمین می‌تواند تأیید نهایی طرح را در استودیو ثبت کند.',
      );
    }
    const draft = await this.prisma.woodOrderDraft.findUnique({
      where: { id: draftId },
      select: {
        id: true,
        deletedAt: true,
        revision: true,
        approvalStatus: true,
        updatedAt: true,
        payload: true,
      },
    });
    if (!draft || draft.deletedAt) {
      throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
    }
    const where = approvalWhere(draft, expectedRevision);
    if (draft.approvalStatus === 'MANAGER_APPROVED' || draft.approvalStatus === 'CHANGES_REQUESTED') {
      throw new ConflictException('برای تأیید دوباره ابتدا طرح را بازگشایی کنید.');
    }
    const managerApprovedPlanHash = await this.woodService.computeDraftApprovalDigest(
      draft.id, draft.revision, draft.payload,
    );
    return this.prisma.woodOrderDraft.update({
      where,
      data: {
        approvalStatus: 'MANAGER_APPROVED',
        managerApprovedPlanHash,
        managerApprovedById: actor.userId,
        managerApprovedAt: new Date(),
        managerNote: note?.trim() || null,
      },
      select: {
        id: true,
        revision: true,
        approvalStatus: true,
        managerApprovedAt: true,
        managerNote: true,
      },
    }).catch(approvalWriteFailed);
  }

  async reopenDraftApproval(
    draftId: string,
    actor: StudioToolActor,
    note?: string,
    expectedRevision?: number,
  ) {
    const role = String(actor.role ?? '').toUpperCase();
    if (role !== Role.ADMIN && role !== Role.MANAGER) {
      throw new ForbiddenException(
        'فقط مدیر یا ادمین می‌تواند قفل تأیید پیش‌نویس را بازگشایی کند.',
      );
    }
    const draft = await this.prisma.woodOrderDraft.findUnique({
      where: { id: draftId },
      select: { id: true, deletedAt: true, updatedAt: true, revision: true, approvalStatus: true },
    });
    if (!draft || draft.deletedAt) {
      throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
    }
    return this.prisma.woodOrderDraft.update({
      where: approvalWhere(draft, expectedRevision),
      data: {
        approvalStatus: 'DRAFT',
        managerApprovedPlanHash: null,
        approvalTokenHash: null,
        approvalTokenExpiresAt: null,
        clientApprovedAt: null,
        clientApprovedName: null,
        clientSignature: null,
        clientNote: null,
        managerApprovedById: null,
        managerApprovedAt: null,
        managerNote: note?.trim() || null,
      },
      select: {
        id: true,
        revision: true,
        approvalStatus: true,
      },
    }).catch(approvalWriteFailed);
  }

  /**
   * Builds a compact read-only design context snapshot for the LLM prompt
   * without writing an audit log entry. Truncated to max 12,000 characters.
   */
  async buildDraftPromptSnapshot(
    draftId?: string,
    selectedRowIds?: string[],
  ): Promise<string> {
    try {
      const snapshot: Record<string, unknown> = {};

      if (draftId) {
        const row = await this.prisma.woodOrderDraft.findUnique({
          where: { id: draftId },
          select: {
            id: true,
            title: true,
            projectTitle: true,
            customerName: true,
            revision: true,
            deletedAt: true,
            approvalStatus: true,
            payload: true,
          },
        });

        if (row && !row.deletedAt) {
          const parsedDraft = this.extractStudioDraftFromRow(row);
          let summary: ReturnType<typeof summarizeCompiledDraft> | null = null;
          if (parsedDraft && parsedDraft.rows.length > 0) {
            const plan = compileStudioDraftToOrderPlan(parsedDraft, {
              orderId: parsedDraft.orderId ?? row.id,
              revision: row.revision,
            });
            summary = summarizeCompiledDraft(parsedDraft, plan);
          }

          snapshot.activeDraft = {
            draftId: row.id,
            title: row.projectTitle ?? row.title,
            customerName: row.customerName ?? null,
            revision: row.revision,
            approvalStatus: row.approvalStatus,
            selectedRowIds: selectedRowIds ?? [],
            projectDefaults: parsedDraft?.projectDefaults ?? null,
            rows: summary
              ? summary.rowsPreview.slice(0, 60).map((r) => ({
                  ...r,
                  ...(r.partsPreview
                    ? {
                        partsPreview: r.partsPreview.map((p) => ({
                          partKey: p.partKey,
                          label: p.label,
                          semanticRole: p.semanticRole,
                          finish: p.finish,
                          positiveVolumesCount: p.positiveVolumesCount,
                          negativeFeaturesCount: p.negativeFeaturesCount,
                        })),
                      }
                    : {}),
                }))
              : (parsedDraft?.rows ?? []).slice(0, 60).map((r) => ({
                  rowId: r.studioRowId,
                  kind: r.kind,
                  quantity: r.quantity,
                  spec: r.spec,
                })),
            dfmSummary: summary
              ? {
                  totalQuantity: summary.totalQuantity,
                  totalAreaSqm: summary.totalAreaSqm,
                  dfmStatus: summary.dfmStatus,
                  blockingCount: summary.dfmBlockingCount,
                  warningCount: summary.dfmWarningCount,
                  issues: summary.dfmIssuesFa.slice(0, 12),
                }
              : null,
          };
        }
      }

      const [dbDesigns, rawMaterials, rawWorkshopSettings] = await Promise.all([
        this.designLibrary.list({}).catch(() => []),
        this.woodService.listWoodMaterials({}).catch(() => []),
        this.woodService.getWorkshopEngineeringSettings().catch(() => null),
      ]);

      const wsRaw = rawWorkshopSettings as RawWorkshopSettingsResponse | null;
      const wsActive = wsRaw?.active;
      const activeStandards =
        (wsActive?.settingsJson as WorkshopStandards | undefined) ??
        (wsActive?.standards as WorkshopStandards | undefined) ??
        undefined;
      const calc = resolveCabinetCalcSettings(activeStandards);
      snapshot.workshopCabinetCalc = {
        boardThicknessMm: calc.units.boardThicknessMm,
        baseHeightMm: calc.units.baseHeightMm,
        wallHeightMm: calc.units.wallHeightMm,
        baseDepthMm: calc.units.baseDepthMm,
        wallDepthMm: calc.units.wallDepthMm,
        openDepthMm: calc.units.openDepthMm,
        plinthHeightMm: calc.units.plinthHeightMm,
        bottomMountMode: calc.carcass.bottomMountMode,
        backThicknessMm: calc.carcass.backThicknessMm,
        doorWidthGapMm: calc.doors.widthGapMm,
        golaEnabled: calc.doors.golaEnabled,
        frameRailWidthMm: calc.doors.frameRailWidthMm,
        drawerSlideType: calc.drawersAndHardware.drawerSlideType,
        hingeCupDepthMm: calc.drawersAndHardware.hingeCupDepthMm,
        doorEdgeBandMm: calc.edgeAndCutting.doorEdgeBandMm,
        deductEdgeBandFromCut: calc.edgeAndCutting.deductEdgeBandFromCut,
        sinkDefaultMaterial: calc.accessoriesAndLighting.sinkDefaultMaterial,
        calculateWallFitting: calc.accessoriesAndLighting.calculateWallFitting,
        addUnderLightToWallFacade:
          calc.accessoriesAndLighting.addUnderLightToWallFacade,
      };

      const builtinDesigns = BUILTIN_DOOR_DESIGNS.map((b) => ({
        code: b.code,
        nameFa: b.nameFa,
        family: b.family,
      }));
      const catalogDesigns = (
        Array.isArray(dbDesigns) ? (dbDesigns as RawDesignRecord[]) : []
      ).map((d) => ({
        code: typeof d.code === 'string' ? d.code : '',
        nameFa: typeof d.nameFa === 'string' ? d.nameFa : '',
        family: typeof d.family === 'string' ? d.family : undefined,
      }));
      snapshot.availableDesigns = [...builtinDesigns, ...catalogDesigns].slice(
        0,
        30,
      );

      const materialsArr = Array.isArray(rawMaterials)
        ? (rawMaterials as RawMaterialRecord[])
        : [];
      snapshot.availableMaterials = materialsArr.slice(0, 30).map((m) => ({
        code: typeof m.code === 'string' ? m.code : '',
        nameFa: typeof m.nameFa === 'string' ? m.nameFa : '',
        materialKind:
          typeof m.materialKind === 'string' ? m.materialKind : 'MDF',
        thicknessMm:
          typeof m.nominalThicknessMm === 'number' ? m.nominalThicknessMm : 18,
      }));

      const rawJson = JSON.stringify(snapshot);
      return rawJson.length > 12_000
        ? `${rawJson.slice(0, 12_000)}...`
        : rawJson;
    } catch {
      return '';
    }
  }
}
