"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Image,
  Search,
  Check,
  X,
  RefreshCw,
  Eye,
  ChevronLeft,
  ChevronRight,
  BarChart3,
  Loader2,
  AlertTriangle,
  ExternalLink,
  ZoomIn,
  ImageOff,
  ShieldCheck,
  ShieldAlert,
  ShieldQuestion,
  Ban,
  Upload,
  Plus,
} from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { LoadingState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  getImageCandidates,
  getImageStats,
  approveCandidate,
  rejectCandidate,
  startImageSearch,
  bulkApproveImages,
  bulkRejectImages,
  searchAgain,
  uploadProductImage,
  apiUrl,
  type ImageCandidate,
  type CandidateFilter,
  type ImageStats,
} from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { useAuthStore } from "@/lib/auth-store";
import { ProductSearchSelect } from "@/components/product-search-select";
import type { Product } from "@/lib/types";
import { toFa, formatNumber } from "@/lib/format";

// ═══════════════════════════════════════════════════════════════
// Filter definitions
// ═══════════════════════════════════════════════════════════════

const STATUS_FILTERS: { value: CandidateFilter; label: string }[] = [
  { value: "ALL", label: "همه تصاویر" },
  { value: "PENDING", label: "در انتظار بررسی" },
  { value: "APPROVED", label: "تأیید شده" },
  { value: "REJECTED", label: "رد شده" },
];

// ═══════════════════════════════════════════════════════════════
// Stats Card
// ═══════════════════════════════════════════════════════════════

