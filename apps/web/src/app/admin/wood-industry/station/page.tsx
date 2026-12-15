"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { StationTabletView } from "@/components/wood/station-tablet/StationTabletView";
import { normalizeWorkshopStationCode } from "@/lib/workshop-stations";

function StationFromMap() {
  const params = useSearchParams();
  const rawStation = params.get("station");
  const station = rawStation ? normalizeWorkshopStationCode(rawStation) || undefined : undefined;
  const order = params.get("order") ?? undefined;
  const initialTab = params.get("tab") === "history" ? "history" : "queue";
  return (
    <StationTabletView
      key={params.toString()}
      initialStationCode={station}
      initialOrderId={order}
      initialTab={initialTab}
      backUrl="/admin/wood-industry"
    />
  );
}

export default function StationTabletPage() {
  return (
    <Suspense
      fallback={
        <div
          dir="rtl"
          className="flex min-h-screen items-center justify-center bg-[#f5f5f7] text-[14px] text-[#6e6e73] dark:bg-[#000000] dark:text-[#a1a1a6]"
        >
          در حال بارگذاری تبلت ایستگاه...
        </div>
      }
    >
      <StationFromMap />
    </Suspense>
  );
}
