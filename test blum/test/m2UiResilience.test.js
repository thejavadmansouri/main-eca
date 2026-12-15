import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { createServer, transformWithOxc } from 'vite';
import { resolveThemeHex, normalizeCssColorToHex } from '../src/utils/themeColors.js';
import { generateNestingFullCsvString } from '../src/utils/exportNestingCsv.js';
import { mapRowsToParts, DEFAULT_COLUMN_MAPPING } from '../src/io/excelImport.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let viteServer = null;
async function getViteServer() {
  if (!viteServer) {
    viteServer = await createServer({
      root: rootDir,
      server: { middlewareMode: true },
      appType: 'custom',
      logLevel: 'silent',
    });
  }
  return viteServer;
}

after(async () => {
  if (viteServer) {
    await viteServer.close();
    viteServer = null;
  }
});

// ── 1. themeColors.js ──────────────────────────────────────────────
test('themeColors: resolveThemeHex بدون DOM به fallback هگز می‌افتد و با THREE.Color سازگار است', () => {
  const hex1 = resolveThemeHex('--t-text-mute', '#94a3b8');
  const hex2 = resolveThemeHex('var(--t-border-strong)', '#334155');
  const hex3 = resolveThemeHex('var(--t-accent, #0284c7)', '#000000');

  assert.equal(hex1, '#94a3b8');
  assert.equal(hex2, '#334155');
  assert.equal(hex3, '#0284c7');

  assert.doesNotThrow(() => new THREE.Color(hex1));
  assert.doesNotThrow(() => new THREE.Color(hex2));
  assert.doesNotThrow(() => new THREE.Color(hex3));
});

test('themeColors: resolveThemeHex مقدار CSS را از documentElement و getComputedStyle می‌خواند', () => {
  const prevDoc = globalThis.document;
  const prevGetComputedStyle = globalThis.getComputedStyle;
  try {
    const mockVars = {
      '--t-border-strong': 'rgb(203, 213, 225)',
      '--t-border': '#abc',
      '--t-accent': '#2563ebff',
    };
    globalThis.document = {
      documentElement: {
        style: { getPropertyValue: (k) => mockVars[k] || '' },
      },
    };
    globalThis.getComputedStyle = () => ({
      getPropertyValue: (k) => mockVars[k] || '',
    });

    assert.equal(resolveThemeHex('var(--t-border-strong)', '#334155'), '#cbd5e1');
    assert.equal(resolveThemeHex('--t-border', '#1e293b'), '#aabbcc');
    assert.equal(resolveThemeHex('var(--t-accent)', '#0284c7'), '#2563eb');
    assert.equal(normalizeCssColorToHex('rgba(15, 23, 42, 0.8)'), '#0f172a');
  } finally {
    globalThis.document = prevDoc;
    globalThis.getComputedStyle = prevGetComputedStyle;
  }
});

