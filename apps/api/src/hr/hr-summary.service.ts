import { reverseSalary } from './salary-reversal';
import { postStaffPayment } from './hr-payment';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { getYear } from 'date-fns-jalali/getYear';
import { newDate } from 'date-fns-jalali/newDate';
import { PrismaService } from '../prisma/prisma.service';
import { OfficeAutomationService } from '../office-automation/office-automation.service';
import { EventsGateway } from '../realtime/events.gateway';
import {
  type CapabilityActor,
  resolveEffectiveCapabilities,
} from '../auth/permissions.catalog';
import { defaultRatesFor } from './payroll-rates';
import {
  CreateProfileRecordDto,
  DecideHrWorkflowDto,
  EmployeeSummaryQueryDto,
  MarkAdvancePaidDto,
  SubmitAdvanceWithWorkflowDto,
  SubmitLeaveWithWorkflowDto,
  UpsertAttendanceDto,
} from './dto/hr-phase6.dto';

export interface HrSummaryActor extends CapabilityActor {
  userId: string;
}

export type SectionAvailability = 'OK' | 'MISSING_DATA' | 'UNAUTHORIZED';

export interface SummarySection<T> {
  availability: SectionAvailability;
  data: T | null;
  missingReason?: string;
}

export interface HrPolicyConfig {
  longTermLeaveThresholdDays: number;
  maxHourlyLeaveHoursPerDay: number;
  dailyWorkHours: number;
  annualLeaveEntitlementDays: number;
}

export interface LeaveSummaryData {
  hourlyCount: number;
  hourlyHours: number;
  dailyDays: number;
  longTermCount: number;
  longTermDays: number;
  sickDays: number;
  unpaidDays: number;
  pendingCount: number;
  annualEntitledDays: number;
  annualUsedDays: number;
  annualRemainingDays: number;
  longTermThresholdDays: number;
  maxHourlyLeaveHoursPerDay: number;
}

export interface AdvanceSummaryData {
  pendingTotal: number;
  pendingCount: number;
  approvedUnpaidTotal: number;
  approvedUnpaidCount: number;
  paidOpenTotal: number;
  paidOpenCount: number;
  deductedTotal: number;
  deductedCount: number;
  rejectedCount: number;
  totalReceived: number;
  currency: 'RIAL';
}

export interface AttendanceSummaryData {
  presentDays: number;
  lateDays: number;
  earlyLeaveDays: number;
  leaveDays: number;
  unpaidLeaveDays: number;
  unauthorizedAbsenceDays: number;
  holidayDays: number;
  totalWorkedMinutes: number;
  totalDelayMinutes: number;
  totalOvertimeMinutes: number;
  recordedDays: number;
}

export interface WorkloadQualitySummaryData {
  sessionsCount: number;
  durationMinutes: number;
  acceptedCount: number;
  confirmedDefectsCount: number;
  confirmedDefectsReworkMinutes: number;
  stationsWorked: string[];
}

export interface ProfileRecordItem {
  id: string;
  employeeId: string;
  kind: string;
  title: string;
  description: string | null;
  stationCode: string | null;
  level: string | null;
  eventDate: string | null;
  expiresAt: string | null;
  isConfidential: boolean;
  recordedById: string | null;
  recordedByName: string | null;
  createdAt: string;
}

export interface ProfileRecordsSummaryData {
  positive: ProfileRecordItem[];
  skills: ProfileRecordItem[];
  training: ProfileRecordItem[];
  notes: ProfileRecordItem[];
}

export interface AssignedToolSummaryItem {
  id: string;
  code: string;
  name: string;
  toolType: string;
  status: string;
  machineName: string | null;
  location: string | null;
  updatedAt: string;
}

export interface EmployeeSummaryResponse {
  employee: {
    id: string;
    personnelCode: string;
    firstName: string;
    lastName: string;
    fullName: string;
    jobTitle: string;
    isActive: boolean;
    hireDate: string;
    userId: string | null;
    supervisorUserId: string | null;
    supervisorName: string | null;
    department: {
      id: string;
      name: string;
      code: string;
    } | null;
  };
  range: {
    from: string;
    to: string;
    year: number;
  };
  policies: HrPolicyConfig;
  leave: SummarySection<LeaveSummaryData>;
  advances: SummarySection<AdvanceSummaryData>;
  attendance: SummarySection<AttendanceSummaryData>;
  workloadAndQuality: SummarySection<WorkloadQualitySummaryData>;
  records: SummarySection<ProfileRecordsSummaryData>;
  assignedTools: AssignedToolSummaryItem[];
  permissions: {
    canViewAdvances: boolean;
    canViewConfidential: boolean;
    canManageRecords: boolean;
  };
}

const DAY_MS = 86_400_000;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_REGEX = /^(\d{1,2}):(\d{2})$/;

