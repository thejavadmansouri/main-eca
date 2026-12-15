"use client";

import * as React from "react";
import {
  Box,
  Sliders,
  Scissors,
  Eye,
  DoorOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { CabinetUnitConfigurator } from "../cabinet-unit-configurator";
import { CabinetDoorStep2 } from "../cabinet-door-step2";
import { PlusChoobDoorGallery } from "../door-catalog-photo";
import { RalColorSection, type ColorAssignmentMode } from "../ral-color-section";
import { getPlusChoobDoorByCode, type PlusChoobDoorEntry } from "@/lib/plus-choob-catalog";
import type { CustomPartItem, ProductType, TechnicalReadinessStatus } from "../step2-smart-product-configurator";
import type { PartEdgeConfig, RawPartItem } from "./edge-deduction";
import { MATERIALS_CATALOG } from "./materials";
import type { WorkflowStep } from "./workflow-generator";
import type { RouteStep } from "@/lib/design-library/types";
import { toFa } from "@/lib/format";
import {
  attachRouteStepsToSnapshot,
  edgeBandValue,
  snapshotFromImportedPart,
  workflowStepsToRouteSteps,
} from "@/lib/design-library/imported";
import { partSnapshot } from "@/lib/design-library/engine";
import {
  applyDoorMetadataToSnapshot,
  extractDoorPartMetadata,
} from "@/lib/door-spec-metadata";

declare module "./edge-deduction" {
  interface RawPartItem {
    materialProductId?: string;
    materialProductName?: string;
    rawMaterial?: string;
    designRouteSteps?: RouteStep[];
    ignoreSectionRun?: boolean;
  }
}

declare module "../step2-smart-product-configurator" {
  interface CustomPartItem {
    customWorkflowSteps?: WorkflowStep[];
    designRouteSteps?: RouteStep[];
    pieceBarcodes?: RawPartItem["pieceBarcodes"];
    pieceStatuses?: RawPartItem["pieceStatuses"];
    edgeThicknessBySide?: RawPartItem["edgeThicknessBySide"];
    materialId?: string;
    materialProductName?: string;
  }
}

function parseEdgeThicknessMm(edge?: string): number {
  const band = edgeBandValue(edge);
  if (!band) return 0;
  const m = band.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : 2;
}

function normalizeMaterialSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\s+/g, "_")
    .replace(/[^\p{L}\p{N}_-]+/gu, "");
}

function isPlainWhiteMdfLabel(matLower: string): boolean {
  if (!matLower) return true;
  if (matLower === "white_16") return true;
  const hasWhite = matLower.includes("سفید") || matLower.includes("صابونی") || matLower.includes("white");
  if (!hasWhite) return false;
  const nonWhiteMarkers = [
    "خام",
    "raw",
    "pvc",
    "فومیزه",
    "هایگلاس",
    "highgloss",
    "high_gloss",
    "گردو",
    "walnut",
    "بلوط",
    "oak",
    "فرامید",
    "کتان",
    "طوسی",
    "مشکی",
    "سبز",
    "چوب",
  ];
  return !nonWhiteMarkers.some((marker) => matLower.includes(marker));
}

function inferMaterialId(
  materialText: string | undefined,
  thicknessMm: number,
  explicitMaterialId?: string,
  materialProductId?: string,
): string {
  if (materialProductId) {
    return `wms:${materialProductId}`;
  }
  if (explicitMaterialId?.trim()) {
    return explicitMaterialId.trim();
  }
  const raw = (materialText || "").trim();
  const matLower = raw.toLowerCase();
  if (matLower.includes("گردو") || matLower.includes("walnut")) return "walnut_18";
  if (matLower.includes("بلوط") || matLower.includes("oak")) return "oak_18";
  if (matLower.includes("هایگلاس") || matLower.includes("highgloss") || matLower.includes("high_gloss")) {
    return "highgloss_16";
  }
  if (thicknessMm <= 5 || matLower.includes("فیبر") || matLower.includes("fiber") || matLower.includes("hdf")) {
    return thicknessMm <= 3 ? "fiber_3" : "fiber_4";
  }
  if (isPlainWhiteMdfLabel(matLower)) {
    return "white_16";
  }
  const slug = normalizeMaterialSlug(raw) || "custom";
  return `custom:${slug}:${thicknessMm}`;
}

function matchQuickMaterialKey(propMat: string | undefined, fallbackId: string): string {
  const trimmed = (propMat || "").trim();
  if (!trimmed) return fallbackId;
  if (trimmed in MATERIALS_CATALOG) return trimmed;
  const normalized = trimmed.toLowerCase();
  const exactEntry = Object.values(MATERIALS_CATALOG).find(
    (entry) => entry.label.trim().toLowerCase() === normalized,
  );
  if (exactEntry) return exactEntry.id;
  return trimmed;
}

function resolveQuickMaterialInfo(value: string, defaultThickness: number) {
  const catalogEntry = MATERIALS_CATALOG[value];
  if (catalogEntry) {
    return {
      id: catalogEntry.id,
      label: catalogEntry.label,
      thickness: catalogEntry.thickness,
      isWood: catalogEntry.id === "walnut_18" || catalogEntry.id === "oak_18",
    };
  }
  const isWood = /گردو|بلوط|walnut|oak|چوب/i.test(value);
  return {
    id: inferMaterialId(value, defaultThickness),
    label: value,
    thickness: defaultThickness,
    isWood,
  };
}

