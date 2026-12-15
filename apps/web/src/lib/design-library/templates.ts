/**
 * الگوهای آمادهٔ کاردو — درب اتاق و لابی، درب و نمای کابینت، ستون تزئینی،
 * پیشانی کشو، کمد و یونیت‌های کامل کابینت (زمینی، دیواری، قدی، کشویی، کنج، سینک).
 *
 * منبع همهٔ این مدل‌ها «طراحی کاردو» است و به‌صورت پارامتریک از همین فایل
 * ساخته می‌شوند؛ هیچ فایل یا تصویر تجاری بازتوزیع نشده است.
 */

import {
  COMMON_DOOR_PARAMS,
  DEFAULT_COLOR_PALETTE,
  buildLeaf,
  clamp,
  defaultMaterial,
  edgeSpec,
  frontMaterial,
  geometryOf,
  glassMaterial,
  makeSource,
  numberParam,
  paramSpec,
  parseGrooveLines,
  resolveColorSlot,
  routesForParts,
  stringParam,
  template,
  withCommon,
} from "./engine";
import {
  auditCabinetCollisions,
  calculateBlumHingeCount,
  calculateHingeYPositionsMm,
  calculatePartWeightKg,
  selectBlumRunnerLength,
} from "./hardware";
import type {
  CncOperation,
  ColorSlotId,
  CrossSectionSpec,
  DesignBuild,
  DesignParamSpec,
  DesignPart,
  EdgeSpec,
  FacadeStyle,
  GeomPrimitive,
  MaterialSpec,
  ParamValue,
  ProductFamily,
  ReadinessIssue,
  TemplateSource,
  UnitLeafConfig,
  UnitOpeningBounds,
} from "./types";

const KARDO_SOURCE: TemplateSource = makeSource(
  "KARDO_ORIGINAL",
  "طراحی پارامتریک کاردو",
  "مالکیت کاردو — استفاده و ویرایش داخل نرم‌افزار آزاد",
  { author: "تیم طراحی کاردو", attributionRequired: false, redistributable: true },
);

const DOOR_TYPES: ProductFamily[] = ["DOOR", "CLOSET", "CABINET", "CUSTOM"];

/** جابه‌جایی هندسه برای چیدمان چند لنگه یا کشو در پیش‌نمایش assembly */
function offsetPrimitives(
  prims: GeomPrimitive[],
  dx: number,
  dy: number,
  suffix: string,
  slotKey?: string,
): GeomPrimitive[] {
  return prims.map((p) => {
    const base = { ...p, id: `${p.id}${suffix}`, ...(slotKey ? { slotKey } : {}) };
    switch (p.kind) {
      case "line":
        return { ...base, x1: p.x1 + dx, y1: p.y1 + dy, x2: p.x2 + dx, y2: p.y2 + dy } as GeomPrimitive;
      case "rect":
        return { ...base, x: p.x + dx, y: p.y + dy } as GeomPrimitive;
      case "circle":
        return { ...base, cx: p.cx + dx, cy: p.cy + dy } as GeomPrimitive;
      case "arc":
        return { ...base, cx: p.cx + dx, cy: p.cy + dy } as GeomPrimitive;
      case "polyline":
        return {
          ...base,
          points: p.points.map(([x, y]) => [x + dx, y + dy] as [number, number]),
        } as GeomPrimitive;
      default:
        return base;
    }
  });
}

function uniqueMaterials(parts: DesignPart[]): MaterialSpec[] {
  const map = new Map<string, MaterialSpec>();
  for (const part of parts) {
    if (part.category === "HARDWARE") continue;
    const key = `${part.material.core}-${part.material.code}-${part.material.thicknessMm}`;
    if (!map.has(key)) map.set(key, part.material);
  }
  return Array.from(map.values());
}

type DoorBuildOptions = {
  style: FacadeStyle;
  family?: ProductFamily;
  framed: boolean;
  defaults: Record<string, ParamValue>;
  minLeaves?: number;
  forceDouble?: boolean;
  description: string;
  nameFa: string;
  code: string;
  tags: string[];
  productTypes?: ProductFamily[];
  extraParams?: DesignParamSpec[];
  usageKind?: NonNullable<DesignPart["installMeta"]>["usageKind"];
};

function parseColorSlot(raw: ParamValue | undefined): ColorSlotId {
  if (raw === "BODY") return "BODY";
  const n = Number(raw);
  if (n >= 1 && n <= 5) return n as ColorSlotId;
  return 1;
}

function buildDoor(options: DoorBuildOptions) {
  const params = { ...options.defaults };
  const W = numberParam(params, "width", 900);
  const H = numberParam(params, "height", 2150);
  const T = numberParam(params, "thickness", 40);
  const requestedLeaves = numberParam(params, "leaves", 1);
  const leaves = clamp(
    Math.round(options.forceDouble ? Math.max(2, requestedLeaves) : requestedLeaves),
    options.minLeaves ?? 1,
    4,
  );
  const gap = numberParam(params, "gap", 3);
  const leafW = Math.max(40, (W - gap * (leaves - 1)) / leaves);
  const frameWidth = numberParam(params, "frameWidth", 80);
  const borders = {
    left: numberParam(params, "borderLeft", frameWidth),
    top: numberParam(params, "borderTop", frameWidth),
    right: numberParam(params, "borderRight", frameWidth),
    bottom: numberParam(params, "borderBottom", frameWidth),
  };
  const core = stringParam(params, "core", "MDF") as "MDF" | "PVC" | "HDF" | "WOOD";
  const colorSlot = parseColorSlot(params.colorSlot);
  const slotInfo = resolveColorSlot(colorSlot, "#efe2cc");
  const displayColor = stringParam(params, "displayColor", slotInfo.color);
  const coatingType = stringParam(params, "coatingType", "PVC_MEMBRANE") as MaterialSpec["coatingType"];
  const glossLevel = stringParam(params, "glossLevel", "MATTE") as MaterialSpec["glossLevel"];
  const realSampleCode = stringParam(params, "realSampleCode", "");
  const backFinish = stringParam(params, "backFinish", "سفید پشت");
  const continuousGrain = params.continuousGrain === true;
  const installPosition = stringParam(params, "installPosition", "");
  const unitName = stringParam(params, "unitName", "");

  const material = frontMaterial(T, {
    core,
    code: realSampleCode || `${core}-${T}-COL${colorSlot}-RAW`,
    displayColor,
    coatingType,
    glossLevel,
    realSampleCode: realSampleCode || undefined,
    backFinish,
    colorSlot,
    grain: H >= W ? "VERTICAL" : "HORIZONTAL",
  });

  const panelColorSlot = parseColorSlot(params.panelColorSlot ?? colorSlot);
  const panelSlotInfo = resolveColorSlot(panelColorSlot, displayColor);
  const panelMaterial = defaultMaterial(core === "WOOD" ? "MDF" : core, numberParam(params, "panelThickness", 16), {
    displayColor: panelColorSlot !== colorSlot ? panelSlotInfo.color : displayColor,
    colorSlot: panelColorSlot,
    provenance: "MODEL_DEFAULT",
  });

  const glassThick = numberParam(params, "glassThickness", 6);
  const glassType = stringParam(params, "glassType", "سکوریت شفاف");
  const gMaterial = glassMaterial(glassThick, {
    code: `GLASS-${glassThick}-TEMPERED`,
    finish: `شیشه ${glassType}`,
    displayColor: "#cfe8ee",
  });

  const miterAll = params.miterEdges === true;
  const miterMeasureFrom = stringParam(params, "miterMeasureFrom", "LONG_TIP") === "SHORT_TIP" ? "SHORT_TIP" : "LONG_TIP";

  const leafResults: ReturnType<typeof buildLeaf>[] = [];
  for (let i = 0; i < leaves; i++) {
    const leafSide =
      leaves === 1
        ? (stringParam(params, "swing", "RIGHT") === "LEFT" ? "LEFT" : "RIGHT")
        : i === 0
          ? "LEFT"
          : i === leaves - 1
            ? "RIGHT"
            : "CENTER";
    leafResults.push(
      buildLeaf({
        width: leafW,
        height: H,
        thickness: T,
        style: options.style,
        frameBorders: borders,
        grooveCount: numberParam(params, "grooveCount", 0),
        grooveDirection: stringParam(params, "grooveDirection", "V") === "H" ? "H" : "V",
        groovePitch: numberParam(params, "groovePitch", 0),
        grooveMargin: numberParam(params, "grooveMargin", 60),
        grooveWidth: numberParam(params, "grooveWidth", 6),
        grooveStartMm: numberParam(params, "grooveStartMm", 0),
        grooveEndMm: numberParam(params, "grooveEndMm", 0),
        grooveLines: parseGrooveLines(params.grooveLines),
        grooveProfile: (stringParam(params, "grooveProfile", "RECT") as "V" | "RECT" | "ROUND"),
        cornerRadius: numberParam(params, "cornerRadius", 0),
        surfaceCurved: params.surfaceCurved === true,
        slatCount: numberParam(params, "slatCount", 8),
        slatWidth: numberParam(params, "slatWidth", 45),
        slatGap: numberParam(params, "slatGap", 8),
        crownRise: numberParam(params, "crownRise", 0),
        crownMode: stringParam(params, "crownMode", "INTERNAL") === "OUTLINE" ? "OUTLINE" : "INTERNAL",
        glass: params.glass === true || options.style === "GLASS",
        glassOpeningShape: stringParam(params, "glassOpeningShape", "RECT") === "ARCH" ? "ARCH" : "RECT",
        glassRebate: numberParam(params, "glassRebate", 12),
        glassSeatDepthMm: params.glassSeatDepthMm ? Number(params.glassSeatDepthMm) : null,
        glassRetention: (stringParam(params, "glassRetention", "BEAD") as "BEAD" | "SILICONE" | "CLIP" | "GROOVE"),
        glassType,
        rows: numberParam(params, "rows", 1),
        cols: numberParam(params, "cols", 1),
        panelThickness: numberParam(params, "panelThickness", 16),
        glassThickness: glassThick,
        partKey: leaves > 1 ? `leaf-${i + 1}` : "leaf",
        material,
        panelMaterial,
        glassMaterialSpec: gMaterial,
        miterEdges: miterAll ? { L1: true, L2: true, W1: true, W2: true } : undefined,
        miterMeasureFrom,
        swing: (stringParam(params, "swing", "RIGHT") as "LEFT" | "RIGHT" | "DOUBLE" | "TOP"),
        hingeType: (stringParam(params, "hingeType", "SOFT_CLOSE") as "SOFT_CLOSE" | "INSET" | "BLIND_CORNER" | "PUSH_MAGNET" | "AVENTOS_LIFT"),
        hingeCount: params.hingeCount !== undefined ? numberParam(params, "hingeCount", 2) : undefined,
        hingeCupDepthMm: numberParam(params, "hingeCupDepthMm", 13),
        handleType: (stringParam(params, "handleType", "TWO_HOLE") as "TWO_HOLE" | "KNOB" | "HIDDEN_PROFILE" | "PUSH_TO_OPEN" | "NONE"),
        handleCCMm: numberParam(params, "handleCCMm", 128),
        handleEdgeOffsetMm: numberParam(params, "handleEdgeOffsetMm", 35),
        steelStripColor: (stringParam(params, "steelStripColor", "NONE") as "NONE" | "GOLD" | "SILVER" | "BLACK" | "CUSTOM"),
        steelStripWidthMm: numberParam(params, "steelStripWidthMm", 10),
        linerLed: params.linerLed === true,
        linerWidthMm: numberParam(params, "linerWidthMm", 14),
        installMeta: {
          usageKind:
            options.usageKind ??
            (options.style === "DECOR_COLUMN" || options.style === "FLUTED"
              ? "DECOR_COLUMN"
              : options.style === "DRAWER"
                ? "DRAWER_FRONT"
                : options.style === "FIXED_PANEL"
                  ? "FIXED_PANEL"
                  : "CABINET_DOOR"),
          unitName: unitName || undefined,
          installPosition: installPosition || (unitName ? `${unitName} — لنگه ${i + 1}` : undefined),
          leafSide,
          pairedWithKey: leaves === 2 ? (i === 0 ? "leaf-2" : "leaf-1") : undefined,
          installLabelText: [unitName, installPosition, leaves > 1 ? `لنگه ${i + 1}` : ""].filter(Boolean).join(" | ") || undefined,
          continuousGrain,
          grainGroupCode: continuousGrain ? `${options.code}-GRAIN` : undefined,
        },
      }),
    );
  }

  const base = leafResults[0];
  const parts: DesignPart[] = base.parts.map((part) => {
    const isGlass = part.category === "GLASS";
    return {
      ...part,
      quantityPerUnit: part.quantityPerUnit * leaves,
      material: isGlass
        ? gMaterial
        : part.category === "ACCESSORY"
          ? part.material
          : part.key === "panel" || part.key === "slat"
            ? panelMaterial
            : material,
      name: leaves > 1 ? `${part.name} (${leaves} لنگه)` : part.name,
    };
  });

  const cncOps: CncOperation[] = [];
  for (const leaf of leafResults) {
    for (const op of leaf.ops) {
      cncOps.push({ ...op, id: `${op.id}-${cncOps.length + 1}` });
    }
  }

  const assembly = leafResults.flatMap((leaf, index) =>
    offsetPrimitives(leaf.geometry, index * (leafW + gap), 0, `-L${index + 1}`, `leaf-${index + 1}`),
  );
  if (leaves > 1) {
    for (let i = 1; i < leaves; i++) {
      const x = i * leafW + (i - 0.5) * gap;
      assembly.push({ id: `gap-${i}`, kind: "line", layer: "DISPLAY", role: "display", x1: x, y1: 0, x2: x, y2: H });
    }
  }

  const validationIssues = leafResults.flatMap((l) => l.validationIssues);
  const routes = routesForParts(parts, cncOps);

  return {
    templateCode: options.code,
    templateVersion: "1.0.0",
    nameFa: options.nameFa,
    family: options.family ?? ("DOOR" as ProductFamily),
    style: options.style,
    params: { ...params, leaves },
    unit: "mm" as const,
    geometry: geometryOf(W, H, assembly, base.crossSections),
    parts,
    cncOps,
    routes,
    materials: uniqueMaterials(parts),
    colorPalette: DEFAULT_COLOR_PALETTE,
    source: KARDO_SOURCE,
    validationIssues,
  };
}

