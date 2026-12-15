import { describe, expect, it } from "vitest";
import { NAV_SECTIONS, canAccessAdmin, filterNavByRole } from "./nav";

function collectHrefs(sections: ReturnType<typeof filterNavByRole>): string[] {
  const out: string[] = [];
  for (const sec of sections) {
    for (const item of sec.items) {
      if (item.href) out.push(item.href);
      if (item.children) {
        for (const c of item.children) {
          if (c.href) out.push(c.href);
        }
      }
    }
  }
  return out;
}

describe("STAB-67: Sidebar navigation & admin shell access alignment for reports:view", () => {
  it("exposes /admin/reports to STAFF with reports:view while hiding manager-only finance routes", () => {
    const user = {
      role: "STAFF" as const,
      canManageSite: false,
      permissions: ["reports:view"],
    };
    expect(canAccessAdmin(user)).toBe(true);
    const hrefs = collectHrefs(
      filterNavByRole(NAV_SECTIONS, user.role, user.canManageSite, user.permissions),
    );
    expect(hrefs).toContain("/admin/reports");
    expect(hrefs).not.toContain("/admin/treasury");
    expect(hrefs).not.toContain("/admin/receipts");
    expect(hrefs).not.toContain("/admin/vouchers");
  });

  it("exposes /admin/reports to SALES with reports:view while hiding manager-only finance routes", () => {
    const user = {
      role: "SALES" as const,
      canManageSite: false,
      permissions: ["reports:view"],
    };
    expect(canAccessAdmin(user)).toBe(true);
    const hrefs = collectHrefs(
      filterNavByRole(NAV_SECTIONS, user.role, user.canManageSite, user.permissions),
    );
    expect(hrefs).toContain("/admin/reports");
    expect(hrefs).not.toContain("/admin/treasury");
    expect(hrefs).not.toContain("/admin/receipts");
    expect(hrefs).not.toContain("/admin/vouchers");
  });

  it("hides /admin/reports from STAFF and SALES lacking reports:view", () => {
    const staffPlain = collectHrefs(filterNavByRole(NAV_SECTIONS, "STAFF", false, []));
    const salesPlain = collectHrefs(filterNavByRole(NAV_SECTIONS, "SALES", false, []));
    expect(staffPlain).not.toContain("/admin/reports");
    expect(salesPlain).not.toContain("/admin/reports");
  });

  it("keeps /admin/reports accessible for ADMIN and MANAGER without explicit permissions", () => {
    const adminHrefs = collectHrefs(filterNavByRole(NAV_SECTIONS, "ADMIN", false, []));
    const mgrHrefs = collectHrefs(filterNavByRole(NAV_SECTIONS, "MANAGER", false, []));
    expect(adminHrefs).toContain("/admin/reports");
    expect(mgrHrefs).toContain("/admin/reports");
  });
});
