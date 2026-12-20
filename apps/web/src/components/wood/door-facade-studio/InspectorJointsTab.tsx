"use client";

import * as React from "react";
import {
  type BackPanelConfig,
  type ParametricAssemblySpec,
  type ParametricConstraint,
  type PartJointRelation,
  type SolvedJointCrossSection,
  solveParametricAssembly,
} from "@warehouse-os/wood-engine";
import { AlertTriangle, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CAD_THEME } from "./cad-theme";
import { formatDfmIssueFa } from "./dfm-messages-fa";
import { StudioNumberInput } from "./StudioNumberInput";
import { isPartOrLayerLocked, useStudioStore } from "./studio-store";

const JOINT_KIND_OPTIONS: readonly { value: PartJointRelation["kind"]; labelFa: string }[] = [
  { value: "INSET", labelFa: "توکار (کسر ضخامت از عضو)" },
  { value: "OVER_UNDER", labelFa: "روکش روی عضو دوم" },
  { value: "UNDER_OVER", labelFa: "زیر عضو دوم" },
  { value: "MITER", labelFa: "فارسی‌بر ۴۵ درجه" },
  { value: "GROOVE", labelFa: "شیار / کام‌وزبانه" },
  { value: "BUTT_NO_DEDUCT", labelFa: "لب‌به‌لب بدون کسر" },
  { value: "SPACED", labelFa: "با فاصله / رِوِل" },
  { value: "FREE", labelFa: "آزاد (بدون اتصال)" },
];

const BACK_PANEL_MODES: readonly {
  value: BackPanelConfig["mode"];
  labelFa: string;
  descFa: string;
}[] = [
  { value: "NONE", labelFa: "بدون پشت‌کار", descFa: "پشت باز (فقط قید و دیواره)" },
  { value: "OVERLAY", labelFa: "روکش کامل پشت", descFa: "پشت‌کار روی ضخامت دیواره‌ها نصب می‌شود" },
  { value: "INSET", labelFa: "توکار بین دیواره‌ها", descFa: "پشت‌کار با کسر ضخامت بین دیواره‌ها می‌نشیند" },
  { value: "GROOVED", labelFa: "شیاردار / فاق", descFa: "ورود پشت‌کار به عمق شیار دیواره‌ها" },
];

function JointCrossSectionSvg({
  joint,
  crossSection,
}: {
  joint: PartJointRelation;
  crossSection?: SolvedJointCrossSection;
}): React.JSX.Element {
  const kind = joint.kind;
  const groove = crossSection?.grooveEngagementMm ?? joint.grooveEngagementMm ?? 6;
  const clearance = crossSection?.clearanceMm ?? joint.clearanceMm ?? 0;

  return (
    <svg
      viewBox="0 0 260 110"
      data-testid={`joint-cross-section-svg-${joint.jointId}`}
      className="w-full rounded border border-[#3a3d45] bg-[#16181c]"
      role="img"
      aria-label={`نمای برش اتصال ${joint.jointId}`}
    >
      <text x="130" y="14" textAnchor="middle" fontSize="9.5" fill="#9ca3af">
        برش مهندسی اتصال ({JOINT_KIND_OPTIONS.find((k) => k.value === kind)?.labelFa ?? kind})
      </text>

      {/* Part B: Vertical Board */}
      <rect
        x="42"
        y="26"
        width="26"
        height="70"
        fill="#2e3440"
        stroke="#7dd3fc"
        strokeWidth="1.4"
      />
      <text x="55" y="66" textAnchor="middle" fontSize="9" fill="#e5e7eb">
        B
      </text>

      {/* Part A: Mating Horizontal Board based on joint kind */}
      {kind === "MITER" ? (
        <polygon
          points="68,26 196,26 196,52 42,52"
          fill="rgba(45, 212, 191, 0.25)"
          stroke="#2dd4bf"
          strokeWidth="1.5"
        />
      ) : kind === "OVER_UNDER" ? (
        <rect
          x="42"
          y="20"
          width="154"
          height="22"
          fill="rgba(45, 212, 191, 0.25)"
          stroke="#2dd4bf"
          strokeWidth="1.5"
        />
      ) : kind === "GROOVE" ? (
        <>
          <rect
            x="60"
            y="34"
            width="136"
            height="18"
            fill="rgba(45, 212, 191, 0.28)"
            stroke="#2dd4bf"
            strokeWidth="1.5"
          />
          <rect
            x="60"
            y="33"
            width="8"
            height="20"
            fill="none"
            stroke="#fbbf24"
            strokeDasharray="2 1"
          />
          <text x="88" y="68" fontSize="8.5" fill="#fbbf24">
            عمق شیار: {groove}mm
          </text>
        </>
      ) : kind === "SPACED" ? (
        <>
          <rect
            x="78"
            y="26"
            width="118"
            height="24"
            fill="rgba(45, 212, 191, 0.25)"
            stroke="#2dd4bf"
            strokeWidth="1.5"
          />
          <line x1="68" y1="38" x2="78" y2="38" stroke="#fbbf24" strokeWidth="1.5" />
          <text x="115" y="68" fontSize="8.5" fill="#fbbf24">
            لقی: {clearance}mm
          </text>
        </>
      ) : (
        <rect
          x={kind === "BUTT_NO_DEDUCT" ? 68 : 68 + Math.min(8, clearance)}
          y="26"
          width="128"
          height="24"
          fill="rgba(45, 212, 191, 0.25)"
          stroke="#2dd4bf"
          strokeWidth="1.5"
        />
      )}

      <text x="145" y="42" textAnchor="middle" fontSize="9" fill="#f3f4f6">
        A
      </text>

      {crossSection && (
        <text x="130" y="102" textAnchor="middle" fontSize="8.5" fill="#7dd3fc">
          کسر: {crossSection.deductedAmountMm}mm
        </text>
      )}
    </svg>
  );
}

