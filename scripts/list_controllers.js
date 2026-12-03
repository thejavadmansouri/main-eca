const fs = require('fs');
const path = require('path');

function walk(dir) {
  let res = [];
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) res.push(...walk(p));
    else if (f.name.endsWith('.controller.ts')) res.push(p);
  }
  return res;
}

const controllers = walk('apps/api/src');
console.log('Found ' + controllers.length + ' controllers:\n');
for (const c of controllers) {
  const content = fs.readFileSync(c, 'utf8');
  const match = content.match(/@Controller\(['"](.*?)['"]\)/);
  const route = match ? match[1] : '(no route)';
  console.log(route.padEnd(25) + ' -> ' + path.relative('apps/api/src', c));
}
