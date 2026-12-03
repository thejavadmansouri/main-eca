const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\K\\.gemini\\antigravity\\brain\\1f09e389-6af8-4308-be5f-3dc6b0f19d65\\screenshots';
const PUBLIC_DIR = 'C:\\warehouse-os\\apps\\web\\public\\screenshots';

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
  console.log('Login successful, token length:', data.access_token.length);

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

  const testPath = path.join(PUBLIC_DIR, 'test-wood.png');
  await page.screenshot({ path: testPath, fullPage: false });
  console.log('Saved test screenshot to:', testPath);

  await browser.close();
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
