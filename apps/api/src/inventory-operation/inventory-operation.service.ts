import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';

@Injectable()
export class InventoryOperationService {
  constructor(
    private prisma: PrismaService,
    private realtime: EventsGateway,
  ) {}

  /**
   * پوششِ نازکِ realtime دورِ تک‌نقطه‌ی تغییر موجودی.
   *
   * هر حرکتِ موجودی (IN/OUT/SALE/RETURN/TRANSFER/ADJUST/COUNT) از هر مسیری —
   * فروش، مرجوعی، دستی، صوتی، sync موبایل — از همین‌جا رد می‌شود، پس یک اعلانِ
   * `stock.changed` اینجا همه را realtime می‌کند.
   *
   * فقط وقتی خودمان تراکنش را مدیریت کرده‌ایم (txClient نداریم، یعنی commit قطعی
   * شده) اعلان می‌دهیم. اگر تراکنش از بیرون آمده (فاکتور فروش/مرجوعی)، صاحبِ آن
   * تراکنش بعد از commitِ خودش اعلانِ دامنه‌ایِ خودش را می‌فرستد؛ این‌طوری روی
   * تراکنشی که ممکن است بعداً rollback شود، زودهنگام اعلان نمی‌دهیم.
   */
  async execute(dto: any, txClient?: Prisma.TransactionClient): Promise<any> {
    const result = await this.runOperation(dto, txClient);
    if (!txClient) {
      this.realtime.broadcast({
        type: 'stock.changed',
        productId: dto?.productId ?? null,
      });
    }
    return result;
  }

  /**
   * تک‌نقطه‌ی تغییر موجودی (قانون ۱).
   *
   * @param txClient اختیاری. اگر داده شود، عملیات داخل همان تراکنشِ صداکننده
   *   اجرا می‌شود بجای اینکه خودش تراکنش جدید باز کند. برای عملیات چندردیفی
   *   مثل فاکتور فروش لازم است: بدون آن هر ردیف تراکنش جداگانه دارد و اگر
   *   ردیف چهارم موجودی کم بیاورد، سه ردیف اول از انبار کم شده باقی می‌مانند.
   *
   *   وقتی داده نشود رفتار دقیقاً مثل قبل است — همه‌ی صداکننده‌های موجود
   *   (voice، count، transfer، pending-operations، product-requests و …)
   *   بدون تغییر کار می‌کنند.
   */
  /**
   * موجودیِ منفیِ یک کالا را در همان انبار به صفر می‌رساند.
   *
   * دامنه‌اش عمداً «همان انبار» است نه «همان قفسه»: منفی تقریباً همیشه روی
   * «موجودی ثبت‌نشده» می‌نشیند، نه روی قفسه‌ای که کارگر دارد جنس را رویش ثبت
   * می‌کند. محدودکردن به همان قفسه یعنی این قاعده هیچ‌وقت اجرا نمی‌شد.
   *
   * ردیف‌ها با ترتیبِ ثابت قفل می‌شوند (همان قاعده‌ی `inLockOrder`) — دو کارگر
   * که هم‌زمان دو کالا را روی یک قفسه ثبت می‌کنند نباید به deadlock بخورند.
   */
  private async zeroOutNegatives(
    tx: Prisma.TransactionClient,
    productId: string,
    locationId: string,
    logBase: Omit<
      Prisma.InventoryLogUncheckedCreateInput,
      'locationId' | 'quantity' | 'action'
    >,
  ): Promise<void> {
    const target = await tx.location.findUnique({
      where: { id: locationId },
      select: { warehouseId: true },
    });

    if (!target?.warehouseId) return;

    const negatives: Array<{ locationId: string; quantity: number }> =
      typeof (tx as any).$queryRaw === 'function'
        ? await tx.$queryRaw<{ locationId: string; quantity: number }[]>`
            SELECT i."locationId", i."quantity"
            FROM "Inventory" i
            INNER JOIN "Location" l ON l."id" = i."locationId"
            WHERE i."productId" = ${productId}
              AND l."warehouseId" = ${target.warehouseId}
              AND i."quantity" < 0
            ORDER BY i."locationId" ASC
            FOR UPDATE OF i
          `
        : await tx.inventory.findMany({
            where: {
              productId,
              quantity: { lt: 0 },
              location: { warehouseId: target.warehouseId },
            },
            select: { locationId: true, quantity: true },
            orderBy: { locationId: 'asc' },
          });

    for (const row of negatives) {
      const lockedQty = Number(row.quantity);
      if (lockedQty >= 0) continue;

      await tx.inventory.update({
        where: {
          productId_locationId: { productId, locationId: row.locationId },
        },
        data: { quantity: 0 },
      });

      await tx.inventoryLog.create({
        data: {
          ...logBase,
          locationId: row.locationId,
          // منفی بود، پس قرینه‌اش مثبت است — همان قراردادِ ADJUST که دلتا ثبت می‌کند.
          quantity: -lockedQty,
          action: 'ADJUST',
          unitPrice: null,
          note:
            (logBase.note ? `${logBase.note} — ` : '') +
            'صفرکردن کسریِ پیش از ثبت، هنگام ورود کالا',
        },
      });
    }
  }

