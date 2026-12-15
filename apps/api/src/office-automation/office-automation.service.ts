import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import {
  type CapabilityActor,
  hasStructuredPermission,
  resolveEffectiveCapabilities,
} from '../auth/permissions.catalog';
import {
  AdminRequestQueryDto,
  ArchiveCorrespondenceDto,
  CancelAdminRequestDto,
  CorrespondenceQueryDto,
  CreateAdminRequestDto,
  CreateCorrespondenceDto,
  CreateReferralDto,
  CreateWorkflowTemplateDto,
  DecideAdminRequestDto,
  DelegateAdminRequestStepDto,
  RespondReferralDto,
  ResubmitAdminRequestDto,
  UpdateWorkflowTemplateDto,
  type WorkflowFieldSchemaDto,
} from './dto/office-automation.dto';

export interface OfficeActor extends CapabilityActor {
  userId: string;
}

const USER_BRIEF_SELECT = {
  id: true,
  fullName: true,
  username: true,
  role: true,
} as const;

function currentJalaliYear(now = new Date()): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-u-ca-persian', {
      year: 'numeric',
    }).format(now);
    const digits = formatted.replace(/\D/g, '');
    if (digits.length >= 4) return digits.slice(0, 4);
  } catch {
    /* fallback below */
  }
  return String(now.getFullYear());
}

