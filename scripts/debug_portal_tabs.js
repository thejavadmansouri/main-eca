const puppeteer = require('puppeteer-core');

async function test() {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  });
  const page = await browser.newPage();
  
  page.on('console', msg => {
    if (msg.type() === 'error' || msg.text().includes('error') || msg.text().includes('fail') || msg.text().includes('400') || msg.text().includes('500')) {
      console.log('PAGE LOG ERROR:', msg.text());
    }
  });
  page.on('pageerror', err => console.log('PAGE ERROR:', err.toString()));
  page.on('response', async res => {
    if (res.status() >= 400) {
      let body = '';
      try { body = await res.text(); } catch(e) {}
      console.log(`API ERROR ${res.status()} on ${res.url()}:`, body);
    }
  });

  // 1. Login
  const res = await fetch('http://localhost:3000/client-portal/auth/login-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mobile: '09129998877', code: '123456' })
  });
  const data = await res.json();
  console.log('Customer token:', data.token ? 'OK' : 'MISSING');

  await page.goto('http://localhost:3001/portal', { waitUntil: 'networkidle2' });
  await page.evaluate(token => localStorage.setItem('kardo_portal_token', token), data.token);
  await page.goto('http://localhost:3001/portal', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));

  console.log('--- Clicking Estimator Tab ---');
  const buttons = await page.$$('button');
  for (const b of buttons) {
    const text = await page.evaluate(el => el.textContent, b);
    if (text && text.includes('استعلام آنلاین برش')) {
      await b.click();
      break;
    }
  }
  await new Promise(r => setTimeout(r, 2000));

  console.log('--- Clicking Statement Tab ---');
  const buttons2 = await page.$$('button');
  for (const b of buttons2) {
    const text = await page.evaluate(el => el.textContent, b);
    if (text && text.includes('صورت‌حساب مالی')) {
      await b.click();
      break;
    }
  }
  await new Promise(r => setTimeout(r, 2000));

  await browser.close();
}

test().catch(console.error);
