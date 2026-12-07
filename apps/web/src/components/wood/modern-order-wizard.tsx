"use client";

import { planDoorOperations } from "@/lib/wood-door-operations";
import { planSheets, reusable } from "@/lib/wood-sheet-plan";
import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Building2,
  BadgePercent,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Coins,
  Copy,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  Factory,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Flame,
  FolderTree,
  HardHat,
  HelpCircle,
  Layers,
  LayoutGrid,
  MapPin,
  MessageSquare,
  Package,
  PackageCheck,
  Percent,
  Phone,
  Plus,
  QrCode,
  Receipt,
  RefreshCw,
  RotateCw,
  Ruler,
  Scissors,
  Search,
  Send,
  Settings2,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  User,
  UserCheck,
  Users,
  Warehouse,
  Wrench,
  X,
  Printer,
  Split,
} from "lucide-react";
import { toast } from "sonner";

import {
  createWoodProductionOrder,
  createCustomer,
  searchCustomers,
  getCustomer,
  lookupCustomer,
  getWarehouses,
  checkFormulaStock,
  getProducts,
  getCategories,
  getUsers,
  sendTrackingLinkSms,
  getDesignerOrder,
  getWorkshopServiceRates, type WorkshopServiceRate,
  getBoms,
  getBomById,
  getActiveCustomerCategories,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import {
  ContextualNotice,
  evaluateOrderPostSubmitStatus,
  type OrderStatusGuidance,
} from "./order-wizard-guide";
import { OrderOfficialInvoiceDialog, type OfficialInvoiceData, type InvoiceItem } from "./order-official-invoice-dialog";
import { CustomerDossierDialog } from "./customer-dossier-dialog";
import { Cabinet3DExplodedViewer } from "./cabinet-3d-exploded-viewer";
import { Step2SmartProductConfigurator, type CustomPartItem, type TechnicalReadinessStatus } from "./step2-smart-product-configurator";
import { CabinetDoorStep2 } from "./cabinet-door-step2";
import { TestBlumStep2Container } from "./test-blum/TestBlumStep2Container";
import type { RawPartItem } from "./test-blum/edge-deduction";
import { deduplicateSharedParts } from "@/lib/design-library/apply";
import { CABINET_DOOR_TEMPLATE_CODES, groupDoorRows, isDoorOnlyOrder } from "@/lib/design-library/door-row";
import { partSnapshot } from "@/lib/design-library";
import { ProductSearchSelect } from "@/components/product-search-select";
import { currencyConfig, unitLabel } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { MoneyInput } from "@/components/money-input";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { amount, faDate, faToEn, money, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Customer, Product, Warehouse as WarehouseType, Category, User as SystemUser, Role } from "@/lib/types";

interface ModernOrderWizardProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  sourceLead?: { id: string; customerId?: string | null; contactName: string; contactPhone: string; title: string } | null;
  initialCustomer?: { id: string; fullName: string; phone?: string; address?: string } | null;
}

const WIZARD_STEPS = [
  { id: 1, title: "مشتری و پروژه", subtitle: "طرف قرارداد و محل اجرا", icon: UserCheck },
  { id: 2, title: "مشخصات ساخت", subtitle: "ابعاد، مسیر تولید و مواد", icon: Ruler },
  { id: 3, title: "قیمت و ثبت سفارش", subtitle: "شرایط مالی و تحویل", icon: Receipt },
];

// انواع اصلی محصولات صنایع چوب
export type WoodProductType = "" | "CABINET" | "DOOR" | "CLOSET" | "DESK" | "CUSTOM";

export interface RoutingStationItem {
  id: string;
  step: number;
  name: string;
  code: string;
  defaultMinutes: number;
  minutes: number;
  isActive: boolean;
  description: string;
}

// فرمول‌های استاندارد تولید هر محصول بر اساس تجارب صنایع چوب

// Query the whole customer directory, rather than filtering a local first page.
function useWizardPeopleSearch(input: string, enabled: boolean) {
  const query = faToEn(input.trim());
  const [debounced, setDebounced] = React.useState(query);

  React.useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => setDebounced(query), 250);
    return () => window.clearTimeout(timer);
  }, [enabled, query]);

  const needsInput = query.length < 2;
  const waiting = query !== debounced;
  const search = useQuery<Customer[]>({
    queryKey: ["customers", "wood-order-search", debounced],
    queryFn: () => searchCustomers(debounced, 25),
    enabled: enabled && !needsInput && !waiting,
    retry: false,
    staleTime: 30_000,
  });

  return {
    matches: needsInput || waiting || search.isError ? [] : search.data ?? [],
    needsInput,
    isSearching: !needsInput && (waiting || search.isFetching),
    isError: !needsInput && !waiting && search.isError,
    retry: search.refetch,
  };
}

