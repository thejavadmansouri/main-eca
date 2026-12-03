import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SaveDesignTemplateDto, UpdateDesignTemplateDto } from './dto/design-library.dto';

@Injectable()
export class DesignLibraryService {
  constructor(private readonly prisma: PrismaService) {}

  list(filter: { family?: string; style?: string; q?: string } = {}) {
    return this.prisma.designTemplate.findMany({
      where: {
        isActive: true,
        ...(filter.family ? { family: filter.family } : {}),
        ...(filter.style ? { style: filter.style } : {}),
        ...(filter.q
          ? {
              OR: [
                { nameFa: { contains: filter.q, mode: 'insensitive' } },
                { code: { contains: filter.q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: 'desc' }, { nameFa: 'asc' }],
    });
  }

  async getByCode(code: string) {
    const found = await this.prisma.designTemplate.findUnique({ where: { code } });
    if (!found || !found.isActive) throw new NotFoundException('الگوی طراحی یافت نشد.');
    return found;
  }

  save(dto: SaveDesignTemplateDto, actor?: { userId?: string; fullName?: string; username?: string }) {
    const data = {
      code: dto.code.trim(),
      baseCode: dto.baseCode?.trim() || null,
      nameFa: dto.nameFa.trim(),
      family: dto.family,
      style: dto.style,
      version: dto.version?.trim() || '1.0.0',
      category: dto.category?.trim() || 'کارگاه',
      description: dto.description?.trim() || null,
      productTypes: dto.productTypes ?? [],
      tags: dto.tags ?? [],
      params: dto.params as Prisma.InputJsonValue,
      defaults: dto.defaults as Prisma.InputJsonValue,
      spec: (dto.spec ?? undefined) as Prisma.InputJsonValue | undefined,
      sourceKind: dto.sourceKind || 'WORKSHOP_ORIGINAL',
      sourceLabel: dto.sourceLabel?.trim() || 'الگوی کارگاه',
      sourceUrl: dto.sourceUrl?.trim() || null,
      license: dto.license?.trim() || 'الگوی کارگاه',
      attribution: dto.attribution?.trim() || null,
      createdById: actor?.userId ?? null,
      createdByName: actor?.fullName || actor?.username || null,
    };
    return this.prisma.designTemplate.upsert({
      where: { code: data.code },
      create: data,
      update: {
        ...data,
        isActive: true,
      },
    });
  }

  async update(id: string, dto: UpdateDesignTemplateDto) {
    const existing = await this.prisma.designTemplate.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('الگوی طراحی یافت نشد.');
    return this.prisma.designTemplate.update({
      where: { id },
      data: {
        ...(dto.nameFa !== undefined ? { nameFa: dto.nameFa.trim() } : {}),
        ...(dto.version !== undefined ? { version: dto.version } : {}),
        ...(dto.params !== undefined ? { params: dto.params as Prisma.InputJsonValue } : {}),
        ...(dto.defaults !== undefined ? { defaults: dto.defaults as Prisma.InputJsonValue } : {}),
        ...(dto.spec !== undefined ? { spec: dto.spec as Prisma.InputJsonValue } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async archive(id: string) {
    const existing = await this.prisma.designTemplate.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('الگوی طراحی یافت نشد.');
    return this.prisma.designTemplate.update({ where: { id }, data: { isActive: false } });
  }
}
