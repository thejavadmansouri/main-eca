import { ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AppointmentsRemindersService } from './appointments-reminders.service';
import { AppointmentsService } from './appointments.service';

const TEAM_A = '11111111-1111-4111-8111-111111111111';
const TEAM_B = '22222222-2222-4222-8222-222222222222';

function membership(teamId: string) {
  return [
    { responsibleUser: { employee: { departmentId: teamId } } },
    { participants: { some: { employee: { departmentId: teamId } } } },
    {
      participants: {
        some: { user: { employee: { departmentId: teamId } } },
      },
    },
  ];
}

function makeService(departmentId: string | null = TEAM_A) {
  const findMany = jest.fn<Promise<unknown[]>, [unknown]>();
  findMany.mockResolvedValue([]);
  const findUnique = jest.fn<
    Promise<{ departmentId: string | null } | null>,
    [unknown]
  >();
  findUnique.mockResolvedValue({ departmentId });
  const prisma = {
    appointment: { findMany },
    employee: { findUnique },
  } as unknown as PrismaService;
  return {
    service: new AppointmentsService(
      prisma,
      {} as AppointmentsRemindersService,
    ),
    findMany,
    findUnique,
  };
}

function whereOf(findMany: jest.Mock) {
  const args = findMany.mock.calls[0] as unknown[];
  return (args[0] as { where: unknown }).where;
}

describe('appointments list: team filter', () => {
  it('lets an unrestricted viewer filter by any team without narrowing their scope', async () => {
    const { service, findMany, findUnique } = makeService();

    await service.list(
      { teamId: TEAM_A },
      { userId: 'manager-1', role: 'MANAGER', permissions: [] },
    );

    expect(findUnique).not.toHaveBeenCalled();
    expect(whereOf(findMany)).toEqual({
      AND: [{ OR: membership(TEAM_A) }],
    });
  });

  it('scopes a view-only staff member to their own and same-team appointments', async () => {
    const { service, findMany } = makeService(TEAM_A);

    await service.list(
      {},
      {
        userId: 'staff-1',
        role: 'STAFF',
        permissions: ['appointments:view'],
      },
    );

    expect(whereOf(findMany)).toEqual({
      AND: [
        {
          OR: [
            { responsibleUserId: 'staff-1' },
            { participants: { some: { userId: 'staff-1' } } },
            ...membership(TEAM_A),
          ],
        },
      ],
    });
  });

  it('rejects a view-only staff member asking for another team', async () => {
    const { service, findMany } = makeService(TEAM_A);

    await expect(
      service.list(
        { teamId: TEAM_B },
        {
          userId: 'staff-1',
          role: 'STAFF',
          permissions: ['appointments:view'],
        },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(findMany).not.toHaveBeenCalled();
  });
});
