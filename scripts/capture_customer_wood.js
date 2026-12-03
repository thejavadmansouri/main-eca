const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\K\\.gemini\\antigravity\\brain\\1f09e389-6af8-4308-be5f-3dc6b0f19d65\\screenshots';
const PUBLIC_DIR = 'C:\\warehouse-os\\apps\\web\\public\\screenshots';
const CUSTOMER_ID = 'e9b3cc28-a97a-4ebf-895f-127eaa6bb43f';

async function main() {
  const res = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  const authData = await res.json();

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1600,1050', '--force-device-scale-factor=1.25'],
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

  await page.goto('http://localhost:3001/login', { waitUntil: 'networkidle2' });
  await page.evaluate((data) => {
    localStorage.setItem('auto-parts-auth', JSON.stringify({
      state: { token: data.access_token, user: data.user },
      version: 0
    }));
  }, authData);

  console.log('Navigating to customer detail...');
  await page.goto(`http://localhost:3001/admin/customers/${CUSTOMER_ID}`, { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));

  // Click on "سفارشات ساخت و چوب"
  console.log('Clicking wood tab...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const woodBtn = buttons.find(b => b.innerText && b.innerText.includes('سفارشات ساخت و چوب'));
    if (woodBtn) woodBtn.click();
  });
  await new Promise(r => setTimeout(r, 2500));
  await saveShot('01-customer-wood-orders.png');

  await browser.close();
  console.log('Done.');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
