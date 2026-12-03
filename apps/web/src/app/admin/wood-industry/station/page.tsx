"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { StationTabletView } from "@/components/wood/station-tablet/StationTabletView";

function StationFromMap() {
  const params = useSearchParams();
  const station = params.get("station") ?? undefined;
  return <StationTabletView key={params.toString()} initialStationCode={station} initialOrderId={params.get("order") ?? undefined} />;
}

export default function StationTabletPage() {
  return <Suspense><StationFromMap /></Suspense>;
}
