const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\K\\.gemini\\antigravity\\brain\\1f09e389-6af8-4308-be5f-3dc6b0f19d65\\screenshots';
const PUBLIC_DIR = 'C:\\warehouse-os\\apps\\web\\public\\screenshots';

const MIRZAYI_03_ID = 'f1953b2b-4e9f-4def-b712-ca0d7021d9d2';

async function main() {
  console.log('Logging in...');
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

  // 1. Wood Matrix page - scroll down to Mirzayi orders
  console.log('Navigating to wood industry...');
  await page.goto('http://localhost:3001/admin/wood-industry', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));

  console.log('Scrolling to Mirzayi orders in matrix...');
  const found = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('tr'));
    const mirzayiRow = rows.find(r => r.innerText.includes('ORD-MIRZAYI-01') || r.innerText.includes('مهندس میرزایی'));
    if (mirzayiRow) {
      mirzayiRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return true;
    }
    return false;
  });
  console.log('Mirzayi row found in table:', found);
  await new Promise(r => setTimeout(r, 1500));
  await saveShot('02-production-matrix-mirzayi.png');

  // 2. Click "بهای تمام‌شده" specifically on ORD-MIRZAYI-03
  console.log('Clicking job costing button on ORD-MIRZAYI-03...');
  const clicked = await page.evaluate((mId) => {
    const rows = Array.from(document.querySelectorAll('tr'));
    const targetRow = rows.find(r => r.innerText.includes('ORD-MIRZAYI-03'));
    if (targetRow) {
      targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const btns = Array.from(targetRow.querySelectorAll('button'));
      const costingBtn = btns.find(b => b.innerText.includes('بهای تمام‌شده'));
      if (costingBtn) {
        costingBtn.click();
        return true;
      }
    }
    return false;
  }, MIRZAYI_03_ID);
  console.log('Job costing button clicked:', clicked);
  await new Promise(r => setTimeout(r, 2500));
  await saveShot('07-job-costing-modal-mirzayi03.png');

  await browser.close();
  console.log('Done.');
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
