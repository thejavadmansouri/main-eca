import { z } from 'zod';

export const studioToolScopeSchema = z.enum(['studio:read', 'studio:write']);
export type StudioToolScope = z.infer<typeof studioToolScopeSchema>;

export const edgeBandsInputSchema = z.object({
  L1: z.number().min(0).max(5).optional().describe('نوار لبه طول ۱ (میلی‌متر، مثلاً 1 یا 2)'),
  L2: z.number().min(0).max(5).optional().describe('نوار لبه طول ۲ (میلی‌متر)'),
  W1: z.number().min(0).max(5).optional().describe('نوار لبه عرض ۱ (میلی‌متر)'),
  W2: z.number().min(0).max(5).optional().describe('نوار لبه عرض ۲ (میلی‌متر)'),
});

export const doorItemInputSchema = z.object({
  label: z.string().trim().min(1).max(160).optional().describe('نام یا برچسب ردیف، مثلاً «درب کمد دیواری»'),
  category: z.enum(['DOOR', 'DRAWER', 'PANEL', 'GENERAL']).default('DOOR').describe('نوع قطعه: DOOR (درب)، DRAWER (کشو)، PANEL (نما/پنل)، GENERAL'),
  widthMm: z.number().positive().max(3660).describe('عرض به میلی‌متر (مثلاً 400 برای ۴۰ سانت)'),
  heightMm: z.number().positive().max(3660).describe('ارتفاع/طول به میلی‌متر (مثلاً 720 برای ۷۲ سانت)'),
  quantity: z.number().int().positive().max(500).default(1).describe('تعداد'),
  designCode: z.string().trim().min(1).max(80).optional().describe('کد یا نام طرح درب (مثلاً KS02 یا shaker یا plain یا کد کاتالوگ)'),
  materialId: z.string().trim().min(1).max(80).optional().describe('شناسه متریال، اگر با پیش‌فرض پروژه فرق دارد'),
  thicknessMm: z.number().positive().max(100).optional().describe('ضخامت به میلی‌متر (مثلاً 16 یا 18)'),
  finish: z.string().trim().min(1).max(120).optional().describe('نوع پوشش یا روکش (مثلاً POLYURETHANE، VACUUM، MATTE، HIGH_GLOSS)'),
  colorRal: z.string().trim().min(1).max(40).optional().describe('کد رنگ یا نام رنگ، مثلاً RAL 9001 یا سفید مات'),
  edgeBandsMm: edgeBandsInputSchema.optional().describe('نوار لبه اختصاصی این ردیف'),
  grainDirection: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']).optional().describe('جهت رگه چوب'),
  hingeSide: z.enum(['LEFT', 'RIGHT', 'TOP', 'BOTTOM', 'NONE']).optional().describe('سمت لولا'),
  hingeCount: z.number().int().min(0).max(12).optional().describe('تعداد جای لولا'),
  hasHingeCup: z.boolean().optional().describe('آیا جای گازور لولا حفر شود؟'),
});
export type DoorItemInput = z.infer<typeof doorItemInputSchema>;

export const listDesignsInputSchema = z.object({
  query: z.string().trim().optional().describe('عبارت جستجو در نام یا کد طرح (مثلاً نئوکلاسیک، شیکر، فلوت)'),
  family: z.string().trim().optional().describe('خانواده طرح (در صورت نیاز)'),
});

export const listMaterialsInputSchema = z.object({
  query: z.string().trim().optional().describe('جستجو در نام/کد متریال یا کد رنگ RAL (مثلاً ام‌دی‌اف ۱۸، سفید، 9001)'),
});

export const searchCustomersInputSchema = z.object({
  query: z.string().trim().min(1).describe('نام، نام خانوادگی یا شماره تلفن مشتری'),
});

export const createDoorDraftInputSchema = z.object({
  projectTitle: z.string().trim().min(1).max(200).describe('عنوان پروژه (مثلاً «درب‌های آشپزخانه آقای رضایی»)'),
  customerId: z.string().trim().min(1).optional().describe('شناسه مشتری در CRM (اختیاری)'),
  customerName: z.string().trim().min(1).max(160).optional().describe('نام کارفرما/مشتری (اختیاری)'),
  customerPhone: z.string().trim().min(3).max(40).optional().describe('تلفن مشتری (اختیاری)'),
  designCode: z.string().trim().min(1).max(80).optional().describe('طرح پیش‌فرض درب‌ها (مثلاً plain، shaker، double_frame، fluted، KS01..KS04 یا کد design-library)'),
  materialId: z.string().trim().min(1).max(80).optional().describe('شناسه متریال پیش‌فرض (مثلاً mdf_raw_18 یا کد بانک متریال)'),
  materialType: z.string().trim().min(1).max(160).optional().describe('نام فارسی متریال پیش‌فرض'),
  thicknessMm: z.number().positive().max(100).default(18).describe('ضخامت ورق پیش‌فرض به میلی‌متر (معمولاً 16 یا 18)'),
  finish: z.string().trim().min(1).max(120).optional().describe('پوشش پیش‌فرض (مثلاً POLYURETHANE، VACUUM، MATTE، MELAMINE)'),
  colorRal: z.string().trim().min(1).max(40).optional().describe('رنگ یا کد RAL پیش‌فرض (مثلاً RAL 9001، سفید)'),
  edgeBandsMm: edgeBandsInputSchema.optional().describe('نوار لبه پیش‌فرض میلی‌متر'),
  grainDirection: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']).optional().describe('جهت رگه پیش‌فرض'),
  handoverNote: z.string().trim().max(500).optional().describe('یادداشت فنی یا تحویل پروژه'),
  items: z.array(doorItemInputSchema).min(1).max(200).describe('لیست ردیف‌های درب، کشو یا نما با ابعاد و تعداد دقیق'),
});
export type CreateDoorDraftInput = z.infer<typeof createDoorDraftInputSchema>;

