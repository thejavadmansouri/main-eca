const fs = require('fs');
let c = fs.readFileSync('generate.mjs', 'utf8');
c = c.replace(/drawText\(ctx:\s*/g, 'drawText(ctx, ');
fs.writeFileSync('generate.mjs', c);
console.log('done');
