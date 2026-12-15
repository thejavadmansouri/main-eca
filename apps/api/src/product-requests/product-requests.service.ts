import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { PrintJobsService } from '../print-jobs/print-jobs.service';
import { buildSearchTokens } from '../products/search-tokens';
import { nextSku } from '../products/sku.util';
import {
  ApproveProductRequestDto,
  CreateProductRequestDto,
} from './dto/product-request.dto';
import { randomUUID } from 'crypto';

@Injectable()
export class ProductRequestsService {
  private readonly logger = new Logger(ProductRequestsService.name);

  constructor(
    private prisma: PrismaService,
    private inventoryOperation: InventoryOperationService,
    private printJobs: PrintJobsService,
  ) {}

  private readonly reviewInclude = {
    category: { select: { id: true, name: true } },
    location: { include: { warehouse: true } },
    worker: { select: { id: true, username: true, fullName: true } },
    reviewedBy: { select: { id: true, username: true, fullName: true } },
    createdProduct: { select: { id: true, name: true, sku: true } },
  };

  /**
   * Worker submits a new-product request; STAFF lands PENDING for review.
   * MANAGER/ADMIN: auto-approve → SKU یکتا + موجودی + صف چاپ لیبل.
   */
  async create(
    dto: CreateProductRequestDto,
    workerId?: string,
    workerRole?: string,
  ) {
    const clientRequestId = dto.clientRequestId?.trim() || null;
    if (clientRequestId) {
      const existing = await this.prisma.productCreationRequest.findUnique({
        where: { clientRequestId },
        include: this.reviewInclude,
      });
      if (existing) {
        if (existing.workerId && workerId && existing.workerId !== workerId) {
          throw new ConflictException(
            'این شناسه درخواست قبلاً توسط کاربر دیگری ثبت شده است',
          );
        }
        return existing;
      }
    }

    const location = dto.locationBarcode
      ? await this.prisma.location.findUnique({
          where: { barcode: dto.locationBarcode },
          select: { id: true, warehouseId: true },
        })
      : null;

    let created: any;
    try {
      created = await this.prisma.productCreationRequest.create({
        data: {
          name: dto.name.trim(),
          brandName: dto.brandName?.trim() || null,
          categoryId: dto.categoryId || null,
          vehicles: dto.vehicles?.map((v) => v.trim()).filter(Boolean) ?? [],
          quantity: dto.quantity ?? 1,
          unit: dto.unit?.trim() || 'عدد',
          notes: dto.notes?.trim() || null,
          voiceText: dto.voiceText ?? null,
          locationBarcode: dto.locationBarcode ?? null,
          productBarcode: dto.productBarcode?.trim() || null,
          warehouseId: location?.warehouseId ?? null,
          locationId: location?.id ?? null,
          sessionId: dto.sessionId ?? null,
          ...(clientRequestId ? { clientRequestId } : {}),
          workerId: workerId ?? null,
        },
        include: this.reviewInclude,
      });
    } catch (err: any) {
      if (clientRequestId && err?.code === 'P2002') {
        const existing = await this.prisma.productCreationRequest.findUnique({
          where: { clientRequestId },
          include: this.reviewInclude,
        });
        if (existing) {
          if (existing.workerId && workerId && existing.workerId !== workerId) {
            throw new ConflictException(
              'این شناسه درخواست قبلاً توسط کاربر دیگری ثبت شده است',
            );
          }
          return existing;
        }
      }
      throw err;
    }

    const direct =
      (workerRole === 'ADMIN' || workerRole === 'MANAGER') && !!workerId;
    if (!direct) return created;

    try {
      return await this.approve(created.id, workerId, undefined, {
        printSource: 'APP_DIRECT',
      });
    } catch (err) {
      this.logger.warn(
        `product-request direct-approve failed for ${created.id}: ${
          err instanceof Error ? err.message : err
        }`,
      );
      return this.prisma.productCreationRequest.findUnique({
        where: { id: created.id },
        include: this.reviewInclude,
      });
    }
  }

