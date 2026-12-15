import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'fs';
import { join } from 'path';
import sharp from 'sharp';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateEmployeeDocumentDto,
  CreateHrOnboardingDto,
  HR_DOCUMENT_TYPES,
  ManageEmployeeAccountDto,
  OnboardingAccountDto,
  OnboardingDocumentDto,
} from './dto/hr-onboarding.dto';

/** سقف حجم هر صفحهٔ مدرک. */
export const HR_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_EDGE = 2400;
const THUMB_EDGE = 360;

type AuthedUser = {
  userId?: string;
  role?: Role | string;
  permissions?: string[];
};

const DOCUMENT_TITLES: Record<string, string> = {
  BIRTH_CERTIFICATE: 'شناسنامه',
  NATIONAL_ID: 'کارت ملی',
  CHEQUE: 'سفته ضمانت استخدام',
  CONTRACT: 'قرارداد کار',
  OTHER: 'سایر مدارک',
};

const DOCUMENT_TYPES = new Set<string>(HR_DOCUMENT_TYPES);

function isAdmin(user: AuthedUser) {
  return user?.role === 'ADMIN';
}

function hasHr(user: AuthedUser, level: 'view' | 'manage') {
  if (isAdmin(user)) return true;
  const perms = Array.isArray(user?.permissions) ? user.permissions : [];
  if (perms.includes('*')) return true;
  if (perms.includes('hr:manage')) return true;
  return level === 'view' && perms.includes('hr:view');
}

function normalizeUsername(raw: string) {
  const value = (raw ?? '').trim();
  if (!value) throw new BadRequestException('نام کاربری را وارد کنید');
  if (!/^[^\s/\\]{3,50}$/.test(value)) {
    throw new BadRequestException('نام کاربری باید ۳ تا ۵۰ کاراکتر و بدون فاصله باشد');
  }
  return value;
}

function normalizeDocInput(dto: OnboardingDocumentDto | CreateEmployeeDocumentDto) {
  if (!DOCUMENT_TYPES.has(dto.type)) {
    throw new BadRequestException('نوع مدرک نامعتبر است');
  }

  const type = dto.type;
  const title = (dto.title ?? '').trim() || DOCUMENT_TITLES[type] || 'مدرک';
  if (type === 'OTHER' && !(dto.title ?? '').trim()) {
    throw new BadRequestException({
      error: 'DOCUMENT_TITLE_REQUIRED',
      message: 'برای مدرک «سایر» عنوان دلخواه را وارد کنید',
      field: 'documents.title',
    });
  }

  let chequeNumber: string | null = null;
  let chequeAmount: number | null = null;
  let chequeCurrency: string | null = null;

  if (type === 'CHEQUE') {
    chequeNumber = (dto.chequeNumber ?? '').trim();
    if (!chequeNumber) {
      throw new BadRequestException({
        error: 'CHEQUE_NUMBER_REQUIRED',
        message: 'شمارهٔ سفته را وارد کنید',
        field: 'documents.chequeNumber',
      });
    }
    if (typeof dto.chequeAmount !== 'number' || !Number.isFinite(dto.chequeAmount) || dto.chequeAmount <= 0) {
      throw new BadRequestException({
        error: 'CHEQUE_AMOUNT_REQUIRED',
        message: 'مبلغ سفته باید بزرگ‌تر از صفر باشد',
        field: 'documents.chequeAmount',
      });
    }
    chequeAmount = dto.chequeAmount;
    chequeCurrency = dto.chequeCurrency === 'TOMAN' ? 'TOMAN' : 'RIAL';
  }

  return {
    type,
    title: title.slice(0, 120),
    notes: (dto.notes ?? '').trim().slice(0, 1000) || null,
    chequeNumber,
    chequeAmount,
    chequeCurrency,
  };
}

@Injectable()
export class HrDocumentsService {
  private readonly logger = new Logger('HrDocuments');
  private readonly root = join(process.cwd(), 'storage-private', 'hr-documents');

  constructor(private prisma: PrismaService) {
    if (!existsSync(this.root)) mkdirSync(this.root, { recursive: true });
  }

