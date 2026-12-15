"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, Ruler } from "lucide-react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  listCustomInquiriesAdmin,
  updateCustomInquiryStatus,
} from "@/lib/api";
import { faDateTime, toFa } from "@/lib/format";
import type { CustomInquiryStatus, StoredCustomInquiry } from "@/lib/types";

const STATUS_META: Record<
  CustomInquiryStatus,
  { label: string; tone: "copper" | "turquoise" | "green" }
> = {
  NEW: { label: "جدید (در انتظار بررسی)", tone: "copper" },
  QUOTED: { label: "پیش‌فاکتور ارسال شد", tone: "turquoise" },
  IN_PRODUCTION: { label: "در خط تولید / CNC", tone: "turquoise" },
  DONE: { label: "تکمیل و تحویل‌شده", tone: "green" },
};

const ITEM_LABELS: Record<string, string> = {
  MDF_CUT: "برش ورق MDF و نوارلبه",
  MEMBRANE_DOOR: "درب کابینت ممبران (CNC)",
  POLYURETHANE_DOOR: "درب کابینت رنگ پلی‌اورتان",
  COUNTERTOP: "برش صفحه کابینت",
};

const EDGE_LABELS: Record<string, string> = {
  NONE: "بدون نوار",
  LENGTH_1: "۱ طول نوار ۲ میل",
  ALL_4_1MM: "۴ طرف نوار ۱ میل",
  ALL_4_2MM: "۴ طرف نوار ۲ میل",
};

export default function AdminCustomOrdersPage() {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = React.useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["site-admin", "custom-inquiries"],
    queryFn: listCustomInquiriesAdmin,
  });

  const statusMutation = useMutation({
    mutationFn: ({
      trackingCode,
      status,
    }: {
      trackingCode: string;
      status: CustomInquiryStatus;
    }) => updateCustomInquiryStatus(trackingCode, status),
    onSuccess: (updated) => {
      toast.success(
        `وضعیت درخواست ${updated.trackingCode} به «${STATUS_META[updated.status].label}» تغییر کرد`
      );
      queryClient.invalidateQueries({
        queryKey: ["site-admin", "custom-inquiries"],
      });
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "تغییر وضعیت ناموفق بود"),
  });

  const items = listQuery.data ?? [];

  return (
    <div className="space-y-5">
      <div className="kardo-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-black text-[#0C333A]">
            <Ruler className="size-5 text-[#B8643B]" aria-hidden />
            درخواست‌های برش ورق و درب سفارشی ({toFa(items.length)})
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            لیست ابعاد ثبت‌شده توسط مشتریان در فرم آنلاین سفارش برش و درب CNC جهت صدور پیش‌فاکتور.
          </p>
        </div>
      </div>

      {listQuery.isLoading ? (
        <div className="space-y-2.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="pc-velvet-skeleton h-20 w-full rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="kardo-card py-14 text-center text-sm text-muted-foreground">
          هنوز درخواست برش یا درب سفارشی ثبت نشده است.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((inq: StoredCustomInquiry) => {
            const isOpen = expanded === inq.trackingCode;
            return (
              <div key={inq.trackingCode} className="kardo-card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        dir="ltr"
                        className="rounded-lg bg-[#0C333A] px-2.5 py-0.5 font-mono text-xs font-bold text-white"
                      >
                        {inq.trackingCode}
                      </span>
                      <span className="text-sm font-extrabold text-[#0C333A]">
                        {inq.customerName}
                      </span>
                      <span
                        dir="ltr"
                        className="font-mono text-xs text-muted-foreground"
                      >
                        {inq.customerPhone}
                      </span>
                      {inq.city && (
                        <span className="text-xs text-muted-foreground">
                          · {inq.city}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span>{faDateTime(inq.createdAt)}</span>
                      <span>·</span>
                      <span>
                        <strong className="text-foreground">
                          {toFa(inq.totalPieces)}
                        </strong>{" "}
                        قطعه
                      </span>
                      <span>·</span>
                      <span>
                        مساحت:{" "}
                        <strong className="text-foreground">
                          {toFa(inq.totalAreaM2)}
                        </strong>{" "}
                        مترمربع
                      </span>
                      <span>·</span>
                      <span>
                        نوارلبه:{" "}
                        <strong className="text-foreground">
                          {toFa(inq.totalEdgeMeters)}
                        </strong>{" "}
                        متر
                      </span>
                      <span>·</span>
                      <span>
                        تخمین ورق:{" "}
                        <strong className="text-foreground">
                          {toFa(inq.estimatedSheets)}
                        </strong>{" "}
                        ورق
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Select
                      value={inq.status}
                      onValueChange={(v) =>
                        statusMutation.mutate({
                          trackingCode: inq.trackingCode,
                          status: v as CustomInquiryStatus,
                        })
                      }
                    >
                      <SelectTrigger className="h-9 w-48 rounded-xl text-xs">
                        <SelectValue>
                          {STATUS_META[inq.status]?.label ?? inq.status}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {(
                          Object.keys(STATUS_META) as CustomInquiryStatus[]
                        ).map((st) => (
                          <SelectItem key={st} value={st}>
                            {STATUS_META[st].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <button
                      type="button"
                      onClick={() =>
                        setExpanded(isOpen ? null : inq.trackingCode)
                      }
                      className="inline-flex h-9 items-center gap-1 rounded-xl border bg-background px-3 text-xs font-bold text-[#0C333A] hover:bg-muted"
                    >
                      ریز ابعاد ({toFa(inq.lines.length)})
                      {isOpen ? (
                        <ChevronUp className="size-4" aria-hidden />
                      ) : (
                        <ChevronDown className="size-4" aria-hidden />
                      )}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t bg-muted/25 p-4">
                    {inq.note && (
                      <p className="mb-3 rounded-xl border bg-background p-3 text-xs text-foreground">
                        <strong>توضیحات مشتری:</strong> {inq.note}
                      </p>
                    )}
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[560px] text-xs">
                        <thead>
                          <tr className="border-b text-right font-bold text-muted-foreground">
                            <th className="pb-2">ردیف</th>
                            <th className="pb-2">نوع خدمت</th>
                            <th className="pb-2">کد طرح / رنگ و ضخامت</th>
                            <th className="pb-2">طول × عرض (میلی‌متر)</th>
                            <th className="pb-2">تعداد</th>
                            <th className="pb-2">نوارلبه PVC</th>
                            <th className="pb-2">راه‌چوب</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {inq.lines.map((line, idx) => (
                            <tr key={idx}>
                              <td className="py-2 font-bold">
                                {toFa(idx + 1)}
                              </td>
                              <td className="py-2">
                                {ITEM_LABELS[line.itemType] ?? line.itemType}
                              </td>
                              <td className="py-2 font-semibold">
                                {line.materialCode}
                              </td>
                              <td className="py-2 font-mono" dir="ltr">
                                {line.lengthMm} × {line.widthMm}
                              </td>
                              <td className="py-2 font-bold tabular-nums">
                                {toFa(line.quantity)} عدد
                              </td>
                              <td className="py-2">
                                {EDGE_LABELS[line.edgeBanding] ??
                                  line.edgeBanding}
                              </td>
                              <td className="py-2">
                                {line.grainDirection ? "رعایت شود" : "آزاد"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
