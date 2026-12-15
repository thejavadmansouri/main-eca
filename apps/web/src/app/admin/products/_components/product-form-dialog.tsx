"use client";

// فرم ایجاد/ویرایش محصول — طبق بخش ۶.۳ سند
// شامل تمام فیلدهای CreateProductDto با اعتبارسنجی zod
// عکس محصول از طریق صفحه جزئیات و endpoint جداگانه آپلود می‌شود
import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm, type ControllerRenderProps } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ImageIcon, Loader2 } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";

import {
  createProduct,
  uploadProductImage,
  updateProduct,
  getBrands,
  getCategories,
  getVehicleModels,
  getNextProductIdentifiers,
} from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { useToast } from "@/hooks/use-toast";
import type { Product, CreateProductDto, UpdateProductDto } from "@/lib/types";

import { unitLabel } from "@/lib/currency";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { MoneyInput } from "@/components/money-input";

function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function toIsoDateOnly(iso?: string | null): string | undefined {
  if (!iso) return undefined;
  return iso.slice(0, 10);
}
// عدد اختیاری — رشته خالی → undefined، در غیر این صورت عدد
const optionalNumber = z.preprocess(
  (v) => {
    if (v === "" || v === null || v === undefined) return undefined;
    if (typeof v === "number") return v;
    const n = Number(v);
    return Number.isNaN(n) ? undefined : n;
  },
  z.number().optional()
);

const productSchema = z.object({
  name: z.string().min(1, "نام محصول الزامی است"),
  sku: z.string().min(1, "کد SKU الزامی است"),
  internalBarcode: z.string().optional(),
  factoryBarcode: z.string().optional(),
  partNumber: z.string().optional(),
  description: z.string().optional(),
  unit: z.string().optional(),
  weight: optionalNumber,
  dimensions: z.string().optional(),
  material: z.string().optional(),
  color: z.string().optional(),
  thicknessMm: optionalNumber,
  attributesText: z.string().optional(),
  brandId: z.string().optional(),
  vehicleModelId: z.string().optional(),
  categoryId: z.string().min(1, "انتخاب دسته‌بندی محصول الزامی است"),
  supplierId: z.string().optional(),
  purchasePrice: optionalNumber,
  /** تاریخ اثر قیمت خرید — ISO YYYY-MM-DD */
  purchasePriceAt: z.string().optional(),
  salePrice: optionalNumber,
  wholesalePrice: optionalNumber,
  managerPrice: optionalNumber,
  compareAtPrice: optionalNumber,
  minStock: optionalNumber,
  isActive: z.boolean(),
  showOnline: z.boolean(),
});

function formatAttributesText(attrs?: Record<string, unknown> | null): string {
  if (!attrs || typeof attrs !== "object") return "";
  return Object.entries(attrs)
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "")
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join("\n");
}

