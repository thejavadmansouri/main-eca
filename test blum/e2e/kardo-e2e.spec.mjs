import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pwConfig, {
  API_URL,
  STANDALONE_PORT,
  WEB_PORT,
  loadPlaywright,
  pickAvailablePort,
  resolveBrowserExecutable,
} from '../playwright.config.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEST_BLUM_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(TEST_BLUM_DIR, '..');
const WEB_DIR = path.join(REPO_ROOT, 'apps', 'web');

const childProcs = [];
let browser = null;
let standaloneUrl = `http://127.0.0.1:${STANDALONE_PORT}`;
let webUrl = `http://127.0.0.1:${WEB_PORT}`;

function killProcessTree(proc) {
  if (!proc || proc.killed || !proc.pid) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    // ignore cleanup errors
  }
}

function cleanupAllServers() {
  while (childProcs.length > 0) {
    killProcessTree(childProcs.pop());
  }
}

process.on('SIGINT', () => {
  cleanupAllServers();
  process.exit(130);
});
process.on('SIGTERM', () => {
  cleanupAllServers();
  process.exit(143);
});

async function waitForHttpReady(url, label, timeoutMs = 45_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for ${label} at ${url}`);
}

function startViteStandalone(port) {
  const viteBin = path.join(TEST_BLUM_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
  assert.ok(fs.existsSync(viteBin), `Vite binary not found at ${viteBin}`);
  const proc = spawn(
    process.execPath,
    [viteBin, '--port', String(port), '--host', '127.0.0.1', '--strictPort'],
    {
      cwd: TEST_BLUM_DIR,
      stdio: 'pipe',
      windowsHide: true,
      env: { ...process.env, VITE_BASE_PATH: '/' },
    },
  );
  childProcs.push(proc);
  return proc;
}

function startWebStandalone(port) {
  const startScript = path.join(WEB_DIR, 'scripts', 'start.mjs');
  assert.ok(fs.existsSync(startScript), `apps/web start script not found at ${startScript}`);
  const proc = spawn(process.execPath, [startScript], {
    cwd: WEB_DIR,
    stdio: 'pipe',
    windowsHide: true,
    env: {
      ...process.env,
      PORT: String(port),
      HOSTNAME: '127.0.0.1',
      NODE_ENV: 'production',
    },
  });
  childProcs.push(proc);
  return proc;
}

function attachErrorCollector(page) {
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (err) => {
    pageErrors.push(err?.stack || err?.message || String(err));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    } else if (msg.type() === 'warning' && /THREE\.Color|Unable to parse color|var\(--/i.test(msg.text())) {
      consoleErrors.push(`THREE_COLOR_WARN: ${msg.text()}`);
    }
  });
  return {
    assertZeroErrors(contextLabel) {
      assert.deepEqual(pageErrors, [], `${contextLabel}: uncaught pageerrors detected`);
      assert.deepEqual(consoleErrors, [], `${contextLabel}: console.error / Three color warnings detected`);
    },
  };
}

async function setupApiMocks(context) {
  const capturedPosts = [];
  const capturedOffcuts = [];

  await context.route(`${API_URL}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method().toUpperCase();

    const origin = req.headers()['origin'] || webUrl;
    const acrh = req.headers()['access-control-request-headers'] || 'Authorization, Content-Type';
    const corsHeaders = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': acrh,
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    };

    const json = (status, data) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify(data),
      });

    if (method === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: corsHeaders,
      });
    }

    if (pathname === '/auth/me') {
      return json(200, {
        id: 'usr-admin-1',
        username: 'admin',
        fullName: 'مدیر آزمایشی',
        role: 'ADMIN',
      });
    }

    if (
      pathname === '/companies/installation/modules' ||
      pathname.includes('/installation-modules') ||
      pathname.includes('/companies/modules')
    ) {
      return json(200, {
        modules: [
          'inventory',
          'production',
          'accounting',
          'treasury',
          'purchase',
          'sales',
          'shop',
          'crm',
          'hr',
          'appointments',
        ],
      });
    }

    if (pathname === '/shop-settings') {
      return json(200, {
        storedUnit: 'RIAL',
        panelUnit: 'TOMAN',
        siteUnit: 'TOMAN',
        companyName: 'کارگاه کاردو',
      });
    }

    if (pathname === '/warehouses') {
      return json(200, [
        { id: 'wh-main', code: 'MAIN', name: 'انبار مرکزی', isActive: true },
      ]);
    }

    if (pathname === '/inventory/stock' || pathname === '/inventory/current-stock') {
      return json(200, {
        data: [
          {
            id: 'stk-white-16',
            quantity: 12,
            product: {
              id: 'prd-white-16',
              sku: 'KAI-MAT-WHITE_16',
              name: 'ورق ام‌دی‌اف سفید ۱۶ میل',
              unit: 'ورق',
            },
            location: {
              id: 'loc-a1',
              name: 'قفسه A1 - سالن ورق',
              warehouse: { id: 'wh-main', name: 'انبار مرکزی' },
            },
          },
        ],
        meta: { total: 1, page: 1, limit: 200 },
      });
    }

    if (pathname === '/wood-industry/offcuts' && method === 'GET') {
      return json(200, [
        {
          id: 'off-srv-1',
          barcode: 'OFC-1405-001',
          materialType: 'white_16',
          lengthMm: 1100,
          widthMm: 520,
          thicknessMm: 16,
          grainDirection: 'NONE',
          status: 'AVAILABLE',
          shelfLocation: 'قفسه پرتی B2',
        },
      ]);
    }

    if (pathname === '/wood-industry/offcuts' && method === 'POST') {
      const body = req.postDataJSON();
      capturedOffcuts.push(body);
      return json(201, {
        id: 'off-srv-new',
        barcode: 'OFC-1405-099',
        ...body,
        status: 'AVAILABLE',
      });
    }

    if (pathname === '/wood-industry/orders' && method === 'POST') {
      const body = req.postDataJSON();
      capturedPosts.push({ url: req.url(), pathname, method, body });
      return json(201, {
        id: 'ord-e2e-1',
        code: '59C01K',
        status: 'DRAFT',
        intakeStage: 'READY_FOR_PRODUCTION',
        trackingToken: 'trk-e2e-59c01k',
        projectTitle: body?.projectTitle || 'سفارش تست',
        customerName: body?.customerName || 'مشتری تست',
        salePrice: body?.salePrice ?? 0,
      });
    }

    if (pathname === '/purchases' || pathname === '/inventory/out') {
      capturedPosts.push({ url: req.url(), pathname, method, body: req.postDataJSON() });
      return json(403, { message: 'FORBIDDEN_ENDPOINT' });
    }

    if (pathname === '/wood-industry/orders' && method === 'GET') {
      return json(200, []);
    }

    if (pathname === '/wood-industry/workstations' && method === 'GET') {
      return json(200, [
        { id: 'ws-saw', code: 'SAW', title: 'برش پنل‌بر', order: 1, isActive: true },
        { id: 'ws-cnc', code: 'CNC', title: 'CNC', order: 2, isActive: true },
        { id: 'ws-edge', code: 'EDGE', title: 'نوار PVC', order: 3, isActive: true },
      ]);
    }

    if (
      pathname === '/wood-industry/service-rates' ||
      pathname === '/wood-industry/workshop-service-rates' ||
      pathname === '/pricing/workshop-services'
    ) {
      return json(200, []);
    }

    if (
      pathname === '/sales/customer-categories/active' ||
      pathname === '/customers/categories/active' ||
      pathname === '/customers/active-categories'
    ) {
      return json(200, []);
    }

    if (pathname === '/customers/lookup') {
      return json(200, { exactMatch: null, similarCustomers: [] });
    }

    if (pathname === '/customers/search') {
      return json(200, { data: [], total: 0 });
    }

    if (pathname === '/customers') {
      return json(200, []);
    }

    if (pathname === '/manufacturing/boms' || pathname === '/boms') {
      return json(200, []);
    }

    if (pathname === '/products' || pathname === '/products/search') {
      return json(200, { data: [], meta: { total: 0 } });
    }

    if (pathname.startsWith('/wood-industry/public/designer-orders/__health__')) {
      return json(404, { statusCode: 404, message: 'Not Found' });
    }

    // Fallback clean JSON for any auxiliary dashboard polls
    return json(200, []);
  });

  // Also intercept localhost:3000 in case any module resolves localhost instead of 127.0.0.1
  await context.route('http://localhost:3000/**', async (route) => {
    const req = route.request();
    const redirectedUrl = req.url().replace('http://localhost:3000', API_URL);
    const res = await context.request.fetch(redirectedUrl, {
      method: req.method(),
      headers: req.headers(),
      data: req.postDataBuffer() || undefined,
    }).catch(() => null);
    if (res) {
      return route.fulfill({
        status: res.status(),
        headers: res.headers(),
        body: await res.body(),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  return { capturedPosts, capturedOffcuts };
}

async function checkVisibleButtonsNoOverlapOrClip(page, containerSelector, label) {
  const report = await page.evaluate((sel) => {
    const root = document.querySelector(sel);
    if (!root) return { missing: true };
    const vw = window.innerWidth;
    const docOverflow = document.documentElement.scrollWidth > vw + 2;
    const buttons = [...root.querySelectorAll('button')].filter((el) => {
      const st = window.getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    });

    const clipped = [];
    const overlaps = [];
    const rects = buttons.map((b) => ({
      text: (b.innerText || b.getAttribute('title') || '').trim().slice(0, 30),
      r: b.getBoundingClientRect(),
    }));

    for (const item of rects) {
      if (item.r.left < -2 || item.r.right > vw + 2) {
        clipped.push({ text: item.text, left: item.r.left, right: item.r.right, vw });
      }
    }

    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i].r;
        const b = rects[j].r;
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 2 && oy > 2) {
          overlaps.push({ a: rects[i].text, b: rects[j].text, ox, oy });
        }
      }
    }
    return { missing: false, docOverflow, clipped, overlaps, count: rects.length };
  }, containerSelector);

  assert.equal(report.missing, false, `${label}: container ${containerSelector} missing`);
  assert.equal(report.docOverflow, false, `${label}: horizontal document overflow detected`);
  assert.deepEqual(report.clipped, [], `${label}: clipped buttons detected`);
  assert.deepEqual(report.overlaps, [], `${label}: overlapping buttons detected`);
  assert.ok(report.count >= 2, `${label}: expected visible buttons inside ${containerSelector}`);
}