export function customPartToRawPart(u: CustomPartItem, idx = 0): RawPartItem {
  // قرارداد کانونی نوار PVC:
  // top / bottom = لبه‌های طولی (L1 / L2 در راستای length/height) → کسر ضخامت از width
  // left / right = لبه‌های عرضی (W1 / W2 در راستای width) → کسر ضخامت از length/height
  const edges = {
    top: Boolean(edgeBandValue(u.edgeL1)),
    bottom: Boolean(edgeBandValue(u.edgeL2)),
    left: Boolean(edgeBandValue(u.edgeW1)),
    right: Boolean(edgeBandValue(u.edgeW2)),
  };
  const hasAnyEdge = edges.top || edges.bottom || edges.left || edges.right;
  const edgeThicknessBySide: NonNullable<RawPartItem["edgeThicknessBySide"]> = {
    ...(u.edgeThicknessBySide ?? {}),
  };
  const syncSideThickness = (side: keyof PartEdgeConfig, edgeStr?: string) => {
    if (edges[side]) {
      const parsed = parseEdgeThicknessMm(edgeStr);
      edgeThicknessBySide[side] = parsed > 0 ? parsed : (u.edgeThicknessBySide?.[side] || 2);
    } else if (u.edgeThicknessBySide && side in u.edgeThicknessBySide) {
      edgeThicknessBySide[side] = 0;
    }
  };
  syncSideThickness("top", u.edgeL1);
  syncSideThickness("bottom", u.edgeL2);
  syncSideThickness("left", u.edgeW1);
  syncSideThickness("right", u.edgeW2);

  const maxSideThickness = Math.max(
    edges.top ? edgeThicknessBySide.top ?? 0 : 0,
    edges.bottom ? edgeThicknessBySide.bottom ?? 0 : 0,
    edges.left ? edgeThicknessBySide.left ?? 0 : 0,
    edges.right ? edgeThicknessBySide.right ?? 0 : 0,
  );
  const edgeThickness = hasAnyEdge ? (maxSideThickness || 2) : 0;

  const lengthMm = Math.max(0, Number(u.lengthMm || 0));
  const widthMm = Math.max(0, Number(u.widthMm || 0));
  const thicknessMm = Math.max(1, Number(u.thicknessMm ?? 16));

  // اگر نام جنس پس از اتصال به کالا تغییر کرده باشد، شناسه کالای قبلی باطل می‌شود
  const materialChangedAfterMapping = Boolean(
    u.materialProductId &&
      u.materialProductName &&
      (u.material || "").trim() &&
      (u.material || "").trim() !== u.materialProductName.trim(),
  );
  const effectiveProductId = materialChangedAfterMapping ? undefined : u.materialProductId;
  const inferredMaterialId = inferMaterialId(
    u.material || u.rawMaterial,
    thicknessMm,
    materialChangedAfterMapping ? undefined : u.materialId,
    effectiveProductId,
  );

  const isDoor = Boolean(u.isDoor || u.partType === "DOOR");
  const isCnc = Boolean(u.isCnc || (u.designOps && u.designOps.length > 0));
  const customWorkflowSteps = u.customWorkflowSteps?.map((step) => ({ ...step }));
  const designRouteSteps =
    u.designRouteSteps?.map((step) => ({ ...step })) ??
    u.designSnapshot?.route?.steps?.map((step) => ({ ...step }));

  const fallbackSteps =
    designRouteSteps?.length
      ? designRouteSteps
      : customWorkflowSteps?.length
        ? workflowStepsToRouteSteps(customWorkflowSteps)
        : undefined;

  const designPart =
    u.design?.parts?.find((item) => item.key === u.designPartKey) ?? u.design?.parts?.[0];

  let designSnapshot =
    u.designSnapshot ??
    (u.design && designPart ? partSnapshot(u.design, designPart, u.designInstanceId) : undefined) ??
    (lengthMm > 0 && widthMm > 0
      ? snapshotFromImportedPart({
          id: u.id || `unit-${idx + 1}`,
          name: u.name,
          lengthMm,
          widthMm,
          thicknessMm,
          material: u.material || u.rawMaterial,
          materialId: inferredMaterialId,
          isDoor,
          isCnc,
          grain: u.grain,
          edgeL1: u.edgeL1,
          edgeL2: u.edgeL2,
          edgeW1: u.edgeW1,
          edgeW2: u.edgeW2,
          designInstanceId: u.designInstanceId,
          designSource: "PARAMETRIC",
          allowOutlineFallback: true,
          notes: u.notes,
          routeSteps: fallbackSteps,
          ...(u.designOps?.length ? { cncOps: u.designOps } : {}),
        }) ?? undefined
      : undefined);

  if (designSnapshot && fallbackSteps?.length) {
    designSnapshot = attachRouteStepsToSnapshot(designSnapshot, fallbackSteps, isDoor ? "FRONT" : "CARCASS");
  }
  const meta = extractDoorPartMetadata(u as unknown as Record<string, unknown>, designSnapshot);
  if (designSnapshot) {
    designSnapshot = applyDoorMetadataToSnapshot(designSnapshot, meta);
  }
  const doorModelCode = meta.doorModelCode;
  const ralCode = meta.ralCode;
  const ralNameFa = meta.ralNameFa;
  const colorAssignMode = meta.colorAssignMode;

  const hasBackGroove = Boolean(
    u.hasBackGroove ||
      (meta.doorControlSpecs?.backGroove && meta.doorControlSpecs.backGroove !== "none"),
  );

  return {
    id: u.id || `part-${idx + 1}`,
    baseId: u.id || `part-${idx + 1}`,
    name: u.name,
    length: lengthMm,
    height: lengthMm,
    width: widthMm,
    thickness: thicknessMm,
    count: Math.max(1, Number(u.count || 1)),
    material: u.material || u.rawMaterial || "ام‌دی‌اف ۱۶ میل",
    rawMaterial: u.rawMaterial || u.material || undefined,
    ...(effectiveProductId
      ? {
          materialProductId: effectiveProductId,
          materialProductName: u.material || u.rawMaterial,
        }
      : {}),
    materialId: inferredMaterialId,
    grain: u.grain,
    allowRotation: !u.grain || u.grain === "NONE",
    edges,
    edgeThickness,
    ...(Object.keys(edgeThicknessBySide).length > 0 ? { edgeThicknessBySide } : {}),
    ...(u.pieceBarcodes !== undefined
      ? {
          pieceBarcodes: Array.isArray(u.pieceBarcodes) ? [...u.pieceBarcodes] : u.pieceBarcodes,
        }
      : {}),
    ...(u.pieceStatuses !== undefined
      ? {
          pieceStatuses: Array.isArray(u.pieceStatuses)
            ? u.pieceStatuses.map((s) => ({
                ...s,
                completedStations: s.completedStations ? [...s.completedStations] : s.completedStations,
              }))
            : u.pieceStatuses,
        }
      : {}),
    ...(u.ignoreSectionRun !== undefined ? { ignoreSectionRun: u.ignoreSectionRun } : {}),
    isDoor,
    isCnc,
    ...(u.cncReasons?.length ? { cncReasons: [...u.cncReasons] } : {}),
    ...(u.canonicalStationCodes?.length
      ? { canonicalStationCodes: [...u.canonicalStationCodes] }
      : {}),
    notes: u.notes,
    design: u.design,
    designPartKey: u.designPartKey ?? designSnapshot?.partKey ?? designPart?.key,
    designInstanceId: u.designInstanceId,
    designSnapshot,
    ...(meta.itemKind ? { itemKind: meta.itemKind as RawPartItem["itemKind"] } : {}),
    ...(doorModelCode ? { doorModelCode } : {}),
    ...(ralCode ? { ralCode } : {}),
    ...(ralNameFa ? { ralNameFa } : {}),
    ...(meta.colorHex ? { colorHex: meta.colorHex } : {}),
    ...(colorAssignMode ? { colorAssignMode } : {}),
    ...(meta.hingeSide ? { hingeSide: meta.hingeSide } : {}),
    ...(meta.hingeCount !== undefined ? { hingeCount: meta.hingeCount } : {}),
    ...(meta.hasHingeHoles !== undefined ? { hasHingeHoles: meta.hasHingeHoles } : {}),
    ...(meta.steelStrip ? { steelStrip: meta.steelStrip } : {}),
    ...(meta.liner ? { liner: meta.liner } : {}),
    ...(meta.miter ? { miter: meta.miter } : {}),
    ...(meta.pvcCode ? { pvcCode: meta.pvcCode } : {}),
    ...(meta.cncOversizeMm !== undefined ? { cncOversizeMm: meta.cncOversizeMm } : {}),
    ...(u.hasMiter45 !== undefined ? { hasMiter45: u.hasMiter45 } : {}),
    ...(u.hasLedGroove !== undefined ? { hasLedGroove: u.hasLedGroove } : {}),
    ...(hasBackGroove ? { hasBackGroove: true } : {}),
    ...(meta.doorControlSpecs ? { doorControlSpecs: meta.doorControlSpecs } : {}),
    ...(customWorkflowSteps !== undefined ? { customWorkflowSteps } : {}),
    ...(designRouteSteps !== undefined ? { designRouteSteps } : {}),
  };
}

