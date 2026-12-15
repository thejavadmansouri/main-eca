"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  FolderKanban,
  Layers,
  Loader2,
  MapPin,
  Package,
  Play,
  Scissors,
  Users,
  Wrench,
} from "lucide-react";
import { getProjectGroupInfo } from "@/lib/api";
import { faDate, ROLE_LABELS, toFa } from "@/lib/format";
import { stationLabelFa } from "@/lib/workshop-stations";
import { cn } from "@/lib/utils";
import { ProfileAvatar } from "@/components/profile-avatar";

type DossierTab = "overview" | "route" | "materials" | "updates";

const DELIVERY_LABELS: Record<string, string> = {
  WORKSHOP: "تحویل در کارگاه",
  PROJECT_ADDRESS: "ارسال به آدرس پروژه",
  NOT_SPECIFIED: "هنوز مشخص نیست",
};

const HARDWARE_LABELS: Record<string, string> = {
  NONE: "بدون یراق",
  WORKSHOP: "یراق در کارگاه",
  ON_SITE: "یراق و مونتاژ در محل",
};

const SERVICE_LABELS: Record<string, string> = {
  CUTTING: "برش",
  EDGE_BANDING: "نوار لبه",
  CNC: "CNC",
  ASSEMBLY: "مونتاژ",
  FINISHING: "رنگ و پرداخت",
  INSTALLATION: "نصب",
  VENEER_PRESS: "پرس روکش",
  GLUE: "چسب وکیوم",
  GLASS: "شیشه و آلومینیوم",
};

