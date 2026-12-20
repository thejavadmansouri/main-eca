"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  PackagePlus,
  PackageMinus,
  SlidersHorizontal,
  Barcode,
  CheckCircle2,
  Building2,
  Warehouse,
  Layers,
  Tag,
} from "lucide-react";

import {
  getLocations,
  getWarehouses,
  getCategories,
  stockIn,
  stockOut,
  adjustStock,
  resolveForSale,
  scanProduct,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import type { InventoryOperationDto, Product } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";
import { toFa } from "@/lib/format";
import {
  parseStrictIntegerInput,
  parseStrictOptionalNonNegativeNumber,
} from "./inventory-number-input";
import { ProductSearchSelect } from "@/components/product-search-select";
import { LoadingState, ErrorState } from "@/components/states";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

interface Props {
  prefilledProductId?: string;
  prefilledProductName?: string;
  prefilledWarehouseId?: string;
  canManage?: boolean;
}

export function WmsQuickOperations({
  prefilledProductId,
  prefilledProductName,
  prefilledWarehouseId,
  canManage = true,
}: Props) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const hasRole = useAuthStore((s) => s.hasRole);

  const canIn = canManage && hasRole("ADMIN", "MANAGER", "STAFF");
  const canOut = hasRole("ADMIN", "MANAGER", "SALES");
  const canAdjust = hasRole("ADMIN", "MANAGER");
  const canResolveSale = hasRole("ADMIN", "MANAGER", "SALES");

  const allowedOps = React.useMemo(() => {
    const ops: Array<"in" | "out" | "adjust"> = [];
    if (canIn) ops.push("in");
    if (canOut) ops.push("out");
    if (canAdjust) ops.push("adjust");
    return ops;
  }, [canIn, canOut, canAdjust]);

  const [activeOp, setActiveOp] = React.useState<"in" | "out" | "adjust">(
    canIn ? "in" : canOut ? "out" : "adjust",
  );

  React.useEffect(() => {
    if (allowedOps.length > 0 && !allowedOps.includes(activeOp)) {
      setActiveOp(allowedOps[0]);
    }
  }, [allowedOps, activeOp]);

  // انبار انتخاب‌شده از کارت‌های خطی + محافظت در برابر پاسخ دیررس
  const [selectedWarehouseId, setSelectedWarehouseId] = React.useState<string>(
    prefilledWarehouseId || "",
  );
  const warehouseSelectionSeqRef = React.useRef(0);

  // فرم‌های ورودی
  const [productId, setProductId] = React.useState<string>(
    prefilledProductId || "",
  );
  const [productName, setProductName] = React.useState<string>(
    prefilledProductName || "",
  );
  const [categoryId, setCategoryId] = React.useState<string>("");
  const [locationId, setLocationId] = React.useState<string>("");
  const [quantity, setQuantity] = React.useState<string>("");
  const [unitPrice, setUnitPrice] = React.useState<string>("");
  const [withoutPrice, setWithoutPrice] = React.useState<boolean>(false);
  const [note, setNote] = React.useState<string>("");

  // بارکدخوان سریع
  const [barcodeInput, setBarcodeInput] = React.useState<string>("");
  const [barcodeScanning, setBarcodeScanning] = React.useState(false);

  const warehousesQ = useQuery({
    queryKey: ["warehouses"],
    queryFn: () => getWarehouses(),
  });

  const locationsQ = useQuery({
    queryKey: ["locations", "all"],
    queryFn: () => getLocations(),
  });

  const categoriesQ = useQuery({
    queryKey: ["categories"],
    queryFn: () => getCategories(),
  });

  const warehouses = warehousesQ.data ?? [];
  const allLocations = locationsQ.data ?? [];
  const categories = categoriesQ.data ?? [];

  const defaultGeneralCategoryId = React.useMemo(() => {
    const general = categories.find((c) => c.name === "عمومی" || c.code === "GENERAL");
    return general?.id ?? categories[0]?.id ?? "";
  }, [categories]);

  // انتخاب پیش‌فرض اولین انبار فقط زمانی که کاربر هنوز انتخابی نکرده است
  React.useEffect(() => {
    if (prefilledWarehouseId && warehouseSelectionSeqRef.current === 0) {
      setSelectedWarehouseId(prefilledWarehouseId);
    } else if (
      !selectedWarehouseId &&
      warehouseSelectionSeqRef.current === 0 &&
      warehouses.length > 0
    ) {
      setSelectedWarehouseId(warehouses[0].id);
    }
  }, [prefilledWarehouseId, selectedWarehouseId, warehouses]);

  // موقعیت‌های فیلترشده بر اساس انبار انتخاب‌شده
  const warehouseLocations = React.useMemo(() => {
    if (!selectedWarehouseId) return allLocations;
    return allLocations.filter((l) => l.warehouseId === selectedWarehouseId);
  }, [allLocations, selectedWarehouseId]);

  // اگر موقعیت فعلی متعلق به انبار انتخاب‌شده نباشد، اولین موقعیت آن انبار را انتخاب کن
  React.useEffect(() => {
    if (warehouseLocations.length === 0) {
      setLocationId("");
      return;
    }
    if (!warehouseLocations.some((l) => l.id === locationId)) {
      setLocationId(warehouseLocations[0].id);
    }
  }, [warehouseLocations, locationId]);

  // پیش‌انتخاب دسته‌بندی پیش‌فرض «عمومی» هنگام ورود به انبار
  React.useEffect(() => {
    if (!categoryId && defaultGeneralCategoryId) {
      setCategoryId(defaultGeneralCategoryId);
    }
  }, [categoryId, defaultGeneralCategoryId]);

  React.useEffect(() => {
    if (prefilledProductId) {
      setProductId(prefilledProductId);
      setProductName(prefilledProductName || "");
    }
  }, [prefilledProductId, prefilledProductName]);

  const resetFields = () => {
    setProductId("");
    setProductName("");
    setCategoryId(defaultGeneralCategoryId);
    setQuantity("");
    setUnitPrice("");
    setWithoutPrice(false);
    setNote("");
  };

  const handleSelectWarehouseCard = (whId: string) => {
    warehouseSelectionSeqRef.current += 1;
    setSelectedWarehouseId(whId);
    const matching = allLocations.filter((l) => l.warehouseId === whId);
    setLocationId(matching[0]?.id ?? "");
  };

  const applySelectedProduct = (p: Product | null) => {
    setProductId(p?.id || "");
    setProductName(p?.name || "");
    setUnitPrice("");
    if (p) {
      setCategoryId(p.categoryId || defaultGeneralCategoryId);
    } else {
      setCategoryId(defaultGeneralCategoryId);
    }
  };

  // اسکن سریع بارکد
  const handleBarcodeLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const code = barcodeInput.trim();
    if (!code) return;

    const seqAtStart = warehouseSelectionSeqRef.current;
    setBarcodeScanning(true);
    try {
      if (canResolveSale) {
        const resolved = await resolveForSale(code);
        if (resolved?.product) {
          setProductId(resolved.product.id);
          setProductName(resolved.product.name);
          setCategoryId(
            (resolved.product as { categoryId?: string | null }).categoryId ||
              defaultGeneralCategoryId,
          );
          setUnitPrice(
            activeOp === "out" && resolved.product.salePrice != null
              ? String(resolved.product.salePrice)
              : "",
          );
          if (
            warehouseSelectionSeqRef.current === seqAtStart &&
            resolved.stock &&
            resolved.stock.length > 0
          ) {
            const firstLoc = allLocations.find(
              (l) => l.id === resolved.stock[0].locationId,
            );
            if (firstLoc?.warehouseId) {
              setSelectedWarehouseId(firstLoc.warehouseId);
            }
            setLocationId(resolved.stock[0].locationId);
          }
          toast({
            title: "بارکد شناسایی شد",
            description: `کالا: ${resolved.product.name} (موجودی فعلی: ${toFa(
              resolved.onHand,
            )})`,
          });
          setBarcodeInput("");
        }
      } else {
        const scanned = (await scanProduct(code)) as {
          product?: { id: string; name: string; categoryId?: string | null };
          stocks?: Array<{ locationId: string; quantity: number }>;
        } | null;
        if (scanned?.product) {
          setProductId(scanned.product.id);
          setProductName(scanned.product.name);
          setCategoryId(scanned.product.categoryId || defaultGeneralCategoryId);
          setUnitPrice("");
          const stocks = scanned.stocks ?? [];
          const preferred = stocks.find((s) => s.quantity > 0) ?? stocks[0];
          if (
            warehouseSelectionSeqRef.current === seqAtStart &&
            preferred?.locationId
          ) {
            const loc = allLocations.find((l) => l.id === preferred.locationId);
            if (loc?.warehouseId) setSelectedWarehouseId(loc.warehouseId);
            setLocationId(preferred.locationId);
          }
          const onHand = stocks.reduce((sum, s) => sum + (s.quantity ?? 0), 0);
          toast({
            title: "بارکد شناسایی شد",
            description: `کالا: ${scanned.product.name} (موجودی فعلی: ${toFa(
              onHand,
            )})`,
          });
          setBarcodeInput("");
        }
      }
    } catch (err: any) {
      toast({
        title: "کالا پیدا نشد",
        description:
          err?.message || "هیچ کالایی با این بارکد یا کد فنی در سیستم یافت نشد.",
        variant: "destructive",
      });
    } finally {
      setBarcodeScanning(false);
    }
  };

  // میوتیشن ورود به انبار
  const inMut = useMutation({
    mutationFn: (dto: InventoryOperationDto) => stockIn(dto),
    onSuccess: () => {
      toast({
        title: "موجودی انبار ثبت شد",
        description: `تعداد ${toFa(quantity)} واحد به موجودی انبار و کاردکس کالا اضافه شد.`,
      });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      queryClient.invalidateQueries({ queryKey: ["kardex"] });
      resetFields();
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت موجودی",
        description: err?.message || "خطا در ثبت عملیات ورود.",
        variant: "destructive",
      });
    },
  });

  // میوتیشن خروج از انبار
  const outMut = useMutation({
    mutationFn: (dto: InventoryOperationDto) => stockOut(dto),
    onSuccess: () => {
      toast({
        title: "خروج از انبار ثبت شد",
        description: `تعداد ${toFa(quantity)} واحد از انبار کسر شد.`,
      });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      queryClient.invalidateQueries({ queryKey: ["kardex"] });
      resetFields();
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت خروج",
        description: err?.message || "موجودی کافی نیست یا موقعیت نامعتبر است.",
        variant: "destructive",
      });
    },
  });

  // میوتیشن تعدیل
  const adjustMut = useMutation({
    mutationFn: (dto: {
      productId: string;
      locationId: string;
      targetQuantity: number;
      note?: string;
    }) => adjustStock(dto),
    onSuccess: () => {
      toast({
        title: "تعدیل موجودی ثبت شد",
        description: `موجودی کالا به ${toFa(quantity)} اصلاح شد.`,
      });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      queryClient.invalidateQueries({ queryKey: ["kardex"] });
      resetFields();
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت تعدیل",
        description: err?.message || "امکان ثبت تعدیل وجود ندارد.",
        variant: "destructive",
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId) {
      toast({ title: "انتخاب کالا الزامی است", variant: "destructive" });
      return;
    }
    if (!locationId) {
      toast({
        title: "انتخاب انبار و موقعیت قفسه الزامی است",
        variant: "destructive",
      });
      return;
    }

    const parsedQty = parseStrictIntegerInput(quantity, {
      allowZero: activeOp === "adjust",
    });
    if (!parsedQty.ok) {
      toast({
        title: parsedQty.message,
        variant: "destructive",
      });
      return;
    }
    const qtyNum = parsedQty.value;

    if (activeOp === "in" && canIn) {
      if (categories.length > 0 && !categoryId) {
        toast({
          title: "انتخاب دسته‌بندی کالا الزامی است",
          description: "لطفاً دسته‌بندی کالا را مشخص کنید.",
          variant: "destructive",
        });
        return;
      }

      const payload: Record<string, unknown> = {
        productId,
        locationId,
        quantity: qtyNum,
        withoutPrice,
        categoryId: categoryId || undefined,
        note: note || "ورودی انبار / ثبت موجودی انبار",
      };
      if (!withoutPrice && unitPrice.trim()) {
        const parsedPrice = parseStrictOptionalNonNegativeNumber(unitPrice);
        if (!parsedPrice.ok) {
          toast({ title: parsedPrice.message, variant: "destructive" });
          return;
        }
        payload.unitPrice = parsedPrice.value;
      }

      inMut.mutate(payload as unknown as InventoryOperationDto);
    } else if (activeOp === "out" && canOut) {
      const parsedPrice = parseStrictOptionalNonNegativeNumber(unitPrice);
      if (!parsedPrice.ok) {
        toast({ title: parsedPrice.message, variant: "destructive" });
        return;
      }
      outMut.mutate({
        productId,
        locationId,
        quantity: qtyNum,
        unitPrice: parsedPrice.value,
        note: note || "خروج سریع از انبار",
      });
    } else if (activeOp === "adjust" && canAdjust) {
      adjustMut.mutate({
        productId,
        locationId,
        targetQuantity: qtyNum,
        note: note || "تعدیل و انبارگردانی",
      });
    } else {
      toast({ title: "شما مجوز انجام این عملیات را ندارید", variant: "destructive" });
    }
  };

  const isPending = inMut.isPending || outMut.isPending || adjustMut.isPending;
  const activeWarehouse = warehouses.find((w) => w.id === selectedWarehouseId);

  return (
    <div className="space-y-6">
      {/* نوار انتخاب خطی و بصری انبارها */}
      <Card className="border-border/60 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" />
                انتخاب انبار برای ورودی انبار / ثبت موجودی انبار
              </CardTitle>
              <CardDescription className="mt-1">
                روی کارت هر انبار کلیک کنید تا قفسه‌های آن باز شود و ورود مستقیم موجودی (با قیمت یا بدون قیمت) انجام دهید.
              </CardDescription>
            </div>
            <Link href="/admin/warehouses/builder">
              <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs">
                <Layers className="h-3.5 w-3.5" />
                قفسه‌بندی و جانمایی انبار
              </Button>
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          {warehousesQ.isLoading ? (
            <LoadingState label="در حال بارگذاری لیست انبارها..." className="py-6" />
          ) : warehousesQ.isError ? (
            <ErrorState
              error={warehousesQ.error}
              message="خطا در دریافت لیست انبارها."
              onRetry={() => warehousesQ.refetch()}
              className="py-6"
            />
          ) : warehouses.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed p-4 text-xs text-muted-foreground">
              <span>هنوز انباری تعریف نشده است.</span>
              <Link href="/admin/warehouses/builder">
                <Button size="sm" variant="outline">تعریف انبار و قفسه‌بندی</Button>
              </Link>
            </div>
          ) : (
            <div className="flex items-stretch gap-3 overflow-x-auto pb-1">
              {warehouses.map((wh) => {
                const isSelected = wh.id === selectedWarehouseId;
                const locCount = allLocations.filter((l) => l.warehouseId === wh.id).length;
                return (
                  <button
                    key={wh.id}
                    type="button"
                    onClick={() => handleSelectWarehouseCard(wh.id)}
                    className={`group flex min-w-[200px] shrink-0 flex-col justify-between rounded-xl border p-3.5 text-start transition-all cursor-pointer ${
                      isSelected
                        ? "border-primary bg-primary/10 ring-2 ring-primary/25 shadow-xs"
                        : "border-border bg-card hover:border-primary/50 hover:bg-muted/30"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-foreground">
                        <Warehouse className={`h-4 w-4 ${isSelected ? "text-primary" : "text-muted-foreground"}`} />
                        {wh.name}
                      </span>
                      <Badge variant={isSelected ? "default" : "outline"} className="font-mono text-[10px]">
                        {wh.code}
                      </Badge>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{toFa(locCount || wh.locationCount || 0)} موقعیت / قفسه</span>
                      {isSelected ? (
                        <span className="font-bold text-primary">انتخاب‌شده</span>
                      ) : (
                        <span className="opacity-0 group-hover:opacity-100 transition-opacity text-primary">انتخاب</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* نوار اسکنر سریع بارکد */}
      <Card className="border-primary/30 bg-primary/5 shadow-sm">
        <CardContent className="pt-5">
          <form
            onSubmit={handleBarcodeLookup}
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <div className="flex items-center gap-2 text-primary font-bold text-sm min-w-[140px]">
              <Barcode className="h-5 w-5" />
              <span>اسکنر بارکدخوان:</span>
            </div>
            <div className="relative flex-1">
              <Input
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="بارکد کالا، شماره فنی یا کد SKU را اسکن یا تایپ کنید..."
                className="bg-card font-mono text-base"
              />
            </div>
            <Button
              type="submit"
              disabled={barcodeScanning || !barcodeInput.trim()}
              className="h-10 px-5"
            >
              {barcodeScanning ? "در حال جستجو..." : "شناسایی کالا"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* فرم عملیات مستقیم انبار */}
      <Card className="border-border/60 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-bold">
                ورودی انبار / ثبت موجودی انبار و عملیات مستقیم
              </CardTitle>
              <CardDescription className="mt-1">
                {activeWarehouse
                  ? `ثبت مستقیم در انبار «${activeWarehouse.name}» — موجودی انبار و کاردکس کالا به‌صورت همزمان به‌روزرسانی می‌شوند.`
                  : "کالا، قفسه و دسته‌بندی را انتخاب کنید تا موجودی انبار و کاردکس همزمان به‌روزرسانی شوند."}
              </CardDescription>
            </div>
            {activeWarehouse ? (
              <Badge variant="secondary" className="gap-1.5 text-xs">
                <Warehouse className="h-3.5 w-3.5 text-primary" />
                انبار فعال: {activeWarehouse.name}
              </Badge>
            ) : null}
          </div>
        </CardHeader>

        <CardContent>
          <Tabs
            value={activeOp}
            onValueChange={(v) => {
              const next = v as typeof activeOp;
              if (allowedOps.includes(next)) {
                setActiveOp(next);
                setUnitPrice("");
              }
            }}
            dir="rtl"
            className="w-full"
          >
            <TabsList
              className={`grid w-full max-w-2xl mb-6 h-11 p-1 bg-muted/80 rounded-xl border border-border/70 gap-1 shadow-2xs ${
                allowedOps.length === 3
                  ? "grid-cols-3"
                  : allowedOps.length === 2
                    ? "grid-cols-2"
                    : "grid-cols-1"
              }`}
            >
              {canIn && (
                <TabsTrigger value="in" className="gap-2 rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all text-xs sm:text-sm font-medium">
                  <PackagePlus className="h-4 w-4 text-emerald-600" />
                  ورودی انبار / ثبت موجودی انبار
                </TabsTrigger>
              )}
              {canOut && (
                <TabsTrigger value="out" className="gap-2 rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all text-xs sm:text-sm font-medium">
                  <PackageMinus className="h-4 w-4 text-rose-600" />
                  خروج از انبار
                </TabsTrigger>
              )}
              {canAdjust && (
                <TabsTrigger value="adjust" className="gap-2 rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all text-xs sm:text-sm font-medium">
                  <SlidersHorizontal className="h-4 w-4 text-amber-600" />
                  تعدیل و انبارگردانی
                </TabsTrigger>
              )}
            </TabsList>

            <form onSubmit={handleSubmit} className="space-y-4 max-w-2xl">
              {/* کالا */}
              <div className="space-y-2">
                <Label>کالای مورد نظر <span className="text-destructive">*</span></Label>
                <ProductSearchSelect
                  value={productId}
                  onChange={applySelectedProduct}
                  placeholder="جستجو و انتخاب کالا..."
                />
                {productName && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground mt-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>کالای انتخاب‌شده: <strong>{productName}</strong></span>
                  </div>
                )}
              </div>

              {/* دسته‌بندی الزامی برای ورودی انبار */}
              {activeOp === "in" && (
                <div className="space-y-2">
                  <Label htmlFor="op-category" className="flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 text-primary" />
                    دسته‌بندی کالا <span className="text-destructive">*</span>
                  </Label>
                  {categoriesQ.isError ? (
                    <ErrorState
                      error={categoriesQ.error}
                      message="خطا در دریافت دسته‌بندی‌های کالا."
                      onRetry={() => categoriesQ.refetch()}
                      className="py-4"
                    />
                  ) : (
                    <Select value={categoryId} onValueChange={setCategoryId} disabled={categoriesQ.isLoading}>
                      <SelectTrigger id="op-category">
                        <SelectValue placeholder={categoriesQ.isLoading ? "در حال بارگذاری..." : "انتخاب دسته‌بندی (پیش‌فرض: عمومی)..."} />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name} {c.code ? `(${c.code})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    ثبت دسته‌بندی هنگام ورود به انبار الزامی است؛ کالاهای بدون دسته‌بندی به صورت خودکار روی «عمومی» قرار می‌گیرند.
                  </p>
                </div>
              )}

              {/* موقعیت / قفسه داخل انبار انتخاب‌شده */}
              <div className="space-y-2">
                <Label htmlFor="op-location">
                  موقعیت / قفسه در انبار {activeWarehouse ? `«${activeWarehouse.name}»` : ""} <span className="text-destructive">*</span>
                </Label>
                {locationsQ.isLoading ? (
                  <LoadingState label="در حال بارگذاری موقعیت‌ها و قفسه‌ها..." className="py-4" />
                ) : locationsQ.isError ? (
                  <ErrorState
                    error={locationsQ.error}
                    message="خطا در دریافت موقعیت‌ها و قفسه‌های انبار."
                    onRetry={() => locationsQ.refetch()}
                    className="py-4"
                  />
                ) : warehouseLocations.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                    <span>این انبار هنوز قفسه یا موقعیت ثبت‌شده‌ای ندارد.</span>
                    <Link href="/admin/warehouses/builder">
                      <Button type="button" size="sm" variant="outline" className="h-7 text-[11px]">
                        ساخت قفسه در قفسه‌بندی و جانمایی
                      </Button>
                    </Link>
                  </div>
                ) : (
                  <Select value={locationId} onValueChange={setLocationId}>
                    <SelectTrigger id="op-location">
                      <SelectValue placeholder="انتخاب موقعیت یا قفسه انبار..." />
                    </SelectTrigger>
                    <SelectContent>
                      {warehouseLocations.map((loc) => (
                        <SelectItem key={loc.id} value={loc.id}>
                          {loc.path || loc.name} {loc.code ? `(${loc.code})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              {/* تعداد و قیمت واحد */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="op-qty">
                    {activeOp === "adjust"
                      ? "تعداد شمارش‌شده جدید (موجودی واقعی)"
                      : "تعداد"}
                  </Label>
                  <Input
                    id="op-qty"
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="مثال: 10"
                    className="font-mono text-base font-bold"
                  />
                </div>

                {activeOp !== "adjust" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="op-price">
                        {activeOp === "in" ? "بهای واحد ورود (اختیاری)" : "قیمت واحد خروج (اختیاری)"}
                      </Label>
                      {activeOp === "in" && (
                        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                          <Switch
                            checked={withoutPrice}
                            onCheckedChange={(checked) => {
                              setWithoutPrice(checked);
                              if (checked) setUnitPrice("");
                            }}
                          />
                          ثبت بدون قیمت
                        </label>
                      )}
                    </div>
                    <Input
                      id="op-price"
                      type="number"
                      min="0"
                      disabled={activeOp === "in" && withoutPrice}
                      value={unitPrice}
                      onChange={(e) => setUnitPrice(e.target.value)}
                      placeholder={
                        activeOp === "in"
                          ? withoutPrice
                            ? "بدون ثبت قیمت در کاردکس"
                            : "اختیاری (ریال)"
                          : "قیمت واحد"
                      }
                      className="font-mono"
                    />
                  </div>
                )}
              </div>

              {/* یادداشت / علت */}
              <div className="space-y-2">
                <Label htmlFor="op-note">توضیحات و عطف سند</Label>
                <Textarea
                  id="op-note"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    activeOp === "in"
                      ? "شماره بارنامه، برگ تحویل، موجودی اول دوره یا تحویل از تولید"
                      : activeOp === "out"
                        ? "حواله خروج مصرفی، دستور کار، فروش متفرقه"
                        : "علت مغایرت انبارگردانی"
                  }
                />
              </div>

              {/* دکمه ثبت */}
              <div className="pt-2 flex items-center gap-3">
                <Button
                  type="submit"
                  disabled={
                    isPending ||
                    !productId ||
                    !locationId ||
                    !quantity ||
                    (activeOp === "in" && categories.length > 0 && !categoryId)
                  }
                  className="px-6"
                >
                  {isPending
                    ? "در حال ثبت..."
                    : activeOp === "in"
                      ? "ثبت ورود و به‌روزرسانی کاردکس"
                      : activeOp === "out"
                        ? "ثبت خروج از انبار"
                        : "اعمال تعدیل موجودی"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetFields}
                  disabled={isPending}
                >
                  پاک کردن فرم
                </Button>
              </div>
            </form>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
