// تمام تایپ‌های پروژه — منبع: سند مشخصات API (بخش‌های ۴ تا ۶.۱۲)
// هر تایپ با کامنت بخش مربوطه نشانه‌گذاری شده.

// طبق بخش ۴
export type Role = "ADMIN" | "MANAGER" | "STAFF" | "SALES";

export interface User {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  /** دسترسی به بخش «فروشگاه اینترنتی» — مستقل از نقش. */
  canManageSite?: boolean;
  permissions?: string[];
  isActive?: boolean;
  avatarAssetId?: string | null;
  employee?: {
    id: string;
    personnelCode: string;
    jobTitle: string;
    department?: { id: string; name: string };
  };
}

// طبق بخش ۴ — POST /auth/login
export interface LoginResponse {
  access_token: string;
  user: User;
}

export interface AuthMeResponse {
  sub: string;
  username: string;
  role: Role;
  // فیلدهای احتمالی اضافی که /auth/me برمی‌گرداند (fullName و ...)
  fullName?: string;
  id?: string;
  canManageSite?: boolean;
  avatarAssetId?: string | null;
}

// طبق بخش ۵ — ساختار خطای یکسان
export interface ApiErrorBody {
  error: string;
  /** ValidationPipe نست به‌جای یک رشته، آرایه‌ای از خطاهای فیلدها می‌دهد. */
  message?: string | string[];
  available?: number;
  issues?: unknown[];
  /** فیلدهای اختصاصی هر خطا — مثلاً lineIndex در INSUFFICIENT_STOCK. */
  [key: string]: unknown;
}

// طبق بخش ۶.۳ — محصولات
export interface Product {
  id: string;
  name: string;
  sku: string;
  internalBarcode?: string | null;
  factoryBarcode?: string | null;
  partNumber?: string | null;
  description?: string | null;
  unit?: string | null;
  weight?: number | null;
  dimensions?: string | null;
  material?: string | null;
  color?: string | null;
  thicknessMm?: number | null;
  attributes?: Record<string, unknown> | null;
  brandId?: string | null;
  categoryId?: string | null;
  vehicleModelId?: string | null;
  supplierId?: string | null;
  purchasePrice?: number | null;
  salePrice?: number | null;
  wholesalePrice?: number | null;
  /** قیمتِ چهارم — عددِ آزادِ مدیر. */
  managerPrice?: number | null;
  minStock?: number | null;
  isActive?: boolean;
  image?: string | null;
  createdAt?: string;
  updatedAt?: string;
  /** روی فروشگاه اینترنتی دیده می‌شود — مستقل از isActive. */
  showOnline?: boolean;
  /** قیمت پیش از تخفیف. */
  compareAtPrice?: number | null;
  // روابط احتمالی جوین‌شده
  brand?: { id: string; name: string } | null;
  category?: { id: string; name: string } | null;
  vehicleModel?: { id: string; name: string } | null;
  /**
   * تاریخچه‌ی قیمت، جدیدترین اول. سرور معمولاً فقط آخرین ردیف را می‌فرستد.
   * قیمت واقعی اینجاست، نه در فیلدهای تختِ بالا — آن‌ها فقط ورودیِ فرم ساخت
   * کالا هستند و در پاسخ‌ها پر نمی‌شوند.
   */
  prices?: ProductPrice[];
  /** همه‌ی بارکدهای این کالا — داخلی، کارخانه، و هر بارکدی که وصل شده. */
  barcodes?: ProductBarcodeRow[];
}

/** یک بارکد که به کالا وصل است. */
export interface ProductBarcodeRow {
  id: string;
  barcode: string;
  type: "INTERNAL" | "FACTORY" | "QR" | "OTHER";
  createdAt?: string;
}

export interface CreateProductDto {
  name: string;
  sku: string;
  internalBarcode?: string;
  factoryBarcode?: string;
  partNumber?: string;
  description?: string;
  unit?: string;
  weight?: number;
  dimensions?: string;
  material?: string;
  color?: string;
  thicknessMm?: number;
  attributes?: Record<string, unknown>;
  brandId?: string;
  categoryId?: string;
  vehicleModelId?: string;
  supplierId?: string;
  purchasePrice?: number;
  /** تاریخ اثر قیمت خرید (ISO). */
  purchasePriceAt?: string;
  salePrice?: number;
  wholesalePrice?: number;
  /** قیمتِ چهارم — عددِ آزادِ مدیر. */
  managerPrice?: number;
  /** قیمت پیش از تخفیف — روی سایت خط‌خورده نشان داده می‌شود. */
  compareAtPrice?: number;
  minStock?: number;
  isActive?: boolean;
  image?: string;
  /** روی فروشگاه اینترنتی دیده شود. */
  showOnline?: boolean;
}

export type UpdateProductDto = Partial<CreateProductDto>;

// طبق بخش ۶.۴ — برندها
export interface Brand {
  id: string;
  name: string;
  aliases?: string[] | string | null;
  createdAt?: string;
}

// طبق بخش ۶.۵ — مدل‌های خودرو
export interface VehicleModel {
  id: string;
  name: string;
  startYear: number;
  endYear: number;
  systemType?: string | null;
  createdAt?: string;
}

export interface CreateVehicleModelDto {
  name: string;
  startYear: number;
  endYear: number;
  systemType?: string;
}

// طبق مدل واقعی بک‌اند (Prisma) — هر انبار سطوح موقعیت خودش را با یک نام
// آزاد و یک عمق عددی (depth) تعریف می‌کند؛ enum سطح ثابت وجود ندارد.
export interface Warehouse {
  id: string;
  name: string;
  code: string;
  isActive?: boolean;
  // تعداد قفسه‌های زیر انبار — findAll/inactive تختش می‌کنند. اگر > 0 باشد،
  // کد قابل ویرایش نیست (روی لیبل‌ها چاپ شده).
  locationCount?: number;
}

// ── دسترسی چندانباره ──
export interface WarehouseAccessRow {
  id: string;
  username: string;
  fullName: string;
  role: string;
  warehouseIds: string[];
  /** true یعنی محدود به انبارهای انتخابی؛ false یعنی دست به همه */
  hasRestriction: boolean;
}

export interface ReactivateWarehouseResult {
  mode: "reactivated" | "already-active";
  message: string;
}

export interface LocationType {
  id: string;
  warehouseId: string;
  name: string;
  depth: number;
  createdAt?: string;
}

export interface CreateLocationTypeDto {
  warehouseId: string;
  name: string;
  depth: number;
}

// طبق LocationBuilderService — تولید گروهی درخت موقعیت‌ها
export interface GenerateLocationTreeLevel {
  locationTypeId: string;
  count: number;
  naming?: "numeric" | "alpha";
  prefix?: string;
}

export interface GenerateLocationTreeDto {
  warehouseId: string;
  parentId?: string;
  levels: GenerateLocationTreeLevel[];
}

export interface GenerateLocationTreeResult {
  createdCount: number;
  skippedCount: number;
  leafCount: number;
}

export interface Location {
  id: string;
  name: string;
  typeId: string;
  parentId?: string | null;
  warehouseId?: string | null;
  code?: string | null;
  barcode?: string | null;
  path?: string | null;
  depth?: number;
  isActive?: boolean;
  sortOrder?: number;
  createdAt?: string;
  type?: LocationType | null;
  parent?: { id: string; name: string } | null;
  // findChildren برمی‌گرداند تا UI درخت بداند این گره فرزند دارد (فلش expand)
  _count?: { children: number };
}

export interface CreateWarehouseDto {
  name: string;
  code: string;
}

export interface UpdateWarehouseDto {
  name?: string;
  // فقط وقتی انبار هیچ قفسه‌ای ندارد پذیرفته می‌شود (سرور بررسی می‌کند).
  code?: string;
}

// خروجی GET /locations/:id/subtree-stats — برای دیالوگ تأیید حذف
export interface LocationSubtreeStats {
  id: string;
  name: string;
  descendantCount: number;
  totalCount: number;
  hasHistory: boolean;
  willDeactivate: boolean;
  // موجودیِ زنده‌ی نشسته روی این شاخه — اگر hasStock باشد، حذف بدون تعیینِ
  // تکلیفِ موجودی (انتقال/تصفیه) رد می‌شود.
  stockUnits: number;
  stockProducts: number;
  stockLocations: number;
  hasStock: boolean;
}

/** تصمیمِ تکلیفِ موجودی هنگام حذفِ قفسه‌ی دارای موجودی. */
export interface RemoveLocationStockOptions {
  stockAction: "transfer" | "writeoff";
  destinationLocationId?: string;
  reason?: string;
}

export interface DeleteLocationResult {
  mode: "deleted" | "deactivated";
  affected: number;
  movedUnits?: number;
  stockAction?: "transfer" | "writeoff" | null;
  message: string;
}

export interface BulkDeleteLocationsResult {
  deletedCount: number;
  deactivatedCount: number;
  message: string;
}

export interface DeleteWarehouseResult {
  mode: "deleted" | "deactivated";
  locationCount: number;
  message: string;
}

export interface CreateLocationDto {
  name: string;
  typeId: string;
  parentId?: string;
  warehouseId?: string;
  code?: string;
  barcode?: string;
}

// طبق بخش ۶.۷ — موجودی
// ⚠️ نکته: شکل دقیق InventoryRow و InventoryLogRow در سند نیامده؛
// فیلدهای منطقی مدل شده‌اند و UI به‌صورت defensive رندر می‌شود.
export interface InventoryRow {
  id: string;
  productId: string;
  locationId: string;
  quantity: number;
  updatedAt?: string;
  product?: {
    id: string;
    name: string;
    sku?: string;
    partNumber?: string | null;
    unit?: string | null;
    minStock?: number;
    prices?: Array<{
      salePrice?: number | null;
      purchasePrice?: number | null;
    }>;
  } | null;
  location?: {
    id: string;
    name: string;
    code?: string | null;
    barcode?: string | null;
    path?: string | null;
    warehouseId?: string | null;
    warehouse?: {
      id: string;
      name: string;
      code: string;
    } | null;
  } | null;
}

export interface PaginatedMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  totalQuantity?: number;
}

export interface InventoryValuationSummary {
  totalPositions: number;
  totalQuantity: number;
  uniqueProductCount: number;
  lowStockCount: number;
  warehouses: Array<{
    id: string;
    name: string;
    code: string;
    totalLocations: number;
    totalQuantity: number;
  }>;
}

// GET /inventory/current-stock → { data, meta }
export interface CurrentStockResponse {
  data: InventoryRow[];
  meta: PaginatedMeta;
}

export type InventoryAction =
  "IN" | "OUT" | "TRANSFER" | "ADJUST" | "SALE" | "RETURN" | "COUNT";

export interface InventoryLogRow {
  id: string;
  productId: string;
  locationId: string;
  action: InventoryAction;
  quantity: number;
  note?: string | null;
  userId?: string | null;
  createdAt: string;
  product?: { id: string; name: string; sku?: string } | null;
  location?: { id: string; name: string; code?: string | null } | null;
  user?: { id: string; username: string; fullName?: string } | null;
}

// GET /inventory/logs → { items, total, page, limit } (دقت: کلید items است نه data)
export interface InventoryLogsResponse {
  items: InventoryLogRow[];
  total: number;
  page: number;
  limit: number;
}

export interface InventoryLogsQuery {
  productId?: string;
  locationId?: string;
  action?: InventoryAction;
  from?: string; // ISO date
  to?: string; // ISO date
  page?: number;
  limit?: number;
}

// GET /inventory/kardex/:productId — گردش کالا با مانده‌ی متحرک
export interface KardexAsset {
  assetId: string;
  /** مسیر ذخیره‌شده (مثل /storage/inventory-photos/...) — برای fetch با توکن نیست. */
  url: string;
  thumbUrl?: string | null;
  mimeType?: string | null;
}

export interface KardexRow {
  id: string;
  createdAt: string;
  action: InventoryAction;
  docType: "SALE" | "PURCHASE" | "RETURN" | "MANUAL";
  /** شناسه‌ی سندِ منبع — برای لینک به جزئیات فاکتور فروش. */
  docId: string | null;
  docNumber: number | null;
  locationName: string | null;
  inQty: number;
  outQty: number;
  balance: number;
  unitPrice: number | null;
  /** عکس‌هایی که موقعِ همین حرکت با گوشی گرفته شده‌اند (INVENTORY_IMAGE). */
  assets?: KardexAsset[];
}

/** خلاصه‌ی بازه‌ی کاردکس — جمعِ وارد/خارج و فروش‌ها (بدون در نظر گرفتن فیلترِ action). */
export interface KardexSummary {
  totalIn: number;
  totalOut: number;
  saleCount: number;
  saleValue: number;
}

export interface KardexResponse {
  product: { id: string; name: string; sku: string; unit?: string };
  openingBalance?: number;
  currentStock: number;
  summary: KardexSummary;
  rows: {
    data: KardexRow[];
    meta: { total: number; page: number; limit: number; lastPage: number };
  };
}

export interface KardexQuery {
  startDate?: string;
  endDate?: string;
  action?: InventoryAction;
  warehouseId?: string;
  locationId?: string;
  page?: number;
  limit?: number;
}

// POST /inventory و POST /inventory/out
export interface InventoryOperationDto {
  productId: string;
  locationId: string;
  quantity: number;
  unitPrice?: number;
  note?: string;
}

export interface ScanOutDto {
  barcode: string;
  locationId: string;
  quantity: number;
  note?: string;
}

// طبق بخش ۶.۷ — انتقال
export interface InventoryTransferDto {
  productId: string;
  fromLocationId: string;
  toLocationId: string;
  quantity: number;
}

// طبق بخش ۶.۸ — ورود صوتی
export interface VoiceSessionStartDto {
  warehouseId?: string;
}

export interface VoiceSession {
  id: string;
  [key: string]: unknown;
}

export interface VoiceInputDto {
  locationBarcode: string;
  text: string;
  sessionId: string;
}

export interface VoiceSuccessResponse {
  success: true;
  [key: string]: unknown;
}

export interface VoiceNeedSelectionResponse {
  success: false;
  needSelection: true;
  message: string;
  parsed: Record<string, unknown>;
  suggestions: unknown[];
}

export type VoiceResponse = VoiceSuccessResponse | VoiceNeedSelectionResponse;

// مسیر شمارش صوتی (mobile/count)
export interface CountStartDto {
  locationBarcode: string;
}

export interface CountStartResponse {
  sessionId: string;
  countId: string;
  location: Record<string, unknown>;
}

export interface CountVoiceDto {
  text: string;
}

export interface CountVoiceResponse {
  success: boolean;
  matched: boolean;
  matchedProduct: { id: string; name: string } | null;
  item: Record<string, unknown> | null;
  explanation: {
    confidence?: number;
    goodQuantity?: number;
    badQuantity?: number;
    [key: string]: unknown;
  } | null;
}

// طبق بخش ۶.۹ — انبارگردانی
export interface CreateInventoryCountDto {
  sessionId: string;
  locationId: string;
  userId?: string;
}

export interface CreateInventoryCountItemDto {
  productId?: string;
  name: string;
  categoryId?: string;
  brandId?: string;
  vehicleModelId?: string;
  goodQuantity?: number;
  badQuantity?: number;
  note?: string;
  voiceText?: string;
}

export interface InventoryCount {
  id: string;
  sessionId: string;
  locationId: string;
  userId?: string | null;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
  finishedAt?: string | null;
  location?: { id: string; name: string; code?: string | null; warehouseId?: string | null } | null;
  items?: InventoryCountItem[];
}

export interface InventoryCountApplyResultItem {
  item?: string;
  product?: string;
  status?: string;
  oldQty?: number;
  newQty?: number;
  diff?: number;
  reservedQty?: number;
  hasReservationConflict?: boolean;
  reservationShortage?: number;
}

export interface InventoryCountItem {
  id: string;
  countId: string;
  productId?: string | null;
  name: string;
  categoryId?: string | null;
  brandId?: string | null;
  vehicleModelId?: string | null;
  goodQuantity?: number;
  badQuantity?: number;
  note?: string | null;
  voiceText?: string | null;
  product?: { id: string; name: string } | null;
}

// طبق بخش ۶.۱۰ — کاربران
export interface CreateUserDto {
  username: string;
  password: string;
  fullName: string;
  role: Role;
  /** دسترسی به فروشگاه اینترنتی — مستقل از نقش. */
  canManageSite?: boolean;
  permissions?: string[];
  isActive?: boolean;
  employeeId?: string;
}

export interface UpdateRoleDto {
  role: Role;
}

export interface UpdatePasswordDto {
  password: string;
}

// طبق بخش ۶.۱۲ — کاتالوگ قطعات
export interface PartCatalog {
  id: string;
  name: string;
  aliases?: string[] | null;
  unit?: string | null;
  createdAt?: string;
}

export interface CreatePartCatalogDto {
  name: string;
  aliases?: string[];
  unit?: string;
}

// طبق بخش ۶.۱۱ — ورود اکسل
export interface ImportPreviewRow {
  [key: string]: unknown;
}

export interface ImportUploadResponse {
  id: string;
  importId?: string;
  preview?: ImportPreviewRow[];
  [key: string]: unknown;
}

export interface ImportConfirmResponse {
  success: boolean;
  message: string;
  createdProducts: number;
  skippedFailedRows: number;
}

export interface ImportConfirmDto {
  createMissingEntities?: boolean;
}

// دسته‌بندی‌ها و تامین‌کننده‌ها (در سند صریح نیامد ولی فیلدهای productId به‌شان ارجاع داده)
export interface Category {
  id: string;
  name: string;
  code?: string;
  createdAt?: string;
  _count?: {
    products?: number;
  };
}

/** نحوهٔ تسویه با تأمین‌کننده — همان enum پرداخت فروش. */
export type SupplierPayMethod = "CASH" | "CARD" | "CHEQUE" | "CREDIT";

export interface Supplier {
  id: string;
  name: string;
  contactName?: string | null;
  phone?: string | null;
  address?: string | null;
  note?: string | null;
  /** مهلت پرداخت ما به این شرکت (روز). */
  creditDays?: number;
  preferredPayMethod?: SupplierPayMethod | null;
  bankName?: string | null;
  bankAccount?: string | null;
  iban?: string | null;
  purchaseCount?: number;
  purchaseTotal?: number;
  createdAt?: string;
}

export interface CreateSupplierInput {
  name: string;
  contactName?: string;
  phone?: string;
  address?: string;
  note?: string;
  creditDays?: number;
  preferredPayMethod?: SupplierPayMethod | null;
  bankName?: string;
  bankAccount?: string;
  iban?: string;
}

export type UpdateSupplierInput = Partial<CreateSupplierInput>;

export const SUPPLIER_PAY_METHOD_LABELS: Record<SupplierPayMethod, string> = {
  CASH: "نقد",
  CARD: "کارت / کارت‌به‌کارت",
  CHEQUE: "چک",
  CREDIT: "نسیه (حساب‌باز)",
};

// =====================================================
// افزونه: چاپ لیبل (طبق بخش الف سند افزونه)
// =====================================================

// GET /labels/location/:id و POST /labels/location/bulk
export interface LocationLabel {
  id: string;
  name: string;
  code: string;
  barcode: string;
  warehouseName: string | null;
  pathText: string;
  qrCode: string; // data:image/png;base64,...
  /** عدد درشت کنار QR روی رول قفسه */
  shortNum: string;
}

// GET /labels/product/:id و POST /labels/product/bulk
export interface ProductLabel {
  id: string;
  name: string;
  sku: string;
  brandName: string | null;
  vehicleModelName: string | null;
  barcode: string;
  qrCode: string; // data:image/png;base64,...
}

// =====================================================
// افزونه: تأیید انتخاب دستی صوت (طبق بخش ب سند افزونه)
// =====================================================

// POST /inventory/voice/confirm
export interface VoiceConfirmDto {
  productId: string;
  locationBarcode: string;
  quantity?: number; // اگر ندی، سرور ۱ در نظر می‌گیرد
  sessionId: string;
  note?: string;
}

export interface VoiceConfirmResponse {
  success: true;
  productId: string;
  location: { id: string; name: string; [k: string]: unknown } | null;
  inventory: { id: string; quantity: number; [k: string]: unknown } | null;
}

// غنی‌سازی پاسخ موفق /inventory/voice (طبق بخش ب سند افزونه)
// فیلدهای اضافی اختیاری — endpoint فعلی ممکن است همه را برنگرداند،
// UI به‌صورت defensive رندر می‌کند.
export interface VoiceSuccessData {
  success: true;
  parsed?: Record<string, unknown> | null;
  product?: { id: string; name: string; sku?: string } | null;
  quantity?: number;
  location?: { id: string; name: string } | null;
  inventory?: { id: string; quantity: number } | null;
  [key: string]: unknown;
}

export interface VoiceSuggestion {
  id: string;
  name: string;
  sku?: string;
  [key: string]: unknown;
}

// عملیات در انتظار تأیید مدیر (Stage 3 — sync/approval)
export interface PendingOperation {
  id: string;
  clientRequestId: string;
  status: string;
  type: string;
  locationBarcode: string;
  voiceText?: string | null;
  parsed?: {
    parsed?: Record<string, unknown> | null;
    suggestions?: { id: string; name: string; confidence?: number }[];
  } | null;
  quantity: number;
  unit?: string | null;
  warehouseId?: string | null;
  productId?: string | null;
  createdAt: string;
  location?: {
    id: string;
    name: string;
    code?: string | null;
    barcode?: string | null;
    path?: string | null;
    warehouse?: { id: string; name: string; code?: string } | null;
  } | null;
  product?: {
    id: string;
    name: string;
    sku?: string;
    internalBarcode?: string;
    brand?: { id: string; name: string } | null;
    barcodes?: { barcode: string; type?: string }[];
  } | null;
  worker?: { id: string; username: string; fullName?: string } | null;
}

export interface ProductCreationRequest {
  id: string;
  status: string; // PENDING | APPROVED | REJECTED
  name: string;
  brandName?: string | null;
  categoryId?: string | null;
  vehicles: string[];
  quantity: number;
  unit: string;
  notes?: string | null;
  voiceText?: string | null;
  locationBarcode?: string | null;
  reviewNote?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
  category?: { id: string; name: string } | null;
  location?: {
    id: string;
    name: string;
    path?: string | null;
    warehouse?: { id: string; name: string } | null;
  } | null;
  worker?: { id: string; username: string; fullName?: string } | null;
  reviewedBy?: { id: string; username: string; fullName?: string } | null;
  createdProduct?: { id: string; name: string; sku: string } | null;
}

export interface ApproveProductRequestDto {
  name?: string;
  brandName?: string;
  categoryId?: string;
  vehicles?: string[];
  quantity?: number;
  unit?: string;
}

// =====================================================
// فروش — فاکتور، مشتری، پرداخت، کار برداشت
// =====================================================

export type PaymentMethod = "CASH" | "CARD" | "CHEQUE" | "CREDIT";
export type InvoiceStatus = "OPEN" | "CONFIRMED" | "CANCELLED";
export type PickTaskStatus = "PENDING" | "PICKED" | "CANCELLED";

/** یک مکان با موجودی مثبت — فروش فقط از این مکان‌ها ممکن است. */
export interface StockLocation {
  locationId: string;
  locationName: string;
  locationCode: string;
  locationBarcode: string;
  locationPath: string;
  quantity: number;
  // قفسه‌اش حذف/غیرفعال شده ولی جنس رویش مانده.
  stranded?: boolean;
}

/** یک مکانِ موجودی‌دار در نتیجه‌ی جست‌وجوی زنده (شکل خروجی /products/locate). */
export interface LocateLocation {
  locationId: string;
  name: string;
  code: string;
  path: string;
  quantity: number;
  // قفسه حذف/غیرفعال شده ولی جنس رویش مانده.
  stranded?: boolean;
}

/** GET /products/locate — کالا + خلاصه‌ی موجودی و آدرس قفسه، در یک درخواست. */
/** One catalog row for the POS local search (GET /products/pos-catalog). */
export interface PosCatalogRow {
  id: string;
  name: string;
  sku: string | null;
  partNumber: string | null;
  unit: string | null;
  isActive: boolean;
  searchTokens: string[];
  barcodes: string[];
  brand: string | null;
  vehicleModel: string | null;
  salePrice?: number | null;
  /** فقط برای مدیر می‌آید — بهای خرید و قیمتِ پیشنهادیِ ۱۵٪ و قیمتِ مدیر (فروشنده نمی‌بیند). */
  purchasePrice?: number | null;
  suggestedPrice?: number | null;
  managerPrice?: number | null;
  /** فقط مسیر POS — مجموع موجودیِ فعال، برای رتبه‌بندیِ «موجودها اول» در سرچ. */
  totalStock?: number | null;
  updatedAt: string;
  deleted: boolean;
}

