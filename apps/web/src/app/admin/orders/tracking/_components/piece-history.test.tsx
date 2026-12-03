import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { PieceHistory } from "./piece-history";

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
