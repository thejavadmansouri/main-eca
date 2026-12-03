const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\K\\.gemini\\antigravity\\brain\\66d40268-6192-400e-ad0f-e7da1dc000b3\\screenshots';
const PUBLIC_DIR = 'C:\\warehouse-os\\apps\\web\\public\\screenshots';

fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_DIR, { recursive: true });

async function saveScreenshot(page, filename) {
  const p1 = path.join(PUBLIC_DIR, filename);
  const p2 = path.join(ARTIFACT_DIR, filename);
  await page.screenshot({ path: p1, fullPage: false });
  fs.copyFileSync(p1, p2);
  console.log(`Saved screenshot: ${filename}`);
}

async function main() {
  console.log('Logging in via API...');
  const res = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  const data = await res.json();
  if (!data.access_token) {
    throw new Error('Login failed: ' + JSON.stringify(data));
  }
  console.log('Login successful.');

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1600,1080'],
    defaultViewport: { width: 1600, height: 1080 }
  });

  const page = await browser.newPage();

  // Navigate to login page first to set localStorage
  await page.goto('http://localhost:3001/login', { waitUntil: 'networkidle2' });
  await page.evaluate((authData) => {
    localStorage.setItem('auto-parts-auth', JSON.stringify({
      state: {
        token: authData.access_token,
        user: authData.user
      },
      version: 0
    }));
  }, data);

  console.log('Navigating to /admin/wood-industry...');
  await page.goto('http://localhost:3001/admin/wood-industry', { waitUntil: 'networkidle2', timeout: 30000 });
  await new Promise(r => setTimeout(r, 2000));

  // Click on "ثبت سفارش ساخت جدید"
  console.log('Opening order wizard...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const btn = buttons.find(b => b.textContent && b.textContent.includes('ثبت سفارش ساخت جدید'));
    if (btn) btn.click();
  });
  await new Promise(r => setTimeout(r, 1500));

  // In Step 1: Click "مراجعه مستقیم"
  console.log('Selecting Direct origin and filling customer...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const directBtn = buttons.find(b => b.textContent && b.textContent.includes('مراجعهٔ مستقیم'));
    if (directBtn) directBtn.click();
  });
  await new Promise(r => setTimeout(r, 500));

  // Fill customer name and phone
  await page.evaluate(() => {
    const inputs = Array.from(document.querySelectorAll('input'));
    const nameInput = inputs.find(i => i.getAttribute('aria-label') === 'نام و نام خانوادگی مشتری نهایی');
    if (nameInput) {
      nameInput.value = 'علیرضا میرزایی';
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const phoneInput = inputs.find(i => i.getAttribute('aria-label') === 'شماره همراه مشتری نهایی');
    if (phoneInput) {
      phoneInput.value = '09121112233';
      phoneInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await new Promise(r => setTimeout(r, 500));

  // Click "مرحله بعد" to enter Step 2 (Door Experience)
  console.log('Advancing to Step 2 (Door experience)...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const nextBtn = buttons.find(b => b.textContent && b.textContent.includes('مرحله بعد'));
    if (nextBtn) nextBtn.click();
  });
  await new Promise(r => setTimeout(r, 1500));

  await saveScreenshot(page, 'baseline_01_door_step2_start.png');

  // Select a template from cards: KD-DOOR-SHAKER
  console.log('Selecting KD-DOOR-SHAKER...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const shakerBtn = buttons.find(b => b.textContent && b.textContent.includes('KD-DOOR-SHAKER'));
    if (shakerBtn) shakerBtn.click();
  });
  await new Promise(r => setTimeout(r, 1500));

  await saveScreenshot(page, 'baseline_02_door_step2_edit_shaker.png');

  // Switch to dimensioned preview
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const dimBtn = buttons.find(b => b.textContent && b.textContent.includes('نمای اندازه‌دار'));
    if (dimBtn) dimBtn.click();
  });
  await new Promise(r => setTimeout(r, 800));
  await saveScreenshot(page, 'baseline_03_door_step2_dimensioned.png');

  // Click "افزودن ردیف" to save door to list
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const addRowBtn = buttons.find(b => b.textContent && b.textContent.includes('افزودن ردیف'));
    if (addRowBtn) addRowBtn.click();
  });
  await new Promise(r => setTimeout(r, 1000));
  await saveScreenshot(page, 'baseline_04_door_step2_list_output.png');

  // Switch to Full Cabinet / Multi-product experience
  console.log('Switching to Full Cabinet experience...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const legacyBtn = buttons.find(b => b.textContent && b.textContent.includes('سفارش چندمحصولی / تجربهٔ کامل'));
    if (legacyBtn) legacyBtn.click();
  });
  await new Promise(r => setTimeout(r, 1500));
  await saveScreenshot(page, 'baseline_05_cabinet_step2_start.png');

  // Add cabinet section or select cabinet preset
  console.log('Interacting with Smart Product Configurator...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const cabBtn = buttons.find(b => b.textContent && b.textContent.includes('کابینت'));
    if (cabBtn) cabBtn.click();
  });
  await new Promise(r => setTimeout(r, 1000));
  await saveScreenshot(page, 'baseline_06_cabinet_step2_section.png');

  // Scroll down to see parts table / outputs
  await page.evaluate(() => {
    const container = document.querySelector('main');
    if (container) container.scrollTop = container.scrollHeight / 2;
  });
  await new Promise(r => setTimeout(r, 1000));
  await saveScreenshot(page, 'baseline_07_cabinet_step2_parts_table.png');

  await browser.close();
  console.log('Baseline capture complete!');
}

main().catch(err => {
  console.error('Error in main:', err);
  process.exit(1);
});
