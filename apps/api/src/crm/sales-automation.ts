import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { CrmService } from './crm.service';

@Injectable()
export class SalesAutomation {
  constructor(
    private db: PrismaService,
    private crm: CrmService,
  ) {}
  private busy = false;
  @Cron('*/5 * * * *')
  async scan(now = new Date()) {
    if (this.busy) return;
    this.busy = true;
    try {
      const rules = await this.db.crmSalesRule.findMany({
        where: { active: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      if (!rules.length) return;
      const users = await this.crm.listAssignees();
      const reps = users
        .filter((user) => user.role === 'SALES')
        .sort((a, b) => a.id.localeCompare(b.id));
      for (const rule of rules) {
        const assign = ['ASSIGN', 'BALANCE', 'ROTATE'].includes(rule.action);
        const cutoff = new Date(now.getTime() - rule.delayHours * 3600000);
        const leads = await this.db.crmLead.findMany({
          where: {
            stage: rule.stage,
            archivedAt: null,
            stageSince: { gte: rule.createdAt, lte: cutoff },
            ...(assign ? { assignedUserId: null } : {}),
            // A call from an earlier stage does not satisfy this rule. The transaction
            // below compares the call timestamp with this specific lead's stageSince.
          },
          select: { id: true, stageSince: true, assignedUserId: true },
          orderBy: [{ stageSince: 'asc' }, { id: 'asc' }],
        });
        if (!leads.length) continue;
        const loads = new Map<string, number>();
        if (rule.action === 'BALANCE') {
          const counts = await this.db.crmLead.groupBy({
            by: ['assignedUserId'],
            where: { archivedAt: null, stage: { notIn: ['WON', 'LOST'] } },
            _count: true,
          });
          for (const row of counts)
            if (row.assignedUserId) loads.set(row.assignedUserId, row._count);
        }
        let cursor =
          rule.action === 'ROTATE'
            ? await this.db.crmSalesTask.count({
                where: { origin: { startsWith: rule.id + ':' } },
              })
            : 0;
        for (const lead of leads) {
          const ownerId =
            rule.action === 'BALANCE'
              ? [...reps].sort(
                  (a, b) => (loads.get(a.id) || 0) - (loads.get(b.id) || 0),
                )[0]?.id
              : rule.action === 'ROTATE'
                ? reps[cursor % reps.length]?.id
                : rule.ownerId || lead.assignedUserId;
          if (!ownerId || !users.some((u) => u.id === ownerId)) continue;
          const origin = [rule.id, lead.id, lead.stageSince!.getTime()].join(
            ':',
          );
          const inserted = await this.db.$transaction(async (tx) => {
            if (
              await tx.crmSalesTask.findUnique({
                where: { origin },
                select: { id: true },
              })
            )
              return false;
            const current = await tx.crmLead.findFirst({
              where: {
                id: lead.id,
                stage: rule.stage,
                stageSince: lead.stageSince,
                assignedUserId: lead.assignedUserId,
                archivedAt: null,
                ...(rule.action === 'NO_CALL'
                  ? {
                      activities: {
                        none: {
                          activityType: 'CALL',
                          createdAt: { gte: lead.stageSince! },
                        },
                      },
                    }
                  : {}),
              },
              select: { id: true },
            });
            if (!current) return false;
            if (assign) {
              const changed = await tx.crmLead.updateMany({
                where: {
                  id: lead.id,
                  assignedUserId: null,
                  archivedAt: null,
                  stageSince: lead.stageSince,
                },
                data: { assignedUserId: ownerId },
              });
              if (!changed.count) return false;
            }
            const created = await tx.crmSalesTask.createMany({
              skipDuplicates: true,
              data: [
                {
                  origin,
                  ownerId,
                  leadId: lead.id,
                  title: rule.title,
                  dueAt: now,
                  duration: 15,
                  priority: 'HIGH',
                },
              ],
            });
            if (created.count)
              await tx.crmLeadActivity.create({
                data: {
                  leadId: lead.id,
                  activityType: 'NOTE',
                  title: rule.title,
                  operatorName: 'اتوماسیون فروش',
                  description:
                    'مسئول: ' + users.find((u) => u.id === ownerId)?.fullName,
                },
              });
            return !!created.count;
          });
          if (inserted) {
            cursor++;
            loads.set(ownerId, (loads.get(ownerId) || 0) + 1);
          }
        }
      }
    } catch (e) {
      new Logger(SalesAutomation.name).error(
        'Sales automation scan failed',
        e instanceof Error ? e.stack : undefined,
      );
    } finally {
      this.busy = false;
    }
  }
}
