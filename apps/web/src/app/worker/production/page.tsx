"use client";

import * as React from "react";
import { StationTabletView } from "@/components/wood/station-tablet/StationTabletView";

export default function WorkerProductionPage() {
  return <StationTabletView lockStationToUser backUrl="/worker" />;
}
