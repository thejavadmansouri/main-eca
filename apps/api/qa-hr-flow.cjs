/* eslint-disable no-console */
// تست یکپارچهٔ جریان استخدام — دیتای ایزوله، پاک‌سازی کامل در پایان.
const { PrismaClient } = require('@prisma/client');
const argon2 = require('argon2');
const sharp = require('sharp');
const { randomUUID } = require('crypto');
const fs = require('fs');
const path = require('path');

const prisma = new PrismaClient();
const BASE = 'http://127.0.0.1:3000';
const tag = `qa${Date.now().toString(36)}`;
const results = [];

function ok(name, detail = '') {
  results.push({ name, pass: true, detail });
  console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`);
}
function fail(name, detail) {
  results.push({ name, pass: false, detail });
  console.log(`FAIL  ${name} — ${detail}`);
}
function assert(cond, name, detail = '') {
  if (cond) ok(name, detail);
  else fail(name, detail);
}

async function api(path, { method = 'GET', token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(BASE + path, { method, headers, body: payload });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, json, headers: res.headers };
}

async function login(username, password) {
  const res = await api('/auth/login', { method: 'POST', body: { username, password } });
  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`login ${username} failed: ${res.status} ${JSON.stringify(res.json)}`);
  }
  return res.json.access_token;
}

async function makeJpeg(label) {
  return sharp({
    create: { width: 420, height: 560, channels: 3, background: { r: 245, g: 245, b: 240 } },
  })
    .composite([
      {
        input: Buffer.from(
          `<svg width="420" height="560"><rect x="24" y="24" width="372" height="512" fill="none" stroke="#333" stroke-width="3"/><text x="50%" y="50%" font-size="28" text-anchor="middle" fill="#333">${label}</text></svg>`,
        ),
      },
    ])
    .jpeg()
    .toBuffer();
}

async function uploadPage(documentId, token, buffer, name, mime, extra = {}) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mime }), name);
  for (const [k, v] of Object.entries(extra)) form.append(k, String(v));
  return api(`/hr/documents/${documentId}/pages`, { method: 'POST', token, form });
}

async function main() {
  const testStart = new Date();
  const password = 'Qa!Passw0rd-2026';
  const createdUserIds = [];
  const createdEmployeeIds = [];

  // ── کاربران تست ──
  const adminHash = await argon2.hash(password);
  const admin = await prisma.user.create({
    data: {
      username: `${tag}_admin`,
      password: adminHash,
      fullName: 'مدیر آزمون',
      role: 'ADMIN',
      canManageSite: true,
      permissions: [],
    },
  });
  createdUserIds.push(admin.id);
  const manager = await prisma.user.create({
    data: {
      username: `${tag}_mgr`,
      password: adminHash,
      fullName: 'مدیر منابع انسانی',
      role: 'MANAGER',
      permissions: ['hr:view', 'hr:manage'],
    },
  });
  createdUserIds.push(manager.id);
  const noHrManager = await prisma.user.create({
    data: {
      username: `${tag}_mgr_nohr`,
      password: adminHash,
      fullName: 'مدیر بدون مجوز',
      role: 'MANAGER',
      permissions: [],
    },
  });
  createdUserIds.push(noHrManager.id);
  const freeAccount = await prisma.user.create({
    data: {
      username: `${tag}_free`,
      password: adminHash,
      fullName: 'اپراتور آزاد',
      role: 'STAFF',
      permissions: [],
    },
  });
  createdUserIds.push(freeAccount.id);

  const adminToken = await login(admin.username, password);
  const managerToken = await login(manager.username, password);
  const noHrToken = await login(noHrManager.username, password);

  // ── ۱. قابلیت‌ها ──
  const capAdmin = await api('/hr/onboarding/capabilities', { token: adminToken });
  assert(capAdmin.status === 200 && capAdmin.json.canCreateAccount === true, 'ADMIN می‌تواند حساب بسازد');
  const capMgr = await api('/hr/onboarding/capabilities', { token: managerToken });
  assert(
    capMgr.status === 200 && capMgr.json.canCreateAccount === false && capMgr.json.canLinkAccount === true,
    'مدیر HR: اتصال بله، ساخت حساب خیر',
  );

  // ── ۲. استخدام بدون مدرک و بدون حساب ──
  const req1 = randomUUID();
  const onboard1 = await api('/hr/onboarding', {
    method: 'POST',
    token: adminToken,
    body: {
      clientRequestId: req1,
      employee: {
        personnelCode: `${tag}-1001`,
        firstName: 'آزمون',
        lastName: 'بدون‌مدرک',
        nationalId: '0012345671',
        mobile: '09120000001',
        jobTitle: 'اپراتور تست',
      },
      contract: { initialDailySalary: 3000000 },
      account: { mode: 'NONE' },
      documents: [],
    },
  });
  assert(onboard1.status === 201 && onboard1.json.employee?.id, 'استخدام بدون مدرک/حساب', `status=${onboard1.status}`);
  if (onboard1.json?.employee?.id) createdEmployeeIds.push(onboard1.json.employee.id);
  assert(
    onboard1.json?.contract?.contractNumber === `DEC-${tag}-1001`,
    'حکم اولیه در همان تراکنش ساخته شد',
  );

  // ── ۳. ارسال دوباره همان کلید → پرونده تکراری نمی‌سازد ──
  const replay = await api('/hr/onboarding', {
    method: 'POST',
    token: adminToken,
    body: {
      clientRequestId: req1,
      employee: {
        personnelCode: `${tag}-1001`,
        firstName: 'آزمون',
        lastName: 'بدون‌مدرک',
        nationalId: '0012345671',
        mobile: '09120000001',
        jobTitle: 'اپراتور تست',
      },
      contract: { initialDailySalary: 3000000 },
      account: { mode: 'NONE' },
      documents: [],
    },
  });
  assert(
    replay.status === 201 && replay.json.employee?.id === onboard1.json.employee.id && replay.json.idempotentReplay === true,
    'ارسال دوباره با همان کلید → همان پرونده',
  );
  const countAfterReplay = await prisma.employee.count({ where: { nationalId: '0012345671' } });
  assert(countAfterReplay === 1, 'تعداد پرونده پس از ارسال دوباره = ۱');

  // ── ۴. شناسنامه دوصفحه + سفته ──
  const ledgerBefore = await prisma.customerLedger.count();
  const onboard2 = await api('/hr/onboarding', {
    method: 'POST',
    token: adminToken,
    body: {
      clientRequestId: randomUUID(),
      employee: {
        personnelCode: `${tag}-1002`,
        firstName: 'نمونه',
        lastName: 'مدرک‌دار',
        nationalId: '0012345672',
        mobile: '09120000002',
        jobTitle: 'کارشناس تست',
      },
      contract: { initialDailySalary: 3200000 },
      account: { mode: 'NONE' },
      documents: [
        { clientDocId: 'd1', type: 'BIRTH_CERTIFICATE', title: 'شناسنامه' },
        {
          clientDocId: 'd2',
          type: 'CHEQUE',
          chequeNumber: 'CHQ-TEST-001',
          chequeAmount: 500000000,
          chequeCurrency: 'TOMAN',
          notes: 'سفته ضمانت استخدام تستی',
        },
      ],
    },
  });
  assert(onboard2.status === 201 && onboard2.json.documents?.length === 2, 'ثبت دو مدرک همراه استخدام');
  const employee2 = onboard2.json.employee.id;
  createdEmployeeIds.push(employee2);
  const docBirth = onboard2.json.documents.find((d) => d.type === 'BIRTH_CERTIFICATE');
  const docCheque = onboard2.json.documents.find((d) => d.type === 'CHEQUE');
  assert(
    docCheque?.chequeNumber === 'CHQ-TEST-001' && docCheque?.chequeAmount === 500000000 && docCheque?.chequeCurrency === 'TOMAN',
    'اطلاعات سفته با واحد پول ذخیره شد',
  );
  assert(
    (await prisma.customerLedger.count()) === ledgerBefore,
    'سفته هیچ بدهی/دریافتی ایجاد نکرد',
  );

  const jpgFront = await makeJpeg('BIRTH FRONT');
  const jpgBack = await makeJpeg('BIRTH BACK');
  const p1 = await uploadPage(docBirth.id, adminToken, jpgFront, 'front.jpg', 'image/jpeg', { pageNumber: 1, side: 'FRONT' });
  const p2 = await uploadPage(docBirth.id, adminToken, jpgBack, 'back.jpg', 'image/jpeg', { pageNumber: 2, side: 'BACK' });
  assert(p1.status === 201 && p2.status === 201, 'بارگذاری دو صفحهٔ شناسنامه', `${p1.status}/${p2.status}`);

  const p2dup = await uploadPage(docBirth.id, adminToken, jpgBack, 'back.jpg', 'image/jpeg', { pageNumber: 3, side: 'BACK' });
  assert(p2dup.status === 201 && p2dup.json.deduped === true, 'بارگذاری دوبارهٔ همان بایت صفحهٔ تکراری نمی‌سازد');

  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
  const pdfPage = await uploadPage(docCheque.id, adminToken, pdf, 'scan.pdf', 'application/pdf', { pageNumber: 1 });
  assert(pdfPage.status === 201, 'فایل PDF اسکنر پذیرفته شد');

  const bad = await uploadPage(docCheque.id, adminToken, Buffer.from('<html><script>alert(1)</script></html>'), 'evil.html', 'text/html', { pageNumber: 9 });
  assert(bad.status === 400, 'فایل غیرمجاز (HTML) رد شد', `status=${bad.status}`);

  const big = Buffer.alloc(11 * 1024 * 1024, 0xff);
  const tooBig = await uploadPage(docCheque.id, adminToken, big, 'big.jpg', 'image/jpeg', { pageNumber: 10 });
  assert(tooBig.status === 413 || tooBig.status === 400, 'فایل بیش از ۱۰MB رد شد', `status=${tooBig.status}`);

  // ── ۵. مشاهده پس از بازکردن دوباره ──
  const list = await api(`/hr/employees/${employee2}/documents`, { token: managerToken });
  const birth = list.json?.find?.((d) => d.type === 'BIRTH_CERTIFICATE');
  assert(
    list.status === 200 && birth?.pages?.length === 2 && birth.pages[0].pageNumber === 1 && birth.pages[1].pageNumber === 2,
    'دو صفحهٔ شناسنامه از پرونده خوانده شد',
  );
  const chequeListed = list.json?.find?.((d) => d.type === 'CHEQUE');
  assert(chequeListed?.pages?.[0]?.asset?.mimeType === 'application/pdf', 'PDF سفته در پرونده دیده می‌شود');

  const fileRes = await fetch(`${BASE}/hr/documents/pages/${birth.pages[0].id}/file`, {
    headers: { Authorization: `Bearer ${managerToken}` },
  });
  const fileBuf = Buffer.from(await fileRes.arrayBuffer());
  assert(fileRes.status === 200 && fileBuf.length > 1000 && fileRes.headers.get('content-type') === 'image/jpeg', 'فایل تصویری با مجوز خوانده شد');
  assert(fileRes.headers.get('cache-control')?.includes('no-store'), 'پاسخ فایل no-store است');

  const noAuth = await fetch(`${BASE}/hr/documents/pages/${birth.pages[0].id}/file`);
  assert(noAuth.status === 401, 'خواندن فایل بدون توکن ۴۰۱ شد', `status=${noAuth.status}`);

  const noHr = await fetch(`${BASE}/hr/documents/pages/${birth.pages[0].id}/file`, {
    headers: { Authorization: `Bearer ${noHrToken}` },
  });
  assert(noHr.status === 403, 'مدیر بدون مجوز HR فایل هویتی را نتوانست بخواند', `status=${noHr.status}`);

  const noHrOnboard = await api('/hr/onboarding', {
    method: 'POST',
    token: noHrToken,
    body: {
      clientRequestId: randomUUID(),
      employee: { personnelCode: `${tag}-9999`, firstName: 'x', lastName: 'y', nationalId: '0012345679', mobile: '09120000009', jobTitle: 'z' },
      contract: { initialDailySalary: 1000000 },
    },
  });
  assert(noHrOnboard.status === 403, 'مدیر بدون مجوز HR نتوانست استخدام کند', `status=${noHrOnboard.status}`);

  // ── ۶. اتصال حساب موجود ──
  const linkRes = await api(`/hr/employees/${employee2}/account`, {
    method: 'POST',
    token: managerToken,
    body: { mode: 'LINK', userId: freeAccount.id },
  });
  assert(linkRes.status === 201 && linkRes.json.username === freeAccount.username && !linkRes.json.initialPassword, 'اتصال حساب آزاد توسط مدیر HR');
  const emp2AfterLink = await prisma.employee.findUnique({ where: { id: employee2 }, select: { userId: true } });
  assert(emp2AfterLink.userId === freeAccount.id, 'Employee.userId به حساب آزاد وصل شد');

  // ── ۷. ساخت حساب جدید + تحویل رمز یک‌بار ──
  const onboard3 = await api('/hr/onboarding', {
    method: 'POST',
    token: adminToken,
    body: {
      clientRequestId: randomUUID(),
      employee: {
        personnelCode: `${tag}-1003`,
        firstName: 'کاربر',
        lastName: 'اپلیکیشن',
        nationalId: '0012345673',
        mobile: '09120000003',
        jobTitle: 'اپراتور انبار',
      },
      contract: { initialDailySalary: 3100000 },
      account: {
        mode: 'CREATE',
        username: `${tag}_app`,
        password: 'App!User-2026',
        role: 'STAFF',
      },
      documents: [],
    },
  });
  const employee3 = onboard3.json?.employee?.id;
  if (employee3) createdEmployeeIds.push(employee3);
  const createdUserId = onboard3.json?.account?.id;
  if (createdUserId) createdUserIds.push(createdUserId);
  assert(
    onboard3.status === 201 && onboard3.json.account?.created === true && onboard3.json.account?.initialPassword === 'App!User-2026',
    'ساخت حساب جدید + تحویل رمز اولیه',
    `status=${onboard3.status}`,
  );

  const appLogin = await api('/auth/login', { method: 'POST', body: { username: `${tag}_app`, password: 'App!User-2026' } });
  assert(appLogin.status === 201 || appLogin.status === 200, 'ورود با حساب ساخته‌شده از مسیر اپ اندروید', `status=${appLogin.status}`);
  if (appLogin.json?.access_token) {
    const me = await api('/auth/me', { token: appLogin.json.access_token });
    assert(me.status === 200 && me.json.username === `${tag}_app`, 'توکن اپ معتبر و /auth/me پاسخ داد');
  }

  // ── ۸. نام کاربری تکراری → خطای قابل‌نمایش، بدون پروندهٔ نیمه‌کاره ──
  const dupReq = randomUUID();
  const dup = await api('/hr/onboarding', {
    method: 'POST',
    token: adminToken,
    body: {
      clientRequestId: dupReq,
      employee: {
        personnelCode: `${tag}-1004`,
        firstName: 'تکراری',
        lastName: 'نام‌کاربری',
        nationalId: '0012345674',
        mobile: '09120000004',
        jobTitle: 'اپراتور',
      },
      contract: { initialDailySalary: 3000000 },
      account: { mode: 'CREATE', username: `${tag}_app`, password: 'Another!2026', role: 'STAFF' },
      documents: [{ clientDocId: 'x', type: 'OTHER', title: 'مدرک تستی' }],
    },
  });
  assert(
    dup.status === 409 && dup.json?.field === 'account.username' && dup.json?.section === 'access',
    'نام کاربری تکراری ۴۰۹ با فیلد مشخص',
    `status=${dup.status} body=${JSON.stringify(dup.json)}`,
  );
  const dupEmployee = await prisma.employee.findFirst({ where: { nationalId: '0012345674' } });
  const dupRequest = await prisma.hrOnboardingRequest.findUnique({ where: { clientRequestId: dupReq } });
  assert(!dupEmployee && !dupRequest, 'برخورد نام کاربری هیچ پرونده/درخواست نیمه‌کاره‌ای نساخت');

  // ── ۹. مدیر HR نمی‌تواند حساب جدید بسازد ──
  const mgrCreate = await api(`/hr/employees/${onboard1.json.employee.id}/account`, {
    method: 'POST',
    token: managerToken,
    body: { mode: 'CREATE', username: `${tag}_mgrcreate`, password: 'Whatever!2026', role: 'STAFF' },
  });
  assert(mgrCreate.status === 403, 'مدیر HR از ساخت حساب جدید منع شد', `status=${mgrCreate.status}`);

  // ── ۱۰. جایگزینی و حذف صفحه ──
  const replace = await fetch(`${BASE}/hr/documents/pages/${birth.pages[1].id}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: (() => {
      const form = new FormData();
      form.append('file', new Blob([jpgFront], { type: 'image/jpeg' }), 'replacement.jpg');
      return form;
    })(),
  });
  assert(replace.status === 200, 'جایگزینی صفحه انجام شد', `status=${replace.status}`);
  const delPage = await api(`/hr/documents/pages/${birth.pages[0].id}`, { method: 'DELETE', token: adminToken });
  const afterDelete = await api(`/hr/employees/${employee2}/documents`, { token: adminToken });
  const birthAfter = afterDelete.json.find((d) => d.type === 'BIRTH_CERTIFICATE');
  assert(delPage.status === 200 && birthAfter.pages.length === 1, 'حذف یک صفحه از مدرک');

  // ── پاک‌سازی ──
  for (const id of createdEmployeeIds) {
    await prisma.employeeDocumentPage.deleteMany({ where: { document: { employeeId: id } } });
    await prisma.employeeDocument.deleteMany({ where: { employeeId: id } });
    await prisma.employeeContract.deleteMany({ where: { employeeId: id } });
    await prisma.employee.deleteMany({ where: { id } });
  }
  await prisma.hrOnboardingRequest.deleteMany({ where: { createdAt: { gte: testStart } } });
  if (createdEmployeeIds.length) {
    await prisma.asset.deleteMany({
      where: { OR: createdEmployeeIds.map((id) => ({ path: { startsWith: `/private/hr-documents/${id}/` } })) },
    });
    for (const id of createdEmployeeIds) {
      fs.rmSync(path.join(process.cwd(), 'storage-private', 'hr-documents', id), { recursive: true, force: true });
    }
  }
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });

  const leftovers = {
    employees: await prisma.employee.count({ where: { nationalId: { in: ['0012345671', '0012345672', '0012345673', '0012345674', '0012345679'] } } }),
    users: await prisma.user.count({ where: { username: { startsWith: tag } } }),
    docs: await prisma.employeeDocument.count(),
  };
  assert(leftovers.employees === 0 && leftovers.users === 0 && leftovers.docs === 0, 'پاک‌سازی کامل دیتای تست', JSON.stringify(leftovers));

  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} tests passed`);
  if (failed.length) {
    console.log('FAILED:', failed.map((f) => f.name).join(' | '));
    process.exitCode = 1;
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
