const fs = require('fs');

const api = fs.readFileSync('apps/web/src/lib/api.ts', 'utf8');
const lines = api.split('\n');

const woodFns = [];
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('/wood-industry')) {
    // Look back for export async function
    for (let j = Math.max(0, i - 5); j <= i; j++) {
      if (lines[j].includes('export async function')) {
        woodFns.push(lines[j].trim());
        break;
      }
    }
  }
}

console.log('Wood functions in apps/web/src/lib/api.ts:', woodFns.length);
woodFns.forEach(fn => console.log(' * ' + fn));
