"use client";

import Link from "next/link";
import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Route,
  Search,
  PackageCheck,
  Scissors,
  Layers,
  Wrench,
  Sparkles,
  Truck,
  CheckCircle2,
  Clock,
  ArrowRight,
  ExternalLink,
  Share2,
  Calendar,
  UserCheck,
  Percent,
  TrendingUp,
  AlertCircle,
  Eye,
  Camera,
  MessageSquare,
  User,
  Phone,
  Coins,
  Receipt,
  PlusCircle,
  Loader2,
  Check,
  ChevronLeft,
  Sliders,
  ShieldCheck,
  FileText,
  Boxes,
} from "lucide-react";

import { ProductionRouteMap } from "./production-route-map";
import { getWoodOrder, addStageUpdate, updateOrderProgress, ensureOrderProjectGroup } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import {
  normalizeWorkshopStationCode,
  stationLabelFa,
} from "@/lib/workshop-stations";
import { ProdCard, StationChip, StatPill } from "@/components/production";
import { amount, faDate, faDateTime, money, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PieceHistory } from "./piece-history";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { buildFromPartSnapshot, printOperationsSheet } from "@/lib/design-library/ops-sheet";
import { downloadDesignDxf } from "@/lib/design-library/dxf";
import { Cabinet3DExplodedViewer } from "@/components/wood/cabinet-3d-exploded-viewer";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { OrderWorkshopPdfButtons } from "@/components/wood/order-workshop-pdf-buttons";

interface ProjectJourneyDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string | null;
  onOpenSendToCustomer: (order: any) => void;
}

