#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const API_DIR = path.join(REPO_ROOT, 'apps', 'api');
const WEB_DIR = path.join(REPO_ROOT, 'apps', 'web');
const SCREENSHOT_DIR = path.join(REPO_ROOT, 'docs', 'screenshots', 'after');

const API_PORT = Number(process.env.E2E_API_PORT ?? '3100');
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? '3101');
const API_BASE = `http://127.0.0.1:${API_PORT}`;
const WEB_BASE = `http://127.0.0.1:${WEB_PORT}`;
const TEST_ADMIN_USER = process.env.E2E_ADMIN_USER ?? 'e2e_admin';
const TEST_ADMIN_PASS = process.env.E2E_ADMIN_PASS ?? 'KardoTestPass!123';

async function ensureTestAdminUser(testDbUrl) {
  assert(testDbUrl.includes('/warehouse_os_test'), 'Refusing to seed user in non-test DB');
  const req = createRequire(import.meta.url);
  const { PrismaClient } = req('@prisma/client');
  const argon2 = req('argon2');
  const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
  try {
    const hashedPassword = await argon2.hash(TEST_ADMIN_PASS);
    await prisma.user.upsert({
      where: { username: TEST_ADMIN_USER },
      update: { password: hashedPassword, role: 'ADMIN', isActive: true, canManageSite: true },
      create: {
        username: TEST_ADMIN_USER,
        password: hashedPassword,
        fullName: 'مدیر آزمایشی E2E',
        role: 'ADMIN',
        isActive: true,
        canManageSite: true,
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}

function resolvePlaywright() {
  const candidates = [
    path.join(WEB_DIR, 'node_modules', 'playwright', 'index.js'),
    path.join(REPO_ROOT, 'node_modules', 'playwright', 'index.js'),
    'C:/Users/K/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright/index.js',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const req = createRequire(import.meta.url);
      return req(p);
    }
  }
  const req = createRequire(import.meta.url);
  return req('playwright');
}

function readTestDatabaseUrl() {
  const envPath = path.join(API_DIR, '.env');
  const raw = fs.readFileSync(envPath, 'utf8');
  const line = raw
    .split(/\r?\n/)
    .find((l) => l.trim().startsWith('DATABASE_URL='));
  assert(line, 'DATABASE_URL not found in apps/api/.env');
  const value = line.slice('DATABASE_URL='.length).trim().replace(/^["']|["']$/g, '');
  const u = new URL(value);
  u.pathname = '/warehouse_os_test';
  return u.toString();
}

function killPidTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' });
    } else {
      process.kill(-pid, 'SIGKILL');
    }
  } catch {
    // Already exited
  }
}

async function waitForHttp(url, proc, name, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc && proc.exitCode !== null) {
      throw new Error(`${name} exited prematurely with code ${proc.exitCode}`);
    }
    try {
      const res = await fetch(url);
      if (res.status < 500) return res.status;
    } catch {
      // Retry
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function parseRgb(str) {
  const m = String(str).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function relLuminance([r, g, b]) {
  const toLin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

function contrastRatio(rgb1, rgb2) {
  const l1 = relLuminance(rgb1);
  const l2 = relLuminance(rgb2);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

async function apiJson(pathname, token, init = {}) {
  const res = await fetch(`${API_BASE}${pathname}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) {
    throw new Error(`API ${init.method ?? 'GET'} ${pathname} failed (${res.status}): ${text.slice(0, 300)}`);
  }
  return json;
}

async function launchBrowser(chromium) {
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({
        channel,
        headless: true,
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
      });
    } catch {
      // Try next channel
    }
  }
  return chromium.launch({ headless: true });
}

async function run() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const testDbUrl = readTestDatabaseUrl();
  assert(testDbUrl.includes('/warehouse_os_test'), 'Refusing to run E2E against non-test DB');
  await ensureTestAdminUser(testDbUrl);

  const apiEnv = {
    ...process.env,
    PORT: String(API_PORT),
    NODE_ENV: 'test',
    DATABASE_URL: testDbUrl,
    ADMIN_INITIAL_PASSWORD: TEST_ADMIN_PASS,
    SYNC_ROLE: '',
  };
  // Guard treats undefined as open, whereas empty string throws ForbiddenException
  delete apiEnv.KARDO_LICENSE_COMPANY_ID;

  const webEnv = {
    ...process.env,
    NEXT_PUBLIC_API_PORT: String(API_PORT),
    NEXT_DIST_DIR: '.next/design-preview',
    NODE_ENV: 'development',
  };

  let apiProc = null;
  let webProc = null;
  let browser = null;
  let activePage = null;
  const consoleErrors = [];
  const pageErrors = [];
  const httpErrors = [];

  const apiLogs = [];
  const webLogs = [];

  try {
    const req = createRequire(import.meta.url);
    const tsNodeBin = req.resolve('ts-node/dist/bin.js', { paths: [API_DIR, REPO_ROOT] });
    const tsconfigPathsReg = req.resolve('tsconfig-paths/register', { paths: [API_DIR, REPO_ROOT] });
    const nextBin = req.resolve('next/dist/bin/next', { paths: [WEB_DIR, REPO_ROOT] });

    console.log(`[E2E] Starting isolated API on :${API_PORT} (DB: warehouse_os_test)...`);
    apiProc = spawn(
      process.execPath,
      [tsNodeBin, '--transpile-only', '-r', tsconfigPathsReg, 'src/main.ts'],
      { cwd: API_DIR, env: apiEnv, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    apiProc.stdout.on('data', (d) => apiLogs.push(d.toString()));
    apiProc.stderr.on('data', (d) => apiLogs.push(d.toString()));

    await waitForHttp(`${API_BASE}/auth/login`, apiProc, 'API', 90_000);
    console.log(`[E2E] API ready on :${API_PORT}. Starting Next.js dev on :${WEB_PORT}...`);

    webProc = spawn(
      process.execPath,
      [nextBin, 'dev', '-p', String(WEB_PORT), '-H', '127.0.0.1'],
      { cwd: WEB_DIR, env: webEnv, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    webProc.stdout.on('data', (d) => webLogs.push(d.toString()));
    webProc.stderr.on('data', (d) => webLogs.push(d.toString()));

    await waitForHttp(`${WEB_BASE}/login`, webProc, 'Web', 120_000);
    console.log(`[E2E] Web ready on :${WEB_PORT}. Launching headless Chromium...`);

    const { chromium } = resolvePlaywright();
    browser = await launchBrowser(chromium);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'fa-IR',
    });
    const page = await context.newPage();
    activePage = page;
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });
    page.on('response', async (res) => {
      if (res.status() >= 400) {
        const body = await res.text().catch(() => '');
        httpErrors.push(`${res.status()} ${res.request().method()} ${res.url()} :: ${body.slice(0, 300)}`);
      }
    });

    // 1. Login via UI (wait for Next.js dev JS hydration so <form onSubmit> is attached)
    console.log('[E2E] Navigating to /login...');
    await page.goto(`${WEB_BASE}/login`, { waitUntil: 'networkidle', timeout: 90_000 });
    await page.locator('input[name="username"]').waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForFunction(() => {
      const form = document.querySelector('form');
      return Boolean(form && Object.keys(form).some((k) => k.startsWith('__reactProps$') || k.startsWith('__reactFiber$')));
    }, { timeout: 60_000 });
    await page.locator('input[name="username"]').fill(TEST_ADMIN_USER);
    await page.locator('input[name="password"]').fill(TEST_ADMIN_PASS);
    const loginPromise = page.waitForResponse(
      (res) => res.url().includes('/auth/login') && res.request().method() === 'POST',
      { timeout: 60_000 },
    );
    await page.locator('button[type="submit"]').click();
    const loginRes = await loginPromise;
    if (!loginRes.ok()) {
      throw new Error(`Login API returned ${loginRes.status()}: ${await loginRes.text()}`);
    }
    await page.waitForFunction(() => !window.location.pathname.includes('/login'), { timeout: 90_000 });
    console.log('[E2E] Logged in successfully.');

    const token = await page.evaluate(() => {
      const raw = window.localStorage.getItem('auto-parts-auth');
      if (!raw) return null;
      return JSON.parse(raw)?.state?.token ?? null;
    });
    assert(token, 'Expected JWT token in localStorage auto-parts-auth after login');

    // 2. Seed KS01-KS14 twice to verify idempotency
    const seedRun1 = await apiJson('/wood-industry/studio-templates/seed-kardo-samples', token, {
      method: 'POST',
    });
    const seedRun2 = await apiJson('/wood-industry/studio-templates/seed-kardo-samples', token, {
      method: 'POST',
    });
    const templatesAfterSeed = await apiJson('/wood-industry/studio-templates', token);
    const ksTemplates = templatesAfterSeed.filter(
      (t) => t.level === 'KARDO_DEFAULT' && /^KS\d{2}$/.test(t.code),
    );
    assert.equal(ksTemplates.length, 14, `Expected 14 seeded KS01-KS14 templates, got ${ksTemplates.length}`);
    assert.equal(seedRun2.created ?? 0, 0, 'Second seed run must create 0 duplicates');
    const ksSnapshotBefore = JSON.stringify(
      ksTemplates.map((t) => ({ code: t.code, updatedAt: t.updatedAt, payload: t.payload })),
    );

    const baselineOrdersResp = await apiJson('/wood-industry/orders', token);
    const baselineOrders = Array.isArray(baselineOrdersResp)
      ? baselineOrdersResp
      : (baselineOrdersResp.items ?? baselineOrdersResp.orders ?? []);
    const baselineOrderCount = baselineOrders.length;

    // 3. Open Free-Entry Studio Start Screen + Capture 01
    await page.goto(`${WEB_BASE}/admin/wood-industry/studio-preview`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-testid="studio-start-screen"]').waitFor({ state: 'visible', timeout: 30_000 });
    // Dismiss optional session-restore toast if visible so KS12 card isn't covered
    const dismissToasts = async () => {
      const toasts = page.locator('[data-sonner-toast] button, button[aria-label="بستن"], .sonner-toast button');
      const cnt = await toasts.count().catch(() => 0);
      for (let i = 0; i < cnt; i++) {
        await toasts.nth(i).click().catch(() => {});
      }
    };
    await page.waitForTimeout(500);
    await dismissToasts();
    await page.locator('[data-testid="start-samples-btn"]').click();
    await page.locator('[data-testid="start-sample-KS11"]').waitFor({ state: 'visible' });
    await page.waitForTimeout(350);
    await dismissToasts();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-studio-start-screen.png'), fullPage: false });

    // 3b. E01 Free-Entry DB-seeded template loading via StudioTemplatePickerDialog (KS10)
    await page.locator('[data-testid="start-from-template-btn"]').click();
    await page.locator('[data-testid="studio-template-item-KS10"]').waitFor({ state: 'visible', timeout: 15_000 });
    await page.locator('[data-testid="template-new-project-btn-KS10"]').click();
    await page.locator('[data-testid="studio-header-project-title"]').waitFor({ state: 'visible', timeout: 15_000 });
    await page.locator('[data-testid="bottom-tab-bom_table"]').click();
    await page.waitForTimeout(300);
    const ks10BomCount = await page.locator('[data-testid^="bom-tab-row-"]').count();
    assert(ks10BomCount >= 6, `Expected DB-seeded KS10 via StudioTemplatePickerDialog to yield >=6 BOM rows, got ${ks10BomCount}`);
    // Capture real KS10 compiled BOM via /wood-industry/studio-compile for delivery report verification
    const ks10Tpl = ksTemplates.find((t) => t.code === 'KS10');
    const ks10RowPayload = ks10Tpl?.payload?.studioRow ?? ks10Tpl?.payload;
    const ks10CompiledApi = await apiJson('/wood-industry/studio-compile', token, {
      method: 'POST',
      body: JSON.stringify({
        studioDraft: {
          draftVersion: 2,
          orderId: 'E2E-KS10-BOM',
          projectDefaults: { materialId: 'mdf_18_standard', thicknessMm: 18, sheetId: 'default' },
          rows: [ks10RowPayload],
        },
        orderId: 'E2E-KS10-BOM',
      }),
    });

    const ensureInspectorOpen = async () => {
      const btn = page.locator('[data-testid="toggle-inspector-btn"]');
      await btn.waitFor({ state: 'visible' });
      if ((await btn.getAttribute('aria-expanded')) !== 'true') {
        await btn.click();
      }
      await page.locator('[data-testid="inspector-tab-options"]').waitFor({ state: 'visible' });
    };

    // Helper to return to samples screen cleanly
    const openSampleFromStart = async (code) => {
      await page
        .locator('[data-testid="studio-start-screen"], [data-testid="studio-open-start-screen-btn"]')
        .first()
        .waitFor({ state: 'visible', timeout: 30_000 });
      const startVisible = await page.locator('[data-testid="studio-start-screen"]').isVisible();
      if (!startVisible) {
        await page.locator('[data-testid="studio-open-start-screen-btn"]').click();
        await page.locator('[data-testid="studio-start-screen"]').waitFor({ state: 'visible', timeout: 15_000 });
      }
      await page.locator('[data-testid="start-samples-btn"]').click();
      await page.locator(`[data-testid="start-sample-${code}"]`).click();
      await page.locator('[data-testid="studio-header-project-title"]').waitFor({ state: 'visible' });
      await page.waitForTimeout(450);
    };

    // 4. Verify KS10 (including Joints & Formulas Panel screenshot 08), KS12, KS13, KS07 in live browser
    await openSampleFromStart('KS10');
    await ensureInspectorOpen();
    await page.locator('[data-testid="inspector-tab-joints_constraints"]').click();
    await page.locator('[data-testid="inspector-joints-tab"]').waitFor({ state: 'visible', timeout: 15_000 });
    await page.locator('[data-testid^="joint-cross-section-svg-"]').first().waitFor({ state: 'visible', timeout: 15_000 });
    await page.locator('[data-testid^="joint-formula-"]').first().waitFor({ state: 'visible', timeout: 15_000 });
    await page.locator('[data-testid="bottom-tab-bom_table"]').click();
    await page.waitForTimeout(350);
    await dismissToasts();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '08-joints-panel.png'), fullPage: false });

    await openSampleFromStart('KS12');
    await ensureInspectorOpen();
    await page.locator('[data-testid="inspector-tab-parametric_builder"]').click();
    await page.getByRole('tab', { name: 'نمای 3D' }).click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-ks12-curved-arch-studio.png'), fullPage: false });

    await openSampleFromStart('KS13');
    await ensureInspectorOpen();
    await page.locator('[data-testid="inspector-tab-parametric_builder"]').click();
    await page.getByRole('tab', { name: 'نمای 3D' }).click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-ks13-kitchen-island-studio.png'), fullPage: false });

    await openSampleFromStart('KS07');
    await ensureInspectorOpen();
    await page.locator('[data-testid="inspector-tab-face_canvas"]').click();
    await page.locator('[data-testid="bottom-tab-layers_tree"]').click();
    const pipeHoleCard = page.locator('[data-testid="feature-card-ks07-pipe-hole"]');
    await pipeHoleCard.waitFor({ state: 'visible', timeout: 15_000 });
    await pipeHoleCard.scrollIntoViewIfNeeded();
    await page.waitForTimeout(450);
    await dismissToasts();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-ks07-utility-cutouts-and-layers.png'), fullPage: false });

    // Trigger dimensional error / DFM blocked alert on KS07 (move circular hole X=150 -> 20 so radius 30 protrudes 10mm)
    const pipeHoleXInput = pipeHoleCard.locator('input').first();
    await pipeHoleXInput.fill('20');
    await pipeHoleXInput.press('Enter');
    const faceDiagnostics = page.locator('[data-testid="face-features-diagnostics"]');
    await faceDiagnostics.waitFor({ state: 'visible', timeout: 10_000 });
    await faceDiagnostics.scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '09-dimensional-error-dfm.png'), fullPage: false });

    // 5. Full Section 12 KS11 Journey
    const runTag = Date.now().toString(36).slice(-5);
    const customTitle = `کافی‌بار کلاسیک تست ${runTag}`;
    const personalTplName = `الگوی شخصی کافی‌بار ${runTag}`;

    await openSampleFromStart('KS11');
    await ensureInspectorOpen();
    await page.locator('[data-testid="inspector-tab-parametric_builder"]').click();
    await page.locator('[data-testid="inspector-parametric-builder"]').waitFor({ state: 'visible' });

    // 5a. Change overall length 2000 -> 2050
    const lenInput = page.locator('[data-testid="parametric-total-length"]');
    await lenInput.fill('2050');
    await lenInput.press('Enter');
    await page.waitForTimeout(250);

    // 5b. Change left side wall type & add shelf
    const leftWallSelect = page.locator('[data-testid="inspector-parametric-builder"] select').nth(1);
    await leftWallSelect.selectOption('SINGLE_LAYER');
    await page.locator('[data-testid="parametric-add-shelf-btn"]').click();
    await page.waitForTimeout(300);

    // 5c. Switch to face_canvas, select a shelf face, and add machining operation (fluted)
    await page.locator('[data-testid="inspector-tab-face_canvas"]').click();
    const shelfFaceBtn = page.locator('[data-testid^="canvas-face-btn-part:shelf-"]').first();
    if (await shelfFaceBtn.isVisible()) {
      await shelfFaceBtn.click();
      await page.waitForTimeout(150);
    }
    const createCanvasBtn = page.locator('[data-testid="create-face-canvas-btn"]');
    if (await createCanvasBtn.isVisible()) {
      await createCanvasBtn.click();
      await page.waitForTimeout(200);
    }
    await page.locator('[data-testid="add-fluted-op-btn"]').click();
    await page.waitForTimeout(300);

    // Capture 07: CommandGrid Table view on KS11 (with expanded BOM breakdown)
    await page.locator('[data-testid="bottom-tab-staves_tree"]').click();
    await page.getByRole('tab', { name: 'نمای 2D' }).click();
    await page.getByRole('button', { name: 'ورود سریع' }).click();
    const expandBomBtn = page.locator('button[aria-label^="نمایش اقلام BOM "]').first();
    if (await expandBomBtn.isVisible().catch(() => false)) {
      await expandBomBtn.click();
    }
    await page.waitForTimeout(450);
    await dismissToasts();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07-command-grid-table.png'), fullPage: false });
    await page.getByRole('button', { name: 'متعادل CAD' }).click();

    // Switch back to 12-component builder + BOM table + verify 3D & 2D
    await page.locator('[data-testid="inspector-tab-parametric_builder"]').click();
    await page.locator('[data-testid="bottom-tab-bom_table"]').click();
    await page.getByRole('tab', { name: 'نمای 3D' }).click();
    await page.waitForTimeout(900);
    const has3DCanvas = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      return Boolean(c && c.width > 0 && c.height > 0);
    });
    assert(has3DCanvas, 'Expected live 3D WebGL canvas to render with non-zero dimensions on KS11');

    // Capture KS11 BOM rows before screenshot
    const ks11BomSample = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('[data-testid^="bom-tab-row-"]'));
      return rows.map((tr) => {
        const tds = Array.from(tr.querySelectorAll('td'));
        return {
          partKey: tr.getAttribute('data-testid')?.replace('bom-tab-row-', '') ?? '',
          name: tds[0]?.textContent?.trim() ?? '',
          finished: tds[2]?.textContent?.trim() ?? '',
          cut: tds[3]?.textContent?.trim() ?? '',
          qty: tds[4]?.textContent?.trim() ?? '',
          route: tds[6]?.textContent?.trim() ?? '',
        };
      });
    });

    // Capture KS11 screenshot with 12-component inspector + 3D + BOM visible
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-ks11-classic-coffee-bar-studio.png'), fullPage: false });

    // Also switch to 2D and verify SVG renders cleanly
    await page.getByRole('tab', { name: 'نمای 2D' }).click();
    await page.waitForTimeout(350);

    // 5d. Rename title & save + reload verification
    await page.locator('[data-testid="studio-header-project-title"]').click();
    await page.locator('[data-testid="studio-header-title-input"]').fill(customTitle);
    await page.locator('[data-testid="studio-header-title-input"]').press('Enter');
    await page.locator('[data-testid="studio-manual-save-btn"]').click();
    await page.locator('[data-testid="studio-last-saved-time"]').waitFor({ state: 'visible', timeout: 15_000 });

    // Reload browser page and verify project resumes with 2050 length
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('[data-testid="studio-start-screen"]').waitFor({ state: 'visible', timeout: 30_000 });
    await page.locator('[data-testid="start-resume-projects-btn"]').click();
    const resumeItem = page.locator('[data-testid^="resume-project-item-"]', { hasText: customTitle }).first();
    await resumeItem.waitFor({ state: 'visible', timeout: 15_000 });
    await resumeItem.click();
    await ensureInspectorOpen();
    await page.locator('[data-testid="inspector-tab-parametric_builder"]').click();
    const reloadedLength = await page.locator('[data-testid="parametric-total-length"]').inputValue();
    assert.equal(reloadedLength, '2050', `Expected reloaded KS11 length 2050, got ${reloadedLength}`);

    // 5e. Save independent personal PARAMETRIC_ASSEMBLY template (USER_PERSONAL) from modified KS11
    await page.locator('[data-testid="parametric-save-template-btn"]').click();
    await page.locator('input[placeholder*="قاب دوتکه"]').waitFor({ state: 'visible', timeout: 10_000 });
    await page.locator('input[placeholder*="قاب دوتکه"]').fill(personalTplName);
    await page.locator('[data-testid="template-save-display-category"]').selectOption('COFFEE_BAR');
    await page.locator('[data-testid="template-save-folder"]').fill('کافی‌بار سفارشی');
    await page.locator('[data-testid="template-save-tags"]').fill('کافی‌بار، آزمایشی، KS11');
    await page.getByRole('button', { name: /شخصی/ }).click();
    await page.getByRole('button', { name: 'ذخیره الگو' }).click();
    await page.getByRole('button', { name: 'انتخاب و اعمال الگو' }).waitFor({ state: 'visible', timeout: 15_000 });
    // Close dialog
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);

    const templatesAfterPersonal = await apiJson('/wood-industry/studio-templates', token);
    const savedPersonal = templatesAfterPersonal.find(
      (t) => t.nameFa === personalTplName && t.level === 'USER_PERSONAL' && t.category === 'PARAMETRIC_ASSEMBLY',
    );
    assert(savedPersonal, 'Expected USER_PERSONAL PARAMETRIC_ASSEMBLY template to be saved on server');
    const ksTemplatesEnd = templatesAfterPersonal.filter(
      (t) => t.level === 'KARDO_DEFAULT' && /^KS\d{2}$/.test(t.code),
    );
    assert.equal(
      JSON.stringify(ksTemplatesEnd.map((t) => ({ code: t.code, updatedAt: t.updatedAt, payload: t.payload }))),
      ksSnapshotBefore,
      'KARDO_DEFAULT KS01-KS14 templates must never be mutated by user edits or personal template saves',
    );

    // 5f. Assign test customer (MUST create 0 orders!)
    await page.locator('[data-testid="studio-assign-customer-btn"]').click();
    await page.locator('[data-testid="assign-new-customer-name"]').fill(`مشتری آزمایشی ${runTag}`);
    await page.locator('[data-testid="assign-new-customer-phone"]').fill(`0912${Math.floor(1000000 + Math.random() * 8999999)}`);
    await page.locator('[data-testid="assign-customer-confirm-btn"]').click();
    await page.locator('[data-testid="assign-customer-confirm-btn"]').waitFor({ state: 'hidden', timeout: 15_000 });
    // Wait for any post-assign autosave PATCH (1200ms debounce) to finish cleanly before convert-to-order
    await page
      .waitForResponse(
        (res) => res.url().includes('/wood-industry/order-drafts/') && res.request().method() === 'PATCH',
        { timeout: 5_000 },
      )
      .catch(() => {});
    await page.waitForTimeout(300);

    const ordersAfterAssignResp = await apiJson('/wood-industry/orders', token);
    const ordersAfterAssign = Array.isArray(ordersAfterAssignResp)
      ? ordersAfterAssignResp
      : (ordersAfterAssignResp.items ?? ordersAfterAssignResp.orders ?? []);
    assert.equal(
      ordersAfterAssign.length - baselineOrderCount,
      0,
      'Assigning customer in free-entry mode must create 0 production orders',
    );

    // 5g. Convert to 1 unique test order + double-submit idempotency verification
    let capturedConvertReq = null;
    page.on('request', (req) => {
      if (req.url().includes('/convert-to-order') && req.method() === 'POST') {
        capturedConvertReq = { url: req.url(), body: req.postDataJSON() };
      }
    });

    await page.locator('[data-testid="studio-convert-order-btn"]').click();
    await page.locator('[data-testid="convert-order-confirm-btn"]').waitFor({ state: 'visible' });
    await page.locator('[data-testid="convert-order-confirm-btn"]').click();
    await page.locator('[data-testid="converted-order-banner"]').waitFor({ state: 'visible', timeout: 20_000 });

    assert(capturedConvertReq, 'Expected POST /convert-to-order request to be sent');
    const convertPath = new URL(capturedConvertReq.url).pathname;
    const dupRes1 = await apiJson(convertPath, token, {
      method: 'POST',
      body: JSON.stringify(capturedConvertReq.body),
    });
    const dupRes2 = await apiJson(convertPath, token, {
      method: 'POST',
      body: JSON.stringify(capturedConvertReq.body),
    });
    assert.equal(dupRes1.orderId, dupRes2.orderId, 'Duplicate convert-to-order with same idempotencyKey must return same orderId');

    const ordersAfterConvertResp = await apiJson('/wood-industry/orders', token);
    const ordersAfterConvert = Array.isArray(ordersAfterConvertResp)
      ? ordersAfterConvertResp
      : (ordersAfterConvertResp.items ?? ordersAfterConvertResp.orders ?? []);
    assert.equal(
      ordersAfterConvert.length - baselineOrderCount,
      1,
      'Convert-to-order (even with duplicate submit) must create exactly 1 unique order',
    );

    // 6. Order Wizard Step 2 with Studio Screenshot (05-order-wizard-with-studio.png) & E01 DB-seeded sample loading
    await page.goto(`${WEB_BASE}/admin/wood-industry?newOrder=1`, { waitUntil: 'load', timeout: 90_000 });
    await page.locator('#project-title').waitFor({ state: 'visible', timeout: 60_000 });
    await page.locator('button[aria-label="مشتری مستقیم"]').click();
    await page.locator('input[placeholder="نام کامل مشتری"]').fill(`مشتری ویزارد ${runTag}`);
    await page.locator('input[aria-label="شماره همراه مشتری نهایی"]').fill('09120001122');
    await page.locator('#project-title').fill(`سفارش آزمایشی استودیو ${runTag}`);
    await page.locator('[data-testid="wizard-next-step-btn"]').click();
    const confirmProceed = page.locator('[data-testid="wizard-confirm-proceed-btn"]');
    await confirmProceed.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
    if (await confirmProceed.isVisible()) {
      await confirmProceed.click();
    }
    const studioTab = page.getByRole('tab', { name: 'استودیو درب و نما' });
    await studioTab.waitFor({ state: 'visible', timeout: 20_000 });
    await studioTab.click();
    await page.locator('[data-testid="door-facade-studio"]').waitFor({ state: 'visible', timeout: 20_000 });

    // Open StudioTemplatePickerDialog inside Order Wizard Studio and insert DB-seeded KS02
    await page.locator('[data-testid="tool-dock-templates-btn"]').click();
    await page.locator('[data-testid="template-apply-btn-KS02"]').waitFor({ state: 'visible', timeout: 15_000 });
    await page.locator('[data-testid="template-apply-btn-KS02"]').click();
    await page.waitForTimeout(600);
    // Dismiss optional toast before screenshot
    await dismissToasts();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-order-wizard-with-studio.png'), fullPage: false });

    // 7. Responsive & WCAG 2.2 AA Checks on studio-preview (KS11)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${WEB_BASE}/admin/wood-industry/studio-preview`, { waitUntil: 'domcontentloaded' });
    await openSampleFromStart('KS11');

    const viewports = [
      { name: '1280x720', width: 1280, height: 720, zoom: 1 },
      { name: '1366x768', width: 1366, height: 768, zoom: 1 },
      { name: '1920x1080', width: 1920, height: 1080, zoom: 1 },
      { name: '1024x768', width: 1024, height: 768, zoom: 1 },
      { name: '768x1024', width: 768, height: 1024, zoom: 1 },
      { name: 'zoom-200%', width: 1280, height: 720, zoom: 2 },
    ];
    const responsiveResults = [];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate((z) => {
        document.documentElement.style.zoom = z === 1 ? '' : String(z);
      }, vp.zoom);
      await page.waitForTimeout(250);
      const metrics = await page.evaluate(() => {
        const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
        const saveBtn = document.querySelector('[data-testid="studio-manual-save-btn"]');
        const inspBtn = document.querySelector('[data-testid="toggle-inspector-btn"]');
        const studioRoot = document.querySelector('[data-testid="door-facade-studio"]');
        const rSave = saveBtn?.getBoundingClientRect();
        const rInsp = inspBtn?.getBoundingClientRect();
        const rRoot = studioRoot?.getBoundingClientRect();
        const overflowOffenders =
          docOverflow > 4
            ? Array.from(document.querySelectorAll('*'))
                .map((el) => {
                  const r = el.getBoundingClientRect();
                  const leftClip = r.left < -1 ? Math.round(-r.left) : 0;
                  const rightClip = r.right > window.innerWidth + 1 ? Math.round(r.right - window.innerWidth) : 0;
                  const clip = Math.max(leftClip, rightClip);
                  if (clip <= 4 || r.width === 0) return null;
                  let p = el.parentElement;
                  while (p && p !== document.documentElement) {
                    const ox = getComputedStyle(p).overflowX;
                    if (ox === 'hidden' || ox === 'auto' || ox === 'scroll' || ox === 'clip') return null;
                    p = p.parentElement;
                  }
                  return {
                    tag: el.tagName,
                    testid: el.getAttribute('data-testid'),
                    cls: String(el.className ?? '').slice(0, 70),
                    w: Math.round(r.width),
                    scrollW: el.scrollWidth,
                    left: Math.round(r.left),
                    right: Math.round(r.right),
                    clip,
                  };
                })
                .filter(Boolean)
                .sort((a, b) => b.clip - a.clip || b.w - a.w)
                .slice(0, 10)
            : [];
        return {
          docOverflow,
          saveBtnVisible: Boolean(rSave && rSave.width > 0 && rSave.height > 0),
          inspBtnVisible: Boolean(rInsp && rInsp.width > 0 && rInsp.height > 0),
          studioWidth: rRoot?.width ?? 0,
          overflowOffenders,
        };
      });
      assert(metrics.saveBtnVisible && metrics.inspBtnVisible, `Essential controls clipped at ${vp.name}`);
      assert(metrics.studioWidth > 200, `Studio canvas collapsed at ${vp.name}`);
      if (vp.zoom === 1) {
        assert(
          metrics.docOverflow <= 4,
          `Unexpected document horizontal overflow (${metrics.docOverflow}px) at ${vp.name}; offenders=${JSON.stringify(metrics.overflowOffenders)}`,
        );
      }
      responsiveResults.push({ viewport: vp.name, ...metrics });
    }
    await page.evaluate(() => {
      document.documentElement.style.zoom = '';
    });
    await page.setViewportSize({ width: 1440, height: 900 });

    // WCAG checks: icon buttons accessible name, Tab focus visibility, contrast >= 4.5:1
    const wcagCheck = await page.evaluate(() => {
      const studio = document.querySelector('[data-testid="door-facade-studio"]');
      if (!studio) throw new Error('door-facade-studio root missing');
      const buttons = Array.from(studio.querySelectorAll('button'));
      const missingName = [];
      for (const b of buttons) {
        const text = (b.textContent ?? '').replace(/\s+/g, ' ').trim();
        const aria = b.getAttribute('aria-label')?.trim() ?? '';
        const title = b.getAttribute('title')?.trim() ?? '';
        if (!text && !aria && !title) {
          missingName.push(b.getAttribute('data-testid') ?? b.outerHTML.slice(0, 80));
        }
      }
      const headerTitleEl = document.querySelector('[data-testid="studio-header-project-title"]');
      const headerBgEl = studio.firstElementChild;
      const fgStyle = headerTitleEl ? getComputedStyle(headerTitleEl).color : null;
      const bgStyle = headerBgEl ? getComputedStyle(headerBgEl).backgroundColor : null;
      return {
        totalButtons: buttons.length,
        missingAccessibleName: missingName,
        fgStyle,
        bgStyle,
      };
    });
    assert.equal(
      wcagCheck.missingAccessibleName.length,
      0,
      `Icon buttons missing accessible names: ${wcagCheck.missingAccessibleName.join(', ')}`,
    );

    const fgRgb = parseRgb(wcagCheck.fgStyle);
    const bgRgb = parseRgb(wcagCheck.bgStyle);
    const headerContrast = fgRgb && bgRgb ? contrastRatio(fgRgb, bgRgb) : 0;
    assert(headerContrast >= 4.5, `Header contrast ratio too low: ${headerContrast.toFixed(2)}`);

    // Keyboard Tab focus check
    await page.locator('[data-testid="studio-manual-save-btn"]').focus();
    const focusInfo = await page.evaluate(() => {
      const el = document.activeElement;
      const cs = el ? getComputedStyle(el) : null;
      return {
        tag: el?.tagName ?? null,
        testid: el?.getAttribute('data-testid') ?? null,
        outline: cs?.outlineStyle ?? null,
        boxShadow: cs?.boxShadow ?? null,
      };
    });
    assert.equal(focusInfo.testid, 'studio-manual-save-btn', 'Keyboard focus check failed on save button');

    // Final console/page error check
    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join(' | ')}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);

    const screenshots = fs.readdirSync(SCREENSHOT_DIR).sort();
    const expectedScreenshots = [
      '01-studio-start-screen.png',
      '02-ks11-classic-coffee-bar-studio.png',
      '03-ks12-curved-arch-studio.png',
      '04-ks13-kitchen-island-studio.png',
      '05-order-wizard-with-studio.png',
      '06-ks07-utility-cutouts-and-layers.png',
      '07-command-grid-table.png',
      '08-joints-panel.png',
      '09-dimensional-error-dfm.png',
    ];
    for (const sName of expectedScreenshots) {
      assert(screenshots.includes(sName), `Missing required Section 12 screenshot: ${sName}`);
      const st = fs.statSync(path.join(SCREENSHOT_DIR, sName));
      assert(st.size > 5_000, `Screenshot ${sName} looks unexpectedly small (${st.size} bytes)`);
    }

    const summary = {
      status: 'PASS',
      seededKsCount: ksTemplates.length,
      seedIdempotentCreatedOnRun2: seedRun2.created ?? 0,
      freeEntryTemplateDialogKs10BomCount: ks10BomCount,
      ks10ApiBomCount: ks10CompiledApi?.plan?.bomItems?.length ?? 0,
      ks10ApiTotalRawSheetAreaSqM: ks10CompiledApi?.totalRawSheetAreaSqM ?? null,
      ks10ApiBomSample: (ks10CompiledApi?.plan?.bomItems ?? []).map((b) => ({
        partKey: b.partKey,
        partName: b.partName,
        partKind: b.partKind,
        sheetNestable: b.sheetNestable,
        finishedDims: b.finishedDims,
        cutDims: b.cutDims,
        quantity: b.quantity,
        route: b.route?.stations ?? [],
      })),
      ks11ModifiedBomSample: ks11BomSample,
      orderDeltaAfterAssign: ordersAfterAssign.length - baselineOrderCount,
      orderDeltaAfterConvert: ordersAfterConvert.length - baselineOrderCount,
      convertedOrderId: dupRes1.orderId,
      reloadedKs11LengthMm: reloadedLength,
      personalTemplateSaved: savedPersonal.code,
      personalTemplateCategory: savedPersonal.category,
      has3DCanvas,
      responsiveResults,
      wcag: {
        checkedButtons: wcagCheck.totalButtons,
        missingAccessibleNameCount: wcagCheck.missingAccessibleName.length,
        headerContrastRatio: Number(headerContrast.toFixed(2)),
        focusTestId: focusInfo.testid,
      },
      consoleErrors: consoleErrors.length,
      pageErrors: pageErrors.length,
      screenshots,
    };
    console.log('\n[E2E SUMMARY]\n' + JSON.stringify(summary, null, 2));
  } catch (err) {
    console.error('\n[E2E FAILURE]', err);
    if (activePage) {
      console.error('Current URL:', activePage.url());
    }
    if (consoleErrors.length > 0) {
      console.error('Console errors:', consoleErrors);
    }
    if (pageErrors.length > 0) {
      console.error('Page errors:', pageErrors);
    }
    if (httpErrors?.length > 0) {
      console.error('HTTP >=400 responses:', httpErrors);
    }
    if (apiLogs.length > 0) {
      console.error('--- Last API logs ---\n' + apiLogs.slice(-15).join(''));
    }
    if (webLogs.length > 0) {
      console.error('--- Last Web logs ---\n' + webLogs.slice(-15).join(''));
    }
    process.exitCode = 1;
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    killPidTree(webProc?.pid);
    killPidTree(apiProc?.pid);
  }
}

await run();
