import { describe, expect, it } from "vitest";

import { setInstanceRun, toAppliedParts, deduplicateSharedParts } from "./apply";
import { buildDesignDxf } from "./dxf";
import {
  CABINET_DOOR_TEMPLATE_CODES,
  buildDoorRowBuild,
  cabinetDoorDefaults,
  cloneDoorRow,
  companionToPart,
  doorRowSummary,
  doorRowToParts,
  grooveMetrics,
  groupDoorRows,
  isDoorOnlyOrder,
  materializeDoorRow,
  newInstanceId,
  rowNeedsCnc,
  type DoorRowState,
} from "./door-row";
import { PLUS_CHOOB_DOORS } from "@/lib/plus-choob-catalog";
import { buildTemplate } from "./templates";
import type { DesignBuild } from "./types";

function flatRow(count: number, width = 400, height = 716): DoorRowState {
  return {
    instanceId: newInstanceId("test-flat"),
    templateCode: "KD-DOOR-FLAT",
    mode: "READY",
    name: `درب تخت ${width}×${height}`,
    count,
    params: cabinetDoorDefaults(width, height, 18),
  };
}

function glassGrooveRow(opts?: { left?: number; right?: number; pitch?: number; count?: number }): DoorRowState {
  return {
    instanceId: newInstanceId("test-glass"),
    templateCode: "KD-DOOR-GLASS",
    mode: "CUSTOM",
    name: "درب شیشه‌خور سفارشی",
    count: opts?.count ?? 2,
    params: {
      ...cabinetDoorDefaults(400, 716, 18),
      glass: true,
      borderLeft: opts?.left ?? 60,
      borderRight: opts?.right ?? 90,
      borderTop: 60,
      borderBottom: 60,
      grooveCount: 3,
      grooveDirection: "V",
      groovePitch: opts?.pitch ?? 15,
      grooveMargin: 5,
      grooveWidth: 6,
      rowMode: "CUSTOM",
    },
  };
}

