import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { Prisma, PhoneKind } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { normalizePersian } from '../engine/utils/persian-normalize';
import { normalizePhone, phoneKind } from '../common/phone.util';
import { LedgerService } from './ledger.service';
import { CustomerCategoriesService } from './customer-categories.service';
import { CreateCustomerDto, CustomerPhoneDto } from './dto/customer.dto';

/*
 * شکلِ ورودی از خودِ DTOها می‌آید. تعریفِ موازی یعنی چیزی که ValidationPipe
 * می‌بیند با چیزی که سرویس انتظار دارد می‌توانند از هم جدا بیفتند.
 */
export type CustomerPhoneInput = CustomerPhoneDto;
export type CustomerInput = CreateCustomerDto;

/** مرتب‌سازی فهرست مشتریان. `due*` روی مانده‌ی دفتر کار می‌کند. */
export type CustomerSort = 'name' | 'newest' | 'dueDesc' | 'dueAsc';

/** بخش‌های مشتری در Contacts Hub — منطبق با تب‌های پنل مدیریت. */
export type CustomerSegment = 'RETAIL' | 'WHOLESALE';

const CUSTOMER_SORTS: readonly CustomerSort[] = [
  'name',
  'newest',
  'dueDesc',
  'dueAsc',
];

const WHOLESALE_KEYWORDS = ['عمده', 'همکار', 'VIP', 'سازندگان'] as const;
const WHOLESALE_CREDIT_THRESHOLD = 500_000_000;

@Injectable()
export class CustomersService {
  constructor(
    private prisma: PrismaService,
    private ledger: LedgerService,
    private categories: CustomerCategoriesService,
    @Optional() private realtime?: EventsGateway,
  ) {}

  private announce<T>(customerId: string, result: T): T {
    this.realtime?.broadcast({ type: 'customer.changed', customerId });
    return result;
  }

  /** نام کاملِ نرمال‌شده برای جست‌وجو — «محمّد رضایی» و «محمد رضائی» یکی شوند. */
  private buildSearchName(firstName: string, lastName?: string | null): string {
    return normalizePersian(`${firstName} ${lastName ?? ''}`).trim();
  }

  /** شرط Prisma برای تشخیص مشتریان عمده و همکار. */
  private wholesaleWhere(): Prisma.CustomerWhereInput {
    return {
      OR: [
        ...WHOLESALE_KEYWORDS.map((kw) => ({
          category: { name: { contains: kw, mode: 'insensitive' as const } },
        })),
        { creditLimit: { gte: WHOLESALE_CREDIT_THRESHOLD } },
      ],
    };
  }

  /** شرط Prisma برای تشخیص مشتریان عادی (غیرعمده). */
  private retailWhere(): Prisma.CustomerWhereInput {
    return {
      NOT: this.wholesaleWhere(),
    };
  }

  /** تشخیص هم‌تراز با شرط پایگاه‌داده برای آمارگیر Contacts Hub. */
  private isWholesaleCustomer(c: {
    creditLimit?: number | null;
    category?: { name: string } | null;
  }): boolean {
    const catName = (c.category?.name ?? '').toLowerCase();
    return (
      WHOLESALE_KEYWORDS.some((kw) => catName.includes(kw.toLowerCase())) ||
      (c.creditLimit ?? 0) >= WHOLESALE_CREDIT_THRESHOLD
    );
  }

