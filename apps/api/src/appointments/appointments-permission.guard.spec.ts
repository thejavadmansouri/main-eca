import { Reflector } from '@nestjs/core';
import { ExecutionContext } from '@nestjs/common';
import { APPOINTMENTS_PERMISSION_KEY } from './appointments-permission.decorator';
import { AppointmentsPermissionGuard } from './appointments-permission.guard';

function makeContext(level: 'view' | 'manage', user: any): ExecutionContext {
  const reflector = new Reflector();
  const handler = function handler() {};
  Reflect.defineMetadata(APPOINTMENTS_PERMISSION_KEY, level, handler);
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
    getHandler: () => handler,
    getClass: () => class Controller {},
  } as unknown as ExecutionContext;
}

describe('AppointmentsPermissionGuard', () => {
  const reflector = new Reflector();
  const guard = new AppointmentsPermissionGuard(reflector);

  it('allows ADMIN without any permission', () => {
    const context = makeContext('manage', { role: 'ADMIN', permissions: [] });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows a user with appointments:manage to manage', () => {
    const context = makeContext('manage', {
      role: 'STAFF',
      permissions: ['appointments:manage'],
    });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows a view-only user to view but not manage', () => {
    expect(
      guard.canActivate(
        makeContext('view', { role: 'STAFF', permissions: ['appointments:view'] }),
      ),
    ).toBe(true);

    expect(() =>
      guard.canActivate(
        makeContext('manage', {
          role: 'STAFF',
          permissions: ['appointments:view'],
        }),
      ),
    ).toThrow();
  });

  it('rejects a user without any appointment permission', () => {
    expect(() =>
      guard.canActivate(
        makeContext('view', { role: 'STAFF', permissions: [] }),
      ),
    ).toThrow();
  });
});
