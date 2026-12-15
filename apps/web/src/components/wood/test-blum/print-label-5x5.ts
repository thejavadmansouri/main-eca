/**
 * چاپ و پیش‌نمایش لیبل ۵×۵ سانتی‌متر (۵۰×۵۰ میلی‌متر) پرینترهای حرارتی کارگاهی
 */

import QRCode from 'qrcode';
import {
  buildPieceLabelData,
  normalizeEdgeBand,
  type LabelOrderLike,
  type PieceLabelData,
} from '@/lib/piece-label';
import {
  formatLinerLabelFa,
  formatMiterLabelFa,
  formatSteelStripLabelFa,
} from '@/lib/door-spec-metadata';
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
  pieceLabel: PieceLabelData;
}

export async function generatePartLabelData({
  part,
  orderName = 'سفارش کارگاه کاردو',
  workflow,
  orderCode = '',
  order,
}: {
  part: PlacedPart | any;
  orderName?: string;
  workflow?: WorkflowStep[];
  orderCode?: string;
  order?: LabelOrderLike | null;
}): Promise<LabelData> {
  const wf = workflow || part.workflow || part.customWorkflowSteps;
  const pieceIndex = Number(part.pieceIndex) || 1;
  const pieceLabel = buildPieceLabelData(
    order
      ? {
          ...order,
          code: order.code || orderCode,
          projectTitle: order.projectTitle || orderName,
        }
      : {
          code: orderCode,
          projectTitle: orderName,
        },
    {
      ...part,
      workflow: wf,
    },
    pieceIndex,
  );

  const next = wf?.length
    ? getNextStation(wf)
    : {
        key: pieceLabel.nextStationCode.toLowerCase(),
        stationCode: pieceLabel.nextStationCode,
        badge: pieceLabel.nextStationBadge,
        title: pieceLabel.nextStationTitle,
      };

  const barcodeStr = pieceLabel.pieceCode;

  let qrDataUrl = '';
  try {
    // QR حاوی رشتهٔ خام کد قطعه (هرگز JSON نیست)
    qrDataUrl = await QRCode.toDataURL(barcodeStr, {
      width: 140,
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    });
  } catch (err) {
    console.error('Failed to generate QR code:', err);
  }

  // تحلیل ۴ لبه PVC با رعایت منطق edgeBand
  const edges = part.edges || {};
  const hasTop = Boolean(normalizeEdgeBand(edges.top ?? part.edgeL1) || part.pvc1mm);
  const hasBottom = Boolean(normalizeEdgeBand(edges.bottom ?? part.edgeL2) || part.pvc2mm || part.pvc1mm);
  const hasLeft = Boolean(normalizeEdgeBand(edges.left ?? part.edgeW1) || part.pvc1mm);
  const hasRight = Boolean(normalizeEdgeBand(edges.right ?? part.edgeW2) || part.pvc1mm);

  const pvcParts: string[] = [];
  if (hasTop && hasBottom && hasLeft && hasRight) {
    pvcParts.push('۴ طرف نوار');
  } else {
    if (hasTop || hasBottom) pvcParts.push(`${hasTop && hasBottom ? '۲' : '۱'}طول`);
    if (hasLeft || hasRight) pvcParts.push(`${hasLeft && hasRight ? '۲' : '۱'}عرض`);
  }
  const pvcEdgesText = pvcParts.length > 0 ? pvcParts.join(' + ') : 'بدون نوار';

  const features: string[] = [];
  const miterFeature = formatMiterLabelFa(part.miter);
  const linerFeature = formatLinerLabelFa(part.liner);
  const steelFeature = formatSteelStripLabelFa(part.steelStrip);
  if (miterFeature) features.push(miterFeature);
  if (linerFeature) features.push(linerFeature);
  if (steelFeature) features.push(steelFeature);
  if (pieceLabel.isCnc) features.push('ابزار CNC');

  return {
    orderName,
    partId: part.id || part.baseId || barcodeStr,
    partName: pieceLabel.partName,
    pieceIndex: pieceLabel.pieceIndex,
    totalPieces: pieceLabel.orderTotal,
    lengthMm: pieceLabel.lengthMm,
    widthMm: pieceLabel.widthMm,
    thicknessMm: pieceLabel.thicknessMm,
    material: pieceLabel.material,
    nextStationBadge: next.badge,
    nextStationTitle: next.title,
    qrDataUrl,
    pvcEdgesText,
    features,
    barcode: barcodeStr,
    pieceLabel,
  };
}
