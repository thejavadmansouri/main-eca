import { Injectable, NotFoundException, BadRequestException, Logger, Optional } from '@nestjs/common';
import { newDate } from 'date-fns-jalali/newDate';
import * as crypto from 'crypto';
import * as dns from 'dns/promises';
import * as net from 'net';
import { PrismaService } from '../prisma/prisma.service';
import { startOfTehranDay } from '../common/tehran-day';
import {
  WarehouseAccessActor,
  WarehouseAccessService,
} from '../warehouses/warehouse-access.service';
import { CreateWebhookDto, SaveIntegrationDto, TriggerWebhookTestDto } from './dto/integrations.dto';

const SECRET_MASK = '••••••••';

@Injectable()
export class IntegrationsService {
  private readonly logger = new Logger(IntegrationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly warehouseAccess?: WarehouseAccessService,
  ) {}

  private maskSecret(value?: string | null): string | null {
    return value ? SECRET_MASK : null;
  }

  private isMaskedOrBlank(value?: string | null): boolean {
    if (value === undefined || value === null) return true;
    const trimmed = value.trim();
    return trimmed === '' || trimmed === SECRET_MASK || /^[•*]+$/.test(trimmed);
  }

  private maskIntegration<T extends { apiSecret?: string | null }>(row: T) {
    return {
      ...row,
      apiSecret: this.maskSecret(row.apiSecret),
      hasApiSecret: Boolean(row.apiSecret),
    };
  }

  private maskWebhook<T extends { secret?: string | null }>(row: T) {
    return {
      ...row,
      secret: row.secret ? SECRET_MASK : '',
      hasSecret: Boolean(row.secret),
    };
  }