  /**
   * جست‌وجوی مشتری برای صفحه‌ی فروش.
   * روی نام، فامیل، کد ملی و شماره تلفن کار می‌کند. اگر ورودی شبیه شماره باشد، پیش از
   * جست‌وجو نرمال می‌شود تا «۰۹۱۲…» و «+98912…» هم پیدا شوند.
   *
   * `sortBy` روی مانده‌ی دفتر (`SUM(amount)`) کار می‌کند. چون مانده ستونی در
   * خودِ Customer نیست، مرتب‌سازیِ بر اساس بدهی در حافظه انجام می‌شود: اول همه‌ی
   * idهای منطبق گرفته می‌شود، مانده‌شان با یک groupByِ ایندکس‌شده روی
   * `customerLedger.customerId` می‌آید، و بعد صفحه بریده می‌شود. تعداد مشتری‌ها
   * در مقیاس این سیستم کم است؛ برایِ جدولِ ۱۰۰هزار ردیفی دفتر، ستون کشِ مانده
   * راه‌حلِ درست است (همان چیزی که در گزارش سرعت هم گفته شد).
   */
  async search(
    q?: string,
    page = 1,
    pageSize = 50,
    sortBy: CustomerSort = 'name',
    categoryId?: string,
    /**
     * فقط کسانی که مانده‌ی بدهی دارند.
     *
     * مانده ستونی روی `Customer` نیست، پس این فیلتر همان مسیرِ «مرتب‌سازی بر
     * اساس بدهی» را لازم دارد: اول مانده‌ی همه‌ی منطبق‌ها، بعد فیلتر، بعد صفحه.
     */
    onlyDebtors = false,
    segment?: CustomerSegment,
  ) {
    const sort = (CUSTOMER_SORTS as readonly string[]).includes(sortBy)
      ? sortBy
      : 'name';

    const where: Prisma.CustomerWhereInput = {
      isActive: true,
      ...(categoryId ? { categoryId } : {}),
    };

    const andFilters: Prisma.CustomerWhereInput[] = [];

    if (segment === 'WHOLESALE') {
      andFilters.push(this.wholesaleWhere());
    } else if (segment === 'RETAIL') {
      andFilters.push(this.retailWhere());
    }

    if (q?.trim()) {
      const trimmed = q.trim();
      const normalizedName = normalizePersian(trimmed);
      const normalizedPhone = normalizePhone(trimmed);
      const digits = normalizePersian(trimmed).replace(/\D/g, '');

      const phoneCandidates = new Set<string>();
      if (normalizedPhone) phoneCandidates.add(normalizedPhone);
      if (digits) {
        phoneCandidates.add(digits);
        if (digits.startsWith('989') && digits.length >= 4) {
          phoneCandidates.add('0' + digits.slice(2));
        } else if (digits.startsWith('00989') && digits.length >= 6) {
          phoneCandidates.add('0' + digits.slice(4));
        }
      }

      const phoneQueries: Prisma.CustomerWhereInput[] = Array.from(phoneCandidates).map(
        (p) => ({ phones: { some: { phone: { contains: p } } } }),
      );

      andFilters.push({
        OR: [
          { searchName: { contains: normalizedName } },
          { firstName: { contains: trimmed, mode: 'insensitive' } },
          { lastName: { contains: trimmed, mode: 'insensitive' } },
          { nationalId: { contains: digits || trimmed } },
          ...phoneQueries,
        ],
      });
    }

    if (andFilters.length > 0) {
      where.AND = andFilters;
    }

    const total = await this.prisma.customer.count({ where });

    /*
     * مرتب‌سازی بر اساس مانده: کلِ مجموعه‌ی منطبق مرتب می‌شود و بعد صفحه بریده
     * می‌شود — وگرنه ترتیبِ صفحه‌ها درست از آب درنمی‌آمد. هم‌نام‌ها با نام
     * کامل از هم جدا می‌شوند تا ترتیبِ صفحه‌ها ثابت بماند.
     */
    // فیلترِ بدهکار هم مثل مرتب‌سازیِ بدهی، پیش از صفحه‌بندی به مانده نیاز دارد.
    if (sort === 'dueDesc' || sort === 'dueAsc' || onlyDebtors) {
      const matched = await this.prisma.customer.findMany({
        where,
        select: { id: true, firstName: true, lastName: true },
      });

      const groups = matched.length
        ? await this.prisma.customerLedger.groupBy({
            by: ['customerId'],
            where: { customerId: { in: matched.map((m) => m.id) } },
            _sum: { amount: true },
          })
        : [];
      const balances = new Map(
        groups.map((g) => [g.customerId, g._sum.amount ?? 0]),
      );

      const ordered = matched
        .map((m) => ({
          id: m.id,
          due: balances.get(m.id) ?? 0,
          fullName: [m.firstName, m.lastName].filter(Boolean).join(' '),
        }))
        .filter((o) => (onlyDebtors ? o.due > 0 : true))
        .sort((a, b) => {
          // وقتی فقط فیلترِ بدهکار روشن است و ترتیبِ خواسته‌شده بدهی نیست،
          // همان ترتیبِ الفبایی حفظ می‌شود.
          if (sort === 'dueDesc') {
            return b.due - a.due || a.fullName.localeCompare(b.fullName, 'fa');
          }
          if (sort === 'dueAsc') {
            return a.due - b.due || a.fullName.localeCompare(b.fullName, 'fa');
          }
          return a.fullName.localeCompare(b.fullName, 'fa');
        });

      // با فیلترِ بدهکار، «کل» دیگر شمارشِ کوئری نیست — تعدادِ بعد از فیلتر است،
      // وگرنه صفحه‌بندی صفحه‌های خالی می‌سازد.
      const matchedTotal = onlyDebtors ? ordered.length : total;

      const slice = ordered.slice((page - 1) * pageSize, page * pageSize);
      const customers = slice.length
        ? await this.prisma.customer.findMany({
            where: { id: { in: slice.map((s) => s.id) } },
            include: {
              phones: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
              category: true,
            },
          })
        : [];
      const byId = new Map(customers.map((c) => [c.id, c]));

      return {
        data: slice
          .map((s) => byId.get(s.id))
          .filter((c): c is NonNullable<typeof c> => !!c)
          .map((c) => ({
            ...this.withFullName(c),
            summary: { totalDue: balances.get(c.id) ?? 0 },
          })),
        meta: this.meta(matchedTotal, page, pageSize),
      };
    }

    const orderBy =
      sort === 'newest'
        ? { createdAt: 'desc' as const }
        : [{ lastName: 'asc' as const }, { firstName: 'asc' as const }];

    const data = await this.prisma.customer.findMany({
      where,
      include: {
        phones: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
        category: true,
      },
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    /*
     * مانده‌ی مشتری‌های همین صفحه — یک groupBy با `customerId in (...)` که از
     * ایندکس `[customerId, createdAt]` استفاده می‌کند، نه یک کوئری به‌ازای هر
     * مشتری. عددِ ستون «بدهی» از همین‌جا می‌آید.
     */
    const pageIds = data.map((c) => c.id);
    const groups = pageIds.length
      ? await this.prisma.customerLedger.groupBy({
          by: ['customerId'],
          where: { customerId: { in: pageIds } },
          _sum: { amount: true },
        })
      : [];
    const balances = new Map(
      groups.map((g) => [g.customerId, g._sum.amount ?? 0]),
    );

    return {
      data: data.map((c) => ({
        ...this.withFullName(c),
        summary: { totalDue: balances.get(c.id) ?? 0 },
      })),
      meta: this.meta(total, page, pageSize),
    };
  }

  /** آمار کل مشتریان فعال برای کارت‌های KPI بالای Contacts Hub (بدون محدودیت صفحه). */
  async hubStats() {
    const all = await this.prisma.customer.findMany({
      where: { isActive: true },
      select: {
        id: true,
        creditLimit: true,
        category: { select: { name: true } },
      },
    });

    const groups = all.length
      ? await this.prisma.customerLedger.groupBy({
          by: ['customerId'],
          where: { customerId: { in: all.map((c) => c.id) } },
          _sum: { amount: true },
        })
      : [];
    const balances = new Map(
      groups.map((g) => [g.customerId, g._sum.amount ?? 0]),
    );

    let retailCount = 0;
    let retailDebt = 0;
    let retailDebtorCount = 0;
    let wholesaleCount = 0;
    let wholesaleDebt = 0;
    let wholesaleDebtorCount = 0;
    let wholesaleCredit = 0;

    for (const c of all) {
      const due = balances.get(c.id) ?? 0;
      const positiveDebt = due > 0 ? due : 0;

      if (this.isWholesaleCustomer(c)) {
        wholesaleCount += 1;
        wholesaleDebt += positiveDebt;
        if (positiveDebt > 0) wholesaleDebtorCount += 1;
        wholesaleCredit += c.creditLimit ?? 0;
      } else {
        retailCount += 1;
        retailDebt += positiveDebt;
        if (positiveDebt > 0) retailDebtorCount += 1;
      }
    }

    return {
      retailCount,
      retailDebt,
      retailDebtorCount,
      wholesaleCount,
      wholesaleDebt,
      wholesaleDebtorCount,
      wholesaleCredit,
      totalActiveCount: all.length,
    };
  }

  /** پروفایل مشتری + خلاصه‌ی حساب. مبنای فاز ۶. */
  async findOne(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        category: true,
        phones: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
        productionOrders: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            code: true,
            projectTitle: true,
            projectOrigin: true,
            customerId: true,
            referrerId: true,
            status: true,
            intakeStage: true,
            isProforma: true,
            quoteValidUntil: true,
            currentStage: true,
            progressPercent: true,
            salePrice: true,
            depositRequired: true,
            totalCost: true,
            createdAt: true,
            referrer: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
        referredOrders: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            code: true,
            projectTitle: true,
            projectOrigin: true,
            customerId: true,
            referrerId: true,
            status: true,
            intakeStage: true,
            isProforma: true,
            quoteValidUntil: true,
            currentStage: true,
            progressPercent: true,
            salePrice: true,
            depositRequired: true,
            totalCost: true,
            createdAt: true,
            customer: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
        invoices: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            number: true,
            total: true,
            paidAmount: true,
            dueAmount: true,
            dueDate: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });

    if (!customer) {
      throw new NotFoundException({
        error: 'CUSTOMER_NOT_FOUND',
        message: 'مشتری پیدا نشد',
      });
    }

    /*
     * مانده از دفتر می‌آید، نه از جمعِ `dueAmount` فاکتورها.
     *
     * جمعِ فاکتورها مانده‌ی اول دوره، برگشتی و چک برگشتی را نمی‌بیند — یعنی
     * برای مشتریِ قدیمی عددِ کمتری نشان می‌داد. «مبلغ کل خرید» اما همچنان از
     * فاکتورهاست، چون واقعاً خاصیتِ فروش است نه حرکتِ حساب.
     */
    const [summary, purchased] = await Promise.all([
      this.ledger.summary(id),
      this.prisma.saleInvoice.aggregate({
        where: { customerId: id, status: { not: 'CANCELLED' } },
        _sum: { total: true },
      }),
    ]);

    return {
      ...this.withFullName(customer),
      productionOrders: customer.productionOrders.map((o) => ({
        ...o,
        totalCost: o.salePrice ?? o.totalCost,
      })),
      referredOrders: customer.referredOrders.map((o) => ({
        ...o,
        totalCost: o.salePrice ?? o.totalCost,
      })),
      summary: {
        totalPurchased: purchased._sum.total ?? 0,
        ...summary,
      },
    };
  }

