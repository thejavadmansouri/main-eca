import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as QRCode from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import { TsplService, type WorkshopRichLabelInput } from './tspl.service';
import { deriveCncDrawingSpec } from './label-drawing';
import { PrinterTransportService } from './printer-transport.service';
import { ProductImagesService } from '../product-images/product-images.service';
import { isNumericSku } from '../products/sku.util';
import {
  resolveOrderPieceSeq,
  resolvePieceBarcode,
} from '../wood-industry/order-code';
import {
  buildThermalLabelHtml,
  buildSheetLabelHtml,
  buildHalfSheetLocationHtml,
  buildRollLabelHtml,
  type LabelPaper,
  buildProductSheetLabelHtml,
  LabelData,
  ProductLabelData,
  ProductSheetOptions,
  RollSheetOptions,
  RollLocationOptions,
  buildRollLocationHtml,
  type HalfSheetLocationOptions,
} from './label-template';
import { buildRollLocationPdf } from './roll-location-pdf';
import { buildRollProductPdf } from './roll-product-pdf';
import { shelfDisplayNumber } from './shelf-display-number';

@Injectable()
export class LabelsService {
  private readonly logger = new Logger(LabelsService.name);

  constructor(
    private prisma: PrismaService,
    private tspl: TsplService,
    private transport: PrinterTransportService,
    private productImages: ProductImagesService,
  ) {}

  private async qr(text: string): Promise<string> {
    return QRCode.toDataURL(text, {
      margin: 1,
      width: 300,
    });
  }

  private async buildLocationPath(location: any) {
    const path: { id: string; name: string }[] = [];

    let current = location;
    const visited = new Set<string>();

    while (current) {
      if (visited.has(current.id)) break;

      visited.add(current.id);

      path.unshift({
        id: current.id,
        name: current.name,
      });

      if (!current.parentId) break;

      current = await this.prisma.location.findUnique({
        where: {
          id: current.parentId,
        },
      });
    }

    return path;
  }

