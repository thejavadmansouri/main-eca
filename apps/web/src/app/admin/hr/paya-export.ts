import { ApiException } from "@/lib/api-error-messages";
import { toFa } from "@/lib/format";

export async function requestPayaExport<T>(
  request: (repeatAfter?: string) => Promise<T>,
  confirmRepeat: (message: string) => boolean,
): Promise<T | null> {
  try {
    return await request();
  } catch (error) {
    if (!(error instanceof ApiException) || error.status !== 409 ||
        error.code !== "PAYROLL_EXPORT_OVERLAP" ||
        typeof error.raw.previousId !== "string" || !error.raw.previousId ||
        typeof error.raw.repeatedCount !== "number" || error.raw.repeatedCount < 1) {
      throw error;
    }
    const count = toFa(error.raw.repeatedCount);
    const message = `${count} فیش در فایل‌های قبلی پایا هم بوده‌اند. اگر نتیجهٔ بانک را بررسی نکرده‌اید، انصراف دهید. فایل دوباره صادر شود؟`;
    if (!confirmRepeat(message)) return null;
    return request(error.raw.previousId);
  }
}
