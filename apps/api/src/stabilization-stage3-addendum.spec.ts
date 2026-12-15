import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { RolesGuard } from './auth/roles.guard';
import {
  areBothRolesAllowed,
  resolveEffectiveKioskCapabilities,
} from './auth/kiosk-operator.util';
import {
  resolveEffectiveCapabilities,
  STRUCTURED_PERMISSIONS,
} from './auth/permissions.catalog';

const ALL_ROLES: readonly Role[] = [
  Role.ADMIN,
  Role.MANAGER,
  Role.STAFF,
  Role.SALES,
];

function mockExecutionContext(user: any): ExecutionContext {
  return {
    getHandler: () => (() => undefined) as any,
    getClass: () => class DummyController {} as any,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('Stabilization Stage 3 Addendum — All 16 Role Combinations Matrix (STAB-28)', () => {
  const policies: Array<{ name: string; requiredRoles: Role[] }> = [
    { name: 'ADMIN only', requiredRoles: [Role.ADMIN] },
    { name: 'ADMIN + MANAGER', requiredRoles: [Role.ADMIN, Role.MANAGER] },
    {
      name: 'Workshop default (ADMIN + MANAGER + STAFF)',
      requiredRoles: [Role.ADMIN, Role.MANAGER, Role.STAFF],
    },
    {
      name: 'Sales-only (ADMIN + MANAGER + SALES)',
      requiredRoles: [Role.ADMIN, Role.MANAGER, Role.SALES],
    },
    {
      name: 'Shared all roles (ADMIN + MANAGER + STAFF + SALES)',
      requiredRoles: [Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES],
    },
  ];

  for (const policy of policies) {
    describe(`Policy: ${policy.name}`, () => {
      for (const stationRole of ALL_ROLES) {
        for (const operatorRole of ALL_ROLES) {
          const expectedAllowed =
            policy.requiredRoles.includes(stationRole) &&
            policy.requiredRoles.includes(operatorRole);

          it(`station=${stationRole} + operator=${operatorRole} => ${expectedAllowed ? 'ALLOWED' : 'DENIED (403)'}`, () => {
            expect(
              areBothRolesAllowed(policy.requiredRoles, stationRole, operatorRole),
            ).toBe(expectedAllowed);

            const reflector = {
              getAllAndOverride: jest
                .fn()
                .mockReturnValueOnce(false) // IS_PUBLIC_KEY
                .mockReturnValueOnce(policy.requiredRoles), // ROLES_KEY
            } as unknown as Reflector;

            const guard = new RolesGuard(reflector);
            const ctx = mockExecutionContext({
              role: stationRole,
              kioskEffectiveRoles: [stationRole, operatorRole],
            });

            expect(guard.canActivate(ctx)).toBe(expectedAllowed);
          });
        }
      }
    });
  }

  it('resolveEffectiveCapabilities enforces strict AND-intersection across all 16 station×operator role pairs', () => {
    for (const stationRole of ALL_ROLES) {
      for (const operatorRole of ALL_ROLES) {
        const stationCaps = resolveEffectiveCapabilities({
          role: stationRole,
          permissions: [],
        });
        const operatorCaps = resolveEffectiveCapabilities({
          role: operatorRole,
          permissions: [],
        });

        const dualCaps = resolveEffectiveCapabilities({
          role: stationRole,
          permissions: [],
          kioskDualActor: {
            station: { role: stationRole, permissions: [] },
            operator: { role: operatorRole, permissions: [] },
          },
        });

        expect(dualCaps.canAccessWorkshop).toBe(
          stationCaps.canAccessWorkshop && operatorCaps.canAccessWorkshop,
        );
        expect(dualCaps.canSuperviseWorkshop).toBe(
          stationCaps.canSuperviseWorkshop && operatorCaps.canSuperviseWorkshop,
        );
        expect(dualCaps.isAdmin).toBe(
          stationCaps.isAdmin && operatorCaps.isAdmin,
        );

        // صراحتاً برای STAFF × SALES و SALES × STAFF دسترسی کارگاهی باید false باشد
        if (
          (stationRole === Role.STAFF && operatorRole === Role.SALES) ||
          (stationRole === Role.SALES && operatorRole === Role.STAFF)
        ) {
          expect(dualCaps.canAccessWorkshop).toBe(false);
        }
      }
    }

    // اشتراک مجوز ساختاریافته: فقط وقتی هر دو مجوز workshop:supervisor داشته باشند
    const helperCaps = resolveEffectiveKioskCapabilities(
      { role: Role.STAFF, permissions: [STRUCTURED_PERMISSIONS.WORKSHOP_SUPERVISOR] },
      { role: Role.SALES, permissions: [] },
    );
    expect(helperCaps.canSuperviseWorkshop).toBe(false);
    expect(helperCaps.canAccessWorkshop).toBe(false);

    const bothSupervisors = resolveEffectiveKioskCapabilities(
      { role: Role.STAFF, permissions: [STRUCTURED_PERMISSIONS.WORKSHOP_SUPERVISOR] },
      { role: Role.STAFF, permissions: [STRUCTURED_PERMISSIONS.WORKSHOP_SUPERVISOR] },
    );
    expect(bothSupervisors.canSuperviseWorkshop).toBe(true);
    expect(bothSupervisors.canAccessWorkshop).toBe(true);
  });
});
