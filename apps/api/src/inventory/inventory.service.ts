import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { ReservationService } from './reservation.service';
import {
  WarehouseAccessService,
  type WarehouseAccessActor,
} from '../warehouses/warehouse-access.service';

@Injectable()
export class InventoryService {
  constructor(
    private prisma: PrismaService,
    private operation: InventoryOperationService,
    private reservations: ReservationService,
    @Optional() private warehouseAccess?: WarehouseAccessService,
  ) {}

  private findProductByBarcodeWhere(rawBarcode: string) {
    const code = (rawBarcode || '').trim();
    return {
      deletedAt: null,
      OR: [
        { barcodes: { some: { barcode: code } } },
        { internalBarcode: code },
        { sku: code },
      ],
    };
  }

  private async resolveDefaultCategoryId(): Promise<string | undefined> {
    if (!this.prisma.category?.findFirst) return undefined;
    const existing = await this.prisma.category.findFirst({
      where: { OR: [{ name: 'عمومی' }, { code: 'GENERAL' }] },
      select: { id: true },
    });
    if (existing) return existing.id;
    if (!this.prisma.category?.create) return undefined;
    try {
      const created = await this.prisma.category.create({
        data: { name: 'عمومی', code: 'GENERAL' },
        select: { id: true },
      });
      return created.id;
    } catch {
      const retry = await this.prisma.category.findFirst({
        where: { OR: [{ name: 'عمومی' }, { code: 'GENERAL' }] },
        select: { id: true },
      });
      return retry?.id;
    }
  }

  async create(dto: any, user?: WarehouseAccessActor) {
    await this.warehouseAccess?.assertLocationAccess(user, dto.locationId);
    if (dto.unitPrice != null && (!Number.isFinite(Number(dto.unitPrice)) || Number(dto.unitPrice) < 0)) {
      throw new BadRequestException('بهای واحد ورود باید عددی نامنفی باشد.');
    }

    // اطمینان از داشتن دسته‌بندی برای کالاهای فاقد دسته (پیش‌فرض «عمومی»)
    if (this.prisma.product?.findUnique && this.prisma.product?.update) {
      const product = await this.prisma.product.findUnique({
        where: { id: dto.productId },
        select: { id: true, categoryId: true },
      });
      if (product && !product.categoryId) {
        const resolvedCatId =
          dto.categoryId?.trim() || (await this.resolveDefaultCategoryId());
        if (resolvedCatId) {
          await this.prisma.product.update({
            where: { id: product.id },
            data: { categoryId: resolvedCatId },
          });
        }
      }
    }

    const unitPrice =
      dto.withoutPrice === true || dto.unitPrice === null
        ? null
        : dto.unitPrice !== undefined
          ? Number(dto.unitPrice)
          : (
              await this.prisma.productPrice.findFirst({
                where: { productId: dto.productId },
                orderBy: { createdAt: 'desc' },
                select: { purchasePrice: true },
              })
            )?.purchasePrice ?? null;

    return this.operation.execute({
      type: 'IN',
      unitPrice,

      productId: dto.productId,

      locationId: dto.locationId,

      quantity: dto.quantity,

      note: dto.note,

      userId: dto.userId,

      source: 'MANUAL',
    });
  }

  async adjust(dto: any, user?: WarehouseAccessActor) {
    await this.warehouseAccess?.assertLocationAccess(user, dto.locationId);
    return this.operation.execute({
      type: 'ADJUST',
      productId: dto.productId,
      locationId: dto.locationId,
      targetQuantity: dto.targetQuantity,
      note: dto.note,
      source: 'MANUAL',
      userId: dto.userId,
    });
  }

  async out(dto: any, user?: WarehouseAccessActor) {
    await this.warehouseAccess?.assertLocationAccess(user, dto.locationId);
    // موجودی داخل InventoryOperationService.execute به‌صورت اتمیک (داخل تراکنش) چک می‌شه؛
    // چک جداگانه‌ی اینجا حذف شد چون race condition ایجاد می‌کرد (بین این چک و اجرای عملیات).
    return this.operation.execute({
      type: 'SALE',

      productId: dto.productId,

      locationId: dto.locationId,

      quantity: dto.quantity,

      unitPrice: dto.unitPrice,

      note: dto.note,

      userId: dto.userId,

      source: 'SALE',
    });
  }

