// صفحهٔ پیش‌نمایش موقت لیبل — قابل حذف
"use client";

import * as React from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import { useAuthStore } from "@/lib/auth-store";
import { PieceLabel50 } from "@/components/wood/labels/PieceLabel50";
import { PieceLabelSheet } from "@/components/wood/labels/PieceLabelSheet";
import { print50x50LabelsElement } from "@/components/wood/labels/print-50x50";
import { applyTechnicalProfile, buildTemplate, partSnapshot } from "@/lib/design-library";
import { normalizeGrainDirection, type PieceLabelData } from "@/lib/piece-label";

function createGrooveCncDoorSnapshot() {
  const build = buildTemplate("KD-DOOR-GROOVE-V", {
    width: 396,
    height: 716,
    thickness: 18,
    grooveCount: 5,
    grooveMargin: 45,
    grooveProfile: "V",
  });
  if (!build || build.parts.length === 0) return null;
  const opId = build.cncOps[0]?.id;
  const approved = opId
    ? applyTechnicalProfile(build, {
        machineProfileConfirmed: true,
        approvals: {
          [opId]: {
            opId,
            depthMm: 6,
            toolFamily: "V-Bit 90°",
            machineProfileId: "CNC-01",
            approvedBy: "مسئول فنی",
            approvedAt: "2026-12-01T10:00:00Z",
          },
        },
      })
    : build;
  return partSnapshot(approved, approved.parts[0]);
}

function createPocketFrameCncDoorSnapshot() {
  const build = buildTemplate("KD-CAB-DOOR-SHAKER-CNC", {
    width: 396,
    height: 716,
    thickness: 18,
    borderLeft: 65,
    borderRight: 65,
    borderTop: 65,
    borderBottom: 65,
  });
  if (!build || build.parts.length === 0) return null;
  const opId = build.cncOps[0]?.id;
  const approved = opId
    ? applyTechnicalProfile(build, {
        machineProfileConfirmed: true,
        approvals: {
          [opId]: {
            opId,
            depthMm: 6,
            toolFamily: "Endmill 16",
            machineProfileId: "CNC-01",
            approvedBy: "مسئول فنی",
            approvedAt: "2026-12-01T10:00:00Z",
          },
        },
      })
    : build;
  return partSnapshot(approved, approved.parts[0]);
}

const NORMAL_SAMPLE: PieceLabelData = {
  pieceCode: "59C01K-007",
  pieceIndex: 7,
  pieceSeq: 7,
  orderTotal: 200,
  orderCode: "59C01K",
  partName: "بدنه کناری چپ",
  installMeta: {
    unitName: "یونیت زمینی ۶۰",
    leafSideLabel: "چپ",
    installPosition: "ردیف پایین",
  },
  lengthMm: 720,
  widthMm: 560,
  thicknessMm: 16,
  material: "MDF سفید ۱۶",
  grain: normalizeGrainDirection("LENGTHWISE"),
  edges: {
    L1: "PVC",
    L2: "PVC",
    W1: null,
    W2: null,
  },
  routeSteps: ["SAW", "EDGE", "ASSM", "QC_PACK"],
  nextStationCode: "EDGE",
  nextStationBadge: "EDGE",
  nextStationTitle: "نوار لبه",
  customerName: "حسینی",
  projectTitle: "آشپزخانه ولنجک",
  isCnc: false,
  designSnapshot: null,
};

function buildGrooveCncSample(): PieceLabelData {
  return {
    pieceCode: "59C01K-142",
    pieceIndex: 142,
    pieceSeq: 142,
    orderTotal: 200,
    orderCode: "59C01K",
    partName: "درب کابینت شیاردار",
    installMeta: {
      unitName: "یونیت زمینی ۴۰",
      leafSideLabel: "لنگه چپ",
    },
    lengthMm: 716,
    widthMm: 396,
    thicknessMm: 18,
    material: "MDF خام ۱۸",
    grain: "NONE",
    edges: {
      L1: null,
      L2: null,
      W1: null,
      W2: null,
    },
    routeSteps: ["SAW", "CNC", "SANDING", "PAINT", "QC_PACK"],
    nextStationCode: "CNC",
    nextStationBadge: "CNC",
    nextStationTitle: "ماشین‌کاری CNC",
    isCnc: true,
    designSnapshot: createGrooveCncDoorSnapshot(),
    customerName: "حسینی",
    projectTitle: "آشپزخانه ولنجک",
  };
}

function buildPocketFrameCncSample(): PieceLabelData {
  return {
    pieceCode: "59C01K-143",
    pieceIndex: 143,
    pieceSeq: 143,
    orderTotal: 200,
    orderCode: "59C01K",
    partName: "درب قاب‌دار شیکر CNC",
    installMeta: {
      unitName: "یونیت دیواری ۴۰",
      leafSideLabel: "لنگه راست",
    },
    lengthMm: 716,
    widthMm: 396,
    thicknessMm: 18,
    material: "MDF خام ۱۸",
    grain: "NONE",
    edges: {
      L1: null,
      L2: null,
      W1: null,
      W2: null,
    },
    routeSteps: ["SAW", "CNC", "SANDING", "PAINT", "QC_PACK"],
    nextStationCode: "CNC",
    nextStationBadge: "CNC",
    nextStationTitle: "ماشین‌کاری CNC",
    isCnc: true,
    designSnapshot: createPocketFrameCncDoorSnapshot(),
    customerName: "حسینی",
    projectTitle: "آشپزخانه ولنجک",
  };
}

