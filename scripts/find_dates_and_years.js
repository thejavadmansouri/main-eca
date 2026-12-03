const fs = require('fs');
const path = require('path');

function walk(dir) {
  let res = [];
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) res.push(...walk(p));
    else if (f.name.endsWith('.tsx') || f.name.endsWith('.ts')) res.push(p);
  }
  return res;
}

const files = walk('apps/web/src');
const nativeDateFiles = [];
const year1403Files = [];
const year1404Files = [];

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  const rel = path.relative('apps/web/src', file);
  if (content.includes('type="date"') || content.includes("type='date'")) {
    nativeDateFiles.push(rel);
  }
  if (content.includes('1403')) {
    year1403Files.push(rel);
  }
  if (content.includes('1404')) {
    year1404Files.push(rel);
  }
}

console.log('--- Native Date Inputs (need JalaliDateInput) ---');
console.log(nativeDateFiles);

console.log('\n--- Files referencing 1403 ---');
console.log(year1403Files);

console.log('\n--- Files referencing 1404 ---');
console.log(year1404Files);