  // ───────────────────────── قابلیت‌های کاربر ─────────────────────────
  capabilities(user: AuthedUser) {
    const admin = isAdmin(user);
    return {
      canViewDocuments: hasHr(user, 'view'),
      canManageHr: hasHr(user, 'manage'),
      canLinkAccount: hasHr(user, 'manage'),
      canCreateAccount: admin,
      canAssignRole: admin,
      allowedRoles: admin ? ['STAFF', 'SALES', 'MANAGER', 'ADMIN'] : [],
    };
  }

  assertCanManage(user: AuthedUser) {
    if (!hasHr(user, 'manage')) {
      throw new ForbiddenException('برای ثبت استخدام به مجوز «مدیریت کارگزینی» (hr:manage) نیاز دارید');
    }
  }

  assertCanView(user: AuthedUser) {
    if (!hasHr(user, 'view')) {
      throw new ForbiddenException('برای مشاهدهٔ مدارک پرسنلی به مجوز «مشاهدهٔ کارگزینی» (hr:view) نیاز دارید');
    }
  }

  // ───────────────────────── استخدام (ایمن در برابر ارسال دوباره) ─────────────────────────
  async onboard(dto: CreateHrOnboardingDto, user: AuthedUser) {
    this.assertCanManage(user);
    this.validateAccountRequest(dto.account, user);

    const existing = await this.prisma.hrOnboardingRequest.findUnique({
      where: { clientRequestId: dto.clientRequestId },
      select: { employeeId: true },
    });

    if (existing?.employeeId) {
      return this.completeExistingOnboarding(existing.employeeId, dto, user);
    }

    const accountPassword =
      dto.account?.mode === 'CREATE' ? dto.account.password || this.generatePassword() : null;

    try {
      return await this.prisma.$transaction(async (tx) => {
        // ثبت کلید یکتا قبل از هر نوشتن — دو کلیک هم‌زمان فقط یکی را می‌گذراند.
        await tx.hrOnboardingRequest.create({
          data: { clientRequestId: dto.clientRequestId, status: 'PENDING' },
        });

        const employeeData = dto.employee;
        const employee = await tx.employee.create({
          data: {
            personnelCode: employeeData.personnelCode.trim(),
            firstName: employeeData.firstName.trim(),
            lastName: employeeData.lastName.trim(),
            nationalId: employeeData.nationalId.trim(),
            birthCertificate: employeeData.birthCertificate || null,
            fatherName: employeeData.fatherName || null,
            birthDate: employeeData.birthDate || null,
            mobile: employeeData.mobile.trim(),
            emergencyPhone: employeeData.emergencyPhone || null,
            bloodType: employeeData.bloodType || null,
            gender: employeeData.gender || 'MALE',
            militaryStatus: employeeData.militaryStatus || null,
            address: employeeData.address || null,
            insuranceNumber: employeeData.insuranceNumber || null,
            bankAccount: employeeData.bankAccount || null,
            iban: employeeData.iban || null,
            maritalStatus: employeeData.maritalStatus || 'SINGLE',
            childrenCount: Number(employeeData.childrenCount ?? 0),
            jobTitle: employeeData.jobTitle.trim(),
            departmentId: employeeData.departmentId || null,
            hireDate: employeeData.hireDate ? new Date(employeeData.hireDate) : new Date(),
            notes: employeeData.notes || null,
          },
        });

        const contract = await this.createInitialContract(tx, employee, dto);

        let account: Awaited<ReturnType<HrDocumentsService['applyAccount']>> | null = null;
        if (dto.account && dto.account.mode !== 'NONE') {
          account = await this.applyAccount(tx, employee.id, dto.account, user, accountPassword);
        }

        const documents = [];
        for (const doc of dto.documents ?? []) {
          const normalized = normalizeDocInput(doc);
          const created = await tx.employeeDocument.create({
            data: { employeeId: employee.id, ...normalized },
          });
          documents.push({ ...created, clientDocId: doc.clientDocId ?? null, pages: [] });
        }

        await tx.hrOnboardingRequest.update({
          where: { clientRequestId: dto.clientRequestId },
          data: { employeeId: employee.id, status: 'COMPLETED' },
        });

        return {
          employee,
          contract,
          documents,
          account: account
            ? { ...account, initialPassword: account.created ? accountPassword : undefined }
            : { mode: 'NONE' as const, linked: false, created: false },
          idempotentReplay: false,
        };
      });
    } catch (error) {
      // دو درخواست هم‌زمان با یک کلید: دومی به مسیر «تکمیل» می‌رود.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = String((error.meta as any)?.target ?? '');
        if (target.includes('clientRequestId')) {
          const replay = await this.prisma.hrOnboardingRequest.findUnique({
            where: { clientRequestId: dto.clientRequestId },
            select: { employeeId: true },
          });
          if (replay?.employeeId) {
            return this.completeExistingOnboarding(replay.employeeId, dto, user);
          }
        }
        if (target.includes('username')) {
          throw new ConflictException({
            error: 'USERNAME_TAKEN',
            message: 'این نام کاربری قبلاً استفاده شده است — نام دیگری انتخاب کنید',
            field: 'account.username',
            section: 'access',
          });
        }
        if (target.includes('personnelCode')) {
          throw new ConflictException({
            error: 'PERSONNEL_CODE_TAKEN',
            message: 'کد پرسنلی تکراری است',
            field: 'employee.personnelCode',
            section: 'personal',
          });
        }
        if (target.includes('nationalId')) {
          throw new ConflictException({
            error: 'NATIONAL_ID_TAKEN',
            message: 'کد ملی تکراری است',
            field: 'employee.nationalId',
            section: 'personal',
          });
        }
      }
      throw this.mapWriteError(error);
    }
  }

  /** تکمیل استخدامی که پیش‌تر نیمه‌کاره مانده (قرارداد/حساب/مدارک جاافتاده). */
  private async completeExistingOnboarding(
    employeeId: string,
    dto: CreateHrOnboardingDto,
    user: AuthedUser,
  ) {
    const accountPassword =
      dto.account?.mode === 'CREATE' ? dto.account.password || this.generatePassword() : null;

    return this.prisma.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({ where: { id: employeeId } });
      if (!employee) throw new NotFoundException('پروندهٔ استخدام پیدا نشد');

      const contract = await this.createInitialContract(tx, employee, dto);

      let account: Awaited<ReturnType<HrDocumentsService['applyAccount']>> | null = null;
      if (dto.account && dto.account.mode !== 'NONE') {
        account = await this.applyAccount(tx, employee.id, dto.account, user, accountPassword);
      }

      // مدارکی که در تلاش قبلی ساخته نشده‌اند (تطبیق با نوع+عنوان) اضافه می‌شوند.
      const existingDocs = await tx.employeeDocument.findMany({
        where: { employeeId },
        select: { id: true, type: true, title: true },
      });
      const documents = [];
      for (const doc of dto.documents ?? []) {
        const normalized = normalizeDocInput(doc);
        const match = existingDocs.find(
          (d) => d.type === normalized.type && d.title === normalized.title,
        );
        if (match) {
          documents.push({ ...match, clientDocId: doc.clientDocId ?? null });
          continue;
        }
        const created = await tx.employeeDocument.create({
          data: { employeeId, ...normalized },
        });
        documents.push({ ...created, clientDocId: doc.clientDocId ?? null });
      }

      await tx.hrOnboardingRequest.updateMany({
        where: { employeeId },
        data: { status: 'COMPLETED' },
      });

      return {
        employee,
        contract,
        documents,
        account: account
          ? { ...account, initialPassword: account.created ? accountPassword : undefined }
          : { mode: 'NONE' as const, linked: false, created: false },
        idempotentReplay: true,
      };
    });
  }

  private async createInitialContract(
    tx: Prisma.TransactionClient,
    employee: { id: string; personnelCode: string; firstName: string; lastName: string },
    dto: CreateHrOnboardingDto,
  ) {
    const startDate = dto.contract.startDate ? new Date(dto.contract.startDate) : new Date();
    const daily = Number(dto.contract.initialDailySalary);
    const contractNumber = `DEC-${employee.personnelCode}`;
    const latestSetting = await tx.payrollSetting.findFirst({
      orderBy: { year: 'desc' },
    });
    const standardDays = latestSetting?.standardWorkingDaysPerMonth || 30;

    return tx.employeeContract.upsert({
      where: { contractNumber },
      update: {},
      create: {
        contractNumber,
        employeeId: employee.id,
        contractType: dto.contract.contractType || 'FIXED_TERM',
        decreeType: 'INITIAL',
        decreeTitle: `حکم استخدام اولیه ${employee.firstName} ${employee.lastName}`,
        startDate,
        baseDailySalary: daily,
        baseMonthlySalary: Math.round(daily * standardDays),
        housingAllowance: latestSetting?.housingAllowanceDefault ?? 9000000,
        groceryAllowance: latestSetting?.groceryAllowanceDefault ?? 14000000,
        childAllowancePerChild:
          latestSetting?.childAllowancePerChildDefault ?? 7166184,
        maritalAllowance: latestSetting?.maritalAllowanceDefault ?? 5000000,
        seniorityAllowance: latestSetting?.seniorityAllowanceDefault ?? 0,
        responsibilityAllowance: 0,
        specialAllowance: 0,
        notes: dto.contract.notes || 'حکم استخدام اولیه مندرج در پرونده پرسنلی',
      },
    });
  }

  // ───────────────────────── حساب اپ ─────────────────────────
  private validateAccountRequest(account: OnboardingAccountDto | ManageEmployeeAccountDto | undefined, user: AuthedUser) {
    if (!account || account.mode === 'NONE') return;
    if (!hasHr(user, 'manage')) {
      throw new ForbiddenException('برای اتصال یا ساخت حساب به مجوز مدیریت کارگزینی نیاز دارید');
    }
    if (account.mode === 'CREATE') {
      if (!isAdmin(user)) {
        throw new ForbiddenException({
          error: 'ACCOUNT_CREATE_FORBIDDEN',
          message: 'ساخت حساب کاربری جدید فقط با نقش مدیر کل سیستم مجاز است — می‌توانید یک حساب آزاد را متصل کنید',
          field: 'account.mode',
          section: 'access',
        });
      }
      const role = account.role || 'STAFF';
      if (!['STAFF', 'SALES', 'MANAGER', 'ADMIN'].includes(role)) {
        throw new BadRequestException({
          error: 'ROLE_FORBIDDEN',
          message: 'نقش انتخاب‌شده مجاز نیست',
          field: 'account.role',
          section: 'access',
        });
      }
    }
  }

  private async applyAccount(
    tx: Prisma.TransactionClient,
    employeeId: string,
    account: OnboardingAccountDto | ManageEmployeeAccountDto,
    user: AuthedUser,
    plainPassword: string | null,
  ) {
    const employee = await tx.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, userId: true, firstName: true, lastName: true, avatarAssetId: true },
    });
    if (!employee) throw new NotFoundException('پرونده پیدا نشد');

    if (employee.userId) {
      const current = await tx.user.findUnique({
        where: { id: employee.userId },
        select: { id: true, username: true, fullName: true, role: true },
      });
      if (!current) throw new BadRequestException('حساب متصل فعلی پیدا نشد');
      if (account.mode === 'LINK' && account.userId && account.userId !== current.id) {
        throw new ConflictException({
          error: 'ACCOUNT_ALREADY_LINKED',
          message: 'این پرونده از قبل به یک حساب متصل است',
          field: 'account.mode',
          section: 'access',
        });
      }
      return { mode: account.mode, linked: true, created: false, ...current };
    }

    if (account.mode === 'LINK') {
      const userId = (account.userId ?? '').trim();
      if (!userId) {
        throw new BadRequestException({
          error: 'ACCOUNT_REQUIRED',
          message: 'یک حساب آزاد انتخاب کنید',
          field: 'account.userId',
          section: 'access',
        });
      }
      const free = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, username: true, fullName: true, role: true, isActive: true, avatarAssetId: true, employee: { select: { id: true } } },
      });
      if (!free || !free.isActive || free.employee) {
        throw new ConflictException({
          error: 'ACCOUNT_NOT_AVAILABLE',
          message: 'این حساب آزاد نیست یا قبلاً به پروندهٔ دیگری متصل شده است',
          field: 'account.userId',
          section: 'access',
        });
      }
      if (employee.avatarAssetId && !free.avatarAssetId) {
        await tx.user.update({
          where: { id: free.id },
          data: { avatarAssetId: employee.avatarAssetId },
        });
      }
      await tx.employee.update({
        where: { id: employeeId },
        data: {
          userId: free.id,
          ...(!employee.avatarAssetId && free.avatarAssetId
            ? { avatarAssetId: free.avatarAssetId }
            : {}),
        },
      });
      return {
        mode: 'LINK' as const,
        linked: true,
        created: false,
        id: free.id,
        username: free.username,
        fullName: free.fullName,
        role: free.role,
      };
    }

    // CREATE
    if (!isAdmin(user)) {
      throw new ForbiddenException({
        error: 'ACCOUNT_CREATE_FORBIDDEN',
        message: 'ساخت حساب کاربری جدید فقط با نقش مدیر کل سیستم مجاز است',
        field: 'account.mode',
        section: 'access',
      });
    }
    const username = normalizeUsername(account.username ?? '');
    const password = plainPassword || this.generatePassword();
    if (password.length < 8) {
      throw new BadRequestException({
        error: 'PASSWORD_TOO_SHORT',
        message: 'رمز اولیه باید حداقل ۸ کاراکتر باشد',
        field: 'account.password',
        section: 'access',
      });
    }
    const role = (account.role as Role) || Role.STAFF;
    const hash = await argon2.hash(password);

    const created = await tx.user.create({
      data: {
        username,
        password: hash,
        fullName: `${employee.firstName} ${employee.lastName}`.trim(),
        role,
        canManageSite: role === Role.ADMIN || role === Role.MANAGER,
        permissions: [],
        isActive: true,
        ...(employee.avatarAssetId ? { avatarAssetId: employee.avatarAssetId } : {}),
      },
      select: { id: true, username: true, fullName: true, role: true },
    });
    await tx.employee.update({ where: { id: employeeId }, data: { userId: created.id } });

    return { mode: 'CREATE' as const, linked: true, created: true, ...created };
  }

  /** اتصال/ساخت حساب برای پروندهٔ موجود (از همان پنجره یا صفحهٔ پرسنل). */
  async manageAccount(employeeId: string, dto: ManageEmployeeAccountDto, user: AuthedUser) {
    this.assertCanManage(user);
    this.validateAccountRequest(dto, user);
    if (dto.mode === 'NONE') {
      const employee = await this.prisma.employee.findUnique({
        where: { id: employeeId },
        select: { id: true, userId: true, user: { select: { id: true, username: true, fullName: true, role: true } } },
      });
      if (!employee) throw new NotFoundException('پرونده پیدا نشد');
      return {
        mode: 'NONE' as const,
        linked: !!employee.userId,
        created: false,
        ...(employee.user ?? {}),
      };
    }

    const plainPassword =
      dto.mode === 'CREATE' ? dto.password || this.generatePassword() : null;

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        return this.applyAccount(tx, employeeId, dto, user, plainPassword);
      });
      return { ...result, initialPassword: result.created ? plainPassword : undefined };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = String((error.meta as any)?.target ?? '');
        if (target.includes('username')) {
          throw new ConflictException({
            error: 'USERNAME_TAKEN',
            message: 'این نام کاربری قبلاً استفاده شده است — نام دیگری انتخاب کنید',
            field: 'account.username',
            section: 'access',
          });
        }
        if (target.includes('userId')) {
          throw new ConflictException({
            error: 'ACCOUNT_ALREADY_LINKED',
            message: 'این حساب قبلاً به پروندهٔ دیگری متصل شده است',
            field: 'account.userId',
            section: 'access',
          });
        }
      }
      throw this.mapWriteError(error);
    }
  }

  generatePassword() {
    return randomBytes(9).toString('base64url');
  }

  // ───────────────────────── مدارک ─────────────────────────
  async listDocuments(employeeId: string) {
    return this.prisma.employeeDocument.findMany({
      where: { employeeId },
      orderBy: { createdAt: 'asc' },
      include: {
        pages: {
          orderBy: { pageNumber: 'asc' },
          select: {
            id: true,
            pageNumber: true,
            side: true,
            createdAt: true,
            asset: { select: { mimeType: true, bytes: true, fileName: true } },
          },
        },
      },
    });
  }

  async createDocument(employeeId: string, dto: CreateEmployeeDocumentDto) {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
      select: { id: true },
    });
    if (!employee) throw new NotFoundException('پرونده پیدا نشد');
    const normalized = normalizeDocInput(dto);
    return this.prisma.employeeDocument.create({
      data: { employeeId, ...normalized },
      include: { pages: true },
    });
  }

  async uploadPage(
    documentId: string,
    file: Express.Multer.File,
    options: { pageNumber?: string | number; side?: string },
  ) {
    const doc = await this.prisma.employeeDocument.findUnique({
      where: { id: documentId },
      select: { id: true, employeeId: true },
    });
    if (!doc) throw new NotFoundException('مدرک پیدا نشد');

    const processed = await this.processFile(file);

    // همان بایت‌ها دوباره فرستاده شده‌اند (مثلاً پاسخ شبکه قطع شده بود) → همان صفحه.
    const duplicate = await this.prisma.employeeDocumentPage.findFirst({
      where: { documentId, asset: { sha256: processed.sha256 } },
      include: { asset: true },
    });
    if (duplicate) {
      return { page: duplicate, deduped: true };
    }

    let pageNumber = Number(options.pageNumber);
    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      const last = await this.prisma.employeeDocumentPage.aggregate({
        where: { documentId },
        _max: { pageNumber: true },
      });
      pageNumber = (last._max.pageNumber ?? 0) + 1;
    }

    const side = options.side === 'FRONT' || options.side === 'BACK' ? options.side : 'SINGLE';
    const dir = join(this.root, doc.employeeId);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

    const base = randomUUID();
    const fileName = `${base}.${processed.extension}`;
    const absolute = join(dir, fileName);
    const thumbAbsolute = processed.thumbBuffer ? join(dir, `${base}.thumb.jpg`) : null;



    const publicPath = `/private/hr-documents/${doc.employeeId}/${fileName}`;
    const thumbPath = thumbAbsolute
      ? `/private/hr-documents/${doc.employeeId}/${base}.thumb.jpg`
      : null;

    try {
      writeFileSync(absolute, processed.buffer);
      if (thumbAbsolute && processed.thumbBuffer) writeFileSync(thumbAbsolute, processed.thumbBuffer);
      const result = await this.prisma.$transaction(async (tx) => {
        const asset = await tx.asset.create({
          data: {
            path: publicPath,
            thumbnailPath: thumbPath,
            fileName: processed.originalName,
            type: 'OTHER',
            mimeType: processed.mimeType,
            bytes: processed.bytes,
            width: processed.width,
            height: processed.height,
            sha256: processed.sha256,
          },
        });
        const page = await tx.employeeDocumentPage.create({
          data: { documentId, assetId: asset.id, pageNumber, side },
          include: { asset: true },
        });
        return page;
      });
      return { page: result, deduped: false };
    } catch (error) {
      this.safeUnlink(absolute);
      if (thumbAbsolute) this.safeUnlink(thumbAbsolute);
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          error: 'PAGE_NUMBER_TAKEN',
          message: 'این شمارهٔ صفحه قبلاً ثبت شده است — صفحه را دوباره بفرستید',
          field: 'documents.pageNumber',
          section: 'documents',
        });
      }
      throw error;
    }
  }

  async replacePage(pageId: string, file: Express.Multer.File) {
    const page = await this.prisma.employeeDocumentPage.findUnique({
      where: { id: pageId },
      include: { asset: true, document: { select: { employeeId: true } } },
    });
    if (!page) throw new NotFoundException('صفحه پیدا نشد');

    const processed = await this.processFile(file);
    const dir = join(this.root, page.document.employeeId);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

    const base = randomUUID();
    const fileName = `${base}.${processed.extension}`;
    const absolute = join(dir, fileName);
    const thumbAbsolute = processed.thumbBuffer ? join(dir, `${base}.thumb.jpg`) : null;



    const oldAbsolute = this.absoluteFromAssetPath(page.asset.path);
    const oldThumb = page.asset.thumbnailPath
      ? this.absoluteFromAssetPath(page.asset.thumbnailPath)
      : null;

    try {
      writeFileSync(absolute, processed.buffer);
      if (thumbAbsolute && processed.thumbBuffer) writeFileSync(thumbAbsolute, processed.thumbBuffer);
      const updated = await this.prisma.asset.update({
        where: { id: page.assetId },
        data: {
          path: `/private/hr-documents/${page.document.employeeId}/${fileName}`,
          thumbnailPath: thumbAbsolute
            ? `/private/hr-documents/${page.document.employeeId}/${base}.thumb.jpg`
            : null,
          fileName: processed.originalName,
          mimeType: processed.mimeType,
          bytes: processed.bytes,
          width: processed.width,
          height: processed.height,
          sha256: processed.sha256,
        },
      });
      this.safeUnlink(oldAbsolute);
      if (oldThumb) this.safeUnlink(oldThumb);
      return this.prisma.employeeDocumentPage.findUnique({
        where: { id: pageId },
        include: { asset: true },
      });
    } catch (error) {
      this.safeUnlink(absolute);
      if (thumbAbsolute) this.safeUnlink(thumbAbsolute);
      throw error;
    }
  }

  async deletePage(pageId: string) {
    const page = await this.prisma.employeeDocumentPage.findUnique({
      where: { id: pageId },
      include: { asset: true },
    });
    if (!page) throw new NotFoundException('صفحه پیدا نشد');

    await this.prisma.$transaction(async (tx) => {
      await tx.employeeDocumentPage.delete({ where: { id: pageId } });
      await tx.asset.delete({ where: { id: page.assetId } });
    });

    this.safeUnlink(this.absoluteFromAssetPath(page.asset.path));
    if (page.asset.thumbnailPath) {
      this.safeUnlink(this.absoluteFromAssetPath(page.asset.thumbnailPath));
    }
    return { success: true };
  }

  async deleteDocument(documentId: string) {
    const doc = await this.prisma.employeeDocument.findUnique({
      where: { id: documentId },
      include: { pages: { include: { asset: true } } },
    });
    if (!doc) throw new NotFoundException('مدرک پیدا نشد');

    await this.prisma.$transaction(async (tx) => {
      await tx.employeeDocument.delete({ where: { id: documentId } });
      await tx.asset.deleteMany({ where: { id: { in: doc.pages.map((p) => p.assetId) } } });
    });

    for (const page of doc.pages) {
      this.safeUnlink(this.absoluteFromAssetPath(page.asset.path));
      if (page.asset.thumbnailPath) {
        this.safeUnlink(this.absoluteFromAssetPath(page.asset.thumbnailPath));
      }
    }
    return { success: true };
  }

  /** فایل خصوصی یک صفحه — کنترل دسترسی در کنترلر/گارد انجام شده است. */
  async getPageFile(pageId: string, variant: 'full' | 'thumb') {
    const page = await this.prisma.employeeDocumentPage.findUnique({
      where: { id: pageId },
      include: {
        asset: true,
        document: { select: { id: true, employeeId: true, title: true } },
      },
    });
    if (!page) throw new NotFoundException('صفحه پیدا نشد');

    const rel =
      variant === 'thumb' && page.asset.thumbnailPath
        ? page.asset.thumbnailPath
        : page.asset.path;
    const absolute = this.absoluteFromAssetPath(rel);
    if (!existsSync(absolute)) throw new NotFoundException('فایل مدرک موجود نیست');

    const mimeType =
      variant === 'thumb' && page.asset.thumbnailPath
        ? 'image/jpeg'
        : page.asset.mimeType || 'application/octet-stream';

    return {
      absolute,
      mimeType,
      fileName: page.asset.fileName || `document-${page.pageNumber}`,
      employeeId: page.document.employeeId,
      documentId: page.document.id,
    };
  }

  /** پاک‌سازی فایل‌های یک پرونده هنگام حذف کامل کارمند. */
  async deleteEmployeeWithDocuments(employeeId: string) {
    const { employee, pages } = await this.prisma.$transaction(async tx => {
      const pages = await tx.employeeDocumentPage.findMany({
        where: { document: { employeeId } },
        select: { asset: { select: { id: true, path: true, thumbnailPath: true } } },
      });
      const employee = await tx.employee.delete({ where: { id: employeeId, contracts: { none: {} }, payrollSlips: { none: {} } } });
      await tx.asset.deleteMany({ where: { id: { in: pages.map(page => page.asset.id) } } });
      return { employee, pages };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    for (const { asset } of pages) {
      this.safeUnlink(this.absoluteFromAssetPath(asset.path));
      if (asset.thumbnailPath) this.safeUnlink(this.absoluteFromAssetPath(asset.thumbnailPath));
    }
    return employee;
  }

  // ───────────────────────── پردازش و اعتبارسنجی فایل ─────────────────────────
  private async processFile(file: Express.Multer.File) {
    if (!file?.buffer?.length) throw new BadRequestException('فایلی دریافت نشد');
    if (file.size > HR_DOCUMENT_MAX_BYTES) {
      throw new BadRequestException({
        error: 'FILE_TOO_LARGE',
        message: 'حجم فایل بیشتر از ۱۰ مگابایت است',
        field: 'documents.file',
        section: 'documents',
      });
    }

    const buffer = file.buffer;
    const kind = this.sniff(buffer);

    if (!kind) {
      throw new BadRequestException({
        error: 'FILE_TYPE_INVALID',
        message: 'فقط تصویر (JPG/PNG/WebP) یا PDF پذیرفته می‌شود',
        field: 'documents.file',
        section: 'documents',
      });
    }

    const originalName = this.sanitizeFileName(file.originalname);

    if (kind === 'pdf') {
      return {
        buffer,
        thumbBuffer: null as Buffer | null,
        extension: 'pdf',
        mimeType: 'application/pdf',
        width: null as number | null,
        height: null as number | null,
        bytes: buffer.length,
        sha256: createHash('sha256').update(buffer).digest('hex'),
        originalName,
      };
    }

    let mainBuffer: Buffer;
    let thumbBuffer: Buffer;
    let width: number | undefined;
    let height: number | undefined;
    try {
      mainBuffer = await sharp(buffer)
        .rotate()
        .resize({ width: MAX_IMAGE_EDGE, height: MAX_IMAGE_EDGE, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: 85 })
        .toBuffer();
      const meta = await sharp(mainBuffer).metadata();
      width = meta.width;
      height = meta.height;
      thumbBuffer = await sharp(buffer)
        .rotate()
        .resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: 72 })
        .toBuffer();
    } catch {
      throw new BadRequestException({
        error: 'IMAGE_INVALID',
        message: 'تصویر قابل پردازش نیست',
        field: 'documents.file',
        section: 'documents',
      });
    }

    return {
      buffer: mainBuffer,
      thumbBuffer,
      extension: 'jpg',
      mimeType: 'image/jpeg',
      width,
      height,
      bytes: mainBuffer.length,
      sha256: createHash('sha256').update(mainBuffer).digest('hex'),
      originalName,
    };
  }

  private sniff(buffer: Buffer): 'jpeg' | 'png' | 'webp' | 'pdf' | null {
    if (buffer.length < 12) return null;
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return 'png';
    }
    if (
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP'
    ) {
      return 'webp';
    }
    if (buffer.toString('ascii', 0, 5) === '%PDF-') return 'pdf';
    return null;
  }

  private sanitizeFileName(name: string | undefined) {
    const base = (name ?? '').split(/[\\/]/).pop() ?? '';
    const cleaned = base.replace(/[\u0000-\u001f<>:"|?*]/g, '').trim();
    return (cleaned || 'document').slice(0, 120);
  }

  private absoluteFromAssetPath(assetPath: string) {
    const prefix = '/private/hr-documents/';
    if (!assetPath.startsWith(prefix)) {
      throw new NotFoundException('مسیر فایل معتبر نیست');
    }
    return join(this.root, assetPath.slice(prefix.length));
  }

  private safeUnlink(absolute: string | null | undefined) {
    if (!absolute) return;
    try {
      if (existsSync(absolute)) unlinkSync(absolute);
    } catch {
      this.logger.warn('حذف فایل مدرک ناموفق بود');
    }
  }

  private mapWriteError(error: unknown): never {
    if (error instanceof BadRequestException || error instanceof ConflictException || error instanceof ForbiddenException || error instanceof NotFoundException) {
      throw error;
    }
    throw error;
  }
}
