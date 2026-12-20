import * as React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PieceHistory } from "./piece-history";

afterEach(() => {
  cleanup();
});

it("finds one copy across stations and shows only scans matching its complete barcode", () => {
  render(<PieceHistory stationLabel={code => code} parts={[{ id: "p", partName: "درب", quantity: 2, barcode: "P",
    pieceStatuses: [{ index: 1, currentStationCode: "CNC" }, { index: 2, currentStationCode: "PAINT" }] }]}
    logs={["P-2", "P-20"].map(barcode => ({ id: barcode, barcode, action: "SCAN", scannedAt: "2026-11-29T12:00:00Z",
      operatorName: "operator-" + barcode, stationCode: "PAINT" }))} />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "P-2" } });
  fireEvent.click(screen.getByRole("button", { name: /p-2/i }));
  expect(screen.getByText(/operator-P-2/).textContent).not.toContain("P-20");
  expect(screen.queryByText(/operator-P-20/)).toBeNull();
});

it("05.04-F06: displays both standard pieceBarcode handover logs and legacy partId#Pindex handover logs without prefix collision", () => {
  render(
    <PieceHistory
      stationLabel={(code) => code}
      parts={[
        {
          id: "part-1",
          partName: "درب راست",
          quantity: 10,
          barcode: "59C01K-P",
          pieceStatuses: [
            { index: 1, pieceBarcode: "59C01K-P1", currentStationCode: "EDGE" },
            { index: 10, pieceBarcode: "59C01K-P10", currentStationCode: "SAW" },
          ],
        },
      ]}
      logs={[
        {
          id: "log-new",
          barcode: "59C01K-P1",
          action: "HANDOVER_ACCEPTED_FROM_SAW",
          scannedAt: "2026-12-15T10:00:00Z",
          operatorName: "علی استاندارد",
          stationCode: "EDGE",
        },
        {
          id: "log-legacy",
          barcode: "part-1#P1",
          action: "HANDOVER_ACCEPTED_FROM_EDGE",
          scannedAt: "2026-12-15T11:00:00Z",
          operatorName: "رضا قدیمی",
          stationCode: "CNC",
        },
        {
          id: "log-other-piece",
          barcode: "59C01K-P10",
          action: "HANDOVER_ACCEPTED_FROM_SAW",
          scannedAt: "2026-12-15T12:00:00Z",
          operatorName: "اپراتور ۱۰",
          stationCode: "EDGE",
        },
      ]}
    />,
  );

  fireEvent.change(screen.getByRole("textbox"), { target: { value: "59C01K-P1" } });
  fireEvent.click(screen.getByRole("button", { name: /59c01k-p1\b/i }));

  expect(screen.getByText(/علی استاندارد/)).toBeTruthy();
  expect(screen.getByText(/رضا قدیمی/)).toBeTruthy();
  expect(screen.queryByText(/اپراتور ۱۰/)).toBeNull();
});
