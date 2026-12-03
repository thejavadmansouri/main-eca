const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\K\\.gemini\\antigravity\\brain\\1f09e389-6af8-4308-be5f-3dc6b0f19d65\\screenshots';
const PUBLIC_DIR = 'C:\\warehouse-os\\apps\\web\\public\\screenshots';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function saveScreenshot(page, filename, fullPage = false) {
  const artifactPath = path.join(ARTIFACT_DIR, filename);
  const publicPath = path.join(PUBLIC_DIR, filename);

  await page.screenshot({ path: artifactPath, fullPage });
  await page.screenshot({ path: publicPath, fullPage });
  console.log(`📸 Saved [${filename}]`);
}

async function main() {
  console.log('🎯 Capturing high-precision modals and live customer tracking portal...');

  const loginRes = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  const authData = await loginRes.json();

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1600,1080'],
    defaultViewport: { width: 1600, height: 1080 }
  });

  const page = await browser.newPage();

  await page.goto('http://localhost:3001/login', { waitUntil: 'networkidle2' });
  await page.evaluate((auth) => {
    localStorage.setItem('auto-parts-auth', JSON.stringify({
      state: {
        token: auth.access_token,
        user: auth.user
      },
      version: 0
    }));
  }, authData);

  // 1. دیالوگ تخمین‌گر هوشمند متریال و پرتی
  console.log('\n--- Capturing 02-smart-estimator-parametric-bom.png ---');
  await page.goto('http://localhost:3001/admin/wood-industry', { waitUntil: 'networkidle2', timeout: 30000 });
  await delay(2500);

  const clickedEstimator = await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent && (b.textContent.includes('تخمین‌گر هوشمند') || b.textContent.includes('محاسبه ابعاد'))
    );
    if (btn) {
      btn.click();
      return true;
    }
    return false;
  });

  if (clickedEstimator) {
    await delay(1800);
    await saveScreenshot(page, '02-smart-estimator-parametric-bom.png');
    // بستن دیالوگ
    await page.evaluate(() => {
      const close = Array.from(document.querySelectorAll('button')).find(
        (b) => b.textContent && (b.textContent.includes('انصراف') || b.textContent.includes('✕'))
      );
      if (close) close.click();
    });
    await delay(1000);
  }

  // 2. مدیریت ایستگاه‌های کاری و سفارشی‌سازی روتینگ
  console.log('\n--- Capturing 08-shopfloor-workstations-custom-routing.png ---');
  const clickedWs = await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent && (b.textContent.includes('تنظیم ایستگاه‌ها') || b.textContent.includes('مدیریت ایستگاه‌ها'))
    );
    if (btn) {
      btn.click();
      return true;
    }
    return false;
  });

  if (clickedWs) {
    await delay(1800);
    await saveScreenshot(page, '08-shopfloor-workstations-custom-routing.png');
    await page.evaluate(() => {
      const close = Array.from(document.querySelectorAll('button')).find(
        (b) => b.textContent && (b.textContent.includes('بستن') || b.textContent.includes('✕'))
      );
      if (close) close.click();
    });
    await delay(1000);
  }

  // 3. گیت تحویل و تایید سلامت قطعه بین ایستگاه‌ها (Handover Gate)
  console.log('\n--- Capturing 07-station-handover-qc-gate.png ---');
  const clickedHandover = await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent && b.textContent.includes('تایید این مرحله و تحویل')
    );
    if (btn) {
      btn.click();
      return true;
    }
    return false;
  });

  if (clickedHandover) {
    await delay(1800);
    await saveScreenshot(page, '07-station-handover-qc-gate.png');
    await page.evaluate(() => {
      const close = Array.from(document.querySelectorAll('button')).find(
        (b) => b.textContent && (b.textContent.includes('انصراف') || b.textContent.includes('✕'))
      );
      if (close) close.click();
    });
    await delay(1000);
  }

  // 4. رفتن به تب لیست ابعاد برش و باز کردن پیش‌نمایش لیبل حرارتی
  console.log('\n--- Capturing 06-thermal-barcode-label-preview.png ---');
  await page.evaluate(() => {
    const cuttingTab = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent && b.textContent.includes('لیست ابعاد برش')
    );
    if (cuttingTab) cuttingTab.click();
  });
  await delay(2000);

  const clickedLabel = await page.evaluate(() => {
    // یافتن دکمه بارکد یا لیبل در جدول ردیف‌ها
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) =>
        b.getAttribute('title')?.includes('لیبل') ||
        b.getAttribute('title')?.includes('بارکد') ||
        b.textContent?.includes('لیبل') ||
        b.textContent?.includes('چاپ بارکد')
    );
    if (btn) {
      btn.click();
      return true;
    }
    return false;
  });

  if (clickedLabel) {
    await delay(1800);
    await saveScreenshot(page, '06-thermal-barcode-label-preview.png');
    await page.evaluate(() => {
      const close = Array.from(document.querySelectorAll('button')).find(
        (b) => b.textContent && (b.textContent.includes('بستن') || b.textContent.includes('✕'))
      );
      if (close) close.click();
    });
    await delay(1000);
  }

  // 5. پرتال رهگیری زنده سفارش کارفرما (Customer Live Tracking Portal)
  console.log('\n--- Capturing 14-customer-live-tracking-portal.png ---');
  try {
    const ordersRes = await fetch('http://localhost:3000/wood-industry/orders');
    const ordersData = await ordersRes.json();
    const list = Array.isArray(ordersData) ? ordersData : ordersData.items || [];
    const radmanesh = list.find((o) => o.code === 'ORD-RADMANESH-1405') || list[0];

    if (radmanesh) {
      const tokenRes = await fetch(`http://localhost:3000/wood-industry/orders/${radmanesh.id}/tracking-token`, {
        method: 'POST'
      });
      const tokenData = await tokenRes.json();

      if (tokenData.trackingToken) {
        console.log('Navigating to tracking portal with token:', tokenData.trackingToken);
        await page.goto(`http://localhost:3001/track/${tokenData.trackingToken}`, {
          waitUntil: 'networkidle2',
          timeout: 30000
        });
        await delay(2500);
        await saveScreenshot(page, '14-customer-live-tracking-portal.png');
      }
    }
  } catch (err) {
    console.log('Error capturing live tracking portal:', err.message);
  }

  await browser.close();
  console.log('🎉 Modals & Tracking Portal Captured Successfully!');
}

main().catch(console.error);