describe("تجربهٔ ردیف درب کابینت — سناریوی تحویل", () => {
  it("چهار لنگه تخت + دو لنگه شیشه‌خور = جمع شش لنگه؛ بازخوانی پیش‌نویس هر دو طرح را برمی‌گرداند", () => {
    const flat = flatRow(4);
    const glass = glassGrooveRow();
    const flatParts = doorRowToParts(flat, buildDoorRowBuild(flat)!);
    const glassParts = doorRowToParts(glass, buildDoorRowBuild(glass)!);
    const saved = [...flatParts, ...glassParts];

    const rows = groupDoorRows(saved);
    expect(rows).toHaveLength(2);
    const total = rows.reduce((s, r) => s + r.count, 0);
    expect(total).toBe(6);

    const restoredFlat = rows.find((r) => r.templateCode === "KD-DOOR-FLAT")!;
    const restoredGlass = rows.find((r) => r.templateCode === "KD-DOOR-GLASS")!;
    expect(restoredFlat.count).toBe(4);
    expect(restoredGlass.count).toBe(2);
    expect(restoredGlass.mode).toBe("CUSTOM");
    expect(Number(restoredGlass.params.borderLeft)).toBe(60);
    expect(Number(restoredGlass.params.borderRight)).toBe(90);
    expect(Number(restoredGlass.params.grooveCount)).toBe(3);
  });

  it("قاب چپ ۶۰ و راست ۹۰ در لیست قطعات و DXF مستقل می‌ماند؛ شیشه از MDF تفکیک است", async () => {
    const row = glassGrooveRow({ left: 60, right: 90 });
    const build = buildDoorRowBuild(row)!;
    const stileLeft = build.parts.find((p) => p.key === "stile-left")!;
    const stileRight = build.parts.find((p) => p.key === "stile-right")!;
    expect(stileLeft.final.widthMm).toBe(60);
    expect(stileRight.final.widthMm).toBe(90);

    const glassPart = build.parts.find((p) => p.category === "GLASS")!;
    expect(glassPart.material.core).toBe("GLASS");
    expect(glassPart.material.core).not.toBe("MDF");
    expect(glassPart.glassSpec).toBeTruthy();

    const applied = doorRowToParts(row, build);
    const appliedGlass = applied.find((p) => p.partType === "GLASS")!;
    expect(appliedGlass.sheetNestable).toBe(false);
    expect(appliedGlass.materialCore).toBe("GLASS");
    const appliedStileLeft = applied.find((p) => p.designPartKey === "stile-left")!;
    const appliedStileRight = applied.find((p) => p.designPartKey === "stile-right")!;
    expect(appliedStileLeft.widthMm).toBe(60);
    expect(appliedStileRight.widthMm).toBe(90);

    // DXF همان نسخه: عرض دو عضو قاب در خروجی هندسی
    const dxfLeft = await buildDesignDxf(build, "stile-left");
    const dxfRight = await buildDesignDxf(build, "stile-right");
    expect(dxfLeft?.filename).toContain("stile-left-60x");
    expect(dxfRight?.filename).toContain("stile-right-90x");
    expect(dxfLeft?.content).not.toBe(dxfRight?.content);
  });

  it("تغییر گام شیار، هندسه و اندازه‌های محاسبه‌شده را همان لحظه هماهنگ می‌کند (گام ≠ فاصلهٔ آزاد)", () => {
    const row = glassGrooveRow({ pitch: 15 });
    const build1 = buildDoorRowBuild(row)!;
    const m1 = grooveMetrics(build1)!;
    expect(m1.count).toBe(3);
    expect(m1.pitchMm).toBe(15);
    expect(m1.freeGapMm).toBe(9); // 15 − 6 عرض شیار

    const moved: DoorRowState = { ...row, params: { ...row.params, groovePitch: 16 } };
    const build2 = buildDoorRowBuild(moved)!;
    const m2 = grooveMetrics(build2)!;
    expect(m2.pitchMm).toBe(16);
    expect(m2.freeGapMm).toBe(10);

    // خود هندسه هم جابه‌جا شده است (محورهای شیار در تصویر)
    const axes1 = build1.geometry.primitives.filter((p) => p.layer === "GROOVE" && p.kind === "line").map((p) => (p as { x1: number }).x1);
    const axes2 = build2.geometry.primitives.filter((p) => p.layer === "GROOVE" && p.kind === "line").map((p) => (p as { x1: number }).x1);
    expect(axes1).not.toEqual(axes2);
    expect(m1.startMm).toBe(m2.startMm); // نقاط ابتدا/انتها مستقل از گام
  });

  it("ساخت مشابه نسخهٔ مستقل است؛ ویرایش کپی، ردیف اصلی را تغییر نمی‌دهد", () => {
    const original = glassGrooveRow();
    const clone = cloneDoorRow(original, { params: { groovePitch: 16 } });
    expect(clone.instanceId).not.toBe(original.instanceId);
    expect(Number(clone.params.groovePitch)).toBe(16);
    expect(Number(original.params.groovePitch)).toBe(15);

    const originalBuild = buildDoorRowBuild(original)!;
    const cloneBuild = buildDoorRowBuild(clone)!;
    expect(grooveMetrics(originalBuild)!.pitchMm).toBe(15);
    expect(grooveMetrics(cloneBuild)!.pitchMm).toBe(16);
    // الگوی اصلی کتابخانه دست‌نخورده است
    const fresh = buildTemplate("KD-DOOR-GLASS", { ...cabinetDoorDefaults(), glass: true })!;
    expect(fresh.params.groovePitch).not.toBe(16);
  });

  it("تیراژ هر ردیف مستقل است؛ افزایش تعداد یک ردیف دیگری را تغییر نمی‌دهد", () => {
    const flat = flatRow(4);
    const glass = glassGrooveRow({ count: 2 });
    let parts = [...doorRowToParts(flat, buildDoorRowBuild(flat)!), ...doorRowToParts(glass, buildDoorRowBuild(glass)!)];
    parts = setInstanceRun(parts, glass.instanceId, 5);
    const rows = groupDoorRows(parts);
    expect(rows.find((r) => r.instanceId === flat.instanceId)!.count).toBe(4);
    expect(rows.find((r) => r.instanceId === glass.instanceId)!.count).toBe(5);
  });

  it("قطعهٔ مشترک (تاج سراسری) بین دو ردیف دوبار محاسبه نمی‌شود", () => {
    const crownA = companionToPart(
      { kind: "CROWN", name: "تاج سراسری", cutLengthMm: 1200, widthMm: 80, thicknessMm: 18, count: 1, material: "MDF-18", shared: true },
      "comp-a",
    );
    const crownB = companionToPart(
      { kind: "CROWN", name: "تاج سراسری", cutLengthMm: 800, widthMm: 80, thicknessMm: 18, count: 1, material: "MDF-18", shared: true },
      "comp-b",
    );
    const deduped = deduplicateSharedParts([crownA, crownB]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].widthMm).toBe(2000); // طول برش تجمیعی
    expect(deduped[0].count).toBe(1);
  });

  it("عملیات شیار بدون تأیید فنی عمق ندارد و آمادهٔ تولید/CNC نیست", () => {
    const row = glassGrooveRow();
    const build = buildDoorRowBuild(row)!;
    expect(rowNeedsCnc({ build })).toBe(true);
    const grooveOps = build.cncOps.filter((op) => op.type === "GROOVE");
    expect(grooveOps.length).toBeGreaterThan(0);
    for (const op of grooveOps) {
      expect(op.depthMm).toBeNull();
      expect(op.toolFamily).toBeNull();
      expect(op.requiresApproval).toBe(true);
    }
    expect(build.readiness.production).not.toBe("PRODUCTION_READY");
    expect(build.readiness.issues.some((i) => i.code === "CNC_DEPTH_UNSET")).toBe(true);
  });

  it("دو درب هم‌شکل: یکی مونتاژی و دیگری فرزکاری‌شده — نیاز CNC از عملیات می‌آید نه ظاهر", () => {
    const assembled = buildDoorRowBuild({ ...flatRow(1), templateCode: "KD-DOOR-SHAKER" })!;
    const cnc = buildDoorRowBuild({ ...flatRow(1), templateCode: "KD-DOOR-SHAKER", params: { ...cabinetDoorDefaults(), grooveCount: 2 } })!;
    expect(assembled.style).toBe("SHAKER");
    expect(cnc.cncOps.length).toBeGreaterThan(0);
    expect(rowNeedsCnc({ build: cnc })).toBe(true);
  });
});

