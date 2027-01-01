import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as THREE from "three";
import {
  buildKardoSampleRow,
  compileStudioDraftToOrderPlan,
  KARDO_BUILT_IN_SAMPLES,
  type ParametricAssemblySpec,
  type StudioFlatPanelSpec,
  type WoodMaterialProfile,
} from "@warehouse-os/wood-engine";
import { parseShorthandRowInput } from "../shorthand-parser";
import { optimizeMultiMaterial } from "../../test-blum/nesting-engine";
import { MaterialPicker } from "../MaterialPicker";
import { DesignLayersPanel } from "../DesignLayersPanel";
import { InspectorFaceCanvasTab } from "../InspectorFaceCanvasTab";
import { InspectorJointsTab } from "../InspectorJointsTab";
import { InspectorParametricAssemblyTab } from "../InspectorParametricAssemblyTab";
import { Stage2DBlueprintSvg } from "../Stage2DBlueprintSvg";
import { StudioStage2D } from "../StudioStage2D";
import { StudioToolDockRight } from "../StudioToolDockRight";
import { WorkshopSettingsDrawer } from "../WorkshopSettingsDrawer";
import { buildStudioScene, disposeThreeHierarchy } from "../three-scene-builder";
import { DoorFacadeStudio } from "../DoorFacadeStudio";
import { formatDfmIssueFa } from "../dfm-messages-fa";
import { createDefaultStudioDraft, useStudioStore } from "../studio-store";
import { BUILTIN_KARDO_DEFAULT_TEMPLATES } from "@/lib/studio-templates-api";

const mockApiFetch = vi.fn().mockResolvedValue({ templates: [] });

vi.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  apiUrl: () => "http://127.0.0.1:3000",
  searchCustomers: vi.fn().mockResolvedValue([]),
  getWoodOrderRevisions: vi.fn().mockResolvedValue({ revisions: [] }),
}));

