/**
 * چاپ و پیش‌نمایش لیبل ۵×۵ سانتی‌متر (۵۰×۵۰ میلی‌متر) پرینترهای حرارتی کارگاهی
 */

import QRCode from 'qrcode';
import { getNextStation, type WorkflowStep } from './workflow-generator';
import type { PlacedPart } from './nesting-engine';

export interface LabelData {
  orderName: string;
  partId: string;
  partName: string;
  pieceIndex: number;
  totalPieces: number;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  material: string;
  nextStationBadge: string;
  nextStationTitle: string;
  qrDataUrl: string;
  pvcEdgesText: string;
  features: string[];
  barcode: string;
}

export async function generatePartLabelData({
  part,
  orderName = 'سفارش کارگاه کاردو',
  workflow,
  orderCode = '',
}: {
  part: PlacedPart | any;
  orderName?: string;
  workflow?: WorkflowStep[];
  orderCode?: string;
}): Promise<LabelData> {
  const wf = workflow || part.workflow;
  const next = getNextStation(wf);

  const barcodeStr = part.barcode || part.id || `CUT-${orderCode || 'ORD'}-${Math.floor(Math.random() * 10000)}`;

  let qrDataUrl = '';
  try {
    const qrPayload = JSON.stringify({
      code: barcodeStr,
      order: orderName,
      part: part.name,
      dims: `${part.finishedHeight || part.height || part.lengthMm}x${part.finishedWidth || part.width || part.widthMm}`,
      next: next.stationCode,
    });
    qrDataUrl = await QRCode.toDataURL(qrPayload, {
      width: 140,
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    });
  } catch (err) {
    console.error('Failed to generate QR code:', err);
  }

  // تحلیل ۴ لبه PVC
  const edges = part.edges || {};
  const hasTop = Boolean(edges.top || part.pvc1mm);
  const hasBottom = Boolean(edges.bottom || part.pvc2mm || part.pvc1mm);
  const hasLeft = Boolean(edges.left || part.pvc1mm);
  const hasRight = Boolean(edges.right || part.pvc1mm);

  const pvcParts: string[] = [];
  if (hasTop && hasBottom && hasLeft && hasRight) {
    pvcParts.push('۴ طرف نوار');
  } else {
    if (hasTop || hasBottom) pvcParts.push(`${hasTop && hasBottom ? '۲' : '۱'}طول`);
    if (hasLeft || hasRight) pvcParts.push(`${hasLeft && hasRight ? '۲' : '۱'}عرض`);
  }
  const pvcEdgesText = pvcParts.length > 0 ? pvcParts.join(' + ') : 'بدون نوار';

  const features: string[] = [];
  if (part.miter && part.miter !== 'none') features.push(`فارسی‌بر (${part.miter})`);
  if (part.liner && part.liner !== 'none') features.push(`لاینر (${part.liner === 'recessed' ? 'توکار' : 'روکار'})`);
  if (part.steelStrip && part.steelStrip !== 'none') features.push(`استیل (${part.steelStrip})`);
  if (part.isCnc) features.push('ابزار CNC');

  return {
    orderName,
    partId: part.id,
    partName: part.name || part.partName || 'قطعه کارگاهی',
    pieceIndex: part.pieceIndex || 1,
    totalPieces: part.totalPieces || part.count || 1,
    lengthMm: Number(part.finishedHeight || part.height || part.lengthMm || 0),
    widthMm: Number(part.finishedWidth || part.width || part.widthMm || 0),
    thicknessMm: Number(part.thickness || part.thicknessMm || 16),
    material: part.material || part.materialType || 'MDF ۱۶ میل',
    nextStationBadge: next.badge,
    nextStationTitle: next.title,
    qrDataUrl,
    pvcEdgesText,
    features,
    barcode: barcodeStr,
  };
}
