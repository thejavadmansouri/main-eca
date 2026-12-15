import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TimeInput } from "./time-input";

Element.prototype.scrollIntoView ??= function scrollIntoView() {};

afterEach(() => {
  cleanup();
});

describe("TimeInput", () => {
  it("supports mouse-wheel scrolling on hour and minute without typing", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <TimeInput value="09:30" onChange={onChange} aria-label="ساعت شروع" />,
    );

    const hourInput = screen.getByLabelText("ساعت شروع - ساعت");
    const minuteInput = screen.getByLabelText("ساعت شروع - دقیقه");

    fireEvent.wheel(hourInput, { deltaY: -100 });
    expect(onChange).toHaveBeenCalledWith("10:30");

    rerender(<TimeInput value="10:30" onChange={onChange} aria-label="ساعت شروع" />);
    fireEvent.wheel(minuteInput, { deltaY: -100, shiftKey: true });
    expect(onChange).toHaveBeenCalledWith("10:35");
  });

  it("opens scrollable drum picker on focus and lets user pick hour and minute by clicking", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<TimeInput value="08:00" onChange={onChange} />);

    const hourInput = screen.getByLabelText("ساعت");
    fireEvent.focus(hourInput);

    const hourListbox = await screen.findByRole("listbox", {
      name: "فهرست اسکرولی ساعت",
    });
    const minuteListbox = screen.getByRole("listbox", {
      name: "فهرست اسکرولی دقیقه",
    });

    const opt14 = hourListbox.querySelector('[data-hour="14"]') as HTMLElement;
    fireEvent.click(opt14);
    expect(onChange).toHaveBeenCalledWith("14:00");

    rerender(<TimeInput value="14:00" onChange={onChange} />);
    const opt45 = minuteListbox.querySelector('[data-minute="45"]') as HTMLElement;
    fireEvent.click(opt45);
    expect(onChange).toHaveBeenCalledWith("14:45");
  });

  it("still accepts Persian or English typed digits seamlessly", () => {
    const onChange = vi.fn();
    render(<TimeInput value="" onChange={onChange} />);

    fireEvent.change(screen.getByLabelText("ساعت"), { target: { value: "۱۶" } });
    expect(onChange).toHaveBeenCalledWith("16:00");
  });
});
