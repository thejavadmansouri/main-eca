import type { Metadata, Viewport } from "next";
import "./globals.css";
import "@/styles/kardo-design-preview.css";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as SonnerToaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { QueryProvider } from "@/components/query-provider";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { UiScaleProvider, uiScaleBootScript } from "@/components/ui-scale-provider";
import { BackupCloseGuard } from "@/components/backup-close-guard";
import { PreviewNotifications } from "@/components/design-preview/preview-notifications";
import { kardoDesignPreviewBootScript } from "@/components/design-preview/design-preview-config";

const isDesignPreviewEnabled =
  process.env.NEXT_PUBLIC_KARDO_DESIGN_PREVIEW === "1";

export const metadata: Metadata = {
  title: "کاردو — پنل مدیریت فروشگاه",
  description: "سامانه فروش، حساب مشتریان و انبارداری کاردو",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/logo.png" },
      { url: "/icons/worker-icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icons/worker-icon-192.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "کاردو",
  },
};

export const viewport: Viewport = {
  themeColor: "#0f1729",
  width: "device-width",
  initialScale: 1,
  // کاربر می‌تواند بزرگ‌نمایی کند (WCAG 1.4.4) — حذفِ maximumScale و userScalable
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <head>
        {/* پیش از رنگ‌آمیزی اجرا می‌شود — توضیحش کنار خودِ اسکریپت است. */}
        <script dangerouslySetInnerHTML={{ __html: uiScaleBootScript }} />
        {isDesignPreviewEnabled ? (
          <script
            dangerouslySetInnerHTML={{ __html: kardoDesignPreviewBootScript }}
          />
        ) : null}
      </head>
      <body
        className="font-sans antialiased bg-background text-foreground"
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <QueryProvider>
            {children}
            <Toaster />
            {/* toast های سونر (POS، فاکتورها، مشتری‌ها و…) — بدون mount شدنِ
                این Toaster، همه‌ی پیام‌های موفقیت/خطای آن‌ها بی‌صدا ناپدید می‌شدند. */}
            <SonnerToaster position="bottom-left" offset={{ bottom: 84 }} richColors closeButton />
            <ServiceWorkerRegister />
            <UiScaleProvider />
            {/* در مرورگر بی‌اثر است؛ فقط داخل قاب دسکتاپ فعال می‌شود. */}
            <BackupCloseGuard />
            {isDesignPreviewEnabled ? <PreviewNotifications /> : null}
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