  /**
   * فهرست موقعیت‌های قابل‌چاپ زیر یک ریشه (خود + همهٔ فرزندان فعال).
   * برای UI «چاپ کامل / انتخابی» لیبل قفسه.
   */
  async listPrintableSubtree(rootId: string): Promise<
    Array<{
      id: string;
      name: string;
      code: string;
      path: string | null;
      typeName: string | null;
      shortNum: string;
      isRoot: boolean;
    }>
  > {
    const root = await this.prisma.location.findUnique({
      where: { id: rootId },
      select: {
        id: true,
        name: true,
        code: true,
        path: true,
        isActive: true,
        type: { select: { name: true } },
      },
    });
    if (!root || !root.isActive) {
      throw new NotFoundException('موقعیت پیدا نشد');
    }

    const pathPrefix = root.path ? `${root.path} > ` : null;
    const rows = await this.prisma.location.findMany({
      where: {
        isActive: true,
        OR: [
          { id: root.id },
          ...(pathPrefix
            ? [{ path: { startsWith: pathPrefix } }]
            : [{ parentId: root.id }]),
        ],
      },
      orderBy: [{ depth: 'asc' }, { sortOrder: 'asc' }, { code: 'asc' }],
      select: {
        id: true,
        name: true,
        code: true,
        path: true,
        type: { select: { name: true } },
      },
    });

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      path: r.path,
      typeName: r.type?.name ?? null,
      shortNum: shelfDisplayNumber(r.name, r.code),
      isRoot: r.id === root.id,
    }));
  }

  async locationLabel(id: string): Promise<LabelData> {
    const location = await this.prisma.location.findUnique({
      where: { id },
      include: {
        warehouse: true,
      },
    });

    if (!location) {
      throw new NotFoundException('موقعیت پیدا نشد');
    }

    const path = await this.buildLocationPath(location);

    return {
      id: location.id,
      code: location.code,
      barcode: location.barcode,
      name: location.name,
      pathText: path.map((p) => p.name).join(' › '),
      warehouseName: location.warehouse?.name ?? null,
      qrCode: await this.qr(location.barcode),
      shortNum: shelfDisplayNumber(location.name, location.code),
    };
  }

  /** تنظیمات پیش‌فرض چاپ لیبل (تک‌ردیفی). */
  /**
   * چاپ مستقیم لیبل کالا روی پرینتر حرارتی.
   *
   * برخلاف مسیرهای PDF/PNG که خروجی را به مرورگر می‌دهند، این یکی خودش بایت
   * خام را به پرینتر می‌فرستد — چون پرینتر به همین سرور وصل است و مرورگر
   * نمی‌تواند بایت خام بفرستد.
   */
  private printerTarget(
    settings: {
      printerName: string | null;
      printerHost: string | null;
      printerPort: number | null;
    },
    override?: { printerName?: string | null; printerHost?: string | null; printerPort?: number | null },
  ) {
    return {
      name: override?.printerName ?? settings.printerName,
      host: override?.printerHost ?? settings.printerHost,
      port: override?.printerPort ?? settings.printerPort ?? 9100,
    };
  }

  async listPrinters() {
    return this.transport.listSystemPrinters();
  }

  async printProductLabelsDirect(
    productIds: string[],
    copies = 1,
    printerOverride?: {
      printerName?: string | null;
      printerHost?: string | null;
      printerPort?: number | null;
    },
  ) {
    if (!productIds.length) {
      throw new BadRequestException({
        error: 'NO_PRODUCTS',
        message: 'حداقل یک کالا باید انتخاب شود',
      });
    }

    const settings = await this.getSettings();
    const size = {
      widthMm: settings.widthMm,
      heightMm: settings.heightMm,
      gapMm: settings.gapMm,
      mediaWidthMm: settings.mediaWidthMm ?? 104,
    };
    const target = this.printerTarget(settings, printerOverride);
    if (!target.name && !target.host) {
      throw new BadRequestException({
        error: 'PRINTER_NOT_CONFIGURED',
        message:
          'پرینتر لیبل تنظیم نشده — در تنظیمات چاپ نام پرینتر یا IP شبکه را بزن',
      });
    }

    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, deletedAt: null },
      select: { id: true, name: true, internalBarcode: true, sku: true },
    });

    let printed = 0;
    // همهٔ کالاها در «یک» payload — صف ستون‌بندی‌شده روی رول، مثل چیدمان قفسه.
    // ارسال تک‌به‌تک یعنی هر کالا یک استیکر و بقیهٔ عرض رول هدر می‌رفت.
    const items = products.map((p) => ({
      item: {
        barcode: isNumericSku(p.sku) ? p.sku : p.internalBarcode,
        name: p.name,
      },
      copies,
    }));
    const payload = await this.tspl.buildProductRoll(items, size);
    await this.transport.send(payload, target);
    printed = products.length;

    // لیبل که چاپ شد، کالا از صف چاپ بیرون می‌رود.
    await this.prisma.product.updateMany({
      where: { id: { in: products.map((p) => p.id) } },
      data: { labelPrintedAt: new Date() },
    });

    // اگر عکس سایت + موجودی هم آماده باشد و autoPublish روشن باشد، صفحهٔ سایت روشن می‌شود.
    try {
      const shop = await this.prisma.shopSettings.findUnique({
        where: { id: 'singleton' },
        select: { autoPublishOnline: true },
      });
      if (shop?.autoPublishOnline) {
        for (const p of products) {
          try {
            await this.productImages.publishProductPage(p.id);
          } catch (err) {
            this.logger.warn(
              `publish site page after label failed for ${p.id}: ${
                err instanceof Error ? err.message : err
              }`,
            );
          }
        }
      }
    } catch (err) {
      this.logger.warn(
        `autoPublish check after label failed: ${
          err instanceof Error ? err.message : err
        }`,
      );
    }

    return { printed, requested: productIds.length };
  }

  /** چاپ مستقیم لیبل قفسه (TSPL رول) روی پرینتر متصل به سرور / شبکه. */
  async printLocationLabelsDirect(
    ids: string[],
    printerOverride?: {
      printerName?: string | null;
      printerHost?: string | null;
      printerPort?: number | null;
    },
  ) {
    if (!ids.length) {
      throw new BadRequestException({
        error: 'NO_LOCATIONS',
        message: 'حداقل یک موقعیت باید انتخاب شود',
      });
    }
    const settings = await this.getSettings();
    const target = this.printerTarget(settings, printerOverride);
    if (!target.name && !target.host) {
      throw new BadRequestException({
        error: 'PRINTER_NOT_CONFIGURED',
        message:
          'پرینتر لیبل تنظیم نشده — در تنظیمات چاپ نام پرینتر یا IP شبکه را بزن',
      });
    }

    const labels = await this.bulkLocationLabels(ids);
    if (!labels.length) {
      throw new NotFoundException('موقعیتی برای چاپ پیدا نشد');
    }

    const payload = await this.tspl.buildLocationRoll(
      labels.map((l) => ({
        barcode: l.barcode,
        shortNum: l.shortNum || l.code,
      })),
      {
        widthMm: settings.widthMm,
        heightMm: settings.heightMm,
        gapMm: settings.gapMm,
        mediaWidthMm: settings.mediaWidthMm ?? 104,
      },
    );
    this.logger.log(
      `print-location-direct: labels=${labels.length} sticker=${settings.widthMm}x${settings.heightMm} media=${settings.mediaWidthMm ?? 104} cols=${Math.max(1, Math.floor((settings.mediaWidthMm ?? 104) / settings.widthMm))} feeds=${Math.ceil(labels.length / Math.max(1, Math.floor((settings.mediaWidthMm ?? 104) / settings.widthMm)))} target=${target.name ?? target.host ?? '?'}`,
    );
    await this.transport.send(payload, target);
    return { printed: labels.length, requested: ids.length };
  }

  /**
   * چاپ مستقیم لیبل‌های تخصصی کارگاه (قطعه تولیدی، قوطی بچ رنگ، پرتی، رول روکش یا لیبل تست شبکه)
   * روی لیبل‌پرینتر تحت شبکه (TCP:9100) یا USB سرور، یا برگرداندن بایت‌های TSPL برای ارسال مستقیم از گوشی.
   */
  async printWorkshopLabelDirect(
    dto: {
      kind: 'PART_PIECE' | 'PAINT_BATCH' | 'OFFCUT' | 'VENEER_ROLL' | 'CUSTOM' | 'TEST';
      requestId?: string;
      qrOnly?: boolean;
      partId?: string;
      pieceIndex?: number;
      paintBatchId?: string;
      offcutId?: string;
      veneerRollId?: string;
      title?: string;
      subtitle?: string;
      metaLine?: string;
      barcode?: string;
      copies?: number;
      widthMm?: number;
      heightMm?: number;
      gapMm?: number;
      printerName?: string | null;
      printerHost?: string | null;
      printerPort?: number | null;
      renderOnly?: boolean;
    },
    actor?: { userId?: string; id?: string; fullName?: string; username?: string },
  ) {
    const copies = Math.max(1, Math.min(50, Math.floor(dto.copies ?? 1) || 1));
    const requestId = dto.requestId?.trim() || null;
    let title = dto.title?.trim() || '';
    let subtitle = dto.subtitle?.trim() || '';
    let metaLine = dto.metaLine?.trim() || '';
    let barcode = dto.barcode?.trim() || '';
    let richInput: WorkshopRichLabelInput | null = null;
    let partContext: {
      partId: string;
      pieceIndex: number;
      printCount: number;
      existingLog: any | null;
    } | null = null;

    if (dto.kind === 'TEST') {
      title = title || 'تست لیبل‌پرینتر کارگاه کاردو';
      subtitle = subtitle || 'اتصال شبکه و رندر فارسی برقرار است';
      metaLine = metaLine || new Date().toISOString().slice(0, 16).replace('T', ' ');
      barcode = barcode || 'KARDO-PRN-OK';
    } else if (dto.kind === 'PART_PIECE') {
      if (!dto.partId) throw new BadRequestException('شناسه قطعه الزامی است.');
      const part = await this.prisma.cuttingListItem.findUnique({
        where: { id: dto.partId },
        include: {
          productionOrder: {
            select: {
              id: true,
              code: true,
              customerName: true,
              projectTitle: true,
              customRoute: true,
              lastPieceNumber: true,
              cuttingListItems: { select: { quantity: true } },
            },
          },
        },
      });
      if (!part) throw new NotFoundException('قطعه مورد نظر یافت نشد.');
      const quantity = Math.max(1, part.quantity || 1);
      const idx = Math.max(1, Math.min(quantity, Math.floor(dto.pieceIndex ?? 1) || 1));
      barcode = resolvePieceBarcode(part, idx);

      let existingLog: any = null;
      if (requestId && (this.prisma as any).partBarcodePrintLog?.findUnique) {
        existingLog = await this.prisma.partBarcodePrintLog.findUnique({
          where: { requestId },
        });
        if (
          existingLog &&
          (existingLog.partId !== part.id || existingLog.pieceIndex !== idx)
        ) {
          throw new ConflictException('درخواست تکراری چاپ با مشخصات متفاوت است.');
        }
      }

      const orderPieceSeq =
        resolveOrderPieceSeq(part, idx, part.productionOrder?.code) ?? idx;
      const sumOrderItems = Array.isArray(part.productionOrder?.cuttingListItems)
        ? part.productionOrder.cuttingListItems.reduce(
            (sum, row) => sum + Math.max(1, Number(row?.quantity) || 1),
            0,
          )
        : 0;
      const totalOrderPieces =
        (part.productionOrder?.lastPieceNumber ?? 0) > 0
          ? part.productionOrder!.lastPieceNumber
          : sumOrderItems > 0
            ? sumOrderItems
            : quantity;

      const installMeta = (part.designSnapshot as any)?.installMeta;
      const leafSideMap: Record<string, string> = {
        LEFT: 'لنگه چپ',
        RIGHT: 'لنگه راست',
        PAIR: 'جفت لنگه',
        TOP: 'بالا / جکی',
        BOTTOM: 'پایین',
        CENTER: 'میانی',
        SINGLE: 'تک‌لنگه',
      };
      const rawLeaf = String(installMeta?.leafSide || '').trim();
      const leafLabel = rawLeaf
        ? leafSideMap[rawLeaf.toUpperCase()] || rawLeaf
        : '';
      const installPosition = String(
        installMeta?.installPosition || installMeta?.installLabelText || '',
      ).trim();
      const unitName = String(installMeta?.unitName || '').trim();
      const installMetaLine =
        [unitName, leafLabel, installPosition].filter(Boolean).join(' · ') || null;

      const rawGrain = String(
        part.grainDirection ||
          (part.designSnapshot as any)?.material?.grain ||
          '',
      )
        .trim()
        .toUpperCase();
      const grainArrow =
        rawGrain === 'LENGTHWISE' ||
        rawGrain === 'VERTICAL' ||
        rawGrain === 'UP_DOWN' ||
        rawGrain === 'طولی'
          ? ' ↕'
          : rawGrain === 'WIDTHWISE' ||
              rawGrain === 'HORIZONTAL' ||
              rawGrain === 'LEFT_RIGHT' ||
              rawGrain === 'عرضی'
            ? ' ↔'
            : '';

      const dimensionsLine = `${Math.round(part.lengthMm)}×${Math.round(part.widthMm)}×${Math.round(part.thicknessMm)} mm${grainArrow}`;
      const rawMaterial = String(part.materialType || 'MDF')
        .replace(/\s+/g, ' ')
        .trim();
      const materialLine =
        rawMaterial.length > 36 ? `${rawMaterial.slice(0, 35)}…` : rawMaterial;

      const fmtEdge = (v?: string | null) => {
        const s = String(v || '').trim();
        if (
          !s ||
          s === '-' ||
          s === '0' ||
          s === 'بدون نوار' ||
          s.toLowerCase() === 'none'
        ) {
          return '—';
        }
        return s.replace(/^PVC[_\s]*/i, '');
      };
      const edgesLine = `L1:${fmtEdge(part.edgeL1)}  L2:${fmtEdge(part.edgeL2)}  W1:${fmtEdge(part.edgeW1)}  W2:${fmtEdge(part.edgeW2)}`;

      const stationAlias: Record<string, string> = {
        CUTTING: 'SAW',
        EDGE_BANDING: 'EDGE',
        PVC: 'EDGE',
        CNC_DRILLING: 'CNC',
        ASSEMBLY: 'ASSM',
        SAND: 'SANDING',
        PACK: 'QC_PACK',
        QC_PACKING: 'QC_PACK',
        PACKING: 'QC_PACK',
        FINISHING: 'PAINT',
        INSTALLATION: 'INST',
        INSTALLED: 'INST',
      };
      const snapSteps = Array.isArray((part.designSnapshot as any)?.route?.steps)
        ? ((part.designSnapshot as any).route.steps as Array<{
            stationCode?: string;
            kind?: string;
            required?: boolean;
            active?: boolean;
          }>)
        : [];
      const activeSnapSteps = snapSteps.filter((s) => s?.active !== false);
      const rawRoute = (activeSnapSteps.length ? activeSnapSteps : snapSteps)
        .map((s) => s?.stationCode)
        .filter(Boolean) as string[];
      const routeSource = rawRoute.length
        ? rawRoute
        : Array.isArray(part.productionOrder?.customRoute)
          ? part.productionOrder.customRoute
          : [];
      const routeChips: string[] = [];
      for (const rawStep of routeSource) {
        const upper = String(rawStep || '').trim().toUpperCase();
        const norm = stationAlias[upper] || upper;
        if (norm && routeChips[routeChips.length - 1] !== norm) {
          routeChips.push(norm);
        }
      }
      const routeLine = routeChips.length ? routeChips.join('›') : null;

      const cncOps = Array.isArray((part.designSnapshot as any)?.cncOps)
        ? (part.designSnapshot as any).cncOps
        : [];
      const routeHasCncKind = activeSnapSteps.some(
        (s) => String(s?.kind || '').trim().toUpperCase() === 'CNC',
      );
      const isCnc = routeChips.includes('CNC') || routeHasCncKind || cncOps.length > 0;
      const cncSpecLine = isCnc
        ? deriveCncDrawingSpec(part.designSnapshot, {
            widthMm: part.widthMm,
            heightMm: part.lengthMm,
          }).specLine
        : null;

      const rawCust = String(part.productionOrder?.customerName || '')
        .replace(/\s+/g, ' ')
        .trim();
      const shortCust = rawCust.length > 18 ? `${rawCust.slice(0, 17)}…` : rawCust;
      const rawProj = String(part.productionOrder?.projectTitle || '')
        .replace(/\s+/g, ' ')
        .trim();
      const shortProj = rawProj.length > 22 ? `${rawProj.slice(0, 21)}…` : rawProj;
      const customerProjectLine =
        [shortCust, shortProj].filter(Boolean).join(' · ') ||
        part.productionOrder?.code ||
        null;

      title = `${part.partName} (${orderPieceSeq}/${totalOrderPieces})`;
      subtitle = `${part.productionOrder?.code || 'ORD'} • ${dimensionsLine}`;
      const bandedSidesCount = [part.edgeL1, part.edgeL2, part.edgeW1, part.edgeW2].filter(
        (e) => fmtEdge(e) !== '—',
      ).length;
      metaLine = `${materialLine}${bandedSidesCount > 0 ? ` • ${edgesLine}` : ''}`;

      richInput = {
        title,
        subtitle,
        metaLine,
        barcode,
        qrOnly: true,
        pieceSeq: orderPieceSeq,
        totalOrderPieces,
        partName: part.partName,
        installMetaLine,
        dimensionsLine,
        materialLine,
        edgesLine,
        routeLine,
        customerProjectLine,
        isCnc,
        designSnapshot: (part.designSnapshot as Record<string, any>) ?? null,
        cncSpecLine,
        partWidthMm: part.widthMm,
        partLengthMm: part.lengthMm,
      };
      partContext = {
        partId: part.id,
        pieceIndex: idx,
        printCount: part.printCount ?? 1,
        existingLog,
      };
    } else if (dto.kind === 'PAINT_BATCH') {
      if (!dto.paintBatchId) throw new BadRequestException('شناسه بچ رنگ الزامی است.');
      const batch = await this.prisma.paintMixingBatch.findUnique({
        where: { id: dto.paintBatchId },
        include: { productionOrder: { select: { code: true, customerName: true, projectTitle: true } } },
      });
      if (!batch) throw new NotFoundException('بچ رنگ یافت نشد.');
      barcode = batch.batchNumber;
      title = title || `بچ رنگ: ${batch.batchNumber}`;
      const weight = Math.round(batch.actualWeightGrams ?? (batch.baseWeightGrams + batch.hardenerWeightGrams + batch.thinnerWeightGrams));
      subtitle = subtitle || `${batch.productionOrder?.code || ''} • ${batch.colorCode} • ${weight}g`;
      metaLine = metaLine || `وزن کل: ${weight} گرم • خشک‌کن: ${batch.curingMinutes}د • ${batch.operatorName || 'سالن رنگ'}`;
    } else if (dto.kind === 'OFFCUT') {
      if (!dto.offcutId) throw new BadRequestException('شناسه پرتی الزامی است.');
      const offcut = await this.prisma.woodOffcut.findUnique({ where: { id: dto.offcutId } });
      if (!offcut) throw new NotFoundException('قطعه پرتی یافت نشد.');
      barcode = offcut.barcode;
      title = title || `پرتی: ${offcut.materialType}`;
      const effectiveThickness =
        (offcut as any).measuredThicknessMm ??
        (offcut as any).nominalThicknessMm ??
        offcut.thicknessMm;
      const thicknessText =
        effectiveThickness != null ? `×${Math.round(effectiveThickness)}` : '';
      subtitle =
        subtitle ||
        `${Math.round(offcut.lengthMm)}×${Math.round(offcut.widthMm)}${thicknessText} mm`;
      metaLine = metaLine || `قفسه: ${offcut.shelfLocation || 'انبار پرتی'}`;
    } else if (dto.kind === 'VENEER_ROLL' && dto.veneerRollId && (this.prisma as any).veneerStockItem?.findUnique) {
      const roll = await (this.prisma as any).veneerStockItem.findUnique({ where: { id: dto.veneerRollId } });
      if (!roll) throw new NotFoundException('رول/بسته روکش یافت نشد.');
      barcode = roll.barcode;
      title = title || `روکش: ${roll.name} (${roll.colorCode})`;
      subtitle = subtitle || `عرض ${Math.round(roll.widthMm)}mm • مانده: ${(roll.remainingLengthMm / 1000).toFixed(1)} متر`;
      metaLine = metaLine || (roll.shelfLocation ? `قفسه: ${roll.shelfLocation}` : `نوع: ${roll.stockKind}`);
    }

    if (!title || !barcode) {
      throw new BadRequestException('عنوان و بارکد برای چاپ لیبل کارگاهی الزامی است.');
    }

    const isPartQr = dto.kind === 'PART_PIECE' || Boolean(dto.qrOnly);
    const labelPayloadInput: WorkshopRichLabelInput = richInput ?? {
      title,
      subtitle,
      metaLine,
      barcode,
      ...(dto.qrOnly ? { qrOnly: true } : {}),
    };
    const payload = await this.tspl.buildWorkshopRichLabel(
      labelPayloadInput,
      {
        widthMm: dto.widthMm ?? (isPartQr ? 50 : 60),
        heightMm: dto.heightMm ?? (isPartQr ? 50 : 40),
        gapMm: dto.gapMm ?? 2,
      },
      copies,
    );

    const tsplBase64 = payload.toString('base64');
    const labelSummary = richInput
      ? {
          title,
          subtitle,
          metaLine,
          barcode,
          qrOnly: true,
          pieceSeq: richInput.pieceSeq,
          totalOrderPieces: richInput.totalOrderPieces,
          partName: richInput.partName,
          installMetaLine: richInput.installMetaLine,
          dimensionsLine: richInput.dimensionsLine,
          materialLine: richInput.materialLine,
          edgesLine: richInput.edgesLine,
          routeLine: richInput.routeLine,
          customerProjectLine: richInput.customerProjectLine,
          isCnc: Boolean(richInput.isCnc),
          ...(richInput.cncSpecLine ? { cncSpecLine: richInput.cncSpecLine } : {}),
        }
      : { title, subtitle, metaLine, barcode };

    if (partContext?.existingLog) {
      let targetLabel: string | undefined;
      if (!dto.renderOnly) {
        const settings = await this.getSettings();
        const target = this.printerTarget(settings, {
          printerName: dto.printerName,
          printerHost: dto.printerHost,
          printerPort: dto.printerPort,
        });
        targetLabel = target.host
          ? `${target.host}:${target.port ?? 9100}`
          : target.name ?? undefined;
      }
      return {
        printed: !dto.renderOnly,
        renderOnly: Boolean(dto.renderOnly),
        idempotent: true,
        action: partContext.existingLog.action,
        pieceIndex: partContext.pieceIndex,
        printCount: partContext.printCount,
        copies,
        target: targetLabel,
        label: labelSummary,
        tsplBase64,
      };
    }

    let resolvedTargetLabel: string | undefined;
    if (!dto.renderOnly) {
      const settings = await this.getSettings();
      const target = this.printerTarget(settings, {
        printerName: dto.printerName,
        printerHost: dto.printerHost,
        printerPort: dto.printerPort,
      });
      if (!target.name && !target.host) {
        throw new BadRequestException({
          error: 'PRINTER_NOT_CONFIGURED',
          message:
            'آدرس شبکه (IP) یا نام پرینتر لیبل تنظیم نشده است — در تنظیمات اپ یا پنل وارد کنید.',
        });
      }
      await this.transport.send(payload, target);
      resolvedTargetLabel = target.host
        ? `${target.host}:${target.port ?? 9100}`
        : target.name ?? undefined;
    }

    let loggedAction: string | undefined;
    let updatedPrintCount: number | undefined;
    let idempotentFromRace = false;

    if (partContext && (this.prisma as any).partBarcodePrintLog?.create) {
      const printedBy =
        actor?.fullName || actor?.username || 'اپراتور کارگاه';
      const userId = actor?.userId ?? actor?.id ?? null;

      const persistLog = async (tx: any) => {
        if (tx.$queryRaw) {
          await tx.$queryRaw`SELECT id FROM "CuttingListItem" WHERE id = ${partContext!.partId} FOR UPDATE`;
        }
        if (requestId && tx.partBarcodePrintLog?.findUnique) {
          const replay = await tx.partBarcodePrintLog.findUnique({
            where: { requestId },
          });
          if (replay) {
            if (
              replay.partId !== partContext!.partId ||
              replay.pieceIndex !== partContext!.pieceIndex
            ) {
              throw new ConflictException('درخواست تکراری چاپ با مشخصات متفاوت است.');
            }
            return {
              action: replay.action,
              printCount: partContext!.printCount,
              idempotent: true,
            };
          }
        }

        const previous = tx.partBarcodePrintLog?.count
          ? await tx.partBarcodePrintLog.count({
              where: {
                partId: partContext!.partId,
                pieceIndex: partContext!.pieceIndex,
              },
            })
          : 0;
        const action = previous > 0 ? 'REPRINT' : 'ISSUE';

        await tx.partBarcodePrintLog.create({
          data: {
            partId: partContext!.partId,
            barcode,
            pieceIndex: partContext!.pieceIndex,
            action,
            ...(requestId ? { requestId } : {}),
            printedBy,
            userId,
            reason: action === 'ISSUE' ? 'INITIAL' : 'WORKSHOP_DIRECT_PRINT',
          },
        });

        let nextPrintCount = partContext!.printCount;
        if (tx.cuttingListItem?.update) {
          const updated = await tx.cuttingListItem.update({
            where: { id: partContext!.partId },
            data: {
              lastPrintedAt: new Date(),
              ...(action === 'REPRINT'
                ? {
                    printCount: { increment: 1 },
                    reprintReason: 'WORKSHOP_DIRECT_PRINT',
                  }
                : {}),
            },
          });
          if (typeof updated?.printCount === 'number') {
            nextPrintCount = updated.printCount;
          } else if (action === 'REPRINT') {
            nextPrintCount = partContext!.printCount + 1;
          }
        }
        return { action, printCount: nextPrintCount, idempotent: false };
      };

      try {
        const persisted =
          typeof (this.prisma as any).$transaction === 'function'
            ? await this.prisma.$transaction((tx) => persistLog(tx))
            : await persistLog(this.prisma);
        loggedAction = persisted.action;
        updatedPrintCount = persisted.printCount;
        idempotentFromRace = persisted.idempotent;
      } catch (err) {
        if (
          requestId &&
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          const replay = await this.prisma.partBarcodePrintLog.findUnique({
            where: { requestId },
          });
          if (replay) {
            if (
              replay.partId !== partContext.partId ||
              replay.pieceIndex !== partContext.pieceIndex
            ) {
              throw new ConflictException('درخواست تکراری چاپ با مشخصات متفاوت است.');
            }
            loggedAction = replay.action;
            updatedPrintCount = partContext.printCount;
            idempotentFromRace = true;
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }
    }

    return {
      printed: !dto.renderOnly,
      renderOnly: Boolean(dto.renderOnly),
      idempotent: idempotentFromRace,
      action: loggedAction,
      pieceIndex: partContext?.pieceIndex,
      printCount: partContext
        ? (updatedPrintCount ?? partContext.printCount)
        : undefined,
      copies,
      target: resolvedTargetLabel,
      label: labelSummary,
      tsplBase64,
    };
  }

  async getSettings() {
    const existing = await this.prisma.labelSettings.findUnique({
      where: { id: 'singleton' },
    });
    if (!existing) {
      // رول مغازه همیشه ۱۰ سانتی است؛ برچسب پیش‌فرض ۳ تایی روی همان رول.
      return this.prisma.labelSettings.create({
        data: {
          id: 'singleton',
          mediaWidthMm: 104,
          widthMm: 34,
          heightMm: 25,
          gapMm: 2,
        },
      });
    }
    if (existing.mediaWidthMm == null) {
      return this.prisma.labelSettings.update({
        where: { id: 'singleton' },
        data: { mediaWidthMm: 104 },
      });
    }
    return existing;
  }

  async updateSettings(dto: {
    columns?: number;
    widthMm?: number;
    heightMm?: number;
    gapMm?: number;
    showName?: boolean;
    showBarcodeText?: boolean;
    cropMarks?: boolean;
    footerText?: string;
    mediaWidthMm?: number | null;
    printerName?: string | null;
    printerHost?: string | null;
    printerPort?: number | null;
  }) {
    await this.getSettings();
    // خالی‌کردنِ متن هم باید کار کند؛ null → پاک‌کردنِ مقدار قبلی.
    const data: any = { ...dto };
    if (dto.mediaWidthMm !== undefined) {
      data.mediaWidthMm = dto.mediaWidthMm ?? 104;
    }
    if (data.footerText !== undefined) {
      data.footerText = data.footerText?.trim() ? data.footerText.trim() : null;
    }
    if (data.printerName !== undefined) {
      data.printerName = data.printerName?.trim() ? data.printerName.trim() : null;
    }
    if (data.printerHost !== undefined) {
      data.printerHost = data.printerHost?.trim() ? data.printerHost.trim() : null;
    }
    return this.prisma.labelSettings.update({
      where: { id: 'singleton' },
      data,
    });
  }

  async productLabel(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        brand: true,
        vehicleModel: true,
      },
    });

    if (!product) {
      throw new NotFoundException('کالا پیدا نشد');
    }

    return {
      id: product.id,
      name: product.name,
      sku: product.sku,
      brandName: product.brand?.name ?? null,
      vehicleModelName: product.vehicleModel?.name ?? null,
      // بارکد چاپی = کد حسابداری (SKU). قبلاً internalBarcode چاپ می‌شد که یک
      // UUID سی‌وشش‌کاراکتری است: روی لیبل قطعه جا نمی‌شود، کند خوانده می‌شود،
      // و اگر لیبل خط بخورد کسی نمی‌تواند دستی تایپش کند.
      // اگر کالا کد عددی نداشته باشد (کدهای موقت قدیمی)، به internalBarcode
      // برمی‌گردیم تا لیبل بدون بارکد چاپ نشود.
      barcode: isNumericSku(product.sku)
        ? product.sku
        : product.internalBarcode,
      qrCode: await this.qr(
        isNumericSku(product.sku) ? product.sku : product.internalBarcode,
      ),
    };
  }

  async bulkLocationLabels(ids: string[]) {
    return Promise.all(ids.map((id) => this.locationLabel(id)));
  }

  async bulkProductLabels(ids: string[]) {
    return Promise.all(ids.map((id) => this.productLabel(id)));
  }

  async bulkLocationLabelsPdf(
    ids: string[],
    columns?: number,
    paper: LabelPaper = 'A4',
  ): Promise<string> {
    const labels = await this.bulkLocationLabels(ids);

    const html = buildSheetLabelHtml(labels, columns, paper);

    return html;
  }

  /*
   * برگهٔ نیم‌برگ — هر لیبل دقیقاً نیمی از کاغذ (A5 → دو A6).
   * مسیرِ مستقل از دیالوگ؛ خروجی در تبِ نو باز می‌شود و اندازه کاغذ را رعایت
   * می‌کند، برخلاف چاپِ داخلِ ادمین که کاربر لیبلِ کوچک می‌گرفت.
   */
  async halfSheetLocationLabelsPdf(
    ids: string[],
    opts: HalfSheetLocationOptions = {},
  ): Promise<string> {
    if (!ids || ids.length === 0) {
      throw new BadRequestException('هیچ موقعیتی انتخاب نشده است');
    }
    const labels = await this.bulkLocationLabels(ids);
    return buildHalfSheetLocationHtml(labels, opts);
  }

  // چاپ کل زیرمجموعه یک موقعیت
  async treeLocationLabelsPdf(
    rootId: string,
    columns?: number,
    paper: LabelPaper = 'A4',
  ): Promise<string> {
    const root = await this.prisma.location.findUnique({
      where: {
        id: rootId,
      },
    });

    if (!root) {
      throw new NotFoundException('موقعیت پیدا نشد');
    }

    const locations = await this.prisma.location.findMany({
      where: {
        OR: [
          {
            id: root.id,
          },
          {
            path: {
              startsWith: root.path + ' > ',
            },
          },
        ],

        isActive: true,
      },

      orderBy: [
        {
          depth: 'asc',
        },

        {
          sortOrder: 'asc',
        },

        {
          name: 'asc',
        },
      ],
    });

    const labels = await Promise.all(
      locations.map((l) => this.locationLabel(l.id)),
    );

    const html = buildSheetLabelHtml(labels, columns, paper);

    return html;
  }
  async childrenLocationLabelsPdf(
    parentId: string,
    columns?: number,
    paper: LabelPaper = 'A4',
  ): Promise<string> {
    const parent = await this.prisma.location.findUnique({
      where: {
        id: parentId,
      },
    });

    if (!parent) {
      throw new NotFoundException('موقعیت پیدا نشد');
    }

    const children = await this.prisma.location.findMany({
      where: {
        parentId: parent.id,
        isActive: true,
      },

      orderBy: [
        {
          sortOrder: 'asc',
        },
        {
          name: 'asc',
        },
      ],
    });

    if (children.length === 0) {
      throw new NotFoundException('زیرمجموعه‌ای برای چاپ وجود ندارد');
    }

    const labels = await Promise.all(
      children.map((location) => this.locationLabel(location.id)),
    );

    const html = buildSheetLabelHtml(labels, columns, paper);

    return html;
  }
  async rowShelvesLabelsPdf(
    rowId: string,
    columns?: number,
    paper: LabelPaper = 'A4',
  ): Promise<string> {
    const row = await this.prisma.location.findUnique({
      where: {
        id: rowId,
      },
    });

    if (!row) {
      throw new NotFoundException('ردیف پیدا نشد');
    }

    const shelves = await this.prisma.location.findMany({
      where: {
        parentId: row.id,

        type: {
          name: 'قفسه',
        },
      },

      orderBy: {
        code: 'asc',
      },
    });

    if (!shelves.length) {
      throw new NotFoundException('برای این ردیف قفسه‌ای وجود ندارد');
    }

    const labels = await Promise.all(
      shelves.map((s) => this.locationLabel(s.id)),
    );

    const html = buildSheetLabelHtml(labels, columns, paper);

    return html;
  }
  async filteredChildrenLabelsPdf(
    parentId: string,
    typeName: string,
    columns?: number,
    paper: LabelPaper = 'A4',
  ): Promise<string> {
    const parent = await this.prisma.location.findUnique({
      where: {
        id: parentId,
      },
    });

    if (!parent) {
      throw new NotFoundException('موقعیت پیدا نشد');
    }

    const locations = await this.prisma.location.findMany({
      where: {
        parentId: parent.id,

        isActive: true,

        type: {
          name: typeName,
        },
      },

      orderBy: [
        {
          sortOrder: 'asc',
        },
        {
          code: 'asc',
        },
      ],
    });

    if (!locations.length) {
      throw new NotFoundException(`موردی با نوع ${typeName} پیدا نشد`);
    }

    const labels = await Promise.all(
      locations.map((location) => this.locationLabel(location.id)),
    );

    const html = buildSheetLabelHtml(labels, columns, paper);

    return html;
  }

  // چاپ لیبل محصول به‌تعداد (هر آیتم: کالا + quantity کپی) با تنظیمات چاپ.
  // بارکد = SKU (کد کوتاهِ حسابداری که فروشِ بارکدی هم با آن مطابقت می‌کند) نه
  // internalBarcode طولانی و بد-اسکن. کپی‌ها اینجا با quantity ساخته می‌شوند، پس
  // copies در options روی ۱ می‌ماند.
  async productLabelsPdf(
    items: { productId: string; quantity: number }[],
    opts: ProductSheetOptions = {},
  ): Promise<string> {
    const ids = items.map((i) => i.productId);
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, sku: true, internalBarcode: true },
    });
    const byId = new Map(products.map((p) => [p.id, p]));

    const labels: ProductLabelData[] = [];
    for (const item of items) {
      const p = byId.get(item.productId);
      if (!p) continue;
      const label: ProductLabelData = {
        name: p.name,
        barcode: isNumericSku(p.sku) ? p.sku : p.internalBarcode,
      };
      const copies = Math.max(1, Math.min(500, Math.floor(item.quantity) || 1));
      for (let i = 0; i < copies; i++) labels.push(label);
    }

    if (labels.length === 0) {
      throw new NotFoundException('محصولی برای چاپ لیبل پیدا نشد');
    }

    const html = buildProductSheetLabelHtml(labels, {
      ...opts,
      copies: 1,
      footerText: opts.footerText,
    });
    return html;
  }

  // چاپ لیبلِ «کل موجودیِ واردشده»: هر کالا به تعداد مجموع موجودی‌اش (جمعِ همه‌ی
  // مکان‌ها) — برای لیبل‌زدن یک‌جای هرچیزی که تا حالا شمرده/وارد شده.
  async stockLabelsPdf(opts: ProductSheetOptions = {}): Promise<string> {
    const grouped = await this.prisma.inventory.groupBy({
      by: ['productId'],
      where: { quantity: { gt: 0 } },
      _sum: { quantity: true },
    });
    const items = grouped.map((g) => ({
      productId: g.productId,
      quantity: g._sum.quantity ?? 0,
    }));
    return this.productLabelsPdf(items, opts);
  }

  /*
   * PDF رول حرارتی: هر صفحه = یک تکه‌ی رول (عرض رول × ارتفاع لیبل) با چند
   * لیبل کنار هم — دقیقاً همان چیزی که پرینتر حرارتی باید ببیند. پرینت با
   * Scale=100% و بدون هدر/فوتر.
   *
   * items خالی = «کل موجودیِ واردشده» (هر کالا به تعداد مجموع موجودی‌اش).
   */
  async rollLabelsPdf(
    items: { productId: string; quantity: number }[] | null,
    opts: RollSheetOptions,
  ): Promise<Buffer> {
    let resolved = items;
    if (!resolved || resolved.length === 0) {
      const grouped = await this.prisma.inventory.groupBy({
        by: ['productId'],
        where: { quantity: { gt: 0 } },
        _sum: { quantity: true },
      });
      resolved = grouped.map((g) => ({
        productId: g.productId,
        quantity: g._sum.quantity ?? 0,
      }));
    }

    const ids = resolved.map((i) => i.productId);
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, sku: true, internalBarcode: true },
    });
    const byId = new Map(products.map((p) => [p.id, p]));

    const labels: ProductLabelData[] = [];
    for (const item of resolved) {
      const p = byId.get(item.productId);
      if (!p) continue;
      const label: ProductLabelData = {
        name: p.name,
        barcode: isNumericSku(p.sku) ? p.sku : p.internalBarcode,
      };
      const copies = Math.max(1, Math.min(500, Math.floor(item.quantity) || 1));
      for (let i = 0; i < copies; i++) labels.push(label);
    }

    if (labels.length === 0) {
      throw new NotFoundException('محصولی برای چاپ لیبل پیدا نشد');
    }

    return buildRollProductPdf(labels, opts);
  }

  /*
   * PDF واقعی رول قفسه (مثل 100200_big): MediaBox = عرض رول × ارتفاع برچسب،
   * QR + عدد Helvetica-Bold. HTML فقط برای پیش‌نمایش داخلی نگه داشته شده.
   */
  async rollLocationLabelsPdf(
    ids: string[],
    opts: RollLocationOptions,
  ): Promise<Buffer> {
    const labels = await this.bulkLocationLabels(ids);
    if (!labels.length) {
      throw new NotFoundException('موقعیتی برای چاپ لیبل پیدا نشد');
    }
    return buildRollLocationPdf(labels, {
      widthMm: opts.widthMm,
      heightMm: opts.heightMm,
      mediaWidthMm: opts.mediaWidthMm ?? 104,
    });
  }

  /** پیش‌نمایش HTML رول قفسه (تب مرورگر) — چاپ نهایی از PDF واقعی است. */
  async rollLocationLabelsHtmlPreview(
    ids: string[],
    opts: RollLocationOptions,
  ): Promise<string> {
    const labels = await this.bulkLocationLabels(ids);
    return buildRollLocationHtml(labels, {
      ...opts,
      mediaWidthMm: opts.mediaWidthMm ?? 104,
    });
  }
}
