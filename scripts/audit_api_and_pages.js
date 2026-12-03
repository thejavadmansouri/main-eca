const fs = require('fs');
const path = require('path');

async function run() {
  console.log('=== KARDO ERP: SYSTEMATIC API & PAGE AUDIT ===');
  
  // 1. Authenticate as Admin
  const loginRes = await fetch('http://localhost:3000/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  const loginData = await loginRes.json();
  const token = loginData.access_token;
  if (!token) {
    console.error('Failed to log in:', loginData);
    process.exit(1);
  }
  console.log('✓ Admin JWT token obtained successfully.');

  // 2. Test Backend API Endpoints
  const apiEndpoints = [
    '/auth/me',
    '/products',
    '/customers',
    '/documents',
    '/quotations',
    '/wood-orders',
    '/wood-orders/cutting-list',
    '/inventory',
    '/purchases',
    '/suppliers',
    '/inventory-count',
    '/inventory-transfer',
    '/shortages',
    '/reports/low-stock',
    '/vouchers',
    '/treasury',
    '/receipts',
    '/payouts',
    '/users',
    '/settings',
    '/shop-settings',
    '/notifications',
    '/notifications/channels',
    '/crm/opportunities',
    '/crm/activities',
    '/crm/stats',
    '/crm/warranty-tickets',
    '/customer-club/tiers',
    '/customer-club/settings',
    '/customer-club/rewards',
    '/hr/employees',
    '/hr/leaves',
    '/hr/payrolls',
    '/hr/departments',
    '/manufacturing/boms',
    '/manufacturing/workstations',
    '/manufacturing/job-orders',
    '/logistics/drivers',
    '/locations',
    '/base-data/categories',
    '/base-data/brands',
    '/base-data/units',
    '/backups',
    '/reports/dashboard',
    '/reports/sales-summary',
    '/sms-templates',
    '/integrations'
  ];

  console.log('\n--- 1. Testing Core Backend API Endpoints ---');
  let apiErrors = [];
  for (const ep of apiEndpoints) {
    try {
      const res = await fetch('http://localhost:3000' + ep, {
        headers: { 'Authorization': 'Bearer ' + token }
      });
      const status = res.status;
      let text = await res.text();
      if (status >= 400) {
        apiErrors.push({ endpoint: ep, status, error: text.slice(0, 200) });
        console.log(`❌ [${status}] ${ep} -> ${text.slice(0, 100)}`);
      } else {
        console.log(`✅ [${status}] ${ep}`);
      }
    } catch (err) {
      apiErrors.push({ endpoint: ep, status: 'NET_ERR', error: err.message });
      console.log(`💥 [NET_ERR] ${ep} -> ${err.message}`);
    }
  }

  // 3. Test Next.js Admin Pages
  console.log('\n--- 2. Testing Next.js Web Routes ---');
  const webRoutes = [
    '/admin',
    '/admin/pos',
    '/admin/customers',
    '/admin/crm',
    '/admin/customer-club',
    '/admin/documents',
    '/admin/quotations',
    '/admin/online-orders',
    '/admin/returns',
    '/admin/repairs',
    '/admin/orders/tracking',
    '/admin/shop-floor',
    '/admin/wood-industry',
    '/admin/manufacturing',
    '/admin/inventory',
    '/admin/inventory/logs',
    '/admin/purchases',
    '/admin/suppliers',
    '/admin/shortages',
    '/admin/inventory-count',
    '/admin/inventory-transfer',
    '/admin/locations',
    '/admin/labels',
    '/admin/logistics/drivers',
    '/admin/vouchers',
    '/admin/treasury',
    '/admin/receipts',
    '/admin/payouts',
    '/admin/products',
    '/admin/pricing',
    '/admin/base-data',
    '/admin/product-images',
    '/admin/site-products',
    '/admin/hr',
    '/admin/settings',
    '/admin/users',
    '/admin/backups',
    '/admin/shop-settings',
    '/admin/sms-templates',
    '/admin/integrations',
    '/admin/chat',
    '/admin/inbox',
    '/admin/reports',
    '/admin/bi',
    '/portal',
    '/portal/login',
    '/worker'
  ];

  let webErrors = [];
  for (const route of webRoutes) {
    try {
      const res = await fetch('http://localhost:3001' + route);
      const status = res.status;
      if (status >= 400) {
        webErrors.push({ route, status });
        console.log(`❌ [${status}] ${route}`);
      } else {
        console.log(`✅ [${status}] ${route}`);
      }
    } catch (err) {
      webErrors.push({ route, status: 'NET_ERR', error: err.message });
      console.log(`💥 [NET_ERR] ${route} -> ${err.message}`);
    }
  }

  console.log('\n=== AUDIT SUMMARY ===');
  console.log(`Total API endpoints checked: ${apiEndpoints.length}`);
  console.log(`API Errors: ${apiErrors.length}`);
  console.log(`Total Web routes checked: ${webRoutes.length}`);
  console.log(`Web Errors: ${webErrors.length}`);

  if (apiErrors.length > 0) {
    console.log('\nAPI ERRORS DETAIL:');
    console.log(JSON.stringify(apiErrors, null, 2));
  }
  if (webErrors.length > 0) {
    console.log('\nWEB ERRORS DETAIL:');
    console.log(JSON.stringify(webErrors, null, 2));
  }
}

run().catch(console.error);
