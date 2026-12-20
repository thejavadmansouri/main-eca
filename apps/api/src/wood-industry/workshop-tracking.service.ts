import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  IssuePieceLabelDto,
  StartWorkSessionDto,
} from './dto/workshop-tracking.dto';
import { normalizeStationCode } from './wood-industry.service';
import { resolveOrderPieceSeq, resolvePieceBarcode } from './order-code';

type Operator = {
  userId?: string;
  id?: string;
  username?: string;
  fullName?: string;
  role?: string;
  kioskOperator?: {
    employeeId?: string;
    linkedUserId?: string | null;
    stationUserId?: string;
    personnelCode?: string;
    fullName?: string;
  };
};

const isManager = (user?: Operator) =>
  ['ADMIN', 'MANAGER'].includes(String(user?.role || ''));

@Injectable()
export class WorkshopTrackingService {
  constructor(private readonly prisma: PrismaService) {}

  private actorId(user?: Operator) {
    if (user?.kioskOperator) {
      return user.kioskOperator.linkedUserId ?? null;
    }
    return user?.userId ?? user?.id ?? null;
  }

  private actorName(user?: Operator) {
    const kioskName =
      String(user?.kioskOperator?.fullName ?? '').trim() ||
      String(user?.kioskOperator?.personnelCode ?? '').trim();
    if (kioskName) return kioskName;
    const userName =
      String(user?.fullName ?? '').trim() ||
      String(user?.username ?? '').trim();
    if (userName) return userName;
    const id = this.actorId(user);
    if (id) return id;
    throw new BadRequestException({
      error: 'OPERATOR_IDENTITY_REQUIRED',
      message: 'هویت اپراتور تأییدشده برای ثبت عملیات کارگاه الزامی است.',
    });
  }

  private assertStartReplay(replay: any, expected: any) {
    const mismatch =
      replay.stationCode !== expected.stationCode ||
      (replay.productionOrderId ?? null) !== expected.productionOrderId ||
      (replay.partId ?? null) !== expected.partId ||
      (replay.notes ?? null) !== expected.notes ||
      (replay.operatorUserId ?? null) !== expected.operatorUserId;
    if (mismatch) {
      throw new ConflictException('درخواست تکراری با مشخصات متفاوت است.');
    }
  }

  private assertLabelReplay(replay: any, expected: any) {
    const mismatch =
      replay.partId !== expected.partId ||
      replay.pieceIndex !== expected.pieceIndex ||
      (expected.action != null && replay.action !== expected.action) ||
      (expected.reason != null && replay.reason !== expected.reason) ||
      (expected.notes != null && replay.notes !== expected.notes) ||
      (expected.printedBy != null && replay.printedBy !== expected.printedBy) ||
      (replay.userId ?? null) !== expected.userId;
    if (mismatch) {
      throw new ConflictException('درخواست تکراری با مشخصات متفاوت است.');
    }
  }

  private async recalcOrderMinutes(
    tx: Prisma.TransactionClient,
    orderId?: string | null,
  ) {
    if (!orderId) return;
    const [locked] = await tx.$queryRaw<
      { id: string; actualMinutes: number | null }[]
    >`
      SELECT id, "actualMinutes" FROM "ProductionOrder" WHERE id = ${orderId} FOR UPDATE
    `;
    if (!locked) return;
    const totals = await tx.operatorWorkSession.aggregate({
      where: { productionOrderId: orderId, status: 'CLOSED' },
      _sum: { durationMinutes: true },
    });
    const minutes = totals._sum.durationMinutes;
    if (minutes && minutes > 0) {
      const aggregated = Math.round(minutes * 100) / 100;
      const historical =
        typeof locked.actualMinutes === 'number' && locked.actualMinutes > 0
          ? locked.actualMinutes
          : 0;
      if (aggregated > historical) {
        await tx.productionOrder.update({
          where: { id: orderId },
          data: { actualMinutes: aggregated },
        });
      }
    }
  }

