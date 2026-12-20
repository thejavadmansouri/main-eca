import 'reflect-metadata';
import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  INestApplication,
  Injectable,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { LicensedModuleGuard } from './auth/licensed-module.guard';
import { RolesGuard } from './auth/roles.guard';
import { CompaniesService } from './companies/companies.service';
import { PrismaService } from './prisma/prisma.service';

import { OfficeAutomationController } from './office-automation/office-automation.controller';
import { OfficeAutomationService } from './office-automation/office-automation.service';

import { DashboardController } from './dashboard/dashboard.controller';
import { DashboardService } from './dashboard/dashboard.service';
import { ManagerUnifiedService } from './dashboard/manager-unified.service';

import { HrController } from './hr/hr.controller';
import { HrService } from './hr/hr.service';
import { HrDocumentsService } from './hr/hr-documents.service';
import { HrSummaryService } from './hr/hr-summary.service';
import { HrPermissionGuard } from './hr/hr-permission.guard';

import { WoodIndustryController } from './wood-industry/wood-industry.controller';
import { WoodIndustryService } from './wood-industry/wood-industry.service';
import { SheetReceiptsService } from './wood-industry/sheet-receipts.service';
import { WorkshopSheetDeliveriesService } from './wood-industry/workshop-sheet-deliveries.service';
import { WorkshopPackingService } from './wood-industry/workshop-packing.service';
import { WorkshopTrackingService } from './wood-industry/workshop-tracking.service';
import { EventsGateway } from './realtime/events.gateway';
import { MaintenanceReminderService } from './wood-industry/maintenance-reminder.service';
import { WorkshopCollaborationService } from './wood-industry/workshop-collaboration.service';
import { WorkshopPaintService } from './wood-industry/workshop-paint.service';
import { WorkshopVeneerService } from './wood-industry/workshop-veneer.service';
import { QualityKpiService } from './wood-industry/quality-kpi.service';

import { AppointmentsController } from './appointments/appointments.controller';
import { AppointmentsService } from './appointments/appointments.service';
import { AppointmentsRemindersService } from './appointments/appointments-reminders.service';
import { AppointmentsPermissionGuard } from './appointments/appointments-permission.guard';
import { AppointmentsGoogleService } from './appointments/appointments-google.service';
import { AppointmentsEmailService } from './appointments/appointments-email.service';
import { VoiceAppointmentsService } from './appointments/voice-appointments.service';
import { SmsSender } from './sms/sms-sender';

import { UploadsController } from './uploads/uploads.controller';
import { UploadsService } from './uploads/uploads.service';
import { ImagePipeline } from './common/image-pipeline';
import { ProductImagesService } from './product-images/product-images.service';

import { absoluteChatFilePath } from './notifications/chat-files';

/**
 * گارد آزمایشی احراز هویت که صرفاً کاربر تست را از هدر x-test-user روی req.user می‌گذارد،
 * تا گاردهای واقعی RolesGuard، LicensedModuleGuard، HrPermissionGuard و AppointmentsPermissionGuard
 * و نیز ValidationPipe سراسری دقیقاً مانند محیط واقعی روی درخواست HTTP اجرا شوند.
 */
@Injectable()
class HeaderTestAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const raw = req.headers['x-test-user'];
    if (typeof raw === 'string' && raw.trim()) {
      req.user = JSON.parse(raw);
    }
    return true;
  }
}

const UUID_EMP = '11111111-1111-4111-8111-111111111111';
const UUID_LEAVE = '22222222-2222-4222-8222-222222222222';
const UUID_ADV = '33333333-3333-4333-8333-333333333333';
const UUID_REQ = '44444444-4444-4444-8444-444444444444';
const UUID_PROD = '55555555-5555-4555-8555-555555555555';
const UUID_ASSET_HR = '66666666-6666-4666-8666-666666666666';
const UUID_ASSET_INV = '77777777-7777-4777-8777-777777777777';
const UUID_APPT = '88888888-8888-4888-8888-888888888888';
const UUID_ORDER = '99999999-9999-4999-8999-999999999999';
const UUID_USER_DELEGATE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function userHeader(user: {
  userId: string;
  role: string;
  permissions?: string[];
  canManageSite?: boolean;
}) {
  return JSON.stringify(user);
}

