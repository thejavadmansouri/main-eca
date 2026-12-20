import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/auth-store", () => ({
  useAuthStore: (selector: (s: unknown) => unknown) =>
    selector({
      user: {
        id: "u-editor",
        username: "manager1",
        fullName: "کاربر نمونه",
        role: "ADMIN",
        canManageSite: true,
        permissions: ["*"],
      },
    }),
}));

vi.mock("@/lib/installation-modules", () => ({
  licensedNavigation: <T,>(sections: T) => sections,
  useInstallationModules: () => ({ data: { modules: null } }),
}));

vi.mock("@/lib/api", () => ({
  getMySidebarConfig: vi.fn().mockResolvedValue({ config: null }),
  saveMySidebarConfig: vi.fn().mockResolvedValue({ config: null }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
}));

import { SidebarMenuPanel } from "./sidebar-menu-panel";
import { readSidebarCustomization } from "@/lib/sidebar-config";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("SidebarMenuPanel", () => {
  it("supports uninstalling/reinstalling an item, renaming it, and moving it to a newly created custom section", () => {
    render(<SidebarMenuPanel embedded />);

    // ۱. حذف (مخفی‌کردن) یک زیرمنو از سایدبار
    const crmSwitch = screen.getByRole("switch", {
      name: "حذف فرصت‌های فروش و پیگیری مشتری از منوی سمت راست",
    });
    fireEvent.click(crmSwitch);
    expect(readSidebarCustomization("u-editor").hiddenItems).toContain("/admin/crm");

    // فیلتر «نصب‌نشده» آیتم مخفی را نشان می‌دهد و لینک مستقیم باز کردن صفحه همچنان موجود است
    fireEvent.click(screen.getByRole("tab", { name: /نصب‌نشده/ }));
    expect(screen.getByText("فرصت‌های فروش و پیگیری مشتری")).toBeTruthy();
    const openDirect = screen.getByRole("link", {
      name: "باز کردن صفحه فرصت‌های فروش و پیگیری مشتری",
    });
    expect(openDirect.getAttribute("href")).toBe("/admin/crm");

    // نصب مجدد آیتم در سایدبار
    fireEvent.click(screen.getByRole("button", { name: "نصب در منو" }));
    expect(readSidebarCustomization("u-editor").hiddenItems).not.toContain("/admin/crm");

    // ۲. برگشت به تب «همه» و تغییر نام یک زیرمنو
    fireEvent.click(screen.getByRole("tab", { name: /^همه/ }));
    fireEvent.click(
      screen.getByRole("button", {
        name: "ویرایش عنوان فرصت‌های فروش و پیگیری مشتری",
      }),
    );
    const input = screen.getByLabelText("عنوان جدید زیرمنو");
    fireEvent.change(input, { target: { value: "پیگیری مشتریان ویژه" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(readSidebarCustomization("u-editor").itemTitles["/admin/crm"]).toBe(
      "پیگیری مشتریان ویژه",
    );

    // ۳. ساخت گروه سفارشی جدید و انتقال زیرمنو به آن
    fireEvent.click(screen.getByRole("button", { name: "ساخت گروه جدید" }));
    const groupTitleInput = screen.getByPlaceholderText(/کارهای روزمره من/);
    fireEvent.change(groupTitleInput, { target: { value: "بخش پرکاربرد من" } });
    fireEvent.click(screen.getByRole("button", { name: "ایجاد گروه" }));

    const savedAfterCreate = readSidebarCustomization("u-editor");
    expect(savedAfterCreate.customSections).toHaveLength(1);
    const customId = savedAfterCreate.customSections[0].id;

    const moveSelect = screen.getByLabelText(
      "انتقال پیگیری مشتریان ویژه به گروه دیگر",
    );
    fireEvent.change(moveSelect, { target: { value: customId } });
    expect(
      readSidebarCustomization("u-editor").itemSectionOverrides["/admin/crm"],
    ).toBe(customId);
  });
});
