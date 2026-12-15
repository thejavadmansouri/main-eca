import { analyzePieceCncRequirement } from "@/lib/piece-routing";
import { normalizeWorkshopStationCode, stationShortFa } from "@/lib/workshop-stations";
import type { CncOperation, DesignPartSnapshot } from "@/lib/design-library/types";
import type { DoorSpecDisplay } from "@/lib/door-spec-metadata";

export type PieceWorkVisualState = "UNTOUCHED" | "DONE" | "DEFECT";

export interface PieceDefectInfo {
  isDefective?: boolean;
  defectReason?: string | null;
  defectNotes?: string | null;
  /** 'server' = برگشتی/دوباره‌کاری از سرور (با تیک انجام سبز می‌شود)؛ 'local' = ایراد جدید ثبت‌شده در همین نشست */
  source?: "server" | "local";
}

export const DEFECT_REASON_LABELS_FA: Record<string, string> = {
  SAW_CHIP: "لب‌پریدگی در برش",
  DIMENSION_ERROR: "خطای ابعادی",
  EDGE_DEFECT: "نقص نوار لبه",
  PVC_DEFECT: "نقص نوار لبه PVC",
  CNC_OFFSET: "خطای ابزار یا جابجایی CNC",
  PAINT_DEFECT: "ایراد رنگ / سطح",
  SCRATCH: "خط و خش روی روکش",
  SCRATCH_WARP: "خراشیدگی یا تابیدگی ورق",
  GRAIN_WRONG: "اشتباه در جهت رگه چوب",
  OTHER: "ایراد کیفی ثبت‌شده",
};

export function formatDefectReasonFa(reason?: string | null): string {
  const clean = String(reason ?? "").trim();
  if (!clean) return "ایراد کیفی";
  return DEFECT_REASON_LABELS_FA[clean.toUpperCase()] ?? clean;
}

const DEFECT_STATUS_SET = new Set([
  "DEFECT_REPORTED",
  "REWORK",
  "REWORK_REQUIRED",
  "REWORK_IN_PROGRESS",
  "SCRAP",
  "SCRAPPED",
  "REJECTED",
  "DEFECT",
  "DEFECTIVE",
  "DAMAGED",
]);

const DEFECT_DISPOSITION_SET = new Set([
  "REWORK_IN_PROGRESS",
  "REWORK_REQUIRED",
  "SCRAPPED",
  "SCRAP",
  "DEFECTIVE",
  "REJECTED",
]);

export function isPieceStatusDefective(input: {
  localDefect?: PieceDefectInfo | null;
  status?: string | null;
  disposition?: string | null;
  defectReason?: string | null;
}): boolean {
  if (input.localDefect?.isDefective) return true;
  const normStatus = String(input.status ?? "").trim().toUpperCase();
  if (DEFECT_STATUS_SET.has(normStatus)) return true;
  const normDisp = String(input.disposition ?? "").trim().toUpperCase();
  if (DEFECT_DISPOSITION_SET.has(normDisp)) return true;
  if (
    typeof input.defectReason === "string" &&
    input.defectReason.trim().length > 0 &&
    normStatus !== "COMPLETED" &&
    normStatus !== "DONE" &&
    normStatus !== "ACCEPTED"
  ) {
    return true;
  }
  return false;
}

