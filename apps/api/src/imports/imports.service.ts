import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ImportRowStatus, Prisma } from '@prisma/client';
import { ConfirmImportDto } from './dto/confirm-import.dto';
import * as XLSX from 'xlsx';
import { randomUUID } from 'crypto';
import { StringMatcher } from './utils/string-matcher.util';
import { buildSearchTokens } from '../products/search-tokens';

export interface ParsedNumericCell {
  valid: boolean;
  value: number | null;
  raw?: string;
}

export function normalizeDigits(input: string): string {
  return input
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

function parseNumericCell(
  value: unknown,
  allowDecimal = true,
): ParsedNumericCell {
  if (value === undefined || value === null) {
    return { valid: true, value: null };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      return { valid: false, value: null, raw: String(value) };
    }
    if (!allowDecimal && !Number.isInteger(value)) {
      return { valid: false, value: null, raw: String(value) };
    }
    return {
      valid: true,
      value: allowDecimal ? Math.round(value * 100) / 100 : value,
    };
  }

  const normalized = normalizeDigits(String(value))
    .replace(/[\u200c\u200f]/g, '')
    .replace(/\u066B/g, '.')
    .trim();
  if (normalized === '') {
    return { valid: true, value: null };
  }

  const noSpace = normalized.replace(/[_\s]/g, '');
  let cleaned = noSpace;
  if (/[,٬،]/.test(noSpace)) {
    if (!/^\d{1,3}(?:[,٬،]\d{3})+(?:\.\d+)?$/.test(noSpace)) {
      return { valid: false, value: null, raw: String(value) };
    }
    cleaned = noSpace.replace(/[,٬،]/g, '');
  } else if (!/^\d+(?:\.\d+)?$/.test(noSpace)) {
    return { valid: false, value: null, raw: String(value) };
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { valid: false, value: null, raw: String(value) };
  }
  if (!allowDecimal && !Number.isInteger(parsed)) {
    return { valid: false, value: null, raw: String(value) };
  }
  return {
    valid: true,
    value: allowDecimal ? Math.round(parsed * 100) / 100 : parsed,
  };
}

@Injectable()
export class ImportsService {
  constructor(private readonly prisma: PrismaService) {}

  private parsePrice(value: any): ParsedNumericCell {
    return parseNumericCell(value, true);
  }

  private parseQuantity(value: any): ParsedNumericCell {
    return parseNumericCell(value, false);
  }