export interface PosCatalogPage {
  products: PosCatalogRow[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
  /** cursorِ sync بعدی (زمان سرور) — نسخه‌های قدیمی API ندارندش. */
  serverTime?: string;
}

export interface LocateResult {
  id: string;
  name: string;
  sku: string;
  unit: string | null;
  partNumber: string | null;
  salePrice: number | null;
  /** فقط برای مدیر — بهای خرید و قیمتِ پیشنهادیِ ۱۵٪ و قیمتِ مدیر (فروشنده نمی‌بیند). */
  purchasePrice?: number | null;
  suggestedPrice?: number | null;
  managerPrice?: number | null;
  brandName: string | null;
  vehicleModelName: string | null;
  totalStock: number;
  locations: LocateLocation[];
}

export interface SaleResolve {
  product: {
    id: string;
    name: string;
    sku?: string | null;
    unit?: string | null;
    salePrice?: number | null;
    minStock?: number;
  };
  stock: StockLocation[];
  /** جمعِ موجودیِ همه‌ی قفسه‌ها. */
  onHand?: number;
  /** به کسِ دیگری قول داده شده: کار برداشت، پیش‌فاکتور، یا سفارش سایت. */
  reserved?: number;
  /** `onHand − reserved`. می‌تواند منفی باشد و همان هم معنادار است. */
  available?: number;
  /** موجودیِ قابل‌فروش به حد سفارش رسیده یا پایین‌تر است. */
  belowMinStock?: boolean;
}

/** تفکیکِ رزرو — «چرا این تعداد قول داده شده». */
export interface ReservationBreakdown {
  pickTasks: {
    taskId: string;
    quantity: number;
    invoiceNumber: number | null;
    assignedTo: string | null;
    createdAt: string;
  }[];
  quotations: {
    quotationId: string;
    number: number;
    quantity: number;
    validUntil: string;
    customer: string | null;
  }[];
  onlineOrders: { orderId: string; number: number; quantity: number }[];
  workshopOrders?: {
    orderId: string;
    code: string;
    customerName: string | null;
    projectTitle: string | null;
    status: string;
    reservedQuantity: number;
  }[];
}

export interface CustomerPhone {
  /** از روی خودِ شماره تعیین می‌شود — تنها MOBILE پیامک می‌گیرد. */
  kind?: "MOBILE" | "LANDLINE" | "OTHER";
  id: string;
  phone: string;
  label?: string | null;
  isPrimary: boolean;
}

export type CustomerSegment = "RETAIL" | "WHOLESALE";

export interface CustomersHubStats {
  retailCount: number;
  retailDebt: number;
  retailDebtorCount: number;
  wholesaleCount: number;
  wholesaleDebt: number;
  wholesaleDebtorCount: number;
  wholesaleCredit: number;
  totalActiveCount: number;
}

export interface Customer {
  id: string;
  firstName: string;
  lastName?: string | null;
  fullName: string;
  /** آدرس مشتری — برای پیک و پیامک و صورتحساب. */
  address?: string | null;
  /** شماره ملی. */
  nationalId?: string | null;
  /** دسته‌ی مشتری — ارجاع به CustomerCategory. */
  categoryId?: string | null;
  category?: CustomerCategory | null;
  note?: string | null;
  smsOptOut?: boolean;
  phones: CustomerPhone[];
  /** سقف اعتبار حساب‌باز (ریال). صفر = تعیین‌نشده. */
  creditLimit?: number;
  /** مهلت پرداخت پیش‌فرض به روز. */
  creditDays?: number;
  /** نرخِ فروشِ مدت‌دار برای چکِ این مشتری، به پایه‌ی هزارم. صفر = از فروشگاه. */
  chequeRateBp?: number;
  chequeRateMode?: "FLAT" | "MONTHLY";
  clubStatus?: "NOT_ENROLLED" | "ACTIVE" | "AT_RISK" | "DORMANT";
  clubJoinedAt?: string | null;
  lastActivityAt?: string | null;
  lastFollowUpAt?: string | null;
  lastSatisfactionScore?: number | null;
  dormancyMutedUntil?: string | null;
  loyaltyPoints?: number;
  loyaltyTier?: { id: string; name: string; color: string; discountPercent: number } | null;
  createdAt?: string;
  summary?: CustomerSummary;
  invoices?: InvoiceListRow[];
  productionOrders?: ProductionOrderRow[];
  referredOrders?: ProductionOrderRow[];
}

/** دسته‌ی مشتری — چیزی که مدیر تعریف می‌کند. */
export interface CustomerCategory {
  id: string;
  name: string;
  /** رنگ badge — HEX مثل `#16a34a`. */
  color: string;
  /** ترتیب نمایش — کم‌تر اول. */
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  /** تعداد مشتری‌های این دسته — فقط در لیست مدیریت می‌آید. */
  _count?: { customers: number };
}

/** آمار خرید دوره‌ای مشتری — خروجی GET /sales/customers/:id/stats. */
export interface CustomerPurchaseStats {
  thisMonth: { total: number; count: number };
  lastMonth: { total: number; count: number };
  allTime: { total: number; count: number };
  /** میانگین مبلغ هر فاکتور تأییدشده. */
  averageInvoice: number;
}

/**
 * خلاصه‌ی حساب مشتری.
 *
 * `totalDue` از دفتر حساب می‌آید (مانده‌ی اول دوره و برگشتی را هم می‌بیند)، ولی
 * تفکیک جاری/سررسید/معوق از سررسیدِ فاکتورهاست. این دو نباید قاطی شوند.
 */
export interface CustomerSummary {
  totalPurchased: number;
  /** مانده‌ی واقعی. مثبت یعنی بدهکار. */
  totalDue: number;
  /** هنوز مهلت دارد. */
  current: number;
  dueToday: number;
  /** معوقِ خالص — بعد از کسرِ اعتبارِ حساب از فاکتورهای گذشته‌سررسید. */
  overdue: number;
  /**
   * اعتبارِ آزادِ حساب — مرجوعیِ «کسر از حساب» و پیش‌پرداخت‌هایی که روی هیچ
   * فاکتوری ننشسته. جمعِ سطل‌ها + این عدد = مانده‌ی واقعی.
   */
  accountCredit: number;
  /** چکِ دریافت‌شده‌ای که هنوز وصول نشده. */
  chequesInHandCount: number;
}

/** یک ردیف گردش حساب. */
export type LedgerEntryType =
  | "OPENING"
  | "INVOICE"
  | "RECEIPT"
  | "INVOICE_CANCELLED"
  | "RETURN"
  | "CORRECTION"
  | "CHEQUE_BOUNCED"
  | "CHEQUE_CASHED"
  | "FINANCE_CHARGE"
  | "ADJUSTMENT"
  | "PAYOUT"
  | "PAYMENT_REVERSED"
  | "RECOMPOSE";

/**
 * یک رویدادِ «سرگذشت فاکتور» — فاکتور، مرجوعی، اصلاحیه، دریافت و…
 *
 * همه‌چیز از دفتر می‌آید؛ همان چیزی که ماندهٔ مشتری هم از آن ساخته می‌شود.
 */
export interface InvoiceStoryEvent {
  id: string;
  kind: LedgerEntryType;
  /** مثبت = بدهی زیاد شده، منفی = کم شده. */
  amount: number;
  at: string;
  /** شمارهٔ سندِ پشتِ این رویداد (رسید/مرجوعی/اصلاحیه/پرداخت). */
  docNumber?: number | null;
  method?: string | null;
  note?: string | null;
}

/** پرداختی که بابتِ همین فاکتور گرفته شده (تخصیصِ یک رسید به این فاکتور). */
export interface InvoiceStoryPayment {
  id: string;
  amount: number;
  at: string;
  receiptNumber: number;
  methods: PaymentMethod[];
}

/** پولِ نقد/کارتیِ سرِ فروش — روی حساب مشتری ننشسته. */
export interface InvoiceStorySalePayment {
  id: string;
  amount: number;
  method: PaymentMethod;
  at: string;
}

/** پاسخِ «سرگذشت این فاکتور» — خوراکِ نوارِ پایینِ فهرستِ فاکتورها. */
export interface InvoiceStory {
  invoice: {
    id: string;
    number: number;
    status: InvoiceStatus;
    createdAt: string;
    customerId?: string | null;
    dueAmount: number;
  };
  events: InvoiceStoryEvent[];
  /** پرداخت‌های روی همین فاکتور، با شمارهٔ رسید و تاریخ. */
  payments: InvoiceStoryPayment[];
  /** پولِ نقد/کارتیِ سرِ فروش. */
  salePayments: InvoiceStorySalePayment[];
  /** مرجوعی‌های نقد/کارت که دفتر ندیده‌اند؛ روی مانده اثری ندارند. */
  offAccountRefunds: {
    id: string;
    number: number;
    amount: number;
    method: PaymentMethod;
    at: string;
  }[];
  /** ماندهٔ فعلیِ همین فاکتور — همان عددِ ستون «مانده». */
  due: number;
}

export interface LedgerEntry {
  id: string;
  type: LedgerEntryType;
  /** مثبت = بدهی زیاد شده، منفی = کم شده. */
  amount: number;
  note?: string | null;
  createdAt: string;
  invoice?: { id: string; number: number } | null;
  receipt?: { id: string; number: number } | null;
  /** سندِ پرداخت به مشتری — فقط برای ردیف‌های PAYOUT. */
  payout?: { id: string; number: number } | null;
  user?: { id: string; fullName: string } | null;
}

/** یک ردیف صورتحساب — بدهکار/بستانکار جدا + مانده‌ی متحرک از سمت سرور. */
export interface LedgerEntryRow extends LedgerEntry {
  debit: number;
  credit: number;
  balance: number;
}

/** خلاصه‌ی بازه‌ی صورتحساب. */
export interface StatementSummary {
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
}

export interface StatementResponse {
  rows: {
    data: LedgerEntryRow[];
    meta: { total: number; page: number; limit: number; lastPage: number };
  };
  summary: StatementSummary;
}

/** مشخصات مغازه — سربرگ همه‌ی برگه‌های چاپی. */
export interface ShopSettings {
  name: string;
  phone: string;
  address: string;
  cardNumber: string;
  cardHolder: string;
  footer: string;
  /** پیش‌فرضِ نرخِ فروشِ مدت‌دار، به پایه‌ی هزارم. ۲۵۰ = ۲.۵٪ */
  chequeRateBp: number;
  chequeRateMode: "FLAT" | "MONTHLY";
  /**
   * معنیِ عددهای پولِ داخل دیتابیس. یک واقعیت است، نه ترجیح نمایشی —
   * عوض‌کردنش هیچ ردیفی را بازنویسی نمی‌کند ولی معنیِ همه را عوض می‌کند.
   */
  storedUnit: CurrencyUnit;
  /** واحدِ نمایش در پنل و صندوق. */
  panelUnit: CurrencyUnit;
  /** واحدِ نمایش در سایت عمومی. */
  siteUnit: CurrencyUnit;
  /** واترمارک روی عکس‌های سایت */
  watermarkEnabled?: boolean;
  /** متن واترمارک؛ خالی = نام مغازه */
  watermarkText?: string;
  /** شفافیت ۰–۱۰۰ */
  watermarkOpacity?: number;
  watermarkPosition?: "bottom-right" | "bottom-left" | "center";
  /** وقتی عکس + لیبل + موجودی آماده شد، صفحهٔ سایت خودکار روشن شود؟ */
  autoPublishOnline?: boolean;
  /** گیرندگان اعلان کسری؛ خالی یعنی رفتار قدیمیِ env/نقش‌ها. */
  shortageNotificationUserIds?: string[];
}

/** گزینهٔ سبکِ گیرندهٔ اعلان — بدون داده‌های حساسِ کاربر. */
export interface StaffOption {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  avatarAssetId?: string | null;
}

/** واحد پول. رابطه ثابت است: ۱ تومان = ۱۰ ریال. */
export type CurrencyUnit = "RIAL" | "TOMAN";

/** یک مشتریِ دارای حساب باز، با تفکیک سنیِ بدهی‌اش. */
export interface Debtor {
  id: string;
  fullName: string;
  phone: string | null;
  creditLimit: number;
  creditDays: number;
  totalDue: number;
  /** null یعنی سقف اعتباری تعیین نشده. */
  available: number | null;
  current: number;
  dueToday: number;
  overdue: number;
  nextDueDate: string | null;
}

export interface ReceivablesSummary {
  customerCount: number;
  totalDue: number;
  current: number;
  dueToday: number;
  overdue: number;
  /** مجموع اعتبار حساب‌ها در سراسر بدهکاران. */
  accountCredit: number;
}

/** اعلان‌ها — عمداً کم و مشخص، فقط چیزهایی که کسی رویشان عمل می‌کند. */
export interface Alerts {
  overdue: {
    customerCount: number;
    amount: number;
    top: { id: string; fullName: string; amount: number }[];
  };
  cheques: {
    count: number;
    withinDays: number;
    items: { id: string; number: string; dueDate: string }[];
  };
}

/** نتیجه‌ی بررسی سقف اعتبار. هشدار است، نه مانع. */
export interface CreditCheck {
  limit: number;
  currentDebt: number;
  projected: number;
  /** null یعنی سقفی تعیین نشده. */
  available: number | null;
  exceeded: boolean;
  exceededBy: number;
}

export interface ChequeInput {
  number: string;
  bankName?: string;
  branch?: string;
  holderName?: string;
  /** ISO — تبدیل شمسی سمت کلاینت انجام می‌شود */
  dueDate: string;