  private async runOperation(
    dto: any,
    txClient?: Prisma.TransactionClient,
  ): Promise<any> {
    // وقتی تراکنش بیرونی داریم از همان استفاده کن، وگرنه تراکنش خودت را باز کن.
    const db: Prisma.TransactionClient | PrismaService =
      txClient ?? this.prisma;

    const runInTx = <T>(
      fn: (tx: Prisma.TransactionClient) => Promise<T>,
    ): Promise<T> => (txClient ? fn(txClient) : this.prisma.$transaction(fn));

    const {
      type,
      productId,
      locationId,
      toLocationId,
      note,
      userId,
      sessionId,
      voiceRecordId,
      unitPrice,
      lineDiscount,
      lineNote,
      allowNegative,
      invoiceId,
      saleReturnId,
      purchaseId,
      correctionId,
    } = dto;

    if (sessionId) {
      const session = await db.inventorySession.findUnique({
        where: {
          id: sessionId,
        },
      });

      if (!session) {
        throw new NotFoundException({
          error: 'SESSION_NOT_FOUND',
          message: 'سشن انبارگردانی معتبر نیست',
        });
      }
    }

    const source = dto.source || 'MANUAL';

    const isMissingOrNonNumeric = (val: unknown): boolean =>
      val === null ||
      val === undefined ||
      typeof val === 'boolean' ||
      (typeof val === 'string' && val.trim() === '') ||
      (typeof val !== 'number' && typeof val !== 'string');

    const quantity = isMissingOrNonNumeric(dto.quantity)
      ? NaN
      : Number(dto.quantity);

    /*
     * تعداد باید عددِ صحیح باشد.
     *
     * چرا: ستون `quantity` از نوع INT4 است. یک `2.5` که تا اینجا برسد، در
     * پستگرس بی‌صدا به `2` گرد می‌شود، در حالی که مبلغِ فاکتور در جاوااسکریپت
     * با همان `2.5` حساب شده — یعنی مشتری بابتِ ۲.۵ عدد پول می‌دهد و از انبار
     * ۲ عدد کم می‌شود. اختلاف بی‌صداست و هیچ‌جا گزارش نمی‌شود.
     *
     * مسیرِ HTTP با `@IsInt()` محافظت می‌شود، ولی این تک‌نقطه‌ی تغییرِ موجودی
     * صداکننده‌های دیگری هم دارد (صفِ آفلاینِ موبایل، sync، صوت) که از آن پایپ
     * رد نمی‌شوند. گارد باید همین‌جا باشد، نه فقط در لبه.
     *
     * **ADJUST جدا است**: مقدارش دلتا نیست، «موجودیِ مقصد» است و در
     * `targetQuantity` می‌آید. قبل‌تر همین گارد روی `quantity` اجرا می‌شد که
     * در این مسیر همیشه `undefined` است، پس هر تعدیلِ دستی و هر پایانِ
     * انبارگردانی با `INVALID_QUANTITY` رد می‌شد. برای ADJUST همان عددِ مقصد
     * چک می‌شود؛ `quantity` در این شاخه خوانده نمی‌شود.
     */
    if (type === 'ADJUST') {
      if (isMissingOrNonNumeric(dto.targetQuantity)) {
        throw new BadRequestException({
          error: 'INVALID_TARGET_QUANTITY',
          targetQuantity: dto.targetQuantity,
          message: 'موجودیِ مقصد باید عدد صحیحِ نامنفی باشد',
        });
      }
      const targetQuantity = Number(dto.targetQuantity);

      if (!Number.isInteger(targetQuantity) || targetQuantity < 0) {
        throw new BadRequestException({
          error: 'INVALID_TARGET_QUANTITY',
          targetQuantity: dto.targetQuantity,
          message: 'موجودیِ مقصد باید عدد صحیحِ نامنفی باشد',
        });
      }
    } else if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new BadRequestException({
        error: 'INVALID_QUANTITY',
        quantity: dto.quantity,
        message: 'تعداد باید عدد صحیح و بزرگ‌تر از صفر باشد',
      });
    }

