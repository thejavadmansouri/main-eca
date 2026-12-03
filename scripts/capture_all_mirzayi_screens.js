const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\K\\.gemini\\antigravity\\brain\\1f09e389-6af8-4308-be5f-3dc6b0f19d65\\screenshots';
const PUBLIC_DIR = 'C:\\warehouse-os\\apps\\web\\public\\screenshots';

const CUSTOMER_ID = 'e9b3cc28-a97a-4ebf-895f-127eaa6bb43f';
const TRACKING_TOKEN = 'TRK-MIRZAYI-03-Z52ZB';

async function main() {
  console.log('1. Authenticating via API...');
  const res = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  const authData = await res.json();
  if (!authData.access_token) {
    throw new Error('API login failed: ' + JSON.stringify(authData));
  }
  console.log('API login success. Token length:', authData.access_token.length);

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--window-size=1600,1050',
      '--force-device-scale-factor=1.25'
    ],
    defaultViewport: { width: 1600, height: 1050, deviceScaleFactor: 1.25 }
  });

  const page = await browser.newPage();

  // Helper to save screenshot to both directories
  async function saveShot(filename, options = {}) {
    const pubPath = path.join(PUBLIC_DIR, filename);
    const artPath = path.join(ARTIFACT_DIR, filename);
    await page.screenshot({ path: pubPath, ...options });
    fs.copyFileSync(pubPath, artPath);
    console.log(`Saved screenshot: ${filename} (${(fs.statSync(pubPath).size / 1024).toFixed(1)} KB)`);
  }

  // 1. Setup session in localStorage
  await page.goto('http://localhost:3001/login', { waitUntil: 'networkidle2' });
  await page.evaluate((data) => {
    localStorage.setItem('auto-parts-auth', JSON.stringify({
      state: {
        token: data.access_token,
        user: data.user
      },
      version: 0
    }));
  }, authData);

  // -------------------------------------------------------------
  // SCREEN 1: پرونده مشتری (مهندس میرزایی تست اصلی)
  // -------------------------------------------------------------
  console.log('\nCapturing Screen 1: Customer Profile...');
  await page.goto(`http://localhost:3001/admin/customers/${CUSTOMER_ID}`, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));
  await saveShot('01-customer-profile.png');

  // -------------------------------------------------------------
  // SCREEN 2: ماتریس جریان سفارشات B2B و پیشرفت تولید
  // -------------------------------------------------------------
  console.log('\nCapturing Screen 2: Production Orders Matrix...');
  await page.goto('http://localhost:3001/admin/wood-industry', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));
  // Ensure "matrix" tab is active
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const matrixBtn = buttons.find(b => b.innerText && b.innerText.includes('ماتریس تولید'));
    if (matrixBtn) matrixBtn.click();
  });
  await new Promise(r => setTimeout(r, 1000));
  await saveShot('02-production-matrix.png');

  // -------------------------------------------------------------
  // SCREEN 3: لیست ابعاد برش و نوار ۴ لبه (Cutting List)
  // -------------------------------------------------------------
  console.log('\nCapturing Screen 3: Cutting List & PVC...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const cuttingBtn = buttons.find(b => b.innerText && b.innerText.includes('لیست ابعاد برش'));
    if (cuttingBtn) cuttingBtn.click();
  });
  await new Promise(r => setTimeout(r, 1500));
  await saveShot('03-cutting-list-and-pvc.png');

  // -------------------------------------------------------------
  // SCREEN 4: انبار پرتی‌های مفید و دم‌قیچی‌ها (Offcuts Warehouse)
  // -------------------------------------------------------------
  console.log('\nCapturing Screen 4: Offcuts Warehouse...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const offcutsBtn = buttons.find(b => b.innerText && b.innerText.includes('پرتی‌های مفید'));
    if (offcutsBtn) offcutsBtn.click();
  });
  await new Promise(r => setTimeout(r, 1500));
  await saveShot('04-offcuts-warehouse.png');

  // -------------------------------------------------------------
  // SCREEN 5: پایش استهلاک ابزارآلات و تیغه‌ها (Tools Wear)
  // -------------------------------------------------------------
  console.log('\nCapturing Screen 5: Tool Wear Monitor...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const toolsBtn = buttons.find(b => b.innerText && b.innerText.includes('استهلاک ابزار'));
    if (toolsBtn) toolsBtn.click();
  });
  await new Promise(r => setTimeout(r, 1500));
  await saveShot('05-tool-wear-monitor.png');

  // -------------------------------------------------------------
  // SCREEN 6: ایستگاه رنگ و اختلاط مواد (Paint Booth & Mixing)
  // -------------------------------------------------------------
  console.log('\nCapturing Screen 6: Paint Booth & Mixing...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const paintBtn = buttons.find(b => b.innerText && b.innerText.includes('اتاق رنگ'));
    if (paintBtn) paintBtn.click();
  });
  await new Promise(r => setTimeout(r, 1500));
  await saveShot('06-paint-mixing-booth.png');

  // -------------------------------------------------------------
  // SCREEN 7: دیالوگ آنالیز بهای تمام‌شده و سود خالص سفارش ۳
  // -------------------------------------------------------------
  console.log('\nCapturing Screen 7: Job Costing & Profit Margin Modal...');
  // Go back to matrix tab first
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const matrixBtn = buttons.find(b => b.innerText && b.innerText.includes('ماتریس تولید'));
    if (matrixBtn) matrixBtn.click();
  });
  await new Promise(r => setTimeout(r, 1500));
  // Click on "بهای تمام‌شده" for ORD-MIRZAYI-03 (or first matching row)
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    // Find button containing "بهای تمام‌شده"
    const costingBtns = buttons.filter(b => b.innerText && b.innerText.includes('بهای تمام‌شده'));
    if (costingBtns.length > 0) {
      // Pick the last one or one matching Mirzayi-03
      costingBtns[0].click();
    }
  });
  await new Promise(r => setTimeout(r, 2000));
  await saveShot('07-job-costing-modal.png');

  // -------------------------------------------------------------
  // SCREEN 8: پنل تبلت لمسی اپراتور کارگاه (Shop-Floor View)
  // -------------------------------------------------------------
  console.log('\nCapturing Screen 8: Worker Shop Floor Terminal...');
  await page.goto('http://localhost:3001/worker/production', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));
  await saveShot('08-worker-shopfloor.png');

  // -------------------------------------------------------------
  // SCREEN 9: پورتال رهگیری مشتری و امضای دیجیتال نصاب
  // -------------------------------------------------------------
  console.log('\nCapturing Screen 9: Customer Live Tracking & Signature...');
  await page.goto(`http://localhost:3001/track/${TRACKING_TOKEN}`, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));
  await saveShot('09-customer-live-tracking.png');

  await browser.close();
  console.log('\nALL 9 SCREENSHOTS CAPTURED SUCCESSFULLY!');
}

main().catch(err => {
  console.error('Execution error:', err);
  process.exit(1);
});
