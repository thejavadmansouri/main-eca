import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { randomInt } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SmsSender } from '../sms/sms-sender';
import { AfterSalesService } from '../crm/after-sales.service';
import { SubmitSatisfactionDto } from '../crm/dto/after-sales.dto';
import {
  jalaliYearOf,
  nextTicketNumber,
  ticketPrefix,
} from '../common/ticket-number';
import { notifyTicketAssignee } from '../common/ticket-notifications';
import {
  SendOtpDto,
  LoginOtpDto,
  LoginPasswordDto,
  EstimateCuttingOrderDto,
  CreateClientTicketDto,
  ReplyClientTicketDto,
} from './dto/client-portal.dto';

@Injectable()
export class ClientPortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    @Optional() private readonly smsSender?: SmsSender,
    @Optional() private readonly afterSales?: AfterSalesService,
  ) {}

  /** نرمال‌سازی شماره موبایل (تبدیل به 09xxxxxxxx) */
  private normalizePhone(raw: string): string {
    let p = raw.replace(/\D/g, '');
    if (p.startsWith('98')) p = '0' + p.substring(2);
    if (p.length === 10 && p.startsWith('9')) p = '0' + p;
    return p;
  }

  private async findCustomerByPhone(phone: string) {
    const normalized = this.normalizePhone(phone);
    if (normalized.length < 10) return null;
    const customer = await this.prisma.customer.findFirst({
      where: {
        phones: {
          some: {
            phone: { contains: normalized.slice(-10) },
          },
        },
      },
      include: {
        loyaltyTier: true,
      },
    });
    return customer;
  }

  // ───────────────────────── ارسال کد پیامکی (OTP) ─────────────────────────
  async sendOtp(dto: SendOtpDto) {
    const rawPhone = dto.phone || dto.mobile || '';
    const customer = await this.findCustomerByPhone(rawPhone);
    if (!customer) {
      throw new NotFoundException('شماره موبایل وارد شده در سامانه مشتریان ثبت نشده است.');
    }
    if (!customer.portalCanLogin) {
      throw new UnauthorizedException('دسترسی به پرتال سلف‌سرویس برای حساب شما غیرفعال شده است.');
    }

    // تولید کد ۵ رقمی (برای محیط تست یا پیامک واقعی)
    const code = randomInt(10000, 100000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // ۵ دقیقه اعتبار

    await this.prisma.customer.update({
      where: { id: customer.id },
      data: {
        portalOtpCode: code,
        portalOtpExpiresAt: expiresAt,
      },
    });

    if (!this.smsSender) {
      throw new BadRequestException('سرویس پیامک برای ارسال کد تایید در دسترس نیست.');
    }
    const sent = await this.smsSender.sendOtp(rawPhone, code, true);
    if (!sent.ok) {
      throw new BadRequestException(
        sent.detail === 'NO_LIVE_PROVIDER'
          ? 'درگاه پیامک فعال یا پیکربندی نشده است؛ لطفاً از ورود با رمز عبور استفاده کنید.'
          : `ارسال پیامک کد تایید ناموفق بود (${sent.detail || 'خطای درگاه'}).`,
      );
    }

    return {
      success: true,
      message: 'کد تایید یکبارمصرف از طریق پیامک ارسال شد.',
      expiresInSeconds: 300,
    };
  }

  // ───────────────────────── ورود با OTP ─────────────────────────
  async loginOtp(dto: LoginOtpDto) {
    const rawPhone = dto.phone || dto.mobile || '';
    const customer = await this.findCustomerByPhone(rawPhone);
    if (!customer) throw new NotFoundException('مشتری یافت نشد.');
    if (!customer.portalCanLogin) {
      throw new UnauthorizedException('دسترسی به پرتال سلف‌سرویس برای حساب شما غیرفعال شده است.');
    }

    const submittedCode = dto.code?.trim();
    if (!submittedCode) {
      throw new BadRequestException('کد تایید را وارد کنید.');
    }

    if (!customer.portalOtpCode || !customer.portalOtpExpiresAt) {
      throw new BadRequestException('ابتدا درخواست ارسال کد پیامکی را ثبت فرمایید.');
    }

    if (new Date() > customer.portalOtpExpiresAt) {
      throw new BadRequestException('کد تایید منقضی شده است. لطفاً مجدداً درخواست ارسال کد دهید.');
    }

    if (customer.portalOtpCode !== submittedCode) {
      throw new UnauthorizedException('کد تایید وارد شده نادرست است.');
    }

    // پاک کردن کد مصرف‌شده
    await this.prisma.customer.update({
      where: { id: customer.id },
      data: { portalOtpCode: null, portalOtpExpiresAt: null },
    });

    return this.generatePortalAuthResponse(customer);
  }

  // ───────────────────────── ورود با رمز عبور ثابت ─────────────────────────
  async loginPassword(dto: LoginPasswordDto) {
    const rawPhone = dto.phone || dto.mobile || '';
    const customer = await this.findCustomerByPhone(rawPhone);
    if (!customer) throw new NotFoundException('مشتری با این شماره موبایل یافت نشد.');
    if (!customer.portalCanLogin) {
      throw new UnauthorizedException('دسترسی به پرتال سلف‌سرویس برای حساب شما غیرفعال شده است.');
    }

    if (!customer.portalPassword) {
      throw new BadRequestException('برای حساب شما رمز عبور ثابت تعیین نشده است؛ لطفاً با کد یکبارمصرف پیامکی (OTP) وارد شوید.');
    }

    let isMatch = false;
    if (customer.portalPassword.startsWith('$argon2')) {
      try {
        isMatch = await argon2.verify(customer.portalPassword, dto.password);
      } catch {
        isMatch = false;
      }
    } else if (customer.portalPassword.startsWith('$2')) {
      const bcrypt = require('bcrypt');
      isMatch = await bcrypt.compare(dto.password, customer.portalPassword);
      if (isMatch) {
        const newHash = await argon2.hash(dto.password);
        await this.prisma.customer.update({
          where: { id: customer.id },
          data: { portalPassword: newHash },
        });
      }
    }

    if (!isMatch) {
      throw new UnauthorizedException('رمز عبور وارد شده نادرست است.');
    }

    return this.generatePortalAuthResponse(customer);
  }

  private async generatePortalAuthResponse(customer: any) {
    const payload = {
      sub: customer.id,
      typ: 'customer',
      customerName: `${customer.firstName} ${customer.lastName || ''}`.trim(),
    };

    const token = await this.jwtService.signAsync(payload, { expiresIn: '30d' });

    return {
      token,
      customer: {
        id: customer.id,
        name: `${customer.firstName} ${customer.lastName || ''}`.trim(),
        creditLimit: customer.creditLimit,
        creditDays: customer.creditDays,
        loyaltyTier: customer.loyaltyTier,
        loyaltyPoints: customer.loyaltyPoints,
      },
    };
  }

  // ───────────────────────── داشبورد مشتری (Me) ─────────────────────────
  async getDashboardData(customerId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      include: {
        loyaltyTier: true,
        walletTransactions: {
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
    });
    if (!customer) throw new NotFoundException('مشتری یافت نشد.');

    // تنظیمات باشگاه
    const settings = await this.prisma.customerClubSettings.findUnique({ where: { id: 'singleton' } });
    const pointRate = settings?.pointToRialRate || 1000;
    const walletBalanceRials = customer.loyaltyPoints * pointRate;

    // خلاصه مالی صورتحساب
    const ledgerAgg = await this.prisma.customerLedger.aggregate({
      where: { customerId },
      _sum: { amount: true },
    });
    const currentBalance = ledgerAgg._sum?.amount || 0; // مثبت = بدهکار، منفی = بستانکار

    // سفارشات چوب (۱۰ سفارش اخیر برای نمایش + شمارش دقیق سفارش‌های فعال کل تاریخچه)
    const orders = await this.prisma.productionOrder.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: {
        cuttingListItems: true,
      },
    });
    const activeOrdersCount =
      typeof (this.prisma.productionOrder as any).count === 'function'
        ? await (this.prisma.productionOrder as any).count({
            where: { customerId, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
          })
        : orders.filter(
            (o) => o.status !== 'COMPLETED' && o.status !== 'CANCELLED',
          ).length;

    // تیکت‌های پشتیبانی فعال
    const openTicketsCount = await this.prisma.customerTicket.count({
      where: { customerId, status: { not: 'CLOSED' } },
    });

    const orderIds = orders.map((o) => o.id);
    const satisfactionRows =
      orderIds.length > 0 &&
      typeof (this.prisma as any).afterSalesFollowUp?.findMany === 'function'
        ? await this.prisma.afterSalesFollowUp.findMany({
            where: {
              customerId,
              productionOrderId: { in: orderIds },
              type: 'POST_INSTALL_SATISFACTION',
            },
            orderBy: { createdAt: 'desc' },
            select: {
              productionOrderId: true,
              status: true,
              satisfactionScore: true,
              feedbackComment: true,
              completedAt: true,
            },
          })
        : [];
    const upcomingAppointments = await this.prisma.appointment.findMany({
      where: {
        customerId,
        startTime: { gte: new Date() },
        status: { in: ['SCHEDULED', 'CONFIRMED'] },
      },
      orderBy: { startTime: 'asc' },
      take: 10,
      select: { id: true, startTime: true, endTime: true, type: { select: { title: true } } },
    });
    const satisfactionByOrderId: Record<string, any> = {};
    for (const row of satisfactionRows) {
      if (row.productionOrderId && !satisfactionByOrderId[row.productionOrderId]) {
        satisfactionByOrderId[row.productionOrderId] = row;
      }
    }

    return {
      customer: {
        id: customer.id,
        name: `${customer.firstName} ${customer.lastName || ''}`.trim(),
        creditLimit: customer.creditLimit,
        creditDays: customer.creditDays,
        loyaltyTier: customer.loyaltyTier,
        loyaltyPoints: customer.loyaltyPoints,
        clubStatus: customer.clubStatus,
        clubJoinedAt: customer.clubJoinedAt,
        lastSatisfactionScore: customer.lastSatisfactionScore,
        walletBalanceRials,
        currentBalance,
      },
      activeOrdersCount,
      openTicketsCount,
      upcomingAppointments,
      satisfactionByOrderId,
      recentOrders: orders.map((o) => ({
        id: o.id,
        code: o.code,
        projectTitle: o.projectTitle,
        currentStage: o.currentStage,
        progressPercent: o.progressPercent,
        status: o.status,
        trackingToken: o.trackingToken,
        createdAt: o.createdAt,
        satisfaction: satisfactionByOrderId[o.id] ?? null,
      })),
      walletTransactions: customer.walletTransactions,
    };
  }

  // ───────────────────────── صورتحساب مالی زنده مشتری ─────────────────────────
  async getStatement(customerId: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw new NotFoundException('مشتری یافت نشد.');

    const rows = await this.prisma.customerLedger.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const invoices = await this.prisma.saleInvoice.findMany({
      where: { customerId, status: { not: 'CANCELLED' } },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    const receipts = await this.prisma.receipt.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    const ledgerAgg = await this.prisma.customerLedger.aggregate({
      where: { customerId },
      _sum: { amount: true },
    });
    const currentBalance = ledgerAgg._sum?.amount || 0;

    // جمع کل خرید از تمامی فاکتورهای باطل‌نشده (نه فقط ۲۰ مورد اخیر)
    let totalPurchases: number;
    if (typeof (this.prisma.saleInvoice as any).aggregate === 'function') {
      const invAgg = await (this.prisma.saleInvoice as any).aggregate({
        where: { customerId, status: { not: 'CANCELLED' } },
        _sum: { total: true },
      });
      totalPurchases = Number(invAgg?._sum?.total ?? 0);
    } else {
      totalPurchases = invoices.reduce((acc, inv) => acc + (inv.total || 0), 0);
    }

    // جمع پرداخت‌های تحقق‌یافته (نقد/کارت و چک‌های وصول‌شده یا خرج‌شده؛ چک در جریان و برگشتی لحاظ نمی‌شود)
    let totalPayments = 0;
    const hasSplitPaymentModels =
      typeof (this.prisma as any).receiptPayment?.aggregate === 'function' ||
      typeof (this.prisma as any).payment?.aggregate === 'function' ||
      typeof (this.prisma.receipt as any).aggregate === 'function';

    if (hasSplitPaymentModels) {
      if (typeof (this.prisma as any).receiptPayment?.aggregate === 'function') {
        const rpAgg = await (this.prisma as any).receiptPayment.aggregate({
          where: {
            receipt: { customerId },
            OR: [
              { method: { in: ['CASH', 'CARD'] } },
              { cheque: { status: { in: ['CASHED', 'PASSED'] } } },
            ],
          },
          _sum: { amount: true },
        });
        totalPayments += Number(rpAgg?._sum?.amount ?? 0);
      }
      if (typeof (this.prisma as any).payment?.aggregate === 'function') {
        const payAgg = await (this.prisma as any).payment.aggregate({
          where: {
            invoice: { customerId, status: { not: 'CANCELLED' } },
            OR: [
              { method: { in: ['CASH', 'CARD'] } },
              { cheque: { status: { in: ['CASHED', 'PASSED'] } } },
            ],
          },
          _sum: { amount: true },
        });
        totalPayments += Number(payAgg?._sum?.amount ?? 0);
      }
      if (typeof (this.prisma.receipt as any).aggregate === 'function') {
        const legacyRecAgg = await (this.prisma.receipt as any).aggregate({
          where: {
            customerId,
            method: { in: ['CASH', 'CARD'] },
            payments: { none: {} },
          },
          _sum: { amount: true },
        });
        totalPayments += Number(legacyRecAgg?._sum?.amount ?? 0);
      }
    } else {
      totalPayments = receipts.reduce((acc, rec) => acc + (rec.amount || 0), 0);
    }

    const pendingChequesWhere = {
      OR: [
        { payment: { invoice: { customerId } } },
        { receiptPayment: { receipt: { customerId } } },
        { customerId, chequeType: 'RECEIVABLE' as const },
      ],
      status: { in: ['IN_HAND' as const, 'DEPOSITED' as const] },
    };

    const pendingChequesRaw = await this.prisma.cheque.findMany({
      where: pendingChequesWhere,
      include: {
        payment: { select: { amount: true } },
        receiptPayment: { select: { amount: true } },
      },
      orderBy: { dueDate: 'asc' },
      take: 20,
    });

    const pendingChequesCount =
      typeof (this.prisma.cheque as any).count === 'function'
        ? await (this.prisma.cheque as any).count({ where: pendingChequesWhere })
        : pendingChequesRaw.length;

    const pendingCheques = pendingChequesRaw.map((ch) => ({
      id: ch.id,
      number: ch.number,
      sayadId: ch.sayadId,
      amount: ch.amount || ch.payment?.amount || ch.receiptPayment?.amount || 0,
      bankName: ch.bankName || 'نامشخص',
      dueDate: ch.dueDate,
      status: ch.status,
    }));

    return {
      currentBalance,
      creditLimit: customer.creditLimit,
      creditDays: customer.creditDays,
      totalPurchases,
      totalPayments,
      pendingChequesCount,
      pendingCheques,
      rows,
      invoices,
      receipts,
    };
  }

  // ───────────────────────── ماشین‌حساب تخمین قیمت و شیت برش برای B2B ─────────────────────────
  async estimateCuttingOrder(dto: EstimateCuttingOrderDto, customerId?: string) {
    const { sheetPriceRials: SHEET_PRICE, cutPricePerSheet: CUTTING_FEE, pvcPricePerMeter: PVC_FEE } = dto;
    if (SHEET_PRICE == null || CUTTING_FEE == null || PVC_FEE == null
      || [SHEET_PRICE, CUTTING_FEE, PVC_FEE].some(v => !Number.isFinite(v) || v < 0)) {
      throw new BadRequestException('برای برآورد، نرخ ورق، برش و نوار را مشخص کنید.');
    }
    let customerTierDiscount = 0;
    if (customerId) {
      const c = await this.prisma.customer.findUnique({
        where: { id: customerId },
        include: { loyaltyTier: true },
      });
      if (c?.loyaltyTier) {
        customerTierDiscount = c.loyaltyTier.discountPercent || 0;
      }
    }

    const itemsList = dto.parts || dto.items || [];
    let totalAreaSqM = 0;
    let totalPvcMeters = 0;
    let totalParts = 0;

    // ۱. استعلام پرتی‌های قابل مصرف و آزاد موجود در انبار
    const availableOffcuts = await this.prisma.woodOffcut.findMany({
      where: { status: 'AVAILABLE' },
      orderBy: { areaSqM: 'asc' },
    });
    const usedOffcutIds = new Set<string>();
    let partsFromOffcutsCount = 0;
    let offcutSavingsRials = 0;
    let uncoveredAreaSqM = 0;
    const partsAllocationDetails: any[] = [];

    for (const item of itemsList) {
      const qty = item.quantity || 1;
      const len = item.length || item.lengthMm || 0;
      const wid = item.width || item.widthMm || 0;
      totalParts += qty;
      const area = (len * wid) / 1000000;
      totalAreaSqM += area * qty;

      let edgeMetersPerPart = 0;
      if (item.pvcEdgesCount !== undefined && item.pvcEdgesCount > 0) {
        if (item.pvcEdgesCount === 4) {
          edgeMetersPerPart = (2 * (len + wid)) / 1000;
        } else if (item.pvcEdgesCount === 1) {
          edgeMetersPerPart = len / 1000;
        } else if (item.pvcEdgesCount === 2) {
          edgeMetersPerPart = (2 * len) / 1000;
        } else if (item.pvcEdgesCount === 3) {
          edgeMetersPerPart = (2 * len + wid) / 1000;
        }
      } else {
        if (item.edgeL1 && item.edgeL1 !== '-') edgeMetersPerPart += (len / 1000);
        if (item.edgeL2 && item.edgeL2 !== '-') edgeMetersPerPart += (len / 1000);
        if (item.edgeW1 && item.edgeW1 !== '-') edgeMetersPerPart += (wid / 1000);
        if (item.edgeW2 && item.edgeW2 !== '-') edgeMetersPerPart += (wid / 1000);
      }

      totalPvcMeters += edgeMetersPerPart * qty;

      // تطبیق با پرتی‌های انبار
      for (let i = 0; i < qty; i++) {
        let matched: any = null;
        for (const off of availableOffcuts) {
          if (usedOffcutIds.has(off.id)) continue;
          const fits = (off.lengthMm >= len && off.widthMm >= wid) || (off.lengthMm >= wid && off.widthMm >= len);
          if (fits) {
            matched = off;
            usedOffcutIds.add(off.id);
            break;
          }
        }

        if (matched) {
          partsFromOffcutsCount++;
          const saving = matched.estimatedValue || Math.round((area * SHEET_PRICE) / 3.416);
          offcutSavingsRials += saving;
          partsAllocationDetails.push({
            partName: item.partName || (item as any).name || `قطعه ${len}×${wid}`,
            source: 'OFFCUT',
            ...(customerId
              ? {
                  offcutBarcode: matched.barcode,
                  shelfLocation: matched.shelfLocation,
                }
              : {}),
            savingRials: saving,
          });
        } else {
          uncoveredAreaSqM += area;
          partsAllocationDetails.push({
            partName: item.partName || (item as any).name || `قطعه ${len}×${wid}`,
            source: 'NEW_SHEET',
          });
        }
      }
    }

    // برآورد تعداد شیت (ورق استاندارد با کسر مساحت تأمین‌شده از پرتی‌ها)
    const effectiveSheetArea = 3.0;
    const estimatedSheets = Math.ceil(uncoveredAreaSqM / effectiveSheetArea) || (totalParts > partsFromOffcutsCount ? 1 : 0);

    // تعرفه‌های خدمات و مواد اولیه (ریال)

    const rawMaterialCost = estimatedSheets * SHEET_PRICE;
    const baseServicesCost = (estimatedSheets * CUTTING_FEE) + (totalPvcMeters * PVC_FEE);

    // اعمال تخفیف رده وفاداری مشتری روی خدمات کارگاهی
    const loyaltyDiscountAmount = Math.round((baseServicesCost * customerTierDiscount) / 100);
    const finalServicesCost = baseServicesCost - loyaltyDiscountAmount;
    const totalEstimate = rawMaterialCost + finalServicesCost;

    return {
      totalParts,
      totalAreaSqM: Number(totalAreaSqM.toFixed(2)),
      totalPvcMeters: Number(totalPvcMeters.toFixed(1)),
      estimatedSheets,
      partsFromOffcutsCount,
      offcutSavingsRials,
      partsAllocationDetails,
      costs: {
        rawMaterialCost,
        baseServicesCost,
        customerTierDiscountPercent: customerTierDiscount,
        loyaltyDiscountAmount,
        offcutSavingsRials,
        finalServicesCost,
        totalEstimate,
      },
    };
  }

  // ───────────────────────── تیکت‌های پشتیبانی مشتری ─────────────────────────
  async getClientTickets(customerId: string) {
    return this.prisma.customerTicket.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
      include: {
        // یادداشت داخلی کارشناسان هرگز نباید به پرتال مشتری برسد.
        messages: {
          where: { isInternal: false },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async createClientTicket(customerId: string, dto: CreateClientTicketDto) {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw new NotFoundException('مشتری یافت نشد.');

    // شماره‌گذاری امن: بزرگ‌ترین شمارهٔ همان سال + ۱، با تلاش دوباره در تداخل.
    const year = jalaliYearOf();
    const prefix = ticketPrefix(year);
    let ticketNumber = prefix + '0001';

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const existing = await this.prisma.customerTicket.findMany({
        where: { ticketNumber: { startsWith: prefix } },
        select: { ticketNumber: true },
      });
      ticketNumber = nextTicketNumber(
        existing.map((row) => row.ticketNumber),
        year,
      );

      try {
        return await this.prisma.customerTicket.create({
          data: {
            ticketNumber,
            customerId,
            orderId: dto.orderId || null,
            subject: dto.subject,
            priority: 'NORMAL',
            status: 'OPEN',
            warrantyCovered: dto.warrantyCovered || false,
            messages: {
              create: {
                senderType: 'CLIENT',
                senderName: `${customer.firstName} ${customer.lastName || ''}`.trim(),
                message: dto.message,
                photos: dto.photos || [],
                isInternal: false,
              },
            },
          },
          include: { messages: true },
        });
      } catch (error) {
        if ((error as { code?: string })?.code === 'P2002') continue;
        throw error;
      }
    }

    throw new BadRequestException(
      'شماره‌گذاری تیکت با ترافیک هم‌زمان برخورد کرد؛ لطفاً دوباره تلاش کنید.',
    );
  }

  /**
   * پاسخ مشتری به تیکت خودش.
   *
   * فقط تیکتی که به همان مشتری تعلق دارد قابل پاسخ است؛ در غیر این صورت ۴۰۴
   * برمی‌گردد تا وجود تیکتِ دیگران لو نرود. پاسخ مشتری تیکت را دوباره باز
   * می‌کند (وضعیت → IN_PROGRESS) و مهرهای پایان را پاک می‌کند.
   */
  async replyClientTicket(
    customerId: string,
    ticketId: string,
    dto: ReplyClientTicketDto,
  ) {
    const message = dto.message?.trim();
    if (!message) {
      throw new BadRequestException('متن پاسخ را وارد کنید.');
    }

    const ticket = await this.prisma.customerTicket.findFirst({
      where: { id: ticketId, customerId },
      select: {
        id: true,
        status: true,
        ticketNumber: true,
        subject: true,
        assignedUserId: true,
      },
    });
    if (!ticket) throw new NotFoundException('تیکت پشتیبانی یافت نشد.');
    if (ticket.status === 'CLOSED') {
      throw new BadRequestException(
        'این تیکت بسته شده است؛ لطفاً تیکت جدیدی ثبت کنید.',
      );
    }

    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { firstName: true, lastName: true },
    });

    const [msg] = await this.prisma.$transaction([
      this.prisma.customerTicketMessage.create({
        data: {
          ticketId,
          senderType: 'CLIENT',
          senderName: `${customer?.firstName ?? 'مشتری'} ${
            customer?.lastName ?? ''
          }`.trim(),
          message,
          photos: dto.photos || [],
          isInternal: false,
        },
      }),
      this.prisma.customerTicket.update({
        where: { id: ticketId },
        data: { status: 'IN_PROGRESS', resolvedAt: null, closedAt: null },
      }),
    ]);

    await notifyTicketAssignee(this.prisma, {
      recipientId: ticket.assignedUserId,
      ticketNumber: ticket.ticketNumber,
      subject: ticket.subject,
      title: 'پاسخ جدید مشتری در تیکت',
    });

    return msg;
  }

  async submitOrderSatisfaction(
    customerId: string,
    orderId: string,
    dto: SubmitSatisfactionDto,
  ) {
    if (!this.afterSales) {
      throw new BadRequestException('سرویس ثبت رضایت در حال حاضر فعال نیست.');
    }
    return this.afterSales.submitPortalSatisfaction(customerId, orderId, dto);
  }
}
