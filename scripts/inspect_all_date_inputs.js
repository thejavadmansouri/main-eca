const fs = require('fs');
const path = require('path');

const targetFiles = [
  'apps/web/src/app/admin/hr/decree-dialog.tsx',
  'apps/web/src/app/admin/hr/advances-tab.tsx',
  'apps/web/src/app/admin/hr/leaves-tab.tsx',
  'apps/web/src/app/admin/profile/profile-leaves-tab.tsx',
  'apps/web/src/app/admin/profile/profile-advances-tab.tsx',
  'apps/web/src/app/worker/leaves/page.tsx',
  'apps/web/src/app/worker/advances/page.tsx',
  'apps/web/src/app/admin/treasury/page.tsx',
  'apps/web/src/app/admin/wood-industry/contract-dialog.tsx',
  'apps/web/src/app/admin/wood-industry/page.tsx',
  'apps/web/src/app/admin/customers/[id]/_components/customer-installations-tab.tsx',
  'apps/web/src/app/admin/customers/[id]/_components/customer-wood-tab.tsx',
  'apps/web/src/app/worker/installations/page.tsx',
  'apps/web/src/app/admin/inventory/logs/page.tsx',
  'apps/web/src/app/admin/purchases/import/page.tsx',
  'apps/web/src/app/admin/orders/tracking/_components/project-journey-detail-dialog.tsx',
  'apps/web/src/app/admin/shop-floor/page.tsx',
];

for (const rel of targetFiles) {
  if (!fs.existsSync(rel)) continue;
  const content = fs.readFileSync(rel, 'utf8');
  const lines = content.split('\n');
  const matches = [];
  lines.forEach((l, idx) => {
    if (l.includes('type="date"') || l.includes("type='date'") || l.includes('1403') || l.includes('1404')) {
      matches.push({ line: idx + 1, text: l.trim() });
    }
  });
  if (matches.length > 0) {
    console.log(`\n=== ${rel} (${matches.length} matches) ===`);
    matches.forEach(m => console.log(`  L${m.line}: ${m.text}`));
  }
}