@Injectable()
export class OfficeAutomationService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly events?: EventsGateway,
  ) {}

  private caps(actor: OfficeActor) {
    return resolveEffectiveCapabilities(actor);
  }

  private assertCanManageOffice(actor: OfficeActor) {
    if (!this.caps(actor).canManageOffice) {
      throw new ForbiddenException(
        'تنها مدیران یا کاربران دارای مجوز مدیریت اتوماسیون اداری (office:manage) مجاز به این عملیات هستند.',
      );
    }
  }

  private assertCanRegisterCorrespondence(actor: OfficeActor) {
    if (!this.caps(actor).canRegisterCorrespondence) {
      throw new ForbiddenException(
        'ثبت و بایگانی مکاتبات رسمی دبیرخانه نیازمند مجوز دبیرخانه (correspondence:register) یا مدیریت اداری است.',
      );
    }
  }

  private async safeWriteAuditLog(params: {
    userId?: string | null;
    action: string;
    entity: string;
    entityId?: string | null;
    oldData?: unknown;
    newData?: unknown;
  }) {
    if (typeof this.prisma.auditLog?.create !== 'function') return;
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: params.userId ?? null,
          action: params.action,
          entity: params.entity,
          entityId: params.entityId ?? null,
          oldData: (params.oldData ?? undefined) as Prisma.InputJsonValue | undefined,
          newData: (params.newData ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });
    } catch {
      /* خطای ممیزی نباید عملیات اصلی را مختل کند */
    }
  }

  private async runTx<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    if (typeof this.prisma.$transaction === 'function') {
      return this.prisma.$transaction((tx) => fn(tx));
    }
    return fn(this.prisma);
  }

  private async nextRequestNumber(): Promise<string> {
    const year = currentJalaliYear();
    const prefix = `REQ-${year}-`;
    const latest = await this.prisma.adminRequest.findFirst({
      where: { requestNumber: { startsWith: prefix } },
      orderBy: { requestNumber: 'desc' },
      select: { requestNumber: true },
    });
    const lastSeq = latest?.requestNumber
      ? Number.parseInt(latest.requestNumber.slice(prefix.length), 10) || 0
      : 0;
    return `${prefix}${String(lastSeq + 1).padStart(4, '0')}`;
  }

  private async nextRegistryNumber(): Promise<string> {
    const year = currentJalaliYear();
    const prefix = `SEC-${year}-`;
    const latest = await this.prisma.correspondence.findFirst({
      where: { registryNumber: { startsWith: prefix } },
      orderBy: { registryNumber: 'desc' },
      select: { registryNumber: true },
    });
    const lastSeq = latest?.registryNumber
      ? Number.parseInt(latest.registryNumber.slice(prefix.length), 10) || 0
      : 0;
    return `${prefix}${String(lastSeq + 1).padStart(4, '0')}`;
  }

  /** بررسی اینکه آیا کاربر جاری می‌تواند روی این مرحله از درخواست تصمیم بگیرد. */
  canActOnStep(
    actor: OfficeActor,
    step: {
      approverUserId?: string | null;
      delegatedToUserId?: string | null;
      approverRole?: string | null;
      approverPermission?: string | null;
    },
  ): boolean {
    if (actor.role === 'ADMIN') return true;
    if (step.delegatedToUserId && step.delegatedToUserId === actor.userId) return true;
    if (step.approverUserId && step.approverUserId === actor.userId) return true;
    // اگر کاربر مشخص یا جانشین برای مرحله تعیین شده، صرفِ نقش عمومی جای او تصمیم نگیرد (STAB-06)
    if (step.approverUserId || step.delegatedToUserId) return false;
    if (step.approverRole && actor.role === step.approverRole) return true;
    if (step.approverPermission && hasStructuredPermission(actor, step.approverPermission)) {
      return true;
    }
    return false;
  }

  private canReadRequest(
    actor: OfficeActor,
    req: {
      requesterUserId: string;
      confidentiality: string;
      department?: { managerUserId?: string | null } | null;
      steps?: Array<{
        approverUserId?: string | null;
        delegatedToUserId?: string | null;
        decidedById?: string | null;
        approverRole?: string | null;
        approverPermission?: string | null;
      }>;
    },
  ): boolean {
    if (actor.role === 'ADMIN') return true;
    if (req.requesterUserId === actor.userId) return true;
    const steps = Array.isArray(req.steps) ? req.steps : [];
    if (
      steps.some(
        (s) =>
          s.decidedById === actor.userId ||
          s.approverUserId === actor.userId ||
          s.delegatedToUserId === actor.userId ||
          (!s.approverUserId && !s.delegatedToUserId && this.canActOnStep(actor, s)),
      )
    ) {
      return true;
    }
    if (req.confidentiality === 'CONFIDENTIAL') {
      return false;
    }
    if (this.caps(actor).canManageOffice) return true;
    if (
      req.confidentiality === 'NORMAL' &&
      req.department?.managerUserId &&
      req.department.managerUserId === actor.userId
    ) {
      return true;
    }
    return false;
  }

  private canReadCorrespondence(
    actor: OfficeActor,
    letter: {
      createdById: string;
      senderUserId?: string | null;
      confidentiality: string;
      department?: { managerUserId?: string | null } | null;
      referrals?: Array<{ fromUserId: string; toUserId: string }>;
    },
  ): boolean {
    if (actor.role === 'ADMIN') return true;
    if (letter.createdById === actor.userId || letter.senderUserId === actor.userId) return true;
    const referrals = Array.isArray(letter.referrals) ? letter.referrals : [];
    if (referrals.some((r) => r.toUserId === actor.userId || r.fromUserId === actor.userId)) {
      return true;
    }
    if (letter.confidentiality === 'CONFIDENTIAL') {
      return false;
    }
    if (this.caps(actor).canManageOffice) return true;
    if (letter.confidentiality === 'NORMAL') {
      if (this.caps(actor).canRegisterCorrespondence) return true;
      if (letter.department?.managerUserId === actor.userId) return true;
    }
    return false;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ۱) قالب‌های قابل تنظیم فرم و گردش تأیید (WorkflowTemplate)
  // ══════════════════════════════════════════════════════════════════════════

  async listWorkflowTemplates(actor: OfficeActor, includeInactive = false) {
    const canManage = this.caps(actor).canManageOffice;
    const templates = await this.prisma.workflowTemplate.findMany({
      where: canManage && includeInactive ? {} : { isActive: true },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
      include: {
        steps: {
          orderBy: { stepOrder: 'asc' },
          include: { approverUser: { select: USER_BRIEF_SELECT } },
        },
      },
    });
    return { items: templates, canManage };
  }

  async createWorkflowTemplate(actor: OfficeActor, dto: CreateWorkflowTemplateDto) {
    this.assertCanManageOffice(actor);

    const code = dto.code.trim().toUpperCase();
    const name = dto.name.trim();
    if (!dto.steps.length) {
      throw new BadRequestException('هر قالب فرم باید حداقل یک مرحلهٔ تأیید داشته باشد.');
    }

    const normalizedSteps = [...dto.steps]
      .sort((a, b) => a.stepOrder - b.stepOrder)
      .map((s, idx) => {
        if (s.approverKind === 'USER' && !s.approverUserId) {
          throw new BadRequestException(
            `در مرحلهٔ «${s.title}» انتخاب کاربر تأییدکننده الزامی است.`,
          );
        }
        if (s.approverKind === 'ROLE' && !s.approverRole) {
          throw new BadRequestException(`در مرحلهٔ «${s.title}» انتخاب نقش تأییدکننده الزامی است.`);
        }
        if (s.approverKind === 'PERMISSION' && !s.approverPermission?.trim()) {
          throw new BadRequestException(
            `در مرحلهٔ «${s.title}» کلید مجوز تأییدکننده الزامی است.`,
          );
        }
        return {
          stepOrder: idx + 1,
          title: s.title.trim(),
          approverKind: s.approverKind,
          approverRole: s.approverKind === 'ROLE' ? s.approverRole! : null,
          approverPermission:
            s.approverKind === 'PERMISSION' ? s.approverPermission!.trim() : null,
          approverUserId: s.approverKind === 'USER' ? s.approverUserId! : null,
          slaHours: s.slaHours ?? null,
          allowDelegate: s.allowDelegate !== false,
        };
      });

    const created = await this.prisma.workflowTemplate.create({
      data: {
        code,
        name,
        description: dto.description?.trim() || null,
        category: dto.category ?? 'GENERAL',
        confidentiality: dto.confidentiality ?? 'NORMAL',
        fieldSchema: (dto.fieldSchema ?? []) as unknown as Prisma.InputJsonValue,
        isActive: true,
        createdById: actor.userId,
        steps: { create: normalizedSteps },
      },
      include: {
        steps: {
          orderBy: { stepOrder: 'asc' },
          include: { approverUser: { select: USER_BRIEF_SELECT } },
        },
      },
    });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'WORKFLOW_TEMPLATE_CREATED',
      entity: 'WorkflowTemplate',
      entityId: created.id,
      newData: { code: created.code, name: created.name, steps: normalizedSteps.length },
    });

    return created;
  }

  async updateWorkflowTemplate(actor: OfficeActor, id: string, dto: UpdateWorkflowTemplateDto) {
    this.assertCanManageOffice(actor);

    const existing = await this.prisma.workflowTemplate.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('قالب فرم مورد نظر یافت نشد.');
    }

    const updated = await this.runTx(async (tx) => {
      if (dto.steps !== undefined) {
        if (!dto.steps.length) {
          throw new BadRequestException('قالب فرم باید حداقل یک مرحلهٔ تأیید داشته باشد.');
        }
        await tx.workflowStepTemplate.deleteMany({ where: { templateId: id } });
        const normalizedSteps = [...dto.steps]
          .sort((a, b) => a.stepOrder - b.stepOrder)
          .map((s, idx) => ({
            templateId: id,
            stepOrder: idx + 1,
            title: s.title.trim(),
            approverKind: s.approverKind,
            approverRole: s.approverKind === 'ROLE' ? s.approverRole ?? null : null,
            approverPermission:
              s.approverKind === 'PERMISSION' ? s.approverPermission?.trim() ?? null : null,
            approverUserId: s.approverKind === 'USER' ? s.approverUserId ?? null : null,
            slaHours: s.slaHours ?? null,
            allowDelegate: s.allowDelegate !== false,
          }));
        await tx.workflowStepTemplate.createMany({ data: normalizedSteps });
      }

      return tx.workflowTemplate.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          ...(dto.confidentiality !== undefined ? { confidentiality: dto.confidentiality } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.fieldSchema !== undefined
            ? { fieldSchema: dto.fieldSchema as unknown as Prisma.InputJsonValue }
            : {}),
        },
        include: {
          steps: {
            orderBy: { stepOrder: 'asc' },
            include: { approverUser: { select: USER_BRIEF_SELECT } },
          },
        },
      });
    });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'WORKFLOW_TEMPLATE_UPDATED',
      entity: 'WorkflowTemplate',
      entityId: id,
      newData: { name: updated.name, isActive: updated.isActive },
    });

    return updated;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ۲) درخواست‌های اداری و موتور گردش تأیید (AdminRequest)
  // ══════════════════════════════════════════════════════════════════════════

  private validateRequiredFormFields(
    schema: unknown,
    formData: Record<string, unknown> | undefined,
  ) {
    if (!Array.isArray(schema)) return;
    const data = formData ?? {};
    for (const raw of schema as WorkflowFieldSchemaDto[]) {
      if (!raw || !raw.required || !raw.key) continue;
      const val = data[raw.key];
      const missing =
        val === undefined ||
        val === null ||
        (typeof val === 'string' && val.trim().length === 0);
      if (missing) {
        throw new BadRequestException(`تکمیل فیلد الزامی «${raw.label || raw.key}» ضروری است.`);
      }
    }
  }

  private async resolveConcreteSteps(params: {
    templateSteps: Array<{
      stepOrder: number;
      title: string;
      approverKind: string;
      approverRole: string | null;
      approverPermission: string | null;
      approverUserId: string | null;
      slaHours: number | null;
    }>;
    requesterUserId: string;
    subjectEmployeeId: string | null;
    departmentId: string | null;
  }) {
    const employee =
      params.subjectEmployeeId
        ? await this.prisma.employee.findUnique({
            where: { id: params.subjectEmployeeId },
            select: {
              id: true,
              supervisorUserId: true,
              departmentId: true,
              department: { select: { id: true, managerUserId: true } },
            },
          })
        : await this.prisma.employee.findFirst({
            where: { userId: params.requesterUserId },
            select: {
              id: true,
              supervisorUserId: true,
              departmentId: true,
              department: { select: { id: true, managerUserId: true } },
            },
          });

    const effectiveDeptId = params.departmentId ?? employee?.departmentId ?? null;
    let deptManagerUserId = employee?.department?.managerUserId ?? null;
    if (!deptManagerUserId && effectiveDeptId && typeof this.prisma.department?.findUnique === 'function') {
      const dept = await this.prisma.department.findUnique({
        where: { id: effectiveDeptId },
        select: { managerUserId: true },
      });
      deptManagerUserId = dept?.managerUserId ?? null;
    }

    const now = Date.now();
    const steps = params.templateSteps.length
      ? params.templateSteps
      : [
          {
            stepOrder: 1,
            title: 'بررسی و تأیید مدیر',
            approverKind: 'DEPARTMENT_MANAGER',
            approverRole: 'MANAGER',
            approverPermission: null,
            approverUserId: null,
            slaHours: 48,
          },
        ];

    const concreteSteps = steps
      .slice()
      .sort((a, b) => a.stepOrder - b.stepOrder)
      .map((s, idx) => {
        const order = idx + 1;
        let approverUserId: string | null = s.approverUserId ?? null;
        let approverRole: string | null = s.approverRole ?? null;
        let approverPermission: string | null = s.approverPermission ?? null;

        if (s.approverKind === 'SUPERVISOR') {
          approverUserId = employee?.supervisorUserId ?? deptManagerUserId ?? null;
          if (!approverUserId) {
            approverRole = 'MANAGER';
          }
        } else if (s.approverKind === 'DEPARTMENT_MANAGER') {
          approverUserId = deptManagerUserId ?? null;
          if (!approverUserId) {
            approverRole = 'MANAGER';
          }
        }

        const isFirst = order === 1;
        return {
          stepOrder: order,
          title: s.title,
          approverKind: s.approverKind,
          approverUserId,
          approverRole,
          approverPermission,
          status: isFirst ? 'PENDING' : 'WAITING',
          dueAt: isFirst && s.slaHours ? new Date(now + s.slaHours * 3_600_000) : null,
        };
      });

    return {
      concreteSteps,
      resolvedEmployeeId: employee?.id ?? params.subjectEmployeeId ?? null,
      resolvedDepartmentId: effectiveDeptId,
    };
  }

  /**
   * ثبت درخواست اداری جدید (مستقل از انبار، با پشتیبانی idempotency و زنجیرهٔ تأیید قابل تنظیم).
   */
  async createRequest(actor: OfficeActor, dto: CreateAdminRequestDto) {
    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    if (idempotencyKey) {
      const existing = await this.prisma.adminRequest.findUnique({
        where: { idempotencyKey },
        include: {
          template: { select: { id: true, code: true, name: true } },
          requester: { select: USER_BRIEF_SELECT },
          steps: { orderBy: { stepOrder: 'asc' } },
        },
      });
      if (existing) {
        if (existing.requesterUserId !== actor.userId) {
          throw new ConflictException('کلید یکتای ارسال قبلاً توسط کاربر دیگری استفاده شده است.');
        }
        return { ...existing, deduplicated: true };
      }
    }

    let template: any = null;
    if (dto.templateId) {
      template = await this.prisma.workflowTemplate.findUnique({
        where: { id: dto.templateId },
        include: { steps: { orderBy: { stepOrder: 'asc' } } },
      });
      if (!template || !template.isActive) {
        throw new NotFoundException('قالب فرم انتخاب‌شده یافت نشد یا غیرفعال است.');
      }
      this.validateRequiredFormFields(template.fieldSchema, dto.formData);
    }

    const { concreteSteps, resolvedEmployeeId, resolvedDepartmentId } =
      await this.resolveConcreteSteps({
        templateSteps: template?.steps ?? [],
        requesterUserId: actor.userId,
        subjectEmployeeId: dto.subjectEmployeeId ?? null,
        departmentId: dto.departmentId ?? null,
      });

    const requestNumber = await this.nextRequestNumber();
    const created = await this.prisma.adminRequest.create({
      data: {
        requestNumber,
        templateId: template?.id ?? null,
        category: dto.category ?? template?.category ?? 'GENERAL',
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        formData: (dto.formData ?? undefined) as Prisma.InputJsonValue | undefined,
        confidentiality: dto.confidentiality ?? template?.confidentiality ?? 'NORMAL',
        priority: dto.priority ?? 'NORMAL',
        status: 'PENDING',
        currentStepOrder: 1,
        version: 1,
        requesterUserId: actor.userId,
        subjectEmployeeId: resolvedEmployeeId,
        departmentId: resolvedDepartmentId,
        sourceType: dto.sourceType?.trim() || null,
        sourceId: dto.sourceId?.trim() || null,
        idempotencyKey,
        steps: { create: concreteSteps },
        history: {
          create: {
            actorUserId: actor.userId,
            action: 'SUBMITTED',
            stepOrder: 1,
            fromStatus: null,
            toStatus: 'PENDING',
            reason: dto.description?.trim() || null,
          },
        },
      },
      include: {
        template: { select: { id: true, code: true, name: true } },
        requester: { select: USER_BRIEF_SELECT },
        department: { select: { id: true, name: true, code: true } },
        steps: {
          orderBy: { stepOrder: 'asc' },
          include: {
            approverUser: { select: USER_BRIEF_SELECT },
            delegatedToUser: { select: USER_BRIEF_SELECT },
          },
        },
      },
    });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'ADMIN_REQUEST_SUBMITTED',
      entity: 'AdminRequest',
      entityId: created.id,
      newData: {
        requestNumber: created.requestNumber,
        category: created.category,
        confidentiality: created.confidentiality,
        sourceType: created.sourceType,
        sourceId: created.sourceId,
      },
    });

    const firstStep = created.steps[0];
    const notifyUsers = [actor.userId, firstStep?.approverUserId].filter(Boolean) as string[];
    if (notifyUsers.length) {
      this.events?.sendToUsers(notifyUsers, {
        type: 'office.changed',
        requestId: created.id,
      });
    } else {
      this.events?.broadcast({ type: 'office.changed', requestId: created.id });
    }

    return { ...created, deduplicated: false };
  }

  async listRequests(actor: OfficeActor, query: AdminRequestQueryDto = {}) {
    const limit = Math.min(Math.max(Number(query.limit) || 30, 1), 100);
    const offset = Math.max(Number(query.offset) || 0, 0);
    const search = query.search?.trim();
    const scope = query.scope ?? 'all';

    const where: Prisma.AdminRequestWhereInput = {
      ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { requestNumber: { contains: search, mode: 'insensitive' } },
              { description: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(scope === 'mine' ? { requesterUserId: actor.userId } : {}),
    };

    const rows = await this.prisma.adminRequest.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }],
      take: Math.min(limit + offset + 50, 200),
      include: {
        template: { select: { id: true, code: true, name: true } },
        requester: { select: USER_BRIEF_SELECT },
        department: { select: { id: true, name: true, code: true, managerUserId: true } },
        steps: {
          orderBy: { stepOrder: 'asc' },
          include: {
            approverUser: { select: USER_BRIEF_SELECT },
            delegatedToUser: { select: USER_BRIEF_SELECT },
            decidedBy: { select: USER_BRIEF_SELECT },
          },
        },
      },
    });

    const filtered = rows.filter((r: any) => {
      if (!this.canReadRequest(actor, r)) return false;
      if (scope === 'approvals') {
        const pendingStep = (r.steps ?? []).find(
          (s: any) => s.status === 'PENDING' && s.stepOrder === r.currentStepOrder,
        );
        return Boolean(pendingStep && this.canActOnStep(actor, pendingStep));
      }
      return true;
    });

    const sliced = filtered.slice(offset, offset + limit).map((r: any) => {
      const currentStep = (r.steps ?? []).find(
        (s: any) => s.stepOrder === r.currentStepOrder && s.status === 'PENDING',
      );
      return {
        ...r,
        canActCurrentStep: Boolean(currentStep && this.canActOnStep(actor, currentStep)),
      };
    });

    return {
      items: sliced,
      total: filtered.length,
      limit,
      offset,
    };
  }

  async getRequestDetail(actor: OfficeActor, id: string) {
    const request: any = await this.prisma.adminRequest.findUnique({
      where: { id },
      include: {
        template: {
          select: { id: true, code: true, name: true, fieldSchema: true },
        },
        requester: { select: USER_BRIEF_SELECT },
        subjectEmployee: {
          select: { id: true, firstName: true, lastName: true, personnelCode: true, jobTitle: true },
        },
        department: { select: { id: true, name: true, code: true, managerUserId: true } },
        steps: {
          orderBy: { stepOrder: 'asc' },
          include: {
            approverUser: { select: USER_BRIEF_SELECT },
            delegatedToUser: { select: USER_BRIEF_SELECT },
            decidedBy: { select: USER_BRIEF_SELECT },
          },
        },
        history: {
          orderBy: { createdAt: 'asc' },
          include: { actor: { select: USER_BRIEF_SELECT } },
        },
      },
    });

    if (!request) {
      throw new NotFoundException('درخواست اداری مورد نظر یافت نشد.');
    }
    if (!this.canReadRequest(actor, request)) {
      throw new ForbiddenException('دسترسی به این درخواست اداری برای شما مجاز نیست.');
    }

    const currentStep = (request.steps ?? []).find(
      (s: any) => s.stepOrder === request.currentStepOrder && s.status === 'PENDING',
    );
    return {
      ...request,
      canActCurrentStep: Boolean(currentStep && this.canActOnStep(actor, currentStep)),
      canResubmit:
        request.status === 'RETURNED' && request.requesterUserId === actor.userId,
      canCancel:
        !['APPROVED', 'REJECTED', 'CANCELLED'].includes(request.status) &&
        (request.requesterUserId === actor.userId || this.caps(actor).canManageOffice),
    };
  }

  /** بررسی صرفاً خواندنیِ مجازبودن عامل برای تصمیم‌گیری روی درخواست پیش از عملیات‌های جانبی (STAB-08/STAB-11). */
  async assertActorCanDecideRequest(actor: OfficeActor, id: string): Promise<void> {
    const request = await this.prisma.adminRequest.findUnique({
      where: { id },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
    });
    if (!request) {
      throw new NotFoundException('درخواست اداری مورد نظر یافت نشد.');
    }
    if (request.requesterUserId === actor.userId) {
      throw new ForbiddenException(
        'امکان تصمیم‌گیری روی درخواست ثبت‌شده توسط خودتان وجود ندارد.',
      );
    }
    const currentStep = request.steps.find(
      (s: any) => s.stepOrder === request.currentStepOrder && s.status === 'PENDING',
    );
    if (!currentStep) {
      throw new ConflictException('مرحلهٔ فعالی برای بررسی این درخواست وجود ندارد.');
    }
    if (!this.canActOnStep(actor, currentStep)) {
      throw new ForbiddenException('شما مجاز به تصمیم‌گیری روی این مرحله از درخواست نیستید.');
    }
  }

  /**
   * تصمیم روی مرحلهٔ جاری درخواست (تأیید، رد یا بازگشت جهت اصلاح).
   * با قفل خوش‌بینانهٔ `version` و `step.status === 'PENDING'` تضمین می‌کند هر انتقال وضعیت
   * دقیقاً یک بار اعمال شود (تکرار یا ارسال هم‌زمان 409 می‌دهد).
   */
  async decideRequest(actor: OfficeActor, id: string, dto: DecideAdminRequestDto) {
    const comment = dto.comment?.trim() || null;
    if ((dto.action === 'REJECT' || dto.action === 'RETURN') && !comment) {
      throw new BadRequestException('برای رد یا بازگشت درخواست، ثبت دلیل الزامی است.');
    }

    const result = await this.runTx(async (tx) => {
      const request = await tx.adminRequest.findUnique({
        where: { id },
        include: { steps: { orderBy: { stepOrder: 'asc' } } },
      });
      if (!request) {
        throw new NotFoundException('درخواست اداری مورد نظر یافت نشد.');
      }
      if (request.requesterUserId === actor.userId) {
        throw new ForbiddenException(
          'امکان تصمیم‌گیری روی درخواست ثبت‌شده توسط خودتان وجود ندارد.',
        );
      }
      if (!['PENDING', 'IN_REVIEW'].includes(request.status)) {
        throw new ConflictException(
          'این درخواست در وضعیت قابل بررسی نیست یا قبلاً تعیین تکلیف شده است.',
        );
      }
      if (dto.expectedVersion != null && dto.expectedVersion !== request.version) {
        throw new ConflictException(
          'وضعیت این درخواست هم‌زمان تغییر کرده است؛ لطفاً صفحه را تازه‌سازی کنید.',
        );
      }

      const currentStep = request.steps.find(
        (s: any) => s.stepOrder === request.currentStepOrder && s.status === 'PENDING',
      );
      if (!currentStep) {
        throw new ConflictException('مرحلهٔ فعالی برای بررسی این درخواست وجود ندارد.');
      }
      if (!this.canActOnStep(actor, currentStep)) {
        throw new ForbiddenException('شما مجاز به تصمیم‌گیری روی این مرحله از درخواست نیستید.');
      }

      const now = new Date();
      const nextStepStatus =
        dto.action === 'APPROVE'
          ? 'APPROVED'
          : dto.action === 'REJECT'
            ? 'REJECTED'
            : 'RETURNED';

      const stepUpdated = await tx.adminRequestStep.updateMany({
        where: { id: currentStep.id, status: 'PENDING' },
        data: {
          status: nextStepStatus,
          decidedById: actor.userId,
          decidedAt: now,
          comment,
        },
      });
      if (stepUpdated.count !== 1) {
        throw new ConflictException(
          'این مرحله پیش‌تر بررسی شده و امکان اعمال مجدد وجود ندارد.',
        );
      }

      const nextStep = request.steps.find(
        (s: any) => s.stepOrder === currentStep.stepOrder + 1,
      );
      let nextRequestStatus: string;
      let nextOrder = request.currentStepOrder;
      let decidedAt: Date | null = null;

      if (dto.action === 'APPROVE') {
        if (nextStep) {
          nextRequestStatus = 'IN_REVIEW';
          nextOrder = nextStep.stepOrder;
          await tx.adminRequestStep.updateMany({
            where: { id: nextStep.id, status: 'WAITING' },
            data: { status: 'PENDING' },
          });
        } else {
          nextRequestStatus = 'APPROVED';
          decidedAt = now;
        }
      } else if (dto.action === 'REJECT') {
        nextRequestStatus = 'REJECTED';
        decidedAt = now;
        await tx.adminRequestStep.updateMany({
          where: { requestId: id, status: 'WAITING' },
          data: { status: 'SKIPPED' },
        });
      } else {
        nextRequestStatus = 'RETURNED';
      }

      const reqUpdated = await tx.adminRequest.updateMany({
        where: { id, version: request.version },
        data: {
          status: nextRequestStatus,
          currentStepOrder: nextOrder,
          version: request.version + 1,
          decidedAt,
        },
      });
      if (reqUpdated.count !== 1) {
        throw new ConflictException(
          'درخواست هم‌زمان توسط عامل دیگری تغییر یافته است؛ عملیات تکرار نشد.',
        );
      }

      await tx.adminRequestHistory.create({
        data: {
          requestId: id,
          actorUserId: actor.userId,
          action: nextStepStatus,
          stepOrder: currentStep.stepOrder,
          fromStatus: request.status,
          toStatus: nextRequestStatus,
          reason: comment,
        },
      });

      return {
        id,
        requestNumber: request.requestNumber,
        fromStatus: request.status,
        status: nextRequestStatus,
        currentStepOrder: nextOrder,
        version: request.version + 1,
        requesterUserId: request.requesterUserId,
        nextApproverUserId:
          dto.action === 'APPROVE' && nextStep ? nextStep.approverUserId : null,
      };
    });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: `ADMIN_REQUEST_${dto.action}`,
      entity: 'AdminRequest',
      entityId: id,
      oldData: { status: result.fromStatus },
      newData: { status: result.status, version: result.version, comment },
    });

    const targets = [
      result.requesterUserId,
      result.nextApproverUserId,
      actor.userId,
    ].filter(Boolean) as string[];
    this.events?.sendToUsers(targets, { type: 'office.changed', requestId: id });
    this.events?.sendToUsers(targets, { type: 'notification.created', requestId: id });

    return result;
  }

  /** ارسال مجدد درخواست بازگشت‌داده‌شده توسط متقاضی پس از اصلاح. */
  async resubmitRequest(actor: OfficeActor, id: string, dto: ResubmitAdminRequestDto) {
    const existing = await this.prisma.adminRequest.findUnique({
      where: { id },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
    });
    if (!existing) throw new NotFoundException('درخواست اداری یافت نشد.');
    if (existing.requesterUserId !== actor.userId) {
      throw new ForbiddenException('تنها ثبت‌کنندهٔ درخواست مجاز به اصلاح و ارسال مجدد است.');
    }
    if (existing.status !== 'RETURNED') {
      throw new BadRequestException('فقط درخواست‌های بازگشت‌داده‌شده قابل ارسال مجدد هستند.');
    }

    const returnedStep = existing.steps.find((s) => s.stepOrder === existing.currentStepOrder);
    const updated = await this.runTx(async (tx) => {
      if (returnedStep) {
        await tx.adminRequestStep.update({
          where: { id: returnedStep.id },
          data: { status: 'PENDING', decidedById: null, decidedAt: null, comment: null },
        });
      }
      const next = await tx.adminRequest.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
          ...(dto.formData !== undefined
            ? { formData: dto.formData as Prisma.InputJsonValue }
            : {}),
          status: 'PENDING',
          version: existing.version + 1,
        },
      });
      await tx.adminRequestHistory.create({
        data: {
          requestId: id,
          actorUserId: actor.userId,
          action: 'RESUBMITTED',
          stepOrder: existing.currentStepOrder,
          fromStatus: 'RETURNED',
          toStatus: 'PENDING',
          reason: dto.comment?.trim() || null,
        },
      });
      return next;
    });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'ADMIN_REQUEST_RESUBMITTED',
      entity: 'AdminRequest',
      entityId: id,
      newData: { version: updated.version },
    });

    this.events?.sendToUsers(
      [actor.userId, returnedStep?.approverUserId].filter(Boolean) as string[],
      { type: 'office.changed', requestId: id },
    );

    return updated;
  }

  /** تفویض مرحلهٔ فعلی درخواست به جانشین. */
  async delegateRequestStep(actor: OfficeActor, id: string, dto: DelegateAdminRequestStepDto) {
    const request: any = await this.prisma.adminRequest.findUnique({
      where: { id },
      include: {
        steps: { orderBy: { stepOrder: 'asc' } },
        template: { include: { steps: { orderBy: { stepOrder: 'asc' } } } },
      },
    });
    if (!request) throw new NotFoundException('درخواست اداری یافت نشد.');
    const step = request.steps.find(
      (s: any) => s.stepOrder === request.currentStepOrder && s.status === 'PENDING',
    );
    if (!step) throw new BadRequestException('مرحلهٔ فعالی برای تفویض وجود ندارد.');

    const templateStep = request.template?.steps?.find(
      (ts: any) => ts.stepOrder === step.stepOrder,
    );
    if (templateStep && templateStep.allowDelegate === false) {
      throw new ForbiddenException('امکان تفویض برای این مرحله در قالب گردش کار غیرفعال است.');
    }

    if (!this.canActOnStep(actor, step) && !this.caps(actor).canManageOffice) {
      throw new ForbiddenException('مجاز به تفویض این مرحله نیستید.');
    }
    if (dto.toUserId === request.requesterUserId) {
      throw new ForbiddenException('امکان تفویض مرحلهٔ تأیید به خود درخواست‌کننده وجود ندارد.');
    }

    const delegate = await this.prisma.user.findUnique({
      where: { id: dto.toUserId },
      select: { id: true, isActive: true, fullName: true },
    });
    if (!delegate || !delegate.isActive) {
      throw new NotFoundException('کاربر جانشین یافت نشد یا غیرفعال است.');
    }

    await Promise.all([
      this.prisma.adminRequestStep.update({
        where: { id: step.id },
        data: { delegatedToUserId: delegate.id },
      }),
      this.prisma.adminRequestHistory.create({
        data: {
          requestId: id,
          actorUserId: actor.userId,
          action: 'DELEGATED',
          stepOrder: step.stepOrder,
          reason: dto.reason?.trim() || `تفویض به ${delegate.fullName}`,
          meta: { delegatedToUserId: delegate.id } as Prisma.InputJsonValue,
        },
      }),
      this.safeWriteAuditLog({
        userId: actor.userId,
        action: 'ADMIN_REQUEST_DELEGATED',
        entity: 'AdminRequest',
        entityId: id,
        newData: { stepOrder: step.stepOrder, delegatedToUserId: delegate.id },
      }),
    ]);

    this.events?.sendToUsers([delegate.id, request.requesterUserId, actor.userId], {
      type: 'office.changed',
      requestId: id,
    });

    return { delegated: true, stepOrder: step.stepOrder, delegatedToUserId: delegate.id };
  }

  /** لغو درخواست توسط متقاضی یا مدیر اتوماسیون اداری (پیش از نهایی‌شدن). */
  async cancelRequest(actor: OfficeActor, id: string, dto: CancelAdminRequestDto = {}) {
    const existing = await this.prisma.adminRequest.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('درخواست اداری یافت نشد.');
    if (existing.requesterUserId !== actor.userId && !this.caps(actor).canManageOffice) {
      throw new ForbiddenException('مجاز به لغو این درخواست نیستید.');
    }
    if (['APPROVED', 'REJECTED', 'CANCELLED'].includes(existing.status)) {
      throw new BadRequestException('درخواست نهایی‌شده قابل لغو نیست.');
    }

    const updated = await this.runTx(async (tx) => {
      await tx.adminRequestStep.updateMany({
        where: { requestId: id, status: { in: ['PENDING', 'WAITING'] } },
        data: { status: 'SKIPPED' },
      });
      const next = await tx.adminRequest.update({
        where: { id },
        data: { status: 'CANCELLED', version: existing.version + 1, decidedAt: new Date() },
      });
      await tx.adminRequestHistory.create({
        data: {
          requestId: id,
          actorUserId: actor.userId,
          action: 'CANCELLED',
          fromStatus: existing.status,
          toStatus: 'CANCELLED',
          reason: dto.reason?.trim() || null,
        },
      });
      return next;
    });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'ADMIN_REQUEST_CANCELLED',
      entity: 'AdminRequest',
      entityId: id,
      newData: { reason: dto.reason?.trim() || null },
    });

    this.events?.broadcast({ type: 'office.changed', requestId: id });
    return updated;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ۳) دبیرخانه و مکاتبات رسمی (شماره ثبت، ارجاع، پاسخ، بایگانی)
  // ══════════════════════════════════════════════════════════════════════════

  async createCorrespondence(actor: OfficeActor, dto: CreateCorrespondenceDto) {
    const direction = dto.direction ?? 'INTERNAL';
    if (direction === 'INCOMING' || direction === 'OUTGOING') {
      this.assertCanRegisterCorrespondence(actor);
    }

    let parent: any = null;
    if (dto.parentId) {
      parent = await this.prisma.correspondence.findUnique({
        where: { id: dto.parentId },
        include: {
          department: { select: { managerUserId: true } },
          referrals: { select: { fromUserId: true, toUserId: true } },
        },
      });
      if (!parent) throw new NotFoundException('نامهٔ مبدأ جهت ثبت پاسخ یافت نشد.');
      if (!this.canReadCorrespondence(actor, parent)) {
        throw new ForbiddenException('دسترسی به نامهٔ مبدأ برای شما مجاز نیست.');
      }
    }

    const registryNumber = await this.nextRegistryNumber();
    const initialRecipients = [...new Set(dto.initialReferToUserIds ?? [])];

    const created = await this.prisma.correspondence.create({
      data: {
        registryNumber,
        direction,
        subject: dto.subject.trim(),
        body: dto.body.trim(),
        confidentiality: dto.confidentiality ?? parent?.confidentiality ?? 'NORMAL',
        priority: dto.priority ?? 'NORMAL',
        status: initialRecipients.length ? 'IN_PROGRESS' : 'REGISTERED',
        senderName: dto.senderName?.trim() || null,
        senderUserId: direction === 'INCOMING' ? null : actor.userId,
        recipientName: dto.recipientName?.trim() || null,
        departmentId: dto.departmentId ?? parent?.departmentId ?? null,
        parentId: parent?.id ?? null,
        linkedRequestId: dto.linkedRequestId ?? null,
        sourceType: dto.sourceType?.trim() || null,
        sourceId: dto.sourceId?.trim() || null,
        createdById: actor.userId,
        ...(initialRecipients.length
          ? {
              referrals: {
                create: initialRecipients.map((toUserId) => ({
                  fromUserId: actor.userId,
                  toUserId,
                  instruction: dto.initialInstruction?.trim() || 'جهت بررسی و اقدام',
                  status: 'OPEN',
                })),
              },
            }
          : {}),
      },
      include: {
        createdBy: { select: USER_BRIEF_SELECT },
        senderUser: { select: USER_BRIEF_SELECT },
        department: { select: { id: true, name: true, code: true } },
        referrals: {
          include: {
            fromUser: { select: USER_BRIEF_SELECT },
            toUser: { select: USER_BRIEF_SELECT },
          },
        },
      },
    });

    if (parent && parent.status !== 'ARCHIVED') {
      await this.prisma.correspondence.update({
        where: { id: parent.id },
        data: { status: 'ANSWERED' },
      });
    }

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'CORRESPONDENCE_REGISTERED',
      entity: 'Correspondence',
      entityId: created.id,
      newData: {
        registryNumber: created.registryNumber,
        direction: created.direction,
        confidentiality: created.confidentiality,
        parentId: created.parentId,
      },
    });

    const notify = [...new Set([actor.userId, ...initialRecipients])];
    this.events?.sendToUsers(notify, {
      type: 'office.changed',
      correspondenceId: created.id,
    });
    if (initialRecipients.length) {
      this.events?.sendToUsers(initialRecipients, {
        type: 'notification.created',
        correspondenceId: created.id,
      });
    }

    return created;
  }

  async listCorrespondences(actor: OfficeActor, query: CorrespondenceQueryDto = {}) {
    const limit = Math.min(Math.max(Number(query.limit) || 30, 1), 100);
    const offset = Math.max(Number(query.offset) || 0, 0);
    const search = query.search?.trim();

    const where: Prisma.CorrespondenceWhereInput = {
      ...(query.direction && query.direction !== 'all' ? { direction: query.direction } : {}),
      ...(query.status && query.status !== 'all'
        ? { status: query.status }
        : query.includeArchived
          ? {}
          : { status: { not: 'ARCHIVED' } }),
      ...(query.confidentiality && query.confidentiality !== 'all'
        ? { confidentiality: query.confidentiality }
        : {}),
      ...(search
        ? {
            OR: [
              { registryNumber: { contains: search, mode: 'insensitive' } },
              { subject: { contains: search, mode: 'insensitive' } },
              { senderName: { contains: search, mode: 'insensitive' } },
              { recipientName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.correspondence.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit + offset + 50, 200),
      include: {
        createdBy: { select: USER_BRIEF_SELECT },
        senderUser: { select: USER_BRIEF_SELECT },
        department: { select: { id: true, name: true, code: true, managerUserId: true } },
        referrals: {
          orderBy: { createdAt: 'desc' },
          include: {
            fromUser: { select: USER_BRIEF_SELECT },
            toUser: { select: USER_BRIEF_SELECT },
          },
        },
        _count: { select: { replies: true, referrals: true } },
      },
    });

    const visible = rows.filter((l: any) => this.canReadCorrespondence(actor, l));
    return {
      items: visible.slice(offset, offset + limit),
      total: visible.length,
      canRegister: this.caps(actor).canRegisterCorrespondence,
      limit,
      offset,
    };
  }

  async getCorrespondenceDetail(actor: OfficeActor, id: string) {
    const letter: any = await this.prisma.correspondence.findUnique({
      where: { id },
      include: {
        createdBy: { select: USER_BRIEF_SELECT },
        senderUser: { select: USER_BRIEF_SELECT },
        archivedBy: { select: USER_BRIEF_SELECT },
        department: { select: { id: true, name: true, code: true, managerUserId: true } },
        parent: { select: { id: true, registryNumber: true, subject: true } },
        replies: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            registryNumber: true,
            subject: true,
            direction: true,
            status: true,
            createdAt: true,
            createdBy: { select: USER_BRIEF_SELECT },
          },
        },
        referrals: {
          orderBy: { createdAt: 'asc' },
          include: {
            fromUser: { select: USER_BRIEF_SELECT },
            toUser: { select: USER_BRIEF_SELECT },
          },
        },
      },
    });
    if (!letter) throw new NotFoundException('مکاتبهٔ مورد نظر یافت نشد.');
    if (!this.canReadCorrespondence(actor, letter)) {
      throw new ForbiddenException('دسترسی به این مکاتبه برای شما مجاز نیست.');
    }

    return {
      ...letter,
      canArchive: this.caps(actor).canRegisterCorrespondence && letter.status !== 'ARCHIVED',
    };
  }

  async referCorrespondence(actor: OfficeActor, id: string, dto: CreateReferralDto) {
    const letter: any = await this.prisma.correspondence.findUnique({
      where: { id },
      include: {
        department: { select: { managerUserId: true } },
        referrals: { select: { fromUserId: true, toUserId: true } },
      },
    });
    if (!letter) throw new NotFoundException('مکاتبهٔ مورد نظر یافت نشد.');
    if (!this.canReadCorrespondence(actor, letter)) {
      throw new ForbiddenException('مجاز به ارجاع این مکاتبه نیستید.');
    }
    if (letter.status === 'ARCHIVED') {
      throw new BadRequestException('مکاتبهٔ بایگانی‌شده قابل ارجاع جدید نیست.');
    }

    const uniqueTargets = [...new Set(dto.toUserIds)];
    if (!uniqueTargets.length) {
      throw new BadRequestException('حداقل یک مخاطب برای ارجاع انتخاب کنید.');
    }

    const dueAt = dto.dueAt ? new Date(dto.dueAt) : null;
    const createdReferrals = await Promise.all(
      uniqueTargets.map((toUserId) =>
        this.prisma.correspondenceReferral.create({
          data: {
            correspondenceId: id,
            fromUserId: actor.userId,
            toUserId,
            instruction: dto.instruction.trim(),
            dueAt,
            status: 'OPEN',
          },
          include: {
            fromUser: { select: USER_BRIEF_SELECT },
            toUser: { select: USER_BRIEF_SELECT },
          },
        }),
      ),
    );

    if (letter.status === 'REGISTERED') {
      await this.prisma.correspondence.update({
        where: { id },
        data: { status: 'IN_PROGRESS' },
      });
    }

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'CORRESPONDENCE_REFERRED',
      entity: 'Correspondence',
      entityId: id,
      newData: { toUserIds: uniqueTargets, instruction: dto.instruction.trim() },
    });

    this.events?.sendToUsers([...uniqueTargets, actor.userId], {
      type: 'office.changed',
      correspondenceId: id,
    });
    this.events?.sendToUsers(uniqueTargets, {
      type: 'notification.created',
      correspondenceId: id,
    });

    return { count: createdReferrals.length, items: createdReferrals };
  }

  async respondToReferral(actor: OfficeActor, referralId: string, dto: RespondReferralDto) {
    const referral = await this.prisma.correspondenceReferral.findUnique({
      where: { id: referralId },
    });
    if (!referral) throw new NotFoundException('ارجاع مورد نظر یافت نشد.');
    if (referral.toUserId !== actor.userId) {
      throw new ForbiddenException('تنها گیرندهٔ ارجاع می‌تواند وضعیت آن را ثبت کند.');
    }

    const now = new Date();
    const updated = await this.prisma.correspondenceReferral.update({
      where: { id: referralId },
      data: {
        status: dto.status,
        seenAt: referral.seenAt ?? now,
        doneAt: dto.status === 'DONE' ? now : referral.doneAt,
        responseNote: dto.responseNote?.trim() || referral.responseNote,
      },
      include: {
        fromUser: { select: USER_BRIEF_SELECT },
        toUser: { select: USER_BRIEF_SELECT },
      },
    });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'CORRESPONDENCE_REFERRAL_UPDATED',
      entity: 'CorrespondenceReferral',
      entityId: referralId,
      newData: { status: dto.status, responseNote: dto.responseNote?.trim() || null },
    });

    this.events?.sendToUsers([referral.fromUserId, actor.userId], {
      type: 'office.changed',
      correspondenceId: referral.correspondenceId,
    });

    return updated;
  }

  async archiveCorrespondence(
    actor: OfficeActor,
    id: string,
    dto: ArchiveCorrespondenceDto = {},
  ) {
    this.assertCanRegisterCorrespondence(actor);

    const letter: any = await this.prisma.correspondence.findUnique({
      where: { id },
      include: {
        department: { select: { managerUserId: true } },
        referrals: { select: { fromUserId: true, toUserId: true } },
      },
    });
    if (!letter) throw new NotFoundException('مکاتبهٔ مورد نظر یافت نشد.');
    if (!this.canReadCorrespondence(actor, letter)) {
      throw new ForbiddenException('دسترسی به این مکاتبه برای شما مجاز نیست.');
    }

    const now = new Date();
    const archiveCode =
      dto.archiveCode?.trim() || `ARC-${letter.registryNumber}`;
    const updated = await this.prisma.correspondence.update({
      where: { id },
      data: {
        status: 'ARCHIVED',
        archiveCode,
        archivedAt: now,
        archivedById: actor.userId,
      },
    });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'CORRESPONDENCE_ARCHIVED',
      entity: 'Correspondence',
      entityId: id,
      newData: { archiveCode, reason: dto.reason?.trim() || null },
    });

    this.events?.broadcast({ type: 'office.changed', correspondenceId: id });
    return updated;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ۴) کارتابل یکپارچه اداری (بدون وابستگی به انبار و بدون دوگانه‌شماری)
  // ══════════════════════════════════════════════════════════════════════════

  async getKartabl(actor: OfficeActor) {
    const [pendingSteps, openReferrals, myActiveRequests] = await Promise.all([
      this.prisma.adminRequestStep.findMany({
        where: {
          status: 'PENDING',
          request: { status: { in: ['PENDING', 'IN_REVIEW'] } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          request: {
            include: {
              template: { select: { id: true, code: true, name: true } },
              requester: { select: USER_BRIEF_SELECT },
              department: { select: { id: true, name: true, code: true, managerUserId: true } },
              steps: { orderBy: { stepOrder: 'asc' } },
            },
          },
        },
      }),
      this.prisma.correspondenceReferral.findMany({
        where: {
          toUserId: actor.userId,
          status: { in: ['OPEN', 'SEEN'] },
          correspondence: { status: { not: 'ARCHIVED' } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          fromUser: { select: USER_BRIEF_SELECT },
          correspondence: {
            select: {
              id: true,
              registryNumber: true,
              direction: true,
              subject: true,
              priority: true,
              confidentiality: true,
              status: true,
              createdAt: true,
            },
          },
        },
      }),
      this.prisma.adminRequest.findMany({
        where: {
          requesterUserId: actor.userId,
          status: { in: ['PENDING', 'IN_REVIEW', 'RETURNED'] },
        },
        orderBy: { updatedAt: 'desc' },
        take: 50,
        include: {
          template: { select: { id: true, code: true, name: true } },
          steps: {
            orderBy: { stepOrder: 'asc' },
            include: { approverUser: { select: USER_BRIEF_SELECT } },
          },
        },
      }),
    ]);

    // بدون دوگانه‌شماری: هر درخواست حداکثر یک‌بار در صف تأیید کاربر می‌آید
    const seenRequestIds = new Set<string>();
    const pendingApprovals = pendingSteps
      .filter((step: any) => {
        if (step.stepOrder !== step.request?.currentStepOrder) return false;
        if (!this.canActOnStep(actor, step)) return false;
        if (!this.canReadRequest(actor, step.request)) return false;
        if (seenRequestIds.has(step.requestId)) return false;
        seenRequestIds.add(step.requestId);
        return true;
      })
      .map((step: any) => ({
        stepId: step.id,
        stepOrder: step.stepOrder,
        stepTitle: step.title,
        dueAt: step.dueAt,
        request: {
          id: step.request.id,
          requestNumber: step.request.requestNumber,
          title: step.request.title,
          category: step.request.category,
          priority: step.request.priority,
          confidentiality: step.request.confidentiality,
          status: step.request.status,
          version: step.request.version,
          requester: step.request.requester,
          department: step.request.department,
          sourceType: step.request.sourceType,
          sourceId: step.request.sourceId,
          createdAt: step.request.createdAt,
        },
      }));

    const myReturnedCount = myActiveRequests.filter((r: any) => r.status === 'RETURNED').length;

    return {
      pendingApprovals,
      openReferrals,
      myActiveRequests,
      counts: {
        pendingApprovals: pendingApprovals.length,
        openReferrals: openReferrals.length,
        myReturned: myReturnedCount,
        myActiveRequests: myActiveRequests.length,
        totalActionRequired:
          pendingApprovals.length + openReferrals.length + myReturnedCount,
      },
      capabilities: {
        canManageOffice: this.caps(actor).canManageOffice,
        canRegisterCorrespondence: this.caps(actor).canRegisterCorrespondence,
      },
    };
  }
}
