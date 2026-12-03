const fs = require('fs');

const content = fs.readFileSync('apps/web/src/app/admin/wood-industry/page.tsx', 'utf8');

// Find all tab triggers or tab state
const tabMatches = content.match(/activeTab\s*===?\s*['"]([^'"]+)['"]/g) || [];
const tabs = [...new Set(tabMatches.map(m => m.split('===')[1] || m.split('==')[1]))].map(s => s.replace(/['"\s]/g, ''));
console.log('Active tab values in page.tsx:', tabs);

// Let's check sections in page.tsx
const headings = content.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/g) || [];
console.log('\nHeadings in page.tsx:');
headings.slice(0, 15).forEach(h => console.log(' - ' + h.replace(/<[^>]+>/g, '').trim()));
