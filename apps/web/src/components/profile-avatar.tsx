"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Camera, Loader2, Trash2, Upload } from "lucide-react";

import { getAssetImageUrl } from "@/lib/api";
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

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_AVATAR_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_AVATAR_EXT_RE = /\.(jpe?g|png|webp)$/i;

/**
 * اعتبارسنجی سمت کلاینت پیش از آپلود عکس پروفایل (JPG / PNG / WebP، حداکثر ۵ مگابایت).
 */
export function validateAvatarFile(file: File): string | null {
  if (!file) return "فایلی انتخاب نشد";
  const mime = (file.type || "").toLowerCase();
  const mimeOk = mime ? ALLOWED_AVATAR_MIME.has(mime) : ALLOWED_AVATAR_EXT_RE.test(file.name);
  const extOk = !mime || ALLOWED_AVATAR_EXT_RE.test(file.name) || ALLOWED_AVATAR_MIME.has(mime);
  if (!mimeOk || !extOk) {
    return "فقط فرمت‌های JPG، PNG یا WebP مجاز است";
  }
  if (file.size <= 0) {
    return "فایل انتخاب‌شده خالی است";
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return "حجم عکس پروفایل نباید بیشتر از ۵ مگابایت باشد";
  }
  return null;
}

export interface ProfileAvatarProps {
  assetId?: string | null;
  previewUrl?: string | null;
  name?: string | null;
  initials?: string;
  variant?: "thumb" | "full";
  className?: string;
  fallbackClassName?: string;
  imgClassName?: string;
}

/**
 * نمایشگر یکپارچهٔ عکس پروفایل با دریافت احرازشده (JWT blob) و fallback حروف اول نام.
 */
export function ProfileAvatar({
  assetId,
  previewUrl,
  name,
  initials,
  variant = "thumb",
  className,
  fallbackClassName,
  imgClassName,
}: ProfileAvatarProps) {
  const [imgError, setImgError] = React.useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [assetId, previewUrl]);

  const { data: blobUrl } = useQuery({
    queryKey: ["asset-image", assetId, variant],
    queryFn: () => getAssetImageUrl(assetId!, variant),
    enabled: !!assetId && !previewUrl,
    staleTime: Infinity,
    retry: 1,
  });

  const resolvedSrc = previewUrl || blobUrl || null;
  const fallbackText =
    (initials && initials.trim()) ||
    (name && name.trim().charAt(0)) ||
    "؟";

  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/15 text-primary font-bold select-none",
        className,
      )}
    >
      {resolvedSrc && !imgError ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolvedSrc}
          alt={name || "عکس پروفایل"}
          onError={() => setImgError(true)}
          className={cn("size-full object-cover", imgClassName)}
        />
      ) : (
        <span className={cn("leading-none", fallbackClassName)}>
          {fallbackText}
        </span>
      )}
    </div>
  );
}

export interface ProfileAvatarDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  name?: string | null;
  initials?: string;
  assetId?: string | null;
  onUpload: (file: File) => Promise<void>;
  onDelete: () => Promise<void>;
  isPending?: boolean;
  canEdit?: boolean;
}

/**
 * مودال مشاهده، بارگذاری و حذف عکس پروفایل (برای چت، پروفایل کاربری و پرونده کارگزینی).
 */
export function ProfileAvatarDialog({
  open,
  onOpenChange,
  title,
  subtitle,
  name,
  initials,
  assetId,
  onUpload,
  onDelete,
  isPending = false,
  canEdit = true,
}: ProfileAvatarDialogProps) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) setErrorMsg(null);
  }, [open]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const validationError = validateAvatarFile(file);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setErrorMsg(null);
    try {
      await onUpload(file);
    } catch (err: any) {
      setErrorMsg(err?.message || "بارگذاری عکس پروفایل ناموفق بود");
    }
  };

  const handleDelete = async () => {
    setErrorMsg(null);
    try {
      await onDelete();
    } catch (err: any) {
      setErrorMsg(err?.message || "حذف عکس پروفایل ناموفق بود");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm" dir="rtl">
        <DialogHeader className="text-right">
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <Camera className="size-4 text-primary" />
            {title}
          </DialogTitle>
          {subtitle && (
            <DialogDescription className="text-xs">{subtitle}</DialogDescription>
          )}
        </DialogHeader>

        <div className="flex flex-col items-center gap-4 py-3">
          <ProfileAvatar
            assetId={assetId}
            name={name}
            initials={initials}
            variant="full"
            className="size-28 rounded-2xl border-2 border-primary/25 shadow-sm"
            fallbackClassName="text-3xl font-black"
          />

          {canEdit && (
            <>
              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                data-testid="profile-avatar-file-input"
                onChange={handleFileChange}
              />

              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => inputRef.current?.click()}
                  disabled={isPending}
                  className="gap-1.5 text-xs font-bold"
                >
                  {isPending ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Upload className="size-3.5" />
                  )}
                  {assetId ? "تغییر عکس" : "انتخاب عکس"}
                </Button>

                {assetId && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleDelete}
                    disabled={isPending}
                    className="gap-1.5 text-xs font-bold text-destructive border-destructive/30 hover:bg-destructive/10"
                  >
                    <Trash2 className="size-3.5" />
                    حذف عکس
                  </Button>
                )}
              </div>

              <p className="text-[11px] text-muted-foreground text-center">
                JPG، PNG یا WebP — حداکثر ۵ مگابایت
              </p>
            </>
          )}

          {errorMsg && (
            <p className="text-xs font-medium text-destructive text-center">
              {errorMsg}
            </p>
          )}
        </div>

        <DialogFooter className="sm:justify-start">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            بستن
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
