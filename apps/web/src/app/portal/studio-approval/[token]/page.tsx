"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  PenTool,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiUrl } from "@/lib/api";

interface PublicApprovalData {
  draftId: string;
  projectTitle: string;
  customerName?: string | null;
  revision: number;
  approvalStatus: string;
  expiresAt?: string | null;
  clientApprovedName?: string | null;
  clientApprovedAt?: string | null;
  clientNote?: string | null;
  managerApprovedAt?: string | null;
  summary?: {
    rowCount: number;
    totalQuantity: number;
    totalAreaSqm: number;
    materials: Array<{
      materialType: string;
      thicknessMm: number;
      pieceCount: number;
      areaSqm: number;
    }>;
    dfmStatus: "OK" | "WARNING" | "BLOCKED";
    dfmIssuesFa: Array<{ severity: string; messageFa: string }>;
    rowsPreview: Array<{
      studioRowId: string;
      label: string;
      category: string;
      widthMm: number;
      heightMm: number;
      thicknessMm: number;
      quantity: number;
      finish?: string;
      colorRal?: string;
      designNameFa?: string;
    }>;
  } | null;
}

function DoorThumbnailSvg({
  widthMm,
  heightMm,
  designNameFa,
  colorRal,
}: {
  widthMm: number;
  heightMm: number;
  designNameFa?: string;
  colorRal?: string;
}) {
  const maxDim = Math.max(widthMm || 400, heightMm || 720, 1);
  const scale = 68 / maxDim;
  const w = Math.max(18, Math.round((widthMm || 400) * scale));
  const h = Math.max(18, Math.round((heightMm || 720) * scale));
  const ox = Math.round((80 - w) / 2);
  const oy = Math.round((80 - h) / 2);
  const isFrame =
    Boolean(designNameFa) &&
    (designNameFa!.includes("قاب") || designNameFa!.includes("شیکر"));
  const isFluted = Boolean(designNameFa) && designNameFa!.includes("شیار");

  return (
    <svg viewBox="0 0 80 80" className="size-16 shrink-0 rounded border border-slate-200 bg-slate-50">
      <rect
        x={ox}
        y={oy}
        width={w}
        height={h}
        rx={1}
        fill={colorRal?.includes("7016") ? "#4b5563" : colorRal?.includes("9005") ? "#1f2937" : "#f1efe9"}
        stroke="#475569"
        strokeWidth="1.4"
      />
      {isFrame && w > 24 && h > 24 && (
        <rect
          x={ox + 5}
          y={oy + 5}
          width={w - 10}
          height={h - 10}
          fill="none"
          stroke="#64748b"
          strokeWidth="1"
        />
      )}
      {isFluted &&
        Array.from({ length: 5 }).map((_, i) => {
          const lx = ox + ((i + 1) * w) / 6;
          return (
            <line
              key={i}
              x1={lx}
              y1={oy + 3}
              x2={lx}
              y2={oy + h - 3}
              stroke="#94a3b8"
              strokeWidth="0.8"
            />
          );
        })}
    </svg>
  );
}

