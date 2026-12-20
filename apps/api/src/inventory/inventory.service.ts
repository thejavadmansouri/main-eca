import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { ReservationService } from './reservation.service';
import {
  WarehouseAccessService,
  type WarehouseAccessActor,
} from '../warehouses/warehouse-access.service';
import { EventsGateway } from '../realtime/events.gateway';
import {
  buildKardexExcelBuffer,
  KARDEX_EXPORT_LIMIT,
} from './kardex-excel.helper';
import {
  INVENTORY_LOG_FILTER_ACTIONS,
  MAX_INVENTORY_LOGS_LIMIT,
} from './dto/query-inventory-logs.dto';
import {
  computeIdempotencyPayloadHash,
  executeWithInventoryIdempotency,
  resolveIdempotencyKey,
} from './inventory-idempotency.helper';

const VALID_LOG_ACTIONS = new Set<string>(INVENTORY_LOG_FILTER_ACTIONS);

@Injectable()
export class InventoryService {
  constructor(
    private prisma: PrismaService,
    private operation: InventoryOperationService,
    private reservations: ReservationService,
    @Optional() private warehouseAccess?: WarehouseAccessService,
    @Optional() private realtime?: EventsGateway,
  ) {}

  private async assertActiveProductAndLocation(
    db: PrismaService | Prisma.TransactionClient,
    productId: string,
    locationId: string,
  ): Promise<{ product: { id: string; categoryId?: string | null } | null }> {
    let product: {
      id: string;
      categoryId?: string | null;
      deletedAt?: Date | null;
    } | null = null;

    if (db.product?.findUnique) {
      product = await db.product.findUnique({
        where: { id: productId },
        select: { id: true, categoryId: true, deletedAt: true },
      });
      if (!product || product.deletedAt != null) {
        throw new NotFoundException({
          error: 'PRODUCT_NOT_FOUND',
          message: 'کالا پیدا نشد یا حذف شده است',
        });
      }
    }

    await this.assertActiveLocation(db, locationId);
    return { product };
  }

  private async assertActiveLocation(
    db: PrismaService | Prisma.TransactionClient,
    locationId: string,
  ): Promise<void> {
    if (!db.location?.findUnique) return;
    const location = await db.location.findUnique({
      where: { id: locationId },
      select: { id: true, isActive: true, deletedAt: true },
    });
    if (!location) {
      throw new NotFoundException({
        error: 'LOCATION_NOT_FOUND',
        message: 'موقعیت پیدا نشد',
      });
    }
    if (location.isActive === false || location.deletedAt != null) {
      throw new BadRequestException({
        error: 'LOCATION_INACTIVE',
        message: 'موقعیت غیرفعال یا حذف شده است',
      });
    }
  }

  private parseLogsDateBound(
    raw: unknown,
    bound: 'start' | 'end',
    label: string,
  ): Date | null {
    if (raw === undefined || raw === null) return null;
    if (typeof raw !== 'string') {
      throw new BadRequestException({
        error: 'INVALID_DATE',
        message: `${label} نامعتبر است.`,
      });
    }
    const trimmed = raw.trim();
    if (!trimmed) return null;

    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (dateOnlyMatch) {
      const y = Number(dateOnlyMatch[1]);
      const m = Number(dateOnlyMatch[2]);
      const d = Number(dateOnlyMatch[3]);
      const check = new Date(Date.UTC(y, m - 1, d));
      if (
        check.getUTCFullYear() !== y ||
        check.getUTCMonth() !== m - 1 ||
        check.getUTCDate() !== d
      ) {
        throw new BadRequestException({
          error: 'INVALID_DATE',
          message: `${label} نامعتبر است.`,
        });
      }
      return bound === 'start'
        ? new Date(`${trimmed}T00:00:00.000+03:30`)
        : new Date(`${trimmed}T23:59:59.999+03:30`);
    }

    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException({
        error: 'INVALID_DATE',
        message: `${label} نامعتبر است.`,
      });
    }

    if (
      bound === 'end' &&
      /T\d{2}:\d{2}:59(?:Z|[+-]\d{2}:\d{2})?$/i.test(trimmed)
    ) {
      parsed.setUTCMilliseconds(999);
    }

