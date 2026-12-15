/**
 * تست موقت ماژول‌های I/O با Vite ssrLoadModule — اجرا: node ssr-module-test.mjs
 */
import { createServer } from 'vite';

const vite = await createServer({
  root: process.cwd(),
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { generateProjectWorkbook } = await vite.ssrLoadModule('/src/io/excelExport.js');
  const { generateOrderProductionMap } = await vite.ssrLoadModule('/src/utils/routingEngine.js');
  const { clusterIdenticalParts, suggestGridNesting, computeCncParams } = await vite.ssrLoadModule('/src/utils/nestingCnc.js');
  const { buildDefaultCatalogs } = await vite.ssrLoadModule('/src/utils/catalogDefaults.js');

  const catalogs = buildDefaultCatalogs();

  // ── سفارش نمونه: ۲۰ درب هم‌شکل + بدنه ──
  const doorPart = {
    id: 'door-1', name: 'درب اصلی', count: 20, length: 720, width: 450, thickness: 18,
    material: 'white_16', isDoor: true, pvc2mm: true, allowRotation: false,
  };
  const gablePart = { id: 'g-1', name: 'دیواره طرفین', count: 4, length: 780, width: 560, thickness: 18, material: 'white_16' };
  const order = {
    id: 'o1', title: 'سفارش تست آشپزخانه', quantity: 1, itemType: 'cabinet',
    unitPrice: 10000000, totalPrice: 10000000, totalArea: 8.2, totalHinges: 40, totalDrawers: 0,
    totalPvc1mm: 0, totalPvc2mm: 118,
    parts: [doorPart, gablePart],
  };

  // ۱) خوشه‌بندی قطعات یکسان + پیشنهاد گرید
  const clusters = clusterIdenticalParts([doorPart, gablePart]);
  const doorCluster = clusters.find((c) => c.count === 20);
  const grid = suggestGridNesting(doorCluster, 3660, 1830, 4, 10, 8);
  console.log('CLUSTER:', doorCluster.count, '×', doorCluster.width, '×', doorCluster.height);
  console.log('GRID:', `${grid.columns}×${grid.rows} در هر ورق`, '| ورق لازم:', grid.sheetsNeeded, '| پوشش:', grid.coveragePercent + '%');

  // ۲) پارامتر CNC درب
  const cnc = computeCncParams({ ...doorPart, count: 1, holes: [{ x: 22.5, y: 100, d: 35, depth: 12.5 }] }, catalogs.materials[1]);
  console.log('CNC:', `فریز ${cnc.bitDiameter}mm، عمق ${cnc.cutDepthMm}mm، ${cnc.passes} پله، تَب ${cnc.tabs}`);

  // ۳) نقشه تولید سفارش
  const map = generateOrderProductionMap([order], {}, catalogs);
  console.log('MAP stations:', map.stations.map((s) => s.label).join('، '));
  console.log('MAP rows:', map.rows.length, '| route درب:', map.rows[0].route.join(' → '));
  console.log('stationStats banding:', JSON.stringify(map.stationStats.banding));

  // ۴) workbook اکسل واقعی
  const buf = generateProjectWorkbook([order], null, catalogs);
  console.log('XLSX bytes:', buf.byteLength, '| signature:', String.fromCharCode(buf[0], buf[1]));
  if (String.fromCharCode(buf[0], buf[1]) !== 'PK') throw new Error('xlsx signature invalid');

  // ۵) پارسر path خالص SVG (بدون DOM — تست منطق مختصات)
  const { parseSvgPathData } = await vite.ssrLoadModule('/src/io/svgImport.js');
  const subs = parseSvgPathData('M 0 0 L 450 0 L 450 720 L 0 720 Z M 100 100 A 17.5 17.5 0 1 0 100 100.1');
  console.log('SVG path subpaths:', subs.length, '| rect pts:', subs[0]?.length, '| arc pts:', subs[1]?.length);
  if (subs[0]?.length < 4 || subs[1]?.length < 12) throw new Error('svg path parse broken');

  // پارس کامل SVG نیازمند DOMParser است — فقط در مرورگر اجرا می‌شود (parseSvgFile)

  console.log('\nALL SSR TESTS DONE ✓');
} finally {
  await vite.close();
}