  // اسکن بارکد برای فروش: کالا را از بارکد/SKU/شماره‌فنی/بارکد داخلی پیدا کن و
  // موجودی‌اش را در یک درخواست برگردان (یک round-trip → فروش سریع پشت پیشخوان).
  async resolveForSale(rawBarcode: string, user?: WarehouseAccessActor) {
    const code = (rawBarcode || '').trim();
    if (!code) {
      throw new NotFoundException({
        error: 'NOT_FOUND',
        message: 'بارکد خالی است',
      });
    }

    const product = await this.prisma.product.findFirst({
      where: {
        deletedAt: null,
        isActive: true,
        OR: [
          { barcodes: { some: { barcode: code } } },
          { internalBarcode: code },
          { sku: code },
          { partNumber: code },
        ],
      },
      include: { prices: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });

    if (!product) {
      throw new NotFoundException({
        error: 'PRODUCT_NOT_FOUND',
        message: 'کالایی با این بارکد پیدا نشد',
      });
    }

    const [stock, reserved] = await Promise.all([
      this.stockByProduct(product.id, user),
      this.reservations.forProduct(product.id),
    ]);

    const onHand = stock.reduce((sum, r) => sum + r.quantity, 0);

    return {
      product: {
        id: product.id,
        name: product.name,
        sku: product.sku,
        unit: product.unit,
        dimensions: product.dimensions ?? null,
        material: product.material ?? null,
        color: product.color ?? null,
        thicknessMm: product.thicknessMm ?? null,
        salePrice: product.prices?.[0]?.salePrice ?? null,
        minStock: product.minStock,
      },
      stock,
      /*
       * رزرو **هشدار است، نه سد**.
       *
       * فروختنِ جنسی که روی قفسه هست نباید به‌خاطر پیش‌فاکتورِ هفته‌ی پیش
       * متوقف شود؛ مشتری جلوی پیشخوان ایستاده و جنس در دستش است. ولی فروشنده
       * باید بداند که این تعداد به کسِ دیگری قول داده شده — تصمیمش با خودش.
       *
       * `available` می‌تواند منفی شود و همان هم معنادار است: بیشتر از موجودی
       * قول داده شده.
       */
      onHand,
      reserved,
      available: onHand - reserved,
      /*
       * حدِ سفارش تا امروز فقط در یک گزارش زنده بود — کسی باید یادش می‌افتاد
       * آن را باز کند. جایی که واقعاً به‌دردش می‌خورد همین‌جاست: لحظه‌ای که
       * آخرین دانه‌ها دارند فروخته می‌شوند.
       *
       * ملاک `available` است نه `onHand`: جنسی که به کسِ دیگری قول داده شده،
       * برای سفارشِ بعدی موجود نیست.
       */
      belowMinStock:
        product.minStock > 0 && onHand - reserved <= product.minStock,
    };
  }

  // موجودیِ یک کالا به تفکیک مکان — برای صفحه‌ی فروش اپ: «این کالا کجا و چند تا موجوده».
  // فقط مکان‌هایی که موجودیِ مثبت دارند (یعنی ثبت و لیبل خورده‌اند) قابل فروش‌اند.
  async stockByProduct(productId: string, user?: WarehouseAccessActor) {
    const allowed = await this.warehouseAccess?.resolveAllowedWarehouseIds(user);
    const rows = await this.prisma.inventory.findMany({
      where: {
        productId,
        quantity: { gt: 0 },
        ...(allowed != null ? { location: { warehouseId: { in: allowed } } } : {}),
      },
      include: { location: true },
      orderBy: { quantity: 'desc' },
    });
    return rows.map((r) => ({
      locationId: r.locationId,
      locationName: r.location?.name ?? '',
      locationCode: r.location?.code ?? '',
      locationBarcode: r.location?.barcode ?? '',
      locationPath: r.location?.path ?? '',
      quantity: r.quantity,
      // قفسه‌اش حذف/غیرفعال شده ولی جنس رویش مانده — «بی‌صاحب». فروختنی هست،
      // ولی UI باید نشان دهد و در صورت خواست، جابه‌جایش کند.
      stranded: !r.location || !r.location.isActive,
    }));
  }

  async scanBarcode(dto: any, user?: WarehouseAccessActor) {
    await this.warehouseAccess?.assertLocationBarcodeAccess(
      user,
      dto.locationBarcode,
    );

    const code = (dto.barcode || '').trim();
    const product = code
      ? await this.prisma.product.findFirst({
          where: this.findProductByBarcodeWhere(code),
        })
      : null;

    if (!product) {
      throw new NotFoundException({
        error: 'PRODUCT_NOT_FOUND',
        message: 'کالا پیدا نشد',
      });
    }

    const location = await this.prisma.location.findUnique({
      where: {
        barcode: dto.locationBarcode,
      },
    });

    if (!location) {
      throw new NotFoundException({
        error: 'LOCATION_NOT_FOUND',
        message: 'موقعیت پیدا نشد',
      });
    }

    return this.operation.execute({
      type: dto.action || 'IN',

      productId: product.id,

      locationId: location.id,

      quantity: dto.quantity,

      note: 'BARCODE',

      userId: dto.userId,

      source: 'BARCODE',
    });
  }

  async scanOut(dto: any, user?: WarehouseAccessActor) {
    await this.warehouseAccess?.assertLocationAccess(user, dto.locationId);

    const code = (dto.barcode || '').trim();
    const product = code
      ? await this.prisma.product.findFirst({
          where: this.findProductByBarcodeWhere(code),
        })
      : null;

    if (!product) {
      throw new NotFoundException({
        error: 'PRODUCT_NOT_FOUND',
        message: 'کالا پیدا نشد',
      });
    }

    return this.operation.execute({
      type: 'SALE',

      productId: product.id,

      locationId: dto.locationId,

      quantity: dto.quantity,

      note: dto.note || 'Barcode OUT',

      userId: dto.userId,

      source: 'BARCODE',
    });
  }

  async getStock(
    page: number = 1,
    limit: number = 50,
    warehouseId?: string,
    search?: string,
    user?: WarehouseAccessActor,
  ) {
    if (warehouseId) {
      await this.warehouseAccess?.assertWarehouseAccess(user, warehouseId);
    }
    const allowed = await this.warehouseAccess?.resolveAllowedWarehouseIds(user);

    const skip = (page - 1) * limit;
    const where: any = {
      quantity: {
        gt: 0,
      },
    };

    if (warehouseId) {
      where.location = { warehouseId };
    } else if (allowed != null) {
      where.location = { warehouseId: { in: allowed } };
    }

    if (search && search.trim()) {
      const q = search.trim();
      where.product = {
        deletedAt: null,
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { sku: { contains: q, mode: 'insensitive' } },
          { internalBarcode: { contains: q, mode: 'insensitive' } },
          { barcodes: { some: { barcode: { contains: q, mode: 'insensitive' } } } },
        ],
      };
    }

    const [data, total, agg] = await Promise.all([
      this.prisma.inventory.findMany({
        skip,
        take: limit,
        where,
        include: {
          product: {
            include: {
              brand: true,
              category: true,
              vehicleModel: true,
              prices: {
                orderBy: { createdAt: 'desc' },
                take: 1,
              },
            },
          },
          location: {
            include: {
              warehouse: true,
            },
          },
        },
        orderBy: {
          updatedAt: 'desc',
        },
      }),
      this.prisma.inventory.count({ where }),
      this.prisma.inventory.aggregate({
        where,
        _sum: {
          quantity: true,
        },
      }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        totalQuantity: agg._sum?.quantity ?? 0,
      },
    };
  }

  async getValuationSummary(user?: WarehouseAccessActor) {
    const allowed = await this.warehouseAccess?.resolveAllowedWarehouseIds(user);
    const invWhere: any = {
      quantity: { gt: 0 },
      ...(allowed != null ? { location: { warehouseId: { in: allowed } } } : {}),
    };

    const [aggregates, totalCount, uniqueProducts, lowStockRaw, warehouses] =
      await Promise.all([
        this.prisma.inventory.aggregate({
          where: invWhere,
          _sum: {
            quantity: true,
          },
        }),
        this.prisma.inventory.count({
          where: invWhere,
        }),
        this.prisma.inventory.groupBy({
          by: ['productId'],
          where: invWhere,
        }),
        allowed != null
          ? this.prisma.$queryRaw<{ count: bigint }[]>`
              SELECT COUNT(*)::bigint AS count FROM (
                SELECT p."id" FROM "Product" p
                LEFT JOIN "Inventory" i ON i."productId" = p."id"
                  AND i."locationId" IN (
                    SELECT l."id" FROM "Location" l WHERE l."warehouseId" = ANY(${allowed}::text[])
                  )
                WHERE p."deletedAt" IS NULL AND p."minStock" > 0
                GROUP BY p."id", p."minStock"
                HAVING COALESCE(SUM(i."quantity"),0) <= p."minStock"
              ) t
            `
          : this.prisma.$queryRaw<{ count: bigint }[]>`
              SELECT COUNT(*)::bigint AS count FROM (
                SELECT p."id" FROM "Product" p
                LEFT JOIN "Inventory" i ON i."productId" = p."id"
                WHERE p."deletedAt" IS NULL AND p."minStock" > 0
                GROUP BY p."id", p."minStock"
                HAVING COALESCE(SUM(i."quantity"),0) <= p."minStock"
              ) t
            `,
        this.prisma.warehouse.findMany({
          where: {
            isActive: true,
            ...(allowed != null ? { id: { in: allowed } } : {}),
          },
          select: {
            id: true,
            name: true,
            code: true,
            locations: {
              select: {
                id: true,
                inventories: {
                  where: { quantity: { gt: 0 } },
                  select: { quantity: true },
                },
              },
            },
          },
        }),
      ]);

    const warehouseSummary = warehouses.map((w) => {
      let totalQty = 0;
      const totalLocations = w.locations.length;
      for (const loc of w.locations) {
        for (const inv of loc.inventories) {
          totalQty += inv.quantity;
        }
      }
      return {
        id: w.id,
        name: w.name,
        code: w.code,
        totalLocations,
        totalQuantity: totalQty,
      };
    });

    return {
      totalPositions: totalCount,
      totalQuantity: aggregates._sum?.quantity ?? 0,
      uniqueProductCount: uniqueProducts.length,
      lowStockCount: Number(lowStockRaw[0]?.count || 0),
      warehouses: warehouseSummary,
    };
  }

  async findByLocation(locationId: string, user?: WarehouseAccessActor) {
    await this.warehouseAccess?.assertLocationAccess(user, locationId);
    return this.prisma.inventoryLog.findMany({
      where: {
        locationId,
      },

      include: {
        product: true,
        location: true,
        user: true,
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async getLogs(query: any, user?: WarehouseAccessActor) {
    const {
      productId,
      locationId,
      action,
      from,
      to,
      page = 1,
      limit = 20,
    } = query;

    if (locationId) {
      await this.warehouseAccess?.assertLocationAccess(user, locationId);
    }
    const allowed = await this.warehouseAccess?.resolveAllowedWarehouseIds(user);

    const where: any = {};
    if (productId) where.productId = productId;
    if (locationId) where.locationId = locationId;
    if (allowed != null) {
      where.location = { warehouseId: { in: allowed } };
    }
    if (action) where.action = action;
    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = new Date(from);
      if (to) where.createdAt.lte = new Date(to);
    }

    const [items, total] = await Promise.all([
      this.prisma.inventoryLog.findMany({
        where,
        include: {
          product: true,
          location: { include: { warehouse: true } },
          user: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
      }),
      this.prisma.inventoryLog.count({ where }),
    ]);

    return { items, total, page: Number(page), limit: Number(limit) };
  }

  async getLog(id: string, user?: WarehouseAccessActor) {
    const log = await this.prisma.inventoryLog.findUnique({
      where: {
        id,
      },

      include: {
        product: true,
        location: true,
        user: true,
      },
    });
    if (log) {
      await this.warehouseAccess?.assertWarehouseAccess(
        user,
        log.location?.warehouseId,
      );
    }
    return log;
  }

  /**
   * کاردکس کالا — گردشِ ورود/خروج یک کالا با مانده‌ی متحرک.
   *
   * دو نکته‌ی صحت که این متد رویشان بنا شده:
   *
   * ۱) علامتِ حرکت. `InventoryLog.quantity` همیشه مثبت است و جهت از `action`
   *    می‌آید — جز ADJUST که خودش diffِ علامت‌دار را نگه می‌دارد، و TRANSFER که
   *    دو ردیف با همان actionِ 'TRANSFER' می‌سازد و تنها تفکیکش متنِ note است
   *    (`TRANSFER IN…` ورود، `TRANSFER OUT…` خروج). COUNT هیچ‌وقت لاگ نمی‌شود.
   *
   * ۲) مانده باید از کلِ تاریخچه‌ی کالا تجمیع شود، بعد به بازه فیلتر شود؛ اگر
   *    window را روی خودِ بازه ببندیم، مانده‌ی اول دوره صفر می‌افتد و «مانده‌ی
   *    آخر = موجودی فعلی» دیگر برقرار نیست. پس WITH روی همه‌ی رکوردها بسته
   *    می‌شود و فیلترِ تاریخ بیرونِ window اعمال می‌شود.
   */
  async kardex(
    productId: string,
    q: {
      startDate?: string;
      endDate?: string;
      page?: number;
      limit?: number;
      /** فیلتر نوع حرکت — فقط روی نمایش اعمال می‌شود؛ مانده و خلاصه از کل تاریخچه. */
      action?: string;
    },
    user?: WarehouseAccessActor,
  ) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, deletedAt: null },
      select: { id: true, name: true, sku: true },
    });
    if (!product) throw new NotFoundException('کالا یافت نشد');

    const allowed =
      (await this.warehouseAccess?.resolveAllowedWarehouseIds(user)) ?? null;

    const start = q.startDate ? new Date(q.startDate) : null;
    const end = q.endDate ? new Date(q.endDate) : null;
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(10_000, Math.max(1, Number(q.limit) || 50));
    const skip = (page - 1) * limit;

    // فیلتر نوع حرکت — فقط مقادیر مجاز. COUNT هرگز لاگ نمی‌شود و در فیلتر نمی‌آید.
    const KARDEX_ACTIONS = new Set([
      'IN',
      'OUT',
      'SALE',
      'RETURN',
      'TRANSFER',
      'ADJUST',
    ]);
    const action = q.action && KARDEX_ACTIONS.has(q.action) ? q.action : null;

    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        createdAt: Date;
        action: string;
        note: string | null;
        unitPrice: number | null;
        locationName: string | null;
        saleNumber: number | null;
        purchaseNumber: number | null;
        returnNumber: number | null;
        docId: string | null;
        signed: number;
        balance: bigint;
      }[]
    >`
      WITH moves AS (
        SELECT l."id", l."createdAt", l."action", l."note", l."unitPrice",
               loc."name"   AS "locationName",
               si."number"  AS "saleNumber",
               pi."number"  AS "purchaseNumber",
               sr."number"  AS "returnNumber",
               -- شناسه‌ی سندِ منبع — اولویت همان اولویتِ docType (برگشتی، خرید، فروش)
               COALESCE(sr."id", pi."id", si."id") AS "docId",
               CASE
                 WHEN l."action" IN ('IN','RETURN')                          THEN l."quantity"
                 WHEN l."action" IN ('OUT','SALE')                           THEN -l."quantity"
                 WHEN l."action" = 'ADJUST'                                  THEN l."quantity"
                 WHEN l."action" = 'TRANSFER' AND l."note" LIKE 'TRANSFER IN%'  THEN l."quantity"
                 WHEN l."action" = 'TRANSFER' AND l."note" LIKE 'TRANSFER OUT%' THEN -l."quantity"
                 ELSE l."quantity"
               END AS "signed"
        FROM "InventoryLog" l
        LEFT JOIN "Location"        loc ON loc."id" = l."locationId"
        LEFT JOIN "SaleInvoice"     si  ON si."id"  = l."invoiceId"
        LEFT JOIN "PurchaseInvoice" pi  ON pi."id"  = l."purchaseId"
        LEFT JOIN "SaleReturn"      sr  ON sr."id"  = l."saleReturnId"
        WHERE l."productId" = ${productId}
          AND (${allowed}::text[] IS NULL OR loc."warehouseId" = ANY(${allowed}::text[]))
      ),
      balanced AS (
        SELECT *, SUM("signed") OVER (ORDER BY "createdAt", "id") AS "balance"
        FROM moves
      )
      SELECT * FROM balanced
      WHERE (${start}::timestamptz IS NULL OR "createdAt" >= ${start})
        AND (${end}::timestamptz   IS NULL OR "createdAt" <= ${end})
        AND (${action}::text IS NULL OR "action"::text = ${action}::text)
      ORDER BY "createdAt" DESC, "id" DESC
      OFFSET ${skip} LIMIT ${limit}
    `;

    const [{ count }] = await this.prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count
      FROM "InventoryLog" l
      LEFT JOIN "Location" loc ON loc."id" = l."locationId"
      WHERE l."productId" = ${productId}
        AND (${allowed}::text[] IS NULL OR loc."warehouseId" = ANY(${allowed}::text[]))
        AND (${start}::timestamptz IS NULL OR l."createdAt" >= ${start})
        AND (${end}::timestamptz   IS NULL OR l."createdAt" <= ${end})
        AND (${action}::text IS NULL OR l."action"::text = ${action}::text)
    `;

    // موجودی فعلی = جمع همه‌ی مکان‌ها؛ برای هدرِ صفحه و راستی‌آزماییِ مانده.
    const stockAgg = await this.prisma.inventory.aggregate({
      where: {
        productId,
        ...(allowed != null ? { location: { warehouseId: { in: allowed } } } : {}),
      },
      _sum: { quantity: true },
    });

    /*
     * خلاصه‌ی بازه — چهار عددی که بالای جدول می‌آید. عمداً روی «بازه‌ی تاریخ»
     * حساب می‌شود نه روی فیلترِ action: نوار خلاصه باید جوابِ دوره باشد، مستقل
     * از اینکه کاربر چه حرکتی را فیلتر کرده.
     */
    const [summaryRow] = await this.prisma.$queryRaw<
      {
        totalIn: bigint;
        totalOut: bigint;
        saleCount: bigint;
        saleValue: bigint;
      }[]
    >`
      WITH moves AS (
        SELECT l."createdAt", l."quantity", l."unitPrice", l."action",
               CASE
                 WHEN l."action" IN ('IN','RETURN')                          THEN l."quantity"
                 WHEN l."action" IN ('OUT','SALE')                           THEN -l."quantity"
                 WHEN l."action" = 'ADJUST'                                  THEN l."quantity"
                 WHEN l."action" = 'TRANSFER' AND l."note" LIKE 'TRANSFER IN%'  THEN l."quantity"
                 WHEN l."action" = 'TRANSFER' AND l."note" LIKE 'TRANSFER OUT%' THEN -l."quantity"
                 ELSE l."quantity"
               END AS "signed"
        FROM "InventoryLog" l
        LEFT JOIN "Location" loc ON loc."id" = l."locationId"
        WHERE l."productId" = ${productId}
          AND (${allowed}::text[] IS NULL OR loc."warehouseId" = ANY(${allowed}::text[]))
      )
      SELECT
        COALESCE(SUM(CASE WHEN "signed" > 0 THEN "signed" ELSE 0 END), 0)::bigint AS "totalIn",
        COALESCE(SUM(CASE WHEN "signed" < 0 THEN -"signed" ELSE 0 END), 0)::bigint AS "totalOut",
        COALESCE(SUM(CASE WHEN "action"::text = 'SALE' THEN 1 ELSE 0 END), 0)::bigint AS "saleCount",
        COALESCE(SUM(CASE WHEN "action"::text = 'SALE' THEN "quantity" * COALESCE("unitPrice", 0) ELSE 0 END), 0)::bigint AS "saleValue"
      FROM moves
      WHERE (${start}::timestamptz IS NULL OR "createdAt" >= ${start})
        AND (${end}::timestamptz   IS NULL OR "createdAt" <= ${end})
    `;

    // عکس‌های گرفته‌شده با گوشی موقع ورود/اسکن — هر حرکت ممکن است یک یا چند
    // Asset از نوع INVENTORY_IMAGE داشته باشد که با inventoryLogId وصل شده‌اند.
    const logIds = rows.map((r) => r.id);
    const assets = logIds.length
      ? await this.prisma.asset.findMany({
          where: { inventoryLogId: { in: logIds } },
          select: {
            id: true,
            inventoryLogId: true,
            path: true,
            thumbnailPath: true,
            mimeType: true,
          },
          orderBy: { createdAt: 'asc' },
        })
      : [];
    const assetsByLog = new Map<string, typeof assets>();
    for (const a of assets) {
      if (!a.inventoryLogId) continue;
      const list = assetsByLog.get(a.inventoryLogId) ?? [];
      list.push(a);
      assetsByLog.set(a.inventoryLogId, list);
    }

    const data = rows.map((r) => {
      const signed = Number(r.signed);
      const docType =
        r.returnNumber != null
          ? 'RETURN'
          : r.purchaseNumber != null
            ? 'PURCHASE'
            : r.saleNumber != null
              ? 'SALE'
              : 'MANUAL';
      const docNumber =
        r.returnNumber ?? r.purchaseNumber ?? r.saleNumber ?? null;

      return {
        id: r.id,
        createdAt: r.createdAt,
        action: r.action,
        docType,
        docId: r.docId ?? null,
        docNumber,
        locationName: r.locationName,
        inQty: signed > 0 ? signed : 0,
        outQty: signed < 0 ? -signed : 0,
        balance: Number(r.balance),
        unitPrice: r.unitPrice,
        assets: (assetsByLog.get(r.id) ?? []).map((a) => ({
          assetId: a.id,
          url: a.path,
          thumbUrl: a.thumbnailPath,
          mimeType: a.mimeType,
        })),
      };
    });

    const total = Number(count);
    return {
      product,
      currentStock: stockAgg._sum.quantity ?? 0,
      summary: {
        totalIn: Number(summaryRow.totalIn),
        totalOut: Number(summaryRow.totalOut),
        saleCount: Number(summaryRow.saleCount),
        saleValue: Number(summaryRow.saleValue),
      },
      rows: {
        data,
        meta: {
          total,
          page,
          limit,
          lastPage: Math.max(1, Math.ceil(total / limit)),
        },
      },
    };
  }

  async findOne(
    productId: string,
    locationId: string,
    user?: WarehouseAccessActor,
  ) {
    await this.warehouseAccess?.assertLocationAccess(user, locationId);
    return this.prisma.inventory.findUnique({
      where: {
        productId_locationId: {
          productId,
          locationId,
        },
      },

      include: {
        product: {
          include: {
            brand: true,
            vehicleModel: true,
          },
        },
        location: true,
      },
    });
  }

  async scan(barcode: string, user?: WarehouseAccessActor) {
    const code = (barcode || '').trim();
    const product = code
      ? await this.prisma.product.findFirst({
          where: this.findProductByBarcodeWhere(code),

          include: {
            brand: true,
            vehicleModel: true,
            assets: true,
          },
        })
      : null;

    if (!product) {
      throw new NotFoundException({
        error: 'PRODUCT_NOT_FOUND',
        message: 'کالا با این بارکد پیدا نشد',
      });
    }

    const allowed = await this.warehouseAccess?.resolveAllowedWarehouseIds(user);
    const stocks = await this.prisma.inventory.findMany({
      where: {
        productId: product.id,
        ...(allowed != null ? { location: { warehouseId: { in: allowed } } } : {}),
      },

      include: {
        location: true,
      },
    });

    return {
      product,

      stocks,
    };
  }
}