describe('Stabilization Stage 1 — Security, Confidentiality, Permissions & Licensing (STAB-01..STAB-12)', () => {
  let app: INestApplication;
  let activeModulesList: string[] = [];
  let prisma: any;
  let originalLicenseId: string | undefined;
  let tmpCwd: string;
  let originalCwd: string;
  let voiceStorageMock: any;

  // وضعیت قابل‌کنترل برای سناریوهای مختلف
  let currentRequestRecord: any;
  let currentLeaveRecord: any;
  let currentAdvanceRecord: any;
  let currentAppointmentRecord: any;
  let createdProductFiles: string[] = [];

  beforeAll(async () => {
    originalLicenseId = process.env.KARDO_LICENSE_COMPANY_ID;
    originalCwd = process.cwd();
    tmpCwd = fs.mkdtempSync(path.join(os.tmpdir(), 'kardo-stab1-'));

    // ساخت پوشه‌ها و فایل‌های نمونه برای تست STAB-05 و STAB-03
    fs.mkdirSync(path.join(tmpCwd, 'storage', 'products'), { recursive: true });
    fs.mkdirSync(path.join(tmpCwd, 'storage', 'inventory-photos'), { recursive: true });
    fs.mkdirSync(path.join(tmpCwd, 'storage', 'hr-leave-certs'), { recursive: true });
    fs.mkdirSync(path.join(tmpCwd, 'storage', 'workshop-qc'), { recursive: true });
    fs.mkdirSync(path.join(tmpCwd, 'storage', 'chat'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpCwd, 'storage', 'hr-leave-certs', 'medical-secret.jpg'),
      Buffer.from('PRIVATE-HR-MEDICAL-CERT'),
    );
    fs.writeFileSync(
      path.join(tmpCwd, 'storage', 'inventory-photos', 'inv-item.jpg'),
      Buffer.from('VALID-INVENTORY-PHOTO'),
    );
    const voiceAudioFile = path.join(tmpCwd, 'voice-secret.webm');
    fs.writeFileSync(voiceAudioFile, Buffer.from('PRIVATE-VOICE-AUDIO'));

    process.chdir(tmpCwd);

    voiceStorageMock = {
      resolveAudioFile: jest.fn(async (relPath: string) =>
        relPath ? { absolute: voiceAudioFile } : null,
      ),
    };

    prisma = {
      adminRequest: {
        findMany: jest.fn(async () => []),
        findUnique: jest.fn(async ({ where }: any) =>
          currentRequestRecord && where?.id === currentRequestRecord.id
            ? currentRequestRecord
            : null,
        ),
        updateMany: jest.fn(async () => ({ count: 1 })),
        update: jest.fn(async ({ data }: any) => ({ ...currentRequestRecord, ...data })),
      },
      adminRequestStep: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
        updateMany: jest.fn(async () => ({ count: 1 })),
        update: jest.fn(async ({ data }: any) => ({ ...data })),
      },
      adminRequestHistory: {
        create: jest.fn(async ({ data }: any) => ({ id: 'hist-1', ...data })),
      },
      correspondence: {
        findMany: jest.fn(async () => []),
      },
      correspondenceReferral: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
      },
      auditLog: {
        create: jest.fn(async ({ data }: any) => ({ id: 'audit-1', ...data })),
      },
      user: {
        findUnique: jest.fn(async ({ where }: any) => {
          if (where?.id === UUID_USER_DELEGATE) {
            return { id: UUID_USER_DELEGATE, isActive: true, fullName: 'جانشین مجاز' };
          }
          if (where?.id === 'u-requester') {
            return { id: 'u-requester', isActive: true, fullName: 'درخواست‌کننده' };
          }
          return null;
        }),
      },
      employee: {
        findUnique: jest.fn(async ({ where }: any) => {
          if (where?.id === UUID_EMP) {
            return {
              id: UUID_EMP,
              userId: 'u-emp',
              firstName: 'علی',
              lastName: 'رضایی',
              supervisorUserId: null,
              departmentId: 'dep-1',
              department: { id: 'dep-1', managerUserId: 'u-mgr' },
            };
          }
          return null;
        }),
        findMany: jest.fn(async () => []),
      },
      employeeAttendance: {
        upsert: jest.fn(async ({ create }: any) => ({ id: 'att-1', ...create })),
        findMany: jest.fn(async () => []),
      },
      employeeProfileRecord: {
        create: jest.fn(async ({ data }: any) => ({ id: 'rec-1', ...data })),
        findUnique: jest.fn(async () => null),
        delete: jest.fn(async () => ({ id: 'rec-1' })),
      },
      employeeLeave: {
        findUnique: jest.fn(async ({ where }: any) =>
          currentLeaveRecord && where?.id === currentLeaveRecord.id ? currentLeaveRecord : null,
        ),
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      salaryAdvance: {
        findUnique: jest.fn(async ({ where }: any) =>
          currentAdvanceRecord && where?.id === currentAdvanceRecord.id
            ? currentAdvanceRecord
            : null,
        ),
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
        aggregate: jest.fn(async () => ({ _sum: { amount: 0 } })),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      payrollSetting: {
        findUnique: jest.fn(async () => null),
        findFirst: jest.fn(async () => null),
      },
      defectDossier: {
        count: jest.fn(async () => 1),
        findMany: jest.fn(async () => [
          {
            id: 'def-1',
            dossierNumber: 'DEF-1405-001',
            productionOrderId: UUID_ORDER,
            discoveryStationCode: 'ASSM',
            originStationCode: 'SAW',
            symptomCode: 'DIMENSION_ERROR',
            rootCause: 'WORKMANSHIP',
            severity: 'MEDIUM',
            status: 'CONFIRMED',
            attributionStatus: 'CONFIRMED',
            responsibleUserId: 'u-cut',
            hasEvidence: true,
            disposition: 'REWORK',
            reworkMinutes: 30,
            materialScrapCost: 250000,
            reworkLaborCost: 150000,
            overheadCost: 0,
            totalDefectCost: 400000,
            costCurrency: 'RIAL',
            evidenceSummary: 'تأیید سرپرست',
            description: 'ایراد برش',
            createdAt: new Date('2026-12-15T08:00:00Z'),
            reviewedAt: new Date('2026-12-15T09:00:00Z'),
            resolvedAt: null,
            responsible: { id: 'u-cut', fullName: 'اپراتور برش' },
          },
        ]),
      },
      stationHandoverLog: { findMany: jest.fn(async () => []) },
      stationShiftHandover: { findMany: jest.fn(async () => []) },
      productionOrder: { count: jest.fn(async () => 0) },
      installationOrder: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
      },
      notificationBulletin: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
      },
      notificationBulletinRecipient: { findMany: jest.fn(async () => []) },
      appointment: {
        findUnique: jest.fn(async ({ where }: any) =>
          currentAppointmentRecord && where?.id === currentAppointmentRecord.id
            ? currentAppointmentRecord
            : null,
        ),
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
      },
      product: {
        findUnique: jest.fn(async ({ where }: any) =>
          where?.id === UUID_PROD ? { id: UUID_PROD } : null,
        ),
      },
      asset: {
        findUnique: jest.fn(async ({ where }: any) => {
          if (where?.id === UUID_ASSET_HR) {
            return {
              id: UUID_ASSET_HR,
              type: 'HR_LEAVE_CERT',
              path: '/storage/hr-leave-certs/medical-secret.jpg',
              thumbnailPath: null,
              mimeType: 'image/jpeg',
              width: 100,
              height: 100,
            };
          }
          if (where?.id === UUID_ASSET_INV) {
            return {
              id: UUID_ASSET_INV,
              type: 'INVENTORY_IMAGE',
              path: '/storage/inventory-photos/inv-item.jpg',
              thumbnailPath: null,
              mimeType: 'image/jpeg',
              width: 100,
              height: 100,
            };
          }
          return null;
        }),
        updateMany: jest.fn(async () => ({ count: 0 })),
        create: jest.fn(async ({ data }: any) => {
          if (data?.path) createdProductFiles.push(data.path);
          return { id: 'new-asset-1', ...data };
        }),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };

    const companiesMock = {
      activeModules: jest.fn(async () => ({ modules: activeModulesList })),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [
        OfficeAutomationController,
        DashboardController,
        HrController,
        WoodIndustryController,
        AppointmentsController,
        UploadsController,
      ],
      providers: [
        { provide: APP_GUARD, useClass: HeaderTestAuthGuard },
        { provide: APP_GUARD, useClass: LicensedModuleGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        HrPermissionGuard,
        AppointmentsPermissionGuard,
        { provide: PrismaService, useValue: prisma },
        { provide: CompaniesService, useValue: companiesMock },
        OfficeAutomationService,
        { provide: DashboardService, useValue: { adminDashboard: jest.fn(async () => ({ ok: true })) } },
        ManagerUnifiedService,
        { provide: HrService, useValue: { createEmployee: jest.fn(async (dto: any) => ({ id: 'new-emp', ...dto })) } },
        { provide: HrDocumentsService, useValue: {} },
        HrSummaryService,
        QualityKpiService,
        { provide: WoodIndustryService, useValue: {} },
        { provide: SheetReceiptsService, useValue: {} },
        { provide: WorkshopSheetDeliveriesService, useValue: {} },
        { provide: WorkshopPackingService, useValue: {} },
        { provide: WorkshopTrackingService, useValue: {} },
        { provide: EventsGateway, useValue: { broadcast: jest.fn(), sendToUsers: jest.fn() } },
        { provide: MaintenanceReminderService, useValue: {} },
        { provide: WorkshopCollaborationService, useValue: {} },
        { provide: WorkshopPaintService, useValue: {} },
        { provide: WorkshopVeneerService, useValue: {} },
        {
          provide: AppointmentsRemindersService,
          useFactory: () =>
            new AppointmentsRemindersService(
              prisma,
              new SmsSender(prisma),
              new AppointmentsEmailService(prisma),
            ),
        },
        {
          provide: AppointmentsService,
          inject: [AppointmentsRemindersService, EventsGateway],
          useFactory: (
            reminders: AppointmentsRemindersService,
            events: EventsGateway,
          ) => new AppointmentsService(prisma, reminders, events),
        },
        { provide: AppointmentsGoogleService, useValue: {} },
        { provide: AppointmentsEmailService, useValue: {} },
        {
          provide: VoiceAppointmentsService,
          inject: [AppointmentsService],
          useFactory: (appts: AppointmentsService) =>
            new VoiceAppointmentsService(prisma, appts, voiceStorageMock),
        },
        { provide: ImagePipeline, useValue: {} },
        { provide: ProductImagesService, useValue: {} },
        UploadsService,
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(HeaderTestAuthGuard)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    process.chdir(originalCwd);
    if (originalLicenseId === undefined) delete process.env.KARDO_LICENSE_COMPANY_ID;
    else process.env.KARDO_LICENSE_COMPANY_ID = originalLicenseId;
    fs.rmSync(tmpCwd, { recursive: true, force: true });
  });

  beforeEach(() => {
    delete process.env.KARDO_LICENSE_COMPANY_ID;
    activeModulesList = [];
    createdProductFiles = [];
    currentRequestRecord = null;
    currentLeaveRecord = null;
    currentAdvanceRecord = null;
    currentAppointmentRecord = null;
    jest.clearAllMocks();
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-01: LicensedModuleGuard — /office/* (مجاز + غیرمجاز)
  // ════════════════════════════════════════════════════════════════════════
  describe('STAB-01: LicensedModuleGuard for /office/*', () => {
    const admin = { userId: 'u-admin', role: 'ADMIN', permissions: ['*'] };

    it('مجاز: در نصب لایسنس‌دار با ماژول عملیاتی فعال (مثل hr یا production) دسترسی به /office/kartabl برقرار است', async () => {
      process.env.KARDO_LICENSE_COMPANY_ID = 'comp-licensed-1';
      activeModulesList = ['hr'];

      const res = await request(app.getHttpServer())
        .get('/office/kartabl')
        .set('x-test-user', userHeader(admin));

      expect(res.status).toBe(200);
    });

    it('غیرمجاز: در نصب لایسنس‌دار بدون ماژول فعال (قرارداد منقضی/خالی) یا صرفاً shop، دسترسی به /office/kartabl با ۴۰۳ مسدود است', async () => {
      process.env.KARDO_LICENSE_COMPANY_ID = 'comp-licensed-1';
      activeModulesList = [];

      const resEmpty = await request(app.getHttpServer())
        .get('/office/kartabl')
        .set('x-test-user', userHeader(admin));
      expect(resEmpty.status).toBe(403);

      activeModulesList = ['shop'];
      const resShopOnly = await request(app.getHttpServer())
        .get('/office/kartabl')
        .set('x-test-user', userHeader(admin));
      expect(resShopOnly.status).toBe(403);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-02: LicensedModuleGuard — /dashboard/* (مجاز + غیرمجاز)
  // ════════════════════════════════════════════════════════════════════════
  describe('STAB-02: LicensedModuleGuard for /dashboard/*', () => {
    const admin = { userId: 'u-admin', role: 'ADMIN', permissions: ['*'] };

    it('مجاز: در نصب لایسنس‌دار با ماژول مرتبط، مسیرهای manager-overview، unified-calendar و unified-operational-report پاسخ ۲۰۰ می‌دهند', async () => {
      process.env.KARDO_LICENSE_COMPANY_ID = 'comp-licensed-1';
      activeModulesList = ['production'];

      const r1 = await request(app.getHttpServer())
        .get('/dashboard/manager-overview')
        .set('x-test-user', userHeader(admin));
      expect(r1.status).toBe(200);

      const r2 = await request(app.getHttpServer())
        .get('/dashboard/unified-calendar?from=2026-12-01&to=2026-12-31')
        .set('x-test-user', userHeader(admin));
      expect(r2.status).toBe(200);

      const r3 = await request(app.getHttpServer())
        .get('/dashboard/unified-operational-report')
        .set('x-test-user', userHeader(admin));
      expect(r3.status).toBe(200);
    });

    it('غیرمجاز: در قرارداد خالی یا ماژول نامرتبط (مثل shop یا صرفاً accounting برای تقویم یکپارچه)، مسیرهای /dashboard/* با ۴۰۳ مسدود می‌شوند', async () => {
      process.env.KARDO_LICENSE_COMPANY_ID = 'comp-licensed-1';
      activeModulesList = [];

      const rEmpty = await request(app.getHttpServer())
        .get('/dashboard/manager-overview')
        .set('x-test-user', userHeader(admin));
      expect(rEmpty.status).toBe(403);

      activeModulesList = ['shop'];
      const rShop = await request(app.getHttpServer())
        .get('/dashboard/unified-operational-report')
        .set('x-test-user', userHeader(admin));
      expect(rShop.status).toBe(403);

      activeModulesList = ['accounting'];
      const rAccCal = await request(app.getHttpServer())
        .get('/dashboard/unified-calendar?from=2026-12-01&to=2026-12-31')
        .set('x-test-user', userHeader(admin));
      expect(rAccCal.status).toBe(403);
    });

    it('الحاقیه لایسنس تفکیک‌شده: مشتری صرفاً دارای ماژول production در تقویم و داشبورد نباید دادهٔ HR (مرخصی/مساعده) یا قرارها را دریافت کند', async () => {
      process.env.KARDO_LICENSE_COMPANY_ID = 'comp-prod-only';
      activeModulesList = ['production'];

      prisma.employeeLeave.findMany.mockResolvedValueOnce([
        {
          id: 'lv-secret',
          employeeId: UUID_EMP,
          leaveType: 'DAILY',
          startDate: new Date('2026-12-10T00:00:00Z'),
          endDate: new Date('2026-12-10T00:00:00Z'),
          startTime: null,
          endTime: null,
          status: 'APPROVED',
          employee: { id: UUID_EMP, firstName: 'علی', lastName: 'رضایی', departmentId: 'dep-1' },
        },
      ]);
      prisma.appointment.findMany.mockResolvedValueOnce([
        {
          id: 'ap-secret',
          title: 'قرار غیرمرتبط',
          status: 'CONFIRMED',
          startTime: new Date('2026-12-11T08:00:00Z'),
          endTime: new Date('2026-12-11T09:00:00Z'),
          responsibleUserId: 'u-admin',
        },
      ]);

      const calRes = await request(app.getHttpServer())
        .get('/dashboard/unified-calendar?from=2026-12-01&to=2026-12-31')
        .set('x-test-user', userHeader(admin));
      expect(calRes.status).toBe(200);
      expect(calRes.body.counts.leaves).toBe(0);
      expect(calRes.body.counts.appointments).toBe(0);
      expect(prisma.employeeLeave.findMany).not.toHaveBeenCalled();
      expect(prisma.appointment.findMany).not.toHaveBeenCalled();

      const ovRes = await request(app.getHttpServer())
        .get('/dashboard/manager-overview')
        .set('x-test-user', userHeader(admin));
      expect(ovRes.status).toBe(200);
      expect(ovRes.body.workshopQuality.availability).toBe('OK');
      expect(ovRes.body.hr.availability).toBe('UNAUTHORIZED');
      expect(prisma.employeeLeave.count).not.toHaveBeenCalled();
      expect(prisma.salaryAdvance.count).not.toHaveBeenCalled();
      expect(prisma.appointment.count).not.toHaveBeenCalled();

      const repRes = await request(app.getHttpServer())
        .get('/dashboard/unified-operational-report')
        .set('x-test-user', userHeader(admin));
      expect(repRes.status).toBe(200);
      expect(repRes.body.workforceAvailability.availability).toBe('UNAUTHORIZED');
    });

    it('الحاقیه لایسنس تفکیک‌شده: مشتری صرفاً دارای ماژول hr نباید داده‌های تولید/کارگاه یا قرارها را دریافت کند', async () => {
      process.env.KARDO_LICENSE_COMPANY_ID = 'comp-hr-only';
      activeModulesList = ['hr'];

      const calRes = await request(app.getHttpServer())
        .get('/dashboard/unified-calendar?from=2026-12-01&to=2026-12-31')
        .set('x-test-user', userHeader(admin));
      expect(calRes.status).toBe(200);
      expect(prisma.employeeLeave.findMany).toHaveBeenCalled();
      expect(prisma.stationShiftHandover.findMany).not.toHaveBeenCalled();
      expect(prisma.installationOrder.findMany).not.toHaveBeenCalled();
      expect(prisma.appointment.findMany).not.toHaveBeenCalled();

      const ovRes = await request(app.getHttpServer())
        .get('/dashboard/manager-overview')
        .set('x-test-user', userHeader(admin));
      expect(ovRes.status).toBe(200);
      expect(ovRes.body.hr.availability).toBe('OK');
      expect(ovRes.body.workshopQuality.availability).toBe('UNAUTHORIZED');
      expect(ovRes.body.operations.availability).toBe('UNAUTHORIZED');

      const repRes = await request(app.getHttpServer())
        .get('/dashboard/unified-operational-report')
        .set('x-test-user', userHeader(admin));
      expect(repRes.status).toBe(200);
      expect(prisma.defectDossier.findMany).not.toHaveBeenCalled();
      expect(prisma.stationHandoverLog.findMany).not.toHaveBeenCalled();
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-03: نشت یادداشت خصوصی و فایل صوتی قرارها در getById و voice-audio
  // ════════════════════════════════════════════════════════════════════════
  describe('STAB-03: Appointment confidentiality on GET /appointments/:id & /voice-audio', () => {
    const owner = { userId: 'u-owner', role: 'STAFF', permissions: ['appointments:view'] };
    const participant = { userId: 'u-part', role: 'STAFF', permissions: ['appointments:view'] };
    const outsider = { userId: 'u-other', role: 'STAFF', permissions: ['appointments:view'] };

    beforeEach(() => {
      currentAppointmentRecord = {
        id: UUID_APPT,
        title: 'جلسه با مشتری VIP',
        responsibleUserId: 'u-owner',
        privateNote: 'یادداشت کاملاً محرمانه درباره تخفیف ویژه',
        sourceTranscript: 'متن محرمانه ضبط صوتی مدیر فروش',
        voiceAudioPath: 'voice-secret.webm',
        voiceAudioMime: 'audio/webm',
        voiceAudioExpiresAt: new Date(Date.now() + 86_400_000),
        participants: [{ userId: 'u-part' }],
        guests: [],
        resourceAssignments: [],
        history: [],
      };
    });

    it('غیرمجاز: همکار شرکت‌کنندهٔ غیرمالک در GET /appointments/:id نباید privateNote/sourceTranscript/voiceAudioPath بگیرد و در /voice-audio باید ۴۰۳ بگیرد', async () => {
      const detailRes = await request(app.getHttpServer())
        .get(`/appointments/${UUID_APPT}`)
        .set('x-test-user', userHeader(participant));

      expect(detailRes.status).toBe(200);
      expect(detailRes.body.privateNote).toBeNull();
      expect(detailRes.body.sourceTranscript).toBeNull();
      expect(detailRes.body.voiceAudioPath).toBeNull();

      const audioRes = await request(app.getHttpServer())
        .get(`/appointments/${UUID_APPT}/voice-audio`)
        .set('x-test-user', userHeader(participant));

      expect(audioRes.status).toBe(403);
    });

    it('مجاز و غیرمجاز: مالک قرار جزئیات محرمانه و صوت را می‌بیند، اما کاربر غیرعضو ۴۰۳ می‌گیرد', async () => {
      const ownerRes = await request(app.getHttpServer())
        .get(`/appointments/${UUID_APPT}`)
        .set('x-test-user', userHeader(owner));
      expect(ownerRes.status).toBe(200);
      expect(ownerRes.body.privateNote).toBe('یادداشت کاملاً محرمانه درباره تخفیف ویژه');

      const ownerAudio = await request(app.getHttpServer())
        .get(`/appointments/${UUID_APPT}/voice-audio`)
        .set('x-test-user', userHeader(owner));
      expect(ownerAudio.status).toBe(200);

      const outsiderRes = await request(app.getHttpServer())
        .get(`/appointments/${UUID_APPT}`)
        .set('x-test-user', userHeader(outsider));
      expect(outsiderRes.status).toBe(403);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-05: جلوگیری از کپی فایل محرمانه HR/QC به /storage/products
  // ════════════════════════════════════════════════════════════════════════
  describe('STAB-05: UploadsService.setProductImageFromAsset ACL enforcement', () => {
    const manager = { userId: 'u-mgr', role: 'MANAGER', permissions: [] };

    it('غیرمجاز: MANAGER نمی‌تواند Asset از نوع HR_LEAVE_CERT را به تصویر عمومی محصول کپی کند', async () => {
      const res = await request(app.getHttpServer())
        .post(`/uploads/product/${UUID_PROD}/from-asset/${UUID_ASSET_HR}`)
        .set('x-test-user', userHeader(manager));

      expect(res.status).toBe(403);
      expect(createdProductFiles).toHaveLength(0);
    });

    it('مجاز: MANAGER می‌تواند Asset مجاز INVENTORY_IMAGE را به تصویر محصول کپی کند', async () => {
      const res = await request(app.getHttpServer())
        .post(`/uploads/product/${UUID_PROD}/from-asset/${UUID_ASSET_INV}`)
        .set('x-test-user', userHeader(manager));

      expect(res.status).toBe(201);
      expect(createdProductFiles).toHaveLength(1);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-06: ایراد مجوز هنگام تفویض مرحله (هر دو حالت با/بدون approverUserId)
  // ════════════════════════════════════════════════════════════════════════
  describe('STAB-06: OfficeAutomation delegated step authorization boundary', () => {
    const otherManager = { userId: 'u-mgr-other', role: 'MANAGER', permissions: [] };
    const delegateUser = { userId: UUID_USER_DELEGATE, role: 'STAFF', permissions: [] };
    const origApprover = { userId: 'u-mgr-orig', role: 'MANAGER', permissions: [] };

    it('حالت الف (approverUserId + approverRole + تفویض‌شده): مدیر ثالث روی decideRequest باید ۴۰۳ بگیرد اما جانشین و تأییدکننده اصلی مجازند', async () => {
      currentRequestRecord = {
        id: UUID_REQ,
        requesterUserId: 'u-requester',
        confidentiality: 'CONFIDENTIAL',
        status: 'IN_REVIEW',
        version: 1,
        currentStepOrder: 1,
        steps: [
          {
            id: 'step-1',
            stepOrder: 1,
            status: 'PENDING',
            approverUserId: 'u-mgr-orig',
            delegatedToUserId: UUID_USER_DELEGATE,
            approverRole: 'MANAGER',
            approverPermission: null,
          },
        ],
      };

      const deniedRes = await request(app.getHttpServer())
        .post(`/office/requests/${UUID_REQ}/decide`)
        .set('x-test-user', userHeader(otherManager))
        .send({ action: 'APPROVE', expectedVersion: 1 });
      expect(deniedRes.status).toBe(403);

      const delegateRes = await request(app.getHttpServer())
        .post(`/office/requests/${UUID_REQ}/decide`)
        .set('x-test-user', userHeader(delegateUser))
        .send({ action: 'APPROVE', expectedVersion: 1 });
      expect(delegateRes.status).toBe(201);

      const origService = app.get(OfficeAutomationService);
      expect(origService.canActOnStep(origApprover, currentRequestRecord.steps[0])).toBe(true);
    });

    it('حالت ب (ROLE-only بدون approverUserId + تفویض‌شده + CONFIDENTIAL): مدیر ثالث هم روی مشاهده (GET) و هم تصمیم (POST) باید ۴۰۳ بگیرد', async () => {
      currentRequestRecord = {
        id: UUID_REQ,
        requesterUserId: 'u-requester',
        confidentiality: 'CONFIDENTIAL',
        status: 'IN_REVIEW',
        version: 1,
        currentStepOrder: 1,
        steps: [
          {
            id: 'step-1',
            stepOrder: 1,
            status: 'PENDING',
            approverUserId: null,
            delegatedToUserId: UUID_USER_DELEGATE,
            approverRole: 'MANAGER',
            approverPermission: null,
          },
        ],
      };

      const readRes = await request(app.getHttpServer())
        .get(`/office/requests/${UUID_REQ}`)
        .set('x-test-user', userHeader(otherManager));
      expect(readRes.status).toBe(403);

      const decideRes = await request(app.getHttpServer())
        .post(`/office/requests/${UUID_REQ}/decide`)
        .set('x-test-user', userHeader(otherManager))
        .send({ action: 'APPROVE', expectedVersion: 1 });
      expect(decideRes.status).toBe(403);

      const delegateRead = await request(app.getHttpServer())
        .get(`/office/requests/${UUID_REQ}`)
        .set('x-test-user', userHeader(delegateUser));
      expect(delegateRead.status).toBe(200);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-07: اعمال allowDelegate: false قالب گردش کار در تفویض
  // ════════════════════════════════════════════════════════════════════════
  describe('STAB-07: Workflow template allowDelegate=false enforcement', () => {
    const approver = { userId: 'u-mgr-orig', role: 'MANAGER', permissions: [] };

    it('غیرمجاز: تفویض روی مرحله‌ای که allowDelegate=false دارد با ۴۰۳ رد می‌شود؛ و allowDelegate=true مجاز است', async () => {
      currentRequestRecord = {
        id: UUID_REQ,
        requesterUserId: 'u-requester',
        confidentiality: 'NORMAL',
        status: 'IN_REVIEW',
        version: 1,
        currentStepOrder: 1,
        templateId: 'tpl-1',
        template: {
          id: 'tpl-1',
          steps: [{ stepOrder: 1, allowDelegate: false }],
        },
        steps: [
          {
            id: 'step-1',
            stepOrder: 1,
            status: 'PENDING',
            approverUserId: 'u-mgr-orig',
            delegatedToUserId: null,
            approverRole: null,
            approverPermission: null,
          },
        ],
      };

      const forbiddenRes = await request(app.getHttpServer())
        .post(`/office/requests/${UUID_REQ}/delegate`)
        .set('x-test-user', userHeader(approver))
        .send({ toUserId: UUID_USER_DELEGATE, reason: 'مرخصی' });
      expect(forbiddenRes.status).toBe(403);

      // مجاز وقتی allowDelegate=true
      currentRequestRecord.template.steps[0].allowDelegate = true;
      const okRes = await request(app.getHttpServer())
        .post(`/office/requests/${UUID_REQ}/delegate`)
        .set('x-test-user', userHeader(approver))
        .send({ toUserId: UUID_USER_DELEGATE, reason: 'مرخصی' });
      expect(okRes.status).toBe(201);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-08: جلوگیری از خودتأییدی (Self-Approval) در Office و HR
  // ════════════════════════════════════════════════════════════════════════
  describe('STAB-08: Prevent self-approval on office requests, HR leaves, and HR advances', () => {
    const selfManager = {
      userId: 'u-emp',
      role: 'MANAGER',
      permissions: ['hr:manage', 'hr:approve'],
    };
    const otherApprover = {
      userId: 'u-mgr',
      role: 'MANAGER',
      permissions: ['hr:manage', 'hr:approve'],
    };

    it('غیرمجاز: درخواست‌کننده نمی‌تواند درخواست اداری، مرخصی یا مساعده خودش را تأیید کند (۴۰۳)', async () => {
      currentRequestRecord = {
        id: UUID_REQ,
        requesterUserId: 'u-emp',
        confidentiality: 'NORMAL',
        status: 'IN_REVIEW',
        version: 1,
        currentStepOrder: 1,
        steps: [
          {
            id: 'step-1',
            stepOrder: 1,
            status: 'PENDING',
            approverUserId: null,
            delegatedToUserId: null,
            approverRole: 'MANAGER',
            approverPermission: null,
          },
        ],
      };

      const officeSelf = await request(app.getHttpServer())
        .post(`/office/requests/${UUID_REQ}/decide`)
        .set('x-test-user', userHeader(selfManager))
        .send({ action: 'APPROVE', expectedVersion: 1 });
      expect(officeSelf.status).toBe(403);

      currentLeaveRecord = {
        id: UUID_LEAVE,
        employeeId: UUID_EMP,
        leaveType: 'DAILY',
        startDate: new Date('2026-12-20T00:00:00Z'),
        endDate: new Date('2026-12-20T00:00:00Z'),
        hours: 0,
        status: 'PENDING',
        adminRequestId: null,
        employee: {
          id: UUID_EMP,
          userId: 'u-emp',
          supervisorUserId: null,
          department: { managerUserId: 'u-mgr' },
        },
      };

      const leaveSelf = await request(app.getHttpServer())
        .post(`/hr/leaves/${UUID_LEAVE}/decide`)
        .set('x-test-user', userHeader(selfManager))
        .send({ action: 'APPROVE' });
      expect(leaveSelf.status).toBe(403);

      currentAdvanceRecord = {
        id: UUID_ADV,
        employeeId: UUID_EMP,
        amount: 5_000_000,
        status: 'PENDING',
        adminRequestId: null,
        employee: {
          id: UUID_EMP,
          userId: 'u-emp',
          supervisorUserId: null,
          department: { managerUserId: 'u-mgr' },
        },
      };

      const advSelf = await request(app.getHttpServer())
        .post(`/hr/advances/${UUID_ADV}/decide`)
        .set('x-test-user', userHeader(selfManager))
        .send({ action: 'APPROVE' });
      expect(advSelf.status).toBe(403);

      // مجاز: تأییدکنندهٔ دیگر می‌تواند تأیید کند
      const leaveOther = await request(app.getHttpServer())
        .post(`/hr/leaves/${UUID_LEAVE}/decide`)
        .set('x-test-user', userHeader(otherApprover))
        .send({ action: 'APPROVE' });
      expect(leaveOther.status).toBe(201);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-09: گارد HrPermission برای hr:approve در برابر hr:view و hr:manage
  // ════════════════════════════════════════════════════════════════════════
  describe('STAB-09: HrPermissionGuard approve level (authorized & unauthorized)', () => {
    const hrApproveUser = { userId: 'u-approver', role: 'STAFF', permissions: ['hr:approve'] };
    const hrViewOnly = { userId: 'u-viewer', role: 'STAFF', permissions: ['hr:view'] };
    const plainManager = { userId: 'u-plain-mgr', role: 'MANAGER', permissions: [] };

    it('مجاز: کاربر دارای hr:approve می‌تواند حضوروغیاب و رکورد غیرمحرمانه ثبت کند', async () => {
      const attRes = await request(app.getHttpServer())
        .put('/hr/attendance')
        .set('x-test-user', userHeader(hrApproveUser))
        .send({
          employeeId: UUID_EMP,
          workDate: '2026-12-15',
          status: 'PRESENT',
        });
      expect(attRes.status).toBe(200);

      const recRes = await request(app.getHttpServer())
        .post(`/hr/employees/${UUID_EMP}/records`)
        .set('x-test-user', userHeader(hrApproveUser))
        .send({
          kind: 'SKILL',
          title: 'تسلط کامل به دستگاه CNC',
          isConfidential: false,
        });
      expect(recRes.status).toBe(201);
    });

    it('غیرمجاز: hr:approve روی رکورد محرمانه و مسیرهای hr:manage (ساخت پرسنل) ۴۰۳ می‌گیرد؛ hr:view و مدیر بدون مجوز HR هم ۴۰۳ می‌گیرند', async () => {
      const confRes = await request(app.getHttpServer())
        .post(`/hr/employees/${UUID_EMP}/records`)
        .set('x-test-user', userHeader(hrApproveUser))
        .send({
          kind: 'NOTE',
          title: 'یادداشت محرمانه',
          isConfidential: true,
        });
      expect(confRes.status).toBe(403);

      const createEmpRes = await request(app.getHttpServer())
        .post('/hr/employees')
        .set('x-test-user', userHeader(hrApproveUser))
        .send({ firstName: 'تست', lastName: 'تستی' });
      expect(createEmpRes.status).toBe(403);

      const viewOnlyAtt = await request(app.getHttpServer())
        .put('/hr/attendance')
        .set('x-test-user', userHeader(hrViewOnly))
        .send({ employeeId: UUID_EMP, workDate: '2026-12-15', status: 'PRESENT' });
      expect(viewOnlyAtt.status).toBe(403);

      const plainMgrAtt = await request(app.getHttpServer())
        .put('/hr/attendance')
        .set('x-test-user', userHeader(plainManager))
        .send({ employeeId: UUID_EMP, workDate: '2026-12-15', status: 'PRESENT' });
      expect(plainMgrAtt.status).toBe(403);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-10: کنترل مجوز GET /wood-industry/orders/:id/defect-cost-breakdown
  // ════════════════════════════════════════════════════════════════════════
  describe('STAB-10: Authorization on GET /wood-industry/orders/:id/defect-cost-breakdown', () => {
    const plainStaff = { userId: 'u-worker', role: 'STAFF', permissions: [] };
    const supervisor = { userId: 'u-sup', role: 'STAFF', permissions: ['workshop:supervisor'] };
    const manager = { userId: 'u-mgr', role: 'MANAGER', permissions: [] };

    it('غیرمجاز: STAFF عادی نباید هزینه خرابی سفارش و نام مقصران را ببیند (۴۰۳)', async () => {
      const res = await request(app.getHttpServer())
        .get(`/wood-industry/orders/${UUID_ORDER}/defect-cost-breakdown`)
        .set('x-test-user', userHeader(plainStaff));
      expect(res.status).toBe(403);
    });

    it('مجاز: سرپرست کارگاه و مدیر می‌توانند تفکیک هزینه خرابی سفارش را ببینند (۲۰۰)', async () => {
      const supRes = await request(app.getHttpServer())
        .get(`/wood-industry/orders/${UUID_ORDER}/defect-cost-breakdown`)
        .set('x-test-user', userHeader(supervisor));
      expect(supRes.status).toBe(200);
      expect(supRes.body.totalDefectCost).toBe(400000);

      const mgrRes = await request(app.getHttpServer())
        .get(`/wood-industry/orders/${UUID_ORDER}/defect-cost-breakdown`)
        .set('x-test-user', userHeader(manager));
      expect(mgrRes.status).toBe(200);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-11: جلوگیری از نشت وضعیت تداخل مرخصی پیش از بررسی مجوز
  // ════════════════════════════════════════════════════════════════════════
  describe('STAB-11: Authorization check before overlap check in decideLeaveWorkflow', () => {
    const unauthorizedStaff = { userId: 'u-stranger', role: 'STAFF', permissions: [] };
    const hrApprover = { userId: 'u-mgr', role: 'MANAGER', permissions: ['hr:approve'] };

    beforeEach(() => {
      currentLeaveRecord = {
        id: UUID_LEAVE,
        employeeId: UUID_EMP,
        leaveType: 'DAILY',
        startDate: new Date('2026-12-22T00:00:00Z'),
        endDate: new Date('2026-12-22T00:00:00Z'),
        hours: 0,
        status: 'PENDING',
        adminRequestId: null,
        employee: {
          id: UUID_EMP,
          userId: 'u-emp',
          supervisorUserId: null,
          department: { managerUserId: 'u-mgr' },
        },
      };
      // شبیه‌سازی یک مرخصی تأییدشدهٔ متداخل در همان روز
      prisma.employeeLeave.findMany.mockResolvedValue([
        {
          id: 'existing-overlap-leave',
          leaveType: 'DAILY',
          startDate: new Date('2026-12-22T00:00:00Z'),
          endDate: new Date('2026-12-22T00:00:00Z'),
          hours: 0,
          status: 'APPROVED',
        },
      ]);
    });

    it('غیرمجاز: کاربر غیرمجاز روی مرخصی متداخل باید ۴۰۳ بگیرد (نه ۴۰۰ تداخل)', async () => {
      const res = await request(app.getHttpServer())
        .post(`/hr/leaves/${UUID_LEAVE}/decide`)
        .set('x-test-user', userHeader(unauthorizedStaff))
        .send({ action: 'APPROVE' });
      expect(res.status).toBe(403);
    });

    it('مجاز: تأییدکنندهٔ مجاز روی مرخصی متداخل ۴۰۰ دریافت می‌کند', async () => {
      const res = await request(app.getHttpServer())
        .post(`/hr/leaves/${UUID_LEAVE}/decide`)
        .set('x-test-user', userHeader(hrApprover))
        .send({ action: 'APPROVE' });
      expect(res.status).toBe(400);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-12: مرز مسیر absoluteChatFilePath (پوشه هم‌نام خواهر)
  // ════════════════════════════════════════════════════════════════════════
  describe('STAB-12: absoluteChatFilePath sibling directory traversal guard', () => {
    it('غیرمجاز: مسیر پوشه هم‌نام خواهر (storage/chat-evil/leak.png) و خود ریشه storage/chat رد می‌شوند', () => {
      expect(() => absoluteChatFilePath('storage/chat-evil/leak.png')).toThrow(BadRequestException);
      expect(() => absoluteChatFilePath('storage/chat')).toThrow(BadRequestException);
      expect(() => absoluteChatFilePath('storage/chat/../hr-leave-certs/a.jpg')).toThrow(
        BadRequestException,
      );
    });

    it('مجاز: مسیر معتبر داخل storage/chat پذیرفته می‌شود', () => {
      const resolved = absoluteChatFilePath('storage/chat/msg-123.jpg');
      expect(resolved).toBe(path.resolve(process.cwd(), 'storage', 'chat', 'msg-123.jpg'));
    });
  });
});
