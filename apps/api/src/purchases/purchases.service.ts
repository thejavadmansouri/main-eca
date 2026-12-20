import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import {
  Prisma,
  PurchaseStatus,
  PaymentMethod,
  WorkTaskKind,
  WorkTaskStatus,
  WorkTaskItemStatus,
  FixedAccount,
  VoucherSourceType,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { SystemLocationsService } from '../inventory/system-locations.service';
import { PostingService } from '../vouchers/posting.service';
import {
  ledgerAccountForTreasuryType,
  recordTreasuryInflow,
  recordTreasuryOutflow,
  resolveTreasuryAccount,
} from '../treasury/treasury-payments.util';
import { WorkTasksService } from '../work-tasks/work-tasks.service';
import { EventsGateway } from '../realtime/events.gateway';
import {
  WarehouseAccessService,
  type WarehouseAccessActor,
} from '../warehouses/warehouse-access.service';
import { INT4_MAX } from '../common/money';
import { inLockOrder } from '../common/lock-order';
import { checkPurchasePrice, type PriceWarning } from '../common/price-guard';
import * as XLSX from 'xlsx';

import {
  CreatePurchaseDto,
  DispatchPutawayDto,
  QueryPurchasesDto,
} from './dto/create-purchase.dto';

/**
 * فاکتور خرید — ورودِ کالا از روی برگه‌ای که فروشنده همراه جنس می‌آورد.
 *
 * سه چیز که کل این سرویس رویشان بنا شده:
 *
 * ۱. **ردیف‌ها همان لجرند.** هر قلم یک `InventoryLog` با `action=IN` و
 *    `purchaseId` همین سند است — دقیقاً مثل فاکتور فروش. پس جمعِ سند و حرکتِ
 *    واقعیِ انبار از یک منبع می‌آیند و امکان اختلاف ندارند (قانون ۱ و ۲).
 *
 * ۲. **قیمت خرید ثبت می‌شود.** بدون این، `SaleInvoice.profit` برای کالا null
 *    می‌ماند و گزارش سود خالی است. همان کاری که فروش با قیمتِ فروش می‌کند.
 *
 * ۳. **مکان اختیاری است.** حسابدار جای فیزیکی جنس را نمی‌داند و متوقف‌کردن
 *    ثبت به‌خاطر این ندانستن، بدتر از نشاندنِ موقتِ جنس روی «انبار موقت» است.
 */
@Injectable()
export class PurchasesService {
  constructor(
    private prisma: PrismaService,
    private operation: InventoryOperationService,
    private systemLocations: SystemLocationsService,
    private workTasks: WorkTasksService,
    private posting: PostingService,
    @Optional() private realtime?: EventsGateway,
    @Optional() private warehouseAccess?: WarehouseAccessService,
  ) {}

  /** بعد از commit — موجودی، بدهی تأمین‌کننده و قیمت خرید همه‌جا تازه شوند. */
  private announce(purchaseId: string) {
    this.realtime?.broadcast({ type: 'purchase.changed', purchaseId });
    this.realtime?.broadcast({ type: 'stock.changed' });
  }

  async create(dto: CreatePurchaseDto, userId?: string, user?: WarehouseAccessActor) {
    await this.warehouseAccess?.assertWarehouseAccess(user, dto.warehouseId);

    // ---- بررسی‌های ارزان، پیش از باز کردن تراکنش ----

    const existing = await this.prisma.purchaseInvoice.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
    });
    if (existing) {
      await this.warehouseAccess?.assertWarehouseAccess(user, existing.warehouseId);
      return user ? this.findOne(existing.id, user) : this.findOne(existing.id);
    }

    const warehouse = await this.prisma.warehouse.findUnique({
      where: { id: dto.warehouseId },
      select: { id: true },
    });
    if (!warehouse) {
      throw new NotFoundException({
        error: 'WAREHOUSE_NOT_FOUND',
        message: 'انبار پیدا نشد',
      });
    }

    // مکانِ هر ردیف باید در همین انبار باشد — همان محافظی که فروش دارد. بدون
    // آن یک locationId از انبار دیگر، موجودیِ آن انبار را زیاد می‌کرد.
    const locationIds = [
      ...new Set(
        dto.lines.map((l) => l.locationId).filter((id): id is string => !!id),
      ),
    ];

    if (locationIds.length) {
      const valid = await this.prisma.location.findMany({
        where: { id: { in: locationIds }, warehouseId: dto.warehouseId },
        select: { id: true },
      });

      if (valid.length !== locationIds.length) {
        const ok = new Set(valid.map((l) => l.id));
        const lineIndex = dto.lines.findIndex(
          (l) => l.locationId && !ok.has(l.locationId),
        );
        throw new BadRequestException({
          error: 'LOCATION_NOT_IN_WAREHOUSE',
          lineIndex,
          locationId: dto.lines[lineIndex]?.locationId,
          message: 'مکان انتخاب‌شده در این انبار نیست',
        });
      }
    }

    if (!dto.supplierId?.trim()) {
      throw new BadRequestException({
        error: 'SUPPLIER_REQUIRED',
        message: 'تأمین‌کننده الزامی است',
      });
    }
    const supplier = await this.prisma.supplier.findUnique({
      where: { id: dto.supplierId },
      select: { id: true, creditDays: true, preferredPayMethod: true },
    });
    if (!supplier) {
      throw new NotFoundException({
        error: 'SUPPLIER_NOT_FOUND',
        message: 'تأمین‌کننده پیدا نشد',
      });
    }

    // سررسید پیش‌فرض از مهلت تأمین‌کننده — مثل customer.creditDays در فروش.
    let dueDate: Date | null = dto.dueDate ? new Date(dto.dueDate) : null;
    if (!dueDate && supplier.creditDays > 0) {
      dueDate = new Date();
      dueDate.setHours(0, 0, 0, 0);
      dueDate.setDate(dueDate.getDate() + supplier.creditDays);
    }
    const payMethod = dto.payMethod ?? supplier.preferredPayMethod ?? null;

    // یک کالا از یک مکان نباید دو ردیف جدا داشته باشد؛ وگرنه سقفِ ابطال و
    // شمارشِ ردیف‌ها گمراه‌کننده می‌شود. کلاینت باید ادغام کند.
    const seen = new Set<string>();
    dto.lines.forEach((line, i) => {
      const key = `${line.productId}::${line.locationId ?? ''}`;
      if (seen.has(key)) {
        throw new BadRequestException({
          error: 'DUPLICATE_LINE',
          lineIndex: i,
          message: 'یک کالا برای یک مکان نباید دو ردیف جداگانه داشته باشد',
        });
      }
      seen.add(key);
    });

    // ---- مبالغ ----

    const subtotal = dto.lines.reduce(
      (sum, l) => sum + l.quantity * l.unitPrice - (l.discount ?? 0),
      0,
    );

    const discount = dto.discount ?? 0;

    if (discount > subtotal) {
      throw new BadRequestException({
        error: 'DISCOUNT_EXCEEDS_TOTAL',
        message: 'تخفیف از مبلغ فاکتور بیشتر است',
      });
    }

    const total = subtotal - discount;

    if (subtotal > INT4_MAX || total > INT4_MAX) {
      throw new BadRequestException({
        error: 'AMOUNT_TOO_LARGE',
        max: INT4_MAX,
        message: 'مبلغ فاکتور از حد مجاز بیشتر است',
      });
    }

    // ---- گاردِ قیمتِ مشکوک ----
    //
    // **بعد از** ریاضیِ سند عمدی است: آن بررسی‌ها محاسبه‌ی محض‌اند و رایگان،
    // این یکی دو کوئری می‌زند. سندی که تخفیفش از جمعش بیشتر است اصلاً نباید
    // به قیمت‌سنجی برسد.
    //
    // و پیش از تراکنش، چون نتیجه‌اش ممکن است «اصلاً ثبت نکن» باشد.

    const priceWarnings = await this.findPriceWarnings(dto);

    if (priceWarnings.length && !dto.confirmPriceWarnings) {
      throw new ConflictException({
        error: 'PRICE_WARNINGS',
        warnings: priceWarnings,
        message: 'چند قیمت غیرعادی به‌نظر می‌رسد — بررسی کنید',
      });
    }

    // ---- تراکنش ----

    try {
      const purchaseId = await this.prisma.$transaction(async (tx) => {
        const purchase = await tx.purchaseInvoice.create({
          data: {
            idempotencyKey: dto.idempotencyKey,
            warehouseId: dto.warehouseId,
            supplierId: dto.supplierId,
            userId: userId ?? null,
            supplierRef: dto.supplierRef?.trim() || null,
            invoiceDate: dto.invoiceDate ? new Date(dto.invoiceDate) : null,
            dueDate,
            payMethod,
            subtotal,
            discount,
            total,
            note: dto.note ?? null,
            status: PurchaseStatus.CONFIRMED,
          },
        });

        // ردیفِ بی‌مکان به‌طور پیش‌فرض روی «انبار موقت» می‌نشیند؛ در حالتِ
        // «دریافت مستقیم کارگاه» به‌جای آن روی مکان سیستمی کارگاه. یک بار
        // حساب می‌شود تا برای هر ردیف کوئری تکراری نزنیم.
        const needsFallback = dto.lines.some((l) => !l.locationId);
        const fallbackLocationId = needsFallback
          ? dto.workshopDirect
            ? await this.systemLocations.workshop(tx, dto.warehouseId)
            : await this.systemLocations.staging(tx, dto.warehouseId)
          : null;

        // ترتیبِ ثابتِ قفل‌گیری. مکان اینجا resolve می‌شود چون ردیفِ بی‌مکان
        // قفلِ مکانِ پیش‌فرض را می‌گیرد، نه قفلِ مکانی که نفرستاده.
        const orderedLines = inLockOrder(
          dto.lines.map((line) => ({
            line,
            locationId: line.locationId ?? fallbackLocationId!,
          })),
          (l) => ({ productId: l.line.productId, locationId: l.locationId }),
        );

        for (const { line, locationId } of orderedLines) {
          await this.operation.execute(
            {
              type: 'IN',
              productId: line.productId,
              locationId,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              purchaseId: purchase.id,
              userId: userId ?? null,
              source: 'PURCHASE',
            },
            tx,
          );
        }

        await this.learnPurchasePrices(tx, dto);

        /*
         * تأییدِ آگاهانه ثبت می‌شود، نه فقط عبور داده شود.
         *
         * اگر شش ماه بعد معلوم شد قیمتِ تمام‌شده‌ی کالایی خراب است، این تنها
         * جایی است که می‌گوید چه کسی و با دیدنِ چه هشداری تأییدش کرده. بدون
         * آن، تنها چیزی که می‌ماند یک عددِ اشتباهِ بی‌صاحب است.
         */
        if (priceWarnings.length) {
          await tx.auditLog.create({
            data: {
              userId: userId ?? null,
              action: 'PURCHASE_PRICE_WARNING_CONFIRMED',
              entity: 'PurchaseInvoice',
              entityId: purchase.id,
              newData: priceWarnings as unknown as Prisma.InputJsonValue,
            },
          });
        }

        /*
         * ---- سند خودکارِ این خرید (پشت صحنه) ----
         *
         * بدهکار: موجودی انبار به بهای خریدِ خالص (جمعِ سند). بستانکار: اگر
         * تسویه نقد/کارت باشد از حساب خزانه (صندوق/بانک) کم می‌شود و در سند
         * روی همان حساب می‌نشیند؛ وگرنه بستانکار «حساب تأمین‌کنندگان» (بدهی).
         */
        const isImmediateTreasury =
          payMethod === PaymentMethod.CASH || payMethod === PaymentMethod.CARD;
        const purchaseTreasury = isImmediateTreasury
          ? await resolveTreasuryAccount(tx, payMethod, dto.treasuryAccountId)
          : null;

        await this.posting.post(tx, {
          sourceType: VoucherSourceType.PURCHASE_INVOICE,
          sourceId: purchase.id,
          idempotencyKey: `purchase:${purchase.id}`,
          lines: [
            {
              account: FixedAccount.INVENTORY,
              amount: total,
              note: 'کالای خریداری‌شده به بهای خرید',
            },
            isImmediateTreasury
              ? {
                  account: purchaseTreasury
                    ? ledgerAccountForTreasuryType(purchaseTreasury.type)
                    : payMethod === PaymentMethod.CARD
                      ? FixedAccount.BANK
                      : FixedAccount.CASH,
                  amount: -total,
                  treasuryAccountId: purchaseTreasury?.id ?? null,
                  note:
                    payMethod === PaymentMethod.CARD
                      ? 'پرداخت کارتی فاکتور خرید'
                      : 'پرداخت نقدی فاکتور خرید',
                }
              : {
                  account: FixedAccount.SUPPLIERS,
                  amount: -total,
                  note: 'بدهی به تأمین‌کننده',
                },
          ],
          note: `فاکتور خرید ${purchase.number}`,
          userId: userId ?? null,
        });

        if (isImmediateTreasury && purchaseTreasury && total > 0) {
          await recordTreasuryOutflow(
            tx,
            purchaseTreasury,
            total,
            `پرداخت فاکتور خرید ${purchase.number}`,
          );
        }

        return purchase.id;
      });
      this.announce(purchaseId);

      // فقط وقتی مدیر صریحاً خواسته — نه خودکار روی هر فاکتور.
      if (dto.sendPutaway) {
        await this.queuePutaway(purchaseId, dto, userId);
      }

      return user ? this.findOne(purchaseId, user) : this.findOne(purchaseId);
    } catch (err: any) {
      // برخورد همزمان روی همان کلید: سند موجود برگردانده شود.
      if (err?.code === 'P2002') {
        const dup = await this.prisma.purchaseInvoice.findUnique({
          where: { idempotencyKey: dto.idempotencyKey },
        });
        if (dup) return user ? this.findOne(dup.id, user) : this.findOne(dup.id);
      }
      throw err;
    }
  }

  /**
   * ابطال فاکتور خرید.
   *
   * لجر append-only است: ردیف‌های IN حذف نمی‌شوند، برای هر کدام یک حرکتِ OUT
   * جبرانی ثبت می‌شود.
   *
   * ⚠️ **عمداً `allowNegative` ندارد.** اگر جنس بین ورود و ابطال فروخته یا
   * جابه‌جا شده باشد، ابطال باید با خطای روشن رد شود نه اینکه قفسه را منفی کند.
   * «جنسی که رفته را نمی‌شود وارد‌نشده اعلام کرد» — اصلاحش کارِ ADJUST است که
   * رد باقی می‌گذارد.
   */
  async cancel(
    id: string,
    reason: string,
    userId?: string,
    user?: WarehouseAccessActor,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const target = await tx.purchaseInvoice.findUnique({
        where: { id },
        select: { id: true, warehouseId: true },
      });
      if (!target) {
        throw new NotFoundException({
          error: 'PURCHASE_NOT_FOUND',
          message: 'فاکتور خرید پیدا نشد',
        });
      }
      await this.warehouseAccess?.assertWarehouseAccess(user, target.warehouseId);

      // ادعای اتمیک: فقط یک درخواست موفق می‌شود، حتی اگر دو نفر همزمان بزنند.
      const claimed = await tx.purchaseInvoice.updateMany({
        where: { id, status: PurchaseStatus.CONFIRMED },
        data: {
          status: PurchaseStatus.CANCELLED,
          cancelReason: reason,
          cancelledAt: new Date(),
          cancelledById: userId ?? null,
        },
      });

      if (claimed.count === 0) {
        throw new ConflictException({
          error: 'ALREADY_CANCELLED',
          message: 'این فاکتور قبلاً باطل شده است',
        });
      }

      const lines = await tx.inventoryLog.findMany({
        where: { purchaseId: id, action: 'IN' },
      });

      // ترتیبِ ثابتِ قفل‌گیری؛ `lineIndex` همان اندیسِ ردیف در سندِ خرید
      // می‌ماند تا پیامِ خطا به کالای درست اشاره کند.
      const orderedLines = inLockOrder(
        lines.map((line, index) => ({ line, index })),
        (l) => l.line,
      );

      for (const { line, index: i } of orderedLines) {
        try {
          await this.operation.execute(
            {
              type: 'OUT',
              productId: line.productId,
              locationId: line.locationId,
              quantity: line.quantity,
              userId: userId ?? null,
              source: 'PURCHASE_CANCEL',
              note: `ابطال فاکتور خرید: ${reason}`,
            },
            tx,
          );
        } catch (err: any) {
          const body = err?.response ?? err?.getResponse?.();
          if (body?.error === 'INSUFFICIENT_STOCK') {
            throw new ConflictException({
              error: 'STOCK_ALREADY_MOVED',
              lineIndex: i,
              productId: line.productId,
              locationId: line.locationId,
              received: line.quantity,
              available: body.available ?? 0,
              message:
                'این کالا بعد از ورود فروخته یا جابه‌جا شده و موجودی برای ابطال کافی نیست — با «تعدیل موجودی» اصلاحش کنید',
            });
          }
          throw err;
        }
      }

      /*
       * ---- سندِ معکوسِ ابطالِ خرید (پشت صحنه) ----
       *
       * آینه‌ی سندِ خرید: موجودی انبار بیرون می‌رود و بدهیِ تأمین‌کننده صاف
       * می‌شود. ابطال فقط وقتی موفق می‌شود که کلِ جنس هنوز در انبار باشد، پس
       * آینه‌ی کامل دقیق است.
       */
      const purchase = await tx.purchaseInvoice.findUniqueOrThrow({
        where: { id },
        select: { number: true, total: true, payMethod: true },
      });

      const original = await tx.voucher.findFirst({
        where: {
          sourceType: VoucherSourceType.PURCHASE_INVOICE,
          sourceId: id,
        },
        select: {
          id: true,
          lines: {
            select: { account: true, amount: true, treasuryAccountId: true },
          },
        },
      });

      const paidTreasuryLine = (original?.lines ?? []).find(
        (l) =>
          (l.account === FixedAccount.CASH || l.account === FixedAccount.BANK) &&
          l.amount < 0,
      );

      if (paidTreasuryLine && purchase.total > 0 && paidTreasuryLine.treasuryAccountId) {
        const account = await tx.treasuryAccount.findUnique({
          where: { id: paidTreasuryLine.treasuryAccountId },
          select: { id: true, name: true, type: true, balance: true, isActive: true },
        });
        if (account) {
          await recordTreasuryInflow(
            tx,
            account,
            purchase.total,
            `بازگشت وجه ابطال فاکتور خرید ${purchase.number}`,
          );
        }
      }

      await this.posting.post(tx, {
        sourceType: VoucherSourceType.PURCHASE_CANCEL,
        sourceId: id,
        idempotencyKey: `purchase-cancel:${id}`,
        lines: [
          {
            account: FixedAccount.INVENTORY,
            amount: -purchase.total,
            note: 'خروجِ کالای ابطال‌شده',
          },
          paidTreasuryLine
            ? {
                account: paidTreasuryLine.account,
                amount: purchase.total,
                treasuryAccountId: paidTreasuryLine.treasuryAccountId ?? null,
                note: 'برگشت وجه خرید ابطال‌شده به خزانه',
              }
            : {
                account: FixedAccount.SUPPLIERS,
                amount: purchase.total,
                note: 'ابطالِ بدهی به تأمین‌کننده',
              },
        ],
        note: `ابطال فاکتور خرید ${purchase.number}: ${reason}`,
        userId: userId ?? null,
        reversesVoucherId: original?.id ?? null,
      });
    });
    this.announce(id);

    return user ? this.findOne(id, user) : this.findOne(id);
  }

  /** پیش‌نمایش ورود خرید؛ کالاها فقط با شناسه‌ی قطعی یا نام پیشنهادی تطبیق می‌شوند. */
  async previewImport(file: Express.Multer.File) {
    if (!file?.buffer)
      throw new BadRequestException('فایلی برای ورود دریافت نشد');
    const workbook = XLSX.read(file.buffer, { type: 'buffer' });
    const sheet =
      workbook.Sheets['Items'] ?? workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) throw new BadRequestException('شیت Items در فایل پیدا نشد');
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
    if (!rows.length) throw new BadRequestException('شیت اقلام خالی است');

    const products = await this.prisma.product.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        name: true,
        sku: true,
        internalBarcode: true,
        barcodes: { select: { barcode: true } },
      },
    });
    const byIdentifier = new Map<string, (typeof products)[number]>();
    for (const product of products) {
      if (product.sku) byIdentifier.set(product.sku, product);
      if (product.internalBarcode)
        byIdentifier.set(product.internalBarcode, product);
      for (const barcode of product.barcodes)
        byIdentifier.set(barcode.barcode, product);
    }

    return rows.map((row, index) => {
      const sku = String(row.sku ?? row.SKU ?? row['کد کالا'] ?? '').trim();
      const barcode = String(
        row.barcode ?? row.Barcode ?? row['بارکد'] ?? '',
      ).trim();
      const productName = String(
        row.productName ?? row['نام کالا'] ?? row['نام محصول'] ?? '',
      ).trim();
      const product =
        byIdentifier.get(sku) ??
        byIdentifier.get(barcode) ??
        products.find((p) => p.name === productName);
      const quantity = Number(row.quantity ?? row['تعداد'] ?? 0);
      const unitPrice = Number(
        row.unitPrice ?? row['قیمت خرید'] ?? row['قیمت'] ?? 0,
      );
      return {
        row: index + 2,
        sku,
        barcode,
        productName,
        quantity,
        unitPrice,
        product: product
          ? { id: product.id, name: product.name, sku: product.sku }
          : null,
        status: product && quantity > 0 && unitPrice >= 0 ? 'READY' : 'REVIEW',
      };
    });
  }

  /** قالبِ رسمی ورود فاکتور خرید؛ فقط ساختار می‌دهد و داده‌ی واقعی ندارد. */
  buildImportTemplate(): Buffer {
    const invoice = XLSX.utils.json_to_sheet([
      {
        supplier: 'نام تأمین‌کننده',
        supplierRef: 'شماره فاکتور فروشنده',
        invoiceDate: new Date().toISOString().slice(0, 10),
        warehouseCode: 'کد انبار',
        discount: 0,
        note: 'توضیحات اختیاری',
      },
    ]);
    const items = XLSX.utils.json_to_sheet([
      {
        sku: '1000001',
        barcode: '',
        productName: 'نام کالا (برای بررسی)',
        quantity: 1,
        unitPrice: 0,
        lineDiscount: 0,
        locationCode: '',
      },
    ]);
    const guide = XLSX.utils.aoa_to_sheet([
      ['راهنمای ورود فاکتور خرید'],
      ['Invoice: یک ردیف برای اطلاعات فاکتور؛ Items: هر ردیف یک کالا.'],
      ['برای تطبیق کالا حداقل یکی از sku یا barcode را وارد کنید.'],
      ['قیمت و تعداد عددی باشند؛ تاریخ به‌صورت YYYY-MM-DD باشد.'],
      ['این فایل نمونه است؛ ردیف مثال را پیش از ورود حذف یا جایگزین کنید.'],
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, invoice, 'Invoice');
    XLSX.utils.book_append_sheet(workbook, items, 'Items');
    XLSX.utils.book_append_sheet(workbook, guide, 'راهنما');
    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  }

  async findOne(id: string, user?: WarehouseAccessActor) {
    const purchase = await this.prisma.purchaseInvoice.findUnique({
      where: { id },
      include: {
        supplier: {
          select: {
            id: true,
            name: true,
            phone: true,
            contactName: true,
            creditDays: true,
            preferredPayMethod: true,
            bankName: true,
            bankAccount: true,
            iban: true,
          },
        },
        warehouse: { select: { id: true, name: true, code: true } },
        user: { select: { id: true, fullName: true, username: true } },
        // فقط ردیف‌های ورود. حرکت‌های OUTِ ابطال هم purchaseId ندارند ولی
        // فیلتر صریح می‌ماند تا اگر روزی داشتند، جمعِ نمایشی خراب نشود.
        lines: {
          where: { action: 'IN' },
          include: {
            product: {
              select: { id: true, name: true, sku: true, unit: true },
            },
            location: {
              select: { id: true, name: true, code: true, path: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        // کارهای چیدن فعال/تمام‌شده — برای دکمهٔ «ارسال بعدی» و نمایش پیشرفت.
        workTasks: {
          where: { kind: WorkTaskKind.PUTAWAY },
          select: {
            id: true,
            status: true,
            createdAt: true,
            assignedTo: { select: { id: true, fullName: true } },
            assignees: {
              include: { user: { select: { id: true, fullName: true } } },
            },
            _count: { select: { items: true } },
            items: {
              where: { status: WorkTaskItemStatus.DONE },
              select: { id: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!purchase) {
      throw new NotFoundException({
        error: 'PURCHASE_NOT_FOUND',
        message: 'فاکتور خرید پیدا نشد',
      });
    }

    await this.warehouseAccess?.assertWarehouseAccess(user, purchase.warehouseId);

    const [vouchers, supplierAgg, supplierCheques] = await Promise.all([
      this.prisma.voucher?.findMany
        ? this.prisma.voucher.findMany({
            where: {
              sourceId: id,
              sourceType: {
                in: [
                  VoucherSourceType.PURCHASE_INVOICE,
                  VoucherSourceType.PURCHASE_CANCEL,
                ],
              },
            },
            select: {
              id: true,
              number: true,
              sourceType: true,
              note: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'asc' },
          })
        : Promise.resolve(
            [] as Array<{
              id: string;
              number: number;
              sourceType: VoucherSourceType;
              note: string | null;
              createdAt: Date;
            }>,
          ),
      purchase.supplierId && this.prisma.purchaseInvoice?.aggregate
        ? this.prisma.purchaseInvoice.aggregate({
            where: {
              supplierId: purchase.supplierId,
              status: PurchaseStatus.CONFIRMED,
            },
            _sum: { total: true },
            _count: { id: true },
          })
        : Promise.resolve(null),
      purchase.supplierId && this.prisma.cheque?.findMany
        ? this.prisma.cheque.findMany({
            where: { supplierId: purchase.supplierId },
            select: { id: true, amount: true, status: true },
          })
        : Promise.resolve([] as Array<{ id: string; amount: number; status: string }>),
    ]);

    const totalPurchases = supplierAgg?._sum?.total ?? 0;
    const invoiceCount = supplierAgg?._count?.id ?? 0;
    const totalChequesCleared = supplierCheques
      .filter((c) => c.status === 'CASHED')
      .reduce((sum, c) => sum + (c.amount ?? 0), 0);
    const totalChequesPending = supplierCheques
      .filter(
        (c) =>
          c.status === 'IN_HAND' ||
          c.status === 'DEPOSITED' ||
          c.status === 'PASSED',
      )
      .reduce((sum, c) => sum + (c.amount ?? 0), 0);

    const paymentStatus =
      purchase.status === PurchaseStatus.CANCELLED
        ? 'CANCELLED'
        : purchase.payMethod === 'CASH' || purchase.payMethod === 'CARD'
          ? 'SETTLED'
          : purchase.dueDate && new Date(purchase.dueDate) < new Date()
            ? 'OVERDUE'
            : 'OPEN';

    const { workTasks, ...rest } = purchase;
    return {
      ...rest,
      paymentStatus,
      vouchers,
      supplierLedger: purchase.supplierId
        ? {
            totalPurchases,
            invoiceCount,
            totalChequesCleared,
            totalChequesPending,
          }
        : null,
      putawayTasks: workTasks.map((t) => ({
        id: t.id,
        status: t.status,
        createdAt: t.createdAt,
        totalItems: t._count.items,
        doneItems: t.items.length,
        assignedTo: t.assignedTo,
        assignees: t.assignees.map((a) => ({
          id: a.user.id,
          fullName: a.user.fullName,
        })),
      })),
    };
  }

  /**
   * ارسال کارِ چیدن بعد از ثبت فاکتور.
   *
   * فاکتور زده شده، بار بعداً رسیده — مدیر از جزئیات سند کارگر(ها) را انتخاب
   * می‌کند. فقط اقلامی که هنوز روی «انبار موقت»اند می‌روند؛ اگر قبلاً Task
   * فعال ساخته شده باشد همان برمی‌گردد.
   */
  async dispatchPutaway(
    purchaseId: string,
    dto: DispatchPutawayDto,
    userId?: string,
    user?: WarehouseAccessActor,
  ) {
    const purchase = await this.prisma.purchaseInvoice.findUnique({
      where: { id: purchaseId },
      select: {
        id: true,
        number: true,
        status: true,
        warehouseId: true,
        lines: {
          where: { action: 'IN' },
          select: {
            productId: true,
            locationId: true,
            quantity: true,
          },
        },
      },
    });

    if (!purchase) {
      throw new NotFoundException({
        error: 'PURCHASE_NOT_FOUND',
        message: 'فاکتور خرید پیدا نشد',
      });
    }
    await this.warehouseAccess?.assertWarehouseAccess(user, purchase.warehouseId);
    if (purchase.status === PurchaseStatus.CANCELLED) {
      throw new ConflictException({
        error: 'PURCHASE_CANCELLED',
        message: 'فاکتور ابطال‌شده قابل ارسال برای چیدن نیست',
      });
    }

    const active = await this.prisma.workTask.findFirst({
      where: {
        purchaseId,
        kind: WorkTaskKind.PUTAWAY,
        status: { not: WorkTaskStatus.CANCELLED },
      },
      select: { id: true },
    });
    if (active) return this.workTasks.findOne(active.id);

    const stagingId = await this.systemLocations.staging(
      this.prisma,
      purchase.warehouseId,
    );
    const unplaced = purchase.lines.filter((l) => l.locationId === stagingId);
    if (!unplaced.length) {
      throw new BadRequestException({
        error: 'NOTHING_TO_PUTAWAY',
        message: 'قلمِ روی انبار موقت نمانده — یا همه چیده شده‌اند یا با قفسه ثبت شده‌اند',
      });
    }

    return this.workTasks.create(
      {
        warehouseId: purchase.warehouseId,
        kind: WorkTaskKind.PUTAWAY,
        purchaseId,
        assignedToIds: dto.assignedToIds,
        note: dto.note?.trim() || `چیدن اقلام فاکتور خرید ${purchase.number}`,
        idempotencyKey: dto.idempotencyKey,
        lines: unplaced.map((l) => ({
          productId: l.productId,
          locationId: stagingId,
          quantity: l.quantity,
        })),
      },
      userId,
    );
  }

  async findAll(q: QueryPurchasesDto, user?: WarehouseAccessActor) {
    if (q.warehouseId) {
      await this.warehouseAccess?.assertWarehouseAccess(user, q.warehouseId);
    }
    const allowed = await this.warehouseAccess?.resolveAllowedWarehouseIds(user);

    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(q.limit) || 20));

    const where: Prisma.PurchaseInvoiceWhereInput = {};

    if (q.warehouseId) {
      where.warehouseId = q.warehouseId;
    } else if (allowed != null) {
      where.warehouseId = { in: allowed };
    }
    if (q.supplierId) where.supplierId = q.supplierId;
    if (q.status) where.status = q.status as PurchaseStatus;

    if (q.from || q.to) {
      where.createdAt = {};
      if (q.from) where.createdAt.gte = new Date(q.from);
      if (q.to) where.createdAt.lte = new Date(q.to);
    }

    if (q.q?.trim()) {
      const term = q.q.trim();
      const asNumber = Number(term);
      where.OR = [
        { supplierRef: { contains: term, mode: 'insensitive' } },
        { supplier: { name: { contains: term, mode: 'insensitive' } } },
        ...(Number.isInteger(asNumber) ? [{ number: asNumber }] : []),
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.purchaseInvoice.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true } },
          warehouse: { select: { id: true, name: true, code: true } },
          user: { select: { id: true, fullName: true } },
          // فقط ردیف‌های ورود شمرده می‌شوند — همان درسی که شمارشِ اقلامِ
          // فاکتور فروش داد.
          _count: { select: { lines: { where: { action: 'IN' } } } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.purchaseInvoice.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        lastPage: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  // ---------- کمکی‌ها ----------

  /**
   * قیمتی که روی فاکتور خرید آمده را به‌عنوان قیمتِ خریدِ کالا ثبت می‌کند.
   *
   * قرینه‌ی `SalesService.learnPricesFromSale` است و همان قواعد را دارد:
   * `ProductPrice` تاریخچه‌ای است پس ردیف تازه اضافه می‌شود نه بازنویسی، و
   * قیمتِ فروش و عمده دست‌نخورده منتقل می‌شوند چون حسابدار آن‌ها را نزده است.
   *
   * همین تابع است که گزارش سود را از حالت خالی درمی‌آورد.
   */
  /**
   * «کار چیدمان» برای اقلامی که روی انبار موقت نشسته‌اند.
   *
   * فاکتور خرید تا امروز دقیقاً جایی تمام می‌شد که کارِ انبار باید شروع شود:
   * جنس روی «انبار موقت» می‌نشست — یک مکانِ سیستمی که روی هیچ قفسه‌ای نیست — و
   * **هیچ صفحه‌ای نمی‌گفت چیزی منتظر چیدن است**. صفی که کسی نمی‌دیدش.
   *
   * فقط وقتی `sendPutaway` روی DTO روشن باشد صدا زده می‌شود.
   *
   * فقط ردیف‌های بی‌مکان: اگر حسابدار قفسه را می‌دانسته و زده، جنس سرِ جایش
   * است و کاری نمانده.
   *
   * ⚠️ بیرون از تراکنش است و عمداً: ساختِ Task نباید بتواند ثبتِ فاکتوری را که
   * موجودی‌اش قبلاً وارد شده برگرداند. اگر شکست بخورد، جنس در انبار موقت است و
   * از همان‌جا دیده می‌شود — بدتر از آن، فاکتورِ برگشت‌خورده بود.
   */
  private async queuePutaway(
    purchaseId: string,
    dto: CreatePurchaseDto,
    userId?: string,
  ): Promise<void> {
    // دریافت مستقیم کارگاه یعنی جنس از همان ابتدا سرِ جای خودش است.
    if (dto.workshopDirect) return;
    const unplaced = dto.lines.filter((l) => !l.locationId);
    if (!unplaced.length) return;

    try {
      const staging = await this.systemLocations.staging(
        this.prisma,
        dto.warehouseId,
      );

      await this.workTasks.create(
        {
          warehouseId: dto.warehouseId,
          kind: WorkTaskKind.PUTAWAY,
          purchaseId,
          assignedToIds: dto.assignedToIds,
          // مکانِ هر قلم «کجاست»، نه «کجا برود» — کارگر مقصد را خودش اسکن می‌کند.
          lines: unplaced.map((l) => ({
            productId: l.productId,
            locationId: staging,
            quantity: l.quantity,
          })),
          note: 'چیدن اقلام فاکتور خرید',
          // همان کلیدِ فاکتور، پس ثبتِ دوباره Taskِ تکراری نمی‌سازد.
          idempotencyKey: `putaway:${purchaseId}`,
        },
        userId,
      );
    } catch {
      // بی‌صدا رد می‌شود: فاکتور ثبت شده و جنس در انبار موقت پیداست.
    }
  }

  /**
   * ردیف‌هایی که قیمتشان مشکوک است، با نامِ کالا تا فرم بتواند سطر را قرمز کند.
   *
   * یک کوئری برای همه‌ی ردیف‌ها: فاکتور خرید تا ۵۰۰ قلم دارد و یک کوئری به
   * ازای هر قلم، ثبتِ یک بارِ کامیون را به یک انتظارِ محسوس تبدیل می‌کند.
   */
  private async findPriceWarnings(dto: CreatePurchaseDto): Promise<
    Array<
      PriceWarning & {
        lineIndex: number;
        productId: string;
        productName: string;
      }
    >
  > {
    const productIds = [...new Set(dto.lines.map((l) => l.productId))];
    if (!productIds.length) return [];

    const [prices, products] = await Promise.all([
      this.prisma.productPrice.findMany({
        where: { productId: { in: productIds } },
        orderBy: { createdAt: 'desc' },
        select: { productId: true, purchasePrice: true, salePrice: true },
      }),
      this.prisma.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, name: true },
      }),
    ]);

    // فقط تازه‌ترین ردیفِ هر کالا؛ بقیه تاریخچه‌اند.
    const latest = new Map<
      string,
      { purchasePrice: number | null; salePrice: number | null }
    >();
    for (const p of prices) {
      if (!latest.has(p.productId)) {
        latest.set(p.productId, {
          purchasePrice: p.purchasePrice,
          salePrice: p.salePrice,
        });
      }
    }

    const names = new Map(products.map((p) => [p.id, p.name]));

    const out: Array<
      PriceWarning & {
        lineIndex: number;
        productId: string;
        productName: string;
      }
    > = [];

    dto.lines.forEach((line, lineIndex) => {
      const prev = latest.get(line.productId);

      const warning = checkPurchasePrice({
        unitPrice: line.unitPrice,
        lastPurchasePrice: prev?.purchasePrice ?? null,
        salePrice: prev?.salePrice ?? null,
      });

      if (warning) {
        out.push({
          ...warning,
          lineIndex,
          productId: line.productId,
          productName: names.get(line.productId) ?? '',
        });
      }
    });

    return out;
  }

  private async learnPurchasePrices(
    tx: Prisma.TransactionClient,
    dto: CreatePurchaseDto,
  ) {
    // قیمت صفر یعنی «هدیه/گارانتی»، نه قیمتِ واقعی — یاد گرفته نمی‌شود، وگرنه
    // سودِ آن کالا تا ابد برابر کلِ قیمتِ فروش نشان داده می‌شود.
    const priced = dto.lines.filter((l) => l.unitPrice > 0);
    if (!priced.length) return;

    // آخرین قیمتِ هر کالا در همین فاکتور برنده است.
    const wanted = new Map<string, number>();
    for (const l of priced) wanted.set(l.productId, l.unitPrice);

    const current = await tx.productPrice.findMany({
      where: { productId: { in: [...wanted.keys()] } },
      orderBy: { createdAt: 'desc' },
    });

    const latest = new Map<
      string,
      {
        salePrice: number | null;
        purchasePrice: number | null;
        wholesalePrice: number | null;
        managerPrice: number | null;
        compareAtPrice: number | null;
      }
    >();
    for (const p of current) {
      if (!latest.has(p.productId)) {
        latest.set(p.productId, {
          salePrice: p.salePrice,
          purchasePrice: p.purchasePrice,
          wholesalePrice: p.wholesalePrice,
          managerPrice: p.managerPrice,
          compareAtPrice: p.compareAtPrice,
        });
      }
    }

    // تاریخ روی برگه؛ اگر خالی باشد لحظه‌ی ثبت.
    const purchasePriceAt = dto.invoiceDate
      ? new Date(dto.invoiceDate)
      : new Date();

    const rows = [...wanted.entries()]
      // قیمتی که عوض نشده ردیف تازه نمی‌سازد، وگرنه تاریخچه با هر خرید شلوغ می‌شود.
      .filter(
        ([productId, purchasePrice]) =>
          latest.get(productId)?.purchasePrice !== purchasePrice,
      )
      .map(([productId, purchasePrice]) => ({
        productId,
        purchasePrice,
        salePrice: latest.get(productId)?.salePrice ?? null,
        wholesalePrice: latest.get(productId)?.wholesalePrice ?? null,
        managerPrice: latest.get(productId)?.managerPrice ?? null,
        compareAtPrice: latest.get(productId)?.compareAtPrice ?? null,
        purchasePriceAt,
      }));

    if (rows.length) await tx.productPrice.createMany({ data: rows });
  }
}
