const fs = require('fs');

const s = fs.readFileSync('apps/web/src/app/admin/wood-industry/page.tsx', 'utf8');
const lines = s.split('\n');

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('setActiveTab(') || lines[i].includes('const [activeTab')) {
    console.log(`Line ${i+1}: ${lines[i].trim()}`);
  }
}