function doorParamSpecs(extra: DesignParamSpec[] = []): DesignParamSpec[] {
  return withCommon(COMMON_DOOR_PARAMS, [
    paramSpec("frameWidth", "عرض پیش‌فرض قاب", "number", { unit: "mm", min: 20, max: 200, step: 5, group: "قاب" }),
    paramSpec("borderLeft", "پهنای قاب چپ", "number", { unit: "mm", min: 0, max: 300, step: 5, group: "قاب" }),
    paramSpec("borderTop", "پهنای قاب بالا", "number", { unit: "mm", min: 0, max: 300, step: 5, group: "قاب" }),
    paramSpec("borderRight", "پهنای قاب راست", "number", { unit: "mm", min: 0, max: 300, step: 5, group: "قاب" }),
    paramSpec("borderBottom", "پهنای قاب پایین", "number", { unit: "mm", min: 0, max: 300, step: 5, group: "قاب" }),
    paramSpec("grooveCount", "تعداد شیار", "number", { min: 0, max: 24, step: 1, group: "شیار" }),
    paramSpec("grooveDirection", "جهت شیار", "select", {
      options: [
        { value: "V", label: "عمودی" },
        { value: "H", label: "افقی" },
      ],
      group: "شیار",
    }),
    paramSpec("groovePitch", "گام شیار (۰ = خودکار)", "number", { unit: "mm", min: 0, max: 500, step: 5, group: "شیار" }),
    paramSpec("grooveMargin", "حاشیه شیار", "number", { unit: "mm", min: 0, max: 300, step: 5, group: "شیار" }),
    paramSpec("grooveWidth", "عرض شیار", "number", { unit: "mm", min: 1, max: 40, step: 1, group: "شیار", help: "عرض هندسی شیار؛ عمق از پروفایل فنی تأیید می‌شود." }),
    paramSpec("grooveStartMm", "نقطهٔ شروع شیار (۰ = از حاشیه)", "number", { unit: "mm", min: 0, max: 2800, step: 10, group: "شیار" }),
    paramSpec("grooveEndMm", "نقطهٔ پایان شیار (۰ = تا حاشیه)", "number", { unit: "mm", min: 0, max: 2800, step: 10, group: "شیار" }),
    paramSpec("grooveProfile", "شکل مقطع شیار", "select", {
      options: [
        { value: "RECT", label: "مستطیلی (تیغه‌ای)" },
        { value: "V", label: "V شکل" },
        { value: "ROUND", label: "نیم‌گرد" },
      ],
      group: "شیار",
      help: "فقط شکل هندسی؛ عمق و ابزار دستگاه از پروفایل فنی تأیید می‌شود و از روی عکس حدس زده نمی‌شود.",
    }),
    paramSpec("cornerRadius", "شعاع گردی گوشهٔ لنگه", "number", { unit: "mm", min: 0, max: 300, step: 5, group: "شکل لنگه", help: "گردی چهار گوشه؛ مستقل از قوس تاج و انحنای سطح (کِرو)." }),
    paramSpec("surfaceCurved", "کِرو (انحنای سطح لنگه)", "boolean", { group: "شکل لنگه", help: "انحنای خود سطح درب، نه گوشه‌ها و نه قوس بالا. تا تأیید مشخصات ساخت، نیازمند بررسی فنی است و وارد صف تولید نمی‌شود." }),
    paramSpec("crownRise", "ارتفاع قوس تاج", "number", { unit: "mm", min: 0, max: 500, step: 5, group: "تاج" }),
    paramSpec("crownMode", "نوع تاج", "select", {
      options: [
        { value: "INTERNAL", label: "قوس تزئینی داخلی" },
        { value: "OUTLINE", label: "دوربری بیرونی" },
      ],
      group: "تاج",
    }),
    paramSpec("glass", "بازشوی شیشه", "boolean", { group: "پنل و شیشه" }),
    paramSpec("glassOpeningShape", "شکل بازشوی شیشه", "select", {
      options: [
        { value: "RECT", label: "مستطیلی" },
        { value: "ARCH", label: "قوسی" },
      ],
      group: "پنل و شیشه",
    }),
    paramSpec("glassThickness", "ضخامت شیشه", "number", { unit: "mm", min: 4, max: 19, step: 1, group: "پنل و شیشه" }),
    paramSpec("glassRebate", "عرض نشیمن / پاکت شیشه", "number", { unit: "mm", min: 0, max: 40, step: 1, group: "پنل و شیشه" }),
    paramSpec("glassRetention", "روش مهار شیشه", "select", {
      options: [
        { value: "BEAD", label: "زهوار پشت" },
        { value: "SILICONE", label: "چسب / سیلیکون" },
        { value: "CLIP", label: "لقمه و بست" },
        { value: "GROOVE", label: "شیار عبوری" },
      ],
      group: "پنل و شیشه",
    }),
    paramSpec("rows", "تعداد ردیف تقسیم پنل/شیشه", "number", { min: 1, max: 12, step: 1, group: "پنل و شیشه" }),
    paramSpec("cols", "تعداد ستون تقسیم پنل/شیشه", "number", { min: 1, max: 12, step: 1, group: "پنل و شیشه" }),
    paramSpec("panelThickness", "ضخامت پنل وسط", "number", { unit: "mm", min: 8, max: 30, step: 1, group: "پنل و شیشه" }),
    paramSpec("gap", "درز بین لنگه‌ها", "number", { unit: "mm", min: 0, max: 20, step: 1, group: "ابعاد" }),
    paramSpec("miterEdges", "لبهٔ فارسی‌بر ۴۵ درجه", "boolean", { group: "لبه و یراق" }),
    paramSpec("miterMeasureFrom", "مبنای اندازه در فارسی‌بر", "select", {
      options: [
        { value: "LONG_TIP", label: "نوک بلند (بیرونی)" },
        { value: "SHORT_TIP", label: "نوک کوتاه (داخلی)" },
      ],
      group: "لبه و یراق",
    }),
    paramSpec("hingeCupDepthMm", "عمق گازور لولا", "number", { unit: "mm", min: 8, max: 25, step: 0.5, group: "لبه و یراق" }),
    paramSpec("handleType", "نوع دستگیره", "select", {
      options: [
        { value: "TWO_HOLE", label: "دستگیره دوپیچ" },
        { value: "KNOB", label: "دستگیره تک‌پیچ" },
        { value: "HIDDEN_PROFILE", label: "پروفیل دستگیره مخفی" },
        { value: "PUSH_TO_OPEN", label: "مگنت فشاری (Push)" },
        { value: "NONE", label: "بدون دستگیره" },
      ],
      group: "لبه و یراق",
    }),
    paramSpec("handleCCMm", "فاصلهٔ پیچ دستگیره", "number", { unit: "mm", min: 32, max: 640, step: 32, group: "لبه و یراق" }),
    paramSpec("steelStripColor", "نوار استیل دکوراتیو", "select", {
      options: [
        { value: "NONE", label: "ندارد" },
        { value: "GOLD", label: "استیل طلایی" },
        { value: "SILVER", label: "استیل نقره‌ای" },
        { value: "CUSTOM", label: "سفارشی" },
      ],
      group: "جزئیات و نصب",
    }),
    paramSpec("linerLed", "شیار و پروفیل لاینر نوری LED", "boolean", { group: "جزئیات و نصب" }),
    paramSpec("continuousGrain", "پیوستگی رگه با قطعهٔ مجاور", "boolean", { group: "جزئیات و نصب" }),
    ...extra,
  ]);
}

type CabinetUnitKind = "BASE" | "WALL" | "TALL" | "DRAWER" | "CORNER" | "SINK";

function cabinetUnitParams(kind: CabinetUnitKind): DesignParamSpec[] {
  return [
    paramSpec("width", "عرض یونیت", "number", { unit: "mm", min: 150, max: 2400, step: 10, group: "ابعاد" }),
    paramSpec("height", "ارتفاع یونیت", "number", { unit: "mm", min: 200, max: 2800, step: 10, group: "ابعاد" }),
    paramSpec("depth", "عمق یونیت", "number", { unit: "mm", min: 150, max: 1000, step: 10, group: "ابعاد" }),
    ...(kind === "CORNER"
      ? [paramSpec("rightArmWidth", "طول بال دوم کنج", "number", { unit: "mm", min: 300, max: 2400, step: 10, group: "ابعاد" })]
      : []),
    paramSpec("mountMode", "نحوهٔ قرارگیری نما نسبت به بدنه", "select", {
      options: [
        { value: "OVERLAY", label: "روی‌کار (استاندارد)" },
        { value: "INSET", label: "توکار (هم‌سطح داخل بدنه)" },
      ],
      group: "نما",
    }),
    paramSpec("frontStyle", "سبک پیش‌فرض نماها", "select", {
      options: [
        { value: "FLAT", label: "تخت" },
        { value: "SHAKER", label: "شیکر مونتاژی (۵ تکه)" },
        { value: "SHAKER_CNC", label: "قاب‌دار یک‌تکه CNC" },
        { value: "GLASS", label: "قاب شیشه‌خور" },
        { value: "GROOVE_V", label: "شیاردار عمودی" },
        { value: "LOUVER_SLAT", label: "میله‌ای / لوور" },
      ],
      group: "نما",
    }),
    paramSpec("frontLeaves", "تعداد لنگه درب", "number", { min: 0, max: 4, step: 1, group: "نما" }),
    paramSpec("drawerCount", "تعداد کشو", "number", { min: 0, max: 6, step: 1, group: "نما" }),
    paramSpec("frontGap", "درز بین لنگه‌ها/کشوها", "number", { unit: "mm", min: 0, max: 10, step: 0.5, group: "نما" }),
    paramSpec("sideClearance", "بادخور طرفین نما", "number", { unit: "mm", min: 0, max: 10, step: 0.5, group: "نما" }),
    paramSpec("topClearance", "بادخور بالای نما", "number", { unit: "mm", min: 0, max: 20, step: 0.5, group: "نما" }),
    paramSpec("carcassThickness", "ضخامت بدنه", "number", { unit: "mm", min: 10, max: 30, step: 1, group: "مواد" }),
    paramSpec("frontThickness", "ضخامت نما", "number", { unit: "mm", min: 10, max: 30, step: 1, group: "مواد" }),
    paramSpec("backThickness", "ضخامت پشت‌بند", "number", { unit: "mm", min: 0, max: 18, step: 1, group: "مواد" }),
    paramSpec("backMode", "نوع پشت‌بند", "select", {
      options: [
        { value: "GROOVED_3MM", label: "فیبر ۳ میل شیارخور" },
        { value: "NAILED_3MM", label: "فیبر ۳ میل روکار" },
        { value: "FULL_16MM", label: "هم‌جنس بدنه (۱۶ میل)" },
        { value: "NONE", label: "بدون پشت‌بند (زیرسینک/کاور)" },
      ],
      group: "بدنه",
    }),
    paramSpec("toeKick", "ارتفاع پایه / پاخور", "number", { unit: "mm", min: 0, max: 200, step: 5, group: "بدنه" }),
    paramSpec("shelfCount", "تعداد طبقه متحرک", "number", { min: 0, max: 8, step: 1, group: "بدنه" }),
    paramSpec("fixedShelfCount", "تعداد طبقه ثابت", "number", { min: 0, max: 6, step: 1, group: "بدنه" }),
    paramSpec("verticalDividers", "تعداد تقسیم عمودی (وادار)", "number", { min: 0, max: 4, step: 1, group: "بدنه" }),
    paramSpec("leftEndPanel", "نمای انتهایی چپ دارد", "boolean", { group: "ترکیب و اکسسوری" }),
    paramSpec("rightEndPanel", "نمای انتهایی راست دارد", "boolean", { group: "ترکیب و اکسسوری" }),
    paramSpec("leftFillerMm", "عرض فیلر چپ (۰ = ندارد)", "number", { unit: "mm", min: 0, max: 200, step: 5, group: "ترکیب و اکسسوری" }),
    paramSpec("rightFillerMm", "عرض فیلر راست (۰ = ندارد)", "number", { unit: "mm", min: 0, max: 200, step: 5, group: "ترکیب و اکسسوری" }),
    paramSpec("hasSharedToeKick", "پاخور مشترک سراسری دارد", "boolean", { group: "ترکیب و اکسسوری" }),
    paramSpec("hasSharedCrown", "تاج مشترک سراسری دارد", "boolean", { group: "ترکیب و اکسسوری" }),
    paramSpec("continuousGrain", "پیوستگی رگه بین لنگه‌ها/کشوها", "boolean", { group: "نما" }),
    paramSpec("colorSlot", "رنگ پیش‌فرض نما (پالت ۵ رنگی)", "select", {
      options: [
        { value: "1", label: "رنگ ۱ — سفید مات" },
        { value: "2", label: "رنگ ۲ — بلوط روشن" },
        { value: "3", label: "رنگ ۳ — گردویی تیره" },
        { value: "4", label: "رنگ ۴ — طوسی گرافیت" },
        { value: "5", label: "رنگ ۵ — سبز مریم‌گلی" },
      ],
      group: "ظاهر",
    }),
    paramSpec("displayColor", "رنگ نمایشی", "select", {
      options: [
        { value: "#efe2cc", label: "سفید مات" },
        { value: "#c9a87c", label: "چوب روشن" },
        { value: "#8b5e3c", label: "گردویی" },
        { value: "#3f3f46", label: "طوسی گرافیت" },
        { value: "#7c9082", label: "سبز مریم‌گلی" },
      ],
      group: "ظاهر",
    }),
    paramSpec("core", "جنس مغزی بدنه", "select", {
      options: [
        { value: "MDF", label: "MDF" },
        { value: "PVC", label: "PVC فومیزه ضدآب" },
      ],
      group: "مواد",
    }),
  ];
}

