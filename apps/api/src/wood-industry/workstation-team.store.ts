import { BadRequestException } from '@nestjs/common';
import { normalizePieceStationCode } from './piece-routing';

export const WORKSTATION_TEAMS_ENTITY_TYPE = 'SYSTEM_SETTING';
export const WORKSTATION_TEAMS_SETTING_KEY = 'wood.workstation.teams.v1';

export interface WorkstationTeamMember {
  userId: string;
  fullName: string;
  roleTitle?: string;
  role?: 'LEAD' | 'HELPER';
  defaultSharePercent?: number;
  isActive?: boolean;
}

export interface WorkstationAssigneeLike {
  code: string;
  assignedUserId?: string | null;
  assignedUserName?: string | null;
  assignedUser?: {
    id: string;
    fullName?: string | null;
    username?: string | null;
  } | null;
}

export type TeamStorePrismaLike = {
  customField?: {
    findUnique?: (...args: any[]) => Promise<any>;
    upsert?: (...args: any[]) => Promise<any>;
  };
  customFieldValue?: {
    findUnique?: (...args: any[]) => Promise<any>;
    upsert?: (...args: any[]) => Promise<any>;
  };
};

export function normalizeWorkstationTeamMembers(
  members: Array<Partial<WorkstationTeamMember> | null | undefined>,
  usersById?: Map<string, { id: string; fullName?: string | null; username?: string | null }>,
): WorkstationTeamMember[] {
  const seen = new Map<string, WorkstationTeamMember>();

  for (const raw of members ?? []) {
    if (!raw || typeof raw !== 'object') continue;
    const userId = String(raw.userId ?? '').trim();
    if (!userId) continue;

    const dbUser = usersById?.get(userId);
    const fullName =
      String(raw.fullName ?? '').trim() ||
      String(dbUser?.fullName ?? '').trim() ||
      String(dbUser?.username ?? '').trim() ||
      userId;

    const roleTitle = typeof raw.roleTitle === 'string' && raw.roleTitle.trim() ? raw.roleTitle.trim() : undefined;
    const role: 'LEAD' | 'HELPER' = raw.role === 'LEAD' ? 'LEAD' : 'HELPER';
    const isActive = raw.isActive !== false;
    const defaultSharePercent =
      typeof raw.defaultSharePercent === 'number' &&
      Number.isFinite(raw.defaultSharePercent) &&
      raw.defaultSharePercent >= 0 &&
      raw.defaultSharePercent <= 100
        ? Math.round(raw.defaultSharePercent * 100) / 100
        : undefined;

    seen.set(userId, {
      userId,
      fullName,
      ...(roleTitle ? { roleTitle } : {}),
      role,
      ...(defaultSharePercent !== undefined ? { defaultSharePercent } : {}),
      isActive,
    });
  }

  return Array.from(seen.values());
}

export function validateTeamMemberShares(members: WorkstationTeamMember[]): void {
  const activeWithShare = members.filter(
    (m) => m.isActive !== false && typeof m.defaultSharePercent === 'number',
  );
  if (activeWithShare.length === 0) return;

  const sum = activeWithShare.reduce((acc, m) => acc + (m.defaultSharePercent ?? 0), 0);
  if (sum > 100.5) {
    throw new BadRequestException(
      'مجموع درصد سهم پیش‌فرض اعضای فعال ایستگاه نمی‌تواند بیشتر از ۱۰۰٪ باشد.',
    );
  }
}

export function pickPrimaryWorkstationAssignee(members: WorkstationTeamMember[]): {
  assignedUserId: string | null;
  assignedUserName: string | null;
} {
  const active = members.filter((m) => m.isActive !== false);
  const primary = active.find((m) => m.role === 'LEAD') ?? active[0] ?? null;
  if (!primary) {
    return { assignedUserId: null, assignedUserName: null };
  }
  return {
    assignedUserId: primary.userId,
    assignedUserName: primary.fullName,
  };
}

