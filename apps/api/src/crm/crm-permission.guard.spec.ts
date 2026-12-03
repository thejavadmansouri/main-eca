import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CrmPermissionGuard } from './crm-permission.guard';
import {
  CRM_PERMISSION_KEY,
  CrmPermissionLevel,
} from './crm-permission.decorator';

function contextFor(user: unknown): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

function guardFor(level: CrmPermissionLevel | undefined) {
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(level),
  } as unknown as Reflector;
  return new CrmPermissionGuard(reflector);
}

describe('CrmPermissionGuard', () => {
  it('مسیر بدون سطح دسترسی را باز می‌گذارد', () => {
    expect(guardFor(undefined).canActivate(contextFor(null))).toBe(true);
  });

  it('ادمین همیشه عبور می‌کند', () => {
    const guard = guardFor('manage');
    expect(
      guard.canActivate(contextFor({ role: 'ADMIN', permissions: [] })),
    ).toBe(true);
  });

  it('مجوز صریح مدیریت، همهٔ سطوح را می‌دهد', () => {
    const guard = guardFor('view');
    expect(
      guard.canActivate(
        contextFor({ role: 'STAFF', permissions: ['crm:manage'] }),
      ),
    ).toBe(true);
  });

  it('کارمند بدون مجوز CRM رد می‌شود', () => {
    const guard = guardFor('view');
    expect(() =>
      guard.canActivate(contextFor({ role: 'STAFF', permissions: [] })),
    ).toThrow(ForbiddenException);
  });

  it('کارمند با مجوز مشاهده فقط مسیرهای view را می‌بیند', () => {
    const viewGuard = guardFor('view');
    expect(
      viewGuard.canActivate(
        contextFor({ role: 'STAFF', permissions: ['crm:view'] }),
      ),
    ).toBe(true);

    const manageGuard = guardFor('manage');
    expect(() =>
      manageGuard.canActivate(
        contextFor({ role: 'STAFF', permissions: ['crm:view'] }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('نقش SALES و MANAGER طبق رفتار قبلی دسترسی دارند', () => {
    expect(
      guardFor('manage').canActivate(
        contextFor({ role: 'SALES', permissions: [] }),
      ),
    ).toBe(true);
    expect(
      guardFor('view').canActivate(
        contextFor({ role: 'MANAGER', permissions: [] }),
      ),
    ).toBe(true);
  });

  it('کاربر بدون احراز هویت رد می‌شود', () => {
    expect(() => guardFor('view').canActivate(contextFor(undefined))).toThrow(
      ForbiddenException,
    );
  });

  it('کلید متادیتا با دکوراتور یکسان است', () => {
    expect(CRM_PERMISSION_KEY).toBe('crm_permission');
  });
});
