const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\K\\.gemini\\antigravity\\brain\\1f09e389-6af8-4308-be5f-3dc6b0f19d65\\screenshots';
const PUBLIC_DIR = 'C:\\warehouse-os\\apps\\web\\public\\screenshots';

async function saveScreenshot(page, name) {
  const artPath = path.join(ARTIFACT_DIR, `${name}.png`);
  const pubPath = path.join(PUBLIC_DIR, `${name}.png`);
  await page.screenshot({ path: artPath, fullPage: false });
  fs.copyFileSync(artPath, pubPath);
  console.log(`Saved screenshot: ${name}.png`);
}

async function main() {
  console.log('1. Customer Portal Login (Mirzayi)...');
  const portalRes = await fetch('http://localhost:3000/client-portal/auth/login-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mobile: '09129998877', code: '123456' })
  });
  const portalData = await portalRes.json();
  if (!portalData.token) throw new Error('Portal login failed');
  console.log('Login token obtained.');

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1600,1080'],
    defaultViewport: { width: 1600, height: 1080 }
  });

  const page = await browser.newPage();

  // Navigate to login first to set token without triggering 401
  await page.goto('http://localhost:3001/portal/login', { waitUntil: 'networkidle2' });
  await page.evaluate((token) => {
    localStorage.setItem('kardo_portal_token', token);
  }, portalData.token);

  // 1. Dashboard Overview
  console.log('Navigating to /portal...');
  await page.goto('http://localhost:3001/portal', { waitUntil: 'networkidle2', timeout: 30000 });
  await new Promise(r => setTimeout(r, 2000));
  await saveScreenshot(page, '16-customer-portal-overview');

  // 2. Cutting Estimator
  console.log('Switching to Cutting Estimator tab...');
  const buttons = await page.$$('button');
  for (const b of buttons) {
    const text = await page.evaluate(el => el.textContent, b);
    if (text && text.includes('استعلام آنلاین برش')) {
      await b.click();
      break;
    }
  }
  await new Promise(r => setTimeout(r, 1000));

  // Click calculate button if present
  console.log('Triggering calculation...');
  const calcButtons = await page.$$('button');
  for (const b of calcButtons) {
    const text = await page.evaluate(el => el.textContent, b);
    if (text && (text.includes('محاسبه') || text.includes('برآورد'))) {
      await b.click();
      break;
    }
  }
  await new Promise(r => setTimeout(r, 2500));
  await saveScreenshot(page, '17-customer-portal-cutting-estimator');

  // 3. Statement & Cheques
  console.log('Switching to Statement tab...');
  const stmtButtons = await page.$$('button');
  for (const b of stmtButtons) {
    const text = await page.evaluate(el => el.textContent, b);
    if (text && text.includes('صورت‌حساب مالی')) {
      await b.click();
      break;
    }
  }
  await new Promise(r => setTimeout(r, 2500));
  await saveScreenshot(page, '18-customer-portal-statement');

  await browser.close();
  console.log('Screenshots 16, 17, 18 recaptured with 100% success!');
}

main().catch(console.error);
