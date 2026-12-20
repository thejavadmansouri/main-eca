# راهنمای اتصال به هر نوع ایجنت (MCP و Webhook)

سرور طراحی کاردو از دو استاندارد باز پشتیبانی می‌کند تا **هر نوع ایجنت هوش مصنوعی** (دسکتاپ، IDE، ربات یا اتوماسیون) بتواند بدون کد اختصاصی به استودیو وصل شود:
1. **سرور استاندارد MCP** روی آدرس `POST/GET/DELETE /mcp` (پروتکل Streamable HTTP + پل `stdio` در `packages/kardo-studio-mcp`).
2. **حالت Webhook** برای هدایت مستقیم پیام‌های چت‌باکس به ایجنت سفارشی شما.

---

## گام ۱: صدور توکن دسترسی (PAT)

1. در پنل کاردو وارد مسیر **تنظیمات ← دستیار طراحی و MCP** (`/admin/settings?tab=studio-agent`) شوید.
2. یک نام وارد کنید (مثلاً `Claude Desktop`)، سطح دسترسی را انتخاب کنید (`studio:read` یا `studio:read + studio:write`) و دکمه **«ساخت توکن جدید»** را بزنید.
3. توکن با فرمت `kardo_pat_<prefix>_<secret>` **فقط یک‌بار** نمایش داده می‌شود؛ آن را کپی کنید.

---

## گام ۲: اتصال ابزارهای مختلف به سرور MCP کاردو

### ۱. Claude Desktop (`stdio` bridge)
فایل `claude_desktop_config.json` (در ویندوز: `%APPDATA%\Claude\claude_desktop_config.json`) را ویرایش کنید:

**حالت مسیر محلی (بدون نیاز به انتشار پکیج در npm):**
```json
{
  "mcpServers": {
    "kardo-studio": {
      "command": "node",
      "args": ["C:/warehouse-os/packages/kardo-studio-mcp/bin/kardo-studio-mcp.mjs"],
      "env": {
        "KARDO_MCP_URL": "http://localhost:3000/mcp",
        "KARDO_MCP_TOKEN": "kardo_pat_REPLACE_ME"
      }
    }
  }
}
```

**حالت پس از `npm link` یا نصب سراسری:**
اگر داخل `packages/kardo-studio-mcp` دستور `npm link` را اجرا کرده باشید، می‌توانید از `kardo-studio-mcp` یا `npx` استفاده کنید:
```json
{
  "mcpServers": {
    "kardo-studio": {
      "command": "kardo-studio-mcp",
      "env": {
        "KARDO_MCP_URL": "http://localhost:3000/mcp",
        "KARDO_MCP_TOKEN": "kardo_pat_REPLACE_ME"
      }
    }
  }
}
```

### ۲. Cursor (Streamable HTTP)
در `.cursor/mcp.json` (در پروژه یا پوشه کاربر):
```json
{
  "mcpServers": {
    "kardo-studio": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer kardo_pat_REPLACE_ME"
      }
    }
  }
}
```

### ۳. Antigravity / کلاینت‌های سازگار با HTTP MCP
در تنظیمات `mcpServers`:
```json
{
  "mcpServers": {
    "kardo-studio": {
      "serverUrl": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer kardo_pat_REPLACE_ME"
      }
    }
  }
}
```
یا با پل `stdio` (در صورت نیاز به `command`/`args`) از تنظیمات مشابه Claude Desktop استفاده کنید.

### ۴. VS Code / GitHub Copilot (`mcp.json`)
در فایل `.vscode/mcp.json`:
```json
{
  "servers": {
    "kardo-studio": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer kardo_pat_REPLACE_ME"
      }
    }
  }
}
```

### ۵. ChatGPT / Custom Connectors (HTTP)
در بخش Custom MCP Connector (نیازمند آدرس HTTPS عمومی سرور کاردو):
- **Server URL:** `https://api.yourdomain.com/mcp`
- **Authentication:** Bearer Token ← مقدار `kardo_pat_REPLACE_ME`

### ۶. Gemini CLI (`~/.gemini/settings.json`)
```json
{
  "mcpServers": {
    "kardo-studio": {
      "httpUrl": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer kardo_pat_REPLACE_ME"
      }
    }
  }
}
```

### ۷. n8n (با نود MCP Client یا HTTP Request)
- در نود **MCP Client Tool** (Transport: HTTP Streamable):
  - Endpoint: `http://localhost:3000/mcp`
  - Header Auth: `Authorization: Bearer kardo_pat_REPLACE_ME`