export function ProjectJourneyDetailDialog({
  open,
  onOpenChange,
  orderId,
  onOpenSendToCustomer,
}: ProjectJourneyDetailDialogProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const isManager = useAuthStore((s) => s.hasRole("ADMIN", "MANAGER"));
  const [openingGroup, setOpeningGroup] = React.useState(false);

  const [activeTab, setActiveTab] = React.useState("timeline");
  const [activePreviewImage, setActivePreviewImage] = React.useState<string | null>(null);

  // فرم ثبت نوت/دستور جدید توسط مدیر
  const [managerStation, setManagerStation] = React.useState("");
  const [managerTitle, setManagerTitle] = React.useState("");
  const [managerNote, setManagerNote] = React.useState("");
  const [managerPhotos, setManagerPhotos] = React.useState<string[]>([]);
  const [isAddingNote, setIsAddingNote] = React.useState(false);

  // فرم تغییر درصد پیشرفت و مرحله
  const [editProgress, setEditProgress] = React.useState<number>(0);
  const [editEstimatedDate, setEditEstimatedDate] = React.useState("");

  const {
    data: order,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["wood-order-detail", orderId],
    queryFn: () => getWoodOrder(orderId!),
    enabled: Boolean(orderId) && open,
    refetchInterval: open ? 15000 : false,
  });

  React.useEffect(() => {
    if (order) {
      setEditProgress(order.progressPercent || 0);
      setEditEstimatedDate(
        order.estimatedCompletionDate ? new Date(order.estimatedCompletionDate).toISOString().slice(0, 10) : "",
      );
    }
  }, [order]);

  const updateProgressMut = useMutation({
    mutationFn: () =>
      updateOrderProgress(orderId!, {
        progressPercent: Number(editProgress),
        estimatedCompletionDate: editEstimatedDate ? new Date(editEstimatedDate).toISOString() : undefined,
      }),
    onSuccess: () => {
      toast({
        title: "پیشرفت پروژه به‌روز شد",
        description: `درصد پیشرفت به ${toFa(editProgress)}٪ تغییر یافت.`,
      });
      qc.invalidateQueries({ queryKey: ["wood-order-detail", orderId] });
      qc.invalidateQueries({ queryKey: ["all-wood-orders"] });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا در به‌روزرسانی پیشرفت", description: err.message });
    },
  });

  const addNoteMut = useMutation({
    mutationFn: () =>
      addStageUpdate(orderId!, {
        stationCode: managerStation,
        title: managerTitle || "دستور و نظارت مدیریت",
        notes: managerNote,
        photos: managerPhotos,
        operatorName: "مدیریت کارگاه",
      }),
    onSuccess: () => {
      toast({
        title: "یادداشت مدیر ثبت شد",
        description: "یادداشت و دستور با موفقیت در خط زمانی پروژه درج گردید.",
      });
      setIsAddingNote(false);
      setManagerTitle("");
      setManagerNote("");
      setManagerPhotos([]);
      qc.invalidateQueries({ queryKey: ["wood-order-detail", orderId] });
      qc.invalidateQueries({ queryKey: ["all-wood-orders"] });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "خطا در ثبت یادداشت", description: err.message });
    },
  });

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast({ variant: "destructive", title: "حجم فایل بیش از ۵ مگابایت است" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setManagerPhotos((prev) => [...prev, reader.result as string]);
    };
    reader.readAsDataURL(file);
  }

  if (!order && isLoading) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl p-12 text-center" dir="rtl">
          <Loader2 className="size-8 animate-spin mx-auto text-primary mb-2" />
          <p className="text-xs text-muted-foreground">در حال بارگذاری پرونده و تصاویر پروژه...</p>
        </DialogContent>
      </Dialog>
    );
  }

  if (!order) return null;

  const route: string[] = order.customRoute ?? [];
  const stationLabel = (code: string) => (code ? stationLabelFa(code) : "در انتظار تعیین مسیر تولید");
  const normalizedStage = normalizeWorkshopStationCode(order.currentStage);

  const stageUpdates = order.stageUpdates || [];
  const contract = order.contract;

  // جمع‌آوری تمام عکس‌های ثبت‌شده در تمامی مراحل توسط کارگران
  const allPhotos: { url: string; title: string; operator: string; date: string; station: string }[] = [];
  stageUpdates.forEach((u: any) => {
    if (u.photos && Array.isArray(u.photos)) {
      u.photos.forEach((ph: string) => {
        allPhotos.push({
          url: ph,
          title: u.title,
          operator: u.operatorName || "اپراتور کارگاه",
          date: u.createdAt,
          station: u.stationCode,
        });
      });
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] sm:max-w-[96vw] 2xl:max-w-[90rem] rounded-[16px] p-0 overflow-hidden text-[13px] max-h-[94dvh] h-[94dvh] flex flex-col border border-black/[0.08] dark:border-white/[0.12]" dir="rtl">
        {/* ───────────────────────── هدر مشخصات پروژه ───────────────────────── */}
        <div className="bg-[#1c1c1e] text-white p-5 shrink-0 border-b border-white/[0.12]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="size-11 rounded-[12px] bg-[#007aff]/20 border border-[#007aff]/40 flex items-center justify-center">
                <Route className="size-6 text-[#66b0ff]" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-[13px] font-bold bg-white/10 px-2.5 py-0.5 rounded-[8px]">
                    {order.code}
                  </span>
                  <h2 className="text-[16px] sm:text-[18px] font-semibold text-white">
                    {order.projectTitle || "پروژه صنایع چوب و دکوراسیون"}
                  </h2>
                  <StationChip code={normalizedStage || "SAW"} size="sm" />
                </div>
                <div className="flex items-center gap-3 text-[12px] text-white/75 mt-1 flex-wrap">
                  <span>کارفرما: <strong className="text-white font-semibold">{order.customerName || "—"}</strong></span>
                  {order.customerPhone && (
                    <span className="font-mono text-white/80">({order.customerPhone})</span>
                  )}
                  <span>•</span>
                  <span>تاریخ ثبت: {faDate(order.createdAt)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <OrderWorkshopPdfButtons
                orderId={order.id}
                orderCode={order.code}
                variant="dark"
                size="sm"
              />
              {order.chatGroup?.channelId ? (
                <Button
                  size="sm"
                  variant="outline"
                  asChild
                  className="h-9 rounded-[12px] text-[13px] font-semibold gap-1.5 bg-[#007aff]/20 hover:bg-[#007aff]/30 text-white border-[#007aff]/40"
                >
                  <Link href={`/admin/chat?channel=${encodeURIComponent(order.chatGroup.channelId)}`}>
                    <MessageSquare className="size-4 text-[#66b0ff]" />
                    گروه پروژه
                  </Link>
                </Button>
              ) : isManager && order.status !== "DRAFT" && order.status !== "CANCELLED" ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={openingGroup}
                  onClick={async () => {
                    setOpeningGroup(true);
                    try {
                      const created = await ensureOrderProjectGroup(order.id);
                      qc.invalidateQueries({ queryKey: ["wood-order-detail", order.id] });
                      qc.invalidateQueries({ queryKey: ["chat-groups"] });
                      window.location.assign(`/admin/chat?channel=${encodeURIComponent(created.channelId)}`);
                    } catch (err: any) {
                      toast({
                        variant: "destructive",
                        title: "خطا در باز کردن گروه پروژه",
                        description: err?.message || "امکان ایجاد گروه پروژه وجود ندارد.",
                      });
                    } finally {
                      setOpeningGroup(false);
                    }
                  }}
                  className="h-9 rounded-[12px] text-[13px] font-semibold gap-1.5 bg-white/10 hover:bg-white/20 text-white border-white/20"
                >
                  {openingGroup ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <MessageSquare className="size-4 text-[#66b0ff]" />
                  )}
                  گروه پروژه
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                onClick={() => onOpenSendToCustomer(order)}
                className="h-9 rounded-[12px] text-[13px] font-semibold gap-1.5 bg-white/10 hover:bg-white/20 text-white border-white/20"
              >
                <Share2 className="size-4 text-[#66b0ff]" />
                ارسال به مشتری
              </Button>
              {order.trackingToken && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => window.open(`/track/${order.trackingToken}`, "_blank")}
                  className="h-9 rounded-[12px] text-[13px] font-semibold gap-1.5 bg-white/10 hover:bg-white/20 text-white border-white/20"
                >
                  <ExternalLink className="size-4" />
                  لینک عمومی
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="h-9 rounded-[12px] text-[13px] font-semibold gap-1.5 bg-white/15 hover:bg-white/25 text-white border-white/30"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
            </div>
          </div>

          {/* نوار پیشرفت سریع در هدر */}
          <div className="mt-4 pt-3 border-t border-white/[0.12] flex flex-wrap items-center justify-between gap-4 text-[13px]">
            <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
              <span className="text-white/75">پیشرفت کل:</span>
              <div className="flex-1 h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-[#007aff]"
                  style={{ width: `${order.progressPercent || 0}%` }}
                />
              </div>
              <span className="font-mono font-bold text-[#4cd964]">{toFa(order.progressPercent || 0)}٪</span>
            </div>

            <div className="flex items-center gap-4 text-white/80 text-[12px]">
              <span className="flex items-center gap-1">
                <Camera className="size-3.5 text-[#66b0ff]" />
                {toFa(allPhotos.length)} تصویر کارگاهی
              </span>
              <span className="flex items-center gap-1">
                <MessageSquare className="size-3.5 text-[#ffb340]" />
                {toFa(stageUpdates.length)} گزارش مرحله
              </span>
            </div>
          </div>
        </div>

        {/* ───────────────────────── تب‌های ناوبری داخلی پروژه ───────────────────────── */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <div className="w-full overflow-x-auto pb-1.5 scroll-thin">
              <TabsList className="flex items-center justify-start sm:justify-between w-full min-w-max h-auto p-1.5 bg-muted/70 rounded-2xl border border-border/70 gap-2">
                <TabsTrigger
                  value="timeline"
                  className="flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded-xl data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-xs transition-all shrink-0 select-none cursor-pointer"
                >
                  <MessageSquare className="size-4 text-blue-600 shrink-0" />
                  <span>خط زمانی و یادداشت‌ها</span>
                  <span className="rounded-md bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-bold font-mono text-blue-700 dark:text-blue-300">
                    {toFa(stageUpdates.length)}
                  </span>
                </TabsTrigger>

                <TabsTrigger
                  value="photos"
                  className="flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded-xl data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-xs transition-all shrink-0 select-none cursor-pointer"
                >
                  <Camera className="size-4 text-emerald-600 shrink-0" />
                  <span>آلبوم عکس‌های کارگاه</span>
                  <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold font-mono text-emerald-700 dark:text-emerald-300">
                    {toFa(allPhotos.length)}
                  </span>
                </TabsTrigger>

                <TabsTrigger
                  value="control"
                  className="flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded-xl data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-xs transition-all shrink-0 select-none cursor-pointer"
                >
                  <Sliders className="size-4 text-purple-600 shrink-0" />
                  <span>کنترل پیشرفت و مراحل</span>
                </TabsTrigger>

                <TabsTrigger
                  value="finance"
                  className="flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded-xl data-[state=active]:bg-background data-[state=active]:text-primary data-[state=active]:shadow-xs transition-all shrink-0 select-none cursor-pointer"
                >
                  <Coins className="size-4 text-amber-600 shrink-0" />
                  <span>وضعیت مالی و قرارداد</span>
                </TabsTrigger>


              </TabsList>
            </div>

            {/* ───────────────── تب ۱: خط زمانی یادداشت‌ها و عکس‌های کارگران ───────────────── */}
            <TabsContent value="timeline" className="mt-4 space-y-4">
              <PieceHistory key={order.id} parts={order.cuttingListItems ?? []} logs={order.scanLogs ?? []} stationLabel={stationLabel} />
              <ProductionRouteMap order={order} />
              <section className="rounded-xl border p-4 space-y-3">
                <h3 className="text-lg font-bold">مسیر ساخت و قطعات سفارش</h3>
                <p>{route.length ? route.map(stationLabel).join(" ← ") : "در انتظار تعیین مسیر تولید"}</p>
                {order.cuttingListItems?.length ? <div className="overflow-x-auto"><table className="w-full text-start text-sm">
                  <thead><tr>{["نام قطعه", "طول × عرض (میلی‌متر)", "ضخامت", "تعداد", "ایستگاه قطعه", "شناسنامه"].map(h => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
                  <tbody>{order.cuttingListItems.map((p: any) => <tr className="border-t" key={p.id}><td className="p-2">{p.partName}</td><td dir="ltr">{p.lengthMm} × {p.widthMm}</td><td>{p.thicknessMm}</td><td>{p.quantity}</td><td>{p.currentStationCode ? stationLabel(p.currentStationCode) : "تعیین نشده"}</td><td className="p-2">{p.designSnapshot ? <div className="flex flex-wrap items-center gap-2"><button type="button" className="inline-flex items-center gap-1 text-xs font-bold text-primary underline" onClick={() => { const ok = printOperationsSheet(buildFromPartSnapshot(p.designSnapshot), { orderCode: order.code, partBarcode: p.barcode }); if (!ok) toast({ variant: "destructive", title: "پنجرهٔ چاپ باز نشد", description: "مرورگر پنجرهٔ جدید را مسدود کرده است." }); }}><FileText className="size-3" /> برگهٔ عملیات</button><button type="button" className="inline-flex items-center gap-1 text-xs font-bold text-primary underline" onClick={async () => { const ok = await downloadDesignDxf(buildFromPartSnapshot(p.designSnapshot), p.designSnapshot.partKey, { orderCode: order.code, partBarcode: p.barcode }); if (!ok) toast({ variant: "destructive", title: "خروجی DXF ناموفق بود" }); }}><FileText className="size-3" /> DXF</button></div> : <span className="text-xs text-muted-foreground">—</span>}</td></tr>)}</tbody>
                </table></div> : <p>هنوز قطعه‌ای ثبت نشده است.</p>}
                {order.scanLogs?.length > 0 && <details><summary className="cursor-pointer font-bold">سوابق اسکن و تحویل ({toFa(order.scanLogs.length)})</summary>
                  <ul className="divide-y">{order.scanLogs.map((log: any) => <li key={log.id} className="py-2">{faDateTime(log.scannedAt)} · {log.operatorName || "—"} · {stationLabel(log.stationCode)} · {log.action}</li>)}</ul>
                </details>}
              </section>
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-muted-foreground flex items-center gap-1.5">
                  <Clock className="size-4" />
                  گزارشات و یادداشت‌های ثبت‌شده توسط پرسنل و کارگران خط:
                </h3>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setIsAddingNote(!isAddingNote)}
                  className="h-8 text-xs font-bold rounded-xl gap-1.5 border-primary/30 text-primary hover:bg-primary/10"
                >
                  <PlusCircle className="size-3.5" />
                  {isAddingNote ? "بستن فرم نوت" : "ثبت دستور / نوت جدید"}
                </Button>
              </div>

              {/* فرم افزودن نوت توسط مدیر */}
              {isAddingNote && (
                <Card className="border-2 border-primary/30 bg-primary/[0.02] p-4 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-xs font-bold text-foreground">ثبت یادداشت یا دستور مدیریتی به پروژه:</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-bold">مربوط به ایستگاه:</Label>
                      <Select value={managerStation} onValueChange={setManagerStation}>
                        <SelectTrigger className="h-9 text-xs rounded-xl">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          {route.map(k => (
                            <SelectItem key={k} value={k} className="text-xs">
                              {stationLabel(k)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-bold">عنوان یادداشت:</Label>
                      <Input
                        placeholder="مثال: کنترل کیفی لبه‌های PVC و بسته‌بندی"
                        value={managerTitle}
                        onChange={(e) => setManagerTitle(e.target.value)}
                        className="h-9 text-xs rounded-xl"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-bold">متن توضیحات / دستور به کارگران:</Label>
                    <Textarea
                      placeholder="متن یادداشت، تذکر کیفی یا دستور کار..."
                      rows={2}
                      value={managerNote}
                      onChange={(e) => setManagerNote(e.target.value)}
                      className="rounded-xl text-xs resize-none"
                    />
                  </div>

                  {/* آپلود عکس توسط مدیر */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-muted-foreground">الصاق تصاویر (اختیاری):</span>
                      <label className="cursor-pointer inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">
                        <Camera className="size-3.5" />
                        افزودن تصویر
                        <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                      </label>
                    </div>
                    {managerPhotos.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {managerPhotos.map((ph, idx) => (
                          <div key={idx} className="relative size-14 rounded-xl overflow-hidden border">
                            <img src={ph} alt="پیوست" className="size-full object-cover" />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setIsAddingNote(false)}
                      className="rounded-xl text-xs h-8"
                    >
                      انصراف
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => addNoteMut.mutate()}
                      disabled={!managerStation || addNoteMut.isPending}
                      className="rounded-xl text-xs font-bold h-8 gap-1.5 shadow-sm"
                    >
                      {addNoteMut.isPending && <Loader2 className="size-3 animate-spin" />}
                      ثبت نوت در پروژه
                    </Button>
                  </div>
                </Card>
              )}

              {/* لیست کارت‌های گزارش کارگران */}
              {stageUpdates.length === 0 ? (
                <Card className="p-8 text-center border-dashed rounded-2xl bg-card">
                  <MessageSquare className="size-10 text-muted-foreground/30 mx-auto mb-2" />
                  <p className="text-xs font-bold text-foreground">هنوز هیچ یادداشتی برای این پروژه ثبت نشده است</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    کارگران هنگام تایید هر مرحله در موبایل یا مدیر از طریق دکمه فوق می‌توانند نوت و عکس ثبت نمایند.
                  </p>
                </Card>
              ) : (
                <div className="space-y-3">
                  {stageUpdates.map((u: any) => {
                    return (
                      <div
                        key={u.id}
                        className="p-4 rounded-[12px] border border-black/[0.08] bg-white dark:border-white/[0.12] dark:bg-[#1c1c1e] space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div className="size-9 rounded-[10px] bg-[#007aff]/10 flex items-center justify-center text-[#007aff]">
                              <User className="size-4" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-[13px] text-[#1d1d1f] dark:text-white">
                                  {u.operatorName || "اپراتور کارگاه"}
                                </span>
                                <StationChip code={u.stationCode} size="sm" />
                              </div>
                              <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] font-mono">
                                {faDateTime(u.createdAt)}
                              </span>
                            </div>
                          </div>

                          <span className="text-[13px] font-semibold text-[#1d1d1f] dark:text-white">{u.title}</span>
                        </div>

                        {u.notes && (
                          <p className="text-xs text-foreground/90 leading-relaxed bg-muted/30 p-2.5 rounded-xl border border-border/40 select-text">
                            {u.notes}
                          </p>
                        )}

                        {/* عکس‌های گرفته شده توسط کارگر */}
                        {u.photos && u.photos.length > 0 && (
                          <div className="space-y-1">
                            <span className="text-[10px] font-bold text-muted-foreground">عکس‌های گرفته‌شده با دوربین موبایل:</span>
                            <div className="flex flex-wrap gap-2 pt-1">
                              {u.photos.map((ph: string, pIdx: number) => (
                                <button
                                  key={pIdx}
                                  type="button"
                                  onClick={() => setActivePreviewImage(ph)}
                                  className="group relative size-16 rounded-xl overflow-hidden border border-border/80 hover:ring-2 hover:ring-primary transition-all bg-black/5"
                                >
                                  <img src={ph} alt="عکس کارگاه" className="size-full object-cover group-hover:scale-105 transition-transform" />
                                  <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                    <Eye className="size-4 text-white" />
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            {/* ───────────────── تب ۲: آلبوم و گالری کلیه تصاویر پروژه ───────────────── */}
            <TabsContent value="photos" className="mt-4 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Camera className="size-4 text-primary" />
                    گالری جامع تصاویر پروژه ({toFa(allPhotos.length)} تصویر)
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    تمامی تصاویری که کارگران، مونتاژکاران و نصاب‌ها در خط تولید یا محل پروژه عکاسی کرده‌اند
                  </p>
                </div>
              </div>

              {allPhotos.length === 0 ? (
                <Card className="p-12 text-center border-dashed rounded-2xl bg-card">
                  <Camera className="size-12 text-muted-foreground/30 mx-auto mb-2" />
                  <p className="text-xs font-bold text-foreground">هنوز عکسی برای این پروژه بارگذاری نشده است</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    کارگران می‌توانند در پنل موبایل از هر مرحله عکس گرفته و پیوست نمایند.
                  </p>
                </Card>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {allPhotos.map((item, idx) => {
                    return (
                      <div
                        key={idx}
                        className="group relative rounded-[12px] overflow-hidden border border-black/[0.08] bg-white dark:border-white/[0.12] dark:bg-[#1c1c1e]"
                      >
                        <div
                          className="aspect-square relative cursor-pointer overflow-hidden bg-black/10"
                          onClick={() => setActivePreviewImage(item.url)}
                        >
                          <img
                            src={item.url}
                            alt={item.title}
                            className="size-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                            <Eye className="size-6 text-white" />
                          </div>
                        </div>

                        <div className="p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <StationChip code={item.station} size="sm" short />
                            <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] font-mono">{faDate(item.date)}</span>
                          </div>
                          <p className="text-[13px] font-semibold text-[#1d1d1f] dark:text-white truncate">{item.title}</p>
                          <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] truncate">ثبت: {item.operator}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            {/* ───────────────── تب ۳: کنترل مراحل و پیشرفت فیزیکی ───────────────── */}
            <TabsContent value="control" className="mt-4 space-y-4">
              <Card className="rounded-2xl border-border/80 p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                    <Sliders className="size-4 text-primary" />
                    تنظیمات پیشرفت فیزیکی و زمان‌بندی
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    تغییر دستی درصد تکمیل کار، تاریخ تحویل و تغییر مرحله توسط سرپرست کارگاه
                  </p>
                </div>

                <div className="space-y-3 p-4 rounded-2xl bg-muted/30 border border-border/60">
                  <div className="flex items-center justify-between text-xs">
                    <Label className="font-bold">درصد پیشرفت فیزیکی پروژه:</Label>
                    <span className="font-mono text-base font-black text-primary">{toFa(editProgress)}٪</span>
                  </div>

                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={editProgress}
                    onChange={(e) => setEditProgress(Number(e.target.value))}
                    className="w-full accent-primary h-2 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer"
                  />

                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="space-y-1">
                      <Label className="text-xs font-bold block mb-1">تاریخ تخمینی اتمام و نصب (شمسی):</Label>
                      <JalaliDateInput
                        value={editEstimatedDate}
                        onChange={(val) => setEditEstimatedDate(val || "")}
                      />
                    </div>

                    <div className="flex items-end">
                      <Button
                        onClick={() => updateProgressMut.mutate()}
                        disabled={updateProgressMut.isPending}
                        className="h-9 rounded-xl text-xs font-bold gap-1.5 w-full shadow-sm"
                      >
                        {updateProgressMut.isPending && <Loader2 className="size-3.5 animate-spin" />}
                        ذخیره درصد پیشرفت
                      </Button>
                    </div>
                  </div>
                </div>

                {/* نمای مسیر ایستگاه‌ها (فقط خواندنی — پیشرفت از تبلت ایستگاه و نقشه درختی ثبت می‌شود) */}
                <div className="space-y-3 rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-4 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[13px] font-semibold text-[#1d1d1f] dark:text-white">
                        مسیر ایستگاه‌های سفارش
                      </div>
                      <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5">
                        برای دقت آمار، تغییر مرحله فقط از طریق تحویل قطعات در تبلت ایستگاه یا نقشه درختی انجام می‌شود.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/wood-industry?tab=treemap&order=${encodeURIComponent(order.id)}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-[12px] bg-[#007aff] px-3 text-[12px] font-semibold text-white hover:bg-[#0066d6]"
                      >
                        <Route className="size-3.5" />
                        <span>باز کردن نقشه درختی</span>
                      </Link>
                      <Link
                        href={`/admin/wood-industry/station?order=${encodeURIComponent(order.code)}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[12px] font-semibold text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#1c1c1e] dark:text-white"
                      >
                        <span>تبلت ایستگاه</span>
                      </Link>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {route.length === 0 ? (
                      <span className="text-[12px] text-[#6e6e73]">مسیر ساخت ثبت نشده است.</span>
                    ) : (
                      route.map((k, idx) => {
                        const isCurrent =
                          normalizeWorkshopStationCode(order.currentStage) ===
                          normalizeWorkshopStationCode(k);
                        return (
                          <div
                            key={`${k}-${idx}`}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-[12px] p-1",
                              isCurrent && "ring-2 ring-[#007aff]",
                            )}
                          >
                            <StationChip code={k} size="md" />
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </Card>
            </TabsContent>

            {/* ───────────────── تب ۴: وضعیت مالی و قرارداد ───────────────── */}
            <TabsContent value="finance" className="mt-4 space-y-4">
              {contract ? (
                <div className="space-y-4">
                  {(() => {
                    const totalAmt = contract.totalAmount || 0;
                    const discountAmt = contract.discount || 0;
                    const paidAmt = contract.paidAmount ?? (contract as any).downPayment ?? 0;
                    const payableAmt = Math.max(0, totalAmt - discountAmt);
                    const balanceAmt = Math.max(0, payableAmt - paidAmt);
                    const paidPercentage = payableAmt > 0 ? Math.min(100, Math.round((paidAmt / payableAmt) * 100)) : 0;

                    return (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-right">
                          <div className="p-4 rounded-2xl bg-card border border-border/80 shadow-2xs flex flex-col justify-between">
                            <span className="text-xs text-muted-foreground font-semibold">مبلغ کل قرارداد</span>
                            <div className="mt-2 flex items-baseline justify-between">
                              <span className="text-lg font-black text-foreground font-mono">
                                {money(payableAmt)}
                              </span>
                              <span className="text-xs text-muted-foreground font-bold">تومان</span>
                            </div>
                            {discountAmt > 0 && (
                              <span className="text-[10px] text-muted-foreground mt-1 block">
                                تخفیف: {money(discountAmt)} تومان
                              </span>
                            )}
                          </div>

                          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 shadow-2xs flex flex-col justify-between">
                            <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                              مجموع پرداخت‌شده (پیش‌پرداخت و اقساط)
                            </span>
                            <div className="mt-2 flex items-baseline justify-between">
                              <span className="text-lg font-black text-emerald-700 dark:text-emerald-400 font-mono">
                                {money(paidAmt)}
                              </span>
                              <span className="text-xs text-emerald-800/80 dark:text-emerald-300 font-bold">تومان</span>
                            </div>
                            <span className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-1 block font-bold">
                              {toFa(paidPercentage)}٪ تسویه شده
                            </span>
                          </div>

                          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 shadow-2xs flex flex-col justify-between">
                            <span className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                              مانده تا تسویه نهایی
                            </span>
                            <div className="mt-2 flex items-baseline justify-between">
                              <span className="text-lg font-black text-amber-700 dark:text-amber-400 font-mono">
                                {money(balanceAmt)}
                              </span>
                              <span className="text-xs text-amber-800/80 dark:text-amber-300 font-bold">تومان</span>
                            </div>
                            <span className="text-[10px] text-amber-700 dark:text-amber-400 mt-1 block font-bold">
                              {balanceAmt === 0 ? "تسویه کامل پروژه" : "در انتظار وصول مراحل بعد"}
                            </span>
                          </div>
                        </div>

                        {/* دکمه چاپ و مشاهده قرارداد رسمی */}
                        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-muted/40 border border-border/70">
                          <div className="flex items-center gap-2.5">
                            <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                              <FileText className="size-5" />
                            </div>
                            <div>
                              <span className="text-xs font-black text-foreground block">
                                قرارداد رسمی شماره {contract.contractNumber}
                              </span>
                              <span className="text-[11px] text-muted-foreground mt-0.5 block">
                                نسخه چاپی حقوقی با سربرگ، شناسه ملی، جدول اقساط و امضای الکترونیک
                              </span>
                            </div>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => window.open(`/admin/print/contract/${order.id}?size=a4`, "_blank")}
                            className="gap-2 text-xs font-bold h-9 border-primary/40 text-primary hover:bg-primary/10 cursor-pointer shadow-2xs"
                          >
                            <Receipt className="size-4" />
                            چاپ قرارداد رسمی A4
                          </Button>
                        </div>
                      </>
                    );
                  })()}

                  {/* مراحل پرداخت و اقساط */}
                  {contract.milestones && contract.milestones.length > 0 && (
                    <Card className="rounded-2xl border-border/80 overflow-hidden shadow-2xs">
                      <CardHeader className="p-3.5 border-b border-border/80 bg-muted/30">
                        <CardTitle className="text-xs font-bold flex items-center gap-2">
                          <Receipt className="size-4 text-primary" />
                          مراحل و اقساط پرداخت قرارداد
                        </CardTitle>
                      </CardHeader>
                      <div className="divide-y divide-border/60 text-xs">
                        {contract.milestones.map((ms: any) => (
                          <div key={ms.id} className="p-3.5 flex items-center justify-between hover:bg-muted/30 transition-colors">
                            <div className="space-y-1 text-right">
                              <span className="font-bold text-foreground text-xs block">{ms.title}</span>
                              <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] block">
                                سررسید در مرحله: {ms.dueStage ? stationLabelFa(ms.dueStage) : "همزمان با عقد قرارداد"}
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-mono font-bold text-foreground text-sm">
                                {money(ms.amount)} تومان
                              </span>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[10px] font-bold px-2 py-0.5 rounded-lg",
                                  ms.status === "PAID"
                                    ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300"
                                    : "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300",
                                )}
                              >
                                {ms.status === "PAID" ? "تسویه شده" : "در انتظار پرداخت"}
                              </Badge>
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  )}
                </div>
              ) : (
                <Card className="p-12 text-center border-dashed rounded-2xl bg-card">
                  <Coins className="size-10 text-muted-foreground/30 mx-auto mb-2" />
                  <p className="text-xs font-bold text-foreground">قرارداد مالی مجزا برای این سفارش ثبت نشده است</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    هنوز قراردادی به این سفارش متصل نشده است.
                  </p>
                </Card>
              )}
            </TabsContent>

            {/* ───────────────── تب ۵: دوقلوی سه‌بعدی ۳D ───────────────── */}

          </Tabs>
        </div>

        {/* ───────────────────────── فوتر دیالوگ با دکمه‌های عملیاتی ───────────────────────── */}
        <div className="p-4 bg-muted/40 border-t border-border/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <Button
              onClick={() => onOpenSendToCustomer(order)}
              className="rounded-xl text-xs font-bold gap-1.5 h-9 bg-primary text-primary-foreground shadow-sm"
            >
              <Share2 className="size-3.5" />
              ارسال پیامک و لینک به مشتری
            </Button>
            {order.trackingToken && (
              <Button
                variant="outline"
                onClick={() => window.open(`/track/${order.trackingToken}`, "_blank")}
                className="rounded-xl text-xs font-bold gap-1.5 h-9"
              >
                <ExternalLink className="size-3.5" />
                مشاهده صفحه رهگیری زنده
              </Button>
            )}
          </div>

          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="rounded-xl text-xs font-bold h-9 px-5 gap-1.5"
          >
            <ArrowRight className="size-4" />
            بازگشت
          </Button>
        </div>
      </DialogContent>

      {/* لایت‌باکس بزرگنمایی عکس تمام صفحه */}
      <Dialog open={Boolean(activePreviewImage)} onOpenChange={() => setActivePreviewImage(null)}>
        <DialogContent className="w-[96vw] max-w-5xl p-4 bg-black/95 border-none shadow-2xl" dir="rtl">
          <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-2">
            <span className="text-xs text-white/70 font-medium">نمای بزرگنمایی تصویر مرحله کارگاهی</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setActivePreviewImage(null)}
              className="gap-1.5 text-xs text-white border-white/20 hover:bg-white/10"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
          </div>
          {activePreviewImage && (
            <div className="flex items-center justify-center p-2">
              <img
                src={activePreviewImage}
                alt="تصویر کارگاهی"
                className="max-h-[82vh] w-auto rounded-xl object-contain shadow-2xl"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}