interface LabelShowcaseCardProps {
  title: string;
  data: PieceLabelData;
}

function LabelShowcaseCard({ title, data }: LabelShowcaseCardProps) {
  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3">
        <h2 className="text-lg font-bold text-neutral-900">{title}</h2>
        <span dir="ltr" className="font-mono text-xs text-neutral-500">
          {data.pieceCode} · {data.lengthMm}×{data.widthMm}×{data.thicknessMm} mm
        </span>
      </div>

      <div className="flex flex-col gap-8">
        <div className="space-y-2">
          <div className="text-sm font-semibold text-neutral-700">اندازهٔ واقعی (۵۰×۵۰ میلی‌متر)</div>
          <div className="inline-block rounded-lg border border-dashed border-neutral-300 bg-neutral-50 p-4">
            <PieceLabel50 data={data} className="shadow-sm" />
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-sm font-semibold text-neutral-700">بزرگ‌نمایی ۳× (۱۵۰×۱۵۰ میلی‌متر)</div>
          <div className="overflow-x-auto pb-2">
            <div className="inline-block rounded-lg border border-dashed border-neutral-300 bg-neutral-50 p-4">
              <div className="w-[150mm] h-[150mm] flex items-center justify-center">
                <div
                  style={{
                    transform: "scale(3)",
                    transformOrigin: "center center",
                  }}
                >
                  <PieceLabel50 data={data} className="shadow-sm" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function LabelPreviewPage() {
  const user = useAuthStore((s) => s.user);
  const grooveCncSample = React.useMemo(() => buildGrooveCncSample(), []);
  const pocketFrameCncSample = React.useMemo(() => buildPocketFrameCncSample(), []);
  const printSheetRef = React.useRef<HTMLDivElement>(null);
  const [printing, setPrinting] = React.useState(false);

  const handlePrint = React.useCallback(async () => {
    setPrinting(true);
    try {
      await print50x50LabelsElement(printSheetRef.current, "kardo-label-preview-50x50");
    } finally {
      setPrinting(false);
    }
  }, []);

  if (!user) {
    return (
      <main dir="rtl" className="min-h-screen flex items-center justify-center bg-neutral-100 p-6">
        <div className="max-w-md rounded-xl border bg-white p-6 text-center space-y-3 shadow-sm">
          <h1 className="text-base font-bold text-neutral-900">نیاز به ورود به سامانه</h1>
          <p className="text-xs text-neutral-600">
            پیش‌نمایش برچسب‌های کارگاه فقط برای کاربران احراز هویت‌شده قابل مشاهده است.
          </p>
          <Link
            href="/login"
            className="inline-flex items-center justify-center rounded-lg bg-neutral-900 px-4 py-2 text-xs font-bold text-white"
          >
            ورود به حساب کاربری
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main dir="rtl" className="min-h-screen bg-neutral-100 text-neutral-900 p-6 md:p-10">
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
          <div className="space-y-1">
            <h1 className="text-xl font-black text-neutral-900">پیش‌نمایش موقت لیبل ۵۰×۵۰ کاردو</h1>
            <p className="text-sm text-neutral-600">
              بررسی خوانایی، بارکد QR، نوار لبه، مسیر ایستگاه‌ها و نقشهٔ دوبعدی سیاه‌وسفید CNC با ابعاد دقیق در اندازهٔ واقعی و ۳×
            </p>
          </div>
          <button
            type="button"
            onClick={handlePrint}
            disabled={printing}
            className="inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-neutral-800 disabled:opacity-60 cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>{printing ? "در حال آماده‌سازی چاپ…" : "چاپ تست ۵۰×۵۰"}</span>
          </button>
        </header>

        <div className="space-y-8">
          <LabelShowcaseCard title="«قطعهٔ معمولی»" data={NORMAL_SAMPLE} />
          <LabelShowcaseCard title="«قطعهٔ CNC — شیار V»" data={grooveCncSample} />
          <LabelShowcaseCard title="«قطعهٔ CNC — قاب / پاکت شیکر»" data={pocketFrameCncSample} />
        </div>
      </div>

      {/* شیت مخفی برای چاپ واقعی ۵۰×۵۰ با print50x50LabelsElement */}
      <div className="fixed -left-[9999px] top-0 pointer-events-none" aria-hidden="true">
        <PieceLabelSheet ref={printSheetRef} labels={[NORMAL_SAMPLE, grooveCncSample, pocketFrameCncSample]} />
      </div>
    </main>
  );
}
