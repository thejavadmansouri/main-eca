import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs';
import { join, resolve, sep } from 'path';
import type { Express } from 'express';
import sharp from 'sharp';
import { PrismaService } from '../prisma/prisma.service';
import { ImagePipeline } from '../common/image-pipeline';
import { ProductImagesService } from '../product-images/product-images.service';
import {
  hasAnyStructuredPermission,
  STRUCTURED_PERMISSIONS,
} from '../auth/permissions.catalog';

export interface AssetDownloadActor {
  userId?: string;
  role?: string;
  permissions?: string[];
}

@Injectable()
export class UploadsService {
  private productPath = join(process.cwd(), 'storage', 'products');
  private inventoryLogPath = join(process.cwd(), 'storage', 'inventory-logs');
  private inventoryPhotoPath = join(
    process.cwd(),
    'storage',
    'inventory-photos',
  );
  private toolPath = join(process.cwd(), 'storage', 'tools');
  private machinePath = join(process.cwd(), 'storage', 'machines');
  private workshopQcPath = join(process.cwd(), 'storage', 'workshop-qc');
  private hrLeaveCertPath = join(process.cwd(), 'storage', 'hr-leave-certs');
  private avatarPath = join(process.cwd(), 'storage', 'avatars');

  constructor(
    private prisma: PrismaService,
    private images: ImagePipeline,
    private productImages: ProductImagesService,
  ) {
    for (const p of [
      this.productPath,
      this.inventoryLogPath,
      this.inventoryPhotoPath,
      this.toolPath,
      this.machinePath,
      this.workshopQcPath,
      this.hrLeaveCertPath,
      this.avatarPath,
    ]) {
      if (!existsSync(p)) mkdirSync(p, { recursive: true });
    }
  }

  private resolveWithinRoot(rootDir: string, fileName: string): string {
    const resolvedRoot = resolve(rootDir);
    const resolvedTarget = resolve(resolvedRoot, fileName);
    if (!resolvedTarget.startsWith(resolvedRoot + sep)) {
      throw new BadRequestException('مسیر فایل نامعتبر است');
    }
    return resolvedTarget;
  }

