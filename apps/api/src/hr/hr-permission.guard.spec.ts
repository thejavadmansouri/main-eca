import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { HrPermissionGuard } from './hr-permission.guard';
import {
  HR_PERMISSION_KEY,
  HrPermissionLevel,
} from './hr-permission.decorator';

function contextFor(user: unknown): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

function guardFor(level: HrPermissionLevel | undefined) {
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(level),
  } as unknown as Reflector;
  return new HrPermissionGuard(reflector);
}

describe('HrPermissionGuard', () => {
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

  it('مدیر بدون مجوز کارگزینی به حقوق و پرونده دسترسی ندارد', () => {
    expect(() =>
      guardFor('view').canActivate(
        contextFor({ role: 'MANAGER', permissions: [] }),
      ),
    ).toThrow(ForbiddenException);
    expect(() =>
      guardFor('manage').canActivate(
        contextFor({ role: 'MANAGER', permissions: ['hr:view'] }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('مجوز صریح مدیریت، همهٔ سطوح را می‌دهد', () => {
    expect(
      guardFor('view').canActivate(
        contextFor({ role: 'STAFF', permissions: ['hr:manage'] }),
      ),
    ).toBe(true);
    expect(
      guardFor('manage').canActivate(
        contextFor({ role: 'STAFF', permissions: ['hr:manage'] }),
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

  it('مجوز مشاهده فقط مسیرهای view را می‌دهد', () => {
    expect(
      guardFor('view').canActivate(
        contextFor({ role: 'MANAGER', permissions: ['hr:view'] }),
      ),
    ).toBe(true);
    expect(() =>
      guardFor('manage').canActivate(
        contextFor({ role: 'MANAGER', permissions: ['hr:view'] }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('کارمند بدون مجوز کارگزینی رد می‌شود', () => {
    expect(() =>
      guardFor('view').canActivate(
        contextFor({ role: 'STAFF', permissions: [] }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('سطح self برای مرخصی/مساعدهٔ شخصی بدون مجوز HR باز است', () => {
    expect(
      guardFor('self').canActivate(
        contextFor({ role: 'STAFF', permissions: [] }),
      ),
    ).toBe(true);
    expect(
      guardFor('self').canActivate(
        contextFor({ role: 'SALES', permissions: [] }),
      ),
    ).toBe(true);
  });

  it('کاربر بدون احراز هویت حتی در سطح self رد می‌شود', () => {
    expect(() => guardFor('self').canActivate(contextFor(undefined))).toThrow(
      ForbiddenException,
    );
  });

  it('کلید متادیتا با دکوراتور یکسان است', () => {
    expect(HR_PERMISSION_KEY).toBe('hr-permission');
  });

  it('سطح payroll با hr:payroll یا hr:manage یا * عبور می‌کند و با hr:view رد می‌شود', () => {
    expect(
      guardFor('payroll').canActivate(
        contextFor({ role: 'MANAGER', permissions: ['hr:payroll'] }),
      ),
    ).toBe(true);
    expect(
      guardFor('payroll').canActivate(
        contextFor({ role: 'STAFF', permissions: ['hr:manage'] }),
      ),
    ).toBe(true);
    expect(
      guardFor('payroll').canActivate(
        contextFor({ role: 'MANAGER', permissions: ['*'] }),
      ),
    ).toBe(true);
    expect(() =>
      guardFor('payroll').canActivate(
        contextFor({ role: 'MANAGER', permissions: ['hr:view'] }),
      ),
    ).toThrow(ForbiddenException);
  });
});