    const logBase = {
      productId,

      userId: userId ?? null,

      sessionId: sessionId ?? null,

      voiceRecordId: voiceRecordId ?? null,

      source,

      note: note ?? null,

      // فروش با نرخ فروش و ورود خرید، ورود دستی یا تأمین کسری کارگاه با بهای ورود در کاردکس ثبت می‌شود.
      unitPrice:
        (type === 'SALE' ||
          (type === 'IN' &&
            (purchaseId ||
              source === 'MANUAL' ||
              source === 'WOOD_SHORTAGE_PROCUREMENT'))) &&
        unitPrice != null
          ? Number(unitPrice)
          : null,

      // تخفیف ردیف هم فقط برای فروش. بدون این، فاکتور چاپی نمی‌تواند نشان دهد
      // تخفیف روی کدام قلم بوده و جمع ردیف‌ها با مبلغ فاکتور نمی‌خواند.
      lineDiscount:
        type === 'SALE' && lineDiscount != null ? Number(lineDiscount) : null,

      // توضیحِ دستیِ فروشنده روی همین قلم — فقط برای فروش، و فقط برای چاپ.
      lineNote: type === 'SALE' && lineNote ? String(lineNote) : null,

      // ردیف فاکتور فروش (یا ردیف RETURN جبرانیِ ابطال/مرجوعی). برای بقیه null.
      invoiceId: invoiceId ?? null,

      // سند مرجوعی که این حرکتِ RETURN را ساخته — فقط از مسیر برگشت از فروش
      // پر می‌شود؛ برای فروش، ابطال، و بقیه‌ی حرکت‌ها null می‌ماند.
      saleReturnId: saleReturnId ?? null,

      // فاکتور خریدی که این ردیفِ IN را ساخته. مثل فروش، ردیف‌های سند خرید
      // همین رکوردهای لجرند؛ برای ورودِ دستی و صوتی و اسکن null می‌ماند.
      purchaseId: purchaseId ?? null,

      // اصلاحیه‌ای که این حرکتِ جبرانی را ساخته — فقط حرکاتِ اصلاحیه. برای بقیه null.
      correctionId: correctionId ?? null,
    };

    // =========================
    // IN / RETURN
    // =========================
    // RETURN همان افزایش موجودی است، فقط در لجر با action دیگری ثبت می‌شود.
    // برای ابطال فاکتور استفاده می‌شود: ردیف فروش حذف نمی‌شود، یک حرکت جبرانی
    // ثبت می‌شود تا لجر append-only بماند (قانون ۲).

