import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as net from 'node:net';
import { Prisma } from '@prisma/client';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { LabelsService } from '../labels/labels.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePaintBatchDto } from './dto/wood-industry.dto';
import {
  ReadNetworkScaleDto,
  RecalculatePaintRecipeDto,
} from './dto/workshop-paint.dto';

export interface ParsedScaleReading {
  weightGrams: number;
  stable: boolean;
  unit: 'g' | 'kg';
  raw: string;
}

const PAINT_RECIPE_SPECS: Record<
  string,
  {
    gramsPerSqMPerCoat: number;
    hardenerRatio: number;
    thinnerRatio: number;
    curingMinutes: number;
    potLifeMinutes: number;
    recipeTitle: string;
    mixingRatioDesc: string;
  }
> = {
  POLYURETHANE: {
    gramsPerSqMPerCoat: 110,
    hardenerRatio: 0.5,
    thinnerRatio: 0.25,
    curingMinutes: 240,
    potLifeMinutes: 180,
    recipeTitle: 'رنگ سوپر پلی‌اورتان خودرویی / صنعتی چوب (دورو)',
    mixingRatioDesc:
      '۱۰۰ واحد رنگ پایه + ۵۰ واحد هاردنر مخصوص (۲ به ۱) + ۲۵ واحد تینر پلی‌اورتان',
  },
  POLYESTER: {
    gramsPerSqMPerCoat: 180,
    hardenerRatio: 0.04,
    thinnerRatio: 0.15,
    curingMinutes: 120,
    potLifeMinutes: 35,
    recipeTitle: 'پولیشی / پلی‌استر شفاف سنگین',
    mixingRatioDesc:
      '۱۰۰ واحد رزین پلی‌استر + ۲ واحد کبالت + ۲ واحد اسید (۴٪) + ۱۵ واحد تینر/استون',
  },
  SEALER_CLEAR: {
    gramsPerSqMPerCoat: 130,
    hardenerRatio: 0,
    thinnerRatio: 0.6,
    curingMinutes: 60,
    potLifeMinutes: 360,
    recipeTitle: 'سیلر فوری زیرسازی و سنباده‌خوری چوب',
    mixingRatioDesc: '۱۰۰ واحد سیلر چوب + ۶۰ واحد تینر فوری ۱۰۰۰۰ تا ۱۵۰۰۰',
  },
  STAIN: {
    gramsPerSqMPerCoat: 40,
    hardenerRatio: 0,
    thinnerRatio: 1.5,
    curingMinutes: 45,
    potLifeMinutes: 480,
    recipeTitle: 'شاپان و جوهر رنگ پایه آستری',
    mixingRatioDesc: '۴۰ گرم در هر مترمربع محلول تینری جوهر چوب',
  },
};

const FORBIDDEN_INTERNAL_PORTS = new Set(['3000', '3001', '5432', '6379']);
const PAINT_KEYWORD_REGEX =
  /رنگ|هاردنر|تینر|سیلر|کیلر|پلی|شاپان|رزین|آستر|پاشش/i;

