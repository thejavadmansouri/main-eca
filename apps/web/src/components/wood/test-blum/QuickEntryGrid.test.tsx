import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { QuickEntryGrid } from "./QuickEntryGrid";
import type { RawPartItem } from "./edge-deduction";

it("provides the latest keyboard edits to the wizard before opening nesting", () => {
  const ref = React.createRef<() => RawPartItem[] | undefined>();
  const nesting = vi.fn();
  const view = render(<QuickEntryGrid readPartsRef={ref} onDirectNesting={nesting} />);
  const width = screen.getByDisplayValue("720");
  fireEvent.change(width, { target: { value: "845" } });
  expect(ref.current?.()?.[0]).toMatchObject({ width: 845, count: 2 });
  expect(nesting).not.toHaveBeenCalled();
  fireEvent.change(width, { target: { value: "" } });
  expect(ref.current?.()).toBeUndefined();
  view.unmount();
  expect(ref.current).toBeNull();
});
