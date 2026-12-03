import * as React from "react";
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { MaterialSpec } from "@/lib/design-library/types";
import { SurfaceSpecification } from "./SurfaceSpecification";

it("keeps the shop sample distinct from the display color and clears it for a legacy piece", () => {
  const material: MaterialSpec = {
    core: "MDF", code: "MDF-01", finish: "پلی‌اورتان", displayColor: "#bbbbbb",
    thicknessMm: 18, grain: "NONE", edges: {}, provenance: "WORKSHOP_CONFIRMED",
    realSampleCode: "S-27", glossLevel: "MATTE",
  };
  const view = render(<SurfaceSpecification snapshot={{ material, workFace: "BACK" }} />);
  for (const value of ["S-27", "#bbbbbb", "پشت", "مات"]) expect(screen.getByText(value)).toBeTruthy();
  view.rerender(<SurfaceSpecification />);
  expect(screen.queryByText("S-27")).toBeNull();
  expect(screen.getByText("ثبت نشده")).toBeTruthy();
  view.unmount();
});
