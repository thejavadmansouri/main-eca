import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDriverDto, UpdateDriverDto } from './dto/driver.dto';

@Injectable()
export class DriversService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(search?: string, activeOnly = false) {
    const where: any = {};
    if (activeOnly) {
      where.isActive = true;
    }
    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { fullName: { contains: q, mode: 'insensitive' } },
        { mobile: { contains: q } },
        { plateNumber: { contains: q } },
        { code: { contains: q, mode: 'insensitive' } },
      ];
    }
    return this.prisma.driver.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findById(id: string) {
    const driver = await this.prisma.driver.findUnique({
      where: { id },
    });
    if (!driver) throw new NotFoundException('راننده مورد نظر یافت نشد.');
    return driver;
  }

  async create(dto: CreateDriverDto) {
    const explicitCode = dto.code?.trim();
    if (explicitCode) {
      const existing = await this.prisma.driver.findUnique({
        where: { code: explicitCode },
      });
      if (existing) {
        throw new ConflictException(`کد راننده ${explicitCode} قبلاً ثبت شده است.`);
      }
      try {
        return await this.prisma.driver.create({
          data: {
            code: explicitCode,
            fullName: dto.fullName,
            mobile: dto.mobile,
            nationalId: dto.nationalId,
            licenseNumber: dto.licenseNumber,
            plateNumber: dto.plateNumber,
            vehicleType: dto.vehicleType,
            notes: dto.notes,
          },
        });
      } catch (err: any) {
        if (err?.code === 'P2002') {
          throw new ConflictException(`کد راننده ${explicitCode} قبلاً ثبت شده است.`);
        }
        throw err;
      }
    }

    const maxAttempts = 5;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const existingDrivers = await this.prisma.driver.findMany({
        where: { code: { startsWith: 'DRV-' } },
        select: { code: true },
      });
      let maxNum = 100;
      for (const d of existingDrivers) {
        const m = /^DRV-(\d+)$/i.exec(d.code);
        if (m) {
          const n = parseInt(m[1], 10);
          if (n > maxNum) maxNum = n;
        }
      }
      const code = `DRV-${maxNum + 1 + attempt}`;

      try {
        return await this.prisma.driver.create({
          data: {
            code,
            fullName: dto.fullName,
            mobile: dto.mobile,
            nationalId: dto.nationalId,
            licenseNumber: dto.licenseNumber,
            plateNumber: dto.plateNumber,
            vehicleType: dto.vehicleType,
            notes: dto.notes,
          },
        });
      } catch (err: any) {
        if (err?.code === 'P2002' && attempt < maxAttempts - 1) {
          continue;
        }
        if (err?.code === 'P2002') {
          throw new ConflictException(`کد راننده ${code} قبلاً ثبت شده است.`);
        }
        throw err;
      }
    }
  }

  async update(id: string, dto: UpdateDriverDto) {
    await this.findById(id);
    return this.prisma.driver.update({
      where: { id },
      data: dto,
    });
  }

  async delete(id: string) {
    await this.findById(id);
    return this.prisma.driver.delete({
      where: { id },
    });
  }
}