function buildCabinetUnit(
  meta: {
    code: string;
    nameFa: string;
    style: FacadeStyle;
    kind: CabinetUnitKind;
  },
  params: Record<string, ParamValue>,
  externalLeafConfigs?: Record<string, UnitLeafConfig>,
) {
  const W = numberParam(params, "width", 800);
  const H = numberParam(params, "height", 720);
  const D = numberParam(params, "depth", 550);
  const CT = numberParam(params, "carcassThickness", 16);
  const FT = numberParam(params, "frontThickness", 18);
  const BT = numberParam(params, "backThickness", 3);
  const toeKick = meta.kind === "WALL" ? 0 : numberParam(params, "toeKick", 100);
  const shelfCount = Math.max(0, Math.round(numberParam(params, "shelfCount", 1)));
  const fixedShelfCount = Math.max(0, Math.round(numberParam(params, "fixedShelfCount", 0)));
  const verticalDividers = Math.max(0, Math.round(numberParam(params, "verticalDividers", 0)));
  const frontLeaves = clamp(Math.round(numberParam(params, "frontLeaves", meta.kind === "DRAWER" ? 0 : 2)), 0, 4);
  const drawerCount = clamp(Math.round(numberParam(params, "drawerCount", meta.kind === "DRAWER" ? 3 : 0)), 0, 6);
  const frontGap = numberParam(params, "frontGap", 3);
  const sideClearance = numberParam(params, "sideClearance", 1.5);
  const topClearance = numberParam(params, "topClearance", 4);
  const mountMode = stringParam(params, "mountMode", "OVERLAY") === "INSET" ? "INSET" : "OVERLAY";
  const backMode = stringParam(params, "backMode", meta.kind === "SINK" ? "NONE" : "GROOVED_3MM");
  const defaultFrontStyle = stringParam(params, "frontStyle", "FLAT") as FacadeStyle;
  const core = stringParam(params, "core", meta.kind === "SINK" ? "PVC" : "MDF") as "MDF" | "PVC";
  const defaultColorSlot = parseColorSlot(params.colorSlot);
  const defaultSlotInfo = resolveColorSlot(defaultColorSlot, "#efe2cc");
  const displayColor = stringParam(params, "displayColor", defaultSlotInfo.color);
  const continuousGrain = params.continuousGrain === true;
  const unitLabel = stringParam(params, "unitName", meta.nameFa);

  const carcassMat = defaultMaterial(core, CT, {
    code: `${core}-${CT}-CARCASS`,
    displayColor: DEFAULT_COLOR_PALETTE.BODY.color,
    colorSlot: "BODY",
    grain: "VERTICAL",
  });
  const backMat =
    backMode === "FULL_16MM"
      ? carcassMat
      : defaultMaterial("HDF", Math.max(3, BT), {
          code: `HDF-${Math.max(3, BT)}-BACK-RAW`,
          finish: "فیبر پشت‌بند سفید",
          displayColor: "#f4f4f5",
          grain: "NONE",
          edges: {},
        });

  const innerW = Math.max(1, W - 2 * CT);
  const bodyH = Math.max(1, H - toeKick);
  const parts: DesignPart[] = [];
  const assembly: GeomPrimitive[] = [];
  const cncOps: CncOperation[] = [];
  const validationIssues: ReadinessIssue[] = [];
  const crossSections: CrossSectionSpec[] = [];
  const unitOpenings: UnitOpeningBounds[] = [];
  const resolvedLeafConfigs: Record<string, UnitLeafConfig> = { ...(externalLeafConfigs ?? {}) };

  const gb = (w: number, h: number): GeomPrimitive[] => [
    { id: `part-${parts.length}`, kind: "rect", layer: "OUTLINE", role: "cut", x: 0, y: 0, w, h },
  ];
  const addPart = (
    key: string,
    name: string,
    category: DesignPart["category"],
    w: number,
    h: number,
    t: number,
    qty: number,
    mat: MaterialSpec,
    edge: EdgeSpec,
    workFace: DesignPart["workFace"] = "FRONT",
    measureFrom: DesignPart["measureFrom"] = "OUTER",
    extra?: Partial<DesignPart>,
  ) => {
    parts.push({
      key,
      name,
      category,
      quantityPerUnit: qty,
      raw: { lengthMm: Math.round(h + (category === "FRONT" ? 2 : 0)), widthMm: Math.round(w + (category === "FRONT" ? 2 : 0)), thicknessMm: t },
      final: { lengthMm: Math.round(h * 100) / 100, widthMm: Math.round(w * 100) / 100, thicknessMm: t },
      grain: h >= w ? "VERTICAL" : "HORIZONTAL",
      edge,
      workFace,
      measureFrom,
      material: mat,
      geometry: gb(w, h),
      installMeta: {
        usageKind: category === "FRONT" ? "CABINET_DOOR" : "CARCASS",
        unitCode: meta.code,
        unitName: unitLabel,
        installPosition: `${unitLabel} — ${name}`,
        installLabelText: `${unitLabel} | ${name}`,
      },
      ...extra,
    });
  };

  // ۱. قطعات بدنه (کاردکس استاندارد کابینت‌سازی و کابینت‌کار)
  // با تغییر عرض W، بدنه چپ و راست (D × bodyH) ثابت می‌مانند و کف/طاق/تیرک/طبقه/پشت‌بند و لنگه‌ها تغییر می‌کنند.
  addPart("carcass-left", "بدنه چپ", "CARCASS", D, bodyH, CT, 1, carcassMat, edgeSpec("PVC 1mm", "PVC 1mm", "CARCASS"), "FRONT", "OUTER");
  addPart("carcass-right", "بدنه راست", "CARCASS", D, bodyH, CT, 1, carcassMat, edgeSpec("PVC 1mm", "PVC 1mm", "CARCASS"), "FRONT", "OUTER");
  addPart("bottom", "کف یونیت", "CARCASS", innerW, D, CT, 1, carcassMat, edgeSpec("PVC 1mm", "PVC 1mm", "CARCASS"));

  if (meta.kind === "BASE" || meta.kind === "SINK" || meta.kind === "DRAWER") {
    // یونیت زمینی/سینک/کشو: تیرک جلو و عقب به جای طاق کامل
    addPart("top", "طاق / تیرک بالای یونیت", "CARCASS", innerW, meta.kind === "SINK" ? 80 : D, CT, meta.kind === "SINK" ? 2 : 1, carcassMat, edgeSpec("PVC 1mm", "PVC 1mm", "CARCASS"));
  } else {
    addPart("top", "طاق یونیت", "CARCASS", innerW, D, CT, 1, carcassMat, edgeSpec("PVC 1mm", "PVC 1mm", "CARCASS"));
  }

  if (meta.kind === "CORNER") {
    const rightArmW = numberParam(params, "rightArmWidth", 900);
    addPart("corner-return", "بدنهٔ بال دوم کنج", "CARCASS", Math.max(100, rightArmW - D), bodyH, CT, 1, carcassMat, edgeSpec("PVC 1mm", "PVC 1mm", "CARCASS"));
  }

  if (toeKick > 0) {
    const sharedToe = params.hasSharedToeKick === true;
    addPart("toe-kick", "پایه / پاخور جلویی", "CARCASS", sharedToe ? W : innerW, toeKick, CT, 1, carcassMat, edgeSpec("PVC 1mm", "PVC 1mm", "CARCASS"), "FRONT", "OUTER", {
      installMeta: {
        usageKind: "ACCESSORY",
        unitCode: meta.code,
        unitName: unitLabel,
        installPosition: `${unitLabel} — پاخور`,
        installLabelText: `${unitLabel} | پاخور`,
        ...(sharedToe ? { sharedGroupKey: "SHARED-TOE-KICK" } : {}),
      },
    });
  }

  if (params.hasSharedCrown === true) {
    addPart("shared-crown", "تاج مشترک سراسری", "ACCESSORY", W, 80, FT, 1, frontMaterial(FT, { core, displayColor }), edgeSpec("PVC 2mm", "PVC 2mm", "FRONT"), "FRONT", "OUTER", {
      installMeta: {
        usageKind: "ACCESSORY",
        unitCode: meta.code,
        unitName: unitLabel,
        installPosition: `${unitLabel} — تاج مشترک`,
        installLabelText: `${unitLabel} | تاج مشترک`,
        sharedGroupKey: "SHARED-CROWN",
      },
    });
  }

  if (backMode !== "NONE" && BT > 0) {
    const backAllowance = backMode === "GROOVED_3MM" ? 14 : 5;
    addPart(
      "back",
      "پشت‌بند",
      "BACK",
      Math.max(1, innerW + (backMode === "GROOVED_3MM" ? 14 : -5)),
      Math.max(1, bodyH - backAllowance),
      backMode === "FULL_16MM" ? CT : BT,
      1,
      backMat,
      {},
      "BACK",
      "INNER",
    );
  }

  const shelfSetback = meta.kind === "WALL" ? 20 : 30;
  const clearSpanW = verticalDividers > 0 ? Math.max(1, (innerW - verticalDividers * CT) / (verticalDividers + 1)) : innerW;
  for (let s = 0; s < shelfCount; s++) {
    addPart(`shelf-${s + 1}`, `طبقه ${s + 1}`, "SHELF", Math.max(1, clearSpanW - 2), Math.max(1, D - shelfSetback), CT, 1, carcassMat, edgeSpec("PVC 1mm", "PVC 1mm", "CARCASS"));
  }
  for (let fs = 0; fs < fixedShelfCount; fs++) {
    addPart(`fixed-shelf-${fs + 1}`, `طبقه ثابت ${fs + 1}`, "SHELF", clearSpanW, Math.max(1, D - 10), CT, 1, carcassMat, edgeSpec("PVC 1mm", "PVC 1mm", "CARCASS"));
  }
  for (let vd = 0; vd < verticalDividers; vd++) {
    addPart(`divider-${vd + 1}`, `وادار عمودی ${vd + 1}`, "CARCASS", Math.max(1, D - 10), Math.max(1, bodyH - 2 * CT), CT, 1, carcassMat, edgeSpec("PVC 1mm", "PVC 1mm", "CARCASS"));
  }

  // نمای انتهایی و فیلر در ترکیب یونیت
  if (params.leftEndPanel === true) {
    addPart("end-panel-left", "نمای انتهایی چپ", "FRONT", D + FT, H, FT, 1, frontMaterial(FT, { core, displayColor }), edgeSpec("PVC 2mm", "PVC 2mm", "FRONT"), "FRONT", "OUTER", {
      installMeta: { usageKind: "FIXED_PANEL", unitCode: meta.code, unitName: unitLabel, installPosition: `${unitLabel} — نمای انتهایی چپ`, installLabelText: `${unitLabel} | نمای انتهایی چپ` },
    });
  }
  if (params.rightEndPanel === true) {
    addPart("end-panel-right", "نمای انتهایی راست", "FRONT", D + FT, H, FT, 1, frontMaterial(FT, { core, displayColor }), edgeSpec("PVC 2mm", "PVC 2mm", "FRONT"), "FRONT", "OUTER", {
      installMeta: { usageKind: "FIXED_PANEL", unitCode: meta.code, unitName: unitLabel, installPosition: `${unitLabel} — نمای انتهایی راست`, installLabelText: `${unitLabel} | نمای انتهایی راست` },
    });
  }
  const leftFillerMm = numberParam(params, "leftFillerMm", 0);
  if (leftFillerMm > 0) {
    addPart("filler-left", "فیلر چپ یونیت", "FRONT", leftFillerMm, bodyH, FT, 1, frontMaterial(FT, { core, displayColor }), edgeSpec("PVC 2mm", "PVC 2mm", "FRONT"));
  }
  const rightFillerMm = numberParam(params, "rightFillerMm", 0);
  if (rightFillerMm > 0) {
    addPart("filler-right", "فیلر راست یونیت", "FRONT", rightFillerMm, bodyH, FT, 1, frontMaterial(FT, { core, displayColor }), edgeSpec("PVC 2mm", "PVC 2mm", "FRONT"));
  }

  // سوراخ‌های لولا و طبقه روی بدنه‌ها؛ عمق/ابزار تا تأیید فنی نامشخص است.
  for (const sideKey of ["carcass-left", "carcass-right"] as const) {
    const side = parts.find((p) => p.key === sideKey);
    if (!side) continue;
    const holes = [0.2, 0.5, 0.8].map((ratio, index) => {
      const id = `${sideKey}-hinge-${index + 1}`;
      side.geometry.push({
        id,
        kind: "circle",
        layer: "HOLE",
        role: "hole",
        cx: Math.max(5, D - 22),
        cy: bodyH * ratio,
        r: 2.5,
      });
      return id;
    });
    cncOps.push({
      id: `cnc-${sideKey}-drill`,
      partKey: sideKey,
      face: "FRONT",
      type: "DRILL",
      label: "سوراخ لولا/طبقه",
      geometryIds: holes,
      widthMm: 5,
      depthMm: null,
      depthSource: "UNSET",
      depthReference: "FRONT_FACE",
      toolFamily: null,
      toolProfile: null,
      passes: null,
      passDepthMm: null,
      order: 1,
      prerequisite: [],
      requiresApproval: true,
    });
  }

  // ۲. محاسبهٔ دهانهٔ نماها (روی‌کار OVERLAY در برابر توکار INSET)
  const insetOffset = mountMode === "INSET" ? CT : 0;
  const availableFrontSpanW = Math.max(1, (mountMode === "INSET" ? innerW : W) - 2 * sideClearance);
  const availableFrontSpanH = Math.max(1, (mountMode === "INSET" ? bodyH - 2 * CT : bodyH) - topClearance);

  // تقسیم ارتفاع بین کشوها و درب‌ها
  const drawerAreaH =
    drawerCount > 0
      ? frontLeaves > 0
        ? Math.min(availableFrontSpanH * 0.45, drawerCount * 160)
        : availableFrontSpanH
      : 0;
  const doorAreaH = frontLeaves > 0 ? Math.max(1, availableFrontSpanH - drawerAreaH - (drawerCount > 0 ? frontGap : 0)) : 0;
  const doorStartY = insetOffset + topClearance + (drawerCount > 0 ? drawerAreaH + frontGap : 0);

  // ۲-الف: پیشانی کشوها و قوطی کشوها
  if (drawerCount > 0) {
    const autoDrawerH = Math.max(40, (drawerAreaH - frontGap * (drawerCount - 1)) / drawerCount);
    const autoDrawerW = availableFrontSpanW;
    for (let d = 0; d < drawerCount; d++) {
      const slotKey = `drawer-${d + 1}`;
      const existingCfg = resolvedLeafConfigs[slotKey];
      const slotColor = existingCfg?.colorSlot ?? defaultColorSlot;
      const slotPalette = resolveColorSlot(slotColor, displayColor);
      const slotStyle = existingCfg?.style ?? "DRAWER";
      const useExplicitDisplayColor = Boolean(
        params.ralCode ||
          (typeof params.colorAssignMode === "string" && params.colorAssignMode !== "UNASSIGNED") ||
          (typeof params.displayColor === "string" &&
            params.displayColor.trim() &&
            slotColor === 1 &&
            params.displayColor !== DEFAULT_COLOR_PALETTE["1"]?.color),
      );
      const dW = existingCfg?.manualWidthMm && existingCfg.manualWidthMm > 0 ? existingCfg.manualWidthMm : autoDrawerW;
      const dH = existingCfg?.manualHeightMm && existingCfg.manualHeightMm > 0 ? existingCfg.manualHeightMm : autoDrawerH;

      const cfg: UnitLeafConfig = {
        ...existingCfg,
        slotKey,
        label: existingCfg?.label ?? `پیشانی کشو ${d + 1}`,
        kind: "DRAWER",
        leafSide: "SINGLE",
        style: slotStyle,
        colorSlot: slotColor,
        displayColor: existingCfg?.displayColor ?? (useExplicitDisplayColor ? displayColor : slotPalette.color),
        grooveCount: existingCfg?.grooveCount ?? numberParam(params, "grooveCount", 0),
        grooveDirection: existingCfg?.grooveDirection ?? "H",
        continuousGrain: existingCfg?.continuousGrain ?? continuousGrain,
      };
      resolvedLeafConfigs[slotKey] = cfg;

      const drawerMat = frontMaterial(FT, {
        core,
        code: cfg.realSampleCode || `${core}-${FT}-COL${slotColor}-DRAWER`,
        displayColor: cfg.displayColor ?? slotPalette.color,
        colorSlot: slotColor,
        grain: "HORIZONTAL",
      });

      const leaf = buildLeaf({
        width: dW,
        height: dH,
        thickness: FT,
        style: slotStyle === "FLAT" ? "DRAWER" : slotStyle,
        frameBorders: {
          left: cfg.borderLeft ?? 50,
          top: cfg.borderTop ?? 50,
          right: cfg.borderRight ?? 50,
          bottom: cfg.borderBottom ?? 50,
        },
        grooveCount: cfg.grooveCount ?? 0,
        grooveDirection: cfg.grooveDirection ?? "H",
        groovePitch: cfg.groovePitch ?? 0,
        grooveMargin: cfg.grooveMargin ?? 25,
        grooveWidth: cfg.grooveWidth ?? 6,
        grooveLines: cfg.grooveLines,
        crownRise: 0,
        crownMode: "INTERNAL",
        glass: false,
        glassRebate: 0,
        rows: 1,
        cols: 1,
        panelThickness: 16,
        glassThickness: 6,
        partKey: slotKey,
        material: drawerMat,
        installMeta: {
          usageKind: "DRAWER_FRONT",
          unitCode: meta.code,
          unitName: unitLabel,
          slotKey,
          leafSide: "SINGLE",
          installPosition: `${unitLabel} — پیشانی کشو ${d + 1}`,
          installLabelText: `${unitLabel} | پیشانی کشو ${d + 1}`,
          continuousGrain: cfg.continuousGrain,
          grainGroupCode: cfg.continuousGrain ? `${unitLabel}-GRAIN` : undefined,
        },
      });

      const yOffset = insetOffset + topClearance + d * (autoDrawerH + frontGap);
      const xOffset = insetOffset + sideClearance;
      unitOpenings.push({
        slotKey,
        label: cfg.label,
        x: xOffset,
        y: yOffset,
        widthMm: autoDrawerW,
        heightMm: autoDrawerH,
        leafWidthMm: dW,
        leafHeightMm: dH,
        isManualWidth: Boolean(cfg.manualWidthMm && cfg.manualWidthMm > 0),
        isManualHeight: Boolean(cfg.manualHeightMm && cfg.manualHeightMm > 0),
      });

      for (const p of leaf.parts) {
        const partKey = leaf.parts.length === 1 ? slotKey : `${slotKey}-${p.key}`;
        parts.push({
          ...p,
          key: partKey,
          name: leaf.parts.length === 1 ? `پیشانی کشو ${d + 1}` : `پیشانی کشو ${d + 1} — ${p.name}`,
        });
      }
      for (const op of leaf.ops) {
        cncOps.push({
          ...op,
          id: `${op.id}-${slotKey}`,
          partKey: leaf.parts.length === 1 ? slotKey : `${slotKey}-${op.partKey}`,
        });
      }
      assembly.push(...offsetPrimitives(leaf.geometry, xOffset, yOffset, `-${slotKey}`, slotKey));
      validationIssues.push(...leaf.validationIssues);
      crossSections.push(...leaf.crossSections);

      // قطعات قوطی کشو (بدنه چپ و راست کشو، جلو و پشت کشو، کف کشو سه میل)
      const boxH = Math.max(60, Math.round(dH - 50));
      const boxDepth = Math.max(200, D - 50);
      const boxInnerW = Math.max(80, innerW - 26 - 2 * CT);
      addPart(`${slotKey}-box-side`, `بدنه قوطی کشو ${d + 1}`, "CARCASS", boxDepth, boxH, CT, 2, carcassMat, edgeSpec("PVC 1mm", "PVC 1mm", "CARCASS"));
      addPart(`${slotKey}-box-fb`, `جلو و پشت قوطی کشو ${d + 1}`, "CARCASS", boxInnerW, boxH, CT, 2, carcassMat, edgeSpec("PVC 1mm", "PVC 1mm", "CARCASS"));
      addPart(`${slotKey}-box-bottom`, `کف سه میل کشو ${d + 1}`, "BACK", boxInnerW + 12, boxDepth - 10, 3, 1, backMat, {});
    }
  }

  // ۲-ب: لنگه‌های درب یونیت (هر لنگه طرح، رنگ، قاب نامتقارن یا شیشهٔ مستقل خودش را می‌گیرد!)
  if (frontLeaves > 0) {
    const autoFrontW = Math.max(1, (availableFrontSpanW - frontGap * (frontLeaves - 1)) / frontLeaves);
    const autoFrontH = Math.max(1, doorAreaH);
    let actualTotalLeavesW = 0;
    let anyManualWidth = false;

    for (let i = 0; i < frontLeaves; i++) {
      const slotKey = `front-${i + 1}`;
      const sideLabel =
        frontLeaves === 1
          ? "تک‌لنگه"
          : i === 0
            ? "لنگه چپ"
            : i === frontLeaves - 1
              ? "لنگه راست"
              : `لنگه میانی ${i + 1}`;
      const leafSide: UnitLeafConfig["leafSide"] =
        frontLeaves === 1 ? "SINGLE" : i === 0 ? "LEFT" : i === frontLeaves - 1 ? "RIGHT" : "SINGLE";
      const pairedWithKey = frontLeaves === 2 ? (i === 0 ? "front-2" : "front-1") : undefined;

      // پشتیبانی هم از leafConfigs تعاملی و هم از پارامترهای مستقیم (مثل front1Style / front2Style)
      const prefix = `front${i + 1}`;
      const existingCfg = resolvedLeafConfigs[slotKey];
      const paramStyle = params[`${prefix}Style`] ? (String(params[`${prefix}Style`]) as FacadeStyle) : undefined;
      const slotStyle = existingCfg?.style ?? paramStyle ?? defaultFrontStyle;
      const paramColorSlot = params[`${prefix}ColorSlot`] !== undefined ? parseColorSlot(params[`${prefix}ColorSlot`]) : undefined;
      const slotColor = existingCfg?.colorSlot ?? paramColorSlot ?? defaultColorSlot;
      const slotPalette = resolveColorSlot(slotColor, displayColor);

      const manualW =
        existingCfg?.manualWidthMm ??
        (params[`${prefix}ManualWidthMm`] !== undefined ? numberParam(params, `${prefix}ManualWidthMm`, 0) : null);
      const manualH =
        existingCfg?.manualHeightMm ??
        (params[`${prefix}ManualHeightMm`] !== undefined ? numberParam(params, `${prefix}ManualHeightMm`, 0) : null);

      const leafW = manualW && manualW > 0 ? manualW : autoFrontW;
      const leafH = manualH && manualH > 0 ? manualH : autoFrontH;
      if (manualW && manualW > 0) anyManualWidth = true;
      actualTotalLeavesW += leafW;

      const defaultBorder = numberParam(params, "frameWidth", 60);
      const bLeft =
        existingCfg?.borderLeft ??
        numberParam(params, `${prefix}BorderLeft`, numberParam(params, "borderLeft", defaultBorder));
      const bRight =
        existingCfg?.borderRight ??
        numberParam(params, `${prefix}BorderRight`, numberParam(params, "borderRight", defaultBorder));
      const bTop =
        existingCfg?.borderTop ??
        numberParam(params, `${prefix}BorderTop`, numberParam(params, "borderTop", defaultBorder));
      const bBottom =
        existingCfg?.borderBottom ??
        numberParam(params, `${prefix}BorderBottom`, numberParam(params, "borderBottom", defaultBorder));
      const isGlass =
        existingCfg?.glass ??
        (params[`${prefix}Glass`] !== undefined ? params[`${prefix}Glass`] === true : slotStyle === "GLASS" || params.glass === true);
      const gCount =
        existingCfg?.grooveCount ??
        numberParam(params, `${prefix}GrooveCount`, numberParam(params, "grooveCount", 0));

      const useExplicitFrontColor = Boolean(
        params.ralCode ||
          (typeof params.colorAssignMode === "string" && params.colorAssignMode !== "UNASSIGNED") ||
          (typeof params.displayColor === "string" &&
            params.displayColor.trim() &&
            slotColor === 1 &&
            params.displayColor !== DEFAULT_COLOR_PALETTE["1"]?.color),
      );
      const cfg: UnitLeafConfig = {
        ...existingCfg,
        slotKey,
        label: existingCfg?.label ?? `نمای مستقل ${i + 1} (${sideLabel})`,
        kind: "DOOR",
        leafSide,
        pairedWithKey,
        style: slotStyle,
        colorSlot: slotColor,
        displayColor: existingCfg?.displayColor ?? (useExplicitFrontColor ? displayColor : slotPalette.color),
        borderLeft: bLeft,
        borderRight: bRight,
        borderTop: bTop,
        borderBottom: bBottom,
        glass: isGlass,
        glassThickness: existingCfg?.glassThickness ?? numberParam(params, "glassThickness", 6),
        glassRebate: existingCfg?.glassRebate ?? numberParam(params, "glassRebate", 12),
        grooveCount: gCount,
        grooveDirection: existingCfg?.grooveDirection ?? (stringParam(params, "grooveDirection", "V") === "H" ? "H" : "V"),
        groovePitch: existingCfg?.groovePitch ?? numberParam(params, "groovePitch", 0),
        grooveMargin: existingCfg?.grooveMargin ?? numberParam(params, "grooveMargin", 40),
        grooveWidth: existingCfg?.grooveWidth ?? numberParam(params, "grooveWidth", 6),
        slatCount: existingCfg?.slatCount ?? numberParam(params, "slatCount", 6),
        slatWidth: existingCfg?.slatWidth ?? numberParam(params, "slatWidth", 45),
        slatGap: existingCfg?.slatGap ?? numberParam(params, "slatGap", 8),
        manualWidthMm: manualW && manualW > 0 ? manualW : null,
        manualHeightMm: manualH && manualH > 0 ? manualH : null,
        swing: existingCfg?.swing ?? (leafSide === "LEFT" ? "LEFT" : "RIGHT"),
        continuousGrain: existingCfg?.continuousGrain ?? continuousGrain,
      };
      resolvedLeafConfigs[slotKey] = cfg;

      const frontMat = frontMaterial(FT, {
        core,
        code: cfg.realSampleCode || `${core}-${FT}-COL${slotColor}`,
        displayColor: cfg.displayColor ?? slotPalette.color,
        colorSlot: slotColor,
        coatingType: cfg.coatingType,
        glossLevel: cfg.glossLevel,
        backFinish: cfg.backFinish,
        grain: "VERTICAL",
      });

      const name = `نمای مستقل ${i + 1}`;
      const leaf = buildLeaf({
        width: leafW,
        height: leafH,
        thickness: FT,
        style: slotStyle,
        frameBorders: { left: bLeft, top: bTop, right: bRight, bottom: bBottom },
        grooveCount: gCount,
        grooveDirection: cfg.grooveDirection ?? "V",
        groovePitch: cfg.groovePitch ?? 0,
        grooveMargin: cfg.grooveMargin ?? 40,
        grooveWidth: cfg.grooveWidth ?? 6,
        grooveStartMm: cfg.grooveStartMm,
        grooveEndMm: cfg.grooveEndMm,
        grooveLines: cfg.grooveLines,
        slatCount: cfg.slatCount,
        slatWidth: cfg.slatWidth,
        slatGap: cfg.slatGap,
        crownRise: cfg.crownRise ?? 0,
        crownMode: cfg.crownMode ?? "INTERNAL",
        glass: isGlass,
        glassOpeningShape: cfg.glassOpeningShape ?? "RECT",
        glassRebate: cfg.glassRebate ?? 12,
        glassSeatDepthMm: cfg.glassSeatDepthMm ?? null,
        glassRetention: cfg.glassRetention ?? "BEAD",
        glassType: cfg.glassType ?? "سکوریت شفاف",
        rows: cfg.rows ?? 1,
        cols: cfg.cols ?? 1,
        panelThickness: cfg.panelThickness ?? 16,
        glassThickness: cfg.glassThickness ?? 6,
        partKey: slotKey,
        material: frontMat,
        miterEdges: cfg.miterEdges,
        miterMeasureFrom: cfg.miterMeasureFrom,
        swing: cfg.swing,
        hingeType: cfg.hingeType,
        hingeCount: cfg.hingeCount,
        hingeCupDepthMm: cfg.hingeCupDepthMm,
        handleType: cfg.handleType,
        handleCCMm: cfg.handleCCMm,
        handleEdgeOffsetMm: cfg.handleEdgeOffsetMm,
        steelStripColor: cfg.steelStripColor,
        steelStripWidthMm: cfg.steelStripWidthMm,
        linerLed: cfg.linerLed,
        linerWidthMm: cfg.linerWidthMm,
        installMeta: {
          usageKind: "CABINET_DOOR",
          unitCode: meta.code,
          unitName: unitLabel,
          slotKey,
          leafSide,
          pairedWithKey,
          installSequence: i + 1,
          installPosition: `${unitLabel} — ${sideLabel}`,
          installLabelText: `${unitLabel} | ${sideLabel}`,
          continuousGrain: cfg.continuousGrain,
          grainGroupCode: cfg.continuousGrain ? `${unitLabel}-GRAIN` : undefined,
        },
      });

      const isMultiPartLeaf =
        slotStyle === "SHAKER" ||
        slotStyle === "DOUBLE_FRAME" ||
        slotStyle === "GLASS" ||
        slotStyle === "LOUVER_SLAT" ||
        isGlass;

      if (isMultiPartLeaf && leaf.parts.length > 1) {
        for (const p of leaf.parts) {
          parts.push({
            ...p,
            key: `${slotKey}-${p.key}`,
            name: `${name} (${sideLabel}) — ${p.name}`,
            material:
              p.category === "GLASS"
                ? p.material
                : p.key === "panel" || p.key === "slat"
                  ? defaultMaterial(core, 16, { displayColor: cfg.displayColor ?? slotPalette.color, colorSlot: slotColor })
                  : frontMat,
          });
        }
      } else {
        const part = leaf.parts[0];
        parts.push({ ...part, key: slotKey, name, material: frontMat });
      }

      const xOffset = insetOffset + sideClearance + i * (autoFrontW + frontGap);
      unitOpenings.push({
        slotKey,
        label: cfg.label,
        x: xOffset,
        y: doorStartY,
        widthMm: autoFrontW,
        heightMm: autoFrontH,
        leafWidthMm: leafW,
        leafHeightMm: leafH,
        isManualWidth: Boolean(manualW && manualW > 0),
        isManualHeight: Boolean(manualH && manualH > 0),
      });

      assembly.push(...offsetPrimitives(leaf.geometry, xOffset, doorStartY, `-${slotKey}`, slotKey));
      for (const op of leaf.ops) {
        cncOps.push({
          ...op,
          id: `${op.id}-${slotKey}`,
          partKey: isMultiPartLeaf && leaf.parts.length > 1 ? `${slotKey}-${op.partKey}` : slotKey,
        });
      }
      for (const issue of leaf.validationIssues) {
        validationIssues.push({
          ...issue,
          partKey: isMultiPartLeaf && leaf.parts.length > 1 ? `${slotKey}-${issue.partKey}` : slotKey,
        });
      }
      crossSections.push(...leaf.crossSections);
    }

    const expectedLeavesSpan = actualTotalLeavesW + frontGap * (frontLeaves - 1);
    if (anyManualWidth && Math.abs(expectedLeavesSpan - availableFrontSpanW) > 1) {
      validationIssues.push({
        code: "MANUAL_DIMENSION_CONFLICT",
        label: `تعارض اندازهٔ دستی لنگه‌ها (جمع لنگه‌ها و درز: ${Math.round(expectedLeavesSpan)} mm) با عرض دهانهٔ یونیت (${Math.round(availableFrontSpanW)} mm). اندازهٔ دستی بدون تغییر حفظ شد.`,
        severity: "warning",
        partKey: "front-1",
      });
    }
  }

  // محاسبات مهندسی یراق‌آلات و تشخیص تداخل هندسی (برخورد لولا با طبقه، نشیمن شیشه، برخورد با ستون)
  const shelfPositionsYMm: number[] = [];
  const totalDivisions = shelfCount + fixedShelfCount + 1;
  for (let s = 1; s <= shelfCount + fixedShelfCount; s++) {
    shelfPositionsYMm.push(Math.round((bodyH * s) / totalDivisions));
  }

  const leavesForAudit = Object.values(resolvedLeafConfigs)
    .filter((cfg) => cfg.kind === "DOOR")
    .map((cfg) => {
      const leafW = cfg.manualWidthMm && cfg.manualWidthMm > 0 ? cfg.manualWidthMm : (availableFrontSpanW - frontGap * (frontLeaves - 1)) / (frontLeaves || 1);
      const leafH = cfg.manualHeightMm && cfg.manualHeightMm > 0 ? cfg.manualHeightMm : doorAreaH;
      const weight = calculatePartWeightKg(leafW, leafH, FT, core).weightKg;
      const hCount = cfg.hingeCount ?? calculateBlumHingeCount(leafH, weight).count;
      const hingePositionsYMm = calculateHingeYPositionsMm(leafH, hCount);
      return {
        slotKey: cfg.slotKey,
        widthMm: leafW,
        heightMm: leafH,
        thicknessMm: FT,
        style: cfg.style,
        swing: (cfg.swing === "LEFT" || cfg.swing === "RIGHT" ? cfg.swing : cfg.leafSide === "LEFT" ? "LEFT" : "RIGHT") as "LEFT" | "RIGHT",
        frameBorders: {
          left: cfg.borderLeft ?? 60,
          top: cfg.borderTop ?? 60,
          right: cfg.borderRight ?? 60,
          bottom: cfg.borderBottom ?? 60,
        },
        isGlass: cfg.glass === true || cfg.style === "GLASS",
        hingePositionsYMm,
      };
    });

  const collisions = auditCabinetCollisions({
    unitWidthMm: W,
    unitHeightMm: H,
    unitDepthMm: D,
    carcassThicknessMm: CT,
    shelfPositionsYMm,
    leftFillerMm,
    rightFillerMm,
    hasLeftProtrusion: params.leftEndPanel === true || params.hasAdjacentColumn === true,
    hasRightProtrusion: params.rightEndPanel === true || params.hasAdjacentColumn === true,
    leaves: leavesForAudit,
  });

  for (const c of collisions) {
    validationIssues.push({
      code: c.code,
      label: `${c.title} — ${c.description} [اقدام اصلاحی: ${c.remedyAction}]`,
      severity: c.severity === "ERROR" ? "blocker" : "warning",
      partKey: c.partKey,
    });
  }

  if (drawerCount > 0 || meta.kind === "DRAWER") {
    const runnerCheck = selectBlumRunnerLength(D, CT, BT, backMode);
    if (!runnerCheck.valid) {
      validationIssues.push({
        code: "BLUM_RUNNER_DEPTH_INSUFFICIENT",
        label: runnerCheck.reason,
        severity: "blocker",
        partKey: "hardware",
      });
    }
  }

  // هندسهٔ نمای بدنه برای پیش‌نمایش
  assembly.unshift({
    id: "carcass-outline",
    kind: "rect",
    layer: "OUTLINE",
    role: "cut",
    x: 0,
    y: 0,
    w: W,
    h: H,
    fill: carcassMat.displayColor,
  });
  if (toeKick > 0) {
    assembly.push({ id: "toe-line", kind: "line", layer: "DISPLAY", role: "display", x1: 0, y1: H - toeKick, x2: W, y2: H - toeKick });
  }
  if (shelfCount > 0) {
    for (let s = 1; s <= shelfCount; s++) {
      const y = (bodyH * s) / (shelfCount + 1);
      assembly.push({ id: `shelf-line-${s}`, kind: "line", layer: "DISPLAY", role: "display", x1: CT, y1: y, x2: W - CT, y2: y });
    }
  }

  // یراق به‌عنوان قطعهٔ جدا
  parts.push({
    key: "hardware",
    name: "یراق، لولا، ریل و پایه",
    category: "HARDWARE",
    quantityPerUnit: Math.max(1, frontLeaves * 2 + drawerCount * 2),
    raw: { lengthMm: 0, widthMm: 0, thicknessMm: 0 },
    final: { lengthMm: 0, widthMm: 0, thicknessMm: 0 },
    grain: "NONE",
    edge: {},
    workFace: "EDGE",
    measureFrom: "CENTER",
    material: defaultMaterial("MDF", 0, { code: "HARDWARE-SET", finish: "یراق", edges: {} }),
    geometry: [],
  });

  return {
    templateCode: meta.code,
    templateVersion: "1.0.0",
    nameFa: meta.nameFa,
    family: "CABINET" as ProductFamily,
    style: meta.style,
    params,
    unit: "mm" as const,
    geometry: geometryOf(W, H, assembly, crossSections),
    parts,
    cncOps,
    routes: routesForParts(parts, cncOps),
    materials: uniqueMaterials(parts),
    unitOpenings,
    leafConfigs: resolvedLeafConfigs,
    colorPalette: DEFAULT_COLOR_PALETTE,
    source: KARDO_SOURCE,
    validationIssues,
  };
}