const LEAVE_TYPE_LABELS_FA: Record<string, string> = {
  DAILY: 'مرخصی روزانه',
  HOURLY: 'مرخصی ساعتی',
  SICK: 'مرخصی استعلاجی',
  UNPAID: 'مرخصی بدون حقوق',
  MARRIAGE: 'مرخصی ازدواج',
  BEREAVEMENT: 'مرخصی فوت بستگان',
  OTHER: 'سایر مرخصی‌ها',
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseClockMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const m = TIME_HHMM_REGEX.exec(timeStr.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

class DeduplicatedWorkflowHit extends Error {
  constructor(public readonly existingReq: any) {
    super('DEDUPLICATED_WORKFLOW_HIT');
  }
}

@Injectable()
export class HrSummaryService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly officeAutomation?: OfficeAutomationService,
    @Optional() private readonly events?: EventsGateway,
  ) {}

  private caps(actor: HrSummaryActor) {
    return resolveEffectiveCapabilities(actor);
  }

  private isUniqueConstraintError(err: unknown, field?: string): boolean {
    const e = err as { code?: string; message?: string; meta?: { target?: unknown } } | null;
    if (!e) return false;
    const isUnique =
      e.code === 'P2002' ||
      (typeof e.message === 'string' && e.message.includes('Unique constraint failed'));
    if (!isUnique) return false;
    if (!field) return true;
    const target = e.meta?.target;
    if (Array.isArray(target)) return target.includes(field);
    if (typeof target === 'string') return target.includes(field);
    return e.code === 'P2002' && !target;
  }

  private async runTx<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    if (typeof (this.prisma as any).$transaction === 'function') {
      return (this.prisma as any).$transaction((tx: any) => fn(tx));
    }
    return fn(this.prisma);
  }

  private async safeWriteAuditLog(
    params: {
      userId?: string | null;
      action: string;
      entity: string;
      entityId?: string | null;
      oldData?: unknown;
      newData?: unknown;
    },
    client: any = this.prisma,
  ) {
    if (typeof client?.auditLog?.create !== 'function') return;
    const write = () =>
      client.auditLog.create({
        data: {
          userId: params.userId ?? null,
          action: params.action,
          entity: params.entity,
          entityId: params.entityId ?? null,
          oldData: (params.oldData ?? undefined) as
            | Prisma.InputJsonValue
            | undefined,
          newData: (params.newData ?? undefined) as
            | Prisma.InputJsonValue
            | undefined,
        },
      });
    if (client !== this.prisma) {
      await write();
      return;
    }
    try {
      await write();
    } catch {
      /* خطای ممیزی نباید عملیات اصلی را مختل کند */
    }
  }

  private async assertPayrollPeriodOpenForAdvance(
    client: any,
    employeeId: string,
    periodYear: number,
    periodMonth: number,
  ): Promise<void> {
    const lockedStatuses = new Set(['FINALIZED', 'PAID', 'LOCKED']);
    if (typeof client?.payrollPeriod?.findUnique === 'function') {
      const period = await client.payrollPeriod.findUnique({
        where: { year_month: { year: periodYear, month: periodMonth } },
        select: { id: true, status: true },
      });
      if (
        period &&
        lockedStatuses.has(String(period.status || '').toUpperCase())
      ) {
        throw new ConflictException(
          'دوره حقوقی انتخاب‌شده نهایی یا پرداخت شده است؛ امکان ثبت یا پرداخت مساعده روی دوره بسته‌شده وجود ندارد.',
        );
      }
    }
    if (typeof client?.payrollSlip?.findFirst === 'function') {
      const lockedSlip = await client.payrollSlip.findFirst({
        where: {
          employeeId,
          period: { year: periodYear, month: periodMonth },
          status: { in: ['PAID', 'FINALIZED', 'LOCKED'] },
        },
        select: { id: true, status: true },
      });
      if (lockedSlip) {
        throw new ConflictException(
          'فیش حقوقی این پرسنل در دوره انتخاب‌شده قبلاً پرداخت یا نهایی شده است؛ امکان ثبت یا پرداخت مساعده روی دوره بسته‌شده وجود ندارد.',
        );
      }
    }
  }

  private jalaliYearStartUtc(year: number): number {
    const date = newDate(year, 0, 1);
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  }

  private jalaliYearEndUtc(year: number): number {
    return this.jalaliYearStartUtc(year + 1) - 1;
  }

  private parseBoundaryDate(
    input: string,
    boundary: 'start' | 'end',
    fieldLabel: string,
  ): Date {
    const trimmed = input.trim();
    const iso = DATE_ONLY_REGEX.test(trimmed)
      ? `${trimmed}${boundary === 'start' ? 'T00:00:00.000Z' : 'T23:59:59.999Z'}`
      : trimmed;
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`${fieldLabel} معتبر نیست.`);
    }
    return parsed;
  }

  private normalizeUtcWorkDate(input: string): Date {
    const parsed = this.parseBoundaryDate(input, 'start', 'تاریخ کارکرد');
    return new Date(
      Date.UTC(
        parsed.getUTCFullYear(),
        parsed.getUTCMonth(),
        parsed.getUTCDate(),
      ),
    );
  }

  private async resolveHrPolicies(year: number): Promise<HrPolicyConfig> {
    const defaults = defaultRatesFor(year);
    const setting =
      typeof (this.prisma as any).payrollSetting?.findUnique === 'function'
        ? await this.prisma.payrollSetting.findUnique({ where: { year } })
        : null;

    const rawLongTerm = setting?.longTermLeaveThresholdDays;
    const rawMaxHourly = setting?.maxHourlyLeaveHoursPerDay;
    const rawDailyHours = setting?.dailyWorkHours;
    const rawAnnualEntitled = setting?.annualLeaveEntitlementDays;

    return {
      longTermLeaveThresholdDays:
        typeof rawLongTerm === 'number' && rawLongTerm > 0 ? rawLongTerm : 5,
      maxHourlyLeaveHoursPerDay:
        typeof rawMaxHourly === 'number' && rawMaxHourly > 0 ? rawMaxHourly : 4,
      dailyWorkHours:
        typeof rawDailyHours === 'number' && rawDailyHours > 0
          ? rawDailyHours
          : defaults.dailyWorkHours > 0
            ? defaults.dailyWorkHours
            : 8,
      annualLeaveEntitlementDays:
        typeof rawAnnualEntitled === 'number' && rawAnnualEntitled >= 0
          ? rawAnnualEntitled
          : defaults.annualLeaveEntitlementDays ?? 30,
    };
  }

  private canViewEmployeeProfile(
    actor: HrSummaryActor,
    employee: {
      userId?: string | null;
      supervisorUserId?: string | null;
      department?: { managerUserId?: string | null } | null;
    },
  ): {
    allowed: boolean;
    isSelf: boolean;
    isSupervisor: boolean;
    isDeptManager: boolean;
  } {
    const caps = this.caps(actor);
    const isSelf = Boolean(employee.userId && employee.userId === actor.userId);
    const isSupervisor = Boolean(
      employee.supervisorUserId && employee.supervisorUserId === actor.userId,
    );
    const isDeptManager = Boolean(
      employee.department?.managerUserId &&
        employee.department.managerUserId === actor.userId,
    );
    const allowed =
      caps.isAdmin || caps.canViewHr || isSelf || isSupervisor || isDeptManager;

    return { allowed, isSelf, isSupervisor, isDeptManager };
  }

  private assertCanWriteHrRecords(actor: HrSummaryActor) {
    const caps = this.caps(actor);
    if (!(caps.isAdmin || caps.canManageHr || caps.canApproveHr)) {
      throw new ForbiddenException(
        'این عملیات نیازمند مجوز مدیریت یا تأیید کارگزینی (hr:manage / hr:approve) است.',
      );
    }
  }

  private async resolveTargetEmployee(
    actor: HrSummaryActor,
    requestedEmployeeId?: string,
    allowPayrollDelegate = false,
  ) {
    const caps = this.caps(actor);
    if (requestedEmployeeId) {
      const employee = await this.prisma.employee.findUnique({
        where: { id: requestedEmployeeId },
        include: {
          department: {
            select: { id: true, name: true, code: true, managerUserId: true },
          },
        },
      });
      if (!employee) {
        throw new NotFoundException('پروندهٔ پرسنلی یافت نشد.');
      }
      const isSelf = Boolean(employee.userId && employee.userId === actor.userId);
      const canSubmitForOthers =
        caps.isAdmin ||
        caps.canManageHr ||
        (allowPayrollDelegate && caps.canPayroll);
      if (!isSelf && !canSubmitForOthers) {
        throw new ForbiddenException(
          'شما مجاز به ثبت درخواست برای پروندهٔ سایر پرسنل نیستید.',
        );
      }
      return employee;
    }

    const selfEmployee = await this.prisma.employee.findFirst({
      where: { userId: actor.userId },
      include: {
        department: {
          select: { id: true, name: true, code: true, managerUserId: true },
        },
      },
    });
    if (!selfEmployee) {
      throw new BadRequestException(
        'پروندهٔ پرسنلی به حساب کاربری شما متصل نیست.',
      );
    }
    return selfEmployee;
  }

  private async assertNoOverlappingLeave(params: {
    employeeId: string;
    startDate: Date;
    endDate: Date;
    leaveType: string;
    hours: number;
    maxHourlyLeaveHoursPerDay: number;
    dailyWorkHours: number;
    excludeLeaveId?: string;
    db?: any;
  }) {
    const db = (params.db ?? this.prisma) as typeof this.prisma;
    const overlaps = await db.employeeLeave.findMany({
      where: {
        employeeId: params.employeeId,
        status: { in: ['PENDING', 'APPROVED'] },
        ...(params.excludeLeaveId ? { id: { not: params.excludeLeaveId } } : {}),
        startDate: { lte: params.endDate },
        endDate: { gte: params.startDate },
      },
      select: {
        id: true,
        leaveType: true,
        hours: true,
        startDate: true,
        endDate: true,
      },
    });
    if (overlaps.length === 0) return;

    if (
      params.leaveType === 'HOURLY' &&
      overlaps.every((o) => o.leaveType === 'HOURLY')
    ) {
      const existingHours = overlaps.reduce(
        (sum, o) => sum + (Number(o.hours) || 0),
        0,
      );
      const hourlyLimit = Math.min(
        params.maxHourlyLeaveHoursPerDay,
        params.dailyWorkHours,
      );
      if (existingHours + params.hours > hourlyLimit) {
        throw new BadRequestException(
          `مجموع ساعات مرخصی ساعتی در این تاریخ از سقف مجاز روزانه (${hourlyLimit} ساعت) بیشتر است.`,
        );
      }
      return;
    }

    throw new BadRequestException(
      'درخواست مرخصی با مرخصی ثبت‌شده یا تأییدشدهٔ دیگری برای این پرسنل هم‌پوشانی زمانی دارد.',
    );
  }

  private computeClampedLeaveDays(
    leave: { startDate: Date; endDate: Date; days?: number | null },
    windowStartMs: number,
    windowEndExclusiveMs: number,
  ): number {
    const sDate = new Date(leave.startDate);
    const eDate = new Date(leave.endDate);
    const sDayStart =
      Math.floor(
        Date.UTC(sDate.getUTCFullYear(), sDate.getUTCMonth(), sDate.getUTCDate()) /
          DAY_MS,
      ) * DAY_MS;
    const eDayAfter =
      (Math.floor(
        Date.UTC(eDate.getUTCFullYear(), eDate.getUTCMonth(), eDate.getUTCDate()) /
          DAY_MS,
      ) +
        1) *
      DAY_MS;

    const first = Math.max(windowStartMs, sDayStart);
    const afterLast = Math.min(windowEndExclusiveMs, eDayAfter);
    if (afterLast <= first) return 0;

    const fullyInside = sDayStart >= windowStartMs && eDayAfter <= windowEndExclusiveMs;
    if (fullyInside && typeof leave.days === 'number' && leave.days > 0) {
      return leave.days;
    }
    return (afterLast - first) / DAY_MS;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ۱) خلاصهٔ یکپارچهٔ پرونده و عملکرد کارمند (با تفکیک کامل وضعیت داده و ACL)
  // ══════════════════════════════════════════════════════════════════════════

  async getEmployeeSummary(
    actor: HrSummaryActor,
    employeeId: string,
    query: EmployeeSummaryQueryDto = {},
  ): Promise<EmployeeSummaryResponse> {
    const employee: any = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      include: {
        department: {
          select: { id: true, name: true, code: true, managerUserId: true },
        },
        supervisorUser: {
          select: { id: true, fullName: true, username: true },
        },
        user: {
          select: { id: true, fullName: true, username: true, role: true },
        },
      },
    });
    if (!employee) {
      throw new NotFoundException('پروندهٔ پرسنلی یافت نشد.');
    }

    const access = this.canViewEmployeeProfile(actor, employee);
    if (!access.allowed) {
      throw new ForbiddenException(
        'شما مجاز به مشاهدهٔ خلاصهٔ پروندهٔ این کارمند نیستید.',
      );
    }

    const caps = this.caps(actor);
    const parsedFrom = query.from
      ? this.parseBoundaryDate(query.from, 'start', 'تاریخ شروع بازه')
      : null;
    const parsedTo = query.to
      ? this.parseBoundaryDate(query.to, 'end', 'تاریخ پایان بازه')
      : null;

    const year =
      typeof query.year === 'number' && Number.isInteger(query.year)
        ? query.year
        : parsedFrom
          ? getYear(parsedFrom)
          : parsedTo
            ? getYear(parsedTo)
            : getYear(new Date());

    const yearStartMs = this.jalaliYearStartUtc(year);
    const yearEndExclusiveMs = this.jalaliYearStartUtc(year + 1);
    const yearEndMs = yearEndExclusiveMs - 1;

    const fromDate = parsedFrom ?? new Date(yearStartMs);
    const toDate = parsedTo ?? new Date(yearEndMs);
    if (toDate.getTime() < fromDate.getTime()) {
      throw new BadRequestException(
        'تاریخ پایان بازه نمی‌تواند قبل از تاریخ شروع باشد.',
      );
    }

    const policies = await this.resolveHrPolicies(year);

    // ─── الف) مرخصی‌ها (فقط APPROVED در مصرف/مانده محاسبه می‌شود) ───
    const leaveQueryStart = new Date(Math.min(fromDate.getTime(), yearStartMs));
    const leaveQueryEnd = new Date(Math.max(toDate.getTime(), yearEndMs));
    const leaves = await this.prisma.employeeLeave.findMany({
      where: {
        employeeId,
        startDate: { lte: leaveQueryEnd },
        endDate: { gte: leaveQueryStart },
      },
    });

    const rangeStartDayMs =
      Math.floor(
        Date.UTC(
          fromDate.getUTCFullYear(),
          fromDate.getUTCMonth(),
          fromDate.getUTCDate(),
        ) / DAY_MS,
      ) * DAY_MS;
    const rangeEndExclusiveMs =
      (Math.floor(
        Date.UTC(
          toDate.getUTCFullYear(),
          toDate.getUTCMonth(),
          toDate.getUTCDate(),
        ) / DAY_MS,
      ) +
        1) *
      DAY_MS;

    let hourlyCount = 0;
    let hourlyHours = 0;
    let dailyDays = 0;
    let longTermCount = 0;
    let longTermDays = 0;
    let sickDays = 0;
    let unpaidDays = 0;
    let pendingCount = 0;
    let annualUsedDays = 0;

    for (const l of leaves) {
      const startMs = new Date(l.startDate).getTime();
      const endMs = new Date(l.endDate).getTime();
      const overlapsRange =
        startMs <= toDate.getTime() && endMs >= fromDate.getTime();
      const overlapsYear = startMs < yearEndExclusiveMs && endMs >= yearStartMs;

      if (l.status === 'PENDING') {
        if (overlapsRange) pendingCount += 1;
        continue;
      }
      if (l.status !== 'APPROVED') {
        continue;
      }

      if (l.leaveType === 'HOURLY') {
        const hrs = Number(l.hours) || 0;
        if (overlapsRange) {
          hourlyCount += 1;
          hourlyHours += hrs;
        }
        if (startMs >= yearStartMs && startMs < yearEndExclusiveMs) {
          annualUsedDays += hrs / policies.dailyWorkHours;
        }
        continue;
      }

      if (overlapsRange) {
        const inRangeDays = this.computeClampedLeaveDays(
          l,
          rangeStartDayMs,
          rangeEndExclusiveMs,
        );
        if (inRangeDays > 0) {
          if (l.leaveType === 'SICK') {
            sickDays += inRangeDays;
          } else if (l.leaveType === 'UNPAID') {
            unpaidDays += inRangeDays;
          } else {
            dailyDays += inRangeDays;
          }

          const totalLeaveDays =
            typeof l.days === 'number' && l.days > 0 ? l.days : inRangeDays;
          if (
            l.isLongTerm === true ||
            totalLeaveDays >= policies.longTermLeaveThresholdDays
          ) {
            longTermCount += 1;
            longTermDays += inRangeDays;
          }
        }
      }

      if (overlapsYear && l.leaveType !== 'SICK' && l.leaveType !== 'UNPAID') {
        annualUsedDays += this.computeClampedLeaveDays(
          l,
          yearStartMs,
          yearEndExclusiveMs,
        );
      }
    }

    const roundedAnnualUsed = round2(annualUsedDays);
    const annualRemainingDays = Math.max(
      0,
      round2(policies.annualLeaveEntitlementDays - roundedAnnualUsed),
    );

    const leaveSection: SummarySection<LeaveSummaryData> = {
      availability: 'OK',
      data: {
        hourlyCount,
        hourlyHours: round2(hourlyHours),
        dailyDays: round2(dailyDays),
        longTermCount,
        longTermDays: round2(longTermDays),
        sickDays: round2(sickDays),
        unpaidDays: round2(unpaidDays),
        pendingCount,
        annualEntitledDays: policies.annualLeaveEntitlementDays,
        annualUsedDays: roundedAnnualUsed,
        annualRemainingDays,
        longTermThresholdDays: policies.longTermLeaveThresholdDays,
        maxHourlyLeaveHoursPerDay: policies.maxHourlyLeaveHoursPerDay,
      },
    };

    // ─── ب) مساعده (تفکیک دقیق ACL + جداسازی APPROVED از PAID/DEDUCTED) ───
    const canViewAdvances =
      access.isSelf ||
      caps.isAdmin ||
      caps.canPayroll ||
      caps.canManageHr ||
      caps.canViewTreasury;

    let advancesSection: SummarySection<AdvanceSummaryData>;
    if (!canViewAdvances) {
      advancesSection = {
        availability: 'UNAUTHORIZED',
        data: null,
        missingReason:
          'مشاهدهٔ اطلاعات مساعده نیازمند دسترسی حقوق و دستمزد، مدیریت کارگزینی یا خزانه است.',
      };
    } else {
      const advances = await this.prisma.salaryAdvance.findMany({
        where: {
          employeeId,
          OR: [
            { requestDate: { gte: fromDate, lte: toDate } },
            { paidDate: { gte: fromDate, lte: toDate } },
          ],
        },
      });

      let pendingTotal = 0;
      let pendingCountAdv = 0;
      let approvedUnpaidTotal = 0;
      let approvedUnpaidCount = 0;
      let paidOpenTotal = 0;
      let paidOpenCount = 0;
      let deductedTotal = 0;
      let deductedCount = 0;
      let rejectedCount = 0;

      for (const adv of advances) {
        const amt = Number(adv.amount) || 0;
        if (adv.status === 'PENDING') {
          pendingTotal += amt;
          pendingCountAdv += 1;
        } else if (adv.status === 'APPROVED') {
          // بحرانی: APPROVED یعنی فقط تأییدشده و هنوز پرداخت نشده — هرگز وارد paidOpenTotal یا totalReceived نشود!
          approvedUnpaidTotal += amt;
          approvedUnpaidCount += 1;
        } else if (adv.status === 'PAID') {
          paidOpenTotal += amt;
          paidOpenCount += 1;
        } else if (adv.status === 'DEDUCTED') {
          deductedTotal += amt;
          deductedCount += 1;
        } else if (adv.status === 'REJECTED') {
          rejectedCount += 1;
        }
      }

      advancesSection = {
        availability: 'OK',
        data: {
          pendingTotal: Math.round(pendingTotal),
          pendingCount: pendingCountAdv,
          approvedUnpaidTotal: Math.round(approvedUnpaidTotal),
          approvedUnpaidCount,
          paidOpenTotal: Math.round(paidOpenTotal),
          paidOpenCount,
          deductedTotal: Math.round(deductedTotal),
          deductedCount,
          rejectedCount,
          totalReceived: Math.round(paidOpenTotal + deductedTotal),
          currency: 'RIAL',
        },
      };
    }

    // ─── ج) حضور و غیاب رسمی (نبود رکورد = MISSING_DATA نه صفر غیبت!) ───
    const attendanceRecords = await this.prisma.employeeAttendance.findMany({
      where: {
        employeeId,
        workDate: { gte: fromDate, lte: toDate },
      },
    });

    let attendanceSection: SummarySection<AttendanceSummaryData>;
    if (attendanceRecords.length === 0) {
      attendanceSection = {
        availability: 'MISSING_DATA',
        data: null,
        missingReason: 'رکورد حضور و غیاب رسمی در این بازه ثبت نشده است.',
      };
    } else {
      let presentDays = 0;
      let lateDays = 0;
      let earlyLeaveDays = 0;
      let leaveDaysAtt = 0;
      let unpaidLeaveDaysAtt = 0;
      let unauthorizedAbsenceDays = 0;
      let holidayDays = 0;
      let totalWorkedMinutes = 0;
      let totalDelayMinutes = 0;
      let totalOvertimeMinutes = 0;

      for (const rec of attendanceRecords) {
        totalWorkedMinutes += Number(rec.workedMinutes) || 0;
        totalDelayMinutes += Number(rec.delayMinutes) || 0;
        totalOvertimeMinutes += Number(rec.overtimeMinutes) || 0;

        switch (rec.status) {
          case 'PRESENT':
            presentDays += 1;
            break;
          case 'LATE':
            presentDays += 1;
            lateDays += 1;
            break;
          case 'EARLY_LEAVE':
            presentDays += 1;
            earlyLeaveDays += 1;
            break;
          case 'LEAVE':
            leaveDaysAtt += 1;
            break;
          case 'UNPAID_LEAVE':
            leaveDaysAtt += 1;
            unpaidLeaveDaysAtt += 1;
            break;
          case 'UNAUTHORIZED_ABSENCE':
            unauthorizedAbsenceDays += 1;
            break;
          case 'HOLIDAY':
          case 'OFF':
            holidayDays += 1;
            break;
          default:
            break;
        }
      }

      attendanceSection = {
        availability: 'OK',
        data: {
          presentDays,
          lateDays,
          earlyLeaveDays,
          leaveDays: leaveDaysAtt,
          unpaidLeaveDays: unpaidLeaveDaysAtt,
          unauthorizedAbsenceDays,
          holidayDays,
          totalWorkedMinutes,
          totalDelayMinutes,
          totalOvertimeMinutes,
          recordedDays: attendanceRecords.length,
        },
      };
    }

    // ─── د) بار کاری و کیفیت کارگاهی (صرفاً عملیاتی، فقط خرابی تأییدشدهٔ مستند) ───
    let workloadAndQualitySection: SummarySection<WorkloadQualitySummaryData>;
    if (!employee.userId) {
      workloadAndQualitySection = {
        availability: 'MISSING_DATA',
        data: null,
        missingReason: 'حساب کاربری به این پرونده متصل نیست.',
      };
    } else {
      const [sessions, acceptedCount, defectDossiers] = await Promise.all([
        this.prisma.operatorWorkSession.findMany({
          where: {
            operatorUserId: employee.userId,
            startedAt: { gte: fromDate, lte: toDate },
          },
          select: {
            id: true,
            stationCode: true,
            durationMinutes: true,
          },
        }),
        this.prisma.stationHandoverLog.count({
          where: {
            operatorUserId: employee.userId,
            status: 'ACCEPTED',
            createdAt: { gte: fromDate, lte: toDate },
          },
        }),
        this.prisma.defectDossier.findMany({
          where: {
            responsibleUserId: employee.userId,
            attributionStatus: 'CONFIRMED',
            hasEvidence: true,
            status: { not: 'DISMISSED' },
            OR: [{ disposition: null }, { disposition: { not: 'DISMISSED' } }],
            createdAt: { gte: fromDate, lte: toDate },
          },
          select: {
            id: true,
            status: true,
            disposition: true,
            responsibleUserId: true,
            attributionStatus: true,
            hasEvidence: true,
            reworkMinutes: true,
          },
        }),
      ]);

      // فیلتر دفاعی مضاعف برای تضمین عدم انتساب پرونده‌های بی‌مدرک، تأییدنشده یا ردشده (STAB-23)
      const verifiedDefects = defectDossiers.filter(
        (d: any) =>
          (d.responsibleUserId === undefined ||
            d.responsibleUserId === employee.userId) &&
          (d.attributionStatus === undefined ||
            d.attributionStatus === 'CONFIRMED') &&
          (d.hasEvidence === undefined || d.hasEvidence === true) &&
          d.status !== 'DISMISSED' &&
          d.disposition !== 'DISMISSED',
      );

      const durationMinutes = Math.round(
        sessions.reduce((sum, s) => sum + (Number(s.durationMinutes) || 0), 0),
      );
      const stationsSet = new Set<string>();
      for (const s of sessions) {
        if (s.stationCode) stationsSet.add(s.stationCode);
      }

      workloadAndQualitySection = {
        availability: 'OK',
        data: {
          sessionsCount: sessions.length,
          durationMinutes,
          acceptedCount,
          confirmedDefectsCount: verifiedDefects.length,
          confirmedDefectsReworkMinutes: verifiedDefects.reduce(
            (sum, d: any) => sum + (Number(d.reworkMinutes) || 0),
            0,
          ),
          stationsWorked: Array.from(stationsSet),
        },
      };
    }

    // ─── هـ) سوابق مثبت، مهارت‌ها، آموزش، یادداشت‌ها و ابزارهای تحویلی ───
    const canViewConfidential = caps.isAdmin || caps.canManageHr;
    const [rawRecords, rawTools] = await Promise.all([
      this.prisma.employeeProfileRecord.findMany({
        where: {
          employeeId,
          ...(canViewConfidential ? {} : { isConfidential: false }),
        },
        orderBy: [{ eventDate: 'desc' }, { createdAt: 'desc' }],
        include: {
          recordedBy: { select: { id: true, fullName: true, username: true } },
        },
      }),
      this.prisma.workshopTool.findMany({
        where: { deletedAt: null, assignedToEmployeeId: employeeId },
        select: {
          id: true,
          code: true,
          name: true,
          toolType: true,
          status: true,
          machineName: true,
          location: true,
          updatedAt: true,
        },
        orderBy: { code: 'asc' },
      }),
    ]);

    const visibleRecords = canViewConfidential
      ? rawRecords
      : rawRecords.filter((r: any) => !r.isConfidential);

    const mapRecord = (r: any): ProfileRecordItem => ({
      id: r.id,
      employeeId: r.employeeId,
      kind: r.kind,
      title: r.title,
      description: r.description ?? null,
      stationCode: r.stationCode ?? null,
      level: r.level ?? null,
      eventDate: r.eventDate ? new Date(r.eventDate).toISOString() : null,
      expiresAt: r.expiresAt ? new Date(r.expiresAt).toISOString() : null,
      isConfidential: Boolean(r.isConfidential),
      recordedById: r.recordedById ?? null,
      recordedByName: r.recordedBy?.fullName ?? null,
      createdAt: r.createdAt
        ? new Date(r.createdAt).toISOString()
        : new Date().toISOString(),
    });

    const positive: ProfileRecordItem[] = [];
    const skills: ProfileRecordItem[] = [];
    const training: ProfileRecordItem[] = [];
    const notes: ProfileRecordItem[] = [];

    for (const r of visibleRecords) {
      const mapped = mapRecord(r);
      if (r.kind === 'POSITIVE') positive.push(mapped);
      else if (r.kind === 'SKILL') skills.push(mapped);
      else if (r.kind === 'TRAINING') training.push(mapped);
      else notes.push(mapped);
    }

    const assignedTools: AssignedToolSummaryItem[] = rawTools.map((t: any) => ({
      id: t.id,
      code: t.code,
      name: t.name,
      toolType: t.toolType,
      status: t.status,
      machineName: t.machineName ?? null,
      location: t.location ?? null,
      updatedAt: t.updatedAt
        ? new Date(t.updatedAt).toISOString()
        : new Date().toISOString(),
    }));

    return {
      employee: {
        id: employee.id,
        personnelCode: employee.personnelCode,
        firstName: employee.firstName,
        lastName: employee.lastName,
        fullName: `${employee.firstName} ${employee.lastName}`.trim(),
        jobTitle: employee.jobTitle,
        isActive: employee.isActive,
        hireDate: employee.hireDate
          ? new Date(employee.hireDate).toISOString()
          : new Date().toISOString(),
        userId: employee.userId ?? null,
        supervisorUserId: employee.supervisorUserId ?? null,
        supervisorName: employee.supervisorUser?.fullName ?? null,
        department: employee.department
          ? {
              id: employee.department.id,
              name: employee.department.name,
              code: employee.department.code,
            }
          : null,
      },
      range: {
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        year,
      },
      policies,
      leave: leaveSection,
      advances: advancesSection,
      attendance: attendanceSection,
      workloadAndQuality: workloadAndQualitySection,
      records: {
        availability: 'OK',
        data: {
          positive,
          skills,
          training,
          notes,
        },
      },
      assignedTools,
      permissions: {
        canViewAdvances,
        canViewConfidential,
        canManageRecords: caps.isAdmin || caps.canManageHr || caps.canApproveHr,
      },
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ۲) پل گردش تأیید مرخصی با اتوماسیون اداری (1:1 بدون دوگانه‌شماری)
  // ══════════════════════════════════════════════════════════════════════════

  async submitLeaveWithWorkflow(
    actor: HrSummaryActor,
    dto: SubmitLeaveWithWorkflowDto,
  ) {
    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    if (
      idempotencyKey &&
      typeof (this.prisma as any).adminRequest?.findUnique === 'function'
    ) {
      const existingReq = await this.prisma.adminRequest.findUnique({
        where: { idempotencyKey },
      });
      if (existingReq) {
        if (existingReq.requesterUserId !== actor.userId) {
          throw new ConflictException(
            'کلید یکتای ارسال قبلاً توسط کاربر دیگری استفاده شده است.',
          );
        }
        const existingLeave = existingReq.sourceId
          ? await this.prisma.employeeLeave.findUnique({
              where: { id: existingReq.sourceId },
            })
          : await this.prisma.employeeLeave.findUnique({
              where: { adminRequestId: existingReq.id },
            });
        return {
          leave: existingLeave,
          adminRequest: existingReq,
          deduplicated: true,
        };
      }
    }

    const employee = await this.resolveTargetEmployee(
      actor,
      dto.employeeId,
      false,
    );

    const start = this.parseBoundaryDate(
      dto.startDate,
      'start',
      'تاریخ شروع مرخصی',
    );
    const end = this.parseBoundaryDate(dto.endDate, 'end', 'تاریخ پایان مرخصی');
    if (end.getTime() < start.getTime()) {
      throw new BadRequestException(
        'تاریخ پایان مرخصی نمی‌تواند قبل از تاریخ شروع باشد.',
      );
    }

    const policies = await this.resolveHrPolicies(getYear(start));

    let hours = 0;
    let days = 1;
    if (dto.leaveType === 'HOURLY') {
      if (dto.hours !== undefined && dto.hours !== null && dto.hours > 0) {
        hours = Number(dto.hours);
      } else if (dto.startTime && dto.endTime) {
        const sMin = parseClockMinutes(dto.startTime);
        const eMin = parseClockMinutes(dto.endTime);
        if (sMin === null || eMin === null || eMin <= sMin) {
          throw new BadRequestException(
            'بازهٔ ساعت شروع و پایان مرخصی ساعتی معتبر نیست.',
          );
        }
        hours = round2((eMin - sMin) / 60);
      } else {
        throw new BadRequestException(
          'برای مرخصی ساعتی وارد کردن مدت (ساعت) یا بازهٔ شروع و پایان الزامی است.',
        );
      }

      if (hours > policies.maxHourlyLeaveHoursPerDay) {
        throw new BadRequestException(
          `سقف مجاز مرخصی ساعتی در یک روز ${policies.maxHourlyLeaveHoursPerDay} ساعت است؛ برای مدت بیشتر مرخصی روزانه ثبت کنید.`,
        );
      }
      days = round2(hours / policies.dailyWorkHours);
    } else {
      const startDay = Math.floor(
        Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()) /
          DAY_MS,
      );
      const endDay = Math.floor(
        Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) /
          DAY_MS,
      );
      days = endDay - startDay + 1;
      hours = 0;
    }

    const isLongTerm =
      dto.leaveType !== 'HOURLY' && days >= policies.longTermLeaveThresholdDays;

    const findWinningLeave = async (req: any) =>
      req?.sourceId
        ? await this.prisma.employeeLeave.findUnique({ where: { id: req.sourceId } })
        : await this.prisma.employeeLeave.findUnique({ where: { adminRequestId: req.id } });

    let txOutcome:
      | {
          leave: any;
          adminRequest: any;
          deduplicated: boolean;
          usedInTxCreate: boolean;
        }
      | null = null;

    for (let attempt = 0; attempt < 12; attempt++) {
      try {
        txOutcome = await this.runTx(async (tx) => {
          if (typeof tx?.$executeRaw === 'function') {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`hr-leave:${employee.id}`}))`;
          }
          if (
            idempotencyKey &&
            typeof tx.adminRequest?.findUnique === 'function'
          ) {
            const existingReq = await tx.adminRequest.findUnique({
              where: { idempotencyKey },
            });
            if (existingReq) {
              if (existingReq.requesterUserId !== actor.userId) {
                throw new ConflictException(
                  'کلید یکتای ارسال قبلاً توسط کاربر دیگری استفاده شده است.',
                );
              }
              const existingLeave = existingReq.sourceId
                ? await tx.employeeLeave.findUnique({ where: { id: existingReq.sourceId } })
                : await tx.employeeLeave.findUnique({ where: { adminRequestId: existingReq.id } });
              return {
                leave: existingLeave,
                adminRequest: existingReq,
                deduplicated: true,
                usedInTxCreate: false,
              };
            }
          }

          await this.assertNoOverlappingLeave({
            employeeId: employee.id,
            startDate: start,
            endDate: end,
            leaveType: dto.leaveType,
            hours,
            maxHourlyLeaveHoursPerDay: policies.maxHourlyLeaveHoursPerDay,
            dailyWorkHours: policies.dailyWorkHours,
            db: tx,
          });

          const createdLeave = await tx.employeeLeave.create({
            data: {
              employeeId: employee.id,
              leaveType: dto.leaveType,
              startDate: start,
              endDate: end,
              hours,
              days,
              startTime: dto.startTime?.trim() || null,
              endTime: dto.endTime?.trim() || null,
              isLongTerm,
              reason: dto.reason?.trim() || null,
              medicalCertUrl: dto.medicalCertUrl?.trim() || null,
              status: 'PENDING',
            },
          });

          let adminRequest: any = null;
          let finalLeave = createdLeave;
          let usedInTxCreate = false;

          if (this.officeAutomation) {
            const template =
              typeof tx.workflowTemplate?.findFirst === 'function'
                ? await tx.workflowTemplate.findFirst({
                    where: { category: 'HR_LEAVE', isActive: true },
                    orderBy: { createdAt: 'asc' },
                    select: { id: true },
                  })
                : null;

            const typeLabel =
              LEAVE_TYPE_LABELS_FA[dto.leaveType] ?? 'درخواست مرخصی';
            const fullName = `${employee.firstName} ${employee.lastName}`.trim();
            const title = isLongTerm
              ? `${typeLabel} بلندمدت — ${fullName}`
              : `${typeLabel} — ${fullName}`;

            const reqPayload = {
              templateId: template?.id,
              category: 'HR_LEAVE' as const,
              title,
              description: dto.reason?.trim() || undefined,
              subjectEmployeeId: employee.id,
              departmentId: employee.departmentId ?? undefined,
              sourceType: 'employee_leave',
              sourceId: createdLeave.id,
              idempotencyKey: idempotencyKey ?? undefined,
              formData: {
                leaveId: createdLeave.id,
                leaveType: dto.leaveType,
                startDate: start.toISOString(),
                endDate: end.toISOString(),
                days,
                hours,
                isLongTerm,
                startTime: dto.startTime?.trim() || null,
                endTime: dto.endTime?.trim() || null,
              },
            };

            if (typeof this.officeAutomation.createRequestInTx === 'function') {
              usedInTxCreate = true;
              adminRequest = await this.officeAutomation.createRequestInTx(
                tx,
                actor,
                reqPayload,
                attempt,
              );
            } else {
              adminRequest = await this.officeAutomation.createRequest(
                actor,
                reqPayload,
              );
            }

            if (
              adminRequest?.deduplicated ||
              (adminRequest?.sourceId && adminRequest.sourceId !== createdLeave.id)
            ) {
              throw new DeduplicatedWorkflowHit(adminRequest);
            }

            finalLeave = await tx.employeeLeave.update({
              where: { id: createdLeave.id },
              data: { adminRequestId: adminRequest.id },
            });
          }

          return {
            leave: finalLeave,
            adminRequest,
            deduplicated: false,
            usedInTxCreate,
          };
        });
        break;
      } catch (err) {
        if (err instanceof DeduplicatedWorkflowHit) {
          const winningReq = err.existingReq;
          if (winningReq.requesterUserId && winningReq.requesterUserId !== actor.userId) {
            throw new ConflictException(
              'کلید یکتای ارسال قبلاً توسط کاربر دیگری استفاده شده است.',
            );
          }
          const winningLeave = await findWinningLeave(winningReq);
          return {
            leave: winningLeave,
            adminRequest: winningReq,
            deduplicated: true,
          };
        }
        if (
          idempotencyKey &&
          this.isUniqueConstraintError(err, 'idempotencyKey') &&
          typeof (this.prisma as any).adminRequest?.findUnique === 'function'
        ) {
          const winningReq = await this.prisma.adminRequest.findUnique({
            where: { idempotencyKey },
          });
          if (winningReq) {
            if (winningReq.requesterUserId !== actor.userId) {
              throw new ConflictException(
                'کلید یکتای ارسال قبلاً توسط کاربر دیگری استفاده شده است.',
              );
            }
            const winningLeave = await findWinningLeave(winningReq);
            return {
              leave: winningLeave,
              adminRequest: winningReq,
              deduplicated: true,
            };
          }
        }
        if (this.isUniqueConstraintError(err, 'requestNumber') && attempt < 11) {
          continue;
        }
        throw err;
      }
    }

    if (!txOutcome) {
      throw new ConflictException(
        'تولید شماره درخواست مرخصی به دلیل هم‌زمانی ممکن نشد؛ لطفاً دوباره تلاش کنید.',
      );
    }
    if (txOutcome.deduplicated) {
      return {
        leave: txOutcome.leave,
        adminRequest: txOutcome.adminRequest,
        deduplicated: true,
      };
    }

    const { leave: finalLeave, adminRequest, usedInTxCreate } = txOutcome;
    if (
      usedInTxCreate &&
      adminRequest &&
      typeof this.officeAutomation?.emitCreateRequestEffects === 'function'
    ) {
      await this.officeAutomation.emitCreateRequestEffects(actor, adminRequest);
    }

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'HR_LEAVE_SUBMITTED',
      entity: 'EmployeeLeave',
      entityId: finalLeave.id,
      newData: {
        employeeId: employee.id,
        leaveType: dto.leaveType,
        days,
        hours,
        isLongTerm,
        status: 'PENDING',
        adminRequestId: adminRequest?.id ?? null,
      },
    });

    this.events?.broadcast({
      type: 'hr.leave.changed',
      employeeId: employee.id,
      requestId: adminRequest?.id ?? null,
    });
    this.events?.broadcast({
      type: 'office.changed',
      employeeId: employee.id,
      requestId: adminRequest?.id ?? null,
    });

    return {
      leave: finalLeave,
      adminRequest,
      deduplicated: false,
    };
  }

  async decideLeaveWorkflow(
    actor: HrSummaryActor,
    leaveId: string,
    dto: DecideHrWorkflowDto,
  ) {
    const leave: any = await this.prisma.employeeLeave.findUnique({
      where: { id: leaveId },
      include: {
        employee: {
          select: {
            id: true,
            userId: true,
            supervisorUserId: true,
            department: { select: { managerUserId: true } },
          },
        },
      },
    });
    if (!leave) {
      throw new NotFoundException('درخواست مرخصی یافت نشد.');
    }
    if (['APPROVED', 'REJECTED'].includes(leave.status)) {
      throw new ConflictException(
        'این درخواست مرخصی پیش‌تر تعیین تکلیف شده است.',
      );
    }

    // جلوگیری از خودتأییدی پیش از هرگونه بررسی تداخل (STAB-08)
    if (leave.employee?.userId && leave.employee.userId === actor.userId) {
      throw new ForbiddenException(
        'امکان تأیید یا رد درخواست مرخصی خودتان وجود ندارد.',
      );
    }

    const comment = dto.comment?.trim() || null;

    // بررسی مجوز تصمیم‌گیری پیش از بررسی تداخل مرخصی تا وضعیت تداخل لو نرود (STAB-11)
    if (leave.adminRequestId && this.officeAutomation) {
      if (typeof this.officeAutomation.assertActorCanDecideRequest === 'function') {
        await this.officeAutomation.assertActorCanDecideRequest(
          actor,
          leave.adminRequestId,
        );
      }
    } else {
      const caps = this.caps(actor);
      const isSupervisor = Boolean(
        leave.employee?.supervisorUserId &&
          leave.employee.supervisorUserId === actor.userId,
      );
      const isDeptManager = Boolean(
        leave.employee?.department?.managerUserId &&
          leave.employee.department.managerUserId === actor.userId,
      );
      if (
        !(
          caps.isAdmin ||
          caps.canManageHr ||
          caps.canApproveHr ||
          isSupervisor ||
          isDeptManager
        )
      ) {
        throw new ForbiddenException(
          'شما مجاز به تصمیم‌گیری روی این درخواست مرخصی نیستید.',
        );
      }
    }

    if (dto.action === 'APPROVE') {
      const policies = await this.resolveHrPolicies(
        getYear(new Date(leave.startDate)),
      );
      await this.assertNoOverlappingLeave({
        employeeId: leave.employeeId,
        startDate: new Date(leave.startDate),
        endDate: new Date(leave.endDate),
        leaveType: leave.leaveType,
        hours: Number(leave.hours) || 0,
        maxHourlyLeaveHoursPerDay: policies.maxHourlyLeaveHoursPerDay,
        dailyWorkHours: policies.dailyWorkHours,
        excludeLeaveId: leave.id,
      });
    }

    let workflowResult: any = null;
    let finalDecisionStatus: 'APPROVED' | 'REJECTED' | null = null;

    if (leave.adminRequestId && this.officeAutomation) {
      workflowResult = await this.officeAutomation.decideRequest(
        actor,
        leave.adminRequestId,
        {
          action: dto.action,
          comment: comment ?? undefined,
          expectedVersion: dto.expectedVersion,
        },
      );
      if (
        workflowResult.status === 'APPROVED' ||
        workflowResult.status === 'REJECTED'
      ) {
        finalDecisionStatus = workflowResult.status;
      }
    } else {
      if ((dto.action === 'REJECT' || dto.action === 'RETURN') && !comment) {
        throw new BadRequestException(
          'برای رد یا بازگشت درخواست، ثبت دلیل الزامی است.',
        );
      }
      if (dto.action === 'APPROVE') finalDecisionStatus = 'APPROVED';
      else if (dto.action === 'REJECT') finalDecisionStatus = 'REJECTED';
    }

    let updatedLeave = leave;
    if (finalDecisionStatus) {
      if (workflowResult?.hrSynced) {
        // همگام‌سازی اتمیک درون تراکنش OfficeAutomationService قبلاً انجام شده است (STAB-13/STAB-17)
        updatedLeave =
          (await this.prisma.employeeLeave.findUnique({ where: { id: leaveId } })) ??
          leave;
      } else {
        const now = new Date();
        if (typeof (this.prisma as any).employeeLeave?.updateMany === 'function') {
          const res = await this.prisma.employeeLeave.updateMany({
            where: { id: leaveId, status: 'PENDING' },
            data: {
              status: finalDecisionStatus,
              approvedById: actor.userId,
              approvedAt: now,
              managerNotes: comment ?? leave.managerNotes ?? null,
            },
          });
          if (res.count !== 1) {
            throw new ConflictException(
              'وضعیت این مرخصی هم‌زمان تغییر کرده است؛ عملیات تکرار نشد.',
            );
          }
          updatedLeave = await this.prisma.employeeLeave.findUnique({
            where: { id: leaveId },
          });
        } else {
          updatedLeave = await this.prisma.employeeLeave.update({
            where: { id: leaveId },
            data: {
              status: finalDecisionStatus,
              approvedById: actor.userId,
              approvedAt: now,
              managerNotes: comment ?? leave.managerNotes ?? null,
            },
          });
        }
      }

      await this.safeWriteAuditLog({
        userId: actor.userId,
        action: `HR_LEAVE_${finalDecisionStatus}`,
        entity: 'EmployeeLeave',
        entityId: leaveId,
        oldData: { status: leave.status },
        newData: {
          status: finalDecisionStatus,
          comment,
          adminRequestId: leave.adminRequestId ?? null,
        },
      });

      this.events?.broadcast({
        type: 'hr.leave.changed',
        employeeId: leave.employeeId,
        requestId: leave.adminRequestId ?? null,
      });
      this.events?.broadcast({
        type: 'office.changed',
        employeeId: leave.employeeId,
        requestId: leave.adminRequestId ?? null,
      });
    }

    return {
      leave: updatedLeave,
      workflow: workflowResult,
      finalized: Boolean(finalDecisionStatus),
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ۳) پل گردش تأیید مساعده + تفکیک قطعی پرداخت واقعی (APPROVED ≠ PAID)
  // ══════════════════════════════════════════════════════════════════════════

  async submitAdvanceWithWorkflow(
    actor: HrSummaryActor,
    dto: SubmitAdvanceWithWorkflowDto,
  ) {
    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    if (
      idempotencyKey &&
      typeof (this.prisma as any).adminRequest?.findUnique === 'function'
    ) {
      const existingReq = await this.prisma.adminRequest.findUnique({
        where: { idempotencyKey },
      });
      if (existingReq) {
        if (existingReq.requesterUserId !== actor.userId) {
          throw new ConflictException(
            'کلید یکتای ارسال قبلاً توسط کاربر دیگری استفاده شده است.',
          );
        }
        const existingAdvance = existingReq.sourceId
          ? await this.prisma.salaryAdvance.findUnique({
              where: { id: existingReq.sourceId },
            })
          : await this.prisma.salaryAdvance.findUnique({
              where: { adminRequestId: existingReq.id },
            });
        return {
          advance: existingAdvance,
          adminRequest: existingReq,
          deduplicated: true,
        };
      }
    }

    const rawAmount = Number(dto.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      throw new BadRequestException('مبلغ مساعده باید بیشتر از صفر باشد.');
    }
    if (Math.abs(rawAmount - Math.round(rawAmount)) > 1e-6) {
      throw new BadRequestException('مبلغ مساعده باید عدد صحیح (به ریال) باشد.');
    }
    const amount = Math.round(rawAmount);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new BadRequestException('مبلغ مساعده نامعتبر است.');
    }

    const employee = await this.resolveTargetEmployee(
      actor,
      dto.employeeId,
      true,
    );

    const findWinningAdvance = async (req: any) =>
      req?.sourceId
        ? await this.prisma.salaryAdvance.findUnique({ where: { id: req.sourceId } })
        : await this.prisma.salaryAdvance.findUnique({ where: { adminRequestId: req.id } });

    let txOutcome:
      | {
          advance: any;
          adminRequest: any;
          deduplicated: boolean;
          usedInTxCreate: boolean;
        }
      | null = null;

    for (let attempt = 0; attempt < 12; attempt++) {
      try {
        txOutcome = await this.runTx(async (tx) => {
          if (
            idempotencyKey &&
            typeof tx?.$executeRaw === 'function' &&
            typeof this.officeAutomation?.createRequestInTx === 'function'
          ) {
            const year = getYear(new Date());
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`office:req:${year}`}))`;
          }
          if (
            idempotencyKey &&
            typeof tx.adminRequest?.findUnique === 'function'
          ) {
            const existingReq = await tx.adminRequest.findUnique({
              where: { idempotencyKey },
            });
            if (existingReq) {
              if (existingReq.requesterUserId !== actor.userId) {
                throw new ConflictException(
                  'کلید یکتای ارسال قبلاً توسط کاربر دیگری استفاده شده است.',
                );
              }
              const existingAdvance = existingReq.sourceId
                ? await tx.salaryAdvance.findUnique({ where: { id: existingReq.sourceId } })
                : await tx.salaryAdvance.findUnique({ where: { adminRequestId: existingReq.id } });
              return {
                advance: existingAdvance,
                adminRequest: existingReq,
                deduplicated: true,
                usedInTxCreate: false,
              };
            }
          }

          // گارد بسته/پرداخت‌شدن فیش یا دوره حقوقی پیش از ثبت مساعده جدید (06.05-F08)
          await this.assertPayrollPeriodOpenForAdvance(
            tx,
            employee.id,
            Number(dto.periodYear),
            Number(dto.periodMonth),
          );

          // همیشه در وضعیت PENDING ساخته می‌شود (رفع باگ تأیید خودکار برای hr:view)
          const createdAdvance = await tx.salaryAdvance.create({
            data: {
              employeeId: employee.id,
              amount,
              periodYear: Number(dto.periodYear),
              periodMonth: Number(dto.periodMonth),
              reason: dto.reason?.trim() || null,
              paymentMethod: dto.paymentMethod ?? 'TRANSFER',
              status: 'PENDING',
              approvedById: null,
              approvedAt: null,
              paidDate: null,
              paidById: null,
            },
          });

          let adminRequest: any = null;
          let finalAdvance = createdAdvance;
          let usedInTxCreate = false;

          if (this.officeAutomation) {
            const template =
              typeof tx.workflowTemplate?.findFirst === 'function'
                ? await tx.workflowTemplate.findFirst({
                    where: { category: 'HR_ADVANCE', isActive: true },
                    orderBy: { createdAt: 'asc' },
                    select: { id: true },
                  })
                : null;

            const fullName = `${employee.firstName} ${employee.lastName}`.trim();
            const reqPayload = {
              templateId: template?.id,
              category: 'HR_ADVANCE' as const,
              title: `درخواست مساعده — ${fullName}`,
              description: dto.reason?.trim() || undefined,
              subjectEmployeeId: employee.id,
              departmentId: employee.departmentId ?? undefined,
              sourceType: 'salary_advance',
              sourceId: createdAdvance.id,
              idempotencyKey: idempotencyKey ?? undefined,
              formData: {
                advanceId: createdAdvance.id,
                amount,
                currency: 'RIAL',
                periodYear: Number(dto.periodYear),
                periodMonth: Number(dto.periodMonth),
                paymentMethod: dto.paymentMethod ?? 'TRANSFER',
              },
            };

            if (typeof this.officeAutomation.createRequestInTx === 'function') {
              usedInTxCreate = true;
              adminRequest = await this.officeAutomation.createRequestInTx(
                tx,
                actor,
                reqPayload,
                attempt,
              );
            } else {
              adminRequest = await this.officeAutomation.createRequest(
                actor,
                reqPayload,
              );
            }

            if (
              adminRequest?.deduplicated ||
              (adminRequest?.sourceId && adminRequest.sourceId !== createdAdvance.id)
            ) {
              throw new DeduplicatedWorkflowHit(adminRequest);
            }

            finalAdvance = await tx.salaryAdvance.update({
              where: { id: createdAdvance.id },
              data: { adminRequestId: adminRequest.id },
            });
          }

          return {
            advance: finalAdvance,
            adminRequest,
            deduplicated: false,
            usedInTxCreate,
          };
        });
        break;
      } catch (err) {
        if (err instanceof DeduplicatedWorkflowHit) {
          const winningReq = err.existingReq;
          if (winningReq.requesterUserId && winningReq.requesterUserId !== actor.userId) {
            throw new ConflictException(
              'کلید یکتای ارسال قبلاً توسط کاربر دیگری استفاده شده است.',
            );
          }
          const winningAdvance = await findWinningAdvance(winningReq);
          return {
            advance: winningAdvance,
            adminRequest: winningReq,
            deduplicated: true,
          };
        }
        if (
          idempotencyKey &&
          this.isUniqueConstraintError(err, 'idempotencyKey') &&
          typeof (this.prisma as any).adminRequest?.findUnique === 'function'
        ) {
          const winningReq = await this.prisma.adminRequest.findUnique({
            where: { idempotencyKey },
          });
          if (winningReq) {
            if (winningReq.requesterUserId !== actor.userId) {
              throw new ConflictException(
                'کلید یکتای ارسال قبلاً توسط کاربر دیگری استفاده شده است.',
              );
            }
            const winningAdvance = await findWinningAdvance(winningReq);
            return {
              advance: winningAdvance,
              adminRequest: winningReq,
              deduplicated: true,
            };
          }
        }
        if (this.isUniqueConstraintError(err, 'requestNumber') && attempt < 11) {
          continue;
        }
        throw err;
      }
    }

    if (!txOutcome) {
      throw new ConflictException(
        'تولید شماره درخواست مساعده به دلیل هم‌زمانی ممکن نشد؛ لطفاً دوباره تلاش کنید.',
      );
    }
    if (txOutcome.deduplicated) {
      return {
        advance: txOutcome.advance,
        adminRequest: txOutcome.adminRequest,
        deduplicated: true,
      };
    }

    const { advance: finalAdvance, adminRequest, usedInTxCreate } = txOutcome;
    if (
      usedInTxCreate &&
      adminRequest &&
      typeof this.officeAutomation?.emitCreateRequestEffects === 'function'
    ) {
      await this.officeAutomation.emitCreateRequestEffects(actor, adminRequest);
    }

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'HR_ADVANCE_SUBMITTED',
      entity: 'SalaryAdvance',
      entityId: finalAdvance.id,
      newData: {
        employeeId: employee.id,
        amount,
        periodYear: Number(dto.periodYear),
        periodMonth: Number(dto.periodMonth),
        status: 'PENDING',
        adminRequestId: adminRequest?.id ?? null,
      },
    });

    this.events?.broadcast({
      type: 'hr.advance.changed',
      employeeId: employee.id,
      requestId: adminRequest?.id ?? null,
    });
    this.events?.broadcast({
      type: 'office.changed',
      employeeId: employee.id,
      requestId: adminRequest?.id ?? null,
    });

    return {
      advance: finalAdvance,
      adminRequest,
      deduplicated: false,
    };
  }

  async decideAdvanceWorkflow(
    actor: HrSummaryActor,
    advanceId: string,
    dto: DecideHrWorkflowDto,
  ) {
    const advance: any = await this.prisma.salaryAdvance.findUnique({
      where: { id: advanceId },
      include: {
        employee: {
          select: {
            id: true,
            userId: true,
            supervisorUserId: true,
            department: { select: { managerUserId: true } },
          },
        },
      },
    });
    if (!advance) {
      throw new NotFoundException('درخواست مساعده یافت نشد.');
    }
    if (advance.status !== 'PENDING') {
      throw new ConflictException(
        'این درخواست مساعده در وضعیت انتظار بررسی نیست یا قبلاً تعیین تکلیف شده است.',
      );
    }

    // جلوگیری از خودتأییدی درخواست مساعده (STAB-08)
    if (advance.employee?.userId && advance.employee.userId === actor.userId) {
      throw new ForbiddenException(
        'امکان تأیید یا رد درخواست مساعده خودتان وجود ندارد.',
      );
    }

    const comment = dto.comment?.trim() || null;
    let workflowResult: any = null;
    let finalDecisionStatus: 'APPROVED' | 'REJECTED' | null = null;

    if (advance.adminRequestId && this.officeAutomation) {
      workflowResult = await this.officeAutomation.decideRequest(
        actor,
        advance.adminRequestId,
        {
          action: dto.action,
          comment: comment ?? undefined,
          expectedVersion: dto.expectedVersion,
        },
      );
      if (
        workflowResult.status === 'APPROVED' ||
        workflowResult.status === 'REJECTED'
      ) {
        finalDecisionStatus = workflowResult.status;
      }
    } else {
      const caps = this.caps(actor);
      if (
        !(
          caps.isAdmin ||
          caps.canManageHr ||
          caps.canApproveHr ||
          caps.canPayroll
        )
      ) {
        throw new ForbiddenException(
          'شما مجاز به تصمیم‌گیری روی درخواست مساعده نیستید.',
        );
      }
      if ((dto.action === 'REJECT' || dto.action === 'RETURN') && !comment) {
        throw new BadRequestException(
          'برای رد یا بازگشت درخواست، ثبت دلیل الزامی است.',
        );
      }
      if (dto.action === 'APPROVE') finalDecisionStatus = 'APPROVED';
      else if (dto.action === 'REJECT') finalDecisionStatus = 'REJECTED';
    }

    let updatedAdvance = advance;
    if (finalDecisionStatus) {
      if (workflowResult?.hrSynced) {
        // همگام‌سازی اتمیک درون تراکنش OfficeAutomationService قبلاً انجام شده است (STAB-13/STAB-17)
        updatedAdvance =
          (await this.prisma.salaryAdvance.findUnique({ where: { id: advanceId } })) ??
          advance;
      } else {
        const now = new Date();
        // هرگز در مرحلهٔ تأیید، وضعیت PAID یا paidDate تنظیم نمی‌شود!
        if (typeof (this.prisma as any).salaryAdvance?.updateMany === 'function') {
          const res = await this.prisma.salaryAdvance.updateMany({
            where: { id: advanceId, status: 'PENDING' },
            data: {
              status: finalDecisionStatus,
              approvedById: actor.userId,
              approvedAt: now,
              managerNotes: comment ?? advance.managerNotes ?? null,
            },
          });
          if (res.count !== 1) {
            throw new ConflictException(
              'وضعیت این مساعده هم‌زمان تغییر کرده است؛ عملیات تکرار نشد.',
            );
          }
          updatedAdvance = await this.prisma.salaryAdvance.findUnique({
            where: { id: advanceId },
          });
        } else {
          updatedAdvance = await this.prisma.salaryAdvance.update({
            where: { id: advanceId },
            data: {
              status: finalDecisionStatus,
              approvedById: actor.userId,
              approvedAt: now,
              managerNotes: comment ?? advance.managerNotes ?? null,
            },
          });
        }
      }

      await this.safeWriteAuditLog({
        userId: actor.userId,
        action: `HR_ADVANCE_${finalDecisionStatus}`,
        entity: 'SalaryAdvance',
        entityId: advanceId,
        oldData: { status: advance.status },
        newData: {
          status: finalDecisionStatus,
          comment,
          adminRequestId: advance.adminRequestId ?? null,
        },
      });

      this.events?.broadcast({
        type: 'hr.advance.changed',
        employeeId: advance.employeeId,
        requestId: advance.adminRequestId ?? null,
      });
      this.events?.broadcast({
        type: 'office.changed',
        employeeId: advance.employeeId,
        requestId: advance.adminRequestId ?? null,
      });
    }

    return {
      advance: updatedAdvance,
      workflow: workflowResult,
      finalized: Boolean(finalDecisionStatus),
    };
  }

  async payrollAccounts(actor: HrSummaryActor) {
    const caps = this.caps(actor);
    if (!(caps.canPayTreasuryPayroll || caps.isAdmin)) throw new ForbiddenException('مجوز پرداخت حقوق لازم است.');
    return this.prisma.treasuryAccount.findMany({
      where:{isActive:true}, select:{id:true,name:true}, orderBy:{name:'asc'},
    });
  }

  async reverseSalaryPayment(actor: HrSummaryActor, id: string, voucherId: string, reason: string) {
    if (!this.caps(actor).isAdmin) throw new ForbiddenException('برگشت حقوق فقط برای مدیر سیستم مجاز است.');
    return this.prisma.$transaction(tx => reverseSalary(tx, id, voucherId, actor.userId, reason));
  }

  async paySalary(actor: HrSummaryActor, id: string, accountId?: string, reference?: string, expectedUpdatedAt?: string) {
    const caps = this.caps(actor);
    if (!(caps.canPayTreasuryPayroll || caps.isAdmin)) throw new ForbiddenException('مجوز پرداخت حقوق لازم است.');
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "PayrollSlip" WHERE "id" = ${id} FOR UPDATE`;
      const slip = await tx.payrollSlip.findUnique({where:{id}});
      if (!slip) throw new BadRequestException('فیش یافت نشد.');
      if (slip.status === 'PAID') return slip;
      const periodId = slip.periodId;
      await tx.$queryRaw`SELECT "id" FROM "PayrollPeriod" WHERE "id" = ${periodId} FOR UPDATE`;
      const period = await tx.payrollPeriod.findUnique({where:{id:periodId}});
      if (period?.status !== 'FINALIZED' || slip.status !== 'CONFIRMED') {
        throw new BadRequestException('ابتدا دوره را نهایی کنید.');
      }
      if (slip.totalDeductions > slip.totalGrossSalary) {
        throw new BadRequestException('کسورات بیشتر از ناخالص است. پیش از تسویه، مانده را بررسی کنید.');
      }
      const advances = await tx.salaryAdvance.aggregate({
        where: { payrollSlipId: id, status: 'DEDUCTED' }, _sum: {amount:true}
      });
      const lastReversal = await tx.voucher.findFirst({
        where: { sourceType: 'PAYROLL_SALARY', sourceId: id, reversesVoucherId: { not: null } },
        orderBy: [{ number: 'desc' }, { id: 'desc' }], select: { id: true },
      });
      if ((lastReversal || expectedUpdatedAt) && expectedUpdatedAt !== slip.updatedAt.toISOString()) {
        throw new ConflictException('وضعیت فیش تغییر کرده است. پیش از پرداخت دوباره فیش را باز کنید.');
      }
      const paidAt = new Date();
      const voucherId = await postStaffPayment(tx, {
        id, kind:'salary', accountId, userId:actor.userId, amount:slip.netPayable,
        recovered:advances._sum.amount??0, date:paidAt, reference, afterReversalId:lastReversal?.id,
      });
      const paid = await tx.payrollSlip.update({where:{id},data:{status:'PAID',paidAt,voucherId,paymentReference:slip.netPayable === 0 ? null : reference}});
      if (!(await tx.payrollSlip.count({where:{periodId,status:{not:'PAID'}}}))) {
        await tx.payrollPeriod.update({where:{id:periodId},data:{status:'PAID'}});
      }
      return paid;
    });
  }

  async markAdvancePaid(
    actor: HrSummaryActor,
    advanceId: string,
    dto: MarkAdvancePaidDto = {},
  ) {
    const caps = this.caps(actor);
    // جداسازی کامل مجوز تأیید HR از مجوز پرداخت واقعی خزانه (STAB-14)
    if (!(caps.canPayTreasuryPayroll || caps.isAdmin)) {
      throw new ForbiddenException(
        'ثبت پرداخت مساعده نیازمند مجوز پرداخت حقوق خزانه (treasury:payroll_pay یا treasury:manage) است.',
      );
    }

    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    const paidDate = dto.paidDate
      ? this.parseBoundaryDate(dto.paidDate, 'start', 'تاریخ پرداخت')
      : new Date();

    const outcome = await this.runTx(async (tx) => {
      if (typeof tx?.$executeRaw === 'function') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`hr:advance:pay:${advanceId}`}))`;
      }

      const advance: any = await tx.salaryAdvance.findUnique({
        where: { id: advanceId },
        include: { employee: { select: { userId: true } } },
      });
      if (!advance) {
        throw new NotFoundException('رکورد مساعده یافت نشد.');
      }
      // مسدودسازی خودپرداختی (06.05-F05): متقاضی حتی با مجوز خزانه مجاز به ثبت پرداخت مساعده خود نیست
      if (advance.employee?.userId && advance.employee.userId === actor.userId) {
        throw new ForbiddenException(
          'امکان ثبت پرداخت برای درخواست مساعده خودتان وجود ندارد.',
        );
      }
      if (advance.status === 'PAID' || advance.status === 'DEDUCTED') {
        if (idempotencyKey && typeof tx?.auditLog?.findFirst === 'function') {
          const paidAudit = await tx.auditLog.findFirst({
            where: {
              entity: 'SalaryAdvance',
              entityId: advanceId,
              action: 'HR_ADVANCE_PAID',
            },
            orderBy: { createdAt: 'desc' },
          });
          const recordedKey = (
            paidAudit?.newData as Record<string, unknown> | null
          )?.idempotencyKey;
          if (recordedKey === idempotencyKey) {
            if (paidAudit?.userId && paidAudit.userId !== actor.userId) {
              throw new ConflictException(
                'کلید یکتای پرداخت قبلاً توسط کاربر دیگری استفاده شده است.',
              );
            }
            return { record: advance, deduplicated: true, auditedInTx: true };
          }
        }
        throw new ConflictException(
          'این مساعده پیش‌تر پرداخت یا از فیش حقوقی کسر شده است.',
        );
      }
      if (advance.status !== 'APPROVED') {
        throw new BadRequestException(
          'تنها مساعده‌های تأییدشده (APPROVED) قابل پرداخت هستند؛ امکان عبور مستقیم از وضعیت انتظار به پرداخت وجود ندارد.',
        );
      }

      // گارد بسته/پرداخت‌شدن فیش یا دوره حقوقی پیش از ثبت پرداخت مساعده (06.05-F08)
      await this.assertPayrollPeriodOpenForAdvance(
        tx,
        advance.employeeId,
        advance.periodYear,
        advance.periodMonth,
      );

      const nextData = {
        status: 'PAID',
        paidDate,
        paidById: actor.userId,
        trackingCode: dto.trackingCode?.trim() || advance.trackingCode || null,
        paymentMethod: dto.paymentMethod ?? advance.paymentMethod ?? 'TRANSFER',
        managerNotes: dto.managerNotes?.trim() || advance.managerNotes || null,
      };

      await postStaffPayment(tx, {
        kind:'advance', id:advanceId, amount:advance.amount, accountId:dto.treasuryAccountId,
        userId:actor.userId, date:paidDate, reference:dto.trackingCode,
      });
      let updatedRecord: any;
      if (typeof tx.salaryAdvance?.updateMany === 'function') {
        const res = await tx.salaryAdvance.updateMany({
          where: { id: advanceId, status: 'APPROVED' },
          data: nextData,
        });
        if (res.count !== 1) {
          throw new ConflictException(
            'وضعیت این مساعده هم‌زمان تغییر کرده است؛ پرداخت تکرار نشد.',
          );
        }
        updatedRecord = await tx.salaryAdvance.findUnique({
          where: { id: advanceId },
        });
      } else {
        updatedRecord = await tx.salaryAdvance.update({
          where: { id: advanceId },
          data: nextData,
        });
      }

      const auditPayload = {
        userId: actor.userId,
        action: 'HR_ADVANCE_PAID',
        entity: 'SalaryAdvance',
        entityId: advanceId,
        oldData: { status: 'APPROVED' },
        newData: {
          status: 'PAID',
          paidDate: paidDate.toISOString(),
          paidById: actor.userId,
          trackingCode: updatedRecord?.trackingCode ?? dto.trackingCode ?? null,
          paymentMethod:
            updatedRecord?.paymentMethod ?? dto.paymentMethod ?? 'TRANSFER',
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
      };

      let auditedInTx = false;
      if (typeof tx?.auditLog?.create === 'function') {
        await this.safeWriteAuditLog(auditPayload, tx);
        auditedInTx = true;
      }

      return { record: updatedRecord, deduplicated: false, auditedInTx };
    });

    if (outcome.deduplicated) {
      return {
        ...outcome.record,
        deduplicated: true,
      };
    }

    const updated = outcome.record;
    if (!outcome.auditedInTx) {
      await this.safeWriteAuditLog({
        userId: actor.userId,
        action: 'HR_ADVANCE_PAID',
        entity: 'SalaryAdvance',
        entityId: advanceId,
        oldData: { status: 'APPROVED' },
        newData: {
          status: 'PAID',
          paidDate: paidDate.toISOString(),
          paidById: actor.userId,
          trackingCode: updated?.trackingCode ?? dto.trackingCode ?? null,
          paymentMethod:
            updated?.paymentMethod ?? dto.paymentMethod ?? 'TRANSFER',
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
      });
    }

    this.events?.broadcast({
      type: 'hr.advance.changed',
      employeeId: updated?.employeeId ?? null,
    });

    return updated;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ۴) حضور و غیاب رسمی و سوابق ساختاریافتهٔ پروندهٔ کارمند
  // ══════════════════════════════════════════════════════════════════════════

  async upsertAttendance(actor: HrSummaryActor, dto: UpsertAttendanceDto) {
    this.assertCanWriteHrRecords(actor);

    const employee = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
      select: { id: true },
    });
    if (!employee) {
      throw new NotFoundException('پروندهٔ پرسنلی یافت نشد.');
    }

    const workDate = this.normalizeUtcWorkDate(dto.workDate);
    const checkInAt = dto.checkInAt
      ? this.parseBoundaryDate(dto.checkInAt, 'start', 'زمان ورود')
      : null;
    const checkOutAt = dto.checkOutAt
      ? this.parseBoundaryDate(dto.checkOutAt, 'start', 'زمان خروج')
      : null;

    if (checkInAt && checkOutAt && checkOutAt.getTime() < checkInAt.getTime()) {
      throw new BadRequestException(
        'زمان خروج نمی‌تواند قبل از زمان ورود باشد.',
      );
    }

    const computedWorkedMinutes =
      dto.workedMinutes !== undefined
        ? dto.workedMinutes
        : checkInAt && checkOutAt
          ? Math.max(
              0,
              Math.round((checkOutAt.getTime() - checkInAt.getTime()) / 60000),
            )
          : 0;

    const attendanceData = {
      status: dto.status,
      checkInAt,
      checkOutAt,
      workedMinutes: computedWorkedMinutes,
      delayMinutes: dto.delayMinutes ?? 0,
      overtimeMinutes: dto.overtimeMinutes ?? 0,
      source: dto.source ?? 'MANUAL',
      notes: dto.notes?.trim() || null,
      recordedById: actor.userId,
    };

    let record: any;
    try {
      record = await this.prisma.employeeAttendance.upsert({
        where: {
          employeeId_workDate: {
            employeeId: dto.employeeId,
            workDate,
          },
        },
        create: {
          employeeId: dto.employeeId,
          workDate,
          ...attendanceData,
        },
        update: attendanceData,
      });
    } catch (err) {
      if (!this.isUniqueConstraintError(err)) throw err;
      record = await this.prisma.employeeAttendance.update({
        where: {
          employeeId_workDate: {
            employeeId: dto.employeeId,
            workDate,
          },
        },
        data: attendanceData,
      });
    }

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'HR_ATTENDANCE_UPSERTED',
      entity: 'EmployeeAttendance',
      entityId: record.id,
      newData: {
        employeeId: dto.employeeId,
        workDate: workDate.toISOString(),
        status: dto.status,
        workedMinutes: computedWorkedMinutes,
        delayMinutes: dto.delayMinutes ?? 0,
        overtimeMinutes: dto.overtimeMinutes ?? 0,
      },
    });

    return record;
  }

  async listAttendance(
    actor: HrSummaryActor,
    employeeId: string,
    from?: string,
    to?: string,
  ) {
    const employee: any = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      include: {
        department: { select: { managerUserId: true } },
      },
    });
    if (!employee) {
      throw new NotFoundException('پروندهٔ پرسنلی یافت نشد.');
    }

    const access = this.canViewEmployeeProfile(actor, employee);
    if (!access.allowed) {
      throw new ForbiddenException(
        'شما مجاز به مشاهدهٔ حضور و غیاب این کارمند نیستید.',
      );
    }

    const dateFilter: Prisma.DateTimeFilter = {};
    if (from) {
      dateFilter.gte = this.parseBoundaryDate(from, 'start', 'تاریخ شروع بازه');
    }
    if (to) {
      dateFilter.lte = this.parseBoundaryDate(to, 'end', 'تاریخ پایان بازه');
    }
    if (
      dateFilter.gte &&
      dateFilter.lte &&
      (dateFilter.lte as Date).getTime() < (dateFilter.gte as Date).getTime()
    ) {
      throw new BadRequestException(
        'تاریخ پایان بازه نمی‌تواند قبل از تاریخ شروع باشد.',
      );
    }

    const items = await this.prisma.employeeAttendance.findMany({
      where: {
        employeeId,
        ...(from || to ? { workDate: dateFilter } : {}),
      },
      orderBy: { workDate: 'desc' },
      include: {
        recordedBy: { select: { id: true, fullName: true } },
      },
    });

    return {
      items,
      total: items.length,
      availability:
        items.length === 0
          ? ('MISSING_DATA' as const)
          : ('OK' as const),
      missingReason:
        items.length === 0
          ? 'رکورد حضور و غیاب رسمی در این بازه ثبت نشده است.'
          : undefined,
    };
  }

  async listAllAttendance(params: {
    date?: string;
    from?: string;
    to?: string;
    departmentId?: string;
  }) {
    const dateFilter: Prisma.DateTimeFilter = {};
    if (params.date) {
      dateFilter.gte = this.parseBoundaryDate(params.date, 'start', 'تاریخ');
      dateFilter.lte = this.parseBoundaryDate(params.date, 'end', 'تاریخ');
    } else {
      if (params.from) {
        dateFilter.gte = this.parseBoundaryDate(
          params.from,
          'start',
          'تاریخ شروع بازه',
        );
      }
      if (params.to) {
        dateFilter.lte = this.parseBoundaryDate(
          params.to,
          'end',
          'تاریخ پایان بازه',
        );
      }
      if (
        dateFilter.gte &&
        dateFilter.lte &&
        (dateFilter.lte as Date).getTime() < (dateFilter.gte as Date).getTime()
      ) {
        throw new BadRequestException(
          'تاریخ پایان بازه نمی‌تواند قبل از تاریخ شروع باشد.',
        );
      }
    }

    const where: Prisma.EmployeeAttendanceWhereInput = {};
    if (params.date || params.from || params.to) {
      where.workDate = dateFilter;
    }
    if (params.departmentId) {
      where.employee = { departmentId: params.departmentId };
    }

    const items = await this.prisma.employeeAttendance.findMany({
      where,
      orderBy: { workDate: 'desc' },
      include: {
        recordedBy: { select: { id: true, fullName: true } },
      },
    });

    return {
      items,
      total: items.length,
    };
  }

  async createProfileRecord(
    actor: HrSummaryActor,
    employeeId: string,
    dto: CreateProfileRecordDto,
  ) {
    this.assertCanWriteHrRecords(actor);

    const caps = this.caps(actor);
    if (dto.isConfidential && !(caps.isAdmin || caps.canManageHr)) {
      throw new ForbiddenException(
        'ثبت رکورد محرمانه در پرونده تنها با مجوز مدیریت کارگزینی (hr:manage) مجاز است.',
      );
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true },
    });
    if (!employee) {
      throw new NotFoundException('پروندهٔ پرسنلی یافت نشد.');
    }

    const eventDate = dto.eventDate
      ? this.parseBoundaryDate(dto.eventDate, 'start', 'تاریخ رویداد')
      : null;
    const expiresAt = dto.expiresAt
      ? this.parseBoundaryDate(dto.expiresAt, 'end', 'تاریخ انقضا')
      : null;

    if (eventDate && expiresAt && expiresAt.getTime() < eventDate.getTime()) {
      throw new BadRequestException(
        'تاریخ انقضا نمی‌تواند قبل از تاریخ رویداد باشد.',
      );
    }

    const created = await this.prisma.employeeProfileRecord.create({
      data: {
        employeeId,
        kind: dto.kind,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        stationCode: dto.stationCode?.trim() || null,
        level: dto.level?.trim() || null,
        eventDate,
        expiresAt,
        isConfidential: Boolean(dto.isConfidential),
        recordedById: actor.userId,
      },
      include: {
        recordedBy: { select: { id: true, fullName: true, username: true } },
      },
    });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'HR_PROFILE_RECORD_CREATED',
      entity: 'EmployeeProfileRecord',
      entityId: created.id,
      newData: {
        employeeId,
        kind: created.kind,
        title: created.title,
        isConfidential: created.isConfidential,
      },
    });

    return created;
  }

  async deleteProfileRecord(actor: HrSummaryActor, recordId: string) {
    this.assertCanWriteHrRecords(actor);

    const existing = await this.prisma.employeeProfileRecord.findUnique({
      where: { id: recordId },
    });
    if (!existing) {
      throw new NotFoundException('رکورد مورد نظر در پرونده یافت نشد.');
    }

    const caps = this.caps(actor);
    if (existing.isConfidential && !(caps.isAdmin || caps.canManageHr)) {
      throw new ForbiddenException(
        'حذف رکورد محرمانه تنها با مجوز مدیریت کارگزینی (hr:manage) مجاز است.',
      );
    }

    await this.prisma.employeeProfileRecord.delete({ where: { id: recordId } });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'HR_PROFILE_RECORD_DELETED',
      entity: 'EmployeeProfileRecord',
      entityId: recordId,
      oldData: {
        employeeId: existing.employeeId,
        kind: existing.kind,
        title: existing.title,
        isConfidential: existing.isConfidential,
      },
    });

    return { deleted: true, id: recordId };
  }
}
