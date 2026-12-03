const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const PUBLIC_DIR = path.resolve(__dirname, '../apps/web/public/screenshots');
if (!fs.existsSync(PUBLIC_DIR)) {
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
}

const prefix = process.argv[2] || 'before';

async function main() {
  console.log('Logging in via API...');
  const res = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' }),
  });
  const data = await res.json();
  if (!data.access_token) {
    throw new Error('Login failed: ' + JSON.stringify(data));
  }
  console.log('Login successful.');

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();

  // Navigate to login page first to initialize origin
  await page.goto('http://localhost:3001/login', { waitUntil: 'networkidle2' });
  await page.evaluate((authData) => {
    localStorage.setItem(
      'auto-parts-auth',
      JSON.stringify({
        state: {
          token: authData.access_token,
          user: authData.user,
        },
        version: 0,
      })
    );
  }, data);

  const viewports = [
    { width: 1440, height: 960, label: '1440' },
    { width: 1024, height: 800, label: '1024' },
    { width: 390, height: 844, label: '390' },
  ];

  const themes = ['light', 'dark'];

  for (const theme of themes) {
    for (const vp of viewports) {
      await page.setViewport({ width: vp.width, height: vp.height, deviceScaleFactor: 1 });
      await page.goto('http://localhost:3001/admin', { waitUntil: 'networkidle2', timeout: 30000 });
      // Apply theme
      await page.evaluate((th) => {
        const html = document.documentElement;
        if (th === 'dark') {
          html.classList.add('dark');
        } else {
          html.classList.remove('dark');
        }
        localStorage.setItem('theme', th);
      }, theme);

      await new Promise((r) => setTimeout(r, 2000));

      const filename = `admin-dashboard-${prefix}-${theme}-${vp.label}.png`;
      const filePath = path.join(PUBLIC_DIR, filename);
      await page.screenshot({ path: filePath, fullPage: false });
      console.log(`Captured: ${filename}`);
    }
  }

  await browser.close();
  console.log(`All ${prefix} screenshots captured successfully.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
