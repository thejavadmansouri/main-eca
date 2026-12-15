"use client";

/**
 * گام دوم سفارش جدید — تجربهٔ فروشندهٔ درب کابینت.
 *
 * فهرست ردیف‌های درب کنار پیش‌نمای زندهٔ یک لنگه. هر ردیف یک نمونهٔ مستقل
 * طرح با تیراژ خودش است و در همان customUnits ذخیره می‌شود تا مسیر
 * تولید/لیست برش/DXF/برگهٔ عملیات/اپراتور بدون تغییر کار کند.
 *
 * سفارش‌های قدیمی چندمحصولی از مسیر قبلی (Step2SmartProductConfigurator)
 * خوانده می‌شوند؛ این جزء فقط تجربهٔ سفارش جدید است.
 */

import * as React from "react";
import {
  ArrowRight,
  Copy,
  DoorOpen,
  Layers,
  Pencil,
  Plus,
  Ruler,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setInstanceRun } from "@/lib/design-library/apply";
import {
  CABINET_DOOR_TEMPLATE_CODES,
  buildDoorRowBuild,
  cabinetDoorDefaults,
  cloneDoorRow,
  companionToPart,
  doorRowSummary,
  grooveMetrics,
  groupDoorRows,
  materializeDoorRow,
  newInstanceId,
  rowNeedsCnc,
  type CompanionSpec,
  type DoorRowState,
  type DoorRowView,
} from "@/lib/design-library/door-row";
import { getTemplate, listTemplates } from "@/lib/design-library/templates";
import type { DesignBuild, ParamValue } from "@/lib/design-library/types";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ChipSelect, NumberField, QtyStepper, SliderField } from "./door-controls";
import { DoorLeafPreview, REGION_LABELS, type DoorPreviewMode, type DoorRegion } from "./door-leaf-preview";
import { STANDARD_CABINET_DOOR_REF } from "./design-preview";
import { PlusChoobDoorGallery } from "./door-catalog-photo";
import { RalColorSection, type ColorAssignmentMode } from "./ral-color-section";
import { getPlusChoobDoorByCode, type PlusChoobDoorEntry } from "@/lib/plus-choob-catalog";
import type { CustomPartItem, TechnicalReadinessStatus } from "./step2-smart-product-configurator";

type ParamSetter = (key: string, value: ParamValue) => void;

function ReadinessBadge({ build }: { build: DesignBuild }) {
  const r = build.readiness;
  if (r.design === "BLOCKED") {
    return <Badge variant="outline" className="border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-300">طراحی مسدود</Badge>;
  }
  if (r.production === "PRODUCTION_READY") {
    return <Badge variant="outline" className="border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">آماده تولید</Badge>;
  }
  return <Badge variant="outline" className="border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300">در انتظار تأیید فنی</Badge>;
}

function GroupTitle({ title, where, station }: { title: string; where: string; station?: string }) {
  return (
    <div className="mb-2 border-b pb-1.5">
      <h4 className="text-xs font-black text-foreground">{title}</h4>
      <p className="text-[10px] text-muted-foreground">
        {where}
        {station ? ` · ایستگاه: ${station}` : ""}
      </p>
    </div>
  );
}

export interface CabinetDoorStep2Props {
  customUnits: CustomPartItem[];
  setCustomUnits: (update: CustomPartItem[] | ((prev: CustomPartItem[]) => CustomPartItem[])) => void;
  technicalReadinessStatus: TechnicalReadinessStatus;
  setTechnicalReadinessStatus: (status: TechnicalReadinessStatus) => void;
  doorMaterial: string;
  hardwareScope?: "WORKSHOP" | "ON_SITE" | "INSTALLER" | "NONE";
  onOpenLegacy?: () => void;
  hideReadinessSelector?: boolean;
}

