async function verifyCleanEndpoints() {
  const loginRes = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  const { access_token } = await loginRes.json();
  const headers = { Authorization: `Bearer ${access_token}` };

  const [custRes, suppRes, usersRes, ordersRes, whRes] = await Promise.all([
    fetch('http://localhost:3000/sales/customers', { headers }),
    fetch('http://localhost:3000/suppliers', { headers }),
    fetch('http://localhost:3000/users', { headers }),
    fetch('http://localhost:3000/wood-industry/orders', { headers }),
    fetch('http://localhost:3000/warehouses', { headers }),
  ]);

  const cust = await custRes.json();
  const supp = await suppRes.json();
  const users = await usersRes.json();
  const orders = await ordersRes.json();
  const wh = await whRes.json();

  console.log('--- وضعیت سرویس‌های سامانه پس از پاک‌سازی ---');
  console.log('مشتریان:', cust.data ? cust.data.length : cust.length);
  console.log('تأمین‌کنندگان:', supp.length);
  console.log('کاربران:', users.map(u => ({ username: u.username, role: u.role })));
  console.log('سفارشات تولید چوب:', orders.length);
  console.log('انبارها:', wh.map(w => ({ name: w.name, code: w.code })));
}

verifyCleanEndpoints().catch(console.error);
