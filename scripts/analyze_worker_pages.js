const fs = require('fs');

console.log('=== WORKER PAGES AUDIT ===');

if (fs.existsSync('apps/web/src/app/worker/production/page.tsx')) {
  const p = fs.readFileSync('apps/web/src/app/worker/production/page.tsx', 'utf8');
  console.log('Worker production page length:', p.length);
  const titles = p.match(/(?:title|header|h[1-4]|placeholder)=["']([^"']+)["']/g) || [];
  console.log('Sample titles/labels in worker production:', titles.slice(0, 10));
}

if (fs.existsSync('apps/web/src/app/worker/scan/page.tsx')) {
  const s = fs.readFileSync('apps/web/src/app/worker/scan/page.tsx', 'utf8');
  console.log('\nWorker scan page length:', s.length);
  const titles = s.match(/(?:title|header|h[1-4]|placeholder)=["']([^"']+)["']/g) || [];
  console.log('Sample titles/labels in worker scan:', titles.slice(0, 10));
}

if (fs.existsSync('apps/web/src/app/track/[token]/page.tsx')) {
  const t = fs.readFileSync('apps/web/src/app/track/[token]/page.tsx', 'utf8');
  console.log('\nPublic track [token] page length:', t.length);
}
