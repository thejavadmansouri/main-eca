import { LicensedModuleGuard, routeModules } from './licensed-module.guard';
import { RolesGuard } from './roles.guard';
import { DashboardController } from '../dashboard/dashboard.controller';
import { ExportController } from '../export/export.controller';
import { ExportService } from '../export/export.service';
import { IntegrationsController } from '../integrations/integrations.controller';
import { IntegrationsService } from '../integrations/integrations.service';
import { OfficeAutomationController } from '../office-automation/office-automation.controller';
import { PATH_METADATA } from '@nestjs/common/constants';
import { ExecutionContext, ForbiddenException, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import supertest from 'supertest';
import { CompaniesService } from '../companies/companies.service';

describe('installation module licensing', () => {
  const original = process.env.KARDO_LICENSE_COMPANY_ID;
  afterEach(() => {
    if (original === undefined) delete process.env.KARDO_LICENSE_COMPANY_ID;
    else process.env.KARDO_LICENSE_COMPANY_ID = original;
  });
  function request(controller:string, route:string, method='GET') {
    class Controller {}
    function handler() {}
    Reflect.defineMetadata(PATH_METADATA,controller,Controller);
    Reflect.defineMetadata(PATH_METADATA,route,handler);
    return {getClass:()=>Controller,getHandler:()=>handler,switchToHttp:()=>({getRequest:()=>({method,params:{id:'customer'}})})} as unknown as ExecutionContext;
  }
  function controllerRequest(
    ControllerClass: Function,
    handlerName: string,
    user?: { role?: string; kioskEffectiveRoles?: Role[] },
    method = 'GET',
  ) {
    const handler = ControllerClass.prototype[handlerName];
    return {
      getClass: () => ControllerClass,
      getHandler: () => handler,
      switchToHttp: () => ({
        getRequest: () => ({
          method,
          params: { id: 'customer' },
          user,
        }),
      }),
    } as unknown as ExecutionContext;
  }
  it('uses the server company and denies other modules and contract changes',async()=>{
    process.env.KARDO_LICENSE_COMPANY_ID='customer';
    const activeModules=jest.fn().mockResolvedValue({modules:['inventory']});
    const guard=new LicensedModuleGuard({activeModules} as unknown as CompaniesService);
    await expect(guard.canActivate(request('reports','low-stock'))).resolves.toBe(true);
    expect(activeModules).toHaveBeenCalledWith('customer');
    expect(routeModules('appointments','events')).toEqual(['appointments']);
    await expect(guard.canActivate(request('reports','periodic-profit'))).rejects.toThrow();
    await expect(guard.canActivate(request('hr','employees'))).rejects.toThrow();
    await expect(guard.canActivate(request('appointments','events'))).rejects.toThrow();
    await expect(guard.canActivate(request('companies',':id/module-contracts','POST'))).rejects.toThrow();
    activeModules.mockResolvedValue({modules:['appointments']});
    await expect(guard.canActivate(request('appointments','events'))).resolves.toBe(true);
    activeModules.mockResolvedValue({modules:[]});
    await expect(guard.canActivate(request('reports','low-stock'))).rejects.toThrow();
  });
  it('retains developer access and rejects an empty installation binding',async()=>{
    const guard=new LicensedModuleGuard({} as CompaniesService);
    delete process.env.KARDO_LICENSE_COMPANY_ID;
    await expect(guard.canActivate(request('hr','employees'))).resolves.toBe(true);
    process.env.KARDO_LICENSE_COMPANY_ID='';
    await expect(guard.canActivate(request('hr','employees'))).rejects.toThrow();
  });

  it('STAB-01: allows OfficeAutomationController routes for licensed operational modules and rejects empty or shop-only contracts', async () => {
    process.env.KARDO_LICENSE_COMPANY_ID = 'customer';
    const activeModules = jest.fn();
    const guard = new LicensedModuleGuard({ activeModules } as unknown as CompaniesService);

    for (const opModule of ['hr', 'production', 'accounting']) {
      activeModules.mockResolvedValue({ modules: [opModule] });
      await expect(
        guard.canActivate(controllerRequest(OfficeAutomationController, 'getKartabl')),
      ).resolves.toBe(true);
      await expect(
        guard.canActivate(controllerRequest(OfficeAutomationController, 'listRequests')),
      ).resolves.toBe(true);
      await expect(
        guard.canActivate(controllerRequest(OfficeAutomationController, 'listCorrespondences')),
      ).resolves.toBe(true);
    }

    for (const deniedModules of [[], ['shop']]) {
      activeModules.mockResolvedValue({ modules: deniedModules });
      await expect(
        guard.canActivate(controllerRequest(OfficeAutomationController, 'getKartabl')),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        guard.canActivate(controllerRequest(OfficeAutomationController, 'createRequest', undefined, 'POST')),
      ).rejects.toThrow(ForbiddenException);
    }
  });

  it('STAB-02: checks DashboardController routes independently by module contract (production, accounting, appointments, empty, shop-only) and enforces RolesGuard', async () => {
    process.env.KARDO_LICENSE_COMPANY_ID = 'customer';
    const activeModules = jest.fn();
    const guard = new LicensedModuleGuard({ activeModules } as unknown as CompaniesService);
    const rolesGuard = new RolesGuard(new Reflector());

    // 1. Production license allows all dashboard routes
    activeModules.mockResolvedValue({ modules: ['production'] });
    await expect(
      guard.canActivate(controllerRequest(DashboardController, 'managerOverview')),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(controllerRequest(DashboardController, 'unifiedCalendar')),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(controllerRequest(DashboardController, 'unifiedOperationalReport')),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(controllerRequest(DashboardController, 'admin')),
    ).resolves.toBe(true);

    // 2. Accounting-only license allows manager-overview & unified-operational-report, but rejects unified-calendar independently
    activeModules.mockResolvedValue({ modules: ['accounting'] });
    await expect(
      guard.canActivate(controllerRequest(DashboardController, 'managerOverview')),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(controllerRequest(DashboardController, 'unifiedOperationalReport')),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(controllerRequest(DashboardController, 'unifiedCalendar')),
    ).rejects.toThrow(ForbiddenException);

    // 3. Appointments-only license allows unified-calendar & manager-overview, but rejects unified-operational-report
    activeModules.mockResolvedValue({ modules: ['appointments'] });
    await expect(
      guard.canActivate(controllerRequest(DashboardController, 'unifiedCalendar')),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(controllerRequest(DashboardController, 'managerOverview')),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(controllerRequest(DashboardController, 'unifiedOperationalReport')),
    ).rejects.toThrow(ForbiddenException);

    // 4. Empty or shop-only contracts reject all dashboard routes
    for (const deniedModules of [[], ['shop']]) {
      activeModules.mockResolvedValue({ modules: deniedModules });
      await expect(
        guard.canActivate(controllerRequest(DashboardController, 'managerOverview')),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        guard.canActivate(controllerRequest(DashboardController, 'unifiedCalendar')),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        guard.canActivate(controllerRequest(DashboardController, 'unifiedOperationalReport')),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        guard.canActivate(controllerRequest(DashboardController, 'admin')),
      ).rejects.toThrow(ForbiddenException);
    }

    // 5. Role guard: admin endpoint denies STAFF/SALES; phase-9 routes deny unauthenticated/unknown role
    expect(rolesGuard.canActivate(controllerRequest(DashboardController, 'admin', { role: 'MANAGER' }))).toBe(true);
    expect(rolesGuard.canActivate(controllerRequest(DashboardController, 'admin', { role: 'STAFF' }))).toBe(false);
    expect(rolesGuard.canActivate(controllerRequest(DashboardController, 'admin', { role: 'SALES' }))).toBe(false);
    expect(
      rolesGuard.canActivate(controllerRequest(DashboardController, 'managerOverview', { role: 'STAFF' })),
    ).toBe(true);
    expect(
      rolesGuard.canActivate(controllerRequest(DashboardController, 'managerOverview', { role: undefined })),
    ).toBe(false);
    expect(
      rolesGuard.canActivate(controllerRequest(DashboardController, 'unifiedCalendar', { role: 'UNKNOWN' })),
    ).toBe(false);
    expect(
      rolesGuard.canActivate(
        controllerRequest(DashboardController, 'unifiedOperationalReport', {
          role: 'STAFF',
          kioskEffectiveRoles: ['CUSTOMER' as Role],
        }),
      ),
    ).toBe(false);
  });

  it('07.09-F01: aligns routeModules(integrations, bi/metrics) with accounting while keeping other integrations routes on shop', async () => {
    expect(routeModules('integrations', 'bi/metrics')).toEqual(['accounting']);
    expect(routeModules('integrations', '')).toEqual(['shop']);
    expect(routeModules('integrations', 'webhooks')).toEqual(['shop']);

    process.env.KARDO_LICENSE_COMPANY_ID = 'customer';
    const activeModules = jest.fn();
    const integrationsServiceMock = {
      getBiExecutiveMetrics: jest.fn().mockResolvedValue({ ok: true }),
      getIntegrations: jest.fn().mockResolvedValue([]),
    };
    let currentUser: { role: Role } = { role: Role.MANAGER };

    const moduleRef = await Test.createTestingModule({
      controllers: [IntegrationsController],
      providers: [
        { provide: IntegrationsService, useValue: integrationsServiceMock },
        { provide: CompaniesService, useValue: { activeModules } },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_GUARD, useClass: LicensedModuleGuard },
      ],
    }).compile();

    const app = moduleRef.createNestApplication();
    app.use((req: any, _res: any, next: () => void) => {
      req.user = currentUser;
      next();
    });
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();

    try {
      // 1. Empty contract -> 403 on both bi/metrics and integrations
      activeModules.mockResolvedValue({ modules: [] });
      await supertest(app.getHttpServer()).get('/integrations/bi/metrics').expect(403);
      await supertest(app.getHttpServer()).get('/integrations').expect(403);

      // 2. Accounting-only contract -> 200 on bi/metrics for MANAGER, 403 on shop integrations, 403 for STAFF
      activeModules.mockResolvedValue({ modules: ['accounting'] });
      await supertest(app.getHttpServer()).get('/integrations/bi/metrics').expect(200);
      await supertest(app.getHttpServer()).get('/integrations').expect(403);
      currentUser = { role: Role.STAFF };
      await supertest(app.getHttpServer()).get('/integrations/bi/metrics').expect(403);
      currentUser = { role: Role.MANAGER };

      // 3. Shop-only contract -> 403 on bi/metrics, 200 on integrations
      activeModules.mockResolvedValue({ modules: ['shop'] });
      await supertest(app.getHttpServer()).get('/integrations/bi/metrics').expect(403);
      await supertest(app.getHttpServer()).get('/integrations').expect(200);

      // 4. Both accounting + shop -> 200 on both
      activeModules.mockResolvedValue({ modules: ['accounting', 'shop'] });
      await supertest(app.getHttpServer()).get('/integrations/bi/metrics').expect(200);
      await supertest(app.getHttpServer()).get('/integrations').expect(200);
    } finally {
      await app.close();
    }
  }, 15000);

  it('07.09-F10: maps ExportController routes cleanly (inventory.xlsx & kardex.xlsx -> inventory, maintenance.xlsx -> production, unknown -> __unmapped__) with RolesGuard', async () => {
    expect(routeModules('export', 'inventory.xlsx')).toEqual(['inventory']);
    expect(routeModules('export', 'kardex.xlsx')).toEqual(['inventory']);
    expect(routeModules('export', 'maintenance.xlsx')).toEqual(['production']);
    expect(routeModules('export', 'invoices.xlsx')).toEqual(['sales']);
    expect(routeModules('export', 'vouchers.xlsx')).toEqual(['accounting']);
    expect(routeModules('export', 'unknown.xlsx')).toEqual(['__unmapped__']);
    expect(routeModules('studio-agent', 'chat')).toEqual(['production']);
    expect(routeModules('mcp', '')).toEqual(['production']);

    process.env.KARDO_LICENSE_COMPANY_ID = 'customer';
    const activeModules = jest.fn();
    const fakeBuffer = Buffer.from('PK\x03\x04test');
    const exportServiceMock = {
      inventoryXlsx: jest.fn().mockResolvedValue(fakeBuffer),
      maintenanceXlsx: jest.fn().mockResolvedValue(fakeBuffer),
      kardexXlsxWithMeta: jest.fn().mockResolvedValue({
        buffer: fakeBuffer,
        truncated: false,
        limit: 10000,
        sku: 'SKU-1',
      }),
    };
    let currentUser: { role: Role } = { role: Role.MANAGER };

    const moduleRef = await Test.createTestingModule({
      controllers: [ExportController],
      providers: [
        { provide: ExportService, useValue: exportServiceMock },
        { provide: CompaniesService, useValue: { activeModules } },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_GUARD, useClass: LicensedModuleGuard },
      ],
    }).compile();

    const app = moduleRef.createNestApplication();
    app.use((req: any, _res: any, next: () => void) => {
      req.user = currentUser;
      next();
    });
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();

    const validProductId = '11111111-1111-4111-8111-111111111111';

    try {
      // 1. Inventory-only license: inventory.xlsx & kardex.xlsx pass (200), maintenance.xlsx blocked (403)
      activeModules.mockResolvedValue({ modules: ['inventory'] });
      await supertest(app.getHttpServer()).get('/export/inventory.xlsx').expect(200);
      await supertest(app.getHttpServer()).get(`/export/kardex.xlsx?productId=${validProductId}`).expect(200);
      await supertest(app.getHttpServer()).get('/export/maintenance.xlsx').expect(403);

      // 2. Production-only license: maintenance.xlsx passes (200), inventory/kardex blocked (403)
      activeModules.mockResolvedValue({ modules: ['production'] });
      await supertest(app.getHttpServer()).get('/export/maintenance.xlsx').expect(200);
      await supertest(app.getHttpServer()).get('/export/inventory.xlsx').expect(403);
      await supertest(app.getHttpServer()).get(`/export/kardex.xlsx?productId=${validProductId}`).expect(403);

      // 3. Empty or shop-only license: all export routes blocked (403)
      for (const denied of [[], ['shop']]) {
        activeModules.mockResolvedValue({ modules: denied });
        await supertest(app.getHttpServer()).get('/export/inventory.xlsx').expect(403);
        await supertest(app.getHttpServer()).get('/export/maintenance.xlsx').expect(403);
      }

      // 4. Role restriction still holds even with full license
      activeModules.mockResolvedValue({ modules: ['inventory', 'production'] });
      currentUser = { role: Role.STAFF };
      await supertest(app.getHttpServer()).get('/export/inventory.xlsx').expect(403);
      await supertest(app.getHttpServer()).get('/export/maintenance.xlsx').expect(403);
    } finally {
      await app.close();
    }
  }, 15000);
});