  /** Manager review list, optionally filtered by status and warehouse. */
  async list(status?: string, warehouseId?: string) {
    const normalized = status?.toUpperCase();
    return this.prisma.productCreationRequest.findMany({
      where: {
        ...(normalized && normalized !== 'ALL' ? { status: normalized } : {}),
        ...(warehouseId ? { warehouseId } : {}),
      },
      include: this.reviewInclude,
      orderBy: { createdAt: 'desc' },
    });
  }

  /** A worker's own requests (so they can see approval/rejection). */
  async listMine(workerId?: string) {
    if (!workerId) return [];
    return this.prisma.productCreationRequest.findMany({
      where: { workerId },
      include: this.reviewInclude,
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Approve = create the real Product (master data) and apply the requested stock
   * through InventoryOperationService (the single audited ledger path). The manager
   * may correct fields first. Atomic status claim makes a double-approve safe.
   */
  async approve(
    id: string,
    reviewerId?: string,
    edits?: ApproveProductRequestDto,
    options?: { printSource?: string },
  ) {
    const txResult = await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`
          SELECT "id" FROM "ProductCreationRequest" WHERE "id" = ${id} FOR UPDATE
        `;
      }
      const req = await tx.productCreationRequest.findUnique({
        where: { id },
      });
      if (!req) throw new NotFoundException('درخواست پیدا نشد');
      if (req.status === 'APPROVED') {
        const existing = await tx.productCreationRequest.findUnique({
          where: { id },
          include: this.reviewInclude,
        });
        return {
          won: false as const,
          productId: null as string | null,
          quantity: 0,
          locationId: null as string | null,
          record: existing,
        };
      }
      if (req.status === 'REJECTED') {
        throw new BadRequestException('این درخواست قبلاً رد شده است');
      }

      // Effective (possibly manager-corrected) values.
      const name = (edits?.name ?? req.name).trim();
      if (!name) {
        throw new BadRequestException('نام کالا نمی‌تواند خالی باشد');
      }
      const brandName = (edits?.brandName ?? req.brandName ?? '').trim();
      const categoryId = edits?.categoryId ?? req.categoryId ?? null;
      const unit = (edits?.unit ?? req.unit).trim() || 'عدد';
      const quantity = edits?.quantity ?? req.quantity;
      if (!Number.isFinite(quantity) || quantity < 0) {
        throw new BadRequestException('تعداد کالا نمی‌تواند منفی باشد');
      }
      const vehicles = edits?.vehicles ?? req.vehicles;

      // Claim PENDING -> APPROVED atomically inside the transaction.
      const claim = await tx.productCreationRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status: 'APPROVED',
          reviewedById: reviewerId ?? null,
          reviewedAt: new Date(),
          name,
          brandName: brandName || null,
          categoryId,
          unit,
          quantity,
          vehicles,
        },
      });
      if (claim.count === 0) {
        const existing = await tx.productCreationRequest.findUnique({
          where: { id },
          include: this.reviewInclude,
        });
        if (!existing) {
          throw new NotFoundException('درخواست پیدا نشد');
        }
        if (existing.status === 'REJECTED') {
          throw new BadRequestException('این درخواست قبلاً رد شده است');
        }
        return {
          won: false as const,
          productId: null as string | null,
          quantity: 0,
          locationId: null as string | null,
          record: existing,
        };
      }

      // Resolve brand (find or create — approved master data) and best-effort vehicle.
      let brandId: string | null = null;
      if (brandName) {
        const brand = await tx.brand.upsert({
          where: { name: brandName },
          update: {},
          create: { name: brandName },
        });
        brandId = brand.id;
      }
      const firstVehicle = vehicles[0];
      const vehicle = firstVehicle
        ? await tx.vehicleModel.findFirst({
            where: {
              OR: [{ name: firstVehicle }, { aliases: { has: firstVehicle } }],
            },
            select: { id: true },
          })
        : null;

      // کد کالا = کد حسابداری، عددی و از همان دنباله‌ی کاتالوگ.
      // قبلاً یک کد موقتِ حروف‌دار (REQ-…) ساخته می‌شد که نه در حسابداری
      // معنا داشت و نه به‌عنوان بارکد قابل چاپ بود.
      const sku = await nextSku(tx);

