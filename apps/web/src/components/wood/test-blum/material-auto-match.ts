import type { Product } from "@/lib/types";
import { faToEn } from "@/lib/format";

export type MaterialFamily =
  | "FIBER"
  | "PVC_WATERPROOF"
  | "WALNUT"
  | "OAK"
  | "RAW_MDF"
  | "HIGHGLOSS"
  | "WHITE_MELAMINE"
  | "GENERIC_MDF"
  | "OTHER";

const STOPWORDS = new Set([
  "میل",
  "میلی",
  "میلیمتر",
  "mm",
  "ورق",
  "تخته",
  "مغز",
  "با",
  "در",
  "به",
  "از",
]);

const NON_BOARD_MARKERS = [
  "لولا",
  "دستگیره",
  "ریل",
  "پیچ",
  "جک",
  "مگنت",
  "پایه",
  "نوار",
  "چسب",
  "رنگ",
  "تینر",
  "hinge",
  "handle",
  "screw",
  "glue",
];

export function normalizeMaterialText(text: string | null | undefined): string {
  return faToEn(String(text ?? ""))
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u200c\u200d_-]+/g, " ")
    .replace(/[()[\]{}«»"'،,:;/\\·•]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractThicknessMmFromText(text: string | null | undefined): number | null {
  const norm = normalizeMaterialText(text);
  if (!norm) return null;

  // صریح: 16mm / 16 میل / 3 میلی‌متر / 18mm
  const explicitMatch = norm.match(/\b(3|4|5|6|8|10|12|16|18|22|25|28|32|36)\s*(?:mm|میل|میلی|میلیمتر)\b/);
  if (explicitMatch) {
    return Number(explicitMatch[1]);
  }
  const compactMatch = norm.match(/(3|4|5|6|8|10|12|16|18|22|25|28|32|36)(?:mm|میل)/);
  if (compactMatch) {
    return Number(compactMatch[1]);
  }
  // عدد ضخامت استاندارد مستقل (مثلاً "ام دی اف سفید 16" یا "بلوط 18")
  const standaloneMatch = norm.match(/(?:^|\s)(3|4|8|16|18|25|32)(?:\s|$)/);
  if (standaloneMatch) {
    return Number(standaloneMatch[1]);
  }
  return null;
}

export function detectMaterialFamily(
  text: string | null | undefined,
  thicknessMm?: number | null,
): MaterialFamily {
  const norm = normalizeMaterialText(text);

  if (
    norm.includes("فیبر") ||
    norm.includes("fiber") ||
    norm.includes("hdf") ||
    norm.includes("پشت کابینت") ||
    norm.includes("سه میل") ||
    norm.includes("چهار میل") ||
    (thicknessMm != null && thicknessMm > 0 && thicknessMm <= 5)
  ) {
    return "FIBER";
  }

  if (
    !norm.includes("نوار") &&
    (norm.includes("pvc") ||
      norm.includes("پی وی سی") ||
      norm.includes("فومیزه") ||
      norm.includes("ضدآب") ||
      norm.includes("ضد آب") ||
      norm.includes("waterproof"))
  ) {
    return "PVC_WATERPROOF";
  }

  if (norm.includes("گردو") || norm.includes("walnut")) {
    return "WALNUT";
  }

  if (norm.includes("بلوط") || norm.includes("oak") || norm.includes("راش")) {
    return "OAK";
  }

  if (norm.includes("خام") || norm.includes("raw")) {
    return "RAW_MDF";
  }

  if (
    norm.includes("هایگلاس") ||
    norm.includes("های گلاس") ||
    norm.includes("highgloss") ||
    norm.includes("high gloss") ||
    norm.includes("گلاس")
  ) {
    return "HIGHGLOSS";
  }

  if (
    norm.includes("سفید") ||
    norm.includes("صابونی") ||
    norm.includes("ملامینه") ||
    norm.includes("melamine") ||
    norm.includes("white")
  ) {
    return "WHITE_MELAMINE";
  }

  if (norm.includes("mdf") || norm.includes("ام دی اف") || norm.includes("امدی اف")) {
    return "GENERIC_MDF";
  }

  return "OTHER";
}

function tokenizeMaterial(text: string): string[] {
  return normalizeMaterialText(text)
    .split(" ")
    .filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok) && !/^\d+$/.test(tok));
}

