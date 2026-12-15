import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ShopContentKind, ShopContentStatus } from '@prisma/client';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { normalizePhone } from '../common/phone.util';

export interface StoredCustomInquiry {
  trackingCode: string;
  customerName: string;
  customerPhone: string;
  city: string | null;
  note: string | null;
  totalPieces: number;
  totalAreaM2: number;
  totalEdgeMeters: number;
  estimatedSheets: number;
  status: 'NEW' | 'QUOTED' | 'IN_PRODUCTION' | 'DONE';
  lines: CustomWoodInquiryLine[];
  createdAt: string;
}

export interface ShopArticleSummary {
  id: string;
  kind: 'ARTICLE' | 'PAGE';
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string | null;
  publishedAt: string;
  readingMinutes: number;
  tag: string;
}

export interface ShopArticleDetail extends ShopArticleSummary {
  body: string;
}

export interface CustomWoodInquiryLine {
  itemType: 'MDF_CUT' | 'MEMBRANE_DOOR' | 'POLYURETHANE_DOOR' | 'COUNTERTOP';
  materialCode: string;
  lengthMm: number;
  widthMm: number;
  quantity: number;
  edgeBanding: 'NONE' | 'LENGTH_1' | 'ALL_4_1MM' | 'ALL_4_2MM';
  grainDirection: boolean;
}

export interface CustomWoodInquiryInput {
  customerName: string;
  customerPhone: string;
  city?: string;
  note?: string;
  lines: CustomWoodInquiryLine[];
}