export const getDraftInputSchema = z.object({
  draftId: z.string().trim().min(1).describe('شناسه پیش‌نویس استودیو'),
});

export const rowSelectorSchema = z.object({
  all: z.boolean().optional().describe('اعمال روی تمام ردیف‌ها'),
  rowIds: z.array(z.string().trim().min(1)).optional().describe('شناسه ردیف‌های مشخص (studioRowId)'),
  category: z.enum(['DOOR', 'DRAWER', 'PANEL', 'GENERAL']).optional().describe('انتخاب بر اساس نوع قطعه'),
});

export const itemChangesSchema = z.object({
  label: z.string().trim().min(1).max(160).optional(),
  category: z.enum(['DOOR', 'DRAWER', 'PANEL', 'GENERAL']).optional(),
  widthMm: z.number().positive().max(3660).optional(),
  heightMm: z.number().positive().max(3660).optional(),
  quantity: z.number().int().positive().max(500).optional(),
  designCode: z.string().trim().min(1).max(80).optional(),
  materialId: z.string().trim().min(1).max(80).optional(),
  materialType: z.string().trim().min(1).max(160).optional(),
  thicknessMm: z.number().positive().max(100).optional(),
  finish: z.string().trim().min(1).max(120).optional(),
  colorRal: z.string().trim().min(1).max(40).optional(),
  edgeBandsMm: edgeBandsInputSchema.optional(),
  grainDirection: z.enum(['NONE', 'LENGTHWISE', 'WIDTHWISE']).optional(),
  hingeSide: z.enum(['LEFT', 'RIGHT', 'TOP', 'BOTTOM', 'NONE']).optional(),
  hingeCount: z.number().int().min(0).max(12).optional(),
  hasHingeCup: z.boolean().optional(),
});

export const updateDoorDraftInputSchema = z.object({
  draftId: z.string().trim().min(1).describe('شناسه پیش‌نویس'),
  expectedRevision: z.number().int().positive().describe('شماره نسخه (revision) فعلی پیش‌نویس برای جلوگیری از تداخل با ویرایش دستی'),
  projectTitle: z.string().trim().min(1).max(200).optional().describe('عنوان جدید پروژه'),
  customerId: z.string().trim().min(1).optional().describe('شناسه مشتری برای اتصال به پروژه'),
  customerName: z.string().trim().min(1).max(160).optional(),
  customerPhone: z.string().trim().min(3).max(40).optional(),
  defaults: z
    .object({
      designCode: z.string().trim().min(1).max(80).optional(),
      materialId: z.string().trim().min(1).max(80).optional(),
      materialType: z.string().trim().min(1).max(160).optional(),
      thicknessMm: z.number().positive().max(100).optional(),
      finish: z.string().trim().min(1).max(120).optional(),
      colorRal: z.string().trim().min(1).max(40).optional(),
      edgeBandsMm: edgeBandsInputSchema.optional(),
    })
    .optional()
    .describe('تغییر تنظیمات پیش‌فرض پروژه'),
  updateItems: z
    .array(
      z.object({
        selector: rowSelectorSchema,
        changes: itemChangesSchema,
      }),
    )
    .optional()
    .describe('تغییرات روی ردیف‌های موجود'),
  addItems: z.array(doorItemInputSchema).optional().describe('ردیف‌های جدید برای افزودن به طرح'),
  removeRowIds: z.array(z.string().trim().min(1)).optional().describe('شناسه ردیف‌هایی که باید حذف شوند'),
});
export type UpdateDoorDraftInput = z.infer<typeof updateDoorDraftInputSchema>;

export const validateAndEstimateInputSchema = z.object({
  draftId: z.string().trim().min(1).describe('شناسه پیش‌نویس استودیو'),
});

export const requestApprovalInputSchema = z.object({
  draftId: z.string().trim().min(1).describe('شناسه پیش‌نویس استودیو'),
  mode: z.enum(['client', 'manager']).describe('نوع درخواست تأیید: client (تولید لینک عمومی برای کارفرما) یا manager (ارسال به کارتابل تأیید مدیر در استودیو)'),
  note: z.string().trim().max(500).optional().describe('یادداشت همراه درخواست تأیید'),
});

const wallSideInputSchema = z.object({
  kind: z.enum(['NONE', 'SINGLE_LAYER', 'VOLUMETRIC_COLUMN', 'CURVED']).default('SINGLE_LAYER'),
  thicknessMm: z.number().positive().max(100).default(18),
  columnWidthMm: z.number().positive().max(600).optional(),
  radiusMm: z.number().positive().max(1000).optional(),
  curveMethod: z.enum(['5+3', '3+3+3', 'Kerf 16+3']).optional(),
  curveSweepDeg: z.number().positive().max(180).optional(),
  fluted: z.boolean().optional(),
  waterfall: z.boolean().default(false),
  finish: z.string().trim().min(1).max(120).optional(),
  materialId: z.string().trim().min(1).max(80).optional(),
});

const topStyleInputSchema = z.object({
  kind: z.enum(['RECTANGLE', 'ARCH', 'CHAMFERED', 'CUSTOM_PROFILE']).default('RECTANGLE'),
  thicknessMm: z.number().positive().max(100).default(18),
  fasciaHeightMm: z.number().positive().max(1000).default(300),
  chordMm: z.number().positive().max(3660).optional(),
  sagittaMm: z.number().positive().max(1500).optional(),
  archShape: z.enum(['SYMMETRIC', 'LEFT_ASYMMETRIC', 'RIGHT_ASYMMETRIC', 'SEMI_CIRCLE']).optional(),
  ribCount: z.number().int().min(0).max(24).optional().describe('تعداد قید زیر قوس'),
  ribThicknessMm: z.number().positive().max(60).optional(),
  finish: z.string().trim().min(1).max(120).optional(),
  materialId: z.string().trim().min(1).max(80).optional(),
});

