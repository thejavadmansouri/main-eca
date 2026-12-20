"use client";

/**
 * سامانه پیشرفته مدیریت انبارداری و WMS کاردو (Warehouse OS)
 *
 * شامل:
 * ۱. موجودی لحظه‌ای و ارزش ریالی اقلام به تفکیک انبارها و قفسه‌ها
 * ۲. کاردکس کالا با مانده متحرک و گزارش‌گیری تحلیلی
 * ۳. هشدارهای نقطه سفارش و کسری موجودی
 * ۴. ورودی انبار / ثبت موجودی انبار، خروج و تعدیل سریع
 * ۵. حواله و انتقال بین‌انباری و بین‌قفسه‌ای
 * ۶. لاگ و تاریخچه ممیزی تمام حرکات انبار
 */

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Boxes,
  History,
  AlertTriangle,
  ArrowLeftRight,
  ClipboardList,
  PackagePlus,
  Building2,
  ShieldCheck,
  CalendarClock,
} from "lucide-react";

import { useAuthStore } from "@/lib/auth-store";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { WmsStockTable } from "./_components/wms-stock-table";
import { WmsKardexPanel } from "./_components/wms-kardex-panel";
import { WmsLowStockPanel } from "./_components/wms-low-stock-panel";
import { WmsQuickOperations } from "./_components/wms-quick-operations";
import { WmsLotsPanel } from "./_components/wms-lots-panel";
import { InventoryLogsPanel } from "./logs/page";
import { InventoryTransferPanel } from "../inventory-transfer/page";
import { useKardoDesignMode } from "@/components/design-preview/use-kardo-design-mode";
import { KardoPageHeader } from "@/components/kardo-ds";