export function CabinetDoorStep2({
  customUnits,
  setCustomUnits,
  technicalReadinessStatus,
  setTechnicalReadinessStatus,
  doorMaterial,
  hardwareScope = "WORKSHOP",
  onOpenLegacy,
  hideReadinessSelector = false,
}: CabinetDoorStep2Props) {
  const hideHardware = hardwareScope === "NONE";
  // ردیف‌های درب از قطعات ذخیره‌شده بازخوانی می‌شوند (پیش‌نویس/سفارش)
  const rows = React.useMemo(() => groupDoorRows(customUnits), [customUnits]);
  const doorRows = rows.filter((r) => (CABINET_DOOR_TEMPLATE_CODES as readonly string[]).includes(r.templateCode));
  const companionDesignRows = rows.filter((r) => !(CABINET_DOOR_TEMPLATE_CODES as readonly string[]).includes(r.templateCode));
  const companionParts = customUnits.filter((p) => p.designInstanceId && !p.design && p.partCategory === "ACCESSORY");
  const totalLeaves = doorRows.reduce((sum, r) => sum + r.count, 0);

  // ویرایشگر ردیف (جدید یا موجود) — پیش‌نمایش محلی زنده، ثبت تجمیعی
  const [editor, setEditor] = React.useState<DoorRowState | null>(null);
  const [isEditingRow, setIsEditingRow] = React.useState<boolean>(false);
  const [region, setRegion] = React.useState<DoorRegion | null>(null);
  const [previewMode, setPreviewMode] = React.useState<DoorPreviewMode>("CUSTOMER");
  const commitTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRowRef = React.useRef<DoorRowState | null>(null);

  const editorBuild = React.useMemo(() => (editor ? buildDoorRowBuild(editor) : null), [editor]);

  const commitRow = React.useCallback(
    (row: DoorRowState) => {
      const materialized = materializeDoorRow(row);
      if (!materialized) return;
      const trimmedDoorMat = doorMaterial?.trim();
      const hasExplicitSample = Boolean(String(row.params.realSampleCode ?? "").trim());
      const doorModelCode = typeof row.params.doorModelCode === "string" ? row.params.doorModelCode.trim() : "";
      const ralCode = typeof row.params.ralCode === "string" ? row.params.ralCode.trim() : "";
      const ralNameFa = typeof row.params.ralNameFa === "string" ? row.params.ralNameFa.trim() : "";
      const colorAssignMode =
        typeof row.params.colorAssignMode === "string"
          ? (row.params.colorAssignMode as ColorAssignmentMode)
          : ralCode
            ? "RAL"
            : "UNASSIGNED";
      const notesBits = [
        doorModelCode ? `مدل پلاس چوب: ${doorModelCode}` : "",
        ralCode ? `رنگ: ${ralCode}${ralNameFa ? ` (${ralNameFa})` : ""}` : "",
      ].filter(Boolean);

      const mapped: CustomPartItem[] = materialized.parts.map((p) => {
        const isGenericMdf = !p.material || /^MDF-\d+(?:-COL\d+)?-RAW$/i.test(p.material);
        const shouldApplyPropMaterial = Boolean(
          trimmedDoorMat &&
            !hasExplicitSample &&
            p.partType !== "GLASS" &&
            p.partCategory !== "GLASS" &&
            p.partCategory !== "ACCESSORY" &&
            isGenericMdf,
        );
        const isFrontPart = p.partCategory !== "GLASS" && p.partCategory !== "ACCESSORY";
        return {
          ...p,
          ...(shouldApplyPropMaterial
            ? { material: trimmedDoorMat, rawMaterial: trimmedDoorMat }
            : {}),
          ...(isFrontPart && doorModelCode ? { doorModelCode, isCnc: true } : {}),
          ...(isFrontPart && ralCode ? { ralCode, ralNameFa: ralNameFa || undefined, colorAssignMode } : {}),
          ...(isFrontPart && !ralCode && row.params.colorAssignMode === "UNASSIGNED"
            ? { colorAssignMode: "UNASSIGNED" as ColorAssignmentMode }
            : {}),
          ...(isFrontPart && notesBits.length > 0 ? { notes: notesBits.join(" · ") } : {}),
          section: "DOOR",
        };
      });
      setCustomUnits((prev) => [...prev.filter((p) => p.designInstanceId !== row.instanceId), ...mapped]);
    },
    [setCustomUnits, doorMaterial],
  );

  const commitRowRef = React.useRef(commitRow);
  commitRowRef.current = commitRow;

  /** ثبت تجمیعی: حین کشیدن/تایپ، پیش‌نمایش محلی فوراً به‌روز می‌شود ولی نوشتن در لیست سفارش با تأخیر است */
  const scheduleCommit = React.useCallback(
    (row: DoorRowState) => {
      if (commitTimer.current) clearTimeout(commitTimer.current);
      pendingRowRef.current = row;
      commitTimer.current = setTimeout(() => {
        commitTimer.current = null;
        pendingRowRef.current = null;
        commitRowRef.current(row);
      }, 450);
    },
    [],
  );

  const flushCommit = React.useCallback(() => {
    const pending = pendingRowRef.current;
    if (commitTimer.current) {
      clearTimeout(commitTimer.current);
      commitTimer.current = null;
    }
    pendingRowRef.current = null;
    const target = pending ?? editor;
    if (target) commitRowRef.current(target);
  }, [editor]);

  React.useEffect(
    () => () => {
      if (commitTimer.current || pendingRowRef.current) {
        if (commitTimer.current) {
          clearTimeout(commitTimer.current);
          commitTimer.current = null;
        }
        const pending = pendingRowRef.current;
        pendingRowRef.current = null;
        if (pending) commitRowRef.current(pending);
      }
    },
    [],
  );

  const setParamsBatch = React.useCallback(
    (patch: Record<string, ParamValue>, markCustom = true) => {
      setEditor((prev) => {
        if (!prev) return prev;
        const next: DoorRowState = {
          ...prev,
          params: { ...prev.params, ...patch },
          mode: markCustom ? "CUSTOM" : prev.mode,
        };
        scheduleCommit(next);
        return next;
      });
    },
    [scheduleCommit],
  );

  const [pendingRal, setPendingRal] = React.useState<{
    mode: ColorAssignmentMode;
    ralCode: string;
    ralNameFa: string;
    hex: string;
  }>({ mode: "UNASSIGNED", ralCode: "", ralNameFa: "", hex: "" });

  const listRalValue = (() => {
    if (doorRows.length === 0) return pendingRal;
    for (const row of doorRows) {
      const ralCode = typeof row.params.ralCode === "string" ? row.params.ralCode.trim() : "";
      const mode =
        typeof row.params.colorAssignMode === "string"
          ? (row.params.colorAssignMode as ColorAssignmentMode)
          : ralCode
            ? "RAL"
            : "UNASSIGNED";
      if (ralCode && mode !== "UNASSIGNED") {
        return {
          mode,
          ralCode,
          ralNameFa: typeof row.params.ralNameFa === "string" ? row.params.ralNameFa : "",
          hex: typeof row.params.displayColor === "string" ? row.params.displayColor : "",
        };
      }
    }
    return { mode: "UNASSIGNED" as ColorAssignmentMode, ralCode: "", ralNameFa: "", hex: "" };
  })();

  function applyListRalChange(nextRal: {
    mode: ColorAssignmentMode;
    ralCode: string;
    ralNameFa: string;
    hex: string;
  }) {
    setPendingRal(nextRal);
    if (doorRows.length === 0) return;
    const isAssigned = nextRal.mode !== "UNASSIGNED" && Boolean(nextRal.ralCode.trim());
    const doorInstanceIds = new Set(doorRows.map((r) => r.instanceId));
    setCustomUnits((prev) =>
      prev.map((part) => {
        if (!part.designInstanceId || !doorInstanceIds.has(part.designInstanceId)) return part;
        if (part.partType === "GLASS" || part.partCategory === "GLASS" || part.partCategory === "ACCESSORY") {
          return part;
        }
        const notesParts = String(part.notes || "")
          .split("·")
          .map((s) => s.trim())
          .filter((s) => s && !s.startsWith("رنگ:"));
        if (isAssigned) {
          notesParts.push(
            `رنگ: ${nextRal.ralCode}${nextRal.ralNameFa ? ` (${nextRal.ralNameFa})` : ""}`,
          );
        }
        const nextNotes = notesParts.length > 0 ? notesParts.join(" · ") : undefined;
        const nextDesign = part.design
          ? {
              ...part.design,
              params: {
                ...part.design.params,
                ralCode: isAssigned ? nextRal.ralCode : "",
                ralNameFa: isAssigned ? nextRal.ralNameFa : "",
                colorAssignMode: nextRal.mode,
                ...(isAssigned && nextRal.hex ? { displayColor: nextRal.hex } : {}),
              },
            }
          : undefined;
        const nextSnap = part.designSnapshot
          ? {
              ...part.designSnapshot,
              params: {
                ...part.designSnapshot.params,
                ralCode: isAssigned ? nextRal.ralCode : "",
                ralNameFa: isAssigned ? nextRal.ralNameFa : "",
                colorAssignMode: nextRal.mode,
                ...(isAssigned && nextRal.hex ? { displayColor: nextRal.hex } : {}),
              },
              material: {
                ...part.designSnapshot.material,
                ...(isAssigned && nextRal.hex ? { displayColor: nextRal.hex } : {}),
              },
            }
          : undefined;
        return {
          ...part,
          ralCode: isAssigned ? nextRal.ralCode : undefined,
          ralNameFa: isAssigned && nextRal.ralNameFa ? nextRal.ralNameFa : undefined,
          colorAssignMode: nextRal.mode,
          notes: nextNotes,
          ...(nextDesign ? { design: nextDesign } : {}),
          ...(nextSnap ? { designSnapshot: nextSnap } : {}),
        };
      }),
    );
  }

  function openPlusChoobDoorRow(door: PlusChoobDoorEntry) {
    if (pendingRowRef.current) flushCommit();
    const tpl = getTemplate(door.kardoTemplateCode);
    const defaultThickness = door.thicknessesMm[0] ?? 18;
    const base = cabinetDoorDefaults(400, 716, defaultThickness);
    const hasAssignedRal = listRalValue.mode !== "UNASSIGNED" && Boolean(listRalValue.ralCode);
    const params: Record<string, ParamValue> = {
      ...(tpl?.defaults ?? {}),
      ...base,
      ...door.kardoTemplateParams,
      doorModelCode: door.code,
      thickness: defaultThickness,
      displayColor: hasAssignedRal && listRalValue.hex ? listRalValue.hex : door.defaultColorHex,
      ...(hasAssignedRal
        ? {
            ralCode: listRalValue.ralCode,
            ralNameFa: listRalValue.ralNameFa,
            colorAssignMode: listRalValue.mode,
          }
        : {}),
      leaves: 1,
    };
    const row: DoorRowState = {
      instanceId: newInstanceId(),
      templateCode: door.kardoTemplateCode,
      mode: "READY",
      name: `درب پلاس چوب ${door.code}`,
      count: 1,
      params,
    };
    setRegion(null);
    setIsEditingRow(false);
    setEditor(row);
    commitRow(row);
  }
  const setParam: ParamSetter = React.useCallback(
    (key, value) => {
      setEditor((prev) => {
        if (!prev) return prev;
        const next: DoorRowState = {
          ...prev,
          params: { ...prev.params, [key]: value },
          mode: key === "rowMode" ? prev.mode : "CUSTOM",
        };
        scheduleCommit(next);
        return next;
      });
    },
    [scheduleCommit],
  );

  const setCount = React.useCallback(
    (count: number) => {
      setEditor((prev) => {
        if (!prev) return prev;
        const next = { ...prev, count: Math.max(1, Math.round(count)) };
        scheduleCommit(next);
        return next;
      });
    },
    [scheduleCommit],
  );

  function openNewRow(templateCode: string, dims?: { width: number; height: number; thickness: number }) {
    if (pendingRowRef.current) flushCommit();
    const tpl = getTemplate(templateCode);
    const base = cabinetDoorDefaults(dims?.width, dims?.height, dims?.thickness);
    const hasAssignedRal = listRalValue.mode !== "UNASSIGNED" && Boolean(listRalValue.ralCode);
    const params: Record<string, ParamValue> = {
      ...(tpl?.defaults ?? {}),
      ...base,
      ...(hasAssignedRal
        ? {
            ralCode: listRalValue.ralCode,
            ralNameFa: listRalValue.ralNameFa,
            colorAssignMode: listRalValue.mode,
            ...(listRalValue.hex ? { displayColor: listRalValue.hex } : {}),
          }
        : {}),
      leaves: 1,
    };
    const row: DoorRowState = {
      instanceId: newInstanceId(),
      templateCode,
      mode: "READY",
      name: tpl?.nameFa ?? "درب کابینت",
      count: 1,
      params,
    };
    setRegion(null);
    setIsEditingRow(false);
    setEditor(row);
    commitRow(row);
  }

  function openEditRow(row: DoorRowView) {
    if (pendingRowRef.current) flushCommit();
    setRegion(null);
    setIsEditingRow(true);
    setEditor({ instanceId: row.instanceId, templateCode: row.templateCode, mode: row.mode, name: row.name, count: row.count, params: { ...row.params } });
  }

  function closeEditor() {
    flushCommit();
    setEditor(null);
    setIsEditingRow(false);
    setRegion(null);
  }

  function duplicateRow(row: DoorRowState) {
    flushCommit();
    const clone = cloneDoorRow(row);
    setIsEditingRow(false);
    setEditor(clone);
    commitRow(clone);
  }

  function deleteRow(instanceId: string) {
    if (pendingRowRef.current?.instanceId === instanceId) {
      if (commitTimer.current) {
        clearTimeout(commitTimer.current);
        commitTimer.current = null;
      }
      pendingRowRef.current = null;
    }
    setCustomUnits((prev) => prev.filter((p) => p.designInstanceId !== instanceId));
    if (editor?.instanceId === instanceId) {
      setEditor(null);
      setIsEditingRow(false);
    }
  }

  function changeListCount(instanceId: string, count: number) {
    setCustomUnits((prev) => setInstanceRun(prev, instanceId, count));
  }

  // ───────────────────────── فرم افزودن سریع ─────────────────────────
  const [quickWidth, setQuickWidth] = React.useState(400);
  const [quickHeight, setQuickHeight] = React.useState(716);
  const [quickThickness, setQuickThickness] = React.useState(18);
  const [quickCount, setQuickCount] = React.useState(1);

  function quickAdd() {
    const hasAssignedRal = listRalValue.mode !== "UNASSIGNED" && Boolean(listRalValue.ralCode);
    const base = cabinetDoorDefaults(quickWidth, quickHeight, quickThickness);
    const row: DoorRowState = {
      instanceId: newInstanceId(),
      templateCode: "KD-DOOR-FLAT",
      mode: "READY",
      name: `درب تخت ${quickWidth}×${quickHeight}`,
      count: quickCount,
      params: {
        ...base,
        ...(hasAssignedRal
          ? {
              ralCode: listRalValue.ralCode,
              ralNameFa: listRalValue.ralNameFa,
              colorAssignMode: listRalValue.mode,
              ...(listRalValue.hex ? { displayColor: listRalValue.hex } : {}),
            }
          : {}),
      },
    };
    commitRow(row);
    setQuickCount(1);
  }

  // ───────────────────────── اجزای همراه ─────────────────────────
  const [companion, setCompanion] = React.useState<CompanionSpec>({
    kind: "CROWN",
    name: "تاج سراسری",
    cutLengthMm: 2400,
    widthMm: 80,
    thicknessMm: 18,
    count: 1,
    material: doorMaterial || "MDF-18",
    shared: true,
  });

  function addCompanion() {
    const part = companionToPart(
      { ...companion, material: doorMaterial?.trim() || companion.material || "MDF-18" },
      newInstanceId("comp"),
    );
    setCustomUnits((prev) => [...prev, { ...part, section: "DOOR" } as CustomPartItem]);
  }

  const readyTemplates = React.useMemo(
    () => listTemplates().filter((t) => (CABINET_DOOR_TEMPLATE_CODES as readonly string[]).includes(t.code)),
    [],
  );

  // ═════════════════════════ نمای ویرایشگر ═════════════════════════
  if (editor && editorBuild) {
    const p = editor.params;
    const num = (key: string, fallback = 0) => Number(p[key] ?? fallback);
    const str = (key: string, fallback = "") => String(p[key] ?? fallback);
    const bool = (key: string) => p[key] === true;
    const framed = ["SHAKER", "DOUBLE_FRAME", "GLASS", "LOUVER_SLAT", "SHAKER_CNC"].includes(editorBuild.style);
    const glass = editorBuild.parts.some((x) => x.category === "GLASS");
    const gm = editorBuild.readiness.issues;
    const show = (group: DoorRegion | "SHAPE" | "SURFACE" | "DECOR" | "DIM") =>
      region == null ||
      (group === "DIM") ||
      (group === "SHAPE" && (region === "EDGE" || region === "FRAME")) ||
      (group === "SURFACE" && (region === "FRAME" || region === "PANEL" || region === "EDGE")) ||
      (group === "DECOR" && region === "FRAME") ||
      (group === region);

    return (
      <div className="space-y-4 animate-in fade-in-50 duration-200">
        {/* هدر ویرایشگر */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={closeEditor}>
              <ArrowRight className="size-4" />
              بازگشت به فهرست
            </Button>
            <div>
              <h3 className="text-sm font-black">{editor.name}</h3>
              <p className="font-mono text-[10px] text-muted-foreground" dir="ltr">
                {editorBuild.templateCode} · v{editorBuild.templateVersion} · {editor.instanceId.slice(0, 12)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ReadinessBadge build={editorBuild} />
            {rowNeedsCnc({ build: editorBuild }) ? (
              <Badge variant="outline" className="border-sky-500/50 bg-sky-500/10 text-sky-700 dark:text-sky-300">نیازمند CNC</Badge>
            ) : (
              <Badge variant="outline">بدون CNC</Badge>
            )}
            <Button type="button" variant="outline" size="sm" onClick={() => duplicateRow(editor)}>
              <Copy className="size-3.5" />
              ساخت مشابه
            </Button>
            <Button type="button" size="sm" onClick={closeEditor} className="bg-violet-600 hover:bg-violet-700">
              {isEditingRow ? <Pencil className="size-3.5" /> : <Plus className="size-3.5" />}
              {isEditingRow ? "ذخیره تغییرات ردیف" : "افزودن ردیف"}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          {/* تصویر بزرگ و ثابت — دسکتاپ سمت چپ، موبایل بالا و در دسترس */}
          <div className="order-first lg:order-last">
            <div className="lg:sticky lg:top-4 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex rounded-lg border p-0.5">
                  {(["CUSTOMER", "DIMENSIONED"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPreviewMode(m)}
                      className={cn(
                        "rounded-md px-3 py-1.5 text-[11px] font-bold transition-colors",
                        previewMode === m ? "bg-violet-600 text-white" : "text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {m === "CUSTOMER" ? "نمای مشتری" : "نمای اندازه‌دار"}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[11px] text-muted-foreground" dir="ltr">
                  {Math.round(editorBuild.geometry.widthMm)} × {Math.round(editorBuild.geometry.heightMm)} × {num("thickness", 18)} mm
                </span>
              </div>
              <DoorLeafPreview
                build={editorBuild}
                mode={previewMode}
                selectedRegion={region}
                onSelectRegion={setRegion}
                className="max-h-[520px]"
              />
              <p className="text-[10px] text-muted-foreground">
                روی قاب، شیار، شیشه یا لبه بزنید تا فقط مشخصات همان ناحیه باز شود و مقطع جانبی نمایش داده شود.
              </p>
              {/* خلاصهٔ زندهٔ ردیف */}
              <div className="rounded-lg border bg-muted/20 p-2 text-[11px]">
                <span className="font-bold">{editor.name}:</span> {doorRowSummary({ count: editor.count, build: editorBuild })}
              </div>
              {gm.length ? (
                <ul className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-[10px]">
                  {gm.slice(0, 5).map((issue, i) => (
                    <li key={i} className={cn("flex items-start gap-1", issue.severity === "blocker" ? "text-red-700 dark:text-red-300" : "text-amber-700 dark:text-amber-300")}>
                      <ShieldAlert className="mt-0.5 size-3 shrink-0" />
                      {issue.label}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>

          {/* تنظیمات — دسکتاپ سمت راست، موبایل زیر تصویر */}
          <div className="space-y-4">
            {/* دو انتخاب روشن */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setEditor((prev) => {
                  if (!prev) return prev;
                  const params = { ...prev.params };
                  delete params.rowMode;
                  const next = { ...prev, mode: "READY" as const, params };
                  scheduleCommit(next);
                  return next;
                })}
                className={cn(
                  "rounded-xl border-2 p-3 text-start transition-colors",
                  editor.mode === "READY" ? "border-violet-600 bg-violet-500/10" : "border-border hover:bg-muted",
                )}
              >
                <span className="flex items-center gap-1.5 text-xs font-black"><Sparkles className="size-3.5" /> طرح آماده</span>
                <span className="mt-1 block text-[10px] text-muted-foreground">از کتابخانه، با عکس یک لنگه و کد مدل</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditor((prev) => {
                    if (!prev) return prev;
                    const next: DoorRowState = {
                      ...prev,
                      mode: "CUSTOM",
                      params: { ...prev.params, rowMode: "CUSTOM" },
                    };
                    scheduleCommit(next);
                    return next;
                  });
                }}
                className={cn(
                  "rounded-xl border-2 p-3 text-start transition-colors",
                  editor.mode === "CUSTOM" ? "border-violet-600 bg-violet-500/10" : "border-border hover:bg-muted",
                )}
              >
                <span className="flex items-center gap-1.5 text-xs font-black"><Pencil className="size-3.5" /> طرح سفارشی</span>
                <span className="mt-1 block text-[10px] text-muted-foreground">ویرایش هندسه؛ نسخهٔ اصلی الگو تغییر نمی‌کند</span>
              </button>
            </div>

            {editor.mode === "READY" ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {readyTemplates.map((t) => {
                  const cardBuild = buildDoorRowBuild({ templateCode: t.code, params: cabinetDoorDefaults() });
                  return (
                    <button
                      key={t.code}
                      type="button"
                      onClick={() => {
                        const nextRow: DoorRowState = {
                          ...editor,
                          templateCode: t.code,
                          name: t.nameFa,
                          params: {
                            ...(getTemplate(t.code)?.defaults ?? {}),
                            ...cabinetDoorDefaults(num("width", 400), num("height", 716), num("thickness", 18)),
                            leaves: 1,
                          },
                        };
                        setEditor(nextRow);
                        scheduleCommit(nextRow);
                      }}
                      className={cn(
                        "rounded-lg border-2 p-1.5 text-center transition-colors",
                        editor.templateCode === t.code ? "border-violet-600 bg-violet-500/10" : "border-border hover:bg-muted",
                      )}
                    >
                      {cardBuild ? (
                        <DoorLeafPreview build={cardBuild} mode="CUSTOMER" showCrossSection={false} referenceSize={STANDARD_CABINET_DOOR_REF} className="pointer-events-none [&_svg]:max-h-24" />
                      ) : null}
                      <span className="mt-1 block truncate text-[10px] font-bold">{t.nameFa}</span>
                      <span className="block font-mono text-[8px] text-muted-foreground" dir="ltr">{t.code}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {/* نام و تعداد */}
            <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
              <div className="min-w-40 flex-1 space-y-1">
                <label className="text-[11px] font-bold" htmlFor="door-row-name">نام ردیف (روی لیبل و برگهٔ ساخت)</label>
                <Input id="door-row-name" value={editor.name} onChange={(e) => { const next = { ...editor, name: e.target.value }; setEditor(next); scheduleCommit(next); }} className="h-9 text-sm" />
              </div>
              <div className="space-y-1">
                <span className="block text-[11px] font-bold">تعداد لنگه</span>
                <QtyStepper value={editor.count} onChange={setCount} label="لنگه" />
              </div>
            </div>

            {/* فیلتر ناحیه */}
            {editor.mode === "CUSTOM" ? (
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setRegion(null)} className={cn("rounded-full border px-2.5 py-1 text-[10px] font-bold", region == null ? "border-violet-600 bg-violet-600 text-white" : "bg-background hover:bg-muted")}>همهٔ مشخصات</button>
                {(Object.keys(REGION_LABELS) as DoorRegion[])
                  .filter((r) => !(hideHardware && r === "HARDWARE"))
                  .map((r) => (
                  <button key={r} type="button" onClick={() => setRegion(region === r ? null : r)} className={cn("rounded-full border px-2.5 py-1 text-[10px] font-bold", region === r ? "border-violet-600 bg-violet-600 text-white" : "bg-background hover:bg-muted")}>
                    {REGION_LABELS[r]}
                  </button>
                ))}
              </div>
            ) : null}

            {/* ابعاد — همیشه */}
            <section className="rounded-xl border bg-card p-3">
              <GroupTitle title="ابعاد نهایی لنگه" where="روی خود لنگه دیده می‌شود؛ واحد میلی‌متر ثابت است" station="برش" />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <SliderField label="عرض نهایی" value={num("width", 400)} onChange={(v) => setParam("width", v)} min={100} max={1200} step={5} axisLabel="محور افقی" />
                <SliderField label="ارتفاع نهایی" value={num("height", 716)} onChange={(v) => setParam("height", v)} min={100} max={2800} step={5} axisLabel="«طول» در کارگاه = همین محور" />
                <NumberField label="ضخامت" value={num("thickness", 18)} onChange={(v) => setParam("thickness", v)} min={8} max={60} step={1} />
              </div>
              {(() => {
                const activePlusDoor = getPlusChoobDoorByCode(str("doorModelCode"));
                if (!activePlusDoor) return null;
                return (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/30 bg-sky-500/5 px-2.5 py-2">
                    <div className="flex items-center gap-2 text-[11px]">
                      <Badge className="bg-slate-900 text-white font-mono text-[10px]">
                        <bdi dir="ltr">{activePlusDoor.code}</bdi>
                      </Badge>
                      <span className="font-bold text-foreground">ضخامت‌های استاندارد این مدل:</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activePlusDoor.thicknessesMm.map((mm) => (
                        <button
                          key={mm}
                          type="button"
                          onClick={() => setParam("thickness", mm)}
                          className={cn(
                            "rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold transition-colors",
                            num("thickness", 18) === mm
                              ? "border-violet-600 bg-violet-600 text-white"
                              : "border-border bg-background hover:bg-muted",
                          )}
                        >
                          {toFa(mm)} mm
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}
              <p className="mt-2 text-[10px] text-muted-foreground">
                اندازهٔ خام (با allowance برش/فارسی‌بر) جداگانه در لیست برش و برگهٔ اپراتور برش می‌آید. طول برش لبه/تاج/پاخور در «اجزای همراه» مستقل است.
              </p>
            </section>

            {/* کد رنگ استاندارد و پالت RAL Classic */}
            {show("SURFACE") ? (
              <RalColorSection
                compact
                value={{
                  mode: (str("colorAssignMode", "") as ColorAssignmentMode) || (str("ralCode") ? "RAL" : "UNASSIGNED"),
                  ralCode: str("ralCode"),
                  ralNameFa: str("ralNameFa"),
                  hex: str("displayColor"),
                }}
                onSelectRal={(entry) => {
                  setParamsBatch({
                    ralCode: entry.ralCode,
                    ralNameFa: entry.nameFa,
                    colorAssignMode: entry.system ?? "RAL",
                    displayColor: entry.hex,
                  });
                }}
                onSelectCustom={(code, hex, nameFa) => {
                  setParamsBatch({
                    ralCode: code,
                    ralNameFa: nameFa || code,
                    colorAssignMode: "CUSTOM",
                    displayColor: hex,
                  });
                }}
                onDeferColor={() => {
                  setParamsBatch({
                    ralCode: "",
                    ralNameFa: "",
                    colorAssignMode: "UNASSIGNED",
                  });
                }}
              />
            ) : null}

            {editor.mode === "CUSTOM" ? (
              <>
                {/* شکل لنگه */}
                {show("SHAPE") ? (
                  <section className="rounded-xl border bg-card p-3">
                    <GroupTitle title="شکل لنگه" where="دوربری و گوشه‌ها روی نمای مشتری و اندازه‌دار" station="CNC / برش" />
                    <div className="space-y-3">
                      <SliderField label="شعاع گردی گوشه" value={num("cornerRadius")} onChange={(v) => setParam("cornerRadius", v)} min={0} max={200} step={5} hint="۰ = چهارگوش تیز. مستقل از قوس تاج و کِرو." />
                      <div className="flex items-center justify-between rounded-lg border p-2">
                        <div>
                          <span className="text-[11px] font-bold">کِرو (انحنای سطح لنگه)</span>
                          <p className="text-[10px] text-muted-foreground">انحنای خود سطح، نه گوشه و نه قوس بالا. تا تأیید مشخصات ساخت وارد صف تولید نمی‌شود.</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={bool("surfaceCurved")}
                          onClick={() => setParam("surfaceCurved", !bool("surfaceCurved"))}
                          className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", bool("surfaceCurved") ? "bg-amber-500" : "bg-muted")}
                        >
                          <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", bool("surfaceCurved") ? "start-5.5" : "start-0.5")} />
                        </button>
                      </div>
                      {bool("surfaceCurved") ? (
                        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                          ⚠ نیازمند بررسی فنی: شعاع انحنا، روش شکل‌دهی و ابزار باید توسط مسئول فنی تأیید شود.
                        </p>
                      ) : null}
                      <SliderField label="ارتفاع قوس تاج" value={num("crownRise")} onChange={(v) => setParam("crownRise", v)} min={0} max={300} step={5} hint="۰ = بدون قوس. قوس بالای درب، جدا از گردی گوشه." />
                      {num("crownRise") > 0 ? (
                        <ChipSelect
                          label="نوع قوس تاج"
                          value={str("crownMode", "INTERNAL") as "INTERNAL" | "OUTLINE"}
                          onChange={(v) => setParam("crownMode", v)}
                          options={[
                            { value: "INTERNAL", label: "قوس تزئینی داخلی" },
                            { value: "OUTLINE", label: "دوربری بیرونی" },
                          ]}
                        />
                      ) : null}
                    </div>
                  </section>
                ) : null}

                {/* قاب */}
                {framed && show("FRAME") ? (
                  <section className="rounded-xl border bg-card p-3">
                    <GroupTitle title="پهنای چهار طرف قاب (مستقل)" where="اعضای قاب در لیست قطعات جدا هستند؛ شیشه/پنل داخل آن" station="برش / مونتاژ" />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <SliderField label="قاب چپ" value={num("borderLeft", 60)} onChange={(v) => setParam("borderLeft", v)} min={20} max={200} step={5} />
                      <SliderField label="قاب راست" value={num("borderRight", 60)} onChange={(v) => setParam("borderRight", v)} min={20} max={200} step={5} />
                      <SliderField label="قاب بالا" value={num("borderTop", 60)} onChange={(v) => setParam("borderTop", v)} min={20} max={200} step={5} />
                      <SliderField label="قاب پایین" value={num("borderBottom", 60)} onChange={(v) => setParam("borderBottom", v)} min={20} max={200} step={5} />
                    </div>
                  </section>
                ) : null}

                {/* شیار */}
                {show("GROOVE") ? (
                  <section className="rounded-xl border bg-card p-3">
                    <GroupTitle title="خطوط و شیارها" where="روی پنل یا ستون قاب؛ خطوط اندازه در نمای اندازه‌دار" station="CNC" />
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold">تعداد شیار</span>
                        <QtyStepper value={num("grooveCount")} onChange={(v) => setParam("grooveCount", v)} min={0} max={24} label="شیار" compact />
                      </div>
                      {num("grooveCount") > 0 ? (
                        <>
                          <ChipSelect
                            label="راستا"
                            value={str("grooveDirection", "V") as "V" | "H"}
                            onChange={(v) => setParam("grooveDirection", v)}
                            options={[{ value: "V", label: "عمودی" }, { value: "H", label: "افقی" }]}
                          />
                          <ChipSelect
                            label="شکل مقطع"
                            value={str("grooveProfile", "RECT") as "V" | "RECT" | "ROUND"}
                            onChange={(v) => setParam("grooveProfile", v)}
                            options={[{ value: "RECT", label: "مستطیلی" }, { value: "V", label: "V شکل" }, { value: "ROUND", label: "نیم‌گرد" }]}
                            hint="عمق و ابزار دستگاه از پروفایل فنی تأیید می‌شود؛ از روی عکس حدس زده نمی‌شود."
                          />
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <SliderField label="عرض شیار" value={num("grooveWidth", 6)} onChange={(v) => setParam("grooveWidth", v)} min={1} max={40} step={1} />
                            <SliderField label="گام محور تا محور" value={num("groovePitch")} onChange={(v) => setParam("groovePitch", v)} min={0} max={300} step={5} hint="۰ = تقسیم خودکار مساوی. فاصلهٔ آزاد جداگانه محاسبه و نمایش داده می‌شود." />
                            <SliderField label="حاشیه از لبه" value={num("grooveMargin", 20)} onChange={(v) => setParam("grooveMargin", v)} min={0} max={150} step={5} />
                            <NumberField label="شروع از لبه (۰ = حاشیه)" value={num("grooveStartMm")} onChange={(v) => setParam("grooveStartMm", v)} min={0} max={2800} step={10} />
                            <NumberField label="پایان تا لبه (۰ = حاشیه)" value={num("grooveEndMm")} onChange={(v) => setParam("grooveEndMm", v)} min={0} max={2800} step={10} />
                          </div>
                          {(() => {
                            const metrics = grooveMetrics(editorBuild);
                            return metrics && metrics.pitchMm != null ? (
                              <p className="rounded-lg bg-muted/30 p-2 text-[10px]">
                                <span className="font-bold">اندازهٔ محاسبه‌شده:</span> گام محور تا محور {toFa(metrics.pitchMm)} mm · فاصلهٔ آزاد بین دو شیار {toFa(metrics.freeGapMm ?? 0)} mm (= گام − عرض شیار). این دو برچسب جدا هستند و ورودی‌ها یکدیگر را بازنویسی نمی‌کنند.
                              </p>
                            ) : null;
                          })()}
                        </>
                      ) : null}
                    </div>
                  </section>
                ) : null}

                {/* شیشه */}
                {(glass || region === "GLASS") && show("GLASS") ? (
                  <section className="rounded-xl border bg-card p-3">
                    <GroupTitle title="شیشه و میله" where="بازشوی مرئی و اندازهٔ سفارش شیشه جدا؛ شیشه در لیست اجزا از MDF تفکیک است" station="برش شیشه / مونتاژ" />
                    <div className="space-y-3">
                      <div className="flex items-center justify-between rounded-lg border p-2">
                        <span className="text-[11px] font-bold">بازشوی شیشه</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={bool("glass") || editorBuild.style === "GLASS"}
                          onClick={() => setParam("glass", !(bool("glass") || editorBuild.style === "GLASS"))}
                          className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", (bool("glass") || editorBuild.style === "GLASS") ? "bg-violet-600" : "bg-muted")}
                        >
                          <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", (bool("glass") || editorBuild.style === "GLASS") ? "start-5.5" : "start-0.5")} />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <NumberField label="ضخامت شیشه" value={num("glassThickness", 6)} onChange={(v) => setParam("glassThickness", v)} min={4} max={19} step={1} />
                        <SliderField label="عرض نشیمن / پاکت" value={num("glassRebate", 12)} onChange={(v) => setParam("glassRebate", v)} min={4} max={40} step={1} />
                        <NumberField label="ردیف تقسیم شیشه" value={num("rows", 1)} onChange={(v) => setParam("rows", v)} min={1} max={8} step={1} unit="خانه" />
                        <NumberField label="ستون تقسیم شیشه" value={num("cols", 1)} onChange={(v) => setParam("cols", v)} min={1} max={8} step={1} unit="خانه" />
                      </div>
                      <ChipSelect
                        label="روش مهار شیشه"
                        value={str("glassRetention", "BEAD") as "BEAD" | "SILICONE" | "CLIP" | "GROOVE"}
                        onChange={(v) => setParam("glassRetention", v)}
                        options={[
                          { value: "BEAD", label: "زهوار پشت" },
                          { value: "SILICONE", label: "سیلیکون" },
                          { value: "CLIP", label: "لقمه و بست" },
                          { value: "GROOVE", label: "شیار عبوری" },
                        ]}
                      />
                      {(() => {
                        const gp = editorBuild.parts.find((x) => x.category === "GLASS");
                        return gp?.glassSpec ? (
                          <p className="rounded-lg bg-muted/30 p-2 font-mono text-[10px]" dir="ltr">
                            visible {gp.glassSpec.visibleWidthMm}×{gp.glassSpec.visibleHeightMm} · order {gp.glassSpec.orderWidthMm}×{gp.glassSpec.orderHeightMm}×{gp.glassSpec.thicknessMm} mm
                            {gp.glassSpec.seatDepthMm == null ? " · seat depth: tech approval pending" : ""}
                          </p>
                        ) : null;
                      })()}
                    </div>
                  </section>
                ) : null}

                {/* سطح و لبه */}
                {show("SURFACE") ? (
                  <section className="rounded-xl border bg-card p-3">
                    <GroupTitle title="سطح، روکش و لبه" where="نمای مشتری (رگه/براقیت) و لیست برش (خام/نهایی)" station="رنگ / لبه‌چسبانی" />
                    <div className="space-y-3">
                      <ChipSelect
                        label="مغزی"
                        value={str("core", "MDF") as "MDF" | "PVC" | "HDF" | "WOOD"}
                        onChange={(v) => setParam("core", v)}
                        options={[{ value: "MDF", label: "MDF" }, { value: "PVC", label: "PVC فومیزه" }, { value: "HDF", label: "HDF" }, { value: "WOOD", label: "چوب طبیعی" }]}
                      />
                      <ChipSelect
                        label="روکش / پوشش"
                        value={str("coatingType", "PVC_MEMBRANE") as "PVC_MEMBRANE" | "MELAMINE" | "POLYURETHANE" | "WOOD_VENEER" | "ACRYLIC" | "RAW"}
                        onChange={(v) => setParam("coatingType", v)}
                        options={[
                          { value: "PVC_MEMBRANE", label: "PVC / ممبران" },
                          { value: "MELAMINE", label: "ملامینه" },
                          { value: "POLYURETHANE", label: "پلی‌اورتان" },
                          { value: "WOOD_VENEER", label: "روکش چوب" },
                          { value: "ACRYLIC", label: "هایگلاس" },
                          { value: "RAW", label: "خام" },
                        ]}
                      />
                      <ChipSelect
                        label="براقیت"
                        value={str("glossLevel", "MATTE") as "MATTE" | "SATIN" | "GLOSS"}
                        onChange={(v) => setParam("glossLevel", v)}
                        options={[{ value: "MATTE", label: "مات" }, { value: "SATIN", label: "ساتن" }, { value: "GLOSS", label: "براق" }]}
                      />
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold" htmlFor="door-sample-code">کد نمونهٔ واقعی کارگاه</label>
                          <Input id="door-sample-code" value={str("realSampleCode")} onChange={(e) => setParam("realSampleCode", e.target.value)} placeholder="مثلاً K-317" className="h-9 text-sm" />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold" htmlFor="door-back-finish">پرداخت پشت درب</label>
                          <Input id="door-back-finish" value={str("backFinish", "سفید پشت")} onChange={(e) => setParam("backFinish", e.target.value)} className="h-9 text-sm" />
                        </div>
                      </div>
                      <div className="flex items-center justify-between rounded-lg border p-2">
                        <div>
                          <span className="text-[11px] font-bold">فارسی‌بر ۴۵° چهار لبه</span>
                          <p className="text-[10px] text-muted-foreground">اندازهٔ خام با allowance نوک بلند/کوتاه در لیست برش جدا می‌شود.</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={bool("miterEdges")}
                          onClick={() => setParam("miterEdges", !bool("miterEdges"))}
                          className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", bool("miterEdges") ? "bg-violet-600" : "bg-muted")}
                        >
                          <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", bool("miterEdges") ? "start-5.5" : "start-0.5")} />
                        </button>
                      </div>
                      {bool("miterEdges") ? (
                        <ChipSelect
                          label="مبنای اندازهٔ فارسی‌بر"
                          value={str("miterMeasureFrom", "LONG_TIP") as "LONG_TIP" | "SHORT_TIP"}
                          onChange={(v) => setParam("miterMeasureFrom", v)}
                          options={[{ value: "LONG_TIP", label: "نوک بلند (بیرونی)" }, { value: "SHORT_TIP", label: "نوک کوتاه (داخلی)" }]}
                        />
                      ) : null}
                      <div className="flex items-center justify-between rounded-lg border p-2">
                        <span className="text-[11px] font-bold">پیوستگی رگه با قطعهٔ مجاور</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={bool("continuousGrain")}
                          onClick={() => setParam("continuousGrain", !bool("continuousGrain"))}
                          className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", bool("continuousGrain") ? "bg-violet-600" : "bg-muted")}
                        >
                          <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", bool("continuousGrain") ? "start-5.5" : "start-0.5")} />
                        </button>
                      </div>
                    </div>
                  </section>
                ) : null}

                {/* یراق */}
                {!hideHardware && show("HARDWARE") ? (
                  <section className="rounded-xl border bg-card p-3">
                    <GroupTitle title="یراق و سوراخ‌کاری" where="محل گازور/دستگیره روی نما؛ تداخل با شیشه/شیار هشدار داده می‌شود" station="CNC / مونتاژ" />
                    <div className="space-y-3">
                      <ChipSelect
                        label="جهت بازشو"
                        value={str("swing", "RIGHT") as "LEFT" | "RIGHT"}
                        onChange={(v) => setParam("swing", v)}
                        options={[{ value: "LEFT", label: "چپ‌گرد" }, { value: "RIGHT", label: "راست‌گرد" }]}
                      />
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <span className="block text-[11px] font-bold">تعداد لولا</span>
                          <QtyStepper value={num("hingeCount", 2)} onChange={(v) => setParam("hingeCount", v)} min={0} max={6} label="لولا" compact />
                        </div>
                        <SliderField label="عمق گازور" value={num("hingeCupDepthMm", 13)} onChange={(v) => setParam("hingeCupDepthMm", v)} min={8} max={25} step={0.5} hint={`ضخامت باقی‌مانده: ${toFa(Math.max(0, num("thickness", 18) - num("hingeCupDepthMm", 13)))} mm`} />
                        <ChipSelect
                          label="دستگیره"
                          value={str("handleType", "TWO_HOLE") as "TWO_HOLE" | "KNOB" | "HIDDEN_PROFILE" | "PUSH_TO_OPEN" | "NONE"}
                          onChange={(v) => setParam("handleType", v)}
                          options={[
                            { value: "TWO_HOLE", label: "دوپیچ" },
                            { value: "KNOB", label: "تک‌پیچ" },
                            { value: "HIDDEN_PROFILE", label: "پروفیل مخفی" },
                            { value: "PUSH_TO_OPEN", label: "مگنت فشاری" },
                            { value: "NONE", label: "بدون" },
                          ]}
                        />
                        {str("handleType", "TWO_HOLE") === "TWO_HOLE" ? (
                          <SliderField label="فاصلهٔ پیچ دستگیره" value={num("handleCCMm", 128)} onChange={(v) => setParam("handleCCMm", v)} min={32} max={640} step={32} />
                        ) : null}
                      </div>
                    </div>
                  </section>
                ) : null}

                {/* تزئینات */}
                {show("DECOR") ? (
                  <section className="rounded-xl border bg-card p-3">
                    <GroupTitle title="تزئینات نما" where="نوار استیل و لاینر نوری روی همان لنگه" station="CNC / مونتاژ" />
                    <div className="space-y-3">
                      <ChipSelect
                        label="نوار استیل دکوراتیو"
                        value={str("steelStripColor", "NONE") as "NONE" | "GOLD" | "SILVER" | "BLACK" | "CUSTOM"}
                        onChange={(v) => setParam("steelStripColor", v)}
                        options={[
                          { value: "NONE", label: "ندارد" },
                          { value: "GOLD", label: "طلایی" },
                          { value: "SILVER", label: "نقره‌ای" },
                          { value: "BLACK", label: "مشکی" },
                          { value: "CUSTOM", label: "سفارشی" },
                        ]}
                      />
                      {str("steelStripColor", "NONE") !== "NONE" ? (
                        <SliderField label="عرض نوار استیل" value={num("steelStripWidthMm", 10)} onChange={(v) => setParam("steelStripWidthMm", v)} min={4} max={40} step={1} />
                      ) : null}
                      <div className="flex items-center justify-between rounded-lg border p-2">
                        <span className="text-[11px] font-bold">لاینر نوری LED</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={bool("linerLed")}
                          onClick={() => setParam("linerLed", !bool("linerLed"))}
                          className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", bool("linerLed") ? "bg-violet-600" : "bg-muted")}
                        >
                          <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", bool("linerLed") ? "start-5.5" : "start-0.5")} />
                        </button>
                      </div>
                    </div>
                  </section>
                ) : null}
              </>
            ) : null}

            {/* دکمه‌های صریح پایین فرم (موبایل) */}
            <div className="flex flex-wrap gap-2 lg:hidden">
              <Button type="button" className="flex-1 bg-violet-600 hover:bg-violet-700" onClick={closeEditor}>
                {isEditingRow ? <Pencil className="size-4" /> : <Plus className="size-4" />}{" "}
                {isEditingRow ? "ذخیره تغییرات ردیف" : "افزودن ردیف"}
              </Button>
              <Button type="button" variant="outline" onClick={() => duplicateRow(editor)}>
                <Copy className="size-4" /> ساخت مشابه
              </Button>
              <Button type="button" variant="ghost" onClick={closeEditor}>بازگشت به فهرست</Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ═════════════════════════ نمای فهرست ═════════════════════════
  return (
    <div className="space-y-5 animate-in fade-in-50 slide-in-from-bottom-2 duration-300">
      <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-xl bg-violet-600/10 text-violet-700 dark:text-violet-300">
              <DoorOpen className="size-4.5" />
            </div>
            <h2 className="text-base font-black sm:text-lg">درب کابینت</h2>
            <Badge variant="outline" className="border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300">
              {toFa(totalLeaves)} لنگه در {toFa(doorRows.length)} ردیف
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            «از این درب چهار عدد، از همان طرح با عرض و رنگ دیگر دو عدد» — ردیف بسازید، مشابه بگیرید و همان لحظه ببینید.
          </p>
        </div>
        {onOpenLegacy && (
          <Button type="button" variant="outline" size="sm" onClick={onOpenLegacy} className="shrink-0 text-xs">
            <Layers className="size-3.5" />
            سفارش چندمحصولی / تجربهٔ کامل
          </Button>
        )}
      </div>

      {/* وضعیت آمادگی فنی (قواعد گام ۲ حفظ شده) */}
      {!hideReadinessSelector && (
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {([
            { id: "READY_DESIGN", title: "طرح و نقشه آماده ساخت" },
            { id: "COLLABORATOR_DIMENSIONS", title: "اندازه‌های دریافتی از همکار" },
            { id: "NEEDS_MEASUREMENT", title: "نیاز به اندازه‌گیری در محل" },
            { id: "PRELIMINARY_ESTIMATE", title: "برآورد اولیه و تخمینی" },
          ] as const).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setTechnicalReadinessStatus(st.id)}
              className={cn(
                "rounded-xl border-2 p-2.5 text-start text-[11px] font-bold transition-colors",
                technicalReadinessStatus === st.id ? "border-violet-600 bg-violet-500/10 text-violet-900 dark:text-violet-100" : "border-border bg-card hover:bg-muted",
              )}
            >
              {technicalReadinessStatus === st.id ? "✓ " : ""}{st.title}
            </button>
          ))}
        </div>
      )}

      {/* افزودن سریع: فقط عرض/ارتفاع/ضخامت/تعداد */}
      <section className="rounded-2xl border bg-card p-4">
        <h3 className="mb-3 flex items-center gap-1.5 text-sm font-black">
          <Ruler className="size-4 text-violet-600" />
          افزودن سریع درب (اولین ردیف فقط همین چهار مقدار را می‌خواهد)
        </h3>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <NumberField label="عرض نهایی" value={quickWidth} onChange={setQuickWidth} min={100} max={1200} step={5} />
          <NumberField label="ارتفاع نهایی" value={quickHeight} onChange={setQuickHeight} min={100} max={2800} step={5} axisLabel="طول لنگه" />
          <NumberField label="ضخامت" value={quickThickness} onChange={setQuickThickness} min={8} max={60} step={1} />
          <div className="space-y-1">
            <span className="block text-[11px] font-bold">تعداد</span>
            <QtyStepper value={quickCount} onChange={setQuickCount} label="لنگه" />
          </div>
          <div className="flex items-end">
            <Button type="button" onClick={quickAdd} className="h-10 w-full bg-violet-600 hover:bg-violet-700">
              <Plus className="size-4" />
              افزودن درب
            </Button>
          </div>
        </div>
      </section>

      {/* فهرست ردیف‌های درب */}
      {doorRows.length ? (
        <section className="space-y-2">
          <h3 className="text-sm font-black">درب‌های همین سفارش</h3>
          {doorRows.map((row) => {
            const rowDoor = getPlusChoobDoorByCode(
              typeof row.params.doorModelCode === "string" ? row.params.doorModelCode : undefined,
            );
            const rowRalCode = typeof row.params.ralCode === "string" ? row.params.ralCode.trim() : "";
            const rowColor = typeof row.params.displayColor === "string" ? row.params.displayColor : "";
            return (
              <div key={row.instanceId} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3 transition-colors hover:border-violet-500/40">
                <button type="button" onClick={() => openEditRow(row)} className="h-20 w-16 shrink-0 overflow-hidden rounded-lg border bg-muted/20" aria-label={`ویرایش ${row.name}`}>
                  {rowDoor ? (
                    <img src={rowDoor.imagePath} alt={rowDoor.titleFa} className="h-full w-full object-contain bg-slate-100 p-0.5" />
                  ) : (
                    <DoorLeafPreview build={row.build} mode="CUSTOMER" showCrossSection={false} referenceSize={STANDARD_CABINET_DOOR_REF} className="pointer-events-none h-full [&_svg]:h-full" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold">{row.name}</span>
                    {rowDoor && (
                      <Badge className="bg-slate-900 text-white font-mono text-[10px]">
                        <bdi dir="ltr">{rowDoor.code}</bdi>
                      </Badge>
                    )}
                    {rowRalCode && (
                      <Badge variant="outline" className="gap-1 text-[10px] font-mono">
                        <span className="size-2.5 rounded-full border border-black/20" style={{ backgroundColor: rowColor || "#d7d7d7" }} />
                        <bdi dir="ltr">{rowRalCode}</bdi>
                      </Badge>
                    )}
                    <ReadinessBadge build={row.build} />
                    {rowNeedsCnc(row) ? <Badge variant="outline" className="text-[9px]">درب CNC</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{doorRowSummary(row)}</p>
                  <p className="font-mono text-[9px] text-muted-foreground" dir="ltr">{row.build.templateCode} · v{row.build.templateVersion}</p>
                </div>
                <QtyStepper value={row.count} onChange={(n) => changeListCount(row.instanceId, n)} label="لنگه" compact />
                <div className="flex gap-1">
                  <Button type="button" variant="outline" size="icon" aria-label={`ویرایش ${row.name}`} onClick={() => openEditRow(row)}>
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button type="button" variant="outline" size="icon" aria-label={`ساخت مشابه ${row.name}`} onClick={() => { const clone = cloneDoorRow(row); commitRow(clone); }}>
                    <Copy className="size-3.5" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" aria-label={`حذف ${row.name}`} onClick={() => deleteRow(row.instanceId)}>
                    <Trash2 className="size-3.5 text-red-600" />
                  </Button>
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          هنوز دری ثبت نشده. از «افزودن سریع» یا طرح‌های آماده شروع کنید.
        </p>
      )}

      {/* کاتالوگ کامل ۳۴ مدل درب CNC پلاس چوب */}
      <section className="space-y-2">
        <PlusChoobDoorGallery
          selectedCode={
            doorRows.length > 0 && typeof doorRows[doorRows.length - 1]?.params.doorModelCode === "string"
              ? String(doorRows[doorRows.length - 1].params.doorModelCode)
              : null
          }
          onSelectDoor={(door) => openPlusChoobDoorRow(door)}
        />
      </section>

      {/* کد رنگ استاندارد و پالت RAL Classic */}
      <RalColorSection
        value={listRalValue}
        onSelectRal={(entry) => {
          applyListRalChange({
            mode: entry.system ?? "RAL",
            ralCode: entry.ralCode,
            ralNameFa: entry.nameFa,
            hex: entry.hex,
          });
        }}
        onSelectCustom={(code, hex, nameFa) => {
          applyListRalChange({
            mode: "CUSTOM",
            ralCode: code,
            ralNameFa: nameFa || code,
            hex,
          });
        }}
        onDeferColor={() => {
          applyListRalChange({ mode: "UNASSIGNED", ralCode: "", ralNameFa: "", hex: "" });
        }}
      />

      {/* طرح‌های آماده */}
      <section className="space-y-2">
        <h3 className="flex items-center gap-1.5 text-sm font-black">
          <Sparkles className="size-4 text-violet-600" />
          طرح آماده از کتابخانه (یک لنگه + کد مدل)
        </h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {readyTemplates.map((t) => {
            const cardBuild = buildDoorRowBuild({ templateCode: t.code, params: cabinetDoorDefaults() });
            return (
              <button
                key={t.code}
                type="button"
                onClick={() => openNewRow(t.code)}
                className="rounded-xl border-2 border-border bg-card p-2 text-center transition-colors hover:border-violet-500/60"
              >
                {cardBuild ? (
                  <DoorLeafPreview build={cardBuild} mode="CUSTOMER" showCrossSection={false} referenceSize={STANDARD_CABINET_DOOR_REF} className="pointer-events-none [&_svg]:max-h-28" />
                ) : null}
                <span className="mt-1 block truncate text-[11px] font-bold">{t.nameFa}</span>
                <span className="block font-mono text-[9px] text-muted-foreground" dir="ltr">{t.code}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* اجزای همراه */}
      <section className="rounded-2xl border bg-card p-4">
        <h3 className="mb-1 text-sm font-black">اجزای همراه سفارش درب</h3>
        <p className="mb-3 text-[10px] text-muted-foreground">
          تاج، پاخور و ستون فقط به‌عنوان همراه درب هستند. طول برش آن‌ها مستقل از ارتفاع لنگه است. قطعهٔ مشترک بین ردیف‌ها دوبار محاسبه نمی‌شود.
        </p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <ChipSelect
            label="جزء"
            value={companion.kind}
            onChange={(v) => setCompanion((prev) => ({ ...prev, kind: v, name: v === "CROWN" ? "تاج سراسری" : "پاخور سراسری" }))}
            options={[{ value: "CROWN", label: "تاج" }, { value: "TOE_KICK", label: "پاخور" }]}
          />
          <NumberField label="طول برش" value={companion.cutLengthMm} onChange={(v) => setCompanion((prev) => ({ ...prev, cutLengthMm: v }))} min={100} max={6000} step={10} />
          <NumberField label="عرض" value={companion.widthMm} onChange={(v) => setCompanion((prev) => ({ ...prev, widthMm: v }))} min={20} max={300} step={5} />
          <NumberField label="ضخامت" value={companion.thicknessMm} onChange={(v) => setCompanion((prev) => ({ ...prev, thicknessMm: v }))} min={8} max={60} step={1} />
          <div className="space-y-1">
            <span className="block text-[11px] font-bold">تعداد</span>
            <QtyStepper value={companion.count} onChange={(n) => setCompanion((prev) => ({ ...prev, count: n }))} compact />
          </div>
          <div className="flex items-end">
            <Button type="button" variant="outline" onClick={addCompanion} className="h-10 w-full">
              <Plus className="size-4" /> افزودن همراه
            </Button>
          </div>
        </div>
        <label className="mt-2 flex items-center gap-2 text-[11px]">
          <input type="checkbox" checked={companion.shared} onChange={(e) => setCompanion((prev) => ({ ...prev, shared: e.target.checked }))} className="size-4 accent-violet-600" />
          مشترک بین ردیف‌ها (یک‌بار در لیست برش و برآورد محاسبه شود)
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => openNewRow("KD-CAB-DECOR-COLUMN")}>
            <Plus className="size-3.5" /> نمای ستون (طرح آماده)
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => openNewRow("KD-PANEL-FLUTED")}>
            <Plus className="size-3.5" /> نمای ستون شیاردار
          </Button>
        </div>
        {companionParts.length || companionDesignRows.length ? (
          <ul className="mt-3 space-y-1.5">
            {companionParts.map((p) => (
              <li key={p.id} className="flex items-center justify-between rounded-lg border bg-muted/20 px-3 py-2 text-[11px]">
                <span>{p.name} · <span dir="ltr" className="font-mono">{p.widthMm}×{p.lengthMm}×{p.thicknessMm}</span> · {toFa(p.count)} عدد {p.sharedGroupKey ? "· مشترک" : ""}</span>
                <Button type="button" variant="ghost" size="icon" aria-label={`حذف ${p.name}`} onClick={() => setCustomUnits((prev) => prev.filter((x) => x.id !== p.id))}>
                  <Trash2 className="size-3.5 text-red-600" />
                </Button>
              </li>
            ))}
            {companionDesignRows.map((row) => (
              <li key={row.instanceId} className="flex items-center justify-between rounded-lg border bg-muted/20 px-3 py-2 text-[11px]">
                <span>{row.name} · {doorRowSummary(row)}</span>
                <span className="flex gap-1">
                  <Button type="button" variant="ghost" size="icon" aria-label={`ویرایش ${row.name}`} onClick={() => openEditRow(row)}>
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" aria-label={`حذف ${row.name}`} onClick={() => deleteRow(row.instanceId)}>
                    <Trash2 className="size-3.5 text-red-600" />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <p className="text-[10px] text-muted-foreground">
        هر ردیف کد قطعه و نسخهٔ طرح دارد؛ طراحی ناقص قابل ذخیره است. عملیات CNC فقط پس از تأیید فنی معتبر و مجوز تولید وارد صف ایستگاه می‌شود.
      </p>
    </div>
  );
}
