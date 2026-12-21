import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  Role,
  ShiftChecklistRunStatus,
  ShiftChecklistTargetMode,
  ShiftChecklistTrigger,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { tehranDateKey } from '../common/tehran-day';
import {
  CANONICAL_STATION_ORDER,
  STATION_LABELS_FA,
  normalizeStationCode,
} from '../wood-industry/station-registry';
import {
  type CreateShiftChecklistTemplateDto,
  type ShiftChecklistAssigneeInputDto,
  type SubmitShiftChecklistDto,
  type UpdateShiftChecklistTemplateDto,
} from './dto/shift-checklist.dto';

export interface ResolvedChecklistActor {
  actorKey: string;
  userId: string | null;
  employeeId: string | null;
  stationUserId: string | null;
  actorName: string;
  role: Role | null;
  departmentId: string | null;
  departmentName: string | null;
  jobTitle: string | null;
  stationCode: string | null;
  assignedStationCodes: string[];
  isKioskOperator: boolean;
}

const ROLE_LABELS_FA: Record<Role, string> = {
  ADMIN: 'مدیر کل',
  MANAGER: 'مدیر کارگاه / انبار',
  STAFF: 'کارگر / اپراتور',
  SALES: 'فروشنده / کارشناس فروش',
};

const VALID_DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

const TEMPLATE_INCLUDE = {
  items: {
    where: { isActive: true },
    orderBy: [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }],
  },
  assignees: {
    include: {
      user: {
        select: { id: true, fullName: true, username: true, role: true },
      },
      employee: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          personnelCode: true,
          jobTitle: true,
          userId: true,
          departmentId: true,
        },
      },
    },
  },
  createdBy: {
    select: { id: true, fullName: true },
  },
} satisfies Prisma.ShiftChecklistTemplateInclude;

function normalizeStationList(codes?: string[] | null): string[] {
  if (!Array.isArray(codes)) return [];
  const unique = new Set<string>();
  for (const raw of codes) {
    const norm = normalizeStationCode(raw);
    if (norm) unique.add(norm);
  }
  return Array.from(unique);
}

function normalizeStringList(values?: string[] | null): string[] {
  if (!Array.isArray(values)) return [];
  const unique = new Set<string>();
  for (const raw of values) {
    const cleaned = String(raw ?? '').trim();
    if (cleaned) unique.add(cleaned);
  }
  return Array.from(unique);
}

