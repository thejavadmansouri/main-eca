import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  appliedTemplateSnapshotSchema,
  columnChainSpecSchema,
  columnSpecSchema,
  curveArchSpecSchema,
  faceCanvasSchema,
  studioRowSchema,
} from "@warehouse-os/wood-engine";
import { ApiException } from "./api-error-messages";
import {
  BUILTIN_KARDO_DEFAULT_TEMPLATES,
  STUDIO_TEMPLATES_CACHE_KEY,
  buildAppliedTemplateSnapshot,
  createStudioTemplate,
  deleteStudioTemplate,
  listStudioTemplates,
  readStudioTemplatesCache,
  updateStudioTemplate,
  type StudioTemplateRecord,
} from "./studio-templates-api";

function stubJsonResponse(status: number, body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      headers: {
        get: (h: string) =>
          h.toLowerCase() === "content-type"
            ? "application/json; charset=utf-8"
            : null,
      },
      json: async () => body,
    }),
  );
}

const sampleTemplate: StudioTemplateRecord = {
  id: "tpl-ws-1",
  code: "WS-SHAKER-80",
  nameFa: "شیکر ۸ سانتی کارگاه",
  descriptionFa: "قالب اشتراکی کارگاه",
  level: "WORKSHOP_SHARED",
  category: "FACE_CANVAS",
  schemaVersion: 1,
  payload: {
    faceId: "face-main",
    margins: { top: 80, bottom: 80, left: 80, right: 80 },
    offsetX: 0,
    offsetY: 0,
    mirror: "NONE",
    symmetric: true,
    split: "VERTICAL",
    dividerMm: 0,
    zones: [
      {
        id: "z-main",
        size: { unit: "FLEX", weight: 1 },
        profile: "SHAKER",
        depthMm: 6,
      },
    ],
  },
  ownerUserId: null,
  isActive: true,
  createdAt: "2026-12-13T01:00:00.000Z",
  updatedAt: "2026-12-13T01:00:00.000Z",
};

