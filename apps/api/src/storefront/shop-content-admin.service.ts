import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ShopContentKind, ShopContentStatus } from '@prisma/client';
import type { Express } from 'express';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'fs';
import { join } from 'path';

import { PrismaService } from '../prisma/prisma.service';
import { ImagePipeline } from '../common/image-pipeline';
import {
  CreateShopContentDto,
  UpdateShopContentDto,
} from './dto/shop-content-admin.dto';

@Injectable()
export class ShopContentAdminService {
  private contentStoragePath = join(process.cwd(), 'storage', 'content');

  constructor(
    private readonly prisma: PrismaService,
    private readonly images: ImagePipeline,
  ) {
    if (!existsSync(this.contentStoragePath)) {
      mkdirSync(this.contentStoragePath, { recursive: true });
    }
  }

  /** نرمال‌سازی نامک (Slug) به فرمت تمیز URL (پشتیبانی از حروف انگلیسی، اعداد و فارسی). */
  normalizeSlug(raw: string | undefined, fallbackTitle: string): string {
    const source = (raw?.trim() || fallbackTitle.trim()).toLowerCase();
    const cleaned = source
      .replace(/[\s_]+/g, '-')
      .replace(/[^\p{L}\p{N}-]+/gu, '')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 120);

    return cleaned || `post-${Date.now().toString(36)}`;
  }

  async list(params?: {
    kind?: ShopContentKind;
    status?: ShopContentStatus;
    q?: string;
  }) {
    const where: Prisma.ShopContentWhereInput = {};
    if (params?.kind) where.kind = params.kind;
    if (params?.status) where.status = params.status;
    if (params?.q?.trim()) {
      const q = params.q.trim();
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { slug: { contains: q, mode: 'insensitive' } },
        { excerpt: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [items, counts] = await Promise.all([
      this.prisma.shopContent.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }],
      }),
      this.prisma.shopContent.groupBy({
        by: ['kind', 'status'],
        _count: true,
      }),
    ]);

    let articlesCount = 0;
    let pagesCount = 0;
    let publishedCount = 0;
    let draftCount = 0;

    for (const c of counts) {
      if (c.kind === ShopContentKind.ARTICLE) articlesCount += c._count;
      if (c.kind === ShopContentKind.PAGE) pagesCount += c._count;
      if (c.status === ShopContentStatus.PUBLISHED) publishedCount += c._count;
      if (c.status === ShopContentStatus.DRAFT) draftCount += c._count;
    }

    return {
      items,
      stats: {
        total: articlesCount + pagesCount,
        articlesCount,
        pagesCount,
        publishedCount,
        draftCount,
      },
    };
  }

  async getById(id: string) {
    const item = await this.prisma.shopContent.findUnique({ where: { id } });
    if (!item) {
      throw new NotFoundException({
        error: 'CONTENT_NOT_FOUND',
        message: 'محتوای موردنظر یافت نشد',
      });
    }
    return item;
  }

  async create(dto: CreateShopContentDto, file?: Express.Multer.File) {
    const slug = this.normalizeSlug(dto.slug, dto.title);
    await this.assertUniqueSlug(slug);

    const status = dto.status ?? ShopContentStatus.PUBLISHED;
    let coverImage: string | null = null;
    if (file) {
      coverImage = await this.storeCover(file);
    }

    return this.prisma.shopContent.create({
      data: {
        kind: dto.kind ?? ShopContentKind.ARTICLE,
        title: dto.title.trim(),
        slug,
        excerpt: dto.excerpt?.trim() || null,
        body: dto.body.trim(),
        coverImage,
        status,
        publishedAt: status === ShopContentStatus.PUBLISHED ? new Date() : null,
      },
    });
  }

  async update(id: string, dto: UpdateShopContentDto) {
    const existing = await this.getById(id);

    let nextSlug: string | undefined;
    if (dto.slug !== undefined) {
      nextSlug = this.normalizeSlug(dto.slug, dto.title ?? existing.title);
      if (nextSlug !== existing.slug) {
        await this.assertUniqueSlug(nextSlug, id);
      }
    }

    let publishedAt = existing.publishedAt;
    if (
      dto.status === ShopContentStatus.PUBLISHED &&
      existing.publishedAt == null
    ) {
      publishedAt = new Date();
    }

    return this.prisma.shopContent.update({
      where: { id },
      data: {
        ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(nextSlug !== undefined ? { slug: nextSlug } : {}),
        ...(dto.excerpt !== undefined
          ? { excerpt: dto.excerpt.trim() || null }
          : {}),
        ...(dto.body !== undefined ? { body: dto.body.trim() } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        publishedAt,
      },
    });
  }

  async replaceCover(id: string, file: Express.Multer.File | undefined) {
    const existing = await this.getById(id);
    if (!file) {
      throw new BadRequestException({
        error: 'IMAGE_REQUIRED',
        message: 'فایل تصویر کاور انتخاب نشده است',
      });
    }
    const coverImage = await this.storeCover(file);
    this.unlinkQuiet(existing.coverImage);
    return this.prisma.shopContent.update({
      where: { id },
      data: { coverImage },
    });
  }

  async removeCover(id: string) {
    const existing = await this.getById(id);
    this.unlinkQuiet(existing.coverImage);
    return this.prisma.shopContent.update({
      where: { id },
      data: { coverImage: null },
    });
  }

  async remove(id: string) {
    const existing = await this.getById(id);
    await this.prisma.shopContent.delete({ where: { id } });
    this.unlinkQuiet(existing.coverImage);
    return { ok: true };
  }

  private async assertUniqueSlug(slug: string, ignoreId?: string) {
    const found = await this.prisma.shopContent.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (found && found.id !== ignoreId) {
      throw new ConflictException({
        error: 'SLUG_TAKEN',
        message: `نامک (Slug) «${slug}» قبلاً برای مطلب دیگری ثبت شده است`,
      });
    }
  }

  private async storeCover(file: Express.Multer.File): Promise<string> {
    const p = await this.images.process(file);
    const base = `content-${Date.now()}-${p.sha256.slice(0, 8)}`;
    writeFileSync(join(this.contentStoragePath, `${base}.jpg`), p.mainBuffer);
    return `/storage/content/${base}.jpg`;
  }

  private unlinkQuiet(url: string | null) {
    if (!url || !url.startsWith('/storage/content/')) return;
    try {
      const abs = join(process.cwd(), url.replace(/^\//, ''));
      if (existsSync(abs)) unlinkSync(abs);
    } catch {
      /* نادیده‌گرفتن خطای فایل */
    }
  }
}