export function InspectorJointsTab(): React.JSX.Element {
  const draft = useStudioStore((s) => s.draft);
  const activeRowId = useStudioStore((s) => s.activeRowId);
  const displayUnit = useStudioStore((s) => s.displayUnit);
  const updateParametricPartJoint = useStudioStore((s) => s.updateParametricPartJoint);
  const addParametricPartJoint = useStudioStore((s) => s.addParametricPartJoint);
  const removeParametricPartJoint = useStudioStore((s) => s.removeParametricPartJoint);
  const updateParametricBackPanel = useStudioStore((s) => s.updateParametricBackPanel);
  const addParametricConstraint = useStudioStore((s) => s.addParametricConstraint);
  const removeParametricConstraint = useStudioStore((s) => s.removeParametricConstraint);
  const recoverLastValidParametricState = useStudioStore(
    (s) => s.recoverLastValidParametricState,
  );

  const activeRow = React.useMemo(
    () => draft.rows.find((r) => r.studioRowId === activeRowId) ?? draft.rows[0],
    [draft.rows, activeRowId],
  );

  const [newConstraintTarget, setNewConstraintTarget] = React.useState("");
  const [newConstraintRef, setNewConstraintRef] = React.useState("");
  const [newConstraintGapMm, setNewConstraintGapMm] = React.useState(200);
  const [newJointPartA, setNewJointPartA] = React.useState("");
  const [newJointPartB, setNewJointPartB] = React.useState("");
  const [newJointKind, setNewJointKind] = React.useState<PartJointRelation["kind"]>("INSET");
  const [newJointDeductFrom, setNewJointDeductFrom] =
    React.useState<PartJointRelation["deductFrom"]>("PART_A");

  if (!activeRow || activeRow.kind !== "PARAMETRIC_ASSEMBLY") {
    return (
      <div
        dir="rtl"
        data-testid="inspector-joints-empty"
        className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-3 text-xs text-[#c4c9d4]"
      >
        <p className="font-semibold text-white">اتصالات و قیود پارامتریک</p>
        <p className="text-[11px] leading-relaxed text-[#9ca3af]">
          این بخش برای ردیف‌های ساختار پارامتریک (باکس، کتابخانه، کافی‌بار، دکور و جزیره) فعال است. یک ساختار پارامتریک انتخاب یا با حالت «حجمی (L×D×H)» ایجاد کنید.
        </p>
      </div>
    );
  }

  const asm = activeRow.spec as unknown as ParametricAssemblySpec;
  const solved = solveParametricAssembly(asm, {
    projectSettings: draft.projectSettings,
    defaultThicknessMm: draft.projectDefaults.thicknessMm,
  });

  const constraintIssues = solved.issues.filter(
    (i) =>
      i.code === "CONSTRAINT_CONFLICT" ||
      i.code === "CONSTRAINT_CYCLE" ||
      i.code === "JOINT_CONFLICT" ||
      i.code === "MISSING_REFERENCE_PART" ||
      i.code === "LOCK_CONFLICT" ||
      i.code === "PART_COLLISION" ||
      i.code === "NEGATIVE_OR_ZERO_DIMENSION",
  );

  const partLabelMap = new Map(asm.parts.map((p) => [p.partId, p.label || p.partId]));
  const partLabel = (id?: string | null) =>
    id ? (partLabelMap.get(id) ?? "بدنه") : "بدنه";

  const backCfg: BackPanelConfig = asm.backPanel ?? {
    mode: "NONE",
    thicknessMm: draft.projectSettings?.backPanelThicknessMm ?? 8,
    grooveEngagementMm: 6,
    setbackFromRearMm: 18,
    veneerOrientation: "NONE",
    affectsOverallDepth: false,
    exteriorVisible: false,
  };

  return (
    <div dir="rtl" data-testid="inspector-joints-tab" className="space-y-3 text-xs text-[#f3f4f6]">
      {/* Constraint / Cycle Diagnostics + Recovery */}
      {constraintIssues.length > 0 && (
        <div
          data-testid="parametric-constraint-diagnostics"
          className="space-y-2 rounded border border-rose-500/50 bg-rose-950/40 p-2.5 text-rose-200"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 font-bold">
              <AlertTriangle className="size-4 text-rose-400" />
              تعارض یا حلقه در قیود ({constraintIssues.length})
            </span>
            <Button
              type="button"
              size="sm"
              data-testid="recover-last-valid-parametric-btn"
              onClick={() => recoverLastValidParametricState()}
              className="h-6 gap-1 bg-rose-600 px-2 text-[10.5px] text-white hover:bg-rose-500"
            >
              <RotateCcw className="size-3" />
              <span>بازگشت به آخرین وضعیت معتبر</span>
            </Button>
          </div>
          <ul className="space-y-1 text-[11px]">
            {constraintIssues.map((iss, idx) => {
              const fa = formatDfmIssueFa(iss);
              return (
                <li key={`${iss.code}-${idx}`} data-issue-code={iss.code}>
                  • {fa.titleFa}: {fa.detailFa}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Back-Panel Modes */}
      <div className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
        <div className="font-bold text-white">حالت نصب پشت‌کار</div>
        <select
          aria-label="حالت نصب پشت‌کار"
          data-testid="back-panel-mode-select"
          value={backCfg.mode}
          onChange={(e) =>
            updateParametricBackPanel(activeRow.studioRowId, {
              ...backCfg,
              mode: e.target.value as BackPanelConfig["mode"],
            })
          }
          className="h-8 w-full rounded border border-[#454a54] bg-[#24262b] px-2 text-xs text-white"
        >
          {BACK_PANEL_MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.labelFa}
            </option>
          ))}
        </select>
        {backCfg.mode !== "NONE" && (
          <div className="grid grid-cols-3 gap-1.5 pt-1">
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">ضخامت ({displayUnit})</span>
              <StudioNumberInput
                variant="raw"
                displayUnit={displayUnit}
                minExclusive={0}
                value={backCfg.thicknessMm}
                onCommit={(mm) =>
                  updateParametricBackPanel(activeRow.studioRowId, {
                    ...backCfg,
                    thicknessMm: mm,
                  })
                }
                className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[11px] text-white"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">عمق شیار ({displayUnit})</span>
              <StudioNumberInput
                variant="raw"
                displayUnit={displayUnit}
                min={0}
                value={backCfg.grooveEngagementMm ?? 6}
                onCommit={(mm) =>
                  updateParametricBackPanel(activeRow.studioRowId, {
                    ...backCfg,
                    grooveEngagementMm: mm,
                  })
                }
                className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[11px] text-white"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[10px] text-[#9ca3af]">عقب‌نشینی ({displayUnit})</span>
              <StudioNumberInput
                variant="raw"
                displayUnit={displayUnit}
                min={0}
                value={backCfg.setbackFromRearMm ?? 18}
                onCommit={(mm) =>
                  updateParametricBackPanel(activeRow.studioRowId, {
                    ...backCfg,
                    setbackFromRearMm: mm,
                  })
                }
                className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[11px] text-white"
              />
            </label>
          </div>
        )}
      </div>

      {/* Joints List with Cross-Section Schematics */}
      <div className="space-y-2">
        <div className="font-bold text-white">اتصالات قطعات ({asm.joints.length})</div>
        {asm.joints.length === 0 && (
          <div
            data-testid="parametric-joints-empty-list"
            className="rounded border border-dashed border-[#3a3d45] bg-[#16181c] px-2.5 py-2 text-[11px] text-[#9ca3af]"
          >
            هیچ اتصالی تعریف نشده است.
          </div>
        )}
        {asm.joints.map((joint) => {
          const cross = solved.jointCrossSections.find((c) => c.jointId === joint.jointId);
          const jointLocked =
            Boolean(activeRow.locked) ||
            isPartOrLayerLocked(draft, activeRow.studioRowId, joint.partAId) ||
            isPartOrLayerLocked(draft, activeRow.studioRowId, joint.partBId);
          return (
            <div
              key={joint.jointId}
              data-testid={`parametric-joint-card-${joint.jointId}`}
              className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5"
            >
              <div className="flex items-center justify-between gap-1 text-[11px]">
                <span className="font-semibold text-[#7dd3fc]">
                  {cross?.partAName ?? joint.partAId} ↔ {cross?.partBName ?? joint.partBId}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px] text-[#9ca3af]">{joint.jointId}</span>
                  <button
                    type="button"
                    aria-label="حذف اتصال"
                    title={jointLocked ? "قطعه یا لایه این اتصال قفل است" : "حذف اتصال"}
                    data-testid={`joint-delete-btn-${joint.jointId}`}
                    disabled={jointLocked}
                    onClick={() => removeParametricPartJoint(activeRow.studioRowId, joint.jointId)}
                    className="rounded border border-rose-500/40 p-0.5 text-rose-300 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="size-3" />
                  </button>
                </div>
              </div>

              <JointCrossSectionSvg joint={joint} crossSection={cross} />

              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#c4c9d4]">نوع اتصال</span>
                  <select
                    data-testid={`joint-kind-select-${joint.jointId}`}
                    value={joint.kind}
                    onChange={(e) =>
                      updateParametricPartJoint(activeRow.studioRowId, joint.jointId, {
                        kind: e.target.value as PartJointRelation["kind"],
                      })
                    }
                    className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 text-[11px] text-white"
                  >
                    {JOINT_KIND_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.labelFa}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#c4c9d4]">کسر از کدام قطعه</span>
                  <select
                    data-testid={`joint-deduct-select-${joint.jointId}`}
                    value={joint.deductFrom}
                    onChange={(e) =>
                      updateParametricPartJoint(activeRow.studioRowId, joint.jointId, {
                        deductFrom: e.target.value as PartJointRelation["deductFrom"],
                      })
                    }
                    className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 text-[11px] text-white"
                  >
                    <option value="PART_A">قطعه اول (A)</option>
                    <option value="PART_B">قطعه دوم (B)</option>
                    <option value="NEITHER">بدون کسر</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[#9ca3af]">لقی اتصال ({displayUnit})</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    min={0}
                    data-testid={`joint-clearance-input-${joint.jointId}`}
                    value={joint.clearanceMm ?? 0}
                    onCommit={(mm) =>
                      updateParametricPartJoint(activeRow.studioRowId, joint.jointId, {
                        clearanceMm: mm,
                      })
                    }
                    className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[11px] text-white"
                  />
                </label>
                {joint.kind === "MITER" && (
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#9ca3af]">زاویه فارسی (درجه)</span>
                    <StudioNumberInput
                      variant="raw"
                      min={0}
                      max={180}
                      data-testid={`joint-angle-input-${joint.jointId}`}
                      value={joint.angleDeg ?? 45}
                      onCommit={(deg) =>
                        updateParametricPartJoint(activeRow.studioRowId, joint.jointId, {
                          angleDeg: deg,
                        })
                      }
                      className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[11px] text-white"
                    />
                  </label>
                )}
              </div>

              {joint.kind === "GROOVE" && (
                <div className="grid grid-cols-3 gap-1.5">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#9ca3af]">عمق شیار ({displayUnit})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      min={0}
                      data-testid={`joint-groove-depth-${joint.jointId}`}
                      value={joint.grooveDepthMm ?? 6}
                      onCommit={(mm) =>
                        updateParametricPartJoint(activeRow.studioRowId, joint.jointId, {
                          grooveDepthMm: mm,
                        })
                      }
                      className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[11px] text-white"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#9ca3af]">درگیری شیار ({displayUnit})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      min={0}
                      data-testid={`joint-groove-engagement-${joint.jointId}`}
                      value={joint.grooveEngagementMm ?? 6}
                      onCommit={(mm) =>
                        updateParametricPartJoint(activeRow.studioRowId, joint.jointId, {
                          grooveEngagementMm: mm,
                        })
                      }
                      className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[11px] text-white"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#9ca3af]">عقب‌نشینی شیار ({displayUnit})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      min={0}
                      data-testid={`joint-groove-setback-${joint.jointId}`}
                      value={joint.grooveSetbackMm ?? 12}
                      onCommit={(mm) =>
                        updateParametricPartJoint(activeRow.studioRowId, joint.jointId, {
                          grooveSetbackMm: mm,
                        })
                      }
                      className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-1.5 font-mono text-[11px] text-white"
                    />
                  </label>
                </div>
              )}

              {cross && (
                <div
                  data-testid={`joint-formula-${joint.jointId}`}
                  dir="rtl"
                  className="rounded border border-[#3a3d45] bg-[#16181c] px-2 py-1 text-[10.5px] text-[#2dd4bf]"
                >
                  {cross.formulaText}
                </div>
              )}
            </div>
          );
        })}

        {asm.parts.length >= 2 && (
          <div
            data-testid="add-joint-form"
            className="space-y-1.5 rounded border border-dashed border-[#454a54] bg-[#1c1e22] p-2.5"
          >
            <div className="text-[10.5px] font-semibold text-[#c4c9d4]">افزودن اتصال جدید</div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                aria-label="قطعه اول اتصال جدید"
                data-testid="new-joint-part-a"
                value={newJointPartA || asm.parts[0]!.partId}
                onChange={(e) => setNewJointPartA(e.target.value)}
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-1.5 text-[11px] text-white"
              >
                {asm.parts.map((p) => (
                  <option key={p.partId} value={p.partId}>
                    قطعه اول: {p.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="قطعه دوم اتصال جدید"
                data-testid="new-joint-part-b"
                value={newJointPartB || asm.parts[1]!.partId}
                onChange={(e) => setNewJointPartB(e.target.value)}
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-1.5 text-[11px] text-white"
              >
                {asm.parts.map((p) => (
                  <option key={p.partId} value={p.partId}>
                    قطعه دوم: {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <select
                aria-label="نوع اتصال جدید"
                data-testid="new-joint-kind"
                value={newJointKind}
                onChange={(e) => setNewJointKind(e.target.value as PartJointRelation["kind"])}
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-1.5 text-[11px] text-white"
              >
                {JOINT_KIND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.labelFa}
                  </option>
                ))}
              </select>
              <select
                aria-label="کسر اتصال جدید"
                data-testid="new-joint-deduct"
                value={newJointDeductFrom}
                onChange={(e) =>
                  setNewJointDeductFrom(e.target.value as PartJointRelation["deductFrom"])
                }
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-1.5 text-[11px] text-white"
              >
                <option value="PART_A">قطعه اول (A)</option>
                <option value="PART_B">قطعه دوم (B)</option>
                <option value="NEITHER">بدون کسر</option>
              </select>
              <button
                type="button"
                data-testid="add-joint-btn"
                disabled={(newJointPartA || asm.parts[0]!.partId) === (newJointPartB || asm.parts[1]!.partId)}
                onClick={() => {
                  const partAId = newJointPartA || asm.parts[0]!.partId;
                  const partBId = newJointPartB || asm.parts[1]!.partId;
                  const nextJoint: PartJointRelation = {
                    jointId: `j-${Date.now().toString(36)}`,
                    partAId,
                    edgeOrFaceA: "END",
                    partBId,
                    edgeOrFaceB: "FACE",
                    kind: newJointKind,
                    deductFrom: newJointDeductFrom,
                    clearanceMm: 0,
                  };
                  addParametricPartJoint(activeRow.studioRowId, nextJoint);
                }}
                className={cn(
                  "inline-flex h-7 items-center justify-center gap-1 rounded border px-2 text-[11px] disabled:cursor-not-allowed disabled:opacity-40",
                  CAD_THEME.pillActive,
                )}
              >
                <Plus className="size-3" />
                <span>افزودن اتصال</span>
              </button>
            </div>
            {(newJointPartA || asm.parts[0]!.partId) === (newJointPartB || asm.parts[1]!.partId) && (
              <div className="text-[10px] text-amber-300">
                برای ایجاد اتصال، دو قطعه متفاوت انتخاب کنید.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Constraints Manager */}
      <div className="space-y-2 rounded border border-[#3a3d45] bg-[#1c1e22] p-2.5">
        <div className="font-bold text-white">قیود هندسی ({asm.constraints.length})</div>
        {asm.constraints.map((c) => (
          <div
            key={c.constraintId}
            className="flex items-center justify-between gap-2 rounded border border-[#3a3d45] bg-[#24262b] px-2 py-1 text-[10.5px]"
          >
            <span>
              {partLabel(c.targetPartId)} ← {partLabel(c.referencePartId)} ({c.valueMm ?? 0} {displayUnit})
            </span>
            <button
              type="button"
              aria-label={`حذف قید ${c.constraintId}`}
              onClick={() => removeParametricConstraint(activeRow.studioRowId, c.constraintId)}
              className="text-rose-400 hover:text-rose-300"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        ))}

        {asm.parts.length >= 2 && (
          <div className="space-y-1.5 border-t border-[#3a3d45] pt-2">
            <div className="text-[10.5px] text-[#c4c9d4]">افزودن قید فاصله عمودی (GAP_BETWEEN):</div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={newConstraintTarget || asm.parts[0]!.partId}
                onChange={(e) => setNewConstraintTarget(e.target.value)}
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-1.5 text-[11px] text-white"
              >
                {asm.parts.map((p) => (
                  <option key={p.partId} value={p.partId}>
                    هدف: {p.label}
                  </option>
                ))}
              </select>
              <select
                value={newConstraintRef || asm.parts[1]!.partId}
                onChange={(e) => setNewConstraintRef(e.target.value)}
                className="h-7 rounded border border-[#454a54] bg-[#24262b] px-1.5 text-[11px] text-white"
              >
                {asm.parts.map((p) => (
                  <option key={p.partId} value={p.partId}>
                    مرجع: {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <StudioNumberInput
                variant="raw"
                displayUnit={displayUnit}
                min={0}
                value={newConstraintGapMm}
                onCommit={setNewConstraintGapMm}
                className="h-7 w-24 rounded border border-[#454a54] bg-[#24262b] px-2 font-mono text-xs text-white"
              />
              <button
                type="button"
                data-testid="add-constraint-btn"
                onClick={() => {
                  const targetPartId = newConstraintTarget || asm.parts[0]!.partId;
                  const referencePartId = newConstraintRef || asm.parts[1]!.partId;
                  const nextConstraint: ParametricConstraint = {
                    constraintId: `c-${Date.now().toString(36)}`,
                    kind: "GAP_BETWEEN",
                    targetPartId,
                    targetVar: "yMm",
                    referencePartId,
                    axis: "Y",
                    valueMm: newConstraintGapMm,
                    enabled: true,
                  };
                  addParametricConstraint(activeRow.studioRowId, nextConstraint);
                }}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px]",
                  CAD_THEME.pillActive,
                )}
              >
                <Plus className="size-3" />
                <span>افزودن قید</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
