const fs = require('fs');

const svg = fs.readFileSync('C:/Users/K/Downloads/MDF-workshop-end-to-end-process (1).svg', 'utf8');

// Let's test finding all <g> elements and badges
// The structure in SVG:
// <g><rect x="..." y="..." width="..." height="..." .../><text ... class="nm">...</text>...</g>
// followed optionally by:
// <rect x="..." y="..." width="50" height="22" rx="7" fill="#111827"/>
// <text x="..." y="..." class="bd" text-anchor="middle">الف۱</text>

// Let's find each stage box
const regex = /(<g>[\s\S]*?<\/g>)(\s*<rect[^>]*fill=\"#111827\"[^>]*\/>\s*<text[^>]*class=\"bd\"[^>]*>([^<]+)<\/text>)?/g;

let match;
let items = [];
while ((match = regex.exec(svg)) !== null) {
  const gTag = match[1];
  const badge = match[3] || null;
  
  const titleMatch = gTag.match(/class=\"(?:nm|nmw)\"[^>]*>([^<]+)<\/text>/);
  const descMatches = [...gTag.matchAll(/class=\"(?:ln|lnw)\"[^>]*>([^<]+)<\/text>/g)].map(m => m[1]);
  const rectMatch = gTag.match(/<rect\s+x=\"(\d+)\"\s+y=\"(\d+)\"\s+width=\"(\d+)\"\s+height=\"(\d+)\"/);
  
  items.push({
    raw: match[0],
    badge,
    title: titleMatch ? titleMatch[1] : null,
    descriptions: descMatches,
    coords: rectMatch ? {
      x: parseInt(rectMatch[1]),
      y: parseInt(rectMatch[2]),
      width: parseInt(rectMatch[3]),
      height: parseInt(rectMatch[4])
    } : null
  });
}

console.log('Total items matched:', items.length);
console.log('Sample parsed items:');
items.slice(0, 8).forEach((item, i) => {
  console.log(`[${i+1}] Badge: ${item.badge || 'N/A'} | Title: ${item.title} | X:${item.coords?.x} Y:${item.coords?.y} | Desc: ${item.descriptions.join(' - ')}`);
});