describe("studio-templates-api", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("validates all BUILTIN_KARDO_DEFAULT_TEMPLATES against @warehouse-os/wood-engine schemas", () => {
    expect(BUILTIN_KARDO_DEFAULT_TEMPLATES.length).toBeGreaterThanOrEqual(5);

    for (const tpl of BUILTIN_KARDO_DEFAULT_TEMPLATES) {
      expect(tpl.level).toBe("KARDO_DEFAULT");
      if (tpl.category === "FACE_CANVAS") {
        expect(faceCanvasSchema.safeParse(tpl.payload).success).toBe(true);
      } else if (tpl.category === "COLUMN_PRESET") {
        if (
          tpl.payload?.templateFormat === "PARAMETRIC_COLUMN_V1" &&
          tpl.payload?.columnSpec &&
          typeof tpl.payload.columnSpec === "object"
        ) {
          expect(columnChainSpecSchema.safeParse(tpl.payload.columnSpec).success).toBe(true);
        } else {
          expect(columnSpecSchema.safeParse(tpl.payload).success).toBe(true);
        }
      } else if (tpl.category === "CURVE_PRESET") {
        expect(curveArchSpecSchema.safeParse(tpl.payload).success).toBe(true);
      } else if (tpl.category === "DOOR_STYLE") {
        expect(
          studioRowSchema.safeParse({ studioRowId: "tpl-check", ...tpl.payload })
            .success,
        ).toBe(true);
      } else if (tpl.category === "OPTION_BUNDLE") {
        expect(
          studioRowSchema.shape.options.safeParse(tpl.payload).success,
        ).toBe(true);
      }
    }
  });

  it("fetches templates online and persists emergency localStorage cache", async () => {
    stubJsonResponse(200, [sampleTemplate]);

    const res = await listStudioTemplates();
    expect(res).toEqual([sampleTemplate]);

    const cached = readStudioTemplatesCache();
    expect(cached).toEqual([sampleTemplate]);
    expect(
      JSON.parse(window.localStorage.getItem(STUDIO_TEMPLATES_CACHE_KEY) || "[]"),
    ).toEqual([sampleTemplate]);
  });

  it("falls back to localStorage emergency cache when API is unreachable", async () => {
    window.localStorage.setItem(
      STUDIO_TEMPLATES_CACHE_KEY,
      JSON.stringify([sampleTemplate]),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    );

    const res = await listStudioTemplates({ category: "FACE_CANVAS" });
    expect(res.some((t) => t.code === "WS-SHAKER-80")).toBe(true);
    expect(res.some((t) => t.level === "KARDO_DEFAULT")).toBe(true);
    expect(res.every((t) => t.category === "FACE_CANVAS")).toBe(true);
  });

  it("falls back to built-in Kardo defaults when offline and localStorage cache is empty", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("NetworkError")),
    );

    const res = await listStudioTemplates({ category: "CURVE_PRESET" });
    expect(res.length).toBeGreaterThanOrEqual(1);
    expect(res[0]!.level).toBe("KARDO_DEFAULT");
    expect(res[0]!.category).toBe("CURVE_PRESET");
  });

  it("propagates 403 ForbiddenException on RBAC failure without falling back", async () => {
    stubJsonResponse(403, {
      error: "FORBIDDEN",
      message: "ساخت قالب اشتراکی کارگاه فقط برای مدیران مجاز است.",
    });

    await expect(
      createStudioTemplate({
        code: "WS-FORBIDDEN",
        nameFa: "غیرمجاز",
        level: "WORKSHOP_SHARED",
        category: "FACE_CANVAS",
        payload: sampleTemplate.payload,
      }),
    ).rejects.toMatchObject({
      status: 403,
    } satisfies Partial<ApiException>);
  });

  it("updates and removes items in localStorage cache on create, update, and delete", async () => {
    stubJsonResponse(201, sampleTemplate);
    const created = await createStudioTemplate({
      code: sampleTemplate.code,
      nameFa: sampleTemplate.nameFa,
      level: "WORKSHOP_SHARED",
      category: "FACE_CANVAS",
      payload: sampleTemplate.payload,
    });
    expect(created.id).toBe("tpl-ws-1");
    expect(readStudioTemplatesCache()?.map((t) => t.id)).toContain("tpl-ws-1");

    const updatedRecord = {
      ...sampleTemplate,
      nameFa: "شیکر ۸ سانتی ویرایش‌شده",
      schemaVersion: 2,
    };
    stubJsonResponse(200, updatedRecord);
    const updated = await updateStudioTemplate("tpl-ws-1", {
      nameFa: "شیکر ۸ سانتی ویرایش‌شده",
      schemaVersion: 2,
    });
    expect(updated.nameFa).toBe("شیکر ۸ سانتی ویرایش‌شده");
    expect(
      readStudioTemplatesCache()?.find((t) => t.id === "tpl-ws-1")?.nameFa,
    ).toBe("شیکر ۸ سانتی ویرایش‌شده");

    stubJsonResponse(200, { deleted: true, id: "tpl-ws-1", isActive: false });
    const deleted = await deleteStudioTemplate("tpl-ws-1");
    expect(deleted.deleted).toBe(true);
    expect(readStudioTemplatesCache()?.map((t) => t.id)).not.toContain(
      "tpl-ws-1",
    );
  });

  it("builds a valid immutable AppliedTemplateSnapshot from a StudioTemplateRecord", () => {
    const snap = buildAppliedTemplateSnapshot(
      sampleTemplate,
      "2026-12-13T01:45:00.000Z",
    );
    expect(appliedTemplateSnapshotSchema.safeParse(snap).success).toBe(true);

    // Mutating the source template later does NOT mutate the snapshot
    (sampleTemplate.payload.margins as any).top = 999;
    expect((snap.payloadSnapshot.margins as any).top).toBe(80);
  });
});
