/**
 * ترجمه‌های برنامهٔ کاردو AI
 *
 * ساختار: کلید نقطه‌دار → رشتهٔ ترجمه‌شده
 * زبان‌ها: fa (پیش‌فرض) | en
 */

export const translations = {
  fa: {
    // ناوبری
    'nav.kitchen': 'طراحی آشپزخانه',
    'nav.unit': 'یونیت تک و درب',
    'nav.import': 'ورود نقشه (DXF / اکسل)',
    'nav.nesting': 'برش ورق و CNC',
    'nav.production': 'مراحل تولید',
    'nav.invoice': 'فاکتور',
    'nav.catalog': 'کاتالوگ متریال و یراق',
    'nav.tariffs': 'تعرفه دستمزد و ورق',
    'nav.quickEntry': 'ورود سریع جدولی (کیبورد)',
    'nav.kardoBridge': 'اتصال به انبار کاردو ERP',

    // پروژه
    'project.save': 'ذخیرهٔ پروژه (JSON)',
    'project.open': 'باز کردن پروژه (JSON)',
    'project.new': 'پروژهٔ تازه',
    'project.reset': 'بازنشانی کل پروژه',
    'project.saving': 'در حال ذخیره…',
    'project.opening': 'در حال بازکردن…',
    'project.saved': 'فایل پروژه ذخیره شد.',
    'project.opened': 'پروژه با موفقیت باز شد.',

    // بازرسی
    'validation.title': 'بازرسی طراحی',
    'validation.subtitle': 'قواعد مهندسی از موتور چیدمان ۲D/۳D و استاندارد بلوم',
    'validation.blocker': 'مسدودکننده',
    'validation.warning': 'هشدار',
    'validation.info': 'اطلاع',
    'validation.all': 'همه',
    'validation.jumpToUnit': 'یونیت',
    'validation.noIssues': 'هیچ مشکل مهندسی یافت نشد',
    'validation.healthy': 'طراحی از نظر قواعد چیدمان و یراق بلوم سالم است.',
    'validation.open': 'بازرسی',

    // ERP
    'erp.title': 'ورق‌های انبار کاردو (ERP)',
    'erp.subtitle': 'چیدمان روی موجودی واقعی — مصرف نهایی با سند خرید کاردو',
    'erp.warehouse': 'انبار مقصد',
    'erp.trim': 'حاشیه برش',
    'erp.fetch': 'خواندن موجودی',
    'erp.import': 'افزودن به نستینگ',
    'erp.remove': 'حذف',
    'erp.close': 'بستن',
    'erp.notFound': 'ورقی با پیشوند SKU «KAI-MAT-» در این انبار یافت نشد.',

    // نقشهٔ کارگاهی
    'shop.title': 'نقشهٔ کارگاهی',
    'shop.print': 'چاپ نقشهٔ A4',
    'shop.elevation': 'نمای روبه‌روی یونیت',
    'shop.cutList': 'لیست برش',
    'shop.hardware': 'یراق‌آلات',
    'shop.route': 'توالی تولید',
    'shop.close': 'بستن',

    // پکیج تولید
    'production.package': 'پکیج تولید',
    'production.exported': 'پکیج تولید دانلود شد.',
    'production.progress': 'پیشرفت کل',

    // ابعاد
    'dim.width': 'عرض',
    'dim.height': 'ارتفاع',
    'dim.depth': 'عمق',
    'dim.thickness': 'ضخامت',
    'dim.qty': 'تعداد',
    'dim.material': 'متریال',
    'dim.edgeBand': 'نوار لبه',

    // متریال‌ها
    'material.white_16': 'ام‌دی‌اف سفید صابونی ۱۶ میل',
    'material.oak_18': 'بلوط طبیعی ۱۸ میل',
    'material.walnut_18': 'گردو طبیعی ۱۸ میل',
    'material.highgloss_16': 'هایگلاس سفید ۱۶ میل',
    'material.fiber_4': 'فیبر پشت ۳ یا ۴ میل',
    'material.pvc_16': 'PVC فومیزه ضدآب ۱۶ میل',

    // ایستگاه‌ها
    'station.cut': 'برش (پانل‌بر)',
    'station.banding': 'نوار PVC / کیل',
    'station.cnc': 'سی‌ان‌سی',
    'station.sanding': 'سندینگ',
    'station.primer': 'چسب / پرایمر',
    'station.paint': 'رنگ نهایی',
    'station.vacuum': 'پرس وکیوم',
    'station.assembly': 'مونتاژ / بسته‌بندی',
  },

  en: {
    'nav.kitchen': 'Kitchen Design',
    'nav.unit': 'Single Unit & Door',
    'nav.import': 'Import Drawings (DXF / Excel)',
    'nav.nesting': 'Sheet Cutting & CNC',
    'nav.production': 'Production Stages',
    'nav.invoice': 'Invoice',
    'nav.catalog': 'Material & Hardware Catalog',
    'nav.tariffs': 'Labor & Sheet Tariffs',
    'nav.quickEntry': 'Quick Table Entry (Keyboard)',
    'nav.kardoBridge': 'Connect to Kardo ERP Warehouse',

    'project.save': 'Save Project (JSON)',
    'project.open': 'Open Project (JSON)',
    'project.new': 'New Project',
    'project.reset': 'Reset All',
    'project.saving': 'Saving…',
    'project.opening': 'Opening…',
    'project.saved': 'Project file saved.',
    'project.opened': 'Project opened successfully.',

    'validation.title': 'Design Validation',
    'validation.subtitle': 'Engineering rules from 2D/3D layout engine and Blum standards',
    'validation.blocker': 'Blocker',
    'validation.warning': 'Warning',
    'validation.info': 'Info',
    'validation.all': 'All',
    'validation.jumpToUnit': 'Unit',
    'validation.noIssues': 'No engineering issues found',
    'validation.healthy': 'Design passes all layout and Blum hardware rules.',
    'validation.open': 'Validate',

    'erp.title': 'Kardo ERP Sheets',
    'erp.subtitle': 'Nest on real inventory — final consumption via Kardo purchase doc',
    'erp.warehouse': 'Destination Warehouse',
    'erp.trim': 'Trim Margin',
    'erp.fetch': 'Fetch Stock',
    'erp.import': 'Add to Nesting',
    'erp.remove': 'Remove',
    'erp.close': 'Close',
    'erp.notFound': 'No sheets with SKU prefix "KAI-MAT-" found in this warehouse.',

    'shop.title': 'Shop Drawing',
    'shop.print': 'Print A4 Drawing',
    'shop.elevation': 'Front Elevation',
    'shop.cutList': 'Cut List',
    'shop.hardware': 'Hardware',
    'shop.route': 'Production Route',
    'shop.close': 'Close',

    'production.package': 'Production Package',
    'production.exported': 'Production package downloaded.',
    'production.progress': 'Overall Progress',

    'dim.width': 'Width',
    'dim.height': 'Height',
    'dim.depth': 'Depth',
    'dim.thickness': 'Thickness',
    'dim.qty': 'Qty',
    'dim.material': 'Material',
    'dim.edgeBand': 'Edge Band',

    'material.white_16': 'White MDF 16mm',
    'material.oak_18': 'Natural Oak 18mm',
    'material.walnut_18': 'Dark Walnut 18mm',
    'material.highgloss_16': 'High Gloss White 16mm',
    'material.fiber_4': 'HDF Backing 3-4mm',
    'material.pvc_16': 'PVC Foam Board 16mm',

    'station.cut': 'Panel Saw',
    'station.banding': 'Edge Banding',
    'station.cnc': 'CNC Router',
    'station.sanding': 'Sanding',
    'station.primer': 'Primer / Sealer',
    'station.paint': 'Final Paint',
    'station.vacuum': 'Vacuum Press',
    'station.assembly': 'Assembly / Packing',
  },
};