export function ModernOrderWizard({ open, onClose, onSuccess, sourceLead, initialCustomer }: ModernOrderWizardProps) {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const userRole = currentUser?.role as Role | undefined;

  // راهنمایی و نتیجه سفارش پس از ثبت
  const [submittedOrderGuidance, setSubmittedOrderGuidance] = React.useState<OrderStatusGuidance | null>(null);
  const [createdOrderSummary, setCreatedOrderSummary] = React.useState<any | null>(null);

  // شماره مرحله فعال (۱ تا ۵)
  const [currentStep, setCurrentStep] = React.useState<number>(1);
  const stepContent = React.useRef<HTMLElement>(null);
  React.useEffect(() => { stepContent.current?.scrollTo({ top: 0 }); }, [currentStep]);

  // کد پیش‌نویس پایدار سفارش (جهت پیش‌نمایش فاکتور رسمی A4 و ثبت قطعی در سامانه)
  const [orderDraftCode] = React.useState<string>(
    () => `WOOD-1405-${String(Math.floor(1000 + Math.random() * 9000))}`
  );

  // ───────────────────────── داده‌های مرحله ۱: هویت و منشأ پروژه (مرحله ORD-01) ─────────────────────────
  const [projectOrigin, setProjectOrigin] = React.useState<"" | "DIRECT" | "COLLABORATOR_REFERRAL">("");

  // مشتری نهایی (Final Customer)
  const [selectedCustomerId, setSelectedCustomerId] = React.useState<string>("");
  const [customerSearchQuery, setCustomerSearchQuery] = React.useState<string>("");
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = React.useState<boolean>(false);
  const [customerName, setCustomerName] = React.useState<string>("");
  const [customerPhone, setCustomerPhone] = React.useState<string>("");
  const [customerPhoneConflict, setCustomerPhoneConflict] = React.useState<Customer | null>(null);
  const [customerSimilarNames, setCustomerSimilarNames] = React.useState<Customer[]>([]);

  // همکار معرف (Collaborator Referrer)
  const [selectedReferrerId, setSelectedReferrerId] = React.useState<string>("");
  const [referrerSearchQuery, setReferrerSearchQuery] = React.useState<string>("");
  const [isReferrerDropdownOpen, setIsReferrerDropdownOpen] = React.useState<boolean>(false);
  const [referrerName, setReferrerName] = React.useState<string>("");
  const [referrerPhone, setReferrerPhone] = React.useState<string>("");
  const [referrerPhoneConflict, setReferrerPhoneConflict] = React.useState<Customer | null>(null);
  const [referrerSimilarNames, setReferrerSimilarNames] = React.useState<Customer[]>([]);

  const [customerType, setCustomerType] = React.useState<"B2C" | "B2B">("B2C");
  const [endClientName, setEndClientName] = React.useState<string>("");
  const [projectTitle, setProjectTitle] = React.useState<string>("");
  const [projectAddress, setProjectAddress] = React.useState<string>("");
  const [projectSite, setProjectSite] = React.useState({
    city: "", postalCode: "", floor: "", unit: "",
    contactName: "", contactPhone: "", accessNotes: "", brief: "",
  });

  const formattedProjectAddress = [
    projectSite.city.trim(),
    projectAddress.trim(),
    projectSite.floor.trim() && "طبقه " + projectSite.floor.trim(),
    projectSite.unit.trim() && "واحد " + projectSite.unit.trim(),
  ].filter(Boolean).join("، ");
  const [deliveryDestination, setDeliveryDestination] = React.useState<"NOT_SPECIFIED" | "WORKSHOP" | "PROJECT_ADDRESS">("NOT_SPECIFIED");
  const [serviceOverrides, setServiceOverrides] = React.useState<Record<string, boolean>>({});

  // فیلدهای اطلاعات تکمیلی و پرونده مشتری جدید
  const [showExtraCustomerFields, setShowExtraCustomerFields] = React.useState<boolean>(false);
  const [nationalId, setNationalId] = React.useState<string>("");
  const [additionalPhones, setAdditionalPhones] = React.useState<string[]>([]);
  const contactPhones = additionalPhones.map(phone => phone.trim()).filter(Boolean);
  function distinctPhones() {
    const numbers = [customerPhone, ...contactPhones].map(phone => faToEn(phone).replace(/[\s()-]/g, "").replace(/^(?:\+98|0098)/, "0").replace(/^98(?=9\d{9}$)/, "0").replace(/^(9\d{9})$/, "0$1"));
    if (new Set(numbers).size === numbers.length) return true;
    toast.error("این شماره تماس قبلاً وارد شده است.");
    return false;
  }
  const addPhoneButton = <Button type="button" variant="outline" size="icon" aria-label="افزودن شماره تماس" title="افزودن شماره تماس" onClick={() => setAdditionalPhones(previous => [...previous, ""])}><Plus className="size-4" /></Button>;
  const extraPhoneFields = additionalPhones.map((phone, i) => <div key={i} className="mt-2 flex items-center gap-2">
    <Input type="tel" dir="ltr" aria-label={`شماره تماس ${toFa(i + 2)}`} value={phone} onChange={e => setAdditionalPhones(previous => previous.map((p, index) => index === i ? e.target.value : p))} />
    <Button type="button" variant="ghost" size="icon" aria-label={`حذف شماره تماس ${toFa(i + 2)} از سفارش`} onClick={() => setAdditionalPhones(previous => previous.filter((_, index) => index !== i))}><X className="size-4" /></Button>
  </div>);
  const [customerAddress, setCustomerAddress] = React.useState<string>("");
  const [customerCategoryId, setCustomerCategoryId] = React.useState<string>("");
  const [creditDays, setCreditDays] = React.useState<number>(0);
  const [provinceCity, setProvinceCity] = React.useState<string>("");
  const [postalCode, setPostalCode] = React.useState<string>("");
  const [creditLimitTomans, setCreditLimitTomans] = React.useState<number>(0);
  const [visitorName, setVisitorName] = React.useState<string>("");
  const [customerCategory, setCustomerCategory] = React.useState<string>("");
  const [customerSpecialNotes, setCustomerSpecialNotes] = React.useState<string>("");

  const customerCategoriesQ = useQuery({
    queryKey: ["customer-categories", "active"],
    queryFn: getActiveCustomerCategories,
    enabled: open,
  });

  // دیالوگ پرونده ۳۶۰ درجه مشتری
  const [isDossierOpen, setIsDossierOpen] = React.useState<boolean>(false);
  const [dossierCustomerId, setDossierCustomerId] = React.useState<string | null>(null);
  const [dossierCustomer, setDossierCustomer] = React.useState<Customer | null>(null);

  // ۴ وضعیت صریح آمادگی فنی و نقشه در مرحله ۲
  const [technicalReadinessStatus, setTechnicalReadinessStatus] = React.useState<TechnicalReadinessStatus>("");

  // ذخیره‌سازی خودکار پیش‌نویس (Draft Auto-save) و وضعیت شبکه
  const [savedDraftFound, setSavedDraftFound] = React.useState<boolean>(false);
  const [savedDraftData, setSavedDraftData] = React.useState<any>(null);
  const [draftLastSavedTime, setDraftLastSavedTime] = React.useState<string | null>(null);
  const [isOnline, setIsOnline] = React.useState<boolean>(true);
  const isRestoringRef = React.useRef<boolean>(false);

  // ───────────────────────── داده‌های مرحله ۲: نوع محصول، ابعاد، واردسازی اکسل و ۳ بعدی ─────────────────────────
  const [productSections, setProductSections] = React.useState<WoodProductType[]>([]);
  const [productType, setProductType] = React.useState<WoodProductType>("");
  const [inputMode, setInputMode] = React.useState<"MANUAL" | "EXCEL" | "DESIGNER_PORTAL">("MANUAL");
  const [viewMode, setViewMode] = React.useState<"TABLE" | "3D_VIEW" | "EXPLODED_3D">("TABLE");

  // ابعاد پارامتریک متناسب با نوع محصول
  // ۱. برای کابینت:
  const [baseLengthM, setBaseLengthM] = React.useState<number>(0); // متر زمینی
  const [wallLengthM, setWallLengthM] = React.useState<number>(0); // متر هوایی
  const [cabinetHeightCm, setCabinetHeightCm] = React.useState<number>(0);

  // ۲. برای درب:
  const [doorHeightMm, setDoorHeightMm] = React.useState<number>(0);
  const [doorWidthMm, setDoorWidthMm] = React.useState<number>(0);
  const [doorThicknessMm, setDoorThicknessMm] = React.useState<number>(0);
  const [doorCount, setDoorCount] = React.useState<number>(0);
  const [doorSwing, setDoorSwing] = React.useState<"RIGHT" | "LEFT" | "DOUBLE">("RIGHT");

  // ۳. برای کمد و کلوزت:
  const [closetLengthM, setClosetLengthM] = React.useState<number>(0);
  const [closetHeightM, setClosetHeightM] = React.useState<number>(0);
  const [closetDepthCm, setClosetDepthCm] = React.useState<number>(0);
  const [closetDoorsCount, setClosetDoorsCount] = React.useState<number>(0);
  const [closetDoorType, setClosetDoorType] = React.useState<"SLIDING" | "HINGED">("SLIDING");

  // ۴. برای میز اداری:
  const [deskLengthCm, setDeskLengthCm] = React.useState<number>(0);
  const [deskWidthCm, setDeskWidthCm] = React.useState<number>(0);
  const [deskHeightCm, setDeskHeightCm] = React.useState<number>(0);
  const [hasLReturn, setHasLReturn] = React.useState<boolean>(false);

  // متریال و روکش‌ها
  const [bodyMaterial, setBodyMaterial] = React.useState<string>("");
  const [doorMaterial, setDoorMaterial] = React.useState<string>("");
  const [edgePvc, setEdgePvc] = React.useState<string>("");
  const [hardwareBrand, setHardwareBrand] = React.useState<string>("");
  const [sectionRuns,setSectionRuns]=React.useState<Record<string,number>>({});
  const [sectionMaterials,setSectionMaterials]=React.useState<Record<string,{bodyMaterial:string;doorMaterial:string;edgePvc:string;hardwareBrand:string;countertopType:string}>>({});
  const [countertopType, setCountertopType] = React.useState<string>("");

  // ابزارهای دید سه‌بعدی تعاملی
  const [viewAngle, setViewAngle] = React.useState<"3D_PERSPECTIVE" | "ISOMETRIC" | "FRONT_ELEVATION" | "EXPLODED">("3D_PERSPECTIVE");
  const [doorAnimationState, setDoorAnimationState] = React.useState<"CLOSED" | "HALF_OPEN" | "OPEN">("HALF_OPEN");
  const [colorTheme, setColorTheme] = React.useState<string>("AGT_WHITE");

  // داده‌های واردسازی اکسل
  const [excelPasteText, setExcelPasteText] = React.useState<string>("");
  const [designerTrackingCode, setDesignerTrackingCode] = React.useState<string>("");

  // تیک استفاده از انبار پرتی و ضایعات قابل استفاده (Offcuts Scrap Re-use)

  // دیالوگ آنالیز برش و پرتی ورق (CutMaster Nesting Optimizer)
  const [showNestingDialog, setShowNestingDialog] = React.useState<boolean>(false);

  // دیالوگ پیش‌نمایش سند رسمی چاپی A4
  const [showOfficialInvoiceDialog, setShowOfficialInvoiceDialog] = React.useState<boolean>(false);

  // لیست یونیت‌ها و قطعات سفارشی
  const [customUnits, setCustomUnits] = React.useState<CustomPartItem[]>([]);
  const [newUnitName, setNewUnitName] = React.useState<string>("");
  const [newUnitLength, setNewUnitLength] = React.useState<number>(0);
  const [newUnitWidth, setNewUnitWidth] = React.useState<number>(0);
  const [newUnitCount, setNewUnitCount] = React.useState<number>(1);

  // ───────────────────────── تجربه یکپارچه تست بلوم (Test Blum Step 2) ─────────────────────────
  // گام دوم پیش‌فرض تمام سفارش‌های جدید تجربه یکپارچه تست بلوم است؛ نسخه قبلی به عنوان آرشیو قابل دسترسی است.
  const [showLegacyStep2, setShowLegacyStep2] = React.useState<boolean>(false);
  const gridPartsRef = React.useRef<(() => RawPartItem[] | undefined) | null>(null);
  const [pendingExcelParts, setPendingExcelParts] = React.useState<RawPartItem[] | null>(null);
  const [testBlumParts, setTestBlumParts] = React.useState<RawPartItem[]>([]);

  // ───────────────────────── تجربهٔ درب کابینت (سفارش جدید) ─────────────────────────
  // سفارش جدید فقط «درب کابینت»؛ سفارش/پیش‌نویس چندمحصولی قدیمی به فرم قبلی برمی‌گردد.
  const [doorExperience, setDoorExperience] = React.useState<boolean>(true);
  const doorOnlyOrder = isDoorOnlyOrder(productSections);
  const useDoorExperience = doorExperience && doorOnlyOrder;

  // در تجربهٔ درب، بخش سفارش فقط DOOR است (انتخاب خانواده پنهان می‌شود)
  React.useEffect(() => {
    if (!showLegacyStep2 || !useDoorExperience || currentStep !== 2) return;
    if (productType !== "DOOR") setProductType("DOOR");
    if (!productSections.includes("DOOR")) setProductSections(["DOOR"]);
  }, [showLegacyStep2, useDoorExperience, currentStep, productType, productSections]);

  // همگام‌سازی ابعاد/تعداد درب برای قواعد مالی گام ۳ از روی ردیف‌های واقعی
  React.useEffect(() => {
    if (!useDoorExperience) return;
    const rows = groupDoorRows(customUnits).filter((r) => (CABINET_DOOR_TEMPLATE_CODES as readonly string[]).includes(r.templateCode));
    const leaves = rows.reduce((sum, r) => sum + r.count, 0);
    if (leaves > 0) {
      setDoorCount(leaves);
      const first = rows[0].build;
      setDoorWidthMm(Math.round(first.geometry.widthMm));
      setDoorHeightMm(Math.round(first.geometry.heightMm));
      setDoorThicknessMm(Number(first.params.thickness ?? 18));
    }
  }, [useDoorExperience, customUnits]);

  // ───────────────────────── داده‌های مرحله ۳: نوع سند، فرمول ساخت و قیمت‌گذاری BOM ─────────────────────────
  const [documentMode, setDocumentMode] = React.useState<"PROFORMA" | "FINAL_INVOICE">("PROFORMA");

  const [orderRates, setOrderRates] = React.useState<Record<string, { amount: number; productId?: string; name?: string }>>({});
  const [serviceLines, setServiceLines] = React.useState<(WorkshopServiceRate & { quantity: number })[]>([]);
  const serviceRates = useQuery({ queryKey: ["workshop-service-rates"], queryFn: getWorkshopServiceRates, enabled: open && currentStep === 3 });
  const serviceTotal = serviceLines.reduce((sum, row) => sum + Math.round(row.quantity * row.amount), 0);
  function enterRate(key: string, value: string) {
    setOrderRates(prev => {
      const next = { ...prev };
      if (!value.trim()) delete next[key];
      else next[key] = { amount: Math.max(0, Number(value) || 0) };
      return next;
    });
  }
  function catalogRate(key: "bodySheetUnitPrice" | "doorSheetUnitPrice" | "edgeTapeUnitPrice" | "hingeUnitPrice" | "countertopUnitPrice", unit: string) {
    return <ProductSearchSelect value={orderRates[key]?.productId} placeholder={orderRates[key]?.name || "انتخاب از قیمت کالا"}
      onChange={p => {
        if (!p) return;
        const amount = p.prices?.[0]?.salePrice ?? p.salePrice;
        if (p.unit?.trim() !== unit || amount == null) {
          toast.error(`کالایی با واحد «${unit}» و قیمت فروش ثبت‌شده انتخاب کنید.`); return;
        }
        const setMaterialName = {
          bodySheetUnitPrice: setBodyMaterial, doorSheetUnitPrice: setDoorMaterial,
          edgeTapeUnitPrice: setEdgePvc, hingeUnitPrice: setHardwareBrand, countertopUnitPrice: setCountertopType,
        }[key];
        setMaterialName?.(p.name);
        setOrderRates(prev => ({ ...prev, [key]: { amount, productId: p.id, name: p.name } }));
      }} />;
  }

  // ۱. نوار لبه PVC
  const edgeTapeUnitPrice = orderRates["edgeTapeUnitPrice"]?.amount ?? 0;
  const [edgeTapeCustomMeters, setEdgeTapeCustomMeters] = React.useState<number | null>(null);

  // ۲. ورق‌های بدنه MDF
  const bodySheetUnitPrice = orderRates["bodySheetUnitPrice"]?.amount ?? 0;
  const [bodySheetsCustomCount, setBodySheetsCustomCount] = React.useState<number | null>(null);

  // ۳. ورق‌های نما و هایگلاس
  const doorSheetUnitPrice = orderRates["doorSheetUnitPrice"]?.amount ?? 0;
  const [doorSheetsCustomCount, setDoorSheetsCustomCount] = React.useState<number | null>(null);

  // ۴. یراق‌آلات و لولاها
  const hingeUnitPrice = orderRates["hingeUnitPrice"]?.amount ?? 0;
  const [hingesCustomCount, setHingesCustomCount] = React.useState<number | null>(null);

  // ۵. صفحه رویه کابینت
  const countertopUnitPrice = orderRates["countertopUnitPrice"]?.amount ?? 0;
  const [countertopCustomMeters, setCountertopCustomMeters] = React.useState<number | null>(null);

  // ۶. اجرت کارگاهی (برش، لبه‌چسبان، مونتاژ)


  // ۷. هزینه نصب و لجستیک
  const installationFee = orderRates["installationFee"]?.amount ?? 0;

  // ۸. تخفیف و شرایط پرداخت
  const [discountType, setDiscountType] = React.useState<"PERCENT" | "FIXED">("PERCENT");
  const [discountPercent, setDiscountPercent] = React.useState<number>(0); // درصد تخفیف
  const [discountFixedAmount, setDiscountFixedAmount] = React.useState<number>(0);
  const [depositPercent, setDepositPercent] = React.useState<number>(0); // درصد بیعانه
  const [validityDays, setValidityDays] = React.useState<number>(0); // مهلت اعتبار

  // فرمول تولید و ایستگاه‌های سفارشی (قابل ویرایش توسط مدیر کل و مدیر تولید)
  const [bomId, setBomId] = React.useState("");
  const formulas = useQuery({ queryKey: ["wood-order-active-boms"], queryFn: () => getBoms({ isActive: true }), enabled: open && currentStep === 2 });
  const formula = useQuery({ queryKey: ["wood-order-bom", bomId], queryFn: () => getBomById(bomId), enabled: open && !!bomId });
  const routingStations = React.useMemo(() => (formula.data?.operations ?? []).map(op => ({
    id: op.id, step: op.step, name: op.title, code: op.workstation?.code ?? "",
    minutes: op.durationMinutes, defaultMinutes: op.durationMinutes, isActive: true, description: op.instructions ?? "",
  })), [formula.data]);
  // ───────────────────────── استعلام انبار در گام مشخصات ساخت WMS ─────────────────────────
  const [selectedWarehouseId, setSelectedWarehouseId] = React.useState<string>("");

  // ───────────────────────── جزئیات تحویل: برنامه تولید، اکیپ پرسنل و پیامک ─────────────────────────
  const [orderPriority, setOrderPriority] = React.useState<number>(1);
  const [targetQuantity, setTargetQuantity] = React.useState<number>(1);
  const [dueDate, setDueDate] = React.useState<string>("");
  const [assignedInstaller, setAssignedInstaller] = React.useState<string>("");
  const [installerPhone, setInstallerPhone] = React.useState<string>("");
  const [driverName, setDriverName] = React.useState<string>("");
  const [driverPhone, setDriverPhone] = React.useState<string>("");
  const [orderNotes, setOrderNotes] = React.useState<string>("");
  const [sendSmsTracking, setSendSmsTracking] = React.useState<boolean>(false);

  // پایش اتصال شبکه و بازیابی اولیه پیش‌نویس از حافظه مرورگر
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    try {
      const raw = localStorage.getItem("kardo_wood_wizard_draft_v2");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.customerName || parsed.customerPhone || parsed.customUnits?.length || parsed.projectTitle)) {
          setSavedDraftFound(true);
          setSavedDraftData(parsed);
          setDraftLastSavedTime(parsed.savedAt || null);
        }
      }
    } catch (e) {
      console.warn("Failed to read draft from localStorage:", e);
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  React.useEffect(() => {
    if (!open) {
      setSubmittedOrderGuidance(null);
      setCreatedOrderSummary(null);
      return;
    }
    if (initialCustomer) {
      setCurrentStep(1);
      setSelectedCustomerId(initialCustomer.id || "");
      setCustomerName(initialCustomer.fullName || "");
      setCustomerPhone(initialCustomer.phone || "");
      if (initialCustomer.address) {
        setProjectAddress(initialCustomer.address);
        setDeliveryDestination("PROJECT_ADDRESS");
      }
      setAdditionalPhones([]);
      setProjectTitle(`پروژه ساخت ${initialCustomer.fullName || ""}`);
      handleSelectProjectOrigin("DIRECT");
      return;
    }
    if (!sourceLead) return;
    setCurrentStep(1);
    setSelectedCustomerId(sourceLead.customerId || "");
    setCustomerName(sourceLead.contactName);
    setCustomerPhone(sourceLead.contactPhone);
    setAdditionalPhones([]);
    setProjectTitle(sourceLead.title);
    handleSelectProjectOrigin("DIRECT");
  }, [open, sourceLead, initialCustomer]);

  React.useEffect(() => {
    try { localStorage.removeItem("kardo_wood_wizard_draft"); } catch {}
  }, []);

  // ذخیره‌سازی خودکار مقادیر فرم در LocalStorage
  React.useEffect(() => {
    if (typeof window === "undefined" || isRestoringRef.current) return;
    if (customerName || customerPhone || customUnits.length > 0 || projectTitle || projectAddress || Object.values(projectSite).some((value) => value.trim())) {
      const draftPayload = {
        savedAt: new Date().toISOString(),
        orderRates, serviceLines,
        edgeTapeCustomMeters, bodySheetsCustomCount, doorSheetsCustomCount, hingesCustomCount, countertopCustomMeters,
        bomId,
        selectedWarehouseId,
        wizardVersion: 3, targetQuantity, currentStep,
        projectOrigin,
        selectedCustomerId,
        customerName,
        customerPhone,
        selectedReferrerId,
        referrerName,
        referrerPhone,
        customerType,
        endClientName,
        projectTitle,
        projectAddress,
        projectSite,
        deliveryDestination,
        serviceOverrides, additionalPhones,
        sectionRuns, sectionMaterials, productSections,
        productType,
        technicalReadinessStatus,
        baseLengthM,
        wallLengthM,
        cabinetHeightCm,
        doorHeightMm,
        doorWidthMm,
        doorThicknessMm,
        doorCount,
        doorSwing,
        closetLengthM,
        closetHeightM,
        closetDepthCm,
        closetDoorsCount,
        closetDoorType,
        deskLengthCm,
        deskWidthCm,
        deskHeightCm,
        hasLReturn,
        bodyMaterial,
        doorMaterial,
        edgePvc,
        hardwareBrand,
        countertopType,
        customUnits,
        documentMode,
        discountType,
        discountPercent,
        discountFixedAmount,
        depositPercent,
        assignedInstaller,
        installerPhone,
        driverName,
        driverPhone,
        dueDate,
        orderPriority,
        orderNotes,
      };
      // ذخیرهٔ تجمیعی پیش‌نویس: حین کشیدن کنترل‌ها/تایپ، برای هر تغییر درخواستی ثبت نمی‌شود
      const timer = setTimeout(() => {
        try {
          localStorage.setItem("kardo_wood_wizard_draft_v2", JSON.stringify(draftPayload));
          setDraftLastSavedTime(draftPayload.savedAt);
        } catch (e) {
          console.warn("Auto-save draft failed:", e);
        }
      }, 600);
      return () => clearTimeout(timer);
    }
  }, [
    sectionRuns, sectionMaterials, productSections, orderRates, serviceLines, edgeTapeCustomMeters, bodySheetsCustomCount, doorSheetsCustomCount, hingesCustomCount, countertopCustomMeters, bomId, selectedWarehouseId, targetQuantity,
    currentStep,
    projectOrigin,
    selectedCustomerId,
    customerName,
    customerPhone,
    selectedReferrerId,
    referrerName,
    referrerPhone,
    customerType,
    endClientName,
    projectTitle,
    projectAddress,
    projectSite,
    deliveryDestination,
    serviceOverrides, additionalPhones,
    productType,
    technicalReadinessStatus,
    baseLengthM,
    wallLengthM,
    cabinetHeightCm,
    doorHeightMm,
    doorWidthMm,
    doorThicknessMm,
    doorCount,
    doorSwing,
    closetLengthM,
    closetHeightM,
    closetDepthCm,
    closetDoorsCount,
    closetDoorType,
    deskLengthCm,
    deskWidthCm,
    deskHeightCm,
    hasLReturn,
    bodyMaterial,
    doorMaterial,
    edgePvc,
    hardwareBrand,
    countertopType,
    customUnits,
    documentMode,
    discountType,
    discountPercent,
    discountFixedAmount,
    depositPercent,
    assignedInstaller,
    installerPhone,
    driverName,
    driverPhone,
    dueDate,
    orderPriority,
    orderNotes,
  ]);

  const handleRestoreDraft = () => {
    if (!savedDraftData) return;
    isRestoringRef.current = true;
    try {
      if (savedDraftData.projectOrigin) setProjectOrigin(savedDraftData.projectOrigin);
      if (savedDraftData.selectedCustomerId !== undefined) setSelectedCustomerId(savedDraftData.selectedCustomerId);
      if (savedDraftData.customerName) setCustomerName(savedDraftData.customerName);
      if (savedDraftData.customerPhone) setCustomerPhone(savedDraftData.customerPhone);
      if (savedDraftData.selectedReferrerId !== undefined) setSelectedReferrerId(savedDraftData.selectedReferrerId);
      if (savedDraftData.referrerName) setReferrerName(savedDraftData.referrerName);
      if (savedDraftData.referrerPhone) setReferrerPhone(savedDraftData.referrerPhone);
      if (savedDraftData.customerType) setCustomerType(savedDraftData.customerType);
      if (savedDraftData.endClientName) setEndClientName(savedDraftData.endClientName);
      if (savedDraftData.projectTitle) setProjectTitle(savedDraftData.projectTitle);
      if (savedDraftData.projectAddress) setProjectAddress(savedDraftData.projectAddress);
      if (savedDraftData.projectSite && typeof savedDraftData.projectSite === "object") {
        setProjectSite((previous) => {
          const restored = { ...previous };
          for (const key of Object.keys(previous) as (keyof typeof previous)[]) {
            if (typeof savedDraftData.projectSite[key] === "string") restored[key] = savedDraftData.projectSite[key];
          }
          return restored;
        });
      }
      if (savedDraftData.deliveryDestination) setDeliveryDestination(savedDraftData.deliveryDestination);
      setServiceOverrides(savedDraftData.serviceOverrides ?? (Array.isArray(savedDraftData.requiredServices)
        ? Object.fromEntries(["SAW","EDGE","CNC","ASSM","QC_PACK","INST"].map(code => [code, savedDraftData.requiredServices.includes(code)])) : {}));
      setAdditionalPhones(Array.isArray(savedDraftData.additionalPhones) ? savedDraftData.additionalPhones.filter((v: unknown) => typeof v === "string") : []);
      setSectionRuns(Object.fromEntries(Object.entries(savedDraftData.sectionRuns ?? {}).filter(([,n])=>typeof n==="number" && Number.isSafeInteger(n) && n>0)) as Record<string,number>);
      setSectionMaterials(savedDraftData.sectionMaterials ?? {});
      setProductSections(savedDraftData.productSections ?? (savedDraftData.productType ? [savedDraftData.productType] : []));
      if (savedDraftData.productType) setProductType(savedDraftData.productType);
      setBomId(savedDraftData.bomId || "");
      if (savedDraftData.technicalReadinessStatus) setTechnicalReadinessStatus(savedDraftData.technicalReadinessStatus);
      if (savedDraftData.baseLengthM !== undefined) setBaseLengthM(savedDraftData.baseLengthM);
      if (savedDraftData.wallLengthM !== undefined) setWallLengthM(savedDraftData.wallLengthM);
      if (savedDraftData.cabinetHeightCm !== undefined) setCabinetHeightCm(savedDraftData.cabinetHeightCm);
      if (savedDraftData.doorHeightMm !== undefined) setDoorHeightMm(savedDraftData.doorHeightMm);
      if (savedDraftData.doorWidthMm !== undefined) setDoorWidthMm(savedDraftData.doorWidthMm);
      if (savedDraftData.doorThicknessMm !== undefined) setDoorThicknessMm(savedDraftData.doorThicknessMm);
      if (savedDraftData.doorCount !== undefined) setDoorCount(savedDraftData.doorCount);
      if (savedDraftData.doorSwing) setDoorSwing(savedDraftData.doorSwing);
      if (savedDraftData.closetLengthM !== undefined) setClosetLengthM(savedDraftData.closetLengthM);
      if (savedDraftData.closetHeightM !== undefined) setClosetHeightM(savedDraftData.closetHeightM);
      if (savedDraftData.closetDepthCm !== undefined) setClosetDepthCm(savedDraftData.closetDepthCm);
      if (savedDraftData.closetDoorsCount !== undefined) setClosetDoorsCount(savedDraftData.closetDoorsCount);
      if (savedDraftData.closetDoorType) setClosetDoorType(savedDraftData.closetDoorType);
      if (savedDraftData.deskLengthCm !== undefined) setDeskLengthCm(savedDraftData.deskLengthCm);
      if (savedDraftData.deskWidthCm !== undefined) setDeskWidthCm(savedDraftData.deskWidthCm);
      if (savedDraftData.deskHeightCm !== undefined) setDeskHeightCm(savedDraftData.deskHeightCm);
      if (savedDraftData.hasLReturn !== undefined) setHasLReturn(savedDraftData.hasLReturn);
      if (savedDraftData.bodyMaterial) setBodyMaterial(savedDraftData.bodyMaterial);
      if (savedDraftData.doorMaterial) setDoorMaterial(savedDraftData.doorMaterial);
      if (savedDraftData.edgePvc) setEdgePvc(savedDraftData.edgePvc);
      if (savedDraftData.hardwareBrand) setHardwareBrand(savedDraftData.hardwareBrand);
      if (savedDraftData.countertopType) setCountertopType(savedDraftData.countertopType);
      if (Array.isArray(savedDraftData.customUnits)) {
        const units = [...savedDraftData.customUnits];
        const mappings = savedDraftData.initialMaterials?.materialMappings;
        if (Array.isArray(mappings)) {
          for (const m of mappings) {
            for (const u of units) {
              const raw = (u.rawMaterial || u.material || "").trim();
              const thick = u.thicknessMm ?? 16;
              if (raw === m.rawMaterial && thick === m.thicknessMm && !u.materialProductId) {
                u.materialProductId = m.productId;
                u.material = m.productName;
              }
            }
          }
        }
        setCustomUnits(units);
      }
      setEdgeTapeCustomMeters(savedDraftData.edgeTapeCustomMeters ?? null);
      setBodySheetsCustomCount(savedDraftData.bodySheetsCustomCount ?? null);
      setDoorSheetsCustomCount(savedDraftData.doorSheetsCustomCount ?? null);
      setHingesCustomCount(savedDraftData.hingesCustomCount ?? null);
      setCountertopCustomMeters(savedDraftData.countertopCustomMeters ?? null);
      setOrderRates(savedDraftData.orderRates || {});
      setServiceLines(savedDraftData.serviceLines || []);
      if (savedDraftData.documentMode) setDocumentMode(savedDraftData.documentMode);
      if (savedDraftData.discountType) setDiscountType(savedDraftData.discountType);
      if (savedDraftData.discountPercent !== undefined) setDiscountPercent(savedDraftData.discountPercent);
      if (savedDraftData.discountFixedAmount !== undefined) setDiscountFixedAmount(savedDraftData.discountFixedAmount);
      if (savedDraftData.depositPercent !== undefined) setDepositPercent(savedDraftData.depositPercent);
      if (savedDraftData.assignedInstaller) setAssignedInstaller(savedDraftData.assignedInstaller);
      if (savedDraftData.installerPhone) setInstallerPhone(savedDraftData.installerPhone);
      if (savedDraftData.driverName) setDriverName(savedDraftData.driverName);
      if (savedDraftData.driverPhone) setDriverPhone(savedDraftData.driverPhone);
      if (savedDraftData.dueDate) setDueDate(savedDraftData.dueDate);
      if (savedDraftData.orderPriority !== undefined) setOrderPriority(savedDraftData.orderPriority);
      if (savedDraftData.orderNotes) setOrderNotes(savedDraftData.orderNotes);
      if (savedDraftData.selectedWarehouseId) setSelectedWarehouseId(savedDraftData.selectedWarehouseId);
      if (savedDraftData.targetQuantity > 0) setTargetQuantity(savedDraftData.targetQuantity);
      const savedStep = Number(savedDraftData.currentStep) || 1;
      setCurrentStep(savedDraftData.wizardVersion !== 3 && savedStep === 4 ? 2 : Math.min(3, Math.max(1, savedStep)));

      setSavedDraftFound(false);
      toast.success("پیش‌نویس قبلی سفارش با موفقیت بازیابی شد.");
    } finally {
      setTimeout(() => {
        isRestoringRef.current = false;
      }, 500);
    }
  };

  const handleDiscardDraft = () => {
    try {
      localStorage.removeItem("kardo_wood_wizard_draft_v2");
    } catch {}
    setSavedDraftFound(false);
    setSavedDraftData(null);
    toast.info("پیش‌نویس ذخیره‌شده حذف گردید.");
  };

  const customerSearch = useWizardPeopleSearch(customerSearchQuery, open && isCustomerDropdownOpen);
  const referrerSearch = useWizardPeopleSearch(referrerSearchQuery, open && isReferrerDropdownOpen);
  const filteredCustomers = customerSearch.matches;
  const filteredReferrers = referrerSearch.matches;
  const { data: selectedCustomer } = useQuery({
    queryKey: ["customers", "wood-order-detail", selectedCustomerId],
    queryFn: () => getCustomer(selectedCustomerId),
    enabled: open && !!selectedCustomerId,
    staleTime: 30_000,
  });
  const { data: selectedReferrer } = useQuery({
    queryKey: ["customers", "wood-order-detail", selectedReferrerId],
    queryFn: () => getCustomer(selectedReferrerId),
    enabled: open && !!selectedReferrerId,
    staleTime: 30_000,
  });
  const selectedCustomerAddress = selectedCustomer?.address ||
    (initialCustomer?.id === selectedCustomerId ? initialCustomer?.address : undefined);

  // بارگذاری پرسنل و کاربران سیستم برای انتصاب راننده و نصاب
  const { data: systemUsers = [] } = useQuery<SystemUser[]>({
    queryKey: ["users"],
    queryFn: () => getUsers(),
    enabled: open,
  });

  // بارگذاری انبارها
  const { data: warehouses = [] } = useQuery<WarehouseType[]>({
    queryKey: ["warehouses"],
    queryFn: () => getWarehouses(),
    enabled: open,
  });


  // بارگذاری دسته‌بندی‌های کالا
  const { data: categories = [] } = useQuery<Category[]>({
    queryKey: ["categories"],
    queryFn: () => getCategories(),
    enabled: open,
  });

  // بارگذاری محصولات کاتالوگ جهت افزودن به سفارش
  const { data: catalogProducts = [], isLoading: isLoadingCatalog } = useQuery<Product[]>({
    queryKey: ["products", "wizard-catalog"],
    queryFn: () => getProducts(),
    enabled: open,
  });

  const [selectedCatalogCategory, setSelectedCatalogCategory] = React.useState<string>("ALL");
  const [catalogSearch, setCatalogSearch] = React.useState<string>("");
  const [isCatalogPickerOpen, setIsCatalogPickerOpen] = React.useState<boolean>(false);

  const filteredCatalogProducts = React.useMemo(() => {
    let list = catalogProducts;
    if (selectedCatalogCategory !== "ALL") {
      list = list.filter((p) => p.categoryId === selectedCatalogCategory);
    }
    if (catalogSearch.trim()) {
      const q = catalogSearch.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.name?.toLowerCase().includes(q) ||
          p.sku?.toLowerCase().includes(q) ||
          p.partNumber?.toLowerCase().includes(q)
      );
    }
    return list.slice(0, 12);
  }, [catalogProducts, selectedCatalogCategory, catalogSearch]);

  // تغییر منشأ پروژه («مراجعهٔ مستقیم» یا «معرفی همکار»)
  function handleSelectProjectOrigin(origin: "DIRECT" | "COLLABORATOR_REFERRAL") {
    setProjectOrigin(origin);
    setCustomerType(origin === "COLLABORATOR_REFERRAL" ? "B2B" : "B2C");
    if (origin === "DIRECT") {
      // اگر پروژه از «معرفی همکار» به «مستقیم» تغییر کرد، شناسهٔ معرف باید هم در فرم و هم در رکورد ذخیره‌شده خالی باشد
      setSelectedReferrerId("");
      setReferrerName("");
      setReferrerPhone("");
      setReferrerSearchQuery("");
      setReferrerPhoneConflict(null);
      setReferrerSimilarNames([]);
    }
  }

  // استعلام زنده برای شماره و نام مشتری نهایی
  React.useEffect(() => {
    const hasPhone = Boolean(customerPhone.trim());
    const hasName = customerName.trim().length >= 2;
    if (selectedCustomerId || (!hasPhone && !hasName)) {
      setCustomerPhoneConflict(null);
      setCustomerSimilarNames([]);
      return;
    }
    const timer = setTimeout(() => {
      lookupCustomer({ phone: hasPhone ? customerPhone : undefined, name: hasName ? customerName.trim() : undefined })
        .then((res) => {
          if (res.exactMatch && res.exactMatch.id !== selectedCustomerId) {
            setCustomerPhoneConflict(res.exactMatch);
          } else {
            setCustomerPhoneConflict(null);
          }
          if (res.similarCustomers && res.similarCustomers.length > 0) {
            setCustomerSimilarNames(res.similarCustomers.filter((c) => c.id !== selectedCustomerId));
          } else {
            setCustomerSimilarNames([]);
          }
        })
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [customerPhone, customerName, selectedCustomerId]);

  // استعلام زنده برای شماره و نام همکار معرف
  React.useEffect(() => {
    const hasRefPhone = Boolean(referrerPhone.trim());
    const hasRefName = referrerName.trim().length >= 2;
    if (projectOrigin !== "COLLABORATOR_REFERRAL" || selectedReferrerId || (!hasRefPhone && !hasRefName)) {
      setReferrerPhoneConflict(null);
      setReferrerSimilarNames([]);
      return;
    }
    const timer = setTimeout(() => {
      lookupCustomer({ phone: hasRefPhone ? referrerPhone : undefined, name: hasRefName ? referrerName.trim() : undefined })
        .then((res) => {
          if (res.exactMatch && res.exactMatch.id !== selectedReferrerId) {
            setReferrerPhoneConflict(res.exactMatch);
          } else {
            setReferrerPhoneConflict(null);
          }
          if (res.similarCustomers && res.similarCustomers.length > 0) {
            setReferrerSimilarNames(res.similarCustomers.filter((c) => c.id !== selectedReferrerId));
          } else {
            setReferrerSimilarNames([]);
          }
        })
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [projectOrigin, referrerPhone, referrerName, selectedReferrerId]);

  // انتخاب مشتری نهایی
  function handleSelectCustomer(cust: Customer) {
    const full = cust.fullName || `${cust.firstName || ""} ${cust.lastName || ""}`;
    const ph = (cust.phones?.find(p => p.isPrimary) ?? cust.phones?.[0])?.phone || "";
    setAdditionalPhones((cust.phones || []).filter(p => p.phone !== ph).map(p => p.phone));
    queryClient.setQueryData(["customers", "wood-order-detail", cust.id], cust);
    setSelectedCustomerId(cust.id);
    setCustomerName(full.trim());
    setCustomerPhone(ph);

    if (cust.nationalId) setNationalId(cust.nationalId);
    if (cust.creditLimit) setCreditLimitTomans(Math.round(cust.creditLimit / 10));
    setCustomerPhoneConflict(null);
    setCustomerSimilarNames([]);
    setIsCustomerDropdownOpen(false);
    toast.success(`مشتری نهایی «${full}» انتخاب شد.`);
  }

  // انتخاب همکار معرف
  function handleSelectReferrer(ref: Customer) {
    const full = ref.fullName || `${ref.firstName || ""} ${ref.lastName || ""}`;
    const ph = ref.phones?.[0]?.phone || "";
    queryClient.setQueryData(["customers", "wood-order-detail", ref.id], ref);
    setSelectedReferrerId(ref.id);
    setReferrerName(full.trim());
    setReferrerPhone(ph);
    setReferrerPhoneConflict(null);
    setReferrerSimilarNames([]);
    setIsReferrerDropdownOpen(false);
    toast.success(`همکار معرف «${full}» انتخاب شد.`);
  }

  // ثبت سریع مشتری نهایی
  const createCustomerMutation = useMutation({
    mutationFn: (body: any) => createCustomer(body),
    onSuccess: (newCust: Customer) => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.setQueryData(["customers", "wood-order-detail", newCust.id], newCust);
      setSelectedCustomerId(newCust.id);
      setCustomerPhoneConflict(null);
      setCustomerSimilarNames([]);
      setIsCustomerDropdownOpen(false);
      toast.success(`پرونده کارفرما «${customerName}» ثبت و به سفارش متصل گردید.`);
    },
    onError: (err: any) => {
      if (err?.error === "PHONE_ALREADY_USED" && err?.customerId) {
        toast.error(`این شماره قبلاً برای «${err.customerName || "شخص دیگری"}» ثبت شده است.`);
        setCustomerPhoneConflict({
          id: err.customerId,
          firstName: err.customerName || "کارفرما",
          fullName: err.customerName,
          phones: [{ phone: err.phone || customerPhone }],
        } as any);
        return;
      }
      toast.error(`خطا در ثبت مشتری: ${err?.message || "ارتباط با سرور برقرار نشد."}`);
    },
  });

  function handleCreateNewCustomer() {
    if (!customerName.trim()) {
      toast.error("لطفاً نام و نام خانوادگی مشتری نهایی را وارد نمایید.");
      return;
    }
    if (!customerPhone.trim()) {
      toast.error("شماره تماس همراه کارفرما جهت ثبت پرونده الزامی است.");
      return;
    }
    const parts = customerName.trim().split(" ");
    if (!distinctPhones()) return;
    const firstName = parts[0];
    const lastName = parts.slice(1).join(" ") || "—";

    createCustomerMutation.mutate({
      firstName,
      lastName,
      nationalId: nationalId.trim() || undefined,
      address: customerAddress.trim() || undefined,
      categoryId: customerCategoryId || undefined,
      creditLimit: creditLimitTomans ? Math.min(Math.round(creditLimitTomans * 10), 2000000000) : undefined,
      creditDays: creditDays > 0 ? creditDays : undefined,
      note: customerSpecialNotes.trim() || undefined,
      phones: [
        { phone: customerPhone.trim(), isPrimary: true, label: "موبایل" },
        ...contactPhones.map(phone => ({ phone, isPrimary: false, label: "تماس تکمیلی" })),
      ],
    });
  }

  // ثبت سریع همکار معرف
  const createReferrerMutation = useMutation({
    mutationFn: (body: any) => createCustomer(body),
    onSuccess: (newRef: Customer) => {
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.setQueryData(["customers", "wood-order-detail", newRef.id], newRef);
      setSelectedReferrerId(newRef.id);
      setReferrerPhoneConflict(null);
      setReferrerSimilarNames([]);
      setIsReferrerDropdownOpen(false);
      toast.success(`پرونده همکار معرف «${referrerName}» ثبت و متصل شد.`);
    },
    onError: (err: any) => {
      if (err?.error === "PHONE_ALREADY_USED" && err?.customerId) {
        toast.error(`این شماره قبلاً برای «${err.customerName || "همکار دیگری"}» ثبت شده است.`);
        setReferrerPhoneConflict({
          id: err.customerId,
          firstName: err.customerName || "همکار معرف",
          fullName: err.customerName,
          phones: [{ phone: err.phone || referrerPhone }],
        } as any);
        return;
      }
      toast.error(`خطا در ثبت همکار معرف: ${err?.message || "ارتباط با سرور برقرار نشد."}`);
    },
  });

  function handleCreateNewReferrer() {
    if (!referrerName.trim()) {
      toast.error("لطفاً نام همکار معرف را وارد نمایید.");
      return;
    }
    if (!referrerPhone.trim()) {
      toast.error("شماره تماس همراه همکار معرف الزامی است.");
      return;
    }
    const parts = referrerName.trim().split(" ");
    const firstName = parts[0];
    const lastName = parts.slice(1).join(" ") || "—";

    createReferrerMutation.mutate({
      firstName,
      lastName,
      note: "ثبت‌شده به عنوان همکار معرف در سفارشات کارگاهی",
      phones: [{ phone: referrerPhone.trim(), isPrimary: true, label: "موبایل" }],
    });
  }

  // قطعات نمای انفجاری ۳ بعدی
  const explodedParts = React.useMemo(() => {
    if (!customUnits || customUnits.length === 0) return undefined;
    return customUnits.map((u, idx) => ({
      id: `exp-${u.id}`,
      name: u.name,
      nameFa: u.name,
      material: bodyMaterial,
      lengthMm: u.lengthMm,
      widthMm: u.widthMm,
      thicknessMm: 16,
      barcode: `CUT-1405-P${String(idx + 1).padStart(2, "0")}-1`,
      status: "CNC_DONE" as const,
      pos: [(idx - 1) * 30, (idx % 2) * 20, 0] as [number, number, number],
      explodeDir: [(idx - 1) * 45, 0, (idx % 2 === 0 ? 1 : -1) * 35] as [number, number, number],
      size: [Math.max(1, u.widthMm / 15), Math.max(1, u.lengthMm / 15), 1.6] as [number, number, number],
    }));
  }, [customUnits, bodyMaterial]);

  // افزودن کالا از کاتالوگ به لیست یونیت‌ها
  function handleAddCatalogProduct(product: Product) {
    const existingIndex = customUnits.findIndex((u) => u.name === product.name);
    if (existingIndex >= 0) {
      setCustomUnits((prev) =>
        prev.map((item, idx) =>
          idx === existingIndex ? { ...item, count: item.count + 1 } : item
        )
      );
      toast.success(`تعداد «${product.name}» به ${customUnits[existingIndex].count + 1} افزایش یافت.`);
    } else {
      setCustomUnits((prev) => [
        ...prev,
        {
          id: String(Date.now()),
          name: product.name,
          lengthMm: 0,
          widthMm: 0,
          count: 1,
          price: product.prices?.[0]?.salePrice ?? product.salePrice ?? undefined,
        },
      ]);
      toast.success(`«${product.name}» به لیست اقلام کارگاه اضافه شد.`);
    }
  }

  // فراخوانی واقعی از پورتال طراح
  async function handleFetchFromDesigner() {
    if (!designerTrackingCode.trim()) {
      toast.error("لطفاً کد رهگیری سفارش طراحی را وارد فرمایید.");
      return;
    }
    try {
      const res = await getDesignerOrder(designerTrackingCode.trim());
      if (res.projectTitle) setProjectTitle(res.projectTitle);
      if (res.clientName) setCustomerName(res.clientName);
      if (res.clientPhone) setCustomerPhone(res.clientPhone);
      if (res.address) setProjectAddress(res.address);
      if (res.productType) setProductType(res.productType as any);
      if (res.units && res.units.length > 0) {
        setCustomUnits(
          res.units.map((u, i) => ({
            id: `des-${Date.now()}-${i}`,
            name: u.name,
            lengthMm: u.lengthMm,
            widthMm: u.widthMm,
            count: u.count,
          }))
        );
      }
      setInputMode("MANUAL");
      toast.success(`مشخصات پروژه «${res.projectTitle}» از سامانه طراحان کاردو با موفقیت بارگذاری شد.`);
    } catch (err: any) {
      toast.error(`یافت نشد: ${err.message || "کد طراحی معتبر نیست."}`);
    }
  }

  // محاسبات متراژ کل بر اساس نوع محصول
  const sections = productSections.length ? productSections : productType ? [productType] : [];
  const productionParts=React.useMemo(()=>{
    const withRun = customUnits.map(p=>{
      // قطعات کتابخانهٔ طراحی و اجزای همراه تیراژ مستقل خود را در `count` حمل میکنند؛
      // نباید دوبار در تیراژ بخش (sectionRuns) ضرب شوند.
      const designRunApplied = p.ignoreSectionRun === true || Boolean(p.designInstanceId && p.design && p.ignoreSectionRun !== false);
      const run = designRunApplied ? 1 : (sectionRuns[p.section||productType]??1);
      return {...p,count:p.count*run};
    });
    // قطعهٔ مشترک (تاج/پاخور سراسری) بین چند ردیف فقط یک بار محاسبه میشود
    return deduplicateSharedParts(withRun);
  },[customUnits,sectionRuns,productType]);

  const hasCabinet=sections.includes("CABINET");
  const totalMeters = Number(sections.reduce((sum, section) => {
    const run=sectionRuns[section]??1;
    if (section === "DOOR") return sum + run * doorHeightMm * doorWidthMm / 1e6 * doorCount * 1.5;
    if (section === "CLOSET") return sum + run * closetLengthM * closetHeightM / 2.4;
    if (section === "DESK") return sum + run * deskLengthCm * deskWidthCm / 10000 * 2.2;
    return section === "CABINET" ? sum + run * (baseLengthM + wallLengthM * 0.7) : sum;
  }, 0).toFixed(2));

  const canPriceOrder = technicalReadinessStatus !== "NEEDS_MEASUREMENT"
    && (totalMeters > 0 || customUnits.length > 0);
  const serviceLabels: Record<string, string> = { SAW: "برش", EDGE: "لبه‌چسبانی", CNC: "CNC", ASSM: "مونتاژ", QC_PACK: "کنترل و بسته‌بندی", INST: "نصب", PAINT: "رنگ" };
  const aliases: Record<string, string> = { CUTTING: "SAW", EDGE_BANDING: "EDGE", ASSEMBLY: "ASSM", QC_PACKING: "QC_PACK", INSTALLED: "INST", FINISHING: "PAINT", CNC_DRILLING: "CNC" };
  const suggestedServices = new Set<string>();
  if (canPriceOrder) {
    for (const station of routingStations.filter(s => s.isActive)) {
      const code = aliases[station.code] || station.code;
      suggestedServices.add(code);
      serviceLabels[code] ??= station.name;
    }
    if (!bomId && customUnits.some(p => [p.edgeL1,p.edgeL2,p.edgeW1,p.edgeW2].some(edge => edge?.trim() && edge.trim() !== "-"))) suggestedServices.add("EDGE");
  }
  const requiredServices = Object.keys({...serviceLabels, ...serviceOverrides}).filter(code => serviceOverrides[code] ?? suggestedServices.has(code));

  React.useEffect(() => {
    if (!canPriceOrder) setDocumentMode("PROFORMA");
  }, [canPriceOrder]);

  // محاسبات متریال مصرفی
  const effectivePvcMeters = React.useMemo(() => {
    if (!canPriceOrder) return 0;
    return edgeTapeCustomMeters !== null
      ? edgeTapeCustomMeters
      : Math.max(15, Math.round(totalMeters * 12));
  }, [canPriceOrder, edgeTapeCustomMeters, totalMeters]);

  const effectiveBodySheets = React.useMemo(() => {
    if (!canPriceOrder) return 0;
    return bodySheetsCustomCount !== null
      ? bodySheetsCustomCount
      : Math.max(2, Math.ceil(totalMeters * 1.6));
  }, [canPriceOrder, bodySheetsCustomCount, totalMeters]);

  const effectiveDoorSheets = React.useMemo(() => {
    if (!canPriceOrder) return 0;
    return doorSheetsCustomCount !== null
      ? doorSheetsCustomCount
      : Math.max(1, Math.ceil(totalMeters * 1.1));
  }, [canPriceOrder, doorSheetsCustomCount, totalMeters]);

  const effectiveHingesCount = React.useMemo(() => {
    if (!canPriceOrder) return 0;
    return hingesCustomCount !== null
      ? hingesCustomCount
      : Math.max(8, Math.ceil(totalMeters * 6));
  }, [canPriceOrder, hingesCustomCount, totalMeters]);

  const effectiveCountertopMeters = React.useMemo(() => {
    if (!canPriceOrder) return 0;
    return countertopCustomMeters !== null
      ? countertopCustomMeters
      : Math.max(1, baseLengthM);
  }, [canPriceOrder, countertopCustomMeters, baseLengthM]);

  const missingRates = [
    [effectivePvcMeters, orderRates.edgeTapeUnitPrice],
    [effectiveBodySheets, orderRates.bodySheetUnitPrice],
    [effectiveDoorSheets, orderRates.doorSheetUnitPrice],
    [effectiveHingesCount, orderRates.hingeUnitPrice],
    [hasCabinet ? effectiveCountertopMeters : 0, orderRates.countertopUnitPrice],
  ].some(([quantity, rate]) => Number(quantity) > 0 && !rate);
  const pricesComplete = canPriceOrder && !missingRates;
  // محاسبات ریالی تفکیکی اجزای سفارش
  const edgeTapeTotal = React.useMemo(() => effectivePvcMeters * edgeTapeUnitPrice, [effectivePvcMeters, edgeTapeUnitPrice]);
  const bodySheetsTotal = React.useMemo(() => effectiveBodySheets * bodySheetUnitPrice, [effectiveBodySheets, bodySheetUnitPrice]);
  const doorSheetsTotal = React.useMemo(() => effectiveDoorSheets * doorSheetUnitPrice, [effectiveDoorSheets, doorSheetUnitPrice]);
  const hingesTotal = React.useMemo(() => effectiveHingesCount * hingeUnitPrice, [effectiveHingesCount, hingeUnitPrice]);
  const countertopTotal = React.useMemo(() => Math.round(effectiveCountertopMeters * countertopUnitPrice), [effectiveCountertopMeters, countertopUnitPrice]);
  const laborRateKey = totalMeters > 0 ? "laborPriceRate" : "laborProjectFee";
  const laborPriceRate = orderRates[laborRateKey]?.amount ?? 0;
  const rawLaborTotal = Math.round((totalMeters || 1) * laborPriceRate);
  const customUnitsTotal = React.useMemo(() => productionParts.reduce((acc, u) => acc + (u.price ? u.price * u.count : 0), 0), [productionParts]);

  // مجموع کل متریال پایه (با کسر صرفه‌جویی پرتی)
  const rawMaterialTotal = React.useMemo(() => {
    const gross = bodySheetsTotal + doorSheetsTotal + edgeTapeTotal + hingesTotal + (hasCabinet ? countertopTotal : 0);
    return Math.max(0, gross);
  }, [bodySheetsTotal, doorSheetsTotal, edgeTapeTotal, hingesTotal, countertopTotal, hasCabinet]);

  // تحلیل هوشمند چیدمان برش و محاسبه پرتی ورق‌ها (CutMaster Nesting Optimizer)
  const nestingAnalysis = React.useMemo(() => planSheets(productionParts.filter((part) => part.sheetNestable !== false)), [productionParts]);

  // جمع کل قبل از تخفیف
  const subTotal = React.useMemo(() => {
    return canPriceOrder ? rawMaterialTotal + rawLaborTotal + installationFee + customUnitsTotal + serviceTotal : 0;
  }, [canPriceOrder, rawMaterialTotal, rawLaborTotal, installationFee, customUnitsTotal, serviceTotal]);

  // مبلغ تخفیف
  const discountAmount = React.useMemo(() => {
    if (discountType === "PERCENT") {
      return Math.round((subTotal * discountPercent) / 100);
    }
    return Math.min(subTotal, discountFixedAmount);
  }, [subTotal, discountType, discountPercent, discountFixedAmount]);

  // مبلغ نهایی فاکتور
  const finalTotal = React.useMemo(() => Math.max(0, subTotal - discountAmount), [subTotal, discountAmount]);
  const depositAmount = React.useMemo(() => Math.round((finalTotal * depositPercent) / 100), [finalTotal, depositPercent]);
  const balanceAmount = React.useMemo(() => finalTotal - depositAmount, [finalTotal, depositAmount]);

  // محاسبه مجموع زمان تخمینی تولید بر اساس ایستگاه‌های فعال روتینگ
  const totalProductionMinutes = React.useMemo(() => {
    if (!canPriceOrder) return 0;
    return routingStations
      .filter((s) => s.isActive)
      .reduce((sum, s) => sum + s.minutes, 0);
  }, [routingStations, canPriceOrder]);

  const totalProductionHours = (totalProductionMinutes / 60).toFixed(1);
  const estimatedWorkingDays = Math.max(1, Math.ceil(totalProductionMinutes / (8 * 60)));

  const stockPreview = useQuery({
    queryKey: ["wood-order-formula-stock", bomId, targetQuantity, selectedWarehouseId],
    queryFn: () => checkFormulaStock(bomId, targetQuantity, selectedWarehouseId),
    enabled: open && currentStep === 2 && canPriceOrder && !!bomId && !!selectedWarehouseId && targetQuantity > 0,
  });

  // میوتیشن ثبت سفارش با هندلینگ قطعی و ایمن
  const createOrderMutation = useMutation({
    mutationFn: (body: any) => createWoodProductionOrder(body),
    onSuccess: (order: any) => {
      try {
        localStorage.removeItem("kardo_wood_wizard_draft_v2");
      } catch {}
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["customers"] });

      const guidance = evaluateOrderPostSubmitStatus({
        id: order.id,
        code: order.code,
        status: order.status,
        currentStage: order.currentStage,
        customRoute: order.customRoute,
        isProforma: documentMode === "PROFORMA",
        notes: order.notes,
      });

      setSubmittedOrderGuidance(guidance);
      setCreatedOrderSummary(order);

      toast.success(guidance.title, {
        description: guidance.description,
        duration: 6000,
      });
      if (onSuccess) onSuccess();
    },
    onError: (err: any) => {
      toast.error(`خطا در ثبت سفارش: ${err?.message || "ارتباط با سرور برقرار نشد."}`);
    },
  });

  // اعتبارسنجی مراحل
  function applyImportedParts(parts: RawPartItem[]) {
    // تبدیل به ردیف‌های customUnits جهت حفظ سازگاری کامل با سیستم مالی و پیش‌فاکتور گام ۳
    const mappedUnits: CustomPartItem[] = parts.map((p, idx) => ({
      id: p.id || `tb-part-${idx + 1}`,
      name: p.name,
      partType: p.isDoor ? "DOOR" : "CUSTOM",
      lengthMm: Number(p.length || p.height || 0),
      widthMm: Number(p.width || 0),
      thicknessMm: Number(p.thickness || 16),
      count: Number(p.count || 1),
      material: p.material || "ام‌دی‌اف ۱۶ میل",
      rawMaterial: p.material || "ام‌دی‌اف ۱۶ میل",
      grain: p.grain ?? (p.allowRotation ? "NONE" : "VERTICAL"),
      notes: [p.cncType, p.notes].filter(Boolean).join(" · ") || undefined,
      edgeL1: p.edges?.top ? `PVC ${p.edgeThicknessBySide?.top ?? p.edgeThickness ?? 2}mm` : undefined,
      edgeL2: p.edges?.bottom ? `PVC ${p.edgeThicknessBySide?.bottom ?? p.edgeThickness ?? 2}mm` : undefined,
      edgeW1: p.edges?.left ? `PVC ${p.edgeThicknessBySide?.left ?? p.edgeThickness ?? 2}mm` : undefined,
      edgeW2: p.edges?.right ? `PVC ${p.edgeThicknessBySide?.right ?? p.edgeThickness ?? 2}mm` : undefined,
      isDoor: p.isDoor,
      isCnc: p.isCnc,
      // شناسنامهٔ قطعهٔ واردشده (DXF/پارامتریک/اکسل) باید بدون بازسازی به ردیف برش برسد.
      design: p.design,
      designPartKey: p.designPartKey ?? p.designSnapshot?.partKey,
      designInstanceId: p.designInstanceId ?? p.designSnapshot?.designInstanceId ?? undefined,
      designWorkFace: p.designSnapshot?.workFace,
      designOps: p.designSnapshot?.cncOps,
      designRoute: p.designSnapshot?.route,
      designStatus: p.designSnapshot?.readiness?.production,
      designSnapshot: p.designSnapshot ?? undefined,
    }));
    if (!validateCuttingRows(mappedUnits, true)) return false;
    setTestBlumParts(parts);
    setCustomUnits(mappedUnits);
    setTechnicalReadinessStatus("READY_DESIGN");
    if (parts.some((p) => p.isDoor)) {
      setProductType("DOOR");
      setDoorCount(parts.filter((p) => p.isDoor).reduce((sum, p) => sum + (p.count || 1), 0));
    } else {
      setProductType("CABINET");
    }
    return true;
  }

  function handleNextStep() {
    if (currentStep === 1) {
      if (!projectOrigin) { toast.error("نوع مراجعه را انتخاب کنید."); return; }
      if (!distinctPhones()) return;
      if (!customerName.trim()) {
        toast.error("لطفاً نام و نام خانوادگی مشتری نهایی را وارد نمایید.");
        return;
      }
      if (!customerPhone.trim()) {
        toast.error("لطفاً شماره تلفن همراه مشتری نهایی را جهت ارسال پیامک رهگیری وارد نمایید.");
        return;
      }
      if (projectOrigin === "COLLABORATOR_REFERRAL") {
        if (!referrerName.trim()) {
          toast.error("در پروژه با «معرفی همکار»، انتخاب یا ثبت مشخصات همکار معرف الزامی است.");
          return;
        }
        if (!referrerPhone.trim()) {
          toast.error("لطفاً شماره تلفن همراه همکار معرف را وارد نمایید.");
          return;
        }
        if (selectedCustomerId && selectedReferrerId && selectedCustomerId === selectedReferrerId) {
          toast.error("مشتری نهایی و همکار معرف نمی‌توانند یک شخص باشند. لطفاً شخص دیگری را به عنوان معرف انتخاب کنید یا پروژه را به صورت مراجعه مستقیم ثبت نمایید.");
          return;
        }
      }
    } else if (currentStep === 2 && !showLegacyStep2 && (gridPartsRef.current || pendingExcelParts?.length)) {
      const parts = gridPartsRef.current ? gridPartsRef.current() : pendingExcelParts;
      if (!parts?.length || !applyImportedParts(parts)) return;
    } else if (currentStep === 2) {
      if ((!productType && technicalReadinessStatus !== "NEEDS_MEASUREMENT") || !technicalReadinessStatus) { toast.error("نوع محصول و وضعیت اندازه‌ها را انتخاب کنید."); return; }
      if (!validateCuttingRows()) return;
      if (technicalReadinessStatus !== "NEEDS_MEASUREMENT" && technicalReadinessStatus !== "PRELIMINARY_ESTIMATE" && totalMeters <= 0 && customUnits.length === 0) {
        toast.error("اندازه یا قطعه‌ای اضافه کنید؛ اگر ابعاد هنوز مشخص نیست، «نیاز به اندازه‌گیری» را انتخاب کنید.");
        return;
      }
    }
    setCurrentStep((prev) => Math.min(WIZARD_STEPS.length, prev + 1));
  }

  function handlePrevStep() {
    setCurrentStep((prev) => Math.max(1, prev - 1));
  }

  function handleAddUnit() {
    if (!newUnitName.trim()) {
      toast.error("عنوان یونیت الزامی است.");
      return;
    }
    setCustomUnits((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        name: newUnitName.trim(),
        lengthMm: newUnitLength,
        widthMm: newUnitWidth,
        count: newUnitCount,
      },
    ]);
    setNewUnitName("");
    toast.success("یونیت به لیست افزوده شد.");
  }

  function handleRemoveUnit(id: string) {
    setCustomUnits((prev) => prev.filter((u) => u.id !== id));
  }

  // ثبت نهایی سفارش
  const hasConfirmedDimensions = technicalReadinessStatus === "READY_DESIGN" || technicalReadinessStatus === "COLLABORATOR_DIMENSIONS";
  function validateCuttingRows(rows = customUnits, confirmed = hasConfirmedDimensions) {
    if (!confirmed) return true;
    const invalid = rows.find(p => !(p.material?.trim() && p.lengthMm > 0 && p.widthMm > 0 && (p.thicknessMm ?? 0) > 0 && Number.isSafeInteger(p.count) && p.count > 0));
    if (!invalid) return true;
    toast.error(`جنس، طول، عرض، ضخامت و تعداد «${invalid.name}» را در لیست قطعات بررسی کنید.`);
    return false;
  }
  function handleFinalSubmit() {
    if (!projectOrigin) { setCurrentStep(1); return; }
    if ((!productType && technicalReadinessStatus !== "NEEDS_MEASUREMENT") || !technicalReadinessStatus) { setCurrentStep(2); return; }
    if (!distinctPhones()) { setCurrentStep(1); return; }
    if (!validateCuttingRows()) { setCurrentStep(2); return; }
    if (canPriceOrder && bomId && (formula.isError || !formula.data?.isActive || !routingStations.length)) {
      setCurrentStep(2);
      toast.error("فرمول ساخت در دسترس نیست. مسیر سفارش را بررسی کنید.");
      return;
    }
    if (canPriceOrder && missingRates) { setCurrentStep(3); toast.error("برای اقلام مصرفی نرخ وارد کنید یا مقدار اقلام استفاده‌نشده را صفر کنید. پیش‌نویس شما حفظ می‌شود."); return; }
    if (canPriceOrder && serviceLines.some(r => r.quantity <= 0)) { setCurrentStep(3); toast.error("مقدار هر خدمت را وارد کنید."); return; }
    const generatedCode = orderDraftCode;
    const activeRouteCodes = routingStations.filter((s) => s.isActive).map((s) => s.code);

    const comprehensiveNotes = [
      `[نوع سند: ${documentMode === "PROFORMA" ? "پیش‌فاکتور استعلامی" : "فاکتور قطعی خط تولید"}]`,
      `[منشأ پروژه: ${projectOrigin === "COLLABORATOR_REFERRAL" ? "معرفی همکار" : "مراجعه مستقیم"}]`,
      projectOrigin === "COLLABORATOR_REFERRAL" && referrerName ? `[همکار معرف: ${referrerName} (${referrerPhone})]` : "",
      `[وضعیت آمادگی فنی: ${technicalReadinessStatus === "READY_DESIGN" ? "طرح و نقشه آماده ساخت" : technicalReadinessStatus === "COLLABORATOR_DIMENSIONS" ? "اندازه‌های دریافتی از همکار" : technicalReadinessStatus === "NEEDS_MEASUREMENT" ? "نیاز به اندازه‌گیری در محل" : "برآورد اولیه و تخمینی"}]`,
      productType ? `[نوع محصول: ${productType}]` : "",
      `[متراژ کل معادل: ${toFa(totalMeters)} متر]`,
      `[بدنه: ${bodyMaterial}]`,
      `[درب و نما: ${doorMaterial}]`,
      `[نوار PVC: ${edgePvc}]`,
      `[یراق: ${hardwareBrand}]`,
      `[صفحه رویه: ${countertopType}]`,
      canPriceOrder ? `[مبلغ کل فاکتور: ${money(finalTotal)}]` : '[قیمت: پس از تکمیل اندازه‌ها تعیین می‌شود]',
      canPriceOrder ? `[بیعانه مقرر: ${money(depositAmount)} (${toFa(depositPercent)}٪)]` : '',
      `[راننده و ناوگان: ${driverName} - ${driverPhone}]`,
      `[سرپرست نصاب: ${assignedInstaller} - ${installerPhone}]`,
      `[زمان برآوردی تولید: ${totalProductionHours} ساعت کاری (~${estimatedWorkingDays} روز کاری)]`,
      nationalId ? `[کد ملی/شناسه: ${nationalId}]` : "",
      contactPhones.length ? `[شماره‌های تماس تکمیلی: ${contactPhones.join("، ")}]` : "",
      projectSite.brief.trim() ? `[شرح درخواست پروژه: ${projectSite.brief.trim()}]` : "",
      projectAddress.trim() ? `[محل اجرا/بازدید: ${[projectSite.city, projectAddress, projectSite.floor && "طبقه " + projectSite.floor, projectSite.unit && "واحد " + projectSite.unit].filter(Boolean).join("، ")}]` : "",
      projectSite.contactName || projectSite.contactPhone ? `[هماهنگ‌کننده محل: ${projectSite.contactName} - ${projectSite.contactPhone}]` : "",
      projectSite.accessNotes.trim() ? `[شرایط دسترسی محل: ${projectSite.accessNotes.trim()}]` : "",
      orderNotes ? `[یادداشت کارگاهی: ${orderNotes}]` : "",
    ]
      .filter(Boolean)
      .join("\n");

    createOrderMutation.mutate({
      code: generatedCode,
      status: "DRAFT",
      isProforma: !canPriceOrder || documentMode === "PROFORMA",
      projectOrigin,
      customerId: selectedCustomerId || undefined,
      crmLeadId: sourceLead?.id,
      referrerId: projectOrigin === "COLLABORATOR_REFERRAL" ? (selectedReferrerId || undefined) : undefined,
      customerType: projectOrigin === "COLLABORATOR_REFERRAL" ? "B2B" : "B2C",
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      endClientName: projectOrigin === "COLLABORATOR_REFERRAL" ? customerName.trim() : undefined,
      projectTitle: projectTitle.trim(),
      assignedInstaller: assignedInstaller.trim(),
      installerPhone: installerPhone.trim(),
      driverName: driverName.trim(),
      targetQuantity: targetQuantity || 1,
      priority: orderPriority,
      dueDate: dueDate,
      deliveryDestination,
      deliveryAddress: deliveryDestination === "PROJECT_ADDRESS" ? formattedProjectAddress : null,
      projectAddress: deliveryDestination === "PROJECT_ADDRESS" ? formattedProjectAddress : undefined,
      requiredServices,
      initialMaterials: {
        sectionMaterials:{...sectionMaterials,[productType]:{bodyMaterial,doorMaterial,edgePvc,hardwareBrand,countertopType}},
        sectionRuns, productSections: sections, sectionParts: customUnits, sectionDimensions: {baseLengthM,wallLengthM,doorHeightMm,doorWidthMm,doorCount,doorThicknessMm,closetLengthM,closetHeightM,closetDepthCm,deskLengthCm,deskWidthCm,deskHeightCm},
        proposedDoorOperations: planDoorOperations(productionParts, nestingAnalysis),
        facadeDesigns: customUnits.filter(p => p.facade),
        designLibrary: {
          templates: Array.from(new Map(
            customUnits
              .filter((p) => p.design)
              .map((p) => [
                `${p.design!.templateCode}@${p.design!.templateVersion}`,
                {
                  code: p.design!.templateCode,
                  version: p.design!.templateVersion,
                  nameFa: p.design!.nameFa,
                  style: p.design!.style,
                  source: p.design!.source,
                  readiness: p.design!.readiness,
                },
              ]),
          ).values()),
          parts: customUnits
            .filter((p) => p.design)
            .map((p) => ({
              partKey: p.designPartKey,
              designInstanceId: p.designInstanceId,
              name: p.name,
              templateCode: p.design!.templateCode,
              templateVersion: p.design!.templateVersion,
              status: p.designStatus ?? p.design!.readiness.production,
              workFace: p.designWorkFace,
              cncOps: p.designOps?.length ?? 0,
            })),
        },
        additionalPhones: contactPhones,
        ...(!hasConfirmedDimensions && customUnits.length ? { preliminaryParts: customUnits } : {}),
        materialMappings: customUnits
          .filter((u) => u.materialProductId)
          .map((u) => ({
            rawMaterial: u.rawMaterial || u.material,
            thicknessMm: u.thicknessMm ?? 16,
            productId: u.materialProductId,
            productName: u.material,
          })),
        technicalReadinessStatus,
        orderRates, serviceLines, priceLines: canPriceOrder ? officialInvoiceData.items : [],
        pricingStatus: canPriceOrder ? "ESTIMATED" : "PENDING_MEASUREMENT",
        projectSite: { ...projectSite, address: projectAddress.trim() },
        productType,
        bodyMaterial,
        doorMaterial,
        edgePvc,
        hardwareBrand,
        countertopType,
        effectiveBodySheets,
        effectiveDoorSheets,
      },
      notes: comprehensiveNotes,
      sendSms: canPriceOrder && sendSmsTracking,
      bomId: canPriceOrder && bomId ? bomId : undefined,
      customRoute: activeRouteCodes,
      cuttingRows: hasConfirmedDimensions ? productionParts.map(p => {
        const designPart = p.design?.parts.find((item) => item.key === p.designPartKey);
        // snapshot ذخیره‌شدهٔ قطعهٔ واردشده بر بازسازی از build کتابخانه اولویت دارد.
        const designSnapshot = p.designSnapshot
          ?? (p.design && designPart ? partSnapshot(p.design, designPart, p.designInstanceId) : undefined);
        return {
          partName: p.name, lengthMm: p.lengthMm, widthMm: p.widthMm, thicknessMm: p.thicknessMm,
          quantity: p.count, materialType: p.material || (p.partType === "DOOR" ? doorMaterial : bodyMaterial),
          grainDirection: p.grain === "VERTICAL" ? "LENGTHWISE" : p.grain === "HORIZONTAL" ? "WIDTHWISE" : "NONE",
          edgeL1: p.edgeL1, edgeL2: p.edgeL2, edgeW1: p.edgeW1, edgeW2: p.edgeW2,
          notes: p.notes,
          designSnapshot,
        };
      }) : undefined,
      estimatedMinutes: totalProductionMinutes,
      totalCost: finalTotal,
      totalMaterialCost: rawMaterialTotal,
      totalLaborCost: canPriceOrder ? rawLaborTotal + installationFee + serviceTotal : 0,
    });
  }

  // داده‌های چاپی رسمی A4 فاکتور و پیش‌فاکتور
  const officialInvoiceData: OfficialInvoiceData = React.useMemo(() => {
    const rawItems: (InvoiceItem | null)[] = [
      effectiveBodySheets > 0 && bodySheetsTotal > 0
        ? {
            id: "i1",
            name: "ورق مغز و بدنه ام‌دی‌اف",
            material: bodyMaterial,
            dimensions: "2800 × 1220 × 16 mm",
            quantity: effectiveBodySheets,
            unit: "ورق",
            unitPrice: bodySheetUnitPrice,
            totalPrice: bodySheetsTotal,
          }
        : null,
      effectiveDoorSheets > 0 && doorSheetsTotal > 0
        ? {
            id: "i2",
            name: "ورق روکش و درب‌ها",
            material: doorMaterial,
            dimensions: "2800 × 1220 × 16 mm",
            quantity: effectiveDoorSheets,
            unit: "ورق",
            unitPrice: doorSheetUnitPrice,
            totalPrice: doorSheetsTotal,
          }
        : null,
      effectivePvcMeters > 0 && edgeTapeTotal > 0
        ? {
            id: "i3",
            name: "نوار لبه PVC ضدآب",
            material: edgePvc,
            dimensions: "ضخامت ۲ میلی‌متر",
            quantity: effectivePvcMeters,
            unit: "متر",
            unitPrice: edgeTapeUnitPrice,
            totalPrice: edgeTapeTotal,
          }
        : null,
      effectiveHingesCount > 0 && hingesTotal > 0
        ? {
            id: "i4",
            name: "یراق‌آلات و لولای آرام‌بند",
            material: hardwareBrand,
            dimensions: "کلیپسی استیل پمپ‌دار",
            quantity: effectiveHingesCount,
            unit: "عدد",
            unitPrice: hingeUnitPrice,
            totalPrice: hingesTotal,
          }
        : null,
      hasCabinet && effectiveCountertopMeters > 0 && countertopTotal > 0
        ? {
            id: "i5",
            name: "صفحه رویه کابینت HPL",
            material: countertopType,
            dimensions: "عرض ۶۰ سانت / ضخامت ۵ سانت",
            quantity: effectiveCountertopMeters,
            unit: "متر",
            unitPrice: countertopUnitPrice,
            totalPrice: countertopTotal,
          }
        : null,
      rawLaborTotal > 0
        ? {
            id: "i6",
            name: "خدمات فنی، برش پانل‌بر و مونتاژ کارگاهی",
            material: "خط مکانیزه صنایع چوب کاردو",
            dimensions: totalMeters > 0 ? `${toFa(totalMeters)} متر معادل ساخت` : "اجرت کل پروژه",
            quantity: totalMeters || 1,
            unit: totalMeters > 0 ? "متر" : "پروژه",
            unitPrice: totalMeters > 0 ? laborPriceRate : rawLaborTotal,
            totalPrice: rawLaborTotal,
          }
        : null,
      installationFee > 0
        ? {
            id: "i7",
            name: "لجستیک، حمل و اکیپ نصب تخصصی در محل",
            material: assignedInstaller ? `سرپرست نصاب: ${assignedInstaller}` : "اکیپ تخصصی نصب کاردو",
            dimensions: projectAddress ? projectAddress.slice(0, 35) : "آدرس اعلامی پروژه",
            quantity: 1,
            unit: "پروژه",
            unitPrice: installationFee,
            totalPrice: installationFee,
          }
        : null,
      ...serviceLines.map(r => ({ id: r.id, name: r.name, material: "خدمت", dimensions: "", quantity: r.quantity, unit: r.unit, unitPrice: r.amount, totalPrice: Math.round(r.quantity * r.amount) })),
      ...productionParts
        .filter((u) => (u.price || 0) > 0 || (u.count || 0) > 0)
        .map((u, idx) => ({
          id: `u-${idx}`,
          name: u.name || `یونیت ساخت سفارشی #${idx + 1}`,
          material: "سفارشی",
          dimensions: `${u.lengthMm || 0} × ${u.widthMm || 0} mm`,
          quantity: u.count || 1,
          unit: "یونیت",
          unitPrice: u.price || 0,
          totalPrice: (u.price || 0) * (u.count || 1),
        })),
    ];

    const validItems = rawItems.filter(Boolean) as InvoiceItem[];
    const items = validItems.length > 0 ? validItems : [
      {
        id: "fallback-item",
        name: projectTitle.trim() || "خدمات سفارشی طراحی و ساخت MDF",
        material: `${bodyMaterial} / ${doorMaterial}`,
        dimensions: "مطابق نقشه‌ها و مشخصات فنی توافق‌شده",
        quantity: 1,
        unit: "پروژه",
        unitPrice: finalTotal,
        totalPrice: finalTotal,
      },
    ];

    return {
      orderCode: orderDraftCode,
      documentMode,
      issueDate: faDate(new Date().toISOString()) || "۱۴۰۵/۰۸/۳۰",
      dueDate: dueDate,
      trackingToken: orderDraftCode.replace("WOOD-", "TRK-"),
      customerName: customerName.trim() || "کارفرمای محترم",
      customerPhone: customerPhone.trim() || "—",
      referrerName: projectOrigin === "COLLABORATOR_REFERRAL" ? (referrerName.trim() || undefined) : undefined,
      nationalId: nationalId?.trim() || undefined,
      projectTitle: projectTitle.trim() || (customerName.trim() ? `پروژه ${customerName.trim()}` : "پروژه صنایع چوب کاردو"),
      projectAddress: (deliveryDestination === "PROJECT_ADDRESS" && projectAddress.trim())
        ? projectAddress.trim()
        : "تحویل حضوری درب کارخانه (انبار محصول)",
      productType,
      items,
      subTotal,
      discountAmount,
      finalTotal,
      depositAmount,
      balanceAmount,
      depositPercent,
      leadTimeHours: totalProductionHours,
      routingStations: routingStations.filter((s) => s.isActive).map((s) => s.name),
      notes: orderNotes,
    };
  }, [
    orderDraftCode,
    documentMode,
    dueDate,
    customerName,
    customerPhone,
    projectOrigin,
    referrerName,
    nationalId,
    projectTitle,
    deliveryDestination,
    projectAddress,
    productType,
    bodyMaterial,
    effectiveBodySheets,
    bodySheetUnitPrice,
    bodySheetsTotal,
    doorMaterial,
    effectiveDoorSheets,
    doorSheetUnitPrice,
    doorSheetsTotal,
    edgePvc,
    effectivePvcMeters,
    edgeTapeUnitPrice,
    edgeTapeTotal,
    hardwareBrand,
    effectiveHingesCount,
    hingeUnitPrice,
    hingesTotal,
    countertopType,
    effectiveCountertopMeters,
    countertopUnitPrice,
    countertopTotal,
    totalMeters,
    productionParts, hasCabinet, laborPriceRate,
    rawLaborTotal, serviceLines,
    assignedInstaller,
    installationFee,
    customUnits,
    subTotal,
    discountAmount,
    finalTotal,
    depositAmount,
    balanceAmount,
    depositPercent,
    totalProductionHours,
    routingStations,
    orderNotes,
  ]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background text-foreground overflow-hidden font-sans dir-rtl">
      {/* ───────────────────────── هدر بالایی با استپر کپسولی مدرن ───────────────────────── */}
      <header className="shrink-0 border-b border-border bg-card px-4 sm:px-8 py-3.5 shadow-xs flex items-center justify-between gap-4 select-none">
        {/* دکمه بازگشت و اطلاعات اصلی */}
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            className="gap-2 text-xs font-bold border-border/80 hover:bg-muted"
          >
            <ArrowRight className="size-4" />
            بازگشت به کارگاه
          </Button>
          <div className="h-6 w-px bg-border/60 hidden sm:block" />
          <div className="hidden sm:flex items-center gap-2">
            <span className="font-semibold">ثبت سفارش ساخت</span>
            {!isOnline && (
              <Badge variant="outline" className="text-[10px] text-rose-600 border-rose-500/30 bg-rose-500/10 gap-1 font-medium">
                <span className="size-1.5 rounded-full bg-rose-600 inline-block" />
                آفلاین (ذخیره محلی)
              </Badge>
            )}
          </div>
        </div>

        {/* نوار مراحل ثبت سفارش */}
        <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto py-1">
          {WIZARD_STEPS.map((s, idx) => {

            const isActive = currentStep === s.id;
            const isCompleted = currentStep > s.id;
            return (
              <React.Fragment key={s.id}>
                {idx > 0 && (
                  <div
                    className={cn(
                      "h-0.5 w-3 sm:w-6 rounded-full transition-colors hidden sm:block",
                      isCompleted ? "bg-emerald-500" : "bg-border"
                    )}
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    // فقط اجازه رفتن به مراحل قبل داده می‌شود
                    if (s.id < currentStep) setCurrentStep(s.id);
                  }}
                  aria-label={s.title} aria-current={isActive ? "step" : undefined}
                  disabled={s.id > currentStep}
                  className={cn(
                    "flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 select-none",
                    isActive
                      ? "bg-primary text-primary-foreground shadow-sm ring-2 ring-primary/20"
                      : isCompleted
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20"
                      : "bg-muted/40 text-muted-foreground opacity-60 cursor-not-allowed"
                  )}
                >
                  <div
                    className={cn(
                      "size-5 rounded-lg flex items-center justify-center text-[11px] font-mono",
                      isActive
                        ? "bg-white/20 text-white"
                        : isCompleted
                        ? "bg-emerald-600 text-white"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {isCompleted ? <Check className="size-3 stroke-[3]" /> : toFa(s.id)}
                  </div>
                  <span className="hidden md:inline">{s.title}</span>
                </button>
              </React.Fragment>
            );
          })}

        </div>
      </header>

      {/* بنر بازیابی پیش‌نویس در صورت وجود */}
      {savedDraftFound && (
        <div className="shrink-0 bg-amber-500/15 border-b border-amber-500/30 px-4 sm:px-8 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200 animate-in fade-in-50">
          <div className="flex items-center gap-3">
            <Clock className="size-5 text-amber-600 shrink-0" />
            <div>
              <div className="font-bold">پیش‌نویس قبلی سفارش در این مرورگر یافت شد</div>
              <div className="text-[11px] opacity-85">
                آخرین زمان ذخیره‌سازی: {draftLastSavedTime ? faDate(draftLastSavedTime) : "اخیراً"} — آیا مایل به بازیابی مقادیر ذخیره‌شده هستید؟
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              onClick={handleRestoreDraft}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs h-7.5 px-3.5 shadow-xs"
            >
              بازیابی پیش‌نویس
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDiscardDraft}
              className="border-amber-500/40 text-amber-800 dark:text-amber-300 font-bold text-xs h-7.5 px-3 hover:bg-amber-500/10"
            >
              صرف‌نظر و حذف
            </Button>
          </div>
        </div>
      )}

      {/* ───────────────────────── بدنه ۲ ستونه (محتوای مراحل + سایدبار زنده فاکتور) ───────────────────────── */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* ستون راست: فرم مرحله جاری */}
        <main ref={stepContent} className="flex-1 overflow-y-auto p-4 sm:p-8 space-y-6 bg-muted/15">
          {/* ═════════════════════════ گام ۱: هویت، منشأ پروژه و شناسایی مشتری (ORD-01) ═════════════════════════ */}
          {currentStep === 1 && (
            <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in-50 slide-in-from-bottom-2 duration-300">
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold">نوع مراجعه</legend>
                <div className="flex gap-2">
                  <Button type="button" variant={projectOrigin === "DIRECT" ? "default" : "outline"} aria-pressed={projectOrigin === "DIRECT"} onClick={() => handleSelectProjectOrigin("DIRECT")}>مشتری مستقیم</Button>
                  <Button type="button" variant={projectOrigin === "COLLABORATOR_REFERRAL" ? "default" : "outline"} aria-pressed={projectOrigin === "COLLABORATOR_REFERRAL"} onClick={() => handleSelectProjectOrigin("COLLABORATOR_REFERRAL")}>معرفی همکار</Button>
                </div>
              </fieldset>

              {/* اطلاعیه حقوقی و فرایندی در حالت معرفی همکار */}
              {projectOrigin === "COLLABORATOR_REFERRAL" && (
                <ContextualNotice
                  variant="info"
                  title="قاعده مالی و حقوقی معرفی همکار"
                  reason="در پروژه با معرفی همکار، همکار معرف طرف اصلی حساب، متعهد مالی فاکتور و طرف قرارداد با کارگاه است. مشخصات مشتری نهایی صرفاً جهت هماهنگی‌های فنی، طراحی، اندازه‌گیری در محل و نصب ذخیره می‌شود؛ معرفی همکار به خودی خود امتیازی نظیر مالکیت ورق یا پورسانت خودکار ایجاد نمی‌کند."
                />
              )}

              {/* ۳. کارت همکار معرف (فقط در حالت معرفی همکار) */}
              {projectOrigin === "COLLABORATOR_REFERRAL" && (
                <div className="rounded-2xl border-2 border-blue-500/50 bg-blue-50/70 dark:bg-blue-950/25 p-5 space-y-4 shadow-xs relative animate-in fade-in-50">
                  <div className="flex items-center justify-between border-b pb-3">
                    <span className="text-xs font-bold text-foreground flex items-center gap-2">
                      <Users className="size-4 text-amber-600" />
                      همکار طرف قرارداد — فاکتور و مانده‌حساب
                    </span>
                    {selectedReferrerId && (
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setDossierCustomerId(selectedReferrerId);
                            setDossierCustomer(selectedReferrer ?? null);
                            setIsDossierOpen(true);
                          }}
                          className="text-xs font-bold h-7 gap-1.5 text-amber-700 border-amber-600/30 hover:bg-amber-600/10"
                        >
                          <FolderTree className="size-3.5" />
                          مشاهده سوابق معرف
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setSelectedReferrerId("");
                            setReferrerName("");
                            setReferrerPhone("");
                            setReferrerPhoneConflict(null);
                            setReferrerSimilarNames([]);
                          }}
                          className="text-xs text-rose-600 h-7"
                        >
                          تغییر انتخاب
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* جستجوی همکار معرف در پرونده‌ها */}
                  <div className="relative">
                    <div className="relative">
                      <Input
                        placeholder="جست‌وجوی همکار معرف با نام یا شماره تماس..."
                        value={referrerSearchQuery}
                        onChange={(e) => {
                          setReferrerSearchQuery(e.target.value);
                          setIsReferrerDropdownOpen(true);
                        }}
                        onFocus={() => setIsReferrerDropdownOpen(true)}
                        className="h-10 text-xs pr-9 ps-9 font-semibold"
                      />
                      <Search className="size-4 text-muted-foreground absolute right-3 top-3 pointer-events-none" />
                      <button
                        type="button"
                        onClick={() => setIsReferrerDropdownOpen(!isReferrerDropdownOpen)}
                        className="absolute left-3 top-3 text-muted-foreground hover:text-foreground"
                      >
                        <ChevronDown className="size-4" />
                      </button>
                    </div>

                    {/* دراپ‌داون لیست همکاران */}
                    {isReferrerDropdownOpen && (
                      <div className="absolute top-full mt-1.5 right-0 left-0 z-40 bg-card border border-border rounded-xl shadow-xl max-h-72 overflow-y-auto p-2 space-y-1 divide-y divide-border/40">
                        <div className="p-2 text-[11px] font-bold text-muted-foreground flex justify-between items-center">
                          <span>همکاران یافت‌شده ({toFa(filteredReferrers.length)} مورد):</span>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setIsReferrerDropdownOpen(false)}
                            className="h-6 text-[10px] px-2 text-muted-foreground"
                          >
                            بستن ✕
                          </Button>
                        </div>
                        {referrerSearch.needsInput ? (
                          <p role="status" className="p-4 text-xs text-muted-foreground">برای جست‌وجو دست‌کم دو حرف از نام یا دو رقم از شماره را وارد کنید.</p>
                        ) : referrerSearch.isSearching ? (
                          <p role="status" className="p-4 text-xs text-muted-foreground">در حال جست‌وجو در پرونده‌ها…</p>
                        ) : referrerSearch.isError ? (
                          <div role="alert" className="space-y-2 p-4 text-xs">
                            <p>جست‌وجو انجام نشد. هنوز مشخص نیست پرونده‌ای وجود دارد یا نه.</p>
                            <Button type="button" variant="outline" size="sm" onClick={() => void referrerSearch.retry()}>تلاش دوباره</Button>
                          </div>
                        ) : filteredReferrers.length === 0 ? (
                          <div className="space-y-2 p-4 text-center text-xs text-muted-foreground">
                            <p>پرونده‌ای با این مشخصات یافت نشد.</p>
                            <Button type="button" variant="outline" size="sm" onClick={() => {
                              setSelectedReferrerId("");
                              setIsReferrerDropdownOpen(false);
                              requestAnimationFrame(() => document.getElementById("order-referrer-name")?.focus());
                            }}>ثبت همکار معرف جدید در همین سفارش</Button>
                          </div>
                        ) : (
                          filteredReferrers.map((ref) => {
                            const full = ref.fullName || `${ref.firstName || ""} ${ref.lastName || ""}`;
                            const isSel = selectedReferrerId === ref.id;
                            return (
                              <div
                                key={ref.id}
                                className={cn(
                                  "p-2.5 rounded-lg flex items-center justify-between gap-2 transition-colors hover:bg-muted/60",
                                  isSel ? "bg-amber-500/10 border border-amber-600/30" : ""
                                )}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSelectReferrer(ref)}
                                  className="flex-1 text-start flex items-center gap-3"
                                >
                                  <div className="size-8 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 flex items-center justify-center font-bold text-xs shrink-0">
                                    {full.slice(0, 1)}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-bold text-xs text-foreground truncate">{full}</div>
                                    <div className="text-[10px] text-muted-foreground flex items-center gap-2 mt-0.5">
                                      <span className="font-mono">{ref.phones?.[0]?.phone || "بدون تلفن"}</span>
                                      {ref.address && <span className="truncate max-w-[120px]">• {ref.address}</span>}
                                    </div>
                                  </div>
                                </button>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => handleSelectReferrer(ref)}
                                    className="h-7 text-[11px] px-2.5 font-bold"
                                  >
                                    انتخاب معرف
                                  </Button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  {/* تایید همکار معرف انتخاب‌شده */}
                  {selectedReferrerId ? (
                    <div className="p-3.5 rounded-xl border border-amber-600/30 bg-amber-500/5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="size-10 rounded-xl bg-amber-600 text-white flex items-center justify-center font-black text-sm">
                          <Check className="size-5" />
                        </div>
                        <div>
                          <div className="font-black text-xs sm:text-sm text-foreground flex items-center gap-2">
                            <span>{referrerName}</span>
                            <Badge className="bg-amber-600 text-white text-[10px] px-2 py-0.2">همکار معرف متصل شده</Badge>
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                            تلفن: {referrerPhone || "—"}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 pt-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="text-xs font-bold text-foreground block mb-1">
                            نام و نام خانوادگی همکار معرف *
                          </label>
                          <Input
                            id="order-referrer-name"
                            placeholder="علی رضایی"
                            value={referrerName}
                            onChange={(e) => setReferrerName(e.target.value)}
                            className="h-10 text-xs font-bold"
                          />
                        </div>

                        <div>
                          <label className="text-xs font-bold text-foreground block mb-1">
                            شماره همراه همکار معرف *
                          </label>
                          <Input
                            placeholder="09121112233"
                            value={referrerPhone}
                            onChange={(e) => setReferrerPhone(e.target.value)}
                            className="h-10 text-xs font-mono font-bold"
                            dir="ltr"
                          />
                        </div>
                      </div>

                      {/* هشدار شماره تکراری برای معرف */}
                      {referrerPhoneConflict && (
                        <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in-50">
                          <div className="flex items-center gap-2">
                            <ShieldAlert className="size-4 shrink-0 text-amber-600" />
                            <span>
                              این شماره دقیقاً متعلق به پروندهٔ <strong>«{referrerPhoneConflict.fullName || referrerPhoneConflict.firstName}»</strong> است.
                            </span>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleSelectReferrer(referrerPhoneConflict)}
                            className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs h-7 gap-1 shrink-0"
                          >
                            <Check className="size-3.5" />
                            انتخاب همین همکار
                          </Button>
                        </div>
                      )}

                      {/* هشدار تشابه نام همکار معرف */}
                      {referrerSimilarNames.length > 0 && !referrerPhoneConflict && (
                        <div className="p-3 rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-950 dark:text-sky-200 text-xs space-y-2 animate-in fade-in-50">
                          <div className="flex items-center gap-2 font-bold text-sky-800 dark:text-sky-300">
                            <HelpCircle className="size-4 shrink-0" />
                            <span>هشدار بررسی تشابه نام همکار:</span>
                          </div>
                          <p className="text-[11px] leading-relaxed text-muted-foreground">
                            همکاران زیر با نام مشابه در سامانه ثبت هستند. اگر شخص مدنظر یکی از این افراد است می‌توانید آن را انتخاب کنید.
                          </p>
                          <div className="flex flex-wrap gap-2 pt-1">
                            {referrerSimilarNames.map((sim) => (
                              <Button
                                key={sim.id}
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleSelectReferrer(sim)}
                                className="h-7 text-xs gap-1.5 border-sky-500/40 hover:bg-sky-500/20"
                              >
                                <span>{sim.fullName || sim.firstName}</span>
                                <span className="font-mono text-[10px] text-muted-foreground">({sim.phones?.[0]?.phone || "بی‌تلفن"})</span>
                                <span className="text-[10px] text-sky-700 font-bold">← انتخاب</span>
                              </Button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex justify-end pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={createReferrerMutation.isPending || !referrerName.trim() || !referrerPhone.trim()}
                          onClick={handleCreateNewReferrer}
                          className="text-xs font-bold gap-1.5 border-amber-600/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10"
                        >
                          <UserCheck className="size-3.5" />
                          {createReferrerMutation.isPending ? "در حال ثبت..." : "ثبت سریع پرونده همکار معرف"}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ۲. کارت مشتری نهایی (کارفرما) */}
              <div className="rounded-2xl border-2 border-teal-500/40 bg-teal-50/60 dark:bg-teal-950/20 p-5 space-y-4 shadow-sm relative">
                <div className="flex items-center justify-between border-b pb-3">
                  <span className="text-sm font-bold text-teal-900 dark:text-teal-200 flex items-center gap-2">
                    <User className="size-4 text-primary" />
                    {projectOrigin === "COLLABORATOR_REFERRAL"
                      ? "مشتری نهایی پروژه — هماهنگی طراحی و نصب"
                      : "مشتری و طرف قرارداد"}
                  </span>
                  {selectedCustomerId && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setDossierCustomerId(selectedCustomerId);
                          setDossierCustomer(selectedCustomer ?? null);
                          setIsDossierOpen(true);
                        }}
                        className="text-xs font-bold h-7 gap-1.5 text-primary border-primary/30 hover:bg-primary/10"
                      >
                        <FolderTree className="size-3.5" />
                        مشاهده پرونده کارفرما
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSelectedCustomerId("");
                          setCustomerName("");
                          setCustomerPhone("");
                          setAdditionalPhones([]);
                          setCustomerPhoneConflict(null);
                          setCustomerSimilarNames([]);
                        }}
                        className="text-xs text-rose-600 h-7"
                      >
                        تغییر انتخاب
                      </Button>
                    </div>
                  )}
                </div>

                {/* جستجوی مشتری در پرونده‌های موجود */}
                <div className="relative">
                  <div className="relative">
                    <Input
                      placeholder="جست‌وجو با نام یا تمام شماره‌های مشتری در پرونده‌ها..."
                      value={customerSearchQuery}
                      onChange={(e) => {
                        setCustomerSearchQuery(e.target.value);
                        setIsCustomerDropdownOpen(true);
                      }}
                      onFocus={() => setIsCustomerDropdownOpen(true)}
                      className="h-10 text-xs pr-9 ps-9 font-semibold"
                    />
                    <Search className="size-4 text-muted-foreground absolute right-3 top-3 pointer-events-none" />
                    <button
                      type="button"
                      onClick={() => setIsCustomerDropdownOpen(!isCustomerDropdownOpen)}
                      className="absolute left-3 top-3 text-muted-foreground hover:text-foreground"
                    >
                      <ChevronDown className="size-4" />
                    </button>
                  </div>

                  {/* دراپ‌داون لیست مشتریان */}
                  {isCustomerDropdownOpen && (
                    <div className="absolute top-full mt-1.5 right-0 left-0 z-40 bg-card border border-border rounded-xl shadow-xl max-h-72 overflow-y-auto p-2 space-y-1 divide-y divide-border/40">
                      <div className="p-2 text-[11px] font-bold text-muted-foreground flex justify-between items-center">
                        <span>مشتریان یافت‌شده ({toFa(filteredCustomers.length)} مورد):</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setIsCustomerDropdownOpen(false)}
                          className="h-6 text-[10px] px-2 text-muted-foreground"
                        >
                          بستن ✕
                        </Button>
                      </div>
                      {customerSearch.needsInput ? (
                        <p role="status" className="p-4 text-xs text-muted-foreground">برای جست‌وجو دست‌کم دو حرف از نام یا دو رقم از شماره را وارد کنید.</p>
                      ) : customerSearch.isSearching ? (
                        <p role="status" className="p-4 text-xs text-muted-foreground">در حال جست‌وجو در پرونده‌ها…</p>
                      ) : customerSearch.isError ? (
                        <div role="alert" className="space-y-2 p-4 text-xs">
                          <p>جست‌وجو انجام نشد. هنوز مشخص نیست پرونده‌ای وجود دارد یا نه.</p>
                          <Button type="button" variant="outline" size="sm" onClick={() => void customerSearch.retry()}>تلاش دوباره</Button>
                        </div>
                      ) : filteredCustomers.length === 0 ? (
                        <div className="space-y-2 p-4 text-center text-xs text-muted-foreground">
                          <p>پرونده‌ای با این مشخصات یافت نشد.</p>
                          <Button type="button" variant="outline" size="sm" onClick={() => {
                            setSelectedCustomerId("");
                            setIsCustomerDropdownOpen(false);
                            requestAnimationFrame(() => document.getElementById("order-customer-name")?.focus());
                          }}>ثبت مشتری جدید در همین سفارش</Button>
                        </div>
                      ) : (
                        filteredCustomers.map((c) => {
                          const full = c.fullName || `${c.firstName || ""} ${c.lastName || ""}`;
                          const isSel = selectedCustomerId === c.id;
                          return (
                            <div
                              key={c.id}
                              className={cn(
                                "p-2.5 rounded-lg flex items-center justify-between gap-2 transition-colors hover:bg-muted/60",
                                isSel ? "bg-primary/10 border border-primary/30" : ""
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => handleSelectCustomer(c)}
                                className="flex-1 text-start flex items-center gap-3"
                              >
                                <div className="size-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                                  {full.slice(0, 1)}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-bold text-xs text-foreground truncate">{full}</div>
                                  <div className="text-[10px] text-muted-foreground flex items-center gap-2 mt-0.5">
                                    <span className="font-mono">{c.phones?.[0]?.phone || "بدون تلفن"}</span>
                                    {c.address && <span className="truncate max-w-[120px]">• {c.address}</span>}
                                    {c.category?.name && (
                                      <span className="bg-muted px-1.5 py-0.2 rounded text-xs font-medium">
                                        {c.category.name}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </button>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDossierCustomerId(c.id);
                                    setDossierCustomer(c);
                                    setIsDossierOpen(true);
                                  }}
                                  className="h-7 text-[11px] gap-1 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                                  title="مشاهده پرونده و سوابق کارفرما"
                                >
                                  <FolderTree className="size-3.5" />
                                  پرونده
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => handleSelectCustomer(c)}
                                  className="h-7 text-[11px] px-2.5 font-bold"
                                >
                                  انتخاب
                                </Button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>

                {/* کارت تایید مشتری انتخاب‌شده */}
                {selectedCustomerId ? (
                  <div className="p-3.5 rounded-xl border border-primary/30 bg-primary/5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="size-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-black text-sm">
                        <Check className="size-5" />
                      </div>
                      <div>
                        <div className="font-black text-xs sm:text-sm text-foreground flex items-center gap-2">
                          <span>{customerName}</span>
                          <Badge className="bg-emerald-600 text-white text-[10px] px-2 py-0.2">احراز هویت شده</Badge>
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                          تلفن: {customerPhone || "—"} | آدرس پرونده: {selectedCustomerAddress || "ثبت نشده"}
                          {addPhoneButton}{extraPhoneFields}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 pt-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-bold text-foreground block mb-1">
                          نام و نام خانوادگی مشتری نهایی *
                        </label>
                        <Input
                          id="order-customer-name"
                          aria-label="نام و نام خانوادگی مشتری نهایی"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          className="h-10 text-xs font-bold"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-bold text-foreground block mb-1">
                          شماره همراه مشتری نهایی *
                        </label>
                        <div className="flex items-center gap-2"><Input type="tel" aria-label="شماره همراه مشتری نهایی"
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          className="h-10 text-xs font-mono font-bold"
                          dir="ltr"
                        />{addPhoneButton}</div>
                        {extraPhoneFields}
                      </div>
                    </div>

                    {/* هشدار شماره تکراری / موجود در سامانه با دکمه انتخاب همان شخص */}
                    {customerPhoneConflict && (
                      <ContextualNotice
                        variant="warning"
                        title="پروندهٔ موجود با همین شماره تماس"
                        reason={`این شماره دقیقاً متعلق به پروندهٔ «${customerPhoneConflict.fullName || customerPhoneConflict.firstName}» است. تشابه نام به‌تنهایی دلیل ادغام پرونده نیست اما شماره تماس یکتاست. جهت جلوگیری از دوگانگی اطلاعات، پروندهٔ موجود را انتخاب نمایید.`}
                        action={{
                          label: "انتخاب پرونده موجود",
                          onClick: () => handleSelectCustomer(customerPhoneConflict),
                        }}
                      />
                    )}

                    {/* هشدار تشابه نام (پرونده‌ها جدا می‌مانند) */}
                    {customerSimilarNames.length > 0 && !customerPhoneConflict && (
                      <div className="space-y-2">
                        <ContextualNotice
                          variant="info"
                          title="بررسی تشابه نام کارفرما (پرونده‌ها جدا می‌مانند)"
                          reason="اشخاص زیر با نام مشابه در سامانه ثبت هستند. تشابه نام به‌تنهایی دلیلی بر ادغام پرونده نیست. اگر شخص مدنظر یکی از این افراد است آن را برگزینید؛ در غیر این صورت، پرونده جدید به صورت کاملاً مستقل ثبت می‌شود."
                        />
                        <div className="flex flex-wrap gap-2 pt-1">
                          {customerSimilarNames.map((sim) => (
                            <Button
                              key={sim.id}
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleSelectCustomer(sim)}
                              className="h-7 text-xs gap-1.5 border-sky-500/40 hover:bg-sky-500/20"
                            >
                              <span>{sim.fullName || sim.firstName}</span>
                              <span className="font-mono text-[10px] text-muted-foreground">({sim.phones?.[0]?.phone || "بی‌تلفن"})</span>
                              <span className="text-[10px] text-sky-700 font-bold">← انتخاب پرونده</span>
                            </Button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* پنل کشویی اطلاعات بیشتر مشتری */}
                    {showExtraCustomerFields && (
                      <div className="p-4 rounded-xl border border-primary/25 bg-primary/5 space-y-3.5 animate-in fade-in-50 text-xs mt-2">
                        <div className="font-bold text-foreground flex items-center gap-1.5 pb-2 border-b border-border/60">
                          <FolderTree className="size-4 text-primary" />
                          <span>اطلاعات تکمیلی پرونده کارفرما (کد ملی، نشانی، سقف اعتبار و دسته)</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="font-semibold block mb-1">کد ملی / شناسه اقتصادی:</label>
                            <Input
                              placeholder="0012345678"
                              value={nationalId}
                              onChange={(e) => setNationalId(e.target.value)}
                              className="h-8 text-xs font-mono"
                              dir="ltr"
                            />
                          </div>


                          <div>
                            <label className="font-semibold block mb-1">دسته‌بندی مشتری:</label>
                            <Select value={customerCategoryId} onValueChange={setCustomerCategoryId}>
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder="انتخاب دسته‌بندی..." />
                              </SelectTrigger>
                              <SelectContent>
                                {customerCategoriesQ.data?.map((cat) => (
                                  <SelectItem key={cat.id} value={cat.id}>
                                    {cat.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="font-semibold block mb-1">نشانی و آدرس کارفرما:</label>
                            <Input
                              placeholder="تهران، خیابان ولیعصر..."
                              value={customerAddress}
                              onChange={(e) => setCustomerAddress(e.target.value)}
                              className="h-8 text-xs"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="font-semibold block mb-1">سقف اعتبار (تومان):</label>
                              <Input
                                type="number"
                                step="10000000"
                                value={creditLimitTomans}
                                onChange={(e) => setCreditLimitTomans(Number(e.target.value) || 0)}
                                className="h-8 text-xs font-mono"
                              />
                            </div>
                            <div>
                              <label className="font-semibold block mb-1">مهلت تسویه (روز):</label>
                              <Input
                                type="number"
                                value={creditDays}
                                onChange={(e) => setCreditDays(Number(e.target.value) || 0)}
                                placeholder="30"
                                className="h-8 text-xs font-mono"
                              />
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="font-semibold block mb-1">یادداشت و نکات ویژه پرونده:</label>
                          <Input
                            placeholder="نکات خوش‌حسابی، توافقات، زمان مناسب تماس..."
                            value={customerSpecialNotes}
                            onChange={(e) => setCustomerSpecialNotes(e.target.value)}
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 gap-2 flex-wrap">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowExtraCustomerFields(!showExtraCustomerFields)}
                        className="text-xs font-bold gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                      >
                        {showExtraCustomerFields ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                        <span>{showExtraCustomerFields ? "بستن فیلدهای بیشتر" : "اطلاعات بیشتر مشتری..."}</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={createCustomerMutation.isPending || !customerName.trim() || !customerPhone.trim()}
                        onClick={handleCreateNewCustomer}
                        className="text-xs font-bold gap-1.5 border-emerald-600/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10"
                      >
                        <UserCheck className="size-3.5" />
                        {createCustomerMutation.isPending ? "در حال ثبت..." : "ثبت سریع پرونده مشتری نهایی"}
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* مشخصات همین پروژه و محل تحویل */}
              <div className="rounded-2xl border border-blue-500/25 bg-card p-5 sm:p-6 space-y-6 shadow-sm">
                <div className="flex items-start gap-3 border-b pb-4">
                  <span className="rounded-xl bg-blue-500/10 p-2.5 text-blue-700 dark:text-blue-300"><MapPin className="size-5" /></span>
                  <div>
                    <h3 className="text-base font-bold">پروژه و محل تحویل</h3>
                    <p className="text-sm text-muted-foreground mt-1">مشخصات همین سفارش را ثبت کنید. نشانی و شرایط محل را می‌توانید بعداً تکمیل کنید.</p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label htmlFor="project-title" className="text-sm font-semibold block mb-2">عنوان پروژه</label>
                    <Input id="project-title" placeholder="کابینت آشپزخانه، ساختمان سرو، واحد ۴" value={projectTitle} onChange={(event) => setProjectTitle(event.target.value)} className="h-11 text-sm" />
                  </div>
                  <div>
                    <label htmlFor="project-brief" className="text-sm font-semibold block mb-2">شرح درخواست مشتری <span className="font-normal text-muted-foreground">(اختیاری)</span></label>
                    <Textarea id="project-brief" placeholder="چه چیزی ساخته یا اصلاح می‌شود؟ محدودهٔ کار، فضای موردنظر و نکات توافق اولیه را بنویسید." value={projectSite.brief} onChange={(event) => setProjectSite((previous) => ({ ...previous, brief: event.target.value }))} rows={3} className="text-sm" />
                  </div>

                </div>
                <details className="space-y-4"><summary className="cursor-pointer text-sm font-semibold">محل و شرایط تحویل</summary>
                <fieldset className="border-t pt-5">
                  <legend className="text-sm font-bold px-1">سفارش کجا تحویل می‌شود؟</legend>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-2">
                    {([
                      { value: "PROJECT_ADDRESS", title: "ارسال به محل پروژه", description: "ثبت مقصد برای حمل و هماهنگی تحویل" },
                      { value: "WORKSHOP", title: "تحویل در کارگاه", description: "تحویل به مشتری یا نمایندهٔ او در کارگاه" },
                      { value: "NOT_SPECIFIED", title: "بعداً مشخص می‌شود", description: "ثبت اولیه پیش از تعیین مقصد" },
                    ] as const).map((destination) => (
                      <button key={destination.value} type="button" aria-pressed={deliveryDestination === destination.value} onClick={() => setDeliveryDestination(destination.value)}
                        className={cn("rounded-xl border-2 p-4 text-start transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary", deliveryDestination === destination.value ? "border-teal-500 bg-teal-50 text-teal-950 dark:bg-teal-950/30 dark:text-teal-100" : "border-border bg-background hover:bg-muted")}>
                        <span className="block text-sm font-bold">{deliveryDestination === destination.value ? "✓ " : ""}{destination.title}</span>
                        <span className="block text-xs mt-1.5 opacity-80">{destination.description}</span>
                      </button>
                    ))}
                  </div>
                </fieldset>

                <details open={deliveryDestination === "PROJECT_ADDRESS"} className="rounded-xl border bg-muted/15 p-4 space-y-4">
                  <summary className="cursor-pointer text-sm font-bold">نشانی محل اجرا یا بازدید و هماهنگی تحویل</summary>
                  <p className="text-xs text-muted-foreground">این اطلاعات برای همین پروژه است. نامشخص‌بودن نشانی مانع ثبت اولیه نمی‌شود.</p>
                  <div className="flex flex-wrap gap-2">
                    {selectedCustomerId && selectedCustomerAddress && <Button type="button" variant="outline" size="sm" onClick={() => setProjectAddress(selectedCustomerAddress || "")}>استفاده از نشانی مشتری نهایی</Button>}
                    <Button type="button" variant="outline" size="sm" onClick={() => setProjectSite((previous) => ({ ...previous, contactName: customerName, contactPhone: customerPhone }))}>هماهنگ‌کننده همان مشتری نهایی است</Button>
                  </div>
                  <div>
                    <label htmlFor="site-address" className="block text-sm font-semibold mb-2">خیابان، کوچه و پلاک</label>
                    <Textarea id="site-address" value={projectAddress} onChange={(event) => setProjectAddress(event.target.value)} placeholder="نشانی دقیق محل اجرا یا تحویل" rows={2} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {([
                      { key: "city", label: "استان و شهر", placeholder: "تهران، پردیس" },
                      { key: "postalCode", label: "کد پستی", placeholder: "۱۰ رقم؛ در صورت نیاز" },
                      { key: "floor", label: "طبقه", placeholder: "همکف، ۳ یا زیرزمین" },
                      { key: "unit", label: "واحد یا بخش", placeholder: "واحد ۴ یا پذیرش" },
                      { key: "contactName", label: "نام هماهنگ‌کنندهٔ محل", placeholder: "شخص پاسخ‌گو برای ورود، بازدید یا تحویل" },
                      { key: "contactPhone", label: "شمارهٔ هماهنگ‌کننده", placeholder: "شمارهٔ در دسترس برای هماهنگی" },
                    ] as const).map((field) => (
                      <div key={field.key}>
                        <label htmlFor={"site-" + field.key} className="block text-sm font-semibold mb-2">{field.label}</label>
                        <Input id={"site-" + field.key} value={projectSite[field.key]} onChange={(event) => setProjectSite((previous) => ({ ...previous, [field.key]: event.target.value }))} placeholder={field.placeholder} className="h-11 text-sm" type={field.key === "contactPhone" ? "tel" : "text"} inputMode={field.key === "postalCode" ? "numeric" : undefined} maxLength={field.key === "postalCode" ? 10 : undefined} dir={field.key === "contactPhone" || field.key === "postalCode" ? "ltr" : undefined} />
                      </div>
                    ))}
                  </div>
                  <div>
                    <label htmlFor="site-access" className="block text-sm font-semibold mb-2">شرایط ورود، حمل و بازدید</label>
                    <Textarea id="site-access" value={projectSite.accessNotes} onChange={(event) => setProjectSite((previous) => ({ ...previous, accessNotes: event.target.value }))} placeholder="ساعت مجاز ورود، امکان استفاده از آسانسور، محدودیت پارک یا آمادگی محل نصب" rows={2} />
                  </div>
                </details>
                </details>
              </div>
            </div>
          )}

          {/* ═════════════════════════ گام ۲: پیکربندی هوشمند محصول، چیدمان برش، ضایعات و مدل ۳ بعدی (تست بلوم) ═════════════════════════ */}
          {currentStep === 2 && !showLegacyStep2 && (
            <div className="space-y-4">
              <TestBlumStep2Container
                orderName={projectTitle || "سفارش جدید"}
                orderCode={orderDraftCode}
                initialParts={testBlumParts}
                gridPartsRef={gridPartsRef}
                onExcelPreviewChange={setPendingExcelParts}
                onPartsChange={applyImportedParts}
                onMeasurement={() => {
                  setTechnicalReadinessStatus("NEEDS_MEASUREMENT");
                  setCurrentStep(3);
                }}
                onOpenLegacy={() => setShowLegacyStep2(true)}
              />
            </div>
          )}

          {/* حالت آرشیو: پیکربندی نسخه قبلی کاردو (فقط در صورت کلیک صریح کاربر بر روی آرشیو) */}
          {currentStep === 2 && showLegacyStep2 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-xs text-amber-700 dark:text-amber-300">
                <span>در حال مشاهده پیکربندی نسخه قبلی (آرشیو). برای سفارش‌های جدید کاردو، تجربه تست بلوم فعال است.</span>
                <Button type="button" size="sm" variant="outline" onClick={() => setShowLegacyStep2(false)} className="text-xs font-bold border-amber-500/50">
                  بازگشت به تست بلوم
                </Button>
              </div>
              {useDoorExperience && (
                <CabinetDoorStep2
                  customUnits={customUnits}
                  setCustomUnits={setCustomUnits}
                  technicalReadinessStatus={technicalReadinessStatus}
                  setTechnicalReadinessStatus={setTechnicalReadinessStatus}
                  doorMaterial={doorMaterial}
                  onOpenLegacy={() => setDoorExperience(false)}
                />
              )}

              {!useDoorExperience && (
                <div className="space-y-3">
                  {doorOnlyOrder && (
                    <Button type="button" variant="outline" size="sm" onClick={() => setDoorExperience(true)}>
                      بازگشت به تجربهٔ درب کابینت
                    </Button>
                  )}
                  <Step2SmartProductConfigurator
                    productType={productType}
                    sections={sections}
                    allParts={productionParts}
                    designParts={customUnits} sectionRuns={sectionRuns} setRun={(t,n)=>setSectionRuns(prev=>({...prev,[t]:n}))}
                    setProductType={type => {
                      if(type===productType) return;
                      if(productType){
                        setSectionMaterials(prev=>({...prev,[productType]:{bodyMaterial,doorMaterial,edgePvc,hardwareBrand,countertopType}}));
                        const m=sectionMaterials[type];
                        setBodyMaterial(m?.bodyMaterial??""); setDoorMaterial(m?.doorMaterial??"");
                        setEdgePvc(m?.edgePvc??""); setHardwareBrand(m?.hardwareBrand??""); setCountertopType(m?.countertopType??"");
                      }
                      if (productType) setCustomUnits(rows=>rows.map(p=>p.section?p:{...p,section:productType}));
                      if (!sections.includes(type)) setProductSections([...sections,type]);
                      setProductType(type);
                    }}
                    removeSection={type => {
                      setSectionRuns(prev=>({...prev,[type]:1}));
                      const rest=sections.filter(s=>s!==type); setProductSections(rest);
                      if(productType===type)setProductType(rest[0]??"");
                    }}
                    deskDims={[deskLengthCm,deskWidthCm,deskHeightCm]}
                    setDeskDims={[setDeskLengthCm,setDeskWidthCm,setDeskHeightCm]}
                    technicalReadinessStatus={technicalReadinessStatus}
                    setTechnicalReadinessStatus={setTechnicalReadinessStatus}
                    canManageDesignLibrary={userRole === "ADMIN" || userRole === "MANAGER"}
                    customUnits={customUnits.filter(p=>!p.section || p.section===productType)}
                    setCustomUnits={update=>setCustomUnits(rows=>{
                      const current=rows.filter(p=>!p.section||p.section===productType);
                      const updated=typeof update==="function"?update(current):update;
                      return [...rows.filter(p=>p.section&&p.section!==productType),...updated.map(p=>({...p,section:productType}))];
                    })}
                    baseLengthM={baseLengthM}
                    setBaseLengthM={setBaseLengthM}
                    wallLengthM={wallLengthM}
                    setWallLengthM={setWallLengthM}
                    totalMeters={totalMeters}
                    bodyMaterial={bodyMaterial}
                    setBodyMaterial={setBodyMaterial}
                    doorMaterial={doorMaterial}
                    setDoorMaterial={setDoorMaterial}
                    edgePvc={edgePvc}
                    setEdgePvc={setEdgePvc}
                    hardwareBrand={hardwareBrand}
                    setHardwareBrand={setHardwareBrand}
                    countertopType={countertopType}
                    setCountertopType={setCountertopType}
                    doorHeightMm={doorHeightMm}
                    setDoorHeightMm={setDoorHeightMm}
                    doorWidthMm={doorWidthMm}
                    setDoorWidthMm={setDoorWidthMm}
                    doorThicknessMm={doorThicknessMm}
                    setDoorThicknessMm={setDoorThicknessMm}
                    doorCount={doorCount}
                    setDoorCount={setDoorCount}
                    doorSwing={doorSwing}
                    setDoorSwing={setDoorSwing}
                    closetLengthM={closetLengthM}
                    setClosetLengthM={setClosetLengthM}
                    closetHeightM={closetHeightM}
                    setClosetHeightM={setClosetHeightM}
                    closetDepthCm={closetDepthCm}
                    setClosetDepthCm={setClosetDepthCm}
                    onOpenNestingModal={() => setShowNestingDialog(true)}
                    projectTitle={projectTitle}
                    nestingAnalysis={nestingAnalysis}
                  />
                </div>
              )}
            </div>
          )}

          {currentStep === 2 && canPriceOrder && <details className="mx-auto max-w-5xl rounded-xl border bg-card p-4 space-y-4">
            <summary className="cursor-pointer text-sm font-semibold">تیراژ و فرمول ساخت</summary>
                  <div>
                    <label htmlFor="order-target-quantity" className="font-bold text-foreground block mb-1">تیراژ سفارش</label>
                    <Input
                      id="order-target-quantity"
                      type="number"
                      min={1}
                      value={targetQuantity}
                      onChange={(e) => setTargetQuantity(Number(e.target.value) || 1)}
                      className="h-10 text-xs font-mono text-center font-bold"
                    />
                  </div>
              {/* کارت شناسنامه فرمول ساخت، زمان‌بندی تخمینی و متریال مورد نیاز */}
              <div className="space-y-3">
                <label className="block space-y-2 text-sm font-semibold">
                  <span>مسیر تولید این سفارش</span>
                  <select className="w-full rounded-lg border bg-background p-2" id="order-formula-select" value={bomId} onChange={event => setBomId(event.target.value)}>
                    <option value="">انتخاب فرمول ساخت (اختیاری)</option>
                    {formulas.data?.map(b => <option key={b.id} value={b.id}>{b.name} · {b.code}</option>)}
                  </select>
                </label>

                {!bomId ? (
                  <ContextualNotice
                    variant="info"
                    title="فرمول ساخت انتخاب نشده است"
                    reason="می‌توانید سفارش را ذخیره کنید و مسیر ساخت را بعداً در کارگاه تعیین کنید."
                  />
                ) : (
                  <>
                    {formula.data && (!formula.data.operations || formula.data.operations.length === 0) && (
                      <ContextualNotice
                        variant="warning"
                        title="فرمول انتخاب‌شده عملیات ساخت تعریف‌شده ندارد"
                        reason="برای اینکه ایستگاه‌های کاری در خط تولید و صف مانیتور Kiosk مشخص شوند، عملیات این فرمول را تکمیل کنید."
                        action={{
                          label: "تکمیل عملیات در فرمول ساخت",
                          href: "/admin/manufacturing?tab=boms",
                        }}
                        userRole={userRole}
                        allowedRoles={["ADMIN", "MANAGER"]}
                        unauthorizedNotice="برای ویرایش عملیات فرمول، مدیر کارگاه یا تولید باید به بخش فرمول‌های ساخت مراجعه کند."
                      />
                    )}
                    {formula.data && (!formula.data.items || formula.data.items.length === 0) && (
                      <ContextualNotice
                        variant="warning"
                        title="مواد اولیه و ضرایب مصرف در فرمول ناقص است"
                        reason="این فرمول ماده اولیه متصل ندارد. جهت مقایسه خودکار نیاز با موجودی انبار در همین گام، اقلام فرمول را تکمیل فرمایید."
                        action={{
                          label: "تکمیل اقلام همین فرمول",
                          href: `/admin/manufacturing?tab=boms&editMaterials=${encodeURIComponent(bomId)}`,
                        }}
                        userRole={userRole}
                        allowedRoles={["ADMIN", "MANAGER"]}
                        unauthorizedNotice="برای تکمیل مواد فرمول، مدیر تولید یا کارگاه باید اقلام مصرفی را تعریف کند."
                      />
                    )}
                  </>
                )}

                {(formulas.isError || (bomId && formula.isError)) && (
                  <ContextualNotice
                    variant="critical"
                    title="خواندن فرمول ساخت موفق نبود"
                    reason="ارتباط با سرور برای دریافت اطلاعات فرمول ساخت برقرار نشد."
                    action={{
                      label: "تلاش دوباره",
                      onClick: () => { void formulas.refetch(); if (bomId) void formula.refetch(); },
                    }}
                  />
                )}
              </div>
              <details className="rounded-2xl border border-blue-500/30 bg-blue-50/40 dark:bg-blue-950/15 p-5 space-y-4">
                <summary className="cursor-pointer font-bold text-sm text-blue-800 dark:text-blue-300 focus-visible:outline focus-visible:outline-2">مسیر ساخت و زمان پیشنهادی — مشاهده و تنظیم</summary>
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-primary/20 pb-3">
                  <div className="flex items-center gap-2 font-black text-sm text-foreground">
                    <Factory className="size-5 text-primary" />
                    <span>شناسنامه فرمول ساخت محصول ({productType === "DOOR" ? "درب اتاقی و ورودی" : productType === "CABINET" ? "کابینت آشپزخانه" : "سازه چوبی"}) و برآورد زمان تحویل</span>
                  </div>
                  <Badge className="bg-primary text-primary-foreground font-mono text-xs px-2.5 py-0.5">
                    تخمین زمان کل: {toFa(totalProductionHours)} ساعت کاری
                  </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl border bg-card space-y-1">
                    <span className="text-sm text-muted-foreground block">زمان کل ماشین‌کاری و ساخت:</span>
                    <strong className="text-sm font-black text-primary font-mono block">
                      {toFa(totalProductionHours)} ساعت کاری (~{toFa(estimatedWorkingDays)} روز)
                    </strong>
                    <span className="text-xs text-muted-foreground">بر مبنای شیفت ۸ ساعته کارگاه</span>
                  </div>

                  <div className="p-3.5 rounded-xl border bg-card space-y-1">
                    <span className="text-sm text-muted-foreground block">ورق و متریال پایه مورد نیاز:</span>
                    <strong className="text-sm font-black text-foreground font-mono block">
                      {toFa(effectiveBodySheets + effectiveDoorSheets)} ورق MDF / {toFa(effectivePvcMeters)}m نوار
                    </strong>
                    <span className="text-xs text-muted-foreground">با احتساب ضریب پرتی استاندارد</span>
                  </div>

                  <div className="p-3.5 rounded-xl border bg-card space-y-1">
                    <span className="text-sm text-muted-foreground block">موعد پیشنهادی تحویل به کارفرما:</span>
                    <strong className="text-sm font-black text-emerald-600 font-mono block">
                      {dueDate ? toFa(dueDate) : "تعیین نشده"}
                    </strong>
                    <span className="text-xs text-muted-foreground">زمان پیشنهادی؛ نیازمند تأیید تولید</span>
                  </div>
                </div>

                {/* روتینگ خطی ایستگاه‌های تولید */}
                <div className="space-y-1.5 pt-1">
                  <span className="text-sm font-bold text-foreground block">
                    توالی مراحل ساخت این سفارش بر اساس فرمول کارخانه:
                  </span>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {routingStations.filter((s) => s.isActive).map((st, idx) => (
                      <React.Fragment key={st.id}>
                        {idx > 0 && <span className="text-muted-foreground text-xs">➔</span>}
                        <div className="px-2.5 py-1.5 rounded-xl border bg-card text-xs shrink-0 flex items-center gap-1.5 shadow-2xs">
                          <span className="size-4.5 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                            {toFa(idx + 1)}
                          </span>
                          <span className="font-bold text-foreground">{st.name}</span>
                          <span className="font-mono text-xs text-muted-foreground">({toFa(st.minutes)}دقیقه)</span>
                        </div>
                      </React.Fragment>
                    ))}
                  </div>
                </div>

              </details>

          </details>}
          {/* ═════════════════════════ گام ۳: سند مالی، قیمت‌گذاری تفکیکی و فرمول ساخت کارگاه ═════════════════════════ */}
          {currentStep === 3 && !canPriceOrder && (
            <section className="max-w-3xl mx-auto rounded-2xl border border-amber-400/50 bg-amber-50/60 dark:bg-amber-950/20 p-6 space-y-4">
              <h2 className="text-lg font-bold">در انتظار اندازه‌گیری و تکمیل مشخصات</h2>
              <p className="text-sm leading-7">هنوز اطلاعات کافی برای تعیین اقلام و قیمت این سفارش نداریم. پس از ثبت اندازه‌ها و تأیید قطعات، قیمت‌گذاری و بررسی متریال انجام می‌شود.</p>
              <div className="rounded-xl border bg-card p-4 text-sm">وضعیت قیمت: تعیین نشده<br />متریال و زمان ساخت: پس از تکمیل اطلاعات</div>
              <Button type="button" variant="outline" onClick={() => setCurrentStep(2)}>بازگشت به مشخصات و اندازه‌ها</Button>
              <p className="text-sm text-muted-foreground">با «ثبت درخواست و پیگیری اندازه‌گیری» درخواست را ذخیره کنید.</p>
            </section>
          )}

          {currentStep === 3 && canPriceOrder && (
            <div className="max-w-5xl mx-auto space-y-5 animate-in fade-in-50 slide-in-from-bottom-2 duration-300">
              <div className="space-y-1">
                <h2 className="text-lg font-black text-foreground flex items-center gap-2">
                  <Receipt className="size-5 text-primary" />
                  قیمت و شرایط سفارش
                </h2>
                <p className="text-xs text-muted-foreground">
                  نوع سند را انتخاب کنید، مبلغ اقلام را بررسی کنید و تخفیف و بیعانهٔ پیشنهادی را تعیین کنید.
                </p>
              </div>


{!pricesComplete ? <p role="status" className="rounded-lg border p-3">قیمت سفارش در انتظار تکمیل نرخ اقلام است. مقدار هر قلم مصرف‌نشده را صفر کنید.</p> : <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" aria-live="polite">
                <div className="rounded-2xl bg-primary p-5 text-primary-foreground"><span className="text-sm">مبلغ نهایی پیشنهادی</span><strong className="block text-xl mt-2 tabular-nums">{money(finalTotal)} <small className="text-xs font-normal">{unitLabel()}</small></strong></div>
                <div className="rounded-2xl border border-blue-500/30 bg-blue-50 dark:bg-blue-950/25 p-5"><span className="text-sm text-blue-900 dark:text-blue-200">بیعانهٔ مقرر — دریافت‌نشده</span><strong className="block text-xl mt-2 tabular-nums">{money(depositAmount)} <small className="text-xs font-normal">{unitLabel()}</small></strong></div>
                <div className="rounded-2xl border border-border bg-card p-5"><span className="text-sm text-muted-foreground">باقی‌مانده پس از دریافت بیعانه</span><strong className="block text-xl mt-2 tabular-nums">{money(balanceAmount)} <small className="text-xs font-normal">{unitLabel()}</small></strong></div>
              </div>}

              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold">نوع سند</legend>
                <div className="flex gap-2">
                  <Button type="button" variant={documentMode === "PROFORMA" ? "default" : "outline"} aria-pressed={documentMode === "PROFORMA"} onClick={() => setDocumentMode("PROFORMA")}>پیش‌فاکتور</Button>
                  <Button type="button" variant={documentMode === "FINAL_INVOICE" ? "default" : "outline"} aria-pressed={documentMode === "FINAL_INVOICE"} onClick={() => setDocumentMode("FINAL_INVOICE")}>فاکتور قطعی</Button>
                </div>
                <p className="text-xs text-muted-foreground">{documentMode === "PROFORMA" ? `اعتبار برآورد: ${toFa(validityDays)} روز کاری` : "شروع تولید پس از تأیید مالی کارگاه"}</p>
              </fieldset>
              {/* جدول تفکیکی قیمت اقلام، متریال مصرفی و خدمات (BOM Cost Breakdown) */}
              <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4 shadow-xs">
                <details open={!pricesComplete} className="space-y-4">
                  <summary className="cursor-pointer text-sm font-semibold">ویرایش مقدار و نرخ اقلام</summary>

                <div className="space-y-2">
                  <label className="block text-sm font-semibold">افزودن خدمت از نرخ‌نامه
                    <select className="mt-1 w-full rounded border bg-background p-2" value="" onChange={e => {
                      const rate = serviceRates.data?.find(r => r.id === e.target.value);
                      if (rate) setServiceLines(lines => [...lines, { ...rate, quantity: 1 }]);
                    }}>
                      <option value="">انتخاب خدمت</option>
                      {serviceRates.data?.filter(r => !serviceLines.some(l => l.id === r.id)).map(r =>
                        <option key={r.id} value={r.id}>{r.name} · {money(r.amount)} / {r.unit}</option>)}
                    </select>
                  </label>
                  {serviceRates.isError ? <button type="button" onClick={() => serviceRates.refetch()}>خطای دریافت نرخ‌نامه · تلاش دوباره</button>
                    : serviceRates.data?.length === 0 && <p className="text-sm">مدیر می‌تواند اولین خدمت را در «نرخ‌نامه کالا و خدمات ← نرخ خدمات کارگاه» ثبت کند.</p>}
                  {serviceLines.map(line => <div key={line.id} className="flex flex-wrap items-center gap-3">
                    <label>{line.name} · مقدار ({line.unit}) <Input type="number" min="0.001" step="any" value={line.quantity || ""}
                      onChange={e => setServiceLines(lines => lines.map(r => r.id === line.id ? { ...r, quantity: Math.max(0, Number(e.target.value)) } : r))} /></label>
                    <span>{money(Math.round(line.quantity * line.amount))}</span>
                    <Button type="button" variant="ghost" onClick={() => setServiceLines(lines => lines.filter(r => r.id !== line.id))}>حذف خدمت</Button>
                  </div>)}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-start">
                    <thead>
                      <tr className="border-b bg-muted/40 text-muted-foreground font-semibold">
                        <th className="p-2.5 text-start">شرح قلم / متریال</th>
                        <th className="p-2.5 text-center">وضعیت نرخ</th>
                        <th className="p-2.5 text-center w-28">مقدار / متراژ</th>
                        <th className="p-2.5 text-center w-36">نرخ واحد ({unitLabel(currencyConfig().stored)})</th>
                        <th className="p-2.5 text-end">مجموع سطر</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {/* ۱. نوار پی‌وی‌سی */}
                      <tr className="hover:bg-muted/20 transition-colors">
                        <td className="p-2.5">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <Scissors className="size-3.5 text-emerald-600" />
                            نوار لبه PVC ({edgePvc})
                          </div>
                          <span className="text-xs text-muted-foreground">ضخامت ۲ میل مقاومت بالا</span>
                        </td>
                        <td className="p-2.5 text-center">
                          {catalogRate("edgeTapeUnitPrice", "متر")}
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Input
                              type="number"
                              value={effectivePvcMeters}
                              onChange={(e) => setEdgeTapeCustomMeters(Number(e.target.value) || 0)}
                              className="h-10 w-24 text-center font-mono text-xs"
                            />
                            <span className="text-xs text-muted-foreground">متر</span>
                          </div>
                        </td>
                        <td className="p-2.5 text-center">
                          <Input
                            type="number"
                            step="10000"
                            min="0" placeholder="تعیین نشده" value={orderRates["edgeTapeUnitPrice"]?.amount ?? ""}
                            onChange={e => enterRate("edgeTapeUnitPrice", e.target.value)}
                            className="h-10 w-32 text-center font-mono text-xs font-bold"
                          />
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold text-emerald-600">
                          {money(edgeTapeTotal)}
                        </td>
                      </tr>

                      {/* ۲. ورق بدنه MDF */}
                      <tr className="hover:bg-muted/20 transition-colors">
                        <td className="p-2.5">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <Package className="size-3.5 text-primary" />
                            ورق بدنه یونیت‌ها ({bodyMaterial})
                          </div>
                          <span className="text-xs text-muted-foreground">ابعاد استاندارد ۲۸۰ × ۱۲۲</span>
                        </td>
                        <td className="p-2.5 text-center">
                          {catalogRate("bodySheetUnitPrice", "ورق")}
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Input
                              type="number"
                              value={effectiveBodySheets}
                              onChange={(e) => setBodySheetsCustomCount(Number(e.target.value) || 0)}
                              className="h-10 w-24 text-center font-mono text-xs"
                            />
                            <span className="text-xs text-muted-foreground">ورق</span>
                          </div>
                        </td>
                        <td className="p-2.5 text-center">
                          <Input
                            type="number"
                            step="500000"
                            min="0" placeholder="تعیین نشده" value={orderRates["bodySheetUnitPrice"]?.amount ?? ""}
                            onChange={e => enterRate("bodySheetUnitPrice", e.target.value)}
                            className="h-10 w-32 text-center font-mono text-xs font-bold"
                          />
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold text-foreground">
                          {money(bodySheetsTotal)}
                        </td>
                      </tr>

                      {/* ۳. ورق نما و درب‌ها */}
                      <tr className="hover:bg-muted/20 transition-colors">
                        <td className="p-2.5">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <Layers className="size-3.5 text-indigo-600" />
                            ورق درب و نما ({doorMaterial})
                          </div>
                          <span className="text-xs text-muted-foreground">سوپرمات یا های‌گلاس</span>
                        </td>
                        <td className="p-2.5 text-center">
                          {catalogRate("doorSheetUnitPrice", "ورق")}
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Input
                              type="number"
                              value={effectiveDoorSheets}
                              onChange={(e) => setDoorSheetsCustomCount(Number(e.target.value) || 0)}
                              className="h-10 w-24 text-center font-mono text-xs"
                            />
                            <span className="text-xs text-muted-foreground">ورق</span>
                          </div>
                        </td>
                        <td className="p-2.5 text-center">
                          <Input
                            type="number"
                            step="500000"
                            min="0" placeholder="تعیین نشده" value={orderRates["doorSheetUnitPrice"]?.amount ?? ""}
                            onChange={e => enterRate("doorSheetUnitPrice", e.target.value)}
                            className="h-10 w-32 text-center font-mono text-xs font-bold"
                          />
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold text-foreground">
                          {money(doorSheetsTotal)}
                        </td>
                      </tr>

                      {/* ۴. یراق‌آلات و لولاها */}
                      <tr className="hover:bg-muted/20 transition-colors">
                        <td className="p-2.5">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <Wrench className="size-3.5 text-amber-600" />
                            لولا و مکانیزم ({hardwareBrand})
                          </div>
                          <span className="text-xs text-muted-foreground">آرام‌بند هیدرولیک</span>
                        </td>
                        <td className="p-2.5 text-center">
                          {catalogRate("hingeUnitPrice", "عدد")}
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Input
                              type="number"
                              value={effectiveHingesCount}
                              onChange={(e) => setHingesCustomCount(Number(e.target.value) || 0)}
                              className="h-10 w-24 text-center font-mono text-xs"
                            />
                            <span className="text-xs text-muted-foreground">عدد</span>
                          </div>
                        </td>
                        <td className="p-2.5 text-center">
                          <Input
                            type="number"
                            step="50000"
                            min="0" placeholder="تعیین نشده" value={orderRates["hingeUnitPrice"]?.amount ?? ""}
                            onChange={e => enterRate("hingeUnitPrice", e.target.value)}
                            className="h-10 w-32 text-center font-mono text-xs font-bold"
                          />
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold text-foreground">
                          {money(hingesTotal)}
                        </td>
                      </tr>

                      {/* ۵. صفحه رویه کابینت (فقط برای کابینت) */}
                      {hasCabinet && (
                        <tr className="hover:bg-muted/20 transition-colors">
                          <td className="p-2.5">
                            <div className="font-bold text-foreground flex items-center gap-1.5">
                              <LayoutGrid className="size-3.5 text-purple-600" />
                              صفحه رویه ({countertopType})
                            </div>
                            <span className="text-xs text-muted-foreground">ضخامت ۵ سانتی‌متر دوبل</span>
                          </td>
                          <td className="p-2.5 text-center">
                            {catalogRate("countertopUnitPrice", "متر")}
                          </td>
                          <td className="p-2.5 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <Input
                                type="number"
                                step="0.5"
                                value={effectiveCountertopMeters}
                                onChange={(e) => setCountertopCustomMeters(Number(e.target.value) || 0)}
                                className="h-10 w-24 text-center font-mono text-xs"
                              />
                              <span className="text-xs text-muted-foreground">متر</span>
                            </div>
                          </td>
                          <td className="p-2.5 text-center">
                            <Input
                              type="number"
                              step="500000"
                              min="0" placeholder="تعیین نشده" value={orderRates["countertopUnitPrice"]?.amount ?? ""}
                            onChange={e => enterRate("countertopUnitPrice", e.target.value)}
                              className="h-10 w-32 text-center font-mono text-xs font-bold"
                            />
                          </td>
                          <td className="p-2.5 text-end font-mono font-bold text-foreground">
                            {money(countertopTotal)}
                          </td>
                        </tr>
                      )}

                      {/* ۶. اجرت کارگاهی ساخت */}
                      <tr className="hover:bg-muted/20 transition-colors">
                        <td className="p-2.5">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <Factory className="size-3.5 text-blue-600" />
                            اجرت ساخت و برش کارگاهی
                          </div>
                          <span className="text-xs text-muted-foreground">برش پانل، پی‌وی‌سی، سوراخ‌کاری و مونتاژ</span>
                        </td>
                        <td className="p-2.5 text-center">
                          <span className="text-xs bg-muted px-2 py-0.5 rounded font-mono">{totalMeters > 0 ? "نرخ هر متر" : "مبلغ کل پروژه"}</span>
                        </td>
                        <td className="p-2.5 text-center font-mono font-semibold">
                          {totalMeters > 0 ? `${toFa(totalMeters)} متر` : "۱ پروژه"}
                        </td>
                        <td className="p-2.5 text-center">
                          <label htmlFor="order-workshop-labor" className="block text-xs">{unitLabel()}</label>
                          <MoneyInput id="order-workshop-labor" aria-label={`اجرت ساخت و برش (${unitLabel()})`} selectOnFocus placeholder="مبلغ اجرت" value={laborPriceRate}
                            onChange={value => enterRate(laborRateKey, String(value))}
                            className="h-10 w-32 text-center font-mono text-xs font-bold"
                          />
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold text-foreground">
                          {money(rawLaborTotal)}
                        </td>
                      </tr>

                      {/* ۷. هزینه حمل و نصب */}
                      <tr className="hover:bg-muted/20 transition-colors">
                        <td className="p-2.5">
                          <div className="font-bold text-foreground flex items-center gap-1.5">
                            <Truck className="size-3.5 text-orange-600" />
                            هزینه لجستیک و نصب در محل
                          </div>
                          <span className="text-xs text-muted-foreground">اکیپ تخصصی و وانت مسقف</span>
                        </td>
                        <td className="p-2.5 text-center">
                          <span className="text-xs bg-muted px-2 py-0.5 rounded font-mono">هزینه ثابت</span>
                        </td>
                        <td className="p-2.5 text-center font-mono font-semibold">۱ پروژه</td>
                        <td className="p-2.5 text-center">
                          <Input
                            type="number"
                            step="500000"
                            min="0" placeholder="تعیین نشده" value={orderRates["installationFee"]?.amount ?? ""}
                            onChange={e => enterRate("installationFee", e.target.value)}
                            className="h-10 w-32 text-center font-mono text-xs font-bold"
                          />
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold text-foreground">
                          {money(installationFee)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                </details>
                <div className="p-4 rounded-xl border border-dashed bg-muted/20 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="font-bold block mb-1">نوع تخفیف:</label>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={discountType === "PERCENT" ? "default" : "outline"}
                        onClick={() => setDiscountType("PERCENT")}
                        className="h-8 text-xs flex-1"
                      >
                        درصدی (٪)
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={discountType === "FIXED" ? "default" : "outline"}
                        onClick={() => setDiscountType("FIXED")}
                        className="h-8 text-xs flex-1"
                      >
                        مبلغ ثابت
                      </Button>
                    </div>
                  </div>

                  <div>
                    <label className="font-bold block mb-1">
                      {discountType === "PERCENT" ? "درصد تخفیف:" : "مبلغ تخفیف (ریال):"}
                    </label>
                    {discountType === "PERCENT" ? (
                      <Input
                        type="number"
                        min="0"
                        max="50"
                        value={discountPercent}
                        onChange={(e) => setDiscountPercent(Number(e.target.value) || 0)}
                        className="h-8 text-xs font-mono font-bold text-center"
                      />
                    ) : (
                      <Input
                        type="number"
                        step="1000000"
                        value={discountFixedAmount}
                        onChange={(e) => setDiscountFixedAmount(Number(e.target.value) || 0)}
                        className="h-8 text-xs font-mono font-bold text-center"
                      />
                    )}
                  </div>

                  <div>
                    <label className="font-bold block mb-1">بیعانهٔ پیشنهادی (درصد):</label>
                    <Input
                      type="number"
                      min="10"
                      max="100"
                      step="5"
                      value={depositPercent}
                      onChange={(e) => setDepositPercent(Number(e.target.value) || 0)}
                      className="h-8 text-xs font-mono font-bold text-center"
                    />
                  </div>
                </div>
              </div>

              {/* کارت پیش‌نمایش و چاپ سند رسمی A4 */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-card p-5 rounded-2xl border border-border/80 shadow-xs">
                <div>
                  <h4 className="text-xs font-black text-foreground flex items-center gap-2">
                    <Printer className="size-4 text-primary" />
                    پیش‌نمایش سند رسمی چاپی (اندازه A4 با سربرگ کاردو و سال ۱۴۰۵)
                  </h4>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    مشاهده فرمت نهایی {documentMode === "PROFORMA" ? "پیش‌فاکتور" : "فاکتور"} با جدول ریز اقلام BOM، کسر پرتی، روتینگ تولید و ۴ امضای مجاز
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!pricesComplete}
                  onClick={() => setShowOfficialInvoiceDialog(true)}
                  className="gap-2 text-xs font-black border-primary/40 text-primary hover:bg-primary/10 shadow-xs shrink-0"
                >
                  <FileText className="size-4" />
                  مشاهده و چاپ سند رسمی A4
                </Button>
              </div>
            </div>
          )}

          {/* ═════════════════════════ استعلام انبار در گام مشخصات ساخت ═════════════════════════ */}
          {currentStep === 2 && canPriceOrder && (
            <details className="max-w-5xl mx-auto space-y-4 rounded-xl border bg-card p-4">
              <summary className="cursor-pointer font-semibold">بررسی موجودی مواد اولیه {stockPreview.data?.hasShortage && "· دارای کسری"}</summary>
              <div className="space-y-1">
                <h2 className="text-lg font-black text-foreground flex items-center gap-2">
                  <Warehouse className="size-5 text-primary" />
                  استعلام مواد اولیه
                </h2>
                <p className="text-xs text-muted-foreground">
                  نیاز فرمول با موجودی ثبت‌شدهٔ انبار انتخابی مقایسه می‌شود. رزرو یا حواله، عملیات جداگانه‌ای است.
                </p>
              </div>


              {/* کارت انتخاب انبار منبع */}
              <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4 shadow-xs">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b pb-3">
                  <div>
                    <h3 className="text-xs font-black text-foreground flex items-center gap-2">
                      <Warehouse className="size-4 text-primary" />
                      انبار مورد استعلام
                    </h3>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      برای بررسی موجودی، یک انبار فعال در کارگاه را انتخاب کنید.
                    </p>
                  </div>
                  <div className="w-full sm:w-64">
                    <select
                      value={selectedWarehouseId}
                      onChange={(e) => setSelectedWarehouseId(e.target.value)}
                      className="w-full h-9 rounded-lg border border-input bg-background px-3 text-xs font-bold"
                    >
                      <option value="">-- انتخاب انبار منبع --</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} {w.code}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div aria-live="polite" className="text-sm space-y-3">
                  {!bomId ? (
                    <ContextualNotice
                      variant="info"
                      title="فرمول ساخت انتخاب نشده است"
                      reason="برای مقایسه مکانیزه نیاز متریال با موجودی انبار، می‌توانید در همین گام فرمول ساخت را انتخاب کنید؛ همچنین ثبت سفارش بدون فرمول ساخت نیز بلامانع است."
                      action={{
                        label: "انتخاب فرمول ساخت",
                        onClick: () => document.getElementById("order-formula-select")?.focus(),
                      }}
                    />
                  ) : !selectedWarehouseId ? (
                    <ContextualNotice
                      variant="warning"
                      title="انبار منبع انتخاب نشده است"
                      reason="جهت بررسی و مقایسه موجودی، انتخاب صریح یک انبار فعال در کارگاه الزامی است."
                    />
                  ) : stockPreview.isError ? (
                    <ContextualNotice
                      variant="critical"
                      title="استعلام موجودی انبار انجام نشد"
                      reason="ارتباط با سرور انبار یا سامانه WMS برقرار نشد. این خطا به منزله موجودی صفر نیست؛ لطفاً اتصال شبکه را بررسی کرده و دوباره امتحان کنید."
                      action={{
                        label: "تلاش دوباره برای استعلام",
                        onClick: () => void stockPreview.refetch(),
                      }}
                    />
                  ) : !stockPreview.data ? (
                    <div className="p-4 text-center text-xs text-muted-foreground animate-pulse">
                      در حال استعلام موجودی ثبت‌شده در انبار...
                    </div>
                  ) : stockPreview.data.feasibilityStatus === "PENDING_SPECIFICATIONS" ? (
                    <ContextualNotice
                      variant="warning"
                      title="واحد یا مقدار مصرفی در فرمول ساخت ناقص است"
                      reason="ضرایب یا واحدهای مصرف متریال در فرمول مشخص نیست. جهت برآورد صحیح نیاز، فرمول ساخت را تکمیل کنید (در این مرحله توصیه به خرید نمی‌شود)."
                      action={{
                        label: "تکمیل مشخصات در فرمول‌های ساخت",
                        href: "/admin/manufacturing?tab=boms",
                      }}
                      userRole={userRole}
                      allowedRoles={["ADMIN", "MANAGER"]}
                      unauthorizedNotice="برای اصلاح ضرایب فرمول، مدیر تولید باید فرمول ساخت را ویرایش کند."
                    />
                  ) : (
                    <div className="space-y-4">
                      <div className="overflow-x-auto rounded-xl border">
                        <table className="w-full text-start text-xs">
                          <thead className="bg-muted/50 border-b">
                            <tr>
                              <th className="p-2.5 text-start font-bold">متریال</th>
                              <th className="p-2.5 text-start font-bold">واحد</th>
                              <th className="p-2.5 text-start font-bold">نیاز سفارش</th>
                              <th className="p-2.5 text-start font-bold">موجودی انبار</th>
                              <th className="p-2.5 text-start font-bold">کسری</th>
                              <th className="p-2.5 text-start font-bold">وضعیت</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/60">
                            {stockPreview.data.materials.map((row, index) => {
                              const isShort = row.shortageQty > 0;
                              return (
                                <tr key={index} className={isShort ? "bg-rose-500/5" : ""}>
                                  <td className="p-2.5 font-bold">{row.materialName}</td>
                                  <td className="p-2.5 text-muted-foreground">{row.unit}</td>
                                  <td className="p-2.5 font-mono">{toFa(row.requiredQty)}</td>
                                  <td className="p-2.5 font-mono">{toFa(row.stockQty)}</td>
                                  <td className={cn("p-2.5 font-mono font-bold", isShort ? "text-rose-600" : "text-muted-foreground")}>
                                    {toFa(row.shortageQty)}
                                  </td>
                                  <td className="p-2.5">
                                    {isShort ? (
                                      <Badge variant="destructive" className="text-[10px] px-1.5 py-0.2">کسری دارد</Badge>
                                    ) : (
                                      <Badge className="bg-emerald-600 text-white text-[10px] px-1.5 py-0.2">کافی است</Badge>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {stockPreview.data.hasShortage ? (
                        <div className="space-y-3 pt-2">
                          <ContextualNotice
                            variant="critical"
                            title="کسری موجودی در انبار انتخابی شناسایی شد"
                            reason="موجودی ثبت‌شده در انبار پاسخگوی کل نیاز سفارش نیست. توجه: از ثبت رسید صوری صرفاً برای رفع اخطار اکیداً خودداری فرمایید."
                          />

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <ContextualNotice
                              variant="info"
                              title="متریال به کارگاه رسیده است؟"
                              reason="فقط برای بار رسیده که ورودش قبلاً ثبت نشده، از عملیات انبار استفاده کنید. فاکتور خرید تأییدشده خودش ورود را ثبت می‌کند؛ دوباره موجودی اضافه نکنید."
                              action={{
                                label: "ثبت ورود واقعی بار بدون فاکتور",
                                href: "/admin/inventory?tab=operations",
                              }}
                              userRole={userRole}
                              allowedRoles={["ADMIN", "MANAGER", "STAFF"]}
                              unauthorizedNotice="برای ثبت رسید این کالا، مسئول انبار باید ورود بار را ثبت کند."
                            />

                            <ContextualNotice
                              variant="warning"
                              title="متریال هنوز خریداری یا ارسال نشده؟"
                              reason="اگر متریال باید از بازار تهیه شود، درخواست خرید یا ثبت در کارتابل کسری متریال را انجام دهید."
                              action={{
                                label: "ثبت در سامانه کسری و خرید",
                                href: "/admin/shortages",
                              }}
                              userRole={userRole}
                              allowedRoles={["ADMIN", "MANAGER", "STAFF", "SALES"]}
                              unauthorizedNotice="برای ثبت سفارش خرید، واحد تدارکات باید اقدام نماید."
                            />
                          </div>
                          <Button type="button" variant="outline" size="sm" disabled={stockPreview.isFetching}
                            onClick={() => void stockPreview.refetch()}>
                            {stockPreview.isFetching ? "در حال استعلام…" : "بررسی مجدد موجودی پس از ثبت ورود"}
                          </Button>
                        </div>
                      ) : (
                        <ContextualNotice
                          variant="success"
                          title="موجودی متریال در انبار منتخب کافی است"
                          reason={`موجودی انبار «${warehouses.find(w => w.id === selectedWarehouseId)?.name || "انتخابی"}» استعلام شد و متریال مورد نیاز در دسترس است. توجه: در این مرحله صرفاً استعلام انجام شده و کسر قطعی یا حواله خروج پس از صدور مجوز تولید انجام خواهد شد.`}
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>
            </details>
          )}

          {/* ═════════════════════════ جزئیات اختیاری تحویل و پیامک ═════════════════════════ */}
          {currentStep === 3 && canPriceOrder && (
            <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in-50 slide-in-from-bottom-2 duration-300">
              <details className="rounded-xl border bg-card p-4"><summary className="cursor-pointer font-semibold">تنظیمات تحویل، تیم نصب و پیامک</summary>
              {/* کارت چیدمان اکیپ لجستیک و پرسنل واقعی سیستم */}
              <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between border-b pb-3">
                  <h3 className="text-xs font-black text-foreground flex items-center gap-2">
                    <HardHat className="size-4 text-primary" />
                    چیدمان تیم لجستیک، راننده و اکیپ نصاب (انتخاب از کل پرسنل فعال)
                  </h3>
                  <Badge variant="outline" className="text-[10px] font-mono">
                    تعداد پرسنل فعال: {toFa(systemUsers.length)} نفر
                  </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  {/* انتخاب راننده از پرسنل واقعی */}
                  <div className="space-y-1.5 p-3.5 rounded-xl border bg-muted/20">
                    <label className="font-bold text-foreground flex items-center gap-1.5">
                      <Truck className="size-4 text-primary" />
                      راننده و ناوگان حمل بار (انتخاب پرسنل):
                    </label>
                    <select
                      value={driverName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDriverName(val);
                        setDriverPhone("");
                      }}
                      className="w-full h-10 rounded-lg border border-input bg-background px-3 font-bold text-xs"
                    >
                      <option value="">تخصیص داده نشده</option>
                      {systemUsers.map((u) => (
                        <option key={u.id} value={`${u.fullName} (${u.role})`}>
                          {u.fullName} — نقش: {u.role} ({u.username})
                        </option>
                      ))}
                    </select>

                    <div className="pt-1">
                      <label className="text-[11px] text-muted-foreground block mb-1">شماره تماس مستقیم راننده:</label>
                      <Input
                        value={driverPhone}
                        onChange={(e) => setDriverPhone(e.target.value)}
                        className="h-8 text-xs font-mono"
                        dir="ltr"
                      />
                    </div>
                  </div>

                  {/* انتخاب سرپرست نصاب از پرسنل واقعی */}
                  <div className="space-y-1.5 p-3.5 rounded-xl border bg-muted/20">
                    <label className="font-bold text-foreground flex items-center gap-1.5">
                      <HardHat className="size-4 text-emerald-600" />
                      سرپرست اکیپ نصاب در محل (انتخاب پرسنل):
                    </label>
                    <select
                      value={assignedInstaller}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAssignedInstaller(val);
                      }}
                      className="w-full h-10 rounded-lg border border-input bg-background px-3 font-bold text-xs"
                    >
                      <option value="">تخصیص داده نشده</option>
                      {systemUsers.map((u) => (
                        <option key={u.id} value={`${u.fullName} (${u.role})`}>
                          {u.fullName} — نقش: {u.role} ({u.username})
                        </option>
                      ))}
                    </select>

                    <div className="pt-1">
                      <label className="text-[11px] text-muted-foreground block mb-1">شماره تماس مستقیم سرپرست نصب:</label>
                      <Input
                        value={installerPhone}
                        onChange={(e) => setInstallerPhone(e.target.value)}
                        className="h-8 text-xs font-mono"
                        dir="ltr"
                      />
                    </div>
                  </div>
                </div>

                {/* ردیف زمان‌بندی و اولویت صف تولید */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-2">
                  <div>
                    <label className="font-bold text-foreground block mb-1.5">موعد تحویل و نصب نهایی (شمسی):</label>
                    <JalaliDateInput value={dueDate} onChange={(val) => setDueDate(val || "")} />
                  </div>

                  <div>
                    <label className="font-bold text-foreground block mb-1">اولویت صف خط تولید:</label>
                    <select
                      value={orderPriority}
                      onChange={(e) => setOrderPriority(Number(e.target.value))}
                      className="w-full h-10 rounded-lg border border-input bg-background px-3 font-bold"
                    >
                      <option value={1}>عادی (استاندارد کارخانه)</option>
                      <option value={2}>فوری (اولویت بالا)</option>
                      <option value={3}>بسیار فوری / اضطراری VIP</option>
                    </select>
                  </div>


                </div>

                <div>
                  <label className="font-bold text-foreground block mb-1">
                    دستورالعمل‌های ویژه تولید، بسته‌بندی و تحویل:
                  </label>
                  <Textarea
                    rows={2}
                    placeholder="نکات رگلاژ، محافظت از لبه‌ها، جهت رگه‌های چوب، نحوه ورود به ساختمان..."
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    className="text-xs resize-none"
                  />
                </div>
              </div>

              {/* کارت فعال‌سازی پیامک رهگیری به کارفرما همراه با پیش‌نمایش زنده */}
              <div className="rounded-2xl border-2 border-primary/40 bg-card p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between border-b pb-3">
                  <div className="flex items-center gap-2">
                    <Smartphone className="size-5 text-primary" />
                    <span className="font-black text-sm text-foreground">
                      ارسال خودکار پیامک اطلاع‌رسانی و لینک رهگیری زنده به کارفرما
                    </span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-xs bg-primary/10 px-3 py-1.5 rounded-xl border border-primary/20">
                    <input
                      type="checkbox"
                      checked={sendSmsTracking}
                      onChange={(e) => setSendSmsTracking(e.target.checked)}
                      className="size-4 rounded text-primary"
                    />
                    <span>ارسال پیامک فعال باشد</span>
                  </label>
                </div>

                {sendSmsTracking ? (
                  <div className="p-4 rounded-xl bg-muted/40 border border-border/80 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <Send className="size-3.5 text-primary" />
                        پیش‌نمایش پیامک ارسالی به شماره {customerPhone || "0912..."}:
                      </span>
                      <span className="font-mono text-[10px] bg-primary/10 text-primary px-2 py-0.5 rounded">
                        قالب سامانه پیامکی کاردو
                      </span>
                    </div>

                    <div className="p-3 bg-background rounded-lg border font-mono text-xs leading-relaxed text-foreground select-text" dir="rtl">
                      کارفرمای گرامی جناب آقای/خانم {customerName || "مشتری"}
                      <br />
                      {documentMode === "PROFORMA" ? "پیش‌فاکتور استعلامی" : "سفارش قطعی"} شما با کد <strong>{orderDraftCode}</strong> در سیستم صنایع چوب کاردو ثبت گردید.
                      <br />
                      جهت مشاهده پیشرفت لحظه‌ای ایستگاه‌ها، تصاویر قطعات و بارکدها:
                      <br />
                      <span className="text-primary underline">https://kardo.ir/track/{orderDraftCode.replace("WOOD-", "TRK-")}</span>
                      <br />
                      کاردو OS — خط تولید هوشمند صنایع چوب
                    </div>
                  </div>
                ) : (
                  <div className="p-3 text-center text-xs text-muted-foreground bg-muted/20 rounded-xl">
                    ارسال خودکار پیامک برای این سفارش غیرفعال شده است.
                  </div>
                )}

              </div>
              </details>
                {/* پیش‌نمایش مرحله بعدی بر مبنای نوع سند و وضعیت فنی */}
                <div className="pt-2">
                  {technicalReadinessStatus === "PRELIMINARY_ESTIMATE" ? (
                    <ContextualNotice
                      variant="warning"
                      title="برآورد اولیه در انتظار تأیید ابعاد"
                      reason="پیش از شروع تولید، ابعاد و مشخصات قطعات باید در پرونده سفارش تکمیل و تأیید شوند."
                    />
                  ) : documentMode === "PROFORMA" ? (
                    <ContextualNotice
                      variant="info"
                      title="مرحلهٔ بعدی پس از ثبت: چاپ و ارسال پیش‌فاکتور به مشتری"
                      reason="پیش‌فاکتور استعلام قیمت صادر می‌شود و متریال قفل نمی‌گردد. لینک رهگیری زنده برای مشتری پیامک شده و پس از تأیید و پرداخت بیعانه، تبدیل به سفارش قطعی ساخت خواهد شد."
                    />
                  ) : (
                    <ContextualNotice
                      variant="warning"
                      title="مرحلهٔ بعدی پس از ثبت: دریافت بیعانه یا تأیید اعتباری مدیر (ORD-02)"
                      reason="فاکتور قطعی صادر می‌شود اما ورود به خط تولید و صف ایستگاه‌ها مستلزم ثبت سند بیعانه در خزانه‌داری یا تأیید مجوز اعتباری مدیر کارگاه خواهد بود."
                    />
                  )}
                </div>
            </div>
          )}
        <details key={currentStep} className={cn("mx-auto w-full rounded-xl border bg-card p-4 space-y-4", currentStep === 1 ? "max-w-4xl" : currentStep === 2 && !showLegacyStep2 ? "max-w-2xl" : currentStep === 3 && !canPriceOrder ? "max-w-3xl" : "max-w-5xl")}>
          <summary className="cursor-pointer text-sm font-semibold">خلاصه سفارش</summary>
          {/* کارت نمادین نوع سند */}
          <div
            className={cn(
              "p-4 rounded-2xl border space-y-2 text-xs",
              documentMode === "PROFORMA"
                ? "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200"
                : "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
            )}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold flex items-center gap-1.5">
                {documentMode === "PROFORMA" ? <FileText className="size-4" /> : <FileCheck2 className="size-4" />}
                {documentMode === "PROFORMA" ? "پیش‌فاکتور استعلامی" : "فاکتور قطعی ساخت"}
              </span>
              <span className="font-mono text-[11px] font-bold">سال ۱۴۰۵</span>
            </div>
            <p className="text-[11px] opacity-90 leading-relaxed">
              {documentMode === "PROFORMA"
                ? "این برآورد تا ۷ روز کاری معتبر است و برای مشتری ارسال می‌شود."
                : "شروع تولید پس از تأیید فنی و دریافت وجه یا مجوز اعتباری انجام می‌شود."}
            </p>
            {currentStep >= 3 && canPriceOrder && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!pricesComplete}
                  onClick={() => setShowOfficialInvoiceDialog(true)}
                className="w-full text-xs font-bold gap-2 bg-background/80 hover:bg-background border border-current/20 shadow-xs mt-2"
              >
                <Printer className="size-3.5 text-primary" />
                <span>مشاهده و چاپ سند رسمی A4</span>
              </Button>
            )}
          </div>

          {/* اطلاعات طرفین قرارداد و پروژه */}
          <div className="rounded-2xl border bg-card p-4 space-y-2.5 text-xs shadow-xs">
            <span className="text-[10px] font-black text-muted-foreground uppercase tracking-wider block">
              طرفین قرارداد و پروژه
            </span>

            {/* سطر صریح طرف قرارداد و بدهکار مالی */}
            <div className="p-2.5 rounded-xl bg-muted/40 border space-y-1">
              <span className="text-[10px] text-muted-foreground block font-bold">
                طرف قرارداد و بدهکار مالی:
              </span>
              <div className="font-black text-xs text-foreground flex items-center gap-1.5">
                <UserCheck className="size-3.5 text-emerald-600 shrink-0" />
                <span>
                  {projectOrigin === "COLLABORATOR_REFERRAL"
                    ? (referrerName ? `${referrerName} (همکار معرف)` : "— در انتظار انتخاب همکار —")
                    : (customerName ? `${customerName} (مشتری مستقیم)` : "— در انتظار انتخاب مشتری —")}
                </span>
              </div>
              {projectOrigin === "COLLABORATOR_REFERRAL" && referrerPhone && (
                <div className="text-[10px] font-mono text-muted-foreground ps-5">{referrerPhone}</div>
              )}
            </div>

            {/* سطر صریح مشتری نهایی */}
            <div className="p-2.5 rounded-xl bg-muted/20 border border-dashed space-y-1">
              <span className="text-[10px] text-muted-foreground block font-semibold">
                مشتری نهایی (تحویل و نصب):
              </span>
              <div className="font-bold text-xs text-foreground flex items-center gap-1.5">
                <User className="size-3.5 text-primary shrink-0" />
                <span>{customerName || "— نامشخص —"}</span>
              </div>
              {customerPhone && (
                <div className="text-[10px] font-mono text-muted-foreground ps-5">{customerPhone}</div>
              )}
            </div>

            {/* برچسب تخمینی بودن در صورت انتخاب وضعیت‌های تخمینی */}
            {(technicalReadinessStatus === "NEEDS_MEASUREMENT" || technicalReadinessStatus === "PRELIMINARY_ESTIMATE") && (
              <Badge variant="outline" className="w-full justify-center py-1 border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10 font-bold text-[10px]">
                ⚠️ مقادیر و ابعاد تخمینی است
              </Badge>
            )}

            <div className="text-[11px] font-semibold text-primary pt-1 border-t border-border/70">{projectTitle}</div>
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>متراژ معادل:</span>
              <strong className="font-mono text-foreground font-bold">
                {!canPriceOrder ? "در انتظار اندازه‌ها" : `${toFa(totalMeters)} متر`}
              </strong>
            </div>
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>زمان برآوردی ساخت:</span>
              <strong className="font-mono text-primary font-bold">
                {!canPriceOrder ? "پس از تکمیل مشخصات" : `${toFa(totalProductionHours)} ساعت`}
              </strong>
            </div>
          </div>

          {/* خلاصه مالی زنده */}
          <div className="rounded-2xl border bg-card p-4 space-y-2.5 text-xs shadow-xs">
            <span className="text-[10px] font-black text-muted-foreground uppercase tracking-wider block">
              خلاصه ریزمالی لحظه‌ای (تفکیکی)
            </span>
            {currentStep < 3 || !pricesComplete ? (
              <div className="py-6 text-center space-y-2 bg-muted/30 rounded-xl border border-dashed border-border/80 my-1">
                <Calculator className="size-6 text-muted-foreground/60 mx-auto" />
                <div className="font-bold text-foreground text-xs">قیمت پس از تکمیل مشخصات و نرخ اقلام تعیین می‌شود</div>
                <p className="text-[11px] text-muted-foreground px-3 leading-relaxed">
                  مبالغ اقلام، متریال، صرفه‌جویی پرتی و دستمزدها پس از تعیین ابعاد دقیق در گام ۳ محاسبه و نمایش داده خواهند شد.
                </p>
                <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground bg-background">
                  مبالغ در این مرحله مخفی است
                </Badge>
              </div>
            ) : (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">ورق بدنه و نما:</span>
                  <span className="font-mono">{money(bodySheetsTotal + doorSheetsTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">نوار PVC ({toFa(effectivePvcMeters)}m):</span>
                  <span className="font-mono text-emerald-600 font-bold">{money(edgeTapeTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">یراق و لولا ({toFa(effectiveHingesCount)}عدد):</span>
                  <span className="font-mono">{money(hingesTotal)}</span>
                </div>
                {hasCabinet && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">صفحه رویه ({toFa(effectiveCountertopMeters)}m):</span>
                    <span className="font-mono">{money(countertopTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">اجرت و ساخت کارگاه:</span>
                  <span className="font-mono">{money(rawLaborTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">حمل و نصب در محل:</span>
                  <span className="font-mono">{money(installationFee)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-rose-600 font-bold">
                    <span>تخفیف اعمال‌شده:</span>
                    <span className="font-mono">-{money(discountAmount)}</span>
                  </div>
                )}
                <div className="border-t border-dashed pt-2 flex justify-between font-black text-foreground">
                  <span>جمع کل فاکتور:</span>
                  <span className="font-mono text-primary text-sm">{money(finalTotal)}</span>
                </div>
                <div className="flex justify-between bg-primary/5 p-2 rounded-lg font-bold text-primary">
                  <span>بیعانه مقرر ({toFa(depositPercent)}٪):</span>
                  <span className="font-mono">{money(depositAmount)}</span>
                </div>
              </>
            )}
          </div>

          <div className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
            {canPriceOrder ? "وضعیت موجودی را در مرحلهٔ بررسی انبار کنترل کنید." : "بررسی موجودی پس از تعیین قطعات انجام می‌شود."}
          </div>
        </details>
        </main>
      </div>

      {/* ───────────────────────── پانوشت ثابت ناوبری مراحل ───────────────────────── */}
      <footer className="shrink-0 border-t bg-card px-3 sm:px-6 py-3 flex justify-end">

        <div className="flex items-center gap-3">
          {currentStep > 1 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrevStep}
              className="text-xs font-bold gap-1.5"
            >
              <ChevronRight className="size-4" />
              مرحله قبل
            </Button>
          )}

          {currentStep < WIZARD_STEPS.length ? (
            <Button
              type="button"
              size={currentStep === 1 ? "lg" : "sm"}
              onClick={handleNextStep}
              className={cn("font-bold shadow-sm", currentStep === 1 ? "h-12 min-w-40 text-base" : "px-6 text-xs")}
            >
              ادامه
              <ChevronLeft className="size-4" />
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={createOrderMutation.isPending}
              onClick={handleFinalSubmit}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black gap-2 px-8 shadow-md"
            >
              <CheckCircle2 className="size-4" />
              {createOrderMutation.isPending
                ? "در حال ثبت سفارش..."
                : !canPriceOrder
                ? "ثبت درخواست و پیگیری اندازه‌گیری"
                : documentMode === "PROFORMA"
                ? "ثبت و صدور پیش‌فاکتور رسمی"
                : "ثبت سفارش و پیگیری مجوز تولید"}
            </Button>
          )}
        </div>
      </footer>

      {/* ───────────────────────── دیالوگ رسمی چاپی پیش‌فاکتور/فاکتور A4 ───────────────────────── */}
      <OrderOfficialInvoiceDialog
        open={showOfficialInvoiceDialog}
        onClose={() => setShowOfficialInvoiceDialog(false)}
        data={officialInvoiceData}
      />

      {/* ───────────────────────── مودال بهینه‌ساز برش CutMaster و بارکدها ───────────────────────── */}
      {showNestingDialog && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-xs font-sans dir-rtl">
          <div className="w-full max-w-4xl max-h-[90vh] bg-card text-foreground rounded-3xl border border-border/80 shadow-2xl flex flex-col overflow-hidden animate-in fade-in-50 zoom-in-95">
            {/* هدر دیالوگ */}
            <div className="p-4 sm:p-5 border-b flex items-center justify-between bg-muted/20">
              <div className="flex items-center gap-2.5">
                <div className="size-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center border border-primary/20">
                  <Scissors className="size-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm text-foreground flex items-center gap-2">
                    چیدمان پیشنهادی ورق‌ها
                    <Badge className="bg-primary/20 text-primary border-primary/30 text-[10px]">
                      سال ۱۴۰۵
                    </Badge>
                  </h3>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    هر ورق را باز کنید تا قطعات و ابعاد تکه‌های باقی‌مانده را ببینید.
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setShowNestingDialog(false)}
                className="size-8 rounded-full"
              >
                <X className="size-4" />
              </Button>
            </div>

            {/* بدنه دیالوگ */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
              {nestingAnalysis.errors.length > 0 ? <p role="alert">جنس، ضخامت، تعداد یا ابعاد قطعه را بررسی کنید · {nestingAnalysis.errors.join("، ")}</p> : nestingAnalysis.sheets.map((sheet, index) => <details key={index} className="border rounded-lg p-3">
                <summary className="cursor-pointer">ورق {toFa(index+1)} · {sheet.material} · {toFa(sheet.thickness)} میلی‌متر · {toFa(sheet.cuts.length)} قطعه</summary>
                <ul className="my-2">{sheet.cuts.map((r,i)=><li key={i}>{r.name} · {r.l} × {r.w} · مختصات {r.x}، {r.y}</li>)}</ul>
                <p>تکه‌های قابل نگهداری (میلی‌متر) · {sheet.free.filter(reusable).map(r=>r.l+" × "+r.w).join("، ") || "ندارد"}</p>
              </details>)}
            </div>
            {/* فوتر دیالوگ */}
            <div className="p-4 border-t flex items-center justify-between bg-muted/20">
              <span className="text-xs text-muted-foreground">
                ابعاد و مختصات به میلی‌متر از گوشهٔ ورق خام هستند.
              </span>
              <div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowNestingDialog(false)}
                  className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold"
                >
                  بستن
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ───────────────────────── دیالوگ پرونده ۳۶۰ درجه مشتری ───────────────────────── */}
      <CustomerDossierDialog
        open={isDossierOpen}
        onClose={() => setIsDossierOpen(false)}
        customerId={dossierCustomerId}
        customer={dossierCustomer}
        onSelectCustomer={handleSelectCustomer}
      />

      {/* ───────────────────────── دیالوگ مرحله بعدی و وضعیت سفارش پس از ثبت (Post-Submit Guidance) ───────────────────────── */}
      {submittedOrderGuidance && createdOrderSummary && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-xs font-sans dir-rtl">
          <div className="w-full max-w-lg bg-card text-foreground rounded-3xl border border-primary/30 shadow-2xl overflow-hidden p-6 space-y-5 animate-in fade-in-50 zoom-in-95 text-right">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-6 text-emerald-600" />
                <h3 className="font-black text-base text-foreground">
                  سفارش با موفقیت در سامانه ثبت شد
                </h3>
              </div>
              <Badge variant={submittedOrderGuidance.badgeVariant} className="text-xs font-bold px-2.5 py-0.5">
                {submittedOrderGuidance.badgeLabel}
              </Badge>
            </div>

            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-muted/30 border space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">شماره پیگیری سفارش:</span>
                  <span className="font-mono font-black text-primary text-sm">{createdOrderSummary.code}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">کارفرمای سفارش:</span>
                  <span className="font-bold text-foreground">{createdOrderSummary.customerName || customerName}</span>
                </div>
                {createdOrderSummary.totalCost > 0 && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">مبلغ برآوردی / نهایی:</span>
                    <span className="font-mono font-bold text-foreground">{money(createdOrderSummary.totalCost)} {unitLabel()}</span>
                  </div>
                )}
                {submittedOrderGuidance.stationName && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">ایستگاه اول صف ساخت:</span>
                    <span className="font-bold text-emerald-600">{submittedOrderGuidance.stationName}</span>
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/20 space-y-1">
                <div className="font-black text-xs text-foreground flex items-center gap-1.5">
                  <Sparkles className="size-4 text-primary" />
                  <span>{submittedOrderGuidance.title}</span>
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {submittedOrderGuidance.description}
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t">
              <Button
                asChild
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-black text-xs h-10 gap-2 cursor-pointer shadow-sm"
              >
                <a href={submittedOrderGuidance.nextActionHref}>
                  <span>{submittedOrderGuidance.nextActionLabel}</span>
                  <ArrowLeft className="size-4" />
                </a>
              </Button>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowOfficialInvoiceDialog(true)}
                  className="text-xs font-bold h-9 gap-1.5"
                >
                  <Printer className="size-3.5" />
                  <span>سند چاپی A4</span>
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setSubmittedOrderGuidance(null);
                    setCreatedOrderSummary(null);
                    onClose();
                  }}
                  className="text-xs text-muted-foreground hover:text-foreground h-9 cursor-pointer"
                >
                  بستن و بازگشت به کارگاه
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