    if (type === 'IN' || type === 'RETURN') {
      return runInTx(async (tx) => {
        /*
         * پیش از افزودن، بدهیِ موجودیِ منفیِ همین کالا صفر می‌شود.
         *
         * چرا: انبار پیش از دیجیتالی‌شدن می‌فروخت. هر فروشِ کالایی که هنوز ثبت
         * نشده بود روی «موجودی ثبت‌نشده» منفی می‌نشیند. وقتی کارگر بالاخره همان
         * کالا را می‌شمارد و وارد می‌کند، **عددِ او حقیقت است** — چیزی که روی
         * قفسه است. آن منفی یک بدهیِ واقعی نیست، رَدِّ فروشی است که سندش از
         * قبل در لجر هست.
         *
         * پس منفی صفر می‌شود و بعد عددِ کارگر اضافه می‌شود؛ نه اینکه از آن کم
         * شود. اگر کم می‌شد، کارگری که ۲۰ عدد می‌بیند و وارد می‌کند، در سیستم
         * ۱۲ تا می‌دید و دوباره می‌شمرد.
         *
         * صفرکردن با ADJUST ثبت می‌شود نه IN: جنسی وارد نشده، یک تصحیح انجام
         * شده — و لجر باید بتواند این دو را از هم جدا کند.
         *
         * ⚠️ فاکتور خرید عمداً بیرون است (`purchaseId`): عددِ روی برگه‌ی
         * فروشنده «چه چیزی رسید» است، نه «چه چیزی روی قفسه است».
         */
        if (type === 'IN' && !purchaseId && dto.clearNegative !== false) {
          await this.zeroOutNegatives(tx, productId, locationId, logBase);
        }

        const updated = await tx.inventory.upsert({
          where: {
            productId_locationId: {
              productId,
              locationId,
            },
          },

          update: {
            quantity: {
              increment: quantity,
            },
          },

          create: {
            productId,
            locationId,
            quantity,
          },
        });

        const log = await tx.inventoryLog.create({
          data: {
            ...logBase,
            locationId,
            quantity,
            action: type === 'RETURN' ? 'RETURN' : 'IN',
          },
        });

        // Return the stock row plus the created ledger id. Additive: existing IN
        // callers read the inventory fields and ignore inventoryLogId; approve()
        // uses it to back-link the pending op and its photo(s) to the ledger row.
        return { ...updated, inventoryLogId: log.id };
      });
    }

    // =========================
    // OUT / SALE
    // =========================

