import { expect, it } from "vitest";
import { ApiException } from "@/lib/api-error-messages";
import { bomItemsErrorAction } from "./bom-items-error-action";

it("links a missing-materials error to its own formula", () => {
  const error = new ApiException(400, { error: "ORDER_BOM_ITEMS_REQUIRED", bomId: "bom-123" });
  expect(bomItemsErrorAction(error)?.props.children.props.href)
    .toBe("/admin/manufacturing?tab=boms&editMaterials=bom-123");
});

it("leaves warehouse and stock errors without an edit-form link", () => {
  expect(bomItemsErrorAction(new ApiException(400, { error: "INSUFFICIENT_STOCK" }))).toBeUndefined();
  expect(bomItemsErrorAction(new ApiException(400, { error: "ORDER_BOM_ITEMS_REQUIRED" }))).toBeUndefined();
});
