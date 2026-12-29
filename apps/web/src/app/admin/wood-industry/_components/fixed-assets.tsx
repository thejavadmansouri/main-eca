"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  listFixedAssets,
  registerFixedAsset,
  postFixedAsset,
  type FixedAssetRow,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";

const categories: Record<string, string> = {
  EQUIPMENT: "تجهیزات",
  HAND_TOOL: "ابزار دستی",
  POWER_TOOL: "ابزار برقی",
  OFFICE: "اداری",
  IT: "فناوری اطلاعات",
  VEHICLE: "خودرو",
};
const field = "rounded border bg-background p-2";
const money = (amount: number) => amount.toLocaleString("fa-IR") + " ریال";

export function FixedAssets() {
  const admin = useAuthStore((s) => s.user?.role === "ADMIN");
  const [open, setOpen] = useState(false);
  const list = useQuery({
    queryKey: ["fixed-assets"],
    queryFn: listFixedAssets,
    enabled: admin && open,
  });
  const save = useMutation({
    mutationFn: (request: () => Promise<FixedAssetRow>) => request(),
    onSuccess: async () => {
      await list.refetch();
    },
  });
  if (!admin) return null;
  return (
    <details
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="rounded-xl border p-4 text-sm"
    >
      <summary className="cursor-pointer font-bold">
        اموال ثابت و استهلاک
      </summary>
      <p className="my-3">
        برای موجودی افتتاحیه‌ای که سند ندارد. ثبت، سند افتتاحیه می‌سازد. استهلاک
        خط مستقیم پس از هر ماه کامل میلادی قابل ثبت است.
      </p>
      <form
        className="grid gap-2 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          const body = {
            name: String(data.get("name")),
            category: String(data.get("category")),
            cost: Number(data.get("cost")),
            residual: Number(data.get("residual")),
            usefulMonths: Number(data.get("usefulMonths")),
            startedAt: String(data.get("startedAt")),
          };
          if (confirm("ثبت سند افتتاحیه به مبلغ " + money(body.cost) + "؟"))
            save.mutate(() => registerFixedAsset(body), {
              onSuccess: () => form.reset(),
            });
        }}
      >
        <input
          className={field}
          name="name"
          required
          placeholder="نام دارایی"
          maxLength={140}
        />
        <select className={field} name="category" aria-label="دسته دارایی">
          {Object.entries(categories).map(([key, value]) => (
            <option key={key} value={key}>
              {value}
            </option>
          ))}
        </select>
        <label>
          تاریخ شروع{" "}
          <input type="date" className={field} name="startedAt" required />
        </label>
        <input
          className={field}
          type="number"
          min="1"
          required
          name="cost"
          placeholder="ارزش اولیه (ریال)"
        />
        <input
          className={field}
          type="number"
          min="0"
          required
          name="residual"
          placeholder="ارزش باقیمانده (ریال)"
        />
        <input
          className={field}
          type="number"
          min="1"
          max="1200"
          required
          name="usefulMonths"
          placeholder="عمر مفید (ماه)"
        />
        <button
          className="rounded bg-primary p-2 text-primary-foreground"
          disabled={save.isPending}
        >
          ثبت دارایی و سند
        </button>
      </form>
      {(save.error || list.error) && (
        <p role="alert">{String(save.error || list.error)}</p>
      )}
      {list.data?.map((asset) => (
        <div
          className="flex flex-wrap items-center gap-3 border-t mt-3 pt-3"
          key={asset.id}
        >
          <strong>
            #{asset.number} {asset.name}
          </strong>
          <span>{categories[asset.category]}</span>
          <span>
            استهلاک {asset.postedMonths} از {asset.usefulMonths} ماه ·{" "}
            {money(asset.accumulated)}
          </span>
          {asset.disposedAt ? (
            "اسقاط شده"
          ) : (
            <>
              <span>ارزش دفتری {money(asset.cost - asset.accumulated)}</span>
              <button
                className={field}
                disabled={
                  save.isPending || asset.postedMonths >= asset.usefulMonths
                }
                onClick={() => {
                  if (confirm("ثبت سند ماه بعد؟"))
                    save.mutate(() => postFixedAsset(asset, "DEPRECIATE"));
                }}
              >
                ثبت استهلاک ماه بعد
              </button>
              <button
                className="text-destructive"
                disabled={save.isPending}
                onClick={() => {
                  if (confirm("اسقاط بدون فروش و ثبت هزینه مانده دفتری؟"))
                    save.mutate(() => postFixedAsset(asset, "SCRAP"));
                }}
              >
                اسقاط
              </button>
            </>
          )}
        </div>
      ))}
    </details>
  );
}
