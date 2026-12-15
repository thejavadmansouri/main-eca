"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BadgeCheck,
  Camera,
  CheckCircle2,
  ChevronLeft,
  Copy,
  CreditCard,
  Eye,
  FileText,
  FileUp,
  IdCard,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  createEmployeeDocument,
  deleteEmployeeDocument,
  deleteEmployeeDocumentPage,
  downloadHrDocumentPage,
  getAvailableEmployeeAccounts,
  getEmployeeDocuments,
  getHrDocumentBlobUrl,
  getHrOnboardingCapabilities,
  getHrRulingTypes,
  manageEmployeeAccount,
  onboardEmployee,
  replaceEmployeeDocumentPage,
  updateEmployee,
  uploadEmployeeDocumentPage,
  uploadEmployeeAvatar,
  deleteEmployeeAvatar,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { ProfileAvatar, validateAvatarFile } from "@/components/profile-avatar";
import type {
  DepartmentRow,
  EmployeeDocumentRow,
  EmployeeDocumentType,
  EmployeeRow,
  HrOnboardingResult,
} from "@/lib/types";
import { money, toFa } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface EmployeeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  departments: DepartmentRow[];
  editEmployee?: EmployeeRow | null;
}

type Section = "personal" | "contract" | "documents" | "access";
type AccountMode = "NONE" | "LINK" | "CREATE";
type Side = "FRONT" | "BACK" | "SINGLE";

interface FormState {
  personnelCode: string;
  firstName: string;
  lastName: string;
  nationalId: string;
  birthCertificate: string;
  fatherName: string;
  birthDate: string;
  mobile: string;
  emergencyPhone: string;
  bloodType: string;
  gender: string;
  militaryStatus: string;
  address: string;
  insuranceNumber: string;
  bankAccount: string;
  iban: string;
  maritalStatus: string;
  childrenCount: number;
  jobTitle: string;
  departmentId: string;
  initialDailySalary: number;
  contractType: string;
  hireDate: string;
  notes: string;
}

interface LocalPage {
  id: string;
  file?: File;
  previewUrl?: string;
  side: Side;
  serverPage?: EmployeeDocumentRow["pages"][number];
  uploading?: boolean;
  error?: string;
}

interface LocalDoc {
  clientId: string;
  serverId?: string;
  type: EmployeeDocumentType;
  title: string;
  notes: string;
  chequeNumber: string;
  chequeAmount: number;
  chequeCurrency: "RIAL" | "TOMAN";
  pages: LocalPage[];
  saving?: boolean;
  error?: string;
}

interface DocEditorState {
  type: EmployeeDocumentType;
  title: string;
  notes: string;
  chequeNumber: string;
  chequeAmount: string;
  chequeCurrency: "RIAL" | "TOMAN";
  pages: LocalPage[];
}

interface PreviewState {
  url: string;
  mime: string;
  name: string;
  isPdf: boolean;
}

const DOC_TYPES: Array<{ value: EmployeeDocumentType; label: string; icon: React.ReactNode }> = [
  { value: "BIRTH_CERTIFICATE", label: "شناسنامه", icon: <IdCard className="size-4" /> },
  { value: "NATIONAL_ID", label: "کارت ملی", icon: <CreditCard className="size-4" /> },
  { value: "CHEQUE", label: "سفته ضمانت استخدام", icon: <FileText className="size-4" /> },
  { value: "CONTRACT", label: "قرارداد کار", icon: <FileText className="size-4" /> },
  { value: "OTHER", label: "سایر (عنوان دلخواه)", icon: <FileUp className="size-4" /> },
];

const DOC_LABELS: Record<string, string> = Object.fromEntries(
  DOC_TYPES.map((d) => [d.value, d.label]),
);

const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];
const ROLE_LABELS: Record<string, string> = {
  ADMIN: "مدیر کل",
  MANAGER: "مدیر",
  STAFF: "کارمند / اپراتور",
  SALES: "فروشنده",
};

const EMPTY_FORM: FormState = {
  personnelCode: "",
  firstName: "",
  lastName: "",
  nationalId: "",
  birthCertificate: "",
  fatherName: "",
  birthDate: "",
  mobile: "",
  emergencyPhone: "",
  bloodType: "",
  gender: "MALE",
  militaryStatus: "NOT_APPLICABLE",
  address: "",
  insuranceNumber: "",
  bankAccount: "",
  iban: "",
  maritalStatus: "SINGLE",
  childrenCount: 0,
  jobTitle: "",
  departmentId: "",
  initialDailySalary: 3000000,
  contractType: "FIXED_TERM",
  hireDate: new Date().toISOString().slice(0, 10),
  notes: "",
};

function newId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function latinDigits(value: string) {
  return (value ?? "")
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

function generatePassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = new Uint8Array(14);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

function formatAmount(value: number, currency: "RIAL" | "TOMAN") {
  if (!Number.isFinite(value) || value <= 0) return "—";
  return `${toFa(Math.round(value).toLocaleString("en-US")).replace(/,/g, "٬")} ${currency === "TOMAN" ? "تومان" : "ریال"}`;
}

function mapServerDoc(doc: EmployeeDocumentRow): LocalDoc {
  return {
    clientId: doc.id,
    serverId: doc.id,
    type: doc.type,
    title: doc.title,
    notes: doc.notes ?? "",
    chequeNumber: doc.chequeNumber ?? "",
    chequeAmount: doc.chequeAmount ?? 0,
    chequeCurrency: doc.chequeCurrency === "TOMAN" ? "TOMAN" : "RIAL",
    pages: (doc.pages ?? []).map((p) => ({
      id: p.id,
      side: (p.side as Side) || "SINGLE",
      serverPage: p,
    })),
  };
}

function isPdf(mime?: string | null) {
  return (mime ?? "").toLowerCase().includes("pdf");
}

/** تامب‌نیل مدرکِ ذخیره‌شده — با توکن و blob؛ مسیر خصوصی در DOM نمی‌نشیند. */
function ServerThumb({ page, alt }: { page: EmployeeDocumentRow["pages"][number]; alt: string }) {
  const [url, setUrl] = React.useState<string>("");
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    if (isPdf(page.asset?.mimeType)) return;
    getHrDocumentBlobUrl(page.id, "thumb")
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [page.id, page.asset?.mimeType]);

  if (isPdf(page.asset?.mimeType)) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-muted/50 text-muted-foreground">
        <FileText className="size-6" />
        <span className="text-[10px] font-bold">PDF</span>
      </div>
    );
  }
  if (failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-muted/40 text-[10px] text-muted-foreground">
        پیش‌نمایش ندارد
      </div>
    );
  }
  if (!url) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-muted/40">
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      </div>
    );
  }
  return <img src={url} alt={alt} className="h-full w-full object-cover" />;
}

