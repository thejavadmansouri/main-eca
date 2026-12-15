import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';
import { JwtStrategy } from './jwt.strategy';

describe('AuthService Kiosk Operator PIN (DEC-02) & JwtStrategy Isolation', () => {
  let jwtService: JwtService;
  let prisma: any;
  let authService: AuthService;
  let pinHash: string;

  beforeAll(async () => {
    pinHash = await argon2.hash('2468');
  });

  beforeEach(() => {
    jwtService = new JwtService({ secret: 'test-secret-kardo-phase1' });
    prisma = {
      employee: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
    };
    authService = new AuthService(prisma, jwtService);
  });

  it('listKioskOperators returns safe operator metadata without PIN hashes', async () => {
    prisma.employee.findMany.mockResolvedValue([
      {
        id: 'emp-1',
        personnelCode: '1001',
        firstName: 'رضا',
        lastName: 'احمدی',
        jobTitle: 'اپراتور CNC',
        avatarAssetId: null,
        userId: 'u-reza',
        kioskPinHash: pinHash,
        department: { id: 'dep-1', name: 'تولید' },
      },
    ]);

    const res = await authService.listKioskOperators();
    expect(res).toEqual([
      {
        employeeId: 'emp-1',
        linkedUserId: 'u-reza',
        personnelCode: '1001',
        fullName: 'رضا احمدی',
        jobTitle: 'اپراتور CNC',
        departmentId: 'dep-1',
        departmentName: 'تولید',
        avatarAssetId: null,
        hasKioskPin: true,
      },
    ]);
    expect((res[0] as any).kioskPinHash).toBeUndefined();
  });

  it('verifies valid PIN, issues station-bound token, and rejects cross-station use', async () => {
    prisma.employee.findUnique.mockResolvedValue({
      id: 'emp-1',
      personnelCode: '1001',
      firstName: 'رضا',
      lastName: 'احمدی',
      jobTitle: 'اپراتور برش',
      isActive: true,
      userId: 'u-reza',
      avatarAssetId: null,
      kioskPinHash: pinHash,
      department: { id: 'dep-1', name: 'تولید' },
    });

    const res = await authService.verifyKioskPin('station-user-1', 'emp-1', '2468');
    expect(res.operatorToken).toBeTruthy();
    expect(res.operator.employeeId).toBe('emp-1');
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'KIOSK_OPERATOR_VERIFIED',
          userId: 'station-user-1',
          entityId: 'emp-1',
        }),
      }),
    );

    const verified = authService.verifyKioskOperatorToken(
      res.operatorToken,
      'station-user-1',
    );
    expect(verified).toEqual({
      employeeId: 'emp-1',
      linkedUserId: 'u-reza',
      stationUserId: 'station-user-1',
      personnelCode: '1001',
      fullName: 'رضا احمدی',
    });

    expect(() =>
      authService.verifyKioskOperatorToken(res.operatorToken, 'station-user-2'),
    ).toThrow(UnauthorizedException);
  });

  it('rejects employees without PIN and locks after 5 wrong PIN attempts', async () => {
    prisma.employee.findUnique.mockResolvedValueOnce({
      id: 'emp-nopin',
      personnelCode: '1002',
      firstName: 'سارا',
      lastName: 'کریمی',
      jobTitle: 'مونتاژ',
      isActive: true,
      userId: null,
      avatarAssetId: null,
      kioskPinHash: null,
      department: null,
    });

    await expect(
      authService.verifyKioskPin('station-1', 'emp-nopin', '1234'),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.employee.findUnique.mockResolvedValue({
      id: 'emp-1',
      personnelCode: '1001',
      firstName: 'رضا',
      lastName: 'احمدی',
      jobTitle: 'برش',
      isActive: true,
      userId: 'u-reza',
      avatarAssetId: null,
      kioskPinHash: pinHash,
      department: null,
    });

    for (let i = 0; i < 5; i++) {
      await expect(
        authService.verifyKioskPin('station-1', 'emp-1', '9999'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }

    await expect(
      authService.verifyKioskPin('station-1', 'emp-1', '2468'),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('JwtStrategy rejects kiosk_operator tokens as primary Bearer auth', async () => {
    const strategy = new JwtStrategy(prisma);
    await expect(
      strategy.validate({ typ: 'kiosk_operator', sub: 'emp-1', sid: 's1' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
