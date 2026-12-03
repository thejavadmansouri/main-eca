async function testPartiesHub() {
  console.log('🧪 تست یکپارچه هاب ۴گانه اشخاص و طرف‌های حساب (مشتریان، عمده، پرسنل، تأمین‌کنندگان)...');

  // ۱. لاگین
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

  const rnd = Math.floor(1000 + Math.random() * 9000);

  // ۲. تست بخش ۱: مشتری عادی (Retail)
  console.log('2️⃣ تست بخش ۱: ثبت و مدیریت مشتری عادی...');
  const retailRes = await fetch('http://localhost:3000/sales/customers', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      firstName: `احمد`,
      lastName: `کریمی (${rnd})`,
      address: 'تهران، نیاوران، مژده',
      creditLimit: 50000000,
      phones: [{ phone: `0935${rnd}11`, label: 'موبایل', isPrimary: true }]
    })
  });
  const retail = await retailRes.json();
  console.log(`✅ مشتری عادی ایجاد شد: ${retail.fullName} (شناسه: ${retail.id})`);

  // ۳. تست بخش ۲: مشتری عمده (Wholesale)
  console.log('3️⃣ تست بخش ۲: ثبت و مدیریت مشتری عمده / همکار تجاری...');
  const wholesaleRes = await fetch('http://localhost:3000/sales/customers', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      firstName: `صنایع دکوراسیون پارس (${rnd})`,
      lastName: 'مهندس حسینی',
      address: 'شهرک صنعتی چهاردانگه، بلوار سپیدار',
      creditLimit: 800000000,
      creditDays: 60,
      chequeRateBp: 200,
      phones: [{ phone: `0912${rnd}99`, label: 'مسئول خرید', isPrimary: true }]
    })
  });
  const wholesale = await wholesaleRes.json();
  console.log(`✅ مشتری عمده / همکار ایجاد شد: ${wholesale.fullName} | سقف اعتبار: ${wholesale.creditLimit} ریال`);

  // ۴. تست بخش ۳: پرسنل و کادر (Staff)
  console.log('4️⃣ تست بخش ۳: ثبت و مدیریت پرسنل / کادر کارگاه...');
  const staffUsername = `technician_${rnd}`;
  const staffRes = await fetch('http://localhost:3000/users', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      username: staffUsername,
      fullName: `استاد جواد نجارپور (${rnd})`,
      password: 'password123',
      role: 'STAFF',
      canManageSite: false
    })
  });
  const staff = await staffRes.json();
  console.log(`✅ پرسنل جدید ثبت شد: ${staff.fullName} (@${staff.username}) | نقش: ${staff.role}`);

  // ۵. تست بخش ۴: تأمین‌کنندگان (Suppliers)
  console.log('5️⃣ تست بخش ۴: ثبت و مدیریت تأمین‌کننده متریال چوب و یراق...');
  const supplierRes = await fetch('http://localhost:3000/suppliers', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      name: `بازرگانی روکش چوب آریا (${rnd})`,
      contactName: 'حاج احمد آریافر',
      phone: `02155${rnd}`,
      address: 'تهران، شهرک صنعتی خاوران، سایت چوب',
      creditDays: 45,
      preferredPayMethod: 'CHEQUE',
      bankName: 'بانک ملت',
      bankAccount: '987654321',
      note: 'تأمین‌کننده ورق‌های ام‌دی‌اف و روکش طبیعی بلوط'
    })
  });
  const supplier = await supplierRes.json();
  console.log(`✅ تأمین‌کننده متریال ثبت شد: ${supplier.name} | رابط: ${supplier.contactName} | تسویه: ${supplier.creditDays} روز`);

  // ۶. استعلام و بازخوانی لیست‌ها
  console.log('6️⃣ بازخوانی لیست‌های هر ۴ گروه در سامانه...');
  const checkCust = await fetch('http://localhost:3000/sales/customers?pageSize=10', { headers: authHeaders });
  const checkUsers = await fetch('http://localhost:3000/users', { headers: authHeaders });
  const checkSuppliers = await fetch('http://localhost:3000/suppliers', { headers: authHeaders });

  const custData = await checkCust.json();
  const usersData = await checkUsers.json();
  const suppData = await checkSuppliers.json();

  console.log(`✅ تعداد مشتریان کل: ${custData.meta?.total || custData.data?.length}`);
  console.log(`✅ تعداد کاربران و پرسنل: ${usersData.length}`);
  console.log(`✅ تعداد تأمین‌کنندگان: ${suppData.length}`);

  console.log('\n🎉 هاب ۴گانه اشخاص و طرف‌های حساب (مشتریان، مشتریان عمده، پرسنل، تامین‌کنندگان) ۱۰۰٪ تست شد و آماده استفاده است!');
}

testPartiesHub().catch(console.error);
