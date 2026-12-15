import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { jalaliYearOf, parseTicketSequence } from '../common/ticket-number';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddRepairItemDto,
  CreateRepairOrderDto,
  SettleRepairDto,
  UpdateStatusDto,
} from './dto/repairs.dto';

@Injectable()
export class RepairsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryOp: InventoryOperationService,
  ) {}

  // ───────────────────────── ثبت و دریافت برگه پذیرش ─────────────────────────
  async createRepairOrder(dto: CreateRepairOrderDto) {
    const customer = await this.prisma.customer.findUnique({ where: { id: dto.customerId } });
    if (!customer) throw new NotFoundException('مشتری مورد نظر یافت نشد.');

    const laborCost = dto.laborCost || 0;
    const depositPaid = dto.depositPaid || 0;
    const totalAmount = laborCost;
    const balanceDue = Math.max(0, totalAmount - depositPaid);

    const year = jalaliYearOf();
    const prefix = `REP-${year}-`;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const existing = await this.prisma.repairOrder.findMany({
        where: { orderNumber: { startsWith: prefix } },
        select: { orderNumber: true },
      });
      let maxSeq = 0;
      for (const row of existing) {
        const seq = parseTicketSequence(row.orderNumber, prefix);
        if (seq !== null && seq > maxSeq) maxSeq = seq;
      }
      const orderNumber = `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;

      try {
        return await this.prisma.repairOrder.create({
          data: {
            orderNumber,
            customerId: dto.customerId,
            technicianId: dto.technicianId || null,
            deviceType: dto.deviceType,
            brandAndModel: dto.brandAndModel,
            serialNumber: dto.serialNumber,
            accessories: dto.accessories,
            customerProblem: dto.customerProblem,
            isUnderWarranty: dto.isUnderWarranty || false,
            warrantyExpireDate: dto.warrantyExpireDate ? new Date(dto.warrantyExpireDate) : null,
            estimatedReadyAt: dto.estimatedReadyAt ? new Date(dto.estimatedReadyAt) : null,
            laborCost,
            partsCost: 0,
            discountAmount: 0,
            totalAmount,
            depositPaid,
            balanceDue,
            notes: dto.notes,
            status: 'RECEIVED',
          },
          include: {
            customer: true,
            technician: true,
          },
        });
      } catch (error) {
        if (
          (error instanceof Prisma.PrismaClientKnownRequestError ||
            typeof (error as any)?.code === 'string') &&
          (error as any).code === 'P2002'
        ) {
          continue;
        }
        throw error;
      }
    }

    throw new ConflictException(
      'شماره‌گذاری برگه پذیرش با ترافیک هم‌زمان برخورد کرد؛ لطفاً دوباره تلاش کنید.',
    );
  }

  // ───────────────────────── فهرست برگه‌های پذیرش با فیلتر ─────────────────────────
  async getRepairOrders(query: {
    status?: string;
    search?: string;
    customerId?: string;
    technicianId?: string;
  }) {
    const where: any = {};
    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }
    if (query.customerId) {
      where.customerId = query.customerId;
    }
    if (query.technicianId) {
      where.technicianId = query.technicianId;
    }
    if (query.search) {
      where.OR = [
        { orderNumber: { contains: query.search, mode: 'insensitive' } },
        { brandAndModel: { contains: query.search, mode: 'insensitive' } },
        { serialNumber: { contains: query.search, mode: 'insensitive' } },
        { customer: { firstName: { contains: query.search, mode: 'insensitive' } } },
        { customer: { lastName: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    return this.prisma.repairOrder.findMany({
      where,
      include: {
        customer: true,
        technician: true,
        repairItems: { include: { product: true } },
      },
      orderBy: { receivedAt: 'desc' },
    });
  }

  async getRepairOrderById(id: string) {
    const order = await this.prisma.repairOrder.findUnique({
      where: { id },
      include: {
        customer: true,
        technician: true,
        repairItems: { include: { product: true } },
      },
    });
    if (!order) throw new NotFoundException('برگه پذیرش مورد نظر یافت نشد.');
    return order;
  }

  // ───────────────────────── به‌روزرسانی چرخه وضعیت تعمیرگاه ─────────────────────────
  async updateRepairStatus(id: string, dto: UpdateStatusDto) {
    const order = await this.prisma.repairOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('برگه پذیرش مورد نظر یافت نشد.');

    const validStatuses = [
      'RECEIVED',
      'DIAGNOSING',
      'ESTIMATED',
      'APPROVED',
      'REPAIRING',
      'QC_TESTING',
      'READY',
      'DELIVERED',
      'CANCELLED',
    ];
    if (!validStatuses.includes(dto.status)) {
      throw new BadRequestException('وضعیت ارسالی نامعتبر است.');
    }

    const data: any = {
      status: dto.status,
    };
    if (dto.technicalReport !== undefined) data.technicalReport = dto.technicalReport;
    if (dto.notes !== undefined) data.notes = dto.notes;
    if (dto.laborCost !== undefined) {
      data.laborCost = dto.laborCost;
      const totalAmount = dto.laborCost + order.partsCost - order.discountAmount;
      data.totalAmount = Math.max(0, totalAmount);
      data.balanceDue = Math.max(0, data.totalAmount - order.depositPaid);
    }
    if (dto.status === 'DELIVERED') {
      data.deliveredAt = new Date();
    }

    return this.prisma.repairOrder.update({
      where: { id },
      data,
      include: {
        customer: true,
        technician: true,
        repairItems: { include: { product: true } },
      },
    });
  }

  // ───────────────────────── افزودن قطعه یدکی مصرفی از انبار ─────────────────────────
  async addRepairItem(orderId: string, dto: AddRepairItemDto, userId?: string) {
    if (!Number.isInteger(dto.quantity) || dto.quantity <= 0) {
      throw new BadRequestException('تعداد قطعه یدکی باید عدد صحیح بزرگ‌تر از صفر باشد.');
    }
    if (!Number.isFinite(dto.unitPrice) || dto.unitPrice < 0) {
      throw new BadRequestException('قیمت واحد قطعه یدکی نامعتبر است.');
    }

    return this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM "RepairOrder" WHERE id = ${orderId} FOR UPDATE`;
      }

      const order = await tx.repairOrder.findUnique({
        where: { id: orderId },
      });
      if (!order) throw new NotFoundException('برگه پذیرش یافت نشد.');

      const product = await tx.product.findUnique({ where: { id: dto.productId } });
      if (!product) throw new NotFoundException('کالای قطعه یدکی یافت نشد.');

      let resolvedLocationId = dto.locationId?.trim() || null;
      if (resolvedLocationId) {
        const loc = await tx.location.findFirst({
          where: { id: resolvedLocationId, isActive: true, deletedAt: null },
          select: { id: true },
        });
        if (!loc) {
          throw new BadRequestException('قفسه انتخاب‌شده فعال یا معتبر نیست.');
        }
      } else {
        const stockRow = await tx.inventory.findFirst({
          where: {
            productId: dto.productId,
            quantity: { gte: dto.quantity },
            location: { isActive: true, deletedAt: null },
          },
          orderBy: [{ quantity: 'desc' }, { locationId: 'asc' }],
          select: { locationId: true },
        });
        if (!stockRow) {
          throw new BadRequestException(
            'موجودی یا قفسه فعالی برای کسر این قطعه یدکی در انبار یافت نشد.',
          );
        }
        resolvedLocationId = stockRow.locationId;
      }

      await this.inventoryOp.execute(
        {
          type: 'OUT',
          source: 'MANUAL',
          productId: dto.productId,
          locationId: resolvedLocationId,
          quantity: dto.quantity,
          userId: userId ?? null,
          note: `مصرف قطعه یدکی در برگه تعمیر ${order.orderNumber}`,
        },
        tx,
      );

      const totalPrice = dto.quantity * dto.unitPrice;
      await tx.repairItem.create({
        data: {
          repairOrderId: orderId,
          productId: dto.productId,
          quantity: dto.quantity,
          unitPrice: dto.unitPrice,
          totalPrice,
          hasOldPart: dto.hasOldPart ?? true,
        },
      });

      // محاسبه مجدد جمع قطعات و جمع کل فاکتور از روی دیتابیس تراکنش
      const updatedItems = await tx.repairItem.findMany({
        where: { repairOrderId: orderId },
      });
      const partsCost = updatedItems.reduce((sum, item) => sum + item.totalPrice, 0);
      const totalAmount = Math.max(0, order.laborCost + partsCost - order.discountAmount);
      const balanceDue = Math.max(0, totalAmount - order.depositPaid);

      return tx.repairOrder.update({
        where: { id: orderId },
        data: {
          partsCost,
          totalAmount,
          balanceDue,
        },
        include: {
          customer: true,
          technician: true,
          repairItems: { include: { product: true } },
        },
      });
    });
  }

  // ───────────────────────── حذف قطعه یدکی ─────────────────────────
  async removeRepairItem(
    orderId: string,
    itemId: string,
    userId?: string,
    locationId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM "RepairOrder" WHERE id = ${orderId} FOR UPDATE`;
      }

      const item = await tx.repairItem.findUnique({ where: { id: itemId } });
      if (!item || item.repairOrderId !== orderId) {
        throw new NotFoundException('آیتم قطعه یافت نشد.');
      }

      const order = await tx.repairOrder.findUnique({ where: { id: orderId } });
      if (!order) throw new NotFoundException('برگه پذیرش یافت نشد.');

      let resolvedLocationId = locationId?.trim() || null;
      if (resolvedLocationId) {
        const loc = await tx.location.findFirst({
          where: { id: resolvedLocationId, isActive: true, deletedAt: null },
          select: { id: true },
        });
        if (!loc) {
          throw new BadRequestException('قفسه انتخاب‌شده فعال یا معتبر نیست.');
        }
      } else {
        const outLog = await tx.inventoryLog.findFirst({
          where: {
            productId: item.productId,
            action: 'OUT',
            note: { contains: order.orderNumber },
          },
          orderBy: { createdAt: 'desc' },
          select: { locationId: true },
        });
        if (outLog?.locationId) {
          resolvedLocationId = outLog.locationId;
        } else {
          const stockRow = await tx.inventory.findFirst({
            where: {
              productId: item.productId,
              location: { isActive: true, deletedAt: null },
            },
            orderBy: [{ quantity: 'desc' }, { locationId: 'asc' }],
            select: { locationId: true },
          });
          resolvedLocationId = stockRow?.locationId ?? null;
        }
      }

      if (!resolvedLocationId) {
        throw new BadRequestException(
          'قفسه معتبری برای برگشت قطعه یدکی به انبار یافت نشد.',
        );
      }

      const returnQty = Math.round(item.quantity);
      if (returnQty > 0) {
        await this.inventoryOp.execute(
          {
            type: 'RETURN',
            source: 'MANUAL',
            productId: item.productId,
            locationId: resolvedLocationId,
            quantity: returnQty,
            userId: userId ?? null,
            note: `برگشت قطعه یدکی از برگه تعمیر ${order.orderNumber}`,
          },
          tx,
        );
      }

      await tx.repairItem.delete({ where: { id: itemId } });

      const remainingItems = await tx.repairItem.findMany({
        where: { repairOrderId: orderId },
      });
      const partsCost = remainingItems.reduce((sum, it) => sum + it.totalPrice, 0);
      const totalAmount = Math.max(0, order.laborCost + partsCost - order.discountAmount);
      const balanceDue = Math.max(0, totalAmount - order.depositPaid);

      return tx.repairOrder.update({
        where: { id: orderId },
        data: {
          partsCost,
          totalAmount,
          balanceDue,
        },
        include: {
          customer: true,
          technician: true,
          repairItems: { include: { product: true } },
        },
      });
    });
  }

  // ───────────────────────── تسویه و ترخیص ─────────────────────────
  async settleRepairOrder(id: string, dto: SettleRepairDto) {
    const order = await this.prisma.repairOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('برگه پذیرش یافت نشد.');

    const discountAmount = dto.discountAmount ?? order.discountAmount;
    const depositPaid = dto.depositPaid ?? order.depositPaid;
    const totalAmount = Math.max(0, order.laborCost + order.partsCost - discountAmount);
    const balanceDue = Math.max(0, totalAmount - depositPaid);

    return this.prisma.repairOrder.update({
      where: { id },
      data: {
        discountAmount,
        depositPaid,
        totalAmount,
        balanceDue,
        notes: dto.notes ? `${order.notes || ''}\n${dto.notes}`.trim() : order.notes,
      },
      include: {
        customer: true,
        technician: true,
        repairItems: { include: { product: true } },
      },
    });
  }
}
