// Dimensions in mm, estimated from the three references. Confirm on site before fabrication.
// From the repository root, build @warehouse-os/wood-engine, then run
// node packages/wood-engine/examples/coffee-bars.cjs c1
// The command writes a StudioDraft JSON document to stdout and never connects to a database.
const w = require('@warehouse-os/wood-engine');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

function createCoffeeBar(name, orderId = 'free-' + randomUUID()) {
  const standards = w.initialWorkshopStandards();
  const sheet = {
    widthMm: 3660,
    heightMm: 1830,
    bendable: true,
    bendDirection: 'BOTH',
    allowedGrain: 'ANY',
    usableSpanMm: 2400,
  };
  for (const id of [
    'default',
    'mdf_raw_18',
    'raw_mdf_16',
    'mdf_18_standard',
    'mdf_32_standard',
    'oak_18',
    'hdf_8mm',
    'mdf_bendable',
    'fiber_5mm',
    'fiber_3mm',
  ])
    standards.sheetLimits[id] = ['hdf_8mm', 'mdf_bendable', 'fiber_5mm', 'fiber_3mm', 'default'].includes(id)
      ? { ...sheet, widthMm: 2440, heightMm: 1220 }
      : sheet;
  const brown = '#654D42',
    dark = '#42332E',
    stone = '#393738',
    black = '#252221',
    bronze = '#BD8758',
    gold = '#E6B076',
    lit = '#FFF1BE',
    brass = '#CB9D6E',
    oak = '#95643F',
    nut = '#68432C',
    honey = '#D7A56D',
    cream = '#F4ECE2',
    birch = '#B78049';
  let W, H, D, parts;
  const init = (a, b, c) => {
    W = a;
    H = b;
    D = c;
    parts = [];
  };
  // Each part starts at its lower left rear corner. Studio stores center coordinates.
  function add(orientation, key, label, role, x, y, z, dx, dy, dz, finish, opts = {}) {
    const [a, b, t] =
      orientation === 'VERTICAL_SIDE'
        ? [dy, dz, dx]
        : orientation === 'HORIZONTAL_BOARD'
          ? [dx, dz, dy]
          : [dx, dy, dz];
    assert(Math.min(a, b, t) > 0 && Number.isFinite(x + y + z + a + b + t), key);
    const hw = opts.isHardwareAccessory,
      glass = opts.isGlass;
    const materialId =
      opts.materialId ??
      (hw
        ? 'fitting'
        : glass
          ? 'glass_clear_4'
          : {
              3: 'fiber_3mm',
              5: 'fiber_5mm',
              8: 'hdf_8mm',
              16: 'raw_mdf_16',
              18: 'mdf_raw_18',
              25: 'mdf_18_standard',
              32: 'mdf_32_standard',
              36: 'mdf_18_standard',
            }[t]);
    assert(materialId, key + ' thickness ' + t);
    const layerId = hw
      ? 'layer-accessory'
      : ['DOOR', 'DRAWER_FRONT', 'ARCH_FACIA', 'COLUMN_STAVE', 'GLASS_INFILL'].includes(role)
        ? 'layer-facade'
        : ['SHELF', 'DIVIDER', 'FLOATING_SHELF', 'CUSTOM'].includes(role) || role.startsWith('DRAWER_')
          ? 'layer-interior'
          : 'layer-structure';
    const part = {
      partId: 'part-' + name + '-' + key,
      partKey: name + '-' + key,
      label,
      semanticRole: role,
      orientation,
      layerId,
      dimsMm: { widthMm: a, heightMm: b, thicknessMm: t },
      localTransformMm: { xMm: x + dx / 2 - W / 2, yMm: y + dy / 2, zMm: z + dz / 2 - D / 2 },
      materialId,
      materialType: hw
        ? label
        : glass
          ? 'شیشه شفاف ۶ میل'
          : (w.resolveMaterialReference(materialId).profile?.nameFa ?? materialId),
      materialRole: 'VISIBLE_FACADE',
      finish,
      grainDirection: 'NONE',
      requiresVacuum: false,
      overrides: { thicknessMm: { value: t }, materialId: { value: materialId } },
      ...opts,
    };
    parts.push(part);
    return part;
  }
  const f = (...p) => add('VERTICAL_FACE', ...p),
    s = (...p) => add('VERTICAL_SIDE', ...p),
    h = (...p) => add('HORIZONTAL_BOARD', ...p);
  const acc = {
    isHardwareAccessory: true,
    sheetNestable: false,
    materialCostExempt: true,
    requiresCnc: false,
  };
  const fixture = (id, title, ...p) => f(id, title, 'CUSTOM', ...p, acc);
  const plank = (id, title, ...p) => h(id, title, 'SHELF', ...p);
  function arch(key, x, bottom, z, width, height, thick, chord, rise, color, led = false, trim = 0) {
    const R = chord ** 2 / (8 * rise) + rise / 2,
      sweep = 2 * Math.asin(Math.min(1, chord / (2 * R)));
    const geometry = {
      chordMm: chord,
      sagittaMm: rise,
      arcReferenceRadiusMm: R,
      developedSkinArcLengthMm: Math.round(R * sweep * 100) / 100,
      sweepDeg: (sweep * 180) / Math.PI,
    };
    const pt = (x, y) => ({ xMm: +x.toFixed(3), yMm: +y.toFixed(3) });
    const vertices = [
      pt(0, 0),
      ...Array.from({ length: 181 }, (_, i) => {
        const theta = (i / 180 - 0.5) * sweep;
        return pt(width / 2 + R * Math.sin(theta), rise - R + R * Math.cos(theta));
      }),
      pt(width, 0),
      pt(width, height),
      pt(0, height),
    ];
    assert(w.validPanelOutline(vertices, width, height));
    const faces = {
      FRONT: {
        faceId: name + '-' + key + '-front',
        cncOps: [
          {
            type: 'PANEL_OUTLINE',
            opId: name + '-arch-cut',
            face: 'FRONT',
            through: true,
            depthMm: thick,
            vertices,
          },
        ],
      },
    };
    f(key, 'پیشانی قوسی', 'ARCH_FACIA', x, bottom, z, width, height, thick, color, {
      faces,
      metadata: { archGeometry: geometry, archContour: { chordMm: chord, sagittaMm: rise } },
      requiresCnc: true,
    });
    function band(id, label, offset, dep, t, color, r) {
      const len = Math.round((r + t / 2) * sweep * 100) / 100;
      h(
        key + id,
        label,
        'CUSTOM',
        x + (width - len) / 2,
        bottom + ((r / R) * rise - t) / 2,
        z + offset,
        len,
        t,
        dep,
        color,
        {
          ...acc,
          metadata: {
            archSoffit: true,
            archGeometry: {
              ...geometry,
              chordMm: (chord * r) / R,
              sagittaMm: (rise * r) / R,
              developedSkinArcLengthMm: len,
            },
            soffitDepthMm: dep,
          },
        },
      );
    }
    if (led) band('-led', 'پروفیل نور خم قوس', thick, 8, 10, lit, R - 10);
    if (trim) band('-bead', 'زه برجسته دور قوس', thick, 10, trim, color, R + 14);
  }
  function jambs(x, y, z, width, a, b, t, color, led) {
    for (const [i, k, title] of [
      [0, 'l', 'چپ'],
      [1, 'r', 'راست'],
    ]) {
      f('jamb-' + k, 'قائم قوس ' + title, 'COLUMN_STAVE', x + i * (width - a), y, z, a, b, t, color);
      if (led)
        fixture('led-' + k, 'نور عمودی ' + title, x + (i ? width - a - 10 : a), y, z + t, 10, b, 8, lit);
    }
  }
  function drawer(id, label, left, right, a, b, y, ht, frontZ, frontT, col, run, handles, frame = false) {
    const gap = 13,
      wall = 16,
      x = a + gap,
      v = b - gap,
      bottom = y + 22,
      boxH = ht - 50,
      z = frontZ - run;
    f(id + '-front', label + ' | نما', 'DRAWER_FRONT', left, y, frontZ, right - left, ht, frontT, col);
    for (const [side, sx, rail, dir, title] of [
      ['l', x, a, 'LEFT', 'چپ'],
      ['r', v - wall, b - gap, 'RIGHT', 'راست'],
    ]) {
      s(
        id + '-side-' + side,
        label + ' | پهلوی ' + title,
        'DRAWER_SIDE_' + dir,
        sx,
        bottom + 8,
        z,
        wall,
        boxH - 8,
        run,
        col,
      );
      s(
        id + '-rail-' + side,
        label + ' | ریل ' + title,
        'CUSTOM',
        rail,
        bottom + 11,
        z,
        gap,
        35,
        run,
        '#706C66',
        acc,
      );
    }
    f(
      id + '-back',
      label + ' | پشت',
      'DRAWER_BACK',
      x + wall,
      bottom + 8,
      z,
      v - x - 2 * wall,
      boxH - 8,
      wall,
      col,
    );
    f(
      id + '-liner',
      label + ' | پیشانی داخل',
      'DRAWER_BOX',
      x + wall,
      bottom + 8,
      frontZ - wall,
      v - x - 2 * wall,
      boxH - 8,
      wall,
      col,
    );
    h(id + '-bottom', label + ' | کف', 'DRAWER_BOTTOM', x, bottom, z, v - x, 8, run, col);
    if (frame)
      for (const i of [0, 1]) {
        f(
          id + '-stile' + i,
          label + ' | پاسار عمودی ' + (i + 1),
          'CUSTOM',
          left + i * (right - left - 48),
          y,
          frontZ + frontT,
          48,
          ht,
          16,
          col,
          { layerId: 'layer-facade' },
        );
        f(
          id + '-railface' + i,
          label + ' | پاسار افقی ' + (i + 1),
          'CUSTOM',
          left + 48,
          y + i * (ht - 48),
          frontZ + frontT,
          right - left - 96,
          48,
          16,
          col,
          { layerId: 'layer-facade' },
        );
      }
    if (handles)
      fixture(
        id + '-pull',
        label + ' | دستگیره',
        (left + right - handles) / 2,
        y + (frame ? ht / 2 - 7 : ht - 16),
        frontZ + frontT,
        handles,
        12,
        frame ? 34 : 20,
        frame ? brass : black,
      );
  }
  function base(x, w, pl, top, depth, color, backT = 18) {
    const label = 'زمینی | ';
    for (const i of [0, 1])
      s(
        'base-side' + i,
        label + (i ? 'راست' : 'چپ'),
        i ? 'SIDE_RIGHT' : 'SIDE_LEFT',
        x + i * (w - 18),
        pl,
        0,
        18,
        top - pl,
        depth,
        color,
      );
    f('base-back', label + 'پشت', 'BACK', x + 18, pl, 0, w - 36, top - pl, backT, color);
    h('base-floor', label + 'کف', 'BOTTOM', x + 18, pl, backT, w - 36, 18, depth - backT, color);
    h('base-cap', label + 'سقف', 'TOP', x + 18, top - 18, backT, w - 36, 18, depth - backT, color);
    f('toe', 'پاخور جلو', 'PLINTH', x, 0, depth - 74, w, pl, 18, black);
    f('rear-toe', 'پاخور پشت', 'PLINTH', x, 0, 0, w, pl, 18, black);
    for (const i of [0, 1, 2])
      s(
        'foot' + i,
        'تکیه‌گاه پاخور ' + (i + 1),
        'PLINTH',
        x + (i * (w - 18)) / 2,
        0,
        18,
        18,
        pl,
        depth - 92,
        black,
      );
  }
  function upper(x, w, bot, top, depth, color, backColor) {
    for (const i of [0, 1])
      s(
        'upper' + i,
        'بدنه بالا | ' + (i ? 'راست' : 'چپ'),
        i ? 'SIDE_RIGHT' : 'SIDE_LEFT',
        x + i * (w - 18),
        bot,
        0,
        18,
        top - bot,
        depth,
        color,
      );
    h('roof', 'سقف طاقچه', 'TOP', x + 18, top - 18, 0, w - 36, 18, depth, color);
    f('back', 'پشت طاقچه', 'BACK', x + 18, bot, 0, w - 36, top - bot - 18, 18, backColor);
  }
  function rack(x, y, z, count, pitch, d, color) {
    for (let i = 0; i <= count; i++) {
      s(
        'rack-neck' + i,
        'ریل جام | پایه ' + (i + 1),
        'CUSTOM',
        x + i * pitch - 8,
        y - 26,
        z,
        16,
        26,
        d,
        color,
      );
      h(
        'rack-lip' + i,
        'ریل جام | لبه ' + (i + 1),
        'CUSTOM',
        x + i * pitch - (pitch - 32) / 2,
        y - 42,
        z,
        pitch - 32,
        16,
        d,
        color,
      );
    }
  }

  if (name === 'c1') {
    init(1200, 2520, 620);
    base(70, 1060, 74, 808, 550, dark);
    for (const i of [0, 1]) {
      const title = i ? 'راست' : 'چپ';
      s('bay' + i, 'جداکننده کشو ' + title, 'DIVIDER', 354 + 474 * i, 92, 18, 18, 698, 532, dark);
      f('door' + i, 'درب کناری ' + title, 'DOOR', 73 + 776 * i, 77, 552, 278, 728, 18, brown);
      plank('low' + i, 'طبقه پایین ' + title, 88 + i * 758, 429, 18, 266, 18, 505, dark);
      s('pillar' + i, 'ستون تمام‌قد ' + title, 'COLUMN_STAVE', i ? 1130 : 34, 0, 0, 36, 2420, 576, brown);
      f('pillarcap' + i, 'تاج ستون ' + title, 'COLUMN_STAVE', i ? 1130 : 34, 0, 576, 36, 2420, 18, dark);
      f('fillet' + i, 'ابزار ستون ' + title, 'COLUMN_STAVE', i ? 1140 : 44, 0, 594, 16, 2420, 8, brown);
      f('separator' + i, 'زه کنار کشو ' + title, 'COLUMN_STAVE', 354 + i * 474, 74, 550, 18, 734, 18, dark);
    }
    for (const i of [0, 1])
      drawer(
        'drawer' + i,
        i ? 'کشوی بالا' : 'کشوی پایین',
        375,
        825,
        372,
        828,
        78 + i * 366,
        360,
        552,
        18,
        brown,
        500,
        176,
        true,
      );
    for (const i of [0, 1])
      h(
        'counter' + i,
        'صفحه طرح سنگ | لایه ' + (i + 1),
        'COUNTERTOP',
        70,
        808 + i * 32,
        0,
        1060,
        32,
        606,
        stone,
      );
    upper(70, 1060, 872, 2420, 552, brown, stone);
    arch('arch', 70, 1792, 552, 1060, 628, 18, 980, 490, brown, true, 14);
    jambs(70, 872, 552, 1060, 40, 920, 18, brown, true);
    for (const i of [0, 1, 2]) {
      const elev = 1390 + 245 * i;
      h('shelf' + i, 'طبقه معلق طرح مرمر ' + (i + 1), 'FLOATING_SHELF', 230, elev, 18, 740, 36, 328, stone);
      f('lip' + i, 'لبه طبقه ' + (i + 1), 'CUSTOM', 230, elev - 9, 346, 740, 45, 18, stone);
    }
    for (const [i, x] of [270, 453, 801, 914].entries()) {
      const a = [1340, 1870, 1605, 1340][i],
        b = [2070, 2070, 2030, 2005][i];
      fixture('brass' + i, 'بست برنجی طبقات ' + (i + 1), x, a, 364, 16, b - a, 22, bronze);
    }
    rack(322, 1390, 47, 5, 110, 280, black);
    for (const [i, x, y, t, d] of [
      [1, 25, 2420, 32, 597],
      [2, 13, 2452, 32, 606],
      [3, 0, 2484, 36, 620],
    ])
      h('cornice' + i, 'تاج پله‌ای ' + i, 'TOP', x, y, 0, 1200 - 2 * x, t, d, i === 2 ? dark : brown);
    return finish('کافی‌بار کلاسیک');
  } else if (name === 'c2') {
    init(2400, 2500, 600);
    for (const [key, x, side] of [
      ['l', 0, 'چپ'],
      ['r', 1870, 'راست'],
    ]) {
      const pref = 'ویترین ' + side + ' | ';
      for (const i of [0, 1]) {
        s(
          key + '-outer' + i,
          pref + 'پهلو ' + (i + 1),
          i ? 'SIDE_RIGHT' : 'SIDE_LEFT',
          x + i * 512,
          0,
          0,
          18,
          2380,
          560,
          black,
        );
        f(
          key + '-stile' + i,
          pref + 'قائم قاب ' + (i + 1),
          'DOOR',
          x + 2 + i * 488,
          84,
          562,
          38,
          2294,
          18,
          black,
        );
        f(
          key + '-rail' + i,
          pref + 'پاسار ' + (i + 1),
          'DOOR',
          x + 40,
          84 + i * 2256,
          562,
          450,
          38,
          18,
          black,
        );
      }
      f(key + '-toe', pref + 'پاخور', 'PLINTH', x + 18, 0, 508, 494, 82, 18, black);
      f(key + '-rear', pref + 'پشت گردویی', 'BACK', x + 18, 0, 0, 494, 2380, 18, nut);
      h(key + '-bot', pref + 'کف', 'BOTTOM', x + 18, 82, 18, 494, 18, 542, black);
      h(key + '-top', pref + 'سقف', 'TOP', x + 18, 2362, 18, 494, 18, 542, black);
      for (let i = 1; i <= 6; i++) {
        const y = 100 + 320 * i;
        plank(key + '-shelf' + i, pref + 'طبقه ' + i, x + 18, y, 18, 494, 18, 474, oak);
        fixture(key + '-light' + i, pref + 'نور طبقه ' + i, x + 26, y - 6, 442, 478, 6, 12, lit);
      }
      fixture(key + '-light0', pref + 'نور سقف', x + 26, 2356, 442, 478, 6, 12, lit);
      f(key + '-glass', pref + 'شیشه شفاف', 'GLASS_INFILL', x + 42, 124, 568, 446, 2214, 6, '#8DA7A9', {
        isGlass: true,
        sheetNestable: false,
        materialCostExempt: false,
      });
    }
    base(604, 1192, 102, 796, 556, black);
    s('middle', 'تیغه میانی', 'DIVIDER', 1191, 120, 18, 18, 658, 538, black);
    h('middlefloor', 'کف زیر کشوها', 'SHELF', 622, 572, 18, 569, 18, 538, black);
    h('middlefloor2', 'کف زیر کشوها راست', 'SHELF', 1209, 572, 18, 569, 18, 538, black);
    for (const i of [0, 1]) {
      const label = i ? 'راست' : 'چپ',
        x = 607 + 595 * i;
      drawer(
        'draw' + i,
        'کشوی ' + label,
        x,
        x + 591,
        622 + i * 587,
        1191 + i * 587,
        596,
        197,
        558,
        18,
        oak,
        500,
        205,
      );
      f('door' + i, 'لنگه شیاردار ' + label, 'DOOR', x, 105, 558, 591, 487, 18, nut);
      for (let j = 0; j < 23; j++) {
        f(
          'reed' + i + '-' + j,
          'لت درب ' + label + ' ' + (j + 1),
          'COLUMN_STAVE',
          x + 9 + j * 25,
          105,
          576,
          23,
          487,
          5,
          j % 4 === 1 ? '#A37048' : oak,
        );
      }
      fixture('pull' + i, 'دستگیره درب ' + label, x + 193, 574, 581, 205, 11, 17, black);
    }
    h('counter', 'صفحه مشکی', 'COUNTERTOP', 604, 796, 0, 1192, 36, 600, black);
    upper(604, 1192, 832, 2500, 552, nut, oak);
    for (const i of [0, 1]) {
      s('plr' + i, 'زیرسازی قوس ' + (i + 1), 'DIVIDER', 530 + i * 1322, 0, 0, 18, 2500, 552, cream);
      s('plr-in' + i, 'بغل قاب ' + (i + 1), 'DIVIDER', 586 + i * 1210, 0, 0, 18, 2500, 552, cream);
    }
    arch('arch', 530, 1820, 552, 1340, 680, 36, 1192, 596, '#DFC6A9', true);
    jambs(530, 0, 552, 1340, 74, 1820, 36, '#DFC6A9', false);
    for (const i of [0, 1])
      fixture('led' + i, 'نور جانبی ' + (i + 1), 604 + i * 1182, 832, 588, 10, 988, 8, lit);
    for (const i of [0, 1, 2]) {
      const y = 1430 + i * 258;
      h('display' + i, 'طبقه گردو ' + (i + 1), 'FLOATING_SHELF', 622, y, 18, 1156, 36, 365, oak);
      if (i === 0) fixture('tasklight', 'نور صفحه کار', 632, y - 7, 330, 1136, 7, 12, lit);
      if (i === 1)
        for (let j = 0; j < 3; j++)
          fixture('hook' + j, 'قلاب فنجان ' + (j + 1), 782 + j * 160, y - 34, 292, 8, 34, 12, brass);
    }
    return finish('کافی‌بار دو ویترین');
  } else if (name === 'c3') {
    init(1100, 2150, 540);
    base(0, 1100, 42, 848, 496, cream);
    f('toe-face', 'رویه پاخور', 'PLINTH', 0, 0, 440, 1100, 42, 18, cream);
    for (const i of [0, 1])
      f('lower' + i, 'درب فشاری ' + (i ? 'راست' : 'چپ'), 'DOOR', 3 + 549 * i, 45, 498, 545, 600, 18, cream);
    plank('base-shelf', 'طبقه کابینت', 18, 338, 18, 1064, 18, 452, cream);
    plank('drawer-deck', 'جداکننده زیر کشو', 18, 628, 18, 1064, 18, 478, cream);
    drawer('drawer', 'کشوی سرتاسری', 3, 1097, 18, 1082, 649, 196, 498, 18, cream, 450, 0);
    s('drawerbrace', 'تقویت میانی کشو', 'DIVIDER', 542, 679, 64, 16, 138, 418, cream);
    for (const i of [0, 1])
      h('work' + i, 'صفحه بلوط ' + (i + 1), 'COUNTERTOP', 0, 848 + i * 32, 0, 1100, 32, 540, honey);
    upper(0, 1100, 912, 2150, 460, cream, birch);
    arch('arch', 0, 1592, 460, 1100, 558, 18, 942, 471, cream);
    jambs(0, 912, 460, 1100, 79, 680, 18, cream, false);
    const levels = [1480, 1539, 1722];
    for (const [i, y] of levels.entries())
      plank(
        'cubby' + i,
        ['زیر طبقه جا‌فنجانی', 'کف خانه‌ها', 'سقف خانه‌ها'][i],
        18,
        y,
        18,
        1064,
        18,
        328,
        honey,
      );
    for (let i = 0; i < 5; i++)
      s(
        'partition' + i,
        'جداکننده فنجان ' + (i + 1),
        'DIVIDER',
        18 + 164 * (i + 1) + 16 * i,
        1557,
        18,
        16,
        165,
        328,
        honey,
      );
    for (const i of [0, 1])
      s('slot' + i, 'لقمه فاصله طبقات ' + (i + 1), 'DIVIDER', 18 + i * 1046, 1498, 18, 18, 41, 328, honey);
    for (let i = 0; i < 16; i++) {
      const x = 24 + i * 66;
      for (const [k, from, to] of [
        ['lower', 912, 1480],
        ['upper', 1740, 2132],
      ]) {
        f(
          k + '-flute' + i,
          'لت پشتی ' + (k === 'lower' ? 'پایین ' : 'بالا ') + (i + 1),
          'COLUMN_STAVE',
          x,
          from,
          18,
          62,
          to - from,
          8,
          i % 3 === 0 ? '#DFB682' : honey,
        );
      }
    }
    rack(177, 1480, 38, 3, 108, 302, honey);
    return finish('کافی‌بار سفید و بلوط');
  } else throw new Error('Expected c1, c2 or c3');
  function finish(title) {
    const spec = w.parametricAssemblySpecSchema.parse({
      modelType: 'PARAMETRIC_ASSEMBLY_V1',
      modelVersion: 1,
      assemblyKind: 'COFFEE_BAR',
      partName: title,
      overallDimsMm: { lengthMm: W, depthMm: D, heightMm: H },
      parts,
      layers: w.createDefaultDesignLayers(),
      materialId: 'mdf_raw_18',
      materialType: 'ام‌دی‌اف ۱۸',
    });
    assert.equal(new Set(parts.map((p) => p.partKey)).size, parts.length);
    const draft = w.studioDraftSchema.parse({
      draftVersion: 2,
      orderId,
      projectTitle: name,
      workshopStandards: standards,
      projectDefaults: { materialId: 'mdf_raw_18', materialType: 'ام‌دی‌اف ۱۸', thicknessMm: 18 },
      rows: [{ studioRowId: 'coffee-' + name, kind: 'PARAMETRIC_ASSEMBLY', quantity: 1, label: title, spec }],
    });
    return draft;
  }
}
module.exports = { createCoffeeBar };
if (require.main === module) console.log(JSON.stringify(createCoffeeBar(process.argv[2]), null, 2));
