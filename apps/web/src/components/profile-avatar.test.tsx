import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const api = vi.hoisted(() => ({
  getAssetImageUrl: vi.fn(),
}));

vi.mock("@/lib/api", () => api);

import { ProfileAvatar, validateAvatarFile } from "./profile-avatar";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ProfileAvatar & validateAvatarFile", () => {
  it("renders fallback initials when assetId is null", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ProfileAvatar assetId={null} name="علی رضایی" initials="عر" />
      </QueryClientProvider>,
    );
    expect(screen.getByText("عر")).toBeTruthy();
    expect(api.getAssetImageUrl).not.toHaveBeenCalled();
  });

  it("loads authenticated blob URL and renders img when assetId is provided", async () => {
    api.getAssetImageUrl.mockResolvedValue("blob:http://localhost/avatar-123");
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <ProfileAvatar assetId="asset-123" name="علی رضایی" variant="thumb" />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(api.getAssetImageUrl).toHaveBeenCalledWith("asset-123", "thumb");
    });
    const img = await screen.findByRole("img", { name: "علی رضایی" });
    expect(img.getAttribute("src")).toBe("blob:http://localhost/avatar-123");
  });

  it("validates allowed image types and rejects disallowed or oversized files", () => {
    const validJpg = new File([new Uint8Array([1, 2, 3])], "photo.jpg", { type: "image/jpeg" });
    const validPng = new File([new Uint8Array([1, 2, 3])], "photo.png", { type: "image/png" });
    const validWebp = new File([new Uint8Array([1, 2, 3])], "photo.webp", { type: "image/webp" });
    expect(validateAvatarFile(validJpg)).toBeNull();
    expect(validateAvatarFile(validPng)).toBeNull();
    expect(validateAvatarFile(validWebp)).toBeNull();

    const badSvg = new File(["<svg/>"], "bad.svg", { type: "image/svg+xml" });
    const badPdf = new File(["%PDF"], "doc.pdf", { type: "application/pdf" });
    const emptyFile = new File([], "empty.png", { type: "image/png" });
    const huge = new File([new Uint8Array(6 * 1024 * 1024)], "big.jpg", { type: "image/jpeg" });

    expect(validateAvatarFile(badSvg)).toBeTruthy();
    expect(validateAvatarFile(badPdf)).toBeTruthy();
    expect(validateAvatarFile(emptyFile)).toBeTruthy();
    expect(validateAvatarFile(huge)).toBeTruthy();
  });
});
