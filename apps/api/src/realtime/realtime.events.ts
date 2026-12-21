/**
 * قرارداد رویدادهای realtime.
 *
 * قانون طلایی: این رویدادها فقط «اعلان» هستند، نه حاملِ داده. روی سوکت هیچ
 * قیمت/هزینه/اطلاعات حساسی نمی‌رود — فقط «چه اتفاقی افتاد» و چند شناسه‌ی سبک تا
 * کلاینت بداند کدام کوئری را دوباره بگیرد. خودِ داده از همان endpointِ REST که
 * guard و scope دارد دوباره fetch می‌شود. این‌طوری کانال realtime هیچ‌وقت مسیرِ
 * نشتِ داده‌ی نقش‌ها نمی‌شود.
 */
export type RealtimeEventType =
  | 'sale.created'
  | 'sale.canceled'
  | 'workshop.changed'
  | 'stock.changed'
  | 'receipt.created'
  | 'payout.created'
  | 'payment.reversed'
  | 'payment.recomposed'
  | 'return.created'
  | 'correction.created'
  | 'work-task.progress'
  | 'open-account.created'
  | 'open-account.settled'
  | 'cheque.updated'
  | 'shortage.created'
  | 'shortage.updated'
  | 'online-order.created'
  | 'online-order.decided'
  | 'online-order.paid'
  | 'storefront.custom-wood-inquiry'
  /** فاکتور خرید ثبت یا باطل شد — موجودی، بدهی تأمین‌کننده و قیمت خرید عوض شده. */
  | 'purchase.changed'
  /** مشخصات تأمین‌کننده ساخته/ویرایش شد. */
  | 'supplier.changed'
  /** مشخصات مشتری (نام، شماره، سقف اعتبار، دسته…) ساخته/ویرایش شد. */
  | 'customer.changed'
  /** کالا یا قیمتش ساخته/ویرایش/حذف شد. */
  | 'product.changed'
  /** ابزار/دارایی ساخته/ویرایش/تغییر وضعیت یا نگهداری شد. */
  | 'tool.changed'
  /** دستگاه ساخته/ویرایش شد، سرویس دوره‌ای سررسید یا انجام شد. */
  | 'machine.changed'
  /** اعلان اختصاصی یا همگانی جدید برای کاربر ساخته شد. */
  | 'notification.created'
  /** پیام جدید در کانال، گروه یا گفتگوی مستقیم چت ثبت شد. */
  | 'chat.message'
  /** قرار ملاقات/بازدید ثبت، ویرایش، جابه‌جا یا لغو شد. */
  | 'appointment.changed'
  /** درخواست یا وضعیت مرخصی تغییر کرد. */
  | 'hr.leave.changed'
  /** درخواست یا وضعیت مساعده تغییر کرد. */
  | 'hr.advance.changed'
  /** وظیفه جدید انبار تخصیص داده شد یا تغییر یافت. */
  | 'work-task.assigned'
  /** درخواست اداری، گردش تأیید یا مکاتبهٔ دبیرخانه ثبت یا تغییر یافت. */
  | 'office.changed'
  /** قالب یا اجرای چک‌لیست شیفت ساخته، ویرایش یا تکمیل شد. */
  | 'shift-checklist.changed';

export interface RealtimeEvent {
  type: RealtimeEventType;
  /** شناسه‌های سبک برای refetchِ هدفمند — هیچ‌وقت قیمت/PII اینجا نگذارید. */
  warehouseId?: string | null;
  customerId?: string | null;
  invoiceId?: string | null;
  productId?: string | null;
  /** Task که پیشرفتش عوض شده — فقط id، جزئیات از REST می‌آید. */
  taskId?: string | null;
  /** سفارش سایت — فقط شناسه، خودِ سفارش از REST گرفته می‌شود. */
  orderId?: string | null;
  /** کد رهگیری درخواست سفارشی سایت (بدون PII). */
  trackingCode?: string | null;
  purchaseId?: string | null;
  supplierId?: string | null;
  /** ابزار/دارایی — فقط شناسه، جزئیات از REST می‌آید. */
  toolId?: string | null;
  /** دستگاه — فقط شناسه، جزئیات از REST می‌آید. */
  machineId?: string | null;
  /** شناسه‌های سبک پیام‌رسان و اعلان‌ها — بدون متن/محتوای پیام. */
  channelId?: string | null;
  messageId?: string | null;
  notificationId?: string | null;
  bulletinId?: string | null;
  userId?: string | null;
  alertKey?: string | null;
  requestId?: string | null;
  correspondenceId?: string | null;
  recipientId?: string | null;
  appointmentId?: string | null;
  employeeId?: string | null;
  templateId?: string | null;
  runId?: string | null;
  /** زمان تولید رویداد (ISO) — سرور پر می‌کند اگر خالی باشد. */
  at?: string;
}
