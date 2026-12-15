import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiException } from "@/lib/api-error-messages";

const mocks = vi.hoisted(() => ({
  resolveLocationByBarcode: vi.fn(),
  submitVoice: vi.fn(),
  confirmVoice: vi.fn(),
  searchProducts: vi.fn(),
  beep: vi.fn(),
  toast: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, push: vi.fn() }),
}));

vi.mock("@/lib/api", () => ({
  resolveLocationByBarcode: mocks.resolveLocationByBarcode,
  submitVoice: mocks.submitVoice,
  confirmVoice: mocks.confirmVoice,
  searchProducts: mocks.searchProducts,
}));

vi.mock("@/hooks/use-speech-recognition", () => ({
  useSpeechRecognition: () => ({
    supported: false,
    listening: false,
    interim: "",
    error: null,
    start: vi.fn(),
    stop: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-beep", () => ({
  useBeep: () => mocks.beep,
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

vi.mock("@/components/worker/barcode-scanner", () => ({
  BarcodeScanner: () => null,
}));

vi.mock("../_context/worker-session", () => ({
  useWorkerSession: () => ({
    sessionId: "shift-1",
    shift: { sessionId: "shift-1", startedAt: "2026-01-01T00:00:00.000Z" },
    setSessionId: vi.fn(),
    clearSession: vi.fn(),
  }),
}));

import WorkerScanPage from "./page";

describe("WorkerScanPage barcode resolution (BUG-02)", () => {
  beforeEach(() => {
    mocks.resolveLocationByBarcode.mockReset();
    mocks.beep.mockReset();
    mocks.toast.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  function submitManualBarcode(barcode: string) {
    const input = screen.getByPlaceholderText("SHELF-01-A");
    fireEvent.change(input, { target: { value: barcode } });
    fireEvent.click(screen.getByRole("button", { name: /تأیید/ }));
  }

  it.each([
    ["null", null],
    ["empty object", {}],
    ["missing id", { code: "A1", name: "قفسه ۱" }],
    ["missing code and barcode", { id: "loc-1", name: "قفسه ۱" }],
  ])("treats %s response as error and remains on scan step", async (_label, payload) => {
    mocks.resolveLocationByBarcode.mockResolvedValueOnce(payload);

    render(<WorkerScanPage />);
    submitManualBarcode("INVALID-SHELF-999");

    await waitFor(() => {
      expect(screen.getByText("بارکد قفسه پیدا نشد")).toBeTruthy();
    });

    expect(screen.getByText("اسکن بارکد قفسه")).toBeTruthy();
    expect(screen.queryByText("ثبت با گفتار")).toBeNull();
    expect(mocks.beep).toHaveBeenCalledWith("error");
  });

  it("handles 404 ApiException with Persian inline error and remains on scan step", async () => {
    mocks.resolveLocationByBarcode.mockRejectedValueOnce(
      new ApiException(404, { error: "NOT_FOUND", message: "موردی یافت نشد" }),
    );

    render(<WorkerScanPage />);
    submitManualBarcode("INVALID-SHELF-999");

    await waitFor(() => {
      expect(screen.getByText("بارکد قفسه پیدا نشد")).toBeTruthy();
    });

    expect(screen.getByText("اسکن بارکد قفسه")).toBeTruthy();
    expect(screen.queryByText("ثبت با گفتار")).toBeNull();
  });

  it("advances to ready step when a valid location is returned", async () => {
    mocks.resolveLocationByBarcode.mockResolvedValueOnce({
      id: "loc-1",
      name: "قفسه A1",
      code: "A1",
      barcode: "SHELF-01-A",
      typeId: "t1",
    });

    render(<WorkerScanPage />);
    submitManualBarcode("SHELF-01-A");

    await waitFor(() => {
      expect(screen.getByText("ثبت با گفتار")).toBeTruthy();
    });

    expect(screen.getByText("قفسه A1")).toBeTruthy();
    expect(mocks.beep).toHaveBeenCalledWith("success");
  });
});
