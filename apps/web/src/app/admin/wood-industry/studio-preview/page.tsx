"use client";

import * as React from "react";
import Link from "next/link";
import type { StudioDraft } from "@warehouse-os/wood-engine";
import { ArrowRight, Eraser, Layers, PencilRuler, RotateCcw, Sparkles } from "lucide-react";
import { DoorFacadeStudio } from "@/components/wood/door-facade-studio/DoorFacadeStudio";
import { StudioErrorBoundary } from "@/components/wood/door-facade-studio/StudioErrorBoundary";
import { StudioInspector } from "@/components/wood/door-facade-studio/StudioInspector";
import { StudioStage2D } from "@/components/wood/door-facade-studio/StudioStage2D";
import { StudioViewer3DLazy } from "@/components/wood/door-facade-studio/StudioViewer3DLazy";
import { studioPlanToWizardNestingParts } from "@/components/wood/door-facade-studio/studio-wizard-adapter";
import {
  createKardoWorkshopStandards,
  createPresetRow,
} from "@/components/wood/door-facade-studio/studio-presets";
import { CAD_THEME } from "@/components/wood/door-facade-studio/cad-theme";
import { useStudioStore } from "@/components/wood/door-facade-studio/studio-store";
import { NestingPanel } from "@/components/wood/test-blum/NestingPanel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function createPreviewSampleDraft(): StudioDraft {
  return {
    draftVersion: 2,
    orderId: "STUDIO-PREVIEW-1",
    workshopStandards: createKardoWorkshopStandards(),
    projectDefaults: {
      materialId: "mdf_raw_18",
      materialType: "ام‌دی‌اف خام ۱۸ میل",
      thicknessMm: 18,
      pressOversizePerSideMm: { state: "VALUE", value: 10 },
      cncTrimOversizePerSideMm: { state: "VALUE", value: 0 },
      edgeBandsMm: { state: "VALUE", value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
      options: {
        "finish.coating": { state: "VALUE", value: "POLYURETHANE" },
        "allowance.pressOversizePerSideMm": { state: "VALUE", value: 10 },
      },
    },
    rows: [
      createPresetRow("col_customer_6stave", {
        rowId: "preview-col-6stave",
        rowOrder: 0,
        thicknessMm: 16,
      }),
      createPresetRow("col_rect_filleted_r100", {
        rowId: "preview-col-fillet",
        rowOrder: 1,
        thicknessMm: 18,
      }),
      createPresetRow("door_shaker", {
        rowId: "preview-door-1",
        rowOrder: 2,
        thicknessMm: 18,
      }),
      createPresetRow("hood_canopy_convex", {
        rowId: "preview-curve-1",
        rowOrder: 3,
        thicknessMm: 18,
      }),
    ],
  };
}

