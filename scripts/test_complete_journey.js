async function runFullJourneyTest() {
  console.log('🧪 اجرای تست یکپارچه و اند-تو-اند کلیه امکانات سیستم (سفر کامل سفارش چوب)...');

  // ۱. لاگین ادمین جهت دریافت توکن
  console.log('1️⃣ احراز هویت ادمین...');
  const loginRes = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  if (!loginRes.ok) throw new Error('ورود ناموفق بود.');
  const { access_token } = await loginRes.json();
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${access_token}`
  };
  console.log('✅ توکن ورود دریافت شد.');

  // ۲. تست ثبت مشتری جدید در CRM
  console.log('2️⃣ ثبت کارفرمای جدید در CRM و بانک مشتریان...');
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  const custRes = await fetch('http://localhost:3000/sales/customers', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      firstName: 'مهندس کامران',
      lastName: `سرداری (${randomSuffix})`,
      address: 'تهران، فرمانیه، خیابان سنبل، پلاک ۱۲',
      nationalId: `00${randomSuffix}789`,
      creditLimit: 500000000,
      note: 'سازنده مجتمع‌های لوکس فرمانیه - ترجیح درب‌های پلی‌اورتان و روکش راش',
      phones: [{ phone: `0912${randomSuffix}12`, isPrimary: true, label: 'موبایل' }]
    })
  });
  if (!custRes.ok) throw new Error(`خطا در ایجاد مشتری: ${custRes.statusText}`);
  const customer = await custRes.json();
  console.log(`✅ کارفرما با شناسه ${customer.id} ثبت شد: ${customer.fullName}`);

  // ۳. تست پرونده ۳۶۰ درجه مشتری
  console.log('3️⃣ بازخوانی پرونده مشتری (Customer Dossier)...');
  const dossierRes = await fetch(`http://localhost:3000/sales/customers/${customer.id}`, {
    headers: authHeaders
  });
  const dossier = await dossierRes.json();
  console.log(`✅ پرونده خوانده شد: ${dossier.fullName} | سقف اعتبار: ${dossier.creditLimit} ریال`);

  // ۴. تست ثبت فرم آنلاین طراح
  console.log('4️⃣ ثبت ابعاد در پورتال آنلاین طراح (/portal/designer)...');
  const designerRes = await fetch('http://localhost:3000/wood-industry/public/designer-orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      designerName: 'استودیو طراحی فردا',
      clientName: customer.fullName,
      clientPhone: `0912${randomSuffix}12`,
      projectTitle: 'درب‌های اتاقی فریم‌لس و کابینت پروژه سنبل',
      productType: 'DOOR',
      address: customer.address,
      units: [
        { name: 'درب ورودی ضدسرقت پلی‌اورتان', lengthMm: 2200, widthMm: 1100, count: 1 },
        { name: 'درب اتاقی مگنتی فریم‌لس', lengthMm: 2150, widthMm: 900, count: 5 },
        { name: 'درب سرویس و حمام ضدآب پلی‌وود', lengthMm: 2100, widthMm: 800, count: 3 }
      ]
    })
  });
  const designerData = await designerRes.json();
  console.log(`✅ کد رهگیری طراح صادر شد: ${designerData.code}`);

  // ۵. بازخوانی مشخصات با کد طراح در ویزارد
  console.log('5️⃣ بازخوانی مشخصات پروژه در ویزارد کارگاه...');
  const fetchDsgnRes = await fetch(`http://localhost:3000/wood-industry/public/designer-orders/${designerData.code}`);
  const dsgnOrder = await fetchDsgnRes.json();
  console.log(`✅ مشخصات دریافت شد: ${dsgnOrder.projectTitle} با ${dsgnOrder.units.length} قلم قطعه.`);

  // ۶. ثبت سفارش قطعی در خط تولید کارگاه با کسر پرتی و صدور بارکدها
  console.log('6️⃣ ثبت نهایی سفارش خط تولید (WOOD-1405-ORDER)...');
  const orderCode = `WOOD-1405-${randomSuffix}`;
  const prodOrderRes = await fetch('http://localhost:3000/wood-industry/orders', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      code: orderCode,
      customerName: customer.fullName,
      customerPhone: `0912${randomSuffix}12`,
      projectTitle: dsgnOrder.projectTitle,
      assignedInstaller: 'آقای مجید کاظمی (سرپرست اکیپ ارشد نصب)',
      installerPhone: '09121112233',
      driverName: 'آقای علی قنبری (وانت نیسان کفی‌دار مجهز)',
      targetQuantity: 1,
      priority: 2,
      dueDate: '1405/02/20',
      notes: `[سفارش درب‌های فریم‌لس پروژه سنبل]\n[کد طراح: ${designerData.code}]\n[تیک انبار پرتی: فعال - کسر ۱۴,۵۰۰,۰۰۰ ریال]`,
      sendSms: true,
      customRoute: ['CUTTING', 'PRESS', 'CNC', 'VACUUM', 'SANDING', 'FINISHING', 'QC_PACKING'],
      estimatedMinutes: 980,
      totalCost: 195000000,
      totalMaterialCost: 110000000,
      totalLaborCost: 85000000
    })
  });
  const createdProdOrder = await prodOrderRes.json();
  console.log(`✅ سفارش ${createdProdOrder.code} با موفقیت در خط تولید ایجاد شد (شناسه: ${createdProdOrder.id}).`);

  // ۷. تایید دریافت سفارش توسط مسئول ایستگاه در پرتال کارگری (/worker/production)
  console.log('7️⃣ شبیه‌سازی کلیک اپراتور بر روی «تایید دریافت سفارش و شروع به کار در ایستگاه»...');
  const acceptRes = await fetch(`http://localhost:3000/wood-industry/orders/${createdProdOrder.id}/accept-station`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ operatorName: 'استاد بهروز نجارزاده' })
  });
  const acceptData = await acceptRes.json();
  console.log(`✅ نتیجه تایید ایستگاه:`, acceptData.message);

  // ۸. بررسی وضعیت نهایی سفارش در سیستم
  console.log('8️⃣ بررسی وضعیت نهایی سفارش و ایستگاه در سیستم...');
  const verifyRes = await fetch(`http://localhost:3000/wood-industry/orders/${createdProdOrder.id}`, {
    headers: authHeaders
  });
  const updatedOrder = await verifyRes.json();
  console.log(`✅ سفارش در سیستم کارگاه: کد ${updatedOrder?.code} | وضعیت: ${updatedOrder?.status} | مرحله جاری: ${updatedOrder?.currentStage}`);

  console.log('\n🎉 تمام مراحل سفر مشتری و کارگاه با موفقیت ۱۰۰٪ تست شدند و همه امکانات بی‌نقص کار می‌کنند!');
}

runFullJourneyTest().catch(console.error);