export function resolvePieceWorkVisualState(input: {
  stationCode?: string | null;
  isMarkedDone?: boolean;
  localDefect?: PieceDefectInfo | null;
  status?: string | null;
  disposition?: string | null;
  defectReason?: string | null;
  completedStations?: string[] | null;
  isCut?: boolean;
  isEdged?: boolean;
  isCncDone?: boolean;
  isAssembled?: boolean;
}): PieceWorkVisualState {
  // ۱. اولویت اول: اگر اپراتور در همین نشست برای این قطعه ایراد جدید ثبت کرده باشد → قرمز
  if (input.localDefect?.isDefective && input.localDefect.source !== "server") {
    return "DEFECT";
  }

  // ۲. اولویت دوم: اگر اپراتور کار روی این قطعه (حتی قطعه برگشتی/دوباره‌کاری) را در این ایستگاه تکمیل کرده باشد → سبز
  if (input.isMarkedDone) return "DONE";

  // ۳. اولویت سوم: اگر قطعه از سرور با وضعیت معیوب یا برگشتی آمده و هنوز انجام نخورده باشد → قرمز
  if (
    isPieceStatusDefective({
      localDefect: input.localDefect,
      status: input.status,
      disposition: input.disposition,
      defectReason: input.defectReason,
    })
  ) {
    return "DEFECT";
  }

  // ۴. بررسی سابقه تکمیل سرور برای همین ایستگاه (صرفاً برای قطعات غیردوباره‌کاری)
  const normStation = input.stationCode
    ? normalizeWorkshopStationCode(input.stationCode)
    : "";
  if (normStation && Array.isArray(input.completedStations)) {
    const doneSet = new Set(
      input.completedStations.map((s) => normalizeWorkshopStationCode(s)),
    );
    if (doneSet.has(normStation)) return "DONE";
  }
  if (normStation === "SAW" && input.isCut) return "DONE";
  if (normStation === "EDGE" && input.isEdged) return "DONE";
  if (normStation === "CNC" && input.isCncDone) return "DONE";
  if (normStation === "ASSM" && input.isAssembled) return "DONE";

  // ۵. در غیر این صورت: قطعه آمده و هنوز کاری رویش انجام نشده → سفید
  return "UNTOUCHED";
}

export function getPieceWorkLabelFa(state: PieceWorkVisualState): string {
  switch (state) {
    case "DONE":
      return "انجام شد";
    case "DEFECT":
      return "دارای ایراد";
    case "UNTOUCHED":
    default:
      return "در انتظار انجام";
  }
}

export function getPieceWorkCardClasses(state: PieceWorkVisualState): string {
  switch (state) {
    case "DONE":
      return "border-2 border-[#16a34a] bg-[#ecfdf3] text-[#14532d] hover:bg-[#dcfce7] dark:border-emerald-500 dark:bg-emerald-950/55 dark:text-emerald-50 dark:hover:bg-emerald-950/75";
    case "DEFECT":
      return "border-2 border-[#d70015] bg-[#fff1f2] text-[#881337] hover:bg-[#ffe4e6] dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-50 dark:hover:bg-rose-950/80";
    case "UNTOUCHED":
    default:
      return "border border-black/[0.15] bg-white text-[#1d1d1f] hover:border-[#007aff]/60 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-white/[0.18] dark:bg-[#1c1c1e] dark:text-white dark:hover:border-[#0a84ff]/70";
  }
}

export function getPieceWorkBadgeClasses(state: PieceWorkVisualState): string {
  switch (state) {
    case "DONE":
      return "bg-[#16a34a] text-white border border-[#15803d]";
    case "DEFECT":
      return "bg-[#d70015] text-white border border-[#b91c1c]";
    case "UNTOUCHED":
    default:
      return "bg-white text-[#6e6e73] border border-black/[0.14] dark:bg-[#2c2c2e] dark:text-[#d1d1d6] dark:border-white/[0.18]";
  }
}

export function getPieceWorkSvgColors(state: PieceWorkVisualState): {
  fill: string;
  stroke: string;
  text: string;
  subText: string;
} {
  switch (state) {
    case "DONE":
      return {
        fill: "#16a34a",
        stroke: "#22c55e",
        text: "#ffffff",
        subText: "#dcfce7",
      };
    case "DEFECT":
      return {
        fill: "#dc2626",
        stroke: "#fca5a5",
        text: "#ffffff",
        subText: "#fee2e2",
      };
    case "UNTOUCHED":
    default:
      return {
        fill: "#ffffff",
        stroke: "#64748b",
        text: "#0f172a",
        subText: "#334155",
      };
  }
}

