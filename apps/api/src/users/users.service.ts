import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as argon2 from 'argon2';
import { Role } from '@prisma/client';
import { resolveEffectiveCapabilities } from '../auth/permissions.catalog';
import { SessionRevocationRegistry } from '../realtime/session-revocation.service';

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    @Optional()
    private readonly sessionRevocation?: SessionRevocationRegistry,
  ) {}

  async findAll() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        canManageSite: true,
        permissions: true,
        isActive: true,
        avatarAssetId: true,
        createdAt: true,
        employee: {
          select: {
            id: true,
            personnelCode: true,
            jobTitle: true,
            avatarAssetId: true,
            department: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  /** فهرست سبکِ پرسنل فعال برای انتخاب گیرندهٔ اعلان — بدون داده‌های حساس. */
  async findActiveOptions() {
    return this.prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        avatarAssetId: true,
      },
      orderBy: [{ fullName: 'asc' }, { username: 'asc' }],
    });
  }

  async create(dto: {
    username: string;
    password: string;
    fullName: string;
    role?: Role;
    canManageSite?: boolean;
    permissions?: string[];
    isActive?: boolean;
    employeeId?: string;
  }) {
    const hash = await argon2.hash(dto.password);
    const role = dto.role ?? Role.STAFF;

    return this.prisma.$transaction(async (tx) => {
      let employeeAvatarAssetId: string | null = null;
      if (dto.employeeId) {
        const employee = await tx.employee.findUnique({
          where: { id: dto.employeeId },
          select: { id: true, userId: true, avatarAssetId: true },
        });
        if (!employee) {
          throw new BadRequestException('پرونده کارمندی انتخاب‌شده یافت نشد.');
        }
        if (employee.userId !== null) {
          throw new ConflictException(
            'این کارمند قبلاً به یک حساب کاربری دیگر متصل شده است.',
          );
        }
        employeeAvatarAssetId = employee.avatarAssetId ?? null;
      }

      const user = await tx.user.create({
        data: {
          username: dto.username,
          password: hash,
          fullName: dto.fullName,
          role,
          canManageSite:
            dto.canManageSite ?? (role === Role.ADMIN || role === Role.MANAGER),
          permissions: dto.permissions ?? [],
          isActive: dto.isActive ?? true,
          ...(employeeAvatarAssetId ? { avatarAssetId: employeeAvatarAssetId } : {}),
        },

        select: {
          id: true,
          username: true,
          fullName: true,
          role: true,
          canManageSite: true,
          permissions: true,
          isActive: true,
          avatarAssetId: true,
        },
      });

      if (dto.employeeId) {
        const linked = await tx.employee.updateMany({
          where: { id: dto.employeeId, userId: null },
          data: { userId: user.id },
        });
        if (linked.count !== 1) {
          throw new ConflictException(
            'این کارمند قبلاً به یک حساب کاربری دیگر متصل شده است.',
          );
        }
      }

      return user;
    });
  }

  async getMyProfile(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        permissions: true,
        isActive: true,
        canManageSite: true,
        avatarAssetId: true,
        createdAt: true,
        employee: {
          include: {
            department: true,
            contracts: {
              orderBy: { startDate: 'desc' },
              take: 5,
            },
            payrollSlips: {
              where: { status: { in: ['CONFIRMED','PAID'] }, period: { status: { in: ['FINALIZED','PAID'] } } },
              include: {
                period: true,
              },
              orderBy: { createdAt: 'desc' },
              take: 12,
            },
            leaves: {
              include: {
                approvedBy: {
                  select: { id: true, fullName: true, username: true },
                },
              },
              orderBy: { createdAt: 'desc' },
              take: 20,
            },
            salaryAdvances: {
              include: {
                approvedBy: {
                  select: { id: true, fullName: true, username: true },
                },
              },
              orderBy: { createdAt: 'desc' },
              take: 20,
            },
          },
        },
        workTasksAssigned: {
          where: {
            status: { in: ['PENDING', 'IN_PROGRESS'] },
          },
          include: {
            items: true,
            requestedBy: {
              select: { id: true, fullName: true, username: true },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
        notificationsReceived: {
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
      },
    });
  }

  /**
   * قابلیت‌ها و دامنه سازمانی کاربر جاری برای کلاینت‌های وب و اندروید (DEC-01).
   */
  async getMyCapabilities(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        canManageSite: true,
        permissions: true,
        isActive: true,
        avatarAssetId: true,
        employee: {
          select: {
            id: true,
            personnelCode: true,
            departmentId: true,
            supervisorUserId: true,
            department: {
              select: { id: true, name: true, code: true, managerUserId: true },
            },
          },
        },
        managedDepartments: {
          where: { isActive: true },
          select: { id: true, name: true, code: true },
        },
        assignedWorkstations: {
          where: { isActive: true },
          select: { id: true, code: true, name: true },
        },
      },
    });
    if (!user) throw new NotFoundException('کاربر یافت نشد');

    const capabilities = resolveEffectiveCapabilities({
      role: user.role,
      permissions: user.permissions ?? [],
      canManageSite: user.canManageSite,
    });

    return {
      userId: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      permissions: user.permissions ?? [],
      canManageSite: user.canManageSite,
      isActive: user.isActive,
      avatarAssetId: user.avatarAssetId ?? null,
      employeeId: user.employee?.id ?? null,
      personnelCode: user.employee?.personnelCode ?? null,
      departmentId: user.employee?.departmentId ?? null,
      departmentName: user.employee?.department?.name ?? null,
      supervisorUserId: user.employee?.supervisorUserId ?? null,
      managedDepartments: user.managedDepartments ?? [],
      isDepartmentManager: (user.managedDepartments?.length ?? 0) > 0,
      assignedWorkstations: user.assignedWorkstations ?? [],
      capabilities,
    };
  }

  async changeRole(id: string, role: Role, actorUserId?: string) {
    // ارتقا به مدیر، دسترسیِ سایت را خودکار روشن می‌کند؛ برعکسِ آن (تنزل)
    // پرچم را دست نمی‌زند تا یک انتخابِ صریحِ مدیر از بین نرود.
    const prev = await this.prisma.user.findUnique({
      where: { id },
      select: { canManageSite: true, role: true },
    });
    const canManageSite = prev?.canManageSite;

    const updated = await this.prisma.user.update({
      where: {
        id,
      },

      data: {
        role,
        canManageSite:
          canManageSite || role === Role.ADMIN || role === Role.MANAGER,
      },

      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        canManageSite: true,
        permissions: true,
        isActive: true,
      },
    });

    if (this.prisma.auditLog?.create) {
      await this.prisma.auditLog
        .create({
          data: {
            userId: actorUserId ?? null,
            action: 'USER_ROLE_CHANGED',
            entity: 'User',
            entityId: id,
            oldData: prev ? { role: prev.role } : undefined,
            newData: { role: updated.role },
          },
        })
        .catch(() => undefined);
    }

    return updated;
  }

  async setSiteAccess(id: string, canManageSite: boolean) {
    return this.prisma.user.update({
      where: {
        id,
      },

      data: {
        canManageSite,
      },

      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        canManageSite: true,
        permissions: true,
        isActive: true,
      },
    });
  }

  async updatePermissions(
    id: string,
    permissions: string[],
    actorUserId?: string,
  ) {
    const normalized = Array.from(
      new Set(permissions.map((p) => p.trim()).filter(Boolean)),
    );
    const updated = await this.prisma.user.update({
      where: { id },
      data: { permissions: normalized },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        canManageSite: true,
        permissions: true,
        isActive: true,
      },
    });

    if (this.prisma.auditLog?.create) {
      await this.prisma.auditLog
        .create({
          data: {
            userId: actorUserId ?? null,
            action: 'USER_PERMISSIONS_UPDATED',
            entity: 'User',
            entityId: id,
            newData: { permissions: normalized },
          },
        })
        .catch(() => undefined);
    }

    return updated;
  }

  async toggleActive(id: string, isActive: boolean, actorUserId?: string) {
    const updated = await this.prisma.user.update({
      where: { id },
      data: isActive ? { isActive: true } : { isActive: false, activeSessionId: null },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        canManageSite: true,
        permissions: true,
        isActive: true,
      },
    });

    if (!isActive) {
      this.sessionRevocation?.revokeUser(id, { reason: 'USER_DEACTIVATED' });
    }

    if (this.prisma.auditLog?.create) {
      await this.prisma.auditLog
        .create({
          data: {
            userId: actorUserId ?? null,
            action: 'USER_TOGGLE_ACTIVE',
            entity: 'User',
            entityId: id,
            newData: { isActive },
          },
        })
        .catch(() => undefined);
    }

    return updated;
  }

  async changePassword(id: string, password: string) {
    const hash = await argon2.hash(password);

    return this.prisma.user.update({
      where: {
        id,
      },

      data: {
        password: hash,
      },

      select: {
        id: true,
        username: true,
        fullName: true,
      },
    });
  }

  async changeOwnPassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        fullName: true,
        password: true,
        isActive: true,
      },
    });
    if (!user) {
      throw new NotFoundException('کاربر یافت نشد');
    }
    const matches = await argon2.verify(user.password, currentPassword);
    if (!matches) {
      throw new BadRequestException('رمز عبور فعلی نادرست است.');
    }

    const hash = await argon2.hash(newPassword);
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { password: hash },
      select: {
        id: true,
        username: true,
        fullName: true,
      },
    });

    if (this.prisma.auditLog?.create) {
      await this.prisma.auditLog
        .create({
          data: {
            userId,
            action: 'USER_OWN_PASSWORD_CHANGED',
            entity: 'User',
            entityId: userId,
          },
        })
        .catch(() => undefined);
    }

    return updated;
  }

  /** دریافت پیکربندی شخصی‌سازی‌شده منوی سمت راست کاربر جاری */
  async getMySidebarConfig(userId: string): Promise<{
    config: Record<string, unknown> | null;
  }> {
    const rows = await this.prisma.$queryRaw<
      Array<{ sidebarConfig: Record<string, unknown> | null }>
    >`SELECT "sidebarConfig" FROM "User" WHERE "id" = ${userId} LIMIT 1`;
    if (!rows.length) {
      throw new NotFoundException('کاربر یافت نشد');
    }
    const raw = rows[0]?.sidebarConfig;
    return {
      config: raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null,
    };
  }

  /** ذخیره یا بازنشانی پیکربندی شخصی‌سازی‌شده منوی سمت راست کاربر جاری */
  async saveMySidebarConfig(
    userId: string,
    config: Record<string, unknown> | null,
  ): Promise<{ config: Record<string, unknown> | null }> {
    const serialized = config === null ? null : JSON.stringify(config);
    if (serialized && serialized.length > 100_000) {
      throw new BadRequestException('حجم پیکربندی منو بیش از حد مجاز است.');
    }

    const updatedCount =
      serialized === null
        ? await this.prisma.$executeRaw`UPDATE "User" SET "sidebarConfig" = NULL, "updatedAt" = NOW() WHERE "id" = ${userId}`
        : await this.prisma.$executeRaw`UPDATE "User" SET "sidebarConfig" = ${serialized}::jsonb, "updatedAt" = NOW() WHERE "id" = ${userId}`;

    if (updatedCount === 0) {
      throw new NotFoundException('کاربر یافت نشد');
    }
    return { config };
  }
}
