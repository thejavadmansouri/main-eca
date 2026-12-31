import { expect, it, vi } from "vitest";
import type { Mesh, MeshStandardMaterial } from "three";
import { compileStudioDraftToOrderPlan, type StudioDraft } from "@warehouse-os/wood-engine";
import { apiFetch } from "@/lib/api";
import { listRemoteFreeEntryDrafts, loadRemoteFreeEntryDraft } from "@/lib/studio-free-entry-api";
import { applySceneDisplayMode, buildStudioScene, disposeThreeHierarchy } from "../three-scene-builder";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

const orderId = "glass-case";
const draft: StudioDraft = {
  orderId, draftVersion: 2, projectDefaults: { thicknessMm: 18 },
  rows: [{
    studioRowId: "case", kind: "PARAMETRIC_ASSEMBLY", quantity: 1,
    spec: {
      modelType: "PARAMETRIC_ASSEMBLY_V1", modelVersion: 1, assemblyKind: "COFFEE_BAR",
      overallDimsMm: { lengthMm: 600, heightMm: 800, depthMm: 400 },
      parts: [{
        partId: "infill", partKey: "infill", label: "Glass", semanticRole: "GLASS_INFILL",
        materialId: "glass_clear_4", isGlass: true,
        dimsMm: { widthMm: 410, heightMm: 700, thicknessMm: 6 },
      }],
    },
  }],
};

it("keeps server summaries visible without loading every model", async () => {
  const summary = { id: "case-id", projectTitle: "Case", revision: 3, isFreeEntry: true, partsCount: 1 };
  const fetch = vi.mocked(apiFetch);
  fetch.mockResolvedValueOnce([summary]).mockResolvedValueOnce({ ...summary, payload: { studioDraft: draft } });
  const items = await listRemoteFreeEntryDrafts();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(items[0]).toMatchObject(summary);
  expect(items[0]?.draft).toBeUndefined();
  expect((await loadRemoteFreeEntryDraft(items[0]!.id))?.draft).toEqual(draft);
});

it("keeps glass transparent after leaving engineering view", () => {
  const plan = compileStudioDraftToOrderPlan(draft, { orderId });
  const built = buildStudioScene(plan, { draft, activeRowId: "case" });
  try {
    const mesh = built.rootGroup.getObjectByName("infill-mesh") as Mesh;
    const material = mesh.material as MeshStandardMaterial;
    applySceneDisplayMode(built.rootGroup, "engineering", 0);
    expect(material.wireframe).toBe(true);
    applySceneDisplayMode(built.rootGroup, "finished", 0);
    expect(material.transparent).toBe(true);
    expect(material.opacity).toBeLessThan(1);
    expect(material.depthWrite).toBe(false);
  } finally {
    disposeThreeHierarchy(built.scene);
  }
});
