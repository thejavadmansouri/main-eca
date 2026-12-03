import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

function assertRange(startDate: string, endDate: string) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (
    !Number.isFinite(+start) ||
    !Number.isFinite(+end) ||
    start > end ||
    +end - +start > 366 * 86400000
  ) {
    throw new BadRequestException(
      'بازه گزارش باید معتبر و حداکثر یک سال باشد.',
    );
  }
  return { start, end };
}

const labelSelect = {
  partId: true,
  pieceIndex: true,
  barcode: true,
  action: true,
  reason: true,
  printedBy: true,
  printedAt: true,
  part: {
    select: {
      productionOrderId: true,
      partName: true,
      barcode: true,
      quantity: true,
    },
  },
} as const;

const sessionSelect = {
  id: true,
  productionOrderId: true,
  partId: true,
  stationCode: true,
  operatorName: true,
  status: true,
  startedAt: true,
  endedAt: true,
  durationMinutes: true,
  notes: true,
} as const;

function summarizeLabels(
  rows: {
    partId: string;
    pieceIndex: number;
    action: string;
    printedAt: Date;
  }[],
) {
  const pieces = new Set<string>();
  for (const row of rows) {
    if (row.pieceIndex >= 1) pieces.add(`${row.partId}:${row.pieceIndex}`);
  }
  return {
    labelCount: rows.length,
    labelIssueCount: rows.filter((row) => row.action === 'ISSUE').length,
    labelReprintCount: rows.filter((row) => row.action === 'REPRINT').length,
    labelPieceCount: pieces.size,
    lastLabelAt: rows.length
      ? rows.reduce(
          (latest, row) => (row.printedAt > latest ? row.printedAt : latest),
          rows[0].printedAt,
        )
      : null,
  };
}

export async function workshopManagementReport(
  db: PrismaService,
  startDate: string,
  endDate: string,
) {
  const { start, end } = assertRange(startDate, endDate);
  const createdAt = { gte: start, lte: end };
  return db.$transaction(
    async (tx) => {
      const receipts = await tx.inventoryLog.findMany({
        where: { finishedOrderId: { not: null }, createdAt },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: {
          id: true,
          createdAt: true,
          quantity: true,
          finishedOrder: {
            select: {
              id: true,
              code: true,
              projectTitle: true,
              customerName: true,
              customerType: true,
              referrer: { select: { firstName: true, lastName: true } },
              estimatedMinutes: true,
              actualMinutes: true,
              installationOrders: { select: { status: true } },
              cuttingListItems: {
                select: { quantity: true, printCount: true },
              },
              contract: {
                select: { totalAmount: true, paidAmount: true, discount: true },
              },
            },
          },
        },
      });
      const leads = await tx.crmLead.findMany({
        where: { createdAt },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          title: true,
          contactName: true,
          stage: true,
          nextFollowUp: true,
          assignedUser: { select: { fullName: true } },
          _count: { select: { activities: true } },
        },
      });
      const unmatched = await tx.productionOrder.findMany({
        where: {
          finishedReceipt: null,
          stageUpdates: {
            some: { stationCode: 'READY_FOR_DELIVERY', createdAt },
          },
        },
        select: { id: true, code: true },
      });
      const orderIds = receipts
        .map((receipt) => receipt.finishedOrder?.id)
        .filter((id): id is string => Boolean(id));
      const [labels, sessions] = await Promise.all([
        tx.partBarcodePrintLog.findMany({
          where: { part: { productionOrderId: { in: orderIds } } },
          select: labelSelect,
        }),
        tx.operatorWorkSession.findMany({
          where: { productionOrderId: { in: orderIds } },
          select: sessionSelect,
        }),
      ]);
      return {
        leads,
        unmatched,
        orders: receipts.map((receipt) => {
          const o = receipt.finishedOrder!;
          const orderLabels = labels.filter(
            (row) => row.part.productionOrderId === o.id,
          );
          const orderSessions = sessions.filter(
            (row) => row.productionOrderId === o.id,
          );
          const sessionMinutes = orderSessions.reduce(
            (sum, row) => sum + (row.durationMinutes || 0),
            0,
          );
          const trackedMinutes =
            sessionMinutes > 0 ? sessionMinutes : o.actualMinutes;
          return {
            id: o.id,
            code: o.code,
            project: o.projectTitle,
            customer: o.customerName,
            type: o.customerType,
            partner:
              o.referrer &&
              [o.referrer.firstName, o.referrer.lastName]
                .filter(Boolean)
                .join(' '),
            receipt: receipt.id,
            received: receipt.createdAt,
            quantity: receipt.quantity,
            minutes: trackedMinutes > 0 ? trackedMinutes : null,
            estimate: o.estimatedMinutes,
            pieces: o.cuttingListItems.reduce(
              (sum, row) => sum + row.quantity,
              0,
            ),
            rowPrintCount: o.cuttingListItems.reduce(
              (sum, row) => sum + row.printCount,
              0,
            ),
            workSessionCount: orderSessions.length,
            activeWorkSessions: orderSessions.filter(
              (row) => row.status === 'ACTIVE',
            ).length,
            ...summarizeLabels(orderLabels),
            installations: o.installationOrders.map((row) => row.status),
            balance: o.contract
              ? Math.max(
                  0,
                  o.contract.totalAmount -
                    o.contract.discount -
                    o.contract.paidAmount,
                )
              : null,
          };
        }),
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

/// جزئیات قابل بازکردن از گزارش مدیر: جلسه‌های کار و تاریخچهٔ برچسب هر قطعه.
export async function workshopOrderDrilldown(
  db: PrismaService,
  orderId: string,
) {
  const order = await db.productionOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      code: true,
      projectTitle: true,
      customerName: true,
      customerType: true,
      actualMinutes: true,
      estimatedMinutes: true,
      currentStage: true,
      status: true,
      cuttingListItems: {
        select: {
          id: true,
          partName: true,
          barcode: true,
          quantity: true,
          printCount: true,
          lastPrintedAt: true,
          currentStationCode: true,
          status: true,
        },
      },
    },
  });
  if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

  const [labels, sessions, handovers] = await Promise.all([
    db.partBarcodePrintLog.findMany({
      where: { part: { productionOrderId: orderId } },
      orderBy: [{ printedAt: 'asc' }, { id: 'asc' }],
      select: labelSelect,
    }),
    db.operatorWorkSession.findMany({
      where: { productionOrderId: orderId },
      orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
      select: sessionSelect,
    }),
    db.stationHandoverLog.findMany({
      where: { productionOrderId: orderId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        partId: true,
        pieceIndex: true,
        fromStationCode: true,
        toStationCode: true,
        operatorName: true,
        status: true,
        disposition: true,
        defectReason: true,
        createdAt: true,
      },
    }),
  ]);

  const sessionMinutes = sessions.reduce(
    (sum, row) => sum + (row.durationMinutes || 0),
    0,
  );
  return {
    order: {
      ...order,
      actualMinutes: sessionMinutes > 0 ? sessionMinutes : order.actualMinutes,
    },
    labels,
    sessions,
    handovers,
    totals: {
      ...summarizeLabels(labels),
      workSessionCount: sessions.length,
      activeWorkSessions: sessions.filter((row) => row.status === 'ACTIVE')
        .length,
      workMinutes: sessionMinutes,
    },
  };
}