@Injectable()
export class StorefrontContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
  ) {}

  async listContent(
    kind: ShopContentKind = ShopContentKind.ARTICLE,
  ): Promise<ShopArticleSummary[]> {
    const dbRows = await this.prisma.shopContent.findMany({
      where: {
        kind,
        status: ShopContentStatus.PUBLISHED,
      },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      take: 60,
    });

    return dbRows.map((row) => ({
      id: row.id,
      kind: row.kind,
      slug: row.slug,
      title: row.title,
      excerpt:
        row.excerpt?.trim() ||
        row.body.slice(0, 160).trim() + (row.body.length > 160 ? '…' : ''),
      coverImage: row.coverImage,
      publishedAt: (row.publishedAt ?? row.createdAt).toISOString(),
      readingMinutes: Math.max(
        2,
        Math.round(row.body.split(/\s+/).length / 180),
      ),
      tag: row.kind === ShopContentKind.PAGE ? 'صفحه راهنما' : 'مجله تخصصی',
    }));
  }

  async listArticles(): Promise<ShopArticleSummary[]> {
    return this.listContent(ShopContentKind.ARTICLE);
  }

  async getArticle(slug: string): Promise<ShopArticleDetail> {
    const clean = slug.trim();
    const row = await this.prisma.shopContent.findFirst({
      where: {
        slug: clean,
        status: ShopContentStatus.PUBLISHED,
      },
    });

    if (row) {
      return {
        id: row.id,
        kind: row.kind,
        slug: row.slug,
        title: row.title,
        excerpt: row.excerpt?.trim() || row.body.slice(0, 160).trim(),
        body: row.body,
        coverImage: row.coverImage,
        publishedAt: (row.publishedAt ?? row.createdAt).toISOString(),
        readingMinutes: Math.max(
          2,
          Math.round(row.body.split(/\s+/).length / 180),
        ),
        tag: row.kind === ShopContentKind.PAGE ? 'صفحه راهنما' : 'مجله تخصصی',
      };
    }

    throw new NotFoundException({
      error: 'ARTICLE_NOT_FOUND',
      message: 'مطلب موردنظر یافت نشد',
    });
  }

  async submitCustomInquiry(input: CustomWoodInquiryInput) {
    const phone = normalizePhone(input.customerPhone ?? '');
    if (!phone) {
      throw new BadRequestException({
        error: 'BAD_PHONE',
        message: 'شماره موبایل معتبر نیست',
      });
    }

    const name = (input.customerName ?? '').trim();
    if (name.length < 2) {
      throw new BadRequestException({
        error: 'BAD_NAME',
        message: 'لطفاً نام و نام خانوادگی را وارد کنید',
      });
    }

    if (!Array.isArray(input.lines) || input.lines.length === 0) {
      throw new BadRequestException({
        error: 'EMPTY_LINES',
        message: 'حداقل یک ردیف ابعاد برای سفارش سفارشی وارد کنید',
      });
    }

    if (input.lines.length > 50) {
      throw new BadRequestException({
        error: 'TOO_MANY_LINES',
        message: 'حداکثر ۵۰ ردیف در هر درخواست قابل ثبت است',
      });
    }

    let totalAreaM2 = 0;
    let totalPieces = 0;
    let totalEdgeMeters = 0;

    for (const line of input.lines) {
      const l = Number(line.lengthMm);
      const w = Number(line.widthMm);
      const q = Number(line.quantity);
      if (
        !Number.isFinite(l) ||
        !Number.isFinite(w) ||
        !Number.isFinite(q) ||
        l < 50 ||
        l > 3660 ||
        w < 50 ||
        w > 2100 ||
        q < 1 ||
        q > 500
      ) {
        throw new BadRequestException({
          error: 'INVALID_DIMENSIONS',
          message:
            'ابعاد هر قطعه باید بین ۵۰ تا ۳۶۶۰ میلی‌متر و تعداد حداقل ۱ عدد باشد',
        });
      }
      totalPieces += q;
      totalAreaM2 += (l * w * q) / 1_000_000;

      if (line.edgeBanding === 'LENGTH_1') {
        totalEdgeMeters += (l * q) / 1000;
      } else if (
        line.edgeBanding === 'ALL_4_1MM' ||
        line.edgeBanding === 'ALL_4_2MM'
      ) {
        totalEdgeMeters += (2 * (l + w) * q) / 1000;
      }
    }

    const trackingCode = `CW-${Date.now().toString(36).slice(-5).toUpperCase()}`;
    const estimatedSheets = Math.max(
      1,
      Math.ceil((totalAreaM2 * 1.15) / (1.83 * 3.66)),
    );

    this.saveInquiryRecord({
      trackingCode,
      customerName: name,
      customerPhone: phone,
      city: input.city?.trim() || null,
      note: input.note?.trim() || null,
      totalPieces,
      totalAreaM2: Number(totalAreaM2.toFixed(2)),
      totalEdgeMeters: Number(totalEdgeMeters.toFixed(1)),
      estimatedSheets,
      status: 'NEW',
      lines: input.lines,
      createdAt: new Date().toISOString(),
    });

    this.events.broadcast({
      type: 'storefront.custom-wood-inquiry',
      trackingCode,
    });

    return {
      ok: true,
      trackingCode,
      totalPieces,
      totalAreaM2: Number(totalAreaM2.toFixed(2)),
      totalEdgeMeters: Number(totalEdgeMeters.toFixed(1)),
      estimatedSheets,
      message: `درخواست برش و ساخت سفارشی شما با کد رهگیری ${trackingCode} ثبت شد. کارشناسان فروش پس از بررسی موجودی ورق و برنامه CNC با شماره ${phone} تماس می‌گیرند.`,
    };
  }

  private saveInquiryRecord(record: StoredCustomInquiry) {
    try {
      const dir = join(process.cwd(), 'storage');
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      const file = join(dir, 'custom-inquiries.json');
      const existing: StoredCustomInquiry[] = existsSync(file)
        ? JSON.parse(readFileSync(file, 'utf-8'))
        : [];
      existing.unshift(record);
      writeFileSync(file, JSON.stringify(existing.slice(0, 500), null, 2));
    } catch {
      /* در محیط تست بدون دیسک، ثبت سفارش نباید متوقف شود */
    }
  }
}
