import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  ApplyStationTeamCollaborationDto,
  FinishCollaborationDto,
  JoinCollaborationDto,
  UpdateCollaborationSharesDto,
} from './dto/workshop-collaboration.dto';
import { normalizeStationCode } from './wood-industry.service';
import {
  loadWorkstationTeamRoster,
  resolveEffectiveWorkstationTeamMembers,
} from './workstation-team.store';

export type CollaborationActor = {
  userId?: string;
  id?: string;
  username?: string;
  fullName?: string;
  role?: string;
};

export interface CollaboratorShareInput {
  userId: string;
  operatorName: string;
  role: string;
  status: string;
  sharePercent: number | null;
}

/**
 * محاسبهٔ درصد سهم مؤثر بین همکاران فعال یک سفارش در یک ایستگاه.
 * اگر درصد دستی تنظیم نشده باشد، سهم به‌طور مساوی تقسیم می‌شود؛
 * اگر برای برخی تنظیم شده و برای برخی خالی باشد، باقیمانده بین افراد بدون درصد تقسیم می‌شود.
 */
export function computeEffectiveCollaboratorShares<T extends CollaboratorShareInput>(
  rows: T[],
): Map<string, number> {
  const active = rows.filter((r) => r.status === 'ACTIVE');
  const map = new Map<string, number>();
  if (active.length === 0) return map;

  const explicit = active.filter(
    (r) => typeof r.sharePercent === 'number' && Number.isFinite(r.sharePercent) && r.sharePercent >= 0,
  );
  const unset = active.filter(
    (r) => !(typeof r.sharePercent === 'number' && Number.isFinite(r.sharePercent) && r.sharePercent >= 0),
  );

  if (explicit.length === 0) {
    const equal = Math.round((100 / active.length) * 100) / 100;
    active.forEach((r) => map.set(r.userId, equal));
    return map;
  }

  const explicitSum = explicit.reduce((s, r) => s + (r.sharePercent ?? 0), 0);

  if (unset.length === 0) {
    if (explicitSum <= 0) {
      const equal = Math.round((100 / active.length) * 100) / 100;
      active.forEach((r) => map.set(r.userId, equal));
      return map;
    }
    explicit.forEach((r) => {
      const normalized = Math.round(((r.sharePercent ?? 0) / explicitSum) * 10000) / 100;
      map.set(r.userId, normalized);
    });
    return map;
  }

  if (explicitSum >= 100) {
    explicit.forEach((r) => {
      const normalized = Math.round(((r.sharePercent ?? 0) / explicitSum) * 10000) / 100;
      map.set(r.userId, normalized);
    });
    unset.forEach((r) => map.set(r.userId, 0));
    return map;
  }

  const remaining = Math.max(0, 100 - explicitSum);
  const perUnset = Math.round((remaining / unset.length) * 100) / 100;
  explicit.forEach((r) => map.set(r.userId, Math.round((r.sharePercent ?? 0) * 100) / 100));
  unset.forEach((r) => map.set(r.userId, perUnset));
  return map;
}

