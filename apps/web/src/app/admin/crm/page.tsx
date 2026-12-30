"use client";

import { MoneyInput } from "@/components/money-input";
import { phoneKey } from "./sales/metrics";
import { ErrorState } from "@/components/states";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Target,
  Users,
  TrendingUp,
  DollarSign,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  Phone,
  Calendar,
  ArrowRight,
  ArrowLeft,
  MessageSquare,
  ShieldCheck,
  AlertCircle,
  FileText,
  Layers,
  Sparkles,
  Send,
  Eye,
  Check,
  ChevronDown,
  UserCheck,
  Wrench,
  TableProperties,
  LayoutGrid,
  CalendarCheck,
  Percent,
  SlidersHorizontal,
  Flame,
  CheckSquare,
  Square,
  RefreshCw,
  PhoneCall,
  ExternalLink,
  ChevronLeft,
  Briefcase,
  AlertTriangle,
  Archive,
  RotateCcw,
  Save,
  Lock,
  Mic,
  MicOff,
  Upload,
  BarChart3,
  Receipt,
  Loader2,
  Ruler,
  HeartHandshake,
} from "lucide-react";
import { AfterSalesTab } from "./_components/after-sales-tab";
import { ModernOrderWizard } from "@/components/wood/modern-order-wizard";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { PageHeader } from "@/components/page-header";
import { TimeInput } from "@/components/time-input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  apiFetch,
  getCrmLeads,
  getCrmAnalytics,
  voiceParseCrmIntake,
  createCrmLead,
  updateCrmLead,
  archiveCrmLead,
  restoreCrmLead,
  getCrmAssignees,
  updateLeadStage,
  addLeadActivity,
  getCrmTickets,
  replyCrmTicket,
  updateCrmTicket,
  updateCrmTicketStatus,
  searchCustomers,
  createCrmTicket,
  getAfterSalesSummary,
} from "@/lib/api";
import { crmAppointmentLaunchUrl } from "@/lib/appointment-launch";
import { APPOINTMENT_STATUS_COLORS, APPOINTMENT_STATUS_LABELS, type AppointmentStatus } from "@/lib/appointments";
import type {
  CrmLeadRow,
  CrmLeadActivityRow,
  CrmAssigneeRow,
  CrmAnalyticsResult,
  CustomerTicketRow,
  Customer,
} from "@/lib/types";

