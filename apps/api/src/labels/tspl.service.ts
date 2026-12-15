import { Injectable, Logger } from '@nestjs/common';
import * as QRCode from 'qrcode';
import sharp from 'sharp';
import { renderCncDrawingBitmap } from './label-drawing';

/**
 * چاپ لیبل روی پرینتر حرارتی TSC با زبان TSPL.
 *
 * چرا نه HTML→تصویر:
 *  - بارکدی که خودِ پرینتر می‌کشد با نقطه‌های خودش تراز است و همیشه خوانده
 *    می‌شود؛ بارکد تصویری با مقیاس‌گیری لبه‌هایش می‌لغزد و اسکنر گاهی ردش می‌کند.
 *  - رندر کل لیبل با مرورگر یعنی حمل Chromium (~۳۰۰MB) داخل نصب‌کننده‌ی ویندوز.
 *
 * چرا متن فارسی باز هم تصویر است:
 *  فونت‌های داخلی TSC لاتین‌اند و پرینتر شکل‌دهی و اتصال حروف فارسی را بلد نیست.
 *  حتی با ریختن فونت فارسی در حافظه‌ی پرینتر، حروف جدا از هم چاپ می‌شوند. پس
 *  فقط همان یک تکه متن سمت سرور رَستر می‌شود — با `sharp` که از قبل در پروژه
 *  هست و Pango پشتش شکل‌دهی درست فارسی را انجام می‌دهد.
 */

export interface LabelSize {
  /** میلی‌متر. عرض هر برچسب روی رول. */
  widthMm: number;
  heightMm: number;
  /** فاصله‌ی بین دو لیبل روی رول. */
  gapMm: number;
  /** عرض فیزیکی تکهٔ رول (مثلاً ۱۰۴). اگر نباشد = تک‌ستونه. */
  mediaWidthMm?: number | null;
}

export interface LocationLabelInput {
  /** مقدار داخل QR (معمولاً barcode موقعیت). */
  barcode: string;
  /** عدد درشت کنار QR (مثل 100200_big). */
  shortNum: string;
}

export interface ProductLabelInput {
  /** بارکدی که اسکن می‌شود. */
  barcode: string;
  /** نام کالا — فارسی، به‌صورت بیت‌مپ چاپ می‌شود. */
  name: string;
}

export interface WorkshopRichLabelInput {
  /** عنوان اصلی فارسی در بالای برچسب (مثلاً بچ رنگ، نام قطعه یا رول روکش). */
  title: string;
  /** خط دوم اطلاعات (کد سفارش، کد رنگ، ابعاد). */
  subtitle?: string | null;
  /** خط سوم متادیتا (وزن، مهلت مصرف، نوار لبه، اپراتور). */
  metaLine?: string | null;
  /** مقدار بارکد استاندارد Code128 یا QR. */
  barcode: string;
  /** حالت فقط-QR بدون بارکد خطی Code128 (استاندارد ۵۰×۵۰ کارگاهی). */
  qrOnly?: boolean;
  /** شماره قطعه در کل سفارش و تعداد کل قطعات سفارش (مثلاً 7/200). */
  pieceSeq?: number | null;
  totalOrderPieces?: number | null;
  /** نام قطعه برای چیدمان ۵۰×۵۰. */
  partName?: string | null;
  /** نام یونیت · لنگه · محل نصب (در صورت وجود در designSnapshot.installMeta). */
  installMetaLine?: string | null;
  /** ابعاد قطعه و علامت رگه (مثلاً 720×400×16 mm ↕). */
  dimensionsLine?: string | null;
  /** نام کوتاه جنس ورق. */
  materialLine?: string | null;
  /** وضعیت نوار ۴ لبه (L1 L2 W1 W2). */
  edgesLine?: string | null;
  /** زنجیره ایستگاه‌ها (مثلاً SAW›EDGE›CNC›ASSM). */
  routeLine?: string | null;
  /** نام کوتاه مشتری + عنوان پروژه. */
  customerProjectLine?: string | null;
  /** آیا قطعه دارای مسیر یا عملیات CNC است؟ */
  isCnc?: boolean;
  /** شناسنامهٔ طراحی قطعه برای نقشهٔ ۲بعدی CNC و مشخصات فنی. */
  designSnapshot?: Record<string, any> | null;
  /** خط مشخصات فنی CNC (در صورت نبود، از designSnapshot استخراج می‌شود). */
  cncSpecLine?: string | null;
  /** عرض واقعی قطعه به میلی‌متر (برای fallback نقشهٔ CNC). */
  partWidthMm?: number | null;
  /** طول/ارتفاع واقعی قطعه به میلی‌متر (برای fallback نقشهٔ CNC). */
  partLengthMm?: number | null;
}