export function EmployeeDialog({
  open,
  onOpenChange,
  departments,
  editEmployee,
}: EmployeeDialogProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const isEdit = !!editEmployee;
  const capabilities = useQuery({
    queryKey: ["hr-onboarding-capabilities"],
    queryFn: getHrOnboardingCapabilities,
    enabled: open,
    staleTime: 60_000,
  });

  const [section, setSection] = React.useState<Section>("personal");
  const [form, setForm] = React.useState<FormState>(EMPTY_FORM);
  const [accountMode, setAccountMode] = React.useState<AccountMode>("NONE");
  const [accountId, setAccountId] = React.useState("");
  const [newAccount, setNewAccount] = React.useState({
    username: "",
    password: "",
    role: "STAFF",
  });
  const [showPassword, setShowPassword] = React.useState(false);
  const [docs, setDocs] = React.useState<LocalDoc[]>([]);
  const [docEditor, setDocEditor] = React.useState<DocEditorState | null>(null);
  const [preview, setPreview] = React.useState<PreviewState | null>(null);
  const [cameraTarget, setCameraTarget] = React.useState<{
    docClientId: string;
    replacePageId?: string;
  } | null>(null);
  const [confirmClose, setConfirmClose] = React.useState(false);
  const [error, setError] = React.useState<{ section: Section; field?: string; message: string } | null>(null);
  const [result, setResult] = React.useState<HrOnboardingResult | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [uploadingDocs, setUploadingDocs] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const [deliveryDismissed, setDeliveryDismissed] = React.useState(false);
  const [showAllErrors, setShowAllErrors] = React.useState(false);
  const [currentAvatarAssetId, setCurrentAvatarAssetId] = React.useState<string | null>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = React.useState<File | null>(null);
  const [pendingAvatarPreview, setPendingAvatarPreview] = React.useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = React.useState(false);

  const clientRequestIdRef = React.useRef<string>(newId());
  const avatarInputRef = React.useRef<HTMLInputElement | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const cameraInputRef = React.useRef<HTMLInputElement | null>(null);
  const scannerInputRef = React.useRef<HTMLInputElement | null>(null);
  const pendingFileTargetRef = React.useRef<{ docClientId: string; replacePageId?: string; side?: Side } | null>(null);
  const localUrlsRef = React.useRef<string[]>([]);

  const accounts = useQuery({
    queryKey: ["hr-available-accounts"],
    queryFn: getAvailableEmployeeAccounts,
    enabled: open && accountMode === "LINK" && !editEmployee?.userId,
  });

  const serverDocuments = useQuery({
    queryKey: ["employee-documents", editEmployee?.id],
    queryFn: () => getEmployeeDocuments(editEmployee!.id),
    enabled: open && !!editEmployee?.id,
  });

  const contractTypesQuery = useQuery({
    queryKey: ["hr-ruling-types", "CONTRACT"],
    queryFn: () => getHrRulingTypes("CONTRACT"),
    enabled: open,
  });

  const activeContractTypes = React.useMemo(() => {
    const active = (contractTypesQuery.data ?? []).filter((r) => r.isActive);
    if (active.length > 0) return active;
    return [
      { code: "FIXED_TERM", label: "مدت معین" },
      { code: "PERMANENT", label: "دائم" },
      { code: "PROBATION", label: "آزمایشی" },
      { code: "CONTRACTOR", label: "پیمانکاری" },
    ];
  }, [contractTypesQuery.data]);

  // ── مقداردهی هنگام باز شدن ──
  React.useEffect(() => {
    if (!open) return;

    setSection("personal");
    setError(null);
    setResult(null);
    setDocEditor(null);
    setPreview(null);
    setCameraTarget(null);
    setConfirmClose(false);
    setSubmitting(false);
    setUploadingDocs(false);
    setDirty(false);
    setDeliveryDismissed(false);
    setShowAllErrors(false);
    clientRequestIdRef.current = newId();

    if (editEmployee) {
      setForm({
        personnelCode: editEmployee.personnelCode,
        firstName: editEmployee.firstName,
        lastName: editEmployee.lastName,
        nationalId: editEmployee.nationalId,
        birthCertificate: editEmployee.birthCertificate || "",
        fatherName: editEmployee.fatherName || "",
        birthDate: editEmployee.birthDate || "",
        mobile: editEmployee.mobile,
        emergencyPhone: editEmployee.emergencyPhone || "",
        bloodType: editEmployee.bloodType || "",
        gender: editEmployee.gender || "MALE",
        militaryStatus: editEmployee.militaryStatus || "NOT_APPLICABLE",
        address: editEmployee.address || "",
        insuranceNumber: editEmployee.insuranceNumber || "",
        bankAccount: editEmployee.bankAccount || "",
        iban: editEmployee.iban || "",
        maritalStatus: editEmployee.maritalStatus || "SINGLE",
        childrenCount: editEmployee.childrenCount || 0,
        jobTitle: editEmployee.jobTitle,
        departmentId: editEmployee.departmentId || "",
        initialDailySalary: 3000000,
        contractType: "FIXED_TERM",
        hireDate: editEmployee.hireDate ? editEmployee.hireDate.slice(0, 10) : "",
        notes: editEmployee.notes || "",
      });
      setAccountMode("NONE");
      setAccountId("");
      setNewAccount({ username: "", password: "", role: "STAFF" });
      setCurrentAvatarAssetId(editEmployee.avatarAssetId ?? null);
      setPendingAvatarFile(null);
      setPendingAvatarPreview(null);
    } else {
      const rand = Math.floor(1000 + Math.random() * 9000);
      setForm({
        ...EMPTY_FORM,
        personnelCode: `EMP-${rand}`,
        departmentId: departments[0]?.id || "",
        hireDate: new Date().toISOString().slice(0, 10),
      });
      setAccountMode("NONE");
      setAccountId("");
      setNewAccount({ username: `EMP-${rand}`, password: generatePassword(), role: "STAFF" });
      setDocs([]);
      setCurrentAvatarAssetId(null);
      setPendingAvatarFile(null);
      setPendingAvatarPreview(null);
    }
  }, [open, editEmployee, departments]);

  // مدارک ذخیره‌شده → وضعیت فرم
  React.useEffect(() => {
    if (!open || !isEdit || !serverDocuments.data) return;
    setDocs(serverDocuments.data.map(mapServerDoc));
  }, [open, isEdit, serverDocuments.data]);

  // پاک‌سازی object-URLهای محلی
  React.useEffect(() => {
    return () => {
      for (const url of localUrlsRef.current) URL.revokeObjectURL(url);
      localUrlsRef.current = [];
    };
  }, []);

  const linkedAccount = editEmployee?.user ?? null;
  const effectiveUsername = result?.account?.username || linkedAccount?.username || "";
  const canCreateAccount = capabilities.data?.canCreateAccount ?? false;
  const allowedRoles = capabilities.data?.allowedRoles?.length
    ? capabilities.data.allowedRoles
    : ["STAFF"];

  // ── وضعیت تکمیل بخش‌ها ──
  const nationalIdValid = /^\d{10}$/.test(latinDigits(form.nationalId));
  const mobileValid = /^09\d{9}$/.test(latinDigits(form.mobile));
  const personalComplete =
    !!form.personnelCode.trim() &&
    !!form.firstName.trim() &&
    !!form.lastName.trim() &&
    nationalIdValid &&
    mobileValid;
  const contractComplete = !!form.jobTitle.trim() && Number(form.initialDailySalary) > 0;
  const totalPages = docs.reduce((sum, d) => sum + d.pages.length, 0);

  const sectionItems: Array<{
    key: Section;
    label: string;
    icon: React.ReactNode;
    badge: string;
    done: boolean;
  }> = [
    {
      key: "personal",
      label: "مشخصات فردی",
      icon: <User className="size-4" />,
      badge: personalComplete ? "تکمیل" : "ناقص",
      done: personalComplete,
    },
    {
      key: "contract",
      label: "استخدام و قرارداد",
      icon: <BadgeCheck className="size-4" />,
      badge: isEdit ? "پرونده موجود" : contractComplete ? "تکمیل" : "ناقص",
      done: isEdit || contractComplete,
    },
    {
      key: "documents",
      label: "مدارک و تضمین‌ها",
      icon: <ScanLine className="size-4" />,
      badge: `${toFa(docs.length)} مدرک${totalPages ? ` · ${toFa(totalPages)} صفحه` : ""}`,
      done: docs.length > 0,
    },
    {
      key: "access",
      label: "دسترسی اپ",
      icon: <KeyRound className="size-4" />,
      badge: effectiveUsername ? `@${effectiveUsername}` : "بدون حساب",
      done: !!effectiveUsername,
    },
  ];

  function markDirty() {
    setDirty(true);
    if (error) setError(null);
  }

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    markDirty();
  }

  function focusField(field?: string) {
    if (!field) return;
    const map: Record<string, string> = {
      "employee.personnelCode": "personnelCode",
      "employee.firstName": "firstName",
      "employee.lastName": "lastName",
      "employee.nationalId": "nationalId",
      "employee.mobile": "mobile",
      "employee.jobTitle": "jobTitle",
      "account.username": "account-username",
      "account.password": "account-password",
      "account.userId": "account-select",
      "documents.chequeNumber": "cheque-number",
      "documents.chequeAmount": "cheque-amount",
      "documents.title": "doc-title",
      "documents.file": "doc-file-input",
    };
    const id = map[field];
    if (!id) return;
    window.setTimeout(() => {
      const el = document.getElementById(id);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      (el as HTMLInputElement | null)?.focus?.();
    }, 80);
  }

  function fail(sectionKey: Section, message: string, field?: string) {
    setError({ section: sectionKey, field, message });
    setSection(sectionKey);
    focusField(field);
  }

  function requestClose() {
    if (submitting) return;
    if (result) {
      onOpenChange(false);
      return;
    }
    if (!dirty) {
      onOpenChange(false);
      return;
    }
    setConfirmClose(true);
  }

  function validateForm() {
    if (!form.personnelCode.trim()) {
      fail("personal", "کد پرسنلی الزامی است", "employee.personnelCode");
      return false;
    }
    if (!form.firstName.trim() || !form.lastName.trim()) {
      fail("personal", "نام و نام خانوادگی الزامی است", "employee.firstName");
      return false;
    }
    if (!nationalIdValid) {
      fail("personal", "کد ملی باید دقیقاً ۱۰ رقم باشد", "employee.nationalId");
      return false;
    }
    if (!mobileValid) {
      fail("personal", "شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود", "employee.mobile");
      return false;
    }
    if (!form.jobTitle.trim()) {
      fail("contract", "عنوان سمت سازمانی الزامی است", "employee.jobTitle");
      return false;
    }
    if (!isEdit && !(Number(form.initialDailySalary) > 0)) {
      fail("contract", "دستمزد پایهٔ روزانهٔ حکم اولیه باید بزرگ‌تر از صفر باشد");
      return false;
    }
    if (!isEdit && accountMode === "LINK" && !accountId) {
      fail("access", "یک حساب آزاد انتخاب کنید", "account.userId");
      return false;
    }
    if (!isEdit && accountMode === "CREATE") {
      if (!canCreateAccount) {
        fail("access", "ساخت حساب جدید فقط با نقش مدیر کل سیستم مجاز است", "account.username");
        return false;
      }
      if (!newAccount.username.trim() || /\s/.test(newAccount.username.trim())) {
        fail("access", "نام کاربری را بدون فاصله وارد کنید", "account.username");
        return false;
      }
      if (newAccount.password.length < 8) {
        fail("access", "رمز اولیه باید حداقل ۸ کاراکتر باشد", "account.password");
        return false;
      }
    }
    return true;
  }

  // ── بارگذاری صفحات ──
  async function uploadPagesForDoc(serverDocId: string, pages: LocalPage[], startIndex = 0) {
    let uploaded = 0;
    const updated = [...pages];
    for (let i = 0; i < updated.length; i++) {
      const page = updated[i];
      if (page.serverPage) continue;
      if (!page.file) continue;
      try {
        const res = await uploadEmployeeDocumentPage(serverDocId, page.file, {
          pageNumber: startIndex + i + 1,
          side: page.side,
        });
        updated[i] = {
          id: page.id,
          side: page.side,
          serverPage: res.page,
          previewUrl: page.previewUrl,
        };
        uploaded++;
      } catch (e: any) {
        updated[i] = { ...page, error: e?.message || "بارگذاری ناموفق بود" };
        throw Object.assign(new Error(e?.message || "بارگذاری صفحه ناموفق بود"), {
          pages: updated,
          uploaded,
        });
      }
    }
    return { pages: updated, uploaded };
  }

  async function retryFailedUploads() {
    if (!result) return;
    setUploadingDocs(true);
    let failures = 0;
    const nextDocs = [...docs];
    for (let di = 0; di < nextDocs.length; di++) {
      const doc = nextDocs[di];
      const serverDoc = result.documents.find(
        (d) => d.clientDocId === doc.clientId || d.id === doc.serverId || d.id === doc.clientId,
      );
      const serverId = serverDoc?.id ?? doc.serverId;
      if (!serverId) continue;
      const failedPages = doc.pages.filter((p) => !p.serverPage && p.file);
      if (!failedPages.length) continue;
      try {
        const { pages } = await uploadPagesForDoc(serverId, doc.pages);
        nextDocs[di] = { ...doc, pages, error: undefined };
      } catch (e: any) {
        failures++;
        nextDocs[di] = { ...doc, pages: e.pages ?? doc.pages, error: e.message };
      }
    }
    setDocs(nextDocs);
    setUploadingDocs(false);
    if (failures) {
      toast({ title: "برخی صفحات هنوز بارگذاری نشد", description: "فایل‌ها حفظ شده‌اند؛ دوباره تلاش کنید.", variant: "destructive" });
    } else {
      toast({ title: "همهٔ صفحات بارگذاری شد" });
      queryClient.invalidateQueries({ queryKey: ["employee-documents", result.employee.id] });
    }
  }

  // ── ثبت نهایی ──
  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!validateForm()) throw new Error("__VALIDATION__");

      if (isEdit && editEmployee) {
        await updateEmployee(editEmployee.id, {
          firstName: form.firstName,
          lastName: form.lastName,
          nationalId: form.nationalId,
          birthCertificate: form.birthCertificate,
          fatherName: form.fatherName,
          birthDate: form.birthDate,
          mobile: form.mobile,
          emergencyPhone: form.emergencyPhone,
          bloodType: form.bloodType,
          gender: form.gender as any,
          militaryStatus: form.militaryStatus,
          address: form.address,
          insuranceNumber: form.insuranceNumber,
          bankAccount: form.bankAccount,
          iban: form.iban,
          maritalStatus: form.maritalStatus as any,
          childrenCount: Number(form.childrenCount),
          jobTitle: form.jobTitle,
          departmentId: form.departmentId || null,
          notes: form.notes,
        });

        if (accountMode !== "NONE") {
          const account = await manageEmployeeAccount(editEmployee.id, {
            mode: accountMode,
            userId: accountMode === "LINK" ? accountId : undefined,
            username: accountMode === "CREATE" ? newAccount.username.trim() : undefined,
            password: accountMode === "CREATE" ? newAccount.password : undefined,
            role: accountMode === "CREATE" ? newAccount.role : undefined,
          });
          return {
            employee: { ...editEmployee, ...form } as unknown as EmployeeRow,
            contract: (editEmployee.contracts?.[0] ?? null) as any,
            documents: docs
              .filter((d) => d.serverId)
              .map((d) => ({ ...d, id: d.serverId!, employeeId: editEmployee.id, pages: [] })) as any,
            account,
            idempotentReplay: false,
          } satisfies HrOnboardingResult;
        }

        return {
          employee: { ...editEmployee, ...form } as unknown as EmployeeRow,
          contract: (editEmployee.contracts?.[0] ?? null) as any,
          documents: [],
          account: {
            mode: "NONE" as const,
            linked: !!editEmployee.userId,
            created: false,
            username: editEmployee.user?.username,
          },
          idempotentReplay: false,
        } satisfies HrOnboardingResult;
      }

      const created = await onboardEmployee({
        clientRequestId: clientRequestIdRef.current,
        employee: {
          personnelCode: form.personnelCode.trim(),
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          nationalId: latinDigits(form.nationalId).trim(),
          mobile: latinDigits(form.mobile).trim(),
          jobTitle: form.jobTitle.trim(),
          birthCertificate: form.birthCertificate || undefined,
          fatherName: form.fatherName || undefined,
          birthDate: form.birthDate || undefined,
          emergencyPhone: form.emergencyPhone || undefined,
          bloodType: form.bloodType || undefined,
          gender: form.gender,
          militaryStatus: form.militaryStatus,
          address: form.address || undefined,
          insuranceNumber: form.insuranceNumber || undefined,
          bankAccount: form.bankAccount || undefined,
          iban: form.iban || undefined,
          maritalStatus: form.maritalStatus,
          childrenCount: Number(form.childrenCount) || 0,
          departmentId: form.departmentId || undefined,
          notes: form.notes || undefined,
          hireDate: form.hireDate || undefined,
        },
        contract: {
          initialDailySalary: Number(form.initialDailySalary),
          contractType: form.contractType,
          startDate: form.hireDate || undefined,
        },
        account:
          accountMode === "NONE"
            ? { mode: "NONE" }
            : accountMode === "LINK"
              ? { mode: "LINK", userId: accountId }
              : {
                  mode: "CREATE",
                  username: newAccount.username.trim(),
                  password: newAccount.password,
                  role: newAccount.role,
                },
        documents: docs.map((doc) => ({
          clientDocId: doc.clientId,
          type: doc.type,
          title: doc.title || undefined,
          notes: doc.notes || undefined,
          chequeNumber: doc.chequeNumber || undefined,
          chequeAmount: doc.type === "CHEQUE" ? Number(doc.chequeAmount) : undefined,
          chequeCurrency: doc.type === "CHEQUE" ? doc.chequeCurrency : undefined,
        })),
      });
      return created;
    },
    onSuccess: async (created) => {
      setResult(created);
      setDirty(false);

      // صفحه‌ها بعد از ساخت پرونده/مدرک بارگذاری می‌شوند تا هیچ فایلی قبل از
      // وجود رکورد روی سرور رها نشود. شکست یک صفحه بقیه را از بین نمی‌برد.
      let failedDocs = 0;
      const nextDocs = [...docs];
      for (let i = 0; i < nextDocs.length; i++) {
        const local = nextDocs[i];
        const serverDoc = created.documents.find(
          (d) => d.clientDocId === local.clientId || d.id === local.serverId,
        );
        if (!serverDoc || !local.pages.some((p) => p.file && !p.serverPage)) {
          if (serverDoc) nextDocs[i] = { ...local, serverId: serverDoc.id };
          continue;
        }
        try {
          const { pages } = await uploadPagesForDoc(serverDoc.id, local.pages);
          nextDocs[i] = { ...local, serverId: serverDoc.id, pages };
        } catch (e: any) {
          failedDocs++;
          nextDocs[i] = {
            ...local,
            serverId: serverDoc.id,
            pages: e.pages ?? local.pages,
            error: e.message,
          };
        }
      }
      setDocs(nextDocs);

      if (!isEdit && pendingAvatarFile) {
        try {
          const uploaded = await uploadEmployeeAvatar(created.employee.id, pendingAvatarFile);
          setCurrentAvatarAssetId(uploaded.avatarAssetId);
          setPendingAvatarFile(null);
          setPendingAvatarPreview(null);
          queryClient.invalidateQueries({ queryKey: ["staff-options"] });
          queryClient.invalidateQueries({ queryKey: ["my-profile"] });
        } catch (err: any) {
          toast({
            title: "پرونده ثبت شد ولی عکس پروفایل ذخیره نشد",
            description: err?.message || "می‌توانید از داخل پرونده دوباره عکس را بارگذاری کنید.",
            variant: "destructive",
          });
        }
      }

      queryClient.invalidateQueries({ queryKey: ["hr-available-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["employee", created.employee.id] });
      queryClient.invalidateQueries({ queryKey: ["employee-documents", created.employee.id] });
      queryClient.invalidateQueries({ queryKey: ["employee-workshop", created.employee.id] });
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["contracts"] });
      queryClient.invalidateQueries({ queryKey: ["hr-stats"] });

      if (failedDocs) {
        setSection("documents");
        setError({
          section: "documents",
          message: "پرونده و قرارداد ثبت شد، ولی بارگذاری برخی صفحات ناموفق بود. فایل‌ها حفظ شده‌اند — دوباره تلاش کنید.",
        });
      }
      toast({
        title: isEdit ? "پرونده به‌روزرسانی شد" : "استخدام با موفقیت ثبت شد",
        description: created.account?.created
          ? "پرونده، حکم اولیه و حساب اپ ساخته شد."
          : "پرونده و حکم اولیه در سیستم ثبت شد.",
      });
    },
    onError: (e: any) => {
      if (e?.message === "__VALIDATION__") return;
      const raw = e?.raw ?? {};
      const field = raw.field as string | undefined;
      const sectionKey: Section =
        raw.section === "personal" || raw.section === "contract" || raw.section === "documents" || raw.section === "access"
          ? raw.section
          : field?.startsWith("account")
            ? "access"
            : field?.startsWith("documents")
              ? "documents"
              : field?.startsWith("employee")
                ? "personal"
                : section;
      setError({ section: sectionKey, field, message: e?.message || "خطایی رخ داد" });
      setSection(sectionKey);
      focusField(field);
      toast({
        title: "خطا در ثبت",
        description: e?.message || "اطلاعات فرم و مدارک انتخاب‌شده حفظ شده‌اند.",
        variant: "destructive",
      });
    },
  });

  function submit() {
    setSubmitting(true);
    setShowAllErrors(true);
    submitMutation.mutate(undefined, {
      onSettled: () => setSubmitting(false),
    });
  }

  // ── افزودن مدرک ──
  function openDocEditor() {
    setDocEditor({
      type: "BIRTH_CERTIFICATE",
      title: "",
      notes: "",
      chequeNumber: "",
      chequeAmount: "",
      chequeCurrency: "RIAL",
      pages: [],
    });
    setSection("documents");
  }

  function addFilesToEditor(files: FileList | File[], side?: Side) {
    if (!docEditor) return;
    const accepted: LocalPage[] = [];
    for (const file of Array.from(files)) {
      const mime = file.type || "";
      const ok = /^image\/(jpeg|png|webp)$/i.test(mime) || mime === "application/pdf" || /\.(jpe?g|png|webp|pdf)$/i.test(file.name);
      if (!ok) {
        toast({ title: "فرمت فایل مجاز نیست", description: `${file.name} — فقط JPG، PNG، WebP یا PDF`, variant: "destructive" });
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        toast({ title: "حجم فایل زیاد است", description: `${file.name} بیشتر از ۱۰ مگابایت است`, variant: "destructive" });
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      localUrlsRef.current.push(previewUrl);
      accepted.push({
        id: newId(),
        file,
        previewUrl,
        side: side ?? (docEditor.pages.length === 0 ? "FRONT" : docEditor.pages.length === 1 ? "BACK" : "SINGLE"),
      });
    }
    if (accepted.length) {
      setDocEditor({ ...docEditor, pages: [...docEditor.pages, ...accepted] });
      markDirty();
    }
  }

  function pickFiles(target: { docClientId: string; replacePageId?: string; side?: Side }, mode: "file" | "camera" | "scanner") {
    pendingFileTargetRef.current = target;
    const ref = mode === "camera" ? cameraInputRef : mode === "scanner" ? scannerInputRef : fileInputRef;
    if (ref.current) {
      ref.current.value = "";
      ref.current.click();
    }
  }

  function handlePickedFiles(files: FileList | null) {
    if (!files?.length) return;
    const target = pendingFileTargetRef.current;
    pendingFileTargetRef.current = null;
    if (!target) return;

    if (target.replacePageId) {
      const page = docEditor?.pages.find((p) => p.id === target.replacePageId);
      if (page) {
        const file = files[0];
        const previewUrl = URL.createObjectURL(file);
        localUrlsRef.current.push(previewUrl);
        setDocEditor({
          ...docEditor!,
          pages: docEditor!.pages.map((p) =>
            p.id === target.replacePageId ? { ...p, file, previewUrl, serverPage: undefined, error: undefined } : p,
          ),
        });
        markDirty();
      }
      return;
    }
    addFilesToEditor(files, target.side);
  }

  async function commitDocEditor() {
    if (!docEditor) return;
    if (docEditor.type === "OTHER" && !docEditor.title.trim()) {
      fail("documents", "برای مدرک «سایر» عنوان دلخواه را وارد کنید", "documents.title");
      return;
    }
    if (docEditor.type === "CHEQUE") {
      if (!docEditor.chequeNumber.trim()) {
        fail("documents", "شمارهٔ سفته را وارد کنید", "documents.chequeNumber");
        return;
      }
      if (!(Number(docEditor.chequeAmount) > 0)) {
        fail("documents", "مبلغ سفته را با واحد مشخص وارد کنید", "documents.chequeAmount");
        return;
      }
    }

    const localDoc: LocalDoc = {
      clientId: newId(),
      type: docEditor.type,
      title:
        docEditor.title.trim() ||
        DOC_LABELS[docEditor.type] ||
        "مدرک",
      notes: docEditor.notes,
      chequeNumber: docEditor.chequeNumber,
      chequeAmount: Number(docEditor.chequeAmount) || 0,
      chequeCurrency: docEditor.chequeCurrency,
      pages: docEditor.pages,
    };

    if (!isEdit || !editEmployee) {
      setDocs((prev) => [...prev, localDoc]);
      setDocEditor(null);
      markDirty();
      return;
    }

    // ویرایش: ابتدا رکورد مدرک ساخته می‌شود، بعد صفحه‌ها.
    try {
      const createdDoc = await createEmployeeDocument(editEmployee.id, {
        type: localDoc.type,
        title: localDoc.title,
        notes: localDoc.notes || undefined,
        chequeNumber: localDoc.chequeNumber || undefined,
        chequeAmount: localDoc.type === "CHEQUE" ? localDoc.chequeAmount : undefined,
        chequeCurrency: localDoc.type === "CHEQUE" ? localDoc.chequeCurrency : undefined,
      });
      let pages = localDoc.pages;
      if (pages.length) {
        try {
          const res = await uploadPagesForDoc(createdDoc.id, pages);
          pages = res.pages;
        } catch (e: any) {
          pages = e.pages ?? pages;
          setDocs((prev) => [
            ...prev,
            { ...localDoc, serverId: createdDoc.id, pages, error: e.message },
          ]);
          setDocEditor(null);
          queryClient.invalidateQueries({ queryKey: ["employee-documents", editEmployee.id] });
          fail("documents", "مدرک ساخته شد ولی برخی صفحات بارگذاری نشد — فایل‌ها حفظ شده‌اند؛ دوباره تلاش کنید.");
          return;
        }
      }
      setDocs((prev) => [...prev, { ...localDoc, serverId: createdDoc.id, pages }]);
      setDocEditor(null);
      queryClient.invalidateQueries({ queryKey: ["employee-documents", editEmployee.id] });
      toast({ title: "مدرک به پرونده اضافه شد" });
    } catch (e: any) {
      fail("documents", e?.message || "ثبت مدرک ناموفق بود");
    }
  }

  async function addPagesToExistingDoc(doc: LocalDoc, files: FileList) {
    if (!doc.serverId) return;
    const pages: LocalPage[] = [];
    for (const file of Array.from(files)) {
      if (file.size > 10 * 1024 * 1024) {
        toast({ title: "حجم فایل زیاد است", description: file.name, variant: "destructive" });
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      localUrlsRef.current.push(previewUrl);
      pages.push({ id: newId(), file, previewUrl, side: doc.pages.length === 0 ? "FRONT" : "BACK" });
    }
    if (!pages.length) return;
    const startIndex = doc.pages.filter((p) => p.serverPage).length;
    try {
      const { pages: updated } = await uploadPagesForDoc(doc.serverId, pages, startIndex);
      setDocs((prev) => prev.map((d) => (d.clientId === doc.clientId ? { ...d, pages: [...d.pages, ...updated] } : d)));
      queryClient.invalidateQueries({ queryKey: ["employee-documents", editEmployee?.id] });
    } catch (e: any) {
      setDocs((prev) =>
        prev.map((d) =>
          d.clientId === doc.clientId ? { ...d, pages: [...d.pages, ...(e.pages ?? pages)], error: e.message } : d,
        ),
      );
      fail("documents", e?.message || "بارگذاری صفحه ناموفق بود");
    }
  }

  async function removePage(doc: LocalDoc, page: LocalPage) {
    if (page.serverPage) {
      try {
        await deleteEmployeeDocumentPage(page.serverPage.id);
        queryClient.invalidateQueries({ queryKey: ["employee-documents", editEmployee?.id] });
      } catch (e: any) {
        toast({ title: "حذف صفحه ناموفق بود", description: e?.message, variant: "destructive" });
        return;
      }
    }
    setDocs((prev) =>
      prev.map((d) =>
        d.clientId === doc.clientId
          ? { ...d, pages: d.pages.filter((p) => p.id !== page.id), error: undefined }
          : d,
      ),
    );
    markDirty();
  }

  async function removeDoc(doc: LocalDoc) {
    if (doc.serverId) {
      try {
        await deleteEmployeeDocument(doc.serverId);
        queryClient.invalidateQueries({ queryKey: ["employee-documents", editEmployee?.id] });
      } catch (e: any) {
        toast({ title: "حذف مدرک ناموفق بود", description: e?.message, variant: "destructive" });
        return;
      }
    }
    setDocs((prev) => prev.filter((d) => d.clientId !== doc.clientId));
    markDirty();
  }

  async function openPreview(page: LocalPage, name: string) {
    if (page.file) {
      setPreview({
        url: page.previewUrl || URL.createObjectURL(page.file),
        mime: page.file.type,
        name,
        isPdf: isPdf(page.file.type),
      });
      return;
    }
    if (page.serverPage) {
      try {
        const url = await getHrDocumentBlobUrl(page.serverPage.id, "full");
        setPreview({
          url,
          mime: page.serverPage.asset?.mimeType ?? "",
          name,
          isPdf: isPdf(page.serverPage.asset?.mimeType),
        });
      } catch (e: any) {
        toast({ title: "نمایش فایل ناموفق بود", description: e?.message, variant: "destructive" });
      }
    }
  }

  async function handleAvatarFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const validationError = validateAvatarFile(file);
    if (validationError) {
      toast({ title: "تصویر نامعتبر", description: validationError, variant: "destructive" });
      return;
    }

    if (isEdit && editEmployee) {
      setAvatarBusy(true);
      try {
        const res = await uploadEmployeeAvatar(editEmployee.id, file);
        setCurrentAvatarAssetId(res.avatarAssetId);
        queryClient.invalidateQueries({ queryKey: ["employee", editEmployee.id] });
        queryClient.invalidateQueries({ queryKey: ["employees"] });
        queryClient.invalidateQueries({ queryKey: ["staff-options"] });
        queryClient.invalidateQueries({ queryKey: ["my-profile"] });
        const currentUserId = useAuthStore.getState().user?.id;
        if (editEmployee.userId && currentUserId && editEmployee.userId === currentUserId) {
          useAuthStore.getState().updateUser({ avatarAssetId: res.avatarAssetId });
        }
        toast({ title: "عکس پروفایل پرسنل ثبت شد" });
      } catch (err: any) {
        toast({
          title: "خطا در بارگذاری عکس پروفایل",
          description: err?.message || "آپلود انجام نشد.",
          variant: "destructive",
        });
      } finally {
        setAvatarBusy(false);
      }
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    localUrlsRef.current.push(previewUrl);
    setPendingAvatarFile(file);
    setPendingAvatarPreview(previewUrl);
    markDirty();
  }

  async function handleAvatarRemove() {
    if (isEdit && editEmployee) {
      setAvatarBusy(true);
      try {
        await deleteEmployeeAvatar(editEmployee.id);
        setCurrentAvatarAssetId(null);
        queryClient.invalidateQueries({ queryKey: ["employee", editEmployee.id] });
        queryClient.invalidateQueries({ queryKey: ["employees"] });
        queryClient.invalidateQueries({ queryKey: ["staff-options"] });
        queryClient.invalidateQueries({ queryKey: ["my-profile"] });
        const currentUserId = useAuthStore.getState().user?.id;
        if (editEmployee.userId && currentUserId && editEmployee.userId === currentUserId) {
          useAuthStore.getState().updateUser({ avatarAssetId: null });
        }
        toast({ title: "عکس پروفایل پرسنل حذف شد" });
      } catch (err: any) {
        toast({
          title: "خطا در حذف عکس پروفایل",
          description: err?.message || "حذف انجام نشد.",
          variant: "destructive",
        });
      } finally {
        setAvatarBusy(false);
      }
      return;
    }
    setPendingAvatarFile(null);
    setPendingAvatarPreview(null);
  }

  // ── UI ──
  const title = isEdit ? "ویرایش پروندهٔ پرسنلی" : "استخدام و تشکیل پروندهٔ پرسنلی";
  const sectionBody = (() => {
    if (result) {
      return (
        <SuccessSummary
          result={result}
          docs={docs}
          deliveryDismissed={deliveryDismissed}
          onDismissDelivery={() => setDeliveryDismissed(true)}
          onRetryUploads={retryFailedUploads}
          uploading={uploadingDocs}
          isEdit={isEdit}
          onCopy={(text, label) => {
            navigator.clipboard?.writeText(text);
            toast({ title: `${label} کپی شد` });
          }}
        />
      );
    }

    if (section === "personal") {
      return (
        <div className="space-y-4">
          <SectionHeading
            icon={<User className="size-4" />}
            title="مشخصات فردی"
            hint="اطلاعات هویتی، تماس، بیمه و بانک"
          />
          <div className="rounded-xl border border-border/70 bg-card p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <ProfileAvatar
                  assetId={currentAvatarAssetId}
                  previewUrl={pendingAvatarPreview}
                  name={`${form.firstName} ${form.lastName}`.trim() || "پرسنل"}
                  initials={`${form.firstName.trim().charAt(0)}${form.lastName.trim().charAt(0)}`.trim() || "پ"}
                  variant="full"
                  className="size-16 rounded-2xl border-2 border-primary/20 shadow-xs"
                  fallbackClassName="text-lg font-black"
                />
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-foreground">عکس پروفایل پرسنل</div>
                  <p className="text-[11px] text-muted-foreground">
                    JPG، PNG یا WebP — حداکثر ۵ مگابایت (نمایش در پرونده کارگزینی و چت سازمانی)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleAvatarFileSelect}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={avatarBusy}
                  className="h-8 gap-1.5 text-xs font-bold"
                >
                  {avatarBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}
                  {currentAvatarAssetId || pendingAvatarPreview ? "تغییر عکس" : "انتخاب عکس"}
                </Button>
                {(currentAvatarAssetId || pendingAvatarPreview) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleAvatarRemove}
                    disabled={avatarBusy}
                    className="h-8 gap-1 text-xs font-bold text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="size-3.5" />
                    حذف
                  </Button>
                )}
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-border/70 bg-card p-3.5">
            <div className="mb-2.5 text-xs font-bold text-foreground">هویت</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="کد پرسنلی" required>
                <Input
                  id="personnelCode"
                  value={form.personnelCode}
                  onChange={(e) => setField("personnelCode", e.target.value)}
                  disabled={isEdit}
                  className="h-9 font-mono text-xs font-bold"
                />
              </Field>
              <Field label="نام" required>
                <Input id="firstName" value={form.firstName} onChange={(e) => setField("firstName", e.target.value)} className="h-9 text-xs" />
              </Field>
              <Field label="نام خانوادگی" required>
                <Input id="lastName" value={form.lastName} onChange={(e) => setField("lastName", e.target.value)} className="h-9 text-xs" />
              </Field>
              <Field label="کد ملی (۱۰ رقم)" required>
                <Input
                  id="nationalId"
                  value={form.nationalId}
                  onChange={(e) => setField("nationalId", e.target.value)}
                  placeholder="0012345678"
                  inputMode="numeric"
                  className="h-9 font-mono text-xs font-bold"
                  dir="ltr"
                />
              </Field>
              <Field label="شماره شناسنامه">
                <Input value={form.birthCertificate} onChange={(e) => setField("birthCertificate", e.target.value)} className="h-9 font-mono text-xs" dir="ltr" />
              </Field>
              <Field label="نام پدر">
                <Input value={form.fatherName} onChange={(e) => setField("fatherName", e.target.value)} className="h-9 text-xs" />
              </Field>
              <Field label="تاریخ تولد">
                <JalaliDateInput
                  value={form.birthDate || undefined}
                  onChange={(val) => setField("birthDate", val)}
                  valueFormat="jalali"
                />
              </Field>
              <Field label="جنسیت">
                <select value={form.gender} onChange={(e) => setField("gender", e.target.value)} className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold">
                  <option value="MALE">مرد</option>
                  <option value="FEMALE">زن</option>
                </select>
              </Field>
              <Field label="وضعیت نظام وظیفه">
                <select value={form.militaryStatus} onChange={(e) => setField("militaryStatus", e.target.value)} className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold">
                  <option value="COMPLETED">پایان خدمت</option>
                  <option value="EXEMPT">معافیت</option>
                  <option value="ONGOING">در حال خدمت / معافیت تحصیلی</option>
                  <option value="NOT_APPLICABLE">مشمول نیست</option>
                </select>
              </Field>
              <Field label="گروه خونی">
                <select value={form.bloodType} onChange={(e) => setField("bloodType", e.target.value)} className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold">
                  <option value="">انتخاب نشده</option>
                  {BLOOD_TYPES.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </Field>
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-card p-3.5">
            <div className="mb-2.5 text-xs font-bold text-foreground">تماس و نشانی</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="شماره موبایل" required>
                <Input
                  id="mobile"
                  value={form.mobile}
                  onChange={(e) => setField("mobile", e.target.value)}
                  placeholder="09121234567"
                  inputMode="tel"
                  className="h-9 font-mono text-xs font-bold"
                  dir="ltr"
                />
              </Field>
              <Field label="تلفن اضطراری">
                <Input value={form.emergencyPhone} onChange={(e) => setField("emergencyPhone", e.target.value)} className="h-9 font-mono text-xs" dir="ltr" />
              </Field>
              <Field label="نشانی محل سکونت" className="sm:col-span-2 lg:col-span-1">
                <Input value={form.address} onChange={(e) => setField("address", e.target.value)} placeholder="استان، شهر، خیابان…" className="h-9 text-xs" />
              </Field>
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-card p-3.5">
            <div className="mb-2.5 text-xs font-bold text-foreground">بیمه و بانک</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="شماره بیمهٔ تأمین اجتماعی">
                <Input value={form.insuranceNumber} onChange={(e) => setField("insuranceNumber", e.target.value)} className="h-9 font-mono text-xs" dir="ltr" />
              </Field>
              <Field label="شماره حساب / کارت">
                <Input value={form.bankAccount} onChange={(e) => setField("bankAccount", e.target.value)} className="h-9 font-mono text-xs" dir="ltr" />
              </Field>
              <Field label="شبا (IBAN)">
                <Input value={form.iban} onChange={(e) => setField("iban", e.target.value)} placeholder="IR…" className="h-9 font-mono text-xs font-bold" dir="ltr" />
              </Field>
              <Field label="وضعیت تأهل">
                <select value={form.maritalStatus} onChange={(e) => setField("maritalStatus", e.target.value)} className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold">
                  <option value="SINGLE">مجرد</option>
                  <option value="MARRIED">متأهل</option>
                </select>
              </Field>
            </div>
          </div>

          <Field label="ملاحظات پرونده">
            <Textarea rows={2} value={form.notes} onChange={(e) => setField("notes", e.target.value)} className="resize-none text-xs" placeholder="توضیحات، معرف، سوابق…" />
          </Field>
        </div>
      );
    }

    if (section === "contract") {
      return (
        <div className="space-y-4">
          <SectionHeading
            icon={<BadgeCheck className="size-4" />}
            title="استخدام و قرارداد"
            hint={isEdit ? "مشخصات سازمانی پرونده" : "حکم اولیه در همان تراکنش صادر می‌شود"}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="عنوان سمت سازمانی" required>
              <Input id="jobTitle" value={form.jobTitle} onChange={(e) => setField("jobTitle", e.target.value)} placeholder="اپراتور CNC، حسابدار، نصاب…" className="h-9 text-xs font-bold" />
            </Field>
            <Field label="واحد سازمانی">
              <select value={form.departmentId} onChange={(e) => setField("departmentId", e.target.value)} className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold">
                <option value="">ستاد مرکزی / بدون واحد</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                ))}
              </select>
            </Field>
            <Field label="تاریخ شروع همکاری">
              <JalaliDateInput
                value={form.hireDate}
                onChange={(iso) => setField("hireDate", iso)}
              />
            </Field>
            <Field label="تعداد اولاد مشمول حق اولاد">
              <Input type="number" min="0" value={form.childrenCount} onChange={(e) => setField("childrenCount", Number(e.target.value) || 0)} className="h-9 font-mono text-xs" />
            </Field>
            <Field label="نوع قرارداد">
              <select value={form.contractType} onChange={(e) => setField("contractType", e.target.value)} className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold">
                {activeContractTypes.map((ct) => (
                  <option key={ct.code} value={ct.code}>
                    {ct.label}
                  </option>
                ))}
              </select>
            </Field>
            {!isEdit && (
              <Field label="دستمزد پایهٔ روزانه (ریال)" required>
                <Input
                  type="number"
                  min="0"
                  value={form.initialDailySalary}
                  onChange={(e) => setField("initialDailySalary", Number(e.target.value) || 0)}
                  className="h-9 font-mono text-xs font-bold"
                  dir="ltr"
                />
                <span className="mt-1 block font-mono text-[10px] text-muted-foreground">
                  معادل {money(form.initialDailySalary * 30)} ریال ماهانه (۳۰ روز)
                </span>
              </Field>
            )}
          </div>

          <div className="rounded-xl border border-dashed border-border bg-muted/30 p-3.5 text-[11px] leading-relaxed text-muted-foreground">
            <ShieldCheck className="mb-1 inline size-3.5 text-emerald-600" /> با ثبت نهایی، پروندهٔ کارمند و حکم
            استخدام اولیه (INITIAL) در یک تراکنش ساخته می‌شوند. اگر یکی از مراحل ناموفق باشد، هیچ رکورد نیمه‌کاره‌ای
            باقی نمی‌ماند و می‌توانید همان استخدام را دوباره تکمیل کنید.
          </div>
        </div>
      );
    }

    if (section === "documents") {
      return (
        <div className="space-y-4">
          <SectionHeading
            icon={<ScanLine className="size-4" />}
            title="مدارک و تضمین‌ها"
            hint="هر مدرک می‌تواند چند صفحه یا پشت‌ورو داشته باشد"
            action={
              !docEditor && (
                <Button type="button" size="sm" variant="outline" onClick={openDocEditor} className="h-8 gap-1.5 text-xs font-bold">
                  <FileUp className="size-3.5" /> افزودن مدرک
                </Button>
              )
            }
          />

          <div className="rounded-xl border border-border/70 bg-muted/25 p-3 text-[11px] leading-relaxed text-muted-foreground">
            فایل‌ها خصوصی‌اند و فقط از داخل پرونده با مجوز کارگزینی خوانده می‌شوند. سه راه دارید: انتخاب عکس/PDF،
            عکس با دوربین گوشی یا وب‌کم، و بارگذاری فایل خروجی اسکنر رومیزی. اتصال مستقیم به سخت‌افزار اسکنر در این
            نسخه وجود ندارد؛ فایل اسکن‌شده را از همین‌جا انتخاب کنید.
          </div>

          {docEditor && (
            <div className="space-y-3 rounded-xl border-2 border-primary/30 bg-primary/[0.03] p-3.5">
              <div className="flex items-center justify-between">
                <strong className="text-xs">مدرک جدید</strong>
                <Button type="button" variant="ghost" size="icon" className="size-7" onClick={() => setDocEditor(null)}>
                  <X className="size-3.5" />
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="نوع مدرک">
                  <select
                    value={docEditor.type}
                    onChange={(e) =>
                      setDocEditor({ ...docEditor, type: e.target.value as EmployeeDocumentType })
                    }
                    className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold"
                  >
                    {DOC_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label={docEditor.type === "OTHER" ? "عنوان دلخواه" : "عنوان (اختیاری)"} required={docEditor.type === "OTHER"}>
                  <Input
                    id="doc-title"
                    value={docEditor.title}
                    onChange={(e) => setDocEditor({ ...docEditor, title: e.target.value })}
                    placeholder={DOC_LABELS[docEditor.type]}
                    className="h-9 text-xs"
                  />
                </Field>
                {docEditor.type === "CHEQUE" && (
                  <>
                    <Field label="شمارهٔ سفته" required>
                      <Input
                        id="cheque-number"
                        value={docEditor.chequeNumber}
                        onChange={(e) => setDocEditor({ ...docEditor, chequeNumber: e.target.value })}
                        className="h-9 font-mono text-xs"
                        dir="ltr"
                      />
                    </Field>
                    <Field label="مبلغ سفته" required>
                      <div className="flex gap-1.5">
                        <Input
                          id="cheque-amount"
                          type="number"
                          min="0"
                          value={docEditor.chequeAmount}
                          onChange={(e) => setDocEditor({ ...docEditor, chequeAmount: e.target.value })}
                          className="h-9 flex-1 font-mono text-xs font-bold"
                          dir="ltr"
                        />
                        <select
                          value={docEditor.chequeCurrency}
                          onChange={(e) =>
                            setDocEditor({ ...docEditor, chequeCurrency: e.target.value as "RIAL" | "TOMAN" })
                          }
                          className="h-9 rounded-lg border border-input bg-card px-2 text-xs font-semibold"
                        >
                          <option value="RIAL">ریال</option>
                          <option value="TOMAN">تومان</option>
                        </select>
                      </div>
                      <span className="mt-1 block text-[10px] text-muted-foreground">
                        {formatAmount(Number(docEditor.chequeAmount), docEditor.chequeCurrency)}
                      </span>
                    </Field>
                  </>
                )}
              </div>
              <Field label="توضیح (اختیاری)">
                <Input
                  value={docEditor.notes}
                  onChange={(e) => setDocEditor({ ...docEditor, notes: e.target.value })}
                  className="h-9 text-xs"
                  placeholder="تحویل‌داده‌شده در جلسهٔ استخدام"
                />
              </Field>

              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => pickFiles({ docClientId: "editor" }, "file")}>
                  <Upload className="size-3.5" /> انتخاب عکس یا PDF
                </Button>
                <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => pickFiles({ docClientId: "editor" }, "camera")}>
                  <Camera className="size-3.5" /> عکس با دوربین گوشی
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => setCameraTarget({ docClientId: "editor" })}
                >
                  <Camera className="size-3.5" /> دوربین وب‌کم
                </Button>
                <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => pickFiles({ docClientId: "editor" }, "scanner")}>
                  <ScanLine className="size-3.5" /> فایل اسکنر رومیزی
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground">
                مجاز: JPG، PNG، WebP یا PDF — حداکثر ۱۰ مگابایت برای هر صفحه. اگر دوربین مجوز نداد، انتخاب فایل همیشه کار می‌کند.
              </p>

              {docEditor.pages.length > 0 && (
                <PageGrid
                  pages={docEditor.pages}
                  title={docEditor.title || DOC_LABELS[docEditor.type]}
                  onPreview={(p) => openPreview(p, docEditor.title || DOC_LABELS[docEditor.type])}
                  onReplace={(page) => {
                    const file = document.createElement("input");
                    file.type = "file";
                    file.accept = "image/*,application/pdf";
                    file.onchange = () => {
                      const f = file.files?.[0];
                      if (!f) return;
                      const previewUrl = URL.createObjectURL(f);
                      localUrlsRef.current.push(previewUrl);
                      setDocEditor((prev) =>
                        prev
                          ? { ...prev, pages: prev.pages.map((p) => (p.id === page.id ? { ...p, file: f, previewUrl, side: p.side } : p)) }
                          : prev,
                      );
                    };
                    file.click();
                  }}
                  onRemove={(page) => {
                    setDocEditor((prev) => prev && { ...prev, pages: prev.pages.filter((p) => p.id !== page.id) });
                  }}
                  onSide={(page, side) => {
                    setDocEditor((prev) =>
                      prev ? { ...prev, pages: prev.pages.map((p) => (p.id === page.id ? { ...p, side } : p)) } : prev,
                    );
                  }}
                />
              )}

              <div className="flex justify-end">
                <Button type="button" size="sm" onClick={commitDocEditor} className="h-8 gap-1.5 text-xs font-bold">
                  <CheckCircle2 className="size-3.5" /> افزودن به مدارک
                </Button>
              </div>
            </div>
          )}

          {docs.length === 0 && !docEditor && (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              هنوز مدرکی اضافه نشده است. استخدام بدون مدرک هم مجاز است.
            </div>
          )}

          {docs.map((doc) => (
            <div key={doc.clientId} className="rounded-xl border border-border/70 bg-card p-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    {DOC_TYPES.find((d) => d.value === doc.type)?.icon}
                  </span>
                  <div>
                    <div className="text-xs font-bold">{doc.title}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {DOC_LABELS[doc.type]} · {toFa(doc.pages.length)} صفحه
                      {doc.type === "CHEQUE" && doc.chequeNumber ? ` · شماره ${toFa(doc.chequeNumber)}` : ""}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {doc.serverId && (
                    <label className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[10px] font-bold hover:bg-muted">
                      <Upload className="size-3" /> افزودن صفحه
                      <input
                        type="file"
                        className="hidden"
                        accept="image/*,application/pdf"
                        multiple
                        onChange={(e) => {
                          if (e.target.files) addPagesToExistingDoc(doc, e.target.files);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                  )}
                  <Button type="button" variant="ghost" size="icon" className="size-7 text-destructive" onClick={() => removeDoc(doc)}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
              {doc.type === "CHEQUE" && (
                <div className="mb-2 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-800">
                  مبلغ {formatAmount(doc.chequeAmount, doc.chequeCurrency)} — این سفته فقط به‌عنوان ضمانت استخدام ثبت
                  می‌شود و هیچ بدهی، دریافت مالی یا کسر حقوقی ایجاد نمی‌کند.
                </div>
              )}
              {doc.error && (
                <div className="mb-2 flex items-center gap-1.5 rounded-lg bg-destructive/10 px-2.5 py-1.5 text-[10px] text-destructive">
                  <AlertTriangle className="size-3" /> {doc.error}
                </div>
              )}
              {doc.pages.length ? (
                <PageGrid
                  pages={doc.pages}
                  title={doc.title}
                  onPreview={(p) => openPreview(p, doc.title)}
                  onReplace={(page) => {
                    if (page.serverPage) {
                      const file = document.createElement("input");
                      file.type = "file";
                      file.accept = "image/*,application/pdf";
                      file.onchange = async () => {
                        const f = file.files?.[0];
                        if (!f) return;
                        try {
                          const updated = await replaceEmployeeDocumentPage(page.serverPage!.id, f);
                          setDocs((prev) =>
                            prev.map((d) =>
                              d.clientId === doc.clientId
                                ? { ...d, pages: d.pages.map((p) => (p.id === page.id ? { ...p, serverPage: updated } : p)) }
                                : d,
                            ),
                          );
                          queryClient.invalidateQueries({ queryKey: ["employee-documents", editEmployee?.id] });
                          toast({ title: "صفحه جایگزین شد" });
                        } catch (e: any) {
                          toast({ title: "جایگزینی ناموفق بود", description: e?.message, variant: "destructive" });
                        }
                      };
                      file.click();
                    } else {
                      const file = document.createElement("input");
                      file.type = "file";
                      file.accept = "image/*,application/pdf";
                      file.onchange = () => {
                        const f = file.files?.[0];
                        if (!f) return;
                        const previewUrl = URL.createObjectURL(f);
                        localUrlsRef.current.push(previewUrl);
                        setDocs((prev) =>
                          prev.map((d) =>
                            d.clientId === doc.clientId
                              ? { ...d, pages: d.pages.map((p) => (p.id === page.id ? { ...p, file: f, previewUrl } : p)) }
                              : d,
                          ),
                        );
                        markDirty();
                      };
                      file.click();
                    }
                  }}
                  onRemove={(page) => removePage(doc, page)}
                  onSide={(page, side) =>
                    setDocs((prev) =>
                      prev.map((d) =>
                        d.clientId === doc.clientId
                          ? { ...d, pages: d.pages.map((p) => (p.id === page.id ? { ...p, side } : p)) }
                          : d,
                      ),
                    )
                  }
                />
              ) : (
                <div className="rounded-lg border border-dashed p-3 text-center text-[10px] text-muted-foreground">
                  هنوز صفحه‌ای ندارد — با «افزودن صفحه» عکس یا PDF اضافه کنید.
                </div>
              )}
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <SectionHeading
          icon={<KeyRound className="size-4" />}
          title="دسترسی اپ"
          hint="حساب ورود اپراتور؛ هر حساب فقط به یک پرونده متصل می‌شود"
        />

        {linkedAccount && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
              <ShieldCheck className="size-4" /> حساب متصل فعلی: <span className="font-mono">@{linkedAccount.username}</span>
            </div>
            <span className="text-[10px] text-emerald-700">برای تغییر حساب با مدیر کل تماس بگیرید</span>
          </div>
        )}

        {!linkedAccount && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <ModeCard
              active={accountMode === "NONE"}
              title="فعلاً بدون حساب"
              description="پرونده بدون دسترسی اپ ثبت می‌شود"
              icon={<User className="size-4" />}
              onClick={() => {
                setAccountMode("NONE");
                markDirty();
              }}
            />
            <ModeCard
              active={accountMode === "LINK"}
              title="اتصال حساب موجود"
              description="یک حساب آزاد به این پرونده وصل می‌شود"
              icon={<Users className="size-4" />}
              onClick={() => {
                setAccountMode("LINK");
                markDirty();
              }}
            />
            <ModeCard
              active={accountMode === "CREATE"}
              title="ساخت حساب جدید"
              description={
                canCreateAccount
                  ? "نام کاربری و رمز اولیه همین‌جا تعیین می‌شود"
                  : "فقط مدیر کل سیستم مجاز است"
              }
              icon={<UserPlus className="size-4" />}
              disabled={!canCreateAccount}
              onClick={() => {
                setAccountMode("CREATE");
                markDirty();
              }}
            />
          </div>
        )}

        {!linkedAccount && accountMode === "LINK" && (
          <div className="rounded-xl border border-border/70 bg-card p-3.5">
            <Field label="حساب آزاد (بدون پرونده)">
              <select
                id="account-select"
                value={accountId}
                onChange={(e) => {
                  setAccountId(e.target.value);
                  markDirty();
                }}
                className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold"
              >
                <option value="">انتخاب حساب…</option>
                {accounts.data?.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName ? `${u.fullName} · ` : ""}@{u.username}
                  </option>
                ))}
              </select>
            </Field>
            {accounts.isLoading && <p className="mt-2 text-[10px] text-muted-foreground">در حال دریافت حساب‌های آزاد…</p>}
            {accounts.isError && (
              <button type="button" onClick={() => accounts.refetch()} className="mt-2 text-[10px] font-bold text-destructive">
                دریافت حساب‌ها ناموفق بود · تلاش مجدد
              </button>
            )}
            {accounts.data?.length === 0 && (
              <p className="mt-2 text-[10px] text-muted-foreground">حساب آزادی وجود ندارد. می‌توانید «بدون حساب» را انتخاب کنید.</p>
            )}
          </div>
        )}

        {!linkedAccount && accountMode === "CREATE" && (
          <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3.5">
            {!canCreateAccount && (
              <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 p-2.5 text-[11px] text-amber-800">
                <Lock className="size-3.5" /> ساخت حساب کاربری جدید و تعیین نقش فقط با نقش «مدیر کل» مجاز است.
                می‌توانید یک حساب آزاد را متصل کنید.
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="نام کاربری" required>
                <Input
                  id="account-username"
                  autoComplete="off"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  value={newAccount.username}
                  onChange={(e) => {
                    setNewAccount((p) => ({ ...p, username: e.target.value }));
                    markDirty();
                  }}
                  disabled={!canCreateAccount}
                  className="h-9 font-mono text-xs font-bold"
                  dir="ltr"
                />
              </Field>
              <Field label="رمز اولیه (حداقل ۸ کاراکتر)" required>
                <div className="flex gap-1.5">
                  <Input
                    id="account-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={newAccount.password}
                    onChange={(e) => {
                      setNewAccount((p) => ({ ...p, password: e.target.value }));
                      markDirty();
                    }}
                    disabled={!canCreateAccount}
                    className="h-9 flex-1 font-mono text-xs"
                    dir="ltr"
                  />
                  <Button type="button" variant="outline" size="icon" className="size-9" onClick={() => setShowPassword((s) => !s)} title="نمایش/مخفی">
                    <Eye className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-9"
                    title="تولید رمز تازه"
                    disabled={!canCreateAccount}
                    onClick={() => {
                      setNewAccount((p) => ({ ...p, password: generatePassword() }));
                      markDirty();
                    }}
                  >
                    <RefreshCw className="size-3.5" />
                  </Button>
                </div>
              </Field>
              <Field label="نقش سازمانی">
                <select
                  value={newAccount.role}
                  onChange={(e) => {
                    setNewAccount((p) => ({ ...p, role: e.target.value }));
                    markDirty();
                  }}
                  disabled={!canCreateAccount || allowedRoles.length <= 1}
                  className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs font-semibold"
                >
                  {allowedRoles.map((r) => (
                    <option key={r} value={r}>{ROLE_LABELS[r] || r}</option>
                  ))}
                </select>
              </Field>
            </div>
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              رمز اولیه فقط یک‌بار پس از ثبت موفق نمایش داده می‌شود و در سیستم ذخیره نمی‌شود. تغییر اجباری رمز در
              اولین ورود فعال نیست، پس همین رمز روی اپ اندروید کار می‌کند.
            </p>
          </div>
        )}

        <div className="rounded-xl border border-dashed border-border bg-muted/25 p-3 text-[10px] leading-relaxed text-muted-foreground">
          مجوز شما: {capabilities.isLoading ? "در حال بررسی…" : canCreateAccount ? "مدیر کل — ساخت حساب و تعیین نقش" : "اتصال حساب آزاد؛ ساخت حساب جدید مجاز نیست"}.
          قوانین سرور مرجع هستند و گزینه‌های غیرمجاز در همین پنجره پنهان/غیرفعال می‌شوند.
        </div>
      </div>
    );
  })();

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) requestClose();
        }}
      >
        <DialogContent
          showCloseButton
          className="flex h-[100dvh] w-screen max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 p-0 font-sans sm:h-auto sm:max-h-[92vh] sm:w-[94vw] sm:max-w-[1320px] sm:rounded-2xl sm:border"
          onInteractOutside={(e) => {
            // کلیک بیرون = درخواست بستن؛ محافظ تغییرات ذخیره‌نشده باید اجرا شود.
            e.preventDefault();
            requestClose();
          }}
          onEscapeKeyDown={(e) => {
            e.preventDefault();
            requestClose();
          }}
        >
          <DialogHeader className="shrink-0 space-y-1 border-b border-border/70 bg-card px-4 py-3 pe-12 sm:px-6">
            <DialogTitle className="flex items-center gap-2 text-sm font-bold sm:text-base">
              <UserPlus className="size-5 text-primary" />
              {title}
            </DialogTitle>
            <DialogDescription className="text-[11px] text-muted-foreground">
              {isEdit
                ? `پروندهٔ ${editEmployee?.firstName} ${editEmployee?.lastName} · کد ${editEmployee?.personnelCode}`
                : "مشخصات فردی، قرارداد، مدارک و دسترسی اپ — همه در یک پنجره"}
            </DialogDescription>
          </DialogHeader>

          {/* ناوبری بخش‌ها — همیشه در دسترس، فقط محتوای پایین اسکرول می‌شود */}
          <div className="shrink-0 border-b border-border/60 bg-background/95 px-2 py-2 sm:px-4">
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {sectionItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSection(item.key)}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-colors sm:px-3",
                    section === item.key
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : "border-border/70 bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  <span
                    className={cn(
                      "rounded-md px-1.5 py-0.5 text-[9px] font-bold",
                      section === item.key
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : item.done
                          ? "bg-emerald-500/15 text-emerald-700"
                          : "bg-muted text-muted-foreground",
                    )}
                  >
                    {item.badge}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-6 sm:py-4">
            {error && (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-2.5 text-[11px] text-destructive">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <div className="flex-1">
                  <div className="font-bold">{error.message}</div>
                  <button type="button" className="mt-1 text-[10px] font-bold underline" onClick={() => setError(null)}>
                    بستن پیام
                  </button>
                </div>
              </div>
            )}
            {sectionBody}
          </div>

          <div className="shrink-0 border-t border-border/70 bg-card px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:px-6">
            <div className="flex flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                {result ? (
                  <span className="flex items-center gap-1 font-bold text-emerald-700">
                    <CheckCircle2 className="size-3.5" /> ثبت شد
                  </span>
                ) : (
                  <>
                    <span className={cn("size-2 rounded-full", personalComplete ? "bg-emerald-500" : "bg-amber-500")} />
                    {personalComplete ? "مشخصات فردی کامل است" : "مشخصات فردی ناقص است"}
                    <span className="hidden sm:inline">·</span>
                    <span className="hidden sm:inline">{toFa(docs.length)} مدرک انتخاب شده</span>
                  </>
                )}
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={requestClose}
                  disabled={submitting}
                  className="h-9 flex-1 rounded-lg text-xs sm:flex-none"
                >
                  {result ? "بستن" : "انصراف"}
                </Button>
                {!result && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={submit}
                    disabled={submitting}
                    className="h-9 flex-1 gap-1.5 rounded-lg px-4 text-xs font-bold sm:flex-none"
                  >
                    {submitting ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
                    {submitting ? "در حال ثبت…" : isEdit ? "ذخیرهٔ تغییرات" : "ثبت استخدام"}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ورودی‌های مخفی فایل/دوربین — همیشه در DOM، حتی وقتی دوربین مجوز ندارد */}
      <input
        id="doc-file-input"
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        multiple
        onChange={(e) => handlePickedFiles(e.target.files)}
      />
      <input
        ref={cameraInputRef}
        type="file"
        className="hidden"
        accept="image/*"
        capture="environment"
        onChange={(e) => handlePickedFiles(e.target.files)}
      />
      <input
        ref={scannerInputRef}
        type="file"
        className="hidden"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        multiple
        onChange={(e) => handlePickedFiles(e.target.files)}
      />

      {/* تأیید بستن با تغییرات ذخیره‌نشده */}
      {confirmClose && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" role="alertdialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl border bg-background p-5 shadow-xl">
            <div className="mb-2 flex items-center gap-2 text-sm font-bold">
              <AlertTriangle className="size-4 text-amber-600" /> تغییرات ذخیره‌نشده
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              اطلاعات این فرم و مدارک انتخاب‌شده ذخیره نشده‌اند. اگر ببندید از دست می‌روند.
            </p>
            <div className="mt-4 flex gap-2">
              <Button type="button" variant="outline" size="sm" className="flex-1 text-xs" onClick={() => setConfirmClose(false)}>
                بازگشت به فرم
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="flex-1 text-xs"
                onClick={() => {
                  setConfirmClose(false);
                  setDirty(false);
                  onOpenChange(false);
                }}
              >
                بستن بدون ذخیره
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* پیش‌نمایش بزرگ */}
      {preview && (
        <div className="fixed inset-0 z-[80] flex flex-col bg-black/80 p-3 sm:p-6" role="dialog" aria-modal="true">
          <div className="mb-2 flex items-center justify-between text-white">
            <span className="truncate text-xs font-bold">{preview.name}</span>
            <button type="button" className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20" onClick={() => setPreview(null)}>
              <X className="size-4" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-xl bg-black/40">
            {preview.isPdf ? (
              <iframe src={preview.url} title={preview.name} className="h-full w-full rounded-xl bg-white" />
            ) : (
              <img src={preview.url} alt={preview.name} className="max-h-full max-w-full object-contain" />
            )}
          </div>
        </div>
      )}

      {/* دوربین وب‌کم / گوشی داخل مرورگر */}
      {cameraTarget && (
        <CameraCapture
          onClose={() => setCameraTarget(null)}
          onCapture={(file) => {
            const previewUrl = URL.createObjectURL(file);
            localUrlsRef.current.push(previewUrl);
            if (cameraTarget.docClientId === "editor" && docEditor) {
              setDocEditor((prev) =>
                prev
                  ? {
                      ...prev,
                      pages: [
                        ...prev.pages,
                        {
                          id: newId(),
                          file,
                          previewUrl,
                          side: prev.pages.length === 0 ? "FRONT" : "BACK",
                        },
                      ],
                    }
                  : prev,
              );
              markDirty();
            } else if (cameraTarget.replacePageId && docEditor) {
              setDocEditor((prev) =>
                prev
                  ? {
                      ...prev,
                      pages: prev.pages.map((p) =>
                        p.id === cameraTarget.replacePageId
                          ? { ...p, file, previewUrl, serverPage: undefined }
                          : p,
                      ),
                    }
                  : prev,
              );
              markDirty();
            }
            setCameraTarget(null);
          }}
          onFallback={() => {
            setCameraTarget(null);
            pickFiles({ docClientId: "editor" }, "camera");
          }}
        />
      )}
    </>
  );
}

