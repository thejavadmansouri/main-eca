import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ProductionOrderStatus } from '@prisma/client';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { SystemLocationsService } from '../inventory/system-locations.service';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import {
  DeliverPurchasedSheetLineDto,
  DeliverPurchasedSheetsDto,
} from './dto/workshop-sheet-delivery.dto';
import { WoodIndustryService } from './wood-industry.service';

const AUDIT_ACTION = 'WORKSHOP_SHEET_DELIVERY';
const SOURCE_PREFIX = 'WORKSHOP_DELIVERY:';
const OPEN_ORDER_STATUSES = [
  ProductionOrderStatus.DRAFT,
  ProductionOrderStatus.PLANNED,
  ProductionOrderStatus.IN_PROGRESS,
  ProductionOrderStatus.QUALITY_CHECK,
];

type PurchaseRow = {
  id: string;
  number: number;
  status: string;
  warehouseId: string;
};

type PurchaseLineRow = {
  id: string;
  productId: string;
  locationId: string;
  quantity: number;
};

type ResolvedDeliveryLine = {
  purchaseLineId: string;
  productId: string;
  quantity: number;
  sourceLocationId: string;
  purchasedQuantity: number;
};

export type WorkshopSheetDeliveryLine = {
  purchaseLineId: string;
  productId: string;
  quantity: number;
  locationId: string;
  workshopLocationId: string;
  moved: boolean;
  deliveredQuantity: number;
  remainingQuantity: number;
};

export type WorkshopSheetDeliveryRequestLine = {
  purchaseLineId: string;
  productId: string;
  quantity: number;
};

export type WorkshopSheetDeliveryRequest = {
  deliveryRef: string;
  note: string | null;
  lines: WorkshopSheetDeliveryRequestLine[];
};

export type WorkshopSheetDeliveryResult = {
  id: string;
  purchaseId: string;
  purchaseNumber?: number;
  deliveryRef: string;
  replayed: boolean;
  workshopLocationId?: string;
  lines?: WorkshopSheetDeliveryLine[];
  request?: WorkshopSheetDeliveryRequest;
  reconciledOrderIds?: string[];
  reconciledOrderCodes?: string[];
  note?: string;
};

export type WorkshopSheetDeliverySummaryLine = {
  purchaseLineId: string;
  productId: string;
  productName: string;
  sku: string | null;
  unit: string | null;
  locationId: string;
  locationName: string;
  purchasedQuantity: number;
  deliveredQuantity: number;
  remainingQuantity: number;
  alreadyInWorkshop: boolean;
};

export type WorkshopSheetDeliverySummary = {
  purchaseId: string;
  purchaseNumber?: number;
  status: string;
  workshopLocationId: string;
  lines: WorkshopSheetDeliverySummaryLine[];
};

/** ترتیبِ ثابت برای مقایسهٔ payload در idempotency. */
function normalizeRequestLines(
  lines: WorkshopSheetDeliveryRequestLine[],
): WorkshopSheetDeliveryRequestLine[] {
  return [...lines].sort((a, b) =>
    a.purchaseLineId.localeCompare(b.purchaseLineId),
  );
}