const furnitureBackInputSchema = z.object({
  mode: z.enum(['NONE', 'FULL_OVERLAY', 'GROOVED', 'INSET', 'DECORATIVE']).default('INSET'),
  thicknessMm: z.number().positive().max(60).default(18),
  finish: z.string().trim().min(1).max(120).optional(),
  materialId: z.string().trim().min(1).max(80).optional(),
  materialType: z.string().trim().min(1).max(160).optional(),
  exteriorVisible: z.boolean().default(false),
  doubleSided: z.boolean().default(false),
});

const furnitureZoneInputSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  label: z.string().trim().min(1).max(120).optional(),
  side: z.enum(['FRONT', 'BACK']).default('FRONT').describe('وجه نصب دهانه در جزیره دوطرفه: FRONT (جلو) یا BACK (پشت)'),
  depthMm: z.number().positive().max(1200).optional().describe('عمق اختصاصی دهانه (مثلاً 280mm برای کمد کم‌عمق پشت جزیره)'),
  kind: z.enum(['CABINET', 'OPEN', 'SHELF_BAY', 'DRAWER_STACK', 'DECOR']).default('CABINET'),
  widthMode: z.enum(['FIXED_MM', 'FLEX']).default('FLEX'),
  widthMm: z.number().positive().max(3660).optional(),
  weight: z.number().positive().default(1),
  startXMm: z.number().min(0).max(3660).optional().describe('فاصله افقی از دیواره چپ برای کشو یا کمد در ارتفاع میانی'),
  bottomElevationMm: z.number().min(0).max(3660).optional().describe('ارتفاع شروع از کف به میلی‌متر'),
  heightMm: z.number().positive().max(3660).optional().describe('ارتفاع بخش به میلی‌متر'),
  front: z.enum(['OPEN', 'DOOR', 'GLASS_DOOR']).default('OPEN'),
  leafCount: z.number().int().positive().max(6).default(1),
  drawerCount: z.number().int().min(0).max(12).default(0),
  drawerHeightsMm: z.array(z.number().positive().max(1500)).optional(),
  finish: z.string().trim().min(1).max(120).optional(),
  colorRal: z.string().trim().min(1).max(40).optional(),
  materialId: z.string().trim().min(1).max(80).optional(),
  designCode: z.string().trim().min(1).max(80).optional().describe('کد طرح درب CNC برای این زون (مثلاً DN 2035 یا shaker)'),
});

const furnitureShelfInputSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  kind: z.enum(['SHELF', 'FLOATING_SHELF']).default('SHELF'),
  elevationFromFloorMm: z.number().min(0).max(3660).describe('ارتفاع طبقه از کف به میلی‌متر'),
  thicknessMm: z.number().positive().max(100).default(18),
  depthMm: z.number().positive().max(1200).optional(),
  frontSetbackMm: z.number().min(0).max(600).default(0),
  zoneId: z.string().trim().min(1).max(60).optional(),
  startXMm: z.number().min(0).max(3660).optional(),
  endXMm: z.number().min(0).max(3660).optional(),
  lightLiner: z.boolean().optional(),
  finish: z.string().trim().min(1).max(120).optional(),
  materialId: z.string().trim().min(1).max(80).optional(),
});

const furnitureDividerInputSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  xMm: z.number().min(0).max(3660),
  thicknessMm: z.number().positive().max(100).default(18),
  depthMm: z.number().positive().max(1200).optional(),
  bottomYMm: z.number().min(0).max(3660).default(0),
  topYMm: z.number().positive().max(3660).optional(),
});

const furnitureStemwareInputSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  mode: z.enum(['HARDWARE_ACCESSORY', 'INDEPENDENT_PART', 'MACHINING_ONLY']).default('INDEPENDENT_PART'),
  widthMm: z.number().positive().max(2000).default(360),
  depthMm: z.number().positive().max(1000).default(240),
  heightMm: z.number().positive().max(200).optional().describe('ضخامت قطعه یا پروفیل جاگیلاسی به میلی‌متر (برای چوبی 18 و برای فلزی 32؛ نه ارتفاع فضای آزاد زیر آن)'),
  shelfId: z.string().trim().min(1).max(60).optional(),
  xMm: z.number().min(0).max(3660).optional(),
  yMm: z.number().min(0).max(3660).optional().describe('ارتفاع نصب جاگیلاسی از کف به میلی‌متر'),
  railCount: z.number().int().positive().max(20).default(3),
  pitchMm: z.number().positive().max(300).default(90),
  slotWidthMm: z.number().positive().max(100).default(22),
});

const linerLocationEnum = z.enum([
  'UNDER_ARCH',
  'FASCIA',
  'LEFT_SIDE',
  'RIGHT_SIDE',
  'UNDER_SHELF',
  'PLINTH',
]);

const countertopCutoutInputSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  label: z.string().trim().min(1).max(120).optional(),
  purpose: z.enum(['SINK', 'HOB', 'GROMMET', 'CUSTOM']).default('SINK'),
  shape: z.enum(['RECT', 'CIRCLE']).default('RECT'),
  xMm: z.number().min(0).max(3660).describe('فاصله لبه چپ برش از لبه چپ صفحه به میلی‌متر (باید xMm + widthMm <= عرض صفحه باشد)'),
  yMm: z.number().min(0).max(1830).describe('فاصله لبه پایین برش از لبه جلوی صفحه به میلی‌متر (باید yMm + heightMm <= عمق صفحه باشد)'),
  widthMm: z.number().positive().max(2000).default(760),
  heightMm: z.number().positive().max(1500).default(480),
  diameterMm: z.number().positive().max(600).default(60),
  cornerRadiusMm: z.number().min(0).max(200).default(15),
});