@Injectable()
export class WorkshopCollaborationService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private actorId(actor?: CollaborationActor): string | null {
    return actor?.userId ?? actor?.id ?? null;
  }

  private isManager(actor?: CollaborationActor): boolean {
    return ['ADMIN', 'MANAGER'].includes(String(actor?.role || ''));
  }

  private enrichRows(rows: any[], now = new Date()) {
    const rowsByStation = new Map<string, any[]>();
    for (const row of rows) {
      const stationKey = normalizeStationCode(row.stationCode);
      const bucket = rowsByStation.get(stationKey);
      if (bucket) {
        bucket.push(row);
      } else {
        rowsByStation.set(stationKey, [row]);
      }
    }

    const shareMap = new Map<string, number>();
    for (const [stationKey, stationRows] of rowsByStation.entries()) {
      const stationShares = computeEffectiveCollaboratorShares(stationRows);
      for (const [userId, pct] of stationShares.entries()) {
        shareMap.set(`${stationKey}::${userId}`, pct);
      }
    }

    return rows.map((row) => {
      const stationKey = normalizeStationCode(row.stationCode);
      const activeElapsed =
        row.status === 'ACTIVE' && row.startedAt
          ? Math.max(0, (now.getTime() - new Date(row.startedAt).getTime()) / 60000)
          : 0;
      const liveMinutes = Math.round(((row.accumulatedMinutes || 0) + activeElapsed) * 100) / 100;
      return {
        ...row,
        liveMinutes,
        effectiveSharePercent:
          row.status === 'ACTIVE'
            ? (shareMap.get(`${stationKey}::${row.userId}`) ?? 0)
            : (row.sharePercent ?? 0),
      };
    });
  }

  async listWorkshopOperators() {
    return this.prisma.user.findMany({
      where: {
        isActive: true,
        role: { in: ['ADMIN', 'MANAGER', 'STAFF'] as any },
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
      },
      orderBy: [{ fullName: 'asc' }, { username: 'asc' }],
    });
  }

  async listOrderCollaborators(productionOrderId: string, stationCode?: string) {
    const normalized = stationCode ? normalizeStationCode(stationCode) : undefined;
    const rows = await this.prisma.stationCollaborator.findMany({
      where: {
        productionOrderId,
        ...(normalized ? { stationCode: normalized } : {}),
      },
      orderBy: [{ status: 'asc' }, { role: 'desc' }, { createdAt: 'asc' }],
    });
    return this.enrichRows(rows);
  }

  private async resolveOrder(dto: Pick<JoinCollaborationDto, 'productionOrderId' | 'orderOrPartBarcode'>) {
    if (dto.productionOrderId) {
      const byId = await this.prisma.productionOrder.findUnique({
        where: { id: dto.productionOrderId },
        select: { id: true, code: true, status: true, projectTitle: true, customerName: true },
      });
      if (byId) return byId;
    }

    const scan = dto.orderOrPartBarcode?.trim();
    if (scan) {
      const byCode = await this.prisma.productionOrder.findFirst({
        where: { OR: [{ code: scan }, { id: scan }] },
        select: { id: true, code: true, status: true, projectTitle: true, customerName: true },
      });
      if (byCode) return byCode;

      const baseBarcode = scan.replace(/-\d+$/, '');
      const part = await this.prisma.cuttingListItem.findFirst({
        where: { OR: [{ barcode: scan }, { barcode: baseBarcode }, { id: baseBarcode }] },
        select: {
          productionOrder: {
            select: { id: true, code: true, status: true, projectTitle: true, customerName: true },
          },
        },
      });
      if (part?.productionOrder) return part.productionOrder;
    }

    throw new NotFoundException('سفارش تولید با این شناسه یا بارکد یافت نشد.');
  }

  async joinCollaborator(dto: JoinCollaborationDto, actor?: CollaborationActor) {
    const stationCode = normalizeStationCode(dto.stationCode);
    if (!stationCode) throw new BadRequestException('کد ایستگاه معتبر نیست.');

    const callerId = this.actorId(actor);
    if (!callerId) throw new ForbiddenException('شناسهٔ کاربر معتبر نیست.');

    const order = await this.resolveOrder(dto);
    if (order.status === 'DRAFT') {
      throw new BadRequestException('سفارش در وضعیت پیش‌فاکتور است و هنوز وارد خط تولید نشده است.');
    }
    if (order.status === 'CANCELLED') {
      throw new BadRequestException('امکان ثبت مشارکت روی سفارش لغوشده وجود ندارد.');
    }

    const station = await this.prisma.workstation.findFirst({
      where: { OR: [{ code: stationCode }, { code: dto.stationCode }] },
      select: { id: true, code: true, name: true, assignedUserId: true, assignedUserName: true },
    });

    const targetUserId = dto.helperUserId?.trim() || callerId;
    const isAddingAnotherUser = targetUserId !== callerId;

    if (isAddingAnotherUser && !this.isManager(actor)) {
      const isStationLead = station?.assignedUserId === callerId;
      const existingLead = await this.prisma.stationCollaborator.findFirst({
        where: {
          productionOrderId: order.id,
          stationCode,
          userId: callerId,
          role: 'LEAD',
          status: 'ACTIVE',
        },
      });
      if (!isStationLead && !existingLead) {
        throw new ForbiddenException('فقط مسئول ایستگاه یا مدیر/سرپرست می‌تواند همکار دیگری را به سفارش اضافه کند.');
      }
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, username: true, fullName: true, isActive: true },
    });
    if (!targetUser || !targetUser.isActive) {
      throw new NotFoundException('کاربر همکار یافت نشد یا غیرفعال است.');
    }

    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      // اگر ایستگاه مسئول ثابتی دارد و اکنون یک همکار کمکی اضافه می‌شود، مسئول اصلی را هم به‌عنوان LEAD ثبت کن تا سهم او محفوظ بماند
      if (station?.assignedUserId && station.assignedUserId !== targetUser.id) {
        const leadExisting = await tx.stationCollaborator.findUnique({
          where: {
            productionOrderId_stationCode_userId: {
              productionOrderId: order.id,
              stationCode,
              userId: station.assignedUserId,
            },
          },
        });
        if (!leadExisting) {
          const leadUser = await tx.user.findUnique({
            where: { id: station.assignedUserId },
            select: { id: true, fullName: true, username: true },
          });
          if (leadUser) {
            await tx.stationCollaborator.create({
              data: {
                productionOrderId: order.id,
                stationCode,
                userId: leadUser.id,
                operatorName: leadUser.fullName || leadUser.username,
                role: 'LEAD',
                status: 'ACTIVE',
                startedAt: now,
                addedByUserId: callerId,
              },
            });
          }
        }
      }

      const existing = await tx.stationCollaborator.findUnique({
        where: {
          productionOrderId_stationCode_userId: {
            productionOrderId: order.id,
            stationCode,
            userId: targetUser.id,
          },
        },
      });

      const resolvedRole =
        dto.role ??
        (station?.assignedUserId === targetUser.id ? 'LEAD' : existing?.role === 'LEAD' ? 'LEAD' : 'HELPER');

      if (!existing) {
        if (dto.sharePercent === undefined) {
          await tx.stationCollaborator.updateMany({
            where: { productionOrderId: order.id, stationCode, status: 'ACTIVE' },
            data: { sharePercent: null },
          });
        }
        await tx.stationCollaborator.create({
          data: {
            productionOrderId: order.id,
            stationCode,
            userId: targetUser.id,
            operatorName: targetUser.fullName || targetUser.username,
            role: resolvedRole,
            status: 'ACTIVE',
            sharePercent: dto.sharePercent ?? null,
            startedAt: now,
            addedByUserId: callerId,
            notes: dto.notes || null,
          },
        });
      } else if (existing.status !== 'ACTIVE') {
        if (dto.sharePercent === undefined) {
          await tx.stationCollaborator.updateMany({
            where: { productionOrderId: order.id, stationCode, status: 'ACTIVE' },
            data: { sharePercent: null },
          });
        }
        await tx.stationCollaborator.update({
          where: { id: existing.id },
          data: {
            status: 'ACTIVE',
            role: resolvedRole,
            startedAt: now,
            endedAt: null,
            sharePercent: dto.sharePercent ?? null,
            notes: dto.notes ?? existing.notes,
          },
        });
      } else if (dto.sharePercent !== undefined || dto.notes !== undefined) {
        await tx.stationCollaborator.update({
          where: { id: existing.id },
          data: {
            ...(dto.sharePercent !== undefined ? { sharePercent: dto.sharePercent } : {}),
            ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          },
        });
      }
    });

    const collaborators = await this.listOrderCollaborators(order.id, stationCode);
    try {
      const addedUserIds = [targetUser.id, ...(station?.assignedUserId ? [station.assignedUserId] : [])];
      await this.notifications?.syncOrderProjectGroupMembers(
        order.id,
        addedUserIds,
        undefined,
        callerId,
      );
    } catch {}
    return {
      order,
      stationCode,
      collaborators,
    };
  }

  /**
   * اعمال یک‌کلیکی کل تیم پیش‌فرض تعریف‌شده برای ایستگاه (مثل سالن رنگ، وکیوم یا پرس روکش)
   * روی یک سفارش تولید مشخص با نقش‌ها و درصد سهم پیش‌فرض هر عضو.
   */
  async applyStationTeam(dto: ApplyStationTeamCollaborationDto, actor?: CollaborationActor) {
    const stationCode = normalizeStationCode(dto.stationCode);
    if (!stationCode) throw new BadRequestException('کد ایستگاه معتبر نیست.');

    const callerId = this.actorId(actor);
    if (!callerId) throw new ForbiddenException('شناسهٔ کاربر معتبر نیست.');

    const order = await this.resolveOrder(dto);
    if (order.status === 'DRAFT') {
      throw new BadRequestException('سفارش در وضعیت پیش‌فاکتور است و هنوز وارد خط تولید نشده است.');
    }
    if (order.status === 'CANCELLED') {
      throw new BadRequestException('امکان ثبت مشارکت روی سفارش لغوشده وجود ندارد.');
    }

    const station = await this.prisma.workstation.findFirst({
      where: { OR: [{ code: stationCode }, { code: dto.stationCode }] },
      select: { id: true, code: true, name: true, assignedUserId: true, assignedUserName: true },
    });

    const persistedRoster = await loadWorkstationTeamRoster(
      this.prisma,
      station?.code ?? stationCode,
    );
    const effectiveRoster = resolveEffectiveWorkstationTeamMembers(
      station ?? { code: stationCode },
      persistedRoster,
    );

    if (!this.isManager(actor)) {
      const isStationLead =
        station?.assignedUserId === callerId ||
        effectiveRoster.some(
          (m) => m.userId === callerId && m.role === 'LEAD' && m.isActive !== false,
        );
      const existingLead = await this.prisma.stationCollaborator.findFirst({
        where: {
          productionOrderId: order.id,
          stationCode,
          userId: callerId,
          role: 'LEAD',
          status: 'ACTIVE',
        },
      });
      if (!isStationLead && !existingLead) {
        throw new ForbiddenException(
          'فقط مدیر یا سرپرست ایستگاه می‌تواند ترکیب تیم ایستگاه را روی سفارش اعمال کند.',
        );
      }
    }

    const activeRoster = effectiveRoster.filter((m) => m.isActive !== false && m.userId);
    if (activeRoster.length === 0) {
      throw new BadRequestException(
        'برای این ایستگاه هنوز هیچ پرسنل فعالی در ترکیب تیم تعریف نشده است.',
      );
    }

    const activeUsersMap = new Map<string, { id: string; username: string; fullName: string }>();
    if (typeof this.prisma.user?.findMany === 'function') {
      const users = await this.prisma.user.findMany({
        where: { id: { in: activeRoster.map((m) => m.userId) }, isActive: true },
        select: { id: true, username: true, fullName: true },
      });
      for (const u of users) activeUsersMap.set(u.id, u);
    } else if (typeof this.prisma.user?.findUnique === 'function') {
      for (const m of activeRoster) {
        const u = await this.prisma.user.findUnique({
          where: { id: m.userId },
          select: { id: true, username: true, fullName: true, isActive: true },
        });
        if (u && u.isActive !== false) {
          activeUsersMap.set(u.id, u);
        }
      }
    }

    const applicableMembers = activeRoster.filter((m) => activeUsersMap.has(m.userId));
    if (applicableMembers.length === 0) {
      throw new BadRequestException('هیچ کاربر فعالی از تیم این ایستگاه یافت نشد.');
    }

    const now = new Date();
    const hasAnyExplicitShare = applicableMembers.some(
      (m) => typeof m.defaultSharePercent === 'number' && Number.isFinite(m.defaultSharePercent),
    );

    await this.prisma.$transaction(async (tx) => {
      if (!hasAnyExplicitShare) {
        await tx.stationCollaborator.updateMany({
          where: { productionOrderId: order.id, stationCode, status: 'ACTIVE' },
          data: { sharePercent: null },
        });
      }

      for (const member of applicableMembers) {
        const user = activeUsersMap.get(member.userId)!;
        const operatorName =
          user.fullName || member.fullName || user.username || member.userId;
        const role: 'LEAD' | 'HELPER' =
          member.role === 'LEAD'
            ? 'LEAD'
            : station?.assignedUserId === member.userId
              ? 'LEAD'
              : 'HELPER';
        const sharePercent =
          typeof member.defaultSharePercent === 'number' &&
          Number.isFinite(member.defaultSharePercent)
            ? Math.round(member.defaultSharePercent * 100) / 100
            : null;
        const memberNote =
          [member.roleTitle?.trim(), dto.notes?.trim()].filter(Boolean).join(' — ') || null;

        const existing = await tx.stationCollaborator.findUnique({
          where: {
            productionOrderId_stationCode_userId: {
              productionOrderId: order.id,
              stationCode,
              userId: member.userId,
            },
          },
        });

        if (!existing) {
          await tx.stationCollaborator.create({
            data: {
              productionOrderId: order.id,
              stationCode,
              userId: member.userId,
              operatorName,
              role,
              status: 'ACTIVE',
              sharePercent,
              startedAt: now,
              addedByUserId: callerId,
              notes: memberNote,
            },
          });
        } else if (existing.status !== 'ACTIVE') {
          await tx.stationCollaborator.update({
            where: { id: existing.id },
            data: {
              status: 'ACTIVE',
              role,
              operatorName,
              startedAt: now,
              endedAt: null,
              sharePercent,
              notes: memberNote ?? existing.notes,
            },
          });
        } else {
          await tx.stationCollaborator.update({
            where: { id: existing.id },
            data: {
              role,
              operatorName,
              ...(sharePercent !== null ? { sharePercent } : {}),
              ...(memberNote ? { notes: memberNote } : {}),
            },
          });
        }
      }
    });

    const collaborators = await this.listOrderCollaborators(order.id, stationCode);
    try {
      await this.notifications?.syncOrderProjectGroupMembers(
        order.id,
        applicableMembers.map((m) => m.userId),
        undefined,
        callerId,
      );
    } catch {}
    return {
      order,
      stationCode,
      appliedCount: applicableMembers.length,
      collaborators,
    };
  }

  async finishCollaborator(id: string, dto: FinishCollaborationDto, actor?: CollaborationActor) {
    const callerId = this.actorId(actor);
    const row = await this.prisma.stationCollaborator.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('رکورد مشارکت همکار یافت نشد.');

    if (!this.isManager(actor) && callerId !== row.userId) {
      const station = await this.prisma.workstation.findFirst({
        where: { code: row.stationCode },
        select: { assignedUserId: true },
      });
      const callerLead = await this.prisma.stationCollaborator.findFirst({
        where: {
          productionOrderId: row.productionOrderId,
          stationCode: row.stationCode,
          userId: callerId ?? '',
          role: 'LEAD',
          status: 'ACTIVE',
        },
      });
      if (station?.assignedUserId !== callerId && !callerLead) {
        throw new ForbiddenException('اجازهٔ بستن مشارکت این همکار را ندارید.');
      }
    }

    if (row.status === 'FINISHED') {
      return {
        finished: row,
        collaborators: await this.listOrderCollaborators(row.productionOrderId, row.stationCode),
      };
    }

    const now = new Date();
    const elapsed = row.startedAt
      ? Math.max(0, (now.getTime() - new Date(row.startedAt).getTime()) / 60000)
      : 0;
    const accumulatedMinutes = Math.round(((row.accumulatedMinutes || 0) + elapsed) * 100) / 100;

    const finished = await this.prisma.stationCollaborator.update({
      where: { id },
      data: {
        status: 'FINISHED',
        endedAt: now,
        accumulatedMinutes,
        ...(dto?.notes ? { notes: dto.notes } : {}),
      },
    });

    const collaborators = await this.listOrderCollaborators(row.productionOrderId, row.stationCode);
    return { finished, collaborators };
  }

  async updateShares(dto: UpdateCollaborationSharesDto, actor?: CollaborationActor) {
    const stationCode = normalizeStationCode(dto.stationCode);
    const callerId = this.actorId(actor);

    if (!this.isManager(actor)) {
      const station = await this.prisma.workstation.findFirst({
        where: { code: stationCode },
        select: { assignedUserId: true },
      });
      const callerLead = await this.prisma.stationCollaborator.findFirst({
        where: {
          productionOrderId: dto.productionOrderId,
          stationCode,
          userId: callerId ?? '',
          role: 'LEAD',
          status: 'ACTIVE',
        },
      });
      if (station?.assignedUserId !== callerId && !callerLead) {
        throw new ForbiddenException('فقط مسئول ایستگاه یا مدیر می‌تواند درصد سهم همکاران را تغییر دهد.');
      }
    }

    const total = dto.shares.reduce((s, item) => s + item.sharePercent, 0);
    if (Math.abs(total - 100) > 0.5) {
      throw new BadRequestException('مجموع درصد سهم همکاران فعال باید برابر ۱۰۰٪ باشد.');
    }

    await this.prisma.$transaction(
      dto.shares.map((item) =>
        this.prisma.stationCollaborator.updateMany({
          where: {
            productionOrderId: dto.productionOrderId,
            stationCode,
            userId: item.userId,
          },
          data: { sharePercent: Math.round(item.sharePercent * 100) / 100 },
        }),
      ),
    );

    return this.listOrderCollaborators(dto.productionOrderId, stationCode);
  }

  async getCollaborationReport(query: {
    start?: string;
    end?: string;
    stationCode?: string;
    userId?: string;
    orderId?: string;
  }) {
    const where: any = {};
    if (query.stationCode) where.stationCode = normalizeStationCode(query.stationCode);
    if (query.userId) where.userId = query.userId;
    if (query.orderId) where.productionOrderId = query.orderId;
    if (query.start || query.end) {
      where.createdAt = {
        ...(query.start ? { gte: new Date(query.start) } : {}),
        ...(query.end ? { lte: new Date(query.end) } : {}),
      };
    }

    const rows = await this.prisma.stationCollaborator.findMany({
      where,
      include: {
        productionOrder: {
          select: { id: true, code: true, projectTitle: true, customerName: true, status: true },
        },
      },
      orderBy: [{ updatedAt: 'desc' }],
    });

    const now = new Date();
    const enriched = rows.map((row) => {
      const activeElapsed =
        row.status === 'ACTIVE' && row.startedAt
          ? Math.max(0, (now.getTime() - new Date(row.startedAt).getTime()) / 60000)
          : 0;
      const totalMinutes = Math.round(((row.accumulatedMinutes || 0) + activeElapsed) * 100) / 100;
      return { ...row, totalMinutes };
    });

    const byOperator = new Map<
      string,
      {
        userId: string;
        operatorName: string;
        totalManMinutes: number;
        weightedPieces: number;
        rawPiecesCount: number;
        leadCount: number;
        helperCount: number;
        activeCount: number;
      }
    >();

    for (const r of enriched) {
      const curr = byOperator.get(r.userId) ?? {
        userId: r.userId,
        operatorName: r.operatorName,
        totalManMinutes: 0,
        weightedPieces: 0,
        rawPiecesCount: 0,
        leadCount: 0,
        helperCount: 0,
        activeCount: 0,
      };
      curr.totalManMinutes = Math.round((curr.totalManMinutes + r.totalMinutes) * 100) / 100;
      curr.weightedPieces = Math.round((curr.weightedPieces + (r.weightedPieces || 0)) * 100) / 100;
      curr.rawPiecesCount += r.rawPiecesCount || 0;
      if (r.role === 'LEAD') curr.leadCount += 1;
      else curr.helperCount += 1;
      if (r.status === 'ACTIVE') curr.activeCount += 1;
      byOperator.set(r.userId, curr);
    }

    return {
      operators: Array.from(byOperator.values()).sort((a, b) => b.totalManMinutes - a.totalManMinutes),
      records: enriched,
    };
  }
}