@Injectable()
export class WorkshopSheetDeliveriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: InventoryOperationService,
    private readonly systemLocations: SystemLocationsService,
    private readonly wood: WoodIndustryService,
    private readonly events: EventsGateway,
  ) {}

  /**
   * تحویلِ واقعیِ ورق‌های یک فاکتور خرید به موجودی کارگاه.
   *
   * برخلاف نسخهٔ قبلی، کلِ ردیف جابه‌جا نمی‌شود: هر درخواست فقط تعدادِ واقعیِ
   * همان تحویل را می‌آورد. جمعِ تحویل‌های قبلیِ همان ردیف (حتی با refهای متفاوت)
   * از AuditLog خوانده می‌شود و از تعدادِ خریداری‌شده کم می‌شود؛ پس ۶+۴ از ۱۰
   * مجاز است و ۱۱ رد می‌شود.
   *
   * برای فاکتورهایی که قبلاً موجودی‌شان ثبت شده، فقط TRANSFER انجام می‌شود تا
   * موجودی دوباره وارد نشود (بدون double counting). اگر ردیف از قبل در مکان
   * کارگاه باشد، حرکت انجام نمی‌شود و فقط سند تحویل ثبت می‌گردد.
   */
  async deliver(
    purchaseId: string,
    dto: DeliverPurchasedSheetsDto,
    userId?: string,
  ): Promise<WorkshopSheetDeliveryResult> {
    const deliveryRef = dto.deliveryRef.trim();
    const note = dto.note?.trim() || undefined;
    const action = `${AUDIT_ACTION}:${deliveryRef}`;

    const result = await this.prisma.$transaction(async (tx) => {
      // قفلِ فاکتور خرید تا دو تحویلِ هم‌زمان نتوانند سقف را رد کنند.
      const [purchase] = await tx.$queryRaw<PurchaseRow[]>`
        SELECT id, number, status, "warehouseId"
        FROM "PurchaseInvoice"
        WHERE id = ${purchaseId}
        FOR UPDATE
      `;
      if (!purchase) {
        throw new NotFoundException({
          error: 'PURCHASE_NOT_FOUND',
          message: 'فاکتور خرید پیدا نشد',
        });
      }

      const purchaseLines = await tx.inventoryLog.findMany({
        where: { purchaseId, action: 'IN' },
        select: {
          id: true,
          productId: true,
          locationId: true,
          quantity: true,
        },
        orderBy: { createdAt: 'asc' },
      });
      if (!purchaseLines.length) {
        throw new BadRequestException({
          error: 'PURCHASE_HAS_NO_LINES',
          message: 'فاکتور خرید قلمی برای تحویل ندارد',
        });
      }

      const resolved = this.resolveDeliveryLines(
        dto.lines ?? [],
        purchaseLines,
      );

      const previous = await tx.auditLog.findFirst({
        where: {
          action,
          entity: 'PurchaseInvoice',
          entityId: purchaseId,
        },
        select: { id: true, newData: true },
      });
      if (previous) {
        const prior = (previous.newData ??
          {}) as unknown as Partial<WorkshopSheetDeliveryResult>;
        if (!this.isSamePayload(prior, deliveryRef, note, resolved)) {
          throw new ConflictException({
            error: 'DELIVERY_REF_CONFLICT',
            deliveryRef,
            message:
              'این شماره تحویل قبلاً با مشخصات دیگری ثبت شده است — همان ref فقط با همان مقادیر قابل تکرار است',
          });
        }
        return {
          ...prior,
          id: previous.id,
          purchaseId,
          deliveryRef,
          replayed: true,
        };
      }

      if (purchase.status === 'CANCELLED') {
        throw new ConflictException({
          error: 'PURCHASE_CANCELLED',
          message: 'فاکتور خرید باطل‌شده قابل تحویل به کارگاه نیست',
        });
      }

      const workshopLocationId = await this.systemLocations.workshop(
        tx,
        purchase.warehouseId,
      );

      // جمعِ همهٔ تحویل‌های قبلیِ همین فاکتور، مستقل از deliveryRef.
      const priorDeliveries = await tx.auditLog.findMany({
        where: {
          action: { startsWith: `${AUDIT_ACTION}:` },
          entity: 'PurchaseInvoice',
          entityId: purchaseId,
        },
        select: { newData: true },
      });
      const delivered = this.deliveredByLine(purchaseLines, priorDeliveries);

      // اول همهٔ سقف‌ها بررسی می‌شوند تا در صورت خطا هیچ حرکتی انجام نشده باشد.
      for (const line of resolved) {
        const already = delivered.get(line.purchaseLineId) ?? 0;
        if (already + line.quantity > line.purchasedQuantity) {
          throw new ConflictException({
            error: 'OVER_DELIVERY',
            purchaseLineId: line.purchaseLineId,
            productId: line.productId,
            purchasedQuantity: line.purchasedQuantity,
            deliveredQuantity: already,
            requestedQuantity: line.quantity,
            remainingQuantity: Math.max(0, line.purchasedQuantity - already),
            message: 'تحویل بیش از تعداد خریداری‌شدهٔ همین ردیف مجاز نیست',
          });
        }
      }

      const source = SOURCE_PREFIX + deliveryRef;
      const deliveredLines: WorkshopSheetDeliveryLine[] = [];

      for (const line of resolved) {
        const moved = line.sourceLocationId !== workshopLocationId;
        if (moved) {
          await this.stock.execute(
            {
              type: 'TRANSFER',
              productId: line.productId,
              locationId: line.sourceLocationId,
              toLocationId: workshopLocationId,
              quantity: line.quantity,
              userId: userId ?? null,
              source,
              note:
                note || `تحویل ورق فاکتور خرید ${purchase.number} به کارگاه`,
            },
            tx,
          );
        }
        const deliveredQuantity =
          (delivered.get(line.purchaseLineId) ?? 0) + line.quantity;
        deliveredLines.push({
          purchaseLineId: line.purchaseLineId,
          productId: line.productId,
          quantity: line.quantity,
          locationId: line.sourceLocationId,
          workshopLocationId,
          moved,
          deliveredQuantity,
          remainingQuantity: Math.max(
            0,
            line.purchasedQuantity - deliveredQuantity,
          ),
        });
      }

      const productIds = [...new Set(resolved.map((line) => line.productId))];
      const orders = await tx.productionOrder.findMany({
        where: {
          status: { in: OPEN_ORDER_STATUSES },
          OR: [{ warehouseId: purchase.warehouseId }, { warehouseId: null }],
          bom: { items: { some: { materialId: { in: productIds } } } },
        },
        select: {
          id: true,
          code: true,
          bomId: true,
          targetQuantity: true,
          warehouseId: true,
        },
        take: 500,
      });

      for (const order of orders) {
        await this.wood.syncOrderShortages(tx, order);
      }

      const request: WorkshopSheetDeliveryRequest = {
        deliveryRef,
        note: note ?? null,
        lines: resolved.map((line) => ({
          purchaseLineId: line.purchaseLineId,
          productId: line.productId,
          quantity: line.quantity,
        })),
      };

      const delivery: Omit<WorkshopSheetDeliveryResult, 'id' | 'replayed'> = {
        deliveryRef,
        purchaseId,
        purchaseNumber: purchase.number,
        workshopLocationId,
        lines: deliveredLines,
        request,
        reconciledOrderIds: orders.map((order) => order.id),
        reconciledOrderCodes: orders.map((order) => order.code),
        ...(note ? { note } : {}),
      };

      const audit = await tx.auditLog.create({
        data: {
          userId: userId ?? null,
          action,
          entity: 'PurchaseInvoice',
          entityId: purchaseId,
          newData: delivery,
        },
        select: { id: true },
      });

      return {
        ...delivery,
        id: audit.id,
        replayed: false,
      };
    });

    this.events.broadcast({ type: 'stock.changed' });
    this.events.broadcast({ type: 'workshop.changed' });
    return result;
  }

  /**
   * وضعیتِ تحویلِ یک فاکتور برای فرم: هر ردیف خرید، تعداد تحویل‌شده و
   * باقی‌مانده. UI با همین، ورودیِ تعدادِ واقعی را می‌سازد و از فرستادن مقدار
   * بیش از باقی‌مانده جلوگیری می‌کند.
   */
  async summary(purchaseId: string): Promise<WorkshopSheetDeliverySummary> {
    const purchase = await this.prisma.purchaseInvoice.findUnique({
      where: { id: purchaseId },
      select: {
        id: true,
        number: true,
        status: true,
        warehouseId: true,
      },
    });
    if (!purchase) {
      throw new NotFoundException({
        error: 'PURCHASE_NOT_FOUND',
        message: 'فاکتور خرید پیدا نشد',
      });
    }

    const lines = await this.prisma.inventoryLog.findMany({
      where: { purchaseId, action: 'IN' },
      select: {
        id: true,
        productId: true,
        locationId: true,
        quantity: true,
        product: { select: { id: true, name: true, sku: true, unit: true } },
        location: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const workshopLocationId = await this.systemLocations.workshop(
      this.prisma,
      purchase.warehouseId,
    );

    const priorDeliveries = await this.prisma.auditLog.findMany({
      where: {
        action: { startsWith: `${AUDIT_ACTION}:` },
        entity: 'PurchaseInvoice',
        entityId: purchaseId,
      },
      select: { newData: true },
    });
    const delivered = this.deliveredByLine(
      lines.map((line) => ({
        id: line.id,
        productId: line.productId,
        locationId: line.locationId,
        quantity: line.quantity,
      })),
      priorDeliveries,
    );

    return {
      purchaseId: purchase.id,
      purchaseNumber: purchase.number,
      status: purchase.status,
      workshopLocationId,
      lines: lines.map((line) => {
        const deliveredQuantity = delivered.get(line.id) ?? 0;
        const alreadyInWorkshop = line.locationId === workshopLocationId;
        return {
          purchaseLineId: line.id,
          productId: line.productId,
          productName: line.product?.name ?? '',
          sku: line.product?.sku ?? null,
          unit: line.product?.unit ?? null,
          locationId: line.locationId,
          locationName: line.location?.name ?? '',
          purchasedQuantity: line.quantity,
          deliveredQuantity,
          remainingQuantity: alreadyInWorkshop
            ? 0
            : Math.max(0, line.quantity - deliveredQuantity),
          alreadyInWorkshop,
        };
      }),
    };
  }

  /**
   * ردیف‌های درخواست را به ردیفِ واقعیِ خرید وصل می‌کند.
   *
   * `productId` تنهایی فقط وقتی کافی است که آن کالا در فاکتور یک ردیف داشته
   * باشد؛ وگرنه باید `purchaseLineId` بیاید تا سقف و مبدأ هر ردیف دقیق بماند.
   */
  private resolveDeliveryLines(
    requestLines: DeliverPurchasedSheetLineDto[],
    purchaseLines: PurchaseLineRow[],
  ): ResolvedDeliveryLine[] {
    if (!Array.isArray(requestLines) || !requestLines.length) {
      throw new BadRequestException({
        error: 'DELIVERY_LINES_REQUIRED',
        message: 'حداقل یک ردیف با تعداد واقعی لازم است',
      });
    }

    const byId = new Map(purchaseLines.map((line) => [line.id, line]));
    const byProduct = new Map<string, PurchaseLineRow[]>();
    for (const line of purchaseLines) {
      const rows = byProduct.get(line.productId) ?? [];
      rows.push(line);
      byProduct.set(line.productId, rows);
    }

    const seen = new Set<string>();

    return requestLines.map((requested, lineIndex) => {
      if (!Number.isInteger(requested.quantity) || requested.quantity <= 0) {
        throw new BadRequestException({
          error: 'INVALID_DELIVERY_QUANTITY',
          lineIndex,
          quantity: requested.quantity,
          message: 'تعداد تحویل باید عدد صحیح و بزرگ‌تر از صفر باشد',
        });
      }

      let target: PurchaseLineRow | undefined;
      if (requested.purchaseLineId) {
        target = byId.get(requested.purchaseLineId);
        if (!target) {
          throw new BadRequestException({
            error: 'PURCHASE_LINE_NOT_FOUND',
            lineIndex,
            purchaseLineId: requested.purchaseLineId,
            message: 'ردیف خرید پیدا نشد یا به این فاکتور تعلق ندارد',
          });
        }
        if (requested.productId && requested.productId !== target.productId) {
          throw new BadRequestException({
            error: 'PURCHASE_LINE_PRODUCT_MISMATCH',
            lineIndex,
            purchaseLineId: target.id,
            productId: requested.productId,
            message: 'کالای اعلام‌شده با ردیف خرید نمی‌خواند',
          });
        }
      } else if (requested.productId) {
        const matches = byProduct.get(requested.productId) ?? [];
        if (!matches.length) {
          throw new BadRequestException({
            error: 'PURCHASE_LINE_NOT_FOUND',
            lineIndex,
            productId: requested.productId,
            message: 'این کالا در فاکتور خرید نیست',
          });
        }
        if (matches.length > 1) {
          throw new BadRequestException({
            error: 'AMBIGUOUS_PURCHASE_LINE',
            lineIndex,
            productId: requested.productId,
            message:
              'این کالا چند ردیف در فاکتور دارد؛ شناسهٔ ردیف خرید را بفرستید',
          });
        }
        target = matches[0];
      } else {
        throw new BadRequestException({
          error: 'PURCHASE_LINE_REQUIRED',
          lineIndex,
          message: 'شناسهٔ ردیف خرید یا کالا لازم است',
        });
      }

      if (seen.has(target.id)) {
        throw new BadRequestException({
          error: 'DUPLICATE_DELIVERY_LINE',
          lineIndex,
          purchaseLineId: target.id,
          message: 'یک ردیف خرید در این تحویل دو بار آمده است',
        });
      }
      seen.add(target.id);

      return {
        purchaseLineId: target.id,
        productId: target.productId,
        quantity: requested.quantity,
        sourceLocationId: target.locationId,
        purchasedQuantity: target.quantity,
      };
    });
  }

  /** جمعِ تعدادِ واقعیِ تحویل‌شدهٔ هر ردیف خرید از AuditLogهای قبلی. */
  private deliveredByLine(
    purchaseLines: PurchaseLineRow[],
    deliveries: Array<{ newData: Prisma.JsonValue | null }>,
  ): Map<string, number> {
    const byId = new Map(purchaseLines.map((line) => [line.id, line]));
    const byProductLocation = new Map(
      purchaseLines.map((line) => [
        `${line.productId}::${line.locationId}`,
        line.id,
      ]),
    );
    const byProduct = new Map<string, PurchaseLineRow[]>();
    for (const line of purchaseLines) {
      const rows = byProduct.get(line.productId) ?? [];
      rows.push(line);
      byProduct.set(line.productId, rows);
    }

    const result = new Map<string, number>();
    const add = (id: string, quantity: number) => {
      result.set(id, (result.get(id) ?? 0) + quantity);
    };

    for (const delivery of deliveries) {
      const data = delivery.newData as Record<string, unknown> | null;
      if (!data || !Array.isArray(data.lines)) continue;

      for (const raw of data.lines) {
        if (!raw || typeof raw !== 'object') continue;
        const line = raw as Record<string, unknown>;
        const quantity = Number(line.quantity);
        if (!Number.isFinite(quantity) || quantity <= 0) continue;

        let id: string | undefined;
        if (
          typeof line.purchaseLineId === 'string' &&
          byId.has(line.purchaseLineId)
        ) {
          id = line.purchaseLineId;
        }
        if (
          !id &&
          typeof line.productId === 'string' &&
          typeof line.locationId === 'string'
        ) {
          id = byProductLocation.get(`${line.productId}::${line.locationId}`);
        }
        if (!id && typeof line.productId === 'string') {
          const matches = byProduct.get(line.productId) ?? [];
          if (matches.length === 1) id = matches[0].id;
        }
        if (id) add(id, quantity);
      }
    }

    return result;
  }

  /**
   * همان ref فقط وقتی replay می‌شود که payload (ردیف‌ها و تعدادها و توضیح)
   * دقیقاً همان قبلی باشد. درخواست با همان ref و مقدار متفاوت، خطاست.
   */
  private isSamePayload(
    prior: Partial<WorkshopSheetDeliveryResult>,
    deliveryRef: string,
    note: string | undefined,
    resolved: ResolvedDeliveryLine[],
  ): boolean {
    const requested = normalizeRequestLines(
      resolved.map((line) => ({
        purchaseLineId: line.purchaseLineId,
        productId: line.productId,
        quantity: line.quantity,
      })),
    );

    if (prior.request && Array.isArray(prior.request.lines)) {
      if (
        prior.request.deliveryRef &&
        prior.request.deliveryRef !== deliveryRef
      ) {
        return false;
      }
      if ((prior.request.note ?? null) !== (note ?? null)) return false;
      const previousLines = normalizeRequestLines(prior.request.lines);
      return JSON.stringify(previousLines) === JSON.stringify(requested);
    }

    // سندهای قدیمی فیلد request ندارند؛ فقط ردیف‌ها قابل مقایسه‌اند.
    const previousLines = prior.lines ?? [];
    if (previousLines.length !== resolved.length) return false;
    const remaining = [...previousLines];
    for (const line of resolved) {
      const index = remaining.findIndex(
        (previous) =>
          previous.productId === line.productId &&
          previous.quantity === line.quantity &&
          (!previous.locationId ||
            previous.locationId === line.sourceLocationId),
      );
      if (index < 0) return false;
      remaining.splice(index, 1);
    }
    return true;
  }
}