// ───────────────────────── جزئیات دقیق فنی قطعه و سفارش در بخش سی‌ان‌سی ─────────────────────────

const CNC_OP_TYPE_FA: Record<string, string> = {
  GROOVE: "شیارزنی",
  POCKET: "پاکت‌تراشی",
  DRILL: "سوراخ‌کاری",
  PROFILE: "ابزارزنی / پروفیل",
  ENGRAVE: "حکاکی CNC",
  CUTOUT: "برش داخلی",
  MITER: "فارسی‌بری",
};

const CNC_FACE_FA: Record<string, string> = {
  FRONT: "روی کار",
  BACK: "پشت کار",
  EDGE: "لبه قطعه",
  BOTH: "دو طرف (رو و پشت)",
};

const DEPTH_SOURCE_FA: Record<string, string> = {
  TECH_APPROVED: "تأیید فنی",
  SOURCE_FILE: "فایل نقشه / G-Code",
  MODEL_FORMULA: "پیشنهاد مدل",
  SUGGESTED: "پیشنهادی (نیازمند تأیید)",
  UNSET: "تعیین‌نشده",
};

const GRAIN_FA: Record<string, string> = {
  VERTICAL: "رگه طولی (عمودی)",
  LENGTHWISE: "رگه طولی",
  HORIZONTAL: "رگه عرضی (افقی)",
  CROSSWISE: "رگه عرضی",
  NONE: "بدون رگه",
};

const USAGE_KIND_FA: Record<string, string> = {
  CABINET_DOOR: "درب کابینت",
  DRAWER_FRONT: "پیشانی کشو",
  FIXED_PANEL: "پنل ثابت / نما",
  DECOR_COLUMN: "ستون دکوراتیو",
  CARCASS: "بدنه یونیت",
  ROOM_DOOR: "درب اتاقی",
  CLOSET_DOOR: "درب کمد",
  GLASS_PANE: "شیشه / ویترین",
  ACCESSORY: "قطعه جانبی / تاج و پاخور",
};

const MATERIAL_ROLE_FA: Record<string, string> = {
  VISIBLE_FACADE: "قطعه نمایان (درب / نما)",
  HIDDEN_SUBSTRUCTURE: "زیرساخت مخفی",
  LAMINATION_CORE: "مغزی لمینیت / پرس",
};

export interface FormattedCncOp {
  id: string;
  label: string;
  typeFa: string;
  faceFa: string;
  depthText: string;
  depthSourceFa: string;
  widthText: string | null;
  toolText: string;
  passesText: string | null;
  machineProfile: string | null;
  approved: boolean;
  needsApproval: boolean;
}

export interface DetailedCncPieceInfo {
  whyInCnc: string[];
  ops: FormattedCncOp[];
  workFaceFa: string;
  grainFa: string;
  rotationFa: string;
  partRoleFa: string | null;
  templateLabel: string | null;
  readinessStatus: "READY" | "PENDING_APPROVAL" | "BLOCKED" | "NEEDS_REVIEW";
  readinessLabelFa: string;
  hardwareDetails: string[];
  facadeDetails: string[];
  studioMetaDetails: string[];
  edgeLabels: string[];
  routeLabels: string[];
  previousStationFa: string | null;
  nextStationFa: string | null;
  cncStepInstructions: string[];
}