function parseAttributesText(text?: string): Record<string, unknown> | undefined {
  const lines = (text ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return undefined;
  const out: Record<string, unknown> = {};
  for (const line of lines) {
    const idx = line.indexOf(":");
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (k && v) out[k] = v;
    } else {
      out[`ویژگی ${Object.keys(out).length + 1}`] = line;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

type FormValues = z.infer<typeof productSchema>;

function emptyToUndefined(v: string | undefined): string | undefined {
  if (v === undefined) return undefined;
  const t = v.trim();
  return t === "" ? undefined : t;
}

interface ProductFormDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  mode: "create" | "edit";
  initial?: Product;
  onSuccess?: (p: Product) => void;
}

export function ProductFormDialog({
  open,
  onOpenChange,
  mode,
  initial,
  onSuccess,
}: ProductFormDialogProps) {
  const isEdit = mode === "edit";
  const { toast } = useToast();
  const qc = useQueryClient();

  const identifiersQ = useQuery({
    queryKey: ["next-product-identifiers"],
    queryFn: getNextProductIdentifiers,
    enabled: open && !isEdit,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  // طبق بخش ۶.۴ — GET /brands (فقط هنگام باز بودن دیالوگ)
  const brandsQ = useQuery({
    queryKey: ["brands"],
    queryFn: () => getBrands(),
    enabled: open,
    staleTime: 60_000,
  });

  // طبق بخش ۶.۵ — GET /vehicle-models
  const modelsQ = useQuery({
    queryKey: ["vehicle-models"],
    queryFn: () => getVehicleModels(),
    enabled: open,
    staleTime: 60_000,
  });

  // دسته‌بندی‌های کالا — GET /categories
  const categoriesQ = useQuery({
    queryKey: ["categories"],
    queryFn: () => getCategories(),
    enabled: open,
    staleTime: 60_000,
  });
  const categories = categoriesQ.data ?? [];
  const defaultGeneralCategoryId = React.useMemo(() => {
    const general = categories.find((c) => c.name === "عمومی" || c.code === "GENERAL");
    return general?.id ?? categories[0]?.id ?? "";
  }, [categories]);

  const defaults: FormValues = React.useMemo(
    () => ({
      name: "",
      sku: "",
      internalBarcode: "",
      factoryBarcode: "",
      partNumber: "",
      description: "",
      unit: "",
      weight: undefined,
      dimensions: "",
      material: "",
      color: "",
      thicknessMm: undefined,
      attributesText: "",
      brandId: undefined,
      vehicleModelId: undefined,
      categoryId: "",
      supplierId: "",
      purchasePrice: undefined,
      purchasePriceAt: todayIsoDate(),
      salePrice: undefined,
      wholesalePrice: undefined,
      managerPrice: undefined,
      compareAtPrice: undefined,
      minStock: undefined,
      isActive: true,
      showOnline: false,
    }),
    []
  );

  // مقادیر اولیه برای حالت ویرایش — memoize تا reset اضافی رخ ندهد
  const editValues: FormValues = React.useMemo(() => {
    if (isEdit && initial) {
      const latestPrice = initial.prices?.[0] as
        | (NonNullable<Product["prices"]>[number] & { compareAtPrice?: number | null })
        | undefined;
      const factoryBc =
        initial.barcodes?.find((b) => b.type === "FACTORY")?.barcode ??
        initial.factoryBarcode ??
        "";
      return {
        name: initial.name ?? "",
        sku: initial.sku ?? "",
        internalBarcode: initial.internalBarcode ?? "",
        factoryBarcode: factoryBc,
        partNumber: initial.partNumber ?? "",
        description: initial.description ?? "",
        unit: initial.unit ?? "",
        weight: initial.weight ?? undefined,
        dimensions: initial.dimensions ?? "",
        material: initial.material ?? "",
        color: initial.color ?? "",
        thicknessMm: initial.thicknessMm ?? undefined,
        attributesText: formatAttributesText(initial.attributes),
        brandId: initial.brandId ?? undefined,
        vehicleModelId: initial.vehicleModelId ?? undefined,
        categoryId: initial.categoryId ?? "",
        supplierId: initial.supplierId ?? "",
        purchasePrice:
          latestPrice?.purchasePrice ?? initial.purchasePrice ?? undefined,
        purchasePriceAt:
          toIsoDateOnly(latestPrice?.purchasePriceAt) ??
          toIsoDateOnly(latestPrice?.createdAt) ??
          todayIsoDate(),
        salePrice: latestPrice?.salePrice ?? initial.salePrice ?? undefined,
        wholesalePrice:
          latestPrice?.wholesalePrice ?? initial.wholesalePrice ?? undefined,
        managerPrice:
          latestPrice?.managerPrice ?? initial.managerPrice ?? undefined,
        compareAtPrice:
          latestPrice?.compareAtPrice ?? initial.compareAtPrice ?? undefined,
        minStock: initial.minStock ?? undefined,
        isActive: initial.isActive ?? true,
        showOnline: initial.showOnline ?? false,
      };
    }
    return defaults;
  }, [isEdit, initial, defaults]);

  const form = useForm<
    z.input<typeof productSchema>,
    unknown,
    z.output<typeof productSchema>
  >({
    resolver: zodResolver(productSchema),
    defaultValues: defaults,
    mode: "onSubmit",
  });

  // ریست صریح فقط هنگام باز شدن دیالوگ یا تغییر محصول هدف
  React.useEffect(() => {
    if (!open) return;
    form.reset(editValues);
  }, [open, editValues, form]);

  // پر کردن شناسه‌های پیشنهادی بدون ریست کردن فیلدهایی که کاربر در حال تایپ است
  React.useEffect(() => {
    if (!open || isEdit || !identifiersQ.data) return;
    if (!form.getValues("sku") && identifiersQ.data.sku) {
      form.setValue("sku", identifiersQ.data.sku);
    }
    if (!form.getValues("internalBarcode") && identifiersQ.data.internalBarcode) {
      form.setValue("internalBarcode", identifiersQ.data.internalBarcode);
    }
  }, [open, isEdit, identifiersQ.data, form]);

  // پیش‌انتخاب دسته‌بندی «عمومی» بدون ریست کردن فرم
  React.useEffect(() => {
    if (!open || !defaultGeneralCategoryId) return;
    if (!form.getValues("categoryId")) {
      form.setValue("categoryId", defaultGeneralCategoryId);
    }
  }, [open, defaultGeneralCategoryId, form]);

  /*
   * عکس تا وقتی کالا شناسه نگرفته نمی‌تواند آپلود شود — اندپوینتش روی
   * `/uploads/product/:id/image` است. پس فایل اینجا نگه داشته می‌شود و بعد از
   * ساختِ موفقِ کالا فرستاده می‌شود.
   *
   * تا امروز اصلاً همین فیلد نبود: موقع ساختِ کالا هیچ راهی برای گذاشتنِ عکس
   * وجود نداشت و باید ذخیره می‌کردی، کالا را باز می‌کردی، و آنجا عکس می‌زدی.
   */
  const [imageFile, setImageFile] = React.useState<File | null>(null);
  const [imagePreview, setImagePreview] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) {
      setImageFile(null);
      setImagePreview(null);
    }
  }, [open]);

  const pickImage = (file: File | null) => {
    setImageFile(file);
    setImagePreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return file ? URL.createObjectURL(file) : null;
    });
  };

  /**
   * عکس را می‌فرستد و دیالوگ را می‌بندد.
   *
   * اگر آپلود شکست بخورد، کالا **ساخته شده باقی می‌ماند** — و همین به کاربر
   * گفته می‌شود. بستنِ بی‌صدا یعنی او فکر می‌کند عکس رفته.
   */
  const finish = async (p: Product) => {
    if (imageFile) {
      try {
        await uploadProductImage(p.id, imageFile);
      } catch (e) {
        toast({
          title: "کالا ساخته شد ولی عکس آپلود نشد",
          description:
            e instanceof ApiException ? e.message : "از صفحه‌ی کالا دوباره تلاش کنید",
          variant: "destructive",
        });
      }
    }
    qc.invalidateQueries({ queryKey: ["products"] });
    if (p.id) qc.invalidateQueries({ queryKey: ["product", p.id] });
    onOpenChange(false);
    onSuccess?.(p);
  };

  // طبق بخش ۶.۳ — POST /products
  const createM = useMutation({
    mutationFn: (dto: CreateProductDto) => createProduct(dto),
    onSuccess: (p) => {
      toast({ title: "محصول ایجاد شد", description: p.name });
      void finish(p);
    },
    onError: (e) => {
      toast({
        title: "خطا در ایجاد محصول",
        description: e instanceof ApiException ? e.message : "خطای غیرمنتظره",
        variant: "destructive",
      });
    },
  });

  // طبق بخش ۶.۳ — PATCH /products/:id
  const updateM = useMutation({
    mutationFn: (dto: UpdateProductDto) =>
      updateProduct((initial as Product).id, dto),
    onSuccess: (p) => {
      toast({ title: "محصول به‌روزرسانی شد", description: p.name });
      void finish(p);
    },
    onError: (e) => {
      toast({
        title: "خطا در به‌روزرسانی",
        description: e instanceof ApiException ? e.message : "خطای غیرمنتظره",
        variant: "destructive",
      });
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    const dto: CreateProductDto = {
      name: values.name.trim(),
      sku: values.sku.trim(),
      internalBarcode: emptyToUndefined(values.internalBarcode),
      factoryBarcode: emptyToUndefined(values.factoryBarcode),
      partNumber: emptyToUndefined(values.partNumber),
      description: emptyToUndefined(values.description),
      unit: emptyToUndefined(values.unit),
      weight: values.weight ?? undefined,
      dimensions: emptyToUndefined(values.dimensions),
      material: emptyToUndefined(values.material),
      color: emptyToUndefined(values.color),
      thicknessMm: values.thicknessMm ?? undefined,
      attributes: parseAttributesText(values.attributesText),
      brandId: values.brandId || undefined,
      vehicleModelId: values.vehicleModelId || undefined,
      categoryId: values.categoryId.trim(),
      supplierId: emptyToUndefined(values.supplierId),
      purchasePrice: values.purchasePrice ?? undefined,
      purchasePriceAt:
        values.purchasePrice != null
          ? values.purchasePriceAt || todayIsoDate()
          : undefined,
      salePrice: values.salePrice ?? undefined,
      wholesalePrice: values.wholesalePrice ?? undefined,
      managerPrice: values.managerPrice ?? undefined,
      compareAtPrice: values.compareAtPrice ?? undefined,
      minStock: values.minStock ?? undefined,
      isActive: values.isActive,
      showOnline: values.showOnline,
    };
    if (isEdit) {
      updateM.mutate(dto);
    } else {
      createM.mutate(dto);
    }
  });

  const loading = createM.isPending || updateM.isPending;

  // کمک‌کننده برای فیلدهای عددی — رشته خالی → undefined، در غیر این صورت عدد.
  // فیلد از نوع ورودی فرم است (z.input) که مقادیر عددی در آن قبل از preprocess
  // به‌صورت unknown‌اند؛ پس همان نوع را می‌پذیریم نه خروجی نهایی.
  type FormInput = z.input<typeof productSchema>;
  const numberFieldProps = (
    field: ControllerRenderProps<FormInput, keyof FormInput>
  ) => ({
    type: "number" as const,
    value: (field.value as number | undefined) ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const v = e.target.value;
      field.onChange(v === "" ? undefined : Number(v));
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="border-b p-6 pb-4">
          <DialogTitle>{isEdit ? "ویرایش محصول" : "محصول جدید"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "اطلاعات محصول را ویرایش کنید و سپس ذخیره را بزنید."
              : "فرم زیر را برای ایجاد محصول جدید پر کنید."}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={onSubmit}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <div className="min-h-0 flex-1 overflow-y-auto scroll-thin px-6 py-5">
              {/* عکس — بین ۳۳ هزار قطعه‌ی شبیه هم، سریع‌ترین راه تشخیص. */}
              <div className="mb-4 flex items-center gap-4 rounded-lg border p-3">
                <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                  {imagePreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={imagePreview}
                      alt=""
                      className="size-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="size-7 text-muted-foreground" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <Input
                    type="file"
                    accept="image/*"
                    onChange={(e) => pickImage(e.target.files?.[0] ?? null)}
                    className="cursor-pointer"
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    اختیاری — بعد از ثبت کالا آپلود می‌شود. حداکثر ۵ مگابایت.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* نام محصول */}
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>
                        نام محصول <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder="مثلاً: ورق MDF مغز سبز ۶ میل، چسب چوب یا لولا آرام‌بند"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* SKU */}
                <FormField
                  control={form.control}
                  name="sku"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        کد SKU <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder="در حال دریافت کد…"
                          disabled={!isEdit && identifiersQ.isLoading}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* کد فنی / شناسه رفرنس */}
                <FormField
                  control={form.control}
                  name="partNumber"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>کد رفرنس / شناسه فنی</FormLabel>
                      <FormControl>
                        <Input dir="ltr" className="font-mono text-left" placeholder="REF-1001" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* بارکد داخلی */}
                <FormField
                  control={form.control}
                  name="internalBarcode"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>بارکد داخلی</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="در حال دریافت بارکد…"
                          inputMode="numeric"
                          disabled={!isEdit && identifiersQ.isLoading}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* بارکد کارخانه */}
                <FormField
                  control={form.control}
                  name="factoryBarcode"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>بارکد کارخانه</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="OEM-BARCODE"
                          inputMode="numeric"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* برند */}
                <FormField
                  control={form.control}
                  name="brandId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>برند</FormLabel>
                      <Select
                        dir="rtl"
                        value={field.value ?? ""}
                        onValueChange={(v) =>
                          field.onChange(v === "__none" ? "" : v)
                        }
                      >
                        <FormControl>
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="انتخاب برند" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="__none">— بدون برند —</SelectItem>
                          {brandsQ.isLoading ? (
                            <SelectItem value="__loading" disabled>
                              در حال بارگذاری...
                            </SelectItem>
                          ) : null}
                          {brandsQ.data?.map((b) => (
                            <SelectItem key={b.id} value={b.id}>
                              {b.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* دسته‌بندی کالا (الزامی، پیش‌فرض عمومی) */}
                <FormField
                  control={form.control}
                  name="categoryId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        دسته‌بندی محصول <span className="text-destructive">*</span>
                      </FormLabel>
                      <Select
                        dir="rtl"
                        value={field.value || defaultGeneralCategoryId}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger className="text-xs">
                            <SelectValue placeholder="انتخاب دسته‌بندی (پیش‌فرض: عمومی)..." />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {categories.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name} {c.code ? `(${c.code})` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* تامین‌کننده (متن خام) */}
                <FormField
                  control={form.control}
                  name="supplierId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>شناسه تامین‌کننده</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="اختیاری — شناسه تامین‌کننده"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* واحد */}
                <FormField
                  control={form.control}
                  name="unit"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>واحد شمارش</FormLabel>
                      <FormControl>
                        <Input placeholder="عدد / جعبه / متر" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* وزن */}
                <FormField
                  control={form.control}
                  name="weight"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>وزن (کیلوگرم)</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="0.5"
                          step="0.01"
                          min="0"
                          {...numberFieldProps(field)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* حداقل موجودی */}
                <FormField
                  control={form.control}
                  name="minStock"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>حداقل موجودی</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="10"
                          min="0"
                          {...numberFieldProps(field)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* مشخصات فنی تخصصی (ورق، چوب، رنگ، چسب و یراق) */}
                <div className="sm:col-span-2 rounded-lg border bg-muted/25 p-3.5 space-y-3">
                  <div className="text-xs font-bold text-foreground">
                    مشخصات فنی کالا (ابعاد، ضخامت، جنس و رنگ)
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <FormField
                      control={form.control}
                      name="dimensions"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>ابعاد</FormLabel>
                          <FormControl>
                            <Input placeholder="مثلاً: 244×122 سانتی‌متر" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="thicknessMm"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>ضخامت (میلی‌متر)</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="مثلاً: 6 یا 16"
                              step="0.1"
                              min="0"
                              {...numberFieldProps(field)}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="material"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>جنس / متریال</FormLabel>
                          <FormControl>
                            <Input placeholder="مثلاً: MDF مغز سبز ضد رطوبت / چسب پلی‌اورتان" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="color"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>رنگ / کد رنگ</FormLabel>
                          <FormControl>
                            <Input placeholder="مثلاً: سفید صابونی / سبز خام" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="attributesText"
                      render={({ field }) => (
                        <FormItem className="sm:col-span-2">
                          <FormLabel>سایر ویژگی‌های فنی (هر سطر به شکل کلید: مقدار)</FormLabel>
                          <FormControl>
                            <Textarea
                              rows={2}
                              placeholder={"نوع مغز: سبز ضد رطوبت\nروکش: ملامینه مات"}
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                </div>

                {/* قیمت خرید + تاریخ اثر */}
                <FormField
                  control={form.control}
                  name="purchasePrice"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>قیمت خرید ({unitLabel()})</FormLabel>
                      <FormControl>
                        <MoneyInput
                          placeholder="0"
                          value={typeof field.value === "number" ? field.value : 0}
                          onChange={(v) => field.onChange(v > 0 ? v : undefined)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="purchasePriceAt"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>تاریخ قیمت خرید</FormLabel>
                      <FormControl>
                        <JalaliDateInput
                          value={field.value ?? ""}
                          onChange={field.onChange}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* قیمت فروش */}
                <FormField
                  control={form.control}
                  name="salePrice"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>قیمت فروش ({unitLabel()})</FormLabel>
                      <FormControl>
                        <MoneyInput
                          placeholder="0"
                          value={typeof field.value === "number" ? field.value : 0}
                          onChange={(v) => field.onChange(v > 0 ? v : undefined)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* قیمت مدیر — عددِ آزادِ مدیر (چانه‌زنی/مشتری خاص) */}
                <FormField
                  control={form.control}
                  name="managerPrice"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>قیمت مدیر ({unitLabel()})</FormLabel>
                      <FormControl>
                        <MoneyInput
                          placeholder="0"
                          value={typeof field.value === "number" ? field.value : 0}
                          onChange={(v) => field.onChange(v > 0 ? v : undefined)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* قیمت عمده */}
                <FormField
                  control={form.control}
                  name="wholesalePrice"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>قیمت عمده‌فروشی ({unitLabel()})</FormLabel>
                      <FormControl>
                        <MoneyInput
                          placeholder="0"
                          value={typeof field.value === "number" ? field.value : 0}
                          onChange={(v) => field.onChange(v > 0 ? v : undefined)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/*
                  قیمتِ پیش از تخفیف.

                  درصدِ تخفیف عمداً فیلد جدا نیست: از تقسیمِ همین دو حساب
                  می‌شود، پس هیچ‌وقت با قیمت ناهماهنگ نمی‌شود. خالی یا کمتر از
                  قیمت فروش یعنی «تخفیفی در کار نیست» و سایت چیزی نشان نمی‌دهد.
                */}
                <FormField
                  control={form.control}
                  name="compareAtPrice"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        قیمت پیش از تخفیف ({unitLabel()})
                      </FormLabel>
                      <FormControl>
                        <MoneyInput
                          placeholder="بدون تخفیف"
                          value={typeof field.value === "number" ? field.value : 0}
                          onChange={(v) => field.onChange(v > 0 ? v : undefined)}
                        />
                      </FormControl>
                      <p className="text-xs text-muted-foreground">
                        روی سایت خط‌خورده کنار قیمت فعلی می‌نشیند. باید از قیمت
                        فروش بیشتر باشد.
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* توضیحات */}
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>توضیحات</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="توضیحات اختیاری درباره محصول..."
                          rows={3}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <Separator className="sm:col-span-2" />

                {/* وضعیت فعال */}
                <FormField
                  control={form.control}
                  name="isActive"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <div className="flex items-center justify-between rounded-lg border p-3">
                        <div className="space-y-0.5">
                          <Label htmlFor="isActive-switch">
                            محصول فعال است
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            محصولات غیرفعال در جستجو و فروش نمایش داده نمی‌شوند.
                          </p>
                        </div>
                        <FormControl>
                          <Switch
                            id="isActive-switch"
                            checked={field.value}
                            onCheckedChange={field.onChange}
                          />
                        </FormControl>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/*
                  نمایش در سایت.

                  عمداً جدا از «فعال» است: کالای فعال یعنی در مغازه فروختنی،
                  کالای آنلاین یعنی روی اینترنت دیده می‌شود. اکثر کالاها اولی
                  هستند و دومی نیستند — ۳۳ هزار قلمِ بی‌عکس فروشگاه اینترنتی
                  نمی‌سازد.
                */}
                <FormField
                  control={form.control}
                  name="showOnline"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <div className="flex items-center justify-between rounded-lg border p-3">
                        <div className="space-y-0.5">
                          <Label htmlFor="showOnline-switch">
                            نمایش در سایت
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            روی فروشگاه اینترنتی دیده شود. کالای بدون قیمت فروش
                            حتی با روشن‌بودن این گزینه نمایش داده نمی‌شود.
                          </p>
                        </div>
                        <FormControl>
                          <Switch
                            id="showOnline-switch"
                            checked={field.value}
                            onCheckedChange={field.onChange}
                          />
                        </FormControl>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            <DialogFooter className="border-t p-4 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={loading}
              >
                انصراف
              </Button>
              <Button type="submit" disabled={loading}>
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                {isEdit ? "ذخیره تغییرات" : "ایجاد محصول"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