const PRIORITY_LABELS: Record<number, { label: string; cls: string }> = {
  1: { label: "عادی", cls: "bg-muted text-muted-foreground border-border" },
  2: { label: "فوری", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25" },
  3: { label: "اضطراری", cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25" },
};

export function ProjectGroupInfoPanel({
  groupId,
  expanded,
  onToggleExpanded,
  canAccessOrderPage,
}: {
  groupId: string;
  expanded: boolean;
  onToggleExpanded: () => void;
  canAccessOrderPage: boolean;
}) {
  const [activeTab, setActiveTab] = React.useState<DossierTab>("overview");

  const infoQ = useQuery({
    queryKey: ["project-group-info", groupId],
    queryFn: () => getProjectGroupInfo(groupId),
    enabled: Boolean(groupId),
    staleTime: 20_000,
  });

  const data = infoQ.data;
  const order = data?.order;
  const priorityMeta = PRIORITY_LABELS[order?.priority ?? 1] ?? PRIORITY_LABELS[1];

  return (
    <div
      data-testid="project-group-info-panel"
      className="shrink-0 border-b border-border/80 bg-muted/35 text-right"
      dir="rtl"
    >
      {/* نوار خلاصه همیشه در دسترس */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-bold text-primary border border-primary/20">
            <FolderKanban className="size-3" />
            {order?.code || "پروژه"}
          </span>

          {infoQ.isLoading && !data ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Loader2 className="size-3 animate-spin" />
              در حال دریافت پرونده پروژه...
            </span>
          ) : order ? (
            <>
              <span className="text-xs font-bold text-foreground truncate max-w-[220px] sm:max-w-xs">
                {order.projectTitle || order.customerName || order.productName || "سفارش تولید"}
              </span>
              {order.currentStage && (
                <span className="rounded-md bg-card px-2 py-0.5 text-[10px] font-semibold text-foreground border border-border/80">
                  {stationLabelFa(order.currentStage)}
                </span>
              )}
              <span className="font-mono text-[11px] font-bold text-[#007aff] tabular-nums">
                {toFa(order.progressPercent ?? 0)}٪
              </span>
              {data?.cuttingList && data.cuttingList.totalPieces > 0 && (
                <span className="hidden sm:inline text-[11px] text-muted-foreground tabular-nums">
                  {toFa(data.cuttingList.totalPieces)} قطعه
                </span>
              )}
              {(order.dueDate || order.estimatedCompletionDate) && (
                <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
                  <Calendar className="size-3" />
                  تحویل: {faDate(order.dueDate || order.estimatedCompletionDate)}
                </span>
              )}
              {order.isDelayed && (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="size-3" />
                  تاخیر
                </span>
              )}
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {data?.group && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground border border-border/70">
              <Users className="size-3 text-primary" />
              {toFa(data.group.memberCount)} عضو درگیر
            </span>
          )}
          <button
            type="button"
            data-testid="project-group-info-toggle"
            onClick={onToggleExpanded}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            <span>اطلاعات پروژه</span>
            {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        </div>
      </div>

      {/* پنل بازشونده پرونده کامل پروژه */}
      {expanded && (
        <div className="border-t border-border/70 bg-card/90 px-4 py-3 space-y-3 max-h-[42vh] overflow-y-auto">
          {infoQ.isError ? (
            <p className="text-xs text-destructive">
              خطا در دریافت اطلاعات پروژه. لطفاً دوباره تلاش کنید.
            </p>
          ) : !data || !order ? (
            <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground justify-center">
              <Loader2 className="size-4 animate-spin text-primary" />
              <span>در حال بارگذاری جزئیات پروژه...</span>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      ["overview", "مشخصات و تحویل"],
                      ["route", `مسیر و تیم (${toFa(data.group.memberCount)})`],
                      ["materials", `قطعات و متریال (${toFa(data.cuttingList.totalRows)})`],
                      ["updates", `گزارش مراحل (${toFa(data.recentUpdates.length)})`],
                    ] as Array<[DossierTab, string]>
                  ).map(([tabKey, label]) => (
                    <button
                      key={tabKey}
                      type="button"
                      onClick={() => setActiveTab(tabKey)}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer",
                        activeTab === tabKey
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted/60 text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {canAccessOrderPage && (
                  <Link
                    href={`/admin/wood-industry?search=${encodeURIComponent(order.code)}`}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                  >
                    <span>باز کردن پرونده سفارش</span>
                    <ExternalLink className="size-3" />
                  </Link>
                )}
              </div>

              {activeTab === "overview" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-foreground">اطلاعات سفارش و کارفرما</span>
                      <span className={cn("rounded-md border px-1.5 py-0.5 text-[10px] font-bold", priorityMeta.cls)}>
                        اولویت: {priorityMeta.label}
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      محصول: <strong className="text-foreground">{order.productName || "—"}</strong>{" "}
                      ({toFa(order.targetQuantity)} عدد)
                    </p>
                    <p className="text-muted-foreground">
                      مشتری:{" "}
                      <strong className="text-foreground">{order.customerName || "ثبت نشده"}</strong>
                      {order.customerPhone ? ` · ${order.customerPhone}` : ""}
                    </p>
                    {order.endClientName && (
                      <p className="text-muted-foreground">
                        کارفرمای نهایی: <strong className="text-foreground">{order.endClientName}</strong>
                      </p>
                    )}
                    <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-muted-foreground">
                      {order.startDate && <span>شروع: {faDate(order.startDate)}</span>}
                      {order.dueDate && <span>موعد تحویل: {faDate(order.dueDate)}</span>}
                      {order.estimatedCompletionDate && (
                        <span>تخمین اتمام: {faDate(order.estimatedCompletionDate)}</span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-1.5">
                    <span className="font-bold text-foreground flex items-center gap-1.5">
                      <MapPin className="size-3.5 text-primary" />
                      تحویل، یراق و نصب
                    </span>
                    <p className="text-muted-foreground">
                      محل تحویل:{" "}
                      <strong className="text-foreground">
                        {(order.deliveryDestination && DELIVERY_LABELS[order.deliveryDestination]) ||
                          order.deliveryDestination ||
                          "—"}
                      </strong>
                    </p>
                    {order.deliveryAddress && (
                      <p className="text-muted-foreground leading-relaxed">
                        نشانی: <span className="text-foreground">{order.deliveryAddress}</span>
                      </p>
                    )}
                    <p className="text-muted-foreground">
                      دامنه یراق:{" "}
                      <strong className="text-foreground">
                        {(order.hardwareScope && HARDWARE_LABELS[order.hardwareScope]) ||
                          order.hardwareScope ||
                          "—"}
                      </strong>
                    </p>
                    {order.requiredServices.length > 0 && (
                      <p className="text-muted-foreground">
                        خدمات:{" "}
                        <span className="text-foreground">
                          {order.requiredServices.map((s) => SERVICE_LABELS[s] || s).join("، ")}
                        </span>
                      </p>
                    )}
                    {order.assignedInstaller && (
                      <p className="text-muted-foreground flex items-center gap-1">
                        <Wrench className="size-3 text-emerald-600" />
                        نصاب: <strong className="text-foreground">{order.assignedInstaller}</strong>
                        {order.installerPhone ? ` (${order.installerPhone})` : ""}
                      </p>
                    )}
                  </div>

                  {order.notes && (
                    <div className="md:col-span-2 rounded-xl border border-border/70 bg-background/70 p-3 space-y-1">
                      <span className="font-bold text-foreground">توضیحات و دستورالعمل سفارش</span>
                      <p className="whitespace-pre-wrap text-[11px] leading-relaxed text-muted-foreground">
                        {order.notes}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {activeTab === "route" && (
                <div className="space-y-3 text-xs">
                  <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-2">
                    <span className="font-bold text-foreground flex items-center gap-1.5">
                      <Compass className="size-3.5 text-primary" />
                      مسیر ایستگاه‌های تولید
                    </span>
                    {data.route.length ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {data.route.map((st, idx) => (
                          <React.Fragment key={`${st.stationCode}-${idx}`}>
                            <div
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px]",
                                st.isCompleted
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                  : st.isCurrent
                                    ? "border-primary/40 bg-primary/10 text-primary font-bold"
                                    : "border-border bg-card text-muted-foreground",
                              )}
                            >
                              {st.isCompleted ? (
                                <CheckCircle2 className="size-3" />
                              ) : st.isCurrent ? (
                                <Play className="size-3" />
                              ) : (
                                <span className="font-mono text-[10px]">{toFa(idx + 1)}</span>
                              )}
                              <span>{st.stationName}</span>
                              {st.assignedUserName && (
                                <span className="opacity-75">({st.assignedUserName})</span>
                              )}
                            </div>
                            {idx < data.route.length - 1 && (
                              <span className="text-muted-foreground">←</span>
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">مسیر ایستگاه ثبت نشده است.</p>
                    )}
                  </div>

                  <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-2">
                    <span className="font-bold text-foreground flex items-center gap-1.5">
                      <Users className="size-3.5 text-primary" />
                      اعضای درگیر در این پروژه ({toFa(data.group.members.length)} نفر)
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {data.group.members.map((m) => (
                        <div
                          key={m.id}
                          className="inline-flex items-center gap-2 rounded-xl border border-border/70 bg-card px-2.5 py-1.5"
                        >
                          <ProfileAvatar
                            assetId={m.avatarAssetId}
                            name={m.fullName}
                            className="size-6"
                            fallbackClassName="text-[10px]"
                          />
                          <div className="flex flex-col leading-tight">
                            <span className="text-[11px] font-semibold text-foreground">
                              {m.fullName}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              {m.jobTitle || ROLE_LABELS[m.role] || m.role}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "materials" && (
                <div className="space-y-3 text-xs">
                  {data.cuttingList.items.length > 0 ? (
                    <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-foreground flex items-center gap-1.5">
                          <Scissors className="size-3.5 text-primary" />
                          لیست برش ({toFa(data.cuttingList.totalRows)} ردیف · {toFa(data.cuttingList.totalPieces)} قطعه)
                        </span>
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                          {data.cuttingList.cncCount > 0 && (
                            <span>CNC: {toFa(data.cuttingList.cncCount)}</span>
                          )}
                          {data.cuttingList.edgeBandedCount > 0 && (
                            <span>نوار: {toFa(data.cuttingList.edgeBandedCount)}</span>
                          )}
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-[11px]">
                          <thead>
                            <tr className="border-b border-border/70 text-muted-foreground">
                              <th className="py-1.5 text-right font-semibold">نام قطعه</th>
                              <th className="py-1.5 text-right font-semibold">ورق / متریال</th>
                              <th className="py-1.5 text-right font-semibold">ابعاد (mm)</th>
                              <th className="py-1.5 text-right font-semibold">تعداد</th>
                              <th className="py-1.5 text-right font-semibold">ایستگاه</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.cuttingList.items.slice(0, 40).map((item) => (
                              <tr key={item.id} className="border-b border-border/40 last:border-0">
                                <td className="py-1.5 font-medium text-foreground">
                                  {item.partName}
                                  {item.requiresCnc && (
                                    <span className="mr-1 rounded bg-violet-500/15 px-1 text-[9px] font-bold text-violet-600 dark:text-violet-300">
                                      CNC
                                    </span>
                                  )}
                                </td>
                                <td className="py-1.5 text-muted-foreground">{item.materialType}</td>
                                <td className="py-1.5 font-mono tabular-nums">
                                  {item.dimensions} ({toFa(item.thicknessMm)} میل)
                                </td>
                                <td className="py-1.5 font-mono tabular-nums">{toFa(item.quantity)}</td>
                                <td className="py-1.5 text-muted-foreground">
                                  {item.currentStationCode ? stationLabelFa(item.currentStationCode) : "—"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">هنوز ردیف برش ثبت نشده است.</p>
                  )}

                  {(data.profiles.length > 0 || data.bomMaterials.length > 0) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {data.profiles.length > 0 && (
                        <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-1.5">
                          <span className="font-bold text-foreground flex items-center gap-1.5">
                            <Layers className="size-3.5 text-primary" />
                            پروفیل و شیشه
                          </span>
                          <ul className="space-y-1 text-[11px] text-muted-foreground">
                            {data.profiles.map((p) => (
                              <li key={p.id}>
                                <strong className="text-foreground">{p.title}</strong>
                                {p.dimensions ? ` · ${p.dimensions}` : ""} × {toFa(p.quantity)}{" "}
                                {p.unit || ""}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {data.bomMaterials.length > 0 && (
                        <div className="rounded-xl border border-border/70 bg-background/70 p-3 space-y-1.5">
                          <span className="font-bold text-foreground flex items-center gap-1.5">
                            <Package className="size-3.5 text-primary" />
                            اقلام فرمول ساخت
                          </span>
                          <ul className="space-y-1 text-[11px] text-muted-foreground">
                            {data.bomMaterials.map((m) => (
                              <li key={m.materialId} className="flex items-center justify-between gap-2">
                                <span className="text-foreground">{m.materialName}</span>
                                <span className="font-mono tabular-nums">
                                  {toFa(m.plannedQuantity)} {m.unit}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeTab === "updates" && (
                <div className="space-y-2 text-xs">
                  {data.recentUpdates.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">هنوز گزارشی از مراحل ثبت نشده است.</p>
                  ) : (
                    data.recentUpdates.map((u) => (
                      <div
                        key={u.id}
                        className="rounded-xl border border-border/70 bg-background/70 p-2.5 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-foreground">
                            {u.title}{" "}
                            <span className="font-normal text-muted-foreground">
                              ({stationLabelFa(u.stationCode)})
                            </span>
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {u.operatorName || "کارگاه"} · {faDate(u.createdAt)}
                          </span>
                        </div>
                        {u.notes && (
                          <p className="text-[11px] text-muted-foreground">{u.notes}</p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