export const DESIGN_TEMPLATES = [
  template({
    code: "KD-DOOR-FLAT",
    version: "1.0.0",
    nameFa: "درب تخت",
    family: "DOOR",
    style: "FLAT",
    category: "درب و نما",
    description: "لنگهٔ تخت بدون قاب؛ مناسب درب کابینت، درب اتاق، کمد و نمای ساده. مسیر تولید بدون CNC (برش، نوار، سنباده، رنگ، بسته‌بندی).",
    productTypes: DOOR_TYPES,
    tags: ["درب", "تخت", "کابینت", "بدون CNC"],
    source: KARDO_SOURCE,
    params: doorParamSpecs(),
    defaults: {
      width: 900,
      height: 2150,
      thickness: 40,
      leaves: 1,
      swing: "RIGHT",
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "MDF",
      coatingType: "PVC_MEMBRANE",
      glossLevel: "MATTE",
      frameWidth: 80,
      borderLeft: 80,
      borderTop: 80,
      borderRight: 80,
      borderBottom: 80,
      grooveCount: 0,
      grooveDirection: "V",
      groovePitch: 0,
      grooveMargin: 60,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 12,
      rows: 1,
      cols: 1,
      panelThickness: 16,
      gap: 3,
    },
    build: (params) =>
      buildDoor({
        style: "FLAT",
        framed: false,
        code: "KD-DOOR-FLAT",
        nameFa: "درب تخت",
        description: "",
        tags: [],
        defaults: params,
      }),
  }),

  template({
    code: "KD-DOOR-SHAKER",
    version: "1.0.0",
    nameFa: "درب قاب‌دار شیکر (مونتاژی ۵ تکه)",
    family: "DOOR",
    style: "SHAKER",
    category: "درب و نما",
    description: "قاب چهارطرفه مونتاژی با پنل وسط یا شیشه؛ پهنای هر چهار عضو قاب (چپ، راست، بالا، پایین) مستقل است.",
    productTypes: DOOR_TYPES,
    tags: ["درب", "شیکر", "قاب‌دار", "مونتاژی", "کابینت", "CNC"],
    source: KARDO_SOURCE,
    params: doorParamSpecs(),
    defaults: {
      width: 900,
      height: 2150,
      thickness: 40,
      leaves: 1,
      swing: "RIGHT",
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "MDF",
      coatingType: "PVC_MEMBRANE",
      glossLevel: "MATTE",
      frameWidth: 80,
      borderLeft: 80,
      borderTop: 80,
      borderRight: 80,
      borderBottom: 80,
      grooveCount: 3,
      grooveDirection: "V",
      groovePitch: 0,
      grooveMargin: 60,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 12,
      rows: 1,
      cols: 1,
      panelThickness: 16,
      gap: 3,
    },
    build: (params) =>
      buildDoor({
        style: "SHAKER",
        framed: true,
        code: "KD-DOOR-SHAKER",
        nameFa: "درب قاب‌دار شیکر",
        description: "",
        tags: [],
        defaults: params,
      }),
  }),

  template({
    code: "KD-CAB-DOOR-SHAKER-CNC",
    version: "1.0.0",
    nameFa: "درب کابینت قاب‌دار یک‌تکه CNC",
    family: "CABINET",
    style: "SHAKER_CNC",
    category: "درب و نمای کابینت",
    description: "ظاهر شیکر قاب‌دار اما با روش ساخت یک‌تکه روی ورق MDF با پاکت‌تراشی CNC (۱ قطعه در لیست برش به جای ۵ قطعه).",
    productTypes: ["CABINET", "DOOR", "CLOSET", "CUSTOM"],
    tags: ["درب کابینت", "شیکر یک‌تکه", "پاکت CNC", "ممبران", "پلی‌اورتان"],
    source: KARDO_SOURCE,
    params: doorParamSpecs(),
    defaults: {
      width: 400,
      height: 716,
      thickness: 18,
      leaves: 1,
      swing: "RIGHT",
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "MDF",
      coatingType: "POLYURETHANE",
      glossLevel: "MATTE",
      frameWidth: 65,
      borderLeft: 65,
      borderTop: 65,
      borderRight: 65,
      borderBottom: 65,
      grooveCount: 0,
      grooveDirection: "V",
      groovePitch: 0,
      grooveMargin: 35,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 12,
      rows: 1,
      cols: 1,
      panelThickness: 18,
      gap: 3,
    },
    build: (params) =>
      buildDoor({
        style: "SHAKER_CNC",
        family: "CABINET",
        framed: false,
        code: "KD-CAB-DOOR-SHAKER-CNC",
        nameFa: "درب کابینت قاب‌دار یک‌تکه CNC",
        description: "",
        tags: [],
        defaults: params,
        usageKind: "CABINET_DOOR",
      }),
  }),

  template({
    code: "KD-DOOR-GROOVE-V",
    version: "1.0.0",
    nameFa: "درب شیاردار عمودی",
    family: "DOOR",
    style: "GROOVE_V",
    category: "درب و نما",
    description: "لنگهٔ تخت با شیارهای عمودی؛ تعداد، گام، حاشیه، شروع/پایان و عرض شیار پارامتریک است.",
    productTypes: DOOR_TYPES,
    tags: ["درب", "شیار عمودی", "کابینت", "CNC"],
    source: KARDO_SOURCE,
    params: doorParamSpecs(),
    defaults: {
      width: 900,
      height: 2150,
      thickness: 40,
      leaves: 1,
      swing: "RIGHT",
      colorSlot: "2",
      displayColor: "#c9a87c",
      core: "MDF",
      frameWidth: 80,
      borderLeft: 0,
      borderTop: 0,
      borderRight: 0,
      borderBottom: 0,
      grooveCount: 5,
      grooveDirection: "V",
      groovePitch: 0,
      grooveMargin: 70,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 12,
      rows: 1,
      cols: 1,
      panelThickness: 16,
      gap: 3,
    },
    build: (params) =>
      buildDoor({
        style: "GROOVE_V",
        framed: false,
        code: "KD-DOOR-GROOVE-V",
        nameFa: "درب شیاردار عمودی",
        description: "",
        tags: [],
        defaults: params,
      }),
  }),

  template({
    code: "KD-DOOR-GROOVE-H",
    version: "1.0.0",
    nameFa: "درب شیاردار افقی",
    family: "DOOR",
    style: "GROOVE_H",
    category: "درب و نما",
    description: "لنگهٔ تخت با شیارهای افقی؛ برای نماهای کشویی، کابینت مدرن و کمد.",
    productTypes: DOOR_TYPES,
    tags: ["درب", "شیار افقی", "کابینت", "CNC"],
    source: KARDO_SOURCE,
    params: doorParamSpecs(),
    defaults: {
      width: 900,
      height: 2150,
      thickness: 40,
      leaves: 1,
      swing: "RIGHT",
      colorSlot: "3",
      displayColor: "#8b5e3c",
      core: "MDF",
      frameWidth: 80,
      borderLeft: 0,
      borderTop: 0,
      borderRight: 0,
      borderBottom: 0,
      grooveCount: 6,
      grooveDirection: "H",
      groovePitch: 0,
      grooveMargin: 60,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 12,
      rows: 1,
      cols: 1,
      panelThickness: 16,
      gap: 3,
    },
    build: (params) =>
      buildDoor({
        style: "GROOVE_H",
        framed: false,
        code: "KD-DOOR-GROOVE-H",
        nameFa: "درب شیاردار افقی",
        description: "",
        tags: [],
        defaults: params,
      }),
  }),

  template({
    code: "KD-DOOR-DOUBLE-FRAME",
    version: "1.0.0",
    nameFa: "درب قاب دوبل",
    family: "DOOR",
    style: "DOUBLE_FRAME",
    category: "درب و نما",
    description: "قاب بیرونی و قاب داخلی دوم با پنل وسط؛ برای درب‌های کلاسیک کابینت و لابی.",
    productTypes: DOOR_TYPES,
    tags: ["درب", "قاب دوبل", "کلاسیک", "CNC"],
    source: KARDO_SOURCE,
    params: doorParamSpecs(),
    defaults: {
      width: 1000,
      height: 2200,
      thickness: 45,
      leaves: 1,
      swing: "RIGHT",
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "MDF",
      frameWidth: 110,
      borderLeft: 110,
      borderTop: 110,
      borderRight: 110,
      borderBottom: 110,
      grooveCount: 0,
      grooveDirection: "V",
      groovePitch: 0,
      grooveMargin: 60,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 12,
      rows: 1,
      cols: 1,
      panelThickness: 16,
      gap: 3,
    },
    build: (params) =>
      buildDoor({
        style: "DOUBLE_FRAME",
        framed: true,
        code: "KD-DOOR-DOUBLE-FRAME",
        nameFa: "درب قاب دوبل",
        description: "",
        tags: [],
        defaults: params,
      }),
  }),

  template({
    code: "KD-DOOR-ARCH-CROWN",
    version: "1.0.0",
    nameFa: "درب تاج قوسی",
    family: "DOOR",
    style: "ARCH_CROWN",
    category: "درب و نما",
    description: "تاج قوسی با انتخاب قوس تزئینی داخلی یا دوربری بیرونی. پیش‌نمایش و DXF از یک هندسه ساخته می‌شوند.",
    productTypes: DOOR_TYPES,
    tags: ["درب", "تاج قوسی", "CNC"],
    source: KARDO_SOURCE,
    params: doorParamSpecs(),
    defaults: {
      width: 1000,
      height: 2200,
      thickness: 40,
      leaves: 1,
      swing: "RIGHT",
      colorSlot: "2",
      displayColor: "#c9a87c",
      core: "MDF",
      frameWidth: 80,
      borderLeft: 80,
      borderTop: 80,
      borderRight: 80,
      borderBottom: 80,
      grooveCount: 0,
      grooveDirection: "V",
      groovePitch: 0,
      grooveMargin: 60,
      grooveWidth: 6,
      crownRise: 120,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 12,
      rows: 1,
      cols: 1,
      panelThickness: 16,
      gap: 3,
    },
    build: (params) =>
      buildDoor({
        style: "ARCH_CROWN",
        framed: false,
        code: "KD-DOOR-ARCH-CROWN",
        nameFa: "درب تاج قوسی",
        description: "",
        tags: [],
        defaults: params,
      }),
  }),

  template({
    code: "KD-DOOR-GLASS",
    version: "1.0.0",
    nameFa: "درب شیشه‌خور",
    family: "DOOR",
    style: "GLASS",
    category: "درب و نما",
    description: "قاب با بازشوی شیشه، نشیمن پاکت و اندازهٔ مجزای نمایان و سفارش شیشه؛ قطعهٔ شیشه با جنس مستقل GLASS تولید می‌شود.",
    productTypes: DOOR_TYPES,
    tags: ["درب", "شیشه", "قاب", "کابینت", "CNC"],
    source: KARDO_SOURCE,
    params: doorParamSpecs(),
    defaults: {
      width: 900,
      height: 2150,
      thickness: 40,
      leaves: 1,
      swing: "RIGHT",
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "MDF",
      frameWidth: 90,
      borderLeft: 90,
      borderTop: 90,
      borderRight: 90,
      borderBottom: 90,
      grooveCount: 0,
      grooveDirection: "V",
      groovePitch: 0,
      grooveMargin: 60,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: true,
      glassOpeningShape: "RECT",
      glassThickness: 6,
      glassRebate: 12,
      glassRetention: "BEAD",
      rows: 1,
      cols: 1,
      panelThickness: 16,
      gap: 3,
    },
    build: (params) =>
      buildDoor({
        style: "GLASS",
        framed: true,
        code: "KD-DOOR-GLASS",
        nameFa: "درب شیشه‌خور",
        description: "",
        tags: [],
        defaults: params,
      }),
  }),

  template({
    code: "KD-DOOR-SLAT",
    version: "1.0.0",
    nameFa: "درب و نمای میله‌ای (لوور)",
    family: "CABINET",
    style: "LOUVER_SLAT",
    category: "درب و نمای کابینت",
    description: "قاب چهارطرفه با میله‌های لوور؛ تعداد، عرض و فاصلهٔ میله‌ها قابل تنظیم برای درب، پیشانی کشو یا نمای ثابت.",
    productTypes: DOOR_TYPES,
    tags: ["میله‌ای", "لوور", "درب کابینت", "نمای ثابت"],
    source: KARDO_SOURCE,
    params: withCommon(doorParamSpecs(), [
      paramSpec("slatCount", "تعداد میله‌ها", "number", { min: 2, max: 40, step: 1, group: "میله‌ها" }),
      paramSpec("slatWidth", "عرض هر میله", "number", { unit: "mm", min: 15, max: 200, step: 5, group: "میله‌ها" }),
      paramSpec("slatGap", "فاصلهٔ بین میله‌ها", "number", { unit: "mm", min: 0, max: 50, step: 1, group: "میله‌ها" }),
    ]),
    defaults: {
      width: 450,
      height: 716,
      thickness: 18,
      leaves: 1,
      swing: "RIGHT",
      colorSlot: "2",
      displayColor: "#c9a87c",
      core: "MDF",
      frameWidth: 60,
      borderLeft: 60,
      borderTop: 60,
      borderRight: 60,
      borderBottom: 60,
      slatCount: 8,
      slatWidth: 50,
      slatGap: 6,
      grooveCount: 0,
      grooveDirection: "H",
      groovePitch: 0,
      grooveMargin: 30,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 12,
      rows: 1,
      cols: 1,
      panelThickness: 16,
      gap: 3,
    },
    build: (params) =>
      buildDoor({
        style: "LOUVER_SLAT",
        family: "CABINET",
        framed: true,
        code: "KD-DOOR-SLAT",
        nameFa: "درب و نمای میله‌ای (لوور)",
        description: "",
        tags: [],
        defaults: params,
      }),
  }),

  template({
    code: "KD-DOOR-LOBBY-DOUBLE",
    version: "1.0.0",
    nameFa: "درب لابی دولنگه",
    family: "DOOR",
    style: "DOUBLE_LOBBY",
    category: "درب و نما",
    description: "دو لنگهٔ هم‌اندازه با درز مرکزی؛ هر لنگه قطعهٔ مستقل با شناسهٔ خودش است.",
    productTypes: DOOR_TYPES,
    tags: ["درب", "لابی", "دولنگه"],
    source: KARDO_SOURCE,
    params: doorParamSpecs(),
    defaults: {
      width: 1600,
      height: 2400,
      thickness: 45,
      leaves: 2,
      swing: "DOUBLE",
      colorSlot: "3",
      displayColor: "#8b5e3c",
      core: "MDF",
      frameWidth: 100,
      borderLeft: 100,
      borderTop: 100,
      borderRight: 100,
      borderBottom: 100,
      grooveCount: 0,
      grooveDirection: "V",
      groovePitch: 0,
      grooveMargin: 60,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 12,
      rows: 1,
      cols: 1,
      panelThickness: 16,
      gap: 4,
    },
    build: (params) =>
      buildDoor({
        style: "DOUBLE_LOBBY",
        framed: false,
        forceDouble: true,
        minLeaves: 2,
        code: "KD-DOOR-LOBBY-DOUBLE",
        nameFa: "درب لابی دولنگه",
        description: "",
        tags: [],
        defaults: params,
      }),
  }),

  template({
    code: "KD-PANEL-FLUTED",
    version: "1.0.0",
    nameFa: "نمای ستون شیاردار",
    family: "DOOR",
    style: "FLUTED",
    category: "درب و نما",
    description: "نمای ستون/پیلستر مستقل با شیارهای عمودی؛ برای بین یونیت‌ها، پارتیشن و نمای ورودی.",
    productTypes: DOOR_TYPES,
    tags: ["نما", "ستون", "شیار", "کابینت", "CNC"],
    source: KARDO_SOURCE,
    params: doorParamSpecs(),
    defaults: {
      width: 300,
      height: 2400,
      thickness: 40,
      leaves: 1,
      swing: "RIGHT",
      colorSlot: "2",
      displayColor: "#c9a87c",
      core: "MDF",
      frameWidth: 0,
      borderLeft: 0,
      borderTop: 0,
      borderRight: 0,
      borderBottom: 0,
      grooveCount: 5,
      grooveDirection: "V",
      groovePitch: 0,
      grooveMargin: 25,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 12,
      rows: 1,
      cols: 1,
      panelThickness: 16,
      gap: 3,
    },
    build: (params) =>
      buildDoor({
        style: "FLUTED",
        framed: false,
        code: "KD-PANEL-FLUTED",
        nameFa: "نمای ستون شیاردار",
        description: "",
        tags: [],
        defaults: params,
        usageKind: "DECOR_COLUMN",
      }),
  }),

  template({
    code: "KD-CAB-DECOR-COLUMN",
    version: "1.0.0",
    nameFa: "ستون تزئینی مستقل بین یونیت‌ها",
    family: "CABINET",
    style: "DECOR_COLUMN",
    category: "ستون و نمای کابینت",
    description: "محصول مستقل ستون تزئینی بین دو یونیت کابینت (متمایز از عضو عمودی قاب شیکر) با شیارهای تزئینی؛ شیار سطحی تکهٔ پرتی تولید نمی‌کند.",
    productTypes: ["CABINET", "DOOR", "CLOSET", "CUSTOM"],
    tags: ["ستون تزئینی", "بین یونیت", "کابینت", "شیار", "CNC"],
    source: KARDO_SOURCE,
    params: doorParamSpecs(),
    defaults: {
      width: 100,
      height: 720,
      thickness: 18,
      leaves: 1,
      swing: "RIGHT",
      colorSlot: "3",
      displayColor: "#8b5e3c",
      core: "MDF",
      frameWidth: 0,
      borderLeft: 0,
      borderTop: 0,
      borderRight: 0,
      borderBottom: 0,
      grooveCount: 3,
      grooveDirection: "V",
      groovePitch: 0,
      grooveMargin: 20,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 0,
      rows: 1,
      cols: 1,
      panelThickness: 18,
      gap: 0,
    },
    build: (params) =>
      buildDoor({
        style: "DECOR_COLUMN",
        family: "CABINET",
        framed: false,
        code: "KD-CAB-DECOR-COLUMN",
        nameFa: "ستون تزئینی مستقل بین یونیت‌ها",
        description: "",
        tags: [],
        defaults: params,
        usageKind: "DECOR_COLUMN",
      }),
  }),

  template({
    code: "KD-CAB-FIXED-PANEL",
    version: "1.0.0",
    nameFa: "نمای ثابت کابینت / کاور جانبی",
    family: "CABINET",
    style: "FIXED_PANEL",
    category: "ستون و نمای کابینت",
    description: "نمای ثابت انتهایی یا بین یونیتی با امکان شیار، فارسی‌بر و لاینر نوری.",
    productTypes: ["CABINET", "DOOR", "CLOSET", "CUSTOM"],
    tags: ["نمای ثابت", "کابینت", "کاور جانبی"],
    source: KARDO_SOURCE,
    params: doorParamSpecs(),
    defaults: {
      width: 580,
      height: 720,
      thickness: 18,
      leaves: 1,
      swing: "RIGHT",
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "MDF",
      frameWidth: 0,
      borderLeft: 0,
      borderTop: 0,
      borderRight: 0,
      borderBottom: 0,
      grooveCount: 0,
      grooveDirection: "V",
      groovePitch: 0,
      grooveMargin: 40,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 0,
      rows: 1,
      cols: 1,
      panelThickness: 18,
      gap: 0,
    },
    build: (params) =>
      buildDoor({
        style: "FIXED_PANEL",
        family: "CABINET",
        framed: false,
        code: "KD-CAB-FIXED-PANEL",
        nameFa: "نمای ثابت کابینت / کاور جانبی",
        description: "",
        tags: [],
        defaults: params,
        usageKind: "FIXED_PANEL",
      }),
  }),

  template({
    code: "KD-DRAWER-FRONT",
    version: "1.0.0",
    nameFa: "نمای کشو",
    family: "DOOR",
    style: "DRAWER",
    category: "درب و نما",
    description: "چند نمای کشو با ارتفاع مستقل؛ هر ردیف قطعهٔ برش جداگانه است.",
    productTypes: ["DOOR", "CABINET"],
    tags: ["کشو", "نما", "کابینت"],
    source: KARDO_SOURCE,
    params: withCommon(doorParamSpecs(), [
      paramSpec("drawerRows", "تعداد کشو", "number", { min: 1, max: 8, step: 1, group: "ابعاد" }),
    ]),
    defaults: {
      width: 600,
      height: 720,
      thickness: 18,
      leaves: 1,
      swing: "RIGHT",
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "MDF",
      frameWidth: 0,
      borderLeft: 0,
      borderTop: 0,
      borderRight: 0,
      borderBottom: 0,
      grooveCount: 0,
      grooveDirection: "H",
      groovePitch: 0,
      grooveMargin: 30,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 12,
      rows: 1,
      cols: 1,
      panelThickness: 16,
      gap: 3,
      drawerRows: 3,
    },
    build: (params) => {
      const W = numberParam(params, "width", 600);
      const H = numberParam(params, "height", 720);
      const T = numberParam(params, "thickness", 18);
      const rows = clamp(Math.round(numberParam(params, "drawerRows", 3)), 1, 8);
      const gap = numberParam(params, "gap", 3);
      const rowH = Math.max(30, (H - gap * (rows - 1)) / rows);
      const colorSlot = parseColorSlot(params.colorSlot);
      const slotInfo = resolveColorSlot(colorSlot, "#efe2cc");
      const material = frontMaterial(T, {
        displayColor: stringParam(params, "displayColor", slotInfo.color),
        colorSlot,
        grain: "HORIZONTAL",
      });
      const parts: DesignPart[] = [];
      const assembly: GeomPrimitive[] = [];
      const cncOps: CncOperation[] = [];
      const validationIssues: ReadinessIssue[] = [];
      for (let i = 0; i < rows; i++) {
        const leaf = buildLeaf({
          width: W,
          height: rowH,
          thickness: T,
          style: "DRAWER",
          frameBorders: { left: 0, top: 0, right: 0, bottom: 0 },
          grooveCount: numberParam(params, "grooveCount", 0),
          grooveDirection: "H",
          groovePitch: numberParam(params, "groovePitch", 0),
          grooveMargin: numberParam(params, "grooveMargin", 30),
          grooveWidth: numberParam(params, "grooveWidth", 6),
          grooveLines: parseGrooveLines(params.grooveLines),
          crownRise: 0,
          crownMode: "INTERNAL",
          glass: false,
          glassRebate: 0,
          rows: 1,
          cols: 1,
          panelThickness: 16,
          glassThickness: 6,
          partKey: `drawer-${i + 1}`,
          material,
          installMeta: {
            usageKind: "DRAWER_FRONT",
            slotKey: `drawer-${i + 1}`,
            installPosition: `نمای کشو ${i + 1}`,
            installLabelText: `نمای کشو ${i + 1}`,
            continuousGrain: params.continuousGrain === true,
          },
        });
        const part = leaf.parts[0];
        parts.push({
          ...part,
          key: `drawer-${i + 1}`,
          name: `نمای کشو ${i + 1}`,
          quantityPerUnit: 1,
        });
        assembly.push(
          ...offsetPrimitives(leaf.geometry, 0, i * (rowH + gap), `-D${i + 1}`, `drawer-${i + 1}`),
        );
        for (const op of leaf.ops) {
          cncOps.push({ ...op, id: `cnc-drawer-${i + 1}`, partKey: `drawer-${i + 1}` });
        }
        validationIssues.push(...leaf.validationIssues);
      }
      return {
        templateCode: "KD-DRAWER-FRONT",
        templateVersion: "1.0.0",
        nameFa: "نمای کشو",
        family: "DOOR" as ProductFamily,
        style: "DRAWER" as FacadeStyle,
        params: { ...params, drawerRows: rows },
        unit: "mm" as const,
        geometry: geometryOf(W, H, assembly),
        parts,
        cncOps,
        routes: routesForParts(parts, cncOps),
        materials: uniqueMaterials(parts),
        colorPalette: DEFAULT_COLOR_PALETTE,
        source: KARDO_SOURCE,
        validationIssues,
      };
    },
  }),

  template({
    code: "KD-CLOSET-DOOR",
    version: "1.0.0",
    nameFa: "درب کمد",
    family: "CLOSET",
    style: "CLOSET",
    category: "کمد و کلوزت",
    description: "درب کمد کشویی/لولایی با لنگه‌های مستقل و یراق استاندارد.",
    productTypes: ["CLOSET", "DOOR", "CABINET"],
    tags: ["کمد", "کلوزت", "درب"],
    source: KARDO_SOURCE,
    params: doorParamSpecs(),
    defaults: {
      width: 1200,
      height: 2400,
      thickness: 18,
      leaves: 2,
      swing: "DOUBLE",
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "MDF",
      frameWidth: 0,
      borderLeft: 0,
      borderTop: 0,
      borderRight: 0,
      borderBottom: 0,
      grooveCount: 0,
      grooveDirection: "V",
      groovePitch: 0,
      grooveMargin: 60,
      grooveWidth: 6,
      crownRise: 0,
      crownMode: "INTERNAL",
      glass: false,
      glassThickness: 6,
      glassRebate: 12,
      rows: 1,
      cols: 1,
      panelThickness: 16,
      gap: 4,
    },
    build: (params) =>
      buildDoor({
        style: "CLOSET",
        family: "CLOSET",
        framed: false,
        code: "KD-CLOSET-DOOR",
        nameFa: "درب کمد",
        description: "",
        tags: [],
        defaults: params,
        usageKind: "CLOSET_DOOR",
      }),
  }),

  // ───────────────────────── کاتالوگ یونیت‌های کابینت (زمینی، دیواری، قدی، کشویی، کنج، سینک) ─────────────────────────
  template({
    code: "KD-CABINET-BASE-UNIT",
    version: "1.0.0",
    nameFa: "یونیت کابینت زمینی با دو نمای مستقل",
    family: "CABINET",
    style: "BASE_UNIT",
    category: "کابینت",
    description: "بدنهٔ زمینی با لنگه‌ها و کشوهای مستقل؛ با کلیک روی هر لنگه می‌توانید طرح (ساده، شیکر، شیشه‌خور)، عرض قاب چپ/راست و رنگ آن را جداگانه تنظیم کنید.",
    productTypes: ["CABINET", "CLOSET", "CUSTOM"],
    tags: ["کابینت", "زمینی", "بدنه", "نما", "دولنگه", "یراق"],
    source: KARDO_SOURCE,
    params: cabinetUnitParams("BASE"),
    defaults: {
      width: 800,
      height: 720,
      depth: 550,
      carcassThickness: 16,
      frontThickness: 18,
      backThickness: 3,
      mountMode: "OVERLAY",
      backMode: "GROOVED_3MM",
      frontStyle: "FLAT",
      frontLeaves: 2,
      drawerCount: 0,
      frontGap: 3,
      sideClearance: 1.5,
      topClearance: 4,
      toeKick: 100,
      shelfCount: 1,
      fixedShelfCount: 0,
      verticalDividers: 0,
      leftEndPanel: false,
      rightEndPanel: false,
      leftFillerMm: 0,
      rightFillerMm: 0,
      hasSharedToeKick: false,
      hasSharedCrown: false,
      continuousGrain: false,
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "MDF",
    },
    build: (params, leafConfigs) =>
      buildCabinetUnit(
        {
          code: "KD-CABINET-BASE-UNIT",
          nameFa: "یونیت کابینت زمینی با دو نمای مستقل",
          style: "BASE_UNIT",
          kind: "BASE",
        },
        params,
        leafConfigs,
      ),
  }),

  template({
    code: "KD-CABINET-WALL-UNIT",
    version: "1.0.0",
    nameFa: "یونیت کابینت دیواری (هوایی / آبچکان)",
    family: "CABINET",
    style: "WALL_UNIT",
    category: "کابینت",
    description: "یونیت دیواری و آبچکان بدون پایه؛ با طبقات متحرک و نماهای مستقل عمودی یا جکی.",
    productTypes: ["CABINET", "CUSTOM"],
    tags: ["کابینت", "دیواری", "هوایی", "آبچکان"],
    source: KARDO_SOURCE,
    params: cabinetUnitParams("WALL"),
    defaults: {
      width: 800,
      height: 900,
      depth: 320,
      carcassThickness: 16,
      frontThickness: 18,
      backThickness: 3,
      mountMode: "OVERLAY",
      backMode: "GROOVED_3MM",
      frontStyle: "FLAT",
      frontLeaves: 2,
      drawerCount: 0,
      frontGap: 3,
      sideClearance: 1.5,
      topClearance: 3,
      toeKick: 0,
      shelfCount: 2,
      fixedShelfCount: 0,
      verticalDividers: 0,
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "MDF",
    },
    build: (params, leafConfigs) =>
      buildCabinetUnit(
        {
          code: "KD-CABINET-WALL-UNIT",
          nameFa: "یونیت کابینت دیواری (هوایی / آبچکان)",
          style: "WALL_UNIT",
          kind: "WALL",
        },
        params,
        leafConfigs,
      ),
  }),

  template({
    code: "KD-CABINET-TALL-UNIT",
    version: "1.0.0",
    nameFa: "یونیت ایستاده قدی (سوپرمارکت / ستون فر)",
    family: "CABINET",
    style: "TALL_UNIT",
    category: "کابینت",
    description: "کمد قدی آشپزخانه با طبقات ثابت و متحرک، امکان ترکیب کشوهای پایین و درب‌های بالا.",
    productTypes: ["CABINET", "CLOSET", "CUSTOM"],
    tags: ["کابینت", "قدی", "ایستاده", "سوپرمارکت", "فر"],
    source: KARDO_SOURCE,
    params: cabinetUnitParams("TALL"),
    defaults: {
      width: 600,
      height: 2200,
      depth: 580,
      carcassThickness: 16,
      frontThickness: 18,
      backThickness: 3,
      mountMode: "OVERLAY",
      backMode: "GROOVED_3MM",
      frontStyle: "FLAT",
      frontLeaves: 2,
      drawerCount: 2,
      frontGap: 3,
      sideClearance: 1.5,
      topClearance: 4,
      toeKick: 100,
      shelfCount: 3,
      fixedShelfCount: 1,
      verticalDividers: 0,
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "MDF",
    },
    build: (params, leafConfigs) =>
      buildCabinetUnit(
        {
          code: "KD-CABINET-TALL-UNIT",
          nameFa: "یونیت ایستاده قدی (سوپرمارکت / ستون فر)",
          style: "TALL_UNIT",
          kind: "TALL",
        },
        params,
        leafConfigs,
      ),
  }),

  template({
    code: "KD-CABINET-DRAWER-UNIT",
    version: "1.0.0",
    nameFa: "یونیت کابینت کشویی (فایل کشو)",
    family: "CABINET",
    style: "DRAWER_UNIT",
    category: "کابینت",
    description: "یونیت زمینی ۱ تا ۴ کشو همراه با پیشانی‌های مستقل و قطعات قوطی و کف کشو.",
    productTypes: ["CABINET", "CLOSET", "DESK", "CUSTOM"],
    tags: ["کابینت", "کشویی", "فایل کشو"],
    source: KARDO_SOURCE,
    params: cabinetUnitParams("DRAWER"),
    defaults: {
      width: 600,
      height: 720,
      depth: 550,
      carcassThickness: 16,
      frontThickness: 18,
      backThickness: 3,
      mountMode: "OVERLAY",
      backMode: "GROOVED_3MM",
      frontStyle: "FLAT",
      frontLeaves: 0,
      drawerCount: 3,
      frontGap: 3,
      sideClearance: 1.5,
      topClearance: 4,
      toeKick: 100,
      shelfCount: 0,
      fixedShelfCount: 0,
      verticalDividers: 0,
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "MDF",
    },
    build: (params, leafConfigs) =>
      buildCabinetUnit(
        {
          code: "KD-CABINET-DRAWER-UNIT",
          nameFa: "یونیت کابینت کشویی (فایل کشو)",
          style: "DRAWER_UNIT",
          kind: "DRAWER",
        },
        params,
        leafConfigs,
      ),
  }),

  template({
    code: "KD-CABINET-CORNER-UNIT",
    version: "1.0.0",
    nameFa: "یونیت کنج کابینت (زمینی / پخی)",
    family: "CABINET",
    style: "CORNER_UNIT",
    category: "کابینت",
    description: "یونیت کنج آشپزخانه با بال دوم و دو لنگه درب کنجی.",
    productTypes: ["CABINET", "CUSTOM"],
    tags: ["کابینت", "کنج", "پخی"],
    source: KARDO_SOURCE,
    params: cabinetUnitParams("CORNER"),
    defaults: {
      width: 900,
      rightArmWidth: 900,
      height: 720,
      depth: 550,
      carcassThickness: 16,
      frontThickness: 18,
      backThickness: 3,
      mountMode: "OVERLAY",
      backMode: "GROOVED_3MM",
      frontStyle: "FLAT",
      frontLeaves: 2,
      drawerCount: 0,
      frontGap: 3,
      sideClearance: 1.5,
      topClearance: 4,
      toeKick: 100,
      shelfCount: 1,
      fixedShelfCount: 0,
      verticalDividers: 0,
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "MDF",
    },
    build: (params, leafConfigs) =>
      buildCabinetUnit(
        {
          code: "KD-CABINET-CORNER-UNIT",
          nameFa: "یونیت کنج کابینت (زمینی / پخی)",
          style: "CORNER_UNIT",
          kind: "CORNER",
        },
        params,
        leafConfigs,
      ),
  }),

  template({
    code: "KD-CABINET-SINK-UNIT",
    version: "1.0.0",
    nameFa: "یونیت زیرسینک و تجهیزات (ضدآب PVC)",
    family: "CABINET",
    style: "SINK_UNIT",
    category: "کابینت",
    description: "یونیت زیرسینک با بدنهٔ پیش‌فرض PVC ضدآب، تیرک تقویتی بالا و بدون پشت‌بند برای عبور تأسیسات.",
    productTypes: ["CABINET", "CUSTOM"],
    tags: ["کابینت", "زیرسینک", "ضدآب", "PVC"],
    source: KARDO_SOURCE,
    params: cabinetUnitParams("SINK"),
    defaults: {
      width: 900,
      height: 720,
      depth: 550,
      carcassThickness: 16,
      frontThickness: 18,
      backThickness: 0,
      mountMode: "OVERLAY",
      backMode: "NONE",
      frontStyle: "FLAT",
      frontLeaves: 2,
      drawerCount: 0,
      frontGap: 3,
      sideClearance: 1.5,
      topClearance: 4,
      toeKick: 100,
      shelfCount: 0,
      fixedShelfCount: 0,
      verticalDividers: 0,
      colorSlot: "1",
      displayColor: "#efe2cc",
      core: "PVC",
    },
    build: (params, leafConfigs) =>
      buildCabinetUnit(
        {
          code: "KD-CABINET-SINK-UNIT",
          nameFa: "یونیت زیرسینک و تجهیزات (ضدآب PVC)",
          style: "SINK_UNIT",
          kind: "SINK",
        },
        params,
        leafConfigs,
      ),
  }),
];

export const TEMPLATE_BY_CODE = new Map(DESIGN_TEMPLATES.map((t) => [t.code, t]));

export function getTemplate(code: string) {
  return TEMPLATE_BY_CODE.get(code) ?? null;
}

export function listTemplates(filter?: { family?: ProductFamily; style?: FacadeStyle; q?: string }) {
  return DESIGN_TEMPLATES.filter((t) => {
    if (filter?.family && !t.productTypes.includes(filter.family) && t.family !== filter.family) return false;
    if (filter?.style && t.style !== filter.style) return false;
    if (filter?.q) {
      const q = filter.q.trim();
      if (q && !`${t.nameFa} ${t.code} ${t.tags.join(" ")}`.includes(q)) return false;
    }
    return true;
  });
}

export function buildTemplate(
  code: string,
  params?: Record<string, ParamValue>,
  leafConfigs?: Record<string, UnitLeafConfig>,
): DesignBuild | null {
  const tpl = getTemplate(code);
  if (!tpl) return null;
  return tpl.build({ ...tpl.defaults, ...(params ?? {}) }, leafConfigs);
}

export function defaultParamsFor(code: string): Record<string, ParamValue> {
  return { ...(getTemplate(code)?.defaults ?? {}) };
}