export function rawPartToCustomPart(p: RawPartItem, idx = 0, existing?: CustomPartItem): CustomPartItem {
  const lengthMm = Number(p.length || p.height || 0);
  const widthMm = Number(p.width || 0);
  const thicknessMm = Number(p.thickness || existing?.thicknessMm || 16);
  const edgeMm = p.edgeThickness !== undefined && p.edgeThickness > 0 ? p.edgeThickness : 2;
  const resolveEdge = (side: keyof PartEdgeConfig, existingEdge?: string): string | undefined => {
    if (p.edges !== undefined) {
      if (!p.edges[side]) return undefined;
      const sideMm = p.edgeThicknessBySide?.[side];
      const mm = sideMm !== undefined && sideMm > 0 ? sideMm : edgeMm;
      return `PVC ${mm}mm`;
    }
    return existingEdge;
  };
  const inferredPartType: CustomPartItem["partType"] =
    existing?.partType ??
    (p.isDoor
      ? "DOOR"
      : p.itemKind === "BACK_PANEL" || thicknessMm <= 5 || (p.material || "").includes("فیبر")
        ? "BACK"
        : p.itemKind === "SHELF"
          ? "SHELF"
          : p.itemKind === "DRAWER"
            ? "DRAWER"
            : p.itemKind === "BODY" || p.itemKind === "DRAWER_BOX"
              ? "CARCASS"
              : "CUSTOM");

  const hasMappingProp = "materialProductId" in p;
  const pMatNorm = (p.material || "").trim();
  const existingMatNorm = (existing?.material || "").trim();
  const existingRawNorm = (existing?.rawMaterial || "").trim();

  const materialChangedFromExisting = Boolean(
    existing &&
      pMatNorm &&
      pMatNorm !== existingMatNorm &&
      pMatNorm !== existingRawNorm &&
      (!hasMappingProp || p.materialProductId === existing.materialProductId),
  );
  const materialChangedFromProductName = Boolean(
    hasMappingProp &&
      p.materialProductId &&
      p.materialProductName &&
      pMatNorm &&
      pMatNorm !== p.materialProductName.trim(),
  );
  const materialChanged = materialChangedFromExisting || materialChangedFromProductName;

  const materialProductId = materialChanged
    ? undefined
    : hasMappingProp
      ? p.materialProductId
      : existing?.materialProductId;
  const rawMaterial = materialChanged
    ? (p.rawMaterial || p.material || "ام‌دی‌اف ۱۶ میل")
    : (p.rawMaterial || existing?.rawMaterial || p.material || "ام‌دی‌اف ۱۶ میل");
  const material = materialProductId
    ? (p.materialProductName ||
        (existing?.materialProductId === materialProductId ? existing.material : undefined) ||
        p.material ||
        rawMaterial)
    : hasMappingProp || materialChanged
      ? (p.material || rawMaterial)
      : (p.material || existing?.material || rawMaterial);
  const materialProductName = materialProductId ? (p.materialProductName || material) : undefined;
  const materialId = materialChanged
    ? p.materialId
    : (p.materialId ?? existing?.materialId);

  const customWorkflowSteps =
    p.customWorkflowSteps !== undefined
      ? p.customWorkflowSteps.map((step) => ({ ...step }))
      : existing?.customWorkflowSteps?.map((step) => ({ ...step }));
  const designRouteSteps =
    p.designRouteSteps !== undefined
      ? p.designRouteSteps.map((step) => ({ ...step }))
      : p.designSnapshot?.route?.steps !== undefined
        ? p.designSnapshot.route.steps.map((step) => ({ ...step }))
        : existing?.designRouteSteps?.map((step) => ({ ...step }));

  const edgeThicknessBySide =
    p.edgeThicknessBySide !== undefined
      ? { ...p.edgeThicknessBySide }
      : existing?.edgeThicknessBySide !== undefined
        ? { ...existing.edgeThicknessBySide }
        : undefined;
  const pieceBarcodes =
    p.pieceBarcodes !== undefined
      ? (Array.isArray(p.pieceBarcodes) ? [...p.pieceBarcodes] : p.pieceBarcodes)
      : existing?.pieceBarcodes !== undefined
        ? (Array.isArray(existing.pieceBarcodes) ? [...existing.pieceBarcodes] : existing.pieceBarcodes)
        : undefined;
  const pieceStatuses =
    p.pieceStatuses !== undefined
      ? (Array.isArray(p.pieceStatuses)
          ? p.pieceStatuses.map((s) => ({
              ...s,
              completedStations: s.completedStations ? [...s.completedStations] : s.completedStations,
            }))
          : p.pieceStatuses)
      : existing?.pieceStatuses !== undefined
        ? (Array.isArray(existing.pieceStatuses)
            ? existing.pieceStatuses.map((s) => ({
                ...s,
                completedStations: s.completedStations ? [...s.completedStations] : s.completedStations,
              }))
            : existing.pieceStatuses)
        : undefined;

  const designPart =
    p.design?.parts?.find(
      (item: { key: string }) => item.key === (p.designPartKey ?? existing?.designPartKey),
    ) ?? p.design?.parts?.[0];
  const rawSnapshot =
    p.designSnapshot ??
    (p.design && designPart
      ? partSnapshot(p.design, designPart, p.designInstanceId ?? existing?.designInstanceId)
      : undefined) ??
    existing?.designSnapshot;

  const metaFromPart = extractDoorPartMetadata(p as unknown as Record<string, unknown>, rawSnapshot);
  const metaFromExisting = extractDoorPartMetadata(
    existing as unknown as Record<string, unknown>,
    rawSnapshot,
  );
  const explicitlyClearedRal = p.colorAssignMode === "UNASSIGNED" || p.ralCode === "";

  const doorModelCode = metaFromPart.doorModelCode ?? metaFromExisting.doorModelCode;
  const ralCode = explicitlyClearedRal ? undefined : (metaFromPart.ralCode ?? metaFromExisting.ralCode);
  const ralNameFa = explicitlyClearedRal
    ? undefined
    : (metaFromPart.ralNameFa ?? metaFromExisting.ralNameFa);
  const colorHex = explicitlyClearedRal
    ? undefined
    : (metaFromPart.colorHex ?? metaFromExisting.colorHex);
  const colorAssignMode = explicitlyClearedRal
    ? ("UNASSIGNED" as ColorAssignmentMode)
    : (metaFromPart.colorAssignMode ?? metaFromExisting.colorAssignMode);

  const mergedMeta = {
    itemKind: metaFromPart.itemKind ?? metaFromExisting.itemKind,
    doorModelCode,
    ralCode: explicitlyClearedRal ? "" : ralCode,
    ralNameFa: explicitlyClearedRal ? "" : ralNameFa,
    colorHex,
    colorAssignMode,
    hingeSide: metaFromPart.hingeSide ?? metaFromExisting.hingeSide,
    hingeCount: metaFromPart.hingeCount ?? metaFromExisting.hingeCount,
    hasHingeHoles: metaFromPart.hasHingeHoles ?? metaFromExisting.hasHingeHoles,
    steelStrip: metaFromPart.steelStrip ?? metaFromExisting.steelStrip,
    liner: metaFromPart.liner ?? metaFromExisting.liner,
    miter: metaFromPart.miter ?? metaFromExisting.miter,
    pvcCode: metaFromPart.pvcCode ?? metaFromExisting.pvcCode,
    cncOversizeMm: metaFromPart.cncOversizeMm ?? metaFromExisting.cncOversizeMm,
    doorControlSpecs: metaFromPart.doorControlSpecs ?? metaFromExisting.doorControlSpecs,
  };

  const designSnapshot = rawSnapshot ? applyDoorMetadataToSnapshot(rawSnapshot, mergedMeta) : undefined;

  const mergedNotesRaw = [p.cncType, p.notes].filter(Boolean).join(" · ") || existing?.notes || undefined;
  const cleanedNotes = explicitlyClearedRal && mergedNotesRaw
    ? mergedNotesRaw
        .split("·")
        .map((s) => s.trim())
        .filter((s) => s && !s.startsWith("رنگ:"))
        .join(" · ") || undefined
    : mergedNotesRaw;

  const designRoute =
    designSnapshot?.route ??
    existing?.designRoute ??
    (designRouteSteps?.length
      ? {
          partFamily: p.isDoor || existing?.isDoor ? "FRONT" : "CARCASS",
          partKeys: [p.designPartKey ?? existing?.designPartKey ?? p.id ?? existing?.id ?? `tb-part-${idx + 1}`],
          steps: designRouteSteps,
        }
      : undefined);

  return {
    ...(existing ?? {}),
    id: p.id || existing?.id || `tb-part-${idx + 1}`,
    name: p.name,
    partType: inferredPartType,
    lengthMm,
    widthMm,
    thicknessMm,
    count: Number(p.count || 1),
    material,
    rawMaterial,
    materialProductId,
    ...(materialProductName !== undefined ? { materialProductName } : { materialProductName: undefined }),
    ...(materialId !== undefined ? { materialId } : {}),
    grain: p.grain ?? (p.allowRotation ? "NONE" : "VERTICAL"),
    notes: cleanedNotes,
    edgeL1: resolveEdge("top", existing?.edgeL1),
    edgeL2: resolveEdge("bottom", existing?.edgeL2),
    edgeW1: resolveEdge("left", existing?.edgeW1),
    edgeW2: resolveEdge("right", existing?.edgeW2),
    ...(edgeThicknessBySide !== undefined ? { edgeThicknessBySide } : {}),
    ...(pieceBarcodes !== undefined ? { pieceBarcodes } : {}),
    ...(pieceStatuses !== undefined ? { pieceStatuses } : {}),
    ...(p.ignoreSectionRun !== undefined || existing?.ignoreSectionRun !== undefined
      ? { ignoreSectionRun: p.ignoreSectionRun ?? existing?.ignoreSectionRun }
      : {}),
    isDoor: p.isDoor ?? existing?.isDoor,
    isCnc: p.isCnc ?? existing?.isCnc,
    ...(p.cncReasons !== undefined
      ? { cncReasons: [...p.cncReasons] }
      : existing?.cncReasons !== undefined
        ? { cncReasons: [...existing.cncReasons] }
        : {}),
    ...(p.canonicalStationCodes !== undefined
      ? { canonicalStationCodes: [...p.canonicalStationCodes] }
      : existing?.canonicalStationCodes !== undefined
        ? { canonicalStationCodes: [...existing.canonicalStationCodes] }
        : {}),
    design: p.design ?? existing?.design,
    designPartKey:
      p.designPartKey ?? designSnapshot?.partKey ?? designPart?.key ?? existing?.designPartKey,
    designInstanceId: p.designInstanceId ?? designSnapshot?.designInstanceId ?? existing?.designInstanceId,
    designWorkFace: designSnapshot?.workFace ?? existing?.designWorkFace,
    designOps: designSnapshot?.cncOps ?? p.design?.cncOps ?? existing?.designOps,
    designRoute,
    designStatus: designSnapshot?.readiness?.production ?? existing?.designStatus,
    designSnapshot,
    ...(mergedMeta.itemKind ? { itemKind: mergedMeta.itemKind as CustomPartItem["itemKind"] } : {}),
    ...(doorModelCode !== undefined ? { doorModelCode } : {}),
    ralCode,
    ralNameFa,
    ...(colorHex !== undefined ? { colorHex } : {}),
    ...(colorAssignMode !== undefined ? { colorAssignMode } : {}),
    ...(mergedMeta.hingeSide !== undefined ? { hingeSide: mergedMeta.hingeSide } : {}),
    ...(mergedMeta.hingeCount !== undefined ? { hingeCount: mergedMeta.hingeCount } : {}),
    ...(mergedMeta.hasHingeHoles !== undefined ? { hasHingeHoles: mergedMeta.hasHingeHoles } : {}),
    ...(mergedMeta.steelStrip !== undefined ? { steelStrip: mergedMeta.steelStrip } : {}),
    ...(mergedMeta.liner !== undefined ? { liner: mergedMeta.liner } : {}),
    ...(mergedMeta.miter !== undefined ? { miter: mergedMeta.miter } : {}),
    ...(mergedMeta.pvcCode !== undefined ? { pvcCode: mergedMeta.pvcCode } : {}),
    ...(mergedMeta.cncOversizeMm !== undefined ? { cncOversizeMm: mergedMeta.cncOversizeMm } : {}),
    ...(p.hasMiter45 !== undefined
      ? { hasMiter45: p.hasMiter45 }
      : existing?.hasMiter45 !== undefined
        ? { hasMiter45: existing.hasMiter45 }
        : {}),
    ...(p.hasLedGroove !== undefined
      ? { hasLedGroove: p.hasLedGroove }
      : existing?.hasLedGroove !== undefined
        ? { hasLedGroove: existing.hasLedGroove }
        : {}),
    ...(p.hasBackGroove !== undefined ||
    (mergedMeta.doorControlSpecs?.backGroove && mergedMeta.doorControlSpecs.backGroove !== "none") ||
    existing?.hasBackGroove !== undefined
      ? {
          hasBackGroove: Boolean(
            p.hasBackGroove ??
              ((mergedMeta.doorControlSpecs?.backGroove &&
                mergedMeta.doorControlSpecs.backGroove !== "none") ||
                existing?.hasBackGroove),
          ),
        }
      : {}),
    ...(mergedMeta.doorControlSpecs !== undefined
      ? { doorControlSpecs: mergedMeta.doorControlSpecs }
      : {}),
    ...(customWorkflowSteps !== undefined ? { customWorkflowSteps } : {}),
    ...(designRouteSteps !== undefined ? { designRouteSteps } : {}),
  };
}

