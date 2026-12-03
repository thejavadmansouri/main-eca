import * as React from "react";
import Link from "next/link";
import { ToastAction } from "@/components/ui/toast";
import { ApiException } from "@/lib/api-error-messages";

export function bomItemsErrorAction(error: unknown) {
  if (!(error instanceof ApiException) || error.code !== "ORDER_BOM_ITEMS_REQUIRED") return undefined;
  const { bomId } = error.raw;
  if (typeof bomId !== "string" || !bomId) return undefined;
  return (
    <ToastAction asChild altText="باز کردن فرم اقلام مواد اولیه سفارش">
      <Link href={`/admin/manufacturing?tab=boms&editMaterials=${encodeURIComponent(bomId)}`}>
        افزودن اقلام
      </Link>
    </ToastAction>
  );
}
