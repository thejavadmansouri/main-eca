import { Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import type { Express } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { ImagePipeline } from '../common/image-pipeline';
import { ProductImagesService } from '../product-images/product-images.service';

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
    ]) {
      if (!existsSync(p)) mkdirSync(p, { recursive: true });
    }
  }

  /**
   * عکس محصول — همان pipeline تاییدشده‌ی pending-operation:
   * سقف حجم، MIME مجاز، sniff و re-encode با sharp (حذف EXIF/GPS) + تامب‌نیل.
   */
  async uploadProductImage(productId: string, file: Express.Multer.File) {
    const p = await this.images.process(file);
    const base = `${productId}-${Date.now()}-${p.sha256.slice(0, 8)}`;
    writeFileSync(join(this.productPath, `${base}.jpg`), p.mainBuffer);
    writeFileSync(join(this.productPath, `${base}.thumb.jpg`), p.thumbBuffer);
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

    const srcMain = join(process.cwd(), src.path.replace(/^\//, ''));
    if (!existsSync(srcMain)) throw new NotFoundException('فایل عکس موجود نیست');
    const mainBuffer = readFileSync(srcMain);
    const thumbBuffer = src.thumbnailPath
      ? readFileSync(join(process.cwd(), src.thumbnailPath.replace(/^\//, '')))
      : mainBuffer;

    const sha = createHash('sha256').update(mainBuffer).digest('hex');
    const base = `${productId}-${Date.now()}-${sha.slice(0, 8)}`;
    writeFileSync(join(this.productPath, `${base}.jpg`), mainBuffer);
    writeFileSync(join(this.productPath, `${base}.thumb.jpg`), thumbBuffer);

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
      where: { id: toolId },
      select: { id: true },
    });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد');

    const p = await this.images.process(file);
    const base = `${toolId}-${Date.now()}-${p.sha256.slice(0, 8)}`;
    writeFileSync(join(this.toolPath, `${base}.jpg`), p.mainBuffer);
    writeFileSync(join(this.toolPath, `${base}.thumb.jpg`), p.thumbBuffer);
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
      where: { id: machineId },
      select: { id: true },
    });
    if (!machine) throw new NotFoundException('دستگاه پیدا نشد');

    const p = await this.images.process(file);
    const base = `${machineId}-${Date.now()}-${p.sha256.slice(0, 8)}`;
    writeFileSync(join(this.machinePath, `${base}.jpg`), p.mainBuffer);
    writeFileSync(join(this.machinePath, `${base}.thumb.jpg`), p.thumbBuffer);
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

  /** عکس لاگ انبار — همان pipeline تاییدشده. */
  async uploadInventoryLogImage(logId: string, file: Express.Multer.File) {
    const p = await this.images.process(file);
    const base = `${logId}-${Date.now()}-${p.sha256.slice(0, 8)}`;
    writeFileSync(join(this.inventoryLogPath, `${base}.jpg`), p.mainBuffer);
    writeFileSync(
      join(this.inventoryLogPath, `${base}.thumb.jpg`),
      p.thumbBuffer,
    );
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
    writeFileSync(join(this.inventoryPhotoPath, `${base}.jpg`), p.mainBuffer);
    writeFileSync(
      join(this.inventoryPhotoPath, `${base}.thumb.jpg`),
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
    writeFileSync(join(this.inventoryPhotoPath, `${base}.jpg`), p.mainBuffer);
    writeFileSync(
      join(this.inventoryPhotoPath, `${base}.thumb.jpg`),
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

  /** Resolve an asset's on-disk file for authenticated streaming (role-gated). */
  async getAssetFile(assetId: string, variant: 'full' | 'thumb') {
    const asset = await this.prisma.asset.findUnique({
      where: { id: assetId },
      select: { path: true, thumbnailPath: true, mimeType: true },
    });
    if (!asset) throw new NotFoundException('عکس پیدا نشد');

    const rel =
      variant === 'thumb' ? (asset.thumbnailPath ?? asset.path) : asset.path;
    // فقط دارایی‌های عمومیِ /storage از این مسیر سرو می‌شوند. مدارک پرسنلی زیر
    // /private/ هستند و نباید با دانستن assetId از این endpoint خوانده شوند.
    if (!rel?.startsWith('/storage/')) {
      throw new NotFoundException('عکس پیدا نشد');
    }
    // Stored paths are "/storage/...". Map back to the on-disk absolute path.
    const absolute = join(process.cwd(), rel.replace(/^\//, ''));
    if (!existsSync(absolute))
      throw new NotFoundException('فایل عکس موجود نیست');

    return { absolute, mimeType: asset.mimeType ?? 'image/jpeg' };
  }
}