  /**
   * ساخت مشتری. فقط نام لازم است — شماره کاملاً اختیاری است، چون باید بشود
   * مشتری را با اسم و فامیل ثبت کرد.
   */
  async create(input: CustomerInput) {
    const firstName = input.firstName?.trim();

    if (!firstName) {
      throw new BadRequestException({
        error: 'NAME_REQUIRED',
        message: 'نام مشتری الزامی است',
      });
    }

    const phones = this.normalizePhones(input.phones);
    await this.assertPhonesFree(phones.map((p) => p.phone));

    // دسته باید موجود و فعال باشد — رشته‌ی آزاد دیگر پذیرفته نمی‌شود.
    const categoryId = input.categoryId
      ? (await this.categories.assertActive(input.categoryId)).id
      : null;

    try {
      const customer = await this.prisma.customer.create({
        data: {
          firstName,
          lastName: input.lastName?.trim() || null,
          searchName: this.buildSearchName(firstName, input.lastName),
          address: input.address?.trim() || null,
          nationalId: input.nationalId?.trim() || null,
          categoryId,
          note: input.note ?? null,
          smsOptOut: input.smsOptOut ?? false,
          creditLimit: input.creditLimit ?? 0,
          chequeRateBp: input.chequeRateBp ?? 0,
          ...(input.chequeRateMode
            ? { chequeRateMode: input.chequeRateMode }
            : {}),
          creditDays: input.creditDays ?? 0,
          phones: { create: phones },
        },
        include: { phones: true },
      });

      return this.announce(customer.id, this.withFullName(customer));
    } catch (err: any) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const phoneList = phones.map((p) => p.phone);
        const taken = await this.prisma.customerPhone.findFirst({
          where: { phone: { in: phoneList } },
          include: { customer: true },
        });
        if (taken) {
          throw new BadRequestException({
            error: 'PHONE_ALREADY_USED',
            phone: taken.phone,
            customerId: taken.customerId,
            customerName: [taken.customer.firstName, taken.customer.lastName]
              .filter(Boolean)
              .join(' '),
            message: 'این شماره قبلاً برای مشتری دیگری ثبت شده است',
          });
        }
      }
      throw err;
    }
  }

  /**
   * استعلام هویت شخص بر اساس شماره تلفن و نام (مرحله ORD-01).
   * بررسی تطابق قطعی شماره و تشابه نام بدون ادغام خودکار.
   */
  async lookupIdentity(phone?: string, name?: string) {
    let exactMatch: any = null;
    let normalizedPhone: string | null = null;

    if (phone?.trim()) {
      normalizedPhone = normalizePhone(phone);
      if (normalizedPhone) {
        const foundPhone = await this.prisma.customerPhone.findFirst({
          where: { phone: normalizedPhone },
          include: { customer: { include: { phones: true, category: true } } },
        });
        if (foundPhone?.customer) {
          exactMatch = {
            ...this.withFullName(foundPhone.customer),
            matchedPhone: foundPhone.phone,
          };
        }
      }
    }

    let similarCustomers: any[] = [];
    if (name?.trim()) {
      const normalizedName = normalizePersian(name);
      if (normalizedName.length >= 2) {
        const matches = await this.prisma.customer.findMany({
          where: {
            isActive: true,
            OR: [
              { searchName: { contains: normalizedName } },
              { firstName: { contains: name, mode: 'insensitive' } },
              { lastName: { contains: name, mode: 'insensitive' } },
            ],
            ...(exactMatch ? { id: { not: exactMatch.id } } : {}),
          },
          include: { phones: true, category: true },
          take: 5,
        });
        similarCustomers = matches.map((c) => this.withFullName(c));
      }
    }

    return {
      normalizedPhone,
      exactMatch,
      similarCustomers,
    };
  }

  async update(id: string, input: Partial<CustomerInput>) {
    const current = await this.prisma.customer.findUnique({ where: { id } });

    if (!current) {
      throw new NotFoundException({
        error: 'CUSTOMER_NOT_FOUND',
        message: 'مشتری پیدا نشد',
      });
    }

    const firstName = input.firstName?.trim() ?? current.firstName;
    const lastName =
      input.lastName !== undefined
        ? input.lastName?.trim() || null
        : current.lastName;

    // null یعنی «بدون دسته» — رشته‌ی خالی هم به null تبدیل می‌شود.
    let categoryId: string | null | undefined;
    if (input.categoryId !== undefined) {
      categoryId = input.categoryId
        ? (await this.categories.assertActive(input.categoryId)).id
        : null;
    }

    const updated = await this.prisma.customer.update({
      where: { id },
      data: {
        firstName,
        lastName,
        searchName: this.buildSearchName(firstName, lastName),
        ...(input.address !== undefined
          ? { address: input.address?.trim() || null }
          : {}),
        ...(input.nationalId !== undefined
          ? { nationalId: input.nationalId?.trim() || null }
          : {}),
        ...(categoryId !== undefined ? { categoryId } : {}),
        ...(input.note !== undefined ? { note: input.note } : {}),
        ...(input.smsOptOut !== undefined
          ? { smsOptOut: input.smsOptOut }
          : {}),
        ...(input.creditLimit !== undefined
          ? { creditLimit: input.creditLimit }
          : {}),
        ...(input.chequeRateBp !== undefined
          ? { chequeRateBp: input.chequeRateBp }
          : {}),
        ...(input.chequeRateMode !== undefined
          ? { chequeRateMode: input.chequeRateMode }
          : {}),
        ...(input.creditDays !== undefined
          ? { creditDays: input.creditDays }
          : {}),
      },
      include: { phones: true },
    });

    return this.announce(id, this.withFullName(updated));
  }

  /** افزودن شماره به بانک شماره‌ی یک مشتری. */
  async addPhone(customerId: string, input: CustomerPhoneInput) {
    await this.findOne(customerId);

    const [normalized] = this.normalizePhones([input]);
    await this.assertPhonesFree([normalized.phone], customerId);

    await this.prisma.customerPhone.create({
      data: { ...normalized, customerId },
    });

    return this.announce(customerId, await this.findOne(customerId));
  }

  async removePhone(customerId: string, phoneId: string) {
    await this.prisma.customerPhone.deleteMany({
      where: { id: phoneId, customerId },
    });
    return this.announce(customerId, await this.findOne(customerId));
  }

  /**
   * تعیین شماره‌ی اصلی. در یک تراکنش: شماره‌ی انتخاب‌شده اصلی می‌شود و بقیه‌ی
   * شماره‌های همین مشتری غیراصلی — وگرنه دو شماره‌ی اصلی کنار هم می‌نشستند و
   * «شماره‌ی اصلی» دیگر معنایی نداشت.
   */
  async setPrimaryPhone(customerId: string, phoneId: string) {
    await this.findOne(customerId);

    const target = await this.prisma.customerPhone.findFirst({
      where: { id: phoneId, customerId },
    });

    if (!target) {
      throw new NotFoundException({
        error: 'PHONE_NOT_FOUND',
        message: 'این شماره برای این مشتری یافت نشد',
      });
    }

    await this.prisma.$transaction([
      this.prisma.customerPhone.updateMany({
        where: { customerId },
        data: { isPrimary: false },
      }),
      this.prisma.customerPhone.update({
        where: { id: phoneId },
        data: { isPrimary: true },
      }),
    ]);

    return this.announce(customerId, await this.findOne(customerId));
  }

  /**
   * Soft Delete (قانون ۵) — رکورد حذف نمی‌شود، غیرفعال می‌شود.
   *
   * مشتریِ دارای مانده غیرفعال نمی‌شود. گزارش بدهکاران و مطالبات روی
   * `isActive` فیلتر می‌کنند، پس غیرفعال‌کردنِ یک بدهکار طلبش را از همه‌ی
   * جمع‌های مالی ناپدید می‌کرد در حالی که ردیف‌های دفترش سرِ جایشان بودند —
   * پول از گزارش می‌رفت بی‌آنکه کسی چیزی ببیند. اول تسویه، بعد غیرفعال‌سازی.
   */
  async deactivate(id: string) {
    await this.findOne(id);

    const balance = await this.ledger.balance(id);

    if (balance !== 0) {
      throw new BadRequestException({
        error: 'CUSTOMER_HAS_BALANCE',
        balance,
        message:
          balance > 0
            ? 'این مشتری هنوز بدهی دارد — تا تسویه نشود نمی‌توان غیرفعالش کرد'
            : 'این مشتری بستانکار است — تا تسویه نشود نمی‌توان غیرفعالش کرد',
      });
    }

    return this.announce(
      id,
      await this.prisma.customer.update({
        where: { id },
        data: { isActive: false },
      }),
    );
  }

  // ---------- کمکی‌ها ----------

  private meta(total: number, page: number, pageSize: number) {
    return {
      total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  /**
   * آمار خرید دوره‌ای — جمع و تعداد فاکتورهای تأییدشده در این ماه، ماه قبل،
   * و کل، به‌علاوه‌ی میانگین هر فاکتور.
   *
   * عمداً از فاکتورها حساب می‌شود نه دفتر: این «خاصیتِ فروش» است، نه حرکتِ
   * حساب (مانده‌ی اول دوره و برگشتی را نمی‌خواهد).
   */
  async purchaseStats(id: string) {
    await this.findOne(id);

    const now = new Date();
    const startThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const startNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    // باطل‌نشده = خرید. فاکتورِ روی تب هم خرید است؛ فقط هنوز پولش نیامده.
    const confirmed = {
      status: { not: 'CANCELLED' as const },
      customerId: id,
    };

    const [thisMonth, lastMonth, allTime] = await Promise.all([
      this.prisma.saleInvoice.aggregate({
        where: {
          ...confirmed,
          createdAt: { gte: startThisMonth, lt: startNextMonth },
        },
        _sum: { total: true },
        _count: true,
      }),
      this.prisma.saleInvoice.aggregate({
        where: {
          ...confirmed,
          createdAt: { gte: startLastMonth, lt: startThisMonth },
        },
        _sum: { total: true },
        _count: true,
      }),
      this.prisma.saleInvoice.aggregate({
        where: confirmed,
        _sum: { total: true },
        _count: true,
      }),
    ]);

    const allCount = allTime._count;

    return {
      thisMonth: {
        total: thisMonth._sum.total ?? 0,
        count: thisMonth._count,
      },
      lastMonth: {
        total: lastMonth._sum.total ?? 0,
        count: lastMonth._count,
      },
      allTime: {
        total: allTime._sum.total ?? 0,
        count: allCount,
      },
      /** میانگین مبلغ هر فاکتور تأییدشده — صفر وقتی هنوز فاکتوری نیست. */
      averageInvoice:
        allCount > 0 ? Math.round((allTime._sum.total ?? 0) / allCount) : 0,
    };
  }

  private withFullName<
    T extends { firstName: string; lastName: string | null },
  >(c: T) {
    return {
      ...c,
      fullName: [c.firstName, c.lastName].filter(Boolean).join(' '),
    };
  }

  /** شماره‌ها نرمال می‌شوند و ورودی نامعتبر رد می‌شود — شماره‌ی خراب ذخیره نشود. */
  private normalizePhones(phones?: CustomerPhoneInput[]) {
    if (!phones?.length) return [];

    const seen = new Set<string>();
    const out: {
      phone: string;
      label: string | null;
      isPrimary: boolean;
      kind: PhoneKind;
    }[] = [];

    for (const p of phones) {
      const normalized = normalizePhone(p.phone);

      if (!normalized) {
        throw new BadRequestException({
          error: 'INVALID_PHONE',
          phone: p.phone,
          message: 'شماره تلفن معتبر نیست',
        });
      }

      if (seen.has(normalized)) continue; // تکراری در همان درخواست
      seen.add(normalized);

      out.push({
        phone: normalized,
        label: p.label ?? null,
        isPrimary: p.isPrimary ?? out.length === 0,
        // از روی خودِ شماره، نه از روی برچسبی که کاربر زده — وگرنه کسی که
        // برچسب «موبایل» را روی تلفن مغازه گذاشته باعث می‌شود پیامک به آن برود.
        kind: phoneKind(normalized),
      });
    }

    return out;
  }

  /** شماره در سطح دیتابیس یکتاست؛ خطای واضح بهتر از خطای Prisma است. */
  private async assertPhonesFree(phones: string[], exceptCustomerId?: string) {
    if (!phones.length) return;

    const taken = await this.prisma.customerPhone.findFirst({
      where: {
        phone: { in: phones },
        ...(exceptCustomerId ? { customerId: { not: exceptCustomerId } } : {}),
      },
      include: { customer: true },
    });

    if (taken) {
      throw new BadRequestException({
        error: 'PHONE_ALREADY_USED',
        phone: taken.phone,
        customerId: taken.customerId,
        customerName: [taken.customer.firstName, taken.customer.lastName]
          .filter(Boolean)
          .join(' '),
        message: 'این شماره قبلاً برای مشتری دیگری ثبت شده است',
      });
    }
  }
}