    return parsed;
  }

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

  private async resolveDefaultCategoryId(
    db: PrismaService | Prisma.TransactionClient = this.prisma,
  ): Promise<string | undefined> {
    if (!db.category?.findFirst) return undefined;
    const existing = await db.category.findFirst({
      where: { OR: [{ name: 'عمومی' }, { code: 'GENERAL' }] },
      select: { id: true },
    });
    if (existing) return existing.id;
    if (!db.category?.create) return undefined;
    try {
      const created = await db.category.create({
        data: { name: 'عمومی', code: 'GENERAL' },
        select: { id: true },
      });
      return created.id;
    } catch {
      const retry = await db.category.findFirst({
        where: { OR: [{ name: 'عمومی' }, { code: 'GENERAL' }] },
        select: { id: true },
      });
      return retry?.id;
    }
  }

  async create(dto: any, user?: WarehouseAccessActor) {
    await this.warehouseAccess?.assertLocationAccess(user, dto.locationId);
    if (
      dto.unitPrice != null &&
      (!Number.isFinite(Number(dto.unitPrice)) || Number(dto.unitPrice) < 0)
    ) {
      throw new BadRequestException('بهای واحد ورود باید عددی نامنفی باشد.');
    }

    const idempotencyKey = resolveIdempotencyKey(
      dto.idempotencyKey,
      dto.idempotencyKeyHeader,
    );

    const executeCreate = async (
      db: PrismaService | Prisma.TransactionClient,
      tx?: Prisma.TransactionClient,
    ) => {
      const { product } = await this.assertActiveProductAndLocation(
        db,
        dto.productId,
        dto.locationId,
      );

      // اطمینان از داشتن دسته‌بندی برای کالاهای فاقد دسته (پیش‌فرض «عمومی»)
      if (product && !product.categoryId && db.product?.update) {
        const resolvedCatId =
          dto.categoryId?.trim() || (await this.resolveDefaultCategoryId(db));
        if (resolvedCatId) {
          await db.product.update({
            where: { id: product.id },
            data: { categoryId: resolvedCatId },
          });
        }
      }

      const unitPrice =
        dto.withoutPrice === true || dto.unitPrice === null
          ? null
          : dto.unitPrice !== undefined
            ? Number(dto.unitPrice)
            : (
                await db.productPrice.findFirst({
                  where: { productId: dto.productId },
                  orderBy: { createdAt: 'desc' },
                  select: { purchasePrice: true },
                })
              )?.purchasePrice ?? null;

      const opPayload = {
        type: 'IN',
        unitPrice,
        productId: dto.productId,
        locationId: dto.locationId,
        quantity: dto.quantity,
        note: dto.note,
        userId: dto.userId,
        source: 'MANUAL',
      };

      return tx
        ? this.operation.execute(opPayload, tx)
        : this.operation.execute(opPayload);
    };

    if (idempotencyKey) {
      const payloadHash = computeIdempotencyPayloadHash('IN', {
        productId: dto.productId,
        locationId: dto.locationId,
        quantity: dto.quantity,
        unitPrice: dto.unitPrice ?? null,
        withoutPrice: Boolean(dto.withoutPrice),
        categoryId: dto.categoryId?.trim() || null,
        note: dto.note ?? null,
      });
      const { result, replayed } = await executeWithInventoryIdempotency(
        this.prisma,
        {
          idempotencyKey,
          operation: 'IN',
          payloadHash,
          userId: dto.userId ?? user?.userId ?? null,
        },
        (tx) => executeCreate(tx, tx),
      );
      if (!replayed) {
        this.realtime?.broadcast({
          type: 'stock.changed',
          productId: dto.productId,
        });
      }
      return result;
    }

    return executeCreate(this.prisma);
  }

  async adjust(dto: any, user?: WarehouseAccessActor) {
    await this.warehouseAccess?.assertLocationAccess(user, dto.locationId);
    const idempotencyKey = resolveIdempotencyKey(
      dto.idempotencyKey,
      dto.idempotencyKeyHeader,
    );

    const executeAdjust = async (
      db: PrismaService | Prisma.TransactionClient,
      tx?: Prisma.TransactionClient,
    ) => {
      await this.assertActiveProductAndLocation(
        db,
        dto.productId,
        dto.locationId,
      );
      const opPayload = {
        type: 'ADJUST',
        productId: dto.productId,
        locationId: dto.locationId,
        targetQuantity: dto.targetQuantity,
        note: dto.note,
        source: 'MANUAL',
        userId: dto.userId,
      };
      return tx
        ? this.operation.execute(opPayload, tx)
        : this.operation.execute(opPayload);
    };

    if (idempotencyKey) {
      const payloadHash = computeIdempotencyPayloadHash('ADJUST', {
        productId: dto.productId,
        locationId: dto.locationId,
        targetQuantity: dto.targetQuantity,
        note: dto.note ?? null,
      });
      const { result, replayed } = await executeWithInventoryIdempotency(
        this.prisma,
        {
          idempotencyKey,
          operation: 'ADJUST',
          payloadHash,
          userId: dto.userId ?? user?.userId ?? null,
        },
        (tx) => executeAdjust(tx, tx),
      );
      if (!replayed) {
        this.realtime?.broadcast({
          type: 'stock.changed',
          productId: dto.productId,
        });
      }
      return result;
    }

    return executeAdjust(this.prisma);
  }

  async out(dto: any, user?: WarehouseAccessActor) {
    await this.warehouseAccess?.assertLocationAccess(user, dto.locationId);
    if (
      dto.unitPrice != null &&
      (!Number.isFinite(Number(dto.unitPrice)) || Number(dto.unitPrice) < 0)
    ) {
      throw new BadRequestException('قیمت واحد خروج باید عددی نامنفی باشد.');
    }

    const idempotencyKey = resolveIdempotencyKey(
      dto.idempotencyKey,
      dto.idempotencyKeyHeader,
    );

    const executeOut = async (
      db: PrismaService | Prisma.TransactionClient,
      tx?: Prisma.TransactionClient,
    ) => {
      await this.assertActiveProductAndLocation(
        db,
        dto.productId,
        dto.locationId,
      );
      // موجودی داخل InventoryOperationService.execute به‌صورت اتمیک (داخل تراکنش) چک می‌شه؛
      // چک جداگانه‌ی اینجا حذف شد چون race condition ایجاد می‌کرد (بین این چک و اجرای عملیات).
      const opPayload = {
        type: 'OUT',
        productId: dto.productId,
        locationId: dto.locationId,
        quantity: dto.quantity,
        unitPrice: dto.unitPrice,
        note: dto.note,
        userId: dto.userId,
        source: 'MANUAL',
      };
      return tx
        ? this.operation.execute(opPayload, tx)
        : this.operation.execute(opPayload);
    };

    if (idempotencyKey) {
      const payloadHash = computeIdempotencyPayloadHash('OUT', {
        productId: dto.productId,
        locationId: dto.locationId,
        quantity: dto.quantity,
        unitPrice: dto.unitPrice ?? null,
        note: dto.note ?? null,
      });
      const { result, replayed } = await executeWithInventoryIdempotency(
        this.prisma,
        {
          idempotencyKey,
          operation: 'OUT',
          payloadHash,
          userId: dto.userId ?? user?.userId ?? null,
        },
        (tx) => executeOut(tx, tx),
      );
      if (!replayed) {
        this.realtime?.broadcast({
          type: 'stock.changed',
          productId: dto.productId,
        });
      }
      return result;
    }

    return executeOut(this.prisma);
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

    const idempotencyKey = resolveIdempotencyKey(
      dto.idempotencyKey,
      dto.idempotencyKeyHeader,
    );
    const code = (dto.barcode || '').trim();

    const executeScanBarcode = async (
      db: PrismaService | Prisma.TransactionClient,
      tx?: Prisma.TransactionClient,
    ) => {
      const product = code
        ? await db.product.findFirst({
            where: this.findProductByBarcodeWhere(code),
          })
        : null;

      if (!product) {
        throw new NotFoundException({
          error: 'PRODUCT_NOT_FOUND',
          message: 'کالا پیدا نشد',
        });
      }

      const location = await db.location.findUnique({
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
      if (location.isActive === false || location.deletedAt != null) {
        throw new BadRequestException({
          error: 'LOCATION_INACTIVE',
          message: 'موقعیت غیرفعال یا حذف شده است',
        });
      }

      const opPayload = {
        type: dto.action || 'IN',
        productId: product.id,
        locationId: location.id,
        quantity: dto.quantity,
        note: 'BARCODE',
        userId: dto.userId,
        source: 'BARCODE',
      };
      return tx
        ? this.operation.execute(opPayload, tx)
        : this.operation.execute(opPayload);
    };

    if (idempotencyKey) {
      const payloadHash = computeIdempotencyPayloadHash('SCAN_BARCODE', {
        barcode: code,
        locationBarcode: String(dto.locationBarcode ?? '').trim(),
        action: dto.action || 'IN',
        quantity: dto.quantity,
      });
      const { result, replayed } = await executeWithInventoryIdempotency(
        this.prisma,
        {
          idempotencyKey,
          operation: 'SCAN_BARCODE',
          payloadHash,
          userId: dto.userId ?? user?.userId ?? null,
        },
        (tx) => executeScanBarcode(tx, tx),
      );
      if (!replayed) {
        this.realtime?.broadcast({ type: 'stock.changed' });
      }
      return result;
    }

    return executeScanBarcode(this.prisma);
  }

  async scanOut(dto: any, user?: WarehouseAccessActor) {
    await this.warehouseAccess?.assertLocationAccess(user, dto.locationId);

    const idempotencyKey = resolveIdempotencyKey(
      dto.idempotencyKey,
      dto.idempotencyKeyHeader,
    );
    const code = (dto.barcode || '').trim();

    const executeScanOut = async (
      db: PrismaService | Prisma.TransactionClient,
      tx?: Prisma.TransactionClient,
    ) => {
      const product = code
        ? await db.product.findFirst({
            where: this.findProductByBarcodeWhere(code),
          })
        : null;

      if (!product) {
        throw new NotFoundException({
          error: 'PRODUCT_NOT_FOUND',
          message: 'کالا پیدا نشد',
        });
      }

      await this.assertActiveLocation(db, dto.locationId);

      const opPayload = {
        type: 'OUT',
        productId: product.id,
        locationId: dto.locationId,
        quantity: dto.quantity,
        note: dto.note || 'Barcode OUT',
        userId: dto.userId,
        source: 'BARCODE',
      };
      return tx
        ? this.operation.execute(opPayload, tx)
        : this.operation.execute(opPayload);
    };

    if (idempotencyKey) {
      const payloadHash = computeIdempotencyPayloadHash('SCAN_OUT', {
        barcode: code,
        locationId: dto.locationId,
        quantity: dto.quantity,
        note: dto.note ?? null,
      });
      const { result, replayed } = await executeWithInventoryIdempotency(
        this.prisma,
        {
          idempotencyKey,
          operation: 'SCAN_OUT',
          payloadHash,
          userId: dto.userId ?? user?.userId ?? null,
        },
        (tx) => executeScanOut(tx, tx),
      );
      if (!replayed) {
        this.realtime?.broadcast({ type: 'stock.changed' });
      }
      return result;
    }

    return executeScanOut(this.prisma);
  }

  async getStock(
    page: number = 1,
    limit: number = 50,
    warehouseId?: string,
    search?: string,
    user?: WarehouseAccessActor,
    stockFilter?: string,
  ) {
    if (warehouseId) {
      await this.warehouseAccess?.assertWarehouseAccess(user, warehouseId);
    }
    const allowed = await this.warehouseAccess?.resolveAllowedWarehouseIds(user);

    const normalizedFilter =
      stockFilter === 'low' ||
      stockFilter === 'zero' ||
      stockFilter === 'negative'
        ? stockFilter
        : 'all';
    const skip = (page - 1) * limit;
    const trimmedSearch = search?.trim() || '';

    if (normalizedFilter === 'low' || normalizedFilter === 'zero') {
      return this.getAggregatedFilteredStock(
        normalizedFilter,
        page,
        limit,
        skip,
        warehouseId ? [warehouseId] : allowed ?? null,
        trimmedSearch || undefined,
      );
    }

    const where: any = {
      quantity: normalizedFilter === 'negative' ? { lt: 0 } : { not: 0 },
    };

    if (warehouseId) {
      where.location = { warehouseId };
    } else if (allowed != null) {
      where.location = { warehouseId: { in: allowed } };
    }

    if (trimmedSearch) {
      where.product = {
        deletedAt: null,
        OR: [
          { name: { contains: trimmedSearch, mode: 'insensitive' } },
          { sku: { contains: trimmedSearch, mode: 'insensitive' } },
          { internalBarcode: { contains: trimmedSearch, mode: 'insensitive' } },
          {
            barcodes: {
              some: { barcode: { contains: trimmedSearch, mode: 'insensitive' } },
            },
          },
        ],
      };
    } else {
      where.product = { deletedAt: null };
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

  private async getAggregatedFilteredStock(
    mode: 'low' | 'zero',
    page: number,
    limit: number,
    skip: number,
    scopeWarehouses: string[] | null,
    search?: string,
  ) {
    const likePattern = search ? `%${search}%` : null;
    const searchSql = likePattern
      ? Prisma.sql`AND (
          p."name" ILIKE ${likePattern}
          OR p."sku" ILIKE ${likePattern}
          OR COALESCE(p."internalBarcode", '') ILIKE ${likePattern}
          OR EXISTS (
            SELECT 1 FROM "ProductBarcode" pb
            WHERE pb."productId" = p."id" AND pb."barcode" ILIKE ${likePattern}
          )
        )`
      : Prisma.empty;

    const minStockFilterSql =
      mode === 'low' ? Prisma.sql`AND p."minStock" > 0` : Prisma.empty;
    const havingSql =
      mode === 'low'
        ? Prisma.sql`COALESCE(SUM(i."quantity"), 0) <= p."minStock"`
        : Prisma.sql`COALESCE(SUM(i."quantity"), 0) = 0`;

    const [totalsRows, pageRows] = await Promise.all([
      this.prisma.$queryRaw<{ count: bigint; totalQuantity: bigint }[]>`
        WITH matching AS (
          SELECT p."id",
                 COALESCE(SUM(i."quantity"), 0)::bigint AS "netQty"
          FROM "Product" p
          LEFT JOIN "Inventory" i ON i."productId" = p."id"
            AND (
              ${scopeWarehouses}::text[] IS NULL
              OR i."locationId" IN (
                SELECT l."id" FROM "Location" l WHERE l."warehouseId" = ANY(${scopeWarehouses}::text[])
              )
            )
          WHERE p."deletedAt" IS NULL
            AND p."isActive" = true
            ${minStockFilterSql}
            ${searchSql}
          GROUP BY p."id", p."minStock"
          HAVING ${havingSql}
        )
        SELECT COUNT(*)::bigint AS count,
               COALESCE(SUM("netQty"), 0)::bigint AS "totalQuantity"
        FROM matching
      `,
      this.prisma.$queryRaw<{ productId: string; netQty: bigint }[]>`
        SELECT p."id" AS "productId",
               COALESCE(SUM(i."quantity"), 0)::bigint AS "netQty"
        FROM "Product" p
        LEFT JOIN "Inventory" i ON i."productId" = p."id"
          AND (
            ${scopeWarehouses}::text[] IS NULL
            OR i."locationId" IN (
              SELECT l."id" FROM "Location" l WHERE l."warehouseId" = ANY(${scopeWarehouses}::text[])
            )
          )
        WHERE p."deletedAt" IS NULL
          AND p."isActive" = true
          ${minStockFilterSql}
          ${searchSql}
        GROUP BY p."id", p."minStock", p."name"
        HAVING ${havingSql}
        ORDER BY p."name" ASC, p."id" ASC
        OFFSET ${skip} LIMIT ${limit}
      `,
    ]);

    const total = Number(totalsRows[0]?.count ?? 0);
    const totalQuantity = Number(totalsRows[0]?.totalQuantity ?? 0);
    const pageProductIds = pageRows.map((r) => r.productId);

    if (pageProductIds.length === 0) {
      return {
        data: [],
        meta: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          totalQuantity,
        },
      };
    }

    const [products, invRows] = await Promise.all([
      this.prisma.product.findMany({
        where: { id: { in: pageProductIds } },
        include: {
          brand: true,
          category: true,
          vehicleModel: true,
          prices: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      }),
      this.prisma.inventory.findMany({
        where: {
          productId: { in: pageProductIds },
          ...(scopeWarehouses != null
            ? { location: { warehouseId: { in: scopeWarehouses } } }
            : {}),
        },
        include: {
          location: {
            include: {
              warehouse: true,
            },
          },
        },
        orderBy: [{ quantity: 'desc' }, { updatedAt: 'desc' }],
      }),
    ]);

    const productMap = new Map(products.map((p) => [p.id, p]));
    const invByProduct = new Map<string, typeof invRows>();
    for (const inv of invRows) {
      const list = invByProduct.get(inv.productId) ?? [];
      list.push(inv);
      invByProduct.set(inv.productId, list);
    }

    const data = pageRows.map((row) => {
      const product = productMap.get(row.productId) ?? null;
      const locs = invByProduct.get(row.productId) ?? [];
      const singleLoc = locs.length === 1 ? locs[0] : null;
      const primaryLoc = locs[0] ?? null;

      return {
        id: singleLoc?.id ?? `${mode}-${row.productId}`,
        productId: row.productId,
        locationId: singleLoc?.locationId ?? '',
        quantity: Number(row.netQty),
        updatedAt: (primaryLoc?.updatedAt ?? product?.updatedAt ?? new Date()).toISOString(),
        product,
        location: singleLoc?.location ?? primaryLoc?.location ?? null,
      };
    });

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        totalQuantity,
      },
    };
  }

  async getValuationSummary(
    user?: WarehouseAccessActor,
    warehouseId?: string,
  ) {
    const trimmedWh = warehouseId?.trim() || undefined;
    if (trimmedWh) {
      await this.warehouseAccess?.assertWarehouseAccess(user, trimmedWh);
    }
    const allowed = await this.warehouseAccess?.resolveAllowedWarehouseIds(user);
    const scopedWarehouses = trimmedWh ? [trimmedWh] : (allowed ?? null);
    const invWhere: any = {
      quantity: { not: 0 },
      product: { deletedAt: null },
      ...(scopedWarehouses != null
        ? { location: { warehouseId: { in: scopedWarehouses } } }
        : {}),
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
        scopedWarehouses != null
          ? this.prisma.$queryRaw<{ count: bigint }[]>`
              SELECT COUNT(*)::bigint AS count FROM (
                SELECT p."id" FROM "Product" p
                LEFT JOIN "Inventory" i ON i."productId" = p."id"
                  AND i."locationId" IN (
                    SELECT l."id" FROM "Location" l WHERE l."warehouseId" = ANY(${scopedWarehouses}::text[])
                  )
                WHERE p."deletedAt" IS NULL AND p."isActive" = true AND p."minStock" > 0
                GROUP BY p."id", p."minStock"
                HAVING COALESCE(SUM(i."quantity"),0) <= p."minStock"
              ) t
            `
          : this.prisma.$queryRaw<{ count: bigint }[]>`
              SELECT COUNT(*)::bigint AS count FROM (
                SELECT p."id" FROM "Product" p
                LEFT JOIN "Inventory" i ON i."productId" = p."id"
                WHERE p."deletedAt" IS NULL AND p."isActive" = true AND p."minStock" > 0
                GROUP BY p."id", p."minStock"
                HAVING COALESCE(SUM(i."quantity"),0) <= p."minStock"
              ) t
            `,
        this.prisma.warehouse.findMany({
          where: {
            isActive: true,
            ...(scopedWarehouses != null ? { id: { in: scopedWarehouses } } : {}),
          },
          select: {
            id: true,
            name: true,
            code: true,
            locations: {
              select: {
                id: true,
                inventories: {
                  where: {
                    quantity: { not: 0 },
                    product: { deletedAt: null },
                  },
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

  async findByLocation(
    locationId: string,
    user?: WarehouseAccessActor,
    opts?: { page?: number | string; limit?: number | string },
  ) {
    await this.warehouseAccess?.assertLocationAccess(user, locationId);

    if (this.prisma.location?.findUnique) {
      const location = await this.prisma.location.findUnique({
        where: { id: locationId },
        select: { id: true },
      });
      if (!location) {
        throw new NotFoundException({
          error: 'LOCATION_NOT_FOUND',
          message: 'موقعیت پیدا نشد',
        });
      }
    }

    const page = opts?.page !== undefined && opts.page !== '' ? Number(opts.page) : 1;
    const limit =
      opts?.limit !== undefined && opts.limit !== '' ? Number(opts.limit) : 100;

    if (!Number.isInteger(page) || page < 1) {
      throw new BadRequestException({
        error: 'INVALID_PAGE',
        message: 'شماره صفحه باید عدد صحیح بزرگ‌تر از صفر باشد.',
      });
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_INVENTORY_LOGS_LIMIT) {
      throw new BadRequestException({
        error: 'INVALID_LIMIT',
        message: `حداکثر تعداد در هر صفحه ${MAX_INVENTORY_LOGS_LIMIT} است.`,
      });
    }

    return this.prisma.inventoryLog.findMany({
      where: {
        locationId,
      },

      include: {
        product: true,
        location: true,
        user: { select: { id: true, username: true, fullName: true, role: true } },
      },

      orderBy: {
        createdAt: 'desc',
      },
      skip: (page - 1) * limit,
      take: limit,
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

    const pageNum = Number(page);
    const limitNum = Number(limit);
    if (!Number.isInteger(pageNum) || pageNum < 1) {
      throw new BadRequestException({
        error: 'INVALID_PAGE',
        message: 'شماره صفحه باید عدد صحیح بزرگ‌تر از صفر باشد.',
      });
    }
    if (
      !Number.isInteger(limitNum) ||
      limitNum < 1 ||
      limitNum > MAX_INVENTORY_LOGS_LIMIT
    ) {
      throw new BadRequestException({
        error: 'INVALID_LIMIT',
        message: `حداکثر تعداد در هر صفحه ${MAX_INVENTORY_LOGS_LIMIT} است.`,
      });
    }

    if (action !== undefined && action !== '' && !VALID_LOG_ACTIONS.has(action)) {
      throw new BadRequestException({
        error: 'INVALID_ACTION',
        message: 'نوع عملیات نامعتبر است.',
      });
    }

    const fromDate = this.parseLogsDateBound(from, 'start', 'تاریخ شروع');
    const toDate = this.parseLogsDateBound(to, 'end', 'تاریخ پایان');
    if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
      throw new BadRequestException({
        error: 'INVALID_DATE_RANGE',
        message: 'تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.',
      });
    }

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
    if (fromDate || toDate) {
      where.createdAt = {};
      if (fromDate) where.createdAt.gte = fromDate;
      if (toDate) where.createdAt.lte = toDate;
    }

    const [items, total] = await Promise.all([
      this.prisma.inventoryLog.findMany({
        where,
        include: {
          product: true,
          location: { include: { warehouse: true } },
          user: { select: { id: true, username: true, fullName: true, role: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
      }),
      this.prisma.inventoryLog.count({ where }),
    ]);

    return { items, total, page: pageNum, limit: limitNum };
  }

  async getLog(id: string, user?: WarehouseAccessActor) {
    const log = await this.prisma.inventoryLog.findUnique({
      where: {
        id,
      },

      include: {
        product: true,
        location: true,
        user: { select: { id: true, username: true, fullName: true, role: true } },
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
      warehouseId?: string;
      locationId?: string;
    },
    user?: WarehouseAccessActor,
  ) {
    const parseValidDate = (raw?: string, label = 'تاریخ'): Date | null => {
      if (raw == null || raw.trim() === '') return null;
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) {
        throw new BadRequestException(`${label} نامعتبر است.`);
      }
      return d;
    };

    const start = parseValidDate(q.startDate, 'تاریخ شروع');
    const end = parseValidDate(q.endDate, 'تاریخ پایان');
    if (start && end && start.getTime() > end.getTime()) {
      throw new BadRequestException(
        'تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.',
      );
    }

    const warehouseId = q.warehouseId?.trim() || null;
    const locationId = q.locationId?.trim() || null;

    if (warehouseId) {
      await this.warehouseAccess?.assertWarehouseAccess(user, warehouseId);
    }
    if (locationId) {
      await this.warehouseAccess?.assertLocationAccess(user, locationId);
      if (warehouseId) {
        const loc = await this.prisma.location.findUnique({
          where: { id: locationId },
          select: { warehouseId: true },
        });
        if (loc && loc.warehouseId !== warehouseId) {
          throw new BadRequestException(
            'موقعیت انتخاب‌شده متعلق به این انبار نیست.',
          );
        }
      }
    }

    const product = await this.prisma.product.findFirst({
      where: { id: productId, deletedAt: null },
      select: { id: true, name: true, sku: true, unit: true },
    });
    if (!product) throw new NotFoundException('کالا یافت نشد');

    const allowed =
      (await this.warehouseAccess?.resolveAllowedWarehouseIds(user)) ?? null;

    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(
      KARDEX_EXPORT_LIMIT,
      Math.max(1, Number(q.limit) || 50),
    );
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
                 WHEN l."action" = 'TRANSFER' AND (l."quantity" < 0 OR l."note" LIKE 'TRANSFER OUT%') THEN -ABS(l."quantity")
                 WHEN l."action" = 'TRANSFER' AND l."note" LIKE 'TRANSFER IN%' THEN ABS(l."quantity")
                 WHEN l."action" = 'TRANSFER'                                THEN 0
                 ELSE l."quantity"
               END AS "signed"
        FROM "InventoryLog" l
        LEFT JOIN "Location"        loc ON loc."id" = l."locationId"
        LEFT JOIN "SaleInvoice"     si  ON si."id"  = l."invoiceId"
        LEFT JOIN "PurchaseInvoice" pi  ON pi."id"  = l."purchaseId"
        LEFT JOIN "SaleReturn"      sr  ON sr."id"  = l."saleReturnId"
        WHERE l."productId" = ${productId}
          AND (${allowed}::text[] IS NULL OR loc."warehouseId" = ANY(${allowed}::text[]))
          AND (${warehouseId}::text IS NULL OR loc."warehouseId" = ${warehouseId}::text)
          AND (${locationId}::text IS NULL OR l."locationId" = ${locationId}::text)
      ),
      balanced AS (
        SELECT *,
               SUM("signed") OVER (
                 ORDER BY "createdAt" ASC,
                          CASE WHEN "action"::text = 'TRANSFER' AND "signed" < 0 THEN 0 ELSE 1 END ASC,
                          "id" ASC
               ) AS "balance"
        FROM moves
      )
      SELECT * FROM balanced
      WHERE (${start}::timestamptz IS NULL OR "createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC'))
        AND (${end}::timestamptz   IS NULL OR "createdAt" <= (${end}::timestamptz AT TIME ZONE 'UTC'))
        AND (${action}::text IS NULL OR "action"::text = ${action}::text)
      ORDER BY "createdAt" DESC,
               CASE WHEN "action"::text = 'TRANSFER' AND "signed" < 0 THEN 0 ELSE 1 END DESC,
               "id" DESC
      OFFSET ${skip} LIMIT ${limit}
    `;

    const [{ count }] = await this.prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count
      FROM "InventoryLog" l
      LEFT JOIN "Location" loc ON loc."id" = l."locationId"
      WHERE l."productId" = ${productId}
        AND (${allowed}::text[] IS NULL OR loc."warehouseId" = ANY(${allowed}::text[]))
        AND (${warehouseId}::text IS NULL OR loc."warehouseId" = ${warehouseId}::text)
        AND (${locationId}::text IS NULL OR l."locationId" = ${locationId}::text)
        AND (${start}::timestamptz IS NULL OR l."createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC'))
        AND (${end}::timestamptz   IS NULL OR l."createdAt" <= (${end}::timestamptz AT TIME ZONE 'UTC'))
        AND (${action}::text IS NULL OR l."action"::text = ${action}::text)
    `;

    // مانده اول دوره — جمع تمام حرکات دامنه پیش از startDate (و 0 اگر بازه از ابتدا باشد)
    const openingBalance = start
      ? Number(
          (
            await this.prisma.$queryRaw<{ openingBalance: bigint }[]>`
              SELECT COALESCE(SUM(
                CASE
                  WHEN l."action" IN ('IN','RETURN')                          THEN l."quantity"
                  WHEN l."action" IN ('OUT','SALE')                           THEN -l."quantity"
                  WHEN l."action" = 'ADJUST'                                  THEN l."quantity"
                  WHEN l."action" = 'TRANSFER' AND (l."quantity" < 0 OR l."note" LIKE 'TRANSFER OUT%') THEN -ABS(l."quantity")
                  WHEN l."action" = 'TRANSFER' AND l."note" LIKE 'TRANSFER IN%' THEN ABS(l."quantity")
                  WHEN l."action" = 'TRANSFER'                                THEN 0
                  ELSE l."quantity"
                END
              ), 0)::bigint AS "openingBalance"
              FROM "InventoryLog" l
              LEFT JOIN "Location" loc ON loc."id" = l."locationId"
              WHERE l."productId" = ${productId}
                AND (${allowed}::text[] IS NULL OR loc."warehouseId" = ANY(${allowed}::text[]))
                AND (${warehouseId}::text IS NULL OR loc."warehouseId" = ${warehouseId}::text)
                AND (${locationId}::text IS NULL OR l."locationId" = ${locationId}::text)
                AND l."createdAt" < (${start}::timestamptz AT TIME ZONE 'UTC')
            `
          )[0]?.openingBalance ?? 0,
        )
      : 0;

    // موجودی فعلی در دامنه انتخاب‌شده — برای هدرِ صفحه و راستی‌آزماییِ مانده.
    const stockWhere: any = { productId };
    if (locationId) {
      stockWhere.locationId = locationId;
    } else if (warehouseId) {
      stockWhere.location = { warehouseId };
    } else if (allowed != null) {
      stockWhere.location = { warehouseId: { in: allowed } };
    }

    const stockAgg = await this.prisma.inventory.aggregate({
      where: stockWhere,
      _sum: { quantity: true },
    });

    /*
     * خلاصه‌ی بازه — چهار عددی که بالای جدول می‌آید. انتقال‌های داخلی که هر دو پایه
     * (خروج و ورود) در همین دامنه و همین بازه قرار دارند از totalIn/totalOut خنثی می‌شوند.
     */
    const [summaryRow] = await this.prisma.$queryRaw<
      {
        totalIn: bigint;
        totalOut: bigint;
        saleCount: bigint;
        saleValue: bigint;
      }[]
    >`
      WITH scoped_moves AS (
        SELECT l."id", l."createdAt", l."quantity", l."unitPrice", l."action",
               l."userId", l."source",
               CASE
                 WHEN l."action" IN ('IN','RETURN')                          THEN l."quantity"
                 WHEN l."action" IN ('OUT','SALE')                           THEN -l."quantity"
                 WHEN l."action" = 'ADJUST'                                  THEN l."quantity"
                 WHEN l."action" = 'TRANSFER' AND (l."quantity" < 0 OR l."note" LIKE 'TRANSFER OUT%') THEN -ABS(l."quantity")
                 WHEN l."action" = 'TRANSFER' AND l."note" LIKE 'TRANSFER IN%' THEN ABS(l."quantity")
                 WHEN l."action" = 'TRANSFER'                                THEN 0
                 ELSE l."quantity"
               END AS "signed"
        FROM "InventoryLog" l
        LEFT JOIN "Location" loc ON loc."id" = l."locationId"
        WHERE l."productId" = ${productId}
          AND (${allowed}::text[] IS NULL OR loc."warehouseId" = ANY(${allowed}::text[]))
          AND (${warehouseId}::text IS NULL OR loc."warehouseId" = ${warehouseId}::text)
          AND (${locationId}::text IS NULL OR l."locationId" = ${locationId}::text)
          AND (${start}::timestamptz IS NULL OR l."createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC'))
          AND (${end}::timestamptz   IS NULL OR l."createdAt" <= (${end}::timestamptz AT TIME ZONE 'UTC'))
      ),
      transfer_paired AS (
        SELECT m.*,
               CASE
                 WHEN m."action"::text = 'TRANSFER' AND m."signed" > 0 THEN 'IN'
                 WHEN m."action"::text = 'TRANSFER' AND m."signed" < 0 THEN 'OUT'
                 ELSE NULL
               END AS "transferDir",
               CASE
                 WHEN m."action"::text = 'TRANSFER' AND m."signed" <> 0 THEN
                   ROW_NUMBER() OVER (
                     PARTITION BY m."createdAt", ABS(m."signed"), COALESCE(m."userId", ''), COALESCE(m."source", ''),
                                  CASE WHEN m."signed" > 0 THEN 'IN' ELSE 'OUT' END
                     ORDER BY m."id"
                   )
                 ELSE NULL
               END AS "pairSeq"
        FROM scoped_moves m
      ),
      effective AS (
        SELECT t.*,
               CASE
                 WHEN t."action"::text = 'TRANSFER' AND t."transferDir" IS NOT NULL AND EXISTS (
                   SELECT 1 FROM transfer_paired p
                   WHERE p."id" <> t."id"
                     AND p."createdAt" = t."createdAt"
                     AND ABS(p."signed") = ABS(t."signed")
                     AND COALESCE(p."userId", '') = COALESCE(t."userId", '')
                     AND COALESCE(p."source", '') = COALESCE(t."source", '')
                     AND p."pairSeq" = t."pairSeq"
                     AND p."transferDir" <> t."transferDir"
                 ) THEN true
                 ELSE false
               END AS "isIntraScopeTransfer"
        FROM transfer_paired t
      )
      SELECT
        COALESCE(SUM(CASE WHEN NOT "isIntraScopeTransfer" AND "signed" > 0 THEN "signed" ELSE 0 END), 0)::bigint AS "totalIn",
        COALESCE(SUM(CASE WHEN NOT "isIntraScopeTransfer" AND "signed" < 0 THEN -"signed" ELSE 0 END), 0)::bigint AS "totalOut",
        COALESCE(SUM(CASE WHEN "action"::text = 'SALE' THEN 1 ELSE 0 END), 0)::bigint AS "saleCount",
        COALESCE(SUM(CASE WHEN "action"::text = 'SALE' THEN "quantity" * COALESCE("unitPrice", 0) ELSE 0 END), 0)::bigint AS "saleValue"
      FROM effective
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
        note: r.note,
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
      openingBalance,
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

  async kardexExcelWithMeta(
    productId: string,
    q: {
      startDate?: string;
      endDate?: string;
      action?: string;
      warehouseId?: string;
      locationId?: string;
    },
    user?: WarehouseAccessActor,
  ): Promise<{
    buffer: Buffer;
    truncated: boolean;
    limit: number;
    sku: string;
  }> {
    const result = await this.kardex(
      productId,
      {
        ...q,
        page: 1,
        limit: KARDEX_EXPORT_LIMIT,
      },
      user,
    );
    const { buffer, truncated, limit } = buildKardexExcelBuffer(
      result,
      KARDEX_EXPORT_LIMIT,
    );
    return {
      buffer,
      truncated,
      limit,
      sku: result.product.sku || productId,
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