const countertopInputSchema = z.object({
  enabled: z.boolean().default(false),
  thicknessMm: z.number().positive().max(120).default(36),
  overhangLeftMm: z.number().min(0).max(400).default(0),
  overhangRightMm: z.number().min(0).max(400).default(0),
  overhangFrontMm: z.number().min(0).max(600).default(0),
  overhangBackMm: z.number().min(0).max(600).default(0),
  cornerRadiusMm: z.number().min(0).max(400).default(0).describe('شعاع گرد کردن گوشه‌های صفحه رویی'),
  cutouts: z.array(countertopCutoutInputSchema).max(10).optional().describe('برش‌های صفحه (سینک، گاز، سوراخ کابل)'),
  barTier: z
    .object({
      enabled: z.boolean().default(true),
      elevationAboveCounterMm: z.number().positive().max(500).default(150),
      depthMm: z.number().positive().max(800).default(320),
      lengthMm: z.number().positive().max(3660).optional(),
      thicknessMm: z.number().positive().max(100).default(36),
      side: z.enum(['BACK', 'FRONT', 'LEFT', 'RIGHT']).default('BACK'),
      finish: z.string().trim().min(1).max(120).optional(),
    })
    .optional()
    .describe('طبقه بار بلندتر دوارتفاع روی صفحه جزیره'),
  finish: z.string().trim().min(1).max(120).optional(),
});

const customPartInputSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  label: z.string().trim().min(1).max(120),
  role: z.enum(['CUSTOM', 'SHELF', 'FLOATING_SHELF', 'DIVIDER', 'DOOR', 'COUNTERTOP', 'PLINTH']).default('CUSTOM'),
  orientation: z.enum(['VERTICAL_FACE', 'VERTICAL_SIDE', 'HORIZONTAL_BOARD']).default('HORIZONTAL_BOARD'),
  widthMm: z.number().positive().max(3660),
  heightMm: z.number().positive().max(3660),
  thicknessMm: z.number().positive().max(100).default(18),
  xMm: z.number().min(-3660).max(3660).default(0),
  yMm: z.number().min(0).max(3660).default(500),
  zMm: z.number().min(-1830).max(1830).default(0),
  rotYDeg: z.number().min(-360).max(360).default(0),
  finish: z.string().trim().min(1).max(120).optional(),
});

const attachedTrimsInputSchema = z.object({
  crown: z
    .object({
      enabled: z.boolean().default(true),
      wrapSides: z.enum(['FRONT_ONLY', 'FRONT_AND_LEFT', 'FRONT_AND_RIGHT', 'THREE_SIDED']).default('THREE_SIDED'),
      heightMm: z.number().positive().max(300).default(100),
      thicknessMm: z.number().positive().max(60).default(18),
      profile: z.enum(['FLAT', 'TWO_STEP', 'THREE_STEP', 'ARCHED', 'CLASSIC_OGEE', 'FLUTED']).default('THREE_STEP'),
    })
    .optional(),
  plinthTrim: z
    .object({
      enabled: z.boolean().default(true),
      wrapSides: z.enum(['FRONT_ONLY', 'FRONT_AND_LEFT', 'FRONT_AND_RIGHT', 'THREE_SIDED']).default('THREE_SIDED'),
      heightMm: z.number().positive().max(300).default(100),
      linerEnabled: z.boolean().default(true),
      waterproofSeal: z.boolean().default(true),
    })
    .optional(),
  underLight: z
    .object({
      enabled: z.boolean().default(true),
      wrapSides: z.enum(['FRONT_ONLY', 'FRONT_AND_LEFT', 'FRONT_AND_RIGHT', 'THREE_SIDED']).default('FRONT_ONLY'),
      kind: z.enum(['STRIP', 'COVER_PANEL']).default('COVER_PANEL'),
      heightOrDepthMm: z.number().positive().max(600).default(320),
      linerEnabled: z.boolean().default(true),
    })
    .optional(),
});

export const createParametricFurnitureInputSchema = z.object({
  draftId: z.string().trim().min(1).optional().describe('اگر می‌خواهید به پیش‌نویس فعلی اضافه شود'),
  expectedRevision: z.number().int().positive().optional(),
  projectTitle: z.string().trim().min(1).max(200).describe('عنوان پروژه'),
  customerId: z.string().trim().min(1).optional(),
  customerName: z.string().trim().min(1).max(160).optional(),
  customerPhone: z.string().trim().min(3).max(40).optional(),
  label: z.string().trim().min(1).max(160).optional().describe('برچسب یونیت (مثلاً کافی‌بار اصلی)'),
  subKind: z.enum(['COFFEE_BAR', 'DECOR', 'ISLAND']).default('COFFEE_BAR'),
  totalLengthMm: z.number().positive().max(3660).describe('طول/عرض کل از چپ به راست (میلی‌متر، مثلاً 900)'),
  totalDepthMm: z.number().positive().max(1830).describe('عمق کل (میلی‌متر، مثلاً 500)'),
  totalHeightMm: z.number().positive().max(3660).describe('ارتفاع کل (میلی‌متر، مثلاً 2000)'),
  plinthHeightMm: z.number().min(0).max(400).default(100).describe('ارتفاع پاخور؛ عدد 0 یعنی یونیت تا زمین برسد'),
  lowerHeightMm: z.number().positive().max(2000).default(800).describe('ارتفاع یونیت پایین (کمد/کشو)'),
  materialId: z.string().trim().min(1).max(80).optional(),
  materialType: z.string().trim().min(1).max(160).optional(),
  thicknessMm: z.number().positive().max(100).default(18),
  finish: z.string().trim().min(1).max(120).optional(),
  colorRal: z.string().trim().min(1).max(40).optional(),
  plinthFinish: z.string().trim().min(1).max(120).optional(),
  leftWall: wallSideInputSchema.optional(),
  rightWall: wallSideInputSchema.optional(),
  topStyle: topStyleInputSchema.optional(),
  back: furnitureBackInputSchema.optional(),
  lowerForm: z.enum(['ARCH', 'TABLE_DESK', 'DRAWER_BASE', 'DOOR_BASE', 'FLOOR_TO_TOP_DECOR']).default('DOOR_BASE'),
  zones: z.array(furnitureZoneInputSchema).default([]),
  shelves: z.array(furnitureShelfInputSchema).default([]),
  dividers: z.array(furnitureDividerInputSchema).default([]),
  stemwareRacks: z.array(furnitureStemwareInputSchema).default([]),
  linerLocations: z.array(linerLocationEnum).default([]),
  countertop: countertopInputSchema.optional(),
  customParts: z.array(customPartInputSchema).max(30).optional().describe('قطعات آزاد سفارشی داخل یونیت'),
  attachedTrims: attachedTrimsInputSchema.optional().describe('تاج، پاخور و زیرچراغی متصل به بدنه'),
  extraDoors: z.array(doorItemInputSchema).max(100).optional().describe('درب‌ها یا کشوهای اضافه در همین پیش‌نویس'),
  handoverNote: z.string().trim().max(500).optional(),
});
export type CreateParametricFurnitureInput = z.infer<typeof createParametricFurnitureInputSchema>;

