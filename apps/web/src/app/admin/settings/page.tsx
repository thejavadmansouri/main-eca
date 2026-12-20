"use client";

/**
 * تنظیمات — کاربران، شخصی‌سازی منو، مشخصات مغازه، ورود اکسل، پشتیبان‌گیری، مانیتور صوتی و قالب‌های پیامک.
 *
 * ⚠️ نقش‌ها روی **تب** می‌نشینند نه روی آیتمِ منو. تبی که کاربر اجازه‌اش
 * را ندارد اصلاً رندر نمی‌شود — به‌جز تب «شخصی‌سازی منو» که برای هر کاربر
 * به‌صورت اختصاصی و مستقل در دسترس است.
 */

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Settings } from "lucide-react";

import { useAuthStore } from "@/lib/auth-store";
import { PageHeader } from "@/components/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { UsersPanel } from "../users/page";
import { ModuleContractsPanel } from "./module-contracts-panel";
import { SmsConfigPanel } from "./sms-config-panel";
import { ShortageNotificationPanel } from "./shortage-notifications-panel";
import { CurrencyPanel } from "./currency-panel";
import { SidebarMenuPanel } from "./sidebar-menu-panel";
import { ShopSettingsPanel } from "../shop-settings/page";
import { ImportsPanel } from "../imports/page";
import { BackupsPanel } from "../backups/page";
import { VoiceInputPanel } from "../voice-input/page";
import { SmsTemplatesPanel } from "../sms-templates/page";
import { StudioAgentSettingsPanel } from "@/components/studio-agent/StudioAgentSettingsPanel";
import { WorkshopLimitsSettingsPanel } from "./workshop-limits-panel";

function SettingsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const hasRole = useAuthStore((s) => s.hasRole);
  const isAdmin = hasRole("ADMIN");
  const isManager = hasRole("ADMIN", "MANAGER");

  const allowedTabs = React.useMemo(() => {
    const tabs: string[] = [];
    if (isAdmin) tabs.push("users");
    // شخصی‌سازی منوی سمت راست برای هر کاربر مستقل و در دسترس است
    tabs.push("sidebar");
    if (isAdmin) tabs.push("currency", "shop");
    if (isManager) tabs.push("imports");
    if (isAdmin) tabs.push("backups");
    if (isManager) tabs.push("voice");
    if (isAdmin) tabs.push("sms-config");
    if (isManager) tabs.push("shortage-recipients", "sms", "workshop-limits");
    if (isAdmin) tabs.push("contracts");
    tabs.push("studio-agent");
    return tabs;
  }, [isAdmin, isManager]);

  // اولین تبی که این کاربر حق دیدنش را دارد — وگرنه صفحه با تبِ خالی باز می‌شود.
  const first = allowedTabs[0] ?? "sidebar";
  const requestedTab = searchParams?.get("tab");
  const resolvedTab =
    requestedTab && allowedTabs.includes(requestedTab) ? requestedTab : first;

  const [activeTab, setActiveTab] = React.useState<string>(resolvedTab);

  React.useEffect(() => {
    setActiveTab(resolvedTab);
  }, [resolvedTab]);

  const handleTabChange = React.useCallback(
    (next: string) => {
      setActiveTab(next);
      const params = new URLSearchParams(searchParams?.toString() ?? "");
      params.set("tab", next);
      router.replace(`/admin/settings?${params.toString()}`, { scroll: false });
    },
    [router, searchParams],
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="تنظیمات"
        description="کاربران، شخصی‌سازی منو، مشخصات مغازه، محدودیت‌های کارگاه و دستگاه‌ها، ورود اطلاعات، پشتیبان‌گیری و پیامک"
        icon={Settings}
      />

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="flex-wrap h-auto">
          {isAdmin && <TabsTrigger value="users">کاربران</TabsTrigger>}
          <TabsTrigger value="sidebar">شخصی‌سازی منو</TabsTrigger>
          {isAdmin && <TabsTrigger value="currency">واحد پول و محاسبات مالی</TabsTrigger>}
          {isAdmin && <TabsTrigger value="shop">مشخصات مغازه</TabsTrigger>}
          {isManager && <TabsTrigger value="imports">ورود اکسل</TabsTrigger>}
          {isAdmin && <TabsTrigger value="backups">پشتیبان‌گیری</TabsTrigger>}
          {isManager && <TabsTrigger value="voice">مانیتور صوتی</TabsTrigger>}
          {isAdmin && <TabsTrigger value="sms-config">تنظیمات پنل پیامکی</TabsTrigger>}
          {isManager && <TabsTrigger value="shortage-recipients">گیرندگان اعلان کسری</TabsTrigger>}
          {isManager && <TabsTrigger value="sms">قالب‌های پیامک</TabsTrigger>}
          {isManager && (
            <TabsTrigger value="workshop-limits">محدودیت‌های کارگاه و دستگاه‌ها</TabsTrigger>
          )}
          {isAdmin && <TabsTrigger value="contracts">قرارداد ماژول‌ها</TabsTrigger>}
          <TabsTrigger value="studio-agent">دستیار طراحی و MCP</TabsTrigger>
        </TabsList>

        <TabsContent value="sidebar" className="mt-4">
          <SidebarMenuPanel embedded />
        </TabsContent>

        {isAdmin && (
          <TabsContent value="sms-config" className="mt-4">
            <SmsConfigPanel />
          </TabsContent>
        )}
        {isAdmin && (
          <TabsContent value="contracts">
            <ModuleContractsPanel />
          </TabsContent>
        )}

        {isAdmin && (
          <TabsContent value="users" className="mt-4">
            <UsersPanel embedded />
          </TabsContent>
        )}
        {isAdmin && (
          <TabsContent value="currency" className="mt-4">
            <CurrencyPanel embedded />
          </TabsContent>
        )}
        {isAdmin && (
          <TabsContent value="shop" className="mt-4">
            <ShopSettingsPanel embedded />
          </TabsContent>
        )}
        {isManager && (
          <TabsContent value="imports" className="mt-4">
            <ImportsPanel embedded />
          </TabsContent>
        )}
        {isAdmin && (
          <TabsContent value="backups" className="mt-4">
            <BackupsPanel embedded />
          </TabsContent>
        )}
        {isManager && (
          <TabsContent value="voice" className="mt-4">
            <VoiceInputPanel embedded />
          </TabsContent>
        )}
        {isManager && (
          <TabsContent value="shortage-recipients" className="mt-4">
            <ShortageNotificationPanel embedded />
          </TabsContent>
        )}
        {isManager && (
          <TabsContent value="sms" className="mt-4">
            <SmsTemplatesPanel embedded />
          </TabsContent>
        )}
        {isManager && (
          <TabsContent value="workshop-limits" className="mt-4">
            <WorkshopLimitsSettingsPanel />
          </TabsContent>
        )}
        <TabsContent value="studio-agent" className="mt-4">
          <StudioAgentSettingsPanel embedded />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <React.Suspense fallback={null}>
      <SettingsPageContent />
    </React.Suspense>
  );
}
