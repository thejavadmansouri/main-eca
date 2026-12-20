# دستیار هوشمند استودیو طراحی کاردو (Kardo Studio Agent & MCP)

دستیار هوشمند استودیو طراحی کاردو به طراحان، فروشندگان و مدیران امکان می‌دهد مشخصات **درب، کشو و نمای کابینت** را به زبان فارسی (در چت‌باکس شناور پنل یا از طریق هر ایجنت بیرونی متصل به MCP) بدهند تا طرح به‌صورت واقعی روی موتور مهندسی کاردو (`@warehouse-os/wood-engine`) ساخته شود، در استودیو ۲D/3D نمایش داده شود و پس از تأیید کارفرما یا مدیر داخل خود استودیو، برای ادامه مسیر تولید آماده گردد.

---

## نقشه مستندات

| فایل | موضوع |
|---|---|
| [01-user-guide-floating-chat.md](01-user-guide-floating-chat.md) | راهنمای کاربر: کار با چت‌باکس شناور + ۱۵+ نمونه پرامپت فارسی |
| [02-approval-flow.md](02-approval-flow.md) | چرخه تأیید کارفرما و مدیر داخل استودیو، قفل طرح و بازگشایی |
| [03-admin-setup.md](03-admin-setup.md) | تنظیمات مدیر و استقرار: متغیرهای محیطی، LLMها، Production و Prisma |
| [04-connect-any-agent.md](04-connect-any-agent.md) | اتصال به هر نوع ایجنت: Claude، Cursor، Antigravity، VS Code، Gemini CLI، n8n، Python/Node و Webhook |
| [05-tools-reference.md](05-tools-reference.md) | مرجع کامل ۸ ابزار MCP، ورودی/خروجی JSON و کدهای خطا |
| [06-telegram-infrastructure.md](06-telegram-infrastructure.md) | زیرساخت ربات تلگرام (غیرفعال پیش‌فرض) و راهنمای فعال‌سازی آینده |
| [07-security.md](07-security.md) | امنیت، حدود اختیارات ایجنت، توکن‌ها، لینک عمومی و Audit Log |
| [08-developer-guide.md](08-developer-guide.md) | راهنمای توسعه‌دهندگان: افزودن ابزار، Provider یا کانال جدید |
| [09-troubleshooting.md](09-troubleshooting.md) | عیب‌یابی خطاهای رایج (`REVISION_CONFLICT`, `DRAFT_LOCKED`, 401, 403, ...) |
| [10-quick-answers-and-costs.md](10-quick-answers-and-costs.md) | سوالات آماده رایگان، حالت عمومی/طراحی، محاسبه هزینه API به تومان و گزارش هزینه‌ها |

> بخش تنظیمات کلید API و گزارش مصرف در پنل: `/admin/settings?tab=studio-agent` و `/admin/settings/ai-usage` (فرم **«توضیح پروژه»** از داخل چت‌باکس شناور در دسترس است).

---

## معماری سیستم

```mermaid
flowchart TD
    Web["چت‌باکس شناور پنل کاردو (apps/web)"] -->|SSE POST /studio-agent/chat| API["StudioAgentModule (apps/api)"]
    Ext["هر ایجنت بیرونی (Claude / Cursor / Antigravity / n8n)"] -->|Streamable HTTP /mcp یا پل stdio| MCP["McpController (/mcp)"]
    TG["زیرساخت ربات تلگرام (غیرفعال پیش‌فرض)"] -->|POST /studio-agent/channels/telegram/webhook| API
    API -->|LLM قابل تعویض / Webhook| Runner["AgentRunnerService"]
    Runner --> Tools["StudioToolsService"]
    MCP --> Tools
    Tools -->|Zod + Builder + DFM| Core["@warehouse-os/studio-agent-core + @warehouse-os/wood-engine"]
    Tools -->|ذخیره با CAS و قفل| Draft[("WoodOrderDraft (PostgreSQL)")]
    Draft -->|تأیید کارفرما| Portal["/portal/studio-approval/TOKEN"]
    Draft -->|تأیید مدیر و قفل| Studio["/admin/wood-industry/studio-preview"]
```

---

## محدوده فاز ۱ و نقشه راه فاز ۲

### فاز ۱ (پیاده‌سازی‌شده)
- طراحی و ویرایش **درب، کشو و نمای تخت (`FLAT_PANEL`)** با استانداردهای مهندسی کارگاه (`WorkshopStandards`).
- کنترل شماره نسخه (`revision`) و همگام‌سازی زنده با استودیوی ۲D/3D کاردو (`studio-preview`).
- گیت تأیید انسانی داخل استودیو (`CLIENT_APPROVED` و `MANAGER_APPROVED`) بدون هیچ‌گونه صدور خودکار دستور برش/CNC/تولید.
- اتصال به هر مدل زبانی (OpenAI، OpenAI-compatible، Gemini، Anthropic، Webhook) و سرور استاندارد **MCP** (`/mcp` + پل `kardo-studio-mcp`).
- زیرساخت آماده ربات تلگرام (غیرفعال به‌صورت پیش‌فرض).

### فاز ۲ (نقشه راه چیدمان کامل آشپزخانه)
در فاز ۲ منطق چیدمان سه‌بعدی و دو‌بعدی آشپزخانه از مسیر کلاینت (`test blum/src/utils/`) شامل ماژول‌های:
- `kitchenLayoutEngine.js` (فرم اتاق خطی، L، U، دیوارها، صفحه کانترتاپ، پاخور، بین‌کابینتی)
- `roomGeometry.js` (ابعاد هندسی، پنجره، درب، ستون‌ها)
- `unitPresets.js` (یونیت‌های زمینی، دیواری، ایستاده و جزیره)
- `iranDesignRulesEngine.js` (قوانین ارگونومی و استاندارد آشپزخانه ایران)

به پکیج مشترک `@warehouse-os/wood-engine` منتقل می‌شود و ابزارهای زیر به MCP اضافه خواهند شد:
- `studio_create_kitchen_layout` — چیدمان کامل یونیت‌های آشپزخانه از روی ابعاد دیوارها و قوانین طراحی
- `studio_modify_kitchen_unit` — جابه‌جایی، تغییر عرض/ارتفاع یونیت یا تغییر یکپارچه طرح و رنگ تمام درب‌ها