function InventoryHubContent() {
  const isProposed = useKardoDesignMode() === "proposed";
  const hasRole = useAuthStore((s) => s.hasRole);
  const canSeeLogs = hasRole("ADMIN", "MANAGER");
  const canAdjust = hasRole("ADMIN", "MANAGER");
  const canStockOut = hasRole("ADMIN", "MANAGER", "SALES");
  const canManage = hasRole("ADMIN", "MANAGER", "STAFF");
  const canOperate = canManage || canStockOut;
  const canConfigWarehouses = hasRole("ADMIN", "MANAGER");

  const router = useRouter();
  const params = useSearchParams();
  const tab = params?.get("tab");
  const queryProductId = params?.get("productId") ?? "";
  const queryWarehouseId = params?.get("warehouseId") ?? "";

  const allowedTabs = [
    "stock",
    "low-stock",
    ...(canManage ? ["lots"] : []),
    ...(canManage ? ["transfer"] : []),
    ...(canOperate ? ["operations"] : []),
    ...(canSeeLogs ? ["kardex", "logs"] : []),
  ];
  const activeTab = tab && allowedTabs.includes(tab) ? tab : "stock";

  function setActiveTab(value: string, extra?: Record<string, string>) {
    const query = new URLSearchParams(params?.toString());
    query.set("tab", value);
    if (extra) {
      for (const [k, v] of Object.entries(extra)) {
        if (v) query.set(k, v);
        else query.delete(k);
      }
    }
    router.replace("/admin/inventory?" + query, { scroll: false });
  }

  const [kardexProductId, setKardexProductId] = React.useState<string>(queryProductId);
  const [replenishProduct, setReplenishProduct] = React.useState<{
    id: string;
    name: string;
  } | null>(null);

  React.useEffect(() => {
    if (queryProductId) {
      setKardexProductId(queryProductId);
    }
  }, [queryProductId]);

  // کلیک روی نام هر کالا در جدول موجودی مستقیم کاردکس همان کالا را باز می‌کند
  const handleOpenKardex = (productId: string) => {
    if (!canSeeLogs) return;
    setKardexProductId(productId);
    setActiveTab("kardex", { productId });
  };

  function handleOpenReceipt() {
    if (!canOperate) return;
    setReplenishProduct(null);
    setActiveTab("operations");
  }

  // تغییر به تب ورود سریع برای شارژ کسری
  const handleQuickReplenish = (id: string, name: string) => {
    if (!canOperate) return;
    setReplenishProduct({ id, name });
    setActiveTab("operations");
  };

  return (
    <div className={isProposed ? "flex flex-col gap-3.5" : "flex flex-col gap-6"}>
      {isProposed ? (
        <KardoPageHeader
          section="انبار و لجستیک"
          title="موجودی و انبارداری (WMS)"
          subtitle="کنترل لحظه‌ای موجودی قفسه‌ها، کاردکس کالا، کسری و حواله بین‌انباری"
          icon={Boxes}
          actions={
            <div className="flex flex-wrap items-center gap-1.5">
              {canManage && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveTab("transfer")}
                  className="h-8 gap-1.5 text-xs"
                >
                  <ArrowLeftRight className="size-3.5" />
                  انتقال انبار
                </Button>
              )}
              {canConfigWarehouses && (
                <>
                  <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                    <Link href="/admin/warehouses/builder">
                      <Building2 className="size-3.5" />
                      قفسه‌بندی
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                    <Link href="/admin/warehouses/access">
                      <ShieldCheck className="size-3.5" />
                      دسترسی انبارها
                    </Link>
                  </Button>
                </>
              )}
            </div>
          }
          primaryAction={
            canOperate ? (
              <Button
                type="button"
                size="sm"
                onClick={handleOpenReceipt}
                className="h-8 gap-1.5 text-xs font-semibold"
              >
                <PackagePlus className="size-3.5" />
                ورودی / ثبت موجودی
              </Button>
            ) : undefined
          }
        />
      ) : (
        <PageHeader
          title="مرکز انبارداری و WMS کاردو"
          description="مدیریت متمرکز موجودی فیزیکی، کاردکس کالا، ورودی مستقیم انبار، کسری و انتقال بین‌انباری"
          icon={Boxes}
          actions={
            canConfigWarehouses ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
                  <Link href="/admin/warehouses/builder">
                    <Building2 className="size-3.5" />
                    قفسه‌بندی و جانمایی انبار
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
                  <Link href="/admin/warehouses/access">
                    <ShieldCheck className="size-3.5" />
                    دسترسی انبارها
                  </Link>
                </Button>
              </div>
            ) : undefined
          }
        />
      )}

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v)} dir="rtl" className="w-full">
        <div className="overflow-x-auto pb-1 flex justify-start">
          <TabsList className="inline-flex h-11 items-center justify-start rounded-xl bg-muted/80 p-1 text-muted-foreground w-auto border border-border/70 shadow-2xs gap-1">
            <TabsTrigger value="stock" className="gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all">
              <Boxes className="h-4 w-4" />
              موجودی و ارزش به نرخ فروش
            </TabsTrigger>

            {canSeeLogs && (
              <TabsTrigger
                value="kardex"
                className="gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg border border-primary/25 bg-primary/5 text-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:border-primary data-[state=active]:shadow-sm transition-all"
              >
                <History className="h-4 w-4" />
                کاردکس کالا
                {kardexProductId ? (
                  <Badge
                    variant="secondary"
                    className="h-4 px-1.5 text-[10px] bg-background/80 text-foreground"
                  >
                    فعال
                  </Badge>
                ) : null}
              </TabsTrigger>
            )}

            <TabsTrigger value="low-stock" className="gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              هشدارهای نقطه سفارش و کسری
            </TabsTrigger>

            {canManage && (
              <TabsTrigger value="lots" className="gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all">
                <CalendarClock className="h-4 w-4 text-primary" />
                بچ و انقضا
              </TabsTrigger>
            )}

            {canOperate && (
              <TabsTrigger value="operations" className="gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all">
                <PackagePlus className="h-4 w-4 text-emerald-600" />
                ورودی انبار / ثبت موجودی انبار
              </TabsTrigger>
            )}

            {canManage && (
              <TabsTrigger value="transfer" className="gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all">
                <ArrowLeftRight className="h-4 w-4" />
                حواله و انتقال انبار
              </TabsTrigger>
            )}

            {canSeeLogs && (
              <TabsTrigger value="logs" className="gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all">
                <ClipboardList className="h-4 w-4" />
                تاریخچه حرکات
              </TabsTrigger>
            )}
          </TabsList>
        </div>

        {/* ۱. تب موجودی و ارزش ریالی */}
        <TabsContent value="stock" className="mt-4">
          <WmsStockTable
            onOpenKardex={canSeeLogs ? handleOpenKardex : undefined}
            onOpenReceipt={canManage ? handleOpenReceipt : undefined}
            canManage={canAdjust}
          />
        </TabsContent>

        {/* ۲. تب کاردکس کالا */}
        {canSeeLogs && (
          <TabsContent value="kardex" className="mt-4">
            <WmsKardexPanel
              productId={kardexProductId}
              onProductChange={(pid) => {
                setKardexProductId(pid);
                setActiveTab("kardex", { productId: pid });
              }}
              canEdit={canSeeLogs}
            />
          </TabsContent>
        )}

        {/* ۳. تب هشدارهای نقطه سفارش و کسری */}
        <TabsContent value="low-stock" className="mt-4">
          <WmsLowStockPanel
            onOpenKardex={canSeeLogs ? handleOpenKardex : undefined}
            onQuickReplenish={canManage ? handleQuickReplenish : undefined}
          />
        </TabsContent>

        {/* ۳.۵ تب بچ و تاریخ انقضا */}
        {canManage && (
          <TabsContent value="lots" className="mt-4">
            <WmsLotsPanel canManage={canManage} />
          </TabsContent>
        )}

        {/* ۴. تب ورودی انبار / ثبت موجودی انبار */}
        {canOperate && (
          <TabsContent value="operations" className="mt-4">
            <WmsQuickOperations
              prefilledProductId={replenishProduct?.id}
              prefilledProductName={replenishProduct?.name}
              prefilledWarehouseId={queryWarehouseId || undefined}
              canManage={canManage}
            />
          </TabsContent>
        )}

        {/* ۵. تب انتقال بین‌انباری */}
        {canManage && (
          <TabsContent value="transfer" className="mt-4">
            <InventoryTransferPanel embedded />
          </TabsContent>
        )}

        {/* ۶. تب تاریخچه و لاگ */}
        {canSeeLogs && (
          <TabsContent value="logs" className="mt-4">
            <InventoryLogsPanel embedded />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

export default function InventoryHubPage() {
  return (
    <React.Suspense fallback={null}>
      <InventoryHubContent />
    </React.Suspense>
  );
}
