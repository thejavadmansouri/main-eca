import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { buildTemplate } from "./templates";
import { buildDesignDxf } from "./dxf";
import { buildOperationsSheetHtml } from "./ops-sheet";

/**
 * آزمون + تولید نمونهٔ واقعی خروجی کارگاه.
 * فایل‌ها در `output/design-library/` در ریشهٔ مخزن نوشته می‌شوند.
 */
describe("نمونهٔ خروجی کارگاه", () => {
  it("DXF لایه‌بندی‌شده، برگهٔ عملیات و فهرست قطعات را می‌سازد", async () => {
    const build = buildTemplate("KD-DOOR-SHAKER", {
      width: 900,
      height: 2150,
      thickness: 40,
      frameWidth: 80,
      grooveCount: 3,
      glass: true,
    });
    expect(build).not.toBeNull();
    if (!build) return;

    const outDir = join(process.cwd(), "..", "..", "output", "design-library");
    mkdirSync(outDir, { recursive: true });

    const manifest: Array<{ key: string; name: string; file: string | null; bytes: number }> = [];
    for (const part of build.parts) {
      const dxf = await buildDesignDxf(build, part.key);
      if (!dxf) {
        manifest.push({ key: part.key, name: part.name, file: null, bytes: 0 });
        continue;
      }
      const filename = `KD-DOOR-SHAKER-v${build.templateVersion}-${part.key}.dxf`;
      writeFileSync(join(outDir, filename), dxf.content, "utf8");
      expect(existsSync(join(outDir, filename))).toBe(true);
      expect(dxf.content).toContain("OUTLINE");
      manifest.push({ key: part.key, name: part.name, file: filename, bytes: Buffer.byteLength(dxf.content) });
    }

    const assembly = await buildDesignDxf(build, null);
    expect(assembly).not.toBeNull();
    if (assembly) {
      writeFileSync(join(outDir, "KD-DOOR-SHAKER-v1.0.0-assembly.dxf"), assembly.content, "utf8");
      manifest.push({
        key: "assembly",
        name: "نمای کامل",
        file: "KD-DOOR-SHAKER-v1.0.0-assembly.dxf",
        bytes: Buffer.byteLength(assembly.content),
      });
    }

    const html = buildOperationsSheetHtml(build);
    writeFileSync(join(outDir, "KD-DOOR-SHAKER-v1.0.0-ops.html"), html, "utf8");
    expect(html).toContain("برگهٔ عملیات ساخت");
    expect(html).toContain("تأیید نشده");

    writeFileSync(
      join(outDir, "KD-DOOR-SHAKER-v1.0.0-parts.json"),
      JSON.stringify(
        {
          templateCode: build.templateCode,
          templateVersion: build.templateVersion,
          params: build.params,
          parts: build.parts,
          cncOps: build.cncOps,
          routes: build.routes,
          readiness: build.readiness,
        },
        null,
        2,
      ),
      "utf8",
    );
    writeFileSync(
      join(outDir, "manifest.json"),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          template: build.templateCode,
          version: build.templateVersion,
          files: manifest,
        },
        null,
        2,
      ),
      "utf8",
    );

    expect(manifest.length).toBeGreaterThan(0);
  });

  it("تولید خروجی کامل کارگاهی برای یونیت کابینت زمینی دو درب (DXF و برگه عملیات)", async () => {
    const build = buildTemplate("KD-CABINET-BASE-UNIT", {
      width: 800,
      height: 720,
      depth: 550,
      carcassThickness: 18,
      frontThickness: 18,
      shelfCount: 1,
      frontLeaves: 2,
    });
    expect(build).not.toBeNull();
    if (!build) return;

    const outDir = join(process.cwd(), "..", "..", "output", "design-library");
    mkdirSync(outDir, { recursive: true });

    const assembly = await buildDesignDxf(build, null);
    expect(assembly).not.toBeNull();
    if (assembly) {
      writeFileSync(join(outDir, "KD-CABINET-BASE-UNIT-v1.0.0-assembly.dxf"), assembly.content, "utf8");
    }

    const html = buildOperationsSheetHtml(build);
    writeFileSync(join(outDir, "KD-CABINET-BASE-UNIT-v1.0.0-ops.html"), html, "utf8");
    expect(html).toContain("764");
    expect(html).toContain("762");

    writeFileSync(
      join(outDir, "KD-CABINET-BASE-UNIT-v1.0.0-parts.json"),
      JSON.stringify(
        {
          templateCode: build.templateCode,
          templateVersion: build.templateVersion,
          params: build.params,
          parts: build.parts,
          cncOps: build.cncOps,
          routes: build.routes,
          readiness: build.readiness,
        },
        null,
        2,
      ),
      "utf8",
    );
  });
});