// ───────────────────────── اجزای کوچک ─────────────────────────

function SectionHeading({
  icon,
  title,
  hint,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">{icon}</span>
        <div>
          <div className="text-sm font-bold">{title}</div>
          {hint && <div className="text-[10px] text-muted-foreground">{hint}</div>}
        </div>
      </div>
      {action}
    </div>
  );
}

function Field({
  label,
  required,
  className,
  children,
}: {
  label: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <label className="mb-1 block text-[11px] font-bold text-foreground">
        {label} {required && <span className="text-destructive">*</span>}
      </label>
      {children}
    </div>
  );
}

function ModeCard({
  active,
  title,
  description,
  icon,
  onClick,
  disabled,
}: {
  active: boolean;
  title: string;
  description: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "rounded-xl border p-3 text-start transition-colors",
        active ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "border-border/70 bg-card hover:bg-muted/50",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <div className="mb-1 flex items-center gap-1.5 text-xs font-bold">
        {icon}
        {title}
        {active && <CheckCircle2 className="ms-auto size-3.5 text-primary" />}
      </div>
      <div className="text-[10px] leading-relaxed text-muted-foreground">{description}</div>
    </button>
  );
}

function PageGrid({
  pages,
  title,
  onPreview,
  onReplace,
  onRemove,
  onSide,
}: {
  pages: LocalPage[];
  title: string;
  onPreview: (page: LocalPage) => void;
  onReplace: (page: LocalPage) => void;
  onRemove: (page: LocalPage) => void;
  onSide: (page: LocalPage, side: Side) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {pages.map((page, index) => {
        const mime = page.file?.type || page.serverPage?.asset?.mimeType || "";
        const pdf = isPdf(mime);
        return (
          <div key={page.id} className="overflow-hidden rounded-lg border border-border/70 bg-background">
            <button
              type="button"
              onClick={() => onPreview(page)}
              className="relative flex h-28 w-full items-center justify-center overflow-hidden bg-muted/30"
              title="بزرگ‌نمایی"
            >
              {page.previewUrl ? (
                pdf ? (
                  <div className="flex flex-col items-center gap-1 text-muted-foreground">
                    <FileText className="size-6" />
                    <span className="text-[10px] font-bold">PDF</span>
                  </div>
                ) : (
                  <img src={page.previewUrl} alt={`${title} صفحه ${index + 1}`} className="h-full w-full object-cover" />
                )
              ) : page.serverPage ? (
                <ServerThumb page={page.serverPage} alt={`${title} صفحه ${index + 1}`} />
              ) : (
                <FileText className="size-5 text-muted-foreground" />
              )}
              {page.uploading && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/40">
                  <Loader2 className="size-5 animate-spin text-white" />
                </span>
              )}
            </button>
            <div className="space-y-1.5 p-1.5">
              <div className="flex items-center justify-between text-[9px] text-muted-foreground">
                <span>صفحه {toFa(index + 1)}</span>
                <select
                  value={page.side}
                  onChange={(e) => onSide(page, e.target.value as Side)}
                  className="rounded border bg-card px-1 py-0.5 text-[9px]"
                >
                  <option value="FRONT">رو</option>
                  <option value="BACK">پشت</option>
                  <option value="SINGLE">تک‌رو</option>
                </select>
              </div>
              {page.error && <div className="text-[9px] font-bold text-destructive">{page.error}</div>}
              <div className="flex items-center justify-between gap-1">
                <button type="button" onClick={() => onPreview(page)} className="rounded p-1 text-muted-foreground hover:bg-muted" title="بزرگ‌نمایی">
                  <Eye className="size-3.5" />
                </button>
                <button type="button" onClick={() => onReplace(page)} className="rounded p-1 text-muted-foreground hover:bg-muted" title="جایگزینی">
                  <RefreshCw className="size-3.5" />
                </button>
                <button type="button" onClick={() => onRemove(page)} className="rounded p-1 text-destructive hover:bg-destructive/10" title="حذف">
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SuccessSummary({
  result,
  docs,
  deliveryDismissed,
  onDismissDelivery,
  onRetryUploads,
  uploading,
  isEdit,
  onCopy,
}: {
  result: HrOnboardingResult;
  docs: LocalDoc[];
  deliveryDismissed: boolean;
  onDismissDelivery: () => void;
  onRetryUploads: () => void;
  uploading: boolean;
  isEdit: boolean;
  onCopy: (text: string, label: string) => void;
}) {
  const uploadedPages = docs.reduce(
    (sum, d) => sum + d.pages.filter((p) => p.serverPage).length,
    0,
  );
  const totalPages = docs.reduce((sum, d) => sum + d.pages.length, 0);
  const failedPages = docs.reduce(
    (sum, d) => sum + d.pages.filter((p) => !p.serverPage && p.file).length,
    0,
  );
  const account = result.account;
  const showDelivery = !!account?.initialPassword && !deliveryDismissed;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-bold text-emerald-800">
          <CheckCircle2 className="size-5" />
          {isEdit ? "تغییرات پرونده ذخیره شد" : "استخدام با موفقیت ثبت شد"}
        </div>
        <div className="grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-2 lg:grid-cols-4">
          <SummaryItem label="پروندهٔ کارمند" value={`${result.employee.firstName} ${result.employee.lastName}`} sub={`کد ${result.employee.personnelCode}`} />
          <SummaryItem label="قرارداد / حکم" value={result.contract?.contractNumber ?? "—"} sub={result.contract?.decreeType ?? ""} />
          <SummaryItem
            label="مدارک"
            value={`${toFa(docs.length)} مدرک`}
            sub={`${toFa(uploadedPages)} از ${toFa(totalPages)} صفحه بارگذاری شد`}
          />
          <SummaryItem
            label="حساب اپ"
            value={account?.username ? `@${account.username}` : "بدون حساب"}
            sub={account?.created ? "حساب تازه ساخته شد" : account?.linked ? "حساب متصل شد" : "بدون اتصال"}
          />
        </div>
      </div>

      {failedPages > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-[11px] text-amber-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-4" />
            {toFa(failedPages)} صفحه بارگذاری نشد. فایل‌ها در همین پنجره حفظ شده‌اند.
          </div>
          <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={onRetryUploads} disabled={uploading}>
            {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            تلاش مجدد بارگذاری
          </Button>
        </div>
      )}

      {showDelivery && (
        <div className="rounded-xl border-2 border-primary/40 bg-primary/5 p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-primary">
              <KeyRound className="size-4" /> تحویل دسترسی اپ
            </div>
            <Button type="button" variant="ghost" size="sm" className="h-7 text-[10px]" onClick={onDismissDelivery}>
              تحویل شد، بستن کارت
            </Button>
          </div>
          <p className="mb-3 text-[10px] leading-relaxed text-muted-foreground">
            این رمز فقط همین یک‌بار نمایش داده می‌شود. آن را به کارمند تحویل دهید؛ بعد از بستن این کارت، رمز
            قابل بازیابی نیست و باید از صفحهٔ کاربران بازنشانی شود.
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <DeliveryRow label="نام کاربری" value={account!.username ?? ""} onCopy={() => onCopy(account!.username ?? "", "نام کاربری")} mono />
            <DeliveryRow label="رمز اولیه" value={account!.initialPassword!} onCopy={() => onCopy(account!.initialPassword!, "رمز اولیه")} mono />
          </div>
          <div className="mt-2 text-[10px] text-muted-foreground">
            نقش: {ROLE_LABELS[account?.role ?? "STAFF"] ?? account?.role} · ورود از همان مسیر اپ اندروید
            (<span className="font-mono" dir="ltr">POST /auth/login</span>)
          </div>
        </div>
      )}

      {!account?.created && account?.username && (
        <div className="rounded-xl border border-border/70 bg-card p-3 text-[11px]">
          حساب متصل: <span className="font-mono font-bold">@{account.username}</span>
          <span className="ms-2 text-[10px] text-muted-foreground">رمز قبلی قابل نمایش یا بازیابی نیست.</span>
        </div>
      )}
    </div>
  );
}

function SummaryItem({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg bg-background/70 p-2">
      <div className="text-[9px] text-muted-foreground">{label}</div>
      <div className="truncate text-xs font-bold">{value}</div>
      {sub && <div className="truncate text-[9px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

function DeliveryRow({ label, value, onCopy, mono }: { label: string; value: string; onCopy: () => void; mono?: boolean }) {
  return (
    <div className="flex items-center gap-1.5 rounded-lg border bg-background p-2">
      <div className="min-w-0 flex-1">
        <div className="text-[9px] text-muted-foreground">{label}</div>
        <div className={cn("truncate text-xs font-bold", mono && "font-mono")} dir="ltr">{value}</div>
      </div>
      <Button type="button" variant="outline" size="icon" className="size-7 shrink-0" onClick={onCopy} title="کپی">
        <Copy className="size-3.5" />
      </Button>
    </div>
  );
}

function CameraCapture({
  onClose,
  onCapture,
  onFallback,
}: {
  onClose: () => void;
  onCapture: (file: File) => void;
  onFallback: () => void;
}) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const [error, setError] = React.useState<string>("");
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("مرورگر از دوربین پشتیبانی نمی‌کند");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setReady(true);
      } catch (e: any) {
        setError(
          e?.name === "NotAllowedError"
            ? "دسترسی به دوربین رد شد. می‌توانید از انتخاب فایل استفاده کنید."
            : "دوربین در دسترس نیست. انتخاب فایل همیشه کار می‌کند.",
        );
      }
    }
    start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function shoot() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg" });
        streamRef.current?.getTracks().forEach((t) => t.stop());
        onCapture(file);
      },
      "image/jpeg",
      0.9,
    );
  }

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-black/90 p-3 sm:p-6" role="dialog" aria-modal="true">
      <div className="mb-2 flex items-center justify-between text-white">
        <span className="text-xs font-bold">عکس با دوربین</span>
        <button type="button" onClick={onClose} className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20">
          <X className="size-4" />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-black">
        {!error && (
          <video ref={videoRef} playsInline muted className="max-h-full max-w-full" />
        )}
        {error && (
          <div className="max-w-sm p-5 text-center text-xs text-white">
            <Camera className="mx-auto mb-2 size-8 opacity-60" />
            <p>{error}</p>
            <Button type="button" size="sm" className="mt-3 h-8 text-xs" onClick={onFallback}>
              انتخاب فایل از دستگاه
            </Button>
          </div>
        )}
      </div>
      {!error && (
        <div className="mt-3 flex items-center justify-center gap-3">
          <Button type="button" size="sm" variant="outline" className="h-9 bg-transparent text-xs text-white" onClick={onFallback}>
            انتخاب فایل
          </Button>
          <Button type="button" size="lg" onClick={shoot} disabled={!ready} className="h-12 gap-2 rounded-full px-6 text-sm font-bold">
            <Camera className="size-5" /> گرفتن عکس
          </Button>
        </div>
      )}
    </div>
  );
}
