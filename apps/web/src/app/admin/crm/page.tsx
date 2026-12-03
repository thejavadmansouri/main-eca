"use client";

import { MoneyInput } from "@/components/money-input";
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
} from "lucide-react";
import { ModernOrderWizard } from "@/components/wood/modern-order-wizard";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { useToast } from "@/hooks/use-toast";
import {
  getCrmLeads,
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
} from "@/lib/api";
import { crmAppointmentLaunchUrl } from "@/lib/appointment-launch";
import type {
  CrmLeadRow,
  CrmLeadActivityRow,
  CrmAssigneeRow,
  CustomerTicketRow,
  Customer,
} from "@/lib/types";

const STAGES = [
  { key: "LEAD", label: "تماس اولیه و سرنخ", color: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30", dot: "bg-blue-500", defaultProb: 25 },
  { key: "MEASUREMENT", label: "برداشت پلان در محل", color: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30", dot: "bg-indigo-500", defaultProb: 40 },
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
  REFERRAL: "معرفی مشتری",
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

  // Primary Navigation: Kanban vs Table vs Agenda vs Tickets
  const [estimateUnit, setEstimateUnit] = React.useState<"RIAL" | "TOMAN">("RIAL");
  const [activeTab, setActiveTab] = React.useState<"kanban" | "table" | "agenda" | "tickets">("kanban");
  
  // Search & Filter State
  const [searchQuery, setSearchQuery] = React.useState("");
  const [stageFilter, setStageFilter] = React.useState<string>("ALL");
  const [probFilter, setProbFilter] = React.useState<string>("ALL");
  const [staleFilter, setStaleFilter] = React.useState<boolean>(false);
  const [assigneeFilter, setAssigneeFilter] = React.useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = React.useState<string>("ALL");
  const [archivedFilter, setArchivedFilter] = React.useState<"active" | "archived" | "all">("active");

  // Agenda Tasks Local Completion State
  const [completedAgendaIds, setCompletedAgendaIds] = React.useState<Record<string, boolean>>({});

  // Lead Modal States
  const [orderLead, setOrderLead] = React.useState<CrmLeadRow | null>(null);
  const [newLeadModalOpen, setNewLeadModalOpen] = React.useState(false);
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
  const { data: leads = [], isLoading: isLoadingLeads } = useQuery({
    queryKey: ["crm-leads", searchQuery, archivedFilter],
    queryFn: () =>
      getCrmLeads({
        search: searchQuery,
        includeArchived: archivedFilter !== "active",
      }),
  });

  const { data: tickets = [], isLoading: isLoadingTickets } = useQuery({
    queryKey: ["crm-tickets"],
    queryFn: () => getCrmTickets(),
  });

  const { data: customers = [] } = useQuery({
    queryKey: ["customers-list-crm"],
    queryFn: () => searchCustomers("", 100),
  });

  const { data: assignees = [] } = useQuery<CrmAssigneeRow[]>({
    queryKey: ["crm-assignees"],
    queryFn: () => getCrmAssignees(),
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
      setNewLeadModalOpen(false);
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
        prev ? { ...prev, messages: [...(prev.messages || []), msg] } : prev,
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
  const agendaLeads = [...leads].sort((a, b) => {
    const at = a.nextFollowUp ? new Date(a.nextFollowUp).getTime() : Number.MAX_SAFE_INTEGER;
    const bt = b.nextFollowUp ? new Date(b.nextFollowUp).getTime() : Number.MAX_SAFE_INTEGER;
    return at - bt;
  });

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto bg-background text-foreground" dir="rtl">
      {/* ───────────────────────── هدر صفحه (تم هماهنگ با سیستم) ───────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-card border border-border/80 rounded-2xl p-6 shadow-xs relative overflow-hidden">
        <div className="relative z-10 flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shadow-xs">
            <Target className="w-8 h-8" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl font-black text-foreground tracking-tight">مدیریت ارتباط با مشتریان و خط فروش (CRM)</h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary/10 text-primary border border-primary/20">
                پایپ‌لاین پروژه‌های صنایع چوب و کابینت
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              پیش‌بینی هوشمند درآمد وزنی، مدیریت مراحل اندازه‌گیری و رندر ۳D، قرارداد و گارانتی دیجیتال ۲۴ ماهه
            </p>
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => setNewTicketModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-muted/60 hover:bg-muted text-foreground font-semibold text-xs border border-border transition-all"
          >
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ثبت تیکت / گارانتی
          </button>
          <button
            onClick={() => setNewLeadModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs shadow-xs transition-all hover:scale-[1.01]"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            ثبت فرصت فروش جدید (Deal)
          </button>
        </div>
      </div>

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
            جدول داده‌ها و تحلیل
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
        </div>

        {/* فیلترها و جستجو */}
        <div className="flex items-center gap-2 flex-wrap">
          {activeTab !== "tickets" && (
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
            <Search className="w-3.5 h-3.5 absolute right-3 top-2.5 text-muted-foreground" />
            <input
              type="text"
              placeholder="جستجوی پروژه، کارفرما..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-muted/40 border border-border/80 rounded-xl pr-8 pl-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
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
                {filteredLeads.map((lead) => {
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
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
                const isCompleted = completedAgendaIds[lead.id];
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
                        onClick={() => {
                          setCompletedAgendaIds({
                            ...completedAgendaIds,
                            [lead.id]: !isCompleted,
                          });
                          toast({
                            title: isCompleted ? "پیگیری به وضعیت باز برگشت" : "اقدام روزانه انجام شد",
                            description: `پروژه: ${lead.title}`,
                          });
                        }}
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

            <div className="space-y-2 max-h-[550px] overflow-y-auto pr-1">
              {tickets.map((ticket) => {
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
              {tickets.length === 0 && (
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
                    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ticketReplyInternal}
                        onChange={(e) => setTicketReplyInternal(e.target.checked)}
                        className="w-3.5 h-3.5 rounded border-border"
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

      {/* ───────────────────────── مدال ایجاد فرصت فروش جدید (Lead Modal) ───────────────────────── */}
      {newLeadModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl p-6 sm:p-8 w-[96vw] max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-border/80 pb-3">
              <h3 className="font-bold text-base sm:text-lg text-foreground flex items-center gap-2">
                <Target className="w-5 h-5 text-primary" />
                ثبت فرصت فروش / پروژه جدید (CRM Deal)
              </h3>
              <button
                onClick={() => setNewLeadModalOpen(false)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border hover:bg-muted text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="text-foreground block mb-1 font-bold">انتخاب مشتری پیشین (یا خالی بگذارید):</label>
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    value={leadForm.contactPhone}
                    onChange={(e) => setLeadForm({ ...leadForm, contactPhone: e.target.value })}
                    placeholder="0912..."
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground font-mono focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div>
                <label className="text-foreground block mb-1 font-bold">عنوان پروژه یا سفارش:</label>
                <input
                  type="text"
                  value={leadForm.title}
                  onChange={(e) => setLeadForm({ ...leadForm, title: e.target.value })}
                  placeholder="مثال: کابینت مدرن AGT و کمد دیواری واحد ۴"
                  className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-foreground block mb-1 font-bold">مرحله شروع خط فروش:</label>
                  <select
                    value={leadForm.stage}
                    onChange={(e) => setLeadForm({ ...leadForm, stage: e.target.value })}
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                  >
                    {STAGES.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-foreground block mb-1 font-bold">منبع ورود سرنخ:</label>
                  <select
                    value={leadForm.source}
                    onChange={(e) => setLeadForm({ ...leadForm, source: e.target.value })}
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                  >
                    <option value="">انتخاب منبع...</option>
                    {Object.entries(SOURCES).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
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
                      <option key={key} value={key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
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
                      <option key={user.id} value={user.id}>
                        {assigneeName(user)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-foreground block mb-1 font-bold">تاریخ پیگیری بعدی:</label>
                  <div className="flex items-center gap-2">
                    <JalaliDateInput
                      value={leadForm.nextFollowUpDate || undefined}
                      onChange={(iso) => setLeadForm({ ...leadForm, nextFollowUpDate: iso })}
                    />
                    <input
                      type="time"
                      value={leadForm.nextFollowUpTime}
                      onChange={(e) => setLeadForm({ ...leadForm, nextFollowUpTime: e.target.value })}
                      className="bg-muted/40 border border-border/80 rounded-xl px-2 py-1.5 text-xs text-foreground font-mono focus:outline-none focus:border-primary"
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
              </div>

              <div>
                <label htmlFor="crm-deal-estimate" className="text-foreground block mb-1 font-bold">ارزش برآوردی ({estimateUnit === "RIAL" ? "ریال" : "تومان"})</label>
                <div className="flex items-center gap-2">
                  <MoneyInput key={estimateUnit} id="crm-deal-estimate" rialDisplayUnit={estimateUnit} value={leadForm.estimatedValue}
                    onChange={(estimatedValue) => setLeadForm((form) => ({ ...form, estimatedValue }))} className="min-w-0 flex-1" />
                  <button type="button" className="rounded-lg border px-3 py-2 text-sm font-bold" onClick={() => setEstimateUnit(estimateUnit === "RIAL" ? "TOMAN" : "RIAL")}>
                    {estimateUnit === "RIAL" ? "تبدیل به تومان" : "تبدیل به ریال"}
                  </button>
                </div>
              </div>

              <div>
                <label className="text-foreground block mb-1 font-bold">یادداشت و نیازمندی اولیه:</label>
                <textarea
                  rows={3}
                  value={leadForm.notes}
                  onChange={(e) => setLeadForm({ ...leadForm, notes: e.target.value })}
                  placeholder="نیازمندی‌ها، متراژ حدودی، نوع ام‌دی‌اف، رنگ و سبک کارفرما..."
                  className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-border/80">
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
            </div>
          </div>
        </div>
      )}

      <ModernOrderWizard open={!!orderLead} sourceLead={orderLead} onClose={() => setOrderLead(null)} onSuccess={() => { queryClient.invalidateQueries({ queryKey: ["crm-leads"] }); }} />
      {/* ───────────────────────── مدال پرونده لید و تاریخچه پیگیری‌ها ───────────────────────── */}
      {leadDetailModalOpen && selectedLead && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl p-6 w-full max-w-2xl shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border/80 pb-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-base text-foreground">{selectedLead.title}</h3>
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
                <p className="text-xs text-muted-foreground mt-0.5">
                  کارفرما: {selectedLead.contactName} ({selectedLead.contactPhone})
                </p>
              </div>
              <button
                onClick={() => setLeadDetailModalOpen(false)}
                className="text-muted-foreground hover:text-foreground text-sm"
              >
                ✕
              </button>
            </div>

            <button type="button" className="w-full rounded-xl bg-primary p-3 text-primary-foreground font-bold" onClick={() => { setOrderLead(selectedLead); setLeadDetailModalOpen(false); }}>ثبت یا بازکردن سفارش ساخت این فرصت</button>
            <button
              type="button"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3 font-bold text-primary transition-colors hover:bg-primary/10"
              onClick={() => {
                setLeadDetailModalOpen(false);
                router.push(crmAppointmentLaunchUrl(selectedLead));
              }}
            >
              <Calendar className="size-4" />
              ثبت قرار / بازدید برای این فرصت
            </button>

            {/* اقدامات مدیریتی پرونده */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => openLeadEdit(selectedLead)}
                className="flex items-center justify-center gap-2 rounded-xl border border-border bg-muted/40 p-2.5 text-xs font-bold text-foreground hover:bg-muted transition-colors"
              >
                <Save className="size-4" />
                ویرایش اطلاعات پرونده
              </button>
              {selectedLead.archivedAt ? (
                <button
                  type="button"
                  onClick={() => restoreLeadMutation.mutate(selectedLead)}
                  disabled={restoreLeadMutation.isPending}
                  className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 transition-colors"
                >
                  <RotateCcw className="size-4" />
                  بازگردانی از بایگانی
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => archiveLeadMutation.mutate(selectedLead)}
                  disabled={archiveLeadMutation.isPending}
                  className="flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 transition-colors"
                >
                  <Archive className="size-4" />
                  بایگانی پرونده
                </button>
              )}
            </div>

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
                      <input
                        type="time"
                        value={leadEditForm.nextFollowUpTime}
                        onChange={(e) => setLeadEditForm({ ...leadEditForm, nextFollowUpTime: e.target.value })}
                        className="bg-card border border-border/80 rounded-xl px-2 py-1.5 text-xs text-foreground font-mono focus:outline-none focus:border-primary"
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

            {/* تاریخچه پیگیری‌ها */}
            <div className="space-y-2">
              <h4 className="font-bold text-xs text-foreground">سوابق پیگیری‌های انجام‌شده:</h4>
              <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                {(selectedLead.activities || []).map((act) => (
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
                {(!selectedLead.activities || selectedLead.activities.length === 0) && (
                  <p className="text-xs text-muted-foreground text-center py-2">هنوز پیگیری ثبت نشده است.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ───────────────────────── مدال ایجاد تیکت پشتیبانی جدید ───────────────────────── */}
      {newTicketModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl p-6 sm:p-8 w-[96vw] max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-border/80 pb-3">
              <h3 className="font-bold text-base sm:text-lg text-foreground flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                ثبت تیکت خدمات پس از فروش و گارانتی
              </h3>
              <button
                onClick={() => setNewTicketModalOpen(false)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border hover:bg-muted text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="text-foreground block mb-1 font-bold">مشتری کارفرما:</label>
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-foreground block mb-1 font-bold">اولویت تیکت:</label>
                  <select
                    value={ticketForm.priority}
                    onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })}
                    className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                  >
                    {Object.entries(TICKET_PRIORITIES).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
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
                      <option key={key} value={key}>
                        {label}
                      </option>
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
                      <option key={user.id} value={user.id}>
                        {assigneeName(user)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ticketForm.warrantyCovered}
                    onChange={(e) => setTicketForm({ ...ticketForm, warrantyCovered: e.target.checked })}
                    className="w-4 h-4 rounded text-emerald-600 border-border"
                  />
                  <span className="text-foreground font-bold">مشمول گارانتی دیجیتال ۲۴ ماهه کاردو</span>
                </label>
              </div>

              <div>
                <label className="text-foreground block mb-1 font-bold">شرح پیام یا درخواست:</label>
                <textarea
                  rows={4}
                  value={ticketForm.message}
                  onChange={(e) => setTicketForm({ ...ticketForm, message: e.target.value })}
                  placeholder="توضیح کامل درخواست کارفرما..."
                  className="w-full bg-muted/40 border border-border/80 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-border/80">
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
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
