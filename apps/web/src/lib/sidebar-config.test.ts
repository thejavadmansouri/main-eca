import { describe, expect, it } from "vitest";
import { NAV_SECTIONS, filterNavByWorkspaceMode, getNavSectionId } from "./nav";
import {
  applySidebarCustomization,
  buildSidebarEditorModel,
  createEmptySidebarCustomization,
  normalizeSidebarCustomization,
  readSidebarCustomization,
  writeSidebarCustomization,
  type SidebarCustomization,
} from "./sidebar-config";

describe("sidebar-config customization engine", () => {
  it("returns base sections unchanged when customization is empty", () => {
    const empty = createEmptySidebarCustomization();
    expect(applySidebarCustomization(NAV_SECTIONS, empty)).toBe(NAV_SECTIONS);
  });

  it("hides (uninstalls) sections and items from sidebar without losing them when includeHidden is true", () => {
    const config: SidebarCustomization = {
      ...createEmptySidebarCustomization(),
      hiddenSections: ["hr"],
      hiddenItems: ["/admin/crm", "/admin/inventory-count"],
    };

    const visible = applySidebarCustomization(NAV_SECTIONS, config);
    expect(visible.some((s) => getNavSectionId(s) === "hr")).toBe(false);

    const sales = visible.find((s) => getNavSectionId(s) === "sales");
    expect(sales?.items.some((i) => i.href === "/admin/crm")).toBe(false);
    expect(sales?.items.some((i) => i.href === "/admin/customers")).toBe(true);

    const inventory = visible.find((s) => getNavSectionId(s) === "inventory");
    const opsGroup = inventory?.items.find((i) => i.id === "group:inventory-ops");
    expect(opsGroup?.children?.some((c) => c.href === "/admin/inventory-count")).toBe(false);
    expect(opsGroup?.children?.some((c) => c.href === "/admin/inventory-transfer")).toBe(true);

    // با includeHidden: true همه موارد برای breadcrumb و مدیریت همچنان موجودند
    const withHidden = applySidebarCustomization(NAV_SECTIONS, config, {
      includeHidden: true,
    });
    expect(withHidden.some((s) => getNavSectionId(s) === "hr")).toBe(true);
    const allSales = withHidden.find((s) => getNavSectionId(s) === "sales");
    expect(allSales?.items.some((i) => i.href === "/admin/crm")).toBe(true);
  });

  it("renames sections, nested groups, and items while preserving workspace mode matching", () => {
    const config: SidebarCustomization = {
      ...createEmptySidebarCustomization(),
      sectionTitles: {
        sales: "بازاریابی من",
        workshop: "خط ساخت سفارشی",
      },
      itemTitles: {
        "/admin/crm": "سرنخ‌های ویژه",
        "group:inventory-ops": "عملیات سریع انبار",
        "/admin/inventory-transfer": "جابه‌جایی کالا",
      },
    };

    const customized = applySidebarCustomization(NAV_SECTIONS, config);
    const sales = customized.find((s) => s.id === "sales");
    expect(sales?.title).toBe("بازاریابی من");
    expect(sales?.items.find((i) => i.href === "/admin/crm")?.title).toBe("سرنخ‌های ویژه");

    const inventory = customized.find((s) => s.id === "inventory");
    const ops = inventory?.items.find((i) => i.id === "group:inventory-ops");
    expect(ops?.title).toBe("عملیات سریع انبار");
    expect(ops?.children?.find((c) => c.href === "/admin/inventory-transfer")?.title).toBe(
      "جابه‌جایی کالا",
    );

    // حالت کاری «کارگاه» همچنان بخش کارگاه تغییرنام‌یافته را می‌شناسد
    const shopfloor = filterNavByWorkspaceMode(customized, "SHOPFLOOR");
    expect(shopfloor.some((s) => s.id === "workshop" && s.title === "خط ساخت سفارشی")).toBe(
      true,
    );
  });

  it("reorders sections and items, creates custom sections, and moves regular & nested items across sections", () => {
    const config: SidebarCustomization = {
      ...createEmptySidebarCustomization(),
      customSections: [
        {
          id: "custom:daily",
          title: "کارهای روزمره من",
          icon: "star",
          color: "orange",
        },
      ],
      sectionOrder: ["custom:daily", "finance", "sales"],
      itemSectionOverrides: {
        "/admin/crm": "custom:daily",
        "/admin/inventory-transfer": "custom:daily",
      },
      itemOrders: {
        "custom:daily": ["/admin/inventory-transfer", "/admin/crm"],
      },
    };

    const customized = applySidebarCustomization(NAV_SECTIONS, config);
    // بخش سنجاق‌شده همیشه اول می‌ماند؛ پس از آن ترتیب دلخواه اعمال می‌شود
    expect(customized[0].pinned).toBe(true);
    expect(customized[1].id).toBe("custom:daily");
    expect(customized[1].title).toBe("کارهای روزمره من");
    expect(customized[1].items.map((i) => i.href)).toEqual([
      "/admin/inventory-transfer",
      "/admin/crm",
    ]);
    expect(customized[2].id).toBe("finance");
    expect(customized[3].id).toBe("sales");

    // آیتم منتقل‌شده دیگر در بخش قبلی خود تکراری نیست
    const sales = customized.find((s) => s.id === "sales");
    expect(sales?.items.some((i) => i.href === "/admin/crm")).toBe(false);

    // زیرمنوی بیرون‌کشیده‌شده از زیرگروه انبارگردانی دیگر داخل زیرگروه نیست
    const inv = customized.find((s) => s.id === "inventory");
    const ops = inv?.items.find((i) => i.id === "group:inventory-ops");
    expect(ops?.children?.some((c) => c.href === "/admin/inventory-transfer")).toBe(false);

    // بخش سفارشی در حالت‌های کاری نیز باقی می‌ماند
    const commercial = filterNavByWorkspaceMode(customized, "COMMERCIAL");
    expect(commercial.some((s) => s.id === "custom:daily")).toBe(true);
  });

  it("builds complete editor model including empty custom sections and hidden entries", () => {
    const config: SidebarCustomization = {
      ...createEmptySidebarCustomization(),
      hiddenSections: ["hr"],
      hiddenItems: ["/admin/crm"],
      sectionTitles: { sales: "فروش سریع" },
      customSections: [
        { id: "custom:empty", title: "گروه خالی جدید", icon: "folder", color: "green" },
      ],
    };

    const model = buildSidebarEditorModel(NAV_SECTIONS, config);
    const emptySec = model.find((s) => s.id === "custom:empty");
    expect(emptySec).toBeDefined();
    expect(emptySec?.items).toEqual([]);
    expect(emptySec?.isCustom).toBe(true);

    const hrSec = model.find((s) => s.id === "hr");
    expect(hrSec?.hidden).toBe(true);

    const salesSec = model.find((s) => s.id === "sales");
    expect(salesSec?.title).toBe("فروش سریع");
    expect(salesSec?.originalTitle).toBe("فروش و مشتریان");
    expect(salesSec?.items.find((i) => i.id === "/admin/crm")?.hidden).toBe(true);
  });

  it("isolates persisted customization per user in localStorage and sanitizes invalid payloads", () => {
    window.localStorage.clear();

    const u1Config: SidebarCustomization = {
      ...createEmptySidebarCustomization(),
      hiddenItems: ["/admin/pos"],
    };
    const u2Config: SidebarCustomization = {
      ...createEmptySidebarCustomization(),
      hiddenSections: ["finance"],
    };

    writeSidebarCustomization("user-1", u1Config, false);
    writeSidebarCustomization("user-2", u2Config, false);

    expect(readSidebarCustomization("user-1").hiddenItems).toEqual(["/admin/pos"]);
    expect(readSidebarCustomization("user-1").hiddenSections).toEqual([]);
    expect(readSidebarCustomization("user-2").hiddenSections).toEqual(["finance"]);
    expect(readSidebarCustomization("user-2").hiddenItems).toEqual([]);

    const sanitized = normalizeSidebarCustomization({
      hiddenSections: ["hr", "", 123, "hr"],
      customSections: [
        { id: "bad-prefix", title: "نامعتبر", icon: "star", color: "blue" },
        { id: "custom:ok", title: "  معتبر  ", icon: "unknown", color: "unknown" },
      ],
    });
    expect(sanitized.hiddenSections).toEqual(["hr"]);
    expect(sanitized.customSections).toEqual([
      { id: "custom:ok", title: "معتبر", icon: "folder", color: "blue" },
    ]);
  });
});
