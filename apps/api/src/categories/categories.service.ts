import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CategoriesService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    return this.prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { products: true },
        },
      },
    });
  }

  async create(dto: { name: string; code?: string }) {
    if (!dto.name?.trim()) {
      throw new BadRequestException('نام دسته‌بندی الزامی است.');
    }
    const cleanName = dto.name.trim();
    const cleanCode =
      dto.code?.trim() || `CAT-${Date.now().toString(36).toUpperCase()}`;
    return this.prisma.category.create({
      data: {
        name: cleanName,
        code: cleanCode,
      },
    });
  }

  async update(id: string, dto: { name?: string; code?: string }) {
    return this.prisma.category.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.code ? { code: dto.code.trim() } : {}),
      },
    });
  }

  async delete(id: string) {
    // قطع ارتباط محصولات متصل به این دسته تا حذف با ارور فارن‌کی مواجه نشود
    await this.prisma.product.updateMany({
      where: { categoryId: id },
      data: { categoryId: null },
    });
    return this.prisma.category.delete({
      where: { id },
    });
  }
}

