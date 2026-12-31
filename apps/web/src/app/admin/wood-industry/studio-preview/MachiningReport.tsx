import {stockFace} from "@/components/wood/door-facade-studio/room-stock";
import type { StudioRawPartItem } from "@/lib/studio-nesting-adapter";
import { triggerTextDownload } from "@/components/wood/test-blum/sheet-dxf-exporter";

export function MachiningReport({ parts, projectId, revision,calibration }: {
  calibration?: import("@warehouse-os/wood-engine").RoomCalibration;
  parts: StudioRawPartItem[];
  projectId: string;
  revision: number;
}) {
  const machined = parts.filter(p => p.cncOps?.length);
  if (!machined.length) return null;
  function download() {
    const report = {
      calibration,projectId, revision, unit: "mm", purpose: "review-only", coordinates: "part-local",
      parts: machined.map(p=>{
        const {partId, studioRowId, name, materialId, thicknessMm, quantity, cutDims, finishedDims, cncOps}=stockFace(p);
        return {partId, studioRowId, name, materialId, thicknessMm, quantity, cutDims, finishedDims, cncOps,cutOriginOnFinishedFaceMm:p.cutDatum};
      }),
    };
    triggerTextDownload("studio-machining-r" + revision + ".json", JSON.stringify(report, null, 2), "application/json");
  }
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-800 bg-sky-950 p-3 text-sky-50 text-xs leading-6">
      <div>
        <h3 className="font-bold text-sky-200">ماشین‌کاری روی {machined.reduce((n, p) => n + p.quantity, 0)} قطعه</h3>
        <p>مختصات روی قطعه · فقط برای بازبینی</p>
      </div>
      <button type="button" data-testid="machining-report" className="rounded-md border border-sky-400 bg-sky-900 px-3 py-1.5 text-white hover:bg-sky-800" onClick={download}>دریافت گزارش عملیات (JSON)</button>
    </section>
  );
}