    if (type === 'OUT' || type === 'SALE') {
      return runInTx(async (tx) => {
        /*
          کسر اتمیک.

          حالت عادی: فقط وقتی کم کن که موجودی کافی باشد — این جلوی race
          condition بین دو برداشتِ هم‌زمان را می‌گیرد.

          allowNegative فقط از مسیر فروش می‌آید. دلیلش این است که در دوره‌ی
          راه‌اندازی، جنس فیزیکاً در انبار هست ولی هنوز در نرم‌افزار ثبت نشده؛
          عددِ صفرِ سیستم غلط است، نه واقعیت. جلوگیری از فروش در این حالت یعنی
          نرم‌افزار جلوی کسب‌وکار را بگیرد. برداشت انباردار (OUT) همچنان محدود
          می‌ماند، چون آنجا صفر یعنی واقعاً چیزی روی قفسه نیست.

          موجودیِ منفی خودش اطلاعات است: یعنی «این تعداد فروخته شد پیش از آنکه
          ثبت شود». وقتی جنس واقعاً ثبت شود، منفی جبران می‌شود.
        */

        if (allowNegative) {
          await tx.inventory.upsert({
            where: {
              productId_locationId: { productId, locationId },
            },
            // ردیف موجودی وجود ندارد → یعنی هیچ‌وقت ثبت نشده؛ از صفر منفی می‌شود.
            create: { productId, locationId, quantity: -quantity },
            update: { quantity: { decrement: quantity } },
          });
        } else {
          const result = await tx.inventory.updateMany({
            where: {
              productId,

              locationId,

              quantity: {
                gte: quantity,
              },
            },

            data: {
              quantity: {
                decrement: quantity,
              },
            },
          });

          if (result.count === 0) {
            const current = await tx.inventory.findUnique({
              where: {
                productId_locationId: {
                  productId,
                  locationId,
                },
              },
            });

            throw new BadRequestException({
              error: 'INSUFFICIENT_STOCK',

              available: current?.quantity ?? 0,
            });
          }
        }

        const updated = await tx.inventory.findUnique({
          where: {
            productId_locationId: {
              productId,
              locationId,
            },
          },
        });

        const log = await tx.inventoryLog.create({
          data: {
            ...logBase,

            locationId,

            quantity,

            action: type === 'SALE' ? 'SALE' : 'OUT',
          },
        });

        /*
           شناسه‌ی لاگ هم برمی‌گردد — افزودنی، مثل شاخه‌ی IN.

           صداکننده‌های قبلی فقط فیلدهای موجودی را می‌خوانند و این را نادیده
           می‌گیرند. اصلاحیه لازمش دارد: وقتی قلمِ تازه‌ای به فاکتورِ ثبت‌شده
           اضافه می‌شود، ردیفِ اصلاحیه باید به همین لاگِ SALE قفل شود.
        */
        return { ...updated, inventoryLogId: log.id };
      });
    }

    // =========================
    // TRANSFER
    // =========================

    if (type === 'TRANSFER') {
      if (!toLocationId) {
        throw new BadRequestException({
          error: 'DESTINATION_REQUIRED',
        });
      }

      if (locationId === toLocationId) {
        throw new BadRequestException({
          error: 'SAME_LOCATION',
          message: 'مبدأ و مقصد انتقال نمی‌توانند یکسان باشند',
        });
      }

      const result = await runInTx(async (tx) => {
        const [product, fromLoc, toLoc] = await Promise.all([
          tx.product.findFirst({
            where: { id: productId, deletedAt: null },
            select: { id: true },
          }),
          tx.location.findFirst({
            where: { id: locationId, isActive: true, deletedAt: null },
            select: { id: true, name: true, code: true },
          }),
          tx.location.findFirst({
            where: { id: toLocationId, isActive: true, deletedAt: null },
            select: { id: true, name: true, code: true },
          }),
        ]);

        if (!product) {
          throw new NotFoundException({
            error: 'PRODUCT_NOT_FOUND',
            message: 'کالا پیدا نشد',
          });
        }
        if (!fromLoc) {
          throw new BadRequestException({
            error: 'SOURCE_LOCATION_NOT_FOUND',
            message: 'موقعیت مبدأ پیدا نشد یا غیرفعال است',
          });
        }
        if (!toLoc) {
          throw new BadRequestException({
            error: 'DESTINATION_NOT_FOUND',
            message: 'موقعیت مقصد پیدا نشد یا غیرفعال است',
          });
        }

        /*
             کم کردن از مبدا به صورت atomic
          */

        const removed = await tx.inventory.updateMany({
          where: {
            productId,

            locationId,

            quantity: {
              gte: quantity,
            },
          },

          data: {
            quantity: {
              decrement: quantity,
            },
          },
        });

        if (removed.count === 0) {
          const current = await tx.inventory.findUnique({
            where: {
              productId_locationId: {
                productId,
                locationId,
              },
            },
          });

          throw new BadRequestException({
            error: 'INSUFFICIENT_STOCK',

            available: current?.quantity ?? 0,
          });
        }

        const destination = await tx.inventory.upsert({
          where: {
            productId_locationId: {
              productId,
              locationId: toLocationId,
            },
          },

          update: {
            quantity: {
              increment: quantity,
            },
          },

          create: {
            productId,

            locationId: toLocationId,

            quantity,
          },
        });

        const fromLabel = fromLoc.name
          ? `${fromLoc.name}${fromLoc.code ? ` (${fromLoc.code})` : ''}`
          : locationId;
        const toLabel = toLoc.name
          ? `${toLoc.name}${toLoc.code ? ` (${toLoc.code})` : ''}`
          : toLocationId;
        const noteSuffix = note ? ` — ${String(note).trim()}` : '';

        await tx.inventoryLog.createMany({
          data: [
            {
              ...logBase,

              locationId,

              quantity,

              action: 'TRANSFER',

              note: `TRANSFER OUT -> ${toLabel}${noteSuffix}`,
            },

            {
              ...logBase,

              locationId: toLocationId,

              quantity,

              action: 'TRANSFER',
              note: `TRANSFER IN <- ${fromLabel}${noteSuffix}`,
            },
          ],
        });

        return destination;
      });

      return {
        success: true,

        operation: 'TRANSFER',

        quantity,

        inventory: result,
      };
    }