      // بارکد داخلی + رکوردش در ProductBarcode — وگرنه بارکد کارخانه‌ای برای کالای
      // تأییدشده جایی ثبت نمی‌شد (اسکنر فروش از این جدول هم می‌خواند).
      // پسوند تصادفی لازم است: دو تأیید در یک میلی‌ثانیه با Date.now() تنها به
      // unique constraint می‌خوردند.
      const internalBarcode = `WOS${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`;

      /*
       * بارکدِ کارخانه‌ایِ روی جعبه که کارگر اسکن کرده بود.
       *
       * اگر وصلش نکنیم، همان جعبه دفعه‌ی بعد باز «ناشناس» است و کارگر باید
       * دوباره از راه صدا/جست‌وجو برود — یعنی کارِ انجام‌شده دوباره هزینه بدهد.
       *
       * اگر این بارکد قبلاً به کالای دیگری وصل شده باشد، بی‌سروصدا ردش می‌کنیم:
       * تأیید کالا نباید به‌خاطر یک بارکدِ تکراری شکست بخورد، و مالکیتِ بارکدِ
       * موجود هم نباید عوض شود.
       */
      const scanned = req.productBarcode?.trim() || null;
      const barcodeIsFree = scanned
        ? (await tx.productBarcode.findUnique({
            where: { barcode: scanned },
            select: { id: true },
          })) === null
        : false;

      const barcodesToCreate: {
        barcode: string;
        type: 'INTERNAL' | 'FACTORY';
      }[] = [{ barcode: internalBarcode, type: 'INTERNAL' }];
      if (scanned && barcodeIsFree) {
        barcodesToCreate.push({ barcode: scanned, type: 'FACTORY' });
      }

      const product = await tx.product.create({
        data: {
          name,
          sku,
          internalBarcode,
          searchTokens: buildSearchTokens(name, sku, null),
          unit,
          brandId,
          categoryId,
          vehicleModelId: vehicle?.id ?? null,
          isActive: true,
          description: req.notes ?? null,
          barcodes: {
            create: barcodesToCreate,
          },
        },
      });

      // Apply requested stock through the audited ledger inside the same transaction.
      if (quantity > 0 && req.locationId) {
        await this.inventoryOperation.execute(
          {
            type: 'IN',
            productId: product.id,
            locationId: req.locationId,
            quantity,
            clearNegative: false,
            source: 'PRODUCT_REQUEST',
            userId: reviewerId,
            note: `ایجاد کالا از درخواست کارگر: ${name}`,
          },
          tx,
        );
      }

      const updatedReq = await tx.productCreationRequest.update({
        where: { id },
        data: { createdProductId: product.id },
        include: this.reviewInclude,
      });

      return {
        won: true as const,
        productId: product.id,
        quantity,
        locationId: req.locationId,
        record: updatedReq,
      };
    });

    // صف چاپ لیبل فقط پس از commit شدن تراکنش — تأیید روی PC؛ تعداد = quantity ورود.
    if (
      txResult.won &&
      txResult.productId &&
      reviewerId &&
      txResult.quantity > 0
    ) {
      try {
        await this.printJobs.enqueueProductLabel({
          productId: txResult.productId,
          copies: txResult.quantity,
          createdById: reviewerId,
          locationId: txResult.locationId,
          source: options?.printSource ?? 'PRODUCT_REQUEST_APPROVE',
        });
      } catch (err) {
        this.logger.warn(
          `enqueue label print failed for product-request ${id}: ${
            err instanceof Error ? err.message : err
          }`,
        );
      }
    }

    return txResult.record;
  }

  async reject(id: string, reviewerId?: string, reviewNote?: string) {
    const run = async (tx: any) => {
      const claim = await tx.productCreationRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status: 'REJECTED',
          reviewedById: reviewerId ?? null,
          reviewedAt: new Date(),
          reviewNote: reviewNote ?? null,
        },
      });
      const current = await tx.productCreationRequest.findUnique({
        where: { id },
        include: this.reviewInclude,
      });
      if (!current) throw new NotFoundException('درخواست پیدا نشد');
      if (claim.count === 0 && current.status === 'APPROVED') {
        throw new BadRequestException(
          'این درخواست قبلاً تأیید شده و قابل رد کردن نیست',
        );
      }
      return current;
    };

    if (typeof (this.prisma as any).$transaction === 'function') {
      return this.prisma.$transaction(run);
    }
    return run(this.prisma);
  }
}
