import * as React from "react";
import { getShopSettings } from "@/lib/shop-api";
import { ShopSettingsProvider } from "./_components/settings";
import { ShopNavbar } from "./_components/navbar";
import { TrustStrip } from "./_components/trust-strip";
import { ShopFooter } from "./_components/footer";
import { ShopMobileNav } from "./_components/mobile-nav";
import { CompareFloatingBar } from "./_components/compare-bar";

export default async function ShopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const initialSettings = await getShopSettings().catch(() => null);

  return (
    <ShopSettingsProvider initialSettings={initialSettings}>
      <div className="flex min-h-screen flex-col">
        <ShopNavbar />
        <main className="flex-1">{children}</main>
        <TrustStrip />
        <ShopFooter />
        <CompareFloatingBar />
        <ShopMobileNav />
      </div>
    </ShopSettingsProvider>
  );
}