- یا در نود **HTTP Request** به `POST http://localhost:3000/mcp` با هدرهای:
  - `Content-Type: application/json`
  - `Accept: application/json, text/event-stream`
  - `Authorization: Bearer kardo_pat_REPLACE_ME`

---

## گام ۳: نمونه کد مستقیم Node.js و Python برای فراخوانی `/mcp`

### نمونه Node.js (با `@modelcontextprotocol/sdk`)
```js
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const transport = new StreamableHTTPClientTransport(new URL('http://localhost:3000/mcp'), {
  requestInit: {
    headers: { Authorization: 'Bearer kardo_pat_REPLACE_ME' },
  },
});

const client = new Client({ name: 'custom-node-agent', version: '1.0.0' }, { capabilities: {} });
await client.connect(transport);

const { tools } = await client.listTools();
console.log('Available tools:', tools.map((t) => t.name));

const res = await client.callTool({
  name: 'studio_create_door_draft',
  arguments: {
    projectTitle: 'تست از Node',
    designCode: 'shaker',
    thicknessMm: 18,
    finish: 'POLYURETHANE',
    colorRal: 'RAL 9001',
    items: [{ category: 'DOOR', widthMm: 400, heightMm: 720, quantity: 4 }],
  },
});
console.log(res.content);
```

### نمونه Python (`requests` با JSON-RPC روی `/mcp`)
```python
import requests

URL = "http://localhost:3000/mcp"
HEADERS = {
    "Authorization": "Bearer kardo_pat_REPLACE_ME",
    "Content-Type": "application/json",
    "Accept": "application/json, text/event-stream",
}

# 1) فهرست ابزارها
resp = requests.post(URL, headers=HEADERS, json={
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/list",
    "params": {},
})
print(resp.text)

# 2) ساخت پیش‌نویس در استودیو
resp = requests.post(URL, headers=HEADERS, json={
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/call",
    "params": {
        "name": "studio_create_door_draft",
        "arguments": {
            "projectTitle": "تست پایتون",
            "designCode": "plain",
            "thicknessMm": 18,
            "items": [{"category": "DOOR", "widthMm": 500, "heightMm": 720, "quantity": 2}],
        },
    },
})
print(resp.text)
```

---

## گام ۴: اتصال در حالت `webhook` (ایجنت سفارشی پشت چت‌باکس شناور)

وقتی `STUDIO_AGENT_PROVIDER=webhook` باشد، کاردو هر پیام کاربر را با متد `POST` به `STUDIO_AGENT_WEBHOOK_URL` می‌فرستد:

### بدنه ارسالی کاردو (`POST`):
```json
{
  "sessionId": "uuid",
  "userId": "uuid",
  "message": "۶ درب شیکر سفید ۴۰×۷۲ طراحی کن",
  "history": [...],
  "context": { "pathname": "/admin/wood-industry/studio-preview", "draftId": "...", "revision": 2 },
  "mcpUrl": "http://localhost:3000/mcp",
  "sessionMcpToken": "kardo_pat_...",
  "tools": [...]
}
```
> نکته: فیلد `sessionMcpToken` یک توکن موقت با **۱۰ دقیقه اعتبار** است که ایجنت شما می‌تواند با همان توکن در حین پاسخ‌گویی ابزارهای `mcpUrl` را صدا بزند.

### پاسخ مورد انتظار از وب‌هوک شما:
```json
{
  "reply": "طرح با ۶ درب شیکر ساخته شد...",
  "draftId": "uuid-of-draft",
  "revision": 1
}
```

### اعتبارسنجی امضای HMAC (`X-Kardo-Signature`)
اگر `STUDIO_AGENT_WEBHOOK_SECRET` تنظیم شده باشد، هدر `X-Kardo-Signature: sha256=<hex>` روی بدنه خام ارسال می‌شود.

**اعتبارسنجی در Node.js:**
```js
import { createHmac, timingSafeEqual } from 'node:crypto';

function verifyKardoSignature(rawBody, signatureHeader, secret) {
  const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex');
  return timingSafeEqual(Buffer.from(signatureHeader || ''), Buffer.from(expected));
}
```

**اعتبارسنجی در Python:**
```python
import hmac, hashlib

def verify_kardo_signature(raw_body: bytes, signature_header: str, secret: str) -> bool:
    expected = "sha256=" + hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(signature_header or "", expected)
```
