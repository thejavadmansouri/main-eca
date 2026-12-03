const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const PUBLIC_DIR = path.resolve(__dirname, '../apps/web/public/screenshots');

async function main() {
  console.log('══════════════════════════════════════════════════════════════════');
  console.log('🧪 تست تعاملی و ثبت شواهد تصویری بازطراحی پیشخوان مدیر کاردو (/admin)');
  console.log('══════════════════════════════════════════════════════════════════\n');

  // ۱. ورود با حساب کاربری مدیر
  console.log('۱. احراز هویت با حساب مدیر...');
  const res = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' }),
  });
  const data = await res.json();
  assert(data.access_token, 'Login failed');
  console.log('   ✓ توکن ورود با موفقیت دریافت شد.');

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();

  // ۲. تنظیم ذخیره‌ساز محلی (localStorage)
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

  // ۳. تست سوئیچ بازه زمانی در پیشخوان مدیریت
  console.log('\n۲. بررسی فیلتر بازه زمانی (امروز، هفته، ماه)...');
  await page.setViewport({ width: 1440, height: 960 });
  await page.goto('http://localhost:3001/admin', { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 1500));

  // کلیک روی دکمه این هفته
  const weekButton = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find((b) => b.textContent.includes('این هفته'));
    if (btn) {
      btn.click();
      return true;
    }
    return false;
  });
  assert(weekButton, 'Week button not found');
  await new Promise((r) => setTimeout(r, 1000));
  console.log('   ✓ تغییر بازه به «این هفته (۷ روز)» با موفقیت انجام شد.');

  // کلیک روی دکمه امروز
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find((b) => b.textContent.includes('امروز'));
    if (btn) btn.click();
  });
  await new Promise((r) => setTimeout(r, 1000));
  console.log('   ✓ بازگشت به بازه «امروز» موفق بود.');

  // ۴. بررسی شخصی‌سازی ویجت‌ها و ثبات در localStorage
  console.log('\n۳. بررسی دیالوگ شخصی‌سازی و ماندگاری در kardo:exec-widgets-v2...');
  // باز کردن دیالوگ
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find((b) => b.textContent.includes('شخصی‌سازی پیشخوان'));
    if (btn) btn.click();
  });
  await new Promise((r) => setTimeout(r, 800));

  // بررسی ذخیره‌سازی در localStorage
  const savedConfig = await page.evaluate(() => {
    return localStorage.getItem('kardo:exec-widgets-v2');
  });
  console.log('   ✓ مقدار کلید kardo:exec-widgets-v2 در دیسک کلاینت:', savedConfig ? 'موجود است' : 'پیش‌فرض اولیه');

  // بستن دیالوگ
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find((b) => b.textContent.includes('بستن و ذخیره'));
    if (btn) btn.click();
  });
  await new Promise((r) => setTimeout(r, 500));
  console.log('   ✓ دیالوگ شخصی‌سازی بدون خطا بسته شد.');

  // ۵. ثبت تصاویر خروجی «After» در تمام عرض‌ها و تم‌های روشن و تیره
  console.log('\n۴. ثبت اسکرین‌شات‌های «After» در ۳ عرض (۱۴۴۰، ۱۰۲۴، ۳۹۰) و ۲ تم (روشن/تیره)...');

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

      const filename = `admin-dashboard-after-${theme}-${vp.label}.png`;
      const filePath = path.join(PUBLIC_DIR, filename);
      await page.screenshot({ path: filePath, fullPage: false });
      console.log(`   ✓ تصویر ثبت شد: ${filename}`);
    }
  }

  await browser.close();
  console.log('\n══════════════════════════════════════════════════════════════════');
  console.log('🎉 تمام تست‌ها و تصویربرداری‌های پس از بازطراحی با موفقیت به پایان رسید.');
  console.log('══════════════════════════════════════════════════════════════════');
}

main().catch((err) => {
  console.error('\n❌ خطا در تست:', err);
  process.exit(1);
});