  async parseAndPreview(file: Express.Multer.File) {
    if (!file || !file.buffer) {
      throw new BadRequestException('فایلی برای آپلود دریافت نشد.');
    }

    const workbook = XLSX.read(file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) {
      throw new BadRequestException('شیت معتبری در فایل اکسل یافت نشد.');
    }

    const sheet = workbook.Sheets[sheetName];
    const rawRows: any[] = XLSX.utils.sheet_to_json(sheet);

    if (rawRows.length === 0) {
      throw new BadRequestException('فایل اکسل خالی است.');
    }

    const [brands, catalogs, vehicles] = await Promise.all([
      this.prisma.brand.findMany(),
      this.prisma.partCatalog.findMany(),
      this.prisma.vehicleModel.findMany(),
    ]);

    const importJob = await this.prisma.importJob.create({
      data: { fileName: file.originalname },
    });

    const rowsToCreate: Prisma.ImportRowCreateManyInput[] = [];
    const previewResult: any[] = [];

    for (let index = 0; index < rawRows.length; index++) {
      const row = rawRows[index];

      const productName = String(
        row['productName'] || row['نام قطعه'] || '',
      ).trim();
      const brandName = String(row['brand'] || row['برند'] || '').trim();
      const vehicleName = String(
        row['vehicleModel'] || row['خودرو'] || '',
      ).trim();
      const partNumber =
        row['partNumber'] || row['شماره فنی']
          ? String(row['partNumber'] || row['شماره فنی']).trim()
          : null;
      // بارکد کارخانه — چند نامِ رایجِ ستون پشتیبانی می‌شود. عددِ اکسل ممکن است
      // به‌صورت علمی (E+13) آمده باشد؛ در آن صورت round می‌کنیم تا رقم‌ها نریزند.
      const rawBarcode =
        row['factoryBarcode'] ?? row['بارکد'] ?? row['barcode'] ?? null;
      const factoryBarcode =
        rawBarcode === null ||
        rawBarcode === undefined ||
        String(rawBarcode).trim() === ''
          ? null
          : normalizeBarcodeCell(rawBarcode);
      const unit = String(row['unit'] || row['واحد'] || 'عدد').trim();

      const purchaseRes = this.parsePrice(
        row['purchasePrice'] ?? row['قیمت خرید'],
      );
      const saleRes = this.parsePrice(row['salePrice'] ?? row['قیمت فروش']);
      const wholesaleRes = this.parsePrice(
        row['wholesalePrice'] ?? row['قیمت عمده'],
      );
      const quantityRes = this.parseQuantity(row['quantity'] ?? row['تعداد']);

      const rowErrors: string[] = [];
      if (!purchaseRes.valid) {
        rowErrors.push(`قیمت خرید نامعتبر: «${purchaseRes.raw}»`);
      }
      if (!saleRes.valid) {
        rowErrors.push(`قیمت فروش نامعتبر: «${saleRes.raw}»`);
      }
      if (!wholesaleRes.valid) {
        rowErrors.push(`قیمت عمده نامعتبر: «${wholesaleRes.raw}»`);
      }
      if (!quantityRes.valid) {
        rowErrors.push(`تعداد نامعتبر: «${quantityRes.raw}»`);
      }

      const matchedBrand = brands.find((b) =>
        StringMatcher.matches(brandName, b.name, b.aliases),
      );

      const matchedCatalog = catalogs.find((c) =>
        StringMatcher.matches(productName, c.name, c.aliases),
      );

      const matchedVehicle = vehicles.find((v) =>
        StringMatcher.matches(vehicleName, v.name, v.aliases),
      );

      let status: ImportRowStatus = ImportRowStatus.READY;
      if (rowErrors.length > 0) {
        status = ImportRowStatus.FAILED;
      } else if (brandName && !matchedBrand) {
        status = ImportRowStatus.NEW_BRAND;
      } else if (productName && !matchedCatalog) {
        status = ImportRowStatus.NEW_PART;
      } else if (vehicleName && !matchedVehicle) {
        status = ImportRowStatus.NEW_VEHICLE;
      }

      rowsToCreate.push({
        jobId: importJob.id,
        rowNumber: index + 1,
        productName: productName || 'بدون نام',
        brandName: brandName || null,
        vehicleModelName: vehicleName || null,
        partNumber: partNumber || null,
        factoryBarcode,
        unit: unit || 'عدد',
        purchasePrice: purchaseRes.value !== null ? purchaseRes.value : 0,
        salePrice: saleRes.value !== null ? saleRes.value : 0,
        wholesalePrice: wholesaleRes.value !== null ? wholesaleRes.value : 0,
        matchedBrandId: matchedBrand?.id || null,
        matchedCatalogId: matchedCatalog?.id || null,
        matchedVehicleId: matchedVehicle?.id || null,
        rawData:
          quantityRes.value !== null ? { quantity: quantityRes.value } : undefined,
        error: rowErrors.length > 0 ? rowErrors.join('؛ ') : null,
        status: status as ImportRowStatus,
      });

      previewResult.push({
        row: index + 1,
        productName,
        brand: brandName,
        matchedBrand: !!matchedBrand,
        partCatalog: matchedCatalog ? matchedCatalog.name : productName,
        matchedPart: !!matchedCatalog,
        vehicle: vehicleName,
        matchedVehicle: !!matchedVehicle,
        status,
        ...(rowErrors.length > 0 ? { errors: rowErrors } : {}),
      });
    }

    await this.prisma.importRow.createMany({
      data: rowsToCreate,
    });

    const failedRowsCount = previewResult.filter(
      (r) => r.status === ImportRowStatus.FAILED,
    ).length;

    if (typeof (this.prisma.importJob as any)?.update === 'function') {
      await this.prisma.importJob.update({
        where: { id: importJob.id },
        data: {
          totalRows: previewResult.length,
          failedRows: failedRowsCount,
        },
      });
    }

    return {
      importId: importJob.id,
      totalRows: previewResult.length,
      failedRowsCount,
      preview: previewResult,
    };
  }