export const updateParametricFurnitureInputSchema = z.object({
  draftId: z.string().trim().min(1),
  expectedRevision: z.number().int().positive(),
  rowId: z.string().trim().min(1).optional().describe('شناسه ردیف PARAMETRIC_ASSEMBLY (در نبود آن اولین یونیت پارامتریک ویرایش می‌شود)'),
  label: z.string().trim().min(1).max(160).optional(),
  projectTitle: z.string().trim().min(1).max(200).optional(),
  totalLengthMm: z.number().positive().max(3660).optional(),
  totalDepthMm: z.number().positive().max(1830).optional(),
  totalHeightMm: z.number().positive().max(3660).optional(),
  plinthHeightMm: z.number().min(0).max(400).optional(),
  lowerHeightMm: z.number().positive().max(2000).optional(),
  finish: z.string().trim().min(1).max(120).optional(),
  colorRal: z.string().trim().min(1).max(40).optional(),
  plinthFinish: z.string().trim().min(1).max(120).optional(),
  leftWall: wallSideInputSchema.optional(),
  rightWall: wallSideInputSchema.optional(),
  topStyle: topStyleInputSchema.optional(),
  back: furnitureBackInputSchema.optional(),
  lowerForm: z.enum(['ARCH', 'TABLE_DESK', 'DRAWER_BASE', 'DOOR_BASE', 'FLOOR_TO_TOP_DECOR']).optional(),
  zones: z.array(furnitureZoneInputSchema).optional(),
  shelves: z.array(furnitureShelfInputSchema).optional(),
  dividers: z.array(furnitureDividerInputSchema).optional(),
  stemwareRacks: z.array(furnitureStemwareInputSchema).optional(),
  linerLocations: z.array(linerLocationEnum).optional(),
  countertop: countertopInputSchema.optional(),
  customParts: z.array(customPartInputSchema).max(30).optional(),
  attachedTrims: attachedTrimsInputSchema.optional(),
  partOverrides: z
    .array(
      z.object({
        partKey: z.string().trim().min(1).max(120),
        finish: z.string().trim().min(1).max(120).optional(),
        colorRal: z.string().trim().min(1).max(40).optional(),
        materialId: z.string().trim().min(1).max(80).optional(),
        label: z.string().trim().min(1).max(160).optional(),
      }),
    )
    .optional(),
});
export type UpdateParametricFurnitureInput = z.infer<typeof updateParametricFurnitureInputSchema>;

const positiveVolumeInputSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  kind: z.enum(['RAISED_PAD', 'APPLIED_MOLDING', 'POSITIVE_SLATS']),
  xMm: z.number().optional(),
  yMm: z.number().optional(),
  centered: z.boolean().optional(),
  widthMm: z.number().positive().max(3660).optional(),
  heightMm: z.number().positive().max(3660).optional(),
  thicknessMm: z.number().positive().max(200).optional(),
  cornerRadiusMm: z.number().min(0).max(500).optional(),
  mountMethod: z.enum(['GLUE_PRESS', 'SCREW_HIDDEN', 'MITER_BOX']).optional(),
  margins: z
    .object({
      top: z.number().min(0),
      bottom: z.number().min(0),
      left: z.number().min(0),
      right: z.number().min(0),
    })
    .optional(),
  moldingWidthMm: z.number().positive().max(300).optional(),
  miterCorners: z.boolean().optional(),
  orientation: z.enum(['VERTICAL', 'HORIZONTAL']).optional(),
  slatWidthMm: z.number().positive().max(300).optional(),
  gapMm: z.number().positive().max(500).optional(),
  count: z.number().int().positive().max(200).optional(),
  materialId: z.string().trim().min(1).max(80).optional(),
  label: z.string().trim().min(1).max(120).optional(),
});

const negativeFeatureInputSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  kind: z.enum([
    'RECT_CUTOUT',
    'WINDOW_OPENING',
    'CIRCULAR_HOLE',
    'CORNER_NOTCH_L',
    'CORNER_CHAMFER',
    'CORNER_FILLET',
  ]),
  xMm: z.number().optional(),
  yMm: z.number().optional(),
  centered: z.boolean().optional(),
  widthMm: z.number().positive().max(3660).optional(),
  heightMm: z.number().positive().max(3660).optional(),
  diameterMm: z.number().positive().max(1500).optional(),
  cornerRadiusMm: z.number().min(0).max(500).optional(),
  through: z.boolean().optional(),
  depthMm: z.number().positive().max(100).optional(),
  purpose: z.enum(['OUTLET', 'VENT', 'CABLE', 'PIPE', 'SPOT_LIGHT', 'WINDOW', 'GENERAL']).optional(),
  corner: z.enum(['TL', 'TR', 'BL', 'BR']).optional(),
  notchWidthMm: z.number().positive().max(1500).optional(),
  notchHeightMm: z.number().positive().max(1500).optional(),
  dxMm: z.number().positive().max(1500).optional(),
  dyMm: z.number().positive().max(1500).optional(),
  radiusMm: z.number().positive().max(1500).optional(),
  withGlass: z.boolean().optional(),
  label: z.string().trim().min(1).max(120).optional(),
});

const surfaceElementInputSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  kind: z.enum(['LIGHT_LINER', 'STEEL_STRIP']),
  orientation: z.enum(['VERTICAL', 'HORIZONTAL']).optional(),
  refEdge: z.enum(['LEFT', 'RIGHT', 'TOP', 'BOTTOM']).optional(),
  offsetMm: z.number().min(0).max(3660).optional(),
  widthMm: z.number().positive().max(100).optional(),
  depthMm: z.number().positive().max(50).optional(),
  spanMode: z.enum(['FULL', 'MARGINED']).optional(),
  variant: z.string().trim().min(1).max(30).optional(),
});

export const editSurfaceVolumesInputSchema = z.object({
  draftId: z.string().trim().min(1),
  expectedRevision: z.number().int().positive(),
  rowId: z.string().trim().min(1).optional().describe('شناسه ردیف (درب/نما یا یونیت پارامتریک)'),
  partKey: z.string().trim().min(1).max(120).optional().describe('در یونیت پارامتریک: شناسه قطعه مثل back-panel یا arch-fascia'),
  face: z.enum(['FRONT', 'BACK', 'BOTTOM']).default('FRONT'),
  action: z.enum(['ADD', 'REMOVE', 'CLEAR_ALL']).default('ADD'),
  removeIds: z.array(z.string().trim().min(1)).optional(),
  positiveVolumes: z.array(positiveVolumeInputSchema).optional(),
  negativeFeatures: z.array(negativeFeatureInputSchema).optional(),
  surfaceElements: z.array(surfaceElementInputSchema).optional(),
});
export type EditSurfaceVolumesInput = z.infer<typeof editSurfaceVolumesInputSchema>;

const compositeSubItemInputSchema = z.object({
  subItemId: z.string().trim().min(1).max(60).optional(),
  label: z.string().trim().min(1).max(160).optional(),
  kind: z.enum([
    'PARAMETRIC_ASSEMBLY',
    'COLUMN',
    'CURVE_ARCH',
    'FLAT_PANEL',
    'LINEAR_TRIM',
    'ACCESSORY',
  ]),
  transform3D: z
    .object({
      xMm: z.number().min(-10000).max(10000).default(0),
      yMm: z.number().min(-5000).max(5000).default(0),
      zMm: z.number().min(-10000).max(10000).default(0),
      rotYDeg: z.number().min(-360).max(360).default(0),
    })
    .optional(),
  parametricConfig: z
    .object({
      subKind: z.enum(['COFFEE_BAR', 'DECOR', 'ISLAND']).default('COFFEE_BAR'),
      totalLengthMm: z.number().positive().max(3660),
      totalDepthMm: z.number().positive().max(1830),
      totalHeightMm: z.number().positive().max(3660),
      plinthHeightMm: z.number().min(0).max(400).default(100),
      lowerHeightMm: z.number().positive().max(2000).default(800),
      leftWall: wallSideInputSchema.optional(),
      rightWall: wallSideInputSchema.optional(),
      topStyle: topStyleInputSchema.optional(),
      back: furnitureBackInputSchema.optional(),
      lowerForm: z.enum(['ARCH', 'TABLE_DESK', 'DRAWER_BASE', 'DOOR_BASE', 'FLOOR_TO_TOP_DECOR']).default('DOOR_BASE'),
      zones: z.array(furnitureZoneInputSchema).default([]),
      shelves: z.array(furnitureShelfInputSchema).default([]),
      dividers: z.array(furnitureDividerInputSchema).default([]),
      stemwareRacks: z.array(furnitureStemwareInputSchema).default([]),
      linerLocations: z.array(linerLocationEnum).default([]),
      countertop: countertopInputSchema.optional(),
      customParts: z.array(customPartInputSchema).max(20).optional(),
      attachedTrims: attachedTrimsInputSchema.optional(),
      finish: z.string().trim().min(1).max(120).optional(),
    })
    .optional()
    .describe('پیکربندی کامل زمانی که kind=PARAMETRIC_ASSEMBLY است'),
  columnConfig: z
    .object({
      variant: z.enum(['RECT_FILLETED', 'STAVE_BOX', 'STAVE_6']).default('RECT_FILLETED'),
      widthMm: z.number().positive().max(2000).default(450),
      depthMm: z.number().positive().max(2000).default(900),
      heightMm: z.number().positive().max(3660).default(900),
      thicknessMm: z.number().positive().max(60).default(18),
      cornerRadiusMm: z.number().min(0).max(900).default(440),
      roundedSide: z.enum(['LEFT', 'RIGHT', 'BOTH']).default('LEFT'),
      openBack: z.boolean().default(false),
      constructionMethod: z.enum(['5+3', '3+3+3', 'Kerf 16+3', 'SOLID_MACHINED']).default('5+3'),
      fluted: z.boolean().default(false),
    })
    .optional()
    .describe('پیکربندی ستون گرد یا چندوجهی زمانی که kind=COLUMN است'),
  curveConfig: z
    .object({
      chordMm: z.number().positive().max(3660).default(900),
      sagittaMm: z.number().positive().max(1500).default(220),
      heightMm: z.number().positive().max(3660).default(900),
      direction: z.enum(['CONVEX', 'CONCAVE']).default('CONVEX'),
      method: z.enum(['5+3', '3+3+3', 'Kerf 16+3']).default('5+3'),
    })
    .optional(),
  panelConfig: z
    .object({
      widthMm: z.number().positive().max(3660).default(600),
      heightMm: z.number().positive().max(3660).default(720),
      thicknessMm: z.number().positive().max(100).default(18),
      designCode: z.string().trim().min(1).max(80).optional(),
      finish: z.string().trim().min(1).max(120).optional(),
    })
    .optional(),
  trimConfig: z
    .object({
      trimCategory: z.enum(['CROWN', 'PLINTH', 'UNDER_LIGHT_STRIP', 'UNDER_LIGHT_COVER']).default('CROWN'),
      totalLengthMm: z.number().positive().max(20000).default(2400),
      heightMm: z.number().positive().max(400).default(100),
      thicknessMm: z.number().positive().max(60).default(18),
      profile: z.enum(['FLAT', 'TWO_STEP', 'THREE_STEP', 'ARCHED', 'CLASSIC_OGEE', 'FLUTED']).default('THREE_STEP'),
    })
    .optional(),
  accessoryConfig: z
    .object({
      kind: z.enum(['SHELF', 'STEMWARE_RACK', 'CAPITAL']).default('SHELF'),
      widthMm: z.number().positive().max(2400).default(600),
      depthMm: z.number().positive().max(1200).default(260),
      heightMm: z.number().positive().max(200).default(25),
    })
    .optional(),
});

