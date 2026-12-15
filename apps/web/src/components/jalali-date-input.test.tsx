import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { JalaliDateInput } from "./jalali-date-input";

afterEach(() => {
  cleanup();
});

describe("JalaliDateInput (BUG-07 & Mini Calendar)", () => {
  it("round-trips 1405/09/20 cleanly without a 1-day shift", () => {
    const onChange = vi.fn();

    const { rerender } = render(
      <JalaliDateInput value="" onChange={onChange} id="leave-start" />,
    );

    const dayInput = screen.getByLabelText("روز") as HTMLInputElement;
    const monthInput = screen.getByLabelText("ماه") as HTMLInputElement;
    const yearInput = screen.getByLabelText("سال") as HTMLInputElement;

    fireEvent.change(dayInput, { target: { value: "20" } });
    fireEvent.change(monthInput, { target: { value: "9" } });
    fireEvent.change(yearInput, { target: { value: "1405" } });

    expect(onChange).toHaveBeenCalledWith("2026-12-11");

    rerender(
      <JalaliDateInput value="2026-12-11" onChange={onChange} id="leave-start" />,
    );
    expect(dayInput.value).toBe("20");
    expect(monthInput.value).toBe("9");
    expect(yearInput.value).toBe("1405");
  });

  it("displays 1405/09/20 without 1-day backward shift for UTC midnight ISO strings", () => {
    render(
      <JalaliDateInput
        value="2026-12-11T00:00:00.000Z"
        onChange={vi.fn()}
        id="utc-midnight"
      />,
    );

    expect((screen.getByLabelText("روز") as HTMLInputElement).value).toBe("20");
    expect((screen.getByLabelText("ماه") as HTMLInputElement).value).toBe("9");
    expect((screen.getByLabelText("سال") as HTMLInputElement).value).toBe("1405");
  });

  it("displays 1405/09/20 for UTC noon ISO strings", () => {
    render(
      <JalaliDateInput
        value="2026-12-11T12:00:00.000Z"
        onChange={vi.fn()}
        id="utc-noon"
      />,
    );

    expect((screen.getByLabelText("روز") as HTMLInputElement).value).toBe("20");
    expect((screen.getByLabelText("ماه") as HTMLInputElement).value).toBe("9");
    expect((screen.getByLabelText("سال") as HTMLInputElement).value).toBe("1405");
  });

  it("opens mini Jalali calendar immediately on focus and supports quick Today button", async () => {
    const onChange = vi.fn();
    render(<JalaliDateInput value="" onChange={onChange} />);

    fireEvent.focus(screen.getByLabelText("روز"));
    const miniCal = await screen.findByTestId("jalali-mini-calendar");
    expect(miniCal).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "امروز" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("supports jalali string valueFormat for fields like birthDate", () => {
    const onChange = vi.fn();
    render(
      <JalaliDateInput
        value="1370/05/14"
        onChange={onChange}
        valueFormat="jalali"
      />,
    );

    expect((screen.getByLabelText("روز") as HTMLInputElement).value).toBe("14");
    expect((screen.getByLabelText("ماه") as HTMLInputElement).value).toBe("5");
    expect((screen.getByLabelText("سال") as HTMLInputElement).value).toBe("1370");

    fireEvent.change(screen.getByLabelText("روز"), { target: { value: "۲۰" } });
    expect(onChange).toHaveBeenCalledWith("1370/05/20");
  });
});
