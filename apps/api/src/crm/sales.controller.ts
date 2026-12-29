import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { PrismaService } from '../prisma/prisma.service';
import { ServiceUnavailableException } from '@nestjs/common';
import { CoachInput } from './dto/sales.dto';
import { OpenAiCompatibleProvider } from '../studio-agent/providers/openai.provider';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CrmService } from './crm.service';
import { CrmPermissionGuard } from './crm-permission.guard';
import { CrmPermission } from './crm-permission.decorator';
import {
  CampaignInput,
  ContactInput,
  FinishInput,
  GoalInput,
  InquiryInput,
  MoveInput,
  PipelineInput,
  RuleInput,
  StepInput,
  TaskInput,
  ToggleInput,
} from './dto/sales.dto';

type Actor = {
  userId: string;
  role: string;
  fullName: string;
  permissions?: string[];
};
const manager = (actor: Actor) =>
  ['ADMIN', 'MANAGER'].includes(actor.role) ||
  !!actor.permissions?.includes('*');
function requireManager(actor: Actor) {
  if (!manager(actor))
    throw new ForbiddenException('تنظیمات ویژه مدیر فروش است');
}
function checkField(name: string) {
  if (['__proto__', 'constructor', 'prototype'].includes(name.trim()))
    throw new BadRequestException('نام فیلد مجاز نیست');
}
function stale() {
  throw new ConflictException('اطلاعات تغییر کرده است. صفحه را تازه کنید');
}

@UseGuards(JwtAuthGuard, CrmPermissionGuard)
@CrmPermission('manage')
@Controller('crm/sales')
export class SalesController {
  constructor(
    private db: PrismaService,
    private crm: CrmService,
  ) {}
  @Post('coach')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  async coach(@Body() input: CoachInput, @CurrentUser() actor: Actor) {
    if (input.scope === 'TEAM') requireManager(actor);
    const {
      CRM_AI_BASE_URL: baseUrl,
      CRM_AI_MODEL: model,
      CRM_AI_KEY: apiKey,
    } = process.env;
    if (!baseUrl || !model)
      throw new ServiceUnavailableException('مدل دستیار فروش تنظیم نشده است');
    const context =
      input.scope === 'TEAM'
        ? await this.db.crmLead.groupBy({
            by: ['stage'],
            where: { archivedAt: null },
            _count: true,
            _sum: { estimatedValue: true },
          })
        : await this.db.crmLead.findFirst({
            where: { id: input.leadId, archivedAt: null },
            select: {
              stage: true,
              stageSince: true,
              probability: true,
              nextFollowUp: true,
              expectedCloseDate: true,
              activities: {
                orderBy: { createdAt: 'desc' },
                take: 10,
                select: { activityType: true, createdAt: true },
              },
            },
          });
    if (!context) throw new NotFoundException();
    const provider = new OpenAiCompatibleProvider({ baseUrl, model, apiKey });
    try {
      const reply = await provider.chat({
        system:
          'پاسخ کوتاه فارسی برای مدیر یا کارشناس فروش بنویس. فقط داده‌های ورودی را مبنا قرار بده. مبالغ ریالی و برآوردی هستند. برای اطلاعات مفقود حدس نزن. ریسک، زمان پیگیری، پیشنهاد فروش مکمل یا پیش‌نویس پاسخ را متناسب با سوال ارائه کن. اقدامی انجام نمی‌دهی.',
        tools: [],
        signal: AbortSignal.timeout(25000),
        messages: [
          {
            role: 'user',
            content: JSON.stringify({
              today: new Date(),
              context,
              question: input.question,
            }),
          },
        ],
      });
      if (!reply.text.trim()) throw new Error();
      return { answer: reply.text };
    } catch {
      throw new ServiceUnavailableException('دریافت پاسخ دستیار ممکن نشد');
    }
  }
  private async owner(id: string) {
    const user = (await this.crm.listAssignees()).find((u) => u.id === id);
    if (!user) throw new BadRequestException('مسئول معتبر نیست');
    return user;
  }

