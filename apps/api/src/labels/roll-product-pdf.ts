/**
 * PDF واقعی رول حرارتی لیبل کالا — هر صفحه = عرض رول × ارتفاع برچسب،
 * با چند ستون مساوی، نام کالا (رندر فارسی)، بارکد برداری Code128 و متن زیر بارکد.
 */
import * as zlib from 'zlib';
import sharp from 'sharp';
import JsBarcode from 'jsbarcode';
import type { ProductLabelData, RollSheetOptions } from './label-template';

const PT_PER_MM = 72 / 25.4;

function pdfEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function escapeXml(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function encodeCode128Bits(text: string): string | null {
  const val = (text || '').trim();
  if (!val) return null;
  try {
    const out: { encodings?: Array<{ data?: string }> } = {};
    JsBarcode(out as any, val, {
      format: 'CODE128',
      displayValue: false,
      margin: 0,
    });
    const bits = out.encodings?.[0]?.data;
    return bits && /^[01]+$/.test(bits) ? bits : null;
  } catch {
    return null;
  }
}

async function renderPersianTextRgbFlate(
  text: string,
  widthPx: number,
  heightPx: number,
): Promise<{ w: number; h: number; raw: Buffer } | null> {
  const clean = text.trim();
  if (!clean) return null;
  try {
    const png = await sharp({
      text: {
        text: escapeXml(clean),
        font: 'Vazirmatn, Tahoma, DejaVu Sans, sans-serif',
        width: Math.max(20, widthPx),
        height: Math.max(10, heightPx),
        align: 'center',
        rgba: false,
      },
    })
      .greyscale()
      .negate()
      .png()
      .toBuffer();

    const { data, info } = await sharp(png)
      .resize({
        width: Math.max(20, widthPx),
        height: Math.max(10, heightPx),
        fit: 'contain',
        position: 'centre',
        background: { r: 255, g: 255, b: 255 },
      })
      .removeAlpha()
      .toColorspace('srgb')
      .raw()
      .toBuffer({ resolveWithObject: true });

    if (info.channels < 3) return null;
    let rgb: Buffer;
    if (info.channels === 3) {
      rgb = data;
    } else {
      rgb = Buffer.alloc(info.width * info.height * 3);
      for (let i = 0, j = 0; i < data.length; i += info.channels, j += 3) {
        rgb[j] = data[i]!;
        rgb[j + 1] = data[i + 1]!;
        rgb[j + 2] = data[i + 2]!;
      }
    }

    return {
      w: info.width,
      h: info.height,
      raw: zlib.deflateSync(rgb),
    };
  } catch {
    return null;
  }
}

/**
 * می‌سازد: Buffer فایل PDF-1.5 با MediaBox میلی‌متری دقیق برای رول لیبل کالا.
 */
export async function buildRollProductPdf(
  labels: ProductLabelData[],
  opts: RollSheetOptions,
): Promise<Buffer> {
  const stickerW = Math.max(20, Math.round(opts.widthMm));
  const hMm = Math.max(15, Math.round(opts.heightMm));
  const mediaW = Math.max(
    stickerW,
    Math.round(
      opts.mediaWidthMm && opts.mediaWidthMm >= stickerW
        ? opts.mediaWidthMm
        : stickerW,
    ),
  );
  const cols = Math.max(1, Math.floor(mediaW / stickerW));
  const cellWmm = mediaW / cols;

  const showName = opts.showName ?? true;
  const showText = opts.showBarcodeText ?? true;
  const footerText = (opts.footerText ?? '').trim();

  const pageW = mediaW * PT_PER_MM;
  const pageH = hMm * PT_PER_MM;
  const cellW = cellWmm * PT_PER_MM;
  const padX = 1.8 * PT_PER_MM;
  const padY = 1.2 * PT_PER_MM;
  const innerW = Math.max(10, cellW - padX * 2);
  const innerH = Math.max(10, pageH - padY * 2);

  const nameH = showName ? innerH * 0.28 : 0;
  const footerH = footerText ? innerH * 0.14 : 0;
  const textH = showText ? Math.min(8.5, innerH * 0.16) : 0;
  const gapY = 1.2;
  const barcodeH = Math.max(
    8,
    innerH -
      nameH -
      footerH -
      textH -
      (showName ? gapY : 0) -
      (showText ? gapY : 0) -
      (footerText ? gapY : 0),
  );

  // ~8 dots/mm rasterization for Persian text
  const textPxW = Math.max(60, Math.round((cellWmm - 3.6) * 8));
  const namePxH = Math.max(20, Math.round((nameH / PT_PER_MM) * 8));
  const footerPxH = Math.max(16, Math.round((footerH / PT_PER_MM) * 8));

  const objs: string[] = [];
  const addObj = (body: string): number => {
    objs.push(body);
    return objs.length;
  };

  const fontId = addObj(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  );
  const pagesId = addObj('PLACEHOLDER');
  const pageIds: number[] = [];

  const textImgCache = new Map<string, { id: number; w: number; h: number }>();

  const getTextXObject = async (
    text: string,
    wPx: number,
    hPx: number,
  ): Promise<{ id: number; w: number; h: number } | null> => {
    const key = `${wPx}x${hPx}:${text}`;
    const cached = textImgCache.get(key);
    if (cached) return cached;
    const rgb = await renderPersianTextRgbFlate(text, wPx, hPx);
    if (!rgb) return null;
    const id = addObj(
      `<< /Type /XObject /Subtype /Image /Width ${rgb.w} /Height ${rgb.h} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode ` +
        `/Length ${rgb.raw.length} >>\nstream\n` +
        rgb.raw.toString('latin1') +
        '\nendstream',
    );
    const entry = { id, w: rgb.w, h: rgb.h };
    textImgCache.set(key, entry);
    return entry;
  };

  const pageCount = Math.max(1, Math.ceil(labels.length / cols));
  for (let p = 0; p < pageCount; p++) {
    const slice = labels.slice(p * cols, p * cols + cols);
    if (slice.length === 0) break;

    const content: string[] = [];
    const xobjects: string[] = [];
    const seenXObjs = new Set<number>();

    for (let i = 0; i < slice.length; i++) {
      const lab = slice[i]!;
      const cellX = i * cellW;
      let topY = pageH - padY;

      if (showName && lab.name) {
        const img = await getTextXObject(lab.name, textPxW, namePxH);
        if (img) {
          const name = `Im${img.id}`;
          if (!seenXObjs.has(img.id)) {
            xobjects.push(`/${name} ${img.id} 0 R`);
            seenXObjs.add(img.id);
          }
          const imgY = topY - nameH;
          content.push('q');
          content.push(
            `${innerW.toFixed(3)} 0 0 ${nameH.toFixed(3)} ${(cellX + padX).toFixed(3)} ${imgY.toFixed(3)} cm`,
          );
          content.push(`/${name} Do`);
          content.push('Q');
        }
        topY -= nameH + gapY;
      }

      const bits = encodeCode128Bits(lab.barcode);
      const barcodeBottomY = topY - barcodeH;
      if (bits) {
        const barAreaW = innerW * 0.94;
        const barStartX = cellX + padX + (innerW - barAreaW) / 2;
        const modW = barAreaW / bits.length;
        content.push('q');
        content.push('0 0 0 rg');
        let idx = 0;
        while (idx < bits.length) {
          if (bits[idx] === '1') {
            let end = idx + 1;
            while (end < bits.length && bits[end] === '1') end++;
            const rx = barStartX + idx * modW;
            const rw = (end - idx) * modW;
            content.push(
              `${rx.toFixed(3)} ${barcodeBottomY.toFixed(3)} ${rw.toFixed(3)} ${barcodeH.toFixed(3)} re f`,
            );
            idx = end;
          } else {
            idx++;
          }
        }
        content.push('Q');
      }
      topY = barcodeBottomY - (showText ? gapY : 0);

      if (showText && lab.barcode) {
        const fontSize = Math.min(7.5, Math.max(5, textH * 0.85));
        const approxW = lab.barcode.length * fontSize * 0.54;
        const tx = Math.max(
          cellX + padX,
          cellX + padX + (innerW - approxW) / 2,
        );
        const baseline = topY - fontSize;
        content.push('BT');
        content.push(`/F1 ${fontSize.toFixed(2)} Tf`);
        content.push(`${tx.toFixed(3)} ${baseline.toFixed(3)} Td`);
        content.push(`(${pdfEscape(lab.barcode)}) Tj`);
        content.push('ET');
        topY -= textH + (footerText ? gapY : 0);
      }

      if (footerText) {
        const fImg = await getTextXObject(footerText, textPxW, footerPxH);
        if (fImg) {
          const name = `Im${fImg.id}`;
          if (!seenXObjs.has(fImg.id)) {
            xobjects.push(`/${name} ${fImg.id} 0 R`);
            seenXObjs.add(fImg.id);
          }
          const imgY = Math.max(padY, topY - footerH);
          content.push('q');
          content.push(
            `${innerW.toFixed(3)} 0 0 ${footerH.toFixed(3)} ${(cellX + padX).toFixed(3)} ${imgY.toFixed(3)} cm`,
          );
          content.push(`/${name} Do`);
          content.push('Q');
        }
      }
    }

    const streamBody = content.join('\n') + '\n';
    const compressed = zlib.deflateSync(Buffer.from(streamBody, 'latin1'));
    const contentId = addObj(
      `<< /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n` +
        compressed.toString('latin1') +
        '\nendstream',
    );

    const xo =
      xobjects.length > 0 ? `/XObject << ${xobjects.join(' ')} >>` : '';
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageW.toFixed(3)} ${pageH.toFixed(3)}] ` +
        `/Resources << /Font << /F1 ${fontId} 0 R >> ${xo} >> ` +
        `/Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  if (pageIds.length === 0) {
    throw new Error('هیچ صفحه‌ای برای PDF رول ساخته نشد');
  }

  const kids = pageIds.map((id) => `${id} 0 R`).join(' ');
  objs[pagesId - 1] = `<< /Type /Pages /Count ${pageIds.length} /Kids [ ${kids} ] >>`;
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  let pdf = '%PDF-1.5\n%\xE2\xE3\xCF\xD3\n';
  const xrefOffsets: number[] = [];
  for (let i = 0; i < objs.length; i++) {
    xrefOffsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xrefStart = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objs.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (const off of xrefOffsets) {
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}