describe("M3 Web CAD Studio Capabilities", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useStudioStore.getState().loadDraft(createDefaultStudioDraft("free-test-1"));
  });

  afterEach(() => {
    cleanup();
  });

  it("T19: shorthand parser supports explicit Flat vs Volume mode, rejects non-positive/NaN/Infinity, and flags ambiguity", () => {
    const flatRes = parseShorthandRowInput("400*716*2 راست", "mm", { entryMode: "FLAT" });
    expect(flatRes.ok).toBe(true);
    if (flatRes.ok) {
      expect(flatRes.row.kind).toBe("FLAT_PANEL");
      expect(flatRes.parsed.widthMm).toBe(400);
      expect(flatRes.parsed.heightMm).toBe(716);
      expect(flatRes.parsed.quantity).toBe(2);
    }

    const volRes = parseShorthandRowInput("800*550*720*2 کمد", "mm", { entryMode: "VOLUME" });
    expect(volRes.ok).toBe(true);
    if (volRes.ok) {
      expect(volRes.row.kind).toBe("PARAMETRIC_ASSEMBLY");
      expect(volRes.parsed.lengthMm).toBe(800);
      expect(volRes.parsed.depthMm).toBe(550);
      expect(volRes.parsed.heightMm).toBe(720);
      expect(volRes.parsed.quantity).toBe(2);
    }

    const ambigFlat4 = parseShorthandRowInput("800*550*720*2", "mm", { entryMode: "FLAT" });
    expect(ambigFlat4.ok).toBe(false);
    if (!ambigFlat4.ok) {
      expect(ambigFlat4.requiresConfirmation).toBe(true);
      expect(ambigFlat4.suggestedMode).toBe("VOLUME");
    }

    expect(parseShorthandRowInput("800*0*720", "mm", { entryMode: "VOLUME" }).ok).toBe(false);
    expect(parseShorthandRowInput("-400*716*1", "mm", { entryMode: "FLAT" }).ok).toBe(false);
    expect(parseShorthandRowInput("NaN*716*1", "mm", { entryMode: "FLAT" }).ok).toBe(false);
    expect(parseShorthandRowInput("Infinity*716*1", "mm", { entryMode: "FLAT" }).ok).toBe(false);
  });

  it("T17 & T16: nesting engine keeps grain=NONE + allowRotation=false un-transposed, respects trim=0, and scopes vacuum limit to vacuum-routed parts", () => {
    const t17 = optimizeMultiMaterial(
      [
        {
          id: "p1",
          name: "پنل ۱",
          width: 498,
          height: 500,
          count: 2,
          thickness: 16,
          materialId: "white_16",
          grain: "NONE",
          allowRotation: false,
        },
      ],
      { sheetWidth: 1000, sheetHeight: 500, trim: 0, kerf: 4, deductPvc: false },
    );

    expect(t17.groups[0]?.sheets).toHaveLength(1);
    expect(t17.groups[0]?.sheets[0]?.parts).toHaveLength(2);
    expect(t17.groups[0]?.unplacedParts).toHaveLength(0);

    const t16 = optimizeMultiMaterial(
      [
        {
          id: "saw-part",
          name: "قطعه اره معمولی",
          width: 1100,
          height: 2200,
          count: 1,
          thickness: 16,
          materialId: "white_16",
          customWorkflowSteps: [
            { id: "cut", stationCode: "SAW", title: "برش", stationBadge: "اره", active: true, done: false, note: "" },
          ],
        },
        {
          id: "vac-part",
          name: "درب ممبران بزرگ",
          width: 1100,
          height: 2200,
          count: 1,
          thickness: 16,
          materialId: "white_16",
          customWorkflowSteps: [
            { id: "vac", stationCode: "VACUUM", title: "وکیوم", stationBadge: "وکیوم", active: true, done: false, note: "" },
          ],
        },
      ],
      {
        sheetWidth: 2440,
        sheetHeight: 1220,
        trim: 10,
        kerf: 4,
        deductPvc: false,
        vacuumBed: { usefulWidthMm: 1000, usefulHeightMm: 2000, allowRotation: false },
      },
    );

    const group = t16.groups[0]!;
    expect(group.sheets[0]?.parts.some((p) => p.baseId === "saw-part")).toBe(true);
    expect(group.unplacedParts.some((u) => u.part.id === "vac-part" && u.reason.includes("EXCEEDS_VACUUM_BED_LIMIT"))).toBe(true);
    expect(group.unplacedParts.some((u) => u.part.id === "saw-part")).toBe(false);
  });

  it("MaterialPicker renders mapping status, validates thickness mismatch, and does not coerce unknown IDs to MDF", () => {
    const customMats: WoodMaterialProfile[] = [
      {
        id: "oak-natural-18",
        code: "OAK-18",
        nameFa: "بلوط طبیعی ۱۸ میل",
        mappingStatus: "MAPPED",
        materialKind: "SOLID_WOOD",
        nominalThicknessMm: 18,
        allowedThicknessesMm: [18],
        allowedSheetSizes: [{ widthMm: 2440, heightMm: 1220, trimMm: 10 }],
        hasGrain: true,
        grainDirection: "LENGTHWISE",
        allowRotation: false,
        bendable: false,
        isExperimental: false,
      },
    ];
    const onChange = vi.fn();
    const { rerender } = render(
      <MaterialPicker
        materials={customMats}
        valueMaterialId="unknown_custom_mat"
        onChange={onChange}
      />,
    );
    expect(screen.getByTestId("material-picker-unknown-warning")).toBeTruthy();

    rerender(
      <MaterialPicker
        materials={customMats}
        valueMaterialId="oak-natural-18"
        requiredThicknessMm={16}
        onChange={onChange}
      />,
    );
    expect(screen.getByTestId("material-picker-thickness-error")).toBeTruthy();
  });

  it("DesignLayersPanel supports add, hide (scene only), lock, and non-empty delete reassignment", () => {
    const ks10 = buildKardoSampleRow("KS10", "row-ks10");
    useStudioStore.getState().addRow(ks10);
    render(<DesignLayersPanel />);

    expect(screen.getByTestId("design-layer-row-layer-structure")).toBeTruthy();
    fireEvent.click(screen.getByTestId("layer-hide-btn-layer-structure"));

    const afterHide = useStudioStore.getState();
    const plan = compileStudioDraftToOrderPlan(afterHide.draft, { orderId: "free-test-1" });
    expect(plan.bomItems.length).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId("layer-delete-btn-layer-structure"));
    fireEvent.click(screen.getByTestId("confirm-delete-layer-layer-structure"));
    const updatedAsm = useStudioStore.getState().draft.rows[0]!.spec as {
      layers: Array<{ layerId: string }>;
      parts: Array<{ layerId: string }>;
    };
    expect(updatedAsm.layers.some((l) => l.layerId === "layer-structure")).toBe(false);
    expect(updatedAsm.parts.every((p) => p.layerId !== "layer-structure")).toBe(true);
  });

  it("InspectorJointsTab renders live SVG cross-section schematic, deduction formula, back-panel modes, and constraint diagnostics", () => {
    const ks10 = buildKardoSampleRow("KS10", "row-ks10");
    useStudioStore.getState().addRow(ks10);
    render(<InspectorJointsTab />);

    expect(screen.getByTestId("inspector-joints-tab")).toBeTruthy();
    expect(screen.getByTestId("joint-cross-section-svg-j-top-left")).toBeTruthy();
    expect(screen.getByTestId("joint-formula-j-top-left")).toBeTruthy();

    fireEvent.change(screen.getByTestId("back-panel-mode-select"), {
      target: { value: "GROOVED" },
    });
    const updatedSpec = useStudioStore.getState().draft.rows[0]!.spec as {
      backPanel?: { mode: string };
    };
    expect(updatedSpec.backPanel?.mode).toBe("GROOVED");
  });

  it("InspectorParametricAssemblyTab edits 12-component CoffeeBar/Island/Column orientation live", () => {
    const ks13 = buildKardoSampleRow("KS13", "row-ks13");
    useStudioStore.getState().addRow(ks13);
    render(<InspectorParametricAssemblyTab />);

    expect(screen.getByTestId("inspector-parametric-builder")).toBeTruthy();
    expect(screen.getByTestId("parametric-overhang-back")).toBeTruthy();
  });

  it("renders FaceFeatureOp cutouts/holes in 2D SVG and the 3D solid", () => {
    const ks03 = buildKardoSampleRow("KS03", "row-ks03");
    useStudioStore.getState().addRow(ks03);
    const st = useStudioStore.getState();

    render(
      <Stage2DBlueprintSvg
        row={st.draft.rows[0]!}
        compiledRow={st.compiledPlan.rows[0]!}
        activeFaceId={null}
        activeZoneId={null}
        onSelectZone={() => {}}
        displayUnit="mm"
      />,
    );
    expect(screen.getByTestId("blueprint-face-features-layer")).toBeTruthy();
    expect(screen.getByTestId("blueprint-feature-rect-ks03-window")).toBeTruthy();

    const scene = buildStudioScene(st.compiledPlan, {
      draft: st.draft,
      activeRowId: "row-ks03",
    });
    // Check the panel itself, independent of the tessellator and glass overlays.
    const panels: THREE.BufferGeometry[] = [];
    scene.rootGroup.traverse(obj => {
      if (!obj.userData.solvedFaceFeatures) return;
      const panel = obj.children.find(child => (child as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
      if (panel) panels.push(panel.geometry);
    });
    expect(panels.length).toBeGreaterThan(0);
    const material = new THREE.MeshBasicMaterial({side: THREE.DoubleSide});
    const cutThrough = panels.some(geometry => {
      geometry.computeBoundingBox();
      const box = geometry.boundingBox!;
      const mesh = new THREE.Mesh(geometry, material);
      const center = box.getCenter(new THREE.Vector3());
      const hits = (x: number) => new THREE.Raycaster(
        new THREE.Vector3(x, center.y, box.max.z + 1), new THREE.Vector3(0,0,-1),
      ).intersectObject(mesh, false).length;
      return hits(box.min.x + 30) > 0 && hits(center.x) === 0;
    });
    material.dispose();
    expect(cutThrough).toBe(true);
    disposeThreeHierarchy(scene.scene);
  });

  it("DoorFacadeStudio inline header title commits on Enter, rejects empty, and cancels on Escape", () => {
    const onTitleChange = vi.fn();
    render(
      <DoorFacadeStudio
        orderId="free-test-1"
        projectTitle="پروژه اولیه"
        onProjectTitleChange={onTitleChange}
      />,
    );

    fireEvent.click(screen.getByTestId("studio-header-project-title"));
    const input = screen.getByTestId("studio-header-title-input") as HTMLInputElement;

    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByTestId("studio-header-title-error")).toBeTruthy();
    expect(onTitleChange).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "کافی‌بار سعادت‌آباد" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onTitleChange).toHaveBeenCalledWith("کافی‌بار سعادت‌آباد");
  });

  it("registers all KS01..KS14 built-in samples in BUILTIN_KARDO_DEFAULT_TEMPLATES", () => {
    for (const sample of KARDO_BUILT_IN_SAMPLES) {
      const tpl = BUILTIN_KARDO_DEFAULT_TEMPLATES.find((t) => t.code === sample.code);
      expect(tpl).toBeDefined();
      expect(tpl?.svgPreview).toContain(sample.code);
    }
  });

  it("supports part-to-layer reassignment and blocks Stage2D margin drag on locked layer", () => {
    const ks10 = buildKardoSampleRow("KS10", "row-ks10-lock-reassign");
    useStudioStore.getState().addRow(ks10);
    render(<DesignLayersPanel />);

    const asm0 = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    const facadePart = asm0.parts.find((p) => p.layerId !== "layer-structure")!;
    expect(facadePart).toBeDefined();

    // Reassign unlocked part to layer-interior
    const partSelect = screen.getByTestId(`part-layer-select-${facadePart.partId}`) as HTMLSelectElement;
    fireEvent.change(partSelect, { target: { value: "layer-interior" } });
    const asmAfterMove = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    expect(asmAfterMove.parts.find((p) => p.partId === facadePart.partId)?.layerId).toBe(
      "layer-interior",
    );

    // Lock layer-interior -> Stage2DBlueprintSvg margin pointerDown on that part must be blocked
    fireEvent.click(screen.getByTestId("layer-lock-btn-layer-interior"));
    const st = useStudioStore.getState();
    const row = st.draft.rows[0]!;
    const compiledRow = st.compiledPlan.rows[0]!;
    render(
      <Stage2DBlueprintSvg
        row={row}
        compiledRow={compiledRow}
        activeFaceId={`part:${facadePart.partId}:FRONT`}
        activeZoneId={null}
        onSelectZone={() => {}}
        displayUnit="mm"
      />,
    );
    const marginHandle = screen.queryByTestId("canvas-margin-handle-top");
    if (marginHandle) {
      fireEvent.pointerDown(marginHandle, { clientX: 100, clientY: 100 });
      expect(useStudioStore.getState().lockBlockedMessage).toBeTruthy();
    }
  });

  it("InspectorJointsTab excludes invalid BOTH option, edits clearance/groove params, and adds a new joint", () => {
    const ks10 = buildKardoSampleRow("KS10", "row-ks10-joints");
    useStudioStore.getState().addRow(ks10);
    render(<InspectorJointsTab />);

    const deductSelect = screen.getByTestId("joint-deduct-select-j-top-left") as HTMLSelectElement;
    const optionValues = Array.from(deductSelect.options).map((o) => o.value);
    expect(optionValues).toEqual(["PART_A", "PART_B", "NEITHER"]);
    expect(optionValues).not.toContain("BOTH");

    const clearanceInput = screen.getByTestId("joint-clearance-input-j-top-left") as HTMLInputElement;
    fireEvent.change(clearanceInput, { target: { value: "2.5" } });
    fireEvent.blur(clearanceInput);

    fireEvent.change(screen.getByTestId("joint-kind-select-j-top-left"), {
      target: { value: "GROOVE" },
    });
    expect(screen.getByTestId("joint-groove-depth-j-top-left")).toBeTruthy();
    expect(screen.getByTestId("joint-groove-engagement-j-top-left")).toBeTruthy();
    expect(screen.getByTestId("joint-groove-setback-j-top-left")).toBeTruthy();

    const beforeJoints = (
      useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec
    ).joints.length;
    fireEvent.click(screen.getByTestId("add-joint-btn"));
    const afterAsm = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    expect(afterAsm.joints.length).toBe(beforeJoints + 1);
    expect(afterAsm.joints.find((j) => j.jointId === "j-top-left")?.clearanceMm).toBe(2.5);
  });

  it("InspectorParametricAssemblyTab edits 12-component back panel, zones, equal shelves, dividers, and stemware", () => {
    const ks11 = buildKardoSampleRow("KS11", "row-ks11-builder");
    useStudioStore.getState().addRow(ks11);
    render(<InspectorParametricAssemblyTab />);

    expect(screen.getByTestId("parametric-back-panel-section")).toBeTruthy();
    fireEvent.change(screen.getByTestId("parametric-back-mode-select"), {
      target: { value: "GROOVED" },
    });
    expect(screen.getByTestId("parametric-back-groove-engagement")).toBeTruthy();

    fireEvent.click(screen.getByTestId("parametric-back-double-sided"));
    const asmAfterBack = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    expect(asmAfterBack.backPanel?.mode).toBe("GROOVED");
    expect(asmAfterBack.backPanel?.exteriorVisible).toBe(true);

    // Add zone, shelf, divider, stemware and test equal-distribute shelves
    fireEvent.click(screen.getByTestId("parametric-add-zone-btn"));
    fireEvent.click(screen.getByTestId("parametric-add-shelf-btn"));
    fireEvent.click(screen.getByTestId("parametric-add-divider-btn"));
    fireEvent.click(screen.getByTestId("parametric-add-stemware-btn"));
    expect(screen.getByTestId("parametric-equal-shelves-btn")).toBeTruthy();
    fireEvent.click(screen.getByTestId("parametric-equal-shelves-btn"));

    const cfgAfter = (
      useStudioStore.getState().draft.rows[0]!.spec as unknown as {
        furnitureConfig?: { zones?: unknown[]; shelves?: unknown[]; dividers?: unknown[]; stemwareRacks?: unknown[] };
      }
    ).furnitureConfig;
    expect((cfgAfter?.zones ?? []).length).toBeGreaterThan(0);
    expect((cfgAfter?.shelves ?? []).length).toBeGreaterThan(0);
    expect((cfgAfter?.dividers ?? []).length).toBeGreaterThan(0);
    expect((cfgAfter?.stemwareRacks ?? []).length).toBeGreaterThan(0);
  });

  it("InspectorFaceCanvasTab supports CUSTOM_POLYGON vertex editing with min-3 guard and Persian labels", () => {
    const ks01 = buildKardoSampleRow("KS01", "row-ks01-poly");
    useStudioStore.getState().addRow(ks01);
    render(<InspectorFaceCanvasTab />);

    fireEvent.click(screen.getByTestId("add-feature-polygon"));
    expect(screen.getByTestId("polygon-editor-poly-1")).toBeTruthy();

    const remove0 = screen.getByTestId("polygon-remove-vertex-poly-1-0") as HTMLButtonElement;
    expect(remove0.disabled).toBe(true); // min 3 vertices

    fireEvent.click(screen.getByTestId("polygon-add-vertex-poly-1"));
    const x3 = screen.getByTestId("polygon-vertex-x-poly-1-3") as HTMLInputElement;
    fireEvent.change(x3, { target: { value: "145" } });
    fireEvent.blur(x3);

    const spec = useStudioStore.getState().draft.rows[0]!.spec as StudioFlatPanelSpec;
    const polyFeat = spec.surface?.faceFeatures?.find((f) => f.id === "poly-1");
    expect(polyFeat?.kind).toBe("CUSTOM_POLYGON");
    if (polyFeat?.kind === "CUSTOM_POLYGON") {
      expect(polyFeat.vertices).toHaveLength(4);
      expect(polyFeat.vertices[3]?.xMm).toBe(145);
    }
  });

  it("supports PARAMETRIC_ASSEMBLY template save with metadata and WorkshopSettingsDrawer sheet/tool/vacuum controls", async () => {
    mockApiFetch.mockImplementation(async (url: string, init?: { method?: string; body?: unknown }) => {
      if (url.includes("/studio-templates") && init?.method === "POST") {
        const rawBody = init.body;
        const body = (
          typeof rawBody === "string"
            ? JSON.parse(rawBody)
            : (rawBody ?? {})
        ) as Record<string, unknown>;
        return {
          id: "tpl-custom-pa-1",
          code: body.code,
          nameFa: body.nameFa,
          descriptionFa: body.descriptionFa ?? null,
          level: body.level,
          category: body.category,
          displayCategory: body.displayCategory ?? null,
          folderName: body.folderName ?? null,
          tags: body.tags ?? [],
          schemaVersion: 1,
          payload: body.payload,
          ownerUserId: "u-1",
          isActive: true,
          createdAt: "2026-12-16T00:00:00.000Z",
          updatedAt: "2026-12-16T00:00:00.000Z",
        };
      }
      return [];
    });

    const ks11 = buildKardoSampleRow("KS11", "row-ks11-tpl");
    useStudioStore.getState().addRow(ks11);
    render(<InspectorParametricAssemblyTab />);

    fireEvent.click(screen.getByTestId("parametric-save-template-btn"));
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/قاب دوتکه/)).toBeTruthy();
    });
    fireEvent.change(screen.getByPlaceholderText(/قاب دوتکه/), {
      target: { value: "کافی‌بار سفارشی تست" },
    });
    fireEvent.change(screen.getByTestId("template-save-display-category"), {
      target: { value: "COFFEE_BAR" },
    });
    fireEvent.change(screen.getByTestId("template-save-folder"), {
      target: { value: "سفارشی" },
    });
    fireEvent.change(screen.getByTestId("template-save-tags"), {
      target: { value: "کافی‌بار، آرک" },
    });
    fireEvent.click(screen.getByText("ذخیره الگو"));

    await waitFor(() => {
      const postCall = mockApiFetch.mock.calls.find(
        (c) => String(c[0]).includes("/studio-templates") && (c[1] as { method?: string })?.method === "POST",
      );
      expect(postCall).toBeTruthy();
      const rawSent = (postCall![1] as { body?: unknown }).body;
      const sent = (
        typeof rawSent === "string" ? JSON.parse(rawSent) : (rawSent ?? {})
      ) as Record<string, unknown>;
      expect(sent.category).toBe("PARAMETRIC_ASSEMBLY");
      expect(sent.displayCategory).toBe("COFFEE_BAR");
      expect(sent.folderName).toBe("سفارشی");
      expect(sent.tags).toEqual(["کافی‌بار", "آرک"]);
    });

    // StudioToolDockRight applies KS08/KS11/CURVE_PRESET cleanly
    cleanup();
    render(<StudioToolDockRight />);
    fireEvent.click(screen.getByTestId("tool-dock-templates-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("template-apply-btn-KS12")).toBeTruthy();
    });
    const rowsBeforeApply = useStudioStore.getState().draft.rows.length;
    fireEvent.click(screen.getByTestId("template-apply-btn-KS12"));
    expect(useStudioStore.getState().draft.rows.length).toBe(rowsBeforeApply + 1);

    // WorkshopSettingsDrawer selectedSheetId, selectedCncToolId, vacuumBedLimits
    cleanup();
    render(<WorkshopSettingsDrawer open onOpenChange={() => {}} initialTab="project" />);
    fireEvent.change(screen.getByTestId("project-setting-selectedSheetId"), {
      target: { value: "MDF_3660_1830" },
    });
    fireEvent.change(screen.getByTestId("project-setting-selectedCncToolId"), {
      target: { value: "TOOL_CNC_8MM" },
    });
    expect(useStudioStore.getState().draft.projectSettings?.selectedSheetId).toBe("MDF_3660_1830");
    expect(useStudioStore.getState().draft.projectSettings?.selectedCncToolId).toBe("TOOL_CNC_8MM");

    fireEvent.click(screen.getByTestId("settings-tab-workshop"));
    const vacW = screen.getByTestId("workshop-vacuum-width") as HTMLInputElement;
    fireEvent.change(vacW, { target: { value: "1450" } });
    fireEvent.blur(vacW);
    const stdVac = (
      useStudioStore.getState().draft.workshopStandards as unknown as {
        vacuumBedLimits?: Record<string, { widthMm: number }>;
      }
    )?.vacuumBedLimits;
    expect(Object.values(stdVac ?? {})[0]?.widthMm).toBe(1450);
  });

  it("translates all 6 face-features.ts DFM codes to Persian and renders StudioStage2D PARAMETRIC_ASSEMBLY + Persian DFM badge", () => {
    const featureCodes = [
      "INVALID_FEATURE_SPEC",
      "FEATURE_OUT_OF_BOUNDS",
      "TOOL_RADIUS_INFEASIBLE",
      "BLIND_DEPTH_EXCEEDS_THICKNESS",
      "CORNER_MODIFIERS_EXCEED_EDGE",
      "FEATURE_GROOVE_COLLISION",
    ] as const;
    for (const code of featureCodes) {
      const fa = formatDfmIssueFa({
        code,
        severity: "BLOCKED",
        message: `raw ${code}`,
        anchor: {},
      });
      expect(fa.titleFa).not.toBe("هشدار کنترل مهندسی تولید");
      expect(fa.detailFa).not.toContain(`raw ${code}`);
      expect(fa.fixFa.length).toBeGreaterThan(10);
    }

    const ks11 = buildKardoSampleRow("KS11", "row-ks11-stage");
    useStudioStore.getState().addRow(ks11);
    render(<StudioStage2D />);
    expect(screen.getByText("سازنده پارامتریک")).toBeTruthy();
    const dfmBadge = screen.getByTestId("stage2d-dfm-badge");
    expect(dfmBadge.getAttribute("data-dfm-status")).toBeTruthy();
    expect(dfmBadge.textContent).toMatch(/سالم|نیازمند بررسی|خطای مهندسی/);
  });

  it("enforces lock checks on deleteRows, updatePolygonVertices, updateCurveGeometry, applyTemplateSnapshot, updateParametricBackPanel, addParametricConstraint, and removeParametricConstraint", () => {
    const ks11 = buildKardoSampleRow("KS11", "row-ks11-lock");
    const store = useStudioStore.getState();
    store.addRow(ks11);
    const asmBefore = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    const firstPartId = asmBefore.parts[0]!.partId;
    const secondPartId = asmBefore.parts[1]!.partId;

    // Add a constraint BEFORE locking so removeParametricConstraint targets an existing constraint
    useStudioStore.getState().addParametricConstraint("row-ks11-lock", {
      constraintId: "c-existing-before-lock",
      kind: "EQUAL_SPLIT",
      targetPartId: firstPartId,
      referencePartId: secondPartId,
      targetVar: "heightMm",
      enabled: true,
    });

    // Lock all layers and parts on ks11 so row-level and back-panel mutations are blocked
    const layerList =
      asmBefore.layers && asmBefore.layers.length > 0
        ? asmBefore.layers
        : [{ layerId: "layer-body" }, { layerId: "layer-back" }];
    for (const layer of layerList) {
      useStudioStore.getState().updateDesignLayerFlags(layer.layerId, { locked: true }, "row-ks11-lock");
    }
    for (const part of asmBefore.parts) {
      if (!part.locked) {
        useStudioStore.getState().togglePartLock("row-ks11-lock", part.partId, true);
      }
    }

    useStudioStore.getState().clearLockBlockedMessage();
    useStudioStore.getState().updateParametricBackPanel("row-ks11-lock", {
      mode: "INSET",
      thicknessMm: 8,
      grooveEngagementMm: 5,
      setbackFromRearMm: 10,
      veneerOrientation: "NONE",
      affectsOverallDepth: true,
      exteriorVisible: false,
    });
    expect(useStudioStore.getState().lockBlockedMessage).toBeTruthy();

    useStudioStore.getState().clearLockBlockedMessage();
    useStudioStore.getState().addParametricConstraint("row-ks11-lock", {
      constraintId: "c-locked-test",
      kind: "EQUAL_SPLIT",
      targetPartId: firstPartId,
      referencePartId: secondPartId,
      targetVar: "heightMm",
      enabled: true,
    });
    expect(useStudioStore.getState().lockBlockedMessage).toBeTruthy();

    useStudioStore.getState().clearLockBlockedMessage();
    useStudioStore.getState().removeParametricConstraint("row-ks11-lock", "c-existing-before-lock");
    expect(useStudioStore.getState().lockBlockedMessage).toBeTruthy();

    useStudioStore.getState().clearLockBlockedMessage();
    useStudioStore.getState().deleteRows(["row-ks11-lock"]);
    expect(useStudioStore.getState().lockBlockedMessage).toBeTruthy();
    expect(useStudioStore.getState().draft.rows.some((r) => r.studioRowId === "row-ks11-lock")).toBe(true);

    // Polygon & Curve & Template snapshot lock blocks on locked layer
    const ks04 = buildKardoSampleRow("KS04", "row-col-lock");
    const ks08 = buildKardoSampleRow("KS08", "row-curve-lock");
    ks04.spec = { ...ks04.spec, layerId: "layer-locked-nonparam" };
    ks08.spec = { ...ks08.spec, layerId: "layer-locked-nonparam" };
    useStudioStore.getState().addRow(ks04);
    useStudioStore.getState().addRow(ks08);
    useStudioStore.getState().addDesignLayer({
      layerId: "layer-locked-nonparam",
      nameFa: "لایه قفل غیرپارامتریک",
      kind: "CUSTOM",
      visible: true,
      locked: true,
      sortOrder: 99,
      builtIn: false,
    });

    useStudioStore.getState().clearLockBlockedMessage();
    useStudioStore.getState().updatePolygonVertices("row-col-lock", [
      { xMm: 0, yMm: 0 },
      { xMm: 200, yMm: 0 },
      { xMm: 200, yMm: 200 },
    ]);
    expect(useStudioStore.getState().lockBlockedMessage).toBeTruthy();

    useStudioStore.getState().clearLockBlockedMessage();
    useStudioStore.getState().updateCurveGeometry("row-curve-lock", { finishedRadiusMm: 777 });
    expect(useStudioStore.getState().lockBlockedMessage).toBeTruthy();

    useStudioStore.getState().clearLockBlockedMessage();
    useStudioStore.getState().applyTemplateSnapshot(
      { rowId: "row-ks11-lock" },
      {
        templateId: "tpl-lock",
        code: "TPL-LOCK",
        nameFa: "قفل تست",
        level: "USER_PERSONAL",
        category: "PARAMETRIC_ASSEMBLY",
        schemaVersion: 1,
        appliedAtIso: "2026-12-16T00:00:00.000Z",
        payloadSnapshot: { studioRow: ks11 },
      },
      { targetOuterWidthMm: 1200 },
    );
    expect(useStudioStore.getState().lockBlockedMessage).toBeTruthy();
  });

  it("translates all 46 additional engine DFM codes (including CANVAS_MARGINS_EXCEED_FACE) without generic fallback", () => {
    const all46Codes = [
      "CANVAS_DIVIDERS_EXCEED_SPAN",
      "CANVAS_INVALID_SPEC",
      "CANVAS_MARGINS_EXCEED_FACE",
      "CANVAS_OUT_OF_BOUNDS",
      "CANVAS_SYMMETRY_ASYMMETRIC_MARGINS",
      "CANVAS_ZONES_OVERFLOW",
      "FLUTED_OUT_OF_BOUNDS",
      "GLASS_CUTOUT_PANEL_TOO_SMALL",
      "CORNER_RADIUS_EXCEEDS_PANEL",
      "BEND_DIRECTION_INCOMPATIBLE",
      "GRAIN_ORIENTATION_INCOMPATIBLE",
      "MATERIAL_NOT_BENDABLE",
      "CURVE_CHORD_EXCEEDS_DIAMETER",
      "CURVE_PANEL_LENGTH_TOO_SHORT",
      "INVALID_SKIN_SPEC",
      "KERF_PITCH_TOO_TIGHT",
      "RADIUS_BELOW_SKIN_STACK",
      "INVALID_SEAM_POLICY",
      "SEAM_PLACEMENT_INFEASIBLE",
      "CHAMFER_SUM_EXCEEDS_EDGE",
      "COLUMN_CAP_EXCEEDS_HEIGHT",
      "COLUMN_PLATE_Z_OVERLAP",
      "JOINT_DEDUCTION_NON_POSITIVE",
      "MANUAL_LOCK_WIDTH_EXHAUSTED",
      "MITER_ANGLE_INFEASIBLE",
      "POLYGON_DEGENERATE",
      "POLYGON_INWARD_OFFSET_COLLAPSED",
      "DUPLICATE_STUDIO_ROW_ID",
      "INVALID_ALLOWANCE",
      "INVALID_STATION_CODE",
      "INVALID_STORED_DIMENSIONS",
      "INVALID_STUDIO_DRAFT",
      "OPTION_DEPENDENCY_MISSING",
      "OPTION_ROW_KIND_INVALID",
      "OPTION_SCHEMA_VERSION_MISMATCH",
      "OPTION_SCOPE_INVALID",
      "OPTION_UNREGISTERED",
      "OPTION_VALUE_INVALID",
      "PLATE_EDGE_BANDING_UNSUPPORTED_EDGE",
      "PLATE_EDGE_OVERRIDE_OUT_OF_RANGE",
      "COMPOSITE_PROJECT_INVALID_SPEC",
      "CONFLICTING_GROUP_INTEGRITY_MODE",
      "CONFLICTING_GROUP_MITER_TIMING",
      "INVALID_STATION_ORDER",
      "MONOLITHIC_BLANK_NON_ADJACENT",
      "MONOLITHIC_BLANK_SPEC_MISMATCH",
    ] as const;

    for (const code of all46Codes) {
      const fa = formatDfmIssueFa({
        code,
        severity: "BLOCKED",
        message: `raw ${code}`,
        anchor: {},
      });
      expect(fa.titleFa).not.toBe("هشدار کنترل مهندسی تولید");
      expect(fa.detailFa).not.toBe(
        "یکی از پارامترهای مهندسی این بخش نیازمند بازبینی با استانداردهای کارگاه است.",
      );
      expect(fa.detailFa).not.toContain(`raw ${code}`);
      expect(fa.fixFa.length).toBeGreaterThan(10);
    }
  });

  it("blocks deleteRows when only 1 part in KS11 is locked, and blocks selectiveCopyRow & setColumnStaveCount on locked rows", () => {
    const ks11 = buildKardoSampleRow("KS11", "row-ks11-single-lock");
    const ks04 = buildKardoSampleRow("KS04", "row-col-stave-lock");
    const ks01 = buildKardoSampleRow("KS01", "row-door-src");
    ks04.spec = { ...ks04.spec, layerId: "layer-locked-col" };

    useStudioStore.getState().addRow(ks11);
    useStudioStore.getState().addRow(ks04);
    useStudioStore.getState().addRow(ks01);
    useStudioStore.getState().addDesignLayer({
      layerId: "layer-locked-col",
      nameFa: "لایه قفل ستون",
      kind: "CUSTOM",
      visible: true,
      locked: true,
      sortOrder: 88,
      builtIn: false,
    });

    // Lock ONLY the first part of ks11
    const asm = useStudioStore.getState().draft.rows[0]!.spec as unknown as ParametricAssemblySpec;
    const onlyOnePartId = asm.parts[0]!.partId;
    useStudioStore.getState().togglePartLock("row-ks11-single-lock", onlyOnePartId, true);

    useStudioStore.getState().clearLockBlockedMessage();
    useStudioStore.getState().deleteRows(["row-ks11-single-lock"]);
    expect(useStudioStore.getState().lockBlockedMessage).toBeTruthy();
    expect(
      useStudioStore.getState().draft.rows.some((r) => r.studioRowId === "row-ks11-single-lock"),
    ).toBe(true);

    // selectiveCopyRow blocked on locked target
    useStudioStore.getState().clearLockBlockedMessage();
    useStudioStore.getState().selectiveCopyRow("row-door-src", ["row-col-stave-lock"], "ALL");
    expect(useStudioStore.getState().lockBlockedMessage).toBeTruthy();

    // setColumnStaveCount blocked on locked column row
    useStudioStore.getState().clearLockBlockedMessage();
    useStudioStore.getState().setColumnStaveCount("row-col-stave-lock", 4);
    expect(useStudioStore.getState().lockBlockedMessage).toBeTruthy();
  });
});
