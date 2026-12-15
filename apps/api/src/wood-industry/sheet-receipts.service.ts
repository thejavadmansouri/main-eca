import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { WoodIndustryService } from './wood-industry.service';
import {
  IssueSheetsDto,
  ReturnOffcutDto,
  ReturnSheetsDto,
} from './dto/sheet-receipts.dto';

const movement = {
  select: {
    quantity: true,
    productId: true,
    locationId: true,
    product: { select: { name: true } },
    location: { select: { name: true } },
  },
} as const;
const details = {
  inventoryLog: movement,
  offcut: {
    select: {
      barcode: true,
      shelfLocation: true,
      colorCode: true,
    },
  },
} as const;

type Entry =
  | { kind: 'issue'; data: IssueSheetsDto }
  | { kind: 'return'; issueId: string; data: ReturnSheetsDto }
  | { kind: 'offcut'; issueId: string; data: ReturnOffcutDto };

@Injectable()
export class SheetReceiptsService {
  constructor(
    private prisma: PrismaService,
    private stock: InventoryOperationService,
    private wood: WoodIndustryService,
    private events: EventsGateway,
  ) {}

  async list(orderId: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      select: {
        warehouseId: true,
        cuttingListItems: {
          select: { lengthMm: true, widthMm: true, quantity: true },
        },
        sheetReceipts: {
          where: { issueId: null },
          orderBy: { createdAt: 'desc' },
          include: {
            ...details,
            returns: { include: details, orderBy: { createdAt: 'asc' } },
          },
        },
      },
    });
    if (!order) throw new NotFoundException('سفارش پیدا نشد.');
    const plannedArea = order.cuttingListItems.reduce(
      (sum, p) => sum + p.lengthMm * p.widthMm * p.quantity,
      0,
    );
    const reservations = await this.prisma.productionMaterialIssue.findMany({
      where: { productionOrderId: orderId, isReturned: false },
      include: {
        material: { select: { id: true, name: true, sku: true, unit: true } },
      },
    });
    const reservedMaterials = reservations.map((r) => ({
      materialId: r.materialId,
      name: r.material?.name || 'ورق خام',
      sku: r.material?.sku || '',
      unit: r.material?.unit || 'ورق',
      plannedQuantity: r.plannedQuantity,
      issuedQuantity: r.issuedQuantity,
      remainingQuantity: Math.max(0, r.plannedQuantity - r.issuedQuantity),
    }));
    return {
      warehouseId: order.warehouseId,
      plannedAreaM2: plannedArea / 1e6,
      reservedMaterials,
      issues: order.sheetReceipts,
    };
  }

  async record(orderId: string, userId: string, entry: Entry) {
    const receipt = await this.prisma.$transaction(async (tx) => {
      // Serialize receipts for an order before checking replay and remaining material.
      const [order] = await tx.$queryRaw<
        {
          id: string;
          status: string;
          warehouseId: string | null;
          code: string;
        }[]
      >`SELECT id, status, "warehouseId", code FROM "ProductionOrder" WHERE id = ${orderId} FOR UPDATE`;
      if (!order) throw new NotFoundException('سفارش پیدا نشد.');
      const id = entry.data.requestId;
      const old = await tx.workshopSheetReceipt.findUnique({
        where: { id },
        include: details,
      });
      if (old) {
        const matches =
          entry.kind === 'issue'
            ? !old.issueId &&
              old.inventoryLog?.productId === entry.data.productId &&
              old.inventoryLog.locationId === entry.data.locationId &&
              old.inventoryLog.quantity === entry.data.quantity &&
              old.lengthMm === entry.data.lengthMm &&
              old.widthMm === entry.data.widthMm &&
              old.thicknessMm === entry.data.thicknessMm
            : old.issueId === entry.issueId &&
              (entry.kind === 'return'
                ? old.inventoryLog?.quantity === entry.data.quantity
                : old.offcut?.shelfLocation ===
                    entry.data.shelfLocation.trim() &&
                  old.lengthMm === entry.data.lengthMm &&
                  old.widthMm === entry.data.widthMm &&
                  old.offcut.colorCode ===
                    (entry.data.colorCode?.trim() || null));
        if (old.orderId !== orderId || !matches)
          throw new ConflictException('مشخصات رسید تکراری متفاوت است.');
        return { id };
      }
      if (['COMPLETED', 'CANCELLED'].includes(order.status))
        throw new ConflictException('سفارش بسته شده است.');
      const common = {
        source: 'WORKSHOP',
        userId,
        note: 'مصرف مواد سفارش ' + order.code,
      };
      if (entry.kind === 'issue') {
        const {
          productId,
          locationId,
          quantity,
          lengthMm,
          widthMm,
          thicknessMm,
        } = entry.data;
        const location = await tx.location.findFirst({
          where: { id: locationId, isActive: true, deletedAt: null },
        });
        if (
          !location ||
          (order.warehouseId && location.warehouseId !== order.warehouseId)
        )
          throw new BadRequestException('قفسه در انبار سفارش فعال نیست.');
        const result = await this.stock.execute(
          { ...common, type: 'OUT', productId, locationId, quantity },
          tx,
        );
        await tx.productionMaterialIssue.updateMany({
          where: {
            productionOrderId: orderId,
            materialId: productId,
            isReturned: false,
          },
          data: {
            issuedQuantity: { increment: quantity },
          },
        });
        return tx.workshopSheetReceipt.create({
          data: {
            id,
            orderId,
            lengthMm,
            widthMm,
            thicknessMm,
            inventoryLogId: result.inventoryLogId,
          },
          select: { id: true },
        });
      }
      const issue = await tx.workshopSheetReceipt.findFirst({
        where: { id: entry.issueId, orderId, issueId: null },
        include: {
          inventoryLog: movement,
          returns: { include: { inventoryLog: movement } },
        },
      });
      if (!issue?.inventoryLog)
        throw new NotFoundException('حواله تحویل ورق پیدا نشد.');
      const log = issue.inventoryLog;
      const sheetArea = issue.lengthMm * issue.widthMm;
      const remaining = issue.returns.reduce(
        (area, r) =>
          area - r.lengthMm * r.widthMm * (r.inventoryLog?.quantity ?? 1),
        sheetArea * log.quantity,
      );
      const base = {
        id,
        orderId,
        issueId: issue.id,
        thicknessMm: issue.thicknessMm,
      };
      if (entry.kind === 'return') {
        if (sheetArea * entry.data.quantity > remaining)
          throw new BadRequestException(
            'تعداد برگشت از مانده حواله بیشتر است.',
          );
        const result = await this.stock.execute(
          {
            ...common,
            type: 'RETURN',
            productId: log.productId,
            locationId: log.locationId,
            quantity: entry.data.quantity,
          },
          tx,
        );
        const issueRows = await tx.productionMaterialIssue.findMany({
          where: {
            productionOrderId: orderId,
            materialId: log.productId,
            isReturned: false,
          },
          orderBy: { id: 'asc' },
        });
        let remainingToDecrement = entry.data.quantity;
        for (const row of issueRows) {
          if (remainingToDecrement <= 0) break;
          const nextIssued = Math.max(
            0,
            row.issuedQuantity - remainingToDecrement,
          );
          const decremented = row.issuedQuantity - nextIssued;
          remainingToDecrement -= decremented;
          await tx.productionMaterialIssue.update({
            where: { id: row.id },
            data: { issuedQuantity: nextIssued },
          });
        }
        return tx.workshopSheetReceipt.create({
          data: {
            ...base,
            inventoryLogId: result.inventoryLogId,
            lengthMm: issue.lengthMm,
            widthMm: issue.widthMm,
          },
          select: { id: true },
        });
      }
      const { lengthMm, widthMm } = entry.data;
      const fits =
        (lengthMm <= issue.lengthMm && widthMm <= issue.widthMm) ||
        (widthMm <= issue.lengthMm && lengthMm <= issue.widthMm);
      if (!fits || lengthMm * widthMm > remaining)
        throw new BadRequestException(
          'ابعاد تکه با ورق یا مانده حواله سازگار نیست.',
        );
      const shelfLocation = entry.data.shelfLocation.trim();
      if (!shelfLocation)
        throw new BadRequestException('قفسه تکه را وارد کنید.');
      const offcut = await this.wood.createOffcut(
        {
          materialType: log.product.name,
          lengthMm,
          widthMm,
          thicknessMm: issue.thicknessMm,
          colorCode: entry.data.colorCode?.trim(),
          shelfLocation,
          sourceOrderId: orderId,
        },
        tx,
      );
      return tx.workshopSheetReceipt.create({
        data: { ...base, offcutId: offcut.id, lengthMm, widthMm },
        select: { id: true },
      });
    });
    if (entry.kind !== 'offcut')
      this.events.broadcast({ type: 'stock.changed' });
    return receipt;
  }
}
