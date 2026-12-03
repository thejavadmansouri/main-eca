const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\K\\.gemini\\antigravity\\brain\\1f09e389-6af8-4308-be5f-3dc6b0f19d65\\screenshots';
const PUBLIC_DIR = 'C:\\warehouse-os\\apps\\web\\public\\screenshots';

const CUSTOMER_ID = 'e9b3cc28-a97a-4ebf-895f-127eaa6bb43f';
const TRACKING_TOKEN = 'TRK-MIRZAYI-03-Z52ZB';

async function main() {
  console.log('Authenticating...');
  const res = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  const authData = await res.json();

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

  async function saveShot(filename, options = {}) {
    const pubPath = path.join(PUBLIC_DIR, filename);
    const artPath = path.join(ARTIFACT_DIR, filename);
    await page.screenshot({ path: pubPath, ...options });
    fs.copyFileSync(pubPath, artPath);
    console.log(`Saved screenshot: ${filename} (${(fs.statSync(pubPath).size / 1024).toFixed(1)} KB)`);
  }

  // Set session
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

  // 1. Customer Wood Orders Tab
  console.log('\nCapturing Customer Wood Projects Tab...');
  await page.goto(`http://localhost:3001/admin/customers/${CUSTOMER_ID}`, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const woodBtn = buttons.find(b => b.innerText && b.innerText.includes('سفارشات ساخت و چوب'));
    if (woodBtn) woodBtn.click();
  });
  await new Promise(r => setTimeout(r, 1500));
  await saveShot('01-customer-wood-orders.png');

  // 2. Production Matrix Filtered for Mirzayi
  console.log('\nCapturing Matrix filtered for Mirzayi...');
  await page.goto('http://localhost:3001/admin/wood-industry', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));
  // Type 'میرزایی' in search input
  await page.evaluate(() => {
    const inputs = Array.from(document.querySelectorAll('input'));
    const searchInput = inputs.find(i => i.placeholder && i.placeholder.includes('استعلام انبار WMS'));
    if (searchInput) {
      searchInput.value = 'میرزایی';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      searchInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  await new Promise(r => setTimeout(r, 1500));
  await saveShot('02-production-matrix-mirzayi.png');

  // 3. Job Costing Modal for ORD-MIRZAYI-03
  console.log('\nCapturing Job Costing Modal for ORD-MIRZAYI-03...');
  await page.evaluate(() => {
    // Find row with ORD-MIRZAYI-03
    const rows = Array.from(document.querySelectorAll('tr, .rounded-xl, .border'));
    const mirzayiRow = rows.find(r => r.innerText && r.innerText.includes('ORD-MIRZAYI-03'));
    if (mirzayiRow) {
      const costingBtn = Array.from(mirzayiRow.querySelectorAll('button')).find(b => b.innerText && b.innerText.includes('بهای تمام‌شده'));
      if (costingBtn) costingBtn.click();
    }
  });
  await new Promise(r => setTimeout(r, 2000));
  await saveShot('07-job-costing-modal-mirzayi03.png');

  // 4. Worker shop floor filtered for Mirzayi
  console.log('\nCapturing Worker Shopfloor for Mirzayi...');
  await page.goto('http://localhost:3001/worker/production', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));
  await page.evaluate(() => {
    const searchInput = document.querySelector('input');
    if (searchInput) {
      searchInput.value = 'میرزایی';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      searchInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  await new Promise(r => setTimeout(r, 1500));
  await saveShot('08-worker-shopfloor-mirzayi.png');

  // 5. Customer Full Tracking Page with Signature pad (Full page)
  console.log('\nCapturing Customer Full Tracking Page...');
  await page.goto(`http://localhost:3001/track/${TRACKING_TOKEN}`, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));
  await saveShot('09-customer-live-tracking-full.png', { fullPage: true });

  await browser.close();
  console.log('\nREFINED SCREENSHOTS CAPTURED!');
}

main().catch(err => {
  console.error('Refined capture error:', err);
  process.exit(1);
});
