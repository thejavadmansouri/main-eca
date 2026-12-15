"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  DatabaseBackup,
  ShieldCheck,
  ShieldAlert,
  Download,
  RotateCcw,
} from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { TimeInput } from "@/components/time-input";
import { LoadingState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import {
  downloadBackupFile,
  getBackupFiles,
  getBackupHistory,
  getBackupStatus,
  restoreBackup,
  runBackup,
  updateBackupConfig,
} from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { faDate, toFa } from "@/lib/format";
import { useAuthStore } from "@/lib/auth-store";
import type { BackupFile, RestoreResult } from "@/lib/types";

import {
  RestoreDialog,
  RestoreResultCard,
} from "./_components/restore-dialog";

function mb(bytes: number | null): string {
  if (bytes == null) return "—";
  return `${toFa((bytes / 1048576).toFixed(1))} مگابایت`;
}

const TRIGGER_LABELS: Record<string, string> = {
  MANUAL: "دستی",
  SCHEDULED: "زمان‌بندی‌شده",
  ON_CLOSE: "پیش از بستن",
  PRE_RESTORE: "ایمنی پیش از بازیابی",
};

/** داخلِ صفحه‌ی میزبان سرتیترِ خودش را نشان نمی‌دهد. */
export function BackupsPanel({ embedded }: { embedded?: boolean } = {}) {
  const qc = useQueryClient();

  const status = useQuery({
    queryKey: ["backup-status"],
    queryFn: getBackupStatus,
    // در حین اجرا زودتر تازه شود تا کاربر بداند تمام شده.
    refetchInterval: (q) => (q.state.data?.isRunning ? 2000 : 30000),
  });

  const history = useQuery({
    queryKey: ["backup-history"],
    queryFn: () => getBackupHistory(20),
  });

  const [draft, setDraft] = React.useState<{
    destination: string;
    mirrorPath: string;
    includeStorage: boolean;
    hour: number;
    minute: number;
    keepCount: number;
    remindAfterHours: number;
    enabled: boolean;
  } | null>(null);

  // تنظیمات سرور تا وقتی کاربر چیزی عوض نکرده، مرجع است.
  React.useEffect(() => {
    if (status.data && !draft) {
      const c = status.data.config as typeof status.data.config & {
        mirrorPath?: string;
        includeStorage?: boolean;
      };
      setDraft({
        destination: c.destination,
        mirrorPath: c.mirrorPath ?? "",
        includeStorage: c.includeStorage ?? true,
        hour: c.hour,
        minute: c.minute,
        keepCount: c.keepCount,
        remindAfterHours: c.remindAfterHours,
        enabled: c.enabled,
      });
    }
  }, [status.data, draft]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["backup-status"] });
    qc.invalidateQueries({ queryKey: ["backup-history"] });
    qc.invalidateQueries({ queryKey: ["backup-files"] });
  };

  // ---------- بازیابی ----------

  // بازیابی و دانلود فقط مدیر کل: یکی همه‌چیز را جایگزین می‌کند، دیگری کل
  // داده را از سرور بیرون می‌برد.
  const isAdmin = useAuthStore((s) => s.hasRole)("ADMIN");

  const files = useQuery({
    queryKey: ["backup-files"],
    queryFn: getBackupFiles,
  });

  const [picked, setPicked] = React.useState<BackupFile | null>(null);
  const [result, setResult] = React.useState<RestoreResult | null>(null);
  const [activeTab, setActiveTab] = React.useState<"files" | "history">("files");

  const restore = useMutation({
    mutationFn: (phrase: string) => restoreBackup(picked!.name, phrase),
    onSuccess: (r) => {
      setPicked(null);
      setResult(r);
      // بعد از بازیابی همه‌چیز عوض شده — هیچ کشِ قبلی معتبر نیست.
      qc.clear();
      refresh();
    },
    onError: (e: unknown) => {
      toast.error(e instanceof ApiException ? e.message : "بازیابی ناموفق بود", {
        duration: 12000,
      });
    },
  });

  const download = useMutation({
    mutationFn: (name: string) => downloadBackupFile(name),
    onError: () => toast.error("دانلود فایل پشتیبان ناموفق بود"),
  });

  const save = useMutation({
    mutationFn: () => updateBackupConfig(draft!),
    onSuccess: () => { toast.success("تنظیمات ذخیره شد"); refresh(); },
    onError: (e: unknown) => {
      const err = e instanceof ApiException ? e : null;
      toast.error(err?.message ?? "ذخیره‌ی تنظیمات ناموفق بود");
    },
  });

  const run = useMutation({
    mutationFn: () => runBackup("MANUAL"),
    onSuccess: () => { toast.success("بک‌آپ گرفته و سلامتش تأیید شد"); refresh(); },
    onError: (e: unknown) => {
      const err = e instanceof ApiException ? e : null;
      toast.error(err?.message ?? "گرفتن بک‌آپ ناموفق بود");
    },
  });

  if (status.isError) return <ErrorState onRetry={() => status.refetch()} />;
  if (status.isLoading || !draft) return <LoadingState />;

  const s = status.data!;

  return (
    <div className="space-y-6">
      <PageHeader
        compact={embedded}
        title="پشتیبان‌گیری"
        description="زمان‌بندی، محل ذخیره و سابقه‌ی بک‌آپ‌ها"
        icon={DatabaseBackup}
      />

      {/* وضعیت */}
      <Card
        className={`flex flex-wrap items-center justify-between gap-4 p-4 ${
          s.shouldRemind ? "border-amber-500 bg-amber-50/50" : ""
        }`}
      >
        <div className="flex items-center gap-3">
          {s.shouldRemind ? (
            <ShieldAlert className="size-8 shrink-0 text-amber-600" />
          ) : (
            <ShieldCheck className="size-8 shrink-0 text-emerald-600" />
          )}
          <div>
            <p className="font-semibold">
              {s.lastSuccessAt
                ? s.shouldRemind
                  ? "از آخرین بک‌آپ زمان زیادی گذشته"
                  : "بک‌آپ به‌روز است"
                : "هنوز هیچ بک‌آپی گرفته نشده"}
            </p>
            <p className="text-sm text-muted-foreground">
              {s.lastSuccessAt
                ? `آخرین بک‌آپ موفق: ${faDate(s.lastSuccessAt)} — ${toFa(
                    s.hoursSinceLastBackup ?? 0
                  )} ساعت پیش`
                : "دیتابیس شما در حال حاضر هیچ نسخه‌ی پشتیبانی ندارد"}
            </p>
          </div>
        </div>

        <Button
          className="h-11"
          disabled={run.isPending || s.isRunning}
          onClick={() => run.mutate()}
        >
          {run.isPending || s.isRunning ? "در حال تهیه…" : "بک‌آپ بگیر"}
        </Button>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* ۱. تنظیمات زمان‌بندی بک‌آپ */}
        <Card className="space-y-4 p-5 lg:col-span-4 border-border/80 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-border/60">
            <div>
              <p className="font-bold text-sm text-foreground">بک‌آپ خودکار روزانه</p>
              <p className="text-xs text-muted-foreground">
                اجرای منظم در ساعت خلوت کارگاه
              </p>
            </div>
            <Switch
              checked={draft.enabled}
              onCheckedChange={(v) => setDraft({ ...draft, enabled: v })}
            />
          </div>

          <div>
            <span className="mb-1 block text-xs font-bold text-foreground">ساعت اجرای روزانه</span>
            <div className="flex items-center gap-3 flex-wrap">
              <TimeInput
                data-testid="backup-time-ltr"
                aria-label="ساعت بک‌آپ"
                required
                value={`${String(draft.hour).padStart(2, "0")}:${String(draft.minute).padStart(2, "0")}`}
                onChange={(time) => {
                  const [h, m] = time.split(":").map((part) => Number(part) || 0);
                  setDraft({
                    ...draft,
                    hour: Math.min(23, Math.max(0, h)),
                    minute: Math.min(59, Math.max(0, m)),
                  });
                }}
              />
              <span className="text-[11px] text-muted-foreground">
                (فرمت ۲۴ ساعته — پایان شیفت کارگاه)
              </span>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-foreground">مسیر ذخیره‌سازی روی سرور</label>
            <Input
              dir="ltr"
              className="text-left font-mono text-xs h-9"
              placeholder="D:\backups\warehouse"
              value={draft.destination}
              onChange={(e) => setDraft({ ...draft, destination: e.target.value })}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-foreground">مسیر نسخه دوم (اختیاری)</label>
            <Input
              dir="ltr"
              className="text-left font-mono text-xs h-9"
              placeholder="\\NAS\backups or E:\mirror"
              value={draft.mirrorPath}
              onChange={(e) => setDraft({ ...draft, mirrorPath: e.target.value })}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/20 px-3 py-2">
            <div>
              <span className="text-xs font-bold text-foreground block">
                شامل فایل‌ها و تصاویر کارگاه (Storage)
              </span>
              <span className="text-[10px] text-muted-foreground">
                همراه با دامپ کامل پایگاه داده PostgreSQL
              </span>
            </div>
            <Switch
              aria-label="شامل فایل‌ها و تصاویر کارگاه"
              checked={draft.includeStorage}
              onCheckedChange={(v) => setDraft({ ...draft, includeStorage: v })}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="mb-1 block text-xs font-bold text-foreground">تعداد نگهداری</label>
              <Input
                dir="ltr"
                className="h-9 text-center font-mono font-bold"
                value={draft.keepCount}
                onChange={(e) =>
                  setDraft({ ...draft, keepCount: Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1) })
                }
              />
              <p className="mt-1 text-[10px] text-muted-foreground">حذف خودکار نسخه‌های قدیمی‌تر</p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-foreground">هشدار پس از (ساعت)</label>
              <Input
                dir="ltr"
                className="h-9 text-center font-mono font-bold"
                value={draft.remindAfterHours}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    remindAfterHours: Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1),
                  })
                }
              />
              <p className="mt-1 text-[10px] text-muted-foreground">هشدار عدم تهیه بک‌آپ</p>
            </div>
          </div>

          <Button className="w-full mt-2 font-bold text-xs h-9 bg-primary text-primary-foreground" disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "در حال ذخیره…" : "ذخیره‌ی تنظیمات زمان‌بندی"}
          </Button>
        </Card>

        {/* ۲. فایل‌های پشتیبان و سابقه عملیات (ترکیب شده در یک کارت با تب‌بار) */}
        <Card className="overflow-hidden p-0 lg:col-span-8 border-border/80 shadow-xs">
          <div className="flex flex-wrap items-center justify-between border-b border-border/80 bg-muted/30 p-3.5 gap-2">
            <div className="flex items-center gap-1.5 rounded-xl bg-muted/60 p-1 border border-border/60">
              <button
                onClick={() => setActiveTab("files")}
                className={`px-3 py-1 text-xs rounded-lg transition-all font-bold ${
                  activeTab === "files"
                    ? "bg-card text-foreground shadow-2xs border border-border/80"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                فایل‌های پشتیبان ({toFa(files.data?.files.length ?? 0)})
              </button>
              <button
                onClick={() => setActiveTab("history")}
                className={`px-3 py-1 text-xs rounded-lg transition-all font-bold ${
                  activeTab === "history"
                    ? "bg-card text-foreground shadow-2xs border border-border/80"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                سابقه و گزارش عملیات ({toFa(history.data?.length ?? 0)})
              </button>
            </div>

            <Button variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={refresh}>
              تازه‌سازی
            </Button>
          </div>

          {result ? (
            <div className="p-3 border-b border-border/80 bg-emerald-500/5">
              <RestoreResultCard result={result} onDismiss={() => setResult(null)} />
            </div>
          ) : null}

          {/* تب فایل‌های پشتیبان */}
          {activeTab === "files" && (
            <div>
              {files.isLoading ? (
                <LoadingState />
              ) : files.isError ? (
                <ErrorState onRetry={() => files.refetch()} />
              ) : !files.data?.files.length ? (
                <p className="p-12 text-center text-xs text-muted-foreground">
                  هیچ فایل پشتیبانی در مسیر تعریف‌شده یافت نشد. با دکمه «بک‌آپ بگیر» نسخه جدید ایجاد کنید.
                </p>
              ) : (
                <div className="overflow-x-auto max-h-[30rem]">
                  <Table>
                    <TableHeader className="sticky top-0 bg-muted/80 text-xs font-bold border-b border-border/80">
                      <TableRow>
                        <TableHead className="text-right">نام فایل پشتیبان</TableHead>
                        <TableHead className="text-center">تاریخ ایجاد</TableHead>
                        <TableHead className="text-center">حجم</TableHead>
                        <TableHead className="text-center">سلامت فایل</TableHead>
                        <TableHead className="text-center">عملیات</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="text-xs font-medium">
                      {files.data.files.map((f) => (
                        <TableRow key={f.name} className="hover:bg-primary/[0.03] transition-colors">
                          <TableCell className="font-mono font-bold text-xs" dir="ltr">
                            {f.name}
                          </TableCell>
                          <TableCell className="text-center text-muted-foreground font-mono">
                            {faDate(f.modifiedAt)}
                          </TableCell>
                          <TableCell className="text-center font-mono">
                            {mb(f.sizeBytes)}
                          </TableCell>
                          <TableCell className="text-center">
                            <div className="flex flex-col items-center gap-1">
                              {f.verified ? (
                                <Badge variant="outline" className="border-emerald-600 bg-emerald-500/10 text-emerald-700 text-[10px] font-bold">
                                  ✓ سالم و تأییدشده
                                </Badge>
                              ) : (
                                <Badge variant="destructive" className="text-[10px]">
                                  خطای ساختار فایل
                                </Badge>
                              )}
                              {f.hasStorageArchive ? (
                                f.storageVerified === false ? (
                                  <Badge variant="destructive" className="text-[10px]">
                                    آرشیو فایل خراب
                                  </Badge>
                                ) : (
                                  <Badge variant="secondary" className="text-[10px]">
                                    شامل فایل‌ها و مدارک
                                  </Badge>
                                )
                              ) : (
                                <span className="text-[10px] text-muted-foreground">فقط دیتابیس</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              {isAdmin && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 text-[11px] px-2.5 gap-1 border-primary/30 text-primary hover:bg-primary/10 shadow-2xs font-semibold"
                                  disabled={download.isPending}
                                  onClick={() => download.mutate(f.name)}
                                  title="دانلود فایل پشتیبان روی حافظه محلی"
                                >
                                  <Download className="size-3" />
                                  دانلود
                                </Button>
                              )}

                              {isAdmin && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 text-[11px] px-2.5 gap-1 border-rose-300 text-rose-600 hover:bg-rose-50 shadow-2xs font-semibold"
                                  disabled={!f.verified || f.storageVerified === false || restore.isPending}
                                  onClick={() => setPicked(f)}
                                  title="بازیابی کل پایگاه داده از این فایل"
                                >
                                  <RotateCcw className="size-3" />
                                  بازیابی
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}

          {/* تب سابقه و لاگ عملیات */}
          {activeTab === "history" && (
            <div>
              {history.isLoading ? (
                <LoadingState />
              ) : !history.data?.length ? (
                <p className="p-12 text-center text-xs text-muted-foreground">
                  هنوز هیچ گزارشی از عملیات پشتیبان‌گیری ثبت نشده است.
                </p>
              ) : (
                <div className="overflow-x-auto max-h-[30rem]">
                  <Table>
                    <TableHeader className="sticky top-0 bg-muted/80 text-xs font-bold border-b border-border/80">
                      <TableRow>
                        <TableHead className="text-right">تاریخ و ساعت اجرا</TableHead>
                        <TableHead className="text-center">نوع درخواست</TableHead>
                        <TableHead className="text-center">حجم فایل</TableHead>
                        <TableHead className="text-center">وضعیت</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="text-xs font-medium">
                      {history.data.map((r) => (
                        <TableRow key={r.id} className="hover:bg-primary/[0.03] transition-colors">
                          <TableCell className="font-mono text-muted-foreground">
                            {faDate(r.startedAt)}
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge variant="outline" className="text-[10px]">
                              {TRIGGER_LABELS[r.trigger] ?? r.trigger}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center font-mono">
                            {mb(r.sizeBytes)}
                          </TableCell>
                          <TableCell className="text-center">
                            {r.status === "SUCCESS" ? (
                              <Badge variant="outline" className="border-emerald-600 bg-emerald-500/10 text-emerald-700 text-[10px]">
                                {r.verified ? "موفق و تأییدشده" : "موفق (بدون تست)"}
                              </Badge>
                            ) : r.status === "FAILED" ? (
                              <Badge variant="destructive" className="text-[10px]" title={r.error ?? ""}>
                                ناموفق
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px]">در حال اجرا...</Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      <RestoreDialog
        file={picked}
        onOpenChange={(o) => !o && setPicked(null)}
        onConfirm={(phrase) => restore.mutate(phrase)}
        loading={restore.isPending}
      />

      <p className="rounded-md border-e-4 border-e-primary bg-primary/5 p-3 text-xs leading-6">
        هر بک‌آپ پس از تهیه <b>خوانده می‌شود</b> تا مطمئن شویم فایل سالم است — بک‌آپی که
        باز نشود بک‌آپ نیست. توصیه: هر چند وقت یک‌بار یک نسخه را روی هارد بیرونی یا
        شبکه هم کپی کنید؛ اگر هارد سرور بسوزد، بک‌آپ کنارش هم می‌سوزد — و دکمه‌ی
        <b> دانلود</b> بالا دقیقاً برای همین است.
      </p>
    </div>
  );
}


/** مسیرِ مستقل — پیوندهای قدیمی نباید بشکنند. */
export default function BackupsPage() {
  return <BackupsPanel />;
}