// ── 2. کامپوننت‌های ۳D عاری از var(--t-...) + Viewport3D از useShallow استفاده می‌کند ──
test('3D Components: هیچ مقدار var(--t-...) به Three.js/R3F پاس داده نمی‌شود و Viewport3D از useShallow استفاده می‌کند', () => {
  const threeFiles = [
    'src/components/Cabinet3D.jsx',
    'src/components/CabinetBaseExtras.jsx',
    'src/components/CabinetHandle3D.jsx',
    'src/components/Door3D.jsx',
    'src/components/SpecializedUnits3D.jsx',
    'src/components/TallOvenUnit3D.jsx',
    'src/components/WallLiftDoors3D.jsx',
    'src/components/Viewport3D.jsx',
  ];

  for (const rel of threeFiles) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(
      src.includes('resolveThemeHex'),
      `${rel} باید از resolveThemeHex استفاده کند`,
    );

    // در فایل‌های خالص Three.js هیچ رشته var(--t-...) نباید وجود داشته باشد؛
    // در Viewport3D فقط آیکون DOM (Layers) می‌تواند var(--t-accent-light) داشته باشد، نه Grid/Material
    if (rel === 'src/components/Viewport3D.jsx') {
      const gridSection = src.slice(src.indexOf('<Canvas'), src.indexOf('</Canvas>'));
      assert.equal(
        /var\(--t-/.test(gridSection),
        false,
        'بخش <Canvas> در Viewport3D نباید شامل var(--t-...) باشد',
      );
      assert.ok(
        /useDoorStore\(\s*useShallow\(/.test(src),
        'Viewport3D باید از selector باریک useDoorStore(useShallow(...)) استفاده کند',
      );
      assert.equal(
        /useDoorStore\(\s*\)/.test(src),
        false,
        'Viewport3D نباید کل استور useDoorStore() را subscribe کند',
      );
    } else {
      assert.equal(
        /var\(--t-/.test(src),
        false,
        `${rel} نباید رشته CSS var(--t-...) به Three.js بدهد`,
      );
    }
  }
});

// ── 3. DesignValidationPanel.jsx + ErrorBoundary.jsx ──────────────
test('DesignValidationPanel: رندر واقعی با blocker و warning بدون ReferenceError (toFa -> faNum)', async () => {
  const src = fs.readFileSync(path.join(rootDir, 'src/components/DesignValidationPanel.jsx'), 'utf8');
  assert.equal(/\btoFa\b/.test(src), false, 'نباید فراخوانی تعریف‌نشده toFa در DesignValidationPanel وجود داشته باشد');

  const server = await getViteServer();
  const { validateDesign } = await server.ssrLoadModule('/src/utils/designValidation.js');
  const { normalizeDesignRules } = await server.ssrLoadModule('/src/utils/iranDesignRulesEngine.js');
  const lucide = await import('lucide-react');

  const testState = {
    roomConfig: {
      shape: 'straight',
      backWallMm: 2000,
      leftWallMm: 2800,
      rightWallMm: 2800,
      ceilingHeightMm: 2800,
      openings: [
        {
          id: 'op_test',
          kind: 'window',
          wallSide: 'back',
          offsetMm: 100,
          widthMm: 1000,
          heightMm: 1200,
          sillMm: 900,
        },
      ],
    },
    wallUnits: [
      {
        id: 'u_big_1',
        title: 'یونیت آزمایشی',
        unitType: 'base_standard',
        category: 'base',
        wallSide: 'back',
        width: 1500,
        height: 2200,
        depth: 560,
      },
      {
        id: 'u_big_2',
        title: 'یونیت سرریز',
        unitType: 'base_standard',
        category: 'base',
        wallSide: 'back',
        width: 1500,
        height: 720,
        depth: 560,
      },
    ],
    orderList: [],
  };

  const jsxRuntime = await import('react/jsx-runtime');
  const transformed = await transformWithOxc(src, 'DesignValidationPanel.jsx', {
    lang: 'jsx',
    jsx: { runtime: 'classic' },
  });
  const patchedCode = transformed.code
    .replace(/import\s+\{([^}]+)\}\s+from\s+['"]react\/jsx-runtime['"];?/g, (_, names) => {
      const mapped = names.replace(/\s+as\s+/g, ': ');
      return `const { ${mapped} } = globalThis.__m2Deps.jsxRuntime;`;
    })
    .replace(/import\s+\{([^}]+)\}\s+from\s+['"]react\/jsx-dev-runtime['"];?/g, (_, names) => {
      const mapped = names.replace(/\s+as\s+/g, ': ');
      return `const { ${mapped} } = globalThis.__m2Deps.jsxRuntime;`;
    })
    .replace(/import\s+React\s*,\s*\{([^}]+)\}\s+from\s+['"]react['"];?/, 'const React = globalThis.__m2Deps.React; const { $1 } = React;')
    .replace(/import\s+\{([^}]+)\}\s+from\s+['"]lucide-react['"];?/, 'const { $1 } = globalThis.__m2Deps.lucide;')
    .replace(/import\s+\{\s*useDoorStore\s*\}\s+from\s+['"]\.\.\/store\/useDoorStore['"];?/, 'const useDoorStore = globalThis.__m2Deps.useDoorStore;')
    .replace(/import\s+\{\s*validateDesign\s*\}\s+from\s+['"]\.\.\/utils\/designValidation['"];?/, 'const validateDesign = globalThis.__m2Deps.validateDesign;')
    .replace(/import\s+\{\s*NumericInput\s*\}\s+from\s+['"]\.\/NumericInput['"];?/, 'const NumericInput = globalThis.__m2Deps.NumericInput;')
    .replace(/import\s+\{\s*normalizeDesignRules\s*\}\s+from\s+['"]\.\.\/utils\/iranDesignRulesEngine['"];?/, 'const normalizeDesignRules = globalThis.__m2Deps.normalizeDesignRules;')
    .replace(/export function DesignValidationPanel/, 'function DesignValidationPanel');

  globalThis.__m2Deps = {
    React,
    jsxRuntime,
    lucide,
    useDoorStore: () => testState,
    validateDesign,
    normalizeDesignRules,
    NumericInput: ({ value }) => React.createElement('input', { type: 'text', defaultValue: value }),
  };
  try {
    const DesignValidationPanel = new Function(
      `${patchedCode}\nreturn DesignValidationPanel;`,
    )();

    const html = renderToStaticMarkup(
      React.createElement(DesignValidationPanel, {
        open: true,
        onClose: () => {},
        onSelectUnit: () => {},
      }),
    );

    assert.ok(html.includes('بازرسی طراحی'));
    assert.ok(/[۰-۹]+\s*خطا/.test(html), 'خلاصهٔ blocker باید با faNum و برچسب خطا رندر شود');
    assert.ok(/[۰-۹]+\s*هشدار/.test(html), 'خلاصهٔ warning باید با faNum و برچسب هشدار رندر شود');
  } finally {
    delete globalThis.__m2Deps;
  }
});

test('ErrorBoundary: حالت عادی، حالت خطا با دکمه RTL بازنشانی نما و reset کار می‌کنند', async () => {
  const server = await getViteServer();
  const { ErrorBoundary } = await server.ssrLoadModule('/src/components/ErrorBoundary.jsx');

  const okHtml = renderToStaticMarkup(
    React.createElement(
      ErrorBoundary,
      null,
      React.createElement('span', null, 'محتوای سالم'),
    ),
  );
  assert.ok(okHtml.includes('محتوای سالم'));

  let resetCalled = false;
  const instance = new ErrorBoundary({
    children: React.createElement('span', null, 'بازگشت به حالت عادی'),
    onReset: () => {
      resetCalled = true;
    },
  });
  const nextState = ErrorBoundary.getDerivedStateFromError(new Error('خطای تست رندر'));
  assert.equal(nextState.hasError, true);
  instance.state = nextState;

  const fallbackHtml = renderToStaticMarkup(instance.render());
  assert.ok(fallbackHtml.includes('dir="rtl"'));
  assert.ok(fallbackHtml.includes('تلاش مجدد / بازنشانی نما'));
  assert.ok(fallbackHtml.includes('خطای تست رندر'));

  instance.setState = (patch) => {
    instance.state = { ...instance.state, ...patch };
  };
  instance.handleReset();
  assert.equal(instance.state.hasError, false);
  assert.equal(resetCalled, true);
});

// ── 4. ImportPanel.jsx: پارسر CSV استاندارد + مپینگ واکنش‌گرا ──
test('ImportPanel: پارسر CSV نقل‌قول‌دار (کاما، نقطه‌ویرگول، Escape و خط جدید) و مپینگ مجدد ستون‌ها', async () => {
  const src = fs.readFileSync(path.join(rootDir, 'src/components/ImportPanel.jsx'), 'utf8');
  assert.ok(src.includes('rawWorkbookRows'), 'ImportPanel باید rawWorkbookRows را در state نگه دارد');
  assert.ok(src.includes('applyExcelMapping'), 'تغییر مپینگ باید mapRowsToParts را مجدداً اجرا کند');

  // استخراج و تست مستقیم توابع پارسر CSV از ImportPanel.jsx
  const transformed = await transformWithOxc(src, 'ImportPanel.jsx', { lang: 'jsx' });
  assert.ok(transformed.code.length > 0);

  // بارگذاری مستقیم parseCsvText و buildExcelImportResult با جایگزینی importهای غیرضروری برای تست خالص
  const server = await getViteServer();
  const mod = await server.ssrLoadModule('/src/components/ImportPanel.jsx');
  assert.equal(typeof mod.ImportPanel, 'function');

  // استخراج parseCsvText از سورس برای تست واحد رفتار واقعی کد درون ImportPanel.jsx
  const fnStart = src.indexOf('function detectCsvDelimiter');
  const fnEnd = src.indexOf('export function ImportPanel');
  assert.ok(fnStart > -1 && fnEnd > fnStart);
  const helperCode = src
    .slice(fnStart, fnEnd)
    .replace('mapRowsToParts(', '__mapRowsToParts(');
  const factory = new Function(
    '__mapRowsToParts',
    `${helperCode}\nreturn { parseCsvText, buildExcelImportResult };`,
  );
  const { parseCsvText, buildExcelImportResult } = factory(mapRowsToParts);

  const csvWithQuotes = [
    '\uFEFF"طول","عرض","تعداد","متریال","نام قطعه"',
    '"800","600",2,"MDF ""سفید""","درب، چپ; بالایی"',
    '720,450,1,"Oak, Natural","سطر اول\nسطر دوم"',
  ].join('\r\n');

  const parsedRows = parseCsvText(csvWithQuotes);
  assert.equal(parsedRows.length, 3);
  assert.deepEqual(parsedRows[1], ['800', '600', '2', 'MDF "سفید"', 'درب، چپ; بالایی']);
  assert.deepEqual(parsedRows[2], ['720', '450', '1', 'Oak, Natural', 'سطر اول\nسطر دوم']);

  // تست فایل با جداکننده نقطه‌ویرگول (اکسل فارسی) و کاما داخل کوتیشن
  const semiCsv = [
    'طول;عرض;تعداد;متریال;نام قطعه',
    '900;500;3;"هایگلاس; سفید";"کابینت، زمینی"',
  ].join('\n');
  const parsedSemi = parseCsvText(semiCsv);
  assert.deepEqual(parsedSemi[1], ['900', '500', '3', 'هایگلاس; سفید', 'کابینت، زمینی']);

  // تست مپینگ مجدد: تغییر جای ستون طول و عرض باید قطعات متفاوت تولید کند
  const resDefault = buildExcelImportResult(parsedRows, DEFAULT_COLUMN_MAPPING, 18);
  assert.equal(resDefault.parts[0].length, 800);
  assert.equal(resDefault.parts[0].width, 600);
  assert.equal(resDefault.parts[0].name, 'درب، چپ; بالایی');

  const swappedMapping = { ...DEFAULT_COLUMN_MAPPING, length: 1, width: 0 };
  const resSwapped = buildExcelImportResult(parsedRows, swappedMapping, 16);
  assert.equal(resSwapped.parts[0].length, 600);
  assert.equal(resSwapped.parts[0].width, 800);
  assert.equal(resSwapped.parts[0].thickness, 16);
});

// ── 5. KitchenPlan2D.jsx: زوم لنگرشده به نشانه‌گر و درگ با RAF ─────────
test('KitchenPlan2D: زوم لنگرشده مختصات SVG زیر نشانه‌گر را ثابت نگه می‌دارد و درگ با RAF throttled است', () => {
  const src = fs.readFileSync(path.join(rootDir, 'src/components/KitchenPlan2D.jsx'), 'utf8');
  assert.ok(src.includes('requestAnimationFrame'), 'درگ باید با requestAnimationFrame کنترل شود');
  assert.ok(src.includes('dragPreview'), 'درگ باید از state محلی پیش‌نمایش استفاده کند و روی pointerup ثبت شود');
  assert.ok(src.includes('computeAnchoredZoomPan'), 'زوم چرخ ماوس باید از فرمول لنگرشده به نشانه‌گر استفاده کند');

  const fnStart = src.indexOf('function computeAnchoredZoomPan');
  const fnEnd = src.indexOf('/**\n * استودیو طراحی پلان');
  assert.ok(fnStart > -1 && fnEnd > fnStart);
  const computeAnchoredZoomPan = new Function(
    `${src.slice(fnStart, fnEnd)}\nreturn computeAnchoredZoomPan;`,
  )();

  const baseVbW = 5600;
  const baseVbH = 3800;
  const u = 0.25;
  const v = 0.75;
  const z0 = 1.2;
  const pan0 = { x: 140, y: -80 };

  // مختصات SVG زیر نشانه‌گر قبل از زوم
  const vbW0 = baseVbW / z0;
  const vbH0 = baseVbH / z0;
  const svgX0 = -vbW0 / 2 + pan0.x + u * vbW0;
  const svgY0 = -900 + pan0.y + v * vbH0;

  const { zoom: z1, pan: pan1 } = computeAnchoredZoomPan({
    zoom: z0,
    pan: pan0,
    factor: 1.15,
    u,
    v,
    baseVbW,
    baseVbH,
  });

  // مختصات SVG زیر همان نشانه‌گر بعد از زوم
  const vbW1 = baseVbW / z1;
  const vbH1 = baseVbH / z1;
  const svgX1 = -vbW1 / 2 + pan1.x + u * vbW1;
  const svgY1 = -900 + pan1.y + v * vbH1;

  assert.ok(Math.abs(svgX1 - svgX0) < 0.05, `X زیر نشانه‌گر جابه‌جا شد: ${svgX0} -> ${svgX1}`);
  assert.ok(Math.abs(svgY1 - svgY0) < 0.05, `Y زیر نشانه‌گر جابه‌جا شد: ${svgY0} -> ${svgY1}`);
});

// ── 6. NestingPanel.jsx: استفاده از sheetIndex و instIdx واقعی در CSV ──
test('NestingPanel: خروجی CSV کل پروژه وضعیت برش هر شیت و نمونه را با sheetIndex و instIdx واقعی می‌خواند', () => {
  const src = fs.readFileSync(path.join(rootDir, 'src/components/NestingPanel.jsx'), 'utf8');
  assert.equal(
    /getPartWorkflow\(\s*part\s*,\s*0\s*,\s*0\s*\)/.test(src),
    false,
    'NestingPanel نباید getPartWorkflow(part, 0, 0) هاردکد داشته باشد',
  );
  assert.equal(
    /isPartCut\(\s*part\s*,\s*0\s*,\s*0\s*\)/.test(src),
    false,
    'NestingPanel نباید isPartCut(part, 0, 0) هاردکد داشته باشد',
  );
  assert.equal(
    /\b(?:window\.)?confirm\s*\(/.test(src),
    false,
    'NestingPanel نباید از window.confirm یا confirm(...) مسدودکننده استفاده کند',
  );
  assert.ok(
    src.includes('confirmResetCutOpen'),
    'NestingPanel باید از مدال غیرمسدودکننده React برای ریست برش استفاده کند',
  );

  const fnStart = src.indexOf('function buildNestingCsvAccessors');
  const fnEnd = src.indexOf('export function NestingPanel');
  assert.ok(fnStart > -1 && fnEnd > fnStart);
  const buildNestingCsvAccessors = new Function(
    `${src.slice(fnStart, fnEnd)}\nreturn buildNestingCsvAccessors;`,
  )();

  const p00 = { name: 'دیواره چپ', width: 720, height: 560, x: 10, y: 10 };
  const p10 = { name: 'دیواره چپ', width: 720, height: 560, x: 10, y: 10 };
  const p11 = { name: 'دیواره چپ', width: 720, height: 560, x: 10, y: 580 };

  const multiResult = {
    grandTotalSheets: 2,
    grandTotalOffcutsUsed: 0,
    groups: [
      {
        materialId: 'white_16',
        label: 'سفید ۱۶ میل',
        totalSheets: 2,
        totalUsedOffcuts: 0,
        totalUsedAreaM2: '1.2',
        overallEfficiency: 80,
        overallWaste: 20,
        partsCount: 3,
        sheets: [
          { sheetNumber: 1, width: 3660, height: 1830, parts: [p00] },
          { sheetNumber: 2, width: 3660, height: 1830, parts: [p10, p11] },
        ],
      },
    ],
  };

  const cutStatus = {
    'white_16-دیواره چپ-720x560-1-1': { isCut: true },
  };
  const keyFn = (part, sIdx, pIdx, matId) =>
    part.id || `${matId}-${part.name}-${part.width}x${part.height}-${sIdx}-${pIdx}`;

  const accessors = buildNestingCsvAccessors(
    multiResult,
    (_part) => [{ code: 'CUT', title: 'برش', active: true }],
    (part, sIdx, pIdx, matId) => Boolean(cutStatus[keyFn(part, sIdx, pIdx, matId)]?.isCut),
  );

  const csv = generateNestingFullCsvString(multiResult, accessors);
  const lines = csv.split(/\r?\n/).filter((l) => l.includes('دیواره چپ'));
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('در انتظار برش'));
  assert.ok(lines[1].includes('در انتظار برش'));
  assert.ok(lines[2].includes('✓ بریده شد'), 'قطعه دوم شیت دوم باید بریده شده گزارش شود');
});

// ── 7. WallLayoutToolbar.jsx: ریسپانسیو برای عرض‌های <=1024px ─────────
test('WallLayoutToolbar: از minHeight و flexWrap wrap برای نمایش بدون هم‌پوشانی در عرض‌های باریک استفاده می‌کند', async () => {
  const src = fs.readFileSync(path.join(rootDir, 'src/components/WallLayoutToolbar.jsx'), 'utf8');
  assert.equal(/\bheight:\s*44\b/.test(src), false, 'height ثابت 44px باید به minHeight تبدیل شود');
  assert.ok(/\bminHeight:\s*44\b/.test(src));
  assert.ok(/flexWrap:\s*'wrap'/.test(src));

  const server = await getViteServer();
  const { WallLayoutToolbar } = await server.ssrLoadModule('/src/components/WallLayoutToolbar.jsx');
  const html = renderToStaticMarkup(
    React.createElement(WallLayoutToolbar, {
      wallUnits: [],
      orderCount: 2,
      wallViewMode: '2d',
      onWallViewModeChange: () => {},
      onToggleOrderDrawer: () => {},
      onSyncKitchenToOrder: () => {},
      onOpenValidation: () => {},
      onOpenDesignLibrary: () => {},
      importedBlueprint: { fileName: 'very-long-kitchen-blueprint-file-name.dxf' },
      onOpenImportedBlueprint: () => {},
    }),
  );

  assert.ok(html.includes('min-height:44px'));
  assert.ok(html.includes('flex-wrap:wrap'));
  assert.ok(html.includes('طرح‌های آماده'));
});
