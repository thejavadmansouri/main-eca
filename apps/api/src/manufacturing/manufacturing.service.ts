import { WoodIndustryService } from '../wood-industry/wood-industry.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  Prisma,
  ProductionOrderStatus,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { CreateBomDto } from './dto/create-bom.dto';
import { CreateWorkstationDto } from './dto/create-workstation.dto';
import {
  CompleteOrderDto,
  CreateProductionOrderDto,
  IssueMaterialsDto,
  RecordQualityCheckDto,
  UpdateOperationProgressDto,
} from './dto/create-production-order.dto';

@Injectable()
export class ManufacturingService {
  constructor(
    private prisma: PrismaService,
    private inventoryOp: InventoryOperationService,
    private workshop: WoodIndustryService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  // ───────────────────────── ایستگاه‌های کاری (Workstations) ─────────────────────────

  async createWorkstation(dto: CreateWorkstationDto) {
    const existing = await this.prisma.workstation.findUnique({
      where: { code: dto.code },
    });
    if (existing) {
      throw new ConflictException(`ایستگاه کاری با کد ${dto.code} قبلاً تعریف شده است`);
    }

    return this.prisma.workstation.create({
      data: {
        code: dto.code,
        name: dto.name,
        hourlyRate: dto.hourlyRate ?? 0,
        capacityMinutesPerDay: dto.capacityMinutesPerDay ?? 480,
        location: dto.location,
        isDedicatedMachineStation: dto.isDedicatedMachineStation ?? false,
      },
    });
  }

  async listWorkstations() {
    return this.prisma.workstation.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      include: {
        assignedUser: {
          select: { id: true, username: true, fullName: true, role: true },
        },
        machines: {
          select: { id: true, code: true, name: true, status: true, stationCode: true },
        },
        _count: {
          select: { orderOperations: true, bomOperations: true },
        },
      },
    });
  }

  // ───────────────────────── درخت محصول / فرمول ساخت (BOM) ─────────────────────────

  async createBom(dto: CreateBomDto) {
    const existing = await this.prisma.billOfMaterials.findUnique({
      where: { code: dto.code },
    });
    if (existing) {
      throw new ConflictException(`فرمول ساخت با کد ${dto.code} قبلاً تعریف شده است`);
    }

    const product = await this.prisma.product.findUnique({
      where: { id: dto.productId },
      select: { id: true, name: true },
    });
    if (!product) {
      throw new NotFoundException(`محصول با شناسه ${dto.productId} یافت نشد`);
    }

    return this.prisma.billOfMaterials.create({
      data: {
        code: dto.code,
        name: dto.name,
        productId: dto.productId,
        quantity: dto.quantity ?? 1,
        isActive: dto.isActive ?? true,
        unit: dto.unit ?? 'عدد',
        routingNote: dto.routingNote,
        estimatedLaborCost: dto.estimatedLaborCost ?? 0,
        estimatedOverheadCost: dto.estimatedOverheadCost ?? 0,
        items: {
          create: dto.items.map((it) => ({
            materialId: it.materialId,
            quantity: it.quantity,
            unit: it.unit ?? 'عدد',
            scrapPercentage: it.scrapPercentage ?? 0,
            note: it.note,
          })),
        },
        operations: dto.operations?.length
          ? {
              create: dto.operations.map((op) => ({
                workstationId: op.workstationId,
                step: op.step,
                title: op.title,
                durationMinutes: op.durationMinutes ?? 0,
                instructions: op.instructions,
              })),
            }
          : undefined,
      },
      include: {
        product: { select: { id: true, name: true, sku: true, dimensions: true, material: true, color: true, thicknessMm: true } },
        items: {
          include: {
            material: { select: { id: true, name: true, sku: true, unit: true, dimensions: true, material: true, color: true, thicknessMm: true } },
          },
        },
        operations: {
          include: {
            workstation: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });
  }

  async listBoms(filter?: { productId?: string; isActive?: boolean }) {
    const where: Prisma.BillOfMaterialsWhereInput = {};
    if (filter?.productId) where.productId = filter.productId;
    if (filter?.isActive !== undefined) where.isActive = filter.isActive;

    return this.prisma.billOfMaterials.findMany({
      where,
      include: {
        product: { select: { id: true, name: true, sku: true, dimensions: true, material: true, color: true, thicknessMm: true } },
        _count: { select: { items: true, operations: true, productionOrders: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getBomById(id: string) {
    const bom = await this.prisma.billOfMaterials.findUnique({
      where: { id },
      include: {
        product: { select: { id: true, name: true, sku: true, unit: true, dimensions: true, material: true, color: true, thicknessMm: true } },
        items: {
          include: {
            material: {
              select: { id: true, name: true, sku: true, unit: true, dimensions: true, material: true, color: true, thicknessMm: true, prices: true },
            },
          },
        },
        operations: {
          include: {
            workstation: true,
          },
          orderBy: { step: 'asc' },
        },
      },
    });

    if (!bom) {
      throw new NotFoundException(`فرمول ساخت با شناسه ${id} یافت نشد`);
    }

    return bom;
  }

  async updateBom(id: string, dto: Partial<CreateBomDto> & { isActive?: boolean }) {
    const bom = await this.prisma.billOfMaterials.findUnique({
      where: { id },
    });
    if (!bom) {
      throw new NotFoundException(`فرمول ساخت با شناسه ${id} یافت نشد`);
    }

    if (dto.productId) {
      const product = await this.prisma.product.findUnique({
        where: { id: dto.productId },
        select: { id: true },
      });
      if (!product) {
        throw new NotFoundException(`محصول با شناسه ${dto.productId} یافت نشد`);
      }
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.items) {
        await tx.bomItem.deleteMany({ where: { bomId: id } });
        if (dto.items.length > 0) {
          await tx.bomItem.createMany({
            data: dto.items.map((it) => ({
              bomId: id,
              materialId: it.materialId,
              quantity: it.quantity,
              unit: it.unit ?? 'عدد',
              scrapPercentage: it.scrapPercentage ?? 0,
              note: it.note,
            })),
          });
        }
      }

      return tx.billOfMaterials.update({
        where: { id },
        data: {
          ...(dto.code ? { code: dto.code } : {}),
          ...(dto.name ? { name: dto.name } : {}),
          ...(dto.productId ? { productId: dto.productId } : {}),
          ...(dto.quantity !== undefined ? { quantity: dto.quantity } : {}),
          ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
          ...(dto.routingNote !== undefined ? { routingNote: dto.routingNote } : {}),
          ...(dto.estimatedLaborCost !== undefined ? { estimatedLaborCost: dto.estimatedLaborCost } : {}),
          ...(dto.estimatedOverheadCost !== undefined ? { estimatedOverheadCost: dto.estimatedOverheadCost } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: {
          product: { select: { id: true, name: true, sku: true } },
          _count: { select: { items: true, operations: true, productionOrders: true } },
        },
      });
    });
  }

  async deleteBom(id: string) {
    const bom = await this.prisma.billOfMaterials.findUnique({
      where: { id },
    });
    if (!bom) {
      throw new NotFoundException(`فرمول ساخت با شناسه ${id} یافت نشد`);
    }

    // حذف آیتم‌ها و مراحل فرمول ساخت و سپس خود فرمول
    await this.prisma.bomItem.deleteMany({ where: { bomId: id } });
    await this.prisma.bomOperation.deleteMany({ where: { bomId: id } });
    await this.prisma.billOfMaterials.delete({ where: { id } });

    return { success: true, message: 'فرمول ساخت با موفقیت حذف گردید.' };
  }

  // ───────────────────────── سفارشات تولید (Production Orders) ─────────────────────────

  async createOrder(dto: CreateProductionOrderDto) {
    const bom = await this.prisma.billOfMaterials.findUnique({
      where: { id: dto.bomId },
      include: {
        items: true,
        operations: true,
      },
    });
    if (!bom) {
      throw new NotFoundException(`فرمول ساخت ${dto.bomId} یافت نشد`);
    }

    const multiplier = dto.targetQuantity / (bom.quantity || 1);
    const createOrderWithCode = (code: string) =>
      this.prisma.productionOrder.create({
        data: {
          code,
          bomId: dto.bomId,
          productId: dto.productId,
          targetQuantity: dto.targetQuantity,
          priority: dto.priority ?? 1,
          startDate: dto.startDate ? new Date(dto.startDate) : new Date(),
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          warehouseId: dto.warehouseId,
          targetWarehouseId: dto.targetWarehouseId,
          companyId: dto.companyId,
          branchId: dto.branchId,
          notes: dto.notes,
          status: ProductionOrderStatus.PLANNED,
          // پیش‌بینی نیاز مواد اولیه بر اساس BOM و ضریب ضایعات
          materials: {
            create: bom.items.map((it) => {
              const scrapFactor = 1 + (it.scrapPercentage || 0) / 100;
              const plannedQty = it.quantity * multiplier * scrapFactor;
              return {
                materialId: it.materialId,
                plannedQuantity: Math.round(plannedQty * 100) / 100,
              };
            }),
          },
          // ایجاد ایستگاه‌های کاری مرتبط با سفارش
          operations: {
            create: bom.operations.map((op) => ({
              workstationId: op.workstationId,
              step: op.step,
              title: op.title,
              status: 'PENDING',
            })),
          },
        },
        include: {
          product: { select: { id: true, name: true, sku: true, dimensions: true, material: true, color: true, thicknessMm: true } },
          materials: {
            include: {
              material: { select: { id: true, name: true, sku: true, unit: true, dimensions: true, material: true, color: true, thicknessMm: true } },
            },
          },
          operations: {
            include: {
              workstation: { select: { id: true, code: true, name: true } },
            },
          },
        },
      });

    if (dto.code) {
      return createOrderWithCode(dto.code);
    }

    const baseCount = await this.prisma.productionOrder.count();
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = `MO-${new Date().getFullYear()}-${String(baseCount + 1 + attempt).padStart(4, '0')}`;
      try {
        return await createOrderWithCode(code);
      } catch (err: any) {
        if (err?.code === 'P2002' && attempt < 2) continue;
        throw err;
      }
    }
    throw new ConflictException('امکان تولید کد یکتای سفارش تولید وجود ندارد');
  }

  async startOrder(id: string, actor?: { role: string; username?: string; fullName?: string }) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد');
    if (order.status === 'DRAFT' || order.trackingToken || order.customRoute?.length) {
      return this.workshop.authorizeProductionRelease(id, { authorizedBy: actor?.username || 'مدیر ساخت' }, actor);
    }
    if (order.status !== 'PLANNED') throw new BadRequestException('شروع تولید فقط برای سفارش برنامه‌ریزی‌شده مجاز است.');
    const result = await this.prisma.$transaction(async tx => {
      // فقط بازرسی موجودی؛ کمبود مانع شروع نیست و رزرو/حواله خودکار ساخته نمی‌شود.
      const stock = await this.workshop.reserveForStart(tx, order);
      if (stock.feasibilityStatus === 'PENDING_SPECIFICATIONS') return { blocked: stock };
      const updated = await tx.productionOrder.update({
        where: { id, status: 'PLANNED' },
        data: { status: 'IN_PROGRESS', startDate: new Date() },
      });
      const shortages = ((stock as any).materials ?? [])
        .filter((row: any) => (row.shortageQty ?? 0) > 0)
        .map((row: any) => ({
          productId: row.productId,
          materialName: row.materialName,
          unit: row.unit,
          requiredQty: row.requiredQty,
          stockQty: row.stockQty,
          shortageQty: row.shortageQty,
        }));
      return {
        order: updated,
        shortageReport: {
          hasShortage: !!stock.hasShortage || shortages.length > 0,
          feasibilityStatus: stock.feasibilityStatus,
          warehouseId: (stock as any).warehouseId ?? null,
          materials: shortages,
        },
      };
    });
    if ('blocked' in result) {
      throw new BadRequestException('فرمول مواد یا انبار مبدأ سفارش کامل نیست. فهرست کسری سفارش را بررسی کنید.');
    }
    try {
      await this.notifications?.ensureOrderProjectGroup(id, {
        actorUserId: (actor as any)?.userId ?? (actor as any)?.id ?? null,
      });
    } catch {}
    return { ...result.order, shortageReport: result.shortageReport };
  }

  async issueMaterials(id: string, dto: IssueMaterialsDto) {
    if (!dto.issues?.length) throw new BadRequestException('حداقل یک ردیف مصرف لازم است.');
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(40712531)`;
      await tx.$queryRaw`SELECT id FROM "ProductionOrder" WHERE id = ${id} FOR UPDATE`;
      const order = await tx.productionOrder.findUniqueOrThrow({where: {id}});
      // Inspection can precede posting the outstanding warehouse issue.
      if ((order.status !== 'IN_PROGRESS' && order.status !== 'QUALITY_CHECK') || !order.warehouseId) throw new BadRequestException('سفارش باید آزاد شده و انبار مبدأ آن مشخص باشد.');
      let cost = 0;
      for (const issue of dto.issues) {
        if (!Number.isSafeInteger(issue.quantity) || issue.quantity <= 0 || !issue.locationId ||
            (issue.unitCost != null && (!Number.isFinite(issue.unitCost) || issue.unitCost < 0))) {
          throw new BadRequestException('قفسه، تعداد صحیح مثبت و نرخ معتبر لازم است.');
        }
        const location = await tx.location.findFirst({where: {id: issue.locationId, warehouseId: order.warehouseId, isActive: true, deletedAt: null}});
        if (!location) throw new BadRequestException('قفسه در انبار مبدأ سفارش نیست.');
        const lines = await tx.productionMaterialIssue.findMany({where: {productionOrderId: id, materialId: issue.materialId, isReturned: false}, orderBy: {id: 'asc'}});
        const balance = lines.reduce((sum, line) => sum + Math.max(0, line.plannedQuantity - line.issuedQuantity), 0);
        if (issue.quantity > Math.ceil(balance)) throw new BadRequestException('مقدار مصرف از باقیمانده مواد سفارش بیشتر است.');
        const price = issue.unitCost ?? (await tx.inventoryLog.findFirst({where: {productId: issue.materialId, action: 'IN', purchaseId: {not: null}}, orderBy: {createdAt: 'desc'}, select: {unitPrice: true}}))?.unitPrice ?? 0;
        await this.inventoryOp.execute({type: 'OUT', productId: issue.materialId, locationId: issue.locationId, quantity: issue.quantity, note: 'حواله مصرف سفارش ' + order.code}, tx);
        let left = issue.quantity;
        for (const [index, line] of lines.entries()) {
          const amount = index === lines.length - 1 ? left : Math.min(left, Math.max(0, line.plannedQuantity - line.issuedQuantity));
          if (!amount) continue;
          await tx.productionMaterialIssue.update({where: {id: line.id}, data: {issuedQuantity: {increment: amount}, unitCost: price, totalCost: {increment: amount * price}}});
          left -= amount;
        }
        cost += issue.quantity * price;
      }
      return tx.productionOrder.update({where: {id}, data: {totalMaterialCost: {increment: cost}}, include: {materials: {include: {material: {select: {id: true, name: true, sku: true, unit: true}}}}}});
    });
  }

  async updateOperation(id: string, opId: string, dto: UpdateOperationProgressDto) {
    const op = await this.prisma.productionOrderOperation.findFirst({
      where: { id: opId, productionOrderId: id },
      include: { productionOrder: { select: { status: true } } },
    });
    if (!op) throw new NotFoundException('مرحله عملیاتی سفارش یافت نشد');
    const orderStatus = (op as any).productionOrder?.status;
    if (
      orderStatus === ProductionOrderStatus.COMPLETED ||
      orderStatus === ProductionOrderStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'تغییر مراحل عملیاتی سفارش تکمیل‌شده یا لغوشده مجاز نیست',
      );
    }

    return this.prisma.productionOrderOperation.update({
      where: { id: opId },
      data: {
        status: dto.status,
        actualMinutes: dto.actualMinutes ?? op.actualMinutes,
        operatorName: dto.operatorName ?? op.operatorName,
        startedAt: dto.status === 'IN_PROGRESS' && !op.startedAt ? new Date() : op.startedAt,
        finishedAt: dto.status === 'DONE' ? new Date() : op.finishedAt,
      },
    });
  }

  async recordQualityCheck(
    id: string,
    dto: RecordQualityCheckDto,
    user?: {
      userId?: string;
      fullName?: string;
      name?: string;
      username?: string;
      role?: string;
    },
  ) {
    const defects = dto.defects?.trim() || null;
    if (!dto.passed && !defects) {
      throw new BadRequestException(
        'در صورت مردودی کنترل کیفیت، ثبت شرح ایراد الزامی است',
      );
    }

    const authenticatedName = (
      user?.fullName ||
      user?.name ||
      user?.username ||
      ''
    ).trim();
    const inspectorName = user
      ? user.role === 'ADMIN' && dto.inspectorName?.trim()
        ? dto.inspectorName.trim()
        : authenticatedName || dto.inspectorName?.trim() || 'بازرس کنترل کیفیت'
      : dto.inspectorName?.trim() || 'بازرس کنترل کیفیت';

    const run = async (tx: Prisma.TransactionClient) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`
          SELECT "id" FROM "ProductionOrder" WHERE "id" = ${id} FOR UPDATE
        `;
      }

      const order = await tx.productionOrder.findUnique({ where: { id } });
      if (!order) throw new NotFoundException('سفارش تولید یافت نشد');

      if (
        order.status === ProductionOrderStatus.DRAFT ||
        order.status === ProductionOrderStatus.PLANNED
      ) {
        throw new BadRequestException('سفارش تولید هنوز شروع نشده است');
      }
      if (order.status === ProductionOrderStatus.COMPLETED) {
        throw new BadRequestException(
          'ثبت کنترل کیفیت برای سفارش تکمیل‌شده مجاز نیست',
        );
      }
      if (order.status === ProductionOrderStatus.CANCELLED) {
        throw new BadRequestException(
          'ثبت کنترل کیفیت برای سفارش لغوشده مجاز نیست',
        );
      }

      // تضمین ترتیب زمانی صعودی حتی در ثبت‌های هم‌زمان داخل یک میلی‌ثانیه
      const prevQc =
        typeof (tx as any).qualityCheck?.findFirst === 'function'
          ? await tx.qualityCheck.findFirst({
              where: { productionOrderId: id },
              orderBy: [{ inspectedAt: 'desc' }, { id: 'desc' }],
              select: { inspectedAt: true },
            })
          : null;
      const nowMs = Date.now();
      const prevMs = prevQc?.inspectedAt
        ? new Date(prevQc.inspectedAt).getTime()
        : 0;
      const inspectedAt = new Date(nowMs <= prevMs ? prevMs + 1 : nowMs);

      const qc = await tx.qualityCheck.create({
        data: {
          productionOrderId: id,
          inspectorName,
          passed: dto.passed,
          checklist: dto.checklist ?? {},
          defects,
          inspectedAt,
        },
      });

      if (dto.passed) {
        await tx.productionOrder.update({
          where: { id },
          data: { status: ProductionOrderStatus.QUALITY_CHECK },
        });
      } else if (order.status === ProductionOrderStatus.QUALITY_CHECK) {
        await tx.productionOrder.update({
          where: { id },
          data: { status: ProductionOrderStatus.IN_PROGRESS },
        });
      }

      return qc;
    };

    if (typeof (this.prisma as any).$transaction === 'function') {
      return this.prisma.$transaction(run);
    }
    return run(this.prisma as unknown as Prisma.TransactionClient);
  }

  async completeOrder(
    id: string,
    dto: CompleteOrderDto,
    user?: { userId?: string },
  ) {
    if (
      typeof dto.completedQuantity !== 'number' ||
      !Number.isFinite(dto.completedQuantity) ||
      dto.completedQuantity < 0
    ) {
      throw new BadRequestException('تعداد تکمیل‌شده باید عدد نامنفی و معتبر باشد');
    }
    if (
      dto.scrapQuantity !== undefined &&
      (typeof dto.scrapQuantity !== 'number' ||
        !Number.isFinite(dto.scrapQuantity) ||
        dto.scrapQuantity < 0)
    ) {
      throw new BadRequestException('مقدار ضایعات باید عدد نامنفی و معتبر باشد');
    }
    if (
      dto.laborCost !== undefined &&
      (typeof dto.laborCost !== 'number' ||
        !Number.isFinite(dto.laborCost) ||
        dto.laborCost < 0)
    ) {
      throw new BadRequestException('هزینه دستمزد باید عدد نامنفی و معتبر باشد');
    }
    if (
      dto.overheadCost !== undefined &&
      (typeof dto.overheadCost !== 'number' ||
        !Number.isFinite(dto.overheadCost) ||
        dto.overheadCost < 0)
    ) {
      throw new BadRequestException('هزینه سربار باید عدد نامنفی و معتبر باشد');
    }
    if (dto.completedQuantity + (dto.scrapQuantity ?? 0) <= 0) {
      throw new BadRequestException(
        'مجموع تعداد سالم و ضایعات باید بزرگ‌تر از صفر باشد',
      );
    }
    if (dto.completedQuantity > 0 && !dto.targetLocationId?.trim()) {
      throw new BadRequestException(
        'انتخاب قفسه/مکان مقصد برای ورود محصول نهایی به انبار الزامی است',
      );
    }
    if (
      dto.targetLocationId &&
      dto.completedQuantity > 0 &&
      (!Number.isInteger(dto.completedQuantity) || dto.completedQuantity < 1)
    ) {
      throw new BadRequestException(
        'تعداد تکمیل‌شده برای ثبت ورود به انبار باید عدد صحیح و حداقل ۱ باشد',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`
          SELECT "id" FROM "ProductionOrder" WHERE "id" = ${id} FOR UPDATE
        `;
      }

      const order = await tx.productionOrder.findUnique({
        where: { id },
        include: {
          bom: true,
          materials: true,
        },
      });
      if (!order) throw new NotFoundException('سفارش تولید یافت نشد');

      if (
        order.status === ProductionOrderStatus.DRAFT ||
        order.status === ProductionOrderStatus.PLANNED
      ) {
        throw new BadRequestException('سفارش تولید هنوز شروع نشده است');
      }
      if (order.status === ProductionOrderStatus.COMPLETED) {
        throw new BadRequestException('این سفارش قبلاً تکمیل شده است');
      }
      if (order.status === ProductionOrderStatus.CANCELLED) {
        throw new BadRequestException('سفارش لغو شده قابل تکمیل نیست');
      }

      // الزام کنترل کیفیت: آخرین نتیجه کنترل کیفیت باید برای ورود سالم قبول‌شده باشد؛
      // برای ضایعات ۱۰۰٪ (completedQuantity=0) ثبت حداقل یک بازرسی کافی است.
      const latestQc = await tx.qualityCheck.findFirst({
        where: { productionOrderId: id },
        orderBy: [{ inspectedAt: 'desc' }, { id: 'desc' }],
        select: { id: true, passed: true },
      });
      if (dto.completedQuantity > 0) {
        if (!latestQc || !latestQc.passed) {
          throw new BadRequestException(
            'برای تکمیل سفارش تولید، آخرین نتیجه کنترل کیفیت باید قبول‌شده باشد',
          );
        }
      } else if (!latestQc) {
        throw new BadRequestException(
          'ثبت نتیجه کنترل کیفیت پیش از بستن سفارش الزامی است',
        );
      }

      // A partial batch consumes its proportional share. A returned issue
      // cannot cover the plan. A scrap-only close never credits inventory.
      if (dto.completedQuantity > 0) {
        const fraction = (dto.completedQuantity + (dto.scrapQuantity ?? 0)) / order.targetQuantity;
        if (order.materials.some(line => line.plannedQuantity > 0 &&
          (line.isReturned || line.issuedQuantity + 1e-9 < line.plannedQuantity * fraction))) {
          throw new BadRequestException('حواله مصرف مواد برای تعداد تولیدشده کافی نیست.');
        }
      }

      const bomBatchQty =
        order.bom?.quantity && order.bom.quantity > 0 ? order.bom.quantity : 1;
      const laborCost =
        dto.laborCost ??
        Math.round(
          (order.bom.estimatedLaborCost / bomBatchQty) * dto.completedQuantity,
        );
      const overheadCost =
        dto.overheadCost ??
        Math.round(
          (order.bom.estimatedOverheadCost / bomBatchQty) *
            dto.completedQuantity,
        );
      const totalCost = order.totalMaterialCost + laborCost + overheadCost;
      const unitCost =
        dto.completedQuantity > 0 ? totalCost / dto.completedQuantity : 0;

      const claimed = await tx.productionOrder.updateMany({
        where: {
          id,
          status: {
            notIn: [
              ProductionOrderStatus.COMPLETED,
              ProductionOrderStatus.CANCELLED,
            ],
          },
        },
        data: {
          completedQuantity: dto.completedQuantity,
          scrapQuantity: dto.scrapQuantity ?? 0,
          totalLaborCost: laborCost,
          totalOverheadCost: overheadCost,
          totalCost,
          unitCost,
          status: ProductionOrderStatus.COMPLETED,
          actualEndDate: new Date(),
        },
      });
      if (claimed.count === 0) {
        throw new ConflictException('این سفارش قبلاً تکمیل یا لغو شده است');
      }

      // ورود محصول نهایی به انبار (Inventory + InventoryLog اتمیک) بدون صفر کردن منفی‌های قبلی
      if (dto.targetLocationId && dto.completedQuantity > 0) {
        await this.inventoryOp.execute(
          {
            type: 'IN',
            source: 'MANUAL',
            productId: order.productId,
            locationId: dto.targetLocationId,
            quantity: dto.completedQuantity,
            unitPrice: unitCost,
            clearNegative: false,
            userId: user?.userId ?? null,
            note: `رسید تولید محصول نهایی از سفارش ساخت ${order.code}`,
          },
          tx,
        );
      }

      const updatedOrder = await tx.productionOrder.findUnique({
        where: { id },
        include: {
          product: { select: { id: true, name: true, sku: true } },
          materials: {
            include: {
              material: { select: { id: true, name: true, sku: true } },
            },
          },
          operations: {
            include: {
              workstation: { select: { id: true, code: true, name: true } },
            },
          },
          qualityChecks: true,
        },
      });
      if (!updatedOrder) {
        throw new NotFoundException('سفارش تولید یافت نشد');
      }
      return updatedOrder;
    });
  }

  async listOrders(filter?: {
    status?: ProductionOrderStatus;
    productId?: string;
  }) {
    const where: Prisma.ProductionOrderWhereInput = {};
    if (filter?.status) where.status = filter.status;
    if (filter?.productId) where.productId = filter.productId;

    return this.prisma.productionOrder.findMany({
      where,
      include: {
        product: { select: { id: true, name: true, sku: true, dimensions: true, material: true, color: true, thicknessMm: true } },
        bom: { select: { id: true, code: true, name: true } },
        _count: { select: { operations: true, materials: true, qualityChecks: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getOrderById(id: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id },
      include: {
        product: { select: { id: true, name: true, sku: true, unit: true, dimensions: true, material: true, color: true, thicknessMm: true } },
        bom: {
          select: {
            id: true,
            code: true,
            name: true,
            estimatedLaborCost: true,
            estimatedOverheadCost: true,
          },
        },
        materials: {
          include: {
            material: { select: { id: true, name: true, sku: true, unit: true, dimensions: true, material: true, color: true, thicknessMm: true } },
          },
        },
        operations: {
          include: {
            workstation: true,
          },
          orderBy: { step: 'asc' },
        },
        qualityChecks: {
          orderBy: { inspectedAt: 'desc' },
        },
      },
    });

    if (!order) throw new NotFoundException(`سفارش تولید با شناسه ${id} یافت نشد`);
    return order;
  }
}
