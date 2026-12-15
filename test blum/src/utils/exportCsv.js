import { saveTextFile } from './saveFile';

const STYLE_LABELS = {
  flat: 'مدرن ساده (Flat)',
  shaker: 'نئوکلاسیک / شیکر',
  double_frame: 'قاب دوبل CNC',
  arch: 'قوس‌دار (Arch)',
  glass: 'ویترینی شیشه‌خور',
  fluted: 'شیاردار / فلوت',
};

const MATERIAL_LABELS = {
  solid: 'رنگ پوششی (Polyurethane)',
  oak: 'روکش چوب بلوط طبیعی',
  walnut: 'روکش چوب گردو تیره',
  beech: 'روکش چوب راش',
};

const FINISH_LABELS = {
  matte: 'سوپرمات',
  semi_gloss: 'نیمه‌مات',
  gloss: 'هایگلاس (براق)',
};

/**
 * تولید فایل استاندارد CSV با کاراکتر UTF-8 BOM برای نمایش بی‌نقص متون فارسی در نرم‌افزار اکسل
 */
export async function downloadOrderCSV(orderList) {
  if (!orderList || orderList.length === 0) {
    alert('لیست سفارشات خالی است.');
    return;
  }

  const headers = [
    'ردیف',
    'عنوان / نوع',
    'مدل طرح',
    'عرض (mm)',
    'ارتفاع (mm)',
    'ضخامت (mm)',
    'تعداد (عدد)',
    'جنس متریال',
    'جهت رگه چوب',
    'فینیش سطح',
    'جهت لولا',
    'تعداد کل گازور',
    'متراژ واحد (m²)',
    'متراژ کل (m²)',
    'قیمت واحد (تومان)',
    'مبلغ کل (تومان)',
  ];

  const rows = orderList.map((item, idx) => {
    const isCab = item.itemType === 'cabinet';
    return [
      idx + 1,
      isCab ? 'یونیت کامل کابینت' : 'درب تک',
      STYLE_LABELS[item.style] || item.style,
      item.width,
      item.height,
      item.thickness,
      item.quantity,
      MATERIAL_LABELS[item.materialType] || item.materialType,
      item.materialType === 'solid' ? '-' : item.grainDirection === 'vertical' ? 'عمودی (راه بلند)' : 'افقی (راه عرضی)',
      FINISH_LABELS[item.finish] || item.finish,
      item.hingeSide === 'left' ? 'چپ' : 'راست',
      item.totalHinges,
      item.singleArea ? item.singleArea.toFixed(3) : '-',
      item.totalArea.toFixed(3),
      Math.round(item.totalPrice / (item.quantity || 1)).toLocaleString('en-US'),
      item.totalPrice.toLocaleString('en-US'),
    ];
  });

  // محاسبه مجموع
  const sumQty = orderList.reduce((acc, i) => acc + (i.quantity || 1), 0);
  const sumHinges = orderList.reduce((acc, i) => acc + (i.totalHinges || 0), 0);
  const sumArea = orderList.reduce((acc, i) => acc + (i.totalArea || 0), 0);
  const sumPrice = orderList.reduce((acc, i) => acc + (i.totalPrice || 0), 0);

  rows.push([
    'جمع کل پروژه',
    '',
    '',
    '',
    '',
    '',
    sumQty,
    '',
    '',
    '',
    '',
    sumHinges,
    '',
    sumArea.toFixed(3),
    '',
    sumPrice.toLocaleString('en-US'),
  ]);

  // ترکیب خطوط و اعمال کاراکتر BOM
  const csvContent =
    '\uFEFF' +
    [headers, ...rows]
      .map((row) =>
        row
          .map((val) => {
            const str = String(val ?? '');
            if (str.includes(',') || str.includes('\n') || str.includes('"')) {
              return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
          })
          .join(',')
      )
      .join('\r\n');

  const dateStr = new Date().toISOString().slice(0, 10);
  const defaultName = `Cabinet_Project_Orders_${dateStr}.csv`;

  return await saveTextFile({
    content: csvContent,
    defaultName,
    extension: 'csv',
    filterName: 'Excel CSV Sheet',
    mimeType: 'text/csv;charset=utf-8;',
  });
}
