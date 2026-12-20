# Kardo Studio MCP Bridge (`kardo-studio-mcp`)

پل ارتباطی `stdio` برای اتصال کلاینت‌های محلی MCP (مانند Claude Desktop، Cursor، Antigravity، VS Code و Gemini CLI) به سرور متمرکز `/mcp` در بک‌اند کاردو.

## متغیرهای محیطی
- `KARDO_MCP_URL`: آدرس سرور MCP کاردو (پیش‌فرض: `http://localhost:3000/mcp`)
- `KARDO_MCP_TOKEN`: توکن دسترسی شخصی (`kardo_pat_...`) صادرشده از پنل کاردو ← تنظیمات ← دستیار طراحی و MCP

## اجرای مستقیم
```bash
KARDO_MCP_URL="http://localhost:3000/mcp" KARDO_MCP_TOKEN="kardo_pat_..." npx kardo-studio-mcp
```

برای راهنمای کامل اتصال به همه ابزارها و ایجنت‌ها، فایل [docs/studio-agent/04-connect-any-agent.md](../../docs/studio-agent/04-connect-any-agent.md) را ببینید.