  /*
   * تفاوتِ فروشِ مدت‌دار.
   *
   * قرارداد با سرور: `amount` سطرِ پرداخت **پایه** است (چقدر از صورتحساب/بدهی را
   * می‌پوشاند). سود جدا می‌رود و مبلغی که روی کاغذِ چک نوشته می‌شود پایه + سود
   * است. نفرستادنِ `rateBp` یعنی «بدونِ سود» — سرور هیچ پیش‌فرضی از روی مشتری
   * برنمی‌دارد.
   */
  /** نرخ به پایه‌ی هزارم. ۲۵۰ = ۲.۵٪ */
  rateBp?: number;
  months?: number;
  rateMode?: "FLAT" | "MONTHLY";
  /** مبلغِ دستیِ سود، وقتی فروشنده گردش کرده. نیامدنش یعنی از نرخ حساب شود. */
  charge?: number;
}

export interface PaymentInput {
  method: PaymentMethod;
  amount: number;
  note?: string;
  /** انتخاب دستی حساب خزانه (override نگاشت روش پرداخت). */
  treasuryAccountId?: string;
  cheque?: ChequeInput;
}

export interface InvoiceLineInput {
  productId: string;
  /** نبودنش یعنی کالا هنوز در سیستم ثبت نشده؛ سرور مکان سیستمی را انتخاب می‌کند. */
  locationId?: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  /** توضیحِ همین قلم — روی برگه‌ی فاکتور زیرِ نامِ کالا چاپ می‌شود. */
  lineNote?: string;
}

export interface CreateInvoiceDto {
  idempotencyKey: string;
  warehouseId: string;
  customerId?: string | null;
  customer?: { firstName: string; lastName?: string; phone?: string } | null;
  discount?: number;
  note?: string;
  /** سررسید بخش حساب‌باز (ISO). نفرستادنش = مهلت پیش‌فرضِ همین مشتری. */
  dueDate?: string;
  lines: InvoiceLineInput[];
  payments?: PaymentInput[];
  /**
   * حساب بازِ مالکِ این فاکتور. اگر پر باشد فاکتور OPEN (جاری) ثبت می‌شود،
   * پرداختی نمی‌پذیرد، و مشتری باید همان مشتریِ حساب باشد. تا تسویه نهایی
   * نمی‌شود.
   */
  accountId?: string;
}

/** یک ردیفِ فاکتورِ حساب باز — با تاریخِ دقیقِ همان قلم. */
export interface OpenAccountLine {
  id: string;
  /** همان شناسه‌ای که مرجوعی و اصلاحیه رویش قفل می‌شوند. */
  saleLogId: string;
  invoiceId: string;
  invoiceNumber: number;
  productId: string;
  productName: string;
  unit: string | null;
  /** آنچه در آن نوبت برداشته شد — دست‌نخورده می‌ماند. */
  quantity: number;
  returnedQuantity: number;
  correctedQuantity: number;
  /** آنچه واقعاً روی حساب مانده: برداشته + اصلاح − مرجوعی. */
  effectiveQuantity: number;
  /** قیمتِ فعلی (آخرین اصلاحیه، وگرنه قیمتِ فروش). */
  unitPrice: number;
  originalUnitPrice: number;
  discount: number;
  createdAt: string;
}

/** یک نوبتِ خرید (فاکتورِ OPEN) داخل حساب باز. */
export interface OpenAccountInvoice {
  id: string;
  number: number;
  /** ناخالص — آنچه در این نوبت برداشته شد. */
  total: number;
  /** خالص، پس از مرجوعی و اصلاحیه‌ی پیش از تسویه. */
  netTotal: number;
  discount: number;
  note: string | null;
  createdAt: string;
  lines: OpenAccountLine[];
}

/**
 * مشتری با مانده‌ی غیرصفر — بدهکار یا طلبکار.
 *
 * خوراکِ «حساب باز» صندوق و فیلترِ «حساب‌بازها» در پنل مشتری: مانده از خودِ
 * دفتر می‌آید، پس نسیه‌های معمولی هم که «حسابِ کلی» ندارند اینجا دیده می‌شوند.
 */
export interface CustomerBalanceRow {
  id: string;
  fullName: string;
  phone: string | null;
  creditLimit?: number | null;
  creditDays?: number | null;
  /** مثبت = بدهکار (به ما بدهکار است)، منفی = طلبکار (ما به او بدهکاریم). */
  balance: number;
  kind: "debtor" | "creditor";
  /** تفکیک سنی — فقط برای بدهکار معنا دارد؛ بعد از کسرِ اعتبارِ حساب. */
  current: number;
  dueToday: number;
  overdue: number;
  /** اعتبارِ حساب — بستانکاری که روی فاکتور ننشسته (مرجوعی/پیش‌پرداخت). */
  accountCredit?: number;
  /** نزدیک‌ترین سررسیدِ باز (بدهکارها). */
  nextDueDate: string | null;
  /** مانده‌ی سقف اعتبار — سقفِ تعیین‌نشده null است. */
  available?: number | null;
  /** تعداد فاکتورهای مانده‌دار — همان «۲ نوبت» که صندوق نشان می‌دهد. */
  invoiceCount: number;
}

/** ردیفِ فهرستِ حساب‌های باز — صندوق و گزارش. */
export interface OpenAccountSummary {
  id: string;
  number: number;
  customerId: string;
  customerName: string;
  phone: string | null;
  status: "OPEN" | "SETTLED" | "CANCELLED";
  total: number;
  invoiceCount: number;
  firstVisit: string | null;
  lastVisit: string | null;
  createdAt: string;
}

/** پرونده‌ی کاملِ یک حساب باز — فاکتورهای باز با ردیف‌هایشان. */
export interface OpenAccountDetail {
  id: string;
  number: number;
  customerId: string;
  customerName: string;
  phone: string | null;
  status: "OPEN" | "SETTLED" | "CANCELLED";
  note: string | null;
  settledAt: string | null;
  createdAt: string;
  /** آنچه مشتری باید بدهد — پس از مرجوعی و اصلاحیه. */
  total: number;
  /** آنچه برداشته شده بود، پیش از اسنادِ جبرانی. */
  grossTotal: number;
  invoiceCount: number;
  invoices: OpenAccountInvoice[];
}

/** یک قلم روی برگه‌ی تجمیعیِ حساب. */
export interface OpenAccountSheetLine {
  id: string;
  productName: string;
  sku: string | null;
  unit: string | null;
  quantity: number;
  returnedQuantity: number;
  correctedQuantity: number;
  effectiveQuantity: number;
  unitPrice: number;
  discount: number;
  lineTotal: number;
}

/**
 * برگه‌ی تجمیعیِ کلِ حساب باز — «فاکتور کلی»ی که مشتری سرِ تسویه می‌برد.
 * برخلافِ پرونده، نوبت‌های تسویه‌شده را هم دارد.
 */
export interface OpenAccountSheet {
  id: string;
  number: number;
  status: "OPEN" | "SETTLED" | "CANCELLED";
  note: string | null;
  settledAt: string | null;
  createdAt: string;
  customerName: string;
  phone: string | null;
  visits: {
    id: string;
    number: number;
    createdAt: string;
    discount: number;
    note: string | null;
    gross: number;
    net: number;
    lines: OpenAccountSheetLine[];
  }[];
  returns: {
    id: string;
    number: number;
    createdAt: string;
    refundAmount: number;
    reason: string;
    lines: {
      id: string;
      productName: string;
      unit: string | null;
      quantity: number;
      unitRefund: number;
      lineRefund: number;
    }[];
  }[];
  corrections: {
    id: string;
    number: number;
    createdAt: string;
    amountAdjust: number;
    reason: string;
  }[];
  payments: {
    receiptNumber: number;
    createdAt: string;
    method: PaymentMethod;
    amount: number;
    cheque: { number: string; bankName: string | null; dueDate: string } | null;
  }[];
  totals: {
    gross: number;
    returns: number;
    corrections: number;
    net: number;
    paid: number;
    remaining: number;
  };
}

// =====================================================
// صورت‌حساب کاملِ مشتری — همه‌ی کالاها و همه‌ی پرداخت‌ها
// =====================================================

/** یک قلمِ خرید روی صورت‌حساب. */
export interface FullStatementLine {
  id: string;
  productName: string;
  sku: string | null;
  unit: string | null;
  /** آنچه آن روز برداشت — دست‌نخورده. */
  quantity: number;
  returnedQuantity: number;
  correctedQuantity: number;
  effectiveQuantity: number;
  unitPrice: number;
  originalUnitPrice: number;
  discount: number;
  lineTotal: number;
}

/** یک سطر پرداخت (سرِ خرید یا در رسید). */
export interface FullStatementPaymentRow {
  id: string;
  method: PaymentMethod;
  amount: number;
  cheque: {
    number: string;
    bankName: string | null;
    dueDate: string;
    status: string;
  } | null;
}

export interface FullStatementPurchase {
  id: string;
  number: number;
  createdAt: string;
  /** OPEN یعنی روی حساب باز و هنوز تسویه‌نشده. */
  status: InvoiceStatus;
  dueDate: string | null;
  discount: number;
  note: string | null;
  total: number;
  netTotal: number;
  dueAmount: number;
  lines: FullStatementLine[];
  /** پولی که همان لحظه‌ی خرید داده. */
  payments: FullStatementPaymentRow[];
  returns: {
    id: string;
    number: number;
    createdAt: string;
    refundMethod: PaymentMethod;
    refundAmount: number;
    reason: string;
    lines: {
      id: string;
      productName: string;
      unit: string | null;
      quantity: number;
      unitRefund: number;
      lineRefund: number;
    }[];
  }[];
  corrections: {
    id: string;
    number: number;
    createdAt: string;
    amountAdjust: number;
    reason: string;
  }[];
}

export interface CustomerFullStatement {
  customer: {
    id: string;
    fullName: string;
    phones: string[];
    address: string | null;
    creditDays: number;
    creditLimit: number;
  };
  range: { startDate: string | null; endDate: string | null };
  purchases: FullStatementPurchase[];
  /** پولی که بعداً بابت بدهی آورده. */
  payments: {
    id: string;
    number: number;
    createdAt: string;
    amount: number;
    note: string | null;
    rows: FullStatementPaymentRow[];
    appliedTo: { invoiceNumber: number | null; amount: number }[];
  }[];
  totals: {
    purchasedGross: number;
    purchasedNet: number;
    returned: number;
    corrections: number;
    paidAtSale: number;
    paidLater: number;
    paidTotal: number;
    openingBalance: number;
    closingBalance: number;
  };
}

export interface Invoice {
  allocations?: { id: string; amount: number; receipt: { id: string; number: number } }[];
  id: string;
  number: number;
  subtotal: number;
  discount: number;
  /** تفاوتِ فروشِ مدت‌دار (سودِ چک) روی این فاکتور. */
  financeCharge?: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  profit?: number | null;
  status: InvoiceStatus;
  note?: string | null;
  cancelReason?: string | null;
  /** فقط در فهرست پر می‌شود: آیا این فاکتور دستِ‌کم یک مرجوعی خورده است. */
  hasReturns?: boolean;
  createdAt: string;
  customer?: Customer | null;
  warehouse?: { id: string; name: string; code: string };
  user?: { id: string; fullName: string } | null;
  payments: {
    id: string;
    method: PaymentMethod;
    amount: number;
    note?: string | null;
    cheque?: {
      number: string;
      bankName?: string | null;
      dueDate: string;
    } | null;
  }[];
  lines: {
    id: string;
    quantity: number;
    unitPrice?: number | null;
    /**
     * تخفیف همین ردیف به ریال.
     * برای فاکتورهای پیش از افزوده‌شدن این ستون null است — در آن حالت فقط
     * سرجمعِ تخفیف‌های ردیفی از اختلاف جمع ردیف‌ها با subtotal قابل استخراج است.
     */
    lineDiscount?: number | null;
    /** توضیحِ دستیِ فروشنده روی همین قلم — زیرِ نامِ کالا چاپ می‌شود. */
    lineNote?: string | null;
    product: {
      id: string;
      name: string;
      sku?: string | null;
      unit?: string | null;
    };
    location: { id: string; name: string; code: string; path: string };
    /*
     * وضعیتِ «الان»ِ قلم — خوراکِ برگه‌ی چاپ. سرور برای برگه‌ی نهایی می‌فرستد:
     * تعدادِ خالص، آخرین قیمتِ تصحیح‌شده، سهمِ تخفیفِ باقی‌مانده و قیمتِ مؤثرِ
     * هر واحد. ردیفی که کاملاً برگشته با مانده‌ی صفر می‌آید و برگه آن را
     * چاپ نمی‌کند — سابقه در سیستم کامل می‌ماند، روی کاغذ نمی‌آید.
     */
    netQuantity?: number;
    currentUnitPrice?: number;
    netLineDiscount?: number;
    effectiveUnitPrice?: number;
  }[];
  /** جمعِ وجهِ برگشتیِ همه‌ی مرجوعی‌های این فاکتور. */
  refundTotal?: number;
}

/** برگشت از یک فاکتورِ قبلی، داخلِ سبدِ خالص (تعویض). */
export interface NetReturnGroupDto {
  /** فاکتورِ قبلیِ همین مشتری که کالا از آن برمی‌گردد. */
  invoiceId: string;
  lines: { saleLogId: string; quantity: number; restock?: boolean }[];
}

/**
 * سبدِ خالص — «جنسِ قبلی پس داده می‌شود + جنسِ نو برده می‌شود» در یک
 * درخواستِ اتمیک. سرور همه را در یک تراکنش ثبت می‌کند: فاکتورِ فروشِ نو +
 * سند(های) مرجوعیِ ردیف‌هایِ برگشتی — یا همه یا هیچ‌کدام.
 */
export interface CreateNetSaleDto {
  idempotencyKey: string;
  warehouseId: string;
  /** اجباری: برگشت فقط برای فاکتورهایِ قبلیِ همین مشتری معنا دارد. */
  customerId: string;
  /** وجهِ برگشتی — در این نسخه فقط نقد/کارت. */
  refundMethod: PaymentMethod;
  /** دلیلِ مرجوعی — اجباری، روی هر سندِ مرجوعی می‌نشیند. */
  reason: string;
  note?: string;
  dueDate?: string;
  discount?: number;
  /** مرجوعی از چند فاکتورِ قبلیِ همین مشتری. */
  returns: NetReturnGroupDto[];
  /** ردیف‌هایِ فروشِ نو. */
  lines: InvoiceLineInput[];
  payments?: PaymentInput[];
}

/** پاسخِ یک سبدِ خالصِ ثبت‌شده — فاکتورِ نو + مرجوعی‌هایِ همراهش. */
export interface NetSaleResult {
  invoice: Invoice;
  returns: SaleReturn[];
}

export interface InvoiceListRow {
  id: string;
  number: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  /** سررسید بخش حساب‌باز. null یعنی فاکتور نسیه‌ای نداشته. */
  dueDate?: string | null;
  status: InvoiceStatus;
  createdAt: string;
}

/** بدنه‌ی خطای ۴۰۹ کمبود موجودی — شماره‌ی ردیف را می‌دهد تا همان ردیف قرمز شود. */
export interface InsufficientStockError {
  error: "INSUFFICIENT_STOCK";
  lineIndex: number;
  productId: string;
  locationId: string;
  requested: number;
  available: number;
  message: string;
}

export interface PickTask {
  id: string;
  quantity: number;
  status: PickTaskStatus;
  note?: string | null;
  createdAt: string;
  product: {
    id: string;
    name: string;
    sku?: string | null;
    unit?: string | null;
  };
  location: {
    id: string;
    name: string;
    code: string;
    barcode: string;
    path: string;
  };
  requestedBy?: { id: string; fullName: string } | null;
  pickedBy?: { id: string; fullName: string } | null;
}

// =====================================================
// کارِ کارگر (WorkTask) — فقط تابلوی کار و پیشرفت؛ هیچ ربطی به موجودی ندارد
// =====================================================

export type WorkTaskStatus =
  "PENDING" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
export type WorkTaskItemStatus = "PENDING" | "DONE";

/** یک قلمِ کارِ کارگر — کالا + قفسه + تعداد + وضعیت تیک. */
export interface WorkTaskItem {
  id: string;
  taskId: string;
  status: WorkTaskItemStatus;
  productId: string;
  locationId?: string | null;
  quantity: number;
  doneById?: string | null;
  doneAt?: string | null;
  product?: {
    id: string;
    name: string;
    sku?: string | null;
    unit?: string | null;
    internalBarcode?: string | null;
  } | null;
  location?: {
    id: string;
    name: string;
    code: string;
    barcode: string;
    path: string;
  } | null;
  doneBy?: { id: string; fullName: string } | null;
}

/**
 * کارِ کارگر — POS می‌فرستد، کارگر تیک می‌زند، مدیر پیشرفت را زنده می‌بیند.
 * پیشرفت هرگز ذخیره نمی‌شود؛ `doneItems/totalItems` مشتق از آیتم‌هاست.
 */
export interface WorkTask {
  id: string;
  status: WorkTaskStatus;
  kind?: "PICK" | "PUTAWAY";
  priority?: "NORMAL" | "URGENT";
  ageHours?: number;
  warehouseId: string;
  invoiceId?: string | null;
  quotationId?: string | null;
  purchaseId?: string | null;
  assignedToId?: string | null;
  note?: string | null;
  cancelReason?: string | null;
  createdAt: string;
  updatedAt: string;
  doneItems: number;
  totalItems: number;
  invoice?: { number: number } | null;
  quotation?: { number: number } | null;
  purchase?: { number: number } | null;
  requestedBy?: { id: string; fullName: string } | null;
  assignedTo?: { id: string; fullName: string } | null;
  /** گیرنده‌های چندنفره — خالی = استخر عمومی یا تک‌نفرهٔ قدیم. */
  assignees?: { id: string; fullName: string }[];
  /** فقط در جزئیات (GET /work-tasks/:id) می‌آید. */
  items?: WorkTaskItem[];
}

/** یک تیکِ آفلاین که گوشیِ کارگر با sync می‌فرستد. */
export interface WorkTaskSyncMutation {
  clientMutationId: string;
  taskId: string;
  itemId: string;
}

export interface WorkTaskSyncResult {
  clientMutationId: string;
  taskId: string;
  itemId: string;
  status:
    | "OK"
    | "ALREADY_DONE"
    | "TASK_CANCELLED"
    | "TASK_NOT_VISIBLE"
    | "ITEM_NOT_FOUND";
}

// =====================================================
// گزارش‌ها — دقیقاً مطابق آنچه سرور برمی‌گرداند
// =====================================================

export interface ReportMeta {
  total: number;
  page: number;
  limit: number;
  lastPage: number;
}

export interface PeriodicSalesReport {
  summary: {
    /** فروشِ ناخالص (پیش از کسرِ مرجوعی). */
    totalAmount: number;
    /** برگشت از فروش در همین بازه. */
    returnsAmount: number;
    returnCount: number;
    /** فروشِ خالص = ناخالص − مرجوعی. */
    netAmount: number;
    invoiceCount: number;
    averageInvoiceAmount: number;
    /** سهمِ تفاوتِ فروشِ مدت‌دار (سودِ چک) از همین فروش. */
    financeCharge: number;
    /** فروشِ خودِ کالا — بدونِ سودِ مدت. */
    goodsAmount: number;
  };
  /** تاریخ ISO است؛ برچسب شمسی سمت کلاینت ساخته می‌شود. */
  chartData: { date: string; amount: number; count: number }[];
  invoices: {
    data: {
      id: string;
      number: number;
      createdAt: string;
      customerName: string | null;
      sellerName: string | null;
      amount: number;
      itemCount: number;
    }[];
    meta: ReportMeta;
  };
}

export interface PeriodicProfitReport {
  summary: {
    totalRevenue: number;
    /** فروشِ خودِ کالا — پایه‌ی حاشیه. */
    goodsRevenue: number;
    /** تفاوتِ فروشِ مدت‌دار؛ هزینه‌ی خرید ندارد، پس تماماً سود است. */
    financeCharge: number;
    totalCost: number;
    /** حاشیه‌ی کالا. */
    grossProfit: number;
    /** درصدِ حاشیه روی فروشِ کالا، نه روی کلِ فاکتور. */
    profitMarginPercent: number;
    /** سودِ کل = حاشیه‌ی کالا + سودِ مدت. */
    totalProfit: number;
  };
  /** بهای تفکیکی از آخرین قیمت خرید می‌آید، نه قیمت لحظه‌ی فروش. */
  costIsApproximate: boolean;
  items: {
    data: {
      productId: string;
      productName: string;
      sku: string;
      quantitySold: number;
      totalRevenue: number;
      totalCost: number;
      profit: number;
      marginPercent: number;
    }[];
    meta: ReportMeta;
  };
}

/**
 * گزارش بدهکاران — حالا از همان دفتری می‌آید که صفحه‌ی مشتری از آن می‌خواند،
 * پس دو صفحه هیچ‌وقت دو عدد نشان نمی‌دهند.
 */
export interface DebtorsReport {
  summary: {
    totalDebtors: number;
    totalCreditBalance: number;
    current: number;
    dueToday: number;
    overdue: number;
    /** مجموع اعتبار حساب‌ها (مرجوعی/پیش‌پرداختِ روی فاکتور ننشسته). */
    accountCredit?: number;
  };
  debtors: {
    data: {
      customerId: string;
      customerName: string;
      phone: string | null;
      creditBalance: number;
      current: number;
      dueToday: number;
      overdue: number;
      nextDueDate: string | null;
      creditLimit: number;
    }[];
    meta: ReportMeta;
  };
}

/**
 * یک چک در پرونده‌ی مشتری — با مسیرِ مالیش: چک یا با فاکتور گرفته شده (SALE)
 * یا بابتِ تسویه‌ی بدهی آمده (RECEIPT). مبلغ از مسیر می‌آید، نه از خودِ چک.
 */
export interface CustomerChequeRow {
  id: string;
  number: string;
  bankName: string | null;
  dueDate: string;
  status: "IN_HAND" | "DEPOSITED" | "CASHED" | "BOUNCED";
  settledAt: string | null;
  amount: number;
  source: "SALE" | "RECEIPT";
  docNumber: number | null;
}

export interface ChequesReport {
  summary: { totalCount: number; totalAmount: number };
  cheques: {
    data: {
      id: string;
      number: string;
      bankName: string | null;
      holderName: string | null;
      amount: number;
      dueDate: string;
      status: string;
      invoiceNumber: number;
    }[];
    meta: ReportMeta;
  };
}

export interface ProductPerformanceReport {
  products: {
    data: {
      productId: string;
      productName: string;
      sku: string;
      currentStock: number;
      quantitySold: number;
      totalSalesAmount: number;
      lastSoldAt: string | null;
    }[];
    meta: ReportMeta;
  };
}

export interface LowStockReport {
  summary: { totalLowStockItems: number };
  items: {
    data: {
      productId: string;
      productName: string;
      sku: string;
      currentStock: number;
      minStock: number;
      shortage: number;
    }[];
    meta: ReportMeta;
  };
}

/** یک قالب پیامک. متنش را مدیر می‌تواند عوض کند. */
export interface SmsTemplate {
  id: string;
  /** کلیدِ قرارداد — کد با آن ارجاع می‌دهد و هرگز قابل تغییر نیست. */
  key: string;
  title: string;
  body: string;
  isActive: boolean;
  /** متغیرهای مجازِ همین قالب — از تعریف قالب در بک‌اند می‌آید، نه از دیتابیس. */
  vars?: string[];
  /** متنِ پیش‌فرضِ تعریف قالب — برای دکمه‌ی «بازنشانی به متن اصلی». */
  defaultBody?: string;
}

/** متنِ نهایی پیش از ارسال — همان چیزی که مشتری می‌بیند. */
export interface SmsPreview {
  body: string;
  /** شماره‌ی موبایلی که پیامک به آن می‌رود. null یعنی مشتری موبایل ندارد. */
  phone: string | null;
  templateTitle: string;
  isActive: boolean;
  optedOut: boolean;
  /** متغیرهایی که مقدار نگرفتند و در متن خام مانده‌اند. */
  missingVars: string[];
}

export interface SmsMessage {
  id: string;
  customerId: string | null;
  phone: string;
  body: string;
  status: "QUEUED" | "SENT" | "FAILED" | "CANCELLED";
  provider: string | null;
  error: string | null;
  sentAt: string | null;
  createdAt: string;
  template?: { key: string; title: string } | null;
}

/** کسری محصول — تقاضایی که جواب نگرفت. سیگنالِ خرید، نه اصلاحِ موجودی. */
export interface ProductShortage {
  id: string;
  productId: string | null;
  productName: string;
  quantity: number;
  customerId: string | null;
  warehouseId: string;
  userId: string | null;
  note: string | null;
  status: "OPEN" | "ORDERED" | "DISMISSED";
  resolvedAt: string | null;
  createdAt: string;
  product?: { id: string; name: string; sku: string } | null;
  customer?: { id: string; firstName: string; lastName: string | null } | null;
  user?: { id: string; fullName: string | null; username: string } | null;
  /** چند بارِ باز برای همین کالا ثبت شده — عددی که تصمیمِ خرید را می‌سازد. */
  timesRequested: number;
  /** کسری تولید به سفارش کارگاه وصل است؛ کسری دستی null دارد. */
  source?: "WORKSHOP" | "MANUAL";
  sourceOrderId?: string | null;
  sourceOrderCode?: string | null;
  sourceOrderTitle?: string | null;
}

export interface CreateShortageInput {
  productId?: string;
  productName: string;
  quantity?: number;
  customerId?: string;
  warehouseId: string;
  note?: string;
}

/** کالاهایی که قیمتِ خریدشان از قیمتِ فروششان بیشتر است — نشانه‌ی تومان/ریال. */
export interface SuspiciousPricesReport {
  summary: { totalSuspicious: number };
  items: {
    data: {
      productId: string;
      productName: string;
      sku: string;
      purchasePrice: number;
      salePrice: number;
      /** خرید تقسیم بر فروش. حدودِ ۱۰ یعنی اشتباهِ واحد پول. */
      ratio: number;
    }[];
    meta: ReportMeta;
  };
}

export interface SellerPerformanceReport {
  sellers: {
    data: {
      sellerId: string;
      sellerName: string;
      totalInvoices: number;
      totalSalesAmount: number;
      totalProfit: number;
      averageInvoiceAmount: number;
      cancelledInvoicesCount: number;
      /** مرجوعیِ فروشِ همین فروشنده در این بازه. */
      returnsAmount: number;
      returnsCount: number;
    }[];
    meta: ReportMeta;
  };
}

/** سهم هر دسته‌ی مشتری از فروش — خروجی GET /reports/sales-by-category. */
export interface SalesByCategoryReport {
  summary: {
    /** فروشِ کلِ تأییدشده در بازه (ریال). */
    totalSales: number;
    /** فروشِ مشتری‌هایی که دسته دارند. */
    categorizedSales: number;
    /** فروشِ مشتری‌های بی‌دسته (سطل «بدون دسته»). */
    uncategorizedSales: number;
    /** تعداد دسته‌هایِ دارای فروش در این بازه. */
    categoryCount: number;
    topCategory: { name: string; amount: number } | null;
  };
  categories: {
    /** null یعنی سطل «بدون دسته». */
    categoryId: string | null;
    categoryName: string;
    color: string;
    totalAmount: number;
    totalProfit: number;
    invoiceCount: number;
    /** سهم از کل فروش بازه — جمع روی ۱۰۰ می‌شود. */
    sharePercent: number;
    averageInvoiceAmount: number;
  }[];
}

// =====================================================
// دریافت وجه، پیش‌فاکتور، بک‌آپ
// =====================================================

export interface ReceiptAllocation {
  dueAfter?: number | null;
  id: string;
  amount: number;
  invoice: { id: string; number: number; total: number };
}

/** یک سطر پرداختِ رسید — تسویه‌ی ترکیبی (نقد+کارت+چک) در یک رسید. */
export interface ReceiptPayment {
  id: string;
  method: PaymentMethod;
  amount: number;
  note?: string | null;
  cheque?: {
    number: string;
    bankName?: string | null;
    dueDate: string;
    status: string;
  } | null;
}

export interface Receipt {
  id: string;
  number: number;
  customerId?: string | null;
  employeeId?: string | null;
  receiptKind: "CUSTOMER" | "EMPLOYEE";
  direction: "IN" | "OUT";
  reason?: string | null;
  amount: number;
  method: PaymentMethod;
  note?: string | null;
  createdAt: string;
  customerName: string;
  customer?: { id: string; firstName: string; lastName?: string | null } | null;
  employee?: EmployeeRow | null;
  user?: { fullName: string } | null;
  payments?: ReceiptPayment[];
  allocations?: ReceiptAllocation[];
}

export interface CreateReceiptDto {
  targetInvoiceId?: string;
  idempotencyKey?: string;
  customerId?: string;
  employeeId?: string;
  receiptKind?: "CUSTOMER" | "EMPLOYEE";
  direction?: "IN" | "OUT";
  reason?: string;
  note?: string;
  allowOverpayment?: boolean;
  payments: {
    method: PaymentMethod;
    amount: number;
    note?: string;
    treasuryAccountId?: string;
    cheque?: ChequeInput;
  }[];
  amount?: number;
  method?: PaymentMethod;
  cheque?: ChequeInput;
}

// =====================================================
// پرداخت به مشتری بستانکار (تسویه بستانکاری)
// =====================================================

/**
 * قرینه‌ی Receipt با جهتِ معکوس: فروشگاه پول می‌دهد.
 *
 * اعتبارِ مشتری (از مرجوعی/اصلاحیه/اصلاحِ دستی) جدا از «پرداختِ واقعی» است؛
 * این سند آن اعتبار را مصرف می‌کند — همان تفکیکِ Credit Note و Refund
 * Payment در QuickBooks/Odoo. چکِ پرداختی سود/نرخ ندارد؛ مبلغِ روی کاغذِ چک
 * همان مبلغِ سند است.
 */
export interface CustomerPayout {
  id: string;
  number: number;
  amount: number;
  method: Exclude<PaymentMethod, "CREDIT">;
  /** دلیلِ اجباری — قابلِ دفاع برای بعد. */
  reason: string;
  note?: string | null;
  chequeNumber?: string | null;
  bankName?: string | null;
  chequeDueDate?: string | null;
  createdAt: string;
  customerName: string;
  customer?: { id: string; firstName: string; lastName?: string | null };
  user?: { fullName: string } | null;
}

// =====================================================
// برگشت از فروش (مرجوعی)
// =====================================================

/** یک ردیفِ قابل‌برگشت از یک فاکتور — خوراکِ صفحه‌ی مرجوعی. */
export interface ReturnableLine {
  saleLogId: string;
  product: {
    id: string;
    name: string;
    sku?: string | null;
    unit?: string | null;
  };
  location: { id: string; name: string; code: string; path: string };
  unitPrice: number;
  lineDiscount: number;
  sold: number;
  alreadyReturned: number;
  returnable: number;
  /** قیمتِ مؤثرِ هر واحد پس از سهمِ تخفیفِ فاکتور — پایه‌ی مبلغِ برگشت. */
  effectiveUnitPrice: number;
}

export interface ReturnableInvoice {
  invoice: {
    id: string;
    number: number;
    status: InvoiceStatus;
    total: number;
    paidAmount: number;
    dueAmount: number;
    customer: {
      id: string;
      firstName: string;
      lastName?: string | null;
      fullName: string;
    } | null;
  };
  lines: ReturnableLine[];
  /** فاکتورِ باطل‌شده قابلِ مرجوعی نیست؛ نهایی و حساب‌باز هستند. */
  returnable: boolean;
  /** روی حساب باز پولی پرداخت نشده — برگشت فقط «کسر از حساب». */
  isOpenAccount: boolean;
  /** مانده‌ی کلِ مشتری — مثبت یعنی بدهکار؛ پایه‌ی پیش‌فرضِ روشِ برگشت. */
  customerBalance: number;
  /**
   * سقفِ برگشتِ نقد/کارت = پولِ گرفته‌شده − نقد/کارتِ قبلاً برگشت‌شده.
   * بیش از این فقط «کسر از حساب» ممکن است — نگهبانِ سرور همین را در ثبت
   * اجرا می‌کند؛ اینجا تا قبل از «ثبت» دیده شود.
   */
  cashRefundable: number;
  accountId: string | null;
}

export interface CreateReturnDto {
  idempotencyKey?: string;
  invoiceId: string;
  /** CASH/CARD وجه از صندوق؛ CREDIT کاهشِ بدهی/بستانکاری در دفتر. */
  refundMethod: PaymentMethod;
  reason: string;
  note?: string;
  lines: { saleLogId: string; quantity: number; restock?: boolean }[];
}

export interface SaleReturn {
  id: string;
  number: number;
  invoiceId: string;
  refundMethod: PaymentMethod;
  refundAmount: number;
  reason: string;
  note?: string | null;
  createdAt: string;
  invoice?: { id: string; number: number } | null;
  customer?: (Customer & { fullName?: string }) | null;
  warehouse?: { id: string; name: string; code: string } | null;
  user?: { id: string; fullName: string; username?: string } | null;
  lines?: {
    id: string;
    quantity: number;
    unitRefund: number;
    lineRefund: number;
    restock: boolean;
    product: {
      id: string;
      name: string;
      sku?: string | null;
      unit?: string | null;
    };
    location: { id: string; name: string; code: string; path: string };
  }[];
  _count?: { lines: number };
}

export interface SaleReturnListRow {
  id: string;
  number: number;
  refundMethod: PaymentMethod;
  refundAmount: number;
  reason: string;
  createdAt: string;
  /** وقتی این مرجوعی نیمی از «عملیات یکپارچه» (adjust) است، کلیدِ گروه‌بندیِ مشترک. */
  operationKey?: string | null;
  invoice?: { id: string; number: number } | null;
  customer?: {
    id: string;
    firstName: string;
    lastName?: string | null;
    fullName: string;
  } | null;
  user?: { id: string; fullName: string } | null;
  _count?: { lines: number };
  /** ریز اقلام — فقط وقتی پرسش با invoiceId فیلتر شده باشد سرور می‌فرستد. */
  lines?: {
    id: string;
    quantity: number;
    unitRefund: number;
    lineRefund: number;
    restock: boolean;
    product: { id: string; name: string };
    location: { id: string; path: string };
  }[];
}

// ----- اصلاحیه فاکتور -----

export interface CorrectableLine {
  saleLogId: string;
  /** توضیحِ فعلیِ همین قلم روی فاکتور. */
  lineNote?: string | null;
  product: {
    id: string;
    name: string;
    sku?: string | null;
    unit?: string | null;
  };
  location: { id: string; name: string; code: string; path: string };
  /** تعدادِ فعلی (فروش + اثر اصلاحیه‌های قبلی). */
  oldQuantity: number;
  /** قیمتِ واحدِ فعلی (آخرین تصحیح‌شده). */
  oldUnitPrice: number;
  sold: number;
  correctedBy: number;
}

export interface CorrectableInvoice {
  invoice: {
    id: string;
    number: number;
    status: InvoiceStatus;
    total: number;
    dueAmount: number;
    accountId?: string | null;
    customer: {
      id: string;
      firstName: string;
      lastName?: string | null;
      fullName: string;
    } | null;
  };
  lines: CorrectableLine[];
  /** نهایی و حساب‌باز اصلاحیه می‌خورند؛ باطل‌شده نه. */
  correctable: boolean;
  isOpenAccount: boolean;
}

export interface CreateCorrectionDto {
  idempotencyKey?: string;
  invoiceId: string;
  /** دلیلِ اصلاحیه — اجباری. */
  reason: string;
  note?: string;
  lines: { saleLogId: string; newQuantity: number; newUnitPrice: number }[];
  /**
   * روشِ ردوبدلِ پول — فقط برای فاکتورِ بدونِ مشتری. روی خودِ فاکتور
   * به‌عنوان پرداخت ثبت می‌شود (منفی = برگشتِ وجه).
   */
  settlementMethod?: "CASH" | "CARD";
  /** قلم‌هایی که در فاکتور نبودند و با همین اصلاحیه اضافه می‌شوند. */
  addedLines?: {
    productId: string;
    /** خالی = مکان سیستمی، مثل خودِ فروش. */
    locationId?: string;
    quantity: number;
    unitPrice: number;
  }[];
}

export interface SaleCorrectionLine {
  id: string;
  correctionId: string;
  saleLogId: string;
  oldQuantity: number;
  newQuantity: number;
  oldUnitPrice: number;
  newUnitPrice: number;
  lineAdjust: number;
  /** این قلم با همین اصلاحیه به فاکتور اضافه شده، تصحیح نشده. */
  isNewLine?: boolean;
  product: {
    id: string;
    name: string;
    sku?: string | null;
    unit?: string | null;
  };
  location: { id: string; name: string; code: string; path: string };
}

export interface SaleCorrection {
  id: string;
  number: number;
  invoiceId: string;
  amountAdjust: number;
  reason: string;
  note?: string | null;
  createdAt: string;
  invoice?: { id: string; number: number } | null;
  customer?: (Customer & { fullName?: string }) | null;
  warehouse?: { id: string; name: string; code: string } | null;
  user?: { id: string; fullName: string; username?: string } | null;
  lines?: SaleCorrectionLine[];
  _count?: { lines: number };
}

export interface SaleCorrectionListRow {
  id: string;
  number: number;
  amountAdjust: number;
  reason: string;
  createdAt: string;
  /** وقتی این اصلاحیه نیمی از «عملیات یکپارچه» (adjust) است، کلیدِ گروه‌بندیِ مشترک. */
  operationKey?: string | null;
  invoice?: { id: string; number: number } | null;
  customer?: {
    id: string;
    firstName: string;
    lastName?: string | null;
    fullName: string;
  } | null;
  user?: { id: string; fullName: string } | null;
  _count?: { lines: number };
}

// =====================================================
// عملیاتِ یکپارچه (adjust) — مرجوعی + افزودن + تصحیح در یک تراکنش
// =====================================================

/** یک ردیفِ قابلِ ویرایش برای حالتِ یکپارچه — تلفیقِ returnable و correctable. */
export interface AdjustableLine {
  saleLogId: string;
  /** توضیحِ فعلیِ همین قلم. */
  lineNote?: string | null;
  product: {
    id: string;
    name: string;
    sku?: string | null;
    unit?: string | null;
  };
  location: { id: string; name: string; code: string; path: string };
  sold: number;
  alreadyReturned: number;
  correctedBy: number;
  /** مانده‌ی قابل‌برگشت = فروش + اثر اصلاحیه‌ها − مرجوعی‌های قبلی. */
  returnable: number;
  /** همان مانده — «تعداد فعلی» برای تصحیح. */
  oldQuantity: number;
  /** قیمتِ واحدِ فعلی (آخرین تصحیح‌شده). */
  oldUnitPrice: number;
  /** قیمتِ مؤثرِ هر واحد برای برگشت (پس از سهمِ تخفیفِ فاکتور). */
  effectiveUnitPrice: number;
}

export interface AdjustableInvoice {
  invoice: {
    id: string;
    number: number;
    status: InvoiceStatus;
    total: number;
    paidAmount: number;
    dueAmount: number;
    accountId?: string | null;
    customer: {
      id: string;
      firstName: string;
      lastName?: string | null;
      fullName: string;
    } | null;
  };
  lines: AdjustableLine[];
  /** نهایی و حساب باز قابلِ ویرایش‌اند؛ باطل‌شده نه. */
  adjustable: boolean;
  isOpenAccount: boolean;
  /** مانده‌ی واقعیِ کلِ مشتری — پایه‌ی اعدادِ نوارِ پایینِ ویرایش. */
  customerBalance: number;
  /** ماندهٔ دفتریِ همین فاکتور — با مرجوعی/اصلاحیه تازه شده، برخلاف فیلدِ total. */
  invoiceDue: number;
}

export interface CreateAdjustDto {
  idempotencyKey: string;
  reason: string;
  note?: string;
  returns?: { saleLogId: string; quantity: number; restock?: boolean }[];
  changes?: { saleLogId: string; newQuantity: number; newUnitPrice: number }[];
  additions?: {
    productId: string;
    /** خالی = مکان سیستمی، مثل خودِ فروش. */
    locationId?: string;
    quantity: number;
    unitPrice: number;
  }[];
  /** تسویه‌ی اختلاف. برای اختلاف صفر لازم نیست. */
  settlement?: {
    method: "CASH" | "CARD" | "CHEQUE" | "CREDIT";
    amount?: number;
    cheque?: {
      number: string;
      bankName?: string;
      branch?: string;
      holderName?: string;
      dueDate: string;
      rateBp?: number;
      months?: number;
      rateMode?: "FLAT" | "MONTHLY";
      charge?: number;
    };
  };
  /** تعدیلِ دستیِ مدیر روی اختلاف نهایی (ریال) — مثبت بیشتر بگیر، منفی کمتر. */
  manualAdjustment?: number;
}

/**
 * برگشتِ پرداخت — خنثی‌سازیِ یک پرداختِ ثبت‌شده (کارتخوان برگشت زد / بانک رد کرد).
 * فاکتور سرِ جایش می‌ماند؛ مانده‌اش به بدهی برمی‌گردد و دفترِ مشتری بدهکار می‌شود.
 */
export interface ReversePaymentDto {
  idempotencyKey?: string;
  /** ریال — سقفش پرداخت‌شده‌ی فاکتور است؛ سرور رد می‌کند اگر بیشتر باشد. */
  amount: number;
  method: "CASH" | "CARD" | "CHEQUE";
  /** اختیاری — اگر خالی باشد سند همچنان ثبت می‌شود. */
  reason?: string;
}

export interface PaymentReversalRow {
  id: string;
  invoiceId: string;
  method: "CASH" | "CARD" | "CHEQUE";
  amount: number;
  reason: string;
  createdAt: string;
  user?: { username: string } | null;
}

/** وضعیتِ نمایشیِ هر ردیف پس از عملیات. */
export type AdjustLineStatus =
  "ACTIVE" | "PARTIALLY_RETURNED" | "RETURNED" | "ADDED_LATER";

export interface AdjustResultLine {
  saleLogId: string;
  productId: string;
  productName: string;
  unit: string;
  /** برای قلمِ افزوده‌شده صفر است. */
  originalQuantity: number;
  returnedQuantity: number;
  /** برای ردیف‌های اصلی صفر است. */
  addedQuantity: number;
  currentQuantity: number;
  unitPrice: number;
  lineStatus: AdjustLineStatus;
}

/** پاسخِ کاملِ یک عملیاتِ یکپارچه — هم برای ثبتِ تازه هم برای retry با همان کلید. */
export interface AdjustResult {
  operationKey: string;
  returnId: string | null;
  correctionId: string | null;
  invoice: {
    id: string;
    number: number;
    status: InvoiceStatus;
    totalBefore: number;
    totalAfter: number;
    refundAmount: number;
    additionsAmount: number;
    changesAdjust: number;
    difference: number;
    paidAmount: number;
    dueAmount: number;
    customer: { id: string; fullName: string } | null;
  };
  lines: AdjustResultLine[];
  settlement: {
    direction: "COLLECT" | "PAY" | "NONE";
    amount: number;
    method: "CASH" | "CARD" | "CHEQUE" | "CREDIT" | null;
  };
}

export type QuotationStatus = "ACTIVE" | "CONVERTED" | "CANCELLED";

export interface Quotation {
  id: string;
  number: number;
  subtotal: number;
  discount: number;
  total: number;
  validUntil: string;
  status: QuotationStatus;
  /** «منقضی» وضعیت ذخیره‌شده نیست؛ سرور آن را از تاریخ حساب می‌کند. */
  displayStatus: QuotationStatus | "EXPIRED";
  isExpired: boolean;
  remainingMinutes: number;
  customerName: string | null;
  customerId?: string | null;
  note?: string | null;
  convertedInvoiceId?: string | null;
  createdAt: string;
  user?: { fullName: string } | null;
  _count?: { lines: number };
  lines?: {
    id: string;
    /** مکان اختیاری است — هنگام قیمت‌دادن هنوز لزومی ندارد قفسه مشخص باشد. */
    locationId?: string | null;
    /** نامِ نمایشیِ قابل‌ویرایش — خالی یعنی نامِ خودِ کالا چاپ شود. */
    label?: string | null;
    quantity: number;
    unitPrice: number;
    discount: number;
    product: {
      id: string;
      name: string;
      sku?: string | null;
      unit?: string | null;
    };
  }[];
}

// طبق بخش ۱۱.۵ — پیش‌فاکتور سفید (برگه‌ی قیمت)
export type BlankQuotationStatus =
  "OPEN" | "PRICED" | "CANCELLED" | "CONVERTED";

/**
 * یک قلمِ متنیِ برگه‌ی سفید.
 *
 * `text` جای نامِ کالا می‌نشیند و `product` تا لحظه‌ی وصل‌کردن نال است. `finalPrice`
 * را مدیر می‌گذارد و `suggestedPrice` فقط پیشنهادِ گوشی است — در هیچ جمعی نمی‌آید.
 */
export interface BlankQuotationLine {
  id: string;
  text: string;
  quantity: number;
  suggestedPrice: number | null;
  finalPrice: number | null;
  /** نال یعنی «قیمت نخورده» — قفلِ اولِ تبدیل. */
  pricedAt: string | null;
  product: {
    id: string;
    name: string;
    sku?: string | null;
    unit?: string | null;
  } | null;
  locationId: string | null;
  locationPath: string | null;
  lineTotal: number;
}

export interface BlankQuotation {
  id: string;
  number: number;
  status: BlankQuotationStatus;
  /** «منقضی» وضعیت ذخیره‌شده نیست؛ سرور آن را از تاریخ حساب می‌کند. */
  displayStatus: BlankQuotationStatus | "EXPIRED";
  customerName: string | null;
  /** پرونده‌ی مشتری، اگر مدیر نام را به مشتریِ موجود وصل کرده باشد. */
  customer?: { id: string; fullName: string } | null;
  note: string | null;
  validUntil: string | null;
  convertedInvoiceId: string | null;
  createdAt: string;
  user?: { id: string; fullName: string } | null;
  lineCount: number;
  /** تعداد ردیف‌های قیمت‌نخورده. */
  unpricedCount: number;
  /** تعداد ردیف‌هایی که به کالای واقعی وصل نشده‌اند. */
  unlinkedCount: number;
  total: number;
  lines: BlankQuotationLine[];
}

/** یک کاندیدِ پیشنهادی برای وصل‌کردن قلمِ متنی به کالای واقعی. */
export interface BlankSuggestionCandidate {
  productId: string;
  name: string;
  sku: string | null;
  unit: string | null;
  salePrice: number | null;
  totalStock: number;
  locationId: string | null;
  locationPath: string | null;
}

export interface BlankLineSuggestion {
  lineId: string;
  lineIndex: number;
  text: string;
  status: "LINKED" | "SUGGEST" | "NONE";
  best: BlankSuggestionCandidate | null;
  candidates: BlankSuggestionCandidate[];
}

export interface BackupConfig {
  id: string;
  enabled: boolean;
  destination: string;
  hour: number;
  minute: number;
  keepCount: number;
  remindAfterHours: number;
}

export interface BackupStatus {
  lastSuccessAt: string | null;
  lastFilePath: string | null;
  lastVerified: boolean;
  hoursSinceLastBackup: number | null;
  shouldRemind: boolean;
  isRunning: boolean;
  config: BackupConfig;
}

export interface BackupRun {
  id: string;
  status: "RUNNING" | "SUCCESS" | "FAILED";
  trigger: string;
  filePath: string | null;
  sizeBytes: number | null;
  verified: boolean;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

/** یک فایل بک‌آپ روی سرور — خوراکِ جدولِ بازیابی. */
export interface BackupFile {
  name: string;
  sizeBytes: number;
  modifiedAt: string;
  /** آرشیوی که خوانده نشود بازیابی هم نمی‌شود. */
  verified: boolean;
  hasStorageArchive?: boolean;
  storageSizeBytes?: number | null;
  storageVerified?: boolean | null;
}

export interface BackupFilesResponse {
  directory: string;
  files: BackupFile[];
}

export interface RestoreResult {
  success: true;
  sourceFile: string;
  /** بک‌آپی که خودکار پیش از بازیابی گرفته شد — راهِ برگشت. */
  preRestoreFile: string | null;
  counts: { products: number; users: number };
  storageRestored?: boolean;
  restoredStorageDirs?: string[];
  /**
   * بک‌آپ از نسخه‌ی قدیمی‌تری بوده و این مایگریشن‌ها روی دیتابیس نیستند.
   * خالی یعنی همه‌چیز هم‌نسخه است.
   */
  pendingMigrations: string[];
  message: string;
}

export interface RestoreRun {
  id: string;
  sourceFile: string;
  preRestoreFile: string | null;
  status: "RUNNING" | "SUCCESS" | "FAILED";
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

// =====================================================
// صف چاپ لیبل
// =====================================================

export interface PendingLabelProduct {
  id: string;
  name: string;
  sku: string;
  unit: string;
  brandName: string | null;
  createdAt: string;
  stock: number;
}

export interface LabelSettings {
  id: string;
  columns: number;
  widthMm: number;
  heightMm: number;
  gapMm: number;
  showName: boolean;
  showBarcodeText: boolean;
  cropMarks: boolean;
  footerText: string | null;
  /** عرض فیزیکی رول؛ بزرگ‌تر از widthMm = چند لیبل کنار هم (رول دوستونه). */
  mediaWidthMm: number | null;
  /** نام پرینتر ویندوز روی سرور (USB) — برای چاپ مستقیم از مرورگر. */
  printerName?: string | null;
  /** IP/هاست پرینتر شبکه؛ اگر پر باشد بر printerName اولویت دارد. */
  printerHost?: string | null;
  printerPort?: number | null;
}

export interface Worker {
  id: string;
  fullName: string;
  username: string;
}

// ---------------------------------------------------------------------------
// قیمت‌گذاری
// ---------------------------------------------------------------------------

/** یک ردیف تاریخچه‌ی قیمت. قیمت‌ها ریال و عدد صحیح‌اند. */
export interface ProductPrice {
  id: string;
  productId: string;
  purchasePrice: number | null;
  salePrice: number | null;
  wholesalePrice: number | null;
  /** قیمتِ چهارم — عددِ آزادِ مدیر (چانه‌زنی/مشتری خاص). */
  managerPrice?: number | null;
  /**
   * تاریخ اثر قیمت خرید (فاکتور خرید یا انتخاب دستی).
   * اگر خالی باشد UI به `createdAt` برمی‌گردد.
   */
  purchasePriceAt?: string | null;
  createdAt: string;
}

/** کدام کالاها قیمت بگیرند. بدون هیچ معیاری، سرور درخواست را رد می‌کند. */
export interface BulkPriceSelect {
  productIds?: string[];
  brandId?: string;
  categoryId?: string;
  search?: string;
  /** فقط کالاهایی که هنوز قیمت فروش ندارند — محدودکننده، نه معیارِ مستقل. */
  onlyWithoutSalePrice?: boolean;
}

/**
 * set     — مقدار مطلق روی فیلدهای داده‌شده
 * percent — همان فیلد را درصدی کم/زیاد کن
 * markup  — قیمت فروش = قیمت خرید × (۱ + درصد/۱۰۰)
 */
export interface BulkPriceOp {
  kind: "set" | "percent" | "markup";
  purchasePrice?: number;
  salePrice?: number;
  wholesalePrice?: number;
  field?: "purchasePrice" | "salePrice" | "wholesalePrice";
  percent?: number;
}

export interface BulkPriceRequest {
  select: BulkPriceSelect;
  op: BulkPriceOp;
  dryRun?: boolean;
}

export interface BulkPriceResult {
  /** چند کالا با این معیار پیدا شد. */
  matched: number;
  /** چند تا واقعاً قیمت جدید گرفتند. */
  updated: number;
  /** بی‌تغییر یا بدون مبنای محاسبه (مثلاً قیمت خرید نداشت). */
  skipped: number;
  dryRun: boolean;
}

// =====================================================
// فاکتور خرید — ورودِ کالا از برگه‌ی فروشنده
// =====================================================

export interface PurchaseLineInput {
  productId: string;
  /** نفرستادنش یعنی «قفسه را نمی‌دانم» — سرور روی «انبار موقت» می‌گذارد. */
  locationId?: string;
  quantity: number;
  /** قیمت خرید هر واحد به ریال. همین است که گزارش سود را ممکن می‌کند. */
  unitPrice: number;
  discount?: number;
}

export interface CreatePurchaseInput {
  idempotencyKey: string;
  warehouseId: string;
  /** تأمین‌کننده اجباری. */
  supplierId: string;
  /** شماره‌ی فاکتور روی برگه‌ی فروشنده. */
  supplierRef?: string;
  /** تاریخ روی برگه (ISO) — تبدیل شمسی سمت کلاینت. */
  invoiceDate?: string;
  /** سررسید پرداخت به تأمین‌کننده. */
  dueDate?: string;
  /** نحوهٔ تسویهٔ این فاکتور. */
  payMethod?: SupplierPayMethod;
  discount?: number;
  note?: string;
  /** «هشدارهای قیمت را دیدم» — سند فقط با این پرچم پس از هشدار ثبت می‌شود. */
  confirmPriceWarnings?: boolean;
  /**
   * ارسال کارِ چیدن به کارگر برای اقلام بدون قفسه.
   * خاموش = فقط ورود موجودی؛ روشن = Task چیدمان روی گوشی کارگر.
   */
  sendPutaway?: boolean;
  /** گیرنده‌ها وقتی sendPutaway روشن است؛ خالی = هر کارگری. */
  assignedToIds?: string[];
  /**
   * دریافت مستقیم به موجودی کارگاه. ردیف‌های بدون قفسه به‌جای انبار موقت
   * روی مکان سیستمی کارگاه ثبت می‌شوند و کارِ چیدمان ساخته نمی‌شود.
   */
  workshopDirect?: boolean;
  lines: PurchaseLineInput[];
}

/** یک قیمتِ مشکوک که سرور روی ردیفِ فاکتور خرید تشخیص داده. */
export interface PurchasePriceWarning {
  kind: "TENFOLD_JUMP" | "ABOVE_SALE_PRICE" | "BIG_JUMP" | "BIG_DROP";
  /** اندیس ردیف در آرایه‌ی `lines`ی که فرستاده شده. */
  lineIndex: number;
  productId: string;
  productName: string;
  /** قیمتی که الان وارد شده. */
  current: number;
  /** عددی که با آن مقایسه شده — خرید قبلی یا قیمت فروش. */
  previous: number;
  message: string;
}

export interface PurchaseLine {
  id: string;
  productId: string;
  locationId: string;
  quantity: number;
  unitPrice: number | null;
  product?: { id: string; name: string; sku: string; unit?: string | null };
  location?: { id: string; name: string; code: string; path?: string | null };
}

export interface PurchaseImportRow {
  row: number;
  sku: string;
  barcode: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  product: { id: string; name: string; sku: string } | null;
  status: "READY" | "REVIEW";
}

export interface Purchase {
  id: string;
  number: number;
  supplierId: string | null;
  warehouseId: string;
  supplierRef: string | null;
  invoiceDate: string | null;
  dueDate?: string | null;
  payMethod?: SupplierPayMethod | null;
  subtotal: number;
  discount: number;
  total: number;
  status: "CONFIRMED" | "CANCELLED";
  note: string | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  createdAt: string;
  supplier?: { id: string; name: string; phone?: string | null } | null;
  user?: { id: string; fullName: string | null } | null;
  lines?: PurchaseLine[];
  _count?: { lines: number };
  /** کارهای چیدنِ این فاکتور — برای ارسال بعدی و نمایش پیشرفت. */
  putawayTasks?: Array<{
    id: string;
    status: WorkTaskStatus;
    createdAt: string;
    totalItems: number;
    doneItems: number;
    assignedTo?: { id: string; fullName: string } | null;
    assignees?: { id: string; fullName: string }[];
  }>;
}

export const PURCHASE_STATUS_LABELS: Record<string, string> = {
  CONFIRMED: "ثبت شده",
  CANCELLED: "باطل شده",
};

/** «نمایش در سایت» به‌صورت گروهی — همان شکلِ انتخابِ قیمت‌گذاری گروهی. */
export interface BulkOnlineRequest {
  select: {
    productIds?: string[];
    brandId?: string;
    categoryId?: string;
    search?: string;
    /** فقط کالاهایی که قیمت فروش دارند. */
    onlyWithSalePrice?: boolean;
  };
  showOnline: boolean;
  /** فقط بشمار، ننویس. */
  dryRun?: boolean;
}

export interface BulkOnlineResult {
  affected: number;
  applied: boolean;
}

// =====================================================
// سفارش‌های آنلاین (فروشگاه اینترنتی) — صفِ تحویلِ پنل
// =====================================================

export type OnlineOrderStatus =
  "PLACED" | "PREPARING" | "SHIPPED" | "DELIVERED" | "CANCELLED";

export type OnlinePayMethod = "ON_DELIVERY" | "TRANSFER" | "GATEWAY";

/** ردیفِ صف — GET /online-orders. */
export interface OnlineOrderSummary {
  id: string;
  number: number;
  status: OnlineOrderStatus;
  total: number;
  payMethod: OnlinePayMethod;
  receiverName: string;
  receiverPhone: string;
  address: string;
  createdAt: string;
  invoiceId: string | null;
  lineCount: number;
}

/** یک قلم سفارش. */
export interface OnlineOrderLine {
  productId: string;
  productName: string;
  unit: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

/** جزئیات — GET /online-orders/:id. */
export interface OnlineOrderDetail {
  id: string;
  number: number;
  status: OnlineOrderStatus;
  subtotal: number;
  shippingFee: number;
  total: number;
  payMethod: OnlinePayMethod;
  receiverName: string;
  receiverPhone: string;
  address: string;
  note: string | null;
  rejectReason: string | null;
  createdAt: string;
  decidedAt: string | null;
  invoiceId: string | null;
  warehouseId: string | null;
  customerId: string | null;
  lines: OnlineOrderLine[];
}

/** پاسخِ لغو — جزئیات + فاکتوری که باید دستی باطل شود. */
export interface CancelOnlineOrderResult extends OnlineOrderDetail {
  /** اگر پر باشد، این فاکتورِ داخلی هنوز باز است و باید جدا باطل شود. */
  invoiceToCancel: string | null;
}

// =====================================================
// دفتر روزنامه (Voucher) — سندِ خودکارِ پشتِ هر اکشن مالی
// =====================================================

export type VoucherSourceType =
  | "SALE_INVOICE"
  | "SALE_CANCEL"
  | "RECEIPT"
  | "SALE_RETURN"
  | "SALE_CORRECTION"
  | "PURCHASE_INVOICE"
  | "PURCHASE_CANCEL"
  | "CHEQUE_DEPOSIT"
  | "CHEQUE_BOUNCED"
  | "CHEQUE_CASHED"
  | "CUSTOMER_PAYOUT"
  | "PAYMENT_REVERSAL"
  | "PAYMENT_RECOMPOSE"
  | "TREASURY_TRANSFER"
  | "TREASURY_CHEQUE"
  | "TREASURY_OPENING"
  | "PROJECT_PAYMENT"
  | "PROJECT_CONTRACT"
  | "MANUAL"
  | "PAYROLL_SALARY"
  | "PAYROLL_ADVANCE"
  | "EMPLOYEE_RECEIPT";

export interface ManualVoucherLineInput {
  account: string;
  debit?: number;
  credit?: number;
  customerId?: string | null;
  treasuryAccountId?: string | null;
  note?: string;
}

export interface CreateManualVoucherDto {
  note?: string;
  idempotencyKey?: string;
  lines: ManualVoucherLineInput[];
}

/** خطِ یک سند — مثبت = بدهکار، منفی = بستانکار. */
export interface VoucherLineRow {
  account: string;
  /** برچسب فارسیِ حساب — از سرور می‌آید. */
  accountLabel: string;
  amount: number;
  debit: number;
  credit: number;
  customerId: string | null;
  note: string | null;
}

/** ردیفِ دفتر روزنامه — سرصفحه‌ی سند + خطوطش. */
export interface VoucherRow {
  id: string;
  number: number;
  sourceType: VoucherSourceType;
  sourceId: string;
  /** برچسب فارسیِ نوع سند — از سرور می‌آید. */
  sourceLabel: string;
  note: string | null;
  userId: string | null;
  createdAt: string;
  /** پر = این سند معکوسِ سندِ دیگری است (ابطال). */
  reversesVoucherId: string | null;
  /**
   * فاکتوری که این سند به آن برمی‌گردد — برای مرجوعی/اصلاحیه از سندِ خودشان
   * حل شده (sourceId خودِ سندِ مرجوعی است نه فاکتور). برای فروش/ابطال = خودِ
   * فاکتور؛ برای رسید/خرید null می‌ماند.
   */
  invoiceId: string | null;
  /** طرفِ حساب (مشتری از خطوط، تأمین‌کننده از فاکتور خرید) — فقط برای نمایش. */
  counterparty?: {
    kind: "CUSTOMER" | "SUPPLIER";
    id: string;
    name: string;
  } | null;
  lines: VoucherLineRow[];
}

/** پاسخِ GET /vouchers — صفحه‌بندی‌شده. */
export interface VouchersResponse {
  data: VoucherRow[];
  meta: { total: number; page: number; limit: number };
}

/** پاسخِ GET /vouchers/by-invoice/:id — سندهایِ یک فاکتور به ترتیبِ زمان. */
export type InvoiceVouchers = VoucherRow[];

export interface TrialBalanceItem {
  code: string;
  name: string;
  level: "GROUP" | "KOL" | "MOEIN" | "DETAIL";
  fixedAccount?: string;
  parentCode?: string;
  debitTurn: number;
  creditTurn: number;
  debitBalance: number;
  creditBalance: number;
  openingDebitBalance: number;
  openingCreditBalance: number;
  periodDebit: number;
  periodCredit: number;
  cumulativeDebit: number;
  cumulativeCredit: number;
  closingDebitBalance: number;
  closingCreditBalance: number;
}

export interface CustomerDetailItem {
  customerId: string;
  customerName: string;
  customerPhone?: string | null;
  debitTurn: number;
  creditTurn: number;
  debitBalance: number;
  creditBalance: number;
  openingDebitBalance: number;
  openingCreditBalance: number;
  periodDebit: number;
  periodCredit: number;
  closingDebitBalance: number;
  closingCreditBalance: number;
}

export interface TrialBalanceReport {
  generatedAt: string;
  dateRange: {
    from: string | null;
    to: string | null;
  };
  isBalanced: boolean;
  totals: {
    totalDebitTurn: number;
    totalCreditTurn: number;
    totalDebitBalance: number;
    totalCreditBalance: number;
    totalOpeningDebitBalance: number;
    totalOpeningCreditBalance: number;
    totalPeriodDebit: number;
    totalPeriodCredit: number;
    totalCumulativeDebit: number;
    totalCumulativeCredit: number;
    totalClosingDebitBalance: number;
    totalClosingCreditBalance: number;
  };
  groups: TrialBalanceItem[];
  kols: TrialBalanceItem[];
  moeins: TrialBalanceItem[];
  customerDetails?: CustomerDetailItem[];
}

export interface GeneralLedgerEntry {
  lineId: string;
  voucherId: string;
  voucherNumber: number;
  date: string;
  sourceType: VoucherSourceType;
  sourceLabel: string;
  sourceId: string;
  note: string | null;
  debit: number;
  credit: number;
  runningBalance: number;
  counterparty: {
    kind: "CUSTOMER" | "SUPPLIER";
    id: string;
    name: string;
  } | null;
}

export interface GeneralLedgerReport {
  account: string;
  accountInfo: {
    code: string;
    name: string;
    kolCode: string;
    kolName: string;
    groupCode: string;
    groupName: string;
    nature: string;
  };
  filter: {
    from: string | null;
    to: string | null;
    customerId?: string;
  };
  openingBalance: {
    amount: number;
    debit: number;
    credit: number;
  };
  periodTotals: {
    debit: number;
    credit: number;
  };
  closingBalance: {
    amount: number;
    debit: number;
    credit: number;
  };
  entries: GeneralLedgerEntry[];
}

export interface ChartOfAccountsNode {
  groupCode: string;
  groupName: string;
  nature: string;
  category: string;
  kols: {
    kolCode: string;
    kolName: string;
    nature: string;
    category: string;
    moeins: {
      moeinCode: string;
      moeinName: string;
      fixedAccount: string;
      nature: string;
      category: string;
      description: string;
    }[];
  }[];
}

export interface ChartOfAccountsResponse {
  groups: ChartOfAccountsNode[];
  mapping: Record<string, any>;
}

// =====================================================
// مدیریت تولید، فرمول ساخت و سفارشات کارگاهی (Manufacturing)
// =====================================================

export type ProductionOrderStatus =
  | "DRAFT"
  | "PLANNED"
  | "IN_PROGRESS"
  | "QUALITY_CHECK"
  | "COMPLETED"
  | "CANCELLED";

export type OrderIntakeStage =
  | "AWAITING_MEASUREMENT"
  | "ESTIMATE"
  | "READY_TO_QUOTE"
  | "QUOTED"
  | "CONFIRMED"
  | "RELEASED"
  | "LOST";

export type WorkstationStatus = "IDLE" | "ACTIVE" | "MAINTENANCE";

export interface WorkstationTeamMember {
  userId: string;
  fullName: string;
  roleTitle?: string | null;
  role?: "LEAD" | "HELPER";
  defaultSharePercent?: number | null;
  isActive?: boolean;
}

export interface WorkstationRow {
  id: string;
  code: string;
  name: string;
  hourlyRate: number;
  capacityMinutesPerDay: number;
  status: WorkstationStatus;
  location: string | null;
  assignedUserId?: string | null;
  assignedUserName?: string | null;
  teamMembers?: WorkstationTeamMember[];
  description?: string | null;
  color?: string | null;
  icon?: string | null;
  sortOrder?: number;
  isActive?: boolean;
  requiresInspection?: boolean;
  isDedicatedMachineStation?: boolean;
  queuedOrdersCount?: number;
  queuedPartsCount?: number;
  activeOrdersCount?: number;
  linkedMachines?: Array<{
    id: string;
    code: string;
    name: string;
    status: string;
    stationCode?: string | null;
    workstationId?: string | null;
    currentUsage: number;
    usageUnit?: string | null;
    metersPerHour?: number | null;
  }>;
  createdAt: string;
}

export interface BomItemRow {
  id: string;
  bomId: string;
  materialId: string;
  quantity: number;
  unit: string;
  scrapPercentage: number;
  note: string | null;
  material?: {
    id: string;
    name: string;
    sku: string;
    unit: string;
  };
}

export interface BomOperationRow {
  id: string;
  bomId: string;
  workstationId: string;
  step: number;
  title: string;
  durationMinutes: number;
  instructions: string | null;
  workstation?: WorkstationRow;
}

export interface BillOfMaterialsRow {
  id: string;
  code: string;
  name: string;
  productId: string;
  quantity: number;
  unit: string;
  isActive: boolean;
  version: number;
  routingNote: string | null;
  estimatedLaborCost: number;
  estimatedOverheadCost: number;
  createdAt: string;
  updatedAt: string;
  product?: {
    id: string;
    name: string;
    sku: string;
    unit: string;
  };
  items?: BomItemRow[];
  operations?: BomOperationRow[];
  _count?: {
    items: number;
    operations: number;
    productionOrders: number;
  };
}

export interface ProductionMaterialIssueRow {
  id: string;
  productionOrderId: string;
  materialId: string;
  plannedQuantity: number;
  issuedQuantity: number;
  unitCost: number;
  totalCost: number;
  issuedAt: string;
  isReturned: boolean;
  material?: {
    id: string;
    name: string;
    sku: string;
    unit: string;
  };
}

export interface ProductionOrderOperationRow {
  id: string;
  productionOrderId: string;
  workstationId: string;
  step: number;
  title: string;
  status: "PENDING" | "IN_PROGRESS" | "DONE";
  startedAt: string | null;
  finishedAt: string | null;
  operatorName: string | null;
  actualMinutes: number | null;
  workstation?: WorkstationRow;
}

export interface QualityCheckRow {
  id: string;
  productionOrderId: string;
  inspectorName: string;
  passed: boolean;
  checklist: Record<string, boolean> | null;
  defects: string | null;
  inspectedAt: string;
}

export interface ProductionShortageReport {
  hasShortage: boolean;
  feasibilityStatus: "READY_FOR_PRODUCTION" | "REQUIRES_PURCHASE" | "PENDING_SPECIFICATIONS" | string;
  warehouseId?: string | null;
  cutlistPending?: boolean;
  materials: Array<{
    productId: string;
    materialName: string;
    unit: string;
    requiredQty: number;
    stockQty: number;
    shortageQty: number;
  }>;
}

export type HardwareScope = "NONE" | "WORKSHOP" | "ON_SITE";

export interface StationIncomingReviewState {
  id: string;
  orderId: string;
  stationCode: string;
  previousStationCode: string;
  action: "APPROVE_ALL" | "APPROVE_SELECTED" | "REJECT_SELECTED";
  approvedPieceKeys: string[];
  rejectedPieceKeys: string[];
  totalPiecesAtReview: number;
  defectReason?: string | null;
  defectNotes?: string | null;
  operatorName: string;
  operatorUserId?: string | null;
  reviewedAt: string;
  isEdited: boolean;
  editCount: number;
}

export interface StationBatchReviewDto {
  currentStationCode: string;
  action: "APPROVE_ALL" | "APPROVE_SELECTED" | "REJECT_SELECTED";
  targetPreviousStationCode?: string;
  defectReason?: string;
  defectNotes?: string;
  operatorName?: string;
  isEdit?: boolean;
  pieces?: Array<{ partId: string; pieceIndex: number }>;
  approvedPieces?: Array<{ partId: string; pieceIndex: number }>;
}

export interface StationBatchReviewResult {
  success: boolean;
  action: "APPROVE_ALL" | "APPROVE_SELECTED" | "REJECT_SELECTED";
  orderId: string;
  currentStationCode: string;
  targetPreviousStationCode?: string | null;
  affectedCount: number;
  message: string;
  review?: StationIncomingReviewState;
}

export interface ProductionOrderRow {
  id: string;
  orderNumber: number;
  code: string;
  bomId: string;
  productId: string;
  targetQuantity: number;
  completedQuantity: number;
  scrapQuantity: number;
  status: ProductionOrderStatus;
  priority: number;
  startDate: string | null;
  dueDate: string | null;
  actualEndDate: string | null;
  warehouseId: string | null;
  targetWarehouseId: string | null;
  companyId: string | null;
  branchId: string | null;
  notes: string | null;
  isPaused?: boolean;
  pauseReason?: string | null;
  pausedAt?: string | null;
  totalMaterialCost: number;
  totalLaborCost: number;
  totalOverheadCost: number;
  totalCost: number;
  unitCost: number;
  salePrice?: number | null;
  depositRequired?: number | null;
  isProforma?: boolean | null;
  intakeStage?: OrderIntakeStage | null;
  quoteValidUntil?: string | null;
  designPending?: boolean;
  quoteExpired?: boolean;
  lostReason?: string | null;
  lastPieceNumber?: number | null;
  pieceStartSeq?: number | null;
  pieceEndSeq?: number | null;
  pieceBarcodes?: string[] | null;
  cncPendingApprovalCount?: number;
  trackingToken?: string | null;
  clientRequestId?: string | null;
  customerId?: string | null;
  referrerId?: string | null;
  projectOrigin?: string | null;
  deliveryDestination?: string | null;
  deliveryAddress?: string | null;
  requiredServices?: string[];
  hardwareScope?: HardwareScope | null;
  initialMaterials?: any;
  customer?: Customer | null;
  referrer?: Customer | null;
  customerName?: string | null;
  projectTitle?: string | null;
  currentStage?: string | null;
  progressPercent?: number;
  customRoute?: string[];
  incomingReview?: StationIncomingReviewState | null;
  estimatedMinutes?: number;
  actualMinutes?: number;
  currentStationStartedAt?: string | null;
  isDelayed?: boolean;
  delayMinutes?: number;
  createdAt: string;
  updatedAt: string;
  product?: {
    id: string;
    name: string;
    sku: string;
    unit: string;
  };
  bom?: {
    id: string;
    code: string;
    name: string;
    estimatedLaborCost?: number;
    estimatedOverheadCost?: number;
  };
  materials?: ProductionMaterialIssueRow[];
  operations?: ProductionOrderOperationRow[];
  qualityChecks?: QualityCheckRow[];
  /** گزارش فقط-خواندنی کسری که هنگام آزادسازی/شروع برگردانده می‌شود. */
  shortageReport?: ProductionShortageReport;
  chatGroup?: { id: string; channelId: string; name: string } | null;
  projectChatGroup?: { id: string; channelId: string; name: string; memberCount: number; created?: boolean } | null;
  _count?: {
    operations: number;
    materials: number;
    qualityChecks: number;
  };
}

// =====================================================
// اصلاح نحوهٔ پرداخت (تسویهٔ از نو)
// =====================================================

/**
 * یک ردیفِ پرداختِ فاکتور.
 *
 * مبلغ می‌تواند **منفی** باشد: ردیفِ منفی یعنی تقسیمِ اشتباهِ قبلی خنثی شده.
 * تاریخچه حذف نمی‌شود؛ فقط ردیفِ معکوس به آن اضافه می‌شود.
 */
export interface InvoicePaymentRow {
  id: string;
  method: PaymentMethod;
  amount: number;
  note: string | null;
  createdAt: string;
}

/**
 * وضعیتِ تسویهٔ فاکتور — خوراکِ پنلِ «اصلاح نحوهٔ پرداخت».
 *
 * `blockedReason` پیامِ آمادهٔ فارسی است: چرا نمی‌شود اصلاح کرد. پنل همان را
 * نشان می‌دهد، پس کاربر هیچ‌وقت با یک دکمهٔ خاموشِ بی‌توضیح روبه‌رو نمی‌شود.
 */
export interface InvoiceSettlement {
  invoice: {
    id: string;
    number: number;
    status: InvoiceStatus;
    total: number;
    paidAmount: number;
    dueAmount: number;
    dueDate: string | null;
    customerId: string | null;
    customer: {
      id: string;
      firstName: string;
      lastName: string | null;
      fullName: string;
    } | null;
  };
  payments: InvoicePaymentRow[];
  /** جمعِ خالصِ هر روش — نقد/کارت/نسیه. */
  byMethod: { method: PaymentMethod; amount: number }[];
  /** نقدی که واقعاً گرفته شده (نقد + کارت). */
  received: number;
  credit: number;
  canRecompose: boolean;
  blockedReason: string | null;
  /** فاکتور مشتری ندارد؛ برای نسیه‌کردن باید مشتری انتخاب شود. */
  needsCustomer: boolean;
  editableMethods: PaymentMethod[];
}

/** تقسیمِ نهاییِ پرداخت — همان چیزی که پنل می‌فرستد. */
export interface RecomposePaymentsDto {
  idempotencyKey: string;
  reason?: string;
  customerId?: string;
  payments: { method: PaymentMethod; amount: number }[];
}

// =====================================================
// ماژول منابع انسانی، کارگزینی و حقوق و دستمزد (HR & Payroll)
// =====================================================

export interface DepartmentRow {
  managerUserId?: string | null;
  id: string;
  name: string;
  code: string;
  description?: string | null;
  managerName?: string | null;
  isActive: boolean;
  createdAt: string;
  _count?: { employees: number };
}

export interface EmployeeRow {
  userId?: string | null;
  avatarAssetId?: string | null;
  id: string;
  personnelCode: string;
  firstName: string;
  lastName: string;
  nationalId: string;
  birthCertificate?: string | null;
  fatherName?: string | null;
  birthDate?: string | null;
  mobile: string;
  emergencyPhone?: string | null;
  bloodType?: string | null;
  gender?: 'MALE' | 'FEMALE' | null;
  militaryStatus?: string | null;
  address?: string | null;
  insuranceNumber?: string | null;
  bankAccount?: string | null;
  iban?: string | null;
  maritalStatus: 'SINGLE' | 'MARRIED';
  childrenCount: number;
  hireDate: string;
  terminationDate?: string | null;
  isActive: boolean;
  jobTitle: string;
  departmentId?: string | null;
  department?: DepartmentRow | null;
  contracts?: EmployeeContractRow[];
  payrollSlips?: PayrollSlipRow[];
  leaves?: EmployeeLeaveRow[];
  salaryAdvances?: SalaryAdvanceRow[];
  user?: {
    id: string;
    username: string;
    fullName: string;
    role: string;
    avatarAssetId?: string | null;
    workTasksAssigned?: Array<{
      id: string;
      kind: string;
      status: string;
      priority: string;
      note?: string | null;
      createdAt: string;
      updatedAt: string;
    }>;
  } | null;
  notes?: string | null;
  warehousePerformance?: {
    totalTasksInvolved: number;
    completedTasksCount: number;
    itemsDoneCount: number;
    itemsDoneQty: number;
    tasks: Array<{
      id: string;
      kind: string;
      status: string;
      priority: string;
      note?: string | null;
      createdAt: string;
      updatedAt: string;
      assignedToId?: string | null;
      assignees?: Array<{ userId: string }>;
      _count?: { items: number };
      items?: Array<{
        id: string;
        quantity: number;
        status: string;
        doneAt?: string | null;
      }>;
    }>;
  };
  _count?: { contracts: number; payrollSlips: number };
  createdAt: string;
}

export interface EmployeeDocumentPageRow {
  id: string;
  pageNumber: number;
  side?: 'FRONT' | 'BACK' | 'SINGLE' | null;
  createdAt: string;
  asset: {
    mimeType?: string | null;
    bytes?: number | null;
    fileName?: string | null;
  };
}

export type EmployeeDocumentType =
  | 'BIRTH_CERTIFICATE'
  | 'NATIONAL_ID'
  | 'CHEQUE'
  | 'CONTRACT'
  | 'OTHER';

export interface EmployeeDocumentRow {
  id: string;
  employeeId: string;
  type: EmployeeDocumentType;
  title: string;
  notes?: string | null;
  chequeNumber?: string | null;
  chequeAmount?: number | null;
  chequeCurrency?: 'RIAL' | 'TOMAN' | null;
  createdAt: string;
  updatedAt: string;
  pages: EmployeeDocumentPageRow[];
}

export interface HrOnboardingCapabilities {
  canViewDocuments: boolean;
  canManageHr: boolean;
  canLinkAccount: boolean;
  canCreateAccount: boolean;
  canAssignRole: boolean;
  allowedRoles: string[];
}

export interface HrOnboardingAccountResult {
  mode: 'NONE' | 'LINK' | 'CREATE';
  linked: boolean;
  created: boolean;
  id?: string;
  userId?: string;
  username?: string;
  fullName?: string | null;
  role?: string;
  /** فقط در همان پاسخ موفقِ ساخت حساب برمی‌گردد و جایی ذخیره نمی‌شود. */
  initialPassword?: string;
}

export interface HrOnboardingResult {
  employee: EmployeeRow;
  contract: EmployeeContractRow;
  documents: Array<EmployeeDocumentRow & { clientDocId?: string | null }>;
  account: HrOnboardingAccountResult;
  idempotentReplay: boolean;
}

export interface EmployeeContractRow {
  id: string;
  contractNumber: string;
  employeeId: string;
  contractType: string;
  decreeType?: string;
  decreeTitle?: string | null;
  customDecreeLabel?: string | null;
  customContractLabel?: string | null;
  startDate: string;
  endDate?: string | null;
  issueDate?: string;
  baseDailySalary: number;
  baseMonthlySalary: number;
  housingAllowance: number;
  groceryAllowance: number;
  childAllowancePerChild: number;
  maritalAllowance: number;
  seniorityAllowance?: number;
  responsibilityAllowance?: number;
  specialAllowance: number;
  educationDegree?: string | null;
  notes?: string | null;
  isActive: boolean;
  employee?: EmployeeRow;
  createdAt: string;
}

export interface HrStatsRow {
  totalActiveEmployees: number;
  totalInactiveEmployees: number;
  totalDepartments: number;
  totalActiveContracts: number;
  insuredCount: number;
  totalMonthlyPayrollCost: number;
  averageSalary: number;
  departmentBreakdown: { id: string; name: string; count: number }[];
}

export interface PayrollPeriodRow {
  id: string;
  year: number;
  month: number;
  title: string;
  status: 'DRAFT' | 'CALCULATED' | 'FINALIZED' | 'PAID';
  totalGrossPay: number;
  totalNetPay: number;
  totalWorkerInsurance: number;
  totalEmployerInsurance: number;
  totalIncomeTax: number;
  slipsCount: number;
  createdAt: string;
}

export interface PayrollSlipRow {
  id: string;
  periodId: string;
  period?: PayrollPeriodRow;
  employeeId: string;
  employee: EmployeeRow;
  contractId?: string | null;
  contract?: EmployeeContractRow | null;
  workingDays: number;
  overtimeHours: number;
  holidayHours?: number;
  nightShiftHours?: number;
  delayHours: number;
  leaveDays: number;
  unpaidLeaveDays?: number;
  absenceDays: number;
  baseSalaryEarned: number;
  housingAllowance: number;
  groceryAllowance: number;
  childAllowance: number;
  maritalAllowance: number;
  overtimePay: number;
  holidayPay?: number;
  nightShiftPay?: number;
  missionAllowance?: number;
  bonusAndPerks: number;
  totalGrossSalary: number;
  workerInsurance: number;
  employerInsurance: number;
  incomeTax: number;
  loanDeductions: number;
  otherDeductions: number;
  delayDeduction?: number;
  totalDeductions: number;
  netPayable: number;
  totalEmployerCost: number;
  isManuallyEdited?: boolean;
  status: string;
  paidAt?: string | null;
  paymentReference?: string | null;
  voucherId?: string | null;
  updatedAt?: string;
  createdAt: string;
}

export interface TaminDisketteResult {
  periodTitle: string;
  year: number;
  month: number;
  insuredCount: number;
  totalWage: number;
  totalWorkerIns: number;
  totalEmployerIns: number;
  totalPayment: number;
  dskworFilename: string;
  dskworContent: string;
  dskkarFilename: string;
  dskkarContent: string;
}

export interface PayaPaymentFileResult {
  periodTitle: string;
  fileName: string;
  csvContent: string;
  recordCount: number;
  totalAmount: number;
  skippedPaidCount?: number;
  skippedDraftCount?: number;
  missingIbanCount: number;
  missingIbanEmployees: Array<{
    id: string;
    name: string;
    personnelCode: string;
    netPayable: number;
  }>;
}

// =====================================================
// ماژول خدمات پس از فروش و تعمیرگاه (After-Sales & Repairs)
// =====================================================

export interface RepairOrderRow {
  id: string;
  orderNumber: string;
  customerId: string;
  customer: {
    id: string;
    firstName: string;
    lastName?: string | null;
    searchName: string;
    address?: string | null;
  };
  technicianId?: string | null;
  technician?: {
    id: string;
    fullName: string;
  } | null;
  deviceType: string;
  brandAndModel: string;
  serialNumber?: string | null;
  accessories?: string | null;
  customerProblem: string;
  technicalReport?: string | null;
  status:
    | 'RECEIVED'
    | 'DIAGNOSING'
    | 'ESTIMATED'
    | 'APPROVED'
    | 'REPAIRING'
    | 'QC_TESTING'
    | 'READY'
    | 'DELIVERED'
    | 'CANCELLED';
  isUnderWarranty: boolean;
  warrantyExpireDate?: string | null;
  laborCost: number;
  partsCost: number;
  discountAmount: number;
  totalAmount: number;
  depositPaid: number;
  balanceDue: number;
  receivedAt: string;
  estimatedReadyAt?: string | null;
  deliveredAt?: string | null;
  notes?: string | null;
  repairItems?: RepairItemRow[];
  createdAt: string;
}

export interface RepairItemRow {
  id: string;
  repairOrderId: string;
  productId: string;
  product: {
    id: string;
    name: string;
    sku: string;
    unit: string;
  };
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  hasOldPart: boolean;
  createdAt: string;
}

// =====================================================
// ماژول یکپارچه‌سازی، وب‌هوک‌ها و هوش تجاری (Integrations, Webhooks & BI)
// =====================================================

export interface IntegrationConfigRow {
  id: string;
  type: string;
  name: string;
  apiUrl: string;
  apiKey?: string | null;
  apiSecret?: string | null;
  syncInventory: boolean;
  syncPrices: boolean;
  autoCreateInvoice: boolean;
  isActive: boolean;
  lastSyncAt?: string | null;
  status: 'CONNECTED' | 'ERROR' | 'DISABLED';
  lastError?: string | null;
  createdAt: string;
}

export interface WebhookEndpointRow {
  id: string;
  name: string;
  targetUrl: string;
  secret: string;
  events: string[];
  isActive: boolean;
  createdAt: string;
  _count?: { logs: number };
}

export interface WebhookLogRow {
  id: string;
  endpointId: string;
  endpoint?: { name: string; targetUrl: string };
  event: string;
  payload: any;
  statusCode?: number | null;
  responseBody?: string | null;
  durationMs?: number | null;
  isSuccess: boolean;
  createdAt: string;
}

export interface BiExecutiveMetrics {
  totalRevenue: number;
  grossRevenue?: number;
  returnsAmount?: number;
  averageOrderValue: number;
  invoiceCount: number;
  productsCount: number;
  categoriesCount: number;
  prodOrdersCount: number;
  productionFulfillmentRate: number | null;
  repairOrdersCount: number;
  repairCompletedCount?: number;
  repairRevenue: number;
  repairEstimatedRevenue?: number;
  payrollExpense: number;
  payrollMeta?: {
    registeredExpense: number;
    periodExpense: number;
    isProrated: boolean;
    calculatedDays: number;
    hasData: boolean;
  };
  costOfGoodsSold?: number;
  grossProfit: number;
  grossProfitMargin: number | null;
  inventoryTurnoverRatio: number | null;
  customerRetentionRate: number | null;
}

// =====================================================
// =====================================================
// کتابخانهٔ طراحی و ساخت کاردو (Design Library)
// =====================================================

export interface DesignTemplateRow {
  id: string;
  code: string;
  baseCode?: string | null;
  nameFa: string;
  family: string;
  style: string;
  version: string;
  category: string;
  description?: string | null;
  productTypes: string[];
  tags: string[];
  params: any;
  defaults: any;
  spec?: any | null;
  sourceKind: string;
  sourceLabel?: string | null;
  sourceUrl?: string | null;
  license: string;
  attribution?: string | null;
  isActive: boolean;
  createdById?: string | null;
  createdByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

// صنایع چوب، ام‌دی‌اف و خط تولید کارگاهی (Wood Industry & Shop-Floor)
// =====================================================

export interface CuttingListItemRow {
  id: string;
  productionOrderId: string;
  partName: string;
  partIdKey?: string | null;
  materialType: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  quantity: number;
  grainDirection: string;
  edgeL1?: string | null;
  edgeL2?: string | null;
  edgeW1?: string | null;
  edgeW2?: string | null;
  barcode: string;
  isCut: boolean;
  isEdged: boolean;
  isCncDone: boolean;
  isAssembled: boolean;
  currentStationCode?: string | null;
  completedStations?: string[];
  pieceStatuses?: any[] | null;
  lastPieceNumber?: number | null;
  pieceStartSeq?: number | null;
  pieceEndSeq?: number | null;
  pieceBarcodes?: string[] | null;
  /** نسخهٔ ثابت شناسنامهٔ طراحی و ساخت در لحظهٔ ثبت سفارش */
  designSnapshot?: any | null;
  printCount?: number;
  lastPrintedAt?: string | null;
  reprintReason?: string | null;
  status: string;
  notes?: string | null;
  createdAt: string;
  totalOrderPieces?: number;
  productionOrder?: {
    code: string;
    customerName?: string | null;
    projectTitle?: string | null;
    lastPieceNumber?: number;
    product?: { name: string };
  };
}

export interface CncReviewOp {
  opId: string;
  label: string;
  type: string;
  depthMm: number | null;
  depthSource: string;
  toolFamily: string | null;
  machineProfileId: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
}

export interface CncReviewItem {
  cuttingItemId: string;
  partName: string;
  pieceBarcodes: string[];
  thicknessMm: number;
  designSnapshot: any;
  ops: CncReviewOp[];
  ready: boolean;
  blockers: string[];
}

export interface CncReviewMachine {
  id: string;
  name: string;
  code: string;
  source?: "MACHINE" | "WORKSTATION";
  operatorName?: string | null;
}

export interface OrderCncReviewResponse {
  items: CncReviewItem[];
  machines: CncReviewMachine[];
  cncPendingApprovalCount: number;
}

export interface ApproveOrderCncOpsDto {
  items: Array<{
    cuttingItemId: string;
    ops: Array<{
      opId: string;
      depthMm?: number | null;
      toolFamily?: string | null;
      machineProfileId?: string | null;
    }>;
  }>;
}

export interface ApproveOrderCncOpsResponse {
  items: Array<{
    cuttingItemId: string;
    ready: boolean;
    blockers: string[];
  }>;
  cncPendingApprovalCount: number;
}

export interface StationHandoverLogRow {
  id: string;
  productionOrderId: string;
  partId?: string | null;
  fromStationCode: string;
  toStationCode: string;
  fromStationId?: string | null;
  toStationId?: string | null;
  operatorName: string;
  operatorUserId?: string | null;
  status: 'ACCEPTED' | 'DEFECT_REPORTED' | 'REWORK' | 'SCRAPPED' | 'MANAGER_REVIEW';
  defectReason?: string | null;
  defectNotes?: string | null;
  photoUrl?: string | null;
  createdAt: string;
}

export interface PartBarcodePrintLogRow {
  id: string;
  partId: string;
  barcode: string;
  printedBy: string;
  userId?: string | null;
  reason: string;
  notes?: string | null;
  printedAt: string;
}

export interface ShopfloorMatrixItem {
  customRoute?: string[];
  incomingReview?: StationIncomingReviewState | null;
  orderId: string;
  orderCode: string;
  customerName: string;
  projectTitle: string;
  progressPercent: number;
  currentStage: string | null;
  intakeStage?: OrderIntakeStage | null;
  quoteValidUntil?: string | null;
  isProforma?: boolean | null;
  priority: number;
  dueDate?: string | null;
  isDelayed?: boolean;
  totalParts: number;
  cncPendingApprovalCount?: number;
  chatGroup?: { id: string; channelId: string; name: string } | null;
  stationStatuses: {
    stationCode: string;
    stationName: string;
    color?: string | null;
    icon?: string | null;
    inRoute: boolean;
    isCurrent: boolean;
    isCompleted: boolean;
    isPending: boolean;
  }[];
}

export interface ShopfloorMatrixResponse {
  workstations: WorkstationRow[];
  totalActiveOrders: number;
  matrix: ShopfloorMatrixItem[];
}

export interface StationQueueResponse {
  station: WorkstationRow | null;
  ordersCount: number;
  orders: (ProductionOrderRow & {
    spentMinutes: number;
    allocatedMinutes: number;
    isStationDelayed: boolean;
    totalOrderPieces?: number;
    sheetPlanItems?: CuttingListItemRow[];
    cuttingListItems?: CuttingListItemRow[];
  })[];
}

export type StationHistoryEventKind =
  | "PASSED"
  | "DEFECT"
  | "RETURNED_FOR_REWORK"
  | "SCAN";

export type StationHistoryStatusFilter = "ALL" | "PASSED" | "DEFECT" | "SCAN";

export interface StationHistoryQueryParams {
  q?: string;
  orderId?: string;
  status?: StationHistoryStatusFilter;
  from?: string;
  to?: string;
  limit?: number;
}

export interface StationHistoryPieceEntry {
  key: string;
  partId: string;
  partName: string;
  pieceIndex: number;
  quantity: number;
  pieceBarcode: string;
  materialType: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  eventKind: StationHistoryEventKind;
  status: string;
  source: "HANDOVER" | "PIECE_STATE" | "SCAN" | "FINAL_PACK";
  passedAt: string;
  operatorName: string | null;
  nextStationCode: string | null;
  nextStationLabel: string | null;
  currentStationCode: string | null;
  currentStationLabel: string | null;
  currentPieceStatus: string | null;
  defectReason: string | null;
  defectNotes: string | null;
  disposition: string | null;
  notes: string | null;
  collaborators?: Array<{
    userId: string;
    operatorName: string;
    role: string;
    sharePercent: number;
  }>;
}

export interface StationHistoryOrderEntry {
  orderId: string;
  orderCode: string;
  shortCode: string | null;
  customerName: string;
  projectTitle: string | null;
  orderStatus: string;
  currentStage: string | null;
  currentStageLabel: string;
  progressPercent: number;
  stationApplicablePieces: number;
  passedPiecesCount: number;
  remainingPiecesCount: number;
  defectEventsCount: number;
  isStationComplete: boolean;
  lastActivityAt: string;
  operators: string[];
  pieces: StationHistoryPieceEntry[];
}

export interface StationHistoryEventEntry {
  id: string;
  eventKind: StationHistoryEventKind;
  source: "HANDOVER" | "SCAN" | "STAGE_UPDATE" | "PIECE_STATE";
  timestamp: string;
  orderId: string | null;
  orderCode: string | null;
  customerName: string | null;
  projectTitle: string | null;
  partId: string | null;
  partName: string | null;
  pieceIndex: number | null;
  pieceBarcode: string | null;
  dimensions: string | null;
  materialType: string | null;
  fromStationCode: string | null;
  fromStationLabel: string | null;
  toStationCode: string | null;
  toStationLabel: string | null;
  operatorName: string | null;
  status: string;
  disposition: string | null;
  defectReason: string | null;
  defectNotes: string | null;
  message: string | null;
}

export interface StationHistorySummary {
  totalOrders: number;
  completedOrders: number;
  partialOrders: number;
  totalPassedPieces: number;
  todayOrders: number;
  todayPieces: number;
  defectEventsCount: number;
  scanEventsCount: number;
  totalEvents: number;
}

export interface StationHistoryResponse {
  stationCode: string;
  stationLabel: string;
  station: WorkstationRow | null;
  summary: StationHistorySummary;
  orders: StationHistoryOrderEntry[];
  events: StationHistoryEventEntry[];
}

export interface CreateWorkstationDto {
  code: string;
  name: string;
  description?: string;
  hourlyRate?: number;
  capacityMinutesPerDay?: number;
  assignedUserId?: string | null;
  color?: string;
  icon?: string;
  sortOrder?: number;
  requiresInspection?: boolean;
}

export interface UpdateWorkstationDto
  extends Omit<Partial<CreateWorkstationDto>, "code"> {
  teamMembers?: WorkstationTeamMember[];
  status?: WorkstationStatus;
  isActive?: boolean;
}

export interface CollaborationOperator {
  id: string;
  username: string;
  fullName?: string | null;
  role: string;
}

export interface StationCollaboratorRow {
  id: string;
  productionOrderId: string;
  stationCode: string;
  userId: string;
  operatorName: string;
  role: "LEAD" | "HELPER" | string;
  roleTitle?: string | null;
  status: "ACTIVE" | "FINISHED" | string;
  sharePercent: number | null;
  effectiveSharePercent?: number;
  accumulatedMinutes?: number;
  liveMinutes?: number;
  startedAt?: string | null;
  endedAt?: string | null;
  addedByUserId?: string | null;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface JoinCollaborationDto {
  productionOrderId?: string;
  orderOrPartBarcode?: string;
  stationCode: string;
  helperUserId?: string;
  role?: "LEAD" | "HELPER";
  sharePercent?: number;
  notes?: string;
}

export interface FinishCollaborationDto {
  notes?: string;
}

export interface UpdateCollaborationSharesDto {
  productionOrderId: string;
  stationCode: string;
  shares: Array<{
    userId: string;
    sharePercent: number;
  }>;
}

export interface ApplyStationTeamResponse {
  order?: {
    id: string;
    code: string;
    status?: string;
    projectTitle?: string | null;
    customerName?: string | null;
  };
  stationCode: string;
  appliedCount?: number;
  collaborators: StationCollaboratorRow[];
}

export interface UpdateOrderRouteDto {
  customRoute: string[];
  estimatedMinutes?: number;
  notes?: string;
  expectedUpdatedAt?: string;
  expectedRoute?: string[];
  transferDestinationStationCode?: string;
  transferReason?: string;
}

export interface StationHandoverDto {
  productionOrderId: string;
  partId?: string;
  fromStationCode: string;
  toStationCode: string;
  operatorName?: string;
  pieceIndex?: number;
  status: 'ACCEPTED' | 'DEFECT_REPORTED' | 'REWORK' | 'SCRAPPED' | 'MANAGER_REVIEW';
  defectReason?: string;
  defectNotes?: string;
  disposition?: string;
  photoUrl?: string;
}

export interface ReprintPartBarcodeDto {
  requestId?: string;
  pieceIndex?: number;
  action?: 'ISSUE' | 'REPRINT';
  reason?: 'DAMAGED_LABEL' | 'REWORK' | 'REPLACEMENT' | 'INITIAL' | string;
  notes?: string;
  printedBy?: string;
}

export interface IssuePieceLabelDto {
  requestId: string;
  pieceIndex?: number;
  action?: 'ISSUE' | 'REPRINT';
  reason?: string;
  notes?: string;
  printedBy?: string;
}

export interface WoodOrderProfileRow {
  id: string;
  productionOrderId: string;
  itemType: string;
  title: string;
  dimensions: string;
  quantity: number;
  unit: string;
  supplierName?: string | null;
  barcode: string;
  status: string;
  notes?: string | null;
  createdAt: string;
  productionOrder?: { code: string };
}

export interface ProductionScanLogRow {
  id: string;
  productionOrderId?: string | null;
  barcode: string;
  stationCode: string;
  operatorName: string;
  action: string;
  isSuccess: boolean;
  scannedAt: string;
  productionOrder?: { code: string } | null;
}

export interface ProductionMatrixRow {
  customRoute?: string[];
  incomingReview?: StationIncomingReviewState | null;
  id: string;
  code: string;
  productName: string;
  targetQuantity: number;
  priority: string | number;
  status: string;
  dueDate?: string | null;
  customerId?: string | null;
  referrerId?: string | null;
  projectOrigin?: "DIRECT" | "COLLABORATOR_REFERRAL" | string | null;
  customerType?: "B2B" | "B2C" | string;
  customerName?: string;
  customerPhone?: string | null;
  endClientName?: string | null;
  projectTitle?: string;
  assignedInstaller?: string;
  installerPhone?: string | null;
  currentStage?: string;
  totalParts: number;
  cutCount: number;
  edgeCount: number;
  cncCount: number;
  assembledCount: number;
  progressPercent: number;
  customer?: {
    id: string;
    fullName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
  } | null;
  referrer?: {
    id: string;
    fullName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
  } | null;
}

export interface OrderCuttingRowDto {
  partName: string;
  partIdKey?: string | null;
  materialType: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  quantity: number;
  grainDirection?: string;
  edgeL1?: string;
  edgeL2?: string;
  edgeW1?: string;
  edgeW2?: string;
  notes?: string;
  designSnapshot?: Record<string, unknown>;
}

export interface RecordOrderMeasurementDto {
  technicalReadinessStatus: "READY_DESIGN" | "COLLABORATOR_DIMENSIONS";
  cuttingRows: OrderCuttingRowDto[];
  initialMaterialsPatch?: Record<string, unknown>;
}

export interface QuoteWoodOrderDto {
  salePrice: number;
  depositRequired?: number;
  validityDays?: number;
  priceLines?: Record<string, unknown>[];
  pricingSummary?: Record<string, unknown>;
}

export interface ConfirmWoodOrderDto {
  salePrice?: number;
  depositRequired?: number;
}

export type ConfirmWoodOrderResponse = ProductionOrderRow & {
  quoteExpired: boolean;
  quoteWarning?: string;
};

export interface AuthorizeProductionDto {
  authorizedBy?: string;
  reason?: string;
  customRoute?: string[];
  incomingReview?: StationIncomingReviewState | null;
  assignedInstaller?: string;
  installerPhone?: string;
  driverName?: string;
  projectGroupMemberIds?: string[];
  acknowledgeDfmWarnings?: boolean;
}

export interface CreateWoodOrderDto {
  cuttingRows?: Array<{
    partName: string; materialType: string; lengthMm: number; widthMm: number; thicknessMm: number; quantity: number;
    grainDirection?: string; edgeL1?: string; edgeL2?: string; edgeW1?: string; edgeW2?: string;
    notes?: string; designSnapshot?: any;
  }>;
  bomId?: string;
  id?: string;
  code?: string;
  clientRequestId?: string;
  crmLeadId?: string;
  status?: string;
  customerId?: string;
  referrerId?: string;
  referrerName?: string;
  referrerPhone?: string;
  projectOrigin?: "DIRECT" | "COLLABORATOR_REFERRAL" | string;
  customerType?: "B2B" | "B2C";
  customerName?: string;
  customerPhone?: string;
  endClientName?: string;
  projectTitle?: string;
  assignedInstaller?: string;
  installerPhone?: string;
  driverName?: string;
  productId?: string;
  targetQuantity?: number;
  priority?: number;
  dueDate?: string;
  deliveryDestination?: "NOT_SPECIFIED" | "WORKSHOP" | "PROJECT_ADDRESS" | string;
  deliveryAddress?: string | null;
  projectAddress?: string;
  requiredServices?: string[];
  hardwareScope?: HardwareScope | null;
  initialMaterials?: any;
  notes?: string;
  sendSms?: boolean;
  customRoute?: string[];
  incomingReview?: StationIncomingReviewState | null;
  estimatedMinutes?: number;
  salePrice?: number;
  depositRequired?: number;
  validityDays?: number;
  isProforma?: boolean;
  totalCost?: number;
  totalMaterialCost?: number;
  totalLaborCost?: number;
}

export interface AdvanceStageDto {
  stage: string;
  operatorName: string;
  notes?: string;
}

export interface MaterialsFeasibilityResult {
  productionOrderId: string;
  orderCode: string;
  hasShortage: boolean;
  feasibilityStatus: "READY_FOR_PRODUCTION" | "REQUIRES_PURCHASE" | "PENDING_SPECIFICATIONS";
  materials: Array<{
    materialName: string;
    unit: string;
    requiredQty: number;
    stockQty: number;
    shortageQty: number;
    status: "AVAILABLE" | "SHORTAGE";
  }>;
}

export interface InboundReceiptRow {
  id: string;
  receiptNumber: string;
  supplierName: string;
  driverName?: string | null;
  truckPlate?: string | null;
  waybillNumber?: string | null;
  warehouseId: string;
  status: "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED" | "CANCELLED";
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  notes?: string | null;
  itemCount: number;
  itemsJson?: Array<{
    productId?: string;
    name: string;
    quantity: number;
    unit?: string;
    dimensions?: string;
  }> | null;
  createdAt: string;
  warehouse?: { id: string; name: string; code: string };
}

export interface CreateInboundReceiptDto {
  supplierName: string;
  driverName?: string;
  truckPlate?: string;
  waybillNumber?: string;
  warehouseId: string;
  itemCount?: number;
  notes?: string;
  items?: Array<{
    productId?: string;
    name: string;
    quantity: number;
    unit?: string;
    dimensions?: string;
  }>;
}

export interface VerifyInboundReceiptDto {
  verifiedBy: string;
  status: "VERIFIED" | "REJECTED";
  notes?: string;
}

export interface UpdateInboundReceiptDto {
  supplierName?: string;
  driverName?: string;
  truckPlate?: string;
  waybillNumber?: string;
  warehouseId?: string;
  itemCount?: number;
  notes?: string;
  status?: "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED" | "CANCELLED";
  items?: Array<{
    productId?: string;
    name: string;
    quantity: number;
    unit?: string;
    thicknessMm?: number;
    dimensions?: string;
  }>;
}

export interface AdjustInboundReceiptQuantityDto {
  itemIndex?: number;
  delta?: number;
  quantity?: number;
  note?: string;
  active?: boolean;
}

export interface InstallationOrderRow {
  id: string;
  orderNumber: string;
  productionOrderId?: string | null;
  customerId?: string | null;
  projectAddress: string;
  customerName: string;
  contactPhone: string;
  driverName?: string | null;
  installerLead?: string | null;
  scheduledDate: string;
  installedAt?: string | null;
  actualCompletedDate?: string | null;
  status: string;
  completionNotes?: string | null;
  customerSignature?: boolean;
  satisfactionScore?: number | null;
  notes?: string | null;
  createdAt: string;
  productionOrder?: {
    id?: string;
    code: string;
    projectTitle?: string;
    customerType?: string;
    customerName?: string;
    endClientName?: string | null;
  } | null;
}

export interface UpdateInstallationStatusDto {
  status: string;
  completionNotes?: string;
  customerSignature?: boolean;
  destination?: string; // PROJECT_ADDRESS, WORKSHOP
  driverName?: string;
  requiresInstallation?: boolean;
  items?: {
    partId: string;
    partName: string;
    pieceIndex?: number;
    quantity: number;
    status: 'DELIVERED' | 'SHORTAGE' | 'REJECTED';
    defectReason?: string;
  }[];
}

// =====================================================
// خزانه‌داری، حساب‌های بانکی و چک‌های صیادی (Treasury & Cheques)
// =====================================================

export interface TreasuryAccountRow {
  id: string;
  name: string;
  type: 'BANK' | 'CASH_DESK' | 'PETTY_CASH';
  accountNumber?: string | null;
  iban?: string | null;
  bankName?: string | null;
  branchName?: string | null;
  balance: number;
  posTerminalId?: string | null;
  isActive: boolean;
  notes?: string | null;
  createdAt: string;
  _count?: {
    depositedCheques: number;
    inTransactions: number;
    outTransactions: number;
  };
}

/** نگاشت روش پرداخت به حساب خزانه. */
export interface TreasuryPaymentRuleRow {
  method: PaymentMethod;
  treasuryAccountId: string;
  treasuryAccount?: {
    id: string;
    name: string;
    type: string;
    isActive: boolean;
  };
}

export interface SayadChequeRow {
  id: string;
  number: string;
  sayadId?: string | null;
  sayadStatus?: "UNREGISTERED" | "REGISTERED" | "CONFIRMED" | "REJECTED" | string;
  /** اگر چک از فاکتور/رسید آمده باشد، سند و دفترش در ماژول فروش است. */
  paymentId?: string | null;
  receiptPaymentId?: string | null;
  chequeType: 'RECEIVABLE' | 'PAYABLE';
  amount?: number | null;
  effectiveAmount: number;
  bankName?: string | null;
  branch?: string | null;
  holderName?: string | null;
  drawerNationalId?: string | null;
  customerId?: string | null;
  referrerId?: string | null;
  projectOrigin?: string | null;
  deliveryDestination?: string | null;
  deliveryAddress?: string | null;
  requiredServices?: string[];
  hardwareScope?: HardwareScope | null;
  initialMaterials?: any;
  customer?: Customer | null;
  referrer?: Customer | null;
  customerName?: string | null;
  dueDate: string;
  status: 'IN_HAND' | 'DEPOSITED' | 'CASHED' | 'BOUNCED' | 'PASSED' | 'RETURNED' | 'CANCELLED';
  targetAccountId?: string | null;
  targetAccount?: { id: string; name: string; bankName?: string | null } | null;
  bouncedAt?: string | null;
  bounceReason?: string | null;
  endorsedTo?: string | null;
  endorsedAt?: string | null;
  settledAt?: string | null;
  note?: string | null;
  createdAt: string;
}

export interface ChequeAnalytics {
  inHandAmount: number;
  inHandCount: number;
  depositedAmount: number;
  depositedCount: number;
  cashedAmount: number;
  cashedCount: number;
  bouncedAmount: number;
  bouncedCount: number;
  overdueCount: number;
  overdueAmount: number;
  upcomingDueCount: number;
  upcomingDueAmount: number;
  totalTrackedCount: number;
}

export interface TreasuryTransactionRow {
  id: string;
  transactionNumber: string;
  type: string;
  sourceAccountId?: string | null;
  targetAccountId?: string | null;
  sourceAccount?: { name: string; type: string } | null;
  targetAccount?: { name: string; type: string } | null;
  amount: number;
  trackingCode?: string | null;
  transactionDate: string;
  description: string;
  createdAt: string;
}

// ─────────────────────────────────────────────────────────────
// قرارداد پروژه‌های دکوراسیون، کابینت و پرداخت‌های مرحله‌ای
// ─────────────────────────────────────────────────────────────

export interface ProjectPaymentRow {
  id: string;
  contractId: string;
  milestoneId?: string | null;
  amount: number;
  method: string; // CASH, CARD_READER, TRANSFER, CHEQUE
  trackingCode?: string | null;
  chequeNumber?: string | null;
  chequeDueDate?: string | null;
  chequeBank?: string | null;
  paidAt: string;
  verifiedBy?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface ProjectMilestoneRow {
  id: string;
  contractId: string;
  stepNumber: number;
  title: string;
  percentage: number;
  amount: number;
  dueStage?: string | null;
  status: "PENDING" | "DUE" | "PAID" | "OVERDUE";
  paidAmount: number;
  dueDate?: string | null;
  paidAt?: string | null;
  notes?: string | null;
  payments?: ProjectPaymentRow[];
}

export interface ProjectContractRow {
  id: string;
  contractNumber: string;
  productionOrderId: string;
  totalAmount: number;
  paidAmount: number;
  discount: number;
  tax: number;
  terms?: string | null;
  warrantyMonths: number;
  status: "DRAFT" | "ACTIVE" | "COMPLETED" | "SUSPENDED" | "TERMINATED";
  signedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  hasStageBlock?: boolean;
  blockReason?: string | null;
  remainingAmount?: number;
  productionOrder?: {
    id: string;
    code: string;
    customerType?: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
    endClientName?: string | null;
    projectTitle?: string | null;
    currentStage?: string | null;
    assignedInstaller?: string | null;
    installerPhone?: string | null;
    customerSignatureData?: string | null;
    customerSignedAt?: string | null;
    salePrice?: number | null;
    depositRequired?: number | null;
    totalCost?: number | null;
    intakeStage?: OrderIntakeStage | null;
    isProforma?: boolean | null;
    quoteValidUntil?: string | null;
    designPending?: boolean;
    product?: { name: string };
  };
  milestones?: ProjectMilestoneRow[];
  payments?: ProjectPaymentRow[];
}

export type RecordProjectPaymentResult = ProjectContractRow & {
  releaseBlockedReason: string | null;
};

export interface DriverRow {
  id: string;
  code: string;
  fullName: string;
  mobile: string;
  nationalId?: string | null;
  licenseNumber?: string | null;
  plateNumber: string;
  vehicleType: string;
  isActive: boolean;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateDriverInput {
  code?: string;
  fullName: string;
  mobile: string;
  nationalId?: string;
  licenseNumber?: string;
  plateNumber: string;
  vehicleType: string;
  notes?: string;
}

export interface UpdateDriverInput {
  fullName?: string;
  mobile?: string;
  nationalId?: string;
  licenseNumber?: string;
  plateNumber?: string;
  vehicleType?: string;
  isActive?: boolean;
  notes?: string;
}

export interface WoodProductionOrderSummary {
  customRoute?: string[];
  incomingReview?: StationIncomingReviewState | null;
  id: string;
  code: string;
  customerId?: string | null;
  referrerId?: string | null;
  projectOrigin?: string | null;
  customer?: { id: string; firstName: string; lastName: string | null; fullName?: string; phones?: Array<{ phone: string }> } | null;
  referrer?: { id: string; firstName: string; lastName: string | null; fullName?: string; phones?: Array<{ phone: string }> } | null;
  projectTitle?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  endClientName?: string | null;
  currentStage: string;
  progressPercent: number;
  trackingToken?: string | null;
  estimatedCompletionDate?: string | null;
  status: string;
  intakeStage?: OrderIntakeStage | null;
  quoteValidUntil?: string | null;
  isProforma?: boolean | null;
  salePrice?: number | null;
  depositRequired?: number | null;
  totalCost?: number | null;
  quoteExpired?: boolean;
  lostReason?: string | null;
  lastPieceNumber?: number | null;
  pieceStartSeq?: number | null;
  pieceEndSeq?: number | null;
  pieceBarcodes?: string[] | null;
  cncPendingApprovalCount?: number;
  isPaused?: boolean;
  pauseReason?: string | null;
  pausedAt?: string | null;
  assignedInstaller?: string | null;
  installerPhone?: string | null;
  /** سفارش در انتظار اندازه‌گیری/طراحی است و نباید آزاد شود. */
  designPending?: boolean;
  /** تعداد و جمع کسری‌های بازِ همین سفارش در فهرست کسری. */
  openShortageCount?: number;
  openShortageQuantity?: number;
  createdAt: string;
  product?: { name: string; sku: string };
  installationOrders?: InstallationOrderRow[];
  contract?: any;
  stageUpdates?: ProductionStageUpdateRow[];
  chatGroup?: { id: string; channelId: string; name: string } | null;
}

export interface ProductionStageUpdateRow {
  id: string;
  productionOrderId: string;
  stationCode: string;
  title: string;
  notes?: string | null;
  photos: string[];
  operatorName?: string | null;
  createdAt: string;
}

export interface CreateStageUpdateInput {
  stationCode: string;
  title: string;
  notes?: string;
  photos?: string[];
  operatorName?: string;
  advanceStage?: boolean;
}

// ───────────────────────── پرتی‌های مفید (Offcuts) ─────────────────────────
export interface WoodOffcutRow {
  id: string;
  barcode: string;
  materialType: string;
  colorCode?: string | null;
  coreMaterial?: string | null;
  grainDirection?: "NONE" | "LENGTHWISE" | "WIDTHWISE" | string | null;
  lengthMm: number;
  widthMm: number;
  thicknessMm?: number | null;
  nominalThicknessMm?: number | null;
  measuredThicknessMm?: number | null;
  measurementStatus?: "UNVERIFIED" | "NOMINAL_ONLY" | "CALIPER_VERIFIED" | string;
  isBendable?: boolean;
  areaSqM: number;
  estimatedValue: number;
  status: "AVAILABLE" | "RESERVED" | "CONSUMED" | "SCRAPPED" | string;
  shelfLocation?: string | null;
  sourceOrderId?: string | null;
  consumedInOrderId?: string | null;
  reservedForOrderId?: string | null;
  reservedAt?: string | null;
  consumedAt?: string | null;
  consumedBy?: string | null;
  consumptionRequestId?: string | null;
  notes?: string | null;
  createdAt: string;
  sourceOrder?: { code: string; customerName?: string | null; projectTitle?: string | null } | null;
  consumedOrder?: { code: string; customerName?: string | null; projectTitle?: string | null } | null;
}

export interface CreateOffcutDto {
  materialType: string;
  colorCode?: string;
  coreMaterial?: string;
  grainDirection?: "NONE" | "LENGTHWISE" | "WIDTHWISE";
  lengthMm: number;
  widthMm: number;
  thicknessMm?: number;
  nominalThicknessMm?: number;
  measuredThicknessMm?: number;
  measurementStatus?: "UNVERIFIED" | "NOMINAL_ONLY" | "CALIPER_VERIFIED";
  isBendable?: boolean;
  shelfLocation?: string;
  sourceOrderId?: string;
  estimatedValue?: number;
  barcode?: string;
  notes?: string;
}

export interface UpdateOffcutMeasurementDto {
  nominalThicknessMm?: number | null;
  measuredThicknessMm?: number | null;
  measurementStatus?: "UNVERIFIED" | "NOMINAL_ONLY" | "CALIPER_VERIFIED";
  isBendable?: boolean;
  coreMaterial?: string;
  notes?: string;
}

export interface OffcutPartRequirement {
  cuttingListItemId?: string;
  partName?: string;
  role?: "VISIBLE_FACADE" | "HIDDEN_SUBSTRUCTURE" | "LAMINATION_CORE";
  materialType?: string;
  coreMaterial?: string;
  colorCode?: string;
  grainDirection?: "NONE" | "LENGTHWISE" | "WIDTHWISE";
  thicknessMm?: number;
  thicknessToleranceMm?: number;
  requireCaliperVerified?: boolean;
  requireBendable?: boolean;
  lengthMm?: number;
  widthMm?: number;
  clearanceMm?: number;
}

export interface ConsumeOffcutDto {
  barcode: string;
  consumedInOrderId: string;
  cuttingListItemId?: string;
  part?: OffcutPartRequirement;
  role?: "VISIBLE_FACADE" | "HIDDEN_SUBSTRUCTURE" | "LAMINATION_CORE";
  materialType?: string;
  coreMaterial?: string;
  colorCode?: string;
  grainDirection?: "NONE" | "LENGTHWISE" | "WIDTHWISE";
  thicknessMm?: number;
  thicknessToleranceMm?: number;
  requireCaliperVerified?: boolean;
  requireBendable?: boolean;
  lengthMm?: number;
  widthMm?: number;
  clearanceMm?: number;
  requestId?: string;
  consumedBy?: string;
  notes?: string;
}

export interface OffcutFitCheck {
  key: "material" | "coreMaterial" | "colorCode" | "grainDirection" | "thickness" | "bendability" | "dimensions" | "clearance";
  label: string;
  ok: boolean;
  expected: string | number | null;
  actual: string | number | null;
}

export interface OffcutSuggestion {
  cuttingListItemId: string;
  pieceIndex: number;
  pieceCount: number;
  partName: string;
  partIdKey?: string | null;
  materialType: string;
  role?: "VISIBLE_FACADE" | "HIDDEN_SUBSTRUCTURE" | "LAMINATION_CORE";
  required: OffcutPartRequirement;
  checks: OffcutFitCheck[];
  failedChecks: string[];
  matchScore: number;
  rotated: boolean;
  clearanceMm: number;
  remainingRemnantMm: string;
  offcut: {
    id: string;
    barcode: string;
    materialType: string;
    coreMaterial?: string | null;
    colorCode?: string | null;
    grainDirection?: string | null;
    thicknessMm?: number | null;
    nominalThicknessMm?: number | null;
    measuredThicknessMm?: number | null;
    measurementStatus?: "UNVERIFIED" | "NOMINAL_ONLY" | "CALIPER_VERIFIED" | string;
    isBendable?: boolean;
    lengthMm: number;
    widthMm: number;
    areaSqM: number;
    estimatedValue: number;
    shelfLocation?: string | null;
  };
  requiresBarcodeConfirmation: boolean;
}

export interface OffcutSuggestionsResult {
  readOnly: boolean;
  orderId: string;
  orderCode: string;
  generatedAt: string;
  clearanceMm: number;
  suggestions: OffcutSuggestion[];
  unmatched: Array<{
    cuttingListItemId: string;
    pieceIndex: number;
    pieceCount: number;
    partName: string;
    materialType: string;
    required: OffcutPartRequirement;
    reason: string;
  }>;
  summary: {
    suggestionsCount: number;
    unmatchedCount: number;
    uniqueOffcutsCount: number;
    totalPotentialSaving: number;
  };
}

// ───────────────────────── تخمین هوشمند، تطبیق پرتی و بهینه‌سازی ورق ─────────────────────────
export interface EstimatorPartItem {
  id?: string;
  name: string;
  materialType: string;
  colorCode?: string;
  coreMaterial?: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm?: number;
  quantity?: number;
  pvcEdgesCount?: number;
  grainDirection?: "NONE" | "LENGTHWISE" | "WIDTHWISE";
}

export interface SmartMaterialEstimateDto {
  parts: EstimatorPartItem[];
  sheetLengthMm?: number;
  sheetWidthMm?: number;
  sheetPriceRials?: number;
  cutPricePerSheet?: number;
  pvcPricePerMeter?: number;
  clearanceMm?: number;
  customerId?: string;
}

export interface SmartMaterialOptimizationResult {
  summary: {
    totalPiecesCount: number;
    totalNetAreaSqM: number;
    totalPvcMeters: number;
    partsFromOffcutsCount: number;
    partsFromNewSheetsCount: number;
    offcutCoveragePercent: number;
    requiredFullSheets: number;
    wasteReductionScore: number;
  };
  warehouseStatus: {
    productName: string;
    productSku: string | null;
    currentStockQty: number | null;
    minStockThreshold: number | null;
    projectedStockAfterOrder: number | null;
    isBelowMinStock: boolean;
    statusLevel: "CRITICAL_SHORTAGE" | "SAFE" | "UNMATCHED_PRODUCT" | string;
    alertMessage: string;
  };
  costSummary: {
    rawSheetPrice: number;
    fullSheetsGrossCost: number;
    offcutSavingsRials: number;
    servicesCost: number;
    totalNetEstimatedCost: number;
  };
  partsAllocation: Array<{
    pieceName: string;
    materialType: string;
    colorCode?: string;
    dimensions: string;
    lengthMm: number;
    widthMm: number;
    thicknessMm: number;
    pvcEdgesCount: number;
    source: "OFFCUT" | "NEW_SHEET";
    offcut?: {
      id: string;
      barcode: string;
      shelfLocation?: string;
      lengthMm: number;
      widthMm: number;
      remainingRemnantMm: string;
      estimatedValue: number;
    } | null;
    statusMessage: string;
  }>;
  offcutsUsed: Array<{
    id: string;
    barcode: string;
    materialType: string;
    shelfLocation?: string;
    lengthMm: number;
    widthMm: number;
    areaSqM: number;
    estimatedValue: number;
  }>;
}

// ───────────────────────── اتاق رنگ و فرمول ترکیب (Paint Mixing) ─────────────────────────
export interface PaintRecipeResult {
  coatingType: string;
  surfaceAreaSqM: number;
  coatsCount: number;
  recipeTitle: string;
  mixingRatioDesc: string;
  baseWeightGrams: number;
  hardenerWeightGrams: number;
  thinnerWeightGrams: number;
  totalWeightGrams: number;
  curingMinutes: number;
}

export interface PaintMixingBatchRow {
  id: string;
  batchNumber: string;
  productionOrderId: string;
  coatingType: string;
  colorCode: string;
  surfaceAreaSqM: number;
  coatsCount: number;
  baseWeightGrams: number;
  hardenerWeightGrams: number;
  thinnerWeightGrams: number;
  actualWeightGrams?: number | null;
  actualBaseGrams?: number | null;
  actualHardenerGrams?: number | null;
  actualThinnerGrams?: number | null;
  scaleSource?: string | null;
  potLifeMinutes?: number | null;
  materialCostRials?: number | null;
  curingMinutes: number;
  operatorName?: string | null;
  status: string;
  notes?: string | null;
  createdAt: string;
  productionOrder?: { code: string; customerName?: string | null; projectTitle?: string | null };
}

export interface CreatePaintBatchDto {
  requestId?: string;
  productionOrderId: string;
  warehouseId?: string;
  coatingType: string;
  colorCode: string;
  surfaceAreaSqM: number;
  coatsCount?: number;
  baseWeightGrams: number;
  hardenerWeightGrams: number;
  thinnerWeightGrams: number;
  actualWeightGrams?: number;
  actualBaseGrams?: number;
  actualHardenerGrams?: number;
  actualThinnerGrams?: number;
  scaleSource?: string;
  potLifeMinutes?: number;
  curingMinutes?: number;
  baseProductId?: string;
  baseLocationId?: string;
  baseLotId?: string;
  hardenerProductId?: string;
  hardenerLocationId?: string;
  hardenerLotId?: string;
  thinnerProductId?: string;
  thinnerLocationId?: string;
  thinnerLotId?: string;
  autoPrintLabel?: boolean;
  operatorName?: string;
  notes?: string;
}

export interface PaintWarehouseLocationRow {
  locationId: string;
  locationCode: string;
  locationName: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  quantity: number;
}

export interface PaintWarehouseLotRow {
  id: string;
  lotNumber: string;
  expiryDate?: string | null;
  quantity: number;
  unitPrice?: number | null;
}

export interface PaintWarehouseItemRow {
  id: string;
  sku: string;
  name: string;
  unit: string;
  categoryName?: string | null;
  totalQuantityGrams: number;
  unitPricePerGram: number;
  locations: PaintWarehouseLocationRow[];
  lots: PaintWarehouseLotRow[];
}

export interface NetworkScaleReadingRow {
  weightGrams: number;
  stable: boolean;
  unit: "g" | "kg";
  raw: string;
  source: "NETWORK_TCP" | "NETWORK_HTTP";
}
// ───────────────────────── استهلاک ابزارآلات و تیغه‌ها (Workshop Tools) ─────────────────────────
export interface WorkshopToolRow {
  machineId?: string | null;
  id: string;
  code: string;
  name: string;
  toolType: "MAIN_SAW" | "SCORER_SAW" | "CNC_BIT" | "ROUTER_BIT" | string;
  machineName?: string | null;
  currentUsage: number;
  maxThreshold: number;
  sharpeningCount: number;
  status: "ACTIVE" | "NEEDS_SHARPENING" | "IN_SHARPENING" | "RETIRED" | string;
  lastSharpenedAt?: string | null;
  notes?: string | null;
  // ── پرونده (شناسنامه) ──
  unit?: "METERS" | "HOURS" | string | null;
  serialNumber?: string | null;
  barcode?: string | null;
  brand?: string | null;
  category?: string | null;
  location?: string | null;
  supplier?: string | null;
  purchasePrice?: number | null;
  purchaseDate?: string | null;
  assignedToEmployeeId?: string | null;
  assignedEmployee?: {
    id: string;
    personnelCode: string;
    firstName: string;
    lastName: string;
    jobTitle?: string | null;
  } | null;
  // لیست: فقط آخرین عکس؛ پرونده: همهٔ عکس‌ها
  assets?: WorkshopToolAssetRow[];
  // پرونده: تاریخچهٔ رویدادها
  events?: ToolEventRow[];
  // پرونده: برنامه‌های نگهداری پیشگیرانه (با فلگ سررسید)
  maintenances?: ToolMaintenanceRow[];
  dueMaintenanceCount?: number;
  /** هزینهٔ چرخهٔ عمر — جمع cost رویدادها */
  lifetimeCost?: number;
  usagePercent: number;
  healthStatus: "GOOD" | "WARNING_80" | "CRITICAL_SHARPEN" | string;
  createdAt: string;
  updatedAt?: string;
}

export interface WorkshopToolAssetRow {
  id: string;
  path?: string;
  thumbnailPath?: string | null;
  fileName?: string | null;
  bytes?: number | null;
  width?: number | null;
  height?: number | null;
  createdAt: string;
}

export interface ToolEventRow {
  id: string;
  toolId: string;
  type:
    | "CREATED"
    | "USAGE"
    | "SENT_TO_SHARPENING"
    | "RETURNED_FROM_SHARPENING"
    | "REPAIR"
    | "BREAKDOWN"
    | "ASSIGNED"
    | "RELEASED"
    | "STATUS_CHANGE"
    | "NOTE"
    | string;
  amount?: number | null;
  /** هزینهٔ مالی رویداد (قطعه، تعمیر، سرویس) — ریال */
  cost?: number | null;
  note?: string | null;
  userId?: string | null;
  createdAt: string;
}

export interface ToolMaintenanceRow {
  id: string;
  toolId: string;
  title: string;
  intervalType: "USAGE" | "DAYS" | string;
  intervalAmount: number;
  note?: string | null;
  lastDoneAt?: string | null;
  lastDoneUsage?: number | null;
  active: boolean;
  /** سروریس حساب می‌کند */
  duePercent?: number;
  due?: boolean;
}

export interface CreateWorkshopToolDto {
  machineId?: string | null;
  code: string;
  name: string;
  toolType: "MAIN_SAW" | "SCORER_SAW" | "CNC_BIT" | "ROUTER_BIT";
  machineName?: string;
  maxThreshold?: number;
  notes?: string;
  unit?: "METERS" | "HOURS";
  serialNumber?: string;
  barcode?: string;
  brand?: string;
  category?: string;
  location?: string;
  supplier?: string;
  purchasePrice?: number;
  purchaseDate?: string;
  assignedToEmployeeId?: string;
}

export interface UpdateWorkshopToolDto extends Partial<CreateWorkshopToolDto> {
  status?: "ACTIVE" | "NEEDS_SHARPENING" | "IN_SHARPENING" | "RETIRED";
  releaseAssignment?: boolean;
}

export interface CreateToolEventDto {
  type:
    | "CREATED"
    | "USAGE"
    | "SENT_TO_SHARPENING"
    | "RETURNED_FROM_SHARPENING"
    | "REPAIR"
    | "BREAKDOWN"
    | "ASSIGNED"
    | "RELEASED"
    | "STATUS_CHANGE"
    | "NOTE";
  amount?: number;
  cost?: number;
  note?: string;
}

export interface CreateToolMaintenanceDto {
  title: string;
  intervalType: "USAGE" | "DAYS";
  intervalAmount: number;
  note?: string;
}

// ───────────────────────── دستگاه‌ها و سرویس دوره‌ای (Machine Dossier) ─────────────────────────
export interface MachineStationWorkload {
  stationCode?: string | null;
  effectiveMetersPerHour: number;
  isDefaultRate: boolean;
  activeMachinesInStation: number;
  sharePercent: number;
  queuedOrdersCount: number;
  queuedPiecesCount: number;
  queuedMeters: number;
  queuedAreaSqM: number;
  estimatedHours: number;
  autoAccruedUsage: number;
  manualUsage: number;
}

export interface MachineRow {
  id: string;
  code: string;
  name: string;
  stationCode?: string | null;
  workstationId?: string | null;
  hasOwnWorkstation?: boolean;
  workstation?: WorkstationRow | null;
  status: "ACTIVE" | "DOWN" | "MAINTENANCE" | "RETIRED" | string;
  brand?: string | null;
  serialNumber?: string | null;
  location?: string | null;
  supplier?: string | null;
  purchasePrice?: number | null;
  purchaseDate?: string | null;
  currentUsage: number;
  usageUnit?: "HOURS" | "METERS" | string | null;
  metersPerHour?: number | null;
  stationWorkload?: MachineStationWorkload | null;
  notes?: string | null;
  tools?: MachineToolRef[];
  assets?: WorkshopToolAssetRow[];
  servicePlans?: MachineServicePlanRow[];
  serviceRuns?: MachineServiceRunRow[];
  dueServiceCount?: number;
  /** هزینهٔ چرخهٔ عمر — جمع cost سابقهٔ سرویس */
  lifetimeCost?: number;
  events?: MachineEventRow[];
  createdAt: string;
  updatedAt?: string;
}

export interface MachineToolRef {
  id: string;
  code: string;
  name: string;
  toolType: string;
  status: string;
  currentUsage?: number;
  maxThreshold?: number;
  unit?: string | null;
}

export interface MachineServicePlanRow {
  id: string;
  machineId: string;
  title: string;
  kind:
    | "LUBRICATION"
    | "INSPECTION"
    | "CALIBRATION"
    | "PARTS"
    | "CLEANING"
    | "OTHER"
    | string;
  intervalType: "USAGE" | "DAYS" | string;
  intervalAmount: number;
  checklist?: Array<{ text: string }> | null;
  oilSpec?: string | null;
  partsToReplace?: Array<{ name: string; partCode?: string; quantity: number }> | null;
  responsibleId?: string | null;
  note?: string | null;
  lastDoneAt?: string | null;
  lastDoneUsage?: number | null;
  active: boolean;
  duePercent?: number;
  due?: boolean;
  createdAt?: string;
}

export interface MachineServiceRunRow {
  id: string;
  machineId: string;
  planId?: string | null;
  kind: string;
  title: string;
  note?: string | null;
  cost?: number | null;
  checklist?: Array<{ text: string; done: boolean }> | null;
  parts?: MachineServiceRunPartRow[] | null;
  photoAsset?: { id: string; thumbnailPath?: string | null; path?: string } | null;
  technician?: string | null;
  doneAt: string;
}

export interface MachineEventRow {
  id: string;
  machineId: string;
  type:
    | "CREATED"
    | "USAGE"
    | "SERVICE_DONE"
    | "STATUS_CHANGE"
    | "BREAKDOWN"
    | "WORK_ORDER"
    | "NOTE"
    | string;
  amount?: number | null;
  cost?: number | null;
  note?: string | null;
  sourceKey?: string | null;
  createdAt: string;
}

// ── دستور کار تعمیرات (Work Order) ──
export interface MachineWorkOrderRow {
  id: string;
  machineId: string;
  title: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | string;
  status: "OPEN" | "IN_PROGRESS" | "BLOCKED" | "DONE" | "CANCELED" | string;
  sourceType: "BREAKDOWN" | "PM_DUE" | "MANUAL" | "INSPECTION" | string;
  description?: string | null;
  assigneeId?: string | null;
  assignee?: {
    id: string;
    personnelCode: string;
    firstName: string;
    lastName: string;
  } | null;
  dueDate?: string | null;
  downtimeMinutes?: number | null;
  cost?: number | null;
  closingNote?: string | null;
  closedAt?: string | null;
  machine?: { id: string; code: string; name: string; stationCode?: string | null };
  createdAt: string;
}

export interface CreateWorkOrderDto {
  title: string;
  priority?: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  sourceType?: "BREAKDOWN" | "PM_DUE" | "MANUAL" | "INSPECTION";
  description?: string;
  assigneeId?: string;
  dueDate?: string;
  downtimeMinutes?: number;
}

export interface UpdateWorkOrderDto extends Partial<CreateWorkOrderDto> {
  status?: "OPEN" | "IN_PROGRESS" | "BLOCKED" | "DONE" | "CANCELED";
  cost?: number;
  closingNote?: string;
}

// ── بچ / انقضا (InventoryLot) ──
export interface InventoryLotRow {
  id: string;
  productId: string;
  lotNumber: string;
  expiryDate?: string | null;
  quantity: number;
  unitPrice?: number | null;
  locationId?: string | null;
  warehouseId?: string | null;
  note?: string | null;
  createdAt: string;
  product?: { id: string; name: string; unit?: string | null };
  location?: { id: string; name: string } | null;
}

export interface CreateLotDto {
  productId: string;
  lotNumber: string;
  expiryDate?: string;
  quantity?: number;
  unitPrice?: number;
  locationId?: string;
  warehouseId?: string;
  note?: string;
}

// ── داشبورد مدیریتی زنده ──
export interface AdminDashboardData {
  at: string;
  salesToday: { count: number; total: number };
  ordersInProgress: number;
  machinesDown: number;
  openWorkOrders: number;
  openShortages: number;
  dueServiceCount: number;
  dueServiceItems: Array<{
    kind: "MACHINE" | "TOOL";
    id: string;
    title: string;
    target: string;
    link: string;
  }>;
  expiringLots: Array<{
    id: string;
    productName: string;
    lotNumber: string;
    expiryDate: string;
    quantity: number;
  }>;
  lowStockCount: number;
}

export interface ReminderRunResult {
  at: string;
  machineReminders: number;
  toolReminders: number;
  smsSent: number;
  smsSkipped: number;
  machineNotifications: string[];
  toolNotifications: string[];
}

/** نتیجهٔ اجرای موتور نقطه سفارش */
export interface ReorderRunResult {
  at: string;
  checked: number;
  created: number;
  kept: number;
  resolved: number;
  alerts: string[];
}

/** نتیجهٔ انبارگردانی چرخشی */
export interface CycleCountResult {
  sessionId: string;
  pickedCount: number;
  candidatePool: number;
  locations: Array<{
    id: string;
    code: string;
    name: string;
    barcode: string;
    lastCountedAt: string | null;
  }>;
}

export interface CreateMachineDto {
  code: string;
  name: string;
  stationCode?: string;
  workstationId?: string;
  hasOwnWorkstation?: boolean;
  status?: "ACTIVE" | "DOWN" | "MAINTENANCE" | "RETIRED";
  brand?: string;
  serialNumber?: string;
  location?: string;
  supplier?: string;
  purchasePrice?: number;
  purchaseDate?: string;
  currentUsage?: number;
  usageUnit?: "HOURS" | "METERS";
  metersPerHour?: number | null;
  notes?: string;
  toolIds?: string[];
}

export interface UpdateMachineDto extends Partial<CreateMachineDto> {
  addUsage?: number;
}

export interface CreateMachineServicePlanDto {
  title: string;
  kind:
    | "LUBRICATION"
    | "INSPECTION"
    | "CALIBRATION"
    | "PARTS"
    | "CLEANING"
    | "OTHER";
  intervalType: "USAGE" | "DAYS";
  intervalAmount: number;
  checklist?: string[];
  oilSpec?: string;
  partsToReplace?: Array<{ name: string; partCode?: string; quantity: number }>;
  responsibleId?: string;
  note?: string;
}

export interface UpdateMachineServicePlanDto
  extends Partial<CreateMachineServicePlanDto> {
  active?: boolean;
}

export interface CompleteMachineServiceDto {
  cost?: number;
  technician?: string;
  note?: string;
  /** ایندکس‌های تیک‌خوردهٔ چک‌لیست */
  checkedSteps?: number[];
  photoAssetId?: string;
  isBreakdown?: boolean;
}

export interface CreateMachineEventDto {
  type: "CREATED" | "USAGE" | "SERVICE_DONE" | "STATUS_CHANGE" | "BREAKDOWN" | "NOTE";
  amount?: number;
  cost?: number;
  note?: string;
}

export interface RecordMachineUsageDto {
  addedHoursOrMeters: number;
  note?: string;
}

// ── قطعات مصرفی سرویس + گزارش ماهانه ──
export interface ServicePartDto {
  productId: string;
  quantity: number;
  cost?: number;
}

export interface CompleteMachineServicePart {
  productId: string;
  productName: string;
  quantity: number;
  cost: number;
  fromLocation?: string | null;
}

export interface MachineServiceRunPartRow {
  productId: string;
  productName: string;
  quantity: number;
  cost: number;
  fromLocation?: string | null;
}

export interface MaintenanceReport {
  from: string;
  to: string;
  totalCost: number;
  serviceCount: number;
  byMachine: Array<{
    machineId: string;
    code: string;
    name: string;
    stationCode: string | null;
    runs: number;
    cost: number;
  }>;
  byStation: Array<{
    stationCode: string;
    runs: number;
    cost: number;
  }>;
  toolCosts: {
    totalCost: number;
    byTool: Array<{
      toolId: string;
      code: string;
      name: string;
      events: number;
      cost: number;
    }>;
  };
}

export interface ReminderRunResult {
  at: string;
  machineReminders: number;
  toolReminders: number;
  smsSent: number;
  smsSkipped: number;
  machineNotifications: string[];
  toolNotifications: string[];
}

export interface UpdateToolMaintenanceDto {
  title?: string;
  intervalType?: "USAGE" | "DAYS";
  intervalAmount?: number;
  note?: string;
  active?: boolean;
}

// ───────────────────────── بهای تمام‌شده و سود سفارش (Costing) ─────────────────────────
export interface OrderCostingResult {
  orderId: string;
  orderCode: string;
  customerId?: string | null;
  referrerId?: string | null;
  projectOrigin?: string | null;
  deliveryDestination?: string | null;
  deliveryAddress?: string | null;
  requiredServices?: string[];
  hardwareScope?: HardwareScope | null;
  initialMaterials?: any;
  customer?: Customer | null;
  referrer?: Customer | null;
  customerName?: string | null;
  projectTitle?: string | null;
  partsCount: number;
  totalAreaSqM: number;
  totalEdgeMeters: number;
  glueWeightGrams: number;
  costStatus?: "COMPLETE" | "PARTIAL" | "NO_RATES";
  isComplete?: boolean;
  missingCostItems?: string[];
  breakdown: {
    rawSheetsCost: number;
    pvcCost: number;
    glueCost: number;
    paintCost: number;
    confirmedDefectCost?: number;
    offcutSavings: number;
    netMaterialCost: number;
    directLaborCost: number;
    machineDepreciationCost: number;
    totalCost: number;
  };
  revenue: number | null;
  grossProfit: number | null;
  profitMarginPercent: number | null;
}

export interface EmployeeLeaveRow {
  id: string;
  employeeId: string;
  leaveType: string; // DAILY, HOURLY, SICK, UNPAID, MARRIAGE, BEREAVEMENT, OTHER
  startDate: string;
  endDate: string;
  hours: number;
  days: number;
  reason?: string | null;
  medicalCertUrl?: string | null;
  status: string; // PENDING, APPROVED, REJECTED
  approvedById?: string | null;
  approvedAt?: string | null;
  managerNotes?: string | null;
  createdAt: string;
  employee?: {
    id: string;
    firstName: string;
    lastName: string;
    personnelCode: string;
    jobTitle: string;
    department?: { name: string } | null;
  };
  approvedBy?: { id: string; fullName: string; username: string } | null;
}

export interface LeaveBalance {
  employeeId: string;
  /** سال شمسی که مانده برای آن محاسبه شده است. */
  year?: number;
  totalEntitledDays: number;
  usedDays: number;
  usedHourlyHours: number;
  sickDays: number;
  unpaidDays: number;
  remainingDays: number;
}

/** نرخ‌های قانونی حقوق و دستمزد یک سال شمسی (ریال). */
export interface PayrollSetting {
  year: number;
  minimumDailyWage: number;
  housingAllowanceDefault: number;
  groceryAllowanceDefault: number;
  childAllowancePerChildDefault: number;
  maritalAllowanceDefault: number;
  seniorityAllowanceDefault: number;
  workerInsuranceRate: number;
  employerInsuranceRate: number;
  insuranceCeilingMultiplier: number;
  childAllowanceExemptFromInsurance: boolean;
  standardWorkingDaysPerMonth: number;
  monthlyWorkHours: number;
  dailyWorkHours: number;
  maxHourlyLeaveHoursPerDay?: number;
  longTermLeaveThresholdDays?: number;
  shiftDefinitions?: string[];
  overtimeMultiplier: number;
  holidayMultiplier: number;
  nightShiftMultiplier: number;
  annualLeaveEntitlementDays: number;
  taxExemptionMonthly: number;
  taxBrackets: Array<{ upTo: number | null; rate: number }>;
  taminWorkshopCode?: string | null;
  taminWorkshopName?: string | null;
  isCustom: boolean;
  updatedAt?: string;
}

export interface UpdatePayrollSettingPayload {
  minimumDailyWage: number;
  housingAllowanceDefault?: number;
  groceryAllowanceDefault?: number;
  childAllowancePerChildDefault?: number;
  maritalAllowanceDefault?: number;
  seniorityAllowanceDefault?: number;
  workerInsuranceRate?: number;
  employerInsuranceRate?: number;
  insuranceCeilingMultiplier?: number;
  childAllowanceExemptFromInsurance?: boolean;
  standardWorkingDaysPerMonth?: number;
  monthlyWorkHours?: number;
  dailyWorkHours?: number;
  maxHourlyLeaveHoursPerDay?: number;
  longTermLeaveThresholdDays?: number;
  shiftDefinitions?: string[];
  overtimeMultiplier?: number;
  holidayMultiplier?: number;
  nightShiftMultiplier?: number;
  annualLeaveEntitlementDays?: number;
  taxExemptionMonthly: number;
  taxBrackets: Array<{ upTo: number | null; rate: number }>;
  taminWorkshopCode?: string;
  taminWorkshopName?: string;
}

export interface SalaryAdvanceRow {
  id: string;
  employeeId: string;
  amount: number;
  requestDate: string;
  paidDate?: string | null;
  periodYear: number;
  periodMonth: number;
  reason?: string | null;
  paymentMethod: string;
  trackingCode?: string | null;
  status: string; // PENDING, APPROVED, DEDUCTED, REJECTED
  approvedById?: string | null;
  approvedAt?: string | null;
  payrollSlipId?: string | null;
  createdAt: string;
  employee?: {
    id: string;
    firstName: string;
    lastName: string;
    personnelCode: string;
    jobTitle: string;
    department?: { name: string } | null;
  };
  approvedBy?: { id: string; fullName: string } | null;
}

export interface ParametricBomDto {
  unitType: 'BASE_CABINET' | 'WALL_CABINET' | 'TALL_CABINET' | 'WARDROBE' | 'DRAWER_BOX';
  widthMm: number;
  heightMm: number;
  depthMm: number;
  quantity?: number;
  shelfCount?: number;
  doorCount?: number;
  drawerCount?: number;
  bodyMaterial?: string;
  doorMaterial?: string;
  edgeThicknessMm?: number;
  unitPriceEstimate?: number;
}

export interface ParametricBomPart {
  partName: string;
  material: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  quantity: number;
  grainDirection: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';
  edgeL1?: boolean;
  edgeL2?: boolean;
  edgeW1?: boolean;
  edgeW2?: boolean;
}

export interface ParametricBomResult {
  unitType: string;
  dimensions: { widthMm: number; heightMm: number; depthMm: number; quantity: number };
  parts: ParametricBomPart[];
  summary: {
    totalPartsCount: number;
    totalBodyAreaM2: number;
    totalDoorAreaM2: number;
    totalEdgeLengthMeters: number;
    bodySheetsRequired: number;
    doorSheetsRequired: number;
    edgeTapeThicknessMm: number;
    hardwareList: Array<{ name: string; quantity: number; unit: string }>;
    financials: {
      materialCost: number;
      laborCost: number;
      totalCost: number;
      suggestedPrice: number;
    } | null;
  };
}

export interface SaveCustomerSignatureDto {
  signatureData: string;
  signerName?: string;
  notes?: string;
}

export interface ProjectPostRow {
  id: string;
  productionOrderId?: string | null;
  title: string;
  description?: string | null;
  installerName?: string | null;
  category: string;
  photos: string[];
  likesCount: number;
  createdAt: string;
  comments: ProjectPostCommentRow[];
  productionOrder?: {
    code: string;
    customerName?: string | null;
    projectTitle?: string | null;
  } | null;
}

export interface ProjectPostCommentRow {
  id: string;
  postId: string;
  author: string;
  role?: string | null;
  text: string;
  createdAt: string;
}






// ═══════════════════════════════════════════════════════════════════════════
// باشگاه مشتریان، CRM و پورتال سلف‌سرویس (Customer Club, CRM & Portal)
// ═══════════════════════════════════════════════════════════════════════════

export interface CustomerLoyaltyTierRow {
  id: string;
  name: string;
  color: string;
  minSpend: number;
  minAreaSqM: number;
  discountPercent: number;
  pointsMultiplier: number;
  sortOrder: number;
  perks?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: {
    customers: number;
  };
}

export interface CustomerClubSettingsRow {
  id: string;
  scoringBasis: 'COMBINED' | 'FINANCIAL' | 'VOLUME';
  pointsPerRial: number;
  pointsPerSheet: number;
  pointToRialRate: number;
  maxDiscountPercent: number;
  onTimePaymentBonus: number;
  referralPoints: number;
  isClubActive: boolean;
  autoEnrollAfterInstall?: boolean;
  sendAutoClubSms?: boolean;
  installCompletionBonus?: number;
  surveyBonusPoints?: number;
  reactivationBonusPoints?: number;
  dormantWarningDaysWholesale?: number;
  dormantCriticalDaysWholesale?: number;
  dormantWarningDaysRetail?: number;
  dormantCriticalDaysRetail?: number;
  postInstallFollowUpDelayHours?: number;
  reactivationCooldownDays?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerClubMemberRow {
  customerId: string;
  fullName: string;
  primaryPhone: string | null;
  categoryName: string | null;
  isWholesale: boolean;
  clubStatus: 'NOT_ENROLLED' | 'ACTIVE' | 'AT_RISK' | 'DORMANT';
  isEnrolled: boolean;
  clubJoinedAt?: string | null;
  lastActivityAt: string;
  lastFollowUpAt?: string | null;
  lastSatisfactionScore?: number | null;
  dormancyMutedUntil?: string | null;
  loyaltyPoints: number;
  walletBalanceRials: number;
  loyaltyTier: {
    id: string;
    name: string;
    color: string;
    sortOrder: number;
    discountPercent: number;
  } | null;
  totalSpend: number;
  totalAreaPurchased: number;
  completedInstallationsCount: number;
  orderCount: number;
  openTicketCount: number;
  daysSinceLastActivity: number;
  dormancyState: 'ACTIVE' | 'AT_RISK' | 'DORMANT' | 'LONG_DORMANT';
  priorityScore: number;
  warningThresholdDays: number;
  criticalThresholdDays: number;
  inCooldown: boolean;
  needsIssueResolutionFirst: boolean;
}

export interface CustomerClubMembersResponse {
  summary: {
    totalMembers: number;
    activeMembers: number;
    atRiskCount: number;
    dormantCount: number;
    recentlyJoined30d: number;
    avgSatisfaction: number | null;
  };
  items: CustomerClubMemberRow[];
  meta: {
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
  settings: CustomerClubSettingsRow;
}

export interface AfterSalesFollowUpRow {
  id: string;
  customerId: string;
  productionOrderId?: string | null;
  installationOrderId?: string | null;
  assignedUserId?: string | null;
  autoTicketId?: string | null;
  type: 'INSTALL_SCHEDULING' | 'POST_INSTALL_SATISFACTION' | 'PERIODIC_CHECKIN' | 'DORMANT_REACTIVATION';
  status: 'PENDING' | 'IN_PROGRESS' | 'RESCHEDULED' | 'COMPLETED' | 'CANCELLED';
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  priorityScore: number;
  dueAt: string;
  completedAt?: string | null;
  preferredInstallDate?: string | null;
  siteReadyStatus?: 'READY' | 'WAITING_SITE' | 'POSTPONED_BY_CUSTOMER' | null;
  siteReadinessNotes?: string | null;
  satisfactionScore?: number | null;
  qualityScore?: number | null;
  installerScore?: number | null;
  timelinessScore?: number | null;
  wouldRecommend?: boolean | null;
  feedbackComment?: string | null;
  dissatisfactionReason?: string | null;
  surveySubmittedVia?: 'CRM_CALL' | 'PUBLIC_TRACK' | 'CLIENT_PORTAL' | null;
  surveyBonusAwarded: boolean;
  outcome?: string | null;
  outcomeNotes?: string | null;
  nextFollowUpAt?: string | null;
  createdAt: string;
  updatedAt: string;
  customer: {
    id: string;
    firstName: string;
    lastName?: string | null;
    address?: string | null;
    clubStatus: string;
    clubJoinedAt?: string | null;
    loyaltyPoints: number;
    lastActivityAt?: string | null;
    lastFollowUpAt?: string | null;
    lastSatisfactionScore?: number | null;
    loyaltyTier?: { id: string; name: string; color: string } | null;
    category?: { id: string; name: string } | null;
    phones: Array<{ phone: string; isPrimary: boolean }>;
  };
  productionOrder?: {
    id: string;
    code: string;
    projectTitle?: string | null;
    currentStage?: string | null;
    status: string;
    trackingToken?: string | null;
    deliveryAddress?: string | null;
    customerPhone?: string | null;
    assignedInstaller?: string | null;
  } | null;
  installationOrder?: {
    id: string;
    orderNumber: string;
    status: string;
    scheduledDate: string;
    actualCompletedDate?: string | null;
    installerLead?: string | null;
    driverName?: string | null;
    projectAddress: string;
  } | null;
  assignedUser?: { id: string; fullName?: string | null; username: string } | null;
  autoTicket?: { id: string; ticketNumber: string; status: string; priority: string } | null;
}

export interface AfterSalesSummary {
  pendingInstallScheduling: number;
  pendingSatisfaction: number;
  pendingReactivation: number;
  overdueCount: number;
  dissatisfiedOpenCount: number;
  avgSatisfactionScore: number | null;
  satisfactionResponseCount: number;
  clubEnrolledCount: number;
  dormantPriorityCount: number;
}

export interface CustomerWalletTransactionRow {
  id: string;
  customerId: string;
  type: string;
  points: number;
  amountRials: number;
  orderId?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface CustomerClubProfile {
  customerId: string;
  customerName: string;
  clubStatus?: string;
  clubJoinedAt?: string | null;
  lastActivityAt?: string | null;
  lastSatisfactionScore?: number | null;
  loyaltyTier: CustomerLoyaltyTierRow | null;
  loyaltyPoints: number;
  walletBalanceRials: number;
  totalAreaPurchased: number;
  totalPvcPurchased: number;
  nextTier: CustomerLoyaltyTierRow | null;
  transactions: CustomerWalletTransactionRow[];
  settings: CustomerClubSettingsRow;
}

export interface CrmLeadActivityRow {
  id: string;
  leadId: string;
  activityType: 'CALL' | 'MEETING' | 'MEASUREMENT_VISIT' | 'NOTE' | 'STATUS_CHANGE' | 'AGENDA_DONE' | 'AGENDA_REOPEN';
  title: string;
  description?: string | null;
  operatorName?: string | null;
  createdAt: string;
}

export interface CrmLeadRow {
  agendaAction?: Pick<CrmLeadActivityRow, 'activityType' | 'createdAt'> | null;
  id: string;
  title: string;
  customerId?: string | null;
  contactName: string;
  contactPhone: string;
  stage: string;
  estimatedValue: number;
  probability: number;
  nextFollowUp?: string | null;
  assignedUserId?: string | null;
  notes?: string | null;
  source?: string | null;
  sourceTranscript?: string | null;
  priority?: string;
  expectedCloseDate?: string | null;
  lostReason?: string | null;
  archivedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: {
    id: string;
    firstName: string;
    lastName?: string | null;
    creditLimit: number;
  } | null;
  assignedUser?: {
    id: string;
    fullName?: string | null;
    username: string;
  } | null;
  activities?: CrmLeadActivityRow[];
  appointments?: Array<{
    id: string;
    title: string;
    startTime: string;
    endTime: string;
    status: string;
    outcome?: string | null;
    type?: { title: string; color: string } | null;
    responsibleUser?: { id: string; fullName?: string | null } | null;
  }>;
}

/** کاربر قابل تخصیص به پروندهٔ CRM یا تیکت پشتیبانی. */
export interface CrmAssigneeRow {
  id: string;
  fullName?: string | null;
  username: string;
  role: string;
}

export interface CustomerTicketMessageRow {
  id: string;
  ticketId: string;
  senderType: 'CLIENT' | 'STAFF' | 'SYSTEM';
  senderName: string;
  message: string;
  photos: string[];
  isInternal?: boolean;
  createdAt: string;
}

export interface CustomerTicketRow {
  id: string;
  ticketNumber: string;
  customerId: string;
  orderId?: string | null;
  subject: string;
  priority: string;
  status: string;
  warrantyCovered: boolean;
  assignedUserId?: string | null;
  category?: string | null;
  firstResponseAt?: string | null;
  resolvedAt?: string | null;
  closedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: {
    id: string;
    firstName: string;
    lastName?: string | null;
  };
  assignedUser?: {
    id: string;
    fullName?: string | null;
  } | null;
  messages: CustomerTicketMessageRow[];
}

export interface ClientPortalDashboard {
  upcomingAppointments?: { id: string; startTime: string; endTime: string; type: { title: string } }[];
  customer: {
    id: string;
    name: string;
    creditLimit: number;
    creditDays: number;
    loyaltyTier: CustomerLoyaltyTierRow | null;
    loyaltyPoints: number;
    clubStatus?: string;
    clubJoinedAt?: string | null;
    lastSatisfactionScore?: number | null;
    walletBalanceRials: number;
    currentBalance: number;
  };
  activeOrdersCount: number;
  openTicketsCount: number;
  recentOrders: Array<{
    id: string;
    code: string;
    projectTitle?: string | null;
    currentStage: string;
    progressPercent: number;
    status: string;
    trackingToken?: string | null;
    createdAt: string;
    satisfaction?: {
      status: string;
      satisfactionScore?: number | null;
      feedbackComment?: string | null;
      completedAt?: string | null;
    } | null;
  }>;
  walletTransactions: CustomerWalletTransactionRow[];
}

export interface CuttingEstimateResult {
  totalParts: number;
  totalAreaSqM: number;
  totalPvcMeters: number;
  estimatedSheets: number;
  costs: {
    rawMaterialCost: number;
    baseServicesCost: number;
    customerTierDiscountPercent: number;
    loyaltyDiscountAmount: number;
    finalServicesCost: number;
    totalEstimate: number;
  };
}

// ───────────────────────── انبار رول روکش / ممبران وکیوم و نقشه چیدمان ─────────────────────────
export type VeneerStockKind = "PVC_MEMBRANE_ROLL" | "FLEECE_VENEER_ROLL" | "NATURAL_VENEER_BUNDLE";

export interface VeneerStockItemRow {
  id: string;
  barcode: string;
  name: string;
  stockKind: VeneerStockKind | string;
  colorCode: string;
  colorName?: string | null;
  finishType?: string | null;
  widthMm: number;
  initialLengthMm: number;
  remainingLengthMm: number;
  thicknessMm: number;
  leafCount?: number | null;
  remainingLeaves?: number | null;
  grainDirection: "LENGTHWISE" | "NONE" | string;
  warehouseId?: string | null;
  shelfLocation?: string | null;
  lotNumber?: string | null;
  unitPricePerSqM: number;
  lowStockThresholdMm: number;
  status: "AVAILABLE" | "LOW" | "DEPLETED" | string;
  notes?: string | null;
  createdAt: string;
  _count?: { consumptions: number };
}

export interface CreateVeneerStockDto {
  barcode?: string;
  name: string;
  stockKind?: VeneerStockKind;
  colorCode: string;
  colorName?: string;
  finishType?: string;
  widthMm: number;
  initialLengthMm: number;
  remainingLengthMm?: number;
  thicknessMm?: number;
  leafCount?: number;
  grainDirection?: "LENGTHWISE" | "NONE";
  shelfLocation?: string;
  lotNumber?: string;
  unitPricePerSqM?: number;
  lowStockThresholdMm?: number;
  notes?: string;
}

export interface VeneerColorSummaryRow {
  colorCode: string;
  colorName?: string | null;
  stockKind: string;
  rollsCount: number;
  activeRollsCount: number;
  lowRollsCount: number;
  totalInitialMeters: number;
  totalRemainingMeters: number;
  totalConsumedMeters: number;
  totalConsumedAreaSqM: number;
  totalConsumedCostRials: number;
}

export interface VeneerSummaryResult {
  totals: {
    totalRolls: number;
    activeRolls: number;
    lowStockRolls: number;
    totalRemainingMeters: number;
    totalConsumedMeters: number;
    totalConsumedCostRials: number;
  };
  byColor: VeneerColorSummaryRow[];
  lowStockItems: VeneerStockItemRow[];
}

export interface VeneerPlacementRow {
  partId?: string;
  partName: string;
  pieceIndex: number;
  bedIndex: number;
  xMm: number;
  yMm: number;
  yInBedMm: number;
  placedWidthMm: number;
  placedLengthMm: number;
  rawWidthMm: number;
  rawLengthMm: number;
  rotated: boolean;
  splicedLeavesAcross?: number;
}

export interface VeneerPressBedRow {
  bedIndex: number;
  widthMm: number;
  usedLengthMm: number;
  piecesCount: number;
  placements: VeneerPlacementRow[];
}

export interface VeneerExcludedPart {
  partId?: string;
  partName: string;
  reason: "STATION_MISMATCH" | "COLOR_MISMATCH";
  detail: string;
}

export interface VeneerLayoutFilteringSummary {
  targetStation: "VACUUM" | "VENEER_PRESS" | null;
  targetColorCode: string | null;
  targetColorName: string | null;
  totalOrderRows: number;
  includedRows: number;
  excludedByStationCount: number;
  excludedByColorCount: number;
  untaggedColorRows: number;
  excludedParts: VeneerExcludedPart[];
}

export interface VeneerLayoutPlanResult {
  productionOrderId?: string | null;
  veneerStock?: VeneerStockItemRow | null;
  stockKind: string;
  rollWidthMm: number;
  usableWidthMm: number;
  remainingLengthMm: number;
  requiredLengthMm: number;
  requiredMeters: number;
  remainingAfterMm: number;
  isEnoughInRoll: boolean;
  shortageMm: number;
  leavesNeeded?: number | null;
  edgeAllowanceMm: number;
  partGapMm: number;
  maxBedLengthMm: number;
  placedPiecesCount: number;
  totalPiecesRequested: number;
  unplacedParts: Array<{ partName: string; reason: string }>;
  netPiecesAreaSqM: number;
  grossRollAreaSqM: number;
  wastePercent: number;
  estimatedCostRials: number;
  bedsCount: number;
  beds: VeneerPressBedRow[];
  sameColorAlternatives: VeneerStockItemRow[];
  filteringSummary?: VeneerLayoutFilteringSummary | null;
}

export interface VeneerConsumptionLogRow {
  id: string;
  veneerStockId: string;
  productionOrderId?: string | null;
  operatorName: string;
  usedLengthMm: number;
  usedLeaves?: number | null;
  remainingAfterMm: number;
  partsCount: number;
  netPiecesAreaSqM: number;
  grossConsumedAreaSqM: number;
  wastePercent: number;
  costAmount: number;
  notes?: string | null;
  createdAt: string;
  veneerStock?: { barcode: string; name: string; colorCode: string; widthMm: number; stockKind: string };
  autoLabelPrinted?: boolean;
  labelPrintError?: string | null;
  productionOrder?: { id: string; code: string; customerName?: string | null; projectTitle?: string | null } | null;
}


// ───────────────────────── تنظیمات پیامک و اعلان‌های کاربر ─────────────────────────
export type SmsProvider =
  | "console"
  | "kavenegar"
  | "sms_ir"
  | "melipayamak"
  | "farazsms"
  | "payamresan"
  | "generic_http";

export interface SmsConfig {
  provider: SmsProvider | string;
  apiUrl?: string | null;
  username?: string | null;
  hasPassword?: boolean;
  patternCode?: string | null;
  extraConfig?: Record<string, unknown> | null;
  sender: string;
  otpTemplate: string;
  dailyCap: number | null;
  isActive: boolean;
  hasApiKey?: boolean;
  keyUsable?: boolean;
  canStoreApiKey?: boolean;
  source?: "database" | "environment";
}

export interface UpdateSmsConfigDto {
  provider: SmsProvider | string;
  apiUrl?: string | null;
  username?: string | null;
  password?: string;
  apiKey?: string;
  patternCode?: string | null;
  extraConfig?: Record<string, unknown> | null;
  sender: string;
  otpTemplate: string;
  dailyCap?: number;
  isActive: boolean;
}

export interface UserNotificationPreference {
  id: string;
  userId: string;
  inAppEnabled: boolean;
  soundEnabled: boolean;
  browserPushEnabled: boolean;
  smsAlertsEnabled: boolean;
  mutedTypes: string[];
  updatedAt: string;
}

export interface UpdateUserNotificationPreferenceDto {
  inAppEnabled?: boolean;
  soundEnabled?: boolean;
  browserPushEnabled?: boolean;
  smsAlertsEnabled?: boolean;
  mutedTypes?: string[];
}

export interface UpdateWorkTaskDto {
  note?: string;
  priority?: "NORMAL" | "URGENT";
  warehouseId?: string;
  assignedToIds?: string[];
  items?: Array<{
    productId: string;
    locationId?: string | null;
    quantity: number;
  }>;
}

// ───────────────────────── انواع احکام و قراردادهای پرسنلی (HR Ruling Types) ─────────────────────────
export interface HrRulingTypeRow {
  id: string;
  code: string;
  label: string;
  category: "DECREE" | "CONTRACT" | string;
  isSystem: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateHrRulingTypeDto {
  code: string;
  label: string;
  category: "DECREE" | "CONTRACT";
  isActive?: boolean;
  sortOrder?: number;
}

export interface UpdateHrRulingTypeDto extends Partial<CreateHrRulingTypeDto> {}

// ───────────────────────── تحلیل و ثبت صوتی CRM ─────────────────────────
export interface VoiceCrmIntakeResult {
  transcript: string;
  extracted: {
    title: string;
    contactName: string;
    contactPhone: string;
    stage: string;
    estimatedValue: number;
    productType?: string | null;
    notes?: string | null;
    suggestedFollowUpDays?: number | null;
  };
}

export interface CrmAnalyticsResult {
  totalLeads: number;
  activeLeads: number;
  wonLeads: number;
  lostLeads: number;
  winRatePercent: number;
  totalPipelineValue: number;
  weightedForecastValue: number;
  byStage: Array<{
    stage: string;
    count: number;
    totalValue: number;
    weightedValue: number;
  }>;
}


// ───────────────────────── پیش‌نویس‌های ویزارد ثبت سفارش ─────────────────────────
export interface WoodOrderDraftAuthor {
  id: string;
  username: string;
  fullName: string;
  role: Role;
}

export interface WoodOrderDraftSummary {
  id: string;
  title: string;
  currentStep: number;
  customerName?: string | null;
  customerPhone?: string | null;
  projectTitle?: string | null;
  productType?: string | null;
  partsCount: number;
  handoverNote?: string | null;
  estimatedTotal?: number | null;
  hasCustomerInfo?: boolean;
  hasSpecsInfo?: boolean;
  hasPricingInfo?: boolean;
  isAutoSave: boolean;
  isFreeEntry?: boolean;
  revision?: number;
  customerId?: string | null;
  convertedOrderId?: string | null;
  convertedAt?: string | null;
  scopeKey: string;
  createdById: string;
  updatedById?: string | null;
  activeEditor?: WoodOrderDraftAuthor | null;
  editingSince?: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: WoodOrderDraftAuthor;
  updatedBy?: WoodOrderDraftAuthor | null;
}

export interface WoodOrderDraftDetail extends WoodOrderDraftSummary {
  payload: Record<string, any>;
}

export interface SaveWoodOrderDraftInput {
  title?: string;
  currentStep?: number;
  customerName?: string;
  customerPhone?: string;
  projectTitle?: string;
  productType?: string;
  partsCount?: number;
  handoverNote?: string;
  estimatedTotal?: number;
  hasCustomerInfo?: boolean;
  hasSpecsInfo?: boolean;
  hasPricingInfo?: boolean;
  scopeKey?: string;
  expectedRevision?: number;
  payload: Record<string, any>;
}

// ───────────────────────── حضور و غیاب رسمی و قراردادهای هم‌تراز HR ─────────────────────────
export type EmployeeAttendanceStatus =
  | "PRESENT"
  | "LATE"
  | "EARLY_LEAVE"
  | "LEAVE"
  | "UNPAID_LEAVE"
  | "UNAUTHORIZED_ABSENCE"
  | "HOLIDAY"
  | "OFF";

export type EmployeeAttendanceSource = "MANUAL" | "DEVICE" | "LEAVE_SYNC";

export interface EmployeeAttendanceRow {
  id: string;
  employeeId: string;
  workDate: string;
  status: EmployeeAttendanceStatus;
  checkInAt?: string | null;
  checkOutAt?: string | null;
  workedMinutes?: number | null;
  delayMinutes?: number | null;
  overtimeMinutes?: number | null;
  source?: EmployeeAttendanceSource;
  note?: string | null;
  recordedBy?: { id: string; fullName: string } | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface EmployeeAttendanceResponse {
  items: EmployeeAttendanceRow[];
  total: number;
  availability: "OK" | "MISSING_DATA";
  missingReason?: string;
}

export interface UpsertAttendanceDto {
  employeeId: string;
  workDate: string;
  status: EmployeeAttendanceStatus;
  checkInAt?: string;
  checkOutAt?: string;
  workedMinutes?: number;
  delayMinutes?: number;
  overtimeMinutes?: number;
  source?: EmployeeAttendanceSource;
  note?: string;
}