describe("شکل لنگه: گوشه‌گرد و کِرو", () => {
  it("گوشه‌گرد با شعاع مشخص دوربری را تغییر می‌دهد و ابعاد واقعی ثابت می‌ماند", () => {
    const row: DoorRowState = { ...flatRow(1), params: { ...cabinetDoorDefaults(400, 716, 18), cornerRadius: 30 } };
    const build = buildDoorRowBuild(row)!;
    const outline = build.geometry.primitives.find((p) => p.layer === "OUTLINE")!;
    expect(outline.kind).toBe("polyline");
    expect(build.geometry.widthMm).toBe(400);
    expect(build.geometry.heightMm).toBe(716);
    expect(build.readiness.design).not.toBe("BLOCKED");
  });

  it("شعاع بزرگ‌تر از نصف بُعد، طراحی را مسدود می‌کند", () => {
    const row: DoorRowState = { ...flatRow(1), params: { ...cabinetDoorDefaults(400, 716, 18), cornerRadius: 250 } };
    const build = buildDoorRowBuild(row)!;
    expect(build.readiness.design).toBe("BLOCKED");
    expect(build.readiness.issues.some((i) => i.code === "CORNER_RADIUS_INVALID")).toBe(true);
  });

  it("کِرو (انحنای سطح) از گردی گوشه و قوس تاج جداست و تا تأیید فنی وارد تولید نمی‌شود", () => {
    const row: DoorRowState = { ...flatRow(1), params: { ...cabinetDoorDefaults(400, 716, 18), surfaceCurved: true } };
    const build = buildDoorRowBuild(row)!;
    const issue = build.readiness.issues.find((i) => i.code === "SURFACE_CURVATURE_REVIEW");
    expect(issue).toBeTruthy();
    expect(build.readiness.design).toBe("DESIGN_READY"); // طراحی قابل ذخیره است
    expect(build.readiness.production).not.toBe("PRODUCTION_READY"); // ولی تولید مسدود
    expect(doorRowSummary({ count: 1, build })).toContain("کِرو");
  });
});

