/**
 * تبدیل خروجی مدل طراحی به ردیف‌های قابل استفاده در لیست برش سفارش.
 *
 * قواعد:
 * - قطعات یراق (HARDWARE) وارد لیست برش ورق نمی‌شوند.
 * - شیشه (GLASS) با جنس مستقل GLASS و sheetNestable = false ثبت می‌شود تا
 *   وارد چیدمان ورق MDF/HDF نشود و در سفارش خرید شیشه تفکیک گردد.
 * - هر نمونه محصول/یونیت تیراژ مستقل خودش (unitRun) را دارد؛ افزایش تیراژ یک
 *   یونیت تعداد محصول دیگر را تغییر نمی‌دهد.
 * - تاج یا پاخور مشترک بین چند یونیت (sharedGroupKey) فقط یک بار در قطعات و
 *   برآورد وارد می‌شود.
 * - snapshot کامل طرح همراه هر ردیف می‌رود تا نسخهٔ سفارش ثابت بماند.
 */

import { partSnapshot } from "./engine";
import type {
  CncOperation,
  DesignBuild,
  DesignPart,
  DesignPartSnapshot,
  GlassSpec,
  PartCategory,
  PartInstallMeta,
} from "./types";

export interface AppliedDesignPart {
  id: string;
  designInstanceId: string;
  name: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  /** تعداد برای یک یونیت / یک واحد محصول */
  quantityPerUnit: number;
  /** تیراژ مستقل همین یونیت / ردیف محصول */
  unitRun: number;
  /** جمع کل این قطعه در سفارش = quantityPerUnit × unitRun */
  count: number;
  partType: "CARCASS" | "DOOR" | "DRAWER" | "BACK" | "SHELF" | "RAIL" | "GLASS" | "CUSTOM";
  partCategory: PartCategory;
  material: string;
  rawMaterial: string;
  materialCore: string;
  grain: "VERTICAL" | "HORIZONTAL" | "NONE";
  edgeL1?: string;
  edgeL2?: string;
  edgeW1?: string;
  edgeW2?: string;
  design?: DesignBuild;
  designPartKey?: string;
  designWorkFace?: "FRONT" | "BACK" | "EDGE";
  designOps?: CncOperation[];
  designRoute?: DesignBuild["routes"][number] | null;
  designStatus?: string;
  designSnapshot?: DesignPartSnapshot;
  glassSpec?: GlassSpec;
  installMeta?: PartInstallMeta;
  unitName?: string;
  installPosition?: string;
  leafSide?: PartInstallMeta["leafSide"];
  continuousGrain?: boolean;
  grainGroupCode?: string;
  sharedGroupKey?: string;
  /** آیا این قطعه در چیدمان ورق (برش MDF/HDF/PVC) لحاظ شود؟ شیشه، اکسسوری فلزی و یراق خیر. */
  sheetNestable?: boolean;
}

function mapPartType(part: DesignPart): AppliedDesignPart["partType"] {
  if (part.category === "GLASS") return "GLASS";
  if (part.installMeta?.usageKind === "DRAWER_FRONT") return "DRAWER";
  if (part.category === "FRONT" || part.category === "COLUMN") return "DOOR";
  if (part.category === "CARCASS") return "CARCASS";
  if (part.category === "SHELF") return "SHELF";
  if (part.category === "BACK") return "BACK";
  return "CUSTOM";
}