  @Get()
  @CrmPermission('view')
  async overview(@CurrentUser() actor: Actor, @Query('period') period: string) {
    if (!/^\d{4}-(0[1-9]|1[012])$/.test(period))
      throw new BadRequestException('ماه نامعتبر است');
    const admin = manager(actor);
    const [pipelines, tasks, rules, goals, campaigns, leads] =
      await Promise.all([
        this.db.crmSalesPipeline.findMany({
          orderBy: { name: 'asc' },
          include: { steps: { orderBy: { createdAt: 'asc' } } },
        }),
        this.db.crmSalesTask.findMany({
          where: {
            lead: { archivedAt: null },
            ...(admin ? {} : { ownerId: actor.userId }),
          },
          orderBy: { dueAt: 'asc' },
        }),
        admin
          ? this.db.crmSalesRule.findMany({ orderBy: { createdAt: 'desc' } })
          : [],
        this.db.crmSalesGoal.findMany({
          where: { period, ...(admin ? {} : { ownerId: actor.userId }) },
        }),
        admin
          ? this.db.crmSalesCampaign.findMany({
              orderBy: { createdAt: 'desc' },
            })
          : [],
        this.db.crmLead.findMany({
          where: { archivedAt: null },
          select: {
            id: true,
            title: true,
            customerId: true,
            contactName: true,
            contactPhone: true,
            stage: true,
            stageSince: true,
            createdAt: true,
            updatedAt: true,
            assignedUserId: true,
            estimatedValue: true,
            probability: true,
            source: true,
            expectedCloseDate: true,
            nextFollowUp: true,
            lostReason: true,
            campaignId: true,
            salesFields: true,
            salesStepId: true,
            salesContacts: true,
            salesHistory: {
              select: { stage: true, enteredAt: true },
              orderBy: { enteredAt: 'asc' },
            },
            activities: {
              where: {
                activityType: { in: ['CALL', 'MEETING', 'MEASUREMENT_VISIT'] },
              },
              select: { createdAt: true, activityType: true },
              orderBy: { createdAt: 'asc' },
            },
          },
          orderBy: { createdAt: 'desc' },
        }),
      ]);
    return {
      admin,
      canEdit:
        admin ||
        actor.role === 'SALES' ||
        actor.permissions?.includes('crm:manage') === true,
      userId: actor.userId,
      pipelines,
      tasks,
      rules,
      goals,
      campaigns,
      leads,
    };
  }

  @Post('leads/:id/tasks')
  async task(
    @Param('id') id: string,
    @Body() input: TaskInput,
    @CurrentUser() actor: Actor,
  ) {
    const owner = await this.owner(input.ownerId);
    return this.db.$transaction(async (tx) => {
      if (!(await tx.crmLead.findFirst({ where: { id, archivedAt: null } })))
        throw new NotFoundException();
      const task = await tx.crmSalesTask.create({
        data: { ...input, dueAt: new Date(input.dueAt), leadId: id },
      });
      await tx.crmLeadActivity.create({
        data: {
          leadId: id,
          title: input.title,
          activityType: 'NOTE',
          description: 'ارجاع به ' + owner.fullName + ' • ' + input.dueAt,
          operatorName: actor.fullName,
        },
      });
      return task;
    });
  }

  @Post('tasks/:id/finish')
  async finish(
    @Param('id') id: string,
    @Body() input: FinishInput,
    @CurrentUser() actor: Actor,
  ) {
    return this.db.$transaction(async (tx) => {
      const task = await tx.crmSalesTask.findUnique({ where: { id } });
      if (!task) throw new NotFoundException();
      if (!manager(actor) && task.ownerId !== actor.userId)
        throw new ForbiddenException();
      const now = new Date();
      const saved = await tx.crmSalesTask.updateMany({
        where: {
          id,
          updatedAt: new Date(input.updatedAt),
          doneAt: null,
          lead: { archivedAt: null },
        },
        data: { doneAt: now, result: input.result },
      });
      if (!saved.count) return stale();
      const {
        leadId,
        title,
        ownerId,
        priority,
        duration,
        repeatDays,
        remindMinutes,
      } = task;
      await tx.crmLeadActivity.create({
        data: {
          leadId,
          title,
          operatorName: actor.fullName,
          description: input.result,
          activityType: 'NOTE',
        },
      });
      if (repeatDays) {
        const span = repeatDays * 86400000;
        const dueAt = new Date(
          task.dueAt.getTime() +
            span *
              Math.max(
                1,
                Math.floor((now.getTime() - task.dueAt.getTime()) / span) + 1,
              ),
        );
        await tx.crmSalesTask.create({
          data: {
            leadId,
            title,
            ownerId,
            priority,
            duration,
            repeatDays,
            remindMinutes,
            dueAt,
            origin: 'repeat:' + id,
          },
        });
      }
      return saved;
    });
  }

  @Post('leads/:id/contacts')
  async contact(@Param('id') leadId: string, @Body() input: ContactInput) {
    if (
      !(await this.db.crmLead.findFirst({
        where: { id: leadId, archivedAt: null },
      }))
    )
      throw new NotFoundException();
    const phone = input.phone.replace(/^(?:\+98|0098)9/, '09');
    const created = await this.db.crmSalesContact.createMany({
      data: [{ ...input, phone, leadId }],
      skipDuplicates: true,
    });
    if (!created.count)
      throw new ConflictException('شماره قبلا برای این فرصت ثبت شده است');
    return created;
  }

  @Post('pipelines')
  pipeline(@Body() input: PipelineInput, @CurrentUser() actor: Actor) {
    requireManager(actor);
    return this.db.crmSalesPipeline.create({
      data: { name: input.name.trim() },
    });
  }