export interface CncPieceInput {
  id: string;
  name: string;
  barcode: string;
  pieceIndex?: number;
  material?: string | null;
  width?: number | null;
  height?: number | null;
  thickness?: number | null;
  grainDirection?: string | null;
  allowRotation?: boolean | null;
  edges?: {
    top?: string | boolean | null;
    bottom?: string | boolean | null;
    left?: string | boolean | null;
    right?: string | boolean | null;
  } | null;
  snapshot?: (DesignPartSnapshot & Record<string, any>) | null;
  doorSpec?: DoorSpecDisplay | null;
  doorMeta?: Record<string, any> | null;
  steps?: Array<{ id?: string; stationCode?: string; title?: string; qc?: string }> | null;
  engineering?: Array<{ id?: string; stationCode?: string; title?: string; note?: string }> | null;
  notes?: string | null;
  partKind?: string | null;
  materialRole?: string | null;
  hasMiter45?: boolean | null;
  requiresCnc?: boolean | null;
  fullRoute?: string[] | null;
  cncReasons?: string[] | null;
  status?: string | null;
  disposition?: string | null;
  defectReason?: string | null;
  defectNotes?: string | null;
  completedStations?: string[] | null;
  isCut?: boolean;
  isEdged?: boolean;
  isCncDone?: boolean;
  isAssembled?: boolean;
}