before(async () => {
  const executablePath = resolveBrowserExecutable();
  assert.ok(executablePath, 'System Chrome or Edge executable is required for M6 E2E');
  const pw = loadPlaywright();

  const [standalonePort, webPort] = await Promise.all([
    pickAvailablePort(STANDALONE_PORT, '127.0.0.1'),
    pickAvailablePort(WEB_PORT, '127.0.0.1'),
  ]);
  standaloneUrl = `http://127.0.0.1:${standalonePort}`;
  webUrl = `http://127.0.0.1:${webPort}`;

  startViteStandalone(standalonePort);
  startWebStandalone(webPort);
  await Promise.all([
    waitForHttpReady(standaloneUrl, 'test blum Vite dev server'),
    waitForHttpReady(`${webUrl}/login`, 'apps/web Next.js standalone server'),
  ]);

  browser = await pw.chromium.launch({
    executablePath,
    headless: true,
    args: pwConfig.use.launchOptions.args,
  });
});

after(async () => {
  if (browser) {
    await browser.close().catch(() => {});
    browser = null;
  }
  cleanupAllServers();
});

test('M6 E2E — Standalone :5173 (Responsive, 2D Plan, 3D Viewport, Validation, Nesting, Stock locationName, 50x50 Label, ERP Sync)', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const { capturedPosts } = await setupApiMocks(context);
  const page = await context.newPage();
  const errs = attachErrorCollector(page);

  try {
    // Seed onboarding seen + print interceptor before loading
    await page.addInitScript(() => {
      localStorage.setItem('kardo_onboarding_seen', '1');
      localStorage.setItem('kardo_bridge_token', 'e2e-jwt-token');
      localStorage.setItem('kardo_bridge_settings', JSON.stringify({
        baseUrl: 'http://127.0.0.1:3000',
        warehouseId: 'wh-main',
      }));
      window.__printedLabelHtmls = [];
      const origCreateElement = document.createElement.bind(document);
      document.createElement = function patchedCreateElement(tagName, options) {
        const el = origCreateElement(tagName, options);
        if (String(tagName).toLowerCase() === 'iframe') {
          const origContentDocDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentDocument');
          // Wait until appended and contentDocument exists by intercepting appendChild
          el.__isPrintCaptureCandidate = true;
          void origContentDocDesc;
        }
        return el;
      };
      const origAppendChild = Node.prototype.appendChild;
      Node.prototype.appendChild = function patchedAppendChild(node) {
        const res = origAppendChild.call(this, node);
        if (node && node.__isPrintCaptureCandidate && node.contentDocument) {
          const doc = node.contentDocument;
          const origWrite = doc.write.bind(doc);
          doc.write = (html) => {
            window.__printedLabelHtmls.push(String(html));
            return origWrite(html);
          };
          if (node.contentWindow) {
            node.contentWindow.print = () => {};
          }
        }
        return res;
      };
    });

    await page.goto(standaloneUrl, { waitUntil: 'networkidle' });

    // 1. TopNavbar & workspace tabs load cleanly
    await page.getByRole('button', { name: /۱\. طراحی آشپزخانه/ }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: /۲\. یونیت تک و درب/ }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: /۴\. برش ورق و CNC/ }).waitFor({ state: 'visible' });

    // 2. Narrow viewport check (1024x768 & 768x900): no overlap or horizontal overflow
    for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 900 }]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(150);
      await checkVisibleButtonsNoOverlapOrClip(page, 'header', `TopNavbar @ ${vp.width}x${vp.height}`);
    }

    await page.setViewportSize({ width: 1280, height: 820 });

    // 3. 2D Kitchen Plan: add a ready design unit, zoom & drag
    const firstDesignCard = page.locator('aside button').filter({ hasText: /cm/ }).first();
    await firstDesignCard.click();
    await page.waitForTimeout(200);

    // Check KitchenPlan2D SVG renders and responds to wheel zoom + drag
    const planSvg = page.locator('svg[style*="height: 100%"]').first();
    await planSvg.waitFor({ state: 'visible' });
    const box = await planSvg.boundingBox();
    assert.ok(box && box.width > 200 && box.height > 200, 'KitchenPlan2D SVG should have non-zero bounds');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -120);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 25, box.y + box.height / 2 + 10);
    await page.mouse.up();

    // 4. 3D Viewport (KitchenWallLayout3D + single-unit Viewport3D): zero Three.js var(--t-...) errors
    await page.getByRole('button', { name: 'نمای ۳D' }).click();
    await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 15_000 });
    const canvas3dBox = await page.locator('canvas').first().boundingBox();
    assert.ok(canvas3dBox && canvas3dBox.width > 100 && canvas3dBox.height > 100, '3D Canvas should render');

    // Switch to single-unit tab and verify singleModeBar at 768px + Viewport3D canvas
    await page.getByRole('button', { name: /۲\. یونیت تک و درب/ }).click();
    await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 15_000 });
    await page.setViewportSize({ width: 768, height: 900 });
    await page.waitForTimeout(150);
    const singleOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    assert.equal(singleOverflow, false, 'single-unit mode should not overflow horizontally at 768px');
    await page.setViewportSize({ width: 1280, height: 820 });

    // 5. DesignValidationPanel: switch back to Kitchen Plan, trigger validation (with overflow blocker)
    await page.getByRole('button', { name: /۱\. طراحی آشپزخانه/ }).click();
    await page.getByRole('button', { name: /اتاق و پنجره/ }).click();
    await page.getByRole('button', { name: '3 متر' }).click();
    await page.getByRole('button', { name: /بازرسی/ }).click();
    await page.getByRole('heading', { name: 'بازرسی طراحی' }).waitFor({ state: 'visible' });
    await page.getByTitle('بستن').click();

    // 6. Sync kitchen to order & open NestingPanel + Offcuts + ERP Stock (locationName) + 50x50 label
    await page.getByRole('button', { name: /ثبت کل آشپزخانه در سفارش/ }).click();
    await page.getByRole('button', { name: /۴\. برش ورق و CNC/ }).click();
    await page.getByRole('button', { name: 'تنظیمات برش' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'تنظیمات برش' }).click();

    // Open Offcut Inventory panel
    await page.getByRole('button', { name: /انبار پرتی‌ها/ }).click();
    await page.waitForTimeout(150);

    // Open ERP Stock Panel and verify row.locationName renders
    await page.getByRole('button', { name: /ورق از کاردو ERP/ }).click();
    await page.getByRole('heading', { name: /ورق‌های انبار کاردو/ }).waitFor({ state: 'visible' });
    const readStockBtn = page.getByRole('button', { name: /خواندن موجودی/ });
    await readStockBtn.waitFor({ state: 'visible' });
    await page.waitForFunction(
      () => {
        const sel = [...document.querySelectorAll('select')].find((s) =>
          [...s.options].some((o) => o.value === 'wh-main'),
        );
        return Boolean(sel && sel.value === 'wh-main');
      },
      { timeout: 10_000 },
    );
    await readStockBtn.click();
    await page.getByText('قفسه A1 - سالن ورق').waitFor({ state: 'visible' });
    // Close ERP Stock Panel via modal header close button (ancestor::div[3]/button)
    await page
      .locator('h3:has-text("ورق‌های انبار کاردو")')
      .locator('xpath=ancestor::div[3]/button')
      .click();
    await page.getByRole('heading', { name: /ورق‌های انبار کاردو/ }).waitFor({ state: 'hidden' });

    // Print a 50x50 label from a nested part (<g> with <clipPath> represents a placed part, not the offcut button)
    const nestedPartGroup = page
      .locator('g[style*="cursor: pointer"]')
      .filter({ has: page.locator('clipPath') })
      .first();
    await nestedPartGroup.waitFor({ state: 'visible', timeout: 10_000 });
    await nestedPartGroup.click({ force: true });
    await page.getByRole('button', { name: /چاپ آنی لیبل ۵×۵/ }).click();
    await page.waitForFunction(() => (window.__printedLabelHtmls || []).length > 0, { timeout: 10_000 });
    const printedHtml = await page.evaluate(() => window.__printedLabelHtmls[0]);
    assert.ok(printedHtml.includes('size: 50mm 50mm'), '50x50 @page size missing');
    assert.ok(!/#(?:fefce8|fafafa|0284c7|eee|999)/i.test(printedHtml), '50x50 label must be strict B&W');
    const qrPayloadMatch = printedHtml.match(/data-qr-payload="([^"]*)"/);
    assert.ok(qrPayloadMatch && qrPayloadMatch[1].length > 0, 'QR payload attribute missing');
    assert.ok(!/https?:\/\/|\{|\}/i.test(qrPayloadMatch[1]), 'QR payload must be raw piece barcode, never URL/JSON');
    assert.ok(printedHtml.includes('data-edge-side="L1"'), 'Edge indicator L1 missing');

    // 7. KardoSyncModal: open via OrderListPanel, verify no DO-2026-0007, submit order -> POST /wood-industry/orders
    await page.getByRole('button', { name: /۱\. طراحی آشپزخانه/ }).click();
    await page.getByRole('button', { name: /سبد پروژه/ }).click();
    const syncBtn = page.getByRole('button', { name: /ارسال و مرحله‌بندی در کاردو ERP/ }).first();
    await syncBtn.click();
    await page.getByRole('button', { name: 'ارسال سفارش به کاردو' }).waitFor({ state: 'visible' });
    const modalText = await page.locator('body').innerText();
    assert.equal(modalText.includes('DO-2026-0007'), false, 'Fake DO-2026-0007 must not appear');

    // Fill customer details and submit
    const nameInput = page.locator('input[placeholder="نام مشتری"]').first();
    await nameInput.fill('مشتری تست E2E');
    const phoneInput = page.locator('input[placeholder="0912..."]').first();
    await phoneInput.fill('09123456789');
    await page.getByRole('button', { name: 'ارسال سفارش به کاردو' }).click();
    await page.getByText('59C01K').first().waitFor({ state: 'visible', timeout: 10_000 });

    const orderPost = capturedPosts.find((p) => p.pathname === '/wood-industry/orders');
    assert.ok(orderPost, 'Expected POST /wood-industry/orders call');
    assert.equal(orderPost.body.currencyUnit, undefined, 'currencyUnit must not be sent in CreateWoodOrderDto');
    assert.ok(orderPost.body.clientRequestId, 'clientRequestId UUID required');
    assert.ok(!JSON.stringify(orderPost.body).includes('TECH_APPROVED'), 'Must never spoof TECH_APPROVED');
    assert.equal(
      capturedPosts.some((p) => p.pathname === '/purchases' || p.pathname === '/inventory/out'),
      false,
      'Must never call POST /purchases or POST /inventory/out',
    );

    errs.assertZeroErrors('Standalone :5173');
  } finally {
    await context.close();
  }
});