    // =========================
    // ADJUST
    // =========================

    if (type === 'ADJUST') {
      // صحیح‌بودن و نامنفی‌بودنِ همین عدد بالاتر (گاردِ INVALID_TARGET_QUANTITY)
      // چک شده است؛ اینجا فقط محاسبه.
      const targetQty = Number(dto.targetQuantity);

      return runInTx(async (tx) => {
        if (tx.product?.findFirst) {
          const product = await tx.product.findFirst({
            where: { id: productId, deletedAt: null },
            select: { id: true },
          });
          if (!product) {
            throw new NotFoundException({
              error: 'PRODUCT_NOT_FOUND',
              message: 'کالا پیدا نشد',
            });
          }
        }
        if (tx.location?.findUnique) {
          const loc = await tx.location.findUnique({
            where: { id: locationId },
            select: { id: true },
          });
          if (!loc) {
            throw new NotFoundException({
              error: 'LOCATION_NOT_FOUND',
              message: 'موقعیت پیدا نشد',
            });
          }
        }

        let oldQty: number;
        if (
          typeof (tx as any).$executeRaw === 'function' &&
          typeof (tx as any).$queryRaw === 'function'
        ) {
          const newId = randomUUID();
          await tx.$executeRaw`
            INSERT INTO "Inventory" ("id", "productId", "locationId", "quantity", "version", "updatedAt")
            VALUES (${newId}, ${productId}, ${locationId}, 0, 1, NOW())
            ON CONFLICT ("productId", "locationId") DO NOTHING
          `;
          const locked = await tx.$queryRaw<{ quantity: number }[]>`
            SELECT "quantity"
            FROM "Inventory"
            WHERE "productId" = ${productId} AND "locationId" = ${locationId}
            FOR UPDATE
          `;
          oldQty = locked[0]?.quantity ?? 0;
        } else {
          const inventory = await tx.inventory.findUnique({
            where: {
              productId_locationId: {
                productId,
                locationId,
              },
            },
          });
          oldQty = inventory?.quantity ?? 0;
        }

        const diff = targetQty - oldQty;

        const updated = await tx.inventory.upsert({
          where: {
            productId_locationId: {
              productId,
              locationId,
            },
          },

          update: {
            quantity: targetQty,
          },

          create: {
            productId,
            locationId,
            quantity: targetQty,
          },
        });

        if (diff !== 0) {
          await tx.inventoryLog.create({
            data: {
              ...logBase,

              locationId,

              quantity: diff,

              action: 'ADJUST',
            },
          });
        }

        return {
          success: true,

          operation: 'ADJUST',

          oldQty,

          newQty: targetQty,

          diff,

          inventory: updated,
        };
      });
    }

    throw new BadRequestException({
      error: 'INVALID_OPERATION_TYPE',
    });
  }
}