/** ۲۰۳ dpi = ۸ نقطه بر میلی‌متر. مدل‌های TSC رومیزی همین‌اند. */
const DOTS_PER_MM = 8;

@Injectable()
export class TsplService {
  private readonly logger = new Logger(TsplService.name);

  /**
   * لیبل کالا: بارکد + نام.
   *
   * قیمت عمداً روی لیبل نیست. قیمت با هر فروش به‌روز می‌شود، پس اگر روی لیبل
   * می‌رفت هر فروش یک لیبل را باطل می‌کرد. کد کالا هرگز عوض نمی‌شود.
   */
  async buildProductLabel(
    item: ProductLabelInput,
    size: LabelSize,
    copies = 1,
  ): Promise<Buffer> {
    const wDots = Math.round(size.widthMm * DOTS_PER_MM);

    // چیدمان از بالا: نام (دو سطر جا می‌شود)، بعد بارکد، بعد خودِ کد به لاتین.
    // ارقام و حروف لاتینِ بارکد را خود پرینتر می‌نویسد؛ فقط نام فارسی تصویر است.
    /*
     * بودجه‌ی ارتفاع باید کامل بسته شود، وگرنه متنِ خوانای زیر بارکد از پایین
     * لیبل بیرون می‌زند و چاپ نمی‌شود — چیزی که فقط با شمردن نقطه‌ها معلوم
     * می‌شود، نه با نگاه به دستورها.
     */
    const hDots = Math.round(size.heightMm * DOTS_PER_MM);
    const nameTop = mm(1.5);
    const nameHeightDots = Math.round(7 * DOTS_PER_MM);
    const barcodeTop = nameTop + nameHeightDots + mm(1);
    /** ارتفاع متنِ عددیِ زیر بارکد که خود پرینتر می‌نویسد (فونت ۲). */
    const hriDots = 24;
    const bottomMargin = mm(1);
    const barcodeHeightDots = Math.max(
      40,
      hDots - barcodeTop - hriDots - bottomMargin,
    );

    const name = await this.renderPersian(
      item.name,
      wDots - mm(2) * 2,
      nameHeightDots,
    );

    const parts: (string | Buffer)[] = [
      `SIZE ${size.widthMm} mm,${size.heightMm} mm\r\n`,
      `GAP ${size.gapMm} mm,0 mm\r\n`,
      'DIRECTION 1\r\n',
      'CLS\r\n',
      // نام فارسی به‌صورت بیت‌مپ تک‌بیتی
      this.bitmapCommand(mm(2), nameTop, name),
      // بارکد Code 128 — خود پرینتر می‌کشدش، پس همیشه خوانا است.
      // 2 = عرض میله‌ی باریک، 2 = نسبت، 0 = بدون چرخش، 2 = متن زیر بارکد وسط‌چین
      `BARCODE ${mm(2)},${barcodeTop},"128",${Math.max(barcodeHeightDots, 40)},2,0,2,2,"${escapeTspl(item.barcode)}"\r\n`,
      `PRINT ${Math.max(1, copies)},1\r\n`,
    ];

    return Buffer.concat(
      parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : p)),
    );
  }

  /**
   * لیبل چندخطی کارگاهی (قطعه MDF، قوطی بچ رنگ، رول روکش ممبران/فلیس، پرتی).
   * برای قطعات (`qrOnly: true`) لیبل ۵۰×۵۰ میلی‌متر فقط با QR خام (بدون Code128) و مشخصات فنی چاپ می‌شود؛
   * سایر لیبل‌ها اندازهٔ پیش‌فرض ۶۰×۴۰ میلی‌متر با Code128 را حفظ می‌کنند.
   */
  async buildWorkshopRichLabel(
    item: WorkshopRichLabelInput,
    size?: LabelSize,
    copies = 1,
  ): Promise<Buffer> {
    const isCnc = isCncWorkshopLabel(item);
    const useQr = Boolean(item.qrOnly || isCnc);
    const resolvedSize: LabelSize =
      size ??
      (useQr
        ? { widthMm: 50, heightMm: 50, gapMm: 2 }
        : { widthMm: 60, heightMm: 40, gapMm: 2 });

    if (useQr) {
      return this.buildWorkshopQrLabel(item, resolvedSize, copies, isCnc);
    }

    const wMm = Math.max(30, resolvedSize.widthMm || 60);
    const hMm = Math.max(25, resolvedSize.heightMm || 40);
    const gapMm = resolvedSize.gapMm ?? 2;
    const wDots = Math.round(wMm * DOTS_PER_MM);
    const hDots = Math.round(hMm * DOTS_PER_MM);
    const innerWidth = Math.max(80, wDots - mm(2) * 2);

    const parts: (string | Buffer)[] = [
      `SIZE ${wMm} mm,${hMm} mm\r\n`,
      `GAP ${gapMm} mm,0 mm\r\n`,
      'DIRECTION 1\r\n',
      'CLS\r\n',
    ];

    let cursorY = mm(1.5);
    const titleH = mm(5.5);
    const titleBmp = await this.renderPersian(item.title, innerWidth, titleH);
    parts.push(this.bitmapCommand(mm(2), cursorY, titleBmp));
    cursorY += titleH + mm(0.8);

    if (item.subtitle && item.subtitle.trim()) {
      const subH = mm(4.5);
      const subBmp = await this.renderPersian(item.subtitle.trim(), innerWidth, subH);
      parts.push(this.bitmapCommand(mm(2), cursorY, subBmp));
      cursorY += subH + mm(0.8);
    }

    if (item.metaLine && item.metaLine.trim()) {
      const metaH = mm(4.2);
      const metaBmp = await this.renderPersian(item.metaLine.trim(), innerWidth, metaH);
      parts.push(this.bitmapCommand(mm(2), cursorY, metaBmp));
      cursorY += metaH + mm(1);
    } else {
      cursorY += mm(0.8);
    }

    const hriDots = 24;
    const bottomMargin = mm(1.2);
    const barcodeHeightDots = Math.max(40, hDots - cursorY - hriDots - bottomMargin);

    parts.push(
      `BARCODE ${mm(2)},${cursorY},"128",${barcodeHeightDots},2,0,2,2,"${escapeTspl(item.barcode)}"\r\n`,
    );
    parts.push(`PRINT ${Math.max(1, Math.min(50, Math.floor(copies) || 1))},1\r\n`);

    return Buffer.concat(
      parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : p)),
    );
  }

  private async buildWorkshopQrLabel(
    item: WorkshopRichLabelInput,
    size: LabelSize,
    copies = 1,
    isCncOverride?: boolean,
  ): Promise<Buffer> {
    const isCnc = isCncOverride ?? isCncWorkshopLabel(item);
    const wMm = Math.max(30, size.widthMm || 50);
    const hMm = Math.max(30, size.heightMm || 50);
    const gapMm = size.gapMm ?? 2;
    const wDots = Math.round(wMm * DOTS_PER_MM);
    const hDots = Math.round(hMm * DOTS_PER_MM);
    const margin = mm(1.5);
    const innerWidth = Math.max(80, wDots - margin * 2);

    const parts: (string | Buffer)[] = [
      `SIZE ${wMm} mm,${hMm} mm\r\n`,
      `GAP ${gapMm} mm,0 mm\r\n`,
      'DIRECTION 1\r\n',
      'CLS\r\n',
    ];

    const hasCounter =
      typeof item.pieceSeq === 'number' &&
      item.pieceSeq > 0 &&
      typeof item.totalOrderPieces === 'number' &&
      item.totalOrderPieces > 0;

    // QR: ۱۵ میلی‌متر (۱۲۰×۱۲۰ نقطه) برای قطعات عادی، ۱۲ میلی‌متر (۹۶×۹۶ نقطه) برای قطعات CNC
    const targetQrDots = mm(isCnc ? 12 : 15);
    const qrDots = Math.min(
      targetQrDots,
      Math.max(72, Math.floor(Math.min(innerWidth, hDots) * 0.45)),
    );

    if (isCnc) {
      // هدر فشرده برای آزادسازی فضا برای نقشهٔ ۲بعدی CNC و مشخصات
      const headerY = 10;
      const headerH = 36;
      const counterWidth = hasCounter
        ? Math.min(mm(14), Math.round(innerWidth * 0.3))
        : 0;
      const codeWidth = hasCounter
        ? Math.max(80, innerWidth - counterWidth - mm(1))
        : innerWidth;

      const codeBmp = await this.renderBigNumber(item.barcode, codeWidth, headerH);
      parts.push(this.bitmapCommand(margin, headerY, codeBmp));

      if (hasCounter) {
        const counterText = `${item.pieceSeq}/${item.totalOrderPieces}`;
        const counterBmp = await this.renderBigNumber(counterText, counterWidth, 30);
        parts.push(
          this.bitmapCommand(wDots - margin - counterWidth, headerY + 3, counterBmp),
        );
      }

      // ردیف میانی CNC: نقشهٔ تک‌رنگ ۲بعدی (چپ) + مشخصات قطعه و QR ۱۲ میلی‌متری (راست)
      const bodyTop = headerY + headerH + 4;
      const drawingW = Math.min(
        208,
        Math.max(96, Math.floor((innerWidth * 0.56) / 8) * 8),
      );
      const drawingH = Math.min(192, Math.max(112, Math.round(hDots * 0.48)));
      const fallbackDims = parseFallbackDimsMm(item);

      const { spec: cncSpec, bitmap: drawingBmp } = await renderCncDrawingBitmap(
        item.designSnapshot,
        {
          widthDots: drawingW,
          heightDots: drawingH,
          fallbackWidthMm: fallbackDims.widthMm,
          fallbackHeightMm: fallbackDims.heightMm,
        },
      );
      parts.push(this.bitmapCommand(margin, bodyTop, drawingBmp));

      const rightX = margin + drawingW + mm(1);
      const rightWidth = Math.max(qrDots, wDots - margin - rightX);
      let rightY = bodyTop;

      const partNameText = (item.partName || item.title || '').trim();
      if (partNameText) {
        const partH = 30;
        const partBmp = await this.renderPersian(partNameText, rightWidth, partH);
        parts.push(this.bitmapCommand(rightX, rightY, partBmp));
        rightY += partH + 3;
      }

      if (item.installMetaLine && item.installMetaLine.trim()) {
        const installH = 22;
        const installBmp = await this.renderPersian(
          item.installMetaLine.trim(),
          rightWidth,
          installH,
        );
        parts.push(this.bitmapCommand(rightX, rightY, installBmp));
        rightY += installH + 3;
      }

      const dimsText = (item.dimensionsLine || item.subtitle || '').trim();
      let dimsRendered = false;
      if (dimsText && rightY + 22 + 4 + qrDots <= bodyTop + drawingH) {
        const dimsH = 22;
        const dimsBmp = await this.renderPersian(dimsText, rightWidth, dimsH);
        parts.push(this.bitmapCommand(rightX, rightY, dimsBmp));
        rightY += dimsH + 3;
        dimsRendered = true;
      }

      const qrBmp = await this.renderQrBitmap(item.barcode, qrDots);
      const qrX = rightX + Math.max(0, Math.floor((rightWidth - qrDots) / 2));
      const qrY = Math.min(
        bodyTop + drawingH - qrDots,
        Math.max(rightY + 2, bodyTop + drawingH - qrDots - 2),
      );
      parts.push(this.bitmapCommand(qrX, qrY, qrBmp));

      // بخش پایینی تمام‌عرض: خط مشخصات CNC + متریال + نوار لبه + مسیر + مشتری/پروژه
      let cursorY = bodyTop + drawingH + 4;
      const specText = (item.cncSpecLine && item.cncSpecLine.trim()) || cncSpec.specLine;
      const fullLines: Array<{
        text: string;
        heightDots: number;
        align: 'left' | 'right';
      }> = [{ text: specText, heightDots: 26, align: 'right' }];

      if (dimsText && !dimsRendered) {
        fullLines.push({ text: dimsText, heightDots: 22, align: 'right' });
      }
      if (item.materialLine && item.materialLine.trim()) {
        fullLines.push({
          text: item.materialLine.trim(),
          heightDots: 24,
          align: 'right',
        });
      }
      if (item.edgesLine && item.edgesLine.trim()) {
        fullLines.push({
          text: item.edgesLine.trim(),
          heightDots: 24,
          align: 'left',
        });
      }
      if (item.routeLine && item.routeLine.trim()) {
        fullLines.push({
          text: item.routeLine.trim(),
          heightDots: 24,
          align: 'left',
        });
      }
      if (item.customerProjectLine && item.customerProjectLine.trim()) {
        fullLines.push({
          text: item.customerProjectLine.trim(),
          heightDots: 24,
          align: 'right',
        });
      }
      if (fullLines.length === 1 && item.metaLine && item.metaLine.trim()) {
        fullLines.push({
          text: item.metaLine.trim(),
          heightDots: 24,
          align: 'right',
        });
      }

      const maxBottom = hDots - margin;
      for (const line of fullLines) {
        if (cursorY + line.heightDots > maxBottom) break;
        const bmp = await this.renderPersian(
          line.text,
          innerWidth,
          line.heightDots,
          line.align,
        );
        parts.push(this.bitmapCommand(margin, cursorY, bmp));
        cursorY += line.heightDots + 3;
      }

      parts.push(`PRINT ${Math.max(1, Math.min(50, Math.floor(copies) || 1))},1\r\n`);
      return Buffer.concat(
        parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : p)),
      );
    }

    // چیدمان قطعات عادی ۵۰×۵۰ میلی‌متر: هدر + QR ۱۵ میلی‌متری (۱۲۰×۱۲۰) + مشخصات فنی
    const headerY = margin;
    const headerH = mm(5.2);
    const counterWidth = hasCounter ? Math.min(mm(14), Math.round(innerWidth * 0.3)) : 0;
    const codeWidth = hasCounter ? Math.max(80, innerWidth - counterWidth - mm(1)) : innerWidth;

    const codeBmp = await this.renderBigNumber(item.barcode, codeWidth, headerH);
    parts.push(this.bitmapCommand(margin, headerY, codeBmp));

    if (hasCounter) {
      const counterText = `${item.pieceSeq}/${item.totalOrderPieces}`;
      const counterBmp = await this.renderBigNumber(counterText, counterWidth, mm(4.4));
      parts.push(
        this.bitmapCommand(wDots - margin - counterWidth, headerY + mm(0.4), counterBmp),
      );
    }

    // ردیف میانی: QR خام سمت چپ + مشخصات اصلی سمت راست
    const bodyTop = headerY + headerH + mm(0.8);
    const qrBmp = await this.renderQrBitmap(item.barcode, qrDots);
    parts.push(this.bitmapCommand(margin, bodyTop, qrBmp));

    const rightX = margin + qrDots + mm(1.5);
    const rightWidth = Math.max(60, wDots - margin - rightX);
    let rightY = bodyTop;

    const partNameText = (item.partName || item.title || '').trim();
    if (partNameText) {
      const partH = mm(5.2);
      const partBmp = await this.renderPersian(partNameText, rightWidth, partH);
      parts.push(this.bitmapCommand(rightX, rightY, partBmp));
      rightY += partH + mm(0.6);
    }

    if (item.installMetaLine && item.installMetaLine.trim()) {
      const installH = mm(3.8);
      const installBmp = await this.renderPersian(
        item.installMetaLine.trim(),
        rightWidth,
        installH,
      );
      parts.push(this.bitmapCommand(rightX, rightY, installBmp));
      rightY += installH + mm(0.6);
    }

    const dimsText = (item.dimensionsLine || item.subtitle || '').trim();
    let dimsRendered = false;
    if (dimsText && rightY + mm(3.6) <= bodyTop + qrDots + mm(2)) {
      const dimsH = mm(3.8);
      const dimsBmp = await this.renderPersian(dimsText, rightWidth, dimsH);
      parts.push(this.bitmapCommand(rightX, rightY, dimsBmp));
      rightY += dimsH + mm(0.6);
      dimsRendered = true;
    }

    // سطرهای عرض کامل زیر QR: متریال، ۴ ضلع نوار، زنجیره ایستگاه‌ها، مشتری + پروژه
    let cursorY = Math.max(rightY, bodyTop + qrDots + mm(0.8));
    const fullLines: Array<{ text: string; heightMm: number; align: 'left' | 'right' }> = [];

    if (dimsText && !dimsRendered) {
      fullLines.push({ text: dimsText, heightMm: 3.6, align: 'right' });
    }

    if (item.materialLine && item.materialLine.trim()) {
      fullLines.push({ text: item.materialLine.trim(), heightMm: 3.6, align: 'right' });
    }
    if (item.edgesLine && item.edgesLine.trim()) {
      fullLines.push({ text: item.edgesLine.trim(), heightMm: 3.6, align: 'left' });
    }
    if (item.routeLine && item.routeLine.trim()) {
      fullLines.push({ text: item.routeLine.trim(), heightMm: 3.4, align: 'left' });
    }
    if (item.customerProjectLine && item.customerProjectLine.trim()) {
      fullLines.push({ text: item.customerProjectLine.trim(), heightMm: 3.6, align: 'right' });
    }
    if (fullLines.length === 0 && item.metaLine && item.metaLine.trim()) {
      fullLines.push({ text: item.metaLine.trim(), heightMm: 3.8, align: 'right' });
    }

    const maxBottom = hDots - margin;
    for (const line of fullLines) {
      const lineH = mm(line.heightMm);
      if (cursorY + lineH > maxBottom) break;
      const bmp = await this.renderPersian(line.text, innerWidth, lineH, line.align);
      parts.push(this.bitmapCommand(margin, cursorY, bmp));
      cursorY += lineH + mm(0.5);
    }

    parts.push(`PRINT ${Math.max(1, Math.min(50, Math.floor(copies) || 1))},1\r\n`);
    return Buffer.concat(
      parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : p)),
    );
  }

  /**
   * رول لیبل کالا — مثل چیدمان قفسه/اپ فروشنده: SIZE = عرض رول × ارتفاع،
   * چند ستون مساوی، هر سلول نام (بیت‌مپ) + بارکد. صف = هر آیتم به تعداد
   * کپی‌اش؛ هر ردیفِ پر به تعداد ستون‌ها روی یک feed می‌نشیند.
   *
   * چرا این و نه buildProductLabel برای هر کالا: با SIZE 34mm تک‌ستونه، هر
   * لیبل یک استیکر را پر می‌کرد و بقیهٔ عرض رول هدر می‌رفت — لیبل‌ها یکی‌یکی
   * و پشت هم از رول می‌آمدند.
   */
  async buildProductRoll(
    items: { item: ProductLabelInput; copies: number }[],
    size: LabelSize,
  ): Promise<Buffer> {
    const mediaW = Math.max(
      size.widthMm,
      Math.round(size.mediaWidthMm && size.mediaWidthMm >= size.widthMm
        ? size.mediaWidthMm
        : 104),
    );
    const cols = Math.max(1, Math.floor(mediaW / size.widthMm));
    // تقسیم مساوی مثل رول قفسه — سلول‌ها روی ستون‌های die-cut می‌نشینند.
    const cellDots = Math.floor((mediaW * DOTS_PER_MM) / cols);
    const wDots = Math.round(size.widthMm * DOTS_PER_MM);
    const hDots = Math.round(size.heightMm * DOTS_PER_MM);

    const nameTop = mm(1.5);
    const nameHeightDots = Math.round(7 * DOTS_PER_MM);
    const barcodeTop = nameTop + nameHeightDots + mm(1);
    /** ارتفاع متنِ عددی زیر بارکد که خود پرینتر می‌نویسد (فونت ۲). */
    const hriDots = 24;
    const bottomMargin = mm(1);
    const barcodeHeightDots = Math.max(
      40,
      hDots - barcodeTop - hriDots - bottomMargin,
    );
    const maxNameWidth = Math.max(32, wDots - mm(2) * 2);

    const parts: (string | Buffer)[] = [
      `SIZE ${mediaW} mm,${size.heightMm} mm\r\n`,
      `GAP ${size.gapMm} mm,0 mm\r\n`,
      'DIRECTION 1\r\n',
    ];

    const queue: ProductLabelInput[] = [];
    for (const { item, copies } of items) {
      const n = Math.max(1, Math.min(500, Math.floor(copies) || 1));
      for (let c = 0; c < n; c++) queue.push(item);
    }

    // بیت‌مپ نام هر کالا فقط یک بار رندر می‌شود.
    const nameCache = new Map<string, Awaited<ReturnType<typeof this.renderPersian>>>();
    for (const item of queue) {
      if (!nameCache.has(item.name)) {
        nameCache.set(
          item.name,
          await this.renderPersian(item.name, maxNameWidth, nameHeightDots),
        );
      }
    }

    for (let start = 0; start < queue.length; start += cols) {
      const row = queue.slice(start, start + cols);
      parts.push('CLS\r\n');
      for (let slot = 0; slot < row.length; slot++) {
        const item = row[slot]!;
        const xOffset = slot * cellDots;
        parts.push(
          this.bitmapCommand(xOffset + mm(2), nameTop, nameCache.get(item.name)!),
        );
        // 2 = متن زیر بارکد وسط‌چین — همان پارامترهای لیبل تک‌ستونه.
        parts.push(
          // بدون پارامتر alignment — با آن، بارکد وسطِ کل عرض SIZE می‌افتد و
          // از سلولِ خودش بیرون می‌زند؛ با x مستقیم زیرِ اسمِ همان سلول.
          `BARCODE ${xOffset + mm(2)},${barcodeTop},"128",${barcodeHeightDots},2,0,2,2,"${escapeTspl(item.barcode)}"\r\n`,
        );
      }
      parts.push('PRINT 1,1\r\n');
    }

    return Buffer.concat(
      parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : p)),
    );
  }

  /**
   * رول قفسه مثل 100200_big: SIZE = عرض رول × ارتفاع، چند ستون مساوی،
   * هر سلول QR + عدد درشت.
   */
  async buildLocationRoll(
    labels: LocationLabelInput[],
    size: LabelSize,
  ): Promise<Buffer> {
    const mediaW = Math.max(
      size.widthMm,
      Math.round(size.mediaWidthMm && size.mediaWidthMm >= size.widthMm
        ? size.mediaWidthMm
        : 104),
    );
    const cols = Math.max(1, Math.floor(mediaW / size.widthMm));
    const cellDots = Math.floor((mediaW * DOTS_PER_MM) / cols);
    const hDots = Math.round(size.heightMm * DOTS_PER_MM);
    const pad = mm(2.2);
    const gap = mm(2);
    const qrDots = Math.max(
      24,
      Math.min(hDots - pad * 2, Math.min(mm(19), Math.round(cellDots * 0.55))),
    );

    const parts: (string | Buffer)[] = [
      `SIZE ${mediaW} mm,${size.heightMm} mm\r\n`,
      `GAP ${size.gapMm} mm,0 mm\r\n`,
      'DIRECTION 1\r\n',
    ];

    for (let start = 0; start < labels.length; start += cols) {
      const row = labels.slice(start, start + cols);
      parts.push('CLS\r\n');
      for (let slot = 0; slot < row.length; slot++) {
        const l = row[slot]!;
        const xOffset = slot * cellDots;
        const qrBmp = await this.renderQrBitmap(l.barcode, qrDots);
        parts.push(this.bitmapCommand(xOffset + pad, pad, qrBmp));
        const num = (l.shortNum || '?').trim() || '?';
        const textX = xOffset + pad + qrDots + gap;
        const textW = Math.max(32, cellDots - pad * 2 - qrDots - gap);
        const textH = Math.max(24, hDots - pad * 2);
        const numBmp = await this.renderBigNumber(num, textW, textH);
        parts.push(this.bitmapCommand(textX, pad, numBmp));
      }
      parts.push('PRINT 1,1\r\n');
    }

    return Buffer.concat(
      parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : p)),
    );
  }

  private async renderQrBitmap(
    data: string,
    sizeDots: number,
  ): Promise<{ widthBytes: number; height: number; data: Buffer }> {
    const png = await QRCode.toBuffer(data, {
      type: 'png',
      errorCorrectionLevel: 'M',
      margin: 1,
      width: sizeDots,
      color: { dark: '#000000', light: '#FFFFFF' },
    });
    const { data: raw, info } = await sharp(png)
      .resize(sizeDots, sizeDots, { fit: 'fill' })
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const widthBytes = Math.ceil(info.width / 8);
    const out = Buffer.alloc(widthBytes * info.height, 0xff);
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        const dark = raw[y * info.width + x]! < 128;
        if (!dark) continue;
        out[y * widthBytes + (x >> 3)] &= ~(0x80 >> (x & 7));
      }
    }
    return { widthBytes, height: info.height, data: out };
  }

  private async renderBigNumber(
    text: string,
    maxWidthDots: number,
    maxHeightDots: number,
  ): Promise<{ widthBytes: number; height: number; data: Buffer }> {
    const png = await sharp({
      text: {
        text: escapeXml(text),
        font: 'Arial Black, Helvetica-Bold, Arial, sans-serif',
        width: maxWidthDots,
        height: maxHeightDots,
        align: 'center',
        rgba: false,
      },
    })
      .greyscale()
      .png()
      .toBuffer();

    const { data, info } = await sharp(png)
      .resize({
        width: maxWidthDots,
        height: maxHeightDots,
        fit: 'contain',
        position: 'centre',
        background: { r: 0, g: 0, b: 0 },
      })
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const widthBytes = Math.ceil(info.width / 8);
    const out = Buffer.alloc(widthBytes * info.height, 0xff);
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        const lit = data[y * info.width + x]! > 127;
        if (!lit) continue;
        out[y * widthBytes + (x >> 3)] &= ~(0x80 >> (x & 7));
      }
    }
    return { widthBytes, height: info.height, data: out };
  }

  /**
   * متن فارسی → بیت‌مپ تک‌بیتیِ TSPL.
   *
   * TSPL بیت‌مپ را سطر به سطر و بیت به بیت می‌گیرد، و **۰ یعنی سیاه** (نقطه
   * می‌سوزد). این وارونه‌ی چیزی است که آدم انتظار دارد و منبع رایج خطاست:
   * اگر جا بیفتد، لیبل تمام‌سیاه با متن سفید بیرون می‌آید.
   */
  private async renderPersian(
    text: string,
    maxWidthDots: number,
    maxHeightDots: number,
    align: 'right' | 'left' = 'right',
  ): Promise<{ widthBytes: number; height: number; data: Buffer }> {
    const png = await sharp({
      text: {
        text: escapeXml(text),
        font: 'Vazirmatn, Tahoma, DejaVu Sans, sans-serif',
        width: maxWidthDots,
        height: maxHeightDots,
        align,
        rgba: false,
      },
    })
      .greyscale()
      .png()
      .toBuffer();

    const { data, info } = await sharp(png)
      .resize({
        width: maxWidthDots,
        height: maxHeightDots,
        fit: 'contain',
        position: align,
        background: { r: 0, g: 0, b: 0 },
      })
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    // TSPL هر سطر را به بایت‌های کامل گرد می‌کند.
    const widthBytes = Math.ceil(info.width / 8);
    const out = Buffer.alloc(widthBytes * info.height, 0xff); // 0xff = همه سفید

    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        // sharp متن را روشن روی زمینه‌ی تیره می‌دهد؛ روشن یعنی جوهر.
        const lit = data[y * info.width + x] > 127;
        if (!lit) continue;
        const byteIndex = y * widthBytes + (x >> 3);
        // پاک‌کردن بیت = سیاه
        out[byteIndex] &= ~(0x80 >> (x & 7));
      }
    }

    return { widthBytes, height: info.height, data: out };
  }

  private bitmapCommand(
    x: number,
    y: number,
    bmp: { widthBytes: number; height: number; data: Buffer },
  ): Buffer {
    // حالت 0 = بازنویسی. هدر متنی است و بدنه باینریِ خام.
    const header = Buffer.from(
      `BITMAP ${x},${y},${bmp.widthBytes},${bmp.height},0,`,
      'latin1',
    );
    return Buffer.concat([header, bmp.data, Buffer.from('\r\n', 'latin1')]);
  }
}