test('M6 E2E — Integrated ModernOrderWizard :3001 (Step 1 -> Step 2 studio_3d iframe -> Step 3 submit)', async () => {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const { capturedPosts } = await setupApiMocks(context);
  const page = await context.newPage();
  const errs = attachErrorCollector(page);

  try {
    // Seed auth store so AdminLayout renders /admin/wood-industry directly
    await page.addInitScript(() => {
      localStorage.setItem(
        'auto-parts-auth',
        JSON.stringify({
          state: {
            token: 'e2e-admin-jwt',
            user: {
              id: 'usr-admin-1',
              username: 'admin',
              fullName: 'مدیر کارگاه',
              role: 'ADMIN',
            },
          },
          version: 0,
        }),
      );
    });

    await page.goto(`${webUrl}/admin/wood-industry`, { waitUntil: 'networkidle' });

    // Open ModernOrderWizard
    await page.getByRole('button', { name: 'ثبت سفارش ساخت جدید' }).click();

    // Discard draft banner if present
    const discardBtn = page.getByRole('button', { name: 'صرف‌نظر و حذف' });
    if (await discardBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      await discardBtn.click();
    }

    // Step 1: Select DIRECT, fill customer name, phone, project title -> ادامه
    await page.getByRole('button', { name: 'مشتری مستقیم' }).click();
    await page.locator('#order-customer-name').fill('مشتری تست ویزارد');
    await page.getByLabel('شماره همراه مشتری نهایی').fill('09123334455');
    await page.locator('#project-title').fill('آشپزخانه مدرن E2E');
    await page.getByRole('button', { name: /ادامه/ }).click();

    // Step 2: Select studio_3d ("طراحی کامل آشپزخانه و 3D (کاردو دیزاین)")
    await page.getByRole('heading', { name: /طراحی کامل آشپزخانه و 3D/ }).click();

    const studioIframeEl = page.locator('iframe[src*="/designer/index.html?embed=kardo-wizard"]');
    await studioIframeEl.waitFor({ state: 'visible', timeout: 15_000 });

    // Verify KARDO_STEP2_INIT handshake completed (badge updates to متصل و همگام با سفارش)
    await page.getByText('متصل و همگام با سفارش').waitFor({ state: 'visible', timeout: 15_000 });

    const frame = page.frameLocator('iframe[src*="/designer/index.html?embed=kardo-wizard"]');
    // Verify standalone outer chrome is hidden inside embedded iframe
    assert.equal(
      await frame.getByRole('button', { name: 'مراحل تولید', exact: true }).count(),
      0,
      'Embedded mode must hide standalone مراحل تولید button',
    );
    assert.equal(
      await frame.getByText('طراحی و تولید کابینت').count(),
      0,
      'Embedded mode must hide standalone brand subtitle',
    );

    // Design inside iframe: if sidebar shows ready designs click one, else add another unit or sync existing kitchen, then commit to Step 3
    const iframeDesignCard = frame.locator('aside button').filter({ hasText: /cm/ }).first();
    if (await iframeDesignCard.isVisible().catch(() => false)) {
      await iframeDesignCard.click();
    }
    await frame.getByRole('button', { name: /ثبت کل آشپزخانه در سفارش/ }).click();
    await frame.getByRole('button', { name: /ثبت و انتقال به مرحله ۳/ }).click();

    // Step 3: Verify wizard transitioned to Step 3 ("قیمت و شرایط سفارش")
    await page.getByText('قیمت و شرایط سفارش').waitFor({ state: 'visible', timeout: 15_000 });

    // Fill any missing rates ("تعیین نشده") so pricesComplete becomes true
    const missingRateInputs = page.locator('input[placeholder="تعیین نشده"]');
    const rateCount = await missingRateInputs.count();
    for (let i = 0; i < rateCount; i++) {
      const inp = missingRateInputs.nth(i);
      if (await inp.isVisible()) {
        await inp.fill('1000000');
      }
    }

    // Submit order
    const submitBtn = page.getByRole('button', {
      name: /ثبت و صدور پیش‌فاکتور رسمی|ثبت سفارش و پیگیری مجوز تولید/,
    });
    await submitBtn.click();

    // Wait for POST /wood-industry/orders and post-submit guidance dialog showing Crockford code
    await page.getByText('59C01K').first().waitFor({ state: 'visible', timeout: 15_000 });

    const wizardPost = capturedPosts.find((p) => p.pathname === '/wood-industry/orders');
    assert.ok(wizardPost, 'ModernOrderWizard must POST /wood-industry/orders');
    assert.match(wizardPost.body.clientRequestId, /^[0-9a-f-]{36}$/i);
    assert.ok(Array.isArray(wizardPost.body.cuttingRows) && wizardPost.body.cuttingRows.length > 0, 'cuttingRows must be populated from studio_3d');
    assert.ok(wizardPost.body.salePrice > 0, 'salePrice must be > 0');
    assert.equal(wizardPost.body.currencyUnit, undefined, 'currencyUnit must not be present on CreateWoodOrderDto');
    // Verify no forged TECH_APPROVED approval exists (issue code CNC_DEPTH_NOT_TECH_APPROVED is expected for unapproved ops)
    assert.equal(
      /"TECH_APPROVED"/.test(JSON.stringify(wizardPost.body)),
      false,
      'Wizard submission must never forge TECH_APPROVED status/depthSource',
    );
    for (const row of wizardPost.body.cuttingRows) {
      assert.notEqual(row.designSnapshot?.readiness?.production, 'TECH_APPROVED');
      for (const op of row.designSnapshot?.cncOps || []) {
        assert.notEqual(op.depthSource, 'TECH_APPROVED');
        assert.equal(op.approvedBy, undefined);
        assert.equal(op.approvedAt, undefined);
      }
    }
    const firstRow = wizardPost.body.cuttingRows[0];
    assert.ok(firstRow.designSnapshot && firstRow.designSnapshot.geometry, 'designSnapshot must be attached to cuttingRows');

    errs.assertZeroErrors('Integrated ModernOrderWizard :3001');
  } finally {
    await context.close();
  }
});
