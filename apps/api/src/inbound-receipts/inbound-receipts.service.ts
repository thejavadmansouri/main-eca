import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { SystemLocationsService } from '../inventory/system-locations.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AdjustInboundReceiptQuantityDto,
  CreateInboundReceiptDto,
  UpdateInboundReceiptDto,
  VerifyInboundReceiptDto,
} from './dto/inbound-receipt.dto';

function currentJalaliYear(): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-US-u-ca-persian', {
      year: 'numeric',
    }).format(new Date());
    const digits = formatted.replace(/\D/g, '');
    if (digits.length === 4) return digits;
  } catch {
    /* fallback below */
  }
  return '1405';
}

@Injectable()
export class InboundReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    private readonly inventoryOperation?: InventoryOperationService,
    @Optional()
    private readonly systemLocations?: SystemLocationsService,
  ) {}

  async getInboundReceipts(warehouseId?: string) {
    const where: { warehouseId?: string } = {};
    if (warehouseId) where.warehouseId = warehouseId;

    return this.prisma.inboundReceipt.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        warehouse: { select: { id: true, name: true, code: true } },
      },
    });
  }

  async createInboundReceipt(dto: CreateInboundReceiptDto) {
    const prefix = `GRN-${currentJalaliYear()}-`;
    const itemCount = dto.items?.length
      ? dto.items.reduce((s, it) => s + Math.max(0, Number(it.quantity || 0)), 0) ||
        dto.items.length
      : (dto.itemCount ?? 0);

    let nextSeq = 1;
    if (typeof (this.prisma.inboundReceipt as any).findFirst === 'function') {
      const last = await this.prisma.inboundReceipt.findFirst({
        where: { receiptNumber: { startsWith: prefix } },
        orderBy: { receiptNumber: 'desc' },
        select: { receiptNumber: true },
      });
      if (last?.receiptNumber) {
        const suffix = Number(last.receiptNumber.slice(prefix.length));
        if (Number.isFinite(suffix) && suffix >= 1) {
          nextSeq = suffix + 1;
        }
      }
    } else {
      const count = await this.prisma.inboundReceipt.count();
      nextSeq = count + 1;
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      const receiptNumber = `${prefix}${String(nextSeq + attempt).padStart(4, '0')}`;
      try {
        return await this.prisma.inboundReceipt.create({
          data: {
            receiptNumber,
            supplierName: dto.supplierName.trim(),
            driverName: dto.driverName?.trim() || null,
            truckPlate: dto.truckPlate?.trim() || null,
            waybillNumber: dto.waybillNumber?.trim() || null,
            warehouseId: dto.warehouseId,
            status: 'PENDING_VERIFICATION',
            itemCount,
            itemsJson: dto.items as any,
            notes: dto.notes?.trim() || null,
          },
          include: {
            warehouse: { select: { id: true, name: true, code: true } },
          },
        });
      } catch (e: any) {
        if (e?.code === 'P2002' && attempt < 4) {
          continue;
        }
        throw e;
      }
    }
    throw new BadRequestException('امکان تولید شماره رسید یکتا وجود ندارد.');
  }

  private async runLocked<T>(
    id: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    const execTx = async (tx: Prisma.TransactionClient) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM "InboundReceipt" WHERE id = ${id} FOR UPDATE`;
      }
      return fn(tx);
    };

    if (typeof (this.prisma as any).$transaction === 'function') {
      return this.prisma.$transaction(execTx);
    }
    return execTx(this.prisma as unknown as Prisma.TransactionClient);
  }

  private receiptPrimarySource(receiptId: string): string {
    return `GRN_ID:${receiptId}`;
  }

  private receiptLegacySource(receiptNumber: string): string {
    return `GRN:${receiptNumber}`;
  }

  private validateItemsForVerification(itemsJson: unknown): Array<{
    productId: string;
    quantity: number;
    name: string;
  }> {
    const items = Array.isArray(itemsJson)
      ? (itemsJson as Array<Record<string, any>>)
      : [];
    if (items.length === 0) {
      throw new BadRequestException(
        'رسید بدون هیچ قلم کالا قابل تأیید نیست. حداقل یک ردیف متصل به کالا ثبت کنید.',
      );
    }

    const aggregated = new Map<
      string,
      { productId: string; quantity: number; name: string }
    >();
    for (let i = 0; i < items.length; i++) {
      const raw = items[i] ?? {};
      const productId =
        typeof raw.productId === 'string' ? raw.productId.trim() : '';
      if (!productId) {
        throw new BadRequestException(
          `ردیف ${i + 1} («${raw.name || 'بدون نام'}») به کالای واقعی انبار متصل نیست و رسید قابل تأیید نیست.`,
        );
      }
      const qtyRaw = Number(raw.quantity ?? 0);
      const quantity = Math.round(qtyRaw);
      if (!Number.isFinite(qtyRaw) || quantity <= 0 || qtyRaw !== quantity) {
        throw new BadRequestException(
          `تعداد ردیف ${i + 1} («${raw.name || productId}») باید عدد صحیح و بزرگ‌تر از صفر باشد.`,
        );
      }
      const prev = aggregated.get(productId);
      if (prev) {
        prev.quantity += quantity;
      } else {
        aggregated.set(productId, {
          productId,
          quantity,
          name: typeof raw.name === 'string' ? raw.name.trim() : '',
        });
      }
    }
    return [...aggregated.values()];
  }

  private async resolveTargetLocationId(
    tx: Prisma.TransactionClient,
    warehouseId: string,
  ): Promise<string> {
    let locationId: string | null = null;
    if (this.systemLocations) {
      locationId = await this.systemLocations.workshop(tx, warehouseId);
    } else if (typeof (tx as any).location?.findFirst === 'function') {
      const fallbackLoc = await tx.location.findFirst({
        where: { warehouseId, isActive: true, deletedAt: null },
        select: { id: true },
      });
      locationId = fallbackLoc?.id ?? null;
    }

    if (!locationId) {
      throw new BadRequestException(
        'مکان انبار کارگاه برای ثبت موجودی رسید ورود بار یافت نشد.',
      );
    }
    return locationId;
  }

  private async getNetPostedByProductLocation(
    tx: Prisma.TransactionClient,
    receipt: { id: string; receiptNumber: string },
  ): Promise<Map<string, { productId: string; locationId: string; quantity: number }>> {
    const sources = [
      this.receiptPrimarySource(receipt.id),
      this.receiptLegacySource(receipt.receiptNumber),
    ];
    const result = new Map<
      string,
      { productId: string; locationId: string; quantity: number }
    >();

    if (typeof (tx as any).inventoryLog?.findMany === 'function') {
      const logs = await tx.inventoryLog.findMany({
        where: {
          source: { in: sources },
          action: { in: ['IN', 'OUT'] },
        },
        select: {
          productId: true,
          locationId: true,
          action: true,
          quantity: true,
        },
      });
      for (const l of logs) {
        if (!l.locationId) continue;
        if (l.action !== 'IN' && l.action !== 'OUT') continue;
        const delta = l.action === 'OUT' ? -l.quantity : l.quantity;
        const key = `${l.productId}::${l.locationId}`;
        const cur = result.get(key) ?? {
          productId: l.productId,
          locationId: l.locationId,
          quantity: 0,
        };
        cur.quantity += delta;
        result.set(key, cur);
      }
    }

    for (const [key, entry] of result.entries()) {
      if (entry.quantity <= 0) result.delete(key);
    }
    return result;
  }

  private async executeOutReversal(
    tx: Prisma.TransactionClient,
    receipt: { id: string; receiptNumber: string; supplierName: string },
    productId: string,
    locationId: string,
    quantity: number,
    userId: string | undefined,
    note: string,
  ) {
    if (!this.inventoryOperation || quantity <= 0) return;
    try {
      await this.inventoryOperation.execute(
        {
          type: 'OUT',
          productId,
          locationId,
          quantity,
          userId: userId ?? null,
          source: this.receiptPrimarySource(receipt.id),
          note,
        },
        tx,
      );
    } catch (err: any) {
      const resp =
        typeof err?.getResponse === 'function' ? err.getResponse() : err?.response;
      const isShortage =
        resp?.error === 'INSUFFICIENT_STOCK' ||
        (err?.message && String(err.message).includes('کافی نیست'));
      throw new BadRequestException(
        isShortage
          ? 'موجودی انبار برای ابطال یا کاهش این رسید کافی نیست (بخشی از کالا قبلاً مصرف یا جابه‌جا شده است).'
          : err?.message ||
            'امکان بازگرداندن موجودی رسید وجود ندارد (موجودی فعلی کافی نیست).',
      );
    }
  }

  private async syncReceiptStock(
    tx: Prisma.TransactionClient,
    receipt: {
      id: string;
      receiptNumber: string;
      supplierName: string;
      warehouseId: string;
    },
    itemsJson: unknown,
    userId?: string,
  ) {
    const validated = this.validateItemsForVerification(itemsJson);
    if (!this.inventoryOperation) return;

    const netPosted = await this.getNetPostedByProductLocation(tx, receipt);
    const defaultLocationId = await this.resolveTargetLocationId(
      tx,
      receipt.warehouseId,
    );
    const source = this.receiptPrimarySource(receipt.id);

    // محاسبه خالص قبلی به تفکیک کالا
    const postedByProduct = new Map<
      string,
      Array<{ locationId: string; quantity: number }>
    >();
    for (const entry of netPosted.values()) {
      const arr = postedByProduct.get(entry.productId) ?? [];
      arr.push({ locationId: entry.locationId, quantity: entry.quantity });
      postedByProduct.set(entry.productId, arr);
    }

    const desiredMap = new Map(validated.map((it) => [it.productId, it]));

    // ۱. ابتدا خروج جبرانی برای اقلام حذف‌شده یا کاهش‌یافته
    for (const [productId, postings] of postedByProduct.entries()) {
      const currentTotal = postings.reduce((s, p) => s + p.quantity, 0);
      const desiredQty = desiredMap.get(productId)?.quantity ?? 0;
      let toReduce = currentTotal - desiredQty;
      if (toReduce > 0) {
        for (const p of postings) {
          if (toReduce <= 0) break;
          const cut = Math.min(toReduce, p.quantity);
          await this.executeOutReversal(
            tx,
            receipt,
            productId,
            p.locationId,
            cut,
            userId,
            `تعدیل/کاهش رسید انبار ${receipt.receiptNumber}`,
          );
          toReduce -= cut;
        }
      }
    }

    // ۲. سپس ورود مابه‌التفاوت برای اقلام جدید یا افزایش‌یافته (بدون صفر کردن منفی‌های قبلی)
    for (const item of validated) {
      const postings = postedByProduct.get(item.productId) ?? [];
      const currentTotal = postings.reduce((s, p) => s + p.quantity, 0);
      const diff = item.quantity - currentTotal;
      if (diff > 0) {
        const targetLocationId = postings[0]?.locationId ?? defaultLocationId;
        await this.inventoryOperation.execute(
          {
            type: 'IN',
            productId: item.productId,
            locationId: targetLocationId,
            quantity: diff,
            clearNegative: false,
            userId: userId ?? null,
            source,
            note: `ورود مستقیم رسید انبار ${receipt.receiptNumber} — ${receipt.supplierName}${item.name ? ` (${item.name})` : ''}`,
          },
          tx,
        );
      }
    }
  }

  private async reverseReceiptStock(
    tx: Prisma.TransactionClient,
    receipt: { id: string; receiptNumber: string; supplierName: string },
    userId: string | undefined,
    reason: string,
  ) {
    if (!this.inventoryOperation) return;
    const netPosted = await this.getNetPostedByProductLocation(tx, receipt);
    for (const entry of netPosted.values()) {
      await this.executeOutReversal(
        tx,
        receipt,
        entry.productId,
        entry.locationId,
        entry.quantity,
        userId,
        `${reason} (${receipt.receiptNumber})`,
      );
    }
  }

  async verifyInboundReceipt(
    id: string,
    dto: VerifyInboundReceiptDto,
    userId?: string,
  ) {
    return this.runLocked(id, async (tx) => {
      const receipt = await tx.inboundReceipt.findUnique({ where: { id } });
      if (!receipt) throw new NotFoundException('رسید ورود بار یافت نشد.');
      if (receipt.status === 'CANCELLED') {
        throw new BadRequestException('رسید ابطال‌شده قابل تغییر وضعیت نیست.');
      }

      if (dto.status === 'VERIFIED') {
        await this.syncReceiptStock(tx, receipt, receipt.itemsJson, userId);
      } else if (receipt.status === 'VERIFIED') {
        await this.reverseReceiptStock(
          tx,
          receipt,
          userId,
          'برگشت موجودی بابت رد رسید',
        );
      }

      return tx.inboundReceipt.update({
        where: { id },
        data: {
          status: dto.status,
          verifiedBy: dto.verifiedBy,
          verifiedAt: new Date(),
          notes: dto.notes
            ? `${receipt.notes || ''}\n${dto.notes}`.trim()
            : receipt.notes,
        },
        include: {
          warehouse: { select: { id: true, name: true, code: true } },
        },
      });
    });
  }

  async updateInboundReceipt(
    id: string,
    dto: UpdateInboundReceiptDto,
    actorName?: string,
    userId?: string,
  ) {
    return this.runLocked(id, async (tx) => {
      const receipt = await tx.inboundReceipt.findUnique({ where: { id } });
      if (!receipt) throw new NotFoundException('رسید ورود بار یافت نشد.');
      if (receipt.status === 'CANCELLED') {
        throw new BadRequestException('رسید ابطال‌شده قابل ویرایش نیست.');
      }

      if (dto.supplierName !== undefined && !dto.supplierName.trim()) {
        throw new BadRequestException('نام تأمین‌کننده نمی‌تواند خالی باشد.');
      }
      if (dto.status === 'CANCELLED') {
        throw new BadRequestException(
          'برای ابطال رسید تأییدشده از عملیات ابطال/حذف استفاده کنید.',
        );
      }

      const nextItems =
        dto.items !== undefined ? dto.items : (receipt.itemsJson as any[] | null);
      const nextWarehouseId = dto.warehouseId ?? receipt.warehouseId;
      const targetStatus = dto.status ?? receipt.status;

      if (
        receipt.status === 'VERIFIED' &&
        dto.warehouseId !== undefined &&
        dto.warehouseId !== receipt.warehouseId
      ) {
        throw new BadRequestException(
          'تغییر انبار مقصد برای رسید تأییدشده مجاز نیست؛ ابتدا رسید را ابطال یا غیرفعال کنید.',
        );
      }

      if (targetStatus === 'VERIFIED') {
        await this.syncReceiptStock(
          tx,
          { ...receipt, warehouseId: nextWarehouseId },
          nextItems,
          userId,
        );
      } else if (receipt.status === 'VERIFIED') {
        await this.reverseReceiptStock(
          tx,
          receipt,
          userId,
          'برگشت موجودی بابت تغییر وضعیت رسید',
        );
      }

      const computedItemCount =
        Array.isArray(dto.items) && dto.items.length > 0
          ? dto.items.reduce(
              (sum, it) => sum + Math.max(0, Number(it.quantity || 0)),
              0,
            ) || dto.items.length
          : dto.itemCount;

      const statusUpdate: {
        status?: string;
        verifiedBy?: string | null;
        verifiedAt?: Date | null;
      } = {};
      if (dto.status !== undefined) {
        statusUpdate.status = dto.status;
        if (dto.status === 'PENDING_VERIFICATION') {
          statusUpdate.verifiedBy = null;
          statusUpdate.verifiedAt = null;
        } else {
          statusUpdate.verifiedBy =
            receipt.verifiedBy || actorName || 'مدیر انبار';
          statusUpdate.verifiedAt = new Date();
        }
      }

      return tx.inboundReceipt.update({
        where: { id },
        data: {
          ...(dto.supplierName !== undefined
            ? { supplierName: dto.supplierName.trim() }
            : {}),
          ...(dto.driverName !== undefined
            ? { driverName: dto.driverName.trim() || null }
            : {}),
          ...(dto.truckPlate !== undefined
            ? { truckPlate: dto.truckPlate.trim() || null }
            : {}),
          ...(dto.waybillNumber !== undefined
            ? { waybillNumber: dto.waybillNumber.trim() || null }
            : {}),
          ...(dto.warehouseId !== undefined
            ? { warehouseId: dto.warehouseId }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes.trim() || null }
            : {}),
          ...(dto.items !== undefined ? { itemsJson: nextItems as any } : {}),
          ...(computedItemCount !== undefined
            ? { itemCount: computedItemCount }
            : {}),
          ...statusUpdate,
        },
        include: {
          warehouse: { select: { id: true, name: true, code: true } },
        },
      });
    });
  }

  async deleteInboundReceipt(id: string, userId?: string) {
    return this.runLocked(id, async (tx) => {
      const receipt = await tx.inboundReceipt.findUnique({ where: { id } });
      if (!receipt) throw new NotFoundException('رسید ورود بار یافت نشد.');

      if (receipt.status === 'CANCELLED') {
        throw new BadRequestException('این رسید قبلاً ابطال شده است.');
      }

      if (receipt.status === 'VERIFIED') {
        await this.reverseReceiptStock(
          tx,
          receipt,
          userId,
          'ابطال رسید ورود بار',
        );
        const cancelNote = `${receipt.notes ? `${receipt.notes}\n` : ''}[ابطال رسید] موجودی برگشت داده شد.`.trim();
        await tx.inboundReceipt.update({
          where: { id },
          data: {
            status: 'CANCELLED',
            notes: cancelNote,
          },
        });
        return { deleted: false, cancelled: true, id };
      }

      await tx.inboundReceipt.delete({ where: { id } });
      return { deleted: true, cancelled: false, id };
    });
  }

  async adjustInboundReceipt(
    id: string,
    dto: AdjustInboundReceiptQuantityDto,
    actorName?: string,
    userId?: string,
  ) {
    return this.runLocked(id, async (tx) => {
      const receipt = await tx.inboundReceipt.findUnique({ where: { id } });
      if (!receipt) throw new NotFoundException('رسید ورود بار یافت نشد.');
      if (receipt.status === 'CANCELLED') {
        throw new BadRequestException('رسید ابطال‌شده قابل تعدیل نیست.');
      }

      if (
        dto.itemIndex === undefined &&
        dto.delta === undefined &&
        dto.quantity === undefined &&
        dto.active === undefined
      ) {
        throw new BadRequestException(
          'مقدار تغییر تعداد یا وضعیت جدید باید مشخص شود.',
        );
      }

      const items = Array.isArray(receipt.itemsJson)
        ? (receipt.itemsJson as Array<Record<string, any>>).map((it) => ({
            ...it,
          }))
        : [];

      let nextItemCount = receipt.itemCount;
      let nextItemsJson: any = receipt.itemsJson;

      const targetStatus =
        dto.active === true
          ? 'VERIFIED'
          : dto.active === false
            ? 'PENDING_VERIFICATION'
            : receipt.status;

      if (dto.delta !== undefined || dto.quantity !== undefined) {
        if (dto.itemIndex !== undefined) {
          if (dto.itemIndex < 0 || dto.itemIndex >= items.length) {
            throw new BadRequestException('ردیف کالای انتخاب‌شده معتبر نیست.');
          }
          const currentQty = Number(items[dto.itemIndex]!.quantity ?? 0);
          const nextQty =
            dto.quantity !== undefined
              ? Number(dto.quantity)
              : currentQty + Number(dto.delta ?? 0);
          if (!Number.isFinite(nextQty) || nextQty < 0 || !Number.isInteger(nextQty)) {
            throw new BadRequestException(
              'تعداد کالا باید عدد صحیح و نامنفی باشد.',
            );
          }
          if (nextQty === 0 && targetStatus === 'VERIFIED') {
            items.splice(dto.itemIndex, 1);
            if (items.length === 0) {
              throw new BadRequestException(
                'حذف آخرین قلم رسید تأییدشده مجاز نیست؛ برای برگشت کل رسید از عملیات ابطال استفاده کنید.',
              );
            }
          } else {
            items[dto.itemIndex]!.quantity = nextQty;
          }
          nextItemsJson = items;
          nextItemCount = items.reduce(
            (sum, it) => sum + Math.max(0, Number(it.quantity ?? 0)),
            0,
          );
        } else {
          if (items.length > 0) {
            throw new BadRequestException(
              'برای رسید دارای اقلام تفکیکی، انتخاب ردیف کالا الزامی است.',
            );
          }
          const nextQty =
            dto.quantity !== undefined
              ? Number(dto.quantity)
              : receipt.itemCount + Number(dto.delta ?? 0);
          if (!Number.isFinite(nextQty) || nextQty < 0) {
            throw new BadRequestException('تعداد اقلام نمی‌تواند منفی باشد.');
          }
          nextItemCount = Math.round(nextQty);
        }
      }

      if (targetStatus === 'VERIFIED') {
        await this.syncReceiptStock(tx, receipt, nextItemsJson, userId);
      } else if (receipt.status === 'VERIFIED') {
        await this.reverseReceiptStock(
          tx,
          receipt,
          userId,
          'برگشت موجودی بابت غیرفعال‌سازی رسید',
        );
      }

      let statusData: {
        status?: string;
        verifiedBy?: string | null;
        verifiedAt?: Date | null;
      } = {};
      if (dto.active !== undefined) {
        if (dto.active) {
          statusData = {
            status: 'VERIFIED',
            verifiedBy: receipt.verifiedBy || actorName || 'مدیر انبار',
            verifiedAt: new Date(),
          };
        } else {
          statusData = {
            status: 'PENDING_VERIFICATION',
            verifiedBy: null,
            verifiedAt: null,
          };
        }
      }

      const nextNotes = dto.note?.trim()
        ? `${receipt.notes ? `${receipt.notes}\n` : ''}[تنظیم مقدار] ${dto.note.trim()}`.trim()
        : receipt.notes;

      return tx.inboundReceipt.update({
        where: { id },
        data: {
          itemCount: nextItemCount,
          itemsJson: nextItemsJson as any,
          notes: nextNotes,
          ...statusData,
        },
        include: {
          warehouse: { select: { id: true, name: true, code: true } },
        },
      });
    });
  }
}