  private isPrivateOrReservedIpv4(ip: string): boolean {
    if (!net.isIPv4(ip)) return true;
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0) return true;
    if (a === 10) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && parts[2] === 0) return true;
    if (a === 192 && b === 0 && parts[2] === 2) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }

  private parseIpv6Hextets(ip: string): number[] | null {
    if (!net.isIPv6(ip)) return null;
    const dblColonParts = ip.split('::');
    if (dblColonParts.length > 2) return null;

    const expandTokens = (tokens: string[]): number[] | null => {
      const out: number[] = [];
      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (token.includes('.')) {
          if (i !== tokens.length - 1 || !net.isIPv4(token)) return null;
          const octets = token.split('.').map(Number);
          out.push(((octets[0] << 8) | octets[1]) & 0xffff);
          out.push(((octets[2] << 8) | octets[3]) & 0xffff);
        } else {
          if (!/^[0-9a-f]{1,4}$/i.test(token)) return null;
          out.push(parseInt(token, 16));
        }
      }
      return out;
    };

    if (dblColonParts.length === 2) {
      const [leftRaw, rightRaw] = dblColonParts;
      const leftTokens = leftRaw ? leftRaw.split(':') : [];
      const rightTokens = rightRaw ? rightRaw.split(':') : [];
      if (rightTokens.length > 0 && leftTokens.some((t) => t.includes('.'))) {
        return null;
      }
      const left = expandTokens(leftTokens);
      const right = expandTokens(rightTokens);
      if (!left || !right) return null;
      const missing = 8 - (left.length + right.length);
      if (missing < 1) return null;
      return [...left, ...Array<number>(missing).fill(0), ...right];
    }

    const tokens = ip.split(':');
    const hextets = expandTokens(tokens);
    if (!hextets || hextets.length !== 8) return null;
    return hextets;
  }

  private hextetsToIpv4(hi: number, lo: number): string {
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }

  private isPrivateOrReservedIp(ip: string): boolean {
    const trimmed = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
    const zoneIdx = trimmed.indexOf('%');
    const clean = zoneIdx >= 0 ? trimmed.slice(0, zoneIdx) : trimmed;

    if (net.isIPv4(clean)) {
      return this.isPrivateOrReservedIpv4(clean);
    }

    const hextets = this.parseIpv6Hextets(clean);
    if (hextets) {
      const firstSixZero =
        hextets[0] === 0 &&
        hextets[1] === 0 &&
        hextets[2] === 0 &&
        hextets[3] === 0 &&
        hextets[4] === 0 &&
        hextets[5] === 0;

      // Unspecified (::) and Loopback (::1)
      if (firstSixZero && hextets[6] === 0 && (hextets[7] === 0 || hextets[7] === 1)) {
        return true;
      }

      // IPv4-compatible IPv6 (::w:z)
      if (firstSixZero) {
        return this.isPrivateOrReservedIpv4(this.hextetsToIpv4(hextets[6], hextets[7]));
      }

      // IPv4-mapped IPv6 (::ffff:w:z)
      if (
        hextets[0] === 0 &&
        hextets[1] === 0 &&
        hextets[2] === 0 &&
        hextets[3] === 0 &&
        hextets[4] === 0 &&
        hextets[5] === 0xffff
      ) {
        return this.isPrivateOrReservedIpv4(this.hextetsToIpv4(hextets[6], hextets[7]));
      }

      // IPv4-translated IPv6 (::ffff:0:w:z)
      if (
        hextets[0] === 0 &&
        hextets[1] === 0 &&
        hextets[2] === 0 &&
        hextets[3] === 0 &&
        hextets[4] === 0xffff &&
        hextets[5] === 0
      ) {
        return this.isPrivateOrReservedIpv4(this.hextetsToIpv4(hextets[6], hextets[7]));
      }

      // NAT64 well-known prefix (64:ff9b::w:z)
      if (
        hextets[0] === 0x0064 &&
        hextets[1] === 0xff9b &&
        hextets[2] === 0 &&
        hextets[3] === 0 &&
        hextets[4] === 0 &&
        hextets[5] === 0
      ) {
        return this.isPrivateOrReservedIpv4(this.hextetsToIpv4(hextets[6], hextets[7]));
      }

      // NAT64 local-use prefix (64:ff9b:1::/48)
      if (hextets[0] === 0x0064 && hextets[1] === 0xff9b && hextets[2] === 1) {
        return true;
      }

      // 6to4 (2002::/16) embedded IPv4
      if (
        hextets[0] === 0x2002 &&
        this.isPrivateOrReservedIpv4(this.hextetsToIpv4(hextets[1], hextets[2]))
      ) {
        return true;
      }

      // Unique Local Address (fc00::/7)
      if ((hextets[0] & 0xfe00) === 0xfc00) return true;

      // Link-Local (fe80::/10) and deprecated Site-Local (fec0::/10)
      if ((hextets[0] & 0xffc0) === 0xfe80) return true;
      if ((hextets[0] & 0xffc0) === 0xfec0) return true;

      // Multicast (ff00::/8)
      if ((hextets[0] & 0xff00) === 0xff00) return true;

      return false;
    }

    return true;
  }

  private async assertSafeOutboundUrl(rawUrl: string, resolveDns: boolean): Promise<URL> {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new BadRequestException('آدرس اینترنتی نامعتبر است.');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new BadRequestException('فقط پروتکل‌های http و https مجاز هستند.');
    }

    const hostname = parsed.hostname
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
      .replace(/\.+$/, '');
    if (!hostname) {
      throw new BadRequestException('نام میزبان در آدرس نامعتبر است.');
    }

    const allowPrivate = process.env.ALLOW_PRIVATE_INTEGRATION_URLS === 'true';
    if (!allowPrivate) {
      if (
        hostname === 'localhost' ||
        hostname.endsWith('.localhost') ||
        hostname.endsWith('.local') ||
        hostname.endsWith('.internal') ||
        hostname.endsWith('.arpa')
      ) {
        throw new BadRequestException('دسترسی به آدرس‌های محلی و داخلی مجاز نیست.');
      }

      if (net.isIP(hostname)) {
        if (this.isPrivateOrReservedIp(hostname)) {
          throw new BadRequestException('دسترسی به آدرس‌های IP خصوصی یا رزروشده مجاز نیست.');
        }
      } else if (resolveDns) {
        const records = await dns.lookup(hostname, { all: true }).catch(() => null);
        if (!records || records.length === 0) {
          throw new BadRequestException('امکان بررسی آدرس DNS دامنه وجود ندارد.');
        }
        if (records.some((r) => !r.address || this.isPrivateOrReservedIp(r.address))) {
          throw new BadRequestException('دامنه به آدرس IP خصوصی یا غیرمجاز متصل می‌شود.');
        }
      }
    }

    return parsed;
  }

  // ───────────────────────── یکپارچه‌سازی‌های خارجی (WooCommerce, مودیان) ─────────────────────────
  async getIntegrations() {
    const rows = await this.prisma.integrationConfig.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.maskIntegration(row));
  }

  async saveIntegration(dto: SaveIntegrationDto) {
    await this.assertSafeOutboundUrl(dto.apiUrl, false);

    const existing = await this.prisma.integrationConfig.findFirst({
      where: { type: dto.type, apiUrl: dto.apiUrl },
    });

    if (existing) {
      const nextSecret = this.isMaskedOrBlank(dto.apiSecret)
        ? existing.apiSecret
        : dto.apiSecret;

      const updated = await this.prisma.integrationConfig.update({
        where: { id: existing.id },
        data: {
          name: dto.name,
          apiKey: dto.apiKey,
          apiSecret: nextSecret,
          syncInventory: dto.syncInventory ?? true,
          syncPrices: dto.syncPrices ?? true,
          autoCreateInvoice: dto.autoCreateInvoice ?? true,
          isActive: dto.isActive ?? true,
          status: 'CONNECTED',
        },
      });
      return this.maskIntegration(updated);
    }

    const created = await this.prisma.integrationConfig.create({
      data: {
        type: dto.type,
        name: dto.name,
        apiUrl: dto.apiUrl,
        apiKey: dto.apiKey,
        apiSecret: this.isMaskedOrBlank(dto.apiSecret) ? null : dto.apiSecret,
        syncInventory: dto.syncInventory ?? true,
        syncPrices: dto.syncPrices ?? true,
        autoCreateInvoice: dto.autoCreateInvoice ?? true,
        isActive: dto.isActive ?? true,
        status: 'CONNECTED',
      },
    });
    return this.maskIntegration(created);
  }

  async syncWooCommerce(integrationId: string) {
    const config = await this.prisma.integrationConfig.findUnique({ where: { id: integrationId } });
    if (!config) throw new NotFoundException('پیکربندی اتصال یافت نشد.');

    const safeUrl = await this.assertSafeOutboundUrl(config.apiUrl, true);
    const baseUrl = safeUrl.toString().replace(/\/+$/, '');

    // دریافت کالاهای فعال کاردو ERP
    const products = await this.prisma.product.findMany({
      where: { isActive: true },
      include: {
        prices: { take: 1, orderBy: { createdAt: 'desc' } },
        inventories: { select: { quantity: true } },
      },
      take: 100,
    });

    const authHeader =
      'Basic ' +
      Buffer.from(`${config.apiKey ?? ''}:${config.apiSecret ?? ''}`).toString('base64');

    try {
      let res: Response;
      if (products.length > 0) {
        const updatePayload = products.map((p) => {
          const item: Record<string, unknown> = {
            sku: p.sku,
            name: p.name,
          };
          if (config.syncPrices && p.prices?.[0]?.salePrice != null) {
            item.regular_price = String(p.prices[0].salePrice);
          }
          if (config.syncInventory && Array.isArray(p.inventories)) {
            const totalQty = p.inventories.reduce((sum, inv) => sum + (inv.quantity || 0), 0);
            item.manage_stock = true;
            item.stock_quantity = totalQty;
          }
          return item;
        });

        res = await fetch(`${baseUrl}/wp-json/wc/v3/products/batch`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: authHeader,
          },
          body: JSON.stringify({ update: updatePayload }),
          redirect: 'error',
          signal: AbortSignal.timeout(15_000),
        });
      } else {
        res = await fetch(`${baseUrl}/wp-json/wc/v3/products?per_page=1`, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: authHeader,
          },
          redirect: 'error',
          signal: AbortSignal.timeout(15_000),
        });
      }

      if (!res.ok) {
        const errText = (await res.text().catch(() => '')).slice(0, 500);
        throw new Error(`HTTP ${res.status}${errText ? `: ${errText}` : ''}`);
      }
    } catch (err: any) {
      const errMessage = (err?.message || 'خطا در برقراری ارتباط با فروشگاه ووکامرس').slice(0, 500);
      await this.prisma.integrationConfig.update({
        where: { id: integrationId },
        data: {
          status: 'ERROR',
          lastError: errMessage,
        },
      });
      throw new BadRequestException(`همگام‌سازی ناموفق بود: ${errMessage}`);
    }

    // ثبت تاریخچه و زمان همگام‌سازی
    const syncTime = new Date();
    await this.prisma.integrationConfig.update({
      where: { id: integrationId },
      data: {
        lastSyncAt: syncTime,
        status: 'CONNECTED',
        lastError: null,
      },
    });

    return {
      syncedProductsCount: products.length,
      syncedAt: syncTime,
      status: 'SUCCESS',
      message: `${products.length} قلم کالا با موفقیت با فروشگاه اینترنتی ووکامرس همگام‌سازی شد.`,
    };
  }

  // ───────────────────────── وب‌هوک‌ها و رویدادهای سیستمی (Webhooks Engine) ─────────────────────────
  async getWebhooks() {
    const rows = await this.prisma.webhookEndpoint.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { logs: true } },
      },
    });
    return rows.map((row) => this.maskWebhook(row));
  }

  async createWebhook(dto: CreateWebhookDto) {
    await this.assertSafeOutboundUrl(dto.targetUrl, false);

    const created = await this.prisma.webhookEndpoint.create({
      data: {
        name: dto.name,
        targetUrl: dto.targetUrl,
        secret: dto.secret || crypto.randomBytes(24).toString('hex'),
        events: dto.events || ['invoice.created', 'payment.received'],
        isActive: true,
      },
    });
    return this.maskWebhook(created);
  }

  async getWebhookLogs(endpointId?: string) {
    const where: any = {};
    if (endpointId) where.endpointId = endpointId;
    return this.prisma.webhookLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { endpoint: { select: { name: true, targetUrl: true } } },
    });
  }

  private async deliverToEndpoint(
    ep: { id: string; targetUrl: string; secret: string },
    event: string,
    payload: any,
  ) {
    const startTime = Date.now();
    const stringifiedPayload = JSON.stringify({
      event,
      timestamp: new Date().toISOString(),
      data: payload,
    });

    // محاسبه امضای رمزنگاری‌شده با HMAC-SHA256
    const signature = crypto
      .createHmac('sha256', ep.secret)
      .update(stringifiedPayload)
      .digest('hex');

    let statusCode = 0;
    let responseBody = '';
    let isSuccess = false;

    try {
      const safeUrl = await this.assertSafeOutboundUrl(ep.targetUrl, true);
      const res = await fetch(safeUrl.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Kardo-Event': event,
          'X-Kardo-Signature': signature,
        },
        body: stringifiedPayload,
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      statusCode = res.status;
      isSuccess = res.ok;
      const bodyText = await res.text().catch(() => '');
      responseBody = (bodyText || `HTTP ${res.status}`).slice(0, 1000);
    } catch (err: any) {
      statusCode = err instanceof BadRequestException ? 400 : 0;
      responseBody = (err?.message || 'Webhook delivery failed').slice(0, 1000);
      isSuccess = false;
      this.logger.warn(`Webhook delivery failed for endpoint ${ep.id}: ${responseBody}`);
    }

    const durationMs = Date.now() - startTime;

    return this.prisma.webhookLog.create({
      data: {
        endpointId: ep.id,
        event,
        payload,
        statusCode,
        responseBody,
        durationMs,
        isSuccess,
      },
    });
  }

  /**
   * ارسال رویداد به مقصدهای فعال با امضای دیجیتال HMAC-SHA256
   */
  async dispatchWebhook(event: string, payload: any) {
    const endpoints = await this.prisma.webhookEndpoint.findMany({
      where: {
        isActive: true,
        events: { has: event },
      },
    });

    const results = [];
    for (const ep of endpoints) {
      const log = await this.deliverToEndpoint(ep, event, payload);
      results.push(log);
    }

    return results;
  }

  async triggerWebhookTest(dto: TriggerWebhookTestDto) {
    const ep = await this.prisma.webhookEndpoint.findUnique({ where: { id: dto.endpointId } });
    if (!ep) throw new NotFoundException('وب‌هوک یافت نشد.');

    const payload = dto.payload || {
      testMessage: 'این یک تست ارسال رویداد آزمایشی از کاردو ERP است.',
      triggeredAt: new Date().toISOString(),
    };

    const log = await this.deliverToEndpoint(ep, dto.event, payload);
    return [log];
  }

  private getJalaliMonthUtcBounds(year: number, month: number) {
    const start = newDate(year, month - 1, 1);
    const ny = month === 12 ? year + 1 : year;
    const nm = month === 12 ? 1 : month + 1;
    const end = newDate(ny, nm - 1, 1);
    const startMs = startOfTehranDay(
      new Date(Date.UTC(start.getFullYear(), start.getMonth(), start.getDate(), 12, 0, 0)),
    ).getTime();
    const endMs = startOfTehranDay(
      new Date(Date.UTC(end.getFullYear(), end.getMonth(), end.getDate(), 12, 0, 0)),
    ).getTime();
    const monthDays = Math.max(1, Math.round((endMs - startMs) / 86_400_000));
    return { startMs, endMs, monthDays };
  }

  // ───────────────────────── داشبورد هوش تجاری و تصمیم‌گیری مدیریتی (Executive BI) ─────────────────────────
  async getBiExecutiveMetrics(
    query?: { startDate?: string; endDate?: string },
    actor?: WarehouseAccessActor | null,
  ) {
    const parsedStart = query?.startDate ? new Date(query.startDate) : null;
    const parsedEnd = query?.endDate ? new Date(query.endDate) : null;
    const hasRange =
      parsedStart !== null &&
      parsedEnd !== null &&
      !Number.isNaN(parsedStart.getTime()) &&
      !Number.isNaN(parsedEnd.getTime()) &&
      parsedStart.getTime() <= parsedEnd.getTime();
    const dateFilter = hasRange
      ? { gte: parsedStart, lte: parsedEnd }
      : undefined;

    // ۱. فروش ناخالص، مرجوعی، فروش خالص و سود واقعی هم‌تراز با گزارش periodic-profit
    const invoices = await this.prisma.saleInvoice.findMany({
      where: {
        status: { not: 'CANCELLED' },
        ...(dateFilter ? { createdAt: dateFilter } : {}),
      },
      select: {
        subtotal: true,
        discount: true,
        financeCharge: true,
        total: true,
        profit: true,
        customerId: true,
        createdAt: true,
      },
    });

    const financeCharge = invoices.reduce(
      (sum, inv: any) => sum + Number(inv.financeCharge ?? 0),
      0,
    );
    const grossGoodsRevenue = invoices.reduce((sum, inv: any) => {
      if (inv.subtotal !== undefined && inv.discount !== undefined) {
        return sum + (Number(inv.subtotal) - Number(inv.discount));
      }
      return sum + Math.max(0, Number(inv.total || 0) - Number(inv.financeCharge ?? 0));
    }, 0);
    const grossRevenue = grossGoodsRevenue + financeCharge;

    let returnsAmount = 0;
    if (typeof (this.prisma as any).saleReturn?.aggregate === 'function') {
      const retAgg = await (this.prisma as any).saleReturn.aggregate({
        where: dateFilter ? { createdAt: dateFilter } : undefined,
        _sum: { refundAmount: true },
      });
      returnsAmount = Number(retAgg?._sum?.refundAmount ?? 0);
    }

    const totalRevenue = grossRevenue - returnsAmount;
    const goodsRevenue = Math.max(0, grossGoodsRevenue - returnsAmount);
    const invoiceCount = invoices.length;
    const averageOrderValue =
      invoiceCount > 0 ? Math.round(grossRevenue / invoiceCount) : 0;

    // ۲. سود واقعی ثبت‌شده روی فاکتورها (هم‌تعریف با periodic-profit)
    const costedInvoices = (invoices as any[]).filter(
      (inv) => inv.profit !== null && inv.profit !== undefined,
    );
    const costedGoodsRevenue = costedInvoices.reduce((sum, inv: any) => {
      if (inv.subtotal !== undefined && inv.discount !== undefined) {
        return sum + (Number(inv.subtotal) - Number(inv.discount));
      }
      return sum + Math.max(0, Number(inv.total || 0) - Number(inv.financeCharge ?? 0));
    }, 0);
    const grossProfit = costedInvoices.reduce(
      (sum, inv: any) => sum + Number(inv.profit ?? 0),
      0,
    );
    const totalProfit = grossProfit + financeCharge;
    const costOfGoodsSold = Math.max(0, costedGoodsRevenue - grossProfit);
    const grossProfitMargin =
      costedGoodsRevenue > 0
        ? Number(((grossProfit / costedGoodsRevenue) * 100).toFixed(2))
        : null;

    // ۳. نرخ بازگشت واقعی مشتریان از تاریخچه فاکتورها
    const customerCounts = new Map<string, number>();
    for (const inv of invoices as any[]) {
      if (!inv.customerId) continue;
      customerCounts.set(
        inv.customerId,
        (customerCounts.get(inv.customerId) ?? 0) + 1,
      );
    }
    let customerRetentionRate: number | null = null;
    if (customerCounts.size > 0) {
      if (hasRange && typeof (this.prisma.saleInvoice as any).groupBy === 'function') {
        const custIds = [...customerCounts.keys()];
        const totalByCustomer = await (this.prisma.saleInvoice as any).groupBy({
          by: ['customerId'],
          where: {
            customerId: { in: custIds },
            status: { not: 'CANCELLED' },
          },
          _count: { _all: true },
        });
        const returningCount = (totalByCustomer as Array<{ customerId: string | null; _count: { _all: number } }>).filter(
          (row) => (row._count?._all ?? 0) >= 2,
        ).length;
        customerRetentionRate = Number(
          ((returningCount / customerCounts.size) * 100).toFixed(1),
        );
      } else {
        const returningCount = [...customerCounts.values()].filter(
          (c) => c >= 2,
        ).length;
        customerRetentionRate = Number(
          ((returningCount / customerCounts.size) * 100).toFixed(1),
        );
      }
    }

    // ۴. کالاها و نرخ واقعی گردش سالانه موجودی
    const productsCount = await this.prisma.product.count({
      where: { isActive: true, deletedAt: null },
    });
    const categoriesCount = await this.prisma.category.count();

    const allowedWarehouseIds = this.warehouseAccess
      ? await this.warehouseAccess.resolveAllowedWarehouseIds(actor)
      : null;

    let inventoryCostValue = 0;
    if (allowedWarehouseIds !== null && allowedWarehouseIds.length === 0) {
      inventoryCostValue = 0;
    } else if (typeof (this.prisma as any).$queryRaw === 'function') {
      const valRows =
        allowedWarehouseIds !== null
          ? await (this.prisma as any).$queryRaw<
              Array<{ totalValue: number | bigint | null }>
            >`
              WITH latest_price AS (
                SELECT DISTINCT ON (pp."productId")
                       pp."productId",
                       COALESCE(pp."purchasePrice", 0) AS "purchasePrice"
                FROM "ProductPrice" pp
                ORDER BY pp."productId", pp."createdAt" DESC
              )
              SELECT COALESCE(SUM(GREATEST(i."quantity", 0) * COALESCE(lp."purchasePrice", 0)), 0) AS "totalValue"
              FROM "Inventory" i
              JOIN "Product" p ON p."id" = i."productId"
              JOIN "Location" l ON l."id" = i."locationId"
              LEFT JOIN latest_price lp ON lp."productId" = p."id"
              WHERE p."isActive" = true AND p."deletedAt" IS NULL
                AND l."warehouseId" = ANY(${allowedWarehouseIds}::text[])
            `
          : await (this.prisma as any).$queryRaw<
              Array<{ totalValue: number | bigint | null }>
            >`
              WITH latest_price AS (
                SELECT DISTINCT ON (pp."productId")
                       pp."productId",
                       COALESCE(pp."purchasePrice", 0) AS "purchasePrice"
                FROM "ProductPrice" pp
                ORDER BY pp."productId", pp."createdAt" DESC
              )
              SELECT COALESCE(SUM(GREATEST(i."quantity", 0) * COALESCE(lp."purchasePrice", 0)), 0) AS "totalValue"
              FROM "Inventory" i
              JOIN "Product" p ON p."id" = i."productId"
              LEFT JOIN latest_price lp ON lp."productId" = p."id"
              WHERE p."isActive" = true AND p."deletedAt" IS NULL
            `;
      inventoryCostValue = Number(valRows?.[0]?.totalValue ?? 0);
    }

    let inventoryTurnoverRatio: number | null = null;
    if (inventoryCostValue > 0 && costOfGoodsSold > 0) {
      const rangeDays = hasRange
        ? Math.max(
            1,
            Math.round(
              (parsedEnd!.getTime() - parsedStart!.getTime()) / 86_400_000,
            ),
          )
        : 365;
      inventoryTurnoverRatio = Number(
        ((costOfGoodsSold / inventoryCostValue) * (365 / rangeDays)).toFixed(2),
      );
    }

    // ۵. سفارشات تولید و نرخ تحقق (بدون احتساب سفارشات لغوشده)
    const prodWhere = dateFilter ? { createdAt: dateFilter } : undefined;
    const prodOrdersCount = await this.prisma.productionOrder.count({
      where: { status: { not: 'CANCELLED' }, ...(prodWhere ?? {}) },
    });
    const completedProdOrders = await this.prisma.productionOrder.count({
      where: { status: 'COMPLETED', ...(prodWhere ?? {}) },
    });
    const productionFulfillmentRate =
      prodOrdersCount > 0
        ? Math.round((completedProdOrders / prodOrdersCount) * 100)
        : null;

    // ۶. تعمیرگاه: حذف پرونده‌های لغوشده + تفکیک درآمد تحقق‌یافته (تحویل‌شده) از برآورد
    const repairOrdersCount = await this.prisma.repairOrder.count({
      where: {
        status: { not: 'CANCELLED' },
        ...(dateFilter ? { receivedAt: dateFilter } : {}),
      },
    });
    const repairCompletedCount = await this.prisma.repairOrder.count({
      where: {
        status: 'DELIVERED',
        ...(dateFilter ? { deliveredAt: dateFilter } : {}),
      },
    });
    const repairRevenue =
      (
        await this.prisma.repairOrder.aggregate({
          where: {
            status: 'DELIVERED',
            ...(dateFilter ? { deliveredAt: dateFilter } : {}),
          },
          _sum: { totalAmount: true },
        })
      )._sum.totalAmount || 0;
    const repairEstimatedRevenue =
      (
        await this.prisma.repairOrder.aggregate({
          where: {
            status: { notIn: ['DELIVERED', 'CANCELLED'] },
            ...(dateFilter ? { receivedAt: dateFilter } : {}),
          },
          _sum: { totalAmount: true },
        })
      )._sum.totalAmount || 0;

    // ۷. هزینه حقوق متناسب با بازه زمانی (تسهیم خودکار برای بازه‌های هفتگی یا جزئی)
    let registeredExpense = 0;
    let periodExpense = 0;
    let calculatedDays = 0;
    let isProrated = false;

    if (
      hasRange &&
      typeof (this.prisma.payrollPeriod as any).findMany === 'function'
    ) {
      const periods = (await this.prisma.payrollPeriod.findMany({
        select: { year: true, month: true, totalGrossPay: true },
      })) as Array<{ year: number; month: number; totalGrossPay: number }>;

      const reqStartMs = parsedStart!.getTime();
      const reqEndMs = parsedEnd!.getTime();

      for (const p of periods) {
        const gross = Number(p.totalGrossPay ?? 0);
        if (gross <= 0) continue;
        const { startMs, endMs, monthDays } = this.getJalaliMonthUtcBounds(
          p.year,
          p.month,
        );
        const oStart = Math.max(reqStartMs, startMs);
        const oEnd = Math.min(reqEndMs, endMs);
        if (oEnd <= oStart) continue;

        const overlapDays = Math.min(
          monthDays,
          Math.max(1, Math.round((oEnd - oStart) / 86_400_000)),
        );
        registeredExpense += gross;
        periodExpense += Math.round(gross * (overlapDays / monthDays));
        calculatedDays += overlapDays;
        if (overlapDays < monthDays) isProrated = true;
      }
    } else {
      const agg = await this.prisma.payrollPeriod.aggregate({
        _sum: { totalGrossPay: true },
      });
      registeredExpense = Number(agg?._sum?.totalGrossPay ?? 0);
      periodExpense = registeredExpense;
    }

    return {
      totalRevenue,
      grossRevenue,
      goodsRevenue,
      costedGoodsRevenue,
      financeCharge,
      returnsAmount,
      averageOrderValue,
      invoiceCount,
      productsCount,
      categoriesCount,
      inventoryValue: inventoryCostValue,
      prodOrdersCount,
      productionFulfillmentRate,
      repairOrdersCount,
      repairCompletedCount,
      repairRevenue,
      repairEstimatedRevenue,
      payrollExpense: periodExpense,
      payrollMeta: {
        registeredExpense,
        periodExpense,
        isProrated,
        calculatedDays,
        hasData: registeredExpense > 0,
      },
      costOfGoodsSold,
      grossProfit,
      totalProfit,
      grossProfitMargin,
      inventoryTurnoverRatio,
      customerRetentionRate,
    };
  }
}
