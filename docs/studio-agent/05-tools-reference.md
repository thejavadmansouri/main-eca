# مرجع کامل ابزارها و Endpointها (`05-tools-reference.md`)

تمام ۸ ابزار طراحی زیر در `packages/studio-agent-core/src/tool-schemas.ts` تعریف شده و هم توسط چت‌باکس داخلی (`/studio-agent/chat`) و هم توسط سرور MCP (`/mcp`) سرو می‌شوند.

> نکته امنیتی: علاوه بر ابزارهای طراحی استودیو، ۵ ابزار خواندنی عمومی ERP (`erp_search_orders`، `erp_get_appointments`، `erp_search_inventory`، `erp_get_customer_summary`، `erp_get_shortages_summary`) **فقط** در چت داخلی حالت عمومی (`/studio-agent/chat`) فعال هستند و هرگز روی سرور MCP (`/mcp`) منتشر نمی‌شوند. برای گزارش هزینه‌ها و سوالات سریع بدون API به [10-quick-answers-and-costs.md](10-quick-answers-and-costs.md) مراجعه کنید.

---

## ۱. جدول ابزارهای MCP

| نام ابزار | Scope لازم | توضیح |
|---|---|---|
| `studio_list_designs` | `studio:read` | لیست طرح‌های درب و نما (داخلی + `DesignLibrary` + نمونه‌های KS) |
| `studio_list_materials` | `studio:read` | لیست ورق‌ها، ضخامت‌ها، رنگ‌های RAL، پوشش‌های مجاز و موجودی |
| `studio_search_customers` | `studio:read` | جستجوی مشتری در CRM بر اساس نام یا شماره تماس |
| `studio_create_door_draft` | `studio:write` | ساخت پیش‌نویس جدید `WoodOrderDraft` با اعتبارسنجی Zod و DFM |
| `studio_get_draft` | `studio:read` | دریافت وضعیت تأیید، شماره نسخه (`revision`) و خلاصه ردیف‌ها |
| `studio_update_door_draft` | `studio:write` | ویرایش رنگ/طرح/ابعاد/تعداد یا افزودن/حذف ردیف با کنترل `expectedRevision` |
| `studio_validate_and_estimate` | `studio:read` | اجرای `compileStudioDraftToOrderPlan`، DFM و برآورد تعداد ورق ۱۲۲×۲۴۴ |
| `studio_request_approval` | `studio:write` | ارسال برای تأیید کارفرما (`mode: "client"`) یا مدیر (`mode: "manager"`) |

---

## ۲. جزئیات ورودی، خروجی و نرمال‌سازی

### نرمال‌سازی پوشش (`finish`) و رنگ (`colorRal`)
- موتور `wood-engine` برای فیلد گزینه `finish.coating` فقط ۵ مقدار رسمی زیر را می‌پذیرد:
  - `POLYURETHANE` (پلی‌اورتان / مات / مترادف‌های فارسی)
  - `MEMBRANE` (وکیوم / ممبران)
  - `VENEER` (روکش چوب)
  - `HIGHGLOSS` (های‌گلاس)
  - `RAW` (خام / ملامینه)
- سازنده `buildStudioDraftFromSpec` و `applyDoorPatch` مقادیر متنی (مثل `MATTE` یا `وکیوم`) را خودکار به کد مجاز بالا نرمال می‌کنند و کد رنگ (مثلاً `RAL 9001`) را جداگانه در `spec.doorControlSpecs.colorRal` ذخیره می‌کنند تا خطای DFM رخ ندهد.
- برای قطعات با ارتفاع کم (مثل کشوی `600×140`) حاشیه‌های قاب شیکر/دوقاب/فلوت به‌صورت خودکار متناسب با ضلع کوچک‌تر clamp می‌شوند (`min(base, max(20, floor(minDim * 0.2)))`).

### `studio_list_designs`
```json
// ورودی
{ "query": "شیکر", "family": "NEOCLASSIC" }
```

### `studio_list_materials`
```json
// ورودی
{ "query": "9001" }
```

### `studio_search_customers`
```json
// ورودی
{ "query": "رضایی" }
```