export default function StudioPreviewPage() {
  const rowsCount = useStudioStore((s) => s.draft.rows.length);
  const compiledPlan = useStudioStore((s) => s.compiledPlan);
  const loadDraft = useStudioStore((s) => s.loadDraft);
  const [activeView, setActiveView] = React.useState<"studio" | "nesting">("studio");

  const nestingResult = React.useMemo(
    () => studioPlanToWizardNestingParts(compiledPlan),
    [compiledPlan],
  );

  React.useEffect(() => {
    if (useStudioStore.getState().draft.rows.length === 0) {
      loadDraft(createPreviewSampleDraft());
    }
  }, [loadDraft]);

  const handleEnterNesting = React.useCallback(() => {
    const st = useStudioStore.getState();
    if (st.isFullscreen) {
      st.toggleFullscreen(false);
    }
    if (typeof document !== "undefined") {
      try {
        const doc = document as Document & {
          webkitFullscreenElement?: Element | null;
          webkitExitFullscreen?: () => Promise<void> | void;
        };
        if (doc.fullscreenElement && typeof doc.exitFullscreen === "function") {
          void doc.exitFullscreen();
        } else if (doc.webkitFullscreenElement && typeof doc.webkitExitFullscreen === "function") {
          void doc.webkitExitFullscreen();
        }
      } catch {
        // Ignore fullscreen exit failures
      }
    }
    setActiveView("nesting");
  }, []);

  return (
    <div dir="rtl" data-testid="studio-preview-page" className="flex flex-col gap-2">
      <header
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5",
          CAD_THEME.ribbonBg,
        )}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/admin/wood-industry"
            className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#2e3138] px-2 py-1 text-[11px] font-medium text-[#e5e7eb] hover:bg-[#383c45]"
          >
            <ArrowRight className="size-3.5" />
            <span>بازگشت به مدیریت چوب</span>
          </Link>
          <div className="flex items-center gap-1.5">
            <Sparkles className="size-3.5 text-[#38bdf8]" />
            <h1 className="text-xs font-bold text-[#f3f4f6]">
              استودیو تخصصی درب، نما، هلال هود، کافی‌بار و ستون کاردو
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="حالت صفحه استودیو و چیدمان"
            className="inline-flex overflow-hidden rounded border border-[#454a54] bg-[#1c1e22] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "studio"}
              data-testid="preview-tab-studio"
              onClick={() => setActiveView("studio")}
              className={cn(
                "inline-flex items-center gap-1 rounded px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                activeView === "studio"
                  ? "bg-[#0284c7] text-white"
                  : "text-[#c4c9d4] hover:text-white",
              )}
            >
              <PencilRuler className="size-3" />
              <span>استودیو طراحی</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "nesting"}
              data-testid="preview-tab-nesting"
              onClick={handleEnterNesting}
              className={cn(
                "inline-flex items-center gap-1 rounded px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                activeView === "nesting"
                  ? "bg-emerald-600 text-white"
                  : "text-[#c4c9d4] hover:text-white",
              )}
            >
              <Layers className="size-3" />
              <span>چیدمان و برش ({nestingResult.nestableRawParts.length})</span>
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="preview-clear-canvas-btn"
            onClick={() => {
              loadDraft({
                draftVersion: 2,
                orderId: "STUDIO-PREVIEW-1",
                workshopStandards: createKardoWorkshopStandards(),
                projectDefaults: {
                  materialId: "mdf_raw_18",
                  materialType: "ام‌دی‌اف خام ۱۸ میل",
                  thicknessMm: 18,
                  pressOversizePerSideMm: { state: "VALUE", value: 10 },
                  cncTrimOversizePerSideMm: { state: "VALUE", value: 0 },
                  edgeBandsMm: { state: "VALUE", value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
                },
                rows: [],
              });
              setActiveView("studio");
            }}
            className="h-7 gap-1.5 border-[#454a54] bg-[#1c1e22] px-2.5 text-[11px] text-[#e5e7eb] hover:bg-[#383c45]"
          >
            <Eraser className="size-3.5" />
            <span>بوم خالی</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              loadDraft(createPreviewSampleDraft());
              setActiveView("studio");
            }}
            className="h-7 gap-1.5 border-[#454a54] bg-[#2e3138] px-2.5 text-[11px] text-[#f3f4f6] hover:bg-[#383c45]"
          >
            <RotateCcw className="size-3.5" />
            <span>بارگذاری نمونه استاندارد ({rowsCount} ردیف)</span>
          </Button>
        </div>
      </header>

      {activeView === "nesting" ? (
        <div
          data-testid="studio-preview-nesting-view"
          className="space-y-2 rounded-lg border border-[#3a3d45] bg-[#24262b] p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a3d45] pb-2">
            <div className="flex items-center gap-2 text-xs text-[#e5e7eb]">
              <Layers className="size-4 text-emerald-400" />
              <span className="font-semibold">چیدمان و برش قطعات استودیو</span>
              <span className="text-[11px] text-[#9ca3af]">
                ({nestingResult.nestableRawParts.length} قطعه قابل چیدمان روی ورق ·{" "}
                {nestingResult.excludedParts.length} مورد غیرورق/مونتاژی مستثنی‌شده)
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="preview-back-to-studio"
              onClick={() => setActiveView("studio")}
              className="h-7 gap-1.5 border-[#454a54] bg-[#2e3138] px-2.5 text-[11px] text-[#f3f4f6] hover:bg-[#383c45]"
            >
              <ArrowRight className="size-3.5" />
              <span>بازگشت به استودیو</span>
            </Button>
          </div>

          <div className="rounded-lg bg-background p-2">
            <NestingPanel
              parts={nestingResult.nestableRawParts}
              orderName="پیش‌نمایش استودیو کاردو"
              orderCode="STUDIO-PREVIEW-1"
              availableOffcuts={[]}
            />
          </div>
        </div>
      ) : (
        <StudioErrorBoundary>
          <DoorFacadeStudio
            orderId="STUDIO-PREVIEW-1"
            projectTitle="پیش‌نمایش استودیو کاردو"
            customerName="نمونه کارگاه"
            onEnterNesting={handleEnterNesting}
            stage2DSlot={<StudioStage2D />}
            inspectorSlot={<StudioInspector orderId="STUDIO-PREVIEW-1" />}
            viewer3DSlot={
              <StudioErrorBoundary>
                <StudioViewer3DLazy />
              </StudioErrorBoundary>
            }
            has3DViewer
          />
        </StudioErrorBoundary>
      )}
    </div>
  );
}