export function toAppliedParts(
  build: DesignBuild,
  opts?: { instanceId?: string; unitRun?: number; unitName?: string },
): AppliedDesignPart[] {
  const instanceId =
    opts?.instanceId ||
    `${build.templateCode}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const unitRun = Math.max(1, Math.round(opts?.unitRun ?? 1));
  const unitName = opts?.unitName || String(build.params.unitName || build.nameFa);

  return build.parts
    .filter((part) => part.category !== "HARDWARE")
    .filter((part) => part.final.lengthMm > 0 && part.final.widthMm > 0 && part.final.thicknessMm > 0)
    .map((part) => {
      const finalUnitName = opts?.unitName || part.installMeta?.unitName || unitName;
      const sideText =
        part.installMeta?.leafSide === "LEFT"
          ? "لنگه چپ"
          : part.installMeta?.leafSide === "RIGHT"
            ? "لنگه راست"
            : part.name;
      const enrichedPart: DesignPart = {
        ...part,
        installMeta: {
          ...part.installMeta,
          unitCode: part.installMeta?.unitCode || build.templateCode,
          unitName: finalUnitName,
          unitInstanceId: instanceId,
          installPosition: opts?.unitName
            ? `${finalUnitName} — ${sideText}`
            : part.installMeta?.installPosition || `${finalUnitName} — ${part.name}`,
          installLabelText: opts?.unitName
            ? `${finalUnitName} | ${sideText}`
            : part.installMeta?.installLabelText || `${finalUnitName} | ${part.name}`,
        },
      };
      const snapshot = partSnapshot(build, enrichedPart, instanceId);
      const qtyPerUnit = Math.max(1, Math.round(part.quantityPerUnit));
      const isShared = Boolean(enrichedPart.installMeta?.sharedGroupKey);
      const totalCount = isShared ? qtyPerUnit : qtyPerUnit * unitRun;
      const isSheetBoard =
        part.category !== "GLASS" &&
        part.category !== "ACCESSORY" &&
        part.material.core !== "GLASS" &&
        part.material.core !== "METAL" &&
        part.material.core !== "LED";

      return {
        id: `${instanceId}:${part.key}`,
        designInstanceId: instanceId,
        name: part.name,
        lengthMm: Math.round(part.final.lengthMm),
        widthMm: Math.round(part.final.widthMm),
        thicknessMm: Math.round(part.final.thicknessMm),
        quantityPerUnit: qtyPerUnit,
        unitRun,
        count: totalCount,
        partType: mapPartType(enrichedPart),
        partCategory: part.category,
        material: part.material.code,
        rawMaterial: part.material.code,
        materialCore: part.material.core,
        grain: part.grain,
        edgeL1: part.edge.L1,
        edgeL2: part.edge.L2,
        edgeW1: part.edge.W1,
        edgeW2: part.edge.W2,
        // کپی عمیق: ویرایش بعدی کتابخانه نباید snapshot سفارش را تغییر دهد
        design: JSON.parse(JSON.stringify(build)) as DesignBuild,
        designPartKey: part.key,
        designWorkFace: part.workFace,
        designOps: snapshot.cncOps,
        designRoute: snapshot.route,
        designStatus: snapshot.readiness.production,
        designSnapshot: JSON.parse(JSON.stringify(snapshot)) as DesignPartSnapshot,
        ignoreSectionRun: true,
        glassSpec: part.glassSpec ? { ...part.glassSpec } : undefined,
        installMeta: enrichedPart.installMeta,
        unitName: enrichedPart.installMeta?.unitName,
        installPosition: enrichedPart.installMeta?.installPosition,
        leafSide: enrichedPart.installMeta?.leafSide,
        continuousGrain: enrichedPart.installMeta?.continuousGrain,
        grainGroupCode: enrichedPart.installMeta?.grainGroupCode,
        sharedGroupKey: enrichedPart.installMeta?.sharedGroupKey,
        sheetNestable: isSheetBoard,
      };
    });
}

/**
 * تغییر تیراژ یک نمونه یونیت/محصول مستقل (designInstanceId) بدون تغییر سایر محصولات سفارش.
 */
export function setInstanceRun<T extends Partial<AppliedDesignPart> & { count: number }>(
  parts: T[],
  designInstanceId: string,
  nextRun: number,
): T[] {
  const run = Math.max(1, Math.round(nextRun));
  return parts.map((part) => {
    if (part.designInstanceId !== designInstanceId) return part;
    const perUnit = Math.max(1, Math.round(part.quantityPerUnit ?? part.count ?? 1));
    const isShared = Boolean(part.sharedGroupKey || part.installMeta?.sharedGroupKey);
    return {
      ...part,
      quantityPerUnit: perUnit,
      unitRun: run,
      count: isShared ? perUnit : perUnit * run,
    };
  });
}

/**
 * ادغام قطعات مشترک بین چند یونیت (مانند تاج مشترک یا پاخور مشترک) تا فقط یک بار
 * با طول تجمیعی در لیست قطعات و برآورد متریال وارد شوند.
 */
export function deduplicateSharedParts<
  T extends {
    id: string;
    name: string;
    widthMm: number;
    lengthMm: number;
    count: number;
    unitRun?: number;
    quantityPerUnit?: number;
    sharedGroupKey?: string;
    installMeta?: PartInstallMeta;
  },
>(parts: T[]): T[] {
  const out: T[] = [];
  const sharedByKey = new Map<string, { index: number; totalSpanMm: number; unitNames: string[] }>();

  for (const part of parts) {
    const groupKey = part.sharedGroupKey || part.installMeta?.sharedGroupKey;
    if (!groupKey) {
      out.push(part);
      continue;
    }
    const run = Math.max(1, part.unitRun ?? 1);
    const spanContribution = Math.max(part.widthMm, part.lengthMm) * run;
    const minorDim = Math.min(part.widthMm, part.lengthMm);
    const uName = part.installMeta?.unitName || part.name;
    const existing = sharedByKey.get(groupKey);
    if (!existing) {
      const cloned: T = {
        ...part,
        count: 1,
        quantityPerUnit: 1,
        unitRun: 1,
        widthMm: spanContribution,
        lengthMm: minorDim,
      };
      sharedByKey.set(groupKey, { index: out.length, totalSpanMm: spanContribution, unitNames: [uName] });
      out.push(cloned);
    } else {
      existing.totalSpanMm += spanContribution;
      if (!existing.unitNames.includes(uName)) existing.unitNames.push(uName);
      const target = out[existing.index];
      out[existing.index] = {
        ...target,
        widthMm: existing.totalSpanMm,
        lengthMm: minorDim,
        count: 1,
        quantityPerUnit: 1,
        unitRun: 1,
        name: `${target.name} (مشترک: ${existing.unitNames.join(" + ")})`,
      };
    }
  }
  return out;
}