export const createCompositeProjectInputSchema = z.object({
  draftId: z.string().trim().min(1).optional(),
  expectedRevision: z.number().int().positive().optional(),
  projectTitle: z.string().trim().min(1).max(200),
  label: z.string().trim().min(1).max(160).optional(),
  customerId: z.string().trim().min(1).optional(),
  customerName: z.string().trim().min(1).max(160).optional(),
  customerPhone: z.string().trim().min(3).max(40).optional(),
  materialId: z.string().trim().min(1).max(80).optional(),
  materialType: z.string().trim().min(1).max(160).optional(),
  thicknessMm: z.number().positive().max(100).default(18),
  finish: z.string().trim().min(1).max(120).optional(),
  colorRal: z.string().trim().min(1).max(40).optional(),
  layoutMode: z
    .enum(['MANUAL', 'ROW_X', 'CAPSULE_ISLAND', 'L_SHAPE'])
    .default('ROW_X')
    .describe('نحوه چیدمان خودکار زیربخش‌ها در صحنه ۳بعدی: ROW_X (چسبیده در راستای X)، CAPSULE_ISLAND (دو سر گرد + بدنه وسط)، L_SHAPE (دو شاخه عمود)، MANUAL (مختصات دستی)'),
  subItems: z.array(compositeSubItemInputSchema).min(1).max(30),
  handoverNote: z.string().trim().max(500).optional(),
});
export type CreateCompositeProjectInput = z.infer<typeof createCompositeProjectInputSchema>;

export type StudioToolName =
  | 'studio_list_designs'
  | 'studio_list_materials'
  | 'studio_search_customers'
  | 'studio_create_door_draft'
  | 'studio_get_draft'
  | 'studio_update_door_draft'
  | 'studio_validate_and_estimate'
  | 'studio_request_approval'
  | 'studio_create_parametric_furniture'
  | 'studio_update_parametric_furniture'
  | 'studio_edit_surface_volumes'
  | 'studio_create_composite_project';

export interface StudioToolDefinition<T extends z.ZodType = z.ZodType> {
  name: StudioToolName;
  titleFa: string;
  description: string;
  scope: StudioToolScope;
  inputSchema: T;
  jsonSchema: Record<string, unknown>;
}

function zodToCleanJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema) as Record<string, unknown>;
  const { $schema: _ignored, ...rest } = raw;
  return rest;
}

