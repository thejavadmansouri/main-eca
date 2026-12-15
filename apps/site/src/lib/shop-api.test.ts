import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getFavoriteIds,
  getShopArticles,
  getShopFavorites,
  startShopPayment,
  submitCustomWoodInquiry,
  verifyShopPayment,
  writeReview,
} from "./shop-api";
import { createBanner, replaceBannerImage } from "./api";

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("apps/site API contracts (#65, #72, #73)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("getFavoriteIds unwraps { ids } from /shop/favorites/ids and supports array fallback (#65)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ ids: ["p-1", "p-2"] }))
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(jsonResponse(["p-3"]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getFavoriteIds()).resolves.toEqual(["p-1", "p-2"]);
    await expect(getFavoriteIds()).resolves.toEqual([]);
    await expect(getFavoriteIds()).resolves.toEqual(["p-3"]);
  });

  it("getShopFavorites unwraps { items } from /shop/favorites and supports array fallback (#65)", async () => {
    const product = { id: "p-1", name: "لولا" };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ items: [product] }))
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(jsonResponse([product]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getShopFavorites()).resolves.toEqual([product]);
    await expect(getShopFavorites()).resolves.toEqual([]);
    await expect(getShopFavorites()).resolves.toEqual([product]);
  });

  it("writeReview sends body field matching CreateReviewDto (#73)", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse({ ok: true, status: "PENDING", verified: false, message: "ثبت شد" })
    );
    vi.stubGlobal("fetch", fetchMock);

    await writeReview("prod-1", { rating: 5, title: "عالی", body: "کیفیت بسیار خوب" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/shop/products/prod-1/reviews");
    expect(init.method).toBe("POST");
    const parsed = JSON.parse(String(init.body));
    expect(parsed).toEqual({ rating: 5, title: "عالی", body: "کیفیت بسیار خوب" });
    expect("review" in parsed).toBe(false);
  });

  it("createBanner and replaceBannerImage send multipart field 'image' (#72)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ id: "b-1" }))
      .mockResolvedValueOnce(jsonResponse({ id: "b-1" }));
    vi.stubGlobal("fetch", fetchMock);

    const file = new File(["img-bytes"], "banner.png", { type: "image/png" });

    await createBanner(file, { title: "تست", sortOrder: 1 });
    await replaceBannerImage("b-1", file);

    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [createUrl, createInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(createUrl).toContain("/banners");
    const createFd = createInit.body as FormData;
    expect(createFd).toBeInstanceOf(FormData);
    expect(createFd.get("image")).toBe(file);
    expect(createFd.get("file")).toBeNull();
    expect(createFd.get("title")).toBe("تست");

    const [replaceUrl, replaceInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(replaceUrl).toContain("/banners/b-1/image");
    const replaceFd = replaceInit.body as FormData;
    expect(replaceFd).toBeInstanceOf(FormData);
    expect(replaceFd.get("image")).toBe(file);
    expect(replaceFd.get("file")).toBeNull();
  });

  it("calls payment gateway, blog content, and custom wood inquiry endpoints", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          attemptId: "att-1",
          orderId: "ord-1",
          orderNumber: 120,
          authority: "KRD-123",
          amountToman: 950000,
          provider: "sandbox",
          paymentUrl: "/shop/payment/gateway?authority=KRD-123",
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ok: true,
          orderId: "ord-1",
          orderNumber: 120,
          status: "SUCCEEDED",
          refId: "84920111",
          message: "پرداخت موفق",
        })
      )
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: "a-1",
            slug: "mdf-guide",
            title: "راهنمای MDF",
            excerpt: "خلاصه",
            coverImage: null,
            publishedAt: "2026-12-01T00:00:00Z",
            readingMinutes: 4,
            tag: "راهنما",
          },
        ])
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ok: true,
          trackingCode: "CW-9988",
          totalPieces: 4,
          totalAreaM2: 1.3,
          totalEdgeMeters: 9.36,
          estimatedSheets: 1,
          message: "ثبت شد",
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const started = await startShopPayment("ord-1", "http://localhost:3002");
    expect(started.authority).toBe("KRD-123");

    const verified = await verifyShopPayment("KRD-123", "OK");
    expect(verified.ok).toBe(true);
    expect(verified.refId).toBe("84920111");

    const articles = await getShopArticles();
    expect(articles).toHaveLength(1);
    expect(articles[0].slug).toBe("mdf-guide");

    const custom = await submitCustomWoodInquiry({
      customerName: "کارگاه چوب رضایی",
      customerPhone: "09121234567",
      lines: [
        {
          itemType: "MDF_CUT",
          materialCode: "AGT 734",
          lengthMm: 720,
          widthMm: 450,
          quantity: 4,
          edgeBanding: "ALL_4_2MM",
          grainDirection: true,
        },
      ],
    });
    expect(custom.trackingCode).toBe("CW-9988");
  });
});