  async confirmImport(importId: string, dto: ConfirmImportDto) {
    // شناسه‌ی یکتای همین اجرا — پایه‌ی بارکدهای داخلی. با Date.now() تنها، دو
    // ایمپورت در یک میلی‌ثانیه بارکد یکسان می‌ساختند و به unique constraint می‌خوردند.
    const runToken = randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase();
    const createMissing = dto?.createMissingEntities !== false;

    return await this.prisma.$transaction(
      async (tx) => {
        if (typeof (tx as any).$queryRaw === 'function') {
          await (tx as any).$queryRaw`
            SELECT "id" FROM "ImportJob" WHERE "id" = ${importId} FOR UPDATE
          `;
        }

        const job = await tx.importJob.findUnique({
          where: { id: importId },
          include: { rows: true },
        });

        if (!job) {
          throw new NotFoundException('شناسه ایمپورت یافت نشد.');
        }
        if (job.status === 'COMPLETED') {
          throw new ConflictException('این فایل قبلاً اعمال شده است.');
        }

        let createdProductsCount = 0;
        let skippedFailedRows = 0;

        // بارکدها یکتای‌اند؛ اگر یک بارکد کارخانه تکراری باشد (در همین دسته یا در
        // دیتابیس)، نباید کل ایمپورت را خراب کند — فقط ردیفِ FACTORYِ تکراری را
        // نمی‌سازیم، خود کالا همچنان ایمپورت می‌شود.
        //
        // فقط بارکدهای همین دسته را می‌پرسیم، نه کل جدول: خواندن هر ۳۳هزار ردیف
        // داخل تراکنش، بودجه‌ی زمانی را همان اول می‌سوزاند.
        const candidateBarcodes = job.rows
          .map((r) => r.factoryBarcode)
          .filter((b): b is string => !!b);
        const existingBarcodes = new Set(
          candidateBarcodes.length === 0
            ? []
            : (
                await tx.productBarcode.findMany({
                  where: { barcode: { in: candidateBarcodes } },
                  select: { barcode: true },
                })
              ).map((b) => b.barcode),
        );
        const seenInBatch = new Set<string>();
        const defaultLocation =
          typeof (tx as any).location?.findFirst === 'function'
            ? await (tx as any).location.findFirst({
                orderBy: { createdAt: 'asc' },
                select: { id: true },
              })
            : null;
        const defaultLocationId: string | null = defaultLocation?.id ?? null;

        for (const row of job.rows) {
          if (row.status === ImportRowStatus.COMPLETED) {
            continue;
          }
          if (row.status === ImportRowStatus.FAILED) {
            skippedFailedRows++;
            continue;
          }

          let brandId = row.matchedBrandId;
          let catalogId = row.matchedCatalogId;
          let vehicleId = row.matchedVehicleId;

          if (!brandId && row.brandName) {
            const existingBrand = await tx.brand.findUnique({
              where: { name: row.brandName },
            });

            if (existingBrand) {
              brandId = existingBrand.id;
            } else if (createMissing) {
              const newBrand = await tx.brand.create({
                data: {
                  name: row.brandName,
                  aliases: [row.brandName],
                },
              });
              brandId = newBrand.id;
            }
          }

          if (!catalogId && row.productName) {
            const existingCatalog = await tx.partCatalog.findUnique({
              where: { name: row.productName },
            });

            if (existingCatalog) {
              catalogId = existingCatalog.id;
            } else if (createMissing) {
              const newCatalog = await tx.partCatalog.create({
                data: {
                  name: row.productName ?? 'بدون نام',
                  unit: row.unit || 'عدد',
                  aliases: [row.productName ?? 'بدون نام'],
                },
              });
              catalogId = newCatalog.id;
            }
          }

          if (!vehicleId && row.vehicleModelName) {
            const existingVehicle = await tx.vehicleModel.findFirst({
              where: { name: row.vehicleModelName },
            });

            if (existingVehicle) {
              vehicleId = existingVehicle.id;
            } else if (createMissing) {
              const newVehicle = await tx.vehicleModel.create({
                data: {
                  name: row.vehicleModelName,
                  startYear: 1300,
                  endYear: 1405,
                  aliases: [row.vehicleModelName],
                },
              });
              vehicleId = newVehicle.id;
            }
          }

          const generatedSku = `SKU-${runToken}-${row.rowNumber}`;

          // بارکد داخلی (چاپ لیبل) — مقدارش مشخص است تا همین‌جا رکورد بارکد هم ساخته شود.
          // runToken + rowNumber در سطح کل دیتابیس یکتاست.
          const internalBarcode = `WOS${runToken}${row.rowNumber}`;

          // بارکدها باید توی ProductBarcode هم باشند، وگرنه اسکنر فروشنده بارکد
          // کارخانه را پیدا نمی‌کند (resolveForSale از همین جدول می‌خواند).
          const barcodesToCreate: {
            barcode: string;
            type: 'INTERNAL' | 'FACTORY';
          }[] = [{ barcode: internalBarcode, type: 'INTERNAL' }];
          if (
            row.factoryBarcode &&
            !existingBarcodes.has(row.factoryBarcode) &&
            !seenInBatch.has(row.factoryBarcode)
          ) {
            barcodesToCreate.push({
              barcode: row.factoryBarcode,
              type: 'FACTORY',
            });
            seenInBatch.add(row.factoryBarcode);
          }

          const hasPositivePrice =
            (row.purchasePrice ?? 0) > 0 ||
            (row.salePrice ?? 0) > 0 ||
            (row.wholesalePrice ?? 0) > 0;

          const createdProduct = await tx.product.create({
            data: {
              name: row.productName ?? 'بدون نام',
              sku: generatedSku,
              internalBarcode,
              partNumber: row.partNumber,
              searchTokens: buildSearchTokens(
                row.productName ?? 'بدون نام',
                generatedSku,
                row.partNumber,
              ),
              unit: row.unit || 'عدد',
              partCatalogId: catalogId,
              brandId: brandId,
              vehicleModelId: vehicleId,
              barcodes: { create: barcodesToCreate },
              ...(hasPositivePrice
                ? {
                    prices: {
                      create: {
                        purchasePrice: row.purchasePrice ?? 0,
                        salePrice: row.salePrice ?? 0,
                        wholesalePrice: row.wholesalePrice ?? 0,
                      },
                    },
                  }
                : {}),
            },
          });

          const parsedQty = Number((row.rawData as any)?.quantity);
          const initialQty =
            Number.isFinite(parsedQty) && parsedQty > 0
              ? Math.floor(parsedQty)
              : 0;
          if (
            initialQty > 0 &&
            defaultLocationId &&
            typeof (tx as any).inventory?.create === 'function'
          ) {
            await (tx as any).inventory.create({
              data: {
                productId: createdProduct.id,
                locationId: defaultLocationId,
                quantity: initialQty,
              },
            });
            if (typeof (tx as any).inventoryLog?.create === 'function') {
              await (tx as any).inventoryLog.create({
                data: {
                  productId: createdProduct.id,
                  locationId: defaultLocationId,
                  quantity: initialQty,
                  action: 'IN',
                  note: 'موجودی اولیه از ورود اکسل',
                  ...(row.purchasePrice && row.purchasePrice > 0
                    ? { unitPrice: row.purchasePrice }
                    : {}),
                },
              });
            }
          }

          await tx.importRow.update({
            where: { id: row.id },
            data: { status: ImportRowStatus.COMPLETED },
          });

          createdProductsCount++;
        }

        if (typeof (tx.importJob as any)?.update === 'function') {
          await tx.importJob.update({
            where: { id: importId },
            data: {
              status: 'COMPLETED',
              successRows: createdProductsCount,
              failedRows: skippedFailedRows,
            },
          });
        }

        return {
          success: true,
          message:
            skippedFailedRows > 0
              ? `عملیات ایمپورت انجام شد (${skippedFailedRows} ردیف نامعتبر رد شدند).`
              : 'عملیات ایمپورت با موفقیت تایید و اعمال شد.',
          createdProducts: createdProductsCount,
          skippedFailedRows,
        };
      },
      {
        // هر ردیف چند کوئری دارد و یک اکسل واقعی هزاران ردیف است؛ با سقف پیش‌فرضِ
        // ۵ ثانیه‌ی Prisma، هر ایمپورتِ اندازه‌واقعی وسط کار rollback می‌شد.
        maxWait: 30_000,
        timeout: 30 * 60_000,
      },
    );
  }
}

/**
 * عددِ بارکدِ اکسل را به رشته‌ی کامل تبدیل می‌کند.
 *
 * اکسل اعداد بلند را به‌صورت علمی (مثل 1.23457E+13) ذخیره می‌کند و وقتی با
 * String() تبدیل شوند رقم‌های آخر می‌ریزند. برای بارکدها باید عددِ کاملِ ۱۳-۱۴
 * رقمی حفظ شود؛ اگر عددِ شناور است round + حذف اعشار می‌کنیم.
 */
function normalizeBarcodeCell(value: unknown): string {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? String(value) : String(Math.round(value));
  }

  const text = normalizeDigits(String(value))
    .replace(/[\u200c\u200f]/g, '')
    .trim();

  // اکسل گاهی خودِ رشته را علمی می‌دهد («1.23457E+13»). String() اینجا کمکی
  // نمی‌کند، پس باید به عدد برگردانده و کامل نوشته شود. صفرهای ابتدایی رشته‌های عادی حفظ می‌شوند.
  if (/^\d+(\.\d+)?[eE][+-]?\d+$/.test(text)) {
    const parsed = Number(text);
    if (Number.isFinite(parsed)) return BigInt(Math.round(parsed)).toString();
  }

  return text;
}
