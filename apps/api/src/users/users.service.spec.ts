import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { UsersService } from './users.service';
import { PrismaService } from '../prisma/prisma.service';
import { SessionRevocationRegistry } from '../realtime/session-revocation.service';

describe('UsersService', () => {
  let service: UsersService;
  let revocation: SessionRevocationRegistry;
  let revokeSpy: jest.Mock;
  let prisma: {
    user: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    auditLog: {
      create: jest.Mock;
    };
    $queryRaw: jest.Mock;
    $executeRaw: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      user: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
    };
    revocation = new SessionRevocationRegistry();
    revokeSpy = jest.fn();
    revocation.register(revokeSpy);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        { provide: SessionRevocationRegistry, useValue: revocation },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('updates permissions for a given user and writes audit log', async () => {
    const mockUser = {
      id: 'u-1',
      username: 'carpenter',
      permissions: ['wood:orders', 'workshop:supervisor'],
    };
    prisma.user.update.mockResolvedValue(mockUser);

    const result = await service.updatePermissions(
      'u-1',
      ['wood:orders', 'workshop:supervisor', 'wood:orders'],
      'admin-1',
    );

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u-1' },
      data: { permissions: ['wood:orders', 'workshop:supervisor'] },
      select: expect.objectContaining({
        id: true,
        permissions: true,
      }),
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'USER_PERMISSIONS_UPDATED',
          userId: 'admin-1',
          entityId: 'u-1',
        }),
      }),
    );
    expect(result.permissions).toEqual(['wood:orders', 'workshop:supervisor']);
  });

  it('toggles user active status, clears activeSessionId, and revokes open sockets on deactivate', async () => {
    const mockUser = {
      id: 'u-2',
      username: 'inactive_staff',
      isActive: false,
    };
    prisma.user.update.mockResolvedValue(mockUser);

    const result = await service.toggleActive('u-2', false, 'admin-1');

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u-2' },
      data: { isActive: false, activeSessionId: null },
      select: expect.objectContaining({
        id: true,
        isActive: true,
      }),
    });
    expect(revokeSpy).toHaveBeenCalledWith('u-2', {
      reason: 'USER_DEACTIVATED',
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'USER_TOGGLE_ACTIVE',
          userId: 'admin-1',
          entityId: 'u-2',
        }),
      }),
    );
    expect(result.isActive).toBe(false);
  });

  it('returns structured capabilities and org scope from getMyCapabilities (DEC-01)', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u-lead',
      username: 'lead1',
      fullName: 'سرپرست تولید',
      role: 'STAFF',
      canManageSite: false,
      permissions: ['workshop:supervisor', 'hr:approve'],
      isActive: true,
      avatarAssetId: null,
      employee: {
        id: 'emp-1',
        personnelCode: '101',
        departmentId: 'dep-1',
        supervisorUserId: 'u-mgr',
        department: { id: 'dep-1', name: 'تولید', code: 'PROD', managerUserId: 'u-lead' },
      },
      managedDepartments: [{ id: 'dep-1', name: 'تولید', code: 'PROD' }],
      assignedWorkstations: [{ id: 'ws-1', code: 'CNC', name: 'CNC' }],
    });

    const res = await service.getMyCapabilities('u-lead');
    expect(res.employeeId).toBe('emp-1');
    expect(res.isDepartmentManager).toBe(true);
    expect(res.capabilities.canSuperviseWorkshop).toBe(true);
    expect(res.capabilities.canApproveHr).toBe(true);
    expect(res.capabilities.canManageTreasury).toBe(false);
  });

  it('rejects changeOwnPassword when currentPassword does not match', async () => {
    const oldHash = await argon2.hash('OldPass123');
    prisma.user.findUnique.mockResolvedValue({
      id: 'u-staff',
      username: 'staff1',
      fullName: 'کاربر تست',
      password: oldHash,
      isActive: true,
    });

    await expect(
      service.changeOwnPassword('u-staff', 'WrongPass', 'NewPass123'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('updates hashed password and logs audit on valid changeOwnPassword', async () => {
    const oldHash = await argon2.hash('OldPass123');
    prisma.user.findUnique.mockResolvedValue({
      id: 'u-staff',
      username: 'staff1',
      fullName: 'کاربر تست',
      password: oldHash,
      isActive: true,
    });
    prisma.user.update.mockResolvedValue({
      id: 'u-staff',
      username: 'staff1',
      fullName: 'کاربر تست',
    });

    const result = await service.changeOwnPassword(
      'u-staff',
      'OldPass123',
      'NewPass123',
    );

    expect(result).toEqual({
      id: 'u-staff',
      username: 'staff1',
      fullName: 'کاربر تست',
    });
    const updateArg = prisma.user.update.mock.calls[0][0];
    expect(await argon2.verify(updateArg.data.password, 'NewPass123')).toBe(
      true,
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u-staff',
          action: 'USER_OWN_PASSWORD_CHANGED',
          entityId: 'u-staff',
        }),
      }),
    );
  });

  it('reads, saves, and rejects oversized per-user sidebarConfig', async () => {
    const sample = { version: 1, hiddenSections: ['hr'], hiddenItems: ['/admin/pos'] };
    prisma.$queryRaw.mockResolvedValue([{ sidebarConfig: sample }]);
    expect(await service.getMySidebarConfig('u-1')).toEqual({ config: sample });

    prisma.$executeRaw.mockResolvedValue(1);
    expect(await service.saveMySidebarConfig('u-1', sample)).toEqual({ config: sample });
    expect(await service.saveMySidebarConfig('u-1', null)).toEqual({ config: null });

    const huge = { padding: 'x'.repeat(110_000) };
    await expect(service.saveMySidebarConfig('u-1', huge)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