const STAGES = [
  { key: "LEAD", label: "تماس اولیه و سرنخ", color: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30", dot: "bg-blue-500", defaultProb: 25 },
  { key: "MEASUREMENT", label: "نیاز به اندازه‌گیری در محل (برداشت پلان)", color: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30", dot: "bg-indigo-500", defaultProb: 40 },
  { key: "DESIGN_3D", label: "طراحی ۳D و رندر", color: "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30", dot: "bg-purple-500", defaultProb: 60 },
  { key: "QUOTATION", label: "صدور پیش‌فاکتور", color: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30", dot: "bg-amber-500", defaultProb: 75 },
  { key: "NEGOTIATION", label: "مذاکره و تسویه", color: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/30", dot: "bg-cyan-500", defaultProb: 90 },
  { key: "WON", label: "عقد قرارداد / تولید", color: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30", dot: "bg-emerald-500", defaultProb: 100 },
  { key: "LOST", label: "انصراف / رد شده", color: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30", dot: "bg-rose-500", defaultProb: 0 },
];

/** برچسب و رنگ اولویت پرونده — هم‌راستا با تیکت‌های پشتیبانی. */
const PRIORITIES: Record<string, { label: string; color: string }> = {
  LOW: { label: "کم", color: "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/30" },
  NORMAL: { label: "عادی", color: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30" },
  HIGH: { label: "بالا", color: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30" },
  URGENT: { label: "فوری", color: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30" },
};

/** منبع ورود سرنخ. */
const SOURCES: Record<string, string> = {
  SITE: "وب‌سایت",
  PHONE: "تماس تلفنی",
  VOICE: "ثبت صوتی",
  REFERRAL: "معرفی مشتری",
  REACTIVATION: "احیای مشتری راکد",
  SOCIAL: "شبکه اجتماعی",
  CAMPAIGN: "کمپین تبلیغاتی",
  WALK_IN: "مراجعه حضوری",
  OTHER: "سایر",
};

/** دستهٔ تیکت پشتیبانی. */
const TICKET_CATEGORIES: Record<string, string> = {
  WARRANTY: "گارانتی",
  INSTALLATION: "نصب و راه‌اندازی",
  PRODUCT: "کیفیت محصول",
  BILLING: "مالی و صورتحساب",
  OTHER: "سایر",
};

const TICKET_PRIORITIES: Record<string, string> = {
  LOW: "کم",
  NORMAL: "عادی",
  HIGH: "بالا",
  URGENT: "فوری",
};

/** برچسب فارسی وضعیت تیکت — یک‌جا تا در لیست و جزئیات یکسان بماند. */
const TICKET_STATUS_LABELS: Record<string, string> = {
  OPEN: "جدید / باز",
  IN_PROGRESS: "در دست بررسی",
  WAITING_CUSTOMER: "در انتظار مشتری",
  RESOLVED: "حل‌شده",
  CLOSED: "بسته‌شده",
};

/** ISO میلادی + ساعت محلی → ISO کامل برای فیلدهای DateTime. */
function combineDateAndTime(isoDate: string, time: string): string | null {
  if (!isoDate) return null;
  const safeTime = time && /^\d{2}:\d{2}$/.test(time) ? time : "09:00";
  const date = new Date(`${isoDate}T${safeTime}:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** ISO → مقدار input[type=time] محلی. */
function timeOfIso(iso?: string | null): string {
  if (!iso) return "09:00";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "09:00";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** ISO → «YYYY-MM-DD» محلی برای JalaliDateInput. */
function dateOfIso(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function assigneeName(user?: { fullName?: string | null; username: string } | null): string {
  if (!user) return "بدون مسئول";
  return user.fullName || user.username;
}

export default function CrmPage() {
  const { toast } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();

  // Primary Navigation: Kanban vs Table vs Analytics vs Agenda vs Tickets
  const [estimateUnit, setEstimateUnit] = React.useState<"RIAL" | "TOMAN">("RIAL");
  const [activeTab, setActiveTab] = React.useState<"kanban" | "table" | "analytics" | "agenda" | "tickets" | "after_sales">("kanban");

  // Voice-to-CRM Dialog & Configurable Preferences
  const [voiceModalOpen, setVoiceModalOpen] = React.useState(false);
  const [voiceRolePreset, setVoiceRolePreset] = React.useState<"MANAGER" | "MARKETER" | "SECRETARY">(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("kardo:voice-crm-role");
      if (saved === "MANAGER" || saved === "MARKETER" || saved === "SECRETARY") return saved;
    }
    return "SECRETARY";
  });
  const [voiceDefaultAssignee, setVoiceDefaultAssignee] = React.useState("");
  const [voiceRecording, setVoiceRecording] = React.useState(false);
  const [voiceTranscriptInput, setVoiceTranscriptInput] = React.useState("");
  const [voiceAnalyzing, setVoiceAnalyzing] = React.useState(false);
  const [voiceReviewForm, setVoiceReviewForm] = React.useState({
    title: "",
    contactName: "",
    contactPhone: "",
    stage: "LEAD",
    estimatedValue: 0,
    productType: "",
    notes: "",
    suggestedFollowUpDays: 2,
    assignedUserId: "",
    sourceTranscript: "",
  });
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const audioChunksRef = React.useRef<Blob[]>([]);
  const speechRecRef = React.useRef<any>(null);
  
  // Search & Filter State
  const [searchQuery, setSearchQuery] = React.useState("");
  const [stageFilter, setStageFilter] = React.useState<string>("ALL");
  const [probFilter, setProbFilter] = React.useState<string>("ALL");
  const [staleFilter, setStaleFilter] = React.useState<boolean>(false);
  const [assigneeFilter, setAssigneeFilter] = React.useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = React.useState<string>("ALL");
  const [archivedFilter, setArchivedFilter] = React.useState<"active" | "archived" | "all">("active");

  // Agenda Tasks Local Completion State

  // Lead Modal States
  const [orderLead, setOrderLead] = React.useState<CrmLeadRow | null>(null);
  const [newLeadModalOpen, setNewLeadModalOpen] = React.useState(false);
  const [measurementModalMode, setMeasurementModalMode] = React.useState(false);
  const [selectedLead, setSelectedLead] = React.useState<CrmLeadRow | null>(null);
  const [leadDetailModalOpen, setLeadDetailModalOpen] = React.useState(false);
  const [leadEditOpen, setLeadEditOpen] = React.useState(false);

  // New Lead Form State
  const [leadForm, setLeadForm] = React.useState({
    customerId: "",
    contactName: "",
    contactPhone: "",
    title: "",
    notes: "",
    stage: "LEAD",
    estimatedValue: 1500000000,
    probability: 40,
    source: "",
    priority: "NORMAL",
    assignedUserId: "",
    nextFollowUpDate: "",
    nextFollowUpTime: "09:00",
    expectedCloseDate: "",
  });

  // Edit Lead Form State (ویرایش پروندهٔ موجود)
  const [leadEditForm, setLeadEditForm] = React.useState({
    title: "",
    contactName: "",
    contactPhone: "",
    notes: "",
    stage: "LEAD",
    estimatedValue: 0,
    probability: 50,
    source: "",
    priority: "NORMAL",
    assignedUserId: "",
    nextFollowUpDate: "",
    nextFollowUpTime: "09:00",
    expectedCloseDate: "",
    lostReason: "",
  });
  const [editEstimateUnit, setEditEstimateUnit] = React.useState<"RIAL" | "TOMAN">("RIAL");

  // Activity Form State (inside Lead Detail)
  const [activityForm, setActivityForm] = React.useState<{
    activityType: 'CALL' | 'MEETING' | 'MEASUREMENT_VISIT' | 'NOTE' | 'STATUS_CHANGE';
    title: string;
    description: string;
  }>({
    activityType: "CALL",
    title: "تماس تلفنی با کارفرما",
    description: "",
  });

  // Ticket Modal / Detail States
  const [selectedTicket, setSelectedTicket] = React.useState<CustomerTicketRow | null>(null);
  const [ticketReplyMessage, setTicketReplyMessage] = React.useState("");
  const [ticketReplyInternal, setTicketReplyInternal] = React.useState(false);
  const [ticketEdit, setTicketEdit] = React.useState({ priority: "NORMAL", category: "", assignedUserId: "" });
  const [newTicketModalOpen, setNewTicketModalOpen] = React.useState(false);
  const [ticketForm, setTicketForm] = React.useState({
    customerId: "",
    subject: "",
    priority: "NORMAL",
    category: "",
    assignedUserId: "",
    warrantyCovered: true,
    message: "",
  });

  // Queries
  const {
    data: leads = [],
    isLoading: isLoadingLeads,
    isError: isErrorLeads,
    error: leadsError,
    refetch: refetchLeads,
  } = useQuery({
    queryKey: ["crm-leads", searchQuery, archivedFilter],
    queryFn: () =>
      getCrmLeads({
        search: searchQuery,
        includeArchived: archivedFilter !== "active",
      }),
  });

  const {
    data: tickets = [],
    isLoading: isLoadingTickets,
    isError: isErrorTickets,
    error: ticketsError,
    refetch: refetchTickets,
  } = useQuery({
    queryKey: ["crm-tickets"],
    queryFn: () => getCrmTickets(),
  });

  const [customerTerm, setCustomerTerm] = React.useState("");
  const deferredCustomerTerm = React.useDeferredValue(customerTerm.trim());
  const { data: customers = [] } = useQuery({
    queryKey: ["customers-list-crm", deferredCustomerTerm],
    queryFn: () => searchCustomers(deferredCustomerTerm, 30),
  });

  const { data: assignees = [] } = useQuery<CrmAssigneeRow[]>({
    queryKey: ["crm-assignees"],
    queryFn: () => getCrmAssignees(),
  });

  const { data: afterSalesSummary } = useQuery({
    queryKey: ["crm-after-sales-summary"],
    queryFn: getAfterSalesSummary,
  });
  const afterSalesOpenCount =
    (afterSalesSummary?.pendingInstallScheduling ?? 0) +
    (afterSalesSummary?.pendingSatisfaction ?? 0) +
    (afterSalesSummary?.pendingReactivation ?? 0);

  const leadDetailQuery = useQuery<CrmLeadRow>({
    queryKey: ["crm-lead-detail", selectedLead?.id],
    queryFn: () => apiFetch<CrmLeadRow>(`/crm/leads/${encodeURIComponent(selectedLead!.id)}`),
    enabled: leadDetailModalOpen && !!selectedLead?.id,
  });
  const activeLead = leadDetailQuery.data ?? selectedLead;

  const handledLeadIdParam = React.useRef(false);
  React.useEffect(() => {
    if (handledLeadIdParam.current || typeof window === "undefined") return;
    const leadId = new URLSearchParams(window.location.search).get("leadId");
    if (!leadId) return;
    const fromList = leads.find((l) => l.id === leadId);
    if (fromList) {
      handledLeadIdParam.current = true;
      setSelectedLead(fromList);
      setLeadDetailModalOpen(true);
      return;
    }
    if (!isLoadingLeads) {
      handledLeadIdParam.current = true;
      apiFetch<CrmLeadRow>(`/crm/leads/${encodeURIComponent(leadId)}`)
        .then((row) => {
          setSelectedLead(row);
          setLeadDetailModalOpen(true);
        })
        .catch(() => {});
    }
  }, [leads, isLoadingLeads]);

  const { data: analyticsData } = useQuery<
    CrmAnalyticsResult & {
      followUpsDueToday?: number;
      followUpsOverdue?: number;
      followUpsDueCount?: number;
      byStage: Array<{
        stage: string;
        count: number;
        totalValue: number;
        weightedValue: number;
        conversionRatePercent?: number;
      }>;
    }
  >({
    queryKey: ["crm-analytics"],
    queryFn: () => getCrmAnalytics() as Promise<any>,
  });

  const changeVoiceRolePreset = (role: "MANAGER" | "MARKETER" | "SECRETARY") => {
    setVoiceRolePreset(role);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("kardo:voice-crm-role", role);
    }
  };

  const applyVoiceExtracted = (res: Awaited<ReturnType<typeof voiceParseCrmIntake>>) => {
    if (res.transcript) {
      setVoiceTranscriptInput(res.transcript);
    }
    const defaultStage =
      res.extracted.stage && res.extracted.stage !== "LEAD"
        ? res.extracted.stage
        : voiceRolePreset === "MARKETER"
        ? "MEASUREMENT"
        : "LEAD";
    setVoiceReviewForm({
      title: res.extracted.title || "",
      contactName: res.extracted.contactName || "",
      contactPhone: res.extracted.contactPhone || "",
      stage: defaultStage,
      estimatedValue: res.extracted.estimatedValue || 0,
      productType: res.extracted.productType || "",
      notes: res.extracted.notes || res.transcript || "",
      suggestedFollowUpDays: res.extracted.suggestedFollowUpDays ?? 2,
      assignedUserId: voiceDefaultAssignee || "",
      sourceTranscript: res.transcript || voiceTranscriptInput,
    });
  };

  const handleAnalyzeVoiceInput = async (blobOrText?: Blob | string) => {
    const payload = blobOrText ?? voiceTranscriptInput.trim();
    if (!payload) {
      toast({
        variant: "destructive",
        title: "متن یا فایل صوتی وارد نشده است",
        description: "ابتدا صدا ضبط کنید یا متن تماس/مذاکره را بنویسید.",
      });
      return;
    }
    setVoiceAnalyzing(true);
    try {
      const res = await voiceParseCrmIntake(payload);
      applyVoiceExtracted(res);
      toast({
        title: "تحلیل صوتی انجام شد",
        description: "فیلدهای استخراج‌شده را بررسی و در صورت نیاز اصلاح کنید.",
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطا در تحلیل صوتی",
        description: err?.message || "استخراج اطلاعات با خطا مواجه شد.",
      });
    } finally {
      setVoiceAnalyzing(false);
    }
  };

  const startVoiceRecording = async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      toast({
        variant: "destructive",
        title: "ضبط صدا پشتیبانی نمی‌شود",
        description: "مرورگر اجازه دسترسی به میکروفون ندارد؛ می‌توانید متن را تایپ یا فایل صوتی بارگذاری کنید.",
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const audioBlob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (voiceTranscriptInput.trim()) {
          await handleAnalyzeVoiceInput(voiceTranscriptInput.trim());
        } else if (audioBlob.size > 0) {
          await handleAnalyzeVoiceInput(audioBlob);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setVoiceRecording(true);

      // تشخیص گفتار زنده مرورگر (در صورت پشتیبانی) به‌عنوان کمک‌کار فارسی
      const SpeechRecognitionCtor =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognitionCtor) {
        try {
          const rec = new SpeechRecognitionCtor();
          rec.lang = "fa-IR";
          rec.continuous = true;
          rec.interimResults = true;
          rec.onresult = (event: any) => {
            let full = "";
            for (let i = 0; i < event.results.length; i += 1) {
              full += event.results[i][0].transcript + " ";
            }
            if (full.trim()) setVoiceTranscriptInput(full.trim());
          };
          rec.onerror = () => {};
          rec.start();
          speechRecRef.current = rec;
        } catch {}
      }
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "عدم دسترسی به میکروفون",
        description: err?.message || "دسترسی میکروفون را بررسی کنید.",
      });
    }
  };

  const stopVoiceRecording = () => {
    setVoiceRecording(false);
    try {
      speechRecRef.current?.stop();
    } catch {}
    speechRecRef.current = null;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const createVoiceLeadMutation = useMutation({
    mutationFn: async () => {
      const days = Math.max(0, Number(voiceReviewForm.suggestedFollowUpDays || 0));
      const nextFollowUp = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
      const stageMeta = STAGES.find((s) => s.key === voiceReviewForm.stage);
      const notesWithProduct = voiceReviewForm.productType
        ? `[نوع سفارش: ${voiceReviewForm.productType}] ${voiceReviewForm.notes}`.trim()
        : voiceReviewForm.notes;
      return apiFetch<CrmLeadRow>("/crm/leads", {
        method: "POST",
        body: {
          title: voiceReviewForm.title.trim(),
          contactName: voiceReviewForm.contactName.trim() || "مشتری صوتی",
          contactPhone: voiceReviewForm.contactPhone.trim() || "نامشخص",
          stage: voiceReviewForm.stage,
          estimatedValue: Number(voiceReviewForm.estimatedValue || 0),
          probability: stageMeta?.defaultProb ?? 40,
          notes: notesWithProduct || undefined,
          source: "VOICE",
          sourceTranscript: voiceReviewForm.sourceTranscript || voiceTranscriptInput || undefined,
          assignedUserId: voiceReviewForm.assignedUserId || undefined,
          nextFollowUp,
        },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crm-leads"] });
      queryClient.invalidateQueries({ queryKey: ["crm-analytics"] });
      setVoiceModalOpen(false);
      setVoiceTranscriptInput("");
      setVoiceReviewForm({
        title: "",
        contactName: "",
        contactPhone: "",
        stage: "LEAD",
        estimatedValue: 0,
        productType: "",
        notes: "",
        suggestedFollowUpDays: 2,
        assignedUserId: "",
        sourceTranscript: "",
      });
      toast({
        title: "فرصت فروش صوتی ثبت شد",
        description: "سرنخ جدید همراه با متن رونویسی صوتی در پایپ‌لاین ذخیره گردید.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ثبت فرصت صوتی",
        description: err?.message || "ثبت ناموفق بود.",
      });
    },
  });

  // Mutations
  const createLeadMutation = useMutation({
    mutationFn: async () => {
      return createCrmLead({
        customerId: leadForm.customerId || undefined,
        contactName: leadForm.contactName,
        contactPhone: leadForm.contactPhone,
        title: leadForm.title,
        notes: leadForm.notes,
        stage: leadForm.stage,
        estimatedBudget: Number(leadForm.estimatedValue),
        winProbability: Number(leadForm.probability),
        source: leadForm.source || undefined,
        priority: leadForm.priority,
        assignedUserId: leadForm.assignedUserId || undefined,
        nextFollowUp:
          combineDateAndTime(leadForm.nextFollowUpDate, leadForm.nextFollowUpTime) ??
          undefined,
        expectedCloseDate: leadForm.expectedCloseDate || undefined,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crm-leads"] });
      queryClient.invalidateQueries({ queryKey: ["crm-analytics"] });
      setNewLeadModalOpen(false);
      setMeasurementModalMode(false);
      setLeadForm({
        customerId: "",
        contactName: "",
        contactPhone: "",
        title: "",
        notes: "",
        stage: "LEAD",
        estimatedValue: 1500000000,
        probability: 40,
        source: "",
        priority: "NORMAL",
        assignedUserId: "",
        nextFollowUpDate: "",
        nextFollowUpTime: "09:00",
        expectedCloseDate: "",
      });
      toast({
        title: "فرصت فروش با موفقیت ایجاد شد",
        description: "پرونده لید در پایپ‌لاین فروش قرار گرفت.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ثبت فرصت فروش",
        description: err.message,
      });
    },
  });

  /** فرم ویرایش را با مقادیر فعلی پرونده همگام می‌کند. */
  const openLeadEdit = (lead: CrmLeadRow) => {
    setLeadEditForm({
      title: lead.title,
      contactName: lead.contactName,
      contactPhone: lead.contactPhone,
      notes: lead.notes || "",
      stage: lead.stage,
      estimatedValue: lead.estimatedValue || 0,
      probability: lead.probability ?? 50,
      source: lead.source || "",
      priority: lead.priority || "NORMAL",
      assignedUserId: lead.assignedUserId || "",
      nextFollowUpDate: dateOfIso(lead.nextFollowUp),
      nextFollowUpTime: timeOfIso(lead.nextFollowUp),
      expectedCloseDate: dateOfIso(lead.expectedCloseDate),
      lostReason: lead.lostReason || "",
    });
    setEditEstimateUnit("RIAL");
    setLeadEditOpen(true);
  };

  const updateLeadMutation = useMutation({
    mutationFn: async () => {
      if (!selectedLead) throw new Error("پرونده‌ای انتخاب نشده است");
      const nextFollowUp = leadEditForm.nextFollowUpDate
        ? combineDateAndTime(leadEditForm.nextFollowUpDate, leadEditForm.nextFollowUpTime)
        : null;
      return updateCrmLead(selectedLead.id, {
        title: leadEditForm.title,
        contactName: leadEditForm.contactName,
        contactPhone: leadEditForm.contactPhone,
        notes: leadEditForm.notes,
        stage: leadEditForm.stage,
        estimatedBudget: Number(leadEditForm.estimatedValue),
        winProbability: Number(leadEditForm.probability),
        source: leadEditForm.source || null,
        priority: leadEditForm.priority,
        assignedUserId: leadEditForm.assignedUserId || null,
        nextFollowUp,
        expectedCloseDate: leadEditForm.expectedCloseDate || null,
        lostReason:
          leadEditForm.stage === "LOST" ? leadEditForm.lostReason || null : null,
      });
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["crm-leads"] });
      queryClient.invalidateQueries({ queryKey: ["crm-analytics"] });
      setSelectedLead(updated);
      setLeadEditOpen(false);
      toast({
        title: "پرونده به‌روزرسانی شد",
        description: "تغییرات و تاریخچهٔ پیگیری ثبت گردید.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ویرایش پرونده",
        description: err.message,
      });
    },
  });

  const archiveLeadMutation = useMutation({
    mutationFn: async (lead: CrmLeadRow) => archiveCrmLead(lead.id),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["crm-leads"] });
      queryClient.invalidateQueries({ queryKey: ["crm-analytics"] });
      setSelectedLead(updated);
      setLeadDetailModalOpen(false);
      toast({
        title: "پرونده بایگانی شد",
        description: "سوابق حفظ شد و از پایپ‌لاین فعال خارج گردید.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در بایگانی",
        description: err.message,
      });
    },
  });

  const restoreLeadMutation = useMutation({
    mutationFn: async (lead: CrmLeadRow) => restoreCrmLead(lead.id),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["crm-leads"] });
      queryClient.invalidateQueries({ queryKey: ["crm-analytics"] });
      setSelectedLead(updated);
      setLeadDetailModalOpen(false);
      toast({
        title: "پرونده بازگردانی شد",
        description: "پرونده دوباره به پایپ‌لاین فعال اضافه شد.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در بازگردانی",
        description: err.message,
      });
    },
  });

  const updateTicketMutation = useMutation({
    mutationFn: async () => {
      if (!selectedTicket) throw new Error("تیکتی انتخاب نشده است");
      return updateCrmTicket(selectedTicket.id, {
        priority: ticketEdit.priority,
        category: ticketEdit.category || null,
        assignedUserId: ticketEdit.assignedUserId || null,
      });
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["crm-tickets"] });
      setSelectedTicket(updated);
      toast({
        title: "مشخصات تیکت به‌روزرسانی شد",
        description: "اولویت، دسته و مسئول رسیدگی ثبت گردید.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ویرایش تیکت",
        description: err.message,
      });
    },
  });

  /** با انتخاب تیکت، فرم ویرایش آن هم همگام می‌شود. */
  const selectTicket = (ticket: CustomerTicketRow) => {
    setSelectedTicket(ticket);
    setTicketEdit({
      priority: ticket.priority || "NORMAL",
      category: ticket.category || "",
      assignedUserId: ticket.assignedUserId || "",
    });
  };

  const updateStageMutation = useMutation({
    mutationFn: async ({ id, stage }: { id: string; stage: string }) => {
      return updateLeadStage(id, stage);
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["crm-leads"] });
      queryClient.invalidateQueries({ queryKey: ["crm-analytics"] });
      queryClient.invalidateQueries({ queryKey: ["crm-lead-detail", updated.id] });
      if (selectedLead && selectedLead.id === updated.id) {
        setSelectedLead(updated);
      }
      toast({
        title: "مرحله فروش تغییر یافت",
        description: `فرصت به مرحله «${STAGES.find((s) => s.key === updated.stage)?.label || updated.stage}» منتقل شد.`,
      });
    },
  });

  const advanceToNextStage = (lead: CrmLeadRow, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const currentIndex = STAGES.findIndex((s) => s.key === lead.stage);
    if (currentIndex >= 0 && currentIndex < STAGES.length - 2) { // up to WON
      const nextStage = STAGES[currentIndex + 1].key;
      updateStageMutation.mutate({ id: lead.id, stage: nextStage });
    }
  };

  const addActivityMutation = useMutation({
    mutationFn: async () => {
      if (!selectedLead) throw new Error("لیدی انتخاب نشده است");
      return addLeadActivity(selectedLead.id, {
        type: activityForm.activityType,
        description: `${activityForm.title} - ${activityForm.description}`,
        completedAt: new Date().toISOString(),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crm-leads"] });
      queryClient.invalidateQueries({ queryKey: ["crm-lead-detail"] });
      setActivityForm({ activityType: "CALL", title: "تماس تلفنی با کارفرما", description: "" });
      toast({
        title: "پیگیری با موفقیت ثبت شد",
        description: "شرح ارتباط در تاریخچه فرصت فروش افزوده شد.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ثبت فعالیت",
        description: err.message,
      });
    },
  });

  const replyTicketMutation = useMutation({
    mutationFn: async () => {
      if (!selectedTicket) throw new Error("تیکتی انتخاب نشده است");
      return replyCrmTicket(selectedTicket.id, {
        message: ticketReplyMessage,
        senderType: "STAFF",
        senderName: "کارشناس پشتیبانی کاردو",
        isInternal: ticketReplyInternal,
      });
    },
    onSuccess: (msg) => {
      queryClient.invalidateQueries({ queryKey: ["crm-tickets"] });
      setSelectedTicket((prev) =>
        prev && prev.id === msg.ticketId ? { ...prev, status: msg.isInternal ? prev.status : "WAITING_CUSTOMER", messages: [...(prev.messages || []), msg] } : prev,
      );
      setTicketReplyMessage("");
      toast({
        title: ticketReplyInternal ? "یادداشت داخلی ثبت شد" : "پاسخ ارسال شد",
        description: ticketReplyInternal
          ? "این یادداشت فقط برای کارشناسان نمایش داده می‌شود."
          : "پاسخ کارشناس برای مشتری در پنل سلف‌سرویس ثبت گردید.",
      });
      setTicketReplyInternal(false);
    },
  });

  const updateTicketStatusMutation = useMutation({
    mutationFn: async ({ status }: { status: string }) => {
      if (!selectedTicket) throw new Error("تیکتی انتخاب نشده است");
      return updateCrmTicketStatus(selectedTicket.id, { status });
    },
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["crm-tickets"] });
      setSelectedTicket(updated);
      toast({
        title: "وضعیت تیکت تغییر یافت",
        description: `وضعیت به «${updated.status}» بروزرسانی شد.`,
      });
    },
  });

  const createTicketMutation = useMutation({
    mutationFn: async () => {
      return createCrmTicket({
        customerId: ticketForm.customerId,
        subject: ticketForm.subject,
        priority: ticketForm.priority,
        category: ticketForm.category || undefined,
        assignedUserId: ticketForm.assignedUserId || undefined,
        warrantyCovered: ticketForm.warrantyCovered,
        message: ticketForm.message,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["crm-tickets"] });
      setNewTicketModalOpen(false);
      setTicketForm({
        customerId: "",
        subject: "",
        priority: "NORMAL",
        category: "",
        assignedUserId: "",
        warrantyCovered: true,
        message: "",
      });
      toast({
        title: "تیکت پشتیبانی ایجاد شد",
        description: "تیکت جدید با موفقیت ثبت گردید.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "خطا در ثبت تیکت",
        description: err.message,
      });
    },
  });

  // Calculate World-Class CRM KPIs & Weighted Forecast
  const totalGrossPipelineValue = leads
    .filter((l) => l.stage !== "LOST")
    .reduce((acc, lead) => acc + (lead.estimatedValue || 0), 0);

  // Weighted Revenue Forecast = Sum(Value * Probability / 100) (HubSpot & Salesforce style)
  const weightedForecastRevenue = leads
    .filter((l) => l.stage !== "LOST")
    .reduce((acc, lead) => {
      const prob = lead.probability !== undefined ? lead.probability : 50;
      return acc + ((lead.estimatedValue || 0) * prob) / 100;
    }, 0);

  const wonLeads = leads.filter((l) => l.stage === "WON");
  const closedLeads = leads.filter((l) => l.stage === "WON" || l.stage === "LOST");
  const winRate = closedLeads.length > 0 ? Math.round((wonLeads.length / closedLeads.length) * 100) : 80;

  // Stale Leads (no activity or high value in negotiation/quotation)
  const staleLeadsCount = leads.filter((l) => l.stage !== "WON" && l.stage !== "LOST" && (l.probability || 0) >= 50).length;

  const openTickets = tickets.filter((t) => t.status === "OPEN" || t.status === "IN_PROGRESS").length;
  const measurementLeadsCount = leads.filter(
    (l) => !l.archivedAt && l.stage === "MEASUREMENT",
  ).length;

  // Filtered Leads
  const searchTerm = searchQuery.trim().toLowerCase();
  const filteredLeads = leads.filter((lead) => {
    // بایگانی: «فعال» فقط پرونده‌های بایگانی‌نشده را نشان می‌دهد.
    if (archivedFilter === "active" && lead.archivedAt) return false;
    if (archivedFilter === "archived" && !lead.archivedAt) return false;

    if (searchTerm) {
      const haystack = [
        lead.title,
        lead.contactName,
        lead.contactPhone,
        lead.notes,
        lead.lostReason,
        lead.customer?.firstName,
        lead.customer?.lastName,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(searchTerm)) return false;
    }
    // Stage Filter
    if (stageFilter !== "ALL" && lead.stage !== stageFilter) return false;
    // Probability Filter
    if (probFilter === "HIGH" && (lead.probability || 0) < 70) return false;
    if (probFilter === "MED" && ((lead.probability || 0) < 40 || (lead.probability || 0) >= 70)) return false;
    if (probFilter === "LOW" && (lead.probability || 0) >= 40) return false;
    // Stale Filter
    if (staleFilter && (lead.stage === "WON" || lead.stage === "LOST")) return false;
    // Owner Filter
    if (assigneeFilter !== "ALL" && lead.assignedUserId !== assigneeFilter) return false;
    // Priority Filter
    if (priorityFilter !== "ALL" && (lead.priority || "NORMAL") !== priorityFilter) return false;
    return true;
  });

  // برنامهٔ کاری: پرونده‌های دارای پیگیری نزدیک‌تر، بالاتر می‌آیند.
  const [leadPage, setLeadPage] = React.useState(0);
  const [ticketPage, setTicketPage] = React.useState(0);
  const pageSize = 25;
  const pageIndex = (page: number, count: number) => Math.max(0, Math.min(page, Math.ceil(count / pageSize) - 1));
  const leadOffset = pageIndex(leadPage, filteredLeads.length) * pageSize;
  const ticketOffset = pageIndex(ticketPage, tickets.length) * pageSize;
  function pagination(count: number, offset: number, select: (index: number) => void) {
    if (count <= pageSize) return null;
    const index = offset / pageSize;
    return (
      <nav aria-label="صفحه‌بندی" className="flex items-center justify-center gap-3 p-3 text-xs">
        <button disabled={!index} onClick={() => select(index - 1)} className="rounded border p-2 disabled:opacity-40">قبلی</button>
        <span>{(index + 1).toLocaleString("fa-IR")} از {Math.ceil(count / pageSize).toLocaleString("fa-IR")}</span>
        <button disabled={offset + pageSize >= count} onClick={() => select(index + 1)} className="rounded border p-2 disabled:opacity-40">بعدی</button>
      </nav>
    );
  }
  const agendaAction = useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) => addLeadActivity(id, {
      type: done ? "AGENDA_DONE" : "AGENDA_REOPEN", description: done ? "انجام پیگیری روزانه" : "بازگشایی پیگیری روزانه",
    }),
    onSuccess: async (_, { id }) => {
      await Promise.all(["crm-leads", "crm-analytics"].map(key => queryClient.invalidateQueries({ queryKey: [key] })));
      queryClient.invalidateQueries({ queryKey: ["crm-lead-detail", id] });
    },
    onError: () => toast({ variant: "destructive", title: "ثبت پیگیری انجام نشد" }),
  });
  const agendaLeads = leads.filter(l => !l.archivedAt && l.stage !== "WON" && l.stage !== "LOST").sort((a, b) => {
    const at = a.nextFollowUp ? new Date(a.nextFollowUp).getTime() : Number.MAX_SAFE_INTEGER;
    const bt = b.nextFollowUp ? new Date(b.nextFollowUp).getTime() : Number.MAX_SAFE_INTEGER;
    return at - bt;
  });

  return (
    <div className="space-y-5 bg-background text-foreground" dir="rtl">
      <PageHeader
        title="فرصت‌های فروش و پیگیری مشتریان"
        description="پیش‌بینی درآمد وزنی، مدیریت مراحل اندازه‌گیری، طراحی سه‌بعدی، قرارداد و گارانتی پروژه‌های چوب و کابینت"
        icon={Target}
        badge={
          <span className="rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary">
            پایپ‌لاین پروژه‌ها
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a href="/admin/crm/sales" className="rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground">میز فروش و وظایف</a>
            <button
              type="button"
              onClick={() => {
                setMeasurementModalMode(true);
                setLeadForm((prev) => ({
                  ...prev,
                  stage: "MEASUREMENT",
                  probability: 40,
                  title: prev.title || "درخواست اندازه‌گیری در محل",
                }));
                setNewLeadModalOpen(true);
              }}
              className="flex h-8 items-center gap-1.5 rounded-[10px] border border-amber-500/30 bg-amber-500/12 px-3 text-xs font-bold text-amber-800 transition-colors hover:bg-amber-500/20 dark:text-amber-300 cursor-pointer"
            >
              <Ruler className="size-3.5" />
              اندازه‌گیری در محل
            </button>
            <button
              type="button"
              onClick={() => setVoiceModalOpen(true)}
              className="flex h-8 items-center gap-1.5 rounded-[10px] border border-indigo-500/30 bg-indigo-500/10 px-3 text-xs font-bold text-indigo-700 transition-colors hover:bg-indigo-500/20 dark:text-indigo-300 cursor-pointer"
            >
              <Mic className="size-3.5" />
              ثبت صوتی فرصت
            </button>
            <button
              type="button"
              onClick={() => setNewTicketModalOpen(true)}
              className="flex h-8 items-center gap-1.5 rounded-[10px] border border-border bg-muted/60 px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted cursor-pointer"
            >
              <ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              ثبت تیکت / گارانتی
            </button>
            <button
              type="button"
              onClick={() => {
                setMeasurementModalMode(false);
                setLeadForm((prev) => ({
                  ...prev,
                  stage: "LEAD",
                  title: prev.title === "درخواست اندازه‌گیری در محل" ? "" : prev.title,
                }));
                setNewLeadModalOpen(true);
              }}
              className="flex h-8 items-center gap-1.5 rounded-[10px] bg-primary px-3.5 text-xs font-bold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 cursor-pointer"
            >
              <Plus className="size-3.5 stroke-[2.5]" />
              ثبت فرصت فروش جدید
            </button>
          </div>
        }
      />

      {/* ───────────────────────── پیش‌بینی فروش و شاخص‌های کلیدی (Sales Intelligence) ───────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* کارت ۱: ارزش اسمی پایپ‌لاین */}
        <div className="bg-card border border-border/80 rounded-2xl p-4 shadow-xs flex items-center gap-4 hover:border-primary/40 transition-colors">
          <div className="w-12 h-12 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-600 dark:text-blue-400">
            <DollarSign className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">ارزش اسمی کل پایپ‌لاین</p>
            <p className="text-xl font-black text-foreground mt-0.5 font-mono">
              {(totalGrossPipelineValue / 10000000).toLocaleString("fa-IR")} م.تومان
            </p>
            <p className="text-[11px] text-muted-foreground/80 mt-0.5">{leads.filter(l => l.stage !== "LOST").length} پروژه در جریان</p>
          </div>
        </div>

        {/* کارت ۲: پیش‌بینی درآمد وزنی (Weighted Forecast Revenue) */}
        <div className="bg-card border border-border/80 rounded-2xl p-4 shadow-xs flex items-center gap-4 hover:border-emerald-500/40 transition-colors">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-xs text-muted-foreground font-medium">پیش‌بینی نقدینگی وزنی</p>
              <span className="text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.2 rounded font-bold">
                HubSpot
              </span>
            </div>
            <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5 font-mono">
              {(weightedForecastRevenue / 10000000).toLocaleString("fa-IR")} م.تومان
            </p>
            <p className="text-[11px] text-muted-foreground/80 mt-0.5">با احتساب ضریب احتمال برنده شدن</p>
          </div>
        </div>

        {/* کارت ۳: نرخ موفقیت (Win Rate) */}
        <div className="bg-card border border-border/80 rounded-2xl p-4 shadow-xs flex items-center gap-4 hover:border-purple-500/40 transition-colors">
          <div className="w-12 h-12 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-600 dark:text-purple-400">
            <Percent className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">نرخ موفقیت و تبدیل (Win Rate)</p>
            <p className="text-xl font-black text-purple-600 dark:text-purple-400 mt-0.5 font-mono">{winRate}٪</p>
            <p className="text-[11px] text-muted-foreground/80 mt-0.5">{wonLeads.length} قرارداد نهایی شده</p>
          </div>
        </div>

        {/* کارت ۴: لیدهای نیازمند اقدام فوری و تیکت‌ها */}
        <div className="bg-card border border-border/80 rounded-2xl p-4 shadow-xs flex items-center gap-4 hover:border-amber-500/40 transition-colors">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <Flame className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">پیگیری‌های داغ / فوری</p>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xl font-black text-amber-600 dark:text-amber-400 font-mono">{staleLeadsCount} پرونده</span>
              <span className="text-xs text-muted-foreground">| {openTickets} تیکت</span>
            </div>
            <p className="text-[11px] text-muted-foreground/80 mt-0.5">مذاکرات فعال و سرویس در محل</p>
          </div>
        </div>
      </div>

      {/* ───────────────────────── نوار ناوبری و فیلترهای پیشرفته ───────────────────────── */}
      <div className="bg-card border border-border/80 rounded-2xl p-3.5 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        {/* سوئیچر نماها */}
        <div className="flex items-center gap-1.5 bg-muted/50 p-1 rounded-xl border border-border/60">
          <button
            onClick={() => setActiveTab("kanban")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg font-bold text-xs transition-all ${
              activeTab === "kanban"
                ? "bg-card text-foreground shadow-xs border border-border/80"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 text-primary" />
            نمای کانبان خط لوله
          </button>

          <button
            onClick={() => setActiveTab("table")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg font-bold text-xs transition-all ${
              activeTab === "table"
                ? "bg-card text-foreground shadow-xs border border-border/80"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <TableProperties className="w-3.5 h-3.5 text-blue-600" />
            جدول داده‌ها
          </button>

          <button
            onClick={() => setActiveTab("analytics")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg font-bold text-xs transition-all ${
              activeTab === "analytics"
                ? "bg-card text-foreground shadow-xs border border-border/80"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />
            تحلیل و پیش‌بینی نقدینگی
          </button>

          <button
            onClick={() => setActiveTab("agenda")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg font-bold text-xs transition-all ${
              activeTab === "agenda"
                ? "bg-card text-foreground shadow-xs border border-border/80"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <CalendarCheck className="w-3.5 h-3.5 text-amber-600" />
            برنامه کاری امروز ({leads.length})
          </button>

          <button
            onClick={() => setActiveTab("tickets")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg font-bold text-xs transition-all ${
              activeTab === "tickets"
                ? "bg-card text-foreground shadow-xs border border-border/80"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            گارانتی و تیکت‌ها ({tickets.length})
          </button>

          <button
            onClick={() => setActiveTab("after_sales")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg font-bold text-xs transition-all ${
              activeTab === "after_sales"
                ? "bg-card text-foreground shadow-xs border border-border/80"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <HeartHandshake className="w-3.5 h-3.5 text-rose-500" />
            خدمات پس از فروش و پیگیری ({afterSalesOpenCount})
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeTab === "tickets" || activeTab === "analytics" || activeTab === "after_sales") {
                setActiveTab("kanban");
              }
              setStageFilter((prev) => (prev === "MEASUREMENT" ? "ALL" : "MEASUREMENT"));
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold text-xs transition-all ${
              stageFilter === "MEASUREMENT"
                ? "bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/40 shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Ruler className="w-3.5 h-3.5 text-amber-600" />
            اندازه‌گیری در محل ({measurementLeadsCount})
          </button>
        </div>

        {/* فیلترها و جستجو */}
        <div className="flex items-center gap-2 flex-wrap">
          {activeTab !== "tickets" && activeTab !== "after_sales" && (
            <>
              {/* فیلتر مرحله */}
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="bg-muted/40 border border-border/80 rounded-xl px-2.5 py-1.5 text-xs text-foreground focus:outline-none"
              >
                <option value="ALL">همه مراحل فروش</option>
                {STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>

              {/* فیلتر احتمال */}
              <select
                value={probFilter}
                onChange={(e) => setProbFilter(e.target.value)}
                className="bg-muted/40 border border-border/80 rounded-xl px-2.5 py-1.5 text-xs text-foreground focus:outline-none"
              >
                <option value="ALL">همه احتمالات برد</option>
                <option value="HIGH">احتمال قطعی (بالای ۷۰٪)</option>
                <option value="MED">احتمال متوسط (۴۰ تا ۷۰٪)</option>
                <option value="LOW">احتمال پایین (زیر ۴۰٪)</option>
              </select>

              {/* فیلتر مسئول پیگیری */}
              <select
                value={assigneeFilter}
                onChange={(e) => setAssigneeFilter(e.target.value)}
                className="bg-muted/40 border border-border/80 rounded-xl px-2.5 py-1.5 text-xs text-foreground focus:outline-none"
              >
                <option value="ALL">همه مسئولان</option>
                {assignees.map((user) => (
                  <option key={user.id} value={user.id}>
                    {assigneeName(user)}
                  </option>
                ))}
              </select>

              {/* فیلتر اولویت */}
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="bg-muted/40 border border-border/80 rounded-xl px-2.5 py-1.5 text-xs text-foreground focus:outline-none"
              >
                <option value="ALL">همه اولویت‌ها</option>
                {Object.entries(PRIORITIES).map(([key, p]) => (
                  <option key={key} value={key}>
                    {p.label}
                  </option>
                ))}
              </select>

              {/* بایگانی */}
              <select
                value={archivedFilter}
                onChange={(e) =>
                  setArchivedFilter(e.target.value as "active" | "archived" | "all")
                }
                className="bg-muted/40 border border-border/80 rounded-xl px-2.5 py-1.5 text-xs text-foreground focus:outline-none"
              >
                <option value="active">پرونده‌های فعال</option>
                <option value="archived">بایگانی‌شده</option>
                <option value="all">همه پرونده‌ها</option>
              </select>
            </>
          )}

          {/* کادر جستجو */}
          <div className="relative w-48 md:w-56">
            <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              placeholder="جستجوی پروژه، کارفرما..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-muted/40 border border-border/80 rounded-xl ps-9 pe-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
            />
          </div>
        </div>
      </div>

      {/* ───────────────────────── تب ۱: پایپ‌لاین کانبان (Kanban Board) ───────────────────────── */}
      {activeTab === "kanban" && (
        <div className="overflow-x-auto pb-4">
          <div className="flex gap-4 min-w-[1400px]">
            {STAGES.map((col) => {
              const colLeads = filteredLeads.filter((l) => l.stage === col.key);
              const colSum = colLeads.reduce((acc, cur) => acc + (cur.estimatedValue || 0), 0);

              return (
                <div
                  key={col.key}
                  onDragOver={e => {
                    if (e.dataTransfer.types.includes("application/x-kardo-lead")) e.preventDefault();
                  }}
                  onDrop={e => {
                    e.preventDefault();
                    const id = e.dataTransfer.getData("application/x-kardo-lead");
                    const item = filteredLeads.find(l => l.id === id);
                    if (item && !item.archivedAt && item.stage !== col.key && !updateStageMutation.isPending)
                      updateStageMutation.mutate({ id, stage: col.key });
                  }}
                  className="w-[285px] shrink-0 bg-muted/40 border border-border/80 rounded-2xl p-3 flex flex-col min-h-[580px]"
                >
                  {/* سرستون کانبان */}
                  <div className="flex items-center justify-between pb-2.5 mb-2 border-b border-border/80">
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${col.dot}`} />
                      <span className={`px-2 py-0.5 rounded-lg text-xs font-bold border ${col.color}`}>
                        {col.label}
                      </span>
                    </div>
                    <span className="text-xs font-mono font-bold text-foreground bg-card border border-border/80 px-2 py-0.5 rounded-full shadow-2xs">
                      {colLeads.length}
                    </span>
                  </div>

                  {/* مجموع ارزش ستون و احتمال مبنا */}
                  <div className="text-[11px] text-muted-foreground mb-3 font-mono flex items-center justify-between px-1">
                    <span>مجموع:</span>
                    <span className="font-bold text-foreground">
                      {(colSum / 10000000).toLocaleString("fa-IR")} م.ت
                    </span>
                  </div>

                  {/* کارت‌های درون ستون */}
                  <div className="space-y-3 flex-1">
                    {colLeads.map((lead) => {
                      const prob = lead.probability !== undefined ? lead.probability : 50;
                      const weightedVal = ((lead.estimatedValue || 0) * prob) / 100;

                      return (
                        <div
                          key={lead.id}
                          draggable={!lead.archivedAt && !updateStageMutation.isPending}
                          onDragStart={e => e.dataTransfer.setData("application/x-kardo-lead", lead.id)}
                          className="bg-card border border-border/90 hover:border-primary/60 rounded-xl p-3.5 shadow-xs space-y-3 transition-all hover:-translate-y-0.5 cursor-pointer group relative"
                          onClick={() => {
                            setSelectedLead(lead);
                            setLeadDetailModalOpen(true);
                          }}
                        >
                          {/* عنوان پروژه */}
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="font-bold text-xs text-foreground group-hover:text-primary transition-colors line-clamp-2 leading-relaxed">
                              {lead.title}
                            </h4>
                            {(() => {
                              const meta = PRIORITIES[lead.priority || "NORMAL"] || PRIORITIES.NORMAL;
                              return (
                                <span className={`shrink-0 px-1.5 py-0.5 rounded-md text-[9px] font-bold border ${meta.color}`}>
                                  {meta.label}
                                </span>
                              );
                            })()}
                          </div>

                          {/* طرف قرارداد و دکمه تماس مستقیم */}
                          <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <div className="flex items-center gap-1.5 truncate">
                              <Users className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                              <span className="truncate">{lead.contactName}</span>
                            </div>
                            {lead.contactPhone && (
                              <a
                                href={`tel:${lead.contactPhone}`}
                                onClick={(e) => e.stopPropagation()}
                                title={`تماس تلفنی با ${lead.contactPhone}`}
                                className="w-6 h-6 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary flex items-center justify-center transition-colors"
                              >
                                <PhoneCall className="w-3 h-3" />
                              </a>
                            )}
                          </div>

                          {/* مسئول پیگیری و پیگیری بعدی */}
                          <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                            <span className="flex items-center gap-1 truncate">
                              <UserCheck className="w-3 h-3 shrink-0" />
                              <span className="truncate">{assigneeName(lead.assignedUser)}</span>
                            </span>
                            {lead.nextFollowUp && (
                              <span className="flex items-center gap-1 font-mono shrink-0">
                                <Clock className="w-3 h-3" />
                                {new Date(lead.nextFollowUp).toLocaleDateString("fa-IR")}
                              </span>
                            )}
                          </div>
                          {(() => {
                            const upcoming = (lead.appointments ?? []).find(
                              (a) => a.status === "SCHEDULED" || a.status === "CONFIRMED" || a.status === "IN_PROGRESS",
                            );
                            if (!upcoming) return null;
                            return (
                              <div className="flex items-center gap-1.5 rounded-lg bg-primary/8 px-2 py-1 text-[10px] text-primary">
                                <Calendar className="size-3 shrink-0" />
                                <span className="truncate font-medium">
                                  قرار: {new Date(upcoming.startTime).toLocaleDateString("fa-IR")} · {new Date(upcoming.startTime).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })}
                                </span>
                              </div>
                            );
                          })()}

                          {/* ارزش پروژه و ارزش وزنی */}
                          <div className="bg-muted/30 p-2 rounded-lg border border-border/50 space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-muted-foreground text-[10px]">ارزش قرارداد:</span>
                              <span className="font-mono font-bold text-foreground text-xs">
                                {lead.estimatedValue
                                  ? `${(lead.estimatedValue / 10000000).toLocaleString("fa-IR")} م.تومان`
                                  : "مشخص نشده"}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                              <span>ارزش وزنی:</span>
                              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                                {(weightedVal / 10000000).toLocaleString("fa-IR")} م.تومان
                              </span>
                            </div>
                          </div>

                          {/* نوار درصد احتمال برد */}
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span>احتمال برد:</span>
                              <span className="font-mono font-bold text-foreground">{prob}٪</span>
                            </div>
                            <div className="w-full bg-muted h-1.5 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  prob >= 75
                                    ? "bg-emerald-500"
                                    : prob >= 40
                                    ? "bg-primary"
                                    : "bg-amber-500"
                                }`}
                                style={{ width: `${prob}%` }}
                              />
                            </div>
                          </div>

                          {/* اکشن‌های سریع: گام بعدی و جابجایی مرحله */}
                          <div
                            className="flex items-center justify-between pt-1 gap-1 text-[10px] border-t border-border/60"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <select
                              value={lead.stage}
                              onChange={(e) =>
                                updateStageMutation.mutate({ id: lead.id, stage: e.target.value })
                              }
                              className="flex-1 bg-muted/40 border border-border/80 rounded-lg px-2 py-1 text-[11px] text-foreground focus:outline-none"
                            >
                              {STAGES.map((s) => (
                                <option key={s.key} value={s.key}>
                                  انتقال به: {s.label}
                                </option>
                              ))}
                            </select>

                            {lead.stage !== "WON" && lead.stage !== "LOST" && (
                              <button
                                onClick={(e) => advanceToNextStage(lead, e)}
                                title="یک مرحله جلوتر ببر"
                                className="p-1 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary transition-colors shrink-0"
                              >
                                <ChevronLeft className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {colLeads.length === 0 && (
                      <div className="border border-dashed border-border/90 rounded-xl p-4 text-center text-xs text-muted-foreground/70">
                        موردی در این مرحله وجود ندارد
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ───────────────────────── تب ۲: جدول تفصیلی و آنالیز داده‌ها (Enterprise Data Grid) ───────────────────────── */}
      {activeTab === "table" && (
        <div className="bg-card border border-border/80 rounded-2xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-muted/50 border-b border-border/80 text-muted-foreground font-semibold">
                <tr>
                  <th className="py-3 px-4">عنوان پروژه / فرصت</th>
                  <th className="py-3 px-4">کارفرما</th>
                  <th className="py-3 px-4">تماس تلفنی</th>
                  <th className="py-3 px-4">مرحله جاری</th>
                  <th className="py-3 px-4">ارزش اسمی (تومان)</th>
                  <th className="py-3 px-4">احتمال موفقیت</th>
                  <th className="py-3 px-4">ارزش وزنی تخمینی</th>
                  <th className="py-3 px-4">مسئول پیگیری</th>
                  <th className="py-3 px-4">پیگیری بعدی</th>
                  <th className="py-3 px-4 text-center">اقدامات سریع</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {isLoadingLeads ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-xs text-muted-foreground">
                      در حال دریافت پرونده‌های فروش و CRM…
                    </td>
                  </tr>
                ) : isErrorLeads ? (
                  <tr>
                    <td colSpan={9} className="p-4">
                      <ErrorState
                        message="خطا در دریافت لیست پرونده‌های CRM"
                        error={leadsError}
                        onRetry={() => refetchLeads()}
                        className="py-6"
                      />
                    </td>
                  </tr>
                ) : filteredLeads.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-xs text-muted-foreground">
                      هنوز سرنخ یا پرونده‌ای با این فیلتر ثبت نشده است.
                    </td>
                  </tr>
                ) : (
                filteredLeads.slice(leadOffset, leadOffset + pageSize).map((lead) => {
                  const stageObj = STAGES.find((s) => s.key === lead.stage);
                  const prob = lead.probability !== undefined ? lead.probability : 50;
                  const weightedVal = ((lead.estimatedValue || 0) * prob) / 100;

                  return (
                    <tr
                      key={lead.id}
                      className="hover:bg-muted/30 transition-colors cursor-pointer group"
                      onClick={() => {
                        setSelectedLead(lead);
                        setLeadDetailModalOpen(true);
                      }}
                    >
                      <td className="py-3 px-4 font-bold text-foreground group-hover:text-primary transition-colors">
                        <div className="flex items-center gap-2">
                          <Briefcase className="w-4 h-4 text-primary shrink-0" />
                          <span>{lead.title}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground font-medium">
                        {lead.contactName}
                      </td>
                      <td className="py-3 px-4 font-mono text-muted-foreground">
                        {lead.contactPhone ? (
                          <a
                            href={`tel:${lead.contactPhone}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 hover:text-primary transition-colors"
                          >
                            <Phone className="w-3 h-3 text-muted-foreground" />
                            {lead.contactPhone}
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${stageObj?.color || ""}`}>
                          {stageObj?.label || lead.stage}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-foreground">
                        {lead.estimatedValue
                          ? `${(lead.estimatedValue / 10000000).toLocaleString("fa-IR")} م.تومان`
                          : "—"}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2 w-28">
                          <div className="w-full bg-muted h-1.5 rounded-full overflow-hidden">
                            <div
                              className="bg-primary h-full rounded-full"
                              style={{ width: `${prob}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] text-muted-foreground">{prob}٪</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {(weightedVal / 10000000).toLocaleString("fa-IR")} م.تومان
                      </td>
                      <td className="py-3 px-4 text-muted-foreground">
                        {assigneeName(lead.assignedUser)}
                      </td>
                      <td className="py-3 px-4 font-mono text-muted-foreground">
                        {lead.nextFollowUp
                          ? new Date(lead.nextFollowUp).toLocaleDateString("fa-IR")
                          : "—"}
                      </td>
                      <td className="py-3 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center gap-1.5">
                          {lead.contactPhone && (
                            <a
                              href={`tel:${lead.contactPhone}`}
                              className="p-1.5 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary transition-colors"
                              title="تماس تلفنی مستقیم"
                            >
                              <PhoneCall className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            onClick={() => {
                              setSelectedLead(lead);
                              setLeadDetailModalOpen(true);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-[11px] font-bold transition-colors"
                          >
                            مشاهده پرونده
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
            {pagination(filteredLeads.length, leadOffset, setLeadPage)}
          </div>
        </div>
      )}

      {/* ───────────────────────── تب ۵: تحلیل و پیش‌بینی نقدینگی (CRM Analytics & Forecast) ───────────────────────── */}
      {activeTab === "analytics" && (() => {
        const stageStats = analyticsData?.byStage ?? STAGES.map((s) => {
          const stageLeads = leads.filter((l) => !l.archivedAt && l.stage === s.key);
          const tv = stageLeads.reduce((a, l) => a + (l.estimatedValue || 0), 0);
          const wv = stageLeads.reduce((a, l) => a + ((l.estimatedValue || 0) * (l.probability ?? 50)) / 100, 0);
          return { stage: s.key, count: stageLeads.length, totalValue: tv, weightedValue: wv, conversionRatePercent: 0 };
        });
        const totalPipeline = analyticsData?.totalPipelineValue ?? totalGrossPipelineValue;
        const weightedForecast = analyticsData?.weightedForecastValue ?? weightedForecastRevenue;
        const dueCount = analyticsData?.followUpsDueCount ?? leads.filter((l) => !l.archivedAt && l.nextFollowUp && new Date(l.nextFollowUp).getTime() <= Date.now()).length;
        const overdueCount = analyticsData?.followUpsOverdue ?? 0;
        const dueTodayCount = analyticsData?.followUpsDueToday ?? 0;
        const maxStageValue = Math.max(1, ...stageStats.map((s) => s.totalValue));

        const bySource = Object.entries(
          leads.filter((l) => !l.archivedAt && l.stage !== "LOST").reduce<Record<string, { count: number; total: number; weighted: number }>>((acc, l) => {
            const key = l.source || "OTHER";
            if (!acc[key]) acc[key] = { count: 0, total: 0, weighted: 0 };
            acc[key].count += 1;
            acc[key].total += l.estimatedValue || 0;
            acc[key].weighted += ((l.estimatedValue || 0) * (l.probability ?? 50)) / 100;
            return acc;
          }, {}),
        ).sort((a, b) => b[1].weighted - a[1].weighted);

        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-card border border-border/80 rounded-2xl p-4 space-y-1">
                <p className="text-xs text-muted-foreground">کل پرونده‌های فعال</p>
                <p className="text-2xl font-black font-mono text-foreground">{(analyticsData?.activeLeads ?? leads.filter((l) => l.stage !== "WON" && l.stage !== "LOST").length).toLocaleString("fa-IR")}</p>
                <p className="text-[11px] text-muted-foreground">از مجموع {(analyticsData?.totalLeads ?? leads.length).toLocaleString("fa-IR")} فرصت</p>
              </div>
              <div className="bg-card border border-border/80 rounded-2xl p-4 space-y-1">
                <p className="text-xs text-muted-foreground">پیش‌بینی نقدینگی وزنی</p>
                <p className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">{(weightedForecast / 10_000_000).toLocaleString("fa-IR")} م.تومان</p>
                <p className="text-[11px] text-muted-foreground">از ارزش اسمی {(totalPipeline / 10_000_000).toLocaleString("fa-IR")} م.تومان</p>
              </div>
              <div className="bg-card border border-border/80 rounded-2xl p-4 space-y-1">
                <p className="text-xs text-muted-foreground">نرخ تبدیل به قرارداد (Win Rate)</p>
                <p className="text-2xl font-black font-mono text-purple-600 dark:text-purple-400">{(analyticsData?.winRatePercent ?? winRate).toLocaleString("fa-IR")}٪</p>
                <p className="text-[11px] text-muted-foreground">{(analyticsData?.wonLeads ?? wonLeads.length).toLocaleString("fa-IR")} برنده / {(analyticsData?.lostLeads ?? 0).toLocaleString("fa-IR")} انصراف</p>
              </div>
              <div className="bg-card border border-border/80 rounded-2xl p-4 space-y-1">
                <p className="text-xs text-muted-foreground">پیگیری‌های سررسیدشده</p>
                <p className="text-2xl font-black font-mono text-amber-600 dark:text-amber-400">{dueCount.toLocaleString("fa-IR")} مورد</p>
                <p className="text-[11px] text-muted-foreground">امروز: {dueTodayCount.toLocaleString("fa-IR")} | عقب‌افتاده: {overdueCount.toLocaleString("fa-IR")}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-card border border-border/80 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-border/70 pb-3">
                  <div>
                    <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-primary" />
                      قیف تبدیل مراحل فروش و پیش‌بینی نقدینگی وزنی
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      مقایسه ارزش اسمی و نقدینگی وزنی در هر مرحله از پایپ‌لاین فروش
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  {stageStats.map((st) => {
                    const meta = STAGES.find((s) => s.key === st.stage);
                    const widthPct = Math.max(4, Math.round((st.totalValue / maxStageValue) * 100));
                    const weightedPct = st.totalValue > 0 ? Math.round((st.weightedValue / st.totalValue) * 100) : 0;
                    return (
                      <div key={st.stage} className="space-y-1.5 rounded-xl border border-border/60 bg-muted/20 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className={`w-2.5 h-2.5 rounded-full ${meta?.dot || "bg-primary"}`} />
                            <span className="font-bold text-foreground">{meta?.label || st.stage}</span>
                            <span className="px-2 py-0.5 rounded-full bg-card border text-[10px] font-mono">{st.count.toLocaleString("fa-IR")} پرونده</span>
                            {(st as { conversionRatePercent?: number }).conversionRatePercent !== undefined && (
                              <span className="text-[10px] text-muted-foreground font-mono">تبدیل: {((st as { conversionRatePercent?: number }).conversionRatePercent ?? 0).toLocaleString("fa-IR")}٪</span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 font-mono text-xs">
                            <span className="text-muted-foreground">اسمی: <b className="text-foreground">{(st.totalValue / 10_000_000).toLocaleString("fa-IR")} م.ت</b></span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">وزنی: {(st.weightedValue / 10_000_000).toLocaleString("fa-IR")} م.ت</span>
                          </div>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden relative">
                          <div className="h-full bg-primary/25 rounded-full" style={{ width: `${st.totalValue > 0 ? widthPct : 0}%` }} />
                          <div className="h-full bg-emerald-500 rounded-full absolute top-0 start-0" style={{ width: `${st.totalValue > 0 ? Math.round((widthPct * weightedPct) / 100) : 0}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-4">
                <div className="bg-card border border-border/80 rounded-2xl p-5 space-y-3">
                  <h3 className="font-bold text-sm text-foreground">پیش‌بینی نقدینگی بر اساس منبع</h3>
                  <div className="space-y-2">
                    {bySource.map(([src, val]) => (
                      <div key={src} className="flex items-center justify-between rounded-xl border border-border/60 bg-muted/20 px-3 py-2 text-xs">
                        <div>
                          <span className="font-bold text-foreground block">{SOURCES[src] || src}</span>
                          <span className="text-[10px] text-muted-foreground">{val.count.toLocaleString("fa-IR")} فرصت فعال</span>
                        </div>
                        <div className="text-end font-mono">
                          <span className="font-bold text-emerald-600 dark:text-emerald-400 block">{(val.weighted / 10_000_000).toLocaleString("fa-IR")} م.ت</span>
                          <span className="text-[10px] text-muted-foreground">اسمی {(val.total / 10_000_000).toLocaleString("fa-IR")}</span>
                        </div>
                      </div>
                    ))}
                    {bySource.length === 0 && (
                      <p className="text-xs text-muted-foreground py-4 text-center">داده‌ای برای نمایش وجود ندارد.</p>
                    )}
                  </div>
                </div>

                <div className="bg-card border border-border/80 rounded-2xl p-5 space-y-3">
                  <h3 className="font-bold text-sm text-foreground flex items-center gap-1.5">
                    <Receipt className="w-4 h-4 text-primary" />
                    اتصال به مالی و اسناد فروش
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    فرصت‌های فروش تاییدشده و سفارش‌های در حال ساخت به‌صورت مستقیم در اسناد فروش، پیش‌فاکتورها و فاکتورهای خزانه قابل پیگیری هستند.
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      onClick={() => router.push("/admin/documents")}
                      className="flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold hover:bg-muted transition-colors"
                    >
                      <span>مشاهده سفارش‌ها و اسناد فروش</span>
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => router.push("/admin/quotations")}
                      className="flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold hover:bg-muted transition-colors"
                    >
                      <span>پیش‌فاکتورها و استعلام قیمت</span>
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => router.push("/admin/invoices")}
                      className="flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold hover:bg-muted transition-colors"
                    >
                      <span>فاکتورها و مانده تسویه مشتریان</span>
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ───────────────────────── تب ۳: برنامه کاری و پیگیری‌های امروز (Sales Daily Agenda) ───────────────────────── */}
      {activeTab === "agenda" && (
        <div className="space-y-4">
          <div className="bg-card border border-border/80 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between pb-4 border-b border-border/80">
              <div>
                <h3 className="font-bold text-base text-foreground flex items-center gap-2">
                  <CalendarCheck className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                  برنامه اقدام روزانه تیم فروش و فنی کارگاه
                </h3>
                <p className="text-xs text-muted-foreground mt-1">
                  چک‌لیست پیگیری‌های امروز: تماس‌ها، برداشت اندازه‌ها، هماهنگی رندرها و چک‌های صیادی
                </p>
              </div>
              <span className="text-xs font-mono bg-muted/60 text-muted-foreground px-3 py-1 rounded-xl">
                {leads.length} فرصت در دستور کار
              </span>
            </div>

            <div className="divide-y divide-border/60 mt-2">
              {agendaLeads.map((lead, idx) => {
                const latest = lead.agendaAction;
                const isCompleted = latest?.activityType === "AGENDA_DONE" &&
                  new Date(latest.createdAt).toDateString() === new Date().toDateString();
                const stageObj = STAGES.find((s) => s.key === lead.stage);
                const overdue =
                  !!lead.nextFollowUp &&
                  new Date(lead.nextFollowUp).getTime() <
                    new Date(new Date().toDateString()).getTime();

                return (
                  <div
                    key={lead.id}
                    className="py-3.5 flex items-center justify-between gap-4 hover:bg-muted/20 px-2 rounded-xl transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <button
                        disabled={agendaAction.isPending}
                        aria-label={isCompleted ? "بازگشایی پیگیری" : "انجام پیگیری"}
                        aria-pressed={isCompleted}
                        onClick={() => agendaAction.mutate({ id: lead.id, done: !isCompleted })}
                        className="text-primary hover:scale-110 transition-transform"
                      >
                        {isCompleted ? (
                          <CheckSquare className="w-5 h-5 text-emerald-600" />
                        ) : (
                          <Square className="w-5 h-5 text-muted-foreground" />
                        )}
                      </button>

                      <div className={isCompleted ? "opacity-40 line-through" : ""}>
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-xs text-foreground">{lead.title}</p>
                          <span className={`px-2 py-0.2 rounded text-[10px] font-bold border ${stageObj?.color}`}>
                            {stageObj?.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          کارفرما: {lead.contactName} ({lead.contactPhone}) | {lead.notes || "پیگیری جاری"}
                        </p>
                        <div className="flex items-center gap-3 text-[10px] text-muted-foreground mt-1">
                          <span className="flex items-center gap-1">
                            <UserCheck className="w-3 h-3" />
                            {assigneeName(lead.assignedUser)}
                          </span>
                          {lead.nextFollowUp ? (
                            <span
                              className={`flex items-center gap-1 font-mono ${
                                overdue ? "text-rose-600 dark:text-rose-400 font-bold" : ""
                              }`}
                            >
                              <Clock className="w-3 h-3" />
                              پیگیری: {new Date(lead.nextFollowUp).toLocaleDateString("fa-IR")}
                              {overdue ? " (عقب‌افتاده)" : ""}
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-muted-foreground/70">
                              <Clock className="w-3 h-3" />
                              بدون تاریخ پیگیری
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {lead.contactPhone && (
                        <a
                          href={`tel:${lead.contactPhone}`}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold transition-colors"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                          تماس
                        </a>
                      )}
                      <button
                        onClick={() => {
                          setSelectedLead(lead);
                          setLeadDetailModalOpen(true);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-muted hover:bg-muted/80 text-foreground text-xs font-bold transition-colors"
                      >
                        ثبت یادداشت
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ───────────────────────── تب ۴: تیکت‌ها و گارانتی دیجیتال ۲۴ ماهه ───────────────────────── */}
      {activeTab === "tickets" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* لیست تیکت‌ها */}
          <div className="bg-card border border-border/80 rounded-2xl p-5 shadow-xs space-y-4">
            <h3 className="font-bold text-foreground text-sm flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              تیکت‌های خدمات پس از فروش و گارانتی
            </h3>
            {pagination(tickets.length, ticketOffset, setTicketPage)}

            <div className="space-y-2 max-h-[550px] overflow-y-auto pr-1">
              {isLoadingTickets ? (
                <p className="text-xs text-muted-foreground text-center py-8">در حال دریافت تیکت‌ها…</p>
              ) : isErrorTickets ? (
                <ErrorState
                  message="خطا در دریافت تیکت‌های پشتیبانی"
                  error={ticketsError}
                  onRetry={() => refetchTickets()}
                  className="py-6"
                />
              ) : tickets.slice(ticketOffset, ticketOffset + pageSize).map((ticket) => {
                const isSelected = selectedTicket?.id === ticket.id;
                return (
                  <button
                    key={ticket.id}
                    onClick={() => selectTicket(ticket)}
                    className={`w-full text-right p-3.5 rounded-xl border transition-all space-y-1.5 ${
                      isSelected
                        ? "bg-primary/10 border-primary/40 text-primary"
                        : "bg-muted/30 border-border/80 text-foreground hover:bg-muted/60"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-muted-foreground">
                        #{ticket.ticketNumber}
                      </span>
                      {ticket.warrantyCovered && (
                        <span className="text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold">
                          گارانتی ۲۴ ماهه
                        </span>
                      )}
                    </div>
                    <p className="font-bold text-xs text-foreground line-clamp-1">{ticket.subject}</p>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{ticket.customer?.firstName} {ticket.customer?.lastName || ""}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          ticket.status === "OPEN"
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : ticket.status === "IN_PROGRESS"
                            ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                            : ticket.status === "WAITING_CUSTOMER"
                            ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300"
                            : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {TICKET_STATUS_LABELS[ticket.status] || ticket.status}
                      </span>
                    </div>
                  </button>
                );
              })}
              {!isLoadingTickets && !isErrorTickets && tickets.length === 0 && (
                <p className="text-xs text-muted-foreground text-center py-8">تیکتی ثبت نشده است.</p>
              )}
            </div>
          </div>

          {/* محتوا و پاسخ‌دهی به تیکت */}
          <div className="lg:col-span-2 space-y-4">
            {selectedTicket ? (
              <div className="bg-card border border-border/80 rounded-2xl p-5 shadow-xs space-y-4 flex flex-col justify-between min-h-[550px]">
                <div>
                  <div className="flex items-center justify-between border-b border-border/80 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-base text-foreground">{selectedTicket.subject}</h3>
                        <span className="text-xs font-mono text-muted-foreground">#{selectedTicket.ticketNumber}</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        کارفرما: {selectedTicket.customer?.firstName} {selectedTicket.customer?.lastName || ""} | تاریخ: {new Date(selectedTicket.createdAt).toLocaleDateString("fa-IR")}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={selectedTicket.status}
                        onChange={(e) =>
                          updateTicketStatusMutation.mutate({ status: e.target.value })
                        }
                        className="bg-muted/40 border border-border/80 rounded-xl px-3 py-1.5 text-xs text-foreground focus:outline-none"
                      >
                        <option value="OPEN">باز / در انتظار</option>
                        <option value="IN_PROGRESS">در حال رسیدگی کارشناس</option>
                        <option value="WAITING_CUSTOMER">در انتظار پاسخ مشتری</option>
                        <option value="RESOLVED">حل شده / تعویض یراق</option>
                        <option value="CLOSED">بسته شده</option>
                      </select>
                    </div>
                  </div>

                  {/* اولویت، دسته و مسئول رسیدگی */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 mt-3 text-xs">
                    <select
                      value={ticketEdit.priority}
                      onChange={(e) => setTicketEdit({ ...ticketEdit, priority: e.target.value })}
                      className="bg-muted/40 border border-border/80 rounded-xl px-3 py-1.5 text-foreground focus:outline-none"
                    >
                      {Object.entries(TICKET_PRIORITIES).map(([key, label]) => (
                        <option key={key} value={key}>
                          اولویت: {label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={ticketEdit.category}
                      onChange={(e) => setTicketEdit({ ...ticketEdit, category: e.target.value })}
                      className="bg-muted/40 border border-border/80 rounded-xl px-3 py-1.5 text-foreground focus:outline-none"
                    >
                      <option value="">دستهٔ تیکت...</option>
                      {Object.entries(TICKET_CATEGORIES).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={ticketEdit.assignedUserId}
                      onChange={(e) => setTicketEdit({ ...ticketEdit, assignedUserId: e.target.value })}
                      className="bg-muted/40 border border-border/80 rounded-xl px-3 py-1.5 text-foreground focus:outline-none"
                    >
                      <option value="">بدون مسئول</option>
                      {assignees.map((user) => (
                        <option key={user.id} value={user.id}>
                          {assigneeName(user)}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() => updateTicketMutation.mutate()}
                      disabled={updateTicketMutation.isPending}
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary px-3 py-1.5 font-bold disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      ذخیره مشخصات
                    </button>
                  </div>

                  {/* مکالمات و پیام‌ها */}
                  <div className="space-y-3 my-4 max-h-[360px] overflow-y-auto pr-2">
                    {selectedTicket.messages.map((msg) => {
                      const isStaff = msg.senderType === "STAFF";
                      const isInternal = msg.isInternal === true;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${
                            isStaff ? "items-start" : "items-end"
                          }`}
                        >
                          <div
                            className={`max-w-[80%] rounded-2xl p-3.5 text-xs space-y-1 shadow-xs ${
                              isInternal
                                ? "bg-amber-500/10 border border-amber-500/40 text-foreground"
                                : isStaff
                                ? "bg-primary/10 border border-primary/20 text-foreground"
                                : "bg-muted border border-border/80 text-foreground"
                            }`}
                          >
                            <div className="flex items-center justify-between text-[10px] text-muted-foreground gap-4 mb-1">
                              <span className="font-bold flex items-center gap-1">
                                {isInternal && <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400" />}
                                {msg.senderName}
                                {isInternal && (
                                  <span className="text-amber-700 dark:text-amber-300">— یادداشت داخلی</span>
                                )}
                              </span>
                              <span>{new Date(msg.createdAt).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })}</span>
                            </div>
                            <p className="whitespace-pre-line leading-relaxed">{msg.message}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* فرم ارسال پاسخ */}
                <div className="border-t border-border/80 pt-3 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="flex items-center gap-2 text-[11px] text-muted-foreground cursor-pointer">
                      <Checkbox
                        checked={ticketReplyInternal}
                        onCheckedChange={(checked) => setTicketReplyInternal(checked === true)}
                      />
                      <Lock className="w-3 h-3" />
                      یادداشت داخلی (برای مشتری نمایش داده نمی‌شود)
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={ticketReplyMessage}
                      onChange={(e) => setTicketReplyMessage(e.target.value)}
                      placeholder={
                        ticketReplyInternal
                          ? "یادداشت برای تیم پشتیبانی..."
                          : "پاسخ کارشناس، هماهنگی اعزام نصاب یا ارسال یراق..."
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && ticketReplyMessage.trim()) {
                          replyTicketMutation.mutate();
                        }
                      }}
                      className="flex-1 bg-muted/40 border border-border/80 rounded-xl px-4 py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                    />
                    <button
                      onClick={() => replyTicketMutation.mutate()}
                      disabled={replyTicketMutation.isPending || !ticketReplyMessage.trim()}
                      className={`px-5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 transition-all ${
                        ticketReplyInternal
                          ? "bg-amber-500 hover:bg-amber-600 text-stone-950"
                          : "bg-primary hover:bg-primary/90 text-primary-foreground"
                      }`}
                    >
                      {ticketReplyInternal ? <Lock className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                      {ticketReplyInternal ? "ثبت یادداشت" : "ارسال پاسخ"}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-20 bg-card border border-border/80 rounded-2xl text-muted-foreground">
                یک تیکت را برای مشاهده سوابق و پاسخ‌دهی انتخاب نمایید.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ───────────────────────── تب ۵: خدمات پس از فروش، نصب، رضایت‌سنجی و احیای راکدها ───────────────────────── */}
      {activeTab === "after_sales" && <AfterSalesTab />}

      {/* ───────────────────────── مدال ثبت صوتی فرصت فروش (Voice-to-CRM) ───────────────────────── */}
      <Dialog open={voiceModalOpen} onOpenChange={(v) => {
        if (!v && voiceRecording) stopVoiceRecording();
        setVoiceModalOpen(v);
      }}>
        <DialogContent className="w-[min(96vw,64rem)] max-w-none p-5" dir="rtl">
          <DialogHeader className="border-b border-border/80 pb-3">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Mic className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              ثبت سریع فرصت فروش با صدا یا متن مکالمه (Voice-to-CRM)
            </DialogTitle>
            <DialogDescription className="text-xs">
              قابل استفاده برای مدیر، بازاریاب و منشی — ضبط مستقیم صدا، بارگذاری فایل صوتی یا درج متن تماس جهت استخراج خودکار اطلاعات لید.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            {/* ستون راست: تنظیم نقش، ضبط صدا و متن خام */}
            <div className="space-y-3 rounded-xl border border-border/80 bg-muted/20 p-3.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1 text-foreground">نقش ثبت‌کننده:</label>
                  <select
                    value={voiceRolePreset}
                    onChange={(e) => changeVoiceRolePreset(e.target.value as any)}
                    className="w-full h-9 rounded-xl border border-border bg-card px-2.5 text-xs"
                  >
                    <option value="MANAGER">مدیر فروش</option>
                    <option value="MARKETER">بازاریاب میدانی</option>
                    <option value="SECRETARY">منشی / پاسخگوی تلفن</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1 text-foreground">مسئول پیگیری پیش‌فرض:</label>
                  <select
                    value={voiceDefaultAssignee}
                    onChange={(e) => setVoiceDefaultAssignee(e.target.value)}
                    className="w-full h-9 rounded-xl border border-border bg-card px-2.5 text-xs"
                  >
                    <option value="">انتخاب خودکار / بدون مسئول</option>
                    {assignees.map((user) => (
                      <option key={user.id} value={user.id}>
                        {assigneeName(user)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!voiceRecording ? (
                  <button
                    type="button"
                    onClick={startVoiceRecording}
                    className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition-colors"
                  >
                    <Mic className="w-4 h-4" />
                    شروع ضبط صدا
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopVoiceRecording}
                    className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs animate-pulse"
                  >
                    <MicOff className="w-4 h-4" />
                    توقف ضبط و تحلیل
                  </button>
                )}

                <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card hover:bg-muted cursor-pointer font-bold text-xs">
                  <Upload className="w-3.5 h-3.5 text-primary" />
                  <span>بارگذاری فایل صوتی</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleAnalyzeVoiceInput(file);
                      e.target.value = "";
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => void handleAnalyzeVoiceInput()}
                  disabled={voiceAnalyzing || !voiceTranscriptInput.trim()}
                  className="ms-auto flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs disabled:opacity-50"
                >
                  {voiceAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  تحلیل هوشمند متن
                </button>
              </div>

              <div>
                <label className="block font-bold mb-1 text-foreground">متن گفتار / یادداشت مکالمه فارسی:</label>
                <textarea
                  rows={6}
                  value={voiceTranscriptInput}
                  onChange={(e) => setVoiceTranscriptInput(e.target.value)}
                  placeholder="مثال: آقای مهندس رضایی تماس گرفت شماره ۰۹۱۲۳۴۵۶۷۸۹ برای کابینت مدرن هایگلاس حدود ۴۵۰ میلیون تومان بودجه دارند فردا برای اندازه‌گیری پیگیری کنیم"
                  className="w-full rounded-xl border border-border bg-card p-3 text-xs leading-relaxed focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            {/* ستون چپ: پیش‌نمایش و بازبینی فیلدهای استخراج‌شده */}
            <div className="space-y-3 rounded-xl border border-border/80 bg-card p-3.5">
              <div className="font-bold text-foreground border-b border-border/70 pb-2">
                بازبینی اطلاعات استخراج‌شده پیش از ثبت
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="col-span-2">
                  <label className="block font-bold mb-1">عنوان پروژه / فرصت:</label>
                  <input
                    type="text"
                    value={voiceReviewForm.title}
                    onChange={(e) => setVoiceReviewForm({ ...voiceReviewForm, title: e.target.value })}
                    className="w-full h-8.5 rounded-lg border border-border bg-muted/30 px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">نام کارفرما:</label>
                  <input
                    type="text"
                    value={voiceReviewForm.contactName}
                    onChange={(e) => setVoiceReviewForm({ ...voiceReviewForm, contactName: e.target.value })}
                    className="w-full h-8.5 rounded-lg border border-border bg-muted/30 px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">شماره تماس:</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={voiceReviewForm.contactPhone}
                    onChange={(e) => setVoiceReviewForm({ ...voiceReviewForm, contactPhone: e.target.value })}
                    className="w-full h-8.5 rounded-lg border border-border bg-muted/30 px-2.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">مرحله پایپ‌لاین:</label>
                  <select
                    value={voiceReviewForm.stage}
                    onChange={(e) => setVoiceReviewForm({ ...voiceReviewForm, stage: e.target.value })}
                    className="w-full h-8.5 rounded-lg border border-border bg-muted/30 px-2 text-xs"
                  >
                    {STAGES.map((s) => (
                      <option key={s.key} value={s.key}>{s.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">نوع محصول / سفارش:</label>
                  <input
                    type="text"
                    value={voiceReviewForm.productType}
                    onChange={(e) => setVoiceReviewForm({ ...voiceReviewForm, productType: e.target.value })}
                    placeholder="کابینت، کمد دیواری، درب..."
                    className="w-full h-8.5 rounded-lg border border-border bg-muted/30 px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">ارزش برآوردی (ریال):</label>
                  <MoneyInput
                    value={voiceReviewForm.estimatedValue}
                    onChange={(v) => setVoiceReviewForm({ ...voiceReviewForm, estimatedValue: v })}
                    className="h-8.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">پیگیری بعدی (چند روز دیگر):</label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    dir="ltr"
                    value={voiceReviewForm.suggestedFollowUpDays}
                    onChange={(e) => setVoiceReviewForm({ ...voiceReviewForm, suggestedFollowUpDays: Number(e.target.value) || 0 })}
                    className="w-full h-8.5 rounded-lg border border-border bg-muted/30 px-2.5 text-xs font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-bold mb-1">مسئول پیگیری:</label>
                  <select
                    value={voiceReviewForm.assignedUserId}
                    onChange={(e) => setVoiceReviewForm({ ...voiceReviewForm, assignedUserId: e.target.value })}
                    className="w-full h-8.5 rounded-lg border border-border bg-muted/30 px-2 text-xs"
                  >
                    <option value="">بدون مسئول</option>
                    {assignees.map((user) => (
                      <option key={user.id} value={user.id}>{assigneeName(user)}</option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block font-bold mb-1">یادداشت تکمیلی:</label>
                  <textarea
                    rows={2}
                    value={voiceReviewForm.notes}
                    onChange={(e) => setVoiceReviewForm({ ...voiceReviewForm, notes: e.target.value })}
                    className="w-full rounded-lg border border-border bg-muted/30 p-2 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="border-t border-border/80 pt-3 gap-2">
            <button
              type="button"
              onClick={() => setVoiceModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-border bg-muted hover:bg-muted/80 text-xs font-bold"
            >
              بستن
            </button>
            <button
              type="button"
              onClick={() => createVoiceLeadMutation.mutate()}
              disabled={createVoiceLeadMutation.isPending || !voiceReviewForm.title.trim()}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
            >
              {createVoiceLeadMutation.isPending ? "در حال ثبت..." : "ثبت نهایی در پایپ‌لاین CRM"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ───────────────────────── مدال ایجاد فرصت فروش جدید (Lead Modal) ───────────────────────── */}
      <Dialog
        open={newLeadModalOpen}
        onOpenChange={(open) => {
          setNewLeadModalOpen(open);
          if (!open) setMeasurementModalMode(false);
        }}
      >
        <DialogContent className="w-[min(96vw,64rem)] max-w-none p-5" dir="rtl">
          <DialogHeader className="border-b border-border/80 pb-3">
            <DialogTitle className="font-bold text-base text-foreground flex items-center gap-2">
              {measurementModalMode ? (
                <Ruler className="w-5 h-5 text-amber-600" />
              ) : (
                <Target className="w-5 h-5 text-primary" />
              )}
              {measurementModalMode
                ? "ثبت درخواست اندازه‌گیری در محل (CRM)"
                : "ثبت فرصت فروش / پروژه جدید (CRM Deal)"}
            </DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-3">
              <label className="text-foreground block mb-1 font-bold">انتخاب مشتری پیشین (یا خالی بگذارید):</label>
              <input aria-label="جستجوی مشتری" placeholder="نام یا شماره مشتری" className="mb-2 w-full rounded-xl border bg-background p-2"
                value={customerTerm} onChange={e => {
                  setCustomerTerm(e.target.value);
                  setLeadForm(prev => ({ ...prev, customerId: "" }));
                }} />
              <select
                value={leadForm.customerId}
                onChange={(e) => {
                  const cust = customers.find((c) => c.id === e.target.value);
                  const phone = cust?.phones?.[0]?.phone || "";
                  setLeadForm({
                    ...leadForm,
                    customerId: e.target.value,
                    contactName: cust ? (cust.fullName || cust.firstName) : leadForm.contactName,
                    contactPhone: phone || leadForm.contactPhone,
                  });
                }}
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
              >
                <option value="">مشتری جدید (ثبت دستی نام و تماس)</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName || c.firstName} ({c.phones?.[0]?.phone || "بدون شماره"})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-foreground block mb-1 font-bold">نام طرف قرارداد / کارفرما:</label>
              <input
                type="text"
                value={leadForm.contactName}
                onChange={(e) => setLeadForm({ ...leadForm, contactName: e.target.value })}
                placeholder="مهندس میرزایی"
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-foreground block mb-1 font-bold">شماره همراه تماس:</label>
              <input
                type="text"
                dir="ltr"
                value={leadForm.contactPhone}
                onChange={(e) => setLeadForm({ ...leadForm, contactPhone: e.target.value })}
                placeholder="0912..."
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground font-mono focus:outline-none focus:border-primary"
              />
              {phoneKey(leadForm.contactPhone).length >= 7 && leads.some(l => !l.archivedAt && phoneKey(l.contactPhone) === phoneKey(leadForm.contactPhone)) && (
                <p role="status" className="mt-1 text-xs text-amber-700 dark:text-amber-300">این شماره در فرصت‌های فعلی وجود دارد. پیش از ثبت، تکراری نبودن پروژه را بررسی کنید.</p>
              )}
            </div>
            <div>
              <label className="text-foreground block mb-1 font-bold">عنوان پروژه یا سفارش:</label>
              <input
                type="text"
                value={leadForm.title}
                onChange={(e) => setLeadForm({ ...leadForm, title: e.target.value })}
                placeholder="کابینت مدرن و کمد دیواری"
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="text-foreground block mb-1 font-bold">مرحله شروع خط فروش:</label>
              <select
                value={leadForm.stage}
                onChange={(e) => setLeadForm({ ...leadForm, stage: e.target.value })}
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
              >
                {STAGES.map((s) => (
                  <option key={s.key} value={s.key}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-foreground block mb-1 font-bold">درصد احتمال موفقیت (برد):</label>
              <input
                type="number"
                min="0"
                max="100"
                value={leadForm.probability}
                onChange={(e) => setLeadForm({ ...leadForm, probability: Number(e.target.value) })}
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground font-mono focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-foreground block mb-1 font-bold">مسئول پیگیری:</label>
              <select
                value={leadForm.assignedUserId}
                onChange={(e) => setLeadForm({ ...leadForm, assignedUserId: e.target.value })}
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
              >
                <option value="">بدون مسئول</option>
                {assignees.map((user) => (
                  <option key={user.id} value={user.id}>{assigneeName(user)}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-foreground block mb-1 font-bold">منبع ورود سرنخ:</label>
              <select
                value={leadForm.source}
                onChange={(e) => setLeadForm({ ...leadForm, source: e.target.value })}
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
              >
                <option value="">انتخاب منبع...</option>
                {Object.entries(SOURCES).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-foreground block mb-1 font-bold">اولویت پیگیری:</label>
              <select
                value={leadForm.priority}
                onChange={(e) => setLeadForm({ ...leadForm, priority: e.target.value })}
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
              >
                {Object.entries(PRIORITIES).map(([key, p]) => (
                  <option key={key} value={key}>{p.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="crm-deal-estimate" className="text-foreground block mb-1 font-bold">ارزش برآوردی ({estimateUnit === "RIAL" ? "ریال" : "تومان"})</label>
              <div className="flex items-center gap-1.5">
                <MoneyInput key={estimateUnit} id="crm-deal-estimate" rialDisplayUnit={estimateUnit} value={leadForm.estimatedValue}
                  onChange={(estimatedValue) => setLeadForm((form) => ({ ...form, estimatedValue }))} className="min-w-0 flex-1" />
                <button type="button" className="rounded-lg border px-2 py-1.5 text-[11px] font-bold shrink-0" onClick={() => setEstimateUnit(estimateUnit === "RIAL" ? "TOMAN" : "RIAL")}>
                  {estimateUnit === "RIAL" ? "تومان" : "ریال"}
                </button>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="text-foreground block mb-1 font-bold">تاریخ و ساعت پیگیری بعدی:</label>
              <div className="flex items-center gap-2">
                <JalaliDateInput
                  value={leadForm.nextFollowUpDate || undefined}
                  onChange={(iso) => setLeadForm({ ...leadForm, nextFollowUpDate: iso })}
                />
                <TimeInput
                  value={leadForm.nextFollowUpTime}
                  onChange={(time) => setLeadForm({ ...leadForm, nextFollowUpTime: time })}
                  aria-label="ساعت پیگیری بعدی"
                />
              </div>
            </div>
            <div>
              <label className="text-foreground block mb-1 font-bold">تاریخ تخمینی بستن معامله:</label>
              <JalaliDateInput
                value={leadForm.expectedCloseDate || undefined}
                onChange={(iso) => setLeadForm({ ...leadForm, expectedCloseDate: iso })}
              />
            </div>

            <div className="sm:col-span-3">
              <label className="text-foreground block mb-1 font-bold">یادداشت و نیازمندی اولیه:</label>
              <textarea
                rows={2}
                value={leadForm.notes}
                onChange={(e) => setLeadForm({ ...leadForm, notes: e.target.value })}
                placeholder="نیازمندی‌ها، متراژ حدودی، نوع ام‌دی‌اف، رنگ و سبک کارفرما..."
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <DialogFooter className="pt-3 border-t border-border/80 gap-2">
            <button
              onClick={() => setNewLeadModalOpen(false)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border bg-muted hover:bg-muted/80 text-foreground text-xs font-bold transition-colors"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </button>
            <button
              onClick={() => createLeadMutation.mutate()}
              disabled={createLeadMutation.isPending || !leadForm.contactName || !leadForm.title}
              className="px-5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold disabled:opacity-50"
            >
              {createLeadMutation.isPending ? "در حال ثبت..." : "افزودن به پایپ‌لاین"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {orderLead && <ModernOrderWizard open={!!orderLead} sourceLead={orderLead} onClose={() => setOrderLead(null)} onSuccess={() => { queryClient.invalidateQueries({ queryKey: ["crm-leads"] }); }} />}
      {/* ───────────────────────── مدال پرونده لید و تاریخچه پیگیری‌ها ───────────────────────── */}
      <Dialog open={leadDetailModalOpen && !!selectedLead} onOpenChange={(v) => setLeadDetailModalOpen(v)}>
        <DialogContent className="w-[min(96vw,64rem)] max-w-none p-5" dir="rtl">
          {selectedLead && (
            <>
              <DialogHeader className="border-b border-border/80 pb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <DialogTitle className="font-bold text-base text-foreground">{selectedLead.title}</DialogTitle>
                  {(() => {
                    const meta = PRIORITIES[selectedLead.priority || "NORMAL"] || PRIORITIES.NORMAL;
                    return (
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${meta.color}`}>
                        اولویت {meta.label}
                      </span>
                    );
                  })()}
                  {selectedLead.archivedAt && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold border bg-muted text-muted-foreground border-border">
                      بایگانی‌شده
                    </span>
                  )}
                </div>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  کارفرما: {selectedLead.contactName} ({selectedLead.contactPhone})
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button type="button" className="rounded-xl bg-primary p-2.5 text-xs text-primary-foreground font-bold" onClick={() => { setOrderLead(selectedLead); setLeadDetailModalOpen(false); }}>ثبت / سفارش ساخت</button>
                <button
                  type="button"
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-primary/5 p-2.5 text-xs font-bold text-primary transition-colors hover:bg-primary/10"
                  onClick={() => {
                    setLeadDetailModalOpen(false);
                    router.push(crmAppointmentLaunchUrl(selectedLead));
                  }}
                >
                  <Calendar className="size-3.5" />
                  ثبت قرار / بازدید
                </button>
                <button
                  type="button"
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-500/10"
                  onClick={() => {
                    setLeadDetailModalOpen(false);
                    router.push("/admin/documents");
                  }}
                >
                  <Receipt className="size-3.5" />
                  اسناد و پیش‌فاکتورها
                </button>
                <button
                  type="button"
                  onClick={() => openLeadEdit(selectedLead)}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-border bg-muted/40 p-2.5 text-xs font-bold text-foreground hover:bg-muted transition-colors"
                >
                  <Save className="size-3.5" />
                  ویرایش پرونده
                </button>
              </div>
              {selectedLead.archivedAt ? (
                <button
                  type="button"
                  onClick={() => restoreLeadMutation.mutate(selectedLead)}
                  disabled={restoreLeadMutation.isPending}
                  className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 transition-colors"
                >
                  <RotateCcw className="size-4" />
                  بازگردانی از بایگانی
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => archiveLeadMutation.mutate(selectedLead)}
                  disabled={archiveLeadMutation.isPending}
                  className="flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 transition-colors"
                >
                  <Archive className="size-4" />
                  بایگانی پرونده
                </button>
              )}

            {/* مشخصات لید */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-muted/30 p-3.5 rounded-xl border border-border/70 text-xs">
              <div>
                <span className="text-muted-foreground block">مرحله فعلی:</span>
                <span className="font-bold text-amber-600 dark:text-amber-400">
                  {STAGES.find((s) => s.key === selectedLead.stage)?.label}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">ارزش پروژه:</span>
                <span className="font-bold font-mono text-emerald-600 dark:text-emerald-400">
                  {selectedLead.estimatedValue
                    ? `${(selectedLead.estimatedValue / 10000000).toLocaleString("fa-IR")} م.تومان`
                    : "—"}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">احتمال برد:</span>
                <span className="font-bold font-mono text-primary">{selectedLead.probability || 50}٪</span>
              </div>
              <div>
                <span className="text-muted-foreground block">مسئول پیگیری:</span>
                <span className="font-bold text-foreground">{assigneeName(selectedLead.assignedUser)}</span>
              </div>
              <div>
                <span className="text-muted-foreground block">پیگیری بعدی:</span>
                <span className="font-bold font-mono text-foreground">
                  {selectedLead.nextFollowUp
                    ? new Date(selectedLead.nextFollowUp).toLocaleDateString("fa-IR")
                    : "تعیین نشده"}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">منبع سرنخ:</span>
                <span className="font-bold text-foreground">
                  {selectedLead.source ? SOURCES[selectedLead.source] || selectedLead.source : "ثبت دستی"}
                </span>
              </div>
              {selectedLead.expectedCloseDate && (
                <div>
                  <span className="text-muted-foreground block">تاریخ تخمینی بستن:</span>
                  <span className="font-bold font-mono text-foreground">
                    {new Date(selectedLead.expectedCloseDate).toLocaleDateString("fa-IR")}
                  </span>
                </div>
              )}
              {selectedLead.stage === "LOST" && selectedLead.lostReason && (
                <div className="sm:col-span-2">
                  <span className="text-muted-foreground block">دلیل باخت:</span>
                  <span className="font-bold text-rose-600 dark:text-rose-400">{selectedLead.lostReason}</span>
                </div>
              )}
              {selectedLead.sourceTranscript && (
                <div className="sm:col-span-3 rounded-lg border border-indigo-500/30 bg-indigo-500/5 p-2.5">
                  <span className="text-indigo-700 dark:text-indigo-300 font-bold flex items-center gap-1 mb-1">
                    <Mic className="w-3.5 h-3.5" /> متن رونویسی صوتی ثبت‌شده:
                  </span>
                  <p className="text-foreground leading-relaxed">{selectedLead.sourceTranscript}</p>
                </div>
              )}
            </div>

            {/* پنل ویرایش پرونده */}
            {leadEditOpen && (
              <div className="bg-muted/40 p-3.5 rounded-xl border border-primary/30 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-foreground flex items-center gap-1.5">
                    <Save className="w-4 h-4 text-primary" />
                    ویرایش اطلاعات فرصت فروش
                  </h4>
                  <button
                    onClick={() => setLeadEditOpen(false)}
                    className="text-muted-foreground hover:text-foreground"
                    title="بستن فرم ویرایش"
                  >
                    ✕
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-foreground block mb-1 font-bold">عنوان پروژه:</label>
                    <input
                      type="text"
                      value={leadEditForm.title}
                      onChange={(e) => setLeadEditForm({ ...leadEditForm, title: e.target.value })}
                      className="w-full bg-card border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="text-foreground block mb-1 font-bold">مرحله فروش:</label>
                    <select
                      value={leadEditForm.stage}
                      onChange={(e) => setLeadEditForm({ ...leadEditForm, stage: e.target.value })}
                      className="w-full bg-card border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                    >
                      {STAGES.map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-foreground block mb-1 font-bold">نام کارفرما:</label>
                    <input
                      type="text"
                      value={leadEditForm.contactName}
                      onChange={(e) => setLeadEditForm({ ...leadEditForm, contactName: e.target.value })}
                      className="w-full bg-card border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="text-foreground block mb-1 font-bold">شماره تماس:</label>
                    <input
                      type="text"
                      value={leadEditForm.contactPhone}
                      onChange={(e) => setLeadEditForm({ ...leadEditForm, contactPhone: e.target.value })}
                      className="w-full bg-card border border-border/80 rounded-xl px-3 py-2 text-foreground font-mono focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="text-foreground block mb-1 font-bold">مسئول پیگیری:</label>
                    <select
                      value={leadEditForm.assignedUserId}
                      onChange={(e) => setLeadEditForm({ ...leadEditForm, assignedUserId: e.target.value })}
                      className="w-full bg-card border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                    >
                      <option value="">بدون مسئول</option>
                      {assignees.map((user) => (
                        <option key={user.id} value={user.id}>
                          {assigneeName(user)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-foreground block mb-1 font-bold">منبع سرنخ:</label>
                    <select
                      value={leadEditForm.source}
                      onChange={(e) => setLeadEditForm({ ...leadEditForm, source: e.target.value })}
                      className="w-full bg-card border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                    >
                      <option value="">بدون منبع</option>
                      {Object.entries(SOURCES).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-foreground block mb-1 font-bold">اولویت:</label>
                    <select
                      value={leadEditForm.priority}
                      onChange={(e) => setLeadEditForm({ ...leadEditForm, priority: e.target.value })}
                      className="w-full bg-card border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                    >
                      {Object.entries(PRIORITIES).map(([key, p]) => (
                        <option key={key} value={key}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-foreground block mb-1 font-bold">درصد احتمال برد:</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={leadEditForm.probability}
                      onChange={(e) => setLeadEditForm({ ...leadEditForm, probability: Number(e.target.value) })}
                      className="w-full bg-card border border-border/80 rounded-xl px-3 py-2 text-foreground font-mono focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-foreground block mb-1 font-bold">ارزش برآوردی ({editEstimateUnit === "RIAL" ? "ریال" : "تومان"})</label>
                  <div className="flex items-center gap-2">
                    <MoneyInput
                      key={editEstimateUnit}
                      rialDisplayUnit={editEstimateUnit}
                      value={leadEditForm.estimatedValue}
                      onChange={(estimatedValue) => setLeadEditForm((form) => ({ ...form, estimatedValue }))}
                      className="min-w-0 flex-1"
                    />
                    <button
                      type="button"
                      className="rounded-lg border px-3 py-2 text-sm font-bold"
                      onClick={() => setEditEstimateUnit(editEstimateUnit === "RIAL" ? "TOMAN" : "RIAL")}
                    >
                      {editEstimateUnit === "RIAL" ? "تبدیل به تومان" : "تبدیل به ریال"}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-foreground block mb-1 font-bold">پیگیری بعدی:</label>
                    <div className="flex items-center gap-2">
                      <JalaliDateInput
                        value={leadEditForm.nextFollowUpDate || undefined}
                        onChange={(iso) => setLeadEditForm({ ...leadEditForm, nextFollowUpDate: iso })}
                      />
                      <TimeInput
                        value={leadEditForm.nextFollowUpTime}
                        onChange={(time) => setLeadEditForm({ ...leadEditForm, nextFollowUpTime: time })}
                        aria-label="ساعت پیگیری بعدی"
                      />
                      {leadEditForm.nextFollowUpDate && (
                        <button
                          type="button"
                          onClick={() => setLeadEditForm({ ...leadEditForm, nextFollowUpDate: "" })}
                          className="text-[10px] text-muted-foreground hover:text-rose-500"
                        >
                          پاک‌کردن
                        </button>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="text-foreground block mb-1 font-bold">تاریخ تخمینی بستن معامله:</label>
                    <div className="flex items-center gap-2">
                      <JalaliDateInput
                        value={leadEditForm.expectedCloseDate || undefined}
                        onChange={(iso) => setLeadEditForm({ ...leadEditForm, expectedCloseDate: iso })}
                      />
                      {leadEditForm.expectedCloseDate && (
                        <button
                          type="button"
                          onClick={() => setLeadEditForm({ ...leadEditForm, expectedCloseDate: "" })}
                          className="text-[10px] text-muted-foreground hover:text-rose-500"
                        >
                          پاک‌کردن
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {leadEditForm.stage === "LOST" && (
                  <div>
                    <label className="text-foreground block mb-1 font-bold">دلیل باخت معامله:</label>
                    <input
                      type="text"
                      value={leadEditForm.lostReason}
                      onChange={(e) => setLeadEditForm({ ...leadEditForm, lostReason: e.target.value })}
                      placeholder="قیمت بالاتر رقیب، انصراف کارفرما، تغییر نقشه..."
                      className="w-full bg-card border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                    />
                  </div>
                )}

                <div>
                  <label className="text-foreground block mb-1 font-bold">یادداشت و نیازمندی:</label>
                  <textarea
                    rows={3}
                    value={leadEditForm.notes}
                    onChange={(e) => setLeadEditForm({ ...leadEditForm, notes: e.target.value })}
                    className="w-full bg-card border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setLeadEditOpen(false)}
                    className="px-4 py-1.5 rounded-xl border border-border bg-card text-foreground font-bold hover:bg-muted transition-colors"
                  >
                    انصراف
                  </button>
                  <button
                    onClick={() => updateLeadMutation.mutate()}
                    disabled={updateLeadMutation.isPending || !leadEditForm.title.trim()}
                    className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold disabled:opacity-50 transition-colors"
                  >
                    <Save className="size-3.5" />
                    {updateLeadMutation.isPending ? "در حال ذخیره..." : "ذخیره تغییرات"}
                  </button>
                </div>
              </div>
            )}

            {/* ثبت پیگیری و اقدام جدید */}
            <div className="bg-muted/40 p-3.5 rounded-xl border border-border/80 space-y-3">
              <h4 className="font-bold text-xs text-foreground flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                ثبت اقدام و پیگیری جدید (تماس، برداشت پلان، رندر، مذاکره)
              </h4>

              <div className="grid grid-cols-3 gap-2">
                <select
                  value={activityForm.activityType}
                  onChange={(e) => setActivityForm({ ...activityForm, activityType: e.target.value as any })}
                  className="bg-card border border-border/80 rounded-xl px-2.5 py-1.5 text-xs text-foreground"
                >
                  <option value="CALL">تماس تلفنی</option>
                  <option value="MEASUREMENT_VISIT">برداشت پلان در محل</option>
                  <option value="MEETING">مذاکره حضوری</option>
                  <option value="NOTE">یادداشت فنی / رندر</option>
                  <option value="STATUS_CHANGE">تغییر وضعیت</option>
                </select>

                <input
                  type="text"
                  placeholder="شرح نتیجه پیگیری..."
                  value={activityForm.description}
                  onChange={(e) => setActivityForm({ ...activityForm, description: e.target.value })}
                  className="col-span-2 bg-card border border-border/80 rounded-xl px-3 py-1.5 text-xs text-foreground"
                />
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => addActivityMutation.mutate()}
                  disabled={addActivityMutation.isPending || !activityForm.description.trim()}
                  className="px-4 py-1.5 bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-xs rounded-xl disabled:opacity-50 transition-colors"
                >
                  ثبت اقدام در پرونده
                </button>
              </div>
            </div>

            {/* قرارها و بازدیدهای مرتبط */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-xs text-foreground flex items-center gap-1.5">
                  <Calendar className="size-3.5 text-primary" />
                  قرارها و بازدیدهای مرتبط
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setLeadDetailModalOpen(false);
                    router.push(crmAppointmentLaunchUrl(selectedLead));
                  }}
                  className="text-[11px] font-bold text-primary hover:underline"
                >
                  + قرار جدید
                </button>
              </div>
              {(activeLead?.appointments ?? []).length > 0 ? (
                <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
                  {(activeLead?.appointments ?? []).map((appt) => (
                    <button
                      key={appt.id}
                      type="button"
                      onClick={() => {
                        setLeadDetailModalOpen(false);
                        router.push(`/admin/appointments?open=${encodeURIComponent(appt.id)}`);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-border/80 bg-card px-3 py-2 text-start text-xs hover:bg-muted/50 transition-colors"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: appt.type?.color || "#64748b" }}
                        />
                        <span className="truncate font-semibold text-foreground">{appt.title}</span>
                        {appt.type?.title && (
                          <span className="shrink-0 text-[10px] text-muted-foreground">({appt.type.title})</span>
                        )}
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-mono text-muted-foreground">
                          {new Date(appt.startTime).toLocaleDateString("fa-IR")}{" "}
                          {new Date(appt.startTime).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            APPOINTMENT_STATUS_COLORS[appt.status as AppointmentStatus] ?? "bg-muted text-muted-foreground"
                          }`}
                        >
                          {APPOINTMENT_STATUS_LABELS[appt.status as AppointmentStatus] ?? appt.status}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">هنوز قراری برای این فرصت ثبت نشده است.</p>
              )}
            </div>

            {/* تاریخچه پیگیری‌ها */}
            <div className="space-y-2">
              <h4 className="font-bold text-xs text-foreground">سوابق پیگیری‌های انجام‌شده:</h4>
              <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                {(activeLead?.activities || []).map((act) => (
                  <div
                    key={act.id}
                    className="p-2.5 rounded-xl bg-card border border-border/80 text-xs flex items-center justify-between shadow-2xs"
                  >
                    <div>
                      <span className="font-bold text-amber-600 dark:text-amber-400 text-[11px] ml-2">
                        [{act.activityType === "CALL" ? "تماس تلفنی" : act.activityType === "MEASUREMENT_VISIT" ? "برداشت اندازه" : act.activityType === "MEETING" ? "جلسه حضوری" : "یادداشت"}]
                      </span>
                      <span className="text-foreground">{act.description || act.title}</span>
                    </div>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {new Date(act.createdAt).toLocaleDateString("fa-IR")}
                    </span>
                  </div>
                ))}
                {(!activeLead?.activities || activeLead?.activities.length === 0) && (
                  <p className="text-xs text-muted-foreground text-center py-2">هنوز پیگیری ثبت نشده است.</p>
                )}
              </div>
            </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ───────────────────────── مدال ایجاد تیکت پشتیبانی جدید ───────────────────────── */}
      <Dialog open={newTicketModalOpen} onOpenChange={setNewTicketModalOpen}>
        <DialogContent className="w-[min(96vw,58rem)] max-w-none p-5" dir="rtl">
          <DialogHeader className="border-b border-border/80 pb-3">
            <DialogTitle className="font-bold text-base text-foreground flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              ثبت تیکت خدمات پس از فروش و گارانتی
            </DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-foreground block mb-1 font-bold">مشتری کارفرما:</label>
              <input aria-label="جستجوی مشتری" placeholder="نام یا شماره مشتری" className="mb-2 w-full rounded-xl border bg-background p-2"
                value={customerTerm} onChange={e => {
                  setCustomerTerm(e.target.value);
                  setTicketForm(prev => ({ ...prev, customerId: "" }));
                }} />
              <select
                value={ticketForm.customerId}
                onChange={(e) => setTicketForm({ ...ticketForm, customerId: e.target.value })}
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
              >
                <option value="">انتخاب مشتری...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName || c.firstName} ({c.phones?.[0]?.phone || "بدون شماره"})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-foreground block mb-1 font-bold">موضوع تیکت:</label>
              <input
                type="text"
                value={ticketForm.subject}
                onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
                placeholder="ریگلاژ درب‌ها، ریل آرام‌بند یا تعویض لولا"
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
              />
            </div>

            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-foreground block mb-1 font-bold">اولویت تیکت:</label>
                <select
                  value={ticketForm.priority}
                  onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })}
                  className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                >
                  {Object.entries(TICKET_PRIORITIES).map(([key, label]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-foreground block mb-1 font-bold">دستهٔ تیکت:</label>
                <select
                  value={ticketForm.category}
                  onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
                  className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                >
                  <option value="">انتخاب دسته...</option>
                  {Object.entries(TICKET_CATEGORIES).map(([key, label]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-foreground block mb-1 font-bold">مسئول رسیدگی:</label>
                <select
                  value={ticketForm.assignedUserId}
                  onChange={(e) => setTicketForm({ ...ticketForm, assignedUserId: e.target.value })}
                  className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                >
                  <option value="">بدون مسئول</option>
                  {assignees.map((user) => (
                    <option key={user.id} value={user.id}>{assigneeName(user)}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="sm:col-span-2 flex items-center gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={ticketForm.warrantyCovered}
                  onCheckedChange={(checked) => setTicketForm({ ...ticketForm, warrantyCovered: checked === true })}
                />
                <span className="text-foreground font-bold">مشمول گارانتی دیجیتال ۲۴ ماهه کاردو</span>
              </label>
            </div>

            <div className="sm:col-span-2">
              <label className="text-foreground block mb-1 font-bold">شرح پیام یا درخواست:</label>
              <textarea
                rows={3}
                value={ticketForm.message}
                onChange={(e) => setTicketForm({ ...ticketForm, message: e.target.value })}
                placeholder="توضیح کامل درخواست کارفرما..."
                className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <DialogFooter className="pt-3 border-t border-border/80 gap-2">
            <button
              onClick={() => setNewTicketModalOpen(false)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border bg-muted hover:bg-muted/80 text-foreground text-xs font-bold transition-colors"
            >
              <ArrowRight className="size-4" />
              بازگشت
            </button>
            <button
              onClick={() => createTicketMutation.mutate()}
              disabled={createTicketMutation.isPending || !ticketForm.customerId || !ticketForm.subject || !ticketForm.message}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
            >
              {createTicketMutation.isPending ? "در حال ثبت..." : "ثبت تیکت"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
