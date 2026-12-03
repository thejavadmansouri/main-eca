const fs = require('fs');
const schema = fs.readFileSync('apps/api/prisma/schema.prisma', 'utf8');
const models = [];
const regex = /^model\s+(\w+)\s+\{/gm;
let m;
while ((m = regex.exec(schema)) !== null) {
  models.push(m[1]);
}
console.log('Total models:', models.length);
console.log(models.join(', '));