@Injectable()
export class WorkshopPaintService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryOperation: InventoryOperationService,
    @Optional() private readonly labelsService?: LabelsService,
  ) {}

  normalizeDigits(raw: string): string {
    let out = '';
    for (const ch of raw) {
      const code = ch.charCodeAt(0);
      if (code >= 0x06f0 && code <= 0x06f9) {
        out += String(code - 0x06f0);
      } else if (code >= 0x0660 && code <= 0x0669) {
        out += String(code - 0x0660);
      } else {
        out += ch;
      }
    }
    return out;
  }

  /**
   * پارس خروجی استاندارد ترازوهای دیجیتال صنعتی (TCP RS232-to-LAN یا HTTP JSON).
   */
  parseScaleFrame(raw: string): ParsedScaleReading {
    const clean = this.normalizeDigits((raw ?? '').trim());
    if (!clean) {
      throw new BadRequestException('پاسخی از ترازو دریافت نشد.');
    }

    if (clean.startsWith('{')) {
      try {
        const parsed = JSON.parse(clean) as Record<string, unknown>;
        const rawWeight = parsed.weightGrams ?? parsed.weight ?? parsed.value;
        const num = Number(rawWeight);
        if (!Number.isFinite(num) || num < 0) {
          throw new Error('invalid numeric json weight');
        }
        const unitRaw = String(parsed.unit ?? 'g').toLowerCase();
        const unit: 'g' | 'kg' = unitRaw === 'kg' ? 'kg' : 'g';
        const grams = unit === 'kg' ? num * 1000 : num;
        return {
          weightGrams: Math.round(grams * 10) / 10,
          stable: parsed.stable === undefined ? true : Boolean(parsed.stable),
          unit,
          raw: clean,
        };
      } catch {
        throw new BadRequestException('فرمت JSON خروجی ترازو قابل خواندن نیست.');
      }
    }

    const stable = !/\bUS\b|UNSTABLE/i.test(clean);
    const isKg = /\bkg\b/i.test(clean);
    const unit: 'g' | 'kg' = isKg ? 'kg' : 'g';

    // نمونه قاب‌های RS232: "ST,GS,+  1245.5 g" یا "+0.750 kg" یا "1245.0"
    const match = clean.match(/([+-]?\s*\d+(?:\.\d+)?)/);
    if (!match) {
      throw new BadRequestException('فرمت خروجی ترازو قابل خواندن نیست.');
    }
    const numeric = Number(match[1].replace(/\s+/g, ''));
    if (!Number.isFinite(numeric) || numeric < 0) {
      throw new BadRequestException('مقدار وزن خوانده‌شده از ترازو نامعتبر است.');
    }

    const grams = isKg ? numeric * 1000 : numeric;
    return {
      weightGrams: Math.round(grams * 10) / 10,
      stable,
      unit,
      raw: clean,
    };
  }

  async readNetworkScale(dto: ReadNetworkScaleDto) {
    const endpoint = this.normalizeDigits((dto.endpoint ?? '').trim());
    if (!endpoint) {
      throw new BadRequestException('آدرس ترازوی دیجیتال شبکه الزامی است.');
    }
    const timeoutMs = Math.max(300, Math.min(8000, dto.timeoutMs ?? 2500));

    if (/^https?:\/\//i.test(endpoint)) {
      let url: URL;
      try {
        url = new URL(endpoint);
      } catch {
        throw new BadRequestException('نشانی HTTP ترازوی شبکه معتبر نیست.');
      }
      const effectivePort =
        url.port || (url.protocol === 'https:' ? '443' : '80');
      if (FORBIDDEN_INTERNAL_PORTS.has(effectivePort)) {
        throw new BadRequestException(
          'پورت انتخاب‌شده مربوط به سرویس داخلی است و برای ترازو مجاز نیست.',
        );
      }

      try {
        const res = await fetch(url.toString(), {
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const text = await res.text();
        return {
          ...this.parseScaleFrame(text),
          source: 'NETWORK_HTTP' as const,
        };
      } catch (err) {
        if (err instanceof BadRequestException) throw err;
        throw new BadRequestException(
          'اتصال به ترازوی شبکه (HTTP) برقرار نشد یا پاسخی نداد.',
        );
      }
    }

    const cleanHostPort = endpoint
      .replace(/^tcp:\/\//i, '')
      .split('/')[0]
      .trim();
    const colonIdx = cleanHostPort.lastIndexOf(':');
    const host =
      colonIdx > 0 ? cleanHostPort.slice(0, colonIdx).trim() : cleanHostPort;
    const portStr =
      colonIdx > 0 ? cleanHostPort.slice(colonIdx + 1).trim() : '4001';
    const port = Number(portStr);

    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new BadRequestException('آدرس IP و پورت ترازوی شبکه معتبر نیست.');
    }
    if (FORBIDDEN_INTERNAL_PORTS.has(String(port))) {
      throw new BadRequestException(
        'پورت انتخاب‌شده مربوط به سرویس داخلی است و برای ترازو مجاز نیست.',
      );
    }

    const rawFrame = await new Promise<string>((resolve, reject) => {
      const socket = net.createConnection({ host, port });
      let buffer = '';
      let settled = false;

      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(overallTimer);
        clearTimeout(pollTimer);
        socket.destroy();
        if (err) reject(err);
        else resolve(buffer);
      };

      const overallTimer = setTimeout(() => {
        if (/\d/.test(buffer)) {
          finish();
        } else {
          finish(
            new BadRequestException(
              'اتصال به ترازوی شبکه برقرار نشد یا داده‌ای ارسال نکرد.',
            ),
          );
        }
      }, timeoutMs);

      const pollTimer = setTimeout(() => {
        if (!settled && !/\d/.test(buffer) && socket.writable) {
          socket.write('SI\r\n');
        }
      }, Math.min(350, Math.floor(timeoutMs / 2)));

      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        if ((buffer.includes('\n') || buffer.includes('\r')) && /\d/.test(buffer)) {
          finish();
        }
      });

      socket.on('end', () => {
        if (/\d/.test(buffer)) {
          finish();
        } else {
          finish(
            new BadRequestException(
              'اتصال به ترازوی شبکه برقرار نشد یا داده‌ای ارسال نکرد.',
            ),
          );
        }
      });

      socket.on('error', () => {
        finish(
          new BadRequestException(
            'اتصال به ترازوی شبکه برقرار نشد یا داده‌ای ارسال نکرد.',
          ),
        );
      });
    });

    const firstLine =
      rawFrame
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find((s) => /\d/.test(s)) ?? rawFrame.trim();

    return {
      ...this.parseScaleFrame(firstLine),
      source: 'NETWORK_TCP' as const,
    };
  }

  /**
   * محاسبه فرمول استاندارد + بازتنظیم خودکار هاردنر و تینر اگر استادکار رنگ پایه را کمی بیشتر روی ترازو ریخته باشد.
   */
  calculateAndAdjustRecipe(dto: RecalculatePaintRecipeDto) {
    const spec =
      PAINT_RECIPE_SPECS[dto.coatingType] ?? PAINT_RECIPE_SPECS.POLYURETHANE;
    const area = Math.max(0.01, Number(dto.surfaceAreaSqM) || 0.01);
    const coats = Math.max(1, Math.round(dto.coatsCount ?? 2));

    const baseWeightGrams = Math.round(area * spec.gramsPerSqMPerCoat * coats);
    const hardenerWeightGrams = Math.round(
      baseWeightGrams * spec.hardenerRatio,
    );
    const thinnerWeightGrams = Math.round(baseWeightGrams * spec.thinnerRatio);
    const totalWeightGrams =
      baseWeightGrams + hardenerWeightGrams + thinnerWeightGrams;

    const hasActualBase =
      dto.actualBaseGrams != null &&
      Number.isFinite(dto.actualBaseGrams) &&
      dto.actualBaseGrams > 0;
    const effectiveBase = hasActualBase
      ? Number(dto.actualBaseGrams)
      : baseWeightGrams;

    const adjustedHardenerGrams = Math.round(
      effectiveBase * spec.hardenerRatio,
    );
    const adjustedThinnerGrams = Math.round(effectiveBase * spec.thinnerRatio);
    const adjustedTotalGrams = Math.round(
      effectiveBase + adjustedHardenerGrams + adjustedThinnerGrams,
    );
    const isAdjusted =
      hasActualBase && Math.round(effectiveBase) !== baseWeightGrams;

    return {
      coatingType: dto.coatingType,
      surfaceAreaSqM: area,
      coatsCount: coats,
      recipeTitle: spec.recipeTitle,
      mixingRatioDesc: spec.mixingRatioDesc,
      baseWeightGrams,
      hardenerWeightGrams,
      thinnerWeightGrams,
      totalWeightGrams,
      adjustedBaseGrams: Math.round(effectiveBase * 10) / 10,
      adjustedHardenerGrams,
      adjustedThinnerGrams,
      adjustedTotalGrams,
      isAdjusted,
      curingMinutes: spec.curingMinutes,
      potLifeMinutes: spec.potLifeMinutes,
    };
  }

  /**
   * فهرست موجودی انبار رنگ (با واحد گرمی + بچ‌ها به ترتیب نزدیک‌ترین تاریخ انقضا FEFO).
   */
  async listPaintWarehouseStock(warehouseId?: string, q?: string) {
    const locationFilter = warehouseId ? { warehouseId } : undefined;
    const products = await this.prisma.product.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        inventories: {
          some: {
            quantity: { gt: 0 },
            ...(locationFilter ? { location: locationFilter } : {}),
          },
        },
      },
      take: 100,
      include: {
        category: { select: { name: true } },
        prices: {
          take: 1,
          orderBy: { createdAt: 'desc' },
          select: { purchasePrice: true },
        },
        inventories: {
          where: {
            quantity: { gt: 0 },
            ...(locationFilter ? { location: locationFilter } : {}),
          },
          include: {
            location: {
              select: {
                id: true,
                code: true,
                name: true,
                warehouseId: true,
                warehouse: { select: { id: true, code: true, name: true } },
              },
            },
          },
        },
        lots: {
          where: {
            quantity: { gt: 0 },
            ...(warehouseId ? { warehouseId } : {}),
          },
          orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }],
        },
      },
    });

    const queryLower = q?.trim().toLowerCase() ?? '';
    const filtered = queryLower
      ? products.filter(
          (p) =>
            p.name.toLowerCase().includes(queryLower) ||
            p.sku.toLowerCase().includes(queryLower) ||
            (p.category?.name ?? '').toLowerCase().includes(queryLower),
        )
      : products;

    const mapped = filtered.map((p) => {
      const totalQuantityGrams = p.inventories.reduce(
        (sum, inv) => sum + (inv.quantity || 0),
        0,
      );
      const unitPricePerGram =
        p.lots.find((l) => (l.unitPrice ?? 0) > 0)?.unitPrice ??
        p.prices[0]?.purchasePrice ??
        0;

      const isPaintMatch =
        PAINT_KEYWORD_REGEX.test(p.name) ||
        PAINT_KEYWORD_REGEX.test(p.category?.name ?? '') ||
        p.inventories.some((inv) =>
          PAINT_KEYWORD_REGEX.test(inv.location?.warehouse?.name ?? ''),
        );

      return {
        id: p.id,
        sku: p.sku,
        name: p.name,
        unit: p.unit,
        categoryName: p.category?.name ?? null,
        totalQuantityGrams,
        unitPricePerGram,
        isPaintMatch,
        locations: p.inventories.map((inv) => ({
          locationId: inv.locationId,
          locationCode: inv.location.code,
          locationName: inv.location.name,
          warehouseId: inv.location.warehouseId ?? '',
          warehouseCode: inv.location.warehouse?.code ?? '',
          warehouseName: inv.location.warehouse?.name ?? '',
          quantity: inv.quantity,
        })),
        lots: p.lots.map((l) => ({
          id: l.id,
          lotNumber: l.lotNumber,
          expiryDate: l.expiryDate ? l.expiryDate.toISOString() : null,
          quantity: l.quantity,
          unitPrice: l.unitPrice ?? null,
        })),
      };
    });

    mapped.sort((a, b) => {
      if (a.isPaintMatch !== b.isPaintMatch) return a.isPaintMatch ? -1 : 1;
      return b.totalQuantityGrams - a.totalQuantityGrams;
    });

    return mapped.map(({ isPaintMatch: _omit, ...rest }) => rest);
  }

  /**
   * ثبت بچ رنگ با پشتیبانی از تکرارپذیری (requestId)، کسر گرم صحیح از انبار رنگ و کاهش بچ FEFO.
   */
  async createPaintBatchWithStock(
    dto: CreatePaintBatchDto,
    actor?: { userId?: string; id?: string; fullName?: string; username?: string },
  ) {
    const cleanRequestId = dto.requestId?.trim() || null;
    if (cleanRequestId) {
      const existing = await this.prisma.paintMixingBatch.findUnique({
        where: { requestId: cleanRequestId },
        include: {
          productionOrder: {
            select: { code: true, customerName: true, projectTitle: true },
          },
        },
      });
      if (existing) {
        return {
          ...existing,
          autoLabelPrinted: false,
          labelPrintError: null as string | null,
        };
      }
    }

    const order = await this.prisma.productionOrder.findUnique({
      where: { id: dto.productionOrderId },
    });
    if (!order) {
      throw new NotFoundException('سفارش تولید پیدا نشد.');
    }

    const dateStr = new Date().toISOString().slice(2, 7).replace('-', '');
    const randNum = Math.floor(1000 + Math.random() * 9000);
    const batchNumber = `PNT-${dateStr}-${randNum}`;
    const actorUserId = actor?.userId ?? actor?.id ?? null;
    const actorName =
      dto.operatorName?.trim() ||
      actor?.fullName?.trim() ||
      actor?.username?.trim() ||
      'استادکار سالن رنگ';

    const totalActualWeightGrams =
      dto.actualWeightGrams ??
      ((dto.actualBaseGrams ?? dto.baseWeightGrams) +
        (dto.actualHardenerGrams ?? dto.hardenerWeightGrams) +
        (dto.actualThinnerGrams ?? dto.thinnerWeightGrams));

    const componentSpecs: Array<{
      label: string;
      productId?: string;
      locationId?: string;
      lotId?: string;
      rawGrams: number;
    }> = [
      {
        label: 'رنگ پایه',
        productId: dto.baseProductId,
        locationId: dto.baseLocationId,
        lotId: dto.baseLotId,
        rawGrams: dto.actualBaseGrams ?? dto.baseWeightGrams,
      },
      {
        label: 'هاردنر',
        productId: dto.hardenerProductId,
        locationId: dto.hardenerLocationId,
        lotId: dto.hardenerLotId,
        rawGrams: dto.actualHardenerGrams ?? dto.hardenerWeightGrams,
      },
      {
        label: 'تینر',
        productId: dto.thinnerProductId,
        locationId: dto.thinnerLocationId,
        lotId: dto.thinnerLotId,
        rawGrams: dto.actualThinnerGrams ?? dto.thinnerWeightGrams,
      },
    ];

    const createdBatch = await this.prisma.$transaction(async (tx) => {
      let materialCostRials = 0;

      for (const comp of componentSpecs) {
        if (!comp.productId || !comp.locationId) continue;
        const grams = Math.round(comp.rawGrams || 0);
        if (grams < 1) continue;

        const productMeta = (tx as any).product?.findUnique
          ? await (tx as any).product
              .findUnique({
                where: { id: comp.productId },
                select: { id: true, name: true, unit: true },
              })
              .catch(() => null)
          : null;
        const normalizedUnit = String(productMeta?.unit ?? '')
          .trim()
          .toLowerCase();
        const isKgOrLiterUnit =
          normalizedUnit === 'kg' ||
          normalizedUnit === 'l' ||
          normalizedUnit === 'liter' ||
          normalizedUnit === 'litre' ||
          normalizedUnit.includes('کیلو') ||
          normalizedUnit.includes('لیتر');

        let deductQty = grams;
        if (isKgOrLiterUnit) {
          if (grams % 1000 !== 0) {
            throw new BadRequestException(
              `واحد کالای «${productMeta?.name || comp.label}» در انبار «${productMeta?.unit}» است و امکان کسر ${grams} گرم به‌صورت کسری بدون تبدیل واحد به «گرم» وجود ندارد؛ واحد کالا را روی «گرم» تنظیم کنید یا مضرب دقیق ۱۰۰۰ گرم ثبت نمایید.`,
            );
          }
          deductQty = grams / 1000;
        }

        await this.inventoryOperation.execute(
          {
            type: 'OUT',
            productId: comp.productId,
            locationId: comp.locationId,
            quantity: deductQty,
            userId: actorUserId,
            source: 'MANUAL',
            note: `مصرف ${comp.label} (${grams} گرم) در بچ رنگ #${batchNumber} سفارش ${order.code}`,
          },
          tx,
        );

        let resolvedWarehouseId: string | null =
          dto.warehouseId || (order as any).warehouseId || null;
        if (!resolvedWarehouseId && (tx as any).location?.findUnique) {
          const loc = await (tx as any).location.findUnique({
            where: { id: comp.locationId },
            select: { warehouseId: true },
          });
          resolvedWarehouseId = loc?.warehouseId ?? null;
        }

        const explicitLot = comp.lotId
          ? await tx.inventoryLot.findUnique({ where: { id: comp.lotId } })
          : null;

        const lotWhere = {
          productId: comp.productId,
          quantity: { gt: 0 },
          ...(resolvedWarehouseId ? { warehouseId: resolvedWarehouseId } : {}),
        };
        const candidateLots: Array<{
          id: string;
          quantity: number;
          unitPrice: number | null;
          warehouseId?: string | null;
        }> =
          typeof tx.inventoryLot.findMany === 'function'
            ? await tx.inventoryLot.findMany({
                where: lotWhere,
                orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }],
              })
            : [];
        if (
          candidateLots.length === 0 &&
          typeof tx.inventoryLot.findFirst === 'function'
        ) {
          const singleLot = await tx.inventoryLot.findFirst({
            where: lotWhere,
            orderBy: [{ expiryDate: 'asc' }, { createdAt: 'asc' }],
          });
          if (singleLot) candidateLots.push(singleLot);
        }

        const orderedLots: typeof candidateLots = [];
        if (
          explicitLot &&
          explicitLot.quantity > 0 &&
          (!resolvedWarehouseId ||
            !explicitLot.warehouseId ||
            explicitLot.warehouseId === resolvedWarehouseId)
        ) {
          orderedLots.push(explicitLot);
        }
        for (const lot of candidateLots) {
          if (orderedLots.some((l) => l.id === lot.id)) continue;
          orderedLots.push(lot);
        }

        let remaining = deductQty;
        let fallbackUnitPrice: number | null = null;
        const getFallbackPrice = async () => {
          if (fallbackUnitPrice === null) {
            const latestPrice = await tx.productPrice.findFirst({
              where: { productId: comp.productId },
              orderBy: { createdAt: 'desc' },
              select: { purchasePrice: true },
            });
            fallbackUnitPrice = latestPrice?.purchasePrice ?? 0;
          }
          return fallbackUnitPrice;
        };

        let componentCost = 0;
        for (const lot of orderedLots) {
          if (remaining <= 0) break;
          if (lot.quantity <= 0) continue;
          const consumed = Math.min(remaining, lot.quantity);
          await tx.inventoryLot.update({
            where: { id: lot.id },
            data: { quantity: Math.max(0, lot.quantity - consumed) },
          });
          const unitPrice = lot.unitPrice || (await getFallbackPrice());
          componentCost += consumed * unitPrice;
          remaining -= consumed;
        }

        if (remaining > 0) {
          const unitPrice = await getFallbackPrice();
          componentCost += remaining * unitPrice;
        }

        materialCostRials += Math.round(componentCost);
      }

      const batch = await tx.paintMixingBatch.create({
        data: {
          requestId: cleanRequestId,
          batchNumber,
          productionOrderId: dto.productionOrderId,
          warehouseId: dto.warehouseId || null,
          coatingType: dto.coatingType,
          colorCode: dto.colorCode,
          surfaceAreaSqM: dto.surfaceAreaSqM,
          coatsCount: dto.coatsCount || 2,
          baseWeightGrams: dto.baseWeightGrams,
          hardenerWeightGrams: dto.hardenerWeightGrams,
          thinnerWeightGrams: dto.thinnerWeightGrams,
          actualWeightGrams: totalActualWeightGrams,
          actualBaseGrams: dto.actualBaseGrams ?? null,
          actualHardenerGrams: dto.actualHardenerGrams ?? null,
          actualThinnerGrams: dto.actualThinnerGrams ?? null,
          scaleSource: dto.scaleSource || 'MANUAL',
          potLifeMinutes: dto.potLifeMinutes || 180,
          curingMinutes: dto.curingMinutes || 180,
          baseProductId: dto.baseProductId || null,
          baseLocationId: dto.baseLocationId || null,
          baseLotId: dto.baseLotId || null,
          hardenerProductId: dto.hardenerProductId || null,
          hardenerLocationId: dto.hardenerLocationId || null,
          hardenerLotId: dto.hardenerLotId || null,
          thinnerProductId: dto.thinnerProductId || null,
          thinnerLocationId: dto.thinnerLocationId || null,
          thinnerLotId: dto.thinnerLotId || null,
          materialCostRials,
          operatorUserId: actorUserId,
          operatorName: actorName,
          notes: dto.notes || null,
          status: 'MIXED',
        },
        include: {
          productionOrder: {
            select: { code: true, customerName: true, projectTitle: true },
          },
        },
      });

      await tx.productionStageUpdate.create({
        data: {
          productionOrderId: dto.productionOrderId,
          stationCode: 'FINISHING',
          title: `آماده‌سازی و ترکیب فرمول رنگ (${dto.colorCode})`,
          notes: `بچ رنگ #${batchNumber} با وزن کل ${(batch.actualWeightGrams || 0).toLocaleString()} گرم ساخته شد. خشک‌کن: ${batch.curingMinutes} دقیقه.`,
          operatorName: actorName,
        },
      });

      if (materialCostRials > 0) {
        await tx.productionOrder.update({
          where: { id: dto.productionOrderId },
          data: {
            totalMaterialCost: { increment: materialCostRials },
            totalCost: { increment: materialCostRials },
          },
        });
      }

      return batch;
    });

    let autoLabelPrinted = false;
    let labelPrintError: string | null = null;
    if (dto.autoPrintLabel !== false && this.labelsService) {
      try {
        await this.labelsService.printWorkshopLabelDirect(
          {
            kind: 'PAINT_BATCH',
            paintBatchId: createdBatch.id,
          },
          actor,
        );
        autoLabelPrinted = true;
      } catch (err: any) {
        labelPrintError =
          err?.response?.message ||
          err?.message ||
          'خطا در چاپ خودکار لیبل بچ رنگ';
      }
    }

    return {
      ...createdBatch,
      autoLabelPrinted,
      labelPrintError,
    };
  }
}
