import {
  type StudioDraft,
  type RoomCalibration,
  roomCalibrationSchema,
  compileStudioDraftToOrderPlan,
  PRESS_REVIEW,
  resolveCabinetCalcSettings,
} from "@warehouse-os/wood-engine";
import { formOf, roomUnit, checkedRoom } from "./room-model";
import { assemblyOf } from "./board-furniture";
import { createKardoWorkshopStandards } from "./studio-presets";
import { isPartOrLayerLocked } from "./studio-store";
import { studioPlanToWizardNestingParts } from "./studio-wizard-adapter";
import { outputProblem } from "./room-output";

export function measurements(d: StudioDraft): RoomCalibration {
  const std = d.workshopStandards;
  if (std?.roomCalibration) return std.roomCalibration;
  const calc = resolveCabinetCalcSettings(std, d.projectSettings);
  const h = calc.drawersAndHardware,
    e = calc.edgeAndCutting;
  const preset = std?.cabinetCalc ?? d.projectSettings?.cabinetCalc;
  const sheet = preset
    ? calc.units.boardThicknessMm
    : (d.projectDefaults.thicknessMm ?? 16);
  const doorSide = preset ? calc.doors.widthGapMm / 2 : 2;
  return {
    sheetStock: "project",
    drawerStock: "raw_mdf_16",
    bottomStock: "hdf_8mm",
    backStock:
      preset && calc.carcass.backThicknessMm === 3 ? "fiber_3mm" : "project",
    stockTolerance: 0.2,
    sheet,
    back: preset ? calc.carcass.backThicknessMm : sheet,
    drawerSide: h.drawerBoxSideThicknessMm,
    drawerBottom: h.drawerBottomThicknessMm,
    bodyEdge: e.carcassEdgeBandMm,
    faceEdge: e.doorEdgeBandMm,
    deduct: e.deductEdgeBandFromCut,
    web: preset ? h.minRemainingWebMm : (std?.minRemainingWebMm ?? 4),
    cutter: Number(
      /(\d+(?:\.\d+)?)\s*MM/i.exec(
        d.projectSettings?.selectedCncToolId ?? "",
      )?.[1] ?? 6,
    ),
    kerf:
      std?.sawLimits?.sawKerfMm ??
      (preset ? e.sawKerfMm : (std?.sawKerfMm ?? 3.2)),
    hinges: false,
    cupDiameter: h.hingeCupDiameterMm,
    cupDepth: h.hingeCupDepthMm,
    cupEdge: h.hingeEdgeOffsetMm,
    cupEnd: h.hingeTopBottomOffsetMm,
    cupCount: 2,
    slides: false,
    slideGap: preset ? h.drawerSlideClearancePerSideMm : 13,
    slideFront: calc.carcass.system32FrontSetbackMm,
    slidePitch: calc.carcass.system32PitchMm,
    slideHeight: 32,
    slideDiameter: 3,
    slideDepth: 8,
    doorSide,
    doorMiddle: preset ? calc.doors.widthGapMm : 2,
    doorVertical: preset ? calc.doors.baseHeightGapMm / 2 : 2,
    drawerGap: 3,
    drawerEdge: doorSide,
    shelfGap: 0,
  };
}
export function calibrateRoom(draft: StudioDraft, values: RoomCalibration) {
  const parsed = roomCalibrationSchema.safeParse(values);
  if (!parsed.success)
    throw Error(
      parsed.error.issues.find(
        (i) => i.code === "custom" && /[آ-ی]/.test(i.message),
      )?.message ??
        "ابعاد را به میلی‌متر تا یک رقم اعشار و تعداد لولا را بین ۲ و ۸ وارد کن.",
    );
  const roomCalibration = parsed.data;
  const next: StudioDraft = {
    ...draft,
    workshopStandards: {
      ...(draft.workshopStandards ?? createKardoWorkshopStandards()),
      roomCalibration,
    },
  };
  next.rows = draft.rows.map((row, index) => {
    const form = formOf(row);
    if (!form) return row;
    try {
      if (
        isPartOrLayerLocked(draft, row.studioRowId) ||
        assemblyOf(row).parts.some(
          (p) =>
            p.locked || isPartOrLayerLocked(draft, row.studioRowId, p.partId),
        )
      )
        throw Error("قفل قطعه یا لایه را بررسی کن.");
      return roomUnit(form, next, row);
    } catch (err) {
      throw Error(
        "یونیت " +
          (index + 1) +
          " · " +
          (err instanceof Error ? err.message : "بازسازی ناموفق"),
      );
    }
  });
  if (next.roomPlan) checkedRoom(next.roomPlan, next.rows);
  if (next.rows.some(formOf)) {
    const plan = compileStudioDraftToOrderPlan(next, {
      orderId: draft.orderId ?? "room",
    });
    const block = plan.dfm.issues.find(
      (i) => i.severity === "BLOCKED" && i.message !== PRESS_REVIEW,
    );
    if (block) throw Error(block.message);
    const parts = studioPlanToWizardNestingParts(plan).nestableRawParts;
    const issue = outputProblem(plan, parts);
    if (issue && !plan.dfm.issues.some((i) => i.message === PRESS_REVIEW))
      throw Error(issue);
  }
  return next;
}
