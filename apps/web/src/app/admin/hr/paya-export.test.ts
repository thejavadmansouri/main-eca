import { describe, expect, it, vi } from "vitest";
import { ApiException } from "@/lib/api-error-messages";
import { requestPayaExport } from "./paya-export";

describe("Paya export confirmation", () => {
  const conflict = new ApiException(409, {
    error: "PAYROLL_EXPORT_OVERLAP", previousId: "export-1", repeatedCount: 2,
  });

  it("cancels without issuing a second request", async () => {
    const send = vi.fn().mockRejectedValue(conflict);
    expect(await requestPayaExport(send, () => false)).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("acknowledges only the export shown to the operator", async () => {
    const send = vi.fn().mockRejectedValueOnce(conflict).mockResolvedValueOnce("file");
    expect(await requestPayaExport(send, () => true)).toBe("file");
    expect(send).toHaveBeenNthCalledWith(2, "export-1");
  });

  it("does not retry again if another operator has just exported", async () => {
    const send = vi.fn().mockRejectedValue(conflict);
    const confirm = vi.fn(() => true);
    await expect(requestPayaExport(send, confirm)).rejects.toBe(conflict);
    expect(send).toHaveBeenCalledTimes(2);
    expect(confirm).toHaveBeenCalledOnce();
  });

  it("never retries ordinary API failures", async () => {
    const confirm = vi.fn(() => true);
    await expect(requestPayaExport(async () => { throw new Error("offline"); }, confirm)).rejects.toThrow("offline");
    expect(confirm).not.toHaveBeenCalled();
  });
});
