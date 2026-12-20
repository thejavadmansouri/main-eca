import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { FinishPackingDto } from './dto/wood-industry.dto';
import { normalizeStationCode } from './wood-industry.service';

@Injectable()
export class WorkshopPackingService {
  constructor(private prisma: PrismaService, private stock: InventoryOperationService) {}

  private isTerminalNonDeliverablePiece(piece: any, rowStatus?: unknown): boolean {
    const st = String(piece?.status ?? rowStatus ?? '').trim().toUpperCase();
    if (st === 'CONSUMED_IN_ASSEMBLY') return true;
    if (
      st === 'SCRAPPED' &&
      (piece?.supersededByRemake === true || Boolean(piece?.replacedByPieceBarcode))
    ) {
      return true;
    }
    return false;
  }

  async finish(id: string, dto: FinishPackingDto, user: { userId: string; username: string; role: string }) {
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "ProductionOrder" WHERE id = ${id} FOR UPDATE`;
      const order = await tx.productionOrder.findUnique({ where: { id }, include: { cuttingListItems: true } });
      if (!order) throw new NotFoundException('سفارش پیدا نشد.');
      if ((order as any).isPaused === true) {
        throw new BadRequestException('این سفارش متوقف شده است؛ تا فعال‌سازی دوباره امکان ثبت کار نیست');
      }
      const route = order.customRoute.map(normalizeStationCode);
      const last = route[route.length - 1];
      if (!last || normalizeStationCode(dto.stationCode) !== last) throw new BadRequestException('تأیید بسته‌بندی باید در آخرین ایستگاه مسیر ثبت شود.');
      const stations = await tx.workstation.findMany({ where: { isActive: true } });
      const station = stations.find(s => s.code === last) ?? stations.find(s => normalizeStationCode(s.code) === last);
      const isActiveCollaborator =
        station?.assignedUserId && station.assignedUserId !== user.userId && (tx as any).stationCollaborator?.findFirst
          ? Boolean(
              await (tx as any).stationCollaborator.findFirst({
                where: {
                  productionOrderId: id,
                  stationCode: last,
                  userId: user.userId,
                  status: 'ACTIVE',
                },
                select: { id: true },
              }),
            )
          : false;
      if (!station || (!['ADMIN', 'MANAGER'].includes(user.role) && station.assignedUserId && station.assignedUserId !== user.userId && !isActiveCollaborator)) {
        throw new ForbiddenException('مجوز تأیید ایستگاه آخر را ندارید.');
      }
      if (order.status === 'COMPLETED' && order.currentStage === 'READY_FOR_DELIVERY') return { completed: true, pending: [] };
      const receipt = await tx.productionStageUpdate.findFirst({
        where: { productionOrderId: id, stationCode: 'READY_FOR_DELIVERY' }, select: { id: true },
      });
      if (receipt) throw new BadRequestException('رسید محصول نهایی این سفارش قبلاً ثبت شده است.');
      if (order.status !== 'IN_PROGRESS' || !order.cuttingListItems.length) throw new BadRequestException('سفارش در حال تولید با لیست قطعات لازم است.');

      const checked = new Set(dto.packedPieces);
      const pending: { name: string; index: number; station: string; reason: string }[] = [];
      for (const row of order.cuttingListItems) {
        const pieces = Array.isArray(row.pieceStatuses) ? row.pieceStatuses as Prisma.JsonObject[] : [];
        for (let index = 1; index <= row.quantity; index++) {
          const piece = pieces.find(p => p.index === index);
          if (this.isTerminalNonDeliverablePiece(piece, row.status)) {
            continue;
          }
          const at = normalizeStationCode(String(piece?.currentStationCode || row.currentStationCode || ''));
          const history = piece?.completedStations ?? row.completedStations;
          const defect = ['REWORK', 'DEFECT_REPORTED', 'MANAGER_REVIEW'].includes(String(piece?.status ?? row.status));
          let reason = '';
          if (defect) reason = 'نیازمند رفع نقص';
          else if (at !== last || (pieces.length && !piece)) reason = 'هنوز به ایستگاه آخر تحویل نشده';
          else if (route.includes('QC_PACK') && last !== 'QC_PACK' && !(Array.isArray(history) && history.some(code => normalizeStationCode(String(code)) === 'QC_PACK'))) reason = 'تأیید کنترل کیفیت ثبت نشده';
          else if (!checked.has(row.id + '-' + index)) reason = 'بسته‌بندی تأیید نشده';
          if (reason) pending.push({ name: row.partName, index, station: stations.find(s => normalizeStationCode(s.code) === at)?.name || at, reason });
        }
      }
      if (typeof (tx as any).defectDossier?.count === 'function') {
        const openDossiers = await (tx as any).defectDossier.count({
          where: {
            productionOrderId: id,
            status: { in: ['REPORTED', 'UNDER_REVIEW', 'CONFIRMED'] },
          },
        });
        if (openDossiers > 0) {
          pending.push({
            name: 'پرونده خرابی باز',
            index: 1,
            station: 'کنترل کیفیت',
            reason: 'پرونده خرابی باز/تأییدنشده در سفارش وجود دارد',
          });
        }
      }
      if (pending.length) return { completed: false, pending };

      const warehouse = order.targetWarehouseId
        ? await tx.warehouse.findUniqueOrThrow({ where: { id: order.targetWarehouseId } })
        : await tx.warehouse.upsert({ where: { code: 'WOOD-READY' }, update: {}, create: { code: 'WOOD-READY', name: 'انبار آماده تحویل' } });
      if (!warehouse.isActive) throw new BadRequestException('انبار مقصد غیرفعال است.');
      const type = await tx.locationType.upsert({
        where: { warehouseId_depth: { warehouseId: warehouse.id, depth: 1 } }, update: {},
        create: { warehouseId: warehouse.id, depth: 1, name: 'ناحیه' },
      });
      const code = 'READY-' + warehouse.id;
      const location = await tx.location.upsert({ where: { code }, update: {}, create: {
        code, barcode: code, name: 'آماده تحویل', path: 'آماده تحویل', depth: type.depth, warehouseId: warehouse.id, typeId: type.id,
      } });
      if (!location.isActive || location.deletedAt || location.warehouseId !== warehouse.id) throw new BadRequestException('محل آماده تحویل قابل استفاده نیست.');
      const movement = await this.stock.execute({ type: 'IN', productId: order.productId, locationId: location.id, quantity: order.targetQuantity,
        userId: user.userId, clearNegative: false, note: 'رسید محصول بسته‌بندی‌شده سفارش ' + order.code }, tx);
      if (!('inventoryLogId' in movement) || typeof movement.inventoryLogId !== 'string') {
        throw new Error('رسید انبار محصول ثبت نشد.');
      }
      await tx.inventoryLog.update({ where: { id: movement.inventoryLogId }, data: { finishedOrderId: id } });
      for (const row of order.cuttingListItems) {
        const stored = Array.isArray(row.pieceStatuses) ? row.pieceStatuses as Prisma.JsonObject[] : [];
        let hasPackedDeliverable = false;
        const packed = Array.from({ length: row.quantity }, (_, i) => {
          const piece = stored.find(p => p.index === i + 1);
          if (this.isTerminalNonDeliverablePiece(piece, row.status)) {
            return piece ? { ...piece } : { index: i + 1, currentStationCode: row.currentStationCode, status: row.status };
          }
          hasPackedDeliverable = true;
          const history = Array.isArray(piece?.completedStations) ? piece.completedStations.map(String) : row.completedStations;
          return { ...piece, index: i + 1, currentStationCode: 'READY_FOR_DELIVERY', status: 'ACCEPTED',
            completedStations: [...new Set([...history, last])], packedBy: user.userId };
        });
        await tx.cuttingListItem.update({ where: { id: row.id }, data: {
          pieceStatuses: packed,
          ...(hasPackedDeliverable
            ? {
                completedStations: [...new Set([...row.completedStations, last])],
                currentStationCode: 'READY_FOR_DELIVERY',
                status: 'ACCEPTED',
              }
            : {}),
        } });
      }
      await tx.productionStageUpdate.create({ data: { productionOrderId: id, stationCode: 'READY_FOR_DELIVERY', title: 'تأیید نهایی کیفیت و بسته‌بندی · ' + station.name,
        operatorName: user.username, notes: 'رسید در ' + warehouse.name + ' / ' + location.name, photos: [] } });
      const now = new Date();
      let sessionMinutes = 0;
      if ((tx as any).operatorWorkSession) {
        const activeSessions = await tx.operatorWorkSession.findMany({
          where: { productionOrderId: id, status: 'ACTIVE' },
        });
        for (const s of activeSessions) {
          const dur = Math.max(0, Math.round(((now.getTime() - new Date(s.startedAt).getTime()) / 60000) * 100) / 100);
          await tx.operatorWorkSession.update({
            where: { id: s.id },
            data: { status: 'CLOSED', endedAt: now, durationMinutes: dur },
          });
        }
        const agg = await tx.operatorWorkSession.aggregate({
          where: { productionOrderId: id, status: 'CLOSED' },
          _sum: { durationMinutes: true },
        });
        sessionMinutes = agg._sum.durationMinutes || 0;
      }
      const prevStart = order.currentStationStartedAt ?? order.startDate;
      const lastLegMinutes = prevStart ? Math.max(0, (now.getTime() - new Date(prevStart).getTime()) / 60000) : 0;
      const computedActualMinutes =
        Math.round(
          Math.max(order.actualMinutes || 0, sessionMinutes, (order.actualMinutes || 0) + lastLegMinutes) * 100,
        ) / 100;
      await tx.productionOrder.update({ where: { id }, data: { status: 'COMPLETED', currentStage: 'READY_FOR_DELIVERY',
        completedQuantity: order.targetQuantity, targetWarehouseId: warehouse.id, actualEndDate: now, actualMinutes: computedActualMinutes, progressPercent: 100 } });
      return { completed: true, pending };
    });
  }
}
