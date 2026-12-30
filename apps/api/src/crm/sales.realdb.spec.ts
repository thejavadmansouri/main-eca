import { PrismaService } from '../prisma/prisma.service';
import { SalesController, CampaignController } from './sales.controller';
import { CrmService } from './crm.service';
import { SalesAutomation } from './sales-automation';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const url = process.env.CRM_DISPOSABLE_TEST_URL;
(url?.match(/^postgresql:\/\/crmtest@127\.0\.0\.1:\d+\/crm_disposable$/)
  ? describe
  : describe.skip)('sales workspace on disposable PostgreSQL', () => {
  const key = randomUUID();
  let db: PrismaService;
  let sales: SalesController;
  let campaign: CampaignController;
  let automation: SalesAutomation;
  const actor = { role: 'ADMIN', fullName: 'Test', userId: key };
  beforeAll(async () => {
    db = new PrismaClient({ datasourceUrl: url }) as PrismaService;
    sales = new SalesController(db, new CrmService(db));
    campaign = new CampaignController(db);
    automation = new SalesAutomation(db, new CrmService(db));
    await db.user.create({
      data: {
        id: key,
        role: 'SALES',
        username: key,
        fullName: 'Test',
        password: 'disabled',
      },
    });
  });
  afterAll(async () => {
    await db?.$disconnect();
  });
  it('deduplicates campaign entries, schedules once and prevents stale writes', async () => {
    const rule = await sales.rule(
      { title: 'call', stage: 'LEAD', action: 'ROTATE', delayHours: 0 },
      actor,
    );
    const form = await sales.campaign(
      { name: key, field: 'City', cost: 120 },
      actor,
    );
    const request = { name: 'Test', phone: '09121234567', answer: 'Tehran' };
    await Promise.all([
      campaign.submit(form.id, request),
      campaign.submit(form.id, request),
    ]);
    expect(await db.crmLead.count({ where: { campaignId: form.id } })).toBe(1);
    await automation.scan();
    await automation.scan();
    const lead = await db.crmLead.findFirstOrThrow({
      where: { campaignId: form.id },
      include: { salesTasks: true },
    });
    expect(lead.salesTasks).toHaveLength(1);
    expect(lead.assignedUserId).toBeTruthy();
    await sales.toggle(rule.id, { active: false }, actor);
    const pipeline = await sales.pipeline({ name: key }, actor);
    const step = await sales.step(
      pipeline.id,
      {
        name: 'quote',
        stage: 'QUOTATION',
        color: '#ff0011',
        maxDays: 5,
        probability: 45,
        requiredField: 'price',
      },
      actor,
    );
    const move = {
      stepId: step.id,
      updatedAt: lead.updatedAt.toISOString(),
      value: '',
      reason: '',
    };
    await expect(sales.move(lead.id, move, actor)).rejects.toThrow();
    const callRule = await sales.rule(
      { title: 'quote follow-up', stage: 'QUOTATION', action: 'NO_CALL', delayHours: 0 },
      actor,
    );
    await db.crmLeadActivity.create({
      data: {
        leadId: lead.id, title: 'call before quote', activityType: 'CALL',
        createdAt: new Date(Date.now() - 60000),
      },
    });
    await sales.move(lead.id, { ...move, value: '20' }, actor);
    const afterMove = new Date(Date.now() + 1000);
    await automation.scan(afterMove);
    await automation.scan(afterMove);
    expect(await db.crmSalesTask.count({
      where: { leadId: lead.id, title: 'quote follow-up' },
    })).toBe(1);
    await sales.toggle(callRule.id, { active: false }, actor);
    const task = await sales.task(
      lead.id,
      {
        title: 'visit',
        ownerId: key,
        duration: 30,
        repeatDays: 1,
        remindMinutes: 15,
        priority: 'HIGH',
        dueAt: new Date().toISOString(),
      },
      actor,
    );
    const close = { result: 'ok', updatedAt: task.updatedAt.toISOString() };
    const results = await Promise.allSettled([
      sales.finish(task.id, close, actor),
      sales.finish(task.id, close, actor),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      await db.crmSalesTask.count({ where: { origin: 'repeat:' + task.id } }),
    ).toBe(1);
    const noCall = await sales.rule(
      {
        title: 'do not schedule',
        stage: 'WON',
        action: 'NO_CALL',
        delayHours: 0,
      },
      actor,
    );
    await new CrmService(db).updateLeadStage(lead.id, { stage: 'WON' });
    await db.crmLeadActivity.create({
      data: {
        leadId: lead.id,
        title: 'current call',
        activityType: 'CALL',
        createdAt: new Date(Date.now() + 100),
      },
    });
    await automation.scan(new Date(Date.now() + 1000));
    expect(
      await db.crmSalesTask.count({
        where: { leadId: lead.id, title: 'do not schedule' },
      }),
    ).toBe(0);
    await sales.toggle(noCall.id, { active: false }, actor);
    const overview = await sales.overview(actor, '2026-12');
    const row = overview.leads.find((item) => item.id === lead.id)!;
    expect(row.salesStepId).toBeNull();
    expect(row.salesFields).toEqual({ City: 'Tehran', price: '20' });
    expect(row.salesHistory.map((h) => h.stage)).toEqual([
      'LEAD',
      'QUOTATION',
      'WON',
    ]);
    await expect(
      sales.move(lead.id, { ...move, value: '2' }, actor),
    ).rejects.toThrow();
    await sales.campaignState(form.id, { active: false }, actor);
    await expect(campaign.submit(form.id, request)).rejects.toThrow();
  }, 30000);
});