function dedupeAssignees(
  assignees?: ShiftChecklistAssigneeInputDto[] | null,
): Array<{ userId: string | null; employeeId: string | null }> {
  if (!Array.isArray(assignees)) return [];
  const seen = new Set<string>();
  const result: Array<{ userId: string | null; employeeId: string | null }> = [];
  for (const row of assignees) {
    const userId = row?.userId?.trim() || null;
    const employeeId = row?.employeeId?.trim() || null;
    if (!userId && !employeeId) continue;
    const key = `${userId ?? ''}|${employeeId ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ userId, employeeId });
  }
  return result;
}

function normalizeDeviceType(raw?: string | null): 'MOBILE' | 'STATION_TABLET' | 'WEB' {
  const value = String(raw ?? '').trim().toUpperCase();
  if (value === 'STATION_TABLET' || value === 'TABLET' || value === 'STATION') {
    return 'STATION_TABLET';
  }
  if (value === 'WEB') return 'WEB';
  return 'MOBILE';
}

function safeWorkDate(raw?: string | null): string {
  const cleaned = String(raw ?? '').trim();
  if (cleaned && VALID_DATE_KEY_RE.test(cleaned)) return cleaned;
  return tehranDateKey();
}

@Injectable()
export class ShiftChecklistsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
  ) {}

  private emitChanged(payload: { templateId?: string | null; runId?: string | null } = {}) {
    try {
      this.events?.broadcast?.({
        type: 'shift-checklist.changed',
        templateId: payload.templateId ?? null,
        runId: payload.runId ?? null,
      });
    } catch {
      // Realtime notification must never fail the committed operation.
    }
  }

  /**
   * هویت مؤثر را برای تبلت مشترک (با پین کیوسک) یا حساب شخصی استخراج می‌کند.
   */
  async resolveActor(
    req: any,
    rawStationCode?: string | null,
  ): Promise<ResolvedChecklistActor> {
    const normalizedQueryStation = normalizeStationCode(rawStationCode) || null;
    const kiosk = req?.kioskOperator;
    const reqUser = req?.user;

    let userId: string | null = null;
    let employeeId: string | null = null;
    let stationUserId: string | null = null;
    let isKioskOperator = false;

    if (kiosk?.employeeId) {
      isKioskOperator = true;
      employeeId = String(kiosk.employeeId);
      userId = kiosk.linkedUserId ? String(kiosk.linkedUserId) : null;
      stationUserId = kiosk.stationUserId ? String(kiosk.stationUserId) : null;
    } else {
      userId = reqUser?.userId
        ? String(reqUser.userId)
        : reqUser?.id
          ? String(reqUser.id)
          : null;
    }

    const employee = employeeId
      ? await this.prisma.employee.findUnique({
          where: { id: employeeId },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            jobTitle: true,
            departmentId: true,
            userId: true,
            department: { select: { name: true } },
          },
        })
      : userId
        ? await this.prisma.employee.findFirst({
            where: { userId, isActive: true },
            select: {
              id: true,
              firstName: true,
              lastName: true,
              jobTitle: true,
              departmentId: true,
              userId: true,
              department: { select: { name: true } },
            },
          })
        : null;

    if (employee && !employeeId) employeeId = employee.id;
    if (employee?.userId && !userId) userId = employee.userId;

    const user = userId
      ? await this.prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, fullName: true, username: true, role: true },
        })
      : null;

    const assignedWorkstations = userId
      ? await this.prisma.workstation.findMany({
          where: { assignedUserId: userId, isActive: true },
          select: { code: true },
        })
      : [];

    const assignedStationCodes = normalizeStationList(
      assignedWorkstations.map((w) => w.code),
    );

    const employeeFullName = employee
      ? `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim()
      : '';
    const actorName =
      employeeFullName ||
      kiosk?.fullName?.trim?.() ||
      user?.fullName?.trim?.() ||
      reqUser?.fullName?.trim?.() ||
      user?.username?.trim?.() ||
      'کاربر';

    const actorKey = employeeId
      ? `emp:${employeeId}`
      : `user:${userId ?? 'unknown'}`;

    const role = user?.role ?? (isKioskOperator ? Role.STAFF : (reqUser?.role as Role | undefined) ?? null);

    return {
      actorKey,
      userId,
      employeeId,
      stationUserId,
      actorName,
      role,
      departmentId: employee?.departmentId ?? null,
      departmentName: employee?.department?.name ?? null,
      jobTitle: employee?.jobTitle?.trim() || null,
      stationCode: normalizedQueryStation,
      assignedStationCodes,
      isKioskOperator,
    };
  }

  /**
   * بررسی انطباق قالب چک‌لیست با اپراتور/کارگر و نوع دستگاه.
   */
  templateMatchesActor(
    template: {
      isActive: boolean;
      deletedAt?: Date | null;
      targetMode: ShiftChecklistTargetMode;
      targetRoles: Role[];
      targetStationCodes: string[];
      targetDepartmentIds: string[];
      targetJobTitles: string[];
      showOnMobile: boolean;
      showOnStationTablet: boolean;
      assignees: Array<{ userId: string | null; employeeId: string | null }>;
    },
    actor: ResolvedChecklistActor,
    deviceType: 'MOBILE' | 'STATION_TABLET' | 'WEB',
  ): boolean {
    if (!template.isActive || template.deletedAt) return false;

    if (deviceType === 'STATION_TABLET' && !template.showOnStationTablet) {
      return false;
    }
    if (deviceType === 'MOBILE' && !template.showOnMobile) {
      return false;
    }

    if (template.targetMode === ShiftChecklistTargetMode.ALL) {
      return true;
    }

    // هدف‌گذاری انتخابی و گروهی (Union Match)
    if (actor.role && template.targetRoles.includes(actor.role)) {
      return true;
    }

    if (template.targetStationCodes.length > 0) {
      const targetStations = new Set(
        normalizeStationList(template.targetStationCodes),
      );
      if (actor.stationCode && targetStations.has(actor.stationCode)) {
        return true;
      }
      if (actor.assignedStationCodes.some((code) => targetStations.has(code))) {
        return true;
      }
    }

    if (
      actor.departmentId &&
      template.targetDepartmentIds.includes(actor.departmentId)
    ) {
      return true;
    }

    if (actor.jobTitle && template.targetJobTitles.length > 0) {
      const normalizedActorTitle = actor.jobTitle.trim().toLowerCase();
      const matchedTitle = template.targetJobTitles.some(
        (t) => t.trim().toLowerCase() === normalizedActorTitle,
      );
      if (matchedTitle) return true;
    }

    if (
      template.assignees.some(
        (a) =>
          (actor.userId && a.userId === actor.userId) ||
          (actor.employeeId && a.employeeId === actor.employeeId),
      )
    ) {
      return true;
    }

    return false;
  }

  async getTargetOptions() {
    const [workstations, departments, employees, users] = await Promise.all([
      this.prisma.workstation.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
        select: { code: true, name: true },
      }),
      this.prisma.department.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true, code: true },
      }),
      this.prisma.employee.findMany({
        where: { isActive: true },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        select: {
          id: true,
          firstName: true,
          lastName: true,
          personnelCode: true,
          jobTitle: true,
          departmentId: true,
          userId: true,
          department: { select: { name: true } },
          user: { select: { role: true, fullName: true } },
        },
      }),
      this.prisma.user.findMany({
        where: { isActive: true },
        orderBy: { fullName: 'asc' },
        select: { id: true, fullName: true, username: true, role: true },
      }),
    ]);

    const stationMap = new Map<string, string>();
    for (const code of CANONICAL_STATION_ORDER) {
      stationMap.set(code, STATION_LABELS_FA[code] ?? code);
    }
    for (const ws of workstations) {
      const code = normalizeStationCode(ws.code);
      if (code && !stationMap.has(code)) {
        stationMap.set(code, ws.name || STATION_LABELS_FA[code] || code);
      }
    }

    const jobTitleSet = new Set<string>();
    const linkedUserIds = new Set<string>();
    const workers: Array<{
      key: string;
      userId: string | null;
      employeeId: string | null;
      fullName: string;
      subtitle: string;
      role: Role | null;
      departmentId: string | null;
      jobTitle: string | null;
    }> = [];

    for (const emp of employees) {
      if (emp.userId) linkedUserIds.add(emp.userId);
      const jobTitle = emp.jobTitle?.trim() || null;
      if (jobTitle) jobTitleSet.add(jobTitle);
      const fullName = `${emp.firstName ?? ''} ${emp.lastName ?? ''}`.trim();
      workers.push({
        key: `emp:${emp.id}`,
        userId: emp.userId ?? null,
        employeeId: emp.id,
        fullName: fullName || emp.user?.fullName || emp.personnelCode,
        subtitle: [
          jobTitle,
          emp.department?.name,
          emp.personnelCode ? `کد ${emp.personnelCode}` : null,
        ]
          .filter(Boolean)
          .join(' • '),
        role: emp.user?.role ?? Role.STAFF,
        departmentId: emp.departmentId ?? null,
        jobTitle,
      });
    }

    for (const u of users) {
      if (linkedUserIds.has(u.id)) continue;
      workers.push({
        key: `user:${u.id}`,
        userId: u.id,
        employeeId: null,
        fullName: u.fullName || u.username,
        subtitle: ROLE_LABELS_FA[u.role] ?? u.role,
        role: u.role,
        departmentId: null,
        jobTitle: null,
      });
    }

    return {
      roles: Object.values(Role).map((value) => ({
        value,
        label: ROLE_LABELS_FA[value],
      })),
      stations: Array.from(stationMap.entries()).map(([code, label]) => ({
        code,
        label,
      })),
      departments,
      jobTitles: Array.from(jobTitleSet).sort((a, b) => a.localeCompare(b, 'fa')),
      workers,
    };
  }

  async listTemplates(filters?: {
    trigger?: ShiftChecklistTrigger;
    isActive?: boolean;
    search?: string;
    workDate?: string;
  }) {
    const workDate = safeWorkDate(filters?.workDate);
    const where: Prisma.ShiftChecklistTemplateWhereInput = {
      deletedAt: null,
    };
    if (filters?.trigger) where.trigger = filters.trigger;
    if (typeof filters?.isActive === 'boolean') where.isActive = filters.isActive;
    const search = filters?.search?.trim();
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { category: { contains: search, mode: 'insensitive' } },
      ];
    }

    const templates = await this.prisma.shiftChecklistTemplate.findMany({
      where,
      include: TEMPLATE_INCLUDE,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    });

    const templateIds = templates.map((t) => t.id);
    const runGroups =
      templateIds.length > 0
        ? await this.prisma.shiftChecklistRun.groupBy({
            by: ['templateId', 'status'],
            where: {
              templateId: { in: templateIds },
              workDate,
            },
            _count: { _all: true },
          })
        : [];

    const statsMap = new Map<string, { completedToday: number; inProgressToday: number }>();
    for (const g of runGroups) {
      const current = statsMap.get(g.templateId) ?? {
        completedToday: 0,
        inProgressToday: 0,
      };
      if (g.status === ShiftChecklistRunStatus.COMPLETED) {
        current.completedToday += g._count._all;
      } else if (g.status === ShiftChecklistRunStatus.IN_PROGRESS) {
        current.inProgressToday += g._count._all;
      }
      statsMap.set(g.templateId, current);
    }

    return templates.map((t) => ({
      ...this.formatTemplate(t),
      ...(statsMap.get(t.id) ?? { completedToday: 0, inProgressToday: 0 }),
    }));
  }

  private formatTemplate(t: any) {
    return {
      id: t.id,
      title: t.title,
      description: t.description,
      trigger: t.trigger,
      category: t.category,
      targetMode: t.targetMode,
      targetRoles: t.targetRoles ?? [],
      targetStationCodes: t.targetStationCodes ?? [],
      targetDepartmentIds: t.targetDepartmentIds ?? [],
      targetJobTitles: t.targetJobTitles ?? [],
      isMandatory: t.isMandatory,
      showOnMobile: t.showOnMobile,
      showOnStationTablet: t.showOnStationTablet,
      isActive: t.isActive,
      sortOrder: t.sortOrder,
      createdBy: t.createdBy ?? null,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      items: (t.items ?? []).map((item: any) => ({
        id: item.id,
        title: item.title,
        description: item.description,
        isRequired: item.isRequired,
        requiresNote: item.requiresNote,
        sortOrder: item.sortOrder,
      })),
      assignees: (t.assignees ?? []).map((a: any) => {
        const empName = a.employee
          ? `${a.employee.firstName ?? ''} ${a.employee.lastName ?? ''}`.trim()
          : '';
        return {
          id: a.id,
          userId: a.userId,
          employeeId: a.employeeId,
          fullName: empName || a.user?.fullName || a.user?.username || 'کاربر',
          personnelCode: a.employee?.personnelCode ?? null,
          jobTitle: a.employee?.jobTitle ?? null,
          role: a.user?.role ?? null,
        };
      }),
    };
  }

  async createTemplate(
    dto: CreateShiftChecklistTemplateDto,
    creatorUserId?: string,
  ) {
    const title = dto.title?.trim();
    if (!title) {
      throw new BadRequestException('عنوان چک‌لیست الزامی است.');
    }

    const validItems = (dto.items ?? [])
      .map((item, idx) => ({
        title: item.title?.trim() ?? '',
        description: item.description?.trim() || null,
        isRequired: item.isRequired ?? true,
        requiresNote: item.requiresNote ?? false,
        sortOrder: item.sortOrder ?? idx,
      }))
      .filter((i) => i.title.length > 0);

    if (validItems.length === 0) {
      throw new BadRequestException('حداقل یک مورد چک‌لیست با عنوان معتبر وارد کنید.');
    }

    const targetMode = dto.targetMode ?? ShiftChecklistTargetMode.ALL;
    const assignees =
      targetMode === ShiftChecklistTargetMode.CUSTOM
        ? dedupeAssignees(dto.assignees)
        : [];

    const created = await this.prisma.$transaction(async (tx) => {
      return tx.shiftChecklistTemplate.create({
        data: {
          title,
          description: dto.description?.trim() || null,
          trigger: dto.trigger ?? ShiftChecklistTrigger.SHIFT_START,
          category: dto.category?.trim() || 'GENERAL',
          targetMode,
          targetRoles:
            targetMode === ShiftChecklistTargetMode.CUSTOM
              ? dto.targetRoles ?? []
              : [],
          targetStationCodes:
            targetMode === ShiftChecklistTargetMode.CUSTOM
              ? normalizeStationList(dto.targetStationCodes)
              : [],
          targetDepartmentIds:
            targetMode === ShiftChecklistTargetMode.CUSTOM
              ? normalizeStringList(dto.targetDepartmentIds)
              : [],
          targetJobTitles:
            targetMode === ShiftChecklistTargetMode.CUSTOM
              ? normalizeStringList(dto.targetJobTitles)
              : [],
          isMandatory: dto.isMandatory ?? true,
          showOnMobile: dto.showOnMobile ?? true,
          showOnStationTablet: dto.showOnStationTablet ?? true,
          isActive: dto.isActive ?? true,
          sortOrder: dto.sortOrder ?? 0,
          createdById: creatorUserId ?? null,
          items: {
            create: validItems,
          },
          ...(assignees.length > 0
            ? {
                assignees: {
                  create: assignees,
                },
              }
            : {}),
        },
        include: TEMPLATE_INCLUDE,
      });
    });

    this.emitChanged({ templateId: created.id });
    return this.formatTemplate(created);
  }

  async updateTemplate(id: string, dto: UpdateShiftChecklistTemplateDto) {
    const existing = await this.prisma.shiftChecklistTemplate.findFirst({
      where: { id, deletedAt: null },
      include: { items: true },
    });
    if (!existing) {
      throw new NotFoundException('قالب چک‌لیست پیدا نشد.');
    }

    const nextTargetMode = dto.targetMode ?? existing.targetMode;

    const updated = await this.prisma.$transaction(async (tx) => {
      const data: Prisma.ShiftChecklistTemplateUpdateInput = {};
      if (dto.title !== undefined) {
        const title = dto.title.trim();
        if (!title) throw new BadRequestException('عنوان چک‌لیست نمی‌تواند خالی باشد.');
        data.title = title;
      }
      if (dto.description !== undefined) {
        data.description = dto.description?.trim() || null;
      }
      if (dto.trigger !== undefined) data.trigger = dto.trigger;
      if (dto.category !== undefined) {
        data.category = dto.category.trim() || 'GENERAL';
      }
      if (dto.targetMode !== undefined) data.targetMode = dto.targetMode;

      if (nextTargetMode === ShiftChecklistTargetMode.ALL) {
        data.targetRoles = [];
        data.targetStationCodes = [];
        data.targetDepartmentIds = [];
        data.targetJobTitles = [];
      } else {
        if (dto.targetRoles !== undefined) data.targetRoles = dto.targetRoles;
        if (dto.targetStationCodes !== undefined) {
          data.targetStationCodes = normalizeStationList(dto.targetStationCodes);
        }
        if (dto.targetDepartmentIds !== undefined) {
          data.targetDepartmentIds = normalizeStringList(dto.targetDepartmentIds);
        }
        if (dto.targetJobTitles !== undefined) {
          data.targetJobTitles = normalizeStringList(dto.targetJobTitles);
        }
      }

      if (dto.isMandatory !== undefined) data.isMandatory = dto.isMandatory;
      if (dto.showOnMobile !== undefined) data.showOnMobile = dto.showOnMobile;
      if (dto.showOnStationTablet !== undefined) {
        data.showOnStationTablet = dto.showOnStationTablet;
      }
      if (dto.isActive !== undefined) data.isActive = dto.isActive;
      if (dto.sortOrder !== undefined) data.sortOrder = dto.sortOrder;

      await tx.shiftChecklistTemplate.update({
        where: { id },
        data,
      });

      if (nextTargetMode === ShiftChecklistTargetMode.ALL) {
        await tx.shiftChecklistTemplateAssignee.deleteMany({
          where: { templateId: id },
        });
      } else if (dto.assignees !== undefined) {
        await tx.shiftChecklistTemplateAssignee.deleteMany({
          where: { templateId: id },
        });
        const cleanAssignees = dedupeAssignees(dto.assignees);
        if (cleanAssignees.length > 0) {
          await tx.shiftChecklistTemplateAssignee.createMany({
            data: cleanAssignees.map((a) => ({
              templateId: id,
              userId: a.userId,
              employeeId: a.employeeId,
            })),
          });
        }
      }

      if (dto.items !== undefined) {
        const cleanItems = dto.items
          .map((item, idx) => ({
            id: item.id?.trim() || undefined,
            title: item.title?.trim() ?? '',
            description: item.description?.trim() || null,
            isRequired: item.isRequired ?? true,
            requiresNote: item.requiresNote ?? false,
            sortOrder: item.sortOrder ?? idx,
          }))
          .filter((item) => item.title.length > 0);

        if (cleanItems.length === 0) {
          throw new BadRequestException('حداقل یک مورد چک‌لیست لازم است.');
        }

        const existingIds = new Set(existing.items.map((i) => i.id));
        const keptIds = new Set<string>();

        for (const item of cleanItems) {
          if (item.id && existingIds.has(item.id)) {
            keptIds.add(item.id);
            await tx.shiftChecklistTemplateItem.update({
              where: { id: item.id },
              data: {
                title: item.title,
                description: item.description,
                isRequired: item.isRequired,
                requiresNote: item.requiresNote,
                sortOrder: item.sortOrder,
                isActive: true,
              },
            });
          } else {
            await tx.shiftChecklistTemplateItem.create({
              data: {
                templateId: id,
                title: item.title,
                description: item.description,
                isRequired: item.isRequired,
                requiresNote: item.requiresNote,
                sortOrder: item.sortOrder,
                isActive: true,
              },
            });
          }
        }

        const removedIds = existing.items
          .filter((i) => i.isActive && !keptIds.has(i.id))
          .map((i) => i.id);
        if (removedIds.length > 0) {
          await tx.shiftChecklistTemplateItem.updateMany({
            where: { id: { in: removedIds } },
            data: { isActive: false },
          });
        }
      }

      return tx.shiftChecklistTemplate.findUniqueOrThrow({
        where: { id },
        include: TEMPLATE_INCLUDE,
      });
    });

    this.emitChanged({ templateId: id });
    return this.formatTemplate(updated);
  }

  async duplicateTemplate(id: string, creatorUserId?: string) {
    const existing = await this.prisma.shiftChecklistTemplate.findFirst({
      where: { id, deletedAt: null },
      include: TEMPLATE_INCLUDE,
    });
    if (!existing) {
      throw new NotFoundException('قالب چک‌لیست پیدا نشد.');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      return tx.shiftChecklistTemplate.create({
        data: {
          title: `${existing.title} (کپی)`,
          description: existing.description,
          trigger: existing.trigger,
          category: existing.category,
          targetMode: existing.targetMode,
          targetRoles: existing.targetRoles,
          targetStationCodes: existing.targetStationCodes,
          targetDepartmentIds: existing.targetDepartmentIds,
          targetJobTitles: existing.targetJobTitles,
          isMandatory: existing.isMandatory,
          showOnMobile: existing.showOnMobile,
          showOnStationTablet: existing.showOnStationTablet,
          isActive: false,
          sortOrder: existing.sortOrder + 1,
          createdById: creatorUserId ?? null,
          items: {
            create: existing.items.map((item, idx) => ({
              title: item.title,
              description: item.description,
              isRequired: item.isRequired,
              requiresNote: item.requiresNote,
              sortOrder: item.sortOrder ?? idx,
              isActive: true,
            })),
          },
          ...(existing.assignees.length > 0
            ? {
                assignees: {
                  create: existing.assignees.map((a) => ({
                    userId: a.userId,
                    employeeId: a.employeeId,
                  })),
                },
              }
            : {}),
        },
        include: TEMPLATE_INCLUDE,
      });
    });

    this.emitChanged({ templateId: created.id });
    return this.formatTemplate(created);
  }

  async softDeleteTemplate(id: string) {
    const existing = await this.prisma.shiftChecklistTemplate.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('قالب چک‌لیست پیدا نشد.');
    }

    await this.prisma.shiftChecklistTemplate.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });

    this.emitChanged({ templateId: id });
    return { ok: true, id };
  }

  async getMyActiveChecklists(
    req: any,
    query?: {
      stationCode?: string;
      deviceType?: string;
      trigger?: ShiftChecklistTrigger;
      workDate?: string;
    },
  ) {
    const workDate = safeWorkDate(query?.workDate);
    const deviceType = normalizeDeviceType(query?.deviceType);
    const actor = await this.resolveActor(req, query?.stationCode);

    const where: Prisma.ShiftChecklistTemplateWhereInput = {
      isActive: true,
      deletedAt: null,
    };
    if (query?.trigger) where.trigger = query.trigger;

    const templates = await this.prisma.shiftChecklistTemplate.findMany({
      where,
      include: TEMPLATE_INCLUDE,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });

    const matched = templates.filter((t) =>
      this.templateMatchesActor(t, actor, deviceType),
    );

    const templateIds = matched.map((t) => t.id);
    const runs =
      templateIds.length > 0
        ? await this.prisma.shiftChecklistRun.findMany({
            where: {
              templateId: { in: templateIds },
              workDate,
              actorKey: actor.actorKey,
            },
            include: { items: true },
          })
        : [];

    const runByTemplate = new Map(runs.map((r) => [r.templateId, r]));

    const checklists = matched.map((t) => {
      const run = runByTemplate.get(t.id) ?? null;
      const runItemMap = new Map(
        (run?.items ?? []).map((ri) => [ri.templateItemId ?? '', ri]),
      );

      const items = t.items.map((item) => {
        const ri = runItemMap.get(item.id);
        return {
          id: item.id,
          title: item.title,
          description: item.description,
          isRequired: item.isRequired,
          requiresNote: item.requiresNote,
          sortOrder: item.sortOrder,
          checked: ri?.checked ?? false,
          note: ri?.note ?? '',
          checkedAt: ri?.checkedAt ?? null,
        };
      });

      const checkedCount = items.filter((i) => i.checked).length;
      return {
        templateId: t.id,
        title: t.title,
        description: t.description,
        trigger: t.trigger,
        category: t.category,
        isMandatory: t.isMandatory,
        showOnMobile: t.showOnMobile,
        showOnStationTablet: t.showOnStationTablet,
        runId: run?.id ?? null,
        status: run?.status ?? ShiftChecklistRunStatus.PENDING,
        note: run?.note ?? '',
        completedAt: run?.completedAt ?? null,
        checkedCount,
        totalCount: items.length,
        items,
      };
    });

    const summary = {
      total: checklists.length,
      completed: checklists.filter(
        (c) => c.status === ShiftChecklistRunStatus.COMPLETED,
      ).length,
      pendingStart: checklists.filter(
        (c) =>
          c.trigger === ShiftChecklistTrigger.SHIFT_START &&
          c.status !== ShiftChecklistRunStatus.COMPLETED,
      ).length,
      pendingEnd: checklists.filter(
        (c) =>
          c.trigger === ShiftChecklistTrigger.SHIFT_END &&
          c.status !== ShiftChecklistRunStatus.COMPLETED,
      ).length,
      pendingOther: checklists.filter(
        (c) =>
          (c.trigger === ShiftChecklistTrigger.MID_SHIFT ||
            c.trigger === ShiftChecklistTrigger.CUSTOM) &&
          c.status !== ShiftChecklistRunStatus.COMPLETED,
      ).length,
      totalStart: checklists.filter(
        (c) => c.trigger === ShiftChecklistTrigger.SHIFT_START,
      ).length,
      totalEnd: checklists.filter(
        (c) => c.trigger === ShiftChecklistTrigger.SHIFT_END,
      ).length,
    };

    return {
      workDate,
      actor: {
        actorKey: actor.actorKey,
        actorName: actor.actorName,
        role: actor.role,
        stationCode: actor.stationCode,
        isKioskOperator: actor.isKioskOperator,
      },
      summary,
      checklists,
    };
  }

  async submitChecklist(
    templateId: string,
    dto: SubmitShiftChecklistDto,
    req: any,
  ) {
    const template = await this.prisma.shiftChecklistTemplate.findFirst({
      where: { id: templateId, deletedAt: null },
      include: TEMPLATE_INCLUDE,
    });
    if (!template || !template.isActive) {
      throw new NotFoundException('قالب چک‌لیست فعال پیدا نشد.');
    }

    const workDate = safeWorkDate(dto.workDate);
    const deviceType = normalizeDeviceType(dto.deviceType);
    const actor = await this.resolveActor(req, dto.stationCode);

    const submittedMap = new Map(
      (dto.items ?? []).map((item) => [item.templateItemId, item]),
    );

    const activeItems = template.items;
    if (dto.finalize) {
      for (const item of activeItems) {
        const sub = submittedMap.get(item.id);
        const checked = sub?.checked === true;
        const note = sub?.note?.trim() ?? '';
        if (item.isRequired && !checked) {
          throw new BadRequestException(
            `مورد الزامی «${item.title}» هنوز تیک نخورده است.`,
          );
        }
        if (item.requiresNote && checked && !note) {
          throw new BadRequestException(
            `ثبت یادداشت برای مورد «${item.title}» الزامی است.`,
          );
        }
      }
    }

    const now = new Date();
    const checkedCount = activeItems.filter(
      (item) => submittedMap.get(item.id)?.checked === true,
    ).length;

    let status: ShiftChecklistRunStatus = ShiftChecklistRunStatus.PENDING;
    if (dto.finalize) {
      status = ShiftChecklistRunStatus.COMPLETED;
    } else if (checkedCount > 0) {
      status = ShiftChecklistRunStatus.IN_PROGRESS;
    }

    const run = await this.prisma.$transaction(async (tx) => {
      const upsertedRun = await tx.shiftChecklistRun.upsert({
        where: {
          templateId_workDate_actorKey: {
            templateId: template.id,
            workDate,
            actorKey: actor.actorKey,
          },
        },
        create: {
          templateId: template.id,
          workDate,
          actorKey: actor.actorKey,
          userId: actor.userId,
          employeeId: actor.employeeId,
          stationUserId: actor.stationUserId,
          actorName: actor.actorName,
          stationCode: actor.stationCode,
          deviceType,
          trigger: template.trigger,
          status,
          note: dto.note?.trim() || null,
          completedAt:
            status === ShiftChecklistRunStatus.COMPLETED ? now : null,
        },
        update: {
          actorName: actor.actorName,
          userId: actor.userId,
          employeeId: actor.employeeId,
          stationUserId: actor.stationUserId,
          stationCode: actor.stationCode,
          deviceType,
          status,
          note: dto.note?.trim() || null,
          completedAt:
            status === ShiftChecklistRunStatus.COMPLETED ? now : null,
        },
      });

      for (const item of activeItems) {
        const sub = submittedMap.get(item.id);
        const checked = sub?.checked === true;
        const note = sub?.note?.trim() || null;

        await tx.shiftChecklistRunItem.upsert({
          where: {
            runId_templateItemId: {
              runId: upsertedRun.id,
              templateItemId: item.id,
            },
          },
          create: {
            runId: upsertedRun.id,
            templateItemId: item.id,
            titleSnapshot: item.title,
            isRequired: item.isRequired,
            checked,
            note,
            checkedAt: checked ? now : null,
            sortOrder: item.sortOrder,
          },
          update: {
            titleSnapshot: item.title,
            isRequired: item.isRequired,
            checked,
            note,
            checkedAt: checked ? now : null,
            sortOrder: item.sortOrder,
          },
        });
      }

      return tx.shiftChecklistRun.findUniqueOrThrow({
        where: { id: upsertedRun.id },
        include: {
          items: {
            orderBy: { sortOrder: 'asc' },
          },
        },
      });
    });

    this.emitChanged({ templateId: template.id, runId: run.id });
    return {
      runId: run.id,
      templateId: template.id,
      workDate: run.workDate,
      status: run.status,
      note: run.note ?? '',
      completedAt: run.completedAt,
      checkedCount: run.items.filter((i) => i.checked).length,
      totalCount: run.items.length,
      items: run.items,
    };
  }

  async listRuns(filters?: {
    workDate?: string;
    trigger?: ShiftChecklistTrigger;
    status?: ShiftChecklistRunStatus;
    stationCode?: string;
    templateId?: string;
  }) {
    const workDate = safeWorkDate(filters?.workDate);
    const where: Prisma.ShiftChecklistRunWhereInput = {
      workDate,
    };
    if (filters?.trigger) where.trigger = filters.trigger;
    if (filters?.status) where.status = filters.status;
    if (filters?.templateId) where.templateId = filters.templateId;
    if (filters?.stationCode) {
      const norm = normalizeStationCode(filters.stationCode);
      if (norm) where.stationCode = norm;
    }

    const runs = await this.prisma.shiftChecklistRun.findMany({
      where,
      include: {
        template: {
          select: {
            id: true,
            title: true,
            trigger: true,
            category: true,
            isMandatory: true,
          },
        },
        items: {
          orderBy: { sortOrder: 'asc' },
        },
      },
      orderBy: [{ updatedAt: 'desc' }],
    });

    const summary = {
      workDate,
      total: runs.length,
      completed: runs.filter((r) => r.status === ShiftChecklistRunStatus.COMPLETED).length,
      inProgress: runs.filter((r) => r.status === ShiftChecklistRunStatus.IN_PROGRESS).length,
      pending: runs.filter((r) => r.status === ShiftChecklistRunStatus.PENDING).length,
      shiftStartCompleted: runs.filter(
        (r) =>
          r.trigger === ShiftChecklistTrigger.SHIFT_START &&
          r.status === ShiftChecklistRunStatus.COMPLETED,
      ).length,
      shiftEndCompleted: runs.filter(
        (r) =>
          r.trigger === ShiftChecklistTrigger.SHIFT_END &&
          r.status === ShiftChecklistRunStatus.COMPLETED,
      ).length,
    };

    return {
      summary,
      runs: runs.map((r) => ({
        id: r.id,
        templateId: r.templateId,
        templateTitle: r.template.title,
        category: r.template.category,
        isMandatory: r.template.isMandatory,
        workDate: r.workDate,
        actorKey: r.actorKey,
        actorName: r.actorName,
        stationCode: r.stationCode,
        stationLabel: r.stationCode
          ? STATION_LABELS_FA[r.stationCode] ?? r.stationCode
          : null,
        deviceType: r.deviceType,
        trigger: r.trigger,
        status: r.status,
        note: r.note,
        startedAt: r.startedAt,
        completedAt: r.completedAt,
        updatedAt: r.updatedAt,
        checkedCount: r.items.filter((i) => i.checked).length,
        totalCount: r.items.length,
        items: r.items,
      })),
    };
  }
}