export const STUDIO_TOOL_DEFINITIONS: readonly StudioToolDefinition[] = [
  {
    name: 'studio_list_designs',
    titleFa: 'فهرست طرح‌های درب و نما',
    description:
      'جستجو و مشاهده فهرست طرح‌های آماده و کاتالوگ درب و نما (شیکر، تخت، دوقاب، فلوت و کدهای ثبت‌شده کارگاه). قبل از انتخاب designCode از این ابزار استفاده کن.',
    scope: 'studio:read',
    inputSchema: listDesignsInputSchema,
    jsonSchema: zodToCleanJsonSchema(listDesignsInputSchema),
  },
  {
    name: 'studio_list_materials',
    titleFa: 'فهرست متریال و رنگ‌ها',
    description:
      'دریافت لیست ورق‌ها، ضخامت‌ها، روکش‌ها، رنگ‌های استاندارد RAL و وضعیت موجودی تقریبی انبار کاردو.',
    scope: 'studio:read',
    inputSchema: listMaterialsInputSchema,
    jsonSchema: zodToCleanJsonSchema(listMaterialsInputSchema),
  },
  {
    name: 'studio_search_customers',
    titleFa: 'جستجوی مشتری',
    description:
      'جستجوی مشتری/کارفرما در CRM کاردو بر اساس نام یا شماره تماس برای اتصال دقیق به پیش‌نویس استودیو.',
    scope: 'studio:read',
    inputSchema: searchCustomersInputSchema,
    jsonSchema: zodToCleanJsonSchema(searchCustomersInputSchema),
  },
  {
    name: 'studio_create_door_draft',
    titleFa: 'ساخت پیش‌نویس طراحی درب و نما',
    description:
      'ساخت یک پیش‌نویس معتبر در استودیو کاردو (WoodOrderDraft) بر اساس لیست ابعاد، تعداد، طرح درب، متریال، ضخامت و رنگ. پس از ساخت، لینک باز کردن در استودیو و نتیجه DFM برمی‌گردد.',
    scope: 'studio:write',
    inputSchema: createDoorDraftInputSchema,
    jsonSchema: zodToCleanJsonSchema(createDoorDraftInputSchema),
  },
  {
    name: 'studio_get_draft',
    titleFa: 'دریافت وضعیت و ردیف‌های پیش‌نویس',
    description:
      'خواندن نسخه فعلی (revision)، وضعیت تأیید، لیست ردیف‌ها و خلاصه فنی یک پیش‌نویس موجود استودیو.',
    scope: 'studio:read',
    inputSchema: getDraftInputSchema,
    jsonSchema: zodToCleanJsonSchema(getDraftInputSchema),
  },
  {
    name: 'studio_update_door_draft',
    titleFa: 'ویرایش پیش‌نویس طراحی',
    description:
      'ویرایش رنگ، طرح درب، ابعاد، تعداد، متریال یا افزودن/حذف ردیف روی پیش‌نویس موجود با کنترل شماره نسخه (expectedRevision). پیش‌نویس تأییدشده قابل ویرایش نیست.',
    scope: 'studio:write',
    inputSchema: updateDoorDraftInputSchema,
    jsonSchema: zodToCleanJsonSchema(updateDoorDraftInputSchema),
  },
  {
    name: 'studio_validate_and_estimate',
    titleFa: 'اعتبارسنجی DFM و برآورد متریال',
    description:
      'اجرای موتور فنی کاردو (compileStudioDraftToOrderPlan و DFM)، محاسبه متراژ کل، تعداد قطعات و چک کردن موجودی ورق‌ها برای یک پیش‌نویس.',
    scope: 'studio:read',
    inputSchema: validateAndEstimateInputSchema,
    jsonSchema: zodToCleanJsonSchema(validateAndEstimateInputSchema),
  },
  {
    name: 'studio_request_approval',
    titleFa: 'درخواست تأیید کارفرما یا مدیر',
    description:
      'آماده‌سازی پیش‌نویس برای تأیید انسانی داخل استودیو: با mode=client لینک امن مشاهده و امضای کارفرما تولید می‌شود و با mode=manager در وضعیت انتظار تأیید مدیر قرار می‌گیرد. هیچ سفارشی وارد خط تولید نمی‌شود.',
    scope: 'studio:write',
    inputSchema: requestApprovalInputSchema,
    jsonSchema: zodToCleanJsonSchema(requestApprovalInputSchema),
  },
  {
    name: 'studio_create_parametric_furniture',
    titleFa: 'طراحی کافی‌بار، دکور یا جزیره اختصاصی',
    description:
      'ساخت یونیت پارامتریک کامل (کافی‌بار، دکور یا جزیره) با ابعاد دلخواه، قوس و تعداد قید، پاخور تا زمین، جاگیلاسی در ارتفاع مشخص، کمد و کشو در ارتفاع و رنگ دلخواه، پنل پشت، نوار LED و حتی درب‌های اضافه در یک پیش‌نویس استودیو.',
    scope: 'studio:write',
    inputSchema: createParametricFurnitureInputSchema,
    jsonSchema: zodToCleanJsonSchema(createParametricFurnitureInputSchema),
  },
  {
    name: 'studio_update_parametric_furniture',
    titleFa: 'ویرایش یونیت کافی‌بار / دکور / جزیره',
    description:
      'ویرایش ابعاد، قوس، تعداد قید، پاخور، رنگ بخش‌های مجزا (کشو، کمد، قوس، پنل پشت)، جاگیلاسی، طبقات و نورمخفی روی پیش‌نویس موجود با کنترل شماره نسخه.',
    scope: 'studio:write',
    inputSchema: updateParametricFurnitureInputSchema,
    jsonSchema: zodToCleanJsonSchema(updateParametricFurnitureInputSchema),
  },
  {
    name: 'studio_edit_surface_volumes',
    titleFa: 'اعمال حجم مثبت و منفی زنده روی نما و قطعات',
    description:
      'افزودن، ویرایش یا حذف حجم مثبت (پد برجسته، زهوار فارسی‌بر، لوور/ترمووال)، حجم منفی (برش مستطیلی، پنجره، سوراخ هالوژن/لوله، گوشه‌بر L، پخ، فیلت) و لاینر LED/استیل روی هر درب یا قطعه از کافی‌بار.',
    scope: 'studio:write',
    inputSchema: editSurfaceVolumesInputSchema,
    jsonSchema: zodToCleanJsonSchema(editSurfaceVolumesInputSchema),
  },
  {
    name: 'studio_create_composite_project',
    titleFa: 'ساخت پروژه ترکیبی ۳بعدی (جزیره کپسولی/L، کافی‌بار مرکب، آشپزخانه چندیونیتی)',
    description:
      'ساخت یک پروژه ترکیبی واحد از چند زیربخش (بدنه پارامتریک + ستون گرد نیم‌دایره یا ۶-لته + قوس ۵+۳ + تاج خطی + پنل + اکسسوری) با چیدمان خودکار ۳بعدی (CAPSULE_ISLAND، L_SHAPE، ROW_X یا MANUAL) و خروجی BOM/Nesting یکپارچه.',
    scope: 'studio:write',
    inputSchema: createCompositeProjectInputSchema,
    jsonSchema: zodToCleanJsonSchema(createCompositeProjectInputSchema),
  },
];

export function getStudioToolDefinition(name: string): StudioToolDefinition | undefined {
  return STUDIO_TOOL_DEFINITIONS.find((t) => t.name === name);
}
