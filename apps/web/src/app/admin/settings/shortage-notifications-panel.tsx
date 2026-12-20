"use client";

/**
 * گیرندگان اعلان کسری — انتخاب چندگانهٔ پرسنل فعال.
 *
 * این انتخاب در همان ردیف تنظیمات مغازه (`ShopSettings`) ذخیره می‌شود؛ اگر خالی
 * باشد، سرور به رفتار قدیمی (`SHORTAGE_NOTIFICATION_USER_IDS` و بعد نقش‌ها)
 * برمی‌گردد تا نصب‌های موجود بی‌صدا اعلانشان را از دست ندهند.
 */

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BellRing, Search } from "lucide-react";

import { getAdminShopSettings, getStaffOptions, updateShopSettings } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { LoadingState, ErrorState } from "@/components/states";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "مدیر",
  MANAGER: "سرپرست",
  STAFF: "پرسنل",
  SALES: "فروش",
};

export function ShortageNotificationPanel({ embedded }: { embedded?: boolean } = {}) {
  const qc = useQueryClient();
  const settingsQ = useQuery({ queryKey: ["shop-settings", "admin"], queryFn: getAdminShopSettings });
  const staffQ = useQuery({ queryKey: ["staff-options"], queryFn: getStaffOptions });

  const [selected, setSelected] = React.useState<string[] | null>(null);
  const [search, setSearch] = React.useState("");

  const value = selected ?? settingsQ.data?.shortageNotificationUserIds ?? [];

  const save = useMutation({
    mutationFn: () => updateShopSettings({ shortageNotificationUserIds: value }),
    onSuccess: () => {
      toast.success("گیرندگان اعلان کسری ذخیره شد");
      setSelected(null);
      qc.invalidateQueries({ queryKey: ["shop-settings"] });
      qc.invalidateQueries({ queryKey: ["shop-settings", "admin"] });
    },
    onError: (e: unknown) =>
      toast.error(e instanceof ApiException ? e.message : "ذخیره گیرندگان ناموفق بود"),
  });

  if (settingsQ.isLoading || staffQ.isLoading) return <LoadingState />;
  if (settingsQ.isError) return <ErrorState onRetry={() => settingsQ.refetch()} />;
  if (staffQ.isError) return <ErrorState onRetry={() => staffQ.refetch()} />;

  const staff = staffQ.data ?? [];
  const term = search.trim().toLowerCase();
  const visible = term
    ? staff.filter(
        (s) =>
          s.fullName.toLowerCase().includes(term) ||
          s.username.toLowerCase().includes(term),
      )
    : staff;
  const selectedSet = new Set(value);

  const toggle = (id: string) => {
    setSelected((current) => {
      const next = new Set(current ?? value);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return [...next];
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        compact={embedded}
        title="گیرندگان اعلان کسری"
        description="انتخاب پرسنل فعالی که هنگام کسری مواد، اعلان فوری می‌گیرند"
        icon={BellRing}
      />

      <Card className="max-w-4xl border border-border/80 bg-card shadow-xs">
        <CardHeader className="border-b bg-muted/20 pb-4">
          <CardTitle className="text-base font-bold">پرسنل فعال</CardTitle>
          <CardDescription className="text-xs">
            اگر هیچ‌کس انتخاب نشود، اعلان‌ها طبق تنظیمات محیط یا نقش‌های پیش‌فرض
            (مدیر، سرپرست و دارندگان مجوز خرید) ارسال می‌شود.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4 pt-5">
          <div className="relative max-w-sm">
            <Search className="absolute start-3 top-2.5 size-4 text-muted-foreground pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی نام یا نام کاربری..."
              className="ps-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline">{value.length} نفر انتخاب شده</Badge>
            {value.length > 0 && (
              <button
                type="button"
                onClick={() => setSelected([])}
                className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
              >
                پاک کردن انتخاب
              </button>
            )}
          </div>

          <div className="max-h-80 divide-y divide-border/70 overflow-y-auto rounded-xl border border-border/80">
            {visible.map((person) => (
              <label
                key={person.id}
                className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40"
              >
                <span className="flex items-center gap-3">
                  <Checkbox
                    checked={selectedSet.has(person.id)}
                    onCheckedChange={() => toggle(person.id)}
                  />
                  <span className="space-y-0.5">
                    <span className="block text-sm font-medium text-foreground">
                      {person.fullName}
                    </span>
                    <span className="block font-mono text-[11px] text-muted-foreground" dir="ltr">
                      {person.username}
                    </span>
                  </span>
                </span>
                <Badge variant="secondary" className="text-[11px]">
                  {ROLE_LABELS[person.role] ?? person.role}
                </Badge>
              </label>
            ))}

            {visible.length === 0 && (
              <p className="px-4 py-10 text-center text-xs text-muted-foreground">
                {staff.length === 0
                  ? "هیچ کاربر فعالی برای انتخاب وجود ندارد."
                  : "کاربری با این جستجو پیدا نشد."}
              </p>
            )}
          </div>

          <div className="flex justify-end pt-1">
            <Button
              onClick={() => save.mutate()}
              disabled={save.isPending || selected === null}
              className="font-bold"
            >
              {save.isPending ? "در حال ذخیره..." : "ذخیره گیرندگان"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default ShortageNotificationPanel;
