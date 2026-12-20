import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AfterSalesService } from './after-sales.service';

@Injectable()
export class AfterSalesSchedulerService {
  private readonly logger = new Logger(AfterSalesSchedulerService.name);
  private running = false;

  constructor(private readonly afterSales: AfterSalesService) {}

  @Cron(CronExpression.EVERY_DAY_AT_9AM)
  async handleDailyAfterSalesScan() {
    if (this.running) return;
    this.running = true;
    try {
      const res = await this.afterSales.scanAndGenerateAutoFollowUps();
      if (res.createdInstallScheduling > 0 || res.createdDormantReactivation > 0) {
        this.logger.log(
          `Daily after-sales scan created ${res.createdInstallScheduling} install scheduling & ${res.createdDormantReactivation} dormant reactivation follow-ups.`,
        );
      }
    } catch (err: any) {
      this.logger.error(
        `Daily after-sales scan failed: ${err?.message || err}`,
      );
    } finally {
      this.running = false;
    }
  }
}