function enrichQuickDoorSnapshot(
  designSnapshot: ReturnType<typeof snapshotFromImportedPart>,
  part: RawPartItem & { displayColor?: string },
) {
  if (!designSnapshot) return undefined;
  if (!part.doorModelCode && !part.ralCode && !part.colorAssignMode && !part.displayColor) {
    return designSnapshot;
  }
  return {
    ...designSnapshot,
    params: {
      ...designSnapshot.params,
      ...(part.doorModelCode ? { doorModelCode: part.doorModelCode } : {}),
      ...(part.ralCode ? { ralCode: part.ralCode } : {}),
      ...(part.ralNameFa ? { ralNameFa: part.ralNameFa } : {}),
      ...(part.colorAssignMode ? { colorAssignMode: part.colorAssignMode } : {}),
      ...(part.displayColor ? { displayColor: part.displayColor } : {}),
    },
    material: {
      ...designSnapshot.material,
      ...(part.displayColor ? { displayColor: part.displayColor } : {}),
    },
  };
}

function withParametricSnapshots(parts: Array<RawPartItem & { displayColor?: string }>): RawPartItem[] {
  return parts.map((part) => {
    const lengthMm = Number(part.length || part.height || 0);
    const widthMm = Number(part.width || 0);
    if (!(lengthMm > 0 && widthMm > 0)) return part;
    const rawSnap = snapshotFromImportedPart({
      id: part.id,
      name: part.name,
      lengthMm,
      widthMm,
      thicknessMm: part.thickness,
      material: part.material,
      materialId: part.materialId,
      isDoor: part.isDoor,
      isCnc: part.isCnc,
      edges: part.edges,
      designSource: "PARAMETRIC",
      allowOutlineFallback: true,
      notes: part.notes,
    });
    const designSnapshot = enrichQuickDoorSnapshot(rawSnap, part);
    const { displayColor: _omitDisplayColor, ...restPart } = part;
    return designSnapshot ? { ...restPart, designSnapshot } : restPart;
  });
}

export type UnitType = "base_standard" | "base_drawers" | "wall_standard" | "tall_oven" | "door_only";
export type ParametricSubMode = "quick" | "blum_3d" | "door_studio";

interface ParametricDesignBranchProps {
  onNestingReady: (parts: RawPartItem[]) => void;
  onAddParts?: (parts: RawPartItem[], customParts?: CustomPartItem[]) => void;
  onDoorUnitsSync?: (parts: RawPartItem[], customParts: CustomPartItem[]) => boolean | void;
  onProductTypeChange?: (type: ProductType) => void;
  customUnits?: CustomPartItem[];
  setCustomUnits?: React.Dispatch<React.SetStateAction<CustomPartItem[]>>;
  technicalReadinessStatus?: TechnicalReadinessStatus;
  setTechnicalReadinessStatus?: (status: TechnicalReadinessStatus) => void;
  doorMaterial?: string;
  bodyMaterial?: string;
  hardwareScope?: "WORKSHOP" | "ON_SITE" | "INSTALLER" | "NONE";
}