export function buildDetailedCncPieceInfo(piece: CncPieceInput): DetailedCncPieceInfo {
  const snap = (piece.snapshot ?? null) as (DesignPartSnapshot & Record<string, any>) | null;

  // ۱. تحلیل دلایل ورود این قطعه به CNC
  const analysis = analyzePieceCncRequirement({
    partName: piece.name,
    requiresCnc: piece.requiresCnc ?? undefined,
    hasMiter45: piece.hasMiter45 ?? undefined,
    designSnapshot: snap ?? undefined,
    doorModelCode: piece.doorMeta?.doorModelCode,
    miter: piece.doorMeta?.miter,
    liner: piece.doorMeta?.liner,
    steelStrip: piece.doorMeta?.steelStrip,
    hasHingeHoles: piece.doorMeta?.hasHingeHoles,
    doorControlSpecs: piece.doorMeta?.doorControlSpecs,
  });

  const rawReasons = new Set<string>();
  for (const r of piece.cncReasons ?? []) {
    if (r?.trim()) rawReasons.add(r.trim());
  }
  for (const r of analysis.reasons) {
    if (r?.trim()) rawReasons.add(r.trim());
  }

  // ۲. استخراج عملیات CNC ساختاریافته
  const rawOps: CncOperation[] = Array.isArray(snap?.cncOps) ? snap.cncOps : [];
  const ops: FormattedCncOp[] = rawOps.map((op, idx) => {
    const typeKey = String(op.type ?? "").toUpperCase();
    const faceKey = String(op.face ?? "FRONT").toUpperCase();
    const depthSrcKey = String(op.depthSource ?? "UNSET").toUpperCase();
    const approved = Boolean(op.approvedBy && op.approvedAt) || depthSrcKey === "TECH_APPROVED";
    const needsApproval = Boolean(op.requiresApproval && !approved) || op.depthMm == null;
    const toolText = op.toolProfile || op.toolFamily || "تعیین‌نشده";
    const passesText =
      op.passes && op.passes > 0
        ? `${op.passes} پاس${op.passDepthMm ? ` (${op.passDepthMm} mm)` : ""}`
        : null;
    return {
      id: op.id || `op-${idx + 1}`,
      label: op.label || CNC_OP_TYPE_FA[typeKey] || "عملیات CNC",
      typeFa: CNC_OP_TYPE_FA[typeKey] || typeKey || "عملیات CNC",
      faceFa: CNC_FACE_FA[faceKey] || faceKey,
      depthText: op.depthMm == null ? "تعیین‌نشده" : `${op.depthMm} mm`,
      depthSourceFa: DEPTH_SOURCE_FA[depthSrcKey] || depthSrcKey,
      widthText: op.widthMm != null ? `${op.widthMm} mm` : null,
      toolText,
      passesText,
      machineProfile: op.machineProfileId || null,
      approved,
      needsApproval,
    };
  });

  // ۳. افزودن دلایل دقیق از عملیات، استودیو و یراق‌آلات
  const specificReasons: string[] = [];
  const pushReason = (text: string) => {
    const clean = text.trim();
    if (clean && !specificReasons.includes(clean)) specificReasons.push(clean);
  };

  for (const op of ops) {
    const detail = [
      op.label,
      `سطح ${op.faceFa}`,
      op.depthText !== "تعیین‌نشده" ? `عمق ${op.depthText}` : null,
      op.toolText !== "تعیین‌نشده" ? `ابزار ${op.toolText}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    pushReason(detail);
  }

  const studioMetaDetails: string[] = [];
  if (snap?.staveMeta) {
    const sm = snap.staveMeta;
    const label = sm.bevelAngleDeg
      ? `تیغه / استیو ستون با زاویه ${sm.bevelAngleDeg} درجه`
      : "تیغه / استیو ستون دکوراتیو (برش و ابزار CNC)";
    studioMetaDetails.push(label);
    pushReason(label);
  }
  if (snap?.seamPartitionMeta) {
    const sp = snap.seamPartitionMeta;
    const label = sp.segmentCount
      ? `قطعه منحنی تقسیم‌بندی‌شده (${sp.segmentCount} بخش)`
      : "قطعه منحنی / قوسی تقسیم‌بندی‌شده";
    studioMetaDetails.push(label);
    pushReason(label);
  }
  if (Array.isArray(snap?.slotCouplings) && snap.slotCouplings.length > 0) {
    const label = `دارای ${snap.slotCouplings.length} اتصال کام و زبانه / اسلات دقیق`;
    studioMetaDetails.push(label);
    pushReason(label);
  }
  if (piece.partKind === "SUB_ASSEMBLY") {
    studioMetaDetails.push("زیرمجموعه مونتاژی (SUB_ASSEMBLY)");
  }

  const hardwareDetails: string[] = [];
  if (snap?.hardwareSpec) {
    const hw = snap.hardwareSpec;
    if (hw.hingeCount && hw.hingeCount > 0) {
      const cup = hw.hingeCupDiameterMm ? ` قطر ${hw.hingeCupDiameterMm} mm` : "";
      const depth = hw.hingeCupDepthMm ? ` عمق ${hw.hingeCupDepthMm} mm` : "";
      const text = `${hw.hingeCount} عدد جای کاسه لولا${cup}${depth}`;
      hardwareDetails.push(text);
      pushReason(text);
    }
    if (hw.handleType && hw.handleType !== "NONE") {
      const cc = hw.handleCCMm ? ` (فاصله پیچ ${hw.handleCCMm} mm)` : "";
      hardwareDetails.push(`سوراخ / شیار دستگیره${cc}`);
    }
  } else if (piece.doorSpec?.hingeBadge) {
    hardwareDetails.push(piece.doorSpec.hingeBadge);
  }

  const facadeDetails: string[] = [];
  if (snap?.facadeDetails?.linerLed?.enabled) {
    const led = snap.facadeDetails.linerLed;
    const text = `شیار لاینر نوری (${led.orientation === "H" ? "افقی" : "عمودی"}، عرض ${led.widthMm} mm${led.grooveDepthMm ? `، عمق ${led.grooveDepthMm} mm` : ""})`;
    facadeDetails.push(text);
    pushReason(text);
  }
  if (snap?.facadeDetails?.steelStrip?.enabled) {
    const st = snap.facadeDetails.steelStrip;
    const text = `شیار تسمه استیل (${st.orientation === "H" ? "افقی" : "عمودی"}، عرض ${st.widthMm} mm${st.grooveDepthMm ? `، عمق ${st.grooveDepthMm} mm` : ""})`;
    facadeDetails.push(text);
    pushReason(text);
  }
  if (snap?.glassSpec) {
    const gl = snap.glassSpec;
    const text = `برش و پاکت شیشه‌خور (${gl.visibleWidthMm}×${gl.visibleHeightMm} mm، نشیمن ${gl.seatWidthMm} mm)`;
    facadeDetails.push(text);
    pushReason(text);
  }

  const GENERIC_REASONS = new Set([
    "تعیین صریح نیاز به CNC",
    "دارای عملیات ساختاریافته CNC",
    "دارای عملیات طراحی CNC",
    "دارای عملیات CNC در شناسنامه طرح",
  ]);
  for (const r of rawReasons) {
    if (specificReasons.length > 0 && GENERIC_REASONS.has(r)) continue;
    pushReason(r);
  }

  const cncStepInstructions: string[] = [];
  for (const st of piece.steps ?? []) {
    const line = [st.title, st.qc ? `کنترل: ${st.qc}` : null].filter(Boolean).join(" · ");
    if (line && !cncStepInstructions.includes(line)) cncStepInstructions.push(line);
  }
  for (const st of piece.engineering ?? []) {
    const line = [st.title, st.note].filter(Boolean).join(" · ");
    if (line && !cncStepInstructions.includes(line)) cncStepInstructions.push(line);
  }
  if (specificReasons.length === 0 && cncStepInstructions.length > 0) {
    for (const instr of cncStepInstructions) pushReason(instr);
  }
  if (specificReasons.length === 0) {
    pushReason(
      "این قطعه در مسیر ساخت سفارش برای عملیات ماشین‌کاری به ایستگاه سی‌ان‌سی ارجاع شده است.",
    );
  }

  // ۴. سطح کار، جهت رگه، نقش قطعه و وضعیت آمادگی فنی
  const workFaceRaw = String(snap?.workFace ?? (ops[0]?.faceFa ? "" : "FRONT")).toUpperCase();
  const workFaceFa =
    CNC_FACE_FA[workFaceRaw] ||
    (ops.length > 0
      ? Array.from(new Set(ops.map((o) => o.faceFa))).join(" + ")
      : "روی کار");

  const grainRaw = String(piece.grainDirection ?? snap?.material?.grain ?? "NONE").toUpperCase();
  const grainFa = GRAIN_FA[grainRaw] || "بدون رگه";
  const rotationFa =
    piece.allowRotation === false || snap?.installMeta?.continuousGrain
      ? "چرخش قفل (حفظ جهت رگه)"
      : grainRaw === "NONE"
        ? "چرخش مجاز"
        : "مطابق جهت رگه";

  const usageKind = snap?.installMeta?.usageKind;
  const partRoleFa =
    (usageKind && USAGE_KIND_FA[usageKind]) ||
    (piece.materialRole && MATERIAL_ROLE_FA[piece.materialRole]) ||
    null;

  const templateCode = snap?.templateCode || piece.doorSpec?.modelBadge || null;
  const templateLabel = templateCode
    ? [
        templateCode,
        snap?.templateVersion ? `نسخه ${snap.templateVersion}` : null,
        snap?.partKey ? `قطعه ${snap.partKey}` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  const readinessRaw = snap?.readiness?.production;
  let readinessStatus: DetailedCncPieceInfo["readinessStatus"] = "NEEDS_REVIEW";
  let readinessLabelFa = "نیازمند بررسی نقشه";
  if (readinessRaw === "BLOCKED") {
    readinessStatus = "BLOCKED";
    readinessLabelFa = "مسدود (خطای فنی)";
  } else if (readinessRaw === "PRODUCTION_READY" && !ops.some((o) => o.needsApproval)) {
    readinessStatus = "READY";
    readinessLabelFa = "آماده ماشین‌کاری";
  } else if (ops.some((o) => o.needsApproval) || readinessRaw === "DESIGN_READY") {
    readinessStatus = "PENDING_APPROVAL";
    readinessLabelFa = "در انتظار تأیید فنی CNC";
  } else if (ops.length > 0) {
    readinessStatus = "READY";
    readinessLabelFa = "آماده ماشین‌کاری";
  }

  // ۵. لبه‌های نوار PVC
  const edgeLabels: string[] = [];
  if (piece.edges?.top) edgeLabels.push(`بالا: ${piece.edges.top === true ? "دارد" : piece.edges.top}`);
  if (piece.edges?.bottom) edgeLabels.push(`پایین: ${piece.edges.bottom === true ? "دارد" : piece.edges.bottom}`);
  if (piece.edges?.right) edgeLabels.push(`راست: ${piece.edges.right === true ? "دارد" : piece.edges.right}`);
  if (piece.edges?.left) edgeLabels.push(`چپ: ${piece.edges.left === true ? "دارد" : piece.edges.left}`);

  // ۶. مسیر قطعه (قبل و بعد از CNC)
  const normRoute = (piece.fullRoute ?? [])
    .map((s) => normalizeWorkshopStationCode(s))
    .filter(Boolean);
  const cncIdx = normRoute.indexOf("CNC");
  const previousStationFa = cncIdx > 0 ? stationShortFa(normRoute[cncIdx - 1]!) : null;
  const nextStationFa =
    cncIdx >= 0 && cncIdx < normRoute.length - 1 ? stationShortFa(normRoute[cncIdx + 1]!) : null;
  const routeLabels = normRoute.map((code) => stationShortFa(code));

  return {
    whyInCnc: specificReasons,
    ops,
    workFaceFa,
    grainFa,
    rotationFa,
    partRoleFa,
    templateLabel,
    readinessStatus,
    readinessLabelFa,
    hardwareDetails,
    facadeDetails,
    studioMetaDetails,
    edgeLabels,
    routeLabels,
    previousStationFa,
    nextStationFa,
    cncStepInstructions,
  };
}

export interface OrderCncSummary {
  cncPiecesCount: number;
  totalOrderPieces: number;
  totalOpsCount: number;
  untouchedCount: number;
  doneCount: number;
  defectCount: number;
  aggregatedReasons: string[];
  previousStationFa: string | null;
  nextStationFa: string | null;
}

export function buildOrderCncSummary(
  pieces: CncPieceInput[],
  options: {
    completed?: Record<string, { isCut?: boolean }>;
    defective?: Record<string, PieceDefectInfo>;
    totalOrderPieces?: number;
    orderRoute?: string[];
  } = {},
): OrderCncSummary {
  let untouchedCount = 0;
  let doneCount = 0;
  let defectCount = 0;
  let totalOpsCount = 0;
  const reasonsCounter = new Map<string, number>();

  for (const p of pieces) {
    const visual = resolvePieceWorkVisualState({
      stationCode: "CNC",
      isMarkedDone: Boolean(options.completed?.[p.id]?.isCut),
      localDefect: options.defective?.[p.id],
      status: p.status,
      disposition: p.disposition,
      defectReason: p.defectReason,
      completedStations: p.completedStations,
      isCut: p.isCut,
      isEdged: p.isEdged,
      isCncDone: p.isCncDone,
      isAssembled: p.isAssembled,
    });
    if (visual === "DEFECT") defectCount += 1;
    else if (visual === "DONE") doneCount += 1;
    else untouchedCount += 1;

    const info = buildDetailedCncPieceInfo(p);
    totalOpsCount += info.ops.length;
    for (const reason of info.whyInCnc) {
      reasonsCounter.set(reason, (reasonsCounter.get(reason) ?? 0) + 1);
    }
  }

  const aggregatedReasons = Array.from(reasonsCounter.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([reason]) => reason);

  const normRoute = (options.orderRoute ?? [])
    .map((s) => normalizeWorkshopStationCode(s))
    .filter(Boolean);
  const cncIdx = normRoute.indexOf("CNC");

  return {
    cncPiecesCount: pieces.length,
    totalOrderPieces: Math.max(pieces.length, options.totalOrderPieces ?? pieces.length),
    totalOpsCount,
    untouchedCount,
    doneCount,
    defectCount,
    aggregatedReasons,
    previousStationFa: cncIdx > 0 ? stationShortFa(normRoute[cncIdx - 1]!) : null,
    nextStationFa:
      cncIdx >= 0 && cncIdx < normRoute.length - 1 ? stationShortFa(normRoute[cncIdx + 1]!) : null,
  };
}