function isNonBoardProduct(product: Product, targetText: string): boolean {
  const targetNorm = normalizeMaterialText(targetText);
  if (targetNorm.includes("نوار")) return false;
  const prodNorm = normalizeMaterialText(`${product.name ?? ""} ${product.material ?? ""}`);
  if (NON_BOARD_MARKERS.some((marker) => prodNorm.includes(marker))) {
    return true;
  }
  const unit = normalizeMaterialText(product.unit);
  if (unit && (unit === "متر" || unit === "عدد" || unit === "جفت" || unit === "کیلو" || unit === "بسته")) {
    // ورق‌های چوب/فیبر معمولاً واحد «ورق» یا «برگ» یا بدون واحد دارند
    if (!prodNorm.includes("ورق") && !prodNorm.includes("mdf") && !prodNorm.includes("ام دی اف") && !prodNorm.includes("فیبر") && !prodNorm.includes("pvc")) {
      return true;
    }
  }
  return false;
}

/**
 * تطبیق خودکار متریال طراحی‌شده در گام ۲ (بر اساس ضخامت نرمال‌شده و کلیدواژه‌های کارگاهی:
 * سفید/ملامینه ۱۶، خام ۱۸، بلوط ۱۸، گردو ۱۸، PVC ضدآب، فیبر ۳/۴ میل) با نزدیک‌ترین کالای انبار.
 */
export function matchMaterialToInventoryProduct(
  rawMaterial: string,
  thicknessMm: number,
  catalog: ReadonlyArray<Product>,
): Product | null {
  if (!catalog || catalog.length === 0) return null;
  const targetNorm = normalizeMaterialText(rawMaterial);
  if (!targetNorm || targetNorm === "نامشخص") return null;

  const targetThickness =
    Number.isFinite(thicknessMm) && thicknessMm > 0
      ? Math.round(thicknessMm)
      : extractThicknessMmFromText(rawMaterial);
  const targetFamily = detectMaterialFamily(rawMaterial, targetThickness);
  const targetTokens = tokenizeMaterial(rawMaterial);

  let bestProduct: Product | null = null;
  let bestScore = -Infinity;

  for (const product of catalog) {
    if (!product?.id || !product?.name) continue;
    if (isNonBoardProduct(product, rawMaterial)) continue;

    const prodCombined = `${product.name} ${product.material ?? ""} ${product.color ?? ""} ${product.sku ?? ""}`;
    const prodNorm = normalizeMaterialText(prodCombined);
    const prodNameNorm = normalizeMaterialText(product.name);
    const prodThickness =
      product.thicknessMm != null && Number(product.thicknessMm) > 0
        ? Math.round(Number(product.thicknessMm))
        : extractThicknessMmFromText(`${product.name} ${product.material ?? ""} ${product.dimensions ?? ""}`);
    const prodFamily = detectMaterialFamily(prodCombined, prodThickness);

    let score = 0;

    // ۱. تطبیق ضخامت (ضخامت ناهمساز برای ورق‌های اصلی رد می‌شود تا ۱۶ و ۱۸ قاطی نشوند)
    if (targetThickness != null && prodThickness != null) {
      if (targetThickness === prodThickness) {
        score += 50;
      } else if (
        targetThickness <= 5 &&
        prodThickness <= 5 &&
        Math.abs(targetThickness - prodThickness) <= 1
      ) {
        score += 38;
      } else {
        continue;
      }
    } else if (targetThickness != null && prodThickness == null) {
      // اگر محصول ضخامت ثبت‌شده ندارد، فقط در صورت هم‌خانوادگی دقیق امتیاز کمی می‌گیرد
      score += 10;
    }

    // ۲. تطبیق خانواده متریال (سفید/ملامینه، خام، بلوط، گردو، PVC ضدآب، فیبر ۳/۴)
    if (targetFamily !== "OTHER" && prodFamily !== "OTHER") {
      if (targetFamily === prodFamily) {
        score += 45;
      } else if (
        (targetFamily === "GENERIC_MDF" && (prodFamily === "WHITE_MELAMINE" || prodFamily === "RAW_MDF")) ||
        (prodFamily === "GENERIC_MDF" && (targetFamily === "WHITE_MELAMINE" || targetFamily === "RAW_MDF"))
      ) {
        score += 15;
      } else {
        // تضاد خانواده‌های مشخص (مثلاً گردو با سفید، یا خام با ملامینه سفید، یا PVC با MDF)
        continue;
      }
    }

    // ۳. تطبیق دقیق نام یا کلیدواژه‌ها
    if (prodNameNorm === targetNorm) {
      score += 40;
    } else if (prodNameNorm.includes(targetNorm) || targetNorm.includes(prodNameNorm)) {
      score += 20;
    }

    const prodTokens = new Set(tokenizeMaterial(prodCombined));
    for (const tok of targetTokens) {
      if (prodTokens.has(tok) || prodNorm.includes(tok)) {
        score += 8;
      }
    }

    // اولویت خفیف به کالاهایی که واحد «ورق» دارند
    if (normalizeMaterialText(product.unit) === "ورق") {
      score += 4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestProduct = product;
    }
  }

  return bestScore >= 65 ? bestProduct : null;
}
