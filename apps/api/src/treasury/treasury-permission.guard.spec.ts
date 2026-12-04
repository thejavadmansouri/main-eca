import { ForbiddenException } from '@nestjs/common';
import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TreasuryPermissionGuard } from './treasury-permission.guard';
import {
  TREASURY_PERMISSION_KEY,
  TreasuryPermissionLevel,
} from './treasury-permission.decorator';

function contextFor(user: unknown): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

function guardFor(level: TreasuryPermissionLevel | undefined) {
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(level),
  } as unknown as Reflector;
  return new TreasuryPermissionGuard(reflector);
}

describe('TreasuryPermissionGuard', () => {
  it('مسیر بدون سطح دسترسی را باز می‌گذارد', () => {
    expect(guardFor(undefined).canActivate(contextFor(null))).toBe(true);
  });

  it('ادمین همیشه عبور می‌کند', () => {
    expect(
      guardFor('manage').canActivate(
        contextFor({ role: 'ADMIN', permissions: [] }),
      ),
    ).toBe(true);
    expect(
      guardFor('view').canActivate(
        contextFor({ role: 'ADMIN', permissions: [] }),
      ),
    ).toBe(true);
  });

  it('مدیر بدون مجوز خزانه به هیچ سطحی دسترسی ندارد', () => {
    expect(() =>
      guardFor('view').canActivate(
        contextFor({ role: 'MANAGER', permissions: [] }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('مجوز مشاهده فقط خواندن می‌دهد', () => {
    expect(
      guardFor('view').canActivate(
        contextFor({ role: 'MANAGER', permissions: ['treasury:view'] }),
      ),
    ).toBe(true);
    expect(() =>
      guardFor('manage').canActivate(
        contextFor({ role: 'MANAGER', permissions: ['treasury:view'] }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('مجوز مدیریت، همهٔ سطوح را می‌دهد', () => {
    expect(
      guardFor('view').canActivate(
        contextFor({ role: 'MANAGER', permissions: ['treasury:manage'] }),
      ),
    ).toBe(true);
    expect(
      guardFor('manage').canActivate(
        contextFor({ role: 'STAFF', permissions: ['treasury:manage'] }),
      ),
    ).toBe(true);
  });

  it('ستاره یعنی دسترسی کامل', () => {
    expect(
      guardFor('manage').canActivate(
        contextFor({ role: 'MANAGER', permissions: ['*'] }),
      ),
    ).toBe(true);
  });

  it('کاربر بدون احراز هویت رد می‌شود', () => {
    expect(() => guardFor('view').canActivate(contextFor(undefined))).toThrow(
      ForbiddenException,
    );
  });

  it('کلید متادیتا با دکوراتور یکسان است', () => {
    expect(TREASURY_PERMISSION_KEY).toBe('treasury-permission');
  });
});