export default function PublicStudioApprovalPage() {
  const params = useParams<{ token: string }>();
  const token = String(params?.token ?? "");

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [data, setData] = React.useState<PublicApprovalData | null>(null);

  const [signerName, setSignerName] = React.useState("");
  const [note, setNote] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = React.useState(false);
  const [hasDrawn, setHasDrawn] = React.useState(false);

  const loadApproval = React.useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiUrl()}/wood-industry/public/draft-approval/${encodeURIComponent(token)}`,
      );
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.message || "لینک تأیید معتبر نیست یا منقضی شده است.");
      }
      setData(json as PublicApprovalData);
      if (json?.customerName && !signerName) {
        setSignerName(String(json.customerName));
      }
    } catch (err: any) {
      setError(err?.message || "خطا در دریافت اطلاعات طرح");
    } finally {
      setLoading(false);
    }
  }, [token, signerName]);

  React.useEffect(() => {
    if (!token) return;
    let active = true;
    fetch(`${apiUrl()}/wood-industry/public/draft-approval/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(json?.message || "لینک تأیید معتبر نیست یا منقضی شده است.");
        }
        return json as PublicApprovalData;
      })
      .then((json) => {
        if (!active) return;
        setData(json);
        setError(null);
        if (json?.customerName) {
          setSignerName((prev) => prev || String(json.customerName));
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : "خطا در دریافت اطلاعات طرح";
        setError(msg);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const clearCanvas = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    setHasDrawn(false);
  };

  const getPos = (e: MouseEvent | TouchEvent, canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect();
    const sx = canvas.width / Math.max(rect.width, 1);
    const sy = canvas.height / Math.max(rect.height, 1);
    if ("touches" in e) {
      const t = e.touches[0] || e.changedTouches[0];
      return { x: ((t?.clientX ?? 0) - rect.left) * sx, y: ((t?.clientY ?? 0) - rect.top) * sy };
    }
    return { x: (e.clientX - rect.left) * sx, y: (e.clientY - rect.top) * sy };
  };

  const startDraw = (e: React.MouseEvent | React.TouchEvent) => {
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const p = getPos(e.nativeEvent, c);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    setIsDrawing(true);
    setHasDrawn(true);
  };

  const moveDraw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return;
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const p = getPos(e.nativeEvent, c);
    ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.stroke();
  };

  const endDraw = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
  };

  const submitDecision = async (decision: "approve" | "changes") => {
    if (!signerName.trim()) {
      toast.error("لطفاً نام و نام خانوادگی خود را وارد کنید.");
      return;
    }
    if (decision === "approve" && !hasDrawn) {
      toast.error("لطفاً امضای خود را داخل کادر رسم کنید.");
      return;
    }
    if (decision === "changes" && !note.trim()) {
      toast.error("لطفاً توضیحات اصلاح مورد نیاز را بنویسید.");
      return;
    }
    setSubmitting(true);
    try {
      const signature =
        decision === "approve" && canvasRef.current
          ? canvasRef.current.toDataURL("image/png")
          : undefined;
      const res = await fetch(
        `${apiUrl()}/wood-industry/public/draft-approval/${encodeURIComponent(token)}/respond`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            name: signerName.trim(),
            ...(signature ? { signature } : {}),
            ...(note.trim() ? { note: note.trim() } : {}),
          }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.message || "خطا در ثبت پاسخ");
      }
      toast.success(
        decision === "approve"
          ? "تأیید و امضای شما با موفقیت ثبت شد."
          : "درخواست اصلاح برای طراح ارسال شد.",
      );
      await loadApproval();
    } catch (err: any) {
      toast.error(err?.message || "خطا در ثبت تصمیم");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div dir="rtl" className="mx-auto max-w-3xl p-6 text-center text-sm text-slate-500">
        در حال بارگذاری مشخصات طرح...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div dir="rtl" className="mx-auto max-w-xl p-6">
        <Card className="border-rose-300 bg-rose-50 p-5 text-center text-sm text-rose-700">
          {error || "طرح مورد نظر یافت نشد."}
        </Card>
      </div>
    );
  }

  const alreadyLocked =
    data.approvalStatus === "CLIENT_APPROVED" || data.approvalStatus === "MANAGER_APPROVED";

  return (
    <div dir="rtl" className="mx-auto max-w-4xl space-y-5 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-5 shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sky-700">
            <Sparkles className="size-5" />
            <span className="text-xs font-semibold">پیش‌نمایش و تأیید طرح استودیو کاردو</span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">{data.projectTitle}</h1>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
            {data.customerName && <span>کارفرما: {data.customerName}</span>}
            <span>نسخه طرح: {data.revision}</span>
          </div>
        </div>
        <div>
          {alreadyLocked ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
              <CheckCircle2 className="size-4" />
              <span>
                {data.approvalStatus === "MANAGER_APPROVED"
                  ? "تأیید نهایی مدیر"
                  : "تأییدشده توسط کارفرما"}
              </span>
            </span>
          ) : data.approvalStatus === "CHANGES_REQUESTED" ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-800">
              درخواست اصلاح ثبت شده
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
              در انتظار بررسی و تأیید شما
            </span>
          )}
        </div>
      </header>

      {data.summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Card className="p-4">
            <div className="text-xs text-slate-500">تعداد کل قطعات</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {data.summary.totalQuantity} عدد
            </div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-slate-500">متراژ کل</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {data.summary.totalAreaSqm} m²
            </div>
          </Card>
          <Card className="col-span-2 p-4 sm:col-span-1">
            <div className="text-xs text-slate-500">تعداد ردیف‌های طراحی</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {data.summary.rowCount} ردیف
            </div>
          </Card>
        </div>
      )}

      {data.summary?.dfmIssuesFa && data.summary.dfmIssuesFa.length > 0 && (
        <Card className="border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
          <div className="mb-1.5 flex items-center gap-1.5 font-bold">
            <AlertTriangle className="size-4" />
            <span>نکات فنی بررسی‌شدنی:</span>
          </div>
          <ul className="list-disc space-y-1 pr-5">
            {data.summary.dfmIssuesFa.map((iss, idx) => (
              <li key={idx}>{iss.messageFa}</li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="border-b bg-slate-50 px-4 py-3 text-sm font-bold text-slate-800">
          مشخصات درب‌ها، کشوها و نماها
        </div>
        <div className="divide-y">
          {(data.summary?.rowsPreview ?? []).map((row) => (
            <div
              key={row.studioRowId}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex items-center gap-3">
                <DoorThumbnailSvg
                  widthMm={row.widthMm}
                  heightMm={row.heightMm}
                  designNameFa={row.designNameFa}
                  colorRal={row.colorRal}
                />
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-slate-900">{row.label}</div>
                  <div className="text-xs text-slate-500">
                    {row.designNameFa || "طرح استاندارد"}
                    {row.finish ? ` · پوشش: ${row.finish}` : ""}
                    {row.colorRal ? ` · رنگ: ${row.colorRal}` : ""}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span dir="ltr" className="font-mono font-semibold text-slate-700">
                  {row.widthMm} × {row.heightMm} × {row.thicknessMm} mm
                </span>
                <span className="rounded-md bg-slate-100 px-2.5 py-1 font-bold text-slate-900">
                  {row.quantity} عدد
                </span>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {alreadyLocked ? (
        <Card className="border-emerald-300 bg-emerald-50 p-5 text-sm text-emerald-900">
          <div className="flex items-center gap-2 font-bold">
            <ShieldCheck className="size-5 text-emerald-700" />
            <span>این طرح توسط {data.clientApprovedName || "کارفرما/مدیر"} تأیید و قفل شده است.</span>
          </div>
          {data.clientNote && <p className="mt-2 text-xs">یادداشت ثبت‌شده: {data.clientNote}</p>}
        </Card>
      ) : (
        <Card className="space-y-4 p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <PenTool className="size-4 text-sky-600" />
            <span>ثبت تأیید یا درخواست اصلاح</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                نام و نام خانوادگی تاییدکننده
              </label>
              <Input
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                placeholder="نام کامل کارفرما"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                یادداشت / توضیحات اصلاح (اختیاری برای تأیید، الزامی برای اصلاح)
              </label>
              <Textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="مثلاً: رنگ سفید عالیه، فقط درب سینک دوقاب بشه..."
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
              <span>امضای دیجیتال (برای تأیید نهایی)</span>
              <button
                type="button"
                onClick={clearCanvas}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900"
              >
                <RotateCcw className="size-3" />
                <span>پاک‌کردن امضا</span>
              </button>
            </div>
            <canvas
              ref={canvasRef}
              width={560}
              height={160}
              onMouseDown={startDraw}
              onMouseMove={moveDraw}
              onMouseUp={endDraw}
              onMouseLeave={endDraw}
              onTouchStart={startDraw}
              onTouchMove={moveDraw}
              onTouchEnd={endDraw}
              className="h-36 w-full cursor-crosshair rounded-xl border border-dashed border-slate-400 bg-white touch-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => void submitDecision("changes")}
            >
              درخواست اصلاح
            </Button>
            <Button
              type="button"
              disabled={submitting}
              onClick={() => void submitDecision("approve")}
              className="bg-emerald-600 text-white hover:bg-emerald-500"
            >
              تأیید طرح و ثبت امضا
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
