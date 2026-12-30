"use client";

import * as React from "react";
import { toast } from "sonner";

export function PreviewNotifications() {
  // نمایش پیام شفاف هنگام مسدودشدن درخواست تغییردهنده در حالت فقط‌خواندنی
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const origFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const res = await origFetch(input, init);
      if (res.status === 403) {
        try {
          const clone = res.clone();
          const data = await clone.json();
          if (data?.code === "PREVIEW_READ_ONLY" || data?.error === "PREVIEW_READ_ONLY") {
            toast.warning("عملیات مسدود شد — پیش‌نمایش در حالت فقط‌خواندنی است", {
              description: "برای حفاظت از داده‌های واقعی کاردو، ثبت و ویرایش در این محیط غیرفعال است.",
            });
          }
        } catch {
          /* غیر JSON */
        }
      }
      return res;
    };
    return () => {
      window.fetch = origFetch;
    };
  }, []);

  return null;
}
