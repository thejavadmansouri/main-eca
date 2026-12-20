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
import { NotificationsService } from '../notifications/notifications.service';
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
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private emitOfficeStepChange(params: {
    requestId: string;
    explicitUserIds: Array<string | null | undefined>;
    step?: {
      approverUserId?: string | null;
      delegatedToUserId?: string | null;
      approverRole?: string | null;
      approverPermission?: string | null;
    } | null;
    alsoNotifyCreated?: boolean;
  }) {
    this.notifications?.invalidateSidebarCache();
    const { requestId, explicitUserIds, step, alsoNotifyCreated } = params;
    const isOpenRoleOrPermStep = Boolean(
      step &&
        !step.approverUserId &&
        !step.delegatedToUserId &&
        (step.approverRole || step.approverPermission),
    );
    if (isOpenRoleOrPermStep) {
      this.events?.broadcast({ type: 'office.changed', requestId });
      if (alsoNotifyCreated) {
        this.events?.broadcast({ type: 'notification.created', requestId });
      }
      return;
    }
    const targets = [...new Set(explicitUserIds.filter(Boolean) as string[])];
    if (targets.length) {
      this.events?.sendToUsers(targets, { type: 'office.changed', requestId });
      if (alsoNotifyCreated) {
        this.events?.sendToUsers(targets, { type: 'notification.created', requestId });
      }
    } else {
      this.events?.broadcast({ type: 'office.changed', requestId });
    }
  }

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

  private isPrismaUniqueViolation(err: any, field?: string): boolean {
    if (!err || err.code !== 'P2002') return false;
    if (!field) return true;
    const target = err.meta?.target;
    if (Array.isArray(target)) return target.includes(field);
    if (typeof target === 'string') return target.includes(field);
    return false;
  }

  private async acquireSequenceLock(db: any, lockKey: string): Promise<void> {
    if (typeof db?.$executeRaw === 'function') {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
    }
  }

  private async nextRequestNumber(db: any = this.prisma, offset = 0): Promise<string> {
    const year = currentJalaliYear();
    const prefix = `REQ-${year}-`;
    let lastSeq = 0;
    if (typeof db.$queryRaw === 'function') {
      const pattern = `^REQ-${year}-[0-9]+$`;
      const rows = await db.$queryRaw<Array<{ max_seq: bigint | number | null }>>`
        SELECT MAX(CAST(SPLIT_PART("requestNumber", '-', 3) AS BIGINT)) AS max_seq
        FROM "AdminRequest"
        WHERE "requestNumber" ~ ${pattern}
      `;
      lastSeq = Number(rows?.[0]?.max_seq ?? 0) || 0;
    } else if (typeof db.adminRequest?.findMany === 'function') {
      const rows = await db.adminRequest.findMany({
        where: { requestNumber: { startsWith: prefix } },
        select: { requestNumber: true },
      });
      for (const r of rows ?? []) {
        const n = Number.parseInt(String(r?.requestNumber ?? '').slice(prefix.length), 10);
        if (Number.isFinite(n) && n > lastSeq) lastSeq = n;
      }
      if (lastSeq === 0 && typeof db.adminRequest?.findFirst === 'function') {
        const latest = await db.adminRequest.findFirst({
          where: { requestNumber: { startsWith: prefix } },
          orderBy: { requestNumber: 'desc' },
          select: { requestNumber: true },
        });
        lastSeq = latest?.requestNumber
          ? Number.parseInt(latest.requestNumber.slice(prefix.length), 10) || 0
          : 0;
      }
    } else {
      const latest = await db.adminRequest.findFirst({
        where: { requestNumber: { startsWith: prefix } },
        orderBy: { requestNumber: 'desc' },
        select: { requestNumber: true },
      });
      lastSeq = latest?.requestNumber
        ? Number.parseInt(latest.requestNumber.slice(prefix.length), 10) || 0
        : 0;
    }
    return `${prefix}${String(lastSeq + 1 + offset).padStart(4, '0')}`;
  }

  private async nextRegistryNumber(db: any = this.prisma, offset = 0): Promise<string> {
    const year = currentJalaliYear();
    const prefix = `SEC-${year}-`;
    let lastSeq = 0;
    if (typeof db.$queryRaw === 'function') {
      const pattern = `^SEC-${year}-[0-9]+$`;
      const rows = await db.$queryRaw<Array<{ max_seq: bigint | number | null }>>`
        SELECT MAX(CAST(SPLIT_PART("registryNumber", '-', 3) AS BIGINT)) AS max_seq
        FROM "Correspondence"
        WHERE "registryNumber" ~ ${pattern}
      `;
      lastSeq = Number(rows?.[0]?.max_seq ?? 0) || 0;
    } else if (typeof db.correspondence?.findMany === 'function') {
      const rows = await db.correspondence.findMany({
        where: { registryNumber: { startsWith: prefix } },
        select: { registryNumber: true },
      });
      for (const r of rows ?? []) {
        const n = Number.parseInt(String(r?.registryNumber ?? '').slice(prefix.length), 10);
        if (Number.isFinite(n) && n > lastSeq) lastSeq = n;
      }
      if (lastSeq === 0 && typeof db.correspondence?.findFirst === 'function') {
        const latest = await db.correspondence.findFirst({
          where: { registryNumber: { startsWith: prefix } },
          orderBy: { registryNumber: 'desc' },
          select: { registryNumber: true },
        });
        lastSeq = latest?.registryNumber
          ? Number.parseInt(latest.registryNumber.slice(prefix.length), 10) || 0
          : 0;
      }
    } else {
      const latest = await db.correspondence.findFirst({
        where: { registryNumber: { startsWith: prefix } },
        orderBy: { registryNumber: 'desc' },
        select: { registryNumber: true },
      });
      lastSeq = latest?.registryNumber
        ? Number.parseInt(latest.registryNumber.slice(prefix.length), 10) || 0
        : 0;
    }
    return `${prefix}${String(lastSeq + 1 + offset).padStart(4, '0')}`;
  }

  private getEffectiveActorPermissions(actor: OfficeActor): string[] {
    if (actor.kioskDualActor) {
      const stationPerms = new Set(actor.kioskDualActor.station.permissions ?? []);
      const opPerms = actor.kioskDualActor.operator.permissions ?? [];
      if (stationPerms.has('*')) return opPerms.filter(Boolean);
      if (opPerms.includes('*')) return [...stationPerms].filter(Boolean);
      return opPerms.filter((p) => p && stationPerms.has(p));
    }
    return Array.isArray(actor.permissions) ? actor.permissions.filter(Boolean) : [];
  }

  private buildRolePermStepClause(actor: OfficeActor): Prisma.AdminRequestStepWhereInput[] {
    const clauses: Prisma.AdminRequestStepWhereInput[] = [
      { approverUserId: actor.userId },
      { delegatedToUserId: actor.userId },
    ];
    const openRoleOrPerm: Prisma.AdminRequestStepWhereInput[] = [];
    if (actor.role) {
      openRoleOrPerm.push({ approverRole: actor.role });
    }
    const perms = this.getEffectiveActorPermissions(actor);
    if (perms.includes('*')) {
      openRoleOrPerm.push({ approverPermission: { not: null } });
    } else if (perms.length) {
      openRoleOrPerm.push({ approverPermission: { in: perms } });
    }
    if (openRoleOrPerm.length) {
      clauses.push({
        AND: [
          { approverUserId: null },
          { delegatedToUserId: null },
          { OR: openRoleOrPerm },
        ],
      });
    }
    return clauses;
  }

  /**
   * بررسی تداخل مرخصی داخل همان تراکنش تصمیم‌گیری کارتابل تا در صورت تداخل،
   * کل تراکنش (AdminRequest، AdminRequestStep و EmployeeLeave) اتمیک Rollback شود (STAB-13/STAB-17).
   */
  private async assertNoOverlappingLeaveInTx(tx: any, leave: any): Promise<void> {
    if (typeof tx.employeeLeave?.findMany !== 'function') return;
    const start = new Date(leave.startDate);
    const end = new Date(leave.endDate);
    const startDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate(), 0, 0, 0, 0));
    const endDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate(), 23, 59, 59, 999));

    const existingLeaves = await tx.employeeLeave.findMany({
      where: {
        employeeId: leave.employeeId,
        status: 'APPROVED',
        id: { not: leave.id },
        startDate: { lte: endDay },
        endDate: { gte: startDay },
      },
      select: {
        id: true,
        leaveType: true,
        startDate: true,
        endDate: true,
        hours: true,
      },
    });
    if (!existingLeaves.length) return;

    const nonHourly = existingLeaves.filter((l: any) => l.leaveType !== 'HOURLY');
    if (leave.leaveType !== 'HOURLY') {
      throw new BadRequestException(
        'برای این پرسنل در بازهٔ انتخابی پیش‌تر مرخصی تأییدشده ثبت شده است.',
      );
    }
    if (nonHourly.length > 0) {
      throw new BadRequestException(
        'در این تاریخ پیش‌تر مرخصی روزانه تأییدشده ثبت شده است و امکان ثبت مرخصی ساعتی وجود ندارد.',
      );
    }

    let maxHourly = 4;
    if (typeof tx.payrollSetting?.findFirst === 'function') {
      const setting = await tx.payrollSetting.findFirst({
        orderBy: { year: 'desc' },
        select: { maxHourlyLeaveHoursPerDay: true },
      });
      if (setting?.maxHourlyLeaveHoursPerDay && setting.maxHourlyLeaveHoursPerDay > 0) {
        maxHourly = Number(setting.maxHourlyLeaveHoursPerDay);
      }
    }
    const existingHours = existingLeaves.reduce(
      (sum: number, l: any) => sum + (Number(l.hours) || 0),
      0,
    );
    const totalHours = existingHours + (Number(leave.hours) || 0);
    if (totalHours > maxHourly) {
      throw new BadRequestException(
        `مجموع ساعات مرخصی ساعتی این روز (${totalHours} ساعت) از سقف مجاز روزانه (${maxHourly} ساعت) بیشتر است.`,
      );
    }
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

  private async resolveConcreteSteps(
    params: {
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
    },
    db: any = this.prisma,
  ) {
    const employee =
      params.subjectEmployeeId
        ? await db.employee.findUnique({
            where: { id: params.subjectEmployeeId },
            select: {
              id: true,
              supervisorUserId: true,
              departmentId: true,
              department: { select: { id: true, managerUserId: true } },
            },
          })
        : await db.employee.findFirst({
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
    if (!deptManagerUserId && effectiveDeptId && typeof db.department?.findUnique === 'function') {
      const dept = await db.department.findUnique({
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

  private getRequestInclude() {
    return {
      template: { select: { id: true, code: true, name: true } },
      requester: { select: USER_BRIEF_SELECT },
      department: { select: { id: true, name: true, code: true } },
      steps: {
        orderBy: { stepOrder: 'asc' as const },
        include: {
          approverUser: { select: USER_BRIEF_SELECT },
          delegatedToUser: { select: USER_BRIEF_SELECT },
        },
      },
    };
  }

  async emitCreateRequestEffects(actor: OfficeActor, created: any) {
    if (!created || created.deduplicated) return;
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

    const firstStep = created.steps?.[0];
    this.emitOfficeStepChange({
      requestId: created.id,
      explicitUserIds: [actor.userId, firstStep?.approverUserId, firstStep?.delegatedToUserId],
      step: firstStep,
      alsoNotifyCreated: Boolean(firstStep),
    });
  }

  /**
   * ساخت درخواست اداری درون تراکنش caller (بدون emit ممیزی/رویداد پیش از commit).
   * برای پیوند اتمیک با HR (`06.05-F02` و `S6-HR`) استفاده می‌شود.
   */
  async createRequestInTx(
    tx: any,
    actor: OfficeActor,
    dto: CreateAdminRequestDto,
    attemptOffset = 0,
  ) {
    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    const createInclude = this.getRequestInclude();
    const year = currentJalaliYear();
    await this.acquireSequenceLock(tx, `office:req:${year}`);

    if (idempotencyKey) {
      const existing = await tx.adminRequest.findUnique({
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
      template = await tx.workflowTemplate.findUnique({
        where: { id: dto.templateId },
        include: { steps: { orderBy: { stepOrder: 'asc' } } },
      });
      if (!template || !template.isActive) {
        throw new NotFoundException('قالب فرم انتخاب‌شده یافت نشد یا غیرفعال است.');
      }
      this.validateRequiredFormFields(template.fieldSchema, dto.formData);
    }

    const { concreteSteps, resolvedEmployeeId, resolvedDepartmentId } =
      await this.resolveConcreteSteps(
        {
          templateSteps: template?.steps ?? [],
          requesterUserId: actor.userId,
          subjectEmployeeId: dto.subjectEmployeeId ?? null,
          departmentId: dto.departmentId ?? null,
        },
        tx,
      );

    const requestNumber = await this.nextRequestNumber(tx, attemptOffset);
    const created = await tx.adminRequest.create({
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
      include: createInclude,
    });
    return { ...created, deduplicated: false };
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

    const createInclude = this.getRequestInclude();
    let created: any = null;
    for (let attempt = 0; attempt < 12; attempt++) {
      try {
        created = await this.runTx((tx) => this.createRequestInTx(tx, actor, dto, attempt));
        if (created?.deduplicated) {
          return created;
        }
        break;
      } catch (err: any) {
        if (idempotencyKey && this.isPrismaUniqueViolation(err, 'idempotencyKey')) {
          const dup = await this.prisma.adminRequest.findUnique({
            where: { idempotencyKey },
            include: createInclude,
          });
          if (dup) {
            if (dup.requesterUserId !== actor.userId) {
              throw new ConflictException(
                'کلید یکتای ارسال قبلاً توسط کاربر دیگری استفاده شده است.',
              );
            }
            return { ...dup, deduplicated: true };
          }
        }
        if (this.isPrismaUniqueViolation(err, 'requestNumber') && attempt < 11) {
          continue;
        }
        throw err;
      }
    }
    if (!created) {
      throw new ConflictException('تولید شماره درخواست اداری به دلیل هم‌زمانی ممکن نشد؛ لطفاً دوباره تلاش کنید.');
    }

    await this.emitCreateRequestEffects(actor, created);

    return { ...created, deduplicated: false };
  }

  async listRequests(actor: OfficeActor, query: AdminRequestQueryDto = {}) {
    const limit = Math.min(Math.max(Number(query.limit) || 30, 1), 100);
    const offset = Math.max(Number(query.offset) || 0, 0);
    const search = query.search?.trim();
    const scope = query.scope ?? 'all';

    const andFilters: Prisma.AdminRequestWhereInput[] = [];
    if (query.status && query.status !== 'all') andFilters.push({ status: query.status });
    if (query.category) andFilters.push({ category: query.category });
    if (search) {
      andFilters.push({
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { requestNumber: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
        ],
      });
    }
    if (scope === 'mine') {
      andFilters.push({ requesterUserId: actor.userId });
    } else if (actor.role !== 'ADMIN') {
      const stepClauses: Prisma.AdminRequestStepWhereInput[] = [
        { decidedById: actor.userId },
        ...this.buildRolePermStepClause(actor),
      ];
      if (this.caps(actor).canManageOffice) {
        andFilters.push({
          OR: [
            { confidentiality: { not: 'CONFIDENTIAL' } },
            { requesterUserId: actor.userId },
            { steps: { some: { OR: stepClauses } } },
          ],
        });
      } else {
        andFilters.push({
          OR: [
            { requesterUserId: actor.userId },
            { confidentiality: 'NORMAL', department: { managerUserId: actor.userId } },
            { steps: { some: { OR: stepClauses } } },
          ],
        });
      }
    }
    if (scope === 'approvals') {
      andFilters.push({
        status: { in: ['PENDING', 'IN_REVIEW'] },
        requesterUserId: { not: actor.userId },
        ...(actor.role === 'ADMIN'
          ? {
              steps: {
                some: {
                  status: 'PENDING',
                },
              },
            }
          : {
              steps: {
                some: {
                  status: 'PENDING',
                  OR: this.buildRolePermStepClause(actor),
                },
              },
            }),
      });
    }

    const where: Prisma.AdminRequestWhereInput = andFilters.length ? { AND: andFilters } : {};
    const include = {
      template: { select: { id: true, code: true, name: true, fieldSchema: true } },
      requester: { select: USER_BRIEF_SELECT },
      department: { select: { id: true, name: true, code: true, managerUserId: true } },
      steps: {
        orderBy: { stepOrder: 'asc' as const },
        include: {
          approverUser: { select: USER_BRIEF_SELECT },
          delegatedToUser: { select: USER_BRIEF_SELECT },
          decidedBy: { select: USER_BRIEF_SELECT },
        },
      },
    };
    const hasCount = typeof this.prisma.adminRequest.count === 'function';

    const mapItem = (r: any) => {
      const currentStep = (r.steps ?? []).find(
        (s: any) => s.stepOrder === r.currentStepOrder && s.status === 'PENDING',
      );
      return {
        ...r,
        canActCurrentStep: Boolean(
          currentStep &&
            r.requesterUserId !== actor.userId &&
            this.canActOnStep(actor, currentStep),
        ),
      };
    };

    if (hasCount) {
      const [rows, dbTotal] = await Promise.all([
        this.prisma.adminRequest.findMany({
          where,
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
          skip: offset,
          take: limit,
          include,
        }),
        this.prisma.adminRequest.count({ where }),
      ]);

      const visible = rows.filter((r: any) => {
        if (!this.canReadRequest(actor, r)) return false;
        if (scope === 'approvals') {
          const pendingStep = (r.steps ?? []).find(
            (s: any) => s.status === 'PENDING' && s.stepOrder === r.currentStepOrder,
          );
          return Boolean(pendingStep && this.canActOnStep(actor, pendingStep));
        }
        return true;
      });

      return {
        items: visible.map(mapItem),
        total: dbTotal,
        limit,
        offset,
      };
    }

    const rows = await this.prisma.adminRequest.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      include,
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

    return {
      items: filtered.slice(offset, offset + limit).map(mapItem),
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
      canActCurrentStep: Boolean(
        currentStep &&
          request.requesterUserId !== actor.userId &&
          this.canActOnStep(actor, currentStep),
      ),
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

      // همگام‌سازی اتمیک با سند تخصصی HR (مرخصی / مساعده) درون همان تراکنش (STAB-13 & STAB-17)
      let hrSynced = false;
      if (
        (nextRequestStatus === 'APPROVED' || nextRequestStatus === 'REJECTED') &&
        request.sourceType === 'employee_leave' &&
        request.sourceId &&
        typeof tx.employeeLeave?.findUnique === 'function'
      ) {
        const linkedLeave = await tx.employeeLeave.findUnique({
          where: { id: request.sourceId },
        });
        if (!linkedLeave) {
          throw new NotFoundException('درخواست مرخصی متصل به این گردش کار یافت نشد.');
        }
        if (linkedLeave.status !== 'PENDING') {
          throw new ConflictException('وضعیت این درخواست مرخصی هم‌زمان تغییر کرده است.');
        }
        if (nextRequestStatus === 'APPROVED') {
          await this.assertNoOverlappingLeaveInTx(tx, linkedLeave);
        }
        if (typeof tx.employeeLeave.updateMany === 'function') {
          const lvUpdated = await tx.employeeLeave.updateMany({
            where: { id: request.sourceId, status: 'PENDING' },
            data: {
              status: nextRequestStatus,
              approvedById: actor.userId,
              approvedAt: now,
              managerNotes: comment ?? linkedLeave.managerNotes ?? null,
            },
          });
          if (lvUpdated.count !== 1) {
            throw new ConflictException('وضعیت این مرخصی هم‌زمان تغییر کرده است؛ تراکنش لغو شد.');
          }
        } else {
          await tx.employeeLeave.update({
            where: { id: request.sourceId },
            data: {
              status: nextRequestStatus,
              approvedById: actor.userId,
              approvedAt: now,
              managerNotes: comment ?? linkedLeave.managerNotes ?? null,
            },
          });
        }
        hrSynced = true;
      } else if (
        (nextRequestStatus === 'APPROVED' || nextRequestStatus === 'REJECTED') &&
        request.sourceType === 'salary_advance' &&
        request.sourceId &&
        typeof tx.salaryAdvance?.findUnique === 'function'
      ) {
        const linkedAdv = await tx.salaryAdvance.findUnique({
          where: { id: request.sourceId },
        });
        if (!linkedAdv) {
          throw new NotFoundException('درخواست مساعده متصل به این گردش کار یافت نشد.');
        }
        if (linkedAdv.status !== 'PENDING') {
          throw new ConflictException('وضعیت این درخواست مساعده هم‌زمان تغییر کرده است.');
        }
        // هرگز در مرحلهٔ تأیید، وضعیت PAID یا paidDate تنظیم نمی‌شود!
        if (typeof tx.salaryAdvance.updateMany === 'function') {
          const advUpdated = await tx.salaryAdvance.updateMany({
            where: { id: request.sourceId, status: 'PENDING' },
            data: {
              status: nextRequestStatus,
              approvedById: actor.userId,
              approvedAt: now,
              managerNotes: comment ?? linkedAdv.managerNotes ?? null,
            },
          });
          if (advUpdated.count !== 1) {
            throw new ConflictException('وضعیت این مساعده هم‌زمان تغییر کرده است؛ تراکنش لغو شد.');
          }
        } else {
          await tx.salaryAdvance.update({
            where: { id: request.sourceId },
            data: {
              status: nextRequestStatus,
              approvedById: actor.userId,
              approvedAt: now,
              managerNotes: comment ?? linkedAdv.managerNotes ?? null,
            },
          });
        }
        hrSynced = true;
      }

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
        hrSynced,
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

    this.notifications?.invalidateSidebarCache();
    const targets = [
      result.requesterUserId,
      result.nextApproverUserId,
      actor.userId,
    ].filter(Boolean) as string[];
    if (result.nextApproverUserId === null && dto.action === 'APPROVE' && (result.status === 'IN_REVIEW' || result.status === 'PENDING')) {
      // مرحلهٔ بعدی مبتنی بر نقش یا مجوز است (approverUserId ندارد)؛ باید broadcast شود
      this.notifications?.invalidateSidebarCache();
    this.events?.broadcast({ type: 'office.changed', requestId: id });
      this.events?.broadcast({ type: 'notification.created', requestId: id });
    } else {
      this.events?.sendToUsers(targets, { type: 'office.changed', requestId: id });
      this.events?.sendToUsers(targets, { type: 'notification.created', requestId: id });
    }

    return result;
  }

  private parseAdvanceResubmitFields(
    existingFormData: unknown,
    incomingFormData: Record<string, unknown> | undefined,
    incomingDescription: string | undefined,
  ) {
    const base =
      existingFormData && typeof existingFormData === 'object' && !Array.isArray(existingFormData)
        ? { ...(existingFormData as Record<string, unknown>) }
        : {};
    const merged: Record<string, unknown> = incomingFormData
      ? { ...base, ...incomingFormData }
      : base;

    const rawAmount = merged.amount;
    const amount =
      typeof rawAmount === 'number'
        ? rawAmount
        : typeof rawAmount === 'string' && rawAmount.trim() !== ''
          ? Number(rawAmount.trim())
          : Number.NaN;
    if (!Number.isFinite(amount) || amount < 1 || amount > 1_000_000_000_000) {
      throw new BadRequestException('مبلغ مساعده باید عددی معتبر و بیشتر از صفر باشد.');
    }

    const rawYear = merged.periodYear;
    const periodYear =
      typeof rawYear === 'number'
        ? rawYear
        : typeof rawYear === 'string' && rawYear.trim() !== ''
          ? Number(rawYear.trim())
          : Number.NaN;
    if (!Number.isInteger(periodYear) || periodYear < 1300 || periodYear > 1500) {
      throw new BadRequestException('سال دوره مساعده باید عدد صحیح بین ۱۳۰۰ تا ۱۵۰۰ باشد.');
    }

    const rawMonth = merged.periodMonth;
    const periodMonth =
      typeof rawMonth === 'number'
        ? rawMonth
        : typeof rawMonth === 'string' && rawMonth.trim() !== ''
          ? Number(rawMonth.trim())
          : Number.NaN;
    if (!Number.isInteger(periodMonth) || periodMonth < 1 || periodMonth > 12) {
      throw new BadRequestException('ماه دوره مساعده باید عدد صحیح بین ۱ تا ۱۲ باشد.');
    }

    let paymentMethod: string | undefined;
    if (
      merged.paymentMethod !== undefined &&
      merged.paymentMethod !== null &&
      String(merged.paymentMethod).trim() !== ''
    ) {
      const pm = String(merged.paymentMethod).trim();
      if (!['CASH', 'TRANSFER', 'CARD'].includes(pm)) {
        throw new BadRequestException('روش پرداخت مساعده معتبر نیست.');
      }
      paymentMethod = pm;
      merged.paymentMethod = pm;
    }

    merged.amount = amount;
    merged.periodYear = periodYear;
    merged.periodMonth = periodMonth;

    let reasonUpdate: string | null | undefined;
    if (incomingDescription !== undefined) {
      reasonUpdate = incomingDescription.trim() || null;
    } else if (incomingFormData && Object.prototype.hasOwnProperty.call(incomingFormData, 'reason')) {
      reasonUpdate = String(incomingFormData.reason ?? '').trim() || null;
    }

    return {
      normalizedFormData: merged,
      advanceData: {
        amount,
        periodYear,
        periodMonth,
        ...(paymentMethod ? { paymentMethod } : {}),
        ...(reasonUpdate !== undefined ? { reason: reasonUpdate } : {}),
      },
    };
  }

  /** ارسال مجدد درخواست بازگشت‌داده‌شده توسط متقاضی پس از اصلاح. */
  async resubmitRequest(actor: OfficeActor, id: string, dto: ResubmitAdminRequestDto) {
    const existing: any = await this.prisma.adminRequest.findUnique({
      where: { id },
      include: {
        template: { select: { id: true, fieldSchema: true } },
        steps: { orderBy: { stepOrder: 'asc' } },
      },
    });
    if (!existing) throw new NotFoundException('درخواست اداری یافت نشد.');
    if (existing.requesterUserId !== actor.userId) {
      throw new ForbiddenException('تنها ثبت‌کنندهٔ درخواست مجاز به اصلاح و ارسال مجدد است.');
    }
    if (existing.status !== 'RETURNED') {
      throw new BadRequestException('فقط درخواست‌های بازگشت‌داده‌شده قابل ارسال مجدد هستند.');
    }

    const advanceSync =
      existing.sourceType === 'salary_advance' && existing.sourceId
        ? this.parseAdvanceResubmitFields(existing.formData, dto.formData, dto.description)
        : null;

    const mergedFormData = advanceSync
      ? advanceSync.normalizedFormData
      : dto.formData !== undefined
        ? dto.formData
        : (existing.formData as Record<string, unknown> | undefined);
    if (existing.template?.fieldSchema) {
      this.validateRequiredFormFields(existing.template.fieldSchema, mergedFormData);
    }

    const returnedStep = existing.steps.find((s: any) => s.stepOrder === existing.currentStepOrder);
    const updated = await this.runTx(async (tx) => {
      if (
        existing.sourceType === 'salary_advance' &&
        existing.sourceId &&
        advanceSync &&
        typeof tx.salaryAdvance?.findUnique === 'function'
      ) {
        const linkedAdvance = await tx.salaryAdvance.findUnique({
          where: { id: existing.sourceId },
        });
        if (!linkedAdvance) {
          throw new NotFoundException('درخواست مساعده متصل به این گردش کار یافت نشد.');
        }
        if (linkedAdvance.status !== 'PENDING') {
          throw new ConflictException(
            'فقط مساعده در وضعیت انتظار بررسی قابل اصلاح و ارسال مجدد است.',
          );
        }
        if (typeof tx.salaryAdvance.updateMany === 'function') {
          const advUpdated = await tx.salaryAdvance.updateMany({
            where: { id: existing.sourceId, status: 'PENDING' },
            data: advanceSync.advanceData,
          });
          if (advUpdated.count !== 1) {
            throw new ConflictException(
              'وضعیت این مساعده هم‌زمان تغییر کرده است؛ ارسال مجدد لغو شد.',
            );
          }
        } else {
          await tx.salaryAdvance.update({
            where: { id: existing.sourceId },
            data: advanceSync.advanceData,
          });
        }
      }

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
          ...(advanceSync
            ? { formData: advanceSync.normalizedFormData as Prisma.InputJsonValue }
            : dto.formData !== undefined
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

    this.emitOfficeStepChange({
      requestId: id,
      explicitUserIds: [
        actor.userId,
        returnedStep?.approverUserId,
        returnedStep?.delegatedToUserId,
      ],
      step: returnedStep,
      alsoNotifyCreated: true,
    });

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

    this.notifications?.invalidateSidebarCache();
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
      const cancelNote = dto.reason?.trim() || 'لغو درخواست در کارتابل اداری';
      if (
        existing.sourceType === 'employee_leave' &&
        existing.sourceId &&
        typeof tx.employeeLeave?.updateMany === 'function'
      ) {
        await tx.employeeLeave.updateMany({
          where: { id: existing.sourceId, status: 'PENDING' },
          data: { status: 'REJECTED', managerNotes: cancelNote },
        });
      } else if (
        existing.sourceType === 'salary_advance' &&
        existing.sourceId &&
        typeof tx.salaryAdvance?.updateMany === 'function'
      ) {
        await tx.salaryAdvance.updateMany({
          where: { id: existing.sourceId, status: 'PENDING' },
          data: { status: 'REJECTED', managerNotes: cancelNote },
        });
      }
      return next;
    });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'ADMIN_REQUEST_CANCELLED',
      entity: 'AdminRequest',
      entityId: id,
      newData: { reason: dto.reason?.trim() || null },
    });

    this.notifications?.invalidateSidebarCache();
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

    if (dto.linkedRequestId) {
      const linkedReq = await this.prisma.adminRequest.findUnique({
        where: { id: dto.linkedRequestId },
        include: {
          department: { select: { managerUserId: true } },
          steps: {
            select: {
              approverUserId: true,
              delegatedToUserId: true,
              decidedById: true,
              approverRole: true,
              approverPermission: true,
            },
          },
        },
      });
      if (!linkedReq) {
        throw new NotFoundException('درخواست اداری متصل یافت نشد.');
      }
      if (!this.canReadRequest(actor, linkedReq)) {
        throw new ForbiddenException('دسترسی به درخواست اداری متصل برای شما مجاز نیست.');
      }
    }

    const initialRecipients = [...new Set(dto.initialReferToUserIds ?? [])];
    if (initialRecipients.length && typeof this.prisma.user?.findMany === 'function') {
      const activeUsers = await this.prisma.user.findMany({
        where: { id: { in: initialRecipients }, isActive: true },
        select: { id: true },
      });
      if (activeUsers.length !== initialRecipients.length) {
        throw new BadRequestException('یک یا چند مخاطب ارجاع یافت نشد یا غیرفعال است.');
      }
    }

    const corrInclude = {
      createdBy: { select: USER_BRIEF_SELECT },
      senderUser: { select: USER_BRIEF_SELECT },
      department: { select: { id: true, name: true, code: true } },
      referrals: {
        include: {
          fromUser: { select: USER_BRIEF_SELECT },
          toUser: { select: USER_BRIEF_SELECT },
        },
      },
    };

    let created: any = null;
    for (let attempt = 0; attempt < 12; attempt++) {
      try {
        created = await this.runTx(async (tx) => {
          const year = currentJalaliYear();
          await this.acquireSequenceLock(tx, `office:sec:${year}`);
          const registryNumber = await this.nextRegistryNumber(tx, attempt);
          const corr = await tx.correspondence.create({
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
            include: corrInclude,
          });
          if (parent && parent.status !== 'ARCHIVED') {
            await tx.correspondence.update({
              where: { id: parent.id },
              data: { status: 'ANSWERED' },
            });
          }
          return corr;
        });
        break;
      } catch (err: any) {
        if (this.isPrismaUniqueViolation(err, 'registryNumber') && attempt < 11) {
          continue;
        }
        throw err;
      }
    }
    if (!created) {
      throw new ConflictException('تولید شماره دبیرخانه به دلیل هم‌زمانی ممکن نشد؛ لطفاً دوباره تلاش کنید.');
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

    this.notifications?.invalidateSidebarCache();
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

    const andFilters: Prisma.CorrespondenceWhereInput[] = [];
    if (query.direction && query.direction !== 'all') {
      andFilters.push({ direction: query.direction });
    }
    if (query.status && query.status !== 'all') {
      andFilters.push({ status: query.status });
    } else if (!query.includeArchived) {
      andFilters.push({ status: { not: 'ARCHIVED' } });
    }
    if (query.confidentiality && query.confidentiality !== 'all') {
      andFilters.push({ confidentiality: query.confidentiality });
    }
    if (search) {
      andFilters.push({
        OR: [
          { registryNumber: { contains: search, mode: 'insensitive' } },
          { subject: { contains: search, mode: 'insensitive' } },
          { senderName: { contains: search, mode: 'insensitive' } },
          { recipientName: { contains: search, mode: 'insensitive' } },
        ],
      });
    }
    if (actor.role !== 'ADMIN') {
      const ownOrReferred: Prisma.CorrespondenceWhereInput[] = [
        { createdById: actor.userId },
        { senderUserId: actor.userId },
        {
          referrals: {
            some: {
              OR: [{ fromUserId: actor.userId }, { toUserId: actor.userId }],
            },
          },
        },
      ];
      if (this.caps(actor).canManageOffice) {
        andFilters.push({
          OR: [{ confidentiality: { not: 'CONFIDENTIAL' } }, ...ownOrReferred],
        });
      } else {
        andFilters.push({
          OR: [
            ...ownOrReferred,
            ...(this.caps(actor).canRegisterCorrespondence
              ? [{ confidentiality: 'NORMAL' }]
              : []),
            { confidentiality: 'NORMAL', department: { managerUserId: actor.userId } },
          ],
        });
      }
    }

    const where: Prisma.CorrespondenceWhereInput = andFilters.length ? { AND: andFilters } : {};
    const include = {
      createdBy: { select: USER_BRIEF_SELECT },
      senderUser: { select: USER_BRIEF_SELECT },
      department: { select: { id: true, name: true, code: true, managerUserId: true } },
      referrals: {
        orderBy: { createdAt: 'desc' as const },
        include: {
          fromUser: { select: USER_BRIEF_SELECT },
          toUser: { select: USER_BRIEF_SELECT },
        },
      },
      _count: { select: { replies: true, referrals: true } },
    };
    const hasCount = typeof this.prisma.correspondence.count === 'function';

    if (hasCount) {
      const [rows, dbTotal] = await Promise.all([
        this.prisma.correspondence.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: offset,
          take: limit,
          include,
        }),
        this.prisma.correspondence.count({ where }),
      ]);

      const visible = rows.filter((l: any) => this.canReadCorrespondence(actor, l));
      return {
        items: visible,
        total: dbTotal,
        canRegister: this.caps(actor).canRegisterCorrespondence,
        limit,
        offset,
      };
    }

    const rows = await this.prisma.correspondence.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include,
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
    if (typeof this.prisma.user?.findMany === 'function') {
      const activeUsers = await this.prisma.user.findMany({
        where: { id: { in: uniqueTargets }, isActive: true },
        select: { id: true },
      });
      if (activeUsers.length !== uniqueTargets.length) {
        throw new BadRequestException('یک یا چند مخاطب ارجاع یافت نشد یا غیرفعال است.');
      }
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

    this.notifications?.invalidateSidebarCache();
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

    this.notifications?.invalidateSidebarCache();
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

    this.notifications?.invalidateSidebarCache();
    this.events?.broadcast({ type: 'office.changed', correspondenceId: id });
    return updated;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ۴) کارتابل یکپارچه اداری (بدون وابستگی به انبار و بدون دوگانه‌شماری)
  // ══════════════════════════════════════════════════════════════════════════

  async getKartabl(actor: OfficeActor) {
    const pendingStepWhere: Prisma.AdminRequestStepWhereInput = {
      status: 'PENDING',
      request: {
        status: { in: ['PENDING', 'IN_REVIEW'] },
        requesterUserId: { not: actor.userId },
      },
      ...(actor.role === 'ADMIN'
        ? {}
        : { OR: this.buildRolePermStepClause(actor) }),
    };

    const [pendingSteps, openReferrals, myActiveRequests] = await Promise.all([
      this.prisma.adminRequestStep.findMany({
        where: pendingStepWhere,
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
