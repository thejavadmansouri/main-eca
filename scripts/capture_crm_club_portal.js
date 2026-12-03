const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\K\\.gemini\\antigravity\\brain\\1f09e389-6af8-4308-be5f-3dc6b0f19d65\\screenshots';
const PUBLIC_DIR = 'C:\\warehouse-os\\apps\\web\\public\\screenshots';

if (!fs.existsSync(ARTIFACT_DIR)) fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
if (!fs.existsSync(PUBLIC_DIR)) fs.mkdirSync(PUBLIC_DIR, { recursive: true });

async function saveScreenshot(page, name) {
  const artPath = path.join(ARTIFACT_DIR, `${name}.png`);
  const pubPath = path.join(PUBLIC_DIR, `${name}.png`);
  await page.screenshot({ path: artPath, fullPage: false });
  fs.copyFileSync(artPath, pubPath);
  console.log(`Saved screenshot: ${name}.png`);
}

async function main() {
  console.log('1. Admin Login...');
  const res = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  const adminData = await res.json();
  if (!adminData.access_token) {
    throw new Error('Admin login failed: ' + JSON.stringify(adminData));
  }
  console.log('Admin login successful.');

  console.log('2. Customer Portal Login (Mirzayi)...');
  const portalRes = await fetch('http://localhost:3000/client-portal/auth/login-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mobile: '09129998877', code: '123456' })
  });
  const portalData = await portalRes.json();
  if (!portalData.token) {
    throw new Error('Portal login failed: ' + JSON.stringify(portalData));
  }
  console.log('Customer portal login successful.');

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1600,1080'],
    defaultViewport: { width: 1600, height: 1080 }
  });

  const page = await browser.newPage();

  // Set Admin Auth
  await page.goto('http://localhost:3001/login', { waitUntil: 'networkidle2' });
  await page.evaluate((authData) => {
    localStorage.setItem('auto-parts-auth', JSON.stringify({
      state: {
        token: authData.access_token,
        user: authData.user
      },
      version: 0
    }));
  }, adminData);

  // 1. Customer Club Management
  console.log('Navigating to /admin/customer-club...');
  await page.goto('http://localhost:3001/admin/customer-club', { waitUntil: 'networkidle2', timeout: 30000 });
  await new Promise(r => setTimeout(r, 2000));
  await saveScreenshot(page, '10-customer-club-tiers');

  // Switch to Settings tab
  console.log('Clicking Settings tab in Customer Club...');
  const buttons = await page.$$('button');
  for (const b of buttons) {
    const text = await page.evaluate(el => el.textContent, b);
    if (text && text.includes('پیکربندی هوشمند موتور امتیازدهی')) {
      await b.click();
      break;
    }
  }
  await new Promise(r => setTimeout(r, 1500));
  await saveScreenshot(page, '11-customer-club-settings');

  // Switch to Wallet tab
  console.log('Clicking Wallet tab in Customer Club...');
  const buttons2 = await page.$$('button');
  for (const b of buttons2) {
    const text = await page.evaluate(el => el.textContent, b);
    if (text && text.includes('کیف‌پول و سوابق مشتریان')) {
      await b.click();
      break;
    }
  }
  await new Promise(r => setTimeout(r, 2000));
  await saveScreenshot(page, '12-customer-club-wallet');

  // 2. CRM Sales Pipeline Kanban
  console.log('Navigating to /admin/crm...');
  await page.goto('http://localhost:3001/admin/crm', { waitUntil: 'networkidle2', timeout: 30000 });
  await new Promise(r => setTimeout(r, 2000));
  await saveScreenshot(page, '13-crm-sales-kanban');

  // Switch to Warranty & Tickets Tab
  console.log('Clicking Tickets tab in CRM...');
  const crmButtons = await page.$$('button');
  for (const b of crmButtons) {
    const text = await page.evaluate(el => el.textContent, b);
    if (text && text.includes('تیکت‌ها و گارانتی دیجیتال')) {
      await b.click();
      break;
    }
  }
  await new Promise(r => setTimeout(r, 1500));
  await saveScreenshot(page, '14-crm-warranty-tickets');

  // 3. Customer Portal Login Screen
  console.log('Navigating to /portal/login...');
  await page.goto('http://localhost:3001/portal/login', { waitUntil: 'networkidle2', timeout: 30000 });
  await new Promise(r => setTimeout(r, 1500));
  await saveScreenshot(page, '15-customer-portal-login');

  // Set Portal Token for Customer Dashboard
  await page.evaluate((token) => {
    localStorage.setItem('kardo_portal_token', token);
  }, portalData.token);

  // 4. Customer Portal Overview
  console.log('Navigating to /portal (Customer Self-Service)...');
  await page.goto('http://localhost:3001/portal', { waitUntil: 'networkidle2', timeout: 30000 });
  await new Promise(r => setTimeout(r, 2500));
  await saveScreenshot(page, '16-customer-portal-overview');

  // Switch to Cutting Estimator Tab
  console.log('Clicking Cutting Estimator Tab in Portal...');
  const portalButtons = await page.$$('button');
  for (const b of portalButtons) {
    const text = await page.evaluate(el => el.textContent, b);
    if (text && text.includes('استعلام آنلاین برش')) {
      await b.click();
      break;
    }
  }
  await new Promise(r => setTimeout(r, 2000));
  await saveScreenshot(page, '17-customer-portal-cutting-estimator');

  // Switch to Statement & Cheques Tab
  console.log('Clicking Statement Tab in Portal...');
  const portalButtons2 = await page.$$('button');
  for (const b of portalButtons2) {
    const text = await page.evaluate(el => el.textContent, b);
    if (text && text.includes('صورت‌حساب مالی')) {
      await b.click();
      break;
    }
  }
  await new Promise(r => setTimeout(r, 2000));
  await saveScreenshot(page, '18-customer-portal-statement');

  await browser.close();
  console.log('All screenshots captured successfully!');
}

main().catch(err => {
  console.error('Error during screenshot capture:', err);
  process.exit(1);
});