function StatCard({
  title,
  value,
  icon: Icon,
  loading,
  color,
}: {
  title: string;
  value: string | number;
  icon: React.ComponentType<{ className?: string }>;
  loading?: boolean;
  color?: string;
}) {
  return (
    <Card className="shadow-sm">
      <CardContent className="flex items-center gap-3 p-4">
        <div className={`rounded-xl p-2.5 ${color ?? "bg-primary/10 text-primary"}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{title}</p>
          {loading ? (
            <div className="mt-1 h-6 w-16 animate-pulse rounded bg-muted" />
          ) : (
            <p className="text-lg font-bold tabular-nums">{value}</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// ═══════════════════════════════════════════════════════════════
// Confidence Badge
// ═══════════════════════════════════════════════════════════════

function ConfidenceBadge({ score, level }: { score: number; level: string }) {
  const config = {
    HIGH: { icon: ShieldCheck, color: "bg-green-100 text-green-800", label: "بالا" },
    MEDIUM: { icon: ShieldQuestion, color: "bg-blue-100 text-blue-800", label: "متوسط" },
    LOW: { icon: ShieldAlert, color: "bg-orange-100 text-orange-800", label: "پایین" },
    NONE: { icon: Ban, color: "bg-red-100 text-red-800", label: "نامعتبر" },
  }[level] ?? { icon: Ban, color: "bg-gray-100", label: level };

  const Icon = config.icon;
  return (
    <Badge variant="secondary" className={`gap-1 ${config.color}`}>
      <Icon className="h-3 w-3" />
      {score}% — {config.label}
    </Badge>
  );
}

// ═══════════════════════════════════════════════════════════════
// Status Badge
// ═══════════════════════════════════════════════════════════════

function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { label: string; color: string }> = {
    PENDING: { label: "در انتظار", color: "bg-yellow-100 text-yellow-800" },
    PROCESSING: { label: "پردازش", color: "bg-blue-100 text-blue-800" },
    APPROVED: { label: "تأیید شده", color: "bg-emerald-100 text-emerald-800" },
    REJECTED: { label: "رد شده", color: "bg-red-100 text-red-800" },
    FAILED: { label: "خطا", color: "bg-gray-100 text-gray-800" },
  };
  const c = config[status] ?? { label: status, color: "bg-gray-100" };
  return <Badge variant="secondary" className={c.color}>{c.label}</Badge>;
}

// ═══════════════════════════════════════════════════════════════
// Image URL helper
// ═══════════════════════════════════════════════════════════════

function resolveImageRequest(path: string | null): { url: string; protected: boolean } | null {
  if (!path) return null;
  const normalized = path.replace(/\\/g, "/");
  // Protected staging / product-images file endpoint
  if (normalized.startsWith("/admin/product-images/file/")) {
    return { url: `${apiUrl()}${normalized}`, protected: true };
  }
  if (normalized.startsWith("/storage/staging/")) {
    return {
      url: `${apiUrl()}/admin/product-images/file/${normalized.slice(1)}`,
      protected: true,
    };
  }
  if (normalized.startsWith("storage/staging/") || normalized.startsWith("storage/")) {
    // Relative storage/... paths (e.g. storage/staging/...) go through protected endpoint
    if (normalized.startsWith("storage/products/")) {
      return { url: `${apiUrl()}/${normalized}`, protected: false };
    }
    return {
      url: `${apiUrl()}/admin/product-images/file/${normalized}`,
      protected: true,
    };
  }
  if (normalized.startsWith("product-images/")) {
    return {
      url: `${apiUrl()}/admin/product-images/file/storage/staging/${normalized}`,
      protected: true,
    };
  }
  // Public static file (/storage/products/...)
  if (normalized.startsWith("/storage/")) {
    return { url: `${apiUrl()}${normalized}`, protected: false };
  }
  return { url: normalized, protected: false };
}

function AuthPreviewImage({
  path,
  alt,
  className,
  fallbackClassName,
  onClick,
}: {
  path: string | null;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  onClick?: () => void;
}) {
  const token = useAuthStore((s) => s.token);
  const resolved = React.useMemo(() => resolveImageRequest(path), [path]);
  const [blobUrl, setBlobUrl] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    setFailed(false);
    if (!resolved || !resolved.protected) {
      setBlobUrl(null);
      return;
    }

    const controller = new AbortController();
    let createdUrl: string | null = null;

    fetch(resolved.url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        if (controller.signal.aborted) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        setFailed(true);
      });

    return () => {
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [resolved, token]);

  if (!resolved || failed) {
    return (
      <div
        className={
          fallbackClassName ??
          "flex items-center justify-center rounded-lg border border-dashed bg-muted/50"
        }
      >
        <ImageOff className="h-8 w-8 text-muted-foreground/40" />
      </div>
    );
  }

  const src = resolved.protected ? blobUrl : resolved.url;
  if (!src) {
    return (
      <div
        className={
          fallbackClassName ??
          "flex items-center justify-center rounded-lg border bg-muted/40 animate-pulse"
        }
      >
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground/50" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading="lazy"
      onClick={onClick}
      onError={() => setFailed(true)}
    />
  );
}

// ═══════════════════════════════════════════════════════════════
// Candidate Card
// ═══════════════════════════════════════════════════════════════

function CandidateCard({
  candidate,
  selected,
  onToggle,
  onApprove,
  onReject,
  onSearchAgain,
  onViewDetail,
  approving,
  rejecting,
}: {
  candidate: ImageCandidate;
  selected: boolean;
  onToggle: () => void;
  onApprove: () => void;
  onReject: () => void;
  onSearchAgain: () => void;
  onViewDetail: () => void;
  approving: boolean;
  rejecting: boolean;
}) {
  const hasOriginal = !!candidate.localPath;
  const hasProcessed = !!candidate.processedPath;
  const isPending = candidate.status === "PENDING";

  return (
    <Card className={`overflow-hidden shadow-sm transition-all ${selected ? "ring-2 ring-primary" : ""}`}>
      <div className="flex items-start gap-3 p-4">
        <Checkbox checked={selected} onCheckedChange={onToggle} />

        <div className="flex-1 min-w-0">
          {/* Product info */}
          <div className="mb-2">
            <h3 className="font-medium truncate">{candidate.product.name}</h3>
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground mt-1">
              {candidate.product.brand && <span>برند: {candidate.product.brand}</span>}
              {candidate.product.partNumber && <span>شماره فنی: {candidate.product.partNumber}</span>}
              <span>SKU: {toFa(candidate.product.sku)}</span>
            </div>
          </div>

          {/* Images */}
          <div className="flex gap-3 mb-3">
            {hasOriginal && (
              <div className="relative group">
                <AuthPreviewImage
                  path={candidate.localPath}
                  alt="Original"
                  className="h-28 w-28 object-contain rounded-lg border bg-white"
                  fallbackClassName="h-28 w-28 flex items-center justify-center rounded-lg border border-dashed bg-muted/50"
                />
                <span className="absolute bottom-1 right-1 text-[10px] bg-black/60 text-white px-1 rounded">
                  اصلی
                </span>
              </div>
            )}
            {hasProcessed && (
              <div className="relative group">
                <AuthPreviewImage
                  path={candidate.processedPath}
                  alt="Processed"
                  className="h-28 w-28 object-contain rounded-lg border bg-white"
                  fallbackClassName="h-28 w-28 flex items-center justify-center rounded-lg border border-dashed bg-muted/50"
                />
                <span className="absolute bottom-1 right-1 text-[10px] bg-black/60 text-white px-1 rounded">
                  پردازش‌شده
                </span>
              </div>
            )}
            {!hasOriginal && !hasProcessed && (
              <div className="h-28 w-28 flex items-center justify-center rounded-lg border border-dashed bg-muted/50">
                <ImageOff className="h-8 w-8 text-muted-foreground/40" />
              </div>
            )}
          </div>

          {/* Metadata */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <ConfidenceBadge score={candidate.confidenceScore} level={candidate.confidenceLevel} />
            <StatusBadge status={candidate.status} />
            {candidate.sourceDomain && (
              <Badge variant="outline" className="gap-1">
                <ExternalLink className="h-2.5 w-2.5" />
                {candidate.sourceDomain}
              </Badge>
            )}
          </div>

          {candidate.matchReason && (
            <p className="mt-1 text-xs text-muted-foreground line-clamp-1">
              {candidate.matchReason}
            </p>
          )}
        </div>
      </div>

      {/* Actions */}
      {isPending && (
        <div className="flex items-center gap-2 border-t px-4 py-2.5 bg-muted/30">
          <Button
            size="sm"
            className="gap-1 bg-green-600 hover:bg-green-700"
            onClick={onApprove}
            disabled={approving || rejecting}
          >
            {approving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            تأیید
          </Button>
          <Button
            size="sm"
            variant="destructive"
            className="gap-1"
            onClick={onReject}
            disabled={approving || rejecting}
          >
            {rejecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
            رد
          </Button>
          <Button size="sm" variant="outline" className="gap-1" onClick={onSearchAgain}>
            <RefreshCw className="h-3.5 w-3.5" />
            جستجوی دوباره
          </Button>
          <Button size="sm" variant="ghost" className="gap-1 ms-auto" onClick={onViewDetail}>
            <Eye className="h-3.5 w-3.5" />
            جزئیات
          </Button>
        </div>
      )}
    </Card>
  );
}

// ═══════════════════════════════════════════════════════════════
// Detail Dialog
// ═══════════════════════════════════════════════════════════════

function DetailDialog({
  candidate,
  open,
  onClose,
  onApprove,
  onReject,
  approving,
  rejecting,
}: {
  candidate: ImageCandidate | null;
  open: boolean;
  onClose: () => void;
  onApprove: () => void;
  onReject: () => void;
  approving: boolean;
  rejecting: boolean;
}) {
  const [zoomPath, setZoomPath] = React.useState<string | null>(null);
  if (!candidate) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle>{candidate.product.name}</DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Product Info */}
            <div className="space-y-3">
              <h4 className="font-medium text-sm text-muted-foreground">مشخصات محصول</h4>
              <div className="space-y-1.5 text-sm">
                <div><span className="text-muted-foreground">نام:</span> {candidate.product.name}</div>
                <div><span className="text-muted-foreground">برند:</span> {candidate.product.brand ?? "—"}</div>
                <div><span className="text-muted-foreground">شماره فنی:</span> {candidate.product.partNumber ?? "—"}</div>
                <div><span className="text-muted-foreground">SKU:</span> {toFa(candidate.product.sku)}</div>
                {candidate.product.vehicleModel && (
                  <div><span className="text-muted-foreground">خودرو:</span> {candidate.product.vehicleModel}</div>
                )}
              </div>

              <h4 className="font-medium text-sm text-muted-foreground mt-4">اطلاعات تصویر</h4>
              <div className="space-y-1.5 text-sm">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">اعتماد:</span>
                  <ConfidenceBadge score={candidate.confidenceScore} level={candidate.confidenceLevel} />
                </div>
                <div><span className="text-muted-foreground">منبع:</span> {candidate.sourceDomain ?? "—"}</div>
                <div><span className="text-muted-foreground">عبارت جستجو:</span> {candidate.searchQuery ?? "—"}</div>
                <div><span className="text-muted-foreground">ابعاد اصلی:</span> {candidate.originalWidth}×{candidate.originalHeight}</div>
                <div><span className="text-muted-foreground">حجم اصلی:</span> {candidate.originalSize ? `${Math.round(candidate.originalSize / 1024)} KB` : "—"}</div>
                {candidate.processedWidth && (
                  <div><span className="text-muted-foreground">ابعاد پردازش:</span> {candidate.processedWidth}×{candidate.processedHeight}</div>
                )}
                <div><span className="text-muted-foreground">بدون پس‌زمینه:</span> {candidate.backgroundRemoved ? "✅" : "❌"}</div>
                {candidate.matchReason && (
                  <div className="text-xs bg-muted p-2 rounded mt-2">{candidate.matchReason}</div>
                )}
              </div>
            </div>

            {/* Images */}
            <div className="space-y-4">
              <div>
                <h4 className="font-medium text-sm text-muted-foreground mb-2">تصویر اصلی</h4>
                {candidate.localPath ? (
                  <AuthPreviewImage
                    path={candidate.localPath}
                    alt="Original"
                    className="w-full rounded-lg border bg-white cursor-zoom-in"
                    fallbackClassName="h-48 flex items-center justify-center rounded-lg border border-dashed bg-muted/50"
                    onClick={() => setZoomPath(candidate.localPath)}
                  />
                ) : (
                  <div className="h-48 flex items-center justify-center rounded-lg border border-dashed bg-muted/50">
                    <ImageOff className="h-12 w-12 text-muted-foreground/30" />
                  </div>
                )}
              </div>
              <div>
                <h4 className="font-medium text-sm text-muted-foreground mb-2">تصویر پردازش‌شده</h4>
                {candidate.processedPath ? (
                  <AuthPreviewImage
                    path={candidate.processedPath}
                    alt="Processed"
                    className="w-full rounded-lg border bg-white cursor-zoom-in"
                    fallbackClassName="h-48 flex items-center justify-center rounded-lg border border-dashed bg-muted/50"
                    onClick={() => setZoomPath(candidate.processedPath)}
                  />
                ) : (
                  <div className="h-48 flex items-center justify-center rounded-lg border border-dashed bg-muted/50">
                    <ImageOff className="h-12 w-12 text-muted-foreground/30" />
                  </div>
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 mt-4">
            {candidate.status === "PENDING" && (
              <>
                <Button
                  className="gap-1 bg-green-600 hover:bg-green-700"
                  onClick={onApprove}
                  disabled={approving || rejecting}
                >
                  {approving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  تأیید و انتشار
                </Button>
                <Button
                  variant="destructive"
                  className="gap-1"
                  onClick={onReject}
                  disabled={approving || rejecting}
                >
                  {rejecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                  رد کردن
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Zoom Dialog */}
      {zoomPath && (
        <Dialog open onOpenChange={(v) => !v && setZoomPath(null)}>
          <DialogContent className="sm:max-w-[90vw] max-h-[90vh] p-2">
            <AuthPreviewImage
              path={zoomPath}
              alt="Zoomed"
              className="w-full h-full object-contain"
              fallbackClassName="h-64 flex items-center justify-center rounded-lg border border-dashed bg-muted/50"
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// Manual Upload Dialog
// ═══════════════════════════════════════════════════════════════

function ManualUploadDialog({
  open,
  onOpenChange,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded: (productId: string) => void;
}) {
  const [selectedProduct, setSelectedProduct] = React.useState<Product | null>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!open) {
      setSelectedProduct(null);
      setFile(null);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    }
  }, [open]);

  React.useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const uploadMut = useMutation({
    mutationFn: ({ productId, imageFile }: { productId: string; imageFile: File }) =>
      uploadProductImage(productId, imageFile),
    onSuccess: (_res, vars) => {
      toast.success("تصویر محصول با موفقیت آپلود و ثبت شد");
      onUploaded(vars.productId);
      onOpenChange(false);
    },
    onError: (e: unknown) => {
      toast.error(e instanceof ApiException ? e.message : "خطا در آپلود تصویر محصول");
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    if (!picked.type.startsWith("image/")) {
      toast.error("لطفاً یک فایل تصویری معتبر انتخاب کنید");
      e.target.value = "";
      return;
    }
    if (picked.size > 5 * 1024 * 1024) {
      toast.error("حداکثر حجم مجاز تصویر ۵ مگابایت است");
      e.target.value = "";
      return;
    }
    setFile(picked);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(picked);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle>آپلود دستی تصویر محصول</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">انتخاب کالا *</label>
            <ProductSearchSelect
              value={selectedProduct?.id}
              onChange={(p) => setSelectedProduct(p)}
              initialProduct={selectedProduct}
              placeholder="جستجو و انتخاب کالا..."
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">فایل تصویر *</label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
            />
            <div className="flex items-center gap-3 rounded-lg border border-dashed p-3">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="پیش‌نمایش"
                  className="h-16 w-16 rounded-md border object-cover shrink-0 bg-white"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border bg-muted text-muted-foreground">
                  <Image className="h-6 w-6" />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-xs"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadMut.isPending}
                >
                  <Upload className="size-3.5" />
                  {file ? "تغییر فایل" : "انتخاب تصویر"}
                </Button>
                <p className="truncate text-[11px] text-muted-foreground">
                  {file ? file.name : "حداکثر ۵ مگابایت (JPG, PNG, WebP)"}
                </p>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 mt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={uploadMut.isPending}
          >
            انصراف
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!selectedProduct || !file || uploadMut.isPending}
            onClick={() => {
              if (selectedProduct && file) {
                uploadMut.mutate({ productId: selectedProduct.id, imageFile: file });
              }
            }}
            className="gap-1.5"
          >
            {uploadMut.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Upload className="size-3.5" />
            )}
            آپلود و ثبت
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ═══════════════════════════════════════════════════════════════
// Main Page
// ═══════════════════════════════════════════════════════════════

export default function ProductImagesPage() {
  const qc = useQueryClient();
  const [filter, setFilter] = React.useState<CandidateFilter>("ALL");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [detailCandidate, setDetailCandidate] = React.useState<ImageCandidate | null>(null);
  const [uploadDialogOpen, setUploadDialogOpen] = React.useState(false);
  const [showStats, setShowStats] = React.useState(false);

  const LIMIT = 20;

  // Stats — polled faster while the background search queue still has work, so
  // the queue banner and the new candidates appear as the worker drains it.
  const stats = useQuery({
    queryKey: ["image-stats"],
    queryFn: getImageStats,
    refetchInterval: (q) => {
      const d = q.state.data;
      return d && (d.searchQueued > 0 || d.searchRunning > 0) ? 5000 : 30000;
    },
  });

  const queueActive = !!stats.data && (stats.data.searchQueued > 0 || stats.data.searchRunning > 0);

  // Candidates list
  const candidates = useQuery({
    queryKey: ["image-candidates", filter, search, page],
    queryFn: () =>
      getImageCandidates({
        page,
        limit: LIMIT,
        filter: filter !== "ALL" ? filter : undefined,
        search: search || undefined,
      }),
    refetchInterval: queueActive ? 10000 : false,
  });

  // Mutations
  const approveMut = useMutation({
    mutationFn: approveCandidate,
    onSuccess: () => {
      toast.success("تصویر تأیید و منتشر شد");
      qc.invalidateQueries({ queryKey: ["image-candidates"] });
      qc.invalidateQueries({ queryKey: ["image-stats"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "خطا در تأیید"),
  });

  const rejectMut = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => rejectCandidate(id, reason),
    onSuccess: () => {
      toast.success("تصویر رد شد");
      qc.invalidateQueries({ queryKey: ["image-candidates"] });
      qc.invalidateQueries({ queryKey: ["image-stats"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "خطا در رد"),
  });

  const searchMut = useMutation({
    mutationFn: startImageSearch,
    onSuccess: (r) => {
      // The search now runs in the background; the queue counters in the stats
      // header update as the worker drains it.
      if (r.queued === 0 && r.alreadyQueued > 0) {
        toast.info(`${r.alreadyQueued} محصول از قبل در صف جستجو هستند`);
      } else if (r.queued === 0) {
        toast.info("محصولی برای جستجو پیدا نشد");
      } else {
        toast.success(
          `${r.queued} محصول به صف جستجو اضافه شد — نتایج به‌تدریج نمایش داده می‌شوند`,
        );
      }
      qc.invalidateQueries({ queryKey: ["image-candidates"] });
      qc.invalidateQueries({ queryKey: ["image-stats"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "خطا در جستجو"),
  });

  const bulkApproveMut = useMutation({
    mutationFn: (ids: string[]) => bulkApproveImages(ids),
    onSuccess: (r) => {
      toast.success(`${r.approved} تصویر تأیید شد`);
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["image-candidates"] });
      qc.invalidateQueries({ queryKey: ["image-stats"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "خطا در تأیید گروهی"),
  });

  const bulkRejectMut = useMutation({
    mutationFn: (ids: string[]) => bulkRejectImages(ids),
    onSuccess: (r) => {
      toast.success(`${r.rejected} تصویر رد شد`);
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["image-candidates"] });
      qc.invalidateQueries({ queryKey: ["image-stats"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "خطا در رد گروهی"),
  });

  const searchAgainMut = useMutation({
    mutationFn: searchAgain,
    onSuccess: (r) => {
      toast.success(
        r.queued > 0
          ? "به صف جستجو اضافه شد — نتیجه به‌زودی نمایش داده می‌شود"
          : "این محصول از قبل در صف جستجو است",
      );
      qc.invalidateQueries({ queryKey: ["image-candidates"] });
      qc.invalidateQueries({ queryKey: ["image-stats"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "خطا"),
  });

  const data = candidates.data;
  const s = stats.data;
  const totalPages = data?.meta.lastPage ?? 1;

  const allSelected =
    data?.data && data.data.length > 0 && data.data.every((c) => selected.has(c.id));
  const highConfSelected =
    data?.data
      .filter((c) => selected.has(c.id))
      .filter((c) => c.confidenceLevel === "HIGH").length ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="تصاویر محصولات"
        description="جستجو، بررسی و تأیید تصاویر خودکار برای محصولات"
        icon={Image}
      />

      {/* نوار پیشرفت پوشش تصاویر */}
      {s && (
        <Card className="p-4 border shadow-xs bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2">
              <Image className="size-4 text-primary" />
              <span className="text-xs font-bold text-foreground">
                پوشش تصاویر محصولات: {toFa(s.progress)}٪
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span>کل محصولات: <b className="text-foreground font-mono">{toFa(s.totalProducts)}</b></span>
              <span>• بدون تصویر: <b className="text-amber-600 font-mono">{toFa(s.productsWithoutImages)}</b></span>
              <span>• در انتظار: <b className="text-blue-600 font-mono">{toFa(s.candidatesPending)}</b></span>
              <span>• تأیید شده: <b className="text-emerald-600 font-mono">{toFa(s.candidatesApproved)}</b></span>
            </div>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-all duration-300 rounded-full"
              style={{ width: `${Math.min(100, Math.max(0, s.progress))}%` }}
            />
          </div>
        </Card>
      )}

      {/* Background queue progress — visible only while the worker has work */}
      {s && (s.searchQueued > 0 || s.searchRunning > 0) && (
        <Card className="border-blue-200 bg-blue-50/60 p-3 dark:border-blue-900 dark:bg-blue-950/30">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span className="font-medium text-blue-900 dark:text-blue-200">
              جستجوی تصویر در حال اجرا در پس‌زمینه
            </span>
            <span className="text-blue-700 dark:text-blue-300">
              {toFa(s.searchQueued)} در صف
              {s.searchRunning > 0 ? ` • ${toFa(s.searchRunning)} در حال پردازش` : ""}
              {s.searchFailed > 0 ? ` • ${toFa(s.searchFailed)} ناموفق` : ""}
            </span>
          </div>
        </Card>
      )}

      {/* Search bar & Actions */}
      <Card className="p-3 border shadow-xs bg-card">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex-1 min-w-[200px]">
            <Input
              placeholder="جستجو بر اساس نام کالا یا SKU..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="h-9 text-xs"
            />
          </div>

          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs font-bold h-9"
            onClick={() => setUploadDialogOpen(true)}
          >
            <Upload className="size-3.5" />
            آپلود دستی تصویر
          </Button>

          <Button
            size="sm"
            className="gap-1.5 text-xs font-bold h-9"
            onClick={() => searchMut.mutate({ limit: 20 })}
            disabled={searchMut.isPending}
          >
            {searchMut.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Search className="size-3.5" />
            )}
            جستجوی خودکار تصویر (۲۰ کالا)
          </Button>
        </div>
      </Card>

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((f) => (
          <Button
            key={f.value}
            size="sm"
            variant={filter === f.value ? "default" : "outline"}
            onClick={() => { setFilter(f.value); setPage(1); }}
          >
            {f.label}
          </Button>
        ))}
      </div>

      {/* Bulk actions */}
      {selected.size > 0 && (
        <Card className="p-3 bg-primary/5 border-primary/20">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium">
              {toFa(selected.size)} انتخاب شده
              {highConfSelected > 0 && (
                <span className="text-green-600 ms-2">
                  ({toFa(highConfSelected)} با اعتماد بالا)
                </span>
              )}
            </span>
            <Button
              size="sm"
              className="gap-1 bg-green-600 hover:bg-green-700"
              disabled={highConfSelected === 0 || bulkApproveMut.isPending}
              onClick={() => {
                const ids = Array.from(selected).filter((id) => {
                  const c = data?.data.find((x) => x.id === id);
                  return c?.confidenceLevel === "HIGH";
                });
                bulkApproveMut.mutate(ids);
              }}
            >
              <Check className="h-3.5 w-3.5" />
              تأیید گروهی (فقط اعتماد بالا)
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="gap-1"
              disabled={bulkRejectMut.isPending}
              onClick={() => bulkRejectMut.mutate(Array.from(selected))}
            >
              <X className="h-3.5 w-3.5" />
              رد گروهی
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="ms-auto"
              onClick={() => setSelected(new Set())}
            >
              لغو انتخاب
            </Button>
          </div>
        </Card>
      )}

      {/* Candidates list */}
      {candidates.isLoading ? (
        <LoadingState />
      ) : candidates.isError ? (
        <ErrorState onRetry={() => candidates.refetch()} />
      ) : !data?.data.length ? (
        <div className="rounded-xl border border-dashed bg-card p-12 text-center">
          <ImageOff className="mx-auto h-12 w-12 text-muted-foreground/30" />
          <h3 className="mt-4 text-base font-bold text-muted-foreground">
            تصویری یافت نشد
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            با فیلتر «جستجوی خودکار» شروع کنید تا برای محصولات بدون تصویر کاندیدا جمع‌آوری شود.
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>
              {toFa(data.meta.total)} نتیجه — صفحه {toFa(page)} از {toFa(totalPages)}
            </span>
            <div className="flex items-center gap-1">
              <Checkbox
                checked={allSelected}
                onCheckedChange={() => {
                  if (allSelected) {
                    setSelected(new Set());
                  } else {
                    setSelected(new Set(data.data.map((c) => c.id)));
                  }
                }}
              />
              <span className="text-xs">انتخاب همه</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {data.data.map((c) => (
              <CandidateCard
                key={c.id}
                candidate={c}
                selected={selected.has(c.id)}
                onToggle={() => {
                  setSelected((prev) => {
                    const next = new Set(prev);
                    next.has(c.id) ? next.delete(c.id) : next.add(c.id);
                    return next;
                  });
                }}
                onApprove={() => approveMut.mutate(c.id)}
                onReject={() => rejectMut.mutate({ id: c.id })}
                onSearchAgain={() => searchAgainMut.mutate(c.id)}
                onViewDetail={() => setDetailCandidate(c)}
                approving={approveMut.isPending}
                rejecting={rejectMut.isPending}
              />
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              <span className="text-sm tabular-nums">
                {toFa(page)} / {toFa(totalPages)}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
            </div>
          )}
        </>
      )}

      {/* Detail dialog */}
      <DetailDialog
        candidate={detailCandidate}
        open={!!detailCandidate}
        onClose={() => setDetailCandidate(null)}
        onApprove={() => {
          if (detailCandidate) {
            approveMut.mutate(detailCandidate.id);
            setDetailCandidate(null);
          }
        }}
        onReject={() => {
          if (detailCandidate) {
            rejectMut.mutate({ id: detailCandidate.id });
            setDetailCandidate(null);
          }
        }}
        approving={approveMut.isPending}
        rejecting={rejectMut.isPending}
      />

      <ManualUploadDialog
        open={uploadDialogOpen}
        onOpenChange={setUploadDialogOpen}
        onUploaded={(productId) => {
          qc.invalidateQueries({ queryKey: ["image-candidates"] });
          qc.invalidateQueries({ queryKey: ["image-stats"] });
          qc.invalidateQueries({ queryKey: ["products"] });
          qc.invalidateQueries({ queryKey: ["product", productId] });
          qc.invalidateQueries({ queryKey: ["site-ready-products"] });
        }}
      />
    </div>
  );
}