  /**
   * عکس محصول — همان pipeline تاییدشده‌ی pending-operation:
   * سقف حجم، MIME مجاز، sniff و re-encode با sharp (حذف EXIF/GPS) + تامب‌نیل.
   */
  async uploadProductImage(productId: string, file: Express.Multer.File) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });
    if (!product) throw new NotFoundException('کالا پیدا نشد');

    const p = await this.images.process(file);
    const base = `${productId}-${Date.now()}-${p.sha256.slice(0, 8)}`;
    const mainPath = this.resolveWithinRoot(this.productPath, `${base}.jpg`);
    const thumbPath = this.resolveWithinRoot(
      this.productPath,
      `${base}.thumb.jpg`,
    );
    writeFileSync(mainPath, p.mainBuffer);
    writeFileSync(thumbPath, p.thumbBuffer);
    return this.prisma.asset.create({
      data: {
        path: `/storage/products/${base}.jpg`,
        thumbnailPath: `/storage/products/${base}.thumb.jpg`,
        fileName: `${base}.jpg`,
        type: 'PRODUCT_IMAGE',
        mimeType: 'image/jpeg',
        bytes: p.mainBuffer.length,
        width: p.width,
        height: p.height,
        sha256: p.sha256,
        productId,
      },
    });
  }

  /**
   * عکسِ گرفته‌شده در کاردکس (INVENTORY_IMAGE) را «تصویر محصول» می‌کند.
   *
   * کپی می‌کنیم، نه ارجاع: تصویر محصول باید زیر /storage/products سرو شود
   * (پوشه‌ی عمومیِ بدون توکن)، ولی عکس‌های انبار پشت JWT و زیر
   * storage/inventory-photos هستند. عکسِ کاردکسِ اصلی دست نمی‌خورد — سندِ
   * حرکت عکسِ خودش را نگه می‌دارد؛ محصول یک کپیِ مستقل می‌گیرد.
   *
   * اگر محصول قبلاً عکس داشت، عکسِ قبلی «عزل» می‌شود (productId خالی) تا
   * تازه‌ترین انتخابی که مدیر کرده نمایش داده شود؛ فایلش روی دیسک می‌ماند.
   */
  async setProductImageFromAsset(productId: string, assetId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });
    if (!product) throw new NotFoundException('کالا پیدا نشد');

    const src = await this.prisma.asset.findUnique({ where: { id: assetId } });
    if (!src || !src.path) throw new NotFoundException('عکس پیدا نشد');

    const allowedTypes = new Set(['INVENTORY_IMAGE', 'PRODUCT_IMAGE']);
    const normalizedSrcPath = src.path.replace(/\\/g, '/');
    const inAllowedPublicPrefix =
      normalizedSrcPath.startsWith('/storage/inventory-photos/') ||
      normalizedSrcPath.startsWith('/storage/products/');
    if (!allowedTypes.has(src.type) || !inAllowedPublicPrefix) {
      throw new ForbiddenException(
        'فقط تصاویر مجاز انبار یا کالا قابل کپی به تصویر عمومی محصول هستند.',
      );
    }

    const resolveAllowedSource = (rawPath: string): string => {
      const normalized = rawPath.replace(/\\/g, '/');
      if (normalized.startsWith('/storage/inventory-photos/')) {
        return this.resolveWithinRoot(
          this.inventoryPhotoPath,
          normalized.slice('/storage/inventory-photos/'.length),
        );
      }
      if (normalized.startsWith('/storage/products/')) {
        return this.resolveWithinRoot(
          this.productPath,
          normalized.slice('/storage/products/'.length),
        );
      }
      throw new ForbiddenException(
        'فقط تصاویر مجاز انبار یا کالا قابل کپی به تصویر عمومی محصول هستند.',
      );
    };

    const srcMain = resolveAllowedSource(src.path);
    const srcThumb = src.thumbnailPath
      ? resolveAllowedSource(src.thumbnailPath)
      : null;
    if (!existsSync(srcMain)) throw new NotFoundException('فایل عکس موجود نیست');
    const mainBuffer = readFileSync(srcMain);
    const thumbBuffer =
      srcThumb && existsSync(srcThumb) ? readFileSync(srcThumb) : mainBuffer;

    const sha = createHash('sha256').update(mainBuffer).digest('hex');
    const base = `${productId}-${Date.now()}-${sha.slice(0, 8)}`;
    writeFileSync(
      this.resolveWithinRoot(this.productPath, `${base}.jpg`),
      mainBuffer,
    );
    writeFileSync(
      this.resolveWithinRoot(this.productPath, `${base}.thumb.jpg`),
      thumbBuffer,
    );

    // عزل عکس قبلی محصول — عکس تازه‌ای که مدیر انتخاب کرده نمایش داده شود.
    await this.prisma.asset.updateMany({
      where: { productId, type: 'PRODUCT_IMAGE' },
      data: { productId: null },
    });

    return this.prisma.asset.create({
      data: {
        path: `/storage/products/${base}.jpg`,
        thumbnailPath: `/storage/products/${base}.thumb.jpg`,
        fileName: `${base}.jpg`,
        type: 'PRODUCT_IMAGE',
        mimeType: src.mimeType ?? 'image/jpeg',
        bytes: mainBuffer.length,
        width: src.width,
        height: src.height,
        sha256: sha,
        productId,
      },
    });
  }

  /**
   * عکس ابزار/تجهیزات برای پروندهٔ آن (TOOL_IMAGE). زیر storage/tools است —
   * پوشهٔ خصوصی، فقط از GET /uploads/photo/:assetId با توکن سرو می‌شود.
   */
  async uploadToolImage(toolId: string, file: Express.Multer.File) {
    const tool = await this.prisma.workshopTool.findUnique({
      where: { deletedAt: null, id: toolId },
      select: { id: true },
    });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد');

    const p = await this.images.process(file);
    const base = `${toolId}-${Date.now()}-${p.sha256.slice(0, 8)}`;
    writeFileSync(
      this.resolveWithinRoot(this.toolPath, `${base}.jpg`),
      p.mainBuffer,
    );
    writeFileSync(
      this.resolveWithinRoot(this.toolPath, `${base}.thumb.jpg`),
      p.thumbBuffer,
    );
    return this.prisma.asset.create({
      data: {
        path: `/storage/tools/${base}.jpg`,
        thumbnailPath: `/storage/tools/${base}.thumb.jpg`,
        fileName: `${base}.jpg`,
        type: 'TOOL_IMAGE',
        mimeType: 'image/jpeg',
        bytes: p.mainBuffer.length,
        width: p.width,
        height: p.height,
        sha256: p.sha256,
        workshopToolId: toolId,
      },
    });
  }

  /**
   * عکس دستگاه/ماشین‌آلات (MACHINE_IMAGE) — گالری پروندهٔ دستگاه و عکسِ
   * لحظهٔ سرویس. زیر storage/machines، خصوصی، سرو پشت JWT.
   */
  async uploadMachineImage(machineId: string, file: Express.Multer.File) {
    const machine = await this.prisma.machine.findUnique({
      where: { deletedAt: null, id: machineId },
      select: { id: true },
    });
    if (!machine) throw new NotFoundException('دستگاه پیدا نشد');

    const p = await this.images.process(file);
    const base = `${machineId}-${Date.now()}-${p.sha256.slice(0, 8)}`;
    writeFileSync(
      this.resolveWithinRoot(this.machinePath, `${base}.jpg`),
      p.mainBuffer,
    );
    writeFileSync(
      this.resolveWithinRoot(this.machinePath, `${base}.thumb.jpg`),
      p.thumbBuffer,
    );
    return this.prisma.asset.create({
      data: {
        path: `/storage/machines/${base}.jpg`,
        thumbnailPath: `/storage/machines/${base}.thumb.jpg`,
        fileName: `${base}.jpg`,
        type: 'MACHINE_IMAGE',
        mimeType: 'image/jpeg',
        bytes: p.mainBuffer.length,
        width: p.width,
        height: p.height,
        sha256: p.sha256,
        machineId,
      },
    });
  }

  /**
   * عکس مستندسازی عدم تایید کیفی / خرابی قطعه بین ایستگاه‌های کارگاه (DAMAGE_IMAGE).
   * زیر storage/workshop-qc ذخیره شده و پشت JWT از GET /uploads/photo/:assetId سرو می‌شود.
   */
  async uploadWorkshopQcImage(
    file: Express.Multer.File,
    uploadedByUserId?: string,
  ) {
    const p = await this.images.process(file);
    const base = `qc-${Date.now()}-${p.sha256.slice(0, 10)}`;
    writeFileSync(
      this.resolveWithinRoot(this.workshopQcPath, `${base}.jpg`),
      p.mainBuffer,
    );
    writeFileSync(
      this.resolveWithinRoot(this.workshopQcPath, `${base}.thumb.jpg`),
      p.thumbBuffer,
    );
    const asset = await this.prisma.asset.create({
      data: {
        path: `/storage/workshop-qc/${base}.jpg`,
        thumbnailPath: `/storage/workshop-qc/${base}.thumb.jpg`,
        fileName: `${base}.jpg`,
        type: 'DAMAGE_IMAGE',
        mimeType: 'image/jpeg',
        bytes: p.mainBuffer.length,
        width: p.width,
        height: p.height,
        sha256: p.sha256,
        ...(uploadedByUserId ? { uploadedByUserId } : {}),
      },
    });
    return {
      ...asset,
      url: `/uploads/photo/${asset.id}`,
    };
  }

  /**
   * تصویر گواهی استعلاجی مرخصی پرسنل از اپ اندروید (OTHER).
   * زیر storage/hr-leave-certs ذخیره شده و پشت JWT + ACL مالکیت/HR سرو می‌شود.
   */
  async uploadHrLeaveCertImage(
    file: Express.Multer.File,
    uploadedByUserId?: string,
  ) {
    const p = await this.images.process(file);
    const base = `leave-${Date.now()}-${p.sha256.slice(0, 10)}`;
    writeFileSync(
      this.resolveWithinRoot(this.hrLeaveCertPath, `${base}.jpg`),
      p.mainBuffer,
    );
    writeFileSync(
      this.resolveWithinRoot(this.hrLeaveCertPath, `${base}.thumb.jpg`),
      p.thumbBuffer,
    );
    const asset = await this.prisma.asset.create({
      data: {
        path: `/storage/hr-leave-certs/${base}.jpg`,
        thumbnailPath: `/storage/hr-leave-certs/${base}.thumb.jpg`,
        fileName: `${base}.jpg`,
        type: 'OTHER',
        mimeType: 'image/jpeg',
        bytes: p.mainBuffer.length,
        width: p.width,
        height: p.height,
        sha256: p.sha256,
        ...(uploadedByUserId ? { uploadedByUserId } : {}),
      },
    });
    return {
      ...asset,
      url: `/uploads/photo/${asset.id}`,
    };
  }

  /** عکس لاگ انبار — همان pipeline تاییدشده. */
  async uploadInventoryLogImage(logId: string, file: Express.Multer.File) {
    const log = await this.prisma.inventoryLog.findUnique({
      where: { id: logId },
      select: { id: true },
    });
    if (!log) throw new NotFoundException('رکورد کاردکس پیدا نشد');

    const p = await this.images.process(file);
    const base = `${logId}-${Date.now()}-${p.sha256.slice(0, 8)}`;
    const mainPath = this.resolveWithinRoot(
      this.inventoryLogPath,
      `${base}.jpg`,
    );
    const thumbPath = this.resolveWithinRoot(
      this.inventoryLogPath,
      `${base}.thumb.jpg`,
    );
    writeFileSync(mainPath, p.mainBuffer);
    writeFileSync(thumbPath, p.thumbBuffer);
    return this.prisma.asset.create({
      data: {
        path: `/storage/inventory-logs/${base}.jpg`,
        thumbnailPath: `/storage/inventory-logs/${base}.thumb.jpg`,
        fileName: `${base}.jpg`,
        type: 'INVENTORY_IMAGE',
        mimeType: 'image/jpeg',
        bytes: p.mainBuffer.length,
        width: p.width,
        height: p.height,
        sha256: p.sha256,
        inventoryLogId: logId,
      },
    });
  }

  /**
   * عکس هنگام چیدن کالا (WorkTask PUTAWAY).
   *
   * فشرده‌سازی ImagePipeline → Asset(INVENTORY_IMAGE) روی productId →
   * promote به PRODUCT_IMAGE با WebP + واترمارک تنظیمات فروشگاه.
   */
  async uploadWorkTaskItemPhoto(itemId: string, file: Express.Multer.File) {
    const item = await this.prisma.workTaskItem.findUnique({
      where: { id: itemId },
      select: { id: true, productId: true },
    });
    if (!item) {
      throw new NotFoundException({
        error: 'WORK_TASK_ITEM_NOT_FOUND',
        message: 'قلم کار پیدا نشد',
      });
    }

    const p = await this.images.process(file);

    const existing = await this.prisma.asset.findFirst({
      where: {
        productId: item.productId,
        type: 'INVENTORY_IMAGE',
        sha256: p.sha256,
      },
      select: { id: true },
    });
    if (existing) {
      const promoted = await this.productImages.promoteInventoryPhotos(
        item.productId,
      );
      return { id: existing.id, ...promoted };
    }

    const base = `putaway-${item.id}-${p.sha256.slice(0, 12)}`;
    writeFileSync(
      this.resolveWithinRoot(this.inventoryPhotoPath, `${base}.jpg`),
      p.mainBuffer,
    );
    writeFileSync(
      this.resolveWithinRoot(this.inventoryPhotoPath, `${base}.thumb.jpg`),
      p.thumbBuffer,
    );

    const asset = await this.prisma.asset.create({
      data: {
        path: `/storage/inventory-photos/${base}.jpg`,
        thumbnailPath: `/storage/inventory-photos/${base}.thumb.jpg`,
        fileName: `${base}.jpg`,
        type: 'INVENTORY_IMAGE',
        mimeType: 'image/jpeg',
        bytes: p.mainBuffer.length,
        width: p.width,
        height: p.height,
        sha256: p.sha256,
        productId: item.productId,
      },
      select: { id: true },
    });

    const promoted = await this.productImages.promoteInventoryPhotos(
      item.productId,
    );
    return { id: asset.id, ...promoted };
  }

  /**
   * Worker photo for an offline-captured operation. Keyed by clientRequestId (the
   * same idempotency key as the operation), so a retried upload never duplicates.
   * The op must already be synced (PendingOperation exists). If the op was approved
   * before its photo arrived, the asset is attached to the committed InventoryLog.
   */
  async uploadPendingOperationPhoto(
    clientRequestId: string,
    file: Express.Multer.File,
  ) {
    const p = await this.images.process(file);

    const op = await this.prisma.pendingOperation.findUnique({
      where: { clientRequestId },
      select: { id: true, committedLogId: true },
    });
    if (!op) {
      // Op not synced yet — the client retries after the operation lands.
      throw new NotFoundException('عملیات مرتبط پیدا نشد');
    }

    // Idempotent re-upload: same op + same bytes → return the existing asset.
    const existing = await this.prisma.asset.findFirst({
      where: { pendingOperationId: op.id, sha256: p.sha256 },
      select: { id: true },
    });
    if (existing) return existing;

    const base = `${clientRequestId}-${p.sha256.slice(0, 12)}`;
    writeFileSync(
      this.resolveWithinRoot(this.inventoryPhotoPath, `${base}.jpg`),
      p.mainBuffer,
    );
    writeFileSync(
      this.resolveWithinRoot(this.inventoryPhotoPath, `${base}.thumb.jpg`),
      p.thumbBuffer,
    );

    return this.prisma.asset.create({
      data: {
        path: `/storage/inventory-photos/${base}.jpg`,
        thumbnailPath: `/storage/inventory-photos/${base}.thumb.jpg`,
        fileName: `${base}.jpg`,
        type: 'INVENTORY_IMAGE',
        mimeType: 'image/jpeg',
        bytes: p.mainBuffer.length,
        width: p.width,
        height: p.height,
        sha256: p.sha256,
        pendingOperationId: op.id,
        // If the op is already committed, link straight to the ledger row too.
        inventoryLogId: op.committedLogId ?? undefined,
      },
      select: { id: true },
    });
  }

  /**
   * پردازش و اعتبارسنجی عکس پروفایل (JPG / PNG / WebP) — خروجی مربعی ۵۱۲ و تامب‌نیل ۱۶۰.
   */
  private async processAvatarImage(file: Express.Multer.File) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('فایلی دریافت نشد');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new BadRequestException('حجم تصویر پروفایل حداکثر ۵ مگابایت است');
    }

    const buf = file.buffer;
    const isJpeg =
      buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isPng =
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a;
    const isWebp =
      buf.length >= 12 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP';

    if (!isJpeg && !isPng && !isWebp) {
      throw new BadRequestException(
        'فرمت تصویر مجاز نیست (فقط JPG، PNG یا WebP)',
      );
    }

    try {
      const mainBuffer = await sharp(buf)
        .rotate()
        .resize(512, 512, {
          fit: 'cover',
          position: 'attention',
          withoutEnlargement: true,
        })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: 84 })
        .toBuffer();
      const outMeta = await sharp(mainBuffer).metadata();
      const thumbBuffer = await sharp(buf)
        .rotate()
        .resize(160, 160, {
          fit: 'cover',
          position: 'attention',
          withoutEnlargement: true,
        })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: 75 })
        .toBuffer();
      const sha256 = createHash('sha256').update(mainBuffer).digest('hex');
      return {
        mainBuffer,
        thumbBuffer,
        width: outMeta.width,
        height: outMeta.height,
        sha256,
      };
    } catch {
      throw new BadRequestException('تصویر قابل پردازش نیست');
    }
  }

  private safeUnlinkStorageRel(rel?: string | null) {
    if (!rel?.startsWith('/storage/')) return;
    try {
      const storageRoot = join(process.cwd(), 'storage');
      const absolute = this.resolveWithinRoot(
        storageRoot,
        rel.replace(/^\/storage\//, ''),
      );
      if (existsSync(absolute)) unlinkSync(absolute);
    } catch {
      /* خطای پاک‌سازی فایل قدیمی غیربحرانی است */
    }
  }

  private async cleanupUnusedAvatarAsset(assetId: string | null | undefined) {
    if (!assetId) return;
    const [userCount, empCount] = await Promise.all([
      this.prisma.user.count({ where: { avatarAssetId: assetId } }),
      this.prisma.employee.count({ where: { avatarAssetId: assetId } }),
    ]);
    if (userCount > 0 || empCount > 0) return;

    const asset = await this.prisma.asset.findUnique({
      where: { id: assetId },
      select: { id: true, path: true, thumbnailPath: true },
    });
    if (!asset) return;

    await this.prisma.asset.deleteMany({ where: { id: assetId } });
    this.safeUnlinkStorageRel(asset.path);
    this.safeUnlinkStorageRel(asset.thumbnailPath);
  }

  private async persistAvatarFilesAndSync(params: {
    prefix: string;
    entityId: string;
    file: Express.Multer.File;
    userId: string | null;
    employeeId: string | null;
    oldAssetIds: Array<string | null | undefined>;
  }): Promise<string> {
    const p = await this.processAvatarImage(params.file);
    const base = `${params.prefix}-${params.entityId}-${Date.now()}-${p.sha256.slice(0, 8)}`;
    const mainPath = this.resolveWithinRoot(this.avatarPath, `${base}.jpg`);
    const thumbPath = this.resolveWithinRoot(
      this.avatarPath,
      `${base}.thumb.jpg`,
    );

    writeFileSync(mainPath, p.mainBuffer);
    writeFileSync(thumbPath, p.thumbBuffer);

    try {
      const asset = await this.prisma.$transaction(async (tx) => {
        const created = await tx.asset.create({
          data: {
            path: `/storage/avatars/${base}.jpg`,
            thumbnailPath: `/storage/avatars/${base}.thumb.jpg`,
            fileName: `${base}.jpg`,
            type: 'OTHER',
            mimeType: 'image/jpeg',
            bytes: p.mainBuffer.length,
            width: p.width,
            height: p.height,
            sha256: p.sha256,
          },
        });
        if (params.userId) {
          await tx.user.update({
            where: { id: params.userId },
            data: { avatarAssetId: created.id },
          });
        }
        if (params.employeeId) {
          await tx.employee.update({
            where: { id: params.employeeId },
            data: { avatarAssetId: created.id },
          });
        }
        return created;
      });

      const uniqueOld = [
        ...new Set(params.oldAssetIds.filter((x): x is string => Boolean(x))),
      ];
      for (const oldId of uniqueOld) {
        if (oldId !== asset.id) {
          await this.cleanupUnusedAvatarAsset(oldId);
        }
      }
      return asset.id;
    } catch (error) {
      try {
        if (existsSync(mainPath)) unlinkSync(mainPath);
      } catch {}
      try {
        if (existsSync(thumbPath)) unlinkSync(thumbPath);
      } catch {}
      throw error;
    }
  }

  /**
   * آپلود عکس پروفایل کاربر جاری (و همگام‌سازی با پروندهٔ کارگزینی متصل).
   */
  async uploadUserAvatar(userId: string, file: Express.Multer.File) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        avatarAssetId: true,
        employee: { select: { id: true, avatarAssetId: true } },
      },
    });
    if (!user) throw new NotFoundException('کاربر یافت نشد');

    const avatarAssetId = await this.persistAvatarFilesAndSync({
      prefix: 'user',
      entityId: user.id,
      file,
      userId: user.id,
      employeeId: user.employee?.id ?? null,
      oldAssetIds: [user.avatarAssetId, user.employee?.avatarAssetId],
    });
    return { avatarAssetId };
  }

  /**
   * حذف عکس پروفایل کاربر جاری (و پروندهٔ کارگزینی متصل).
   */
  async deleteUserAvatar(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        avatarAssetId: true,
        employee: { select: { id: true, avatarAssetId: true } },
      },
    });
    if (!user) throw new NotFoundException('کاربر یافت نشد');

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { avatarAssetId: null },
      });
      if (user.employee?.id) {
        await tx.employee.update({
          where: { id: user.employee.id },
          data: { avatarAssetId: null },
        });
      }
    });

    const uniqueOld = [
      ...new Set(
        [user.avatarAssetId, user.employee?.avatarAssetId].filter(
          (x): x is string => Boolean(x),
        ),
      ),
    ];
    for (const oldId of uniqueOld) {
      await this.cleanupUnusedAvatarAsset(oldId);
    }
    return { avatarAssetId: null };
  }

  /**
   * آپلود عکس پروفایل پرسنل در کارگزینی (و همگام‌سازی با حساب کاربری متصل).
   */
  async uploadEmployeeAvatar(employeeId: string, file: Express.Multer.File) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        id: true,
        userId: true,
        avatarAssetId: true,
        user: { select: { avatarAssetId: true } },
      },
    });
    if (!employee) throw new NotFoundException('پرسنل مورد نظر یافت نشد.');

    const avatarAssetId = await this.persistAvatarFilesAndSync({
      prefix: 'emp',
      entityId: employee.id,
      file,
      userId: employee.userId ?? null,
      employeeId: employee.id,
      oldAssetIds: [employee.avatarAssetId, employee.user?.avatarAssetId],
    });
    return { id: employee.id, avatarAssetId };
  }

  /**
   * حذف عکس پروفایل پرسنل در کارگزینی (و حساب کاربری متصل).
   */
  async deleteEmployeeAvatar(employeeId: string) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: {
        id: true,
        userId: true,
        avatarAssetId: true,
        user: { select: { avatarAssetId: true } },
      },
    });
    if (!employee) throw new NotFoundException('پرسنل مورد نظر یافت نشد.');

    await this.prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id: employee.id },
        data: { avatarAssetId: null },
      });
      if (employee.userId) {
        await tx.user.update({
          where: { id: employee.userId },
          data: { avatarAssetId: null },
        });
      }
    });

    const uniqueOld = [
      ...new Set(
        [employee.avatarAssetId, employee.user?.avatarAssetId].filter(
          (x): x is string => Boolean(x),
        ),
      ),
    ];
    for (const oldId of uniqueOld) {
      await this.cleanupUnusedAvatarAsset(oldId);
    }
    return { id: employee.id, avatarAssetId: null };
  }

  /**
   * Resolve an asset's on-disk file for authenticated streaming with horizontal ACL.
   *
   * - گواهی پزشکی مرخصی (`/storage/hr-leave-certs/`): فقط مالک (آپلودکننده یا
   *   کارمند صاحب درخواست مرخصی)، مدیرکل (ADMIN) یا دارندگان `hr:view`/`hr:manage`.
   * - تصاویر QC کارگاه (`/storage/workshop-qc/` یا `DAMAGE_IMAGE`): فقط نقش‌های
   *   کارگاهی (`ADMIN`, `MANAGER`, `STAFF`) یا دارندگان مجوز کارگاه (مسدود برای `SALES`).
   */
  async getAssetFile(
    assetId: string,
    variant: 'full' | 'thumb',
    actor?: AssetDownloadActor,
  ) {
    const asset = await this.prisma.asset.findUnique({
      where: { id: assetId },
      select: {
        id: true,
        path: true,
        thumbnailPath: true,
        mimeType: true,
        type: true,
        uploadedByUserId: true,
      },
    });
    if (!asset) throw new NotFoundException('عکس پیدا نشد');

    const rel =
      variant === 'thumb' ? (asset.thumbnailPath ?? asset.path) : asset.path;
    // فقط دارایی‌های عمومیِ /storage از این مسیر سرو می‌شوند. مدارک پرسنلی زیر
    // /private/ هستند و نباید با دانستن assetId از این endpoint خوانده شوند.
    if (!rel?.startsWith('/storage/')) {
      throw new NotFoundException('عکس پیدا نشد');
    }

    const isLeaveCert = asset.path.startsWith('/storage/hr-leave-certs/');
    const isWorkshopQc =
      asset.path.startsWith('/storage/workshop-qc/') ||
      asset.type === 'DAMAGE_IMAGE';

    if (isLeaveCert) {
      await this.assertCanReadLeaveCert(assetId, asset.uploadedByUserId, actor);
    } else if (isWorkshopQc) {
      this.assertCanReadWorkshopQc(actor);
    }

    // Stored paths are "/storage/...". Map back to the on-disk absolute path.
    const storageRoot = join(process.cwd(), 'storage');
    const absolute = this.resolveWithinRoot(
      storageRoot,
      rel.replace(/^\/storage\//, ''),
    );
    if (!existsSync(absolute))
      throw new NotFoundException('فایل عکس موجود نیست');

    return {
      absolute,
      mimeType: asset.mimeType ?? 'image/jpeg',
      isSensitive: isLeaveCert,
    };
  }

  private async assertCanReadLeaveCert(
    assetId: string,
    uploadedByUserId: string | null | undefined,
    actor?: AssetDownloadActor,
  ) {
    if (!actor?.userId) {
      throw new ForbiddenException('دسترسی به مدرک پزشکی مرخصی مجاز نیست');
    }
    if (
      actor.role === 'ADMIN' ||
      hasAnyStructuredPermission(actor, [
        STRUCTURED_PERMISSIONS.HR_VIEW,
        STRUCTURED_PERMISSIONS.HR_MANAGE,
        STRUCTURED_PERMISSIONS.HR_APPROVE,
      ])
    ) {
      return;
    }
    if (uploadedByUserId && uploadedByUserId === actor.userId) {
      return;
    }

    // سازگاری با رکوردهای قدیمی پیش از افزوده‌شدن uploadedByUserId:
    // مالک پرونده مرخصی متصل به این کاربر مجاز به مشاهده است.
    if (this.prisma.employeeLeave?.findFirst) {
      const owned = await this.prisma.employeeLeave.findFirst({
        where: {
          medicalCertUrl: { contains: assetId },
          employee: { userId: actor.userId },
        },
        select: { id: true },
      });
      if (owned) return;
    }

    throw new ForbiddenException(
      'شما مجوز مشاهدهٔ گواهی پزشکی این درخواست مرخصی را ندارید',
    );
  }

  private assertCanReadWorkshopQc(actor?: AssetDownloadActor) {
    if (!actor) return;
    if (
      actor.role === 'ADMIN' ||
      actor.role === 'MANAGER' ||
      actor.role === 'STAFF' ||
      hasAnyStructuredPermission(actor, [
        STRUCTURED_PERMISSIONS.WOOD_SHOP_FLOOR,
        STRUCTURED_PERMISSIONS.WOOD_ORDERS,
        STRUCTURED_PERMISSIONS.WORKSHOP_SUPERVISOR,
        STRUCTURED_PERMISSIONS.WORKSHOP_MANAGE,
      ])
    ) {
      return;
    }
    throw new ForbiddenException(
      'شما مجوز مشاهدهٔ تصاویر کنترل کیفیت کارگاه را ندارید',
    );
  }
}