export function ParametricDesignBranch({
  onNestingReady,
  onAddParts,
  onDoorUnitsSync,
  onProductTypeChange,
  customUnits: controlledCustomUnits,
  setCustomUnits: setControlledCustomUnits,
  technicalReadinessStatus = "READY_DESIGN",
  setTechnicalReadinessStatus,
  doorMaterial: propDoorMaterial,
  bodyMaterial: propBodyMaterial,
  hardwareScope = "WORKSHOP",
}: ParametricDesignBranchProps) {
  const [subMode, setSubMode] = React.useState<ParametricSubMode>("quick");
  const [localCustomUnits, setLocalCustomUnits] = React.useState<CustomPartItem[]>([]);
  const effectiveCustomUnits = controlledCustomUnits ?? localCustomUnits;
  const customUnitsRef = React.useRef<CustomPartItem[]>(effectiveCustomUnits);
  customUnitsRef.current = effectiveCustomUnits;

  const setEffectiveCustomUnits: React.Dispatch<React.SetStateAction<CustomPartItem[]>> = React.useCallback(
    (update) => {
      const next = typeof update === "function" ? update(customUnitsRef.current) : update;
      const nextRaw = next.map((u, idx) => customPartToRawPart(u, idx));
      if (onDoorUnitsSync) {
        const accepted = onDoorUnitsSync(nextRaw, next);
        if (accepted === false) return;
      }
      customUnitsRef.current = next;
      if (setControlledCustomUnits) {
        setControlledCustomUnits(next);
      } else {
        setLocalCustomUnits(next);
      }
      if (!onDoorUnitsSync && !setControlledCustomUnits && onAddParts) {
        onAddParts(nextRaw, next);
      }
      if (
        next.length > 0 &&
        next.every((u) => u.section === "DOOR" || u.isDoor || u.partType === "DOOR" || u.partType === "GLASS")
      ) {
        onProductTypeChange?.("DOOR");
      }
    },
    [setControlledCustomUnits, onDoorUnitsSync, onAddParts, onProductTypeChange],
  );
  const [localReadiness, setLocalReadiness] = React.useState<TechnicalReadinessStatus>(technicalReadinessStatus);
  const effectiveReadiness = setTechnicalReadinessStatus ? technicalReadinessStatus : localReadiness;
  const handleReadinessChange = setTechnicalReadinessStatus ?? setLocalReadiness;
  const [unitType, setUnitType] = React.useState<UnitType>("base_standard");
  const [width, setWidth] = React.useState<number>(800);
  const [height, setHeight] = React.useState<number>(850);
  const [depth, setDepth] = React.useState<number>(560);
  const [thickness] = React.useState<number>(16);
  const [plinthHeight, setPlinthHeight] = React.useState<number>(100);
  const [shelvesCount, setShelvesCount] = React.useState<number>(1);
  const [doorStyle, setDoorStyle] = React.useState<string>("shaker");
  const [doorThickness, setDoorThickness] = React.useState<number>(18);
  const [selectedPlusChoobCode, setSelectedPlusChoobCode] = React.useState<string | null>(null);
  const [showUnitDoorGallery, setShowUnitDoorGallery] = React.useState<boolean>(false);
  const [ralState, setRalState] = React.useState<{
    mode: ColorAssignmentMode;
    ralCode: string;
    ralNameFa: string;
    hex: string;
  }>({ mode: "UNASSIGNED", ralCode: "", ralNameFa: "", hex: "" });
  const [ralExplicitlyDeferred, setRalExplicitlyDeferred] = React.useState<boolean>(false);
  const [bodyMaterial, setBodyMaterial] = React.useState<string>(() =>
    matchQuickMaterialKey(propBodyMaterial, "white_16"),
  );
  const [doorMaterial, setDoorMaterial] = React.useState<string>(() =>
    matchQuickMaterialKey(propDoorMaterial, "walnut_18"),
  );

  const selectedPlusChoobDoor = React.useMemo(
    () => getPlusChoobDoorByCode(selectedPlusChoobCode ?? undefined),
    [selectedPlusChoobCode],
  );

  const handleSelectPlusChoobDoor = React.useCallback((door: PlusChoobDoorEntry) => {
    setSelectedPlusChoobCode(door.code);
    setDoorThickness(door.thicknessesMm[0] ?? 18);
    if (door.series === "DL") {
      setDoorStyle("fluted");
    } else if (door.studioStyleId === "double_frame" || door.studioStyleId === "raised_panel") {
      setDoorStyle("double_frame");
    } else {
      setDoorStyle("shaker");
    }
  }, []);

  React.useEffect(() => {
    if (propBodyMaterial?.trim()) {
      setBodyMaterial(matchQuickMaterialKey(propBodyMaterial, "white_16"));
    }
  }, [propBodyMaterial]);

  React.useEffect(() => {
    if (propDoorMaterial?.trim()) {
      setDoorMaterial(matchQuickMaterialKey(propDoorMaterial, "walnut_18"));
    }
  }, [propDoorMaterial]);

  const quickInstanceSeqRef = React.useRef(0);

  // همگام‌سازی ابعاد اولیه با تغییر نوع یونیت
  const handleUnitTypeChange = (type: UnitType) => {
    setUnitType(type);
    if (type === "wall_standard") {
      setWidth(800);
      setHeight(720);
      setDepth(340);
      setPlinthHeight(0);
    } else if (type === "tall_oven") {
      setWidth(600);
      setHeight(2150);
      setDepth(580);
      setPlinthHeight(100);
    } else if (type === "base_drawers") {
      setWidth(600);
      setHeight(850);
      setDepth(560);
      setPlinthHeight(100);
    } else if (type === "door_only") {
      setWidth(400);
      setHeight(720);
      setDepth(18);
      setPlinthHeight(0);
    } else {
      setWidth(800);
      setHeight(850);
      setDepth(560);
      setPlinthHeight(100);
    }
  };

  // محاسبه مهندسی قطعات یونیت پارامتریک
  const computedParts: RawPartItem[] = React.useMemo(() => {
    const parts: Array<RawPartItem & { displayColor?: string }> = [];
    const carcassH = Math.max(200, height - plinthHeight);
    const innerW = Math.max(100, width - 2 * thickness);
    const bodyMat = resolveQuickMaterialInfo(bodyMaterial, thickness);
    const doorMat = resolveQuickMaterialInfo(doorMaterial, doorThickness);
    const doorModelCode = selectedPlusChoobDoor?.code;
    const assignedRalCode = ralState.mode !== "UNASSIGNED" && ralState.ralCode ? ralState.ralCode : undefined;
    const assignedRalNameFa = assignedRalCode ? ralState.ralNameFa || undefined : undefined;
    const doorDisplayColor =
      assignedRalCode && ralState.hex
        ? ralState.hex
        : selectedPlusChoobDoor?.defaultColorHex;
    const doorExtraNotes = [
      doorModelCode ? `مدل پلاس چوب: ${doorModelCode}` : "",
      assignedRalCode ? `رنگ: ${assignedRalCode}${assignedRalNameFa ? ` (${assignedRalNameFa})` : ""}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const doorMetaFields: Partial<RawPartItem> & { displayColor?: string } = {
      ...(doorModelCode ? { doorModelCode } : {}),
      ...(assignedRalCode
        ? {
            ralCode: assignedRalCode,
            ...(assignedRalNameFa ? { ralNameFa: assignedRalNameFa } : {}),
            colorAssignMode: ralState.mode,
          }
        : ralExplicitlyDeferred
          ? { colorAssignMode: "UNASSIGNED" as ColorAssignmentMode }
          : {}),
      ...(doorDisplayColor ? { displayColor: doorDisplayColor } : {}),
    };

    if (unitType === "door_only") {
      parts.push({
        id: "p-door-single",
        name: selectedPlusChoobDoor
          ? `درب پلاس چوب ${selectedPlusChoobDoor.code}`
          : `درب ${doorStyle === "shaker" ? "ابزارخورده شیکر" : doorStyle === "double_frame" ? "دوبل قاب‌دار" : doorStyle === "fluted" ? "شیاردار فلوت" : "ساده ممبران"}`,
        count: 1,
        width,
        height,
        length: height,
        thickness: doorThickness,
        material: doorMat.label,
        materialId: doorMat.id,
        allowRotation: !doorMat.isWood,
        edges: { top: true, bottom: true, left: true, right: true },
        edgeThickness: 2,
        isDoor: true,
        isCnc: Boolean(selectedPlusChoobDoor) || doorStyle !== "flat",
        ignoreSectionRun: true,
        notes: [
          selectedPlusChoobDoor ? selectedPlusChoobDoor.cncBadgeFa : `مدل درب: ${doorStyle} + جای کاسه لولا`,
          doorExtraNotes,
        ]
          .filter(Boolean)
          .join(" · "),
        ...doorMetaFields,
      });
      return withParametricSnapshots(parts);
    }

    // ۱. دیواره‌های طرفین (۲ عدد)
    parts.push({
      id: "p-gables",
      name: "دیواره طرفین",
      count: 2,
      width: depth,
      height: carcassH,
      length: carcassH,
      thickness,
      material: bodyMat.label,
      materialId: bodyMat.id,
      allowRotation: !bodyMat.isWood,
      edges: { top: true, bottom: true, left: true, right: false },
      edgeThickness: 2,
      ignoreSectionRun: true,
      notes: "شیار فیبر پشت ۱۶ میل + نوار لبه جلو ۲ میل",
    });

    // ۲. کف یونیت
    parts.push({
      id: "p-bottom",
      name: "کف یونیت اصلی",
      count: 1,
      width: depth,
      height: innerW,
      length: innerW,
      thickness,
      material: bodyMat.label,
      materialId: bodyMat.id,
      allowRotation: !bodyMat.isWood,
      edges: { top: true, bottom: false, left: false, right: false },
      edgeThickness: 2,
      ignoreSectionRun: true,
      notes: "نوار لبه جلو ۲ میل",
    });

    // ۳. سقف یا قیدها
    if (unitType === "wall_standard") {
      parts.push({
        id: "p-top-full",
        name: "طاق کامل بالای یونیت هوایی",
        count: 1,
        width: depth,
        height: innerW,
        length: innerW,
        thickness,
        material: bodyMat.label,
        materialId: bodyMat.id,
        allowRotation: !bodyMat.isWood,
        edges: { top: true, bottom: false, left: false, right: false },
        edgeThickness: 2,
        ignoreSectionRun: true,
      });
    } else {
      parts.push({
        id: "p-stretchers",
        name: "قیدهای مهار سقف (۲ عدد)",
        count: 2,
        width: 100,
        height: innerW,
        length: innerW,
        thickness,
        material: bodyMat.label,
        materialId: bodyMat.id,
        allowRotation: !bodyMat.isWood,
        edges: { top: true, bottom: false, left: false, right: false },
        edgeThickness: 1,
        ignoreSectionRun: true,
      });
    }

    // ۴. فیبر پشت‌بند ۴ میل
    const backH = carcassH - 12;
    const backW = innerW + 16;
    parts.push({
      id: "p-back",
      name: "فیبر پشت‌بند شیارخورده",
      count: 1,
      width: backW,
      height: backH,
      length: backH,
      thickness: 4,
      material: "فیبر پشت ۳ یا ۴ میل",
      materialId: "fiber_4",
      allowRotation: true,
      edges: { top: false, bottom: false, left: false, right: false },
      edgeThickness: 0,
      ignoreSectionRun: true,
      notes: "ابعاد داخل شیار بدنه",
    });

    // ۵. طبقات متحرک
    if (shelvesCount > 0 && unitType !== "base_drawers") {
      parts.push({
        id: "p-shelf",
        name: `طبقه متحرک میانی (${shelvesCount} عدد)`,
        count: shelvesCount,
        width: Math.max(100, depth - 25),
        height: Math.max(100, innerW - 4),
        length: Math.max(100, innerW - 4),
        thickness,
        material: bodyMat.label,
        materialId: bodyMat.id,
        allowRotation: !bodyMat.isWood,
        edges: { top: true, bottom: false, left: false, right: false },
        edgeThickness: 2,
        ignoreSectionRun: true,
        notes: "نوار لبه جلو ۲ میل ضدآب",
      });
    }

    // ۶. درب‌ها یا پیشانی کشوها
    if (unitType === "base_drawers") {
      const drawerFrontH = Math.round((carcassH - 12) / 3);
      const drawerFrontW = width - 4;
      parts.push({
        id: "p-drawer-fronts",
        name: selectedPlusChoobDoor
          ? `پیشانی کشو (${selectedPlusChoobDoor.code} · ۳ عدد)`
          : "پیشانی کشو قابلمه‌ای (۳ عدد)",
        count: 3,
        width: drawerFrontW,
        height: drawerFrontH,
        length: drawerFrontH,
        thickness: doorThickness,
        material: doorMat.label,
        materialId: doorMat.id,
        allowRotation: !doorMat.isWood,
        edges: { top: true, bottom: true, left: true, right: true },
        edgeThickness: 2,
        isDoor: true,
        isCnc: Boolean(selectedPlusChoobDoor) || doorStyle !== "flat",
        ignoreSectionRun: true,
        ...(doorExtraNotes ? { notes: doorExtraNotes } : {}),
        ...doorMetaFields,
      });
    } else {
      const doorH = carcassH - 4;
      const doorW = width >= 600 ? Math.round((width - 6) / 2) : width - 4;
      const doorCount = width >= 600 ? 2 : 1;

      parts.push({
        id: "p-unit-doors",
        name: selectedPlusChoobDoor
          ? `درب ${doorCount === 2 ? "جفت دو لنگه" : "تک لنگه"} (${selectedPlusChoobDoor.code})`
          : `درب ${doorCount === 2 ? "جفت دو لنگه" : "تک لنگه"} یونیت`,
        count: doorCount,
        width: doorW,
        height: doorH,
        length: doorH,
        thickness: doorThickness,
        material: doorMat.label,
        materialId: doorMat.id,
        allowRotation: !doorMat.isWood,
        edges: { top: true, bottom: true, left: true, right: true },
        edgeThickness: 2,
        isDoor: true,
        isCnc: Boolean(selectedPlusChoobDoor) || doorStyle !== "flat",
        ignoreSectionRun: true,
        notes: [
          hardwareScope === "NONE" ? "" : "سوراخ کاسه لولا ۳۵ میل",
          doorExtraNotes,
        ]
          .filter(Boolean)
          .join(" · "),
        ...doorMetaFields,
      });
    }

    return withParametricSnapshots(parts);
  }, [
    unitType,
    width,
    height,
    depth,
    thickness,
    plinthHeight,
    shelvesCount,
    doorStyle,
    doorThickness,
    bodyMaterial,
    doorMaterial,
    selectedPlusChoobDoor,
    ralState,
    ralExplicitlyDeferred,
    hardwareScope,
  ]);

  const materializeQuickParts = React.useCallback((): RawPartItem[] => {
    quickInstanceSeqRef.current += 1;
    const instanceId = `quick-${Date.now().toString(36)}-${quickInstanceSeqRef.current}-${Math.random().toString(36).slice(2, 6)}`;
    return computedParts.map((part, idx) => {
      const scopedId = `${instanceId}:${part.id || `part-${idx + 1}`}`;
      const lengthMm = Number(part.length || part.height || 0);
      const widthMm = Number(part.width || 0);
      const edgeMm = part.edgeThickness ?? 2;
      const sideStr = (on?: boolean) => (on && edgeMm > 0 ? `PVC ${edgeMm}mm` : "-");
      const rawSnap =
        lengthMm > 0 && widthMm > 0
          ? snapshotFromImportedPart({
              id: scopedId,
              name: part.name,
              lengthMm,
              widthMm,
              thicknessMm: part.thickness,
              material: part.material,
              materialId: part.materialId,
              isDoor: part.isDoor,
              isCnc: part.isCnc,
              grain: part.allowRotation ? "NONE" : "VERTICAL",
              edges: part.edges,
              edgeL1: sideStr(part.edges?.top),
              edgeL2: sideStr(part.edges?.bottom),
              edgeW1: sideStr(part.edges?.left),
              edgeW2: sideStr(part.edges?.right),
              designInstanceId: instanceId,
              designSource: "PARAMETRIC",
              allowOutlineFallback: true,
              notes: part.notes,
            })
          : undefined;
      const prevSnapDisplay = part.designSnapshot?.material?.displayColor;
      const designSnapshot =
        enrichQuickDoorSnapshot(rawSnap ?? null, {
          ...part,
          displayColor: prevSnapDisplay,
        }) ?? part.designSnapshot;
      return {
        ...part,
        id: scopedId,
        baseId: scopedId,
        designInstanceId: instanceId,
        ignoreSectionRun: true,
        designSnapshot,
      };
    });
  }, [computedParts]);

  const totalPieces = computedParts.reduce((sum, p) => sum + p.count, 0);
  const hasCustomBodyProp = Boolean(propBodyMaterial?.trim() && !(matchQuickMaterialKey(propBodyMaterial, "white_16") in MATERIALS_CATALOG));
  const hasCustomDoorProp = Boolean(propDoorMaterial?.trim() && !(matchQuickMaterialKey(propDoorMaterial, "walnut_18") in MATERIALS_CATALOG));

  return (
    <div className="space-y-6 text-foreground font-sans" dir="rtl">
      {/* انتخابگر زیرحالت طراحی پارامتریک (سریع | ۳ بعدی بلوم | استودیو درب چندردیفه) */}
      <div className="flex flex-wrap items-center gap-2 bg-muted/40 p-1.5 rounded-2xl border border-border/70">
        <button
          type="button"
          onClick={() => setSubMode("quick")}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
            subMode === "quick"
              ? "bg-primary text-primary-foreground shadow-xs"
              : "text-muted-foreground hover:bg-muted"
          }`}
        >
          <Sliders className="size-3.5" />
          <span>طراح سریع پارامتریک</span>
        </button>
        <button
          type="button"
          onClick={() => setSubMode("blum_3d")}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
            subMode === "blum_3d"
              ? "bg-violet-600 text-white shadow-xs"
              : "text-muted-foreground hover:bg-muted"
          }`}
        >
          <Box className="size-3.5" />
          <span>طراح هوشمند یونیت ۳D</span>
        </button>
        <button
          type="button"
          onClick={() => setSubMode("door_studio")}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
            subMode === "door_studio"
              ? "bg-purple-600 text-white shadow-xs"
              : "text-muted-foreground hover:bg-muted"
          }`}
        >
          <DoorOpen className="size-3.5" />
          <span>سفارش چندردیفه درب، روکش و CNC</span>
        </button>
      </div>

      {subMode === "blum_3d" && (
        <CabinetUnitConfigurator
          doorMaterial={propDoorMaterial || undefined}
          bodyMaterial={propBodyMaterial || undefined}
          hardwareScope={hardwareScope}
          onAddParts={(newParts) => {
            const mappedCustom = newParts.map((p) => ({ ...p, section: p.section || "CABINET" }));
            const mappedRaw = mappedCustom.map((u, idx) => customPartToRawPart(u, idx));
            if (onAddParts) {
              onAddParts(mappedRaw, mappedCustom);
            } else {
              onNestingReady(mappedRaw);
            }
          }}
        />
      )}

      {subMode === "door_studio" && (
        <div className="space-y-4">
          <CabinetDoorStep2
            customUnits={effectiveCustomUnits}
            setCustomUnits={setEffectiveCustomUnits}
            technicalReadinessStatus={effectiveReadiness}
            setTechnicalReadinessStatus={handleReadinessChange}
            doorMaterial={propDoorMaterial || "MDF ۱۶ میل"}
            hardwareScope={hardwareScope}
            hideReadinessSelector
          />
          {effectiveCustomUnits.length > 0 && (
            <div className="flex justify-end">
              <Button
                type="button"
                onClick={() => onNestingReady(effectiveCustomUnits.map((u, idx) => customPartToRawPart(u, idx)))}
                className="font-bold bg-primary text-primary-foreground shadow-sm"
              >
                <Scissors className="size-4 ml-1.5" />
                ارسال {toFa(effectiveCustomUnits.reduce((s, u) => s + (u.count || 1), 0))} لنگه/قطعه به چیدمان ورق ←
              </Button>
            </div>
          )}
        </div>
      )}

      {subMode === "quick" && (
      <>
      {/* انتخاب مدل یونیت */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {[
          { type: "base_standard", label: "زمینی ۲ درب", desc: "یونیت استاندارد آشپزخانه" },
          { type: "base_drawers", label: "زمینی ۳ کشو", desc: "کشوهای ریل آرام‌بند" },
          { type: "wall_standard", label: "هوایی دو درب", desc: "عمق ۳۴ سانتیمتر" },
          { type: "tall_oven", label: "کمد قدی فر/ماکرو", desc: "ارتفاع ۲۱۵ سانتیمتر" },
          { type: "door_only", label: "فقط درب / نما", desc: "تک لنگه ممبران یا CNC" },
        ].map((item) => (
          <button
            key={item.type}
            type="button"
            onClick={() => handleUnitTypeChange(item.type as UnitType)}
            className={`p-3 rounded-xl border text-right transition-all flex flex-col justify-between ${
              unitType === item.type
                ? "bg-primary/10 border-primary text-primary shadow-xs ring-2 ring-primary/20"
                : "bg-card border-border/70 hover:bg-muted/50 text-muted-foreground"
            }`}
          >
            <div className="font-bold text-xs">{item.label}</div>
            <div className="text-[10px] opacity-75 mt-1">{item.desc}</div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* ستون راست (کنترل‌های پارامتریک): ۴ ستون */}
        <div className="lg:col-span-5 space-y-4 bg-card p-5 rounded-2xl border border-border/70 shadow-xs">
          <div className="flex items-center gap-2 border-b border-border/60 pb-3">
            <Sliders className="size-4 text-primary" />
            <span className="text-xs font-bold">پارامترهای فنی یونیت (میلی‌متر)</span>
          </div>

          <div className="space-y-3 text-xs">
            {/* عرض */}
            <div className="space-y-1">
              <div className="flex justify-between font-medium">
                <span>عرض کل یونیت:</span>
                <span className="font-mono font-bold text-primary">{toFa(width)} mm</span>
              </div>
              <Slider
                min={300}
                max={1200}
                step={10}
                value={[width]}
                onValueChange={(v) => setWidth(v[0])}
              />
            </div>

            {/* ارتفاع */}
            <div className="space-y-1">
              <div className="flex justify-between font-medium">
                <span>ارتفاع کل یونیت:</span>
                <span className="font-mono font-bold text-primary">{toFa(height)} mm</span>
              </div>
              <Slider
                min={300}
                max={2400}
                step={10}
                value={[height]}
                onValueChange={(v) => setHeight(v[0])}
              />
            </div>

            {/* عمق */}
            {unitType !== "door_only" && (
              <div className="space-y-1">
                <div className="flex justify-between font-medium">
                  <span>عمق بدنه یونیت:</span>
                  <span className="font-mono font-bold text-primary">{toFa(depth)} mm</span>
                </div>
                <Slider
                  min={250}
                  max={700}
                  step={10}
                  value={[depth]}
                  onValueChange={(v) => setDepth(v[0])}
                />
              </div>
            )}

            {/* ارتفاع پاخور و تعداد طبقات */}
            {unitType !== "door_only" && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <label htmlFor="quick-plinth-input" className="text-[11px] font-bold text-muted-foreground">
                    ارتفاع پاخور (mm):
                  </label>
                  <NumericInput
                    id="quick-plinth-input"
                    aria-label="ارتفاع پاخور"
                    min={0}
                    max={500}
                    step={10}
                    value={plinthHeight}
                    onChange={(val) => setPlinthHeight(val)}
                    className="h-8 text-xs font-mono font-bold"
                  />
                </div>
                {unitType !== "base_drawers" && (
                  <div className="space-y-1">
                    <label htmlFor="quick-shelves-input" className="text-[11px] font-bold text-muted-foreground">
                      تعداد طبقات:
                    </label>
                    <NumericInput
                      id="quick-shelves-input"
                      aria-label="تعداد طبقات"
                      min={0}
                      max={12}
                      step={1}
                      value={shelvesCount}
                      onChange={(val) => setShelvesCount(val)}
                      className="h-8 text-xs font-mono font-bold"
                    />
                  </div>
                )}
              </div>
            )}

            {/* متریال و سبک درب */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="space-y-1">
                <label htmlFor="quick-door-style" className="text-[11px] font-bold text-muted-foreground">سبک درب / ابزار CNC:</label>
                <select
                  id="quick-door-style"
                  value={doorStyle}
                  onChange={(e) => {
                    setDoorStyle(e.target.value);
                    setSelectedPlusChoobCode(null);
                  }}
                  className="w-full h-8 text-xs rounded-md border border-input bg-background px-2 font-medium"
                >
                  <option value="flat">ساده (مدرن / هایگلاس)</option>
                  <option value="shaker">کلاسیک شیکر (CNC)</option>
                  <option value="double_frame">دوبل قاب‌دار نئوکلاسیک</option>
                  <option value="fluted">شیاردار آکاردئونی (لاینر)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="quick-door-material" className="text-[11px] font-bold text-muted-foreground">جنس درب‌ها و نما:</label>
                <select
                  id="quick-door-material"
                  aria-label="جنس درب‌ها و نما"
                  value={doorMaterial}
                  onChange={(e) => setDoorMaterial(e.target.value)}
                  className="w-full h-8 text-xs rounded-md border border-input bg-background px-2 font-medium"
                >
                  {hasCustomDoorProp && propDoorMaterial && (
                    <option value={propDoorMaterial.trim()}>{propDoorMaterial.trim()}</option>
                  )}
                  <option value="white_16">ام‌دی‌اف سفید صابونی</option>
                  <option value="walnut_18">گردو طبیعی رگه‌دار (۱۸ میل)</option>
                  <option value="oak_18">بلوط طبیعی رگه‌دار (۱۸ میل)</option>
                  <option value="highgloss_16">هایگلاس سفید براق</option>
                </select>
              </div>

              {unitType !== "door_only" && (
                <div className="space-y-1 col-span-2">
                  <label htmlFor="quick-body-material" className="text-[11px] font-bold text-muted-foreground">جنس بدنه یونیت:</label>
                  <select
                    id="quick-body-material"
                    aria-label="جنس بدنه یونیت"
                    value={bodyMaterial}
                    onChange={(e) => setBodyMaterial(e.target.value)}
                    className="w-full h-8 text-xs rounded-md border border-input bg-background px-2 font-medium"
                  >
                    {hasCustomBodyProp && propBodyMaterial && (
                      <option value={propBodyMaterial.trim()}>{propBodyMaterial.trim()}</option>
                    )}
                    <option value="white_16">ام‌دی‌اف سفید صابونی (۱۶ میل)</option>
                    <option value="highgloss_16">هایگلاس براق سفید (۱۶ میل)</option>
                    <option value="oak_18">بلوط طبیعی / روکش چوب (۱۸ میل)</option>
                    <option value="walnut_18">گردو طبیعی / روکش چوب (۱۸ میل)</option>
                  </select>
                </div>
              )}

              {/* ضخامت ورق درب (16 / 18 / 25 mm) */}
              <div className="space-y-1.5 col-span-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-muted-foreground">ضخامت ورق درب (mm):</span>
                  {selectedPlusChoobDoor && (
                    <span className="text-[10px] font-mono text-sky-700 dark:text-sky-300" dir="ltr">
                      مجاز {selectedPlusChoobDoor.code}: {selectedPlusChoobDoor.thicknessLabelFa}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="ضخامت ورق درب (mm)">
                  {[16, 18, 25].map((mm) => {
                    const isAllowed = !selectedPlusChoobDoor || selectedPlusChoobDoor.thicknessesMm.includes(mm);
                    const isActive = doorThickness === mm;
                    return (
                      <button
                        key={mm}
                        type="button"
                        aria-pressed={isActive}
                        disabled={!isAllowed}
                        onClick={() => setDoorThickness(mm)}
                        className={`h-8 rounded-md border text-xs font-mono font-bold transition-colors ${
                          isActive
                            ? "border-primary bg-primary text-primary-foreground"
                            : isAllowed
                              ? "border-border bg-background hover:bg-muted text-foreground"
                              : "border-border/40 bg-muted/30 text-muted-foreground/50 cursor-not-allowed line-through"
                        }`}
                      >
                        {toFa(mm)} میل
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-border/60 space-y-2">
            <Button
              type="button"
              onClick={() => onNestingReady(materializeQuickParts())}
              className="w-full font-bold bg-primary text-primary-foreground shadow-sm hover:opacity-95"
            >
              <Scissors className="size-4 ml-1.5" />
              تأیید طرح و ارسال {toFa(totalPieces)} قطعه به چیدمان ورق ←
            </Button>
            {onAddParts && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const stamped = materializeQuickParts();
                  onAddParts(
                    stamped,
                    stamped.map((p, idx) => rawPartToCustomPart(p, idx)),
                  );
                }}
                className="w-full font-bold text-xs"
              >
                افزودن به قطعات سفارش (حفظ قطعات قبلی)
              </Button>
            )}
          </div>
        </div>

        {/* ستون چپ (پیش‌نمایش سه‌بعدی و جدول فهرست قطعات استخراج‌شده): ۷ ستون */}
        <div className="lg:col-span-7 space-y-4">
          {unitType === "door_only" ? (
            <PlusChoobDoorGallery
              selectedCode={selectedPlusChoobCode}
              onSelectDoor={handleSelectPlusChoobDoor}
              onClearSelection={() => setSelectedPlusChoobCode(null)}
            />
          ) : (
            <div className="rounded-2xl border bg-card p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <span className="text-xs font-black text-foreground">
                    طرح درب CNC پلاس چوب روی این یونیت
                  </span>
                  <p className="text-[11px] text-muted-foreground">
                    {selectedPlusChoobDoor
                      ? `مدل انتخاب‌شده: ${selectedPlusChoobDoor.code} (${selectedPlusChoobDoor.titleFa})`
                      : "می‌توانید یکی از ۳۴ مدل درب CNC پلاس چوب را به درب‌های این یونیت اختصاص دهید."}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs font-bold"
                  onClick={() => setShowUnitDoorGallery((v) => !v)}
                >
                  {showUnitDoorGallery
                    ? "بستن کاتالوگ درب پلاس چوب"
                    : "انتخاب طرح درب پلاس چوب (۳۴ مدل CNC)"}
                </Button>
              </div>
              {showUnitDoorGallery && (
                <PlusChoobDoorGallery
                  compact
                  selectedCode={selectedPlusChoobCode}
                  onSelectDoor={handleSelectPlusChoobDoor}
                  onClearSelection={() => setSelectedPlusChoobCode(null)}
                />
              )}
            </div>
          )}

          <RalColorSection
            compact
            value={ralState}
            onSelectRal={(entry) => {
              setRalExplicitlyDeferred(false);
              setRalState({
                mode: entry.system ?? "RAL",
                ralCode: entry.ralCode,
                ralNameFa: entry.nameFa,
                hex: entry.hex,
              });
            }}
            onSelectCustom={(code, hex, nameFa) => {
              setRalExplicitlyDeferred(false);
              setRalState({
                mode: "CUSTOM",
                ralCode: code,
                ralNameFa: nameFa || code,
                hex,
              });
            }}
            onDeferColor={() => {
              setRalExplicitlyDeferred(true);
              setRalState({ mode: "UNASSIGNED", ralCode: "", ralNameFa: "", hex: "" });
            }}
          />
          <Card className="p-4 border-border/70 overflow-hidden bg-card">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold flex items-center gap-1.5">
                <Eye className="size-4 text-primary" />
                فهرست قطعات مهندسی استخراج‌شده ({toFa(totalPieces)} عدد)
              </span>
              <Badge variant="outline" className="text-[10px] bg-muted">
                آماده برای Nesting
              </Badge>
            </div>

            <div className="max-h-[360px] overflow-y-auto rounded-lg border border-border/60">
              <table className="w-full text-xs">
                <thead className="bg-muted/70 text-muted-foreground sticky top-0">
                  <tr className="border-b border-border/60">
                    <th className="p-2 text-right">نام قطعه</th>
                    <th className="p-2 text-center">طول (mm)</th>
                    <th className="p-2 text-center">عرض (mm)</th>
                    <th className="p-2 text-center">تعداد</th>
                    <th className="p-2 text-right">جنس</th>
                    <th className="p-2 text-center">چرخش</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {computedParts.map((p, idx) => (
                    <tr key={idx} className="hover:bg-muted/20">
                      <td className="p-2 font-medium">{p.name}</td>
                      <td className="p-2 text-center font-mono font-bold">{toFa(p.height || p.length)}</td>
                      <td className="p-2 text-center font-mono font-bold">{toFa(p.width)}</td>
                      <td className="p-2 text-center font-bold text-primary">{toFa(p.count)}</td>
                      <td className="p-2 text-muted-foreground truncate max-w-[120px]">{p.material}</td>
                      <td className="p-2 text-center">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                          p.allowRotation ? "text-emerald-500 bg-emerald-500/10" : "text-amber-500 bg-amber-500/10"
                        }`}>
                          {p.allowRotation ? "آزاد" : "قفل"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
      </>
      )}
    </div>
  );
}
