import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ParsingEngineService } from '../engine/parsing-engine.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { ProductMatcherService } from './product-matcher.service';
import {
  WarehouseAccessService,
  type WarehouseAccessActor,
} from '../warehouses/warehouse-access.service';
import { EventsGateway } from '../realtime/events.gateway';
import {
  computeIdempotencyPayloadHash,
  executeWithInventoryIdempotency,
  resolveIdempotencyKey,
} from './inventory-idempotency.helper';

@Injectable()
export class VoiceInventoryService {
  constructor(
    private prisma: PrismaService,
    private inventoryOperation: InventoryOperationService,
    private parsingEngine: ParsingEngineService,
    private productMatcher: ProductMatcherService,
    @Optional() private warehouseAccess?: WarehouseAccessService,
    @Optional() private realtime?: EventsGateway,
  ) {}

  private assertActiveLocation(
    location: { id: string; isActive?: boolean; deletedAt?: Date | null } | null,
  ): asserts location is { id: string; isActive?: boolean; deletedAt?: Date | null } {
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

  private async assertActiveProduct(
    db: PrismaService | Prisma.TransactionClient,
    productId: string,
  ): Promise<void> {
    if (!db.product?.findUnique) return;
    const product = await db.product.findUnique({
      where: { id: productId },
      select: { id: true, deletedAt: true },
    });
    if (!product || product.deletedAt != null) {
      throw new NotFoundException({
        error: 'PRODUCT_NOT_FOUND',
        message: 'کالا پیدا نشد یا حذف شده است',
      });
    }
  }

  async process(
    locationBarcode: string,
    text: string,
    sessionId: string,
    userId?: string,
    user?: WarehouseAccessActor,
    idempotency?: { idempotencyKey?: string; idempotencyKeyHeader?: string },
  ) {
    await this.warehouseAccess?.assertLocationBarcodeAccess(
      user,
      locationBarcode,
    );
    const idempotencyKey = resolveIdempotencyKey(
      idempotency?.idempotencyKey,
      idempotency?.idempotencyKeyHeader,
    );
    const location = await this.prisma.location.findUnique({
      where: { barcode: locationBarcode },
    });

    this.assertActiveLocation(location);

    const engineResult = this.parsingEngine.parse(text);

    const parsed = engineResult.data;
    const unknownTokens = engineResult.explanation.unknownTokens ?? [];

    // اگر هیچ اطلاعات مفیدی استخراج نشده
    if (!parsed.brand && !parsed.vehicleFamily && unknownTokens.length === 0) {
      return {
        success: false,
        needSelection: true,
        message: 'کالا شناسایی نشد',
        parsed,
        suggestions: [],
      };
    }

    // تبدیل نام قطعه، برند و خودرو به id
    // توجه: findVehicleModelIdsByName ممکن است چند تریم (GLX/SLX/...) برگرداند
    const [partCatalogId, vehicleModelIds, brandId] = await Promise.all([
      this.productMatcher.findPartCatalogIdByName(parsed.productName),
      this.productMatcher.findVehicleModelIdsByName(
        parsed.vehicleModel ?? parsed.vehicleFamily,
      ),
      this.productMatcher.findBrandIdByName(parsed.brand),
    ]);

    const matchResult = await this.productMatcher.match({
      partCatalogId,
      partName: parsed.productName,
      vehicleModelIds,
      vehicleName: parsed.vehicleModel ?? parsed.vehicleFamily,
      brandId,
      brandName: parsed.brand,
      keywordTokens: unknownTokens,
      modelIsExplicit: !!parsed.vehicleModel,
    });

    if (matchResult.status === 'NONE') {
      return {
        success: false,
        needSelection: true,
        message: 'محصول پیدا نشد',
        parsed,
        suggestions: [],
      };
    }

    if (matchResult.status === 'SUGGEST') {
      return {
        success: false,
        needSelection: true,
        message:
          !parsed.vehicleFamily && !parsed.vehicleModel
            ? 'برای نتیجه‌ی دقیق‌تر، خودرو را هم بگویید — یا یکی را از لیست انتخاب کنید'
            : 'چند محصول مشابه پیدا شد، لطفاً یکی را انتخاب کنید',
        parsed,
        suggestions: matchResult.suggestions.map((s) => ({
          product: s.product,
          confidence: s.confidence,
          reasons: s.reasons,
        })),
      };
    }

    const product = matchResult.best!.product;
    await this.assertActiveProduct(this.prisma, product.id);
    const quantity = parsed.quantity || 1;

    if (idempotencyKey) {
      const payloadHash = computeIdempotencyPayloadHash('VOICE_IN', {
        locationBarcode: locationBarcode.trim(),
        text: text.trim(),
        sessionId,
      });
      const { result, replayed } = await executeWithInventoryIdempotency(
        this.prisma,
        {
          idempotencyKey,
          operation: 'VOICE_IN',
          payloadHash,
          userId: userId ?? null,
        },
        async (tx) => {
          const txLoc = await tx.location.findUnique({
            where: { barcode: locationBarcode },
          });
          this.assertActiveLocation(txLoc);
          await this.assertActiveProduct(tx, product.id);
          const inventory = await this.inventoryOperation.execute(
            {
              type: 'IN',
              productId: product.id,
              locationId: txLoc.id,
              quantity,
              note: text,
              source: 'VOICE',
              sessionId,
              userId,
            },
            tx,
          );
          return {
            success: true,
            parsed,
            product,
            quantity,
            location: txLoc,
            inventory,
            confidence: matchResult.best!.confidence,
            reasons: matchResult.best!.reasons,
          };
        },
      );
      if (!replayed) {
        this.realtime?.broadcast({
          type: 'stock.changed',
          productId: product.id,
        });
      }
      return result;
    }

    const inventory = await this.inventoryOperation.execute({
      type: 'IN',
      productId: product.id,
      locationId: location.id,
      quantity,
      note: text,
      source: 'VOICE',
      sessionId,
      userId,
    });

    return {
      success: true,
      parsed,
      product,
      quantity,
      location,
      inventory,
      confidence: matchResult.best!.confidence,
      reasons: matchResult.best!.reasons,
    };
  }

  // پیش‌نمایش صوتی: همان parse + match، اما بدون ثبت موجودی.
  // طبق قانون «voice هرگز auto-commit نمی‌کند» — روی match مطمئن به‌جای commit،
  // proposal برمی‌گرداند تا کارگر در اپ تأیید کند، سپس از طریق confirm ثبت شود.
  async preview(
    locationBarcode: string,
    text: string,
    sessionId: string,
    user?: WarehouseAccessActor,
  ) {
    await this.warehouseAccess?.assertLocationBarcodeAccess(
      user,
      locationBarcode,
    );
    const location = await this.prisma.location.findUnique({
      where: { barcode: locationBarcode },
    });

    this.assertActiveLocation(location);

    const engineResult = this.parsingEngine.parse(text);
    const parsed = engineResult.data;
    const unknownTokens = engineResult.explanation.unknownTokens ?? [];

    if (!parsed.brand && !parsed.vehicleFamily && unknownTokens.length === 0) {
      return {
        success: false,
        needSelection: true,
        message: 'کالا شناسایی نشد',
        parsed,
        suggestions: [],
      };
    }

    const [partCatalogId, vehicleModelIds, brandId] = await Promise.all([
      this.productMatcher.findPartCatalogIdByName(parsed.productName),
      this.productMatcher.findVehicleModelIdsByName(
        parsed.vehicleModel ?? parsed.vehicleFamily,
      ),
      this.productMatcher.findBrandIdByName(parsed.brand),
    ]);

    const matchResult = await this.productMatcher.match({
      partCatalogId,
      partName: parsed.productName,
      vehicleModelIds,
      vehicleName: parsed.vehicleModel ?? parsed.vehicleFamily,
      brandId,
      brandName: parsed.brand,
      keywordTokens: unknownTokens,
      modelIsExplicit: !!parsed.vehicleModel,
    });

    if (matchResult.status === 'NONE') {
      return {
        success: false,
        needSelection: true,
        message: 'محصول پیدا نشد',
        parsed,
        suggestions: [],
      };
    }

    if (matchResult.status === 'SUGGEST') {
      return {
        success: false,
        needSelection: true,
        message:
          !parsed.vehicleFamily && !parsed.vehicleModel
            ? 'برای نتیجه‌ی دقیق‌تر، خودرو را هم بگویید — یا یکی را از لیست انتخاب کنید'
            : 'چند محصول مشابه پیدا شد، لطفاً یکی را انتخاب کنید',
        parsed,
        suggestions: matchResult.suggestions.map((s) => ({
          product: s.product,
          confidence: s.confidence,
          reasons: s.reasons,
        })),
      };
    }

    // BEST — به‌جای ثبت، proposal برمی‌گردانیم؛ ثبت فقط از مسیر confirm انجام می‌شود.
    const product = matchResult.best!.product;
    const quantity = parsed.quantity || 1;

    return {
      success: true,
      needConfirm: true,
      parsed,
      product,
      quantity,
      location,
      confidence: matchResult.best!.confidence,
      reasons: matchResult.best!.reasons,
    };
  }

  // تایید دستی زمانی که کاربر از بین پیشنهادها انتخاب می‌کند
  async confirm(dto: any, user?: WarehouseAccessActor) {
    const {
      productId,
      locationBarcode,
      quantity,
      sessionId,
      note,
      userId,
      idempotencyKey: bodyKey,
      idempotencyKeyHeader,
    } = dto;

    await this.warehouseAccess?.assertLocationBarcodeAccess(
      user,
      locationBarcode,
    );

    const idempotencyKey = resolveIdempotencyKey(bodyKey, idempotencyKeyHeader);
    const resolvedQty = quantity || 1;
    const resolvedNote = note || 'تایید دستی بعد از عدم تشخیص صوتی';

    if (idempotencyKey) {
      const payloadHash = computeIdempotencyPayloadHash('VOICE_CONFIRM', {
        productId,
        locationBarcode: String(locationBarcode ?? '').trim(),
        quantity: resolvedQty,
        sessionId,
        note: resolvedNote,
      });
      const { result, replayed } = await executeWithInventoryIdempotency(
        this.prisma,
        {
          idempotencyKey,
          operation: 'VOICE_CONFIRM',
          payloadHash,
          userId: userId ?? null,
        },
        async (tx) => {
          const txLoc = await tx.location.findUnique({
            where: { barcode: locationBarcode },
          });
          this.assertActiveLocation(txLoc);
          await this.assertActiveProduct(tx, productId);
          const inventory = await this.inventoryOperation.execute(
            {
              type: 'IN',
              productId,
              locationId: txLoc.id,
              quantity: resolvedQty,
              note: resolvedNote,
              source: 'VOICE_MANUAL_CONFIRM',
              sessionId,
              userId,
            },
            tx,
          );
          return {
            success: true,
            productId,
            location: txLoc,
            inventory,
          };
        },
      );
      if (!replayed) {
        this.realtime?.broadcast({
          type: 'stock.changed',
          productId,
        });
      }
      return result;
    }

    const location = await this.prisma.location.findUnique({
      where: {
        barcode: locationBarcode,
      },
    });

    this.assertActiveLocation(location);
    await this.assertActiveProduct(this.prisma, productId);

    const inventory = await this.inventoryOperation.execute({
      type: 'IN',
      productId,
      locationId: location.id,
      quantity: resolvedQty,
      note: resolvedNote,
      source: 'VOICE_MANUAL_CONFIRM',
      sessionId,
      userId,
    });

    return {
      success: true,
      productId,
      location,
      inventory,
    };
  }
}