### `studio_create_door_draft`
```json
// ورودی
{
  "projectTitle": "درب‌های آشپزخانه آقای رضایی",
  "customerName": "آقای رضایی",
  "designCode": "shaker",
  "materialId": "mdf_raw_18",
  "thicknessMm": 18,
  "finish": "POLYURETHANE",
  "colorRal": "RAL 9001",
  "edgeBandsMm": { "L1": 2, "L2": 2, "W1": 2, "W2": 2 },
  "items": [
    { "category": "DOOR", "widthMm": 400, "heightMm": 720, "quantity": 6 },
    { "category": "DRAWER", "widthMm": 600, "heightMm": 180, "quantity": 2, "label": "کشو زیر گاز" }
  ]
}
```
خروجی شامل `draftId`، `revision`، `approvalStatus`، `studioUrl` و `summary` (تعداد، متراژ، لیست مواد و وضعیت DFM) است.

### `studio_get_draft`
```json
// ورودی
{ "draftId": "uuid" }
```

### `studio_update_door_draft`
```json
// ورودی
{
  "draftId": "uuid",
  "expectedRevision": 1,
  "updateItems": [
    {
      "selector": { "all": true },
      "changes": { "colorRal": "RAL 7035", "designCode": "double_frame" }
    }
  ],
  "addItems": [
    { "category": "PANEL", "widthMm": 600, "heightMm": 900, "quantity": 1 }
  ]
}
```

### `studio_validate_and_estimate`
```json
// ورودی
{ "draftId": "uuid" }
```
توجه: این ابزار علاوه بر اجرای کامل DFM و محاسبه متراژ، تعداد تقریبی ورق استاندارد ۱۲۲×۲۴۴ را برآورد می‌کند؛ چیدمان دقیق برش (نستینگ) در تب «چیدمان و برش» داخل استودیو انجام می‌شود.

### `studio_request_approval`
```json
// ورودی
{ "draftId": "uuid", "mode": "client", "note": "لطفاً ابعاد بررسی شود" }
```
- با `mode: "client"` یک `approvalUrl` امن (`/portal/studio-approval/<token>`) با اعتبار ۷ روز تولید می‌شود.
- با `mode: "manager"` وضعیت به `PENDING_APPROVAL` تغییر می‌کند تا مدیر در استودیو تأیید کند.

---

## ۳. کدهای خطای رایج ابزارها

| کد خطا | وضعیت HTTP | توضیح |
|---|---|---|
| `REVISION_CONFLICT` | 409 | `expectedRevision` با نسخه فعلی دیتابیس یکسان نیست (`serverRevision` برمی‌گردد) |
| `DRAFT_LOCKED` | 409 | پیش‌نویس در وضعیت `CLIENT_APPROVED` یا `MANAGER_APPROVED` است و قفل دارد |

---

## ۴. فهرست HTTP Endpointها

- `GET /studio-agent/status` — وضعیت provider، مدل، فعال/غیرفعال و تلگرام
- `POST /studio-agent/chat` — استریم SSE با رویدادهای `session`, `tool_start`, `tool_result`, `draft_changed`, `message`, `error`, `done`
- `GET /studio-agent/sessions/:id` و `DELETE /studio-agent/sessions/:id` — خواندن یا پاک‌کردن نشست چت
- `GET /studio-agent/tokens`، `POST /studio-agent/tokens`، `DELETE /studio-agent/tokens/:id` — مدیریت توکن‌های MCP
- `POST /studio-agent/telegram/link-code` — تولید کد ۶ رقمی اتصال تلگرام
- `POST /studio-agent/channels/telegram/webhook` — وب‌هوک تلگرام (در حالت غیرفعال 404 می‌دهد)
- `POST /mcp` (و `GET`/`DELETE`) — سرور استاندارد MCP (Streamable HTTP) با احراز هویت `AgentAccessTokenGuard`
- `POST /wood-industry/order-drafts/:id/approval-link` — تولید لینک تأیید کارفرما
- `GET /wood-industry/public/draft-approval/:token` — دریافت عمومی پیش‌نمایش طرح (بدون قیمت داخلی)
- `POST /wood-industry/public/draft-approval/:token/respond` — ثبت تأیید + امضا یا درخواست اصلاح کارفرما
- `POST /wood-industry/order-drafts/:id/manager-approve` — تأیید نهایی و قفل توسط مدیر
- `POST /wood-industry/order-drafts/:id/reopen-approval` — بازگشایی قفل توسط مدیر