export function resolveEffectiveWorkstationTeamMembers(
  station: WorkstationAssigneeLike,
  persistedRoster: WorkstationTeamMember[] | undefined,
): WorkstationTeamMember[] {
  if (persistedRoster !== undefined) {
    return persistedRoster;
  }
  if (station.assignedUserId) {
    const fullName =
      String(station.assignedUserName ?? '').trim() ||
      String(station.assignedUser?.fullName ?? '').trim() ||
      String(station.assignedUser?.username ?? '').trim() ||
      'مسئول ایستگاه';
    return [
      {
        userId: station.assignedUserId,
        fullName,
        role: 'LEAD',
        roleTitle: 'مسئول ایستگاه',
        defaultSharePercent: 100,
        isActive: true,
      },
    ];
  }
  return [];
}

function parseRosterJson(rawValue: unknown): WorkstationTeamMember[] | undefined {
  if (typeof rawValue !== 'string' || !rawValue.trim()) return undefined;
  try {
    const parsed = JSON.parse(rawValue);
    if (!Array.isArray(parsed)) return undefined;
    return normalizeWorkstationTeamMembers(parsed);
  } catch {
    return undefined;
  }
}

export async function loadAllWorkstationTeamRosters(
  prisma: TeamStorePrismaLike,
): Promise<Map<string, WorkstationTeamMember[]>> {
  const result = new Map<string, WorkstationTeamMember[]>();
  if (!prisma?.customField?.findUnique) return result;

  const field = await prisma.customField.findUnique({
    where: {
      entityType_name: {
        entityType: WORKSTATION_TEAMS_ENTITY_TYPE,
        name: WORKSTATION_TEAMS_SETTING_KEY,
      },
    },
    include: { values: true },
  });

  if (!field || !Array.isArray(field.values)) return result;

  for (const row of field.values) {
    const code = normalizePieceStationCode(row.entityId);
    const members = parseRosterJson(row.value);
    if (code && members !== undefined) {
      result.set(code, members);
    }
  }

  return result;
}

export async function loadWorkstationTeamRoster(
  prisma: TeamStorePrismaLike,
  stationCode: string,
): Promise<WorkstationTeamMember[] | undefined> {
  const normalizedCode = normalizePieceStationCode(stationCode);
  if (!normalizedCode || !prisma?.customField?.findUnique || !prisma?.customFieldValue?.findUnique) {
    return undefined;
  }

  const field = await prisma.customField.findUnique({
    where: {
      entityType_name: {
        entityType: WORKSTATION_TEAMS_ENTITY_TYPE,
        name: WORKSTATION_TEAMS_SETTING_KEY,
      },
    },
    select: { id: true },
  });
  if (!field) return undefined;

  const row = await prisma.customFieldValue.findUnique({
    where: {
      customFieldId_entityId: {
        customFieldId: field.id,
        entityId: normalizedCode,
      },
    },
    select: { value: true },
  });

  return parseRosterJson(row?.value);
}

export async function saveWorkstationTeamRoster(
  prisma: TeamStorePrismaLike,
  stationCode: string,
  members: WorkstationTeamMember[],
): Promise<WorkstationTeamMember[]> {
  const normalizedCode = normalizePieceStationCode(stationCode);
  if (!normalizedCode) {
    throw new BadRequestException('کد ایستگاه معتبر نیست.');
  }

  const normalizedMembers = normalizeWorkstationTeamMembers(members);
  validateTeamMemberShares(normalizedMembers);

  if (!prisma?.customField?.upsert || !prisma?.customFieldValue?.upsert) {
    return normalizedMembers;
  }

  const field = await prisma.customField.upsert({
    where: {
      entityType_name: {
        entityType: WORKSTATION_TEAMS_ENTITY_TYPE,
        name: WORKSTATION_TEAMS_SETTING_KEY,
      },
    },
    create: {
      entityType: WORKSTATION_TEAMS_ENTITY_TYPE,
      name: WORKSTATION_TEAMS_SETTING_KEY,
      label: 'ترکیب پرسنل ایستگاه‌های کاری کارگاه',
      type: 'TEXT',
      options: [],
      isRequired: false,
      order: 0,
    },
    update: {},
    select: { id: true },
  });

  await prisma.customFieldValue.upsert({
    where: {
      customFieldId_entityId: {
        customFieldId: field.id,
        entityId: normalizedCode,
      },
    },
    create: {
      customFieldId: field.id,
      entityId: normalizedCode,
      value: JSON.stringify(normalizedMembers),
    },
    update: {
      value: JSON.stringify(normalizedMembers),
    },
  });

  return normalizedMembers;
}
