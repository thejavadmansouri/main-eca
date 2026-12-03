import { ActivateContractDto, ModuleContractDto } from './module-contract.dto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CompaniesService {
  constructor(private prisma: PrismaService) {}

  async activate(companyId: string, id: string, dto: ActivateContractDto) {
    const contract = await this.prisma.moduleContract.findFirst({ where: { companyId, id } });
    if (!contract) throw new NotFoundException('قرارداد پیدا نشد');
    const endsOn = dto.endsOn ?? null;
    if ((!endsOn && contract.period !== 'once') || (endsOn && endsOn < dto.startsOn)) {
      throw new BadRequestException('برای این قرارداد تاریخ پایان معتبر وارد کنید');
    }
    const result = await this.prisma.moduleContract.updateMany({
      where: { id, companyId, OR: [{ startsOn: null }, { startsOn: dto.startsOn, endsOn }] },
      data: { startsOn: dto.startsOn, endsOn },
    });
    if (!result.count) throw new ConflictException('بازهٔ این قرارداد قبلاً ثبت شده است');
    return { id };
  }

  async activeModules(companyId: string) {
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tehran' }).format(new Date());
    const contracts = await this.prisma.moduleContract.findMany({
      where: { companyId, startsOn: { lte: day }, OR: [{ endsOn: null }, { endsOn: { gte: day } }] },
      select: { lines: true },
    });
    const codes = contracts.flatMap(contract => (contract.lines as { code: string }[]).map(line => line.code));
    return { day, modules: [...new Set(codes)].sort() };
  }

  contracts(companyId: string) {
    return this.prisma.moduleContract.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' } });
  }

  async saveContract(companyId: string, dto: ModuleContractDto) {
    if (!await this.prisma.company.findUnique({ where: { id: companyId }, select: { id: true } })) {
      throw new NotFoundException('شرکت پیدا نشد');
    }
    const lines = dto.lines.map(({ code, priceToman }) => ({ code, priceToman }));
    const saved = await this.prisma.moduleContract.upsert({
      where: { id: dto.id }, create: { id: dto.id, companyId, period: dto.period, lines },
      update: {},
    });
    const previous = saved.lines as { code: string; priceToman: number }[];
    if (saved.companyId !== companyId || saved.period !== dto.period || previous.length !== lines.length ||
        !lines.every(line => previous.some(p => p.code === line.code && p.priceToman === line.priceToman))) {
      throw new ConflictException('این شناسه قبلاً برای توافق دیگری ثبت شده است');
    }
    return { id: saved.id };
  }

  findAll() {
    return this.prisma.company.findMany({
      include: {
        branches: true,
        fiscalYears: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  findById(id: string) {
    return this.prisma.company.findUnique({
      where: { id },
      include: {
        branches: true,
        fiscalYears: true,
      },
    });
  }

  create(dto: {
    code: string;
    name: string;
    legalName?: string;
    nationalId?: string;
    economicCode?: string;
    registrationNo?: string;
    phone?: string;
    email?: string;
    address?: string;
    postalCode?: string;
    currency?: string;
  }) {
    return this.prisma.company.create({
      data: {
        code: dto.code,
        name: dto.name,
        legalName: dto.legalName,
        nationalId: dto.nationalId,
        economicCode: dto.economicCode,
        registrationNo: dto.registrationNo,
        phone: dto.phone,
        email: dto.email,
        address: dto.address,
        postalCode: dto.postalCode,
        currency: dto.currency || 'TOMAN',
      },
    });
  }

  update(
    id: string,
    dto: Partial<{
      name: string;
      legalName: string;
      nationalId: string;
      economicCode: string;
      registrationNo: string;
      phone: string;
      email: string;
      address: string;
      postalCode: string;
      currency: string;
      isActive: boolean;
    }>,
  ) {
    return this.prisma.company.update({
      where: { id },
      data: dto,
    });
  }

  createBranch(
    companyId: string,
    dto: { code: string; name: string; phone?: string; address?: string },
  ) {
    return this.prisma.branch.create({
      data: {
        companyId,
        code: dto.code,
        name: dto.name,
        phone: dto.phone,
        address: dto.address,
      },
    });
  }

  createFiscalYear(
    companyId: string,
    dto: { title: string; startDate: string; endDate: string },
  ) {
    return this.prisma.fiscalYear.create({
      data: {
        companyId,
        title: dto.title,
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
      },
    });
  }
}