  private async closeSession(
    tx: Prisma.TransactionClient,
    session: {
      id: string;
      productionOrderId: string | null;
      startedAt: Date;
      endedAt: Date | null;
      durationMinutes: number | null;
    },
    now: Date,
  ) {
    const endedAt = session.endedAt ?? now;
    const durationMinutes =
      session.durationMinutes ??
      Math.max(
        0,
        Math.round(
          ((endedAt.getTime() - new Date(session.startedAt).getTime()) /
            60000) *
            100,
        ) / 100,
      );
    const updated = await tx.operatorWorkSession.update({
      where: { id: session.id },
      data: { status: 'CLOSED', endedAt, durationMinutes },
    });
    await this.recalcOrderMinutes(tx, session.productionOrderId);
    return updated;
  }

  // ───────────────────────── جلسهٔ کار پایدار اپراتور ─────────────────────────
  async startWorkSession(dto: StartWorkSessionDto, user?: Operator) {
    const stationCode = normalizeStationCode(dto.stationCode);
    if (!stationCode) throw new BadRequestException('کد ایستگاه معتبر نیست.');
    const operatorUserId = this.actorId(user);
    const operatorName = this.actorName(user);
    const orderId = dto.productionOrderId || null;
    const replayScope = {
      stationCode,
      productionOrderId: orderId,
      partId: dto.partId || null,
      notes: dto.notes || null,
      operatorUserId: operatorUserId ?? null,
    };

    try {
      return await this.prisma.$transaction(async (tx) => {
        const replay = await tx.operatorWorkSession.findUnique({
          where: { requestId: dto.requestId },
        });
        if (replay) {
          this.assertStartReplay(replay, replayScope);
          return replay;
        }

        if (orderId) {
          const order = await tx.productionOrder.findUnique({
            where: { id: orderId },
            select: { id: true, status: true, code: true, isPaused: true },
          });
          if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');
          if (order.status === 'DRAFT') {
            throw new BadRequestException({
              error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
              message:
                'سفارش در وضعیت پیش‌فاکتور است و جلسهٔ کار فقط پس از آزادسازی تولید آغاز می‌شود.',
            });
          }
          if ((order as any).isPaused === true) {
            throw new BadRequestException('این سفارش متوقف شده است؛ تا فعال‌سازی دوباره امکان ثبت کار نیست');
          }
          if (['COMPLETED', 'CANCELLED'].includes(order.status) && !dto.partId) {
            throw new BadRequestException('سفارش بسته شده است.');
          }
        }

        if (dto.partId) {
          const part = await tx.cuttingListItem.findUnique({
            where: { id: dto.partId },
            select: { id: true, productionOrderId: true },
          });
          if (!part) throw new NotFoundException('قطعه یافت نشد.');
          if (orderId && part.productionOrderId !== orderId) {
            throw new BadRequestException('قطعه متعلق به این سفارش نیست.');
          }
        }

        if (operatorUserId) {
          await tx.$queryRaw`
            SELECT id FROM "User" WHERE id = ${operatorUserId} FOR UPDATE
          `;
          const raced = await tx.operatorWorkSession.findUnique({
            where: { requestId: dto.requestId },
          });
          if (raced) {
            this.assertStartReplay(raced, replayScope);
            return raced;
          }
          const same = await tx.operatorWorkSession.findFirst({
            where: {
              operatorUserId,
              status: 'ACTIVE',
              stationCode,
              productionOrderId: orderId,
            },
            orderBy: { startedAt: 'desc' },
          });
          if (same) return same;

          const open = await tx.operatorWorkSession.findMany({
            where: { operatorUserId, status: 'ACTIVE' },
          });
          const now = new Date();
          for (const row of open) await this.closeSession(tx, row, now);
        }

        return tx.operatorWorkSession.create({
          data: {
            requestId: dto.requestId,
            productionOrderId: orderId,
            partId: dto.partId || null,
            stationCode,
            operatorUserId,
            operatorName,
            notes: dto.notes || null,
          },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const replay = await this.prisma.operatorWorkSession.findUnique({
          where: { requestId: dto.requestId },
        });
        if (replay) {
          this.assertStartReplay(replay, replayScope);
          return replay;
        }
      }
      throw error;
    }
  }

  async finishWorkSession(sessionId: string, user?: Operator) {
    return this.prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "OperatorWorkSession" WHERE id = ${sessionId} FOR UPDATE
      `;
      if (!locked) throw new NotFoundException('جلسهٔ کار یافت نشد.');
      const session = await tx.operatorWorkSession.findUnique({
        where: { id: sessionId },
      });
      if (!session) throw new NotFoundException('جلسهٔ کار یافت نشد.');
      if (
        !isManager(user) &&
        session.operatorUserId &&
        this.actorId(user) &&
        session.operatorUserId !== this.actorId(user)
      ) {
        throw new ForbiddenException('این جلسهٔ کار متعلق به شما نیست.');
      }
      if (session.status === 'CLOSED') return session;
      return this.closeSession(tx, session, new Date());
    });
  }

  async activeWorkSessions(user?: Operator, orderId?: string) {
    const operatorUserId = this.actorId(user);
    return this.prisma.operatorWorkSession.findMany({
      where: {
        status: 'ACTIVE',
        ...(orderId ? { productionOrderId: orderId } : {}),
        ...(isManager(user) || !operatorUserId
          ? {}
          : { operatorUserId }),
      },
      orderBy: { startedAt: 'asc' },
      include: {
        productionOrder: { select: { id: true, code: true, projectTitle: true } },
        part: { select: { id: true, partName: true, barcode: true } },
      },
    });
  }

  // ───────────────────────── صدور و چاپ مجدد برچسب هر نسخهٔ فیزیکی ─────────────────────────
  async issuePieceLabel(
    partId: string,
    dto: IssuePieceLabelDto,
    user?: Operator,
  ) {
    let replayScope: any;
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const [locked] = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "CuttingListItem" WHERE id = ${partId} FOR UPDATE
        `;
        if (!locked) throw new NotFoundException('قطعه مورد نظر یافت نشد.');

        const part = await tx.cuttingListItem.findUnique({
          where: { id: partId },
          include: {
            productionOrder: {
              select: {
                id: true,
                code: true,
                customerName: true,
                projectTitle: true,
                lastPieceNumber: true,
              },
            },
          },
        });
        if (!part) throw new NotFoundException('قطعه مورد نظر یافت نشد.');

        const quantity = Math.max(1, part.quantity || 1);
        const pieceIndex = dto.pieceIndex || 1;
        if (pieceIndex < 1 || pieceIndex > quantity) {
          throw new BadRequestException(
            `شماره نسخهٔ قطعه باید بین ۱ و ${quantity} باشد.`,
          );
        }

        const verifiedKioskName =
          String(user?.kioskOperator?.fullName ?? '').trim() ||
          String(user?.kioskOperator?.personnelCode ?? '').trim();
        const verifiedUserName =
          String(user?.fullName ?? '').trim() ||
          String(user?.username ?? '').trim();
        const printedBy =
          verifiedKioskName ||
          verifiedUserName ||
          dto.printedBy?.trim() ||
          this.actorName(user);

        replayScope = {
          partId,
          pieceIndex,
          action: dto.action || null,
          reason: dto.reason || null,
          notes: dto.notes || null,
          printedBy:
            verifiedKioskName || verifiedUserName
              ? printedBy
              : dto.printedBy || null,
          userId: this.actorId(user),
        };

        const replay = await tx.partBarcodePrintLog.findUnique({
          where: { requestId: dto.requestId },
        });
        if (replay) {
          this.assertLabelReplay(replay, replayScope);
        }

        const previous = await tx.partBarcodePrintLog.count({
          where: { partId, pieceIndex },
        });
        const action =
          replay?.action ||
          dto.action ||
          (previous > 0 ? 'REPRINT' : 'ISSUE');

        const pieceBarcode = resolvePieceBarcode(part, pieceIndex);
        const orderPieceSeq = resolveOrderPieceSeq(
          part,
          pieceIndex,
          part.productionOrder?.code,
        );
        const totalOrderPieces =
          part.productionOrder?.lastPieceNumber &&
          part.productionOrder.lastPieceNumber > 0
            ? part.productionOrder.lastPieceNumber
            : null;

        if (!replay) {
          await tx.partBarcodePrintLog.create({
            data: {
              partId,
              barcode: pieceBarcode,
              printedBy,
              userId: this.actorId(user),
              action,
              pieceIndex,
              requestId: dto.requestId,
              reason:
                dto.reason || (action === 'ISSUE' ? 'INITIAL' : 'DAMAGED_LABEL'),
              notes: dto.notes || null,
            },
          });

          await tx.cuttingListItem.update({
            where: { id: partId },
            data: {
              lastPrintedAt: new Date(),
              ...(action === 'REPRINT'
                ? {
                    printCount: { increment: 1 },
                    reprintReason: dto.reason || 'DAMAGED_LABEL',
                  }
                : {}),
            },
          });
        }

        const [logs, fresh] = await Promise.all([
          tx.partBarcodePrintLog.findMany({
            where: { partId },
            orderBy: [{ printedAt: 'asc' }, { id: 'asc' }],
          }),
          tx.cuttingListItem.findUniqueOrThrow({ where: { id: partId } }),
        ]);
        const pieceLogs = logs.filter((row) => row.pieceIndex === pieceIndex);
        const piecePrintCount = pieceLogs.length;
        const rowPrintCount = logs.length;
        const last = pieceLogs[pieceLogs.length - 1];

        return {
          success: true,
          message:
            action === 'ISSUE'
              ? `برچسب نسخهٔ ${pieceIndex} قطعه ${part.partName} ثبت شد.`
              : `چاپ مجدد نسخهٔ ${pieceIndex} قطعه ${part.partName} ثبت شد (${piecePrintCount} بار).`,
          action,
          pieceIndex,
          piecePrintCount,
          rowPrintCount,
          part: fresh,
          printData: {
            barcode: pieceBarcode,
            partName: part.partName,
            orderCode: part.productionOrder?.code || 'ORD',
            dimensions: `${part.lengthMm} × ${part.widthMm} × ${part.thicknessMm}`,
            edges: `L1: ${part.edgeL1 || 'بدون نوار'} | L2: ${part.edgeL2 || 'بدون نوار'} | W1: ${part.edgeW1 || 'بدون نوار'} | W2: ${part.edgeW2 || 'بدون نوار'}`,
            unitName:
              (part.designSnapshot as any)?.installMeta?.unitName ||
              (part.designSnapshot as any)?.nameFa ||
              null,
            leafSide:
              (part.designSnapshot as any)?.installMeta?.leafSide || null,
            installPosition:
              (part.designSnapshot as any)?.installMeta?.installPosition ||
              (part.designSnapshot as any)?.installMeta?.installLabelText ||
              null,
            templateCode: (part.designSnapshot as any)?.templateCode || null,
            templateVersion:
              (part.designSnapshot as any)?.templateVersion || null,
            pieceIndex,
            orderPieceSeq: orderPieceSeq ?? undefined,
            totalOrderPieces: totalOrderPieces ?? undefined,
            piecePrintCount,
            rowPrintCount,
            printCount: piecePrintCount,
            reprintReason: last?.reason || dto.reason || 'INITIAL',
          },
          orderCode: part.productionOrder?.code,
          customerName: part.productionOrder?.customerName,
        };
      });
      return result;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const replay = await this.prisma.partBarcodePrintLog.findUnique({
          where: { requestId: dto.requestId },
        });
        if (replay) {
          if (replayScope) this.assertLabelReplay(replay, replayScope);
          const part = await this.prisma.cuttingListItem.findUniqueOrThrow({
            where: { id: partId },
            include: { productionOrder: true },
          });
          const count = await this.prisma.partBarcodePrintLog.count({
            where: { partId, pieceIndex: replay.pieceIndex },
          });
          const rowPrintCount = await this.prisma.partBarcodePrintLog.count({
            where: { partId },
          });
          const replayOrderPieceSeq = resolveOrderPieceSeq(
            part,
            replay.pieceIndex,
            part.productionOrder?.code,
          );
          const replayTotalOrderPieces =
            part.productionOrder?.lastPieceNumber &&
            part.productionOrder.lastPieceNumber > 0
              ? part.productionOrder.lastPieceNumber
              : null;
          return {
            success: true,
            message: 'این درخواست قبلاً ثبت شده است.',
            action: replay.action,
            pieceIndex: replay.pieceIndex,
            piecePrintCount: count,
            rowPrintCount,
            part,
            printData: {
              barcode: replay.barcode,
              partName: part.partName,
              orderCode: part.productionOrder?.code || 'ORD',
              dimensions: `${part.lengthMm} × ${part.widthMm} × ${part.thicknessMm}`,
              edges: `L1: ${part.edgeL1 || 'بدون نوار'} | L2: ${part.edgeL2 || 'بدون نوار'} | W1: ${part.edgeW1 || 'بدون نوار'} | W2: ${part.edgeW2 || 'بدون نوار'}`,
              unitName:
                (part.designSnapshot as any)?.installMeta?.unitName ||
                (part.designSnapshot as any)?.nameFa ||
                null,
              leafSide:
                (part.designSnapshot as any)?.installMeta?.leafSide || null,
              installPosition:
                (part.designSnapshot as any)?.installMeta?.installPosition ||
                (part.designSnapshot as any)?.installMeta?.installLabelText ||
                null,
              templateCode: (part.designSnapshot as any)?.templateCode || null,
              templateVersion:
                (part.designSnapshot as any)?.templateVersion || null,
              pieceIndex: replay.pieceIndex,
              orderPieceSeq: replayOrderPieceSeq ?? undefined,
              totalOrderPieces: replayTotalOrderPieces ?? undefined,
              piecePrintCount: count,
              rowPrintCount,
              printCount: count,
              reprintReason: replay.reason,
            },
            orderCode: part.productionOrder?.code,
            customerName: part.productionOrder?.customerName,
          };
        }
      }
      throw error;
    }
  }

  async partLabels(partId: string) {
    const part = await this.prisma.cuttingListItem.findUnique({
      where: { id: partId },
      include: {
        productionOrder: {
          select: { id: true, code: true, lastPieceNumber: true },
        },
      },
    });
    if (!part) throw new NotFoundException('قطعه مورد نظر یافت نشد.');
    const logs = await this.prisma.partBarcodePrintLog.findMany({
      where: { partId },
      orderBy: [{ printedAt: 'asc' }, { id: 'asc' }],
    });
    const quantity = Math.max(1, part.quantity || 1);
    const pieces = Array.from({ length: quantity }, (_, index) => {
      const pieceIndex = index + 1;
      const rows = logs.filter((row) => row.pieceIndex === pieceIndex);
      return {
        pieceIndex,
        orderPieceSeq: resolveOrderPieceSeq(
          part,
          pieceIndex,
          part.productionOrder?.code,
        ),
        barcode: resolvePieceBarcode(part, pieceIndex),
        issueCount: rows.filter((row) => row.action === 'ISSUE').length,
        reprintCount: rows.filter((row) => row.action === 'REPRINT').length,
        totalCount: rows.length,
        lastPrintedAt: rows.length ? rows[rows.length - 1].printedAt : null,
      };
    });
    return {
      part: {
        id: part.id,
        barcode: part.barcode,
        partName: part.partName,
        quantity,
        printCount: part.printCount,
        productionOrderId: part.productionOrder?.id,
        orderCode: part.productionOrder?.code,
      },
      pieces,
      logs,
    };
  }
}