const mm = (v: number) => Math.round(v * DOTS_PER_MM);

/** نقل‌قول در دستور TSPL رشته را می‌شکند. */
function escapeTspl(v: string): string {
  return v.replace(/"/g, '');
}

function escapeXml(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function isCncWorkshopLabel(item: WorkshopRichLabelInput): boolean {
  if (item.isCnc) return true;
  const snap = item.designSnapshot;
  if (Array.isArray(snap?.cncOps) && snap.cncOps.length > 0) return true;
  if (Array.isArray(snap?.route?.steps)) {
    const hasCncStep = snap.route.steps.some((s: any) => {
      if (!s || s.active === false) return false;
      const code = String(s.stationCode || '').trim().toUpperCase();
      const kind = String(s.kind || '').trim().toUpperCase();
      return code === 'CNC' || code === 'CNC_DRILLING' || kind === 'CNC';
    });
    if (hasCncStep) return true;
  }
  if (
    item.routeLine &&
    item.routeLine.split(/[›>→,\s]+/).some((tok) => {
      const up = tok.trim().toUpperCase();
      return up === 'CNC' || up === 'CNC_DRILLING';
    })
  ) {
    return true;
  }
  return false;
}

function parseFallbackDimsMm(item: WorkshopRichLabelInput): {
  widthMm?: number;
  heightMm?: number;
} {
  if (
    typeof item.partWidthMm === 'number' &&
    item.partWidthMm > 0 &&
    typeof item.partLengthMm === 'number' &&
    item.partLengthMm > 0
  ) {
    return { widthMm: item.partWidthMm, heightMm: item.partLengthMm };
  }
  const source = item.dimensionsLine || item.subtitle || '';
  const m = source.match(/(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)/i);
  if (m) {
    const lengthMm = Number(m[1]);
    const widthMm = Number(m[2]);
    if (widthMm > 0 && lengthMm > 0) {
      return { widthMm, heightMm: lengthMm };
    }
  }
  return {};
}