  @Post('pipelines/:id/steps')
  step(
    @Param('id') pipelineId: string,
    @Body() input: StepInput,
    @CurrentUser() actor: Actor,
  ) {
    requireManager(actor);
    checkField(input.requiredField);
    return this.db.crmSalesStep.create({
      data: {
        ...input,
        name: input.name.trim(),
        requiredField: input.requiredField.trim(),
        pipelineId,
      },
    });
  }

  @Post('leads/:id/move')
  move(
    @Param('id') id: string,
    @Body() input: MoveInput,
    @CurrentUser() actor: Actor,
  ) {
    return this.db.$transaction(async (tx) => {
      const step = await tx.crmSalesStep.findUnique({
        where: { id: input.stepId },
      });
      const lead = await tx.crmLead.findFirst({
        where: { id, archivedAt: null },
      });
      if (!step || !lead) throw new NotFoundException();
      if (step.requiredField && !input.value.trim())
        throw new BadRequestException('فیلد مرحله الزامی است');
      if (step.stage === 'LOST' && !input.reason.trim())
        throw new BadRequestException('دلیل باخت الزامی است');
      const fields = lead.salesFields as Record<string, string> | null;
      const saved = await tx.crmLead.updateMany({
        where: { id, archivedAt: null, updatedAt: new Date(input.updatedAt) },
        data: {
          stage: step.stage,
          salesStepId: step.id,
          probability:
            step.stage === 'WON'
              ? 100
              : step.stage === 'LOST'
                ? 0
                : step.probability,
          lostReason: step.stage === 'LOST' ? input.reason.trim() : null,
          ...(step.requiredField
            ? {
                salesFields: {
                  ...fields,
                  [step.requiredField]: input.value.trim(),
                },
              }
            : {}),
        },
      });
      if (!saved.count) return stale();
      await tx.crmLeadActivity.create({
        data: {
          leadId: id,
          activityType: 'STATUS_CHANGE',
          title: step.name,
          operatorName: actor.fullName,
          description: lead.stage + ' → ' + step.stage,
        },
      });
      return saved;
    });
  }

  @Post('goals')
  async goal(@Body() data: GoalInput, @CurrentUser() actor: Actor) {
    requireManager(actor);
    await this.owner(data.ownerId);
    const { period, ownerId } = data;
    return this.db.crmSalesGoal.upsert({
      where: { period_ownerId: { period, ownerId } },
      create: data,
      update: data,
    });
  }

  @Post('rules')
  async rule(@Body() input: RuleInput, @CurrentUser() actor: Actor) {
    requireManager(actor);
    if (input.ownerId || input.action === 'ASSIGN')
      await this.owner(input.ownerId || '');
    return this.db.crmSalesRule.create({
      data: { ...input, ownerId: input.ownerId || null },
    });
  }

  @Post('rules/:id')
  toggle(
    @Param('id') id: string,
    @Body() input: ToggleInput,
    @CurrentUser() actor: Actor,
  ) {
    requireManager(actor);
    return this.db.crmSalesRule.update({
      where: { id },
      data: {
        active: input.active,
        createdAt: input.active ? new Date() : undefined,
      },
    });
  }

  @Post('campaigns')
  campaign(@Body() input: CampaignInput, @CurrentUser() actor: Actor) {
    requireManager(actor);
    checkField(input.field);
    return this.db.crmSalesCampaign.create({
      data: { ...input, name: input.name.trim(), field: input.field.trim() },
    });
  }
  @Post('campaigns/:id')
  campaignState(
    @Param('id') id: string,
    @Body() input: ToggleInput,
    @CurrentUser() actor: Actor,
  ) {
    requireManager(actor);
    return this.db.crmSalesCampaign.update({ where: { id }, data: input });
  }
}

@Controller('crm/inquiry')
@UseGuards(ThrottlerGuard)
export class CampaignController {
  constructor(private db: PrismaService) {}
  @Public()
  @Get(':id')
  async form(@Param('id') id: string) {
    const form = await this.db.crmSalesCampaign.findFirst({
      where: { id, active: true },
      select: { name: true, field: true },
    });
    if (!form) throw new NotFoundException();
    return form;
  }
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post(':id')
  async submit(@Param('id') campaignId: string, @Body() input: InquiryInput) {
    const form = await this.form(campaignId);
    if (form.field && !input.answer.trim())
      throw new BadRequestException('پاسخ را وارد کنید');
    await this.db.$transaction(async (tx) => {
      const contactPhone = input.phone;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${campaignId}),hashtext(${contactPhone}))`;
      if (
        await tx.crmLead.findFirst({
          where: { campaignId, contactPhone, archivedAt: null },
        })
      )
        return;
      await tx.crmLead.create({
        data: {
          campaignId,
          contactPhone,
          contactName: input.name.trim(),
          title: form.name,
          source: 'CAMPAIGN',
          ...(form.field
            ? { salesFields: { [form.field]: input.answer.trim() } }
            : {}),
          activities: {
            create: {
              title: form.name,
              activityType: 'NOTE',
              operatorName: 'فرم درخواست تماس',
            },
          },
        },
      });
    });
    return { ok: true };
  }
}
