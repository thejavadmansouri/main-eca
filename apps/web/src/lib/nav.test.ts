import { describe, expect, it } from "vitest";

import {
  NAV_SECTIONS,
  canAccessAdmin,
  filterNavByRole,
  filterNavByWorkspaceMode,
  getNavItemNotificationTotals,
  getNavSectionNotificationTotals,
  landingPathForRole,
  isSalesFocused,
  resolveActiveNavHref,
  type NavItem,
  type NavSection,
} from "./nav";
import type { Role } from "./types";

const ROLES: Role[] = ["ADMIN", "MANAGER", "SALES", "STAFF"];

/** همه‌ی برگ‌های یک بخش — هاب‌ها خودشان مقصد نیستند. */
function leaves(sections: NavSection[]): NavItem[] {
  const out: NavItem[] = [];
  const walk = (items: NavItem[]) => {
    for (const it of items) {
      if (it.children) walk(it.children);
      else out.push(it);
    }
  };
  sections.forEach((s) => walk(s.items));
  return out;
}

describe("ساختار ماژولار کاردو ERP", () => {
  it("مدیر کل به تمام دامنه‌های عملیاتی ERP در ۷ گروه دسترسی دارد", () => {
    const sections = filterNavByRole(NAV_SECTIONS, "ADMIN");
    // ۱ پیشخوان سنجاق‌شده + ۶ دامنه‌ی سازمانی (۷ گروه اصلی پس از ادغام کاتالوگ در انبار)
    expect(sections).toHaveLength(7);

    const titles = sections.map((s) => s.title);
    expect(titles).toContain("فروش و مشتریان");
    expect(titles).toContain("کارگاه و تولید");
    expect(titles).toContain("انبار و لجستیک");
    expect(titles).toContain("مالی و خزانه‌داری");
    expect(titles).not.toContain("کاتالوگ و قیمت‌گذاری");
    expect(titles).toContain("منابع انسانی (HR)");
    expect(titles).toContain("تنظیمات سیستم");
  });

  it("اسناد فروش، پیش‌فاکتور و صندوق در بخش مالی و خزانه‌داری قرار دارند و تعمیرگاه حذف شده است", () => {
    const allLeaves = leaves(filterNavByRole(NAV_SECTIONS, "ADMIN", true));
    const allHrefs = allLeaves.map((i) => i.href);

    expect(allHrefs).not.toContain("/admin/repairs");
    expect(allHrefs).not.toContain("/admin/site-products");
    expect(allHrefs).not.toContain("/admin/product-images");

    expect(allHrefs).toContain("/admin/machines");
    expect(allHrefs).toContain("/admin/sms-templates");

    const financeSection = NAV_SECTIONS.find((s) => s.title === "مالی و خزانه‌داری");
    const financeHrefs = leaves(financeSection ? [financeSection] : []).map((i) => i.href);
    expect(financeHrefs).toContain("/admin/documents");
    expect(financeHrefs).toContain("/admin/quotations");
    expect(financeHrefs).toContain("/admin/pos");
    expect(financeHrefs).toContain("/admin/treasury");
    expect(financeHrefs).toContain("/admin/receipts");
    expect(financeHrefs).toContain("/admin/vouchers");
    expect(financeHrefs).toContain("/admin/reports");

    const warehouseSection = NAV_SECTIONS.find((s) => s.title === "انبار و لجستیک");
    const warehouseLeaves = leaves(warehouseSection ? [warehouseSection] : []);
    const warehouseHrefs = warehouseLeaves.map((i) => i.href);
    expect(warehouseHrefs).toContain("/admin/products");
    expect(warehouseHrefs).toContain("/admin/pricing");
    expect(warehouseHrefs).toContain("/admin/base-data");
    expect(
      warehouseLeaves.find((i) => i.href === "/admin/warehouses/builder")?.title,
    ).toBe("قفسه‌بندی و جانمایی انبار");
    expect(
      warehouseLeaves.find((i) => i.href === "/admin/inventory?tab=operations")?.title,
    ).toBe("ورودی انبار / ثبت موجودی انبار");
  });

  it("فروشنده دسترسی به بخش‌های بازرگانی، اسناد، پیش‌فاکتور و صندوق دارد", () => {
    const salesLeaves = leaves(filterNavByRole(NAV_SECTIONS, "SALES")).map((i) => i.href);
    expect(salesLeaves).toContain("/admin/pos");
    expect(salesLeaves).toContain("/admin/customers");
    expect(salesLeaves).toContain("/admin/crm");
    const managerLeaves = leaves(filterNavByRole(NAV_SECTIONS, "MANAGER")).map((i) => i.href);
    expect(leaves(NAV_SECTIONS).map((i) => i.href)).not.toContain("/admin/design-library");
    expect(managerLeaves).not.toContain("/admin/design-library");
    expect(managerLeaves).toContain("/admin/wood-industry");
    expect(salesLeaves).toContain("/admin/documents");
    expect(salesLeaves).toContain("/admin/quotations");
    expect(salesLeaves).not.toContain("/admin/repairs");
    // گزارش‌ها و تنظیمات نباید برای فروشنده باشد
    expect(salesLeaves).not.toContain("/admin/reports");
    expect(salesLeaves).not.toContain("/admin/settings");
  });

  it("انباردار به کاردکس، محصولات و انبارگردانی دسترسی دارد", () => {
    const staffLeaves = leaves(filterNavByRole(NAV_SECTIONS, "STAFF")).map((i) => i.href);
    expect(staffLeaves).toContain("/admin/inventory");
    expect(staffLeaves).toContain("/admin/inventory-count");
    expect(staffLeaves).toContain("/admin/inventory-transfer");
    expect(staffLeaves).toContain("/admin/products");
    expect(staffLeaves).not.toContain("/admin/pos");
    expect(staffLeaves).not.toContain("/admin/vouchers");
  });

  it("فیلتر حالت کاری تجاری و مالی با ساختار ادغام‌شده هماهنگ است", () => {
    const adminNav = filterNavByRole(NAV_SECTIONS, "ADMIN");
    const commercial = leaves(filterNavByWorkspaceMode(adminNav, "COMMERCIAL")).map(
      (i) => i.href,
    );
    expect(commercial).toContain("/admin/crm");
    expect(commercial).toContain("/admin/documents");
    expect(commercial).toContain("/admin/quotations");
    expect(commercial).toContain("/admin/pos");
    expect(commercial).toContain("/admin/products");
    expect(commercial).toContain("/admin/pricing");
    expect(commercial).not.toContain("/admin/treasury");

    const finance = leaves(filterNavByWorkspaceMode(adminNav, "FINANCE")).map(
      (i) => i.href,
    );
    expect(finance).toContain("/admin/treasury");
    expect(finance).toContain("/admin/vouchers");
    expect(finance).toContain("/admin/documents");
    expect(finance).toContain("/admin/pos");

    const shopfloor = leaves(filterNavByWorkspaceMode(adminNav, "SHOPFLOOR")).map(
      (i) => i.href,
    );
    expect(shopfloor).toContain("/admin/wood-industry");
    expect(shopfloor).toContain("/admin/wood-industry?tab=live");
    expect(shopfloor).toContain("/admin/wood-industry?tab=dispatch");
    expect(shopfloor).toContain("/admin/wood-industry/station");
    expect(shopfloor).toContain("/admin/wood-industry?tab=tools");
    expect(shopfloor).toContain("/admin/shop-floor");
    expect(shopfloor).toContain("/admin/machines");
    expect(shopfloor).toContain("/admin/manufacturing");
    expect(shopfloor).toContain("/admin/inventory");
    expect(shopfloor).not.toContain("/admin/treasury");

    const allTitles = leaves(NAV_SECTIONS).map((i) => i.title);
    expect(allTitles.join(" ")).not.toContain("Kiosk");

    const executive = leaves(filterNavByWorkspaceMode(adminNav, "EXECUTIVE")).map(
      (i) => i.href,
    );
    expect(executive).toContain("/admin");
    expect(executive).toContain("/admin/reports");
    expect(executive).toContain("/admin/treasury");

    for (const mode of ["ALL", "SHOPFLOOR", "COMMERCIAL", "FINANCE", "EXECUTIVE"] as const) {
      const modeHrefs = leaves(filterNavByWorkspaceMode(adminNav, mode)).map((i) => i.href);
      expect(modeHrefs).not.toContain("/admin/repairs");
      expect(modeHrefs).not.toContain("/admin/site-products");
      expect(modeHrefs).not.toContain("/admin/product-images");
    }
  });

  it("منوی منابع انسانی فقط با مجوز کارگزینی دیده می‌شود", () => {
    const hrefsFor = (role: Role, permissions: string[]) =>
      leaves(filterNavByRole(NAV_SECTIONS, role, false, permissions)).map((i) => i.href);

    expect(hrefsFor("MANAGER", [])).not.toContain("/admin/hr");
    expect(hrefsFor("MANAGER", [])).not.toContain("/admin/hr?tab=payroll");
    expect(hrefsFor("MANAGER", ["hr:view"])).toContain("/admin/hr");
    expect(hrefsFor("MANAGER", ["hr:view"])).not.toContain("/admin/hr?tab=payroll");
    expect(hrefsFor("MANAGER", ["hr:manage"])).toContain("/admin/hr");
    expect(hrefsFor("MANAGER", ["hr:manage"])).toContain("/admin/hr?tab=payroll");
    expect(hrefsFor("STAFF", ["hr:view", "hr:manage"])).toContain("/admin/hr");
    expect(hrefsFor("MANAGER", ["hr:payroll"])).toContain("/admin/hr?tab=payroll");
    expect(hrefsFor("MANAGER", ["hr:payroll"])).not.toContain("/admin/hr");
    expect(hrefsFor("STAFF", ["hr:payroll"])).toContain("/admin/hr?tab=payroll");
    expect(hrefsFor("MANAGER", ["*"])).toContain("/admin/hr");
    expect(hrefsFor("MANAGER", ["*"])).toContain("/admin/hr?tab=payroll");
    expect(hrefsFor("ADMIN", [])).toContain("/admin/hr");
    expect(hrefsFor("ADMIN", [])).toContain("/admin/hr?tab=payroll");
    expect(hrefsFor("SALES", ["hr:view"])).not.toContain("/admin/hr");
    expect(hrefsFor("SALES", ["hr:payroll"])).not.toContain("/admin/hr?tab=payroll");
  });

  it("منوی خزانه‌داری فقط با مجوز خزانه دیده می‌شود", () => {
    const hrefsFor = (role: Role, permissions: string[]) =>
      leaves(filterNavByRole(NAV_SECTIONS, role, false, permissions)).map((i) => i.href);

    expect(hrefsFor("MANAGER", [])).not.toContain("/admin/treasury");
    expect(hrefsFor("MANAGER", ["treasury:view"])).toContain("/admin/treasury");
    expect(hrefsFor("MANAGER", ["treasury:manage"])).toContain("/admin/treasury");
    expect(hrefsFor("MANAGER", ["*"])).toContain("/admin/treasury");
    expect(hrefsFor("ADMIN", [])).toContain("/admin/treasury");
  });

  it("هیچ صفحه‌ای برای یک نقش دو بار در منو تکرار نمی‌شود", () => {
    for (const role of ROLES) {
      const hrefs = leaves(filterNavByRole(NAV_SECTIONS, role))
        .map((i) => i.href)
        .filter((h): h is string => !!h);
      const dupes = hrefs.filter((h, i) => hrefs.indexOf(h) !== i);
      expect(dupes, `نقش ${role}`).toEqual([]);
    }
  });

  it("هر برگ مقصد دارد و هر هاب فرزند", () => {
    const walk = (items: NavItem[]) => {
      for (const it of items) {
        if (it.children) expect(it.children.length, it.title).toBeGreaterThan(0);
        else expect(it.href, it.title).toBeTruthy();
      }
    };
    NAV_SECTIONS.forEach((s) => walk(s.items));
  });

  it("فرود هر نقش متناسب با مسئولیت‌های عملیاتی است", () => {
    expect(landingPathForRole("SALES")).toBe("/admin");
    expect(landingPathForRole("ADMIN")).toBe("/admin");
    expect(landingPathForRole("MANAGER")).toBe("/admin");
    expect(landingPathForRole("STAFF")).toBe("/worker");
    expect(landingPathForRole(undefined)).toBe("/admin");
    expect(isSalesFocused("SALES")).toBe(true);
    expect(isSalesFocused("ADMIN")).toBe(false);
  });

  it("دسترسی به پوسته ادمین برای STAFF بدون مجوز و بدون مدیریت سایت مسدود است", () => {
    expect(canAccessAdmin({ role: "ADMIN", canManageSite: false, permissions: [] })).toBe(true);
    expect(canAccessAdmin({ role: "MANAGER", canManageSite: false, permissions: [] })).toBe(true);
    expect(canAccessAdmin({ role: "SALES", canManageSite: false, permissions: [] })).toBe(true);
    expect(canAccessAdmin({ role: "STAFF", canManageSite: false, permissions: [] })).toBe(false);
    expect(canAccessAdmin({ role: "STAFF" })).toBe(false);
    expect(canAccessAdmin({ role: "STAFF", canManageSite: true, permissions: [] })).toBe(true);
    expect(canAccessAdmin({ role: "STAFF", canManageSite: false, permissions: ["inventory:view"] })).toBe(true);
    expect(canAccessAdmin(null)).toBe(false);
  });

  it("جمع اعلان‌های هر سرگروه و زیرمنو را دقیق محاسبه می‌کند", () => {
    const routes = {
      "/admin/crm": { count: 5, urgentCount: 1 },
      "/admin/customers": { count: 10, urgentCount: 0 },
      "/admin/wood-industry": { count: 5, urgentCount: 0 },
      "/admin/wood-industry/station": { count: 5, urgentCount: 2 },
      "/admin/inventory?tab=operations": { count: 3, urgentCount: 0 },
      "/admin/inventory-count": { count: 4, urgentCount: 1 },
    };

    const salesSection = NAV_SECTIONS.find((s) => s.title === "فروش و مشتریان")!;
    expect(getNavSectionNotificationTotals(salesSection, routes)).toEqual({
      count: 15,
      urgentCount: 1,
    });

    const workshopSection = NAV_SECTIONS.find((s) => s.title === "کارگاه و تولید")!;
    expect(getNavSectionNotificationTotals(workshopSection, routes)).toEqual({
      count: 10,
      urgentCount: 2,
    });

    const warehouseSection = NAV_SECTIONS.find((s) => s.title === "انبار و لجستیک")!;
    const opsGroup = warehouseSection.items.find((i) => i.title === "عملیات و انبارگردانی")!;
    expect(getNavItemNotificationTotals(opsGroup, routes)).toEqual({
      count: 7,
      urgentCount: 1,
    });
  });

  it("مسیر فعال سایدبار را برای تب‌ها و مسیرهای وابسته به‌درستی تشخیص می‌دهد", () => {
    expect(resolveActiveNavHref("/admin/wood-industry", "tools", NAV_SECTIONS)).toBe(
      "/admin/wood-industry?tab=tools",
    );
    expect(resolveActiveNavHref("/admin/shortages", null, NAV_SECTIONS)).toBe("/admin/inventory");
    expect(resolveActiveNavHref("/admin/online-orders", null, NAV_SECTIONS)).toBe("/admin/documents");
  });
});
