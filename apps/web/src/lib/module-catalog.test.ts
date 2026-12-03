import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { licensedNavigation, licensedPage } from "./installation-modules";
import { MODULE_CATALOG, MODULE_CODES, moduleLabel } from "./module-catalog";
import {
  NAV_SECTIONS,
  filterNavByRole,
  type NavItem,
  type NavSection,
} from "./nav";

function leafHrefs(sections: NavSection[]): string[] {
  const out: string[] = [];

  const walk = (items: NavItem[]) => {
    for (const item of items) {
      if (item.children) walk(item.children);
      else if (item.href) out.push(item.href);
    }
  };

  sections.forEach((section) => walk(section.items));
  return out;
}

describe("appointments module catalog", () => {
  it("keeps the quote tool and settings catalog aligned", () => {
    const quote = readFileSync(
      resolve(process.cwd(), "../../tools/module-quote.html"),
      "utf8",
    );

    expect(MODULE_CODES).toContain("appointments");
    expect(moduleLabel("appointments")).toBe("تقویم و قرارها");
    expect(new Set(MODULE_CODES).size).toBe(MODULE_CODES.length);
    expect(MODULE_CATALOG.every(({ code }) => moduleLabel(code) !== code)).toBe(
      true,
    );

    for (const code of MODULE_CODES) {
      expect(quote).toContain(`${code}:`);
    }
  });

  it("licenses the appointments page and menu item only with the module", () => {
    expect(licensedPage("/admin/appointments", null)).toBe(true);
    expect(licensedPage("/admin/appointments", ["appointments"])).toBe(true);
    expect(licensedPage("/admin/appointments", ["crm", "sales"])).toBe(false);

    const withModule = leafHrefs(
      licensedNavigation(filterNavByRole(NAV_SECTIONS, "ADMIN"), [
        "appointments",
      ]),
    );
    expect(withModule).toContain("/admin/appointments");

    const withoutModule = leafHrefs(
      licensedNavigation(filterNavByRole(NAV_SECTIONS, "ADMIN"), ["crm"]),
    );
    expect(withoutModule).not.toContain("/admin/appointments");
  });
});
