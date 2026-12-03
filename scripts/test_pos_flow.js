async function testPosFlow() {
  console.log('Testing POS sale creation flow...');
  
  // 1. Login
  const loginRes = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  const { access_token: token } = await loginRes.json();

  // 2. Fetch products to get an available product
  const prodRes = await fetch('http://localhost:3000/products', {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const prodJson = await prodRes.json();
  const products = Array.isArray(prodJson) ? prodJson : (prodJson.data || []);
  const prod = products.find(p => p.price > 0) || products[0];
  console.log('Using product:', prod.id, prod.name, 'Price:', prod.price);

  // 3. Fetch customers
  const custRes = await fetch('http://localhost:3000/sales/customers', {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const custJson = await custRes.json();
  const customers = Array.isArray(custJson) ? custJson : (custJson.data || []);
  const cust = customers[0];
  console.log('Using customer:', cust.id, cust.name);

  // 4. Fetch warehouses
  const whRes = await fetch('http://localhost:3000/warehouses', {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const warehouses = await whRes.json();
  const warehouseId = warehouses[0]?.id;
  console.log('Using warehouse:', warehouseId, warehouses[0]?.name);

  // 5. Create an invoice with CASH payment
  const invoicePayload = {
    idempotencyKey: 'test-pos-' + Date.now(),
    warehouseId: warehouseId,
    customerId: cust.id,
    lines: [
      {
        productId: prod.id,
        quantity: 1,
        unitPrice: 1500000,
        discount: 0
      }
    ],
    payments: [
      {
        method: 'CASH',
        amount: 1500000
      }
    ],
    note: 'تست خودکار ثبت فاکتور صندوق'
  };

  const invRes = await fetch('http://localhost:3000/sales/invoices', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify(invoicePayload)
  });

  const invData = await invRes.json();
  if (invRes.status === 201 || invRes.status === 200) {
    console.log('✅ Invoice created successfully! Invoice ID:', invData.id, 'Code:', invData.code);
  } else {
    console.error('❌ Failed to create invoice:', invRes.status, invData);
  }
}

testPosFlow().catch(console.error);