describe("سازگاری با سفارش قدیمی", () => {
  it("سفارش چندمحصولی قدیمی به مسیر قبلی برمی‌گردد", () => {
    expect(isDoorOnlyOrder(["CABINET", "DOOR"])).toBe(false);
    expect(isDoorOnlyOrder(["CLOSET"])).toBe(false);
    expect(isDoorOnlyOrder(["DOOR"])).toBe(true);
    expect(isDoorOnlyOrder([])).toBe(true);
    expect(isDoorOnlyOrder([undefined, "DOOR"])).toBe(true);
  });

  it("قطعات دستی/اکسل بدون طرح، ردیف درب نمی‌سازند و دست‌نخورده می‌مانند", () => {
    const legacy = [
      { id: "manual-1", name: "بدنه چپ", count: 2, widthMm: 550, lengthMm: 720 },
      { id: "excel-1", name: "طبقه", count: 3, widthMm: 500, lengthMm: 300 },
    ];
    expect(groupDoorRows(legacy)).toHaveLength(0);
  });

  it("نسخهٔ طرح در snapshot ردیف قفل می‌شود (لیبل/برش/DXF/برگهٔ عملیات همان نسخه)", () => {
    const row = glassGrooveRow();
    const materialized = materializeDoorRow(row)!;
    for (const part of materialized.parts) {
      expect(part.design?.templateCode).toBe("KD-DOOR-GLASS");
      expect(part.design?.templateVersion).toBeTruthy();
      expect(part.designSnapshot?.templateVersion).toBe(part.design?.templateVersion);
      expect(part.designInstanceId).toBe(row.instanceId);
    }
    // تغییر بعدی کتابخانه روی snapshot سفارش اثر ندارد
    const snapshotBefore = JSON.stringify(materialized.parts[0].designSnapshot);
    buildTemplate("KD-DOOR-GLASS", { width: 999 });
    expect(JSON.stringify(materialized.parts[0].designSnapshot)).toBe(snapshotBefore);
  });

  it("تمام ۳۴ مدل پلاس چوب را به‌صورت درب CNC یک‌تکه با عملیات CNC و خلاصهٔ کد مدل/RAL می‌سازد", () => {
    expect(CABINET_DOOR_TEMPLATE_CODES).toContain("KD-CAB-DOOR-SHAKER-CNC");
    expect(CABINET_DOOR_TEMPLATE_CODES).toContain("KD-DOOR-GROOVE-V");

    for (const door of PLUS_CHOOB_DOORS) {
      const row: DoorRowState = {
        instanceId: newInstanceId("plus"),
        templateCode: door.kardoTemplateCode,
        mode: "READY",
        name: `درب پلاس چوب ${door.code}`,
        count: 2,
        params: {
          ...cabinetDoorDefaults(400, 716, door.thicknessesMm[0] ?? 18),
          ...door.kardoTemplateParams,
          doorModelCode: door.code,
          ralCode: "RAL 7035",
          ralNameFa: "طوسی روشن (صنعتی)",
          colorAssignMode: "RAL",
        },
      };
      const mat = materializeDoorRow(row);
      expect(mat, `Failed to materialize ${door.code}`).toBeTruthy();
      expect(mat!.parts).toHaveLength(1);
      expect(mat!.parts[0].partCategory).toBe("FRONT");
      expect(mat!.parts[0].designPartKey).toBe("leaf");
      expect(mat!.build.cncOps.length).toBeGreaterThan(0);
      expect(rowNeedsCnc({ build: mat!.build })).toBe(true);

      const summary = doorRowSummary({ count: row.count, build: mat!.build });
      expect(summary).toContain(`طرح ${door.code}`);
      expect(summary).toContain("رنگ RAL 7035");
    }
  });
});