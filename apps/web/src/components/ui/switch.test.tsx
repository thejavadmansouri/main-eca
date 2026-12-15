import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { Switch } from "./switch";
import { Checkbox } from "./checkbox";

afterEach(() => cleanup());

describe("RTL Switch & Checkbox", () => {
  it("سوئیچ در حالت RTL از ترجمه منفی افقی روی ریل w-9 h-5 استفاده می‌کند", () => {
    render(
      <div dir="rtl">
        <Switch aria-label="تغییر وضعیت" />
      </div>,
    );

    const root = screen.getByRole("switch", { name: "تغییر وضعیت" });
    expect(root.className).toContain("h-5");
    expect(root.className).toContain("w-9");
    expect(root.getAttribute("data-state")).toBe("unchecked");

    const thumb = root.querySelector('[data-slot="switch-thumb"]') as HTMLElement;
    expect(thumb).toBeTruthy();
    expect(thumb.className).toContain("size-4");
    expect(thumb.className).toContain("rtl:data-[state=checked]:-translate-x-4");
    expect(thumb.className).toContain("rtl:data-[state=unchecked]:translate-x-0");
    expect(thumb.className).toContain("ltr:data-[state=checked]:translate-x-4");
    expect(thumb.className).toContain("ltr:data-[state=unchecked]:translate-x-0");

    fireEvent.click(root);
    expect(root.getAttribute("data-state")).toBe("checked");
    expect(thumb.getAttribute("data-state")).toBe("checked");
  });

  it("چک‌باکس تراز inline-flex وسط‌چین دارد و وضعیت را تغییر می‌دهد", () => {
    render(
      <div dir="rtl">
        <Checkbox aria-label="انتخاب گزینه" />
      </div>,
    );

    const checkbox = screen.getByRole("checkbox", { name: "انتخاب گزینه" });
    expect(checkbox.className).toContain("inline-flex");
    expect(checkbox.className).toContain("items-center");
    expect(checkbox.className).toContain("justify-center");
    expect(checkbox.getAttribute("data-state")).toBe("unchecked");

    fireEvent.click(checkbox);
    expect(checkbox.getAttribute("data-state")).toBe("checked");
  });
});
