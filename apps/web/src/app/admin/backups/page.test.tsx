import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import BackupsPage from "./page";

const api = vi.hoisted(() => ({
  downloadBackupFile: vi.fn(),
  getBackupFiles: vi.fn().mockResolvedValue({ files: [] }),
  getBackupHistory: vi.fn().mockResolvedValue([]),
  getBackupStatus: vi.fn().mockResolvedValue({
    lastSuccessAt: null,
    lastFilePath: null,
    lastVerified: false,
    hoursSinceLastBackup: null,
    shouldRemind: false,
    isRunning: false,
    config: {
      id: "singleton",
      enabled: true,
      destination: "D:\\backups",
      mirrorPath: "",
      includeStorage: true,
      hour: 23,
      minute: 15,
      keepCount: 14,
      remindAfterHours: 12,
    },
  }),
  restoreBackup: vi.fn(),
  runBackup: vi.fn(),
  updateBackupConfig: vi.fn(),
}));

vi.mock("@/lib/api", () => api);
vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: any) => selector({ hasRole: () => true }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("BackupsPage LTR HH:MM Time Order", () => {
  it("renders HH:MM inputs inside dir='ltr' container in hour then minute order", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <BackupsPage />
      </QueryClientProvider>,
    );

    const container = await screen.findByTestId("backup-time-ltr");
    expect(container.getAttribute("dir")).toBe("ltr");

    const inputs = container.querySelectorAll("input");
    expect(inputs.length).toBe(2);
    expect((inputs[0] as HTMLInputElement).value).toBe("23");
    expect((inputs[1] as HTMLInputElement).value).toBe("15");
  });
});
