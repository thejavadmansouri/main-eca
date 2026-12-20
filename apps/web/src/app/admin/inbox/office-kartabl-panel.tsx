"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CheckCircle2,
  ClipboardList,
  FileText,
  Forward,
  History,
  Lock,
  Mail,
  Plus,
  Reply,
  RotateCcw,
  Search,
  Send,
  Settings2,
  XCircle,
} from "lucide-react";

import {
  archiveCorrespondence,
  cancelAdminRequest,
  createAdminRequest,
  createCorrespondence,
  createWorkflowTemplate,
  decideAdminRequest,
  getAdminRequestDetail,
  getCorrespondenceDetail,
  getOfficeKartabl,
  getStaffOptions,
  listAdminRequests,
  listCorrespondences,
  listWorkflowTemplates,
  referCorrespondence,
  respondToCorrespondenceReferral,
  resubmitAdminRequest,
  type AdminRequestItem,
  type CorrespondenceItem,
  type WorkflowFieldSchemaItem,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { convert, currencyConfig, unitLabel } from "@/lib/currency";
import { faDateTime, formatNumberFa, ROLE_LABELS, toFa } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const STATUS_LABELS: Record<string, { label: string; tone: string }> = {
  PENDING: {
    label: "در انتظار بررسی",
    tone: "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300",
  },
  IN_REVIEW: {
    label: "در جریان تأیید",
    tone: "border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300",
  },
  APPROVED: {
    label: "تأیید نهایی",
    tone: "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  },
  REJECTED: {
    label: "رد شده",
    tone: "border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300",
  },
  RETURNED: {
    label: "بازگشت جهت اصلاح",
    tone: "border-orange-500/35 bg-orange-500/12 text-orange-700 dark:text-orange-300",
  },
  CANCELLED: {
    label: "لغو شده",
    tone: "border-muted-foreground/30 bg-muted text-muted-foreground",
  },
  WAITING: { label: "در صف", tone: "border-border bg-muted/40 text-muted-foreground" },
  SKIPPED: { label: "ردشده", tone: "border-border bg-muted/40 text-muted-foreground" },
};

const CONFIDENTIALITY_LABELS: Record<string, string> = {
  NORMAL: "عادی",
  RESTRICTED: "محدود",
  CONFIDENTIAL: "محرمانه",
};

const PRIORITY_LABELS: Record<string, string> = {
  NORMAL: "عادی",
  HIGH: "بالا",
  URGENT: "فوری",
};

const DIRECTION_LABELS: Record<string, string> = {
  INTERNAL: "داخلی",
  INCOMING: "وارده",
  OUTGOING: "صادره",
};

const CORR_STATUS_LABELS: Record<string, string> = {
  REGISTERED: "ثبت دبیرخانه",
  IN_PROGRESS: "در جریان ارجاع",
  ANSWERED: "پاسخ داده‌شده",
  ARCHIVED: "بایگانی‌شده",
};

export function OfficeKartablPanel({
  initialRequestId,
}: {
  initialRequestId?: string | null;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  const panelUnit = currencyConfig().panel;

  const [selectedRequestId, setSelectedRequestId] = React.useState<string | null>(
    initialRequestId ?? null,
  );
  const [scopeFilter, setScopeFilter] = React.useState<"all" | "mine" | "approvals">("all");
  const [search, setSearch] = React.useState("");

  // دیالوگ ثبت درخواست جدید
  const [createOpen, setCreateOpen] = React.useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = React.useState<string>("__custom__");
  const [reqTitle, setReqTitle] = React.useState("");
  const [reqDesc, setReqDesc] = React.useState("");
  const [reqPriority, setReqPriority] = React.useState("NORMAL");
  const [reqConfidentiality, setReqConfidentiality] = React.useState("NORMAL");
  const [reqFormData, setReqFormData] = React.useState<Record<string, string>>({});

  // دیالوگ تصمیم روی مرحله
  const [decisionTarget, setDecisionTarget] = React.useState<{
    id: string;
    title: string;
    version: number;
    action: "APPROVE" | "REJECT" | "RETURN";
    sourceType?: string | null;
  } | null>(null);
  const [decisionComment, setDecisionComment] = React.useState("");

  // دیالوگ اصلاح و ارسال مجدد
  const [resubmitTarget, setResubmitTarget] = React.useState<AdminRequestItem | null>(null);
  const [resubmitTitle, setResubmitTitle] = React.useState("");
  const [resubmitDesc, setResubmitDesc] = React.useState("");
  const [resubmitComment, setResubmitComment] = React.useState("");
  const [resubmitFormData, setResubmitFormData] = React.useState<Record<string, string>>({});

  // دیالوگ مدیریت قالب‌های گردش تأیید (فقط مدیران)
  const [tplOpen, setTplOpen] = React.useState(false);
  const [tplCode, setTplCode] = React.useState("");
  const [tplName, setTplName] = React.useState("");
  const [tplCategory, setTplCategory] = React.useState("GENERAL");
  const [tplConfidentiality, setTplConfidentiality] = React.useState("NORMAL");
  const [tplStep1Title, setTplStep1Title] = React.useState("تأیید سرپرست مستقیم");
  const [tplStep1Kind, setTplStep1Kind] = React.useState<
    "SUPERVISOR" | "DEPARTMENT_MANAGER" | "ROLE" | "PERMISSION" | "USER"
  >("SUPERVISOR");
  const [tplStep2Enabled, setTplStep2Enabled] = React.useState(true);
  const [tplStep2Title, setTplStep2Title] = React.useState("تأیید نهایی مدیریت");
  const [tplStep2Kind, setTplStep2Kind] = React.useState<
    "SUPERVISOR" | "DEPARTMENT_MANAGER" | "ROLE" | "PERMISSION" | "USER"
  >("ROLE");
  const [tplStep2Role, setTplStep2Role] = React.useState("MANAGER");

  React.useEffect(() => {
    if (initialRequestId) setSelectedRequestId(initialRequestId);
  }, [initialRequestId]);

  const kartablQ = useQuery({
    queryKey: ["office-kartabl", userId],
    queryFn: getOfficeKartabl,
    refetchInterval: 30_000,
    retry: false,
  });

  const templatesQ = useQuery({
    queryKey: ["office-templates", userId],
    queryFn: () => listWorkflowTemplates(false),
    retry: false,
  });

  const requestsQ = useQuery({
    queryKey: ["office-requests", userId, scopeFilter, search.trim()],
    queryFn: () =>
      listAdminRequests({
        scope: scopeFilter,
        search: search.trim() || undefined,
        limit: 40,
      }),
    retry: false,
  });

  const detailQ = useQuery({
    queryKey: ["office-request", selectedRequestId, userId],
    queryFn: () => getAdminRequestDetail(selectedRequestId!),
    enabled: Boolean(selectedRequestId),
    retry: false,
  });

  const invalidateOffice = () => {
    queryClient.invalidateQueries({ queryKey: ["office-kartabl"] });
    queryClient.invalidateQueries({ queryKey: ["office-requests"] });
    queryClient.invalidateQueries({ queryKey: ["office-request"] });
    queryClient.invalidateQueries({ queryKey: ["office-templates"] });
    queryClient.invalidateQueries({ queryKey: ["sidebar-notifications"] });
  };

  const createReqMut = useMutation({
    mutationFn: () =>
      createAdminRequest({
        templateId: selectedTemplateId !== "__custom__" ? selectedTemplateId : undefined,
        title: reqTitle.trim(),
        description: reqDesc.trim() || undefined,
        priority: reqPriority,
        confidentiality: reqConfidentiality,
        formData: Object.keys(reqFormData).length ? reqFormData : undefined,
        idempotencyKey: `web_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      }),
    onSuccess: (res) => {
      invalidateOffice();
      setCreateOpen(false);
      setReqTitle("");
      setReqDesc("");
      setReqFormData({});
      toast({ title: `درخواست ${res.requestNumber} ثبت و به کارتابل تأیید ارسال شد` });
    },
    onError: (e: any) =>
      toast({
        title: "ثبت درخواست ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const decideMut = useMutation({
    mutationFn: async () => {
      const target = decisionTarget!;
      const res = await decideAdminRequest(target.id, {
        action: target.action,
        comment: decisionComment.trim() || undefined,
        expectedVersion: target.version,
      });
      return { res, sourceType: target.sourceType };
    },
    onSuccess: ({ res, sourceType }) => {
      invalidateOffice();
      queryClient.invalidateQueries({ queryKey: ["admin-leaves"] });
      queryClient.invalidateQueries({ queryKey: ["admin-advances"] });
      queryClient.invalidateQueries({ queryKey: ["employee-summary"] });
      queryClient.invalidateQueries({ queryKey: ["workshop-control-center"] });
      setDecisionTarget(null);
      setDecisionComment("");
      const isHrSource =
        sourceType === "employee_leave" || sourceType === "salary_advance";
      const isFinalized =
        res?.status === "APPROVED" || res?.status === "REJECTED";
      if (isHrSource && isFinalized) {
        const hrSynced = Boolean((res as { hrSynced?: boolean } | undefined)?.hrSynced);
        if (hrSynced) {
          toast({ title: "تصمیم ثبت و با پرونده پرسنلی همگام شد" });
        } else {
          toast({
            variant: "destructive",
            title: "عدم همگام‌سازی خودکار با پرونده پرسنلی",
            description:
              "تصمیم در کارتابل ثبت شد، اما همگام‌سازی خودکار HR انجام نشد — لطفاً وضعیت مرخصی/مساعده را بررسی کنید.",
          });
        }
      } else {
        toast({ title: "تصمیم مرحله با موفقیت ثبت شد" });
      }
    },
    onError: (e: any) =>
      toast({
        title: "ثبت تصمیم ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const resubmitMut = useMutation({
    mutationFn: () => {
      const schemaFields: WorkflowFieldSchemaItem[] = Array.isArray(
        resubmitTarget?.template?.fieldSchema,
      )
        ? (resubmitTarget?.template?.fieldSchema ?? [])
        : [];
      const hasFormDataPayload =
        schemaFields.length > 0 || Object.keys(resubmitFormData).length > 0;
      const mergedFormData: Record<string, unknown> | undefined = hasFormDataPayload
        ? {
            ...(resubmitTarget?.formData ?? {}),
            ...resubmitFormData,
          }
        : undefined;
      return resubmitAdminRequest(resubmitTarget!.id, {
        title: resubmitTitle.trim(),
        description: resubmitDesc.trim() || undefined,
        ...(mergedFormData ? { formData: mergedFormData } : {}),
        comment: resubmitComment.trim() || undefined,
      });
    },
    onSuccess: () => {
      invalidateOffice();
      setResubmitTarget(null);
      setResubmitFormData({});
      toast({ title: "درخواست پس از اصلاح دوباره ارسال شد" });
    },
    onError: (e: any) =>
      toast({
        title: "ارسال مجدد ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const cancelMut = useMutation({
    mutationFn: (id: string) => cancelAdminRequest(id, "لغو توسط کاربر"),
    onSuccess: () => {
      invalidateOffice();
      toast({ title: "درخواست لغو شد" });
    },
    onError: (e: any) =>
      toast({ title: "لغو درخواست ناموفق بود", description: e?.message, variant: "destructive" }),
  });

  const createTplMut = useMutation({
    mutationFn: () => {
      const steps: Array<{
        stepOrder: number;
        title: string;
        approverKind: "SUPERVISOR" | "DEPARTMENT_MANAGER" | "ROLE" | "PERMISSION" | "USER";
        approverRole?: string;
      }> = [
        {
          stepOrder: 1,
          title: tplStep1Title.trim() || "تأیید مرحله اول",
          approverKind: tplStep1Kind,
          ...(tplStep1Kind === "ROLE" ? { approverRole: "MANAGER" } : {}),
        },
      ];
      if (tplStep2Enabled) {
        steps.push({
          stepOrder: 2,
          title: tplStep2Title.trim() || "تأیید نهایی",
          approverKind: tplStep2Kind,
          ...(tplStep2Kind === "ROLE" ? { approverRole: tplStep2Role } : {}),
        });
      }
      return createWorkflowTemplate({
        code: tplCode.trim(),
        name: tplName.trim(),
        category: tplCategory,
        confidentiality: tplConfidentiality,
        steps,
      });
    },
    onSuccess: () => {
      invalidateOffice();
      setTplCode("");
      setTplName("");
      toast({ title: "قالب فرم و زنجیرهٔ تأیید ذخیره شد" });
    },
    onError: (e: any) =>
      toast({
        title: "ذخیره قالب ناموفق بود",
        description: e?.message,
        variant: "destructive",
      }),
  });

  const kartabl = kartablQ.data;
  const templates = templatesQ.data?.items ?? [];
  const canManageOffice = kartabl?.capabilities?.canManageOffice ?? templatesQ.data?.canManage ?? false;
  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null;
  const dynamicFields: WorkflowFieldSchemaItem[] = Array.isArray(selectedTemplate?.fieldSchema)
    ? selectedTemplate.fieldSchema
    : [];
  const requestItems = requestsQ.data?.items ?? [];
  const detail = detailQ.data;

  return (
    <div className="space-y-4" dir="rtl">
      {/* نوار آمار و عملیات اصلی کارتابل اداری */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-card/70 p-3.5">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5 font-bold text-foreground">
            <ClipboardList className="size-4 text-primary" />
            کارتابل اداری و گردش تأیید
          </span>
          <Badge variant="secondary" className="text-[11px]">
            منتظر تأیید من: {toFa(kartabl?.counts.pendingApprovals ?? 0)}
          </Badge>
          <Badge variant="outline" className="text-[11px]">
            نیازمند اصلاح من: {toFa(kartabl?.counts.myReturned ?? 0)}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageOffice && (
            <Button
              size="sm"
              variant="outline"
              className="h-9 gap-1.5 text-xs"
              onClick={() => setTplOpen(true)}
            >
              <Settings2 className="size-3.5" />
              قالب‌های گردش تأیید ({toFa(templates.length)})
            </Button>
          )}
          <Button
            size="sm"
            className="h-9 gap-1.5 text-xs font-bold"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="size-3.5" />
            ثبت درخواست اداری جدید
          </Button>
        </div>
      </div>

      {/* صف فوری: درخواست‌های منتظر تصمیم من */}
      {(kartabl?.pendingApprovals?.length ?? 0) > 0 && (
        <Card className="border-amber-500/40 bg-amber-500/[0.03]">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">
              درخواست‌های منتظر تصمیم شما ({toFa(kartabl!.pendingApprovals.length)})
            </CardTitle>
            <CardDescription className="text-xs">
              هر انتقال وضعیت تنها یک بار اعمال می‌شود و در سابقهٔ تغییرناپذیر درخواست ثبت می‌گردد.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {kartabl!.pendingApprovals.map((item) => (
              <div
                key={item.stepId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-card p-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-bold text-primary">
                      {item.request.requestNumber}
                    </span>
                    <span className="text-xs font-bold text-foreground">{item.request.title}</span>
                    <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                      مرحله {toFa(item.stepOrder)}: {item.stepTitle}
                    </Badge>
                    {item.request.confidentiality !== "NORMAL" && (
                      <Badge variant="destructive" className="h-5 gap-0.5 px-1.5 text-[10px]">
                        <Lock className="size-2.5" />
                        {CONFIDENTIALITY_LABELS[item.request.confidentiality]}
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span>درخواست‌دهنده: {item.request.requester?.fullName || "—"}</span>
                    <span>•</span>
                    <span>{faDateTime(item.request.createdAt)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    size="sm"
                    className="h-8 gap-1 bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-bold"
                    onClick={() => {
                      setDecisionTarget({
                        id: item.request.id,
                        title: item.request.title,
                        version: item.request.version,
                        action: "APPROVE",
                        sourceType: item.request.sourceType,
                      });
                      setDecisionComment("");
                    }}
                  >
                    <CheckCircle2 className="size-3.5" />
                    تأیید
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1 text-[11px] text-orange-700 border-orange-500/40"
                    onClick={() => {
                      setDecisionTarget({
                        id: item.request.id,
                        title: item.request.title,
                        version: item.request.version,
                        action: "RETURN",
                        sourceType: item.request.sourceType,
                      });
                      setDecisionComment("");
                    }}
                  >
                    <RotateCcw className="size-3.5" />
                    بازگشت
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1 text-[11px] text-rose-600 border-rose-500/40"
                    onClick={() => {
                      setDecisionTarget({
                        id: item.request.id,
                        title: item.request.title,
                        version: item.request.version,
                        action: "REJECT",
                        sourceType: item.request.sourceType,
                      });
                      setDecisionComment("");
                    }}
                  >
                    <XCircle className="size-3.5" />
                    رد
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 text-[11px]"
                    onClick={() => setSelectedRequestId(item.request.id)}
                  >
                    جزئیات
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* فیلتر و فهرست درخواست‌های اداری */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={scopeFilter === "all" ? "default" : "outline"}
          className="h-8 text-xs font-bold"
          onClick={() => setScopeFilter("all")}
        >
          همه درخواست‌های مجاز
        </Button>
        <Button
          size="sm"
          variant={scopeFilter === "approvals" ? "default" : "outline"}
          className="h-8 text-xs font-bold"
          onClick={() => setScopeFilter("approvals")}
        >
          منتظر تأیید من
        </Button>
        <Button
          size="sm"
          variant={scopeFilter === "mine" ? "default" : "outline"}
          className="h-8 text-xs font-bold"
          onClick={() => setScopeFilter("mine")}
        >
          درخواست‌های ثبت‌شدهٔ من
        </Button>
        <div className="relative ms-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو با شماره یا عنوان درخواست…"
            className="h-8 ps-8 text-xs"
          />
        </div>
      </div>

      {requestsQ.isLoading ? (
        <Card className="p-8 text-center text-xs text-muted-foreground">
          در حال دریافت درخواست‌های اداری…
        </Card>
      ) : requestItems.length === 0 ? (
        <Card className="p-8 text-center text-xs text-muted-foreground">
          درخواستی در این فیلتر یافت نشد.
        </Card>
      ) : (
        <div className="space-y-2">
          {requestItems.map((req) => {
            const st = STATUS_LABELS[req.status] ?? { label: req.status, tone: "" };
            return (
              <Card
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3.5 hover:bg-muted/20 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-bold text-primary">
                      {req.requestNumber}
                    </span>
                    <span className="text-xs font-bold text-foreground">{req.title}</span>
                    <Badge variant="outline" className={cn("h-5 px-1.5 text-[10px]", st.tone)}>
                      {st.label}
                    </Badge>
                    <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                      اولویت: {PRIORITY_LABELS[req.priority] || req.priority}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span>ثبت‌کننده: {req.requester?.fullName || "—"}</span>
                    <span>•</span>
                    <span>{faDateTime(req.createdAt)}</span>
                    {req.steps && (
                      <>
                        <span>•</span>
                        <span>
                          مرحلهٔ {toFa(req.currentStepOrder)} از {toFa(req.steps.length)}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {req.status === "RETURNED" && req.requesterUserId === userId && (
                    <Button
                      size="sm"
                      className="h-8 text-[11px] font-bold bg-orange-600 text-white hover:bg-orange-700"
                      onClick={() => {
                        const initialForm: Record<string, string> = {};
                        if (req.formData && typeof req.formData === "object") {
                          for (const [k, v] of Object.entries(req.formData)) {
                            initialForm[k] = v === undefined || v === null ? "" : String(v);
                          }
                        }
                        setResubmitTarget(req);
                        setResubmitTitle(req.title);
                        setResubmitDesc(req.description || "");
                        setResubmitComment("");
                        setResubmitFormData(initialForm);
                      }}
                    >
                      اصلاح و ارسال مجدد
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-[11px]"
                    onClick={() => setSelectedRequestId(req.id)}
                  >
                    جزئیات و مسیر تأیید
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* دیالوگ ثبت درخواست اداری جدید */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">ثبت درخواست اداری جدید</DialogTitle>
            <DialogDescription className="text-xs">
              قالب فرم را انتخاب کنید یا درخواست عمومی ثبت نمایید؛ زنجیرهٔ تأیید به‌طور خودکار اجرا می‌شود.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label className="text-xs">قالب فرم و گردش تأیید</Label>
              <Select
                value={selectedTemplateId}
                onValueChange={(v) => {
                  setSelectedTemplateId(v);
                  setReqFormData({});
                  const t = templates.find((x) => x.id === v);
                  if (t) {
                    setReqConfidentiality(t.confidentiality || "NORMAL");
                  }
                }}
              >
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__custom__">درخواست اداری عمومی (تأیید مدیر واحد)</SelectItem>
                  {templates.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} ({toFa(t.steps.length)} مرحله تأیید)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="office-req-title" className="text-xs">
                عنوان درخواست *
              </Label>
              <Input
                id="office-req-title"
                value={reqTitle}
                onChange={(e) => setReqTitle(e.target.value)}
                placeholder="مثلاً: درخواست خرید تیغه اره جدید برای خط برش"
                className="text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">اولویت</Label>
                <Select value={reqPriority} onValueChange={setReqPriority}>
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NORMAL">عادی</SelectItem>
                    <SelectItem value="HIGH">بالا</SelectItem>
                    <SelectItem value="URGENT">فوری</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">سطح محرمانگی</Label>
                <Select value={reqConfidentiality} onValueChange={setReqConfidentiality}>
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NORMAL">عادی</SelectItem>
                    <SelectItem value="RESTRICTED">محدود</SelectItem>
                    <SelectItem value="CONFIDENTIAL">محرمانه</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {dynamicFields.map((field) => (
              <div key={field.key} className="space-y-1">
                <Label className="text-xs">
                  {field.label} {field.required ? "*" : ""}
                </Label>
                <Input
                  value={reqFormData[field.key] ?? ""}
                  onChange={(e) =>
                    setReqFormData((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  type={field.type === "number" ? "number" : "text"}
                  className="text-xs"
                />
              </div>
            ))}

            <div className="space-y-1">
              <Label htmlFor="office-req-desc" className="text-xs">
                شرح و جزئیات
              </Label>
              <Textarea
                id="office-req-desc"
                value={reqDesc}
                onChange={(e) => setReqDesc(e.target.value)}
                rows={3}
                placeholder="جزئیات درخواست را بنویسید…"
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={!reqTitle.trim() || createReqMut.isPending}
              onClick={() => createReqMut.mutate()}
              className="text-xs font-bold gap-1"
            >
              <Send className="size-3.5" />
              ثبت و ارسال به کارتابل
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* دیالوگ ثبت تصمیم (تأیید / بازگشت / رد) */}
      <Dialog open={Boolean(decisionTarget)} onOpenChange={(o) => !o && setDecisionTarget(null)}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {decisionTarget?.action === "APPROVE"
                ? "تأیید مرحلهٔ درخواست"
                : decisionTarget?.action === "RETURN"
                  ? "بازگشت درخواست جهت اصلاح"
                  : "رد درخواست"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              درخواست «{decisionTarget?.title}»
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-1">
            <Label htmlFor="decision-comment" className="text-xs">
              {decisionTarget?.action === "APPROVE"
                ? "یادداشت تأیید (اختیاری)"
                : "دلیل تصمیم (الزامی) *"}
            </Label>
            <Textarea
              id="decision-comment"
              value={decisionComment}
              onChange={(e) => setDecisionComment(e.target.value)}
              rows={3}
              className="text-xs"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setDecisionTarget(null)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={
                decideMut.isPending ||
                (decisionTarget?.action !== "APPROVE" && !decisionComment.trim())
              }
              onClick={() => decideMut.mutate()}
              className="text-xs font-bold"
            >
              ثبت قطعی تصمیم
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* دیالوگ اصلاح و ارسال مجدد */}
      <Dialog open={Boolean(resubmitTarget)} onOpenChange={(o) => !o && setResubmitTarget(null)}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">اصلاح و ارسال مجدد درخواست</DialogTitle>
          </DialogHeader>
          <div className="space-y-2.5 py-1">
            <div className="space-y-1">
              <Label className="text-xs">عنوان</Label>
              <Input
                value={resubmitTitle}
                onChange={(e) => setResubmitTitle(e.target.value)}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">شرح اصلاح‌شده</Label>
              <Textarea
                value={resubmitDesc}
                onChange={(e) => setResubmitDesc(e.target.value)}
                rows={3}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">توضیح اصلاحات انجام‌شده</Label>
              <Input
                value={resubmitComment}
                onChange={(e) => setResubmitComment(e.target.value)}
                className="text-xs"
              />
            </div>
            {(resubmitTarget?.template?.fieldSchema ?? []).map((field) => (
              <div key={field.key} className="space-y-1">
                <Label className="text-xs">
                  {field.label} {field.required ? "*" : ""}
                </Label>
                <Input
                  value={resubmitFormData[field.key] ?? ""}
                  onChange={(e) =>
                    setResubmitFormData((prev) => ({
                      ...prev,
                      [field.key]: e.target.value,
                    }))
                  }
                  type={field.type === "number" ? "number" : "text"}
                  className="text-xs"
                />
              </div>
            ))}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setResubmitTarget(null)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={!resubmitTitle.trim() || resubmitMut.isPending}
              onClick={() => resubmitMut.mutate()}
              className="text-xs font-bold"
            >
              ارسال مجدد
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* دیالوگ جزئیات و سابقهٔ مراحل درخواست */}
      <Dialog
        open={Boolean(selectedRequestId)}
        onOpenChange={(o) => !o && setSelectedRequestId(null)}
      >
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <span>{detail?.title || "جزئیات درخواست"}</span>
              {detail && (
                <Badge variant="secondary" className="font-mono text-[11px]">
                  {detail.requestNumber}
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>

          {detailQ.isLoading && (
            <div className="py-6 text-center text-xs text-muted-foreground">در حال بارگذاری…</div>
          )}
          {detailQ.isError && (
            <div className="py-6 text-center text-xs text-rose-600">
              {(detailQ.error as any)?.message || "دسترسی به این درخواست ممکن نیست."}
            </div>
          )}
          {detail && (
            <div className="space-y-4">
              {detail.description && (
                <p className="rounded-lg border border-border/70 bg-muted/20 p-3 text-xs whitespace-pre-wrap">
                  {detail.description}
                </p>
              )}

              {detail.formData && Object.keys(detail.formData).length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold">اطلاعات تکمیلی فرم</h4>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 rounded-lg border border-border/70 bg-muted/15 p-3">
                    {Object.entries(detail.formData).map(([key, rawVal]) => {
                      const schemaMatch = (detail.template?.fieldSchema ?? []).find(
                        (f) => f.key === key,
                      );
                      const label = schemaMatch?.label || key;
                      const isRialAdvanceAmount =
                        key === "amount" &&
                        typeof rawVal === "number" &&
                        Number.isFinite(rawVal) &&
                        ((detail.formData as Record<string, unknown>)?.currency === "RIAL" ||
                          detail.sourceType === "salary_advance");
                      const displayVal = isRialAdvanceAmount
                        ? `${formatNumberFa(Math.round(convert(rawVal, "RIAL", panelUnit)))} ${unitLabel(panelUnit)}`
                        : rawVal === null || rawVal === undefined || rawVal === ""
                          ? "—"
                          : typeof rawVal === "boolean"
                            ? rawVal
                              ? "بله"
                              : "خیر"
                            : String(rawVal);
                      return (
                        <div key={key} className="space-y-0.5 text-xs">
                          <div className="text-[11px] text-muted-foreground">{label}</div>
                          <div className="font-bold text-foreground break-words">
                            {displayVal}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <h4 className="text-xs font-bold">زنجیرهٔ تأیید</h4>
                <div className="space-y-1.5">
                  {(detail.steps ?? []).map((s) => {
                    const sm = STATUS_LABELS[s.status] ?? { label: s.status, tone: "" };
                    return (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 p-2.5 text-xs"
                      >
                        <div>
                          <span className="font-bold">
                            مرحلهٔ {toFa(s.stepOrder)}: {s.title}
                          </span>
                          {s.decidedBy && (
                            <span className="ms-2 text-[11px] text-muted-foreground">
                              توسط {s.decidedBy.fullName}
                            </span>
                          )}
                          {s.comment && (
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              یادداشت: {s.comment}
                            </p>
                          )}
                        </div>
                        <Badge variant="outline" className={cn("h-5 px-1.5 text-[10px]", sm.tone)}>
                          {sm.label}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              </div>

              {detail.history && detail.history.length > 0 && (
                <div className="space-y-1.5 border-t border-border/70 pt-3">
                  <h4 className="flex items-center gap-1.5 text-xs font-bold">
                    <History className="size-3.5 text-primary" />
                    سابقهٔ رویدادها ({toFa(detail.history.length)})
                  </h4>
                  {detail.history.map((h) => (
                    <div key={h.id} className="text-[11px] text-muted-foreground">
                      <span className="font-bold text-foreground">
                        {h.actor?.fullName || "کاربر"}
                      </span>{" "}
                      — {h.action} ({faDateTime(h.createdAt)})
                      {h.reason ? ` — ${h.reason}` : ""}
                    </div>
                  ))}
                </div>
              )}

              {(detail.canCancel ||
                ((Boolean(detail.canActCurrentStep || (detail as any).canDecideCurrentStep) ||
                  (kartabl?.pendingApprovals ?? []).some((p) => p.request.id === detail.id)) &&
                  detail.requesterUserId !== userId &&
                  ["PENDING", "IN_REVIEW"].includes(detail.status))) && (
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/70 pt-3">
                  {(Boolean(detail.canActCurrentStep || (detail as any).canDecideCurrentStep) ||
                    (kartabl?.pendingApprovals ?? []).some((p) => p.request.id === detail.id)) &&
                    detail.requesterUserId !== userId &&
                    ["PENDING", "IN_REVIEW"].includes(detail.status) && (
                      <>
                        <Button
                          size="sm"
                          className="h-8 gap-1 bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-bold"
                          onClick={() => {
                            setSelectedRequestId(null);
                            setDecisionTarget({
                              id: detail.id,
                              title: detail.title,
                              version: detail.version,
                              action: "APPROVE",
                              sourceType: detail.sourceType,
                            });
                            setDecisionComment("");
                          }}
                        >
                          <CheckCircle2 className="size-3.5" />
                          تأیید
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 text-xs text-orange-700 border-orange-500/40"
                          onClick={() => {
                            setSelectedRequestId(null);
                            setDecisionTarget({
                              id: detail.id,
                              title: detail.title,
                              version: detail.version,
                              action: "RETURN",
                              sourceType: detail.sourceType,
                            });
                            setDecisionComment("");
                          }}
                        >
                          <RotateCcw className="size-3.5" />
                          بازگشت
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 text-xs text-rose-700 border-rose-500/40"
                          onClick={() => {
                            setSelectedRequestId(null);
                            setDecisionTarget({
                              id: detail.id,
                              title: detail.title,
                              version: detail.version,
                              action: "REJECT",
                              sourceType: detail.sourceType,
                            });
                            setDecisionComment("");
                          }}
                        >
                          <XCircle className="size-3.5" />
                          رد
                        </Button>
                      </>
                    )}
                  {detail.canCancel && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs text-rose-600"
                      disabled={cancelMut.isPending}
                      onClick={() => cancelMut.mutate(detail.id)}
                    >
                      لغو درخواست
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* دیالوگ مدیریت قالب‌های قابل تنظیم گردش تأیید */}
      <Dialog open={tplOpen} onOpenChange={setTplOpen}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              مدیریت قالب‌های فرم و زنجیرهٔ تأیید
            </DialogTitle>
            <DialogDescription className="text-xs">
              زنجیرهٔ تأیید و سطح محرمانگی هر فرم را مطابق قواعد سازمان تنظیم کنید.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">کد یکتا *</Label>
                <Input
                  value={tplCode}
                  onChange={(e) => setTplCode(e.target.value)}
                  placeholder="TOOL_PURCHASE"
                  dir="ltr"
                  className="text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">نام قالب *</Label>
                <Input
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="درخواست خرید ابزار"
                  className="text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">دسته</Label>
                <Select value={tplCategory} onValueChange={setTplCategory}>
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="GENERAL">عمومی</SelectItem>
                    <SelectItem value="PURCHASE">خرید و تدارکات</SelectItem>
                    <SelectItem value="MAINTENANCE">تعمیر و نگهداری</SelectItem>
                    <SelectItem value="HR_LEAVE">مرخصی</SelectItem>
                    <SelectItem value="HR_ADVANCE">مساعده</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">محرمانگی</Label>
                <Select value={tplConfidentiality} onValueChange={setTplConfidentiality}>
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NORMAL">عادی</SelectItem>
                    <SelectItem value="RESTRICTED">محدود</SelectItem>
                    <SelectItem value="CONFIDENTIAL">محرمانه</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-border/70 p-2.5">
              <Label className="text-xs font-bold">مرحلهٔ ۱</Label>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={tplStep1Title}
                  onChange={(e) => setTplStep1Title(e.target.value)}
                  className="text-xs"
                />
                <Select value={tplStep1Kind} onValueChange={(v: any) => setTplStep1Kind(v)}>
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SUPERVISOR">سرپرست مستقیم</SelectItem>
                    <SelectItem value="DEPARTMENT_MANAGER">مدیر واحد</SelectItem>
                    <SelectItem value="ROLE">بر اساس نقش</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <label className="flex items-center gap-2 text-xs pt-1 cursor-pointer">
                <Checkbox
                  checked={tplStep2Enabled}
                  onCheckedChange={(v) => setTplStep2Enabled(v === true)}
                />
                <span>مرحلهٔ ۲ (تأیید نهایی)</span>
              </label>
              {tplStep2Enabled && (
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={tplStep2Title}
                    onChange={(e) => setTplStep2Title(e.target.value)}
                    className="text-xs"
                  />
                  <Select value={tplStep2Role} onValueChange={setTplStep2Role}>
                    <SelectTrigger className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MANAGER">مدیر</SelectItem>
                      <SelectItem value="ADMIN">مدیر سیستم</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setTplOpen(false)}>
              بستن
            </Button>
            <Button
              size="sm"
              disabled={!tplCode.trim() || !tplName.trim() || createTplMut.isPending}
              onClick={() => createTplMut.mutate()}
              className="text-xs font-bold"
            >
              ایجاد قالب جدید
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════
// پنل دبیرخانه، شماره ثبت، ارجاع/هامش، پاسخ و بایگانی
// ══════════════════════════════════════════════════════════════════════════

export function SecretariatPanel({
  initialCorrespondenceId,
}: {
  initialCorrespondenceId?: string | null;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  const panelUnit = currencyConfig().panel;

  const [direction, setDirection] = React.useState("all");
  const [includeArchived, setIncludeArchived] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [selectedId, setSelectedId] = React.useState<string | null>(
    initialCorrespondenceId ?? null,
  );

  // دیالوگ ثبت نامه / پاسخ
  const [createOpen, setCreateOpen] = React.useState(false);
  const [replyParent, setReplyParent] = React.useState<{
    id: string;
    registryNumber: string;
    subject: string;
  } | null>(null);
  const [formDirection, setFormDirection] = React.useState<"INTERNAL" | "INCOMING" | "OUTGOING">(
    "INTERNAL",
  );
  const [formSubject, setFormSubject] = React.useState("");
  const [formBody, setFormBody] = React.useState("");
  const [formConfidentiality, setFormConfidentiality] = React.useState("NORMAL");
  const [formPriority, setFormPriority] = React.useState("NORMAL");
  const [formSenderName, setFormSenderName] = React.useState("");
  const [formRecipientName, setFormRecipientName] = React.useState("");
  const [formReferUserIds, setFormReferUserIds] = React.useState<string[]>([]);
  const [formInstruction, setFormInstruction] = React.useState("");

  // ارجاع داخل جزئیات
  const [referToUserIds, setReferToUserIds] = React.useState<string[]>([]);
  const [referInstruction, setReferInstruction] = React.useState("");

  // یادداشت اقدام روی ارجاع باز
  const [responseNotes, setResponseNotes] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (initialCorrespondenceId) setSelectedId(initialCorrespondenceId);
  }, [initialCorrespondenceId]);

  const kartablQ = useQuery({
    queryKey: ["office-kartabl", userId],
    queryFn: getOfficeKartabl,
    retry: false,
  });

  const listQ = useQuery({
    queryKey: ["office-correspondences", userId, direction, includeArchived, search.trim()],
    queryFn: () =>
      listCorrespondences({
        direction: direction !== "all" ? direction : undefined,
        includeArchived,
        search: search.trim() || undefined,
        limit: 40,
      }),
    retry: false,
  });

  const detailQ = useQuery({
    queryKey: ["office-correspondence", selectedId, userId],
    queryFn: () => getCorrespondenceDetail(selectedId!),
    enabled: Boolean(selectedId),
    retry: false,
  });

  const staffQ = useQuery({
    queryKey: ["staff-options"],
    queryFn: getStaffOptions,
    enabled: createOpen || Boolean(selectedId),
    retry: false,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["office-kartabl"] });
    queryClient.invalidateQueries({ queryKey: ["office-correspondences"] });
    queryClient.invalidateQueries({ queryKey: ["office-correspondence"] });
    queryClient.invalidateQueries({ queryKey: ["sidebar-notifications"] });
  };

  const createMut = useMutation({
    mutationFn: () =>
      createCorrespondence({
        direction: formDirection,
        subject: formSubject.trim(),
        body: formBody.trim(),
        confidentiality: formConfidentiality,
        priority: formPriority,
        senderName: formSenderName.trim() || undefined,
        recipientName: formRecipientName.trim() || undefined,
        parentId: replyParent?.id,
        initialReferToUserIds: formReferUserIds.length ? formReferUserIds : undefined,
        initialInstruction: formInstruction.trim() || undefined,
      }),
    onSuccess: (res) => {
      invalidateAll();
      setCreateOpen(false);
      setReplyParent(null);
      setFormSubject("");
      setFormBody("");
      setFormReferUserIds([]);
      setFormInstruction("");
      toast({ title: `نامه با شماره دبیرخانه ${res.registryNumber} ثبت شد` });
    },
    onError: (e: any) =>
      toast({ title: "ثبت مکاتبه ناموفق بود", description: e?.message, variant: "destructive" }),
  });

  const referMut = useMutation({
    mutationFn: () =>
      referCorrespondence(selectedId!, {
        toUserIds: referToUserIds,
        instruction: referInstruction.trim(),
      }),
    onSuccess: () => {
      invalidateAll();
      setReferToUserIds([]);
      setReferInstruction("");
      toast({ title: "ارجاع و هامش ثبت و ارسال شد" });
    },
    onError: (e: any) =>
      toast({ title: "ارجاع نامه ناموفق بود", description: e?.message, variant: "destructive" }),
  });

  const respondRefMut = useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: "SEEN" | "DONE"; note?: string }) =>
      respondToCorrespondenceReferral(id, { status, responseNote: note }),
    onSuccess: () => {
      invalidateAll();
      toast({ title: "وضعیت ارجاع ثبت شد" });
    },
    onError: (e: any) =>
      toast({ title: "بروزرسانی ارجاع ناموفق بود", description: e?.message, variant: "destructive" }),
  });

  const archiveMut = useMutation({
    mutationFn: (id: string) => archiveCorrespondence(id, { reason: "بایگانی دبیرخانه" }),
    onSuccess: (res) => {
      invalidateAll();
      toast({ title: `مکاتبه با کد ${res.archiveCode || res.registryNumber} بایگانی شد` });
    },
    onError: (e: any) =>
      toast({ title: "بایگانی ناموفق بود", description: e?.message, variant: "destructive" }),
  });

  const openReferrals = kartablQ.data?.openReferrals ?? [];
  const letters = listQ.data?.items ?? [];
  const canRegister = listQ.data?.canRegister ?? false;
  const staff = staffQ.data ?? [];
  const detail = detailQ.data;

  const toggleUser = (list: string[], id: string, setter: (v: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  return (
    <div className="space-y-4" dir="rtl">
      {/* نوار بالای دبیرخانه */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-card/70 p-3.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Mail className="size-4 text-primary" />
          <span className="font-bold text-foreground">دبیرخانه، مکاتبات و ارجاعات</span>
          <Badge variant="secondary" className="text-[11px]">
            ارجاعات باز من: {toFa(openReferrals.length)}
          </Badge>
        </div>

        <Button
          size="sm"
          className="h-9 gap-1.5 text-xs font-bold"
          onClick={() => {
            setReplyParent(null);
            setFormDirection("INTERNAL");
            setFormSubject("");
            setFormBody("");
            setCreateOpen(true);
          }}
        >
          <Plus className="size-3.5" />
          ثبت مکاتبه / نامه جدید
        </Button>
      </div>

      {/* ارجاعات باز من */}
      {openReferrals.length > 0 && (
        <Card className="border-sky-500/35 bg-sky-500/[0.03]">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold">
              ارجاعات و هامش‌های باز شما ({toFa(openReferrals.length)})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {openReferrals.map((ref) => (
              <div
                key={ref.id}
                className="flex flex-col gap-2 rounded-xl border border-border/80 bg-card p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-mono font-bold text-primary">
                      {ref.correspondence?.registryNumber}
                    </span>
                    <span className="font-bold">{ref.correspondence?.subject}</span>
                    <span className="text-[11px] text-muted-foreground">
                      (ارجاع از {ref.fromUser?.fullName || "—"})
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-[11px]"
                    onClick={() => ref.correspondence?.id && setSelectedId(ref.correspondence.id)}
                  >
                    مشاهده متن نامه
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">هامش: {ref.instruction}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={responseNotes[ref.id] ?? ""}
                    onChange={(e) =>
                      setResponseNotes((prev) => ({ ...prev, [ref.id]: e.target.value }))
                    }
                    placeholder="یادداشت اقدام یا پاسخ ارجاع…"
                    className="h-8 flex-1 min-w-44 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-[11px]"
                    disabled={respondRefMut.isPending}
                    onClick={() =>
                      respondRefMut.mutate({
                        id: ref.id,
                        status: "SEEN",
                        note: responseNotes[ref.id],
                      })
                    }
                  >
                    رؤیت شد
                  </Button>
                  <Button
                    size="sm"
                    className="h-8 text-[11px] font-bold"
                    disabled={respondRefMut.isPending}
                    onClick={() =>
                      respondRefMut.mutate({
                        id: ref.id,
                        status: "DONE",
                        note: responseNotes[ref.id],
                      })
                    }
                  >
                    اقدام انجام شد
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* فیلتر دفتر مکاتبات */}
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "INTERNAL", "INCOMING", "OUTGOING"] as const).map((dir) => (
          <Button
            key={dir}
            size="sm"
            variant={direction === dir ? "default" : "outline"}
            className="h-8 text-xs font-bold"
            onClick={() => setDirection(dir)}
          >
            {dir === "all" ? "همه نامه‌ها" : DIRECTION_LABELS[dir]}
          </Button>
        ))}

        <label className="flex items-center gap-2 rounded-lg border border-border/70 px-2.5 py-1 text-xs cursor-pointer">
          <Checkbox
            checked={includeArchived}
            onCheckedChange={(v) => setIncludeArchived(v === true)}
          />
          <span>شامل بایگانی</span>
        </label>

        <div className="relative ms-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو با شماره دبیرخانه یا موضوع…"
            className="h-8 ps-8 text-xs"
          />
        </div>
      </div>

      {/* فهرست مکاتبات */}
      {listQ.isLoading ? (
        <Card className="p-8 text-center text-xs text-muted-foreground">
          در حال دریافت دفتر دبیرخانه…
        </Card>
      ) : letters.length === 0 ? (
        <Card className="p-8 text-center text-xs text-muted-foreground">
          مکاتبه‌ای ثبت نشده است.
        </Card>
      ) : (
        <div className="space-y-2">
          {letters.map((l) => (
            <Card
              key={l.id}
              className="flex flex-wrap items-center justify-between gap-2 p-3.5 hover:bg-muted/20 transition-colors"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[11px] font-bold text-primary">
                    {l.registryNumber}
                  </span>
                  <span className="text-xs font-bold">{l.subject}</span>
                  <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                    {DIRECTION_LABELS[l.direction] || l.direction}
                  </Badge>
                  <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                    {CORR_STATUS_LABELS[l.status] || l.status}
                  </Badge>
                  {l.confidentiality !== "NORMAL" && (
                    <Badge variant="destructive" className="h-5 gap-0.5 px-1.5 text-[10px]">
                      <Lock className="size-2.5" />
                      {CONFIDENTIALITY_LABELS[l.confidentiality]}
                    </Badge>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <span>ثبت: {l.createdBy?.fullName || "—"}</span>
                  <span>•</span>
                  <span>{faDateTime(l.createdAt)}</span>
                  {l.archiveCode && (
                    <>
                      <span>•</span>
                      <span className="font-mono">بایگانی: {l.archiveCode}</span>
                    </>
                  )}
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-[11px]"
                onClick={() => setSelectedId(l.id)}
              >
                <FileText className="size-3.5 me-1" />
                مشاهده و ارجاع
              </Button>
            </Card>
          ))}
        </div>
      )}

      {/* دیالوگ ثبت نامه جدید / پاسخ */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {replyParent
                ? `ثبت پاسخ به نامه ${replyParent.registryNumber}`
                : "ثبت مکاتبه در دبیرخانه"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">نوع مکاتبه</Label>
                <Select value={formDirection} onValueChange={(v: any) => setFormDirection(v)}>
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INTERNAL">مکاتبه داخلی</SelectItem>
                    {canRegister && <SelectItem value="INCOMING">نامه وارده</SelectItem>}
                    {canRegister && <SelectItem value="OUTGOING">نامه صادره</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">محرمانگی</Label>
                <Select value={formConfidentiality} onValueChange={setFormConfidentiality}>
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NORMAL">عادی</SelectItem>
                    <SelectItem value="RESTRICTED">محدود</SelectItem>
                    <SelectItem value="CONFIDENTIAL">محرمانه</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="corr-subject" className="text-xs">
                موضوع نامه *
              </Label>
              <Input
                id="corr-subject"
                value={formSubject}
                onChange={(e) => setFormSubject(e.target.value)}
                className="text-xs"
              />
            </div>

            {formDirection !== "INTERNAL" && (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">فرستنده</Label>
                  <Input
                    value={formSenderName}
                    onChange={(e) => setFormSenderName(e.target.value)}
                    className="text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">گیرنده</Label>
                  <Input
                    value={formRecipientName}
                    onChange={(e) => setFormRecipientName(e.target.value)}
                    className="text-xs"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="corr-body" className="text-xs">
                متن نامه *
              </Label>
              <Textarea
                id="corr-body"
                value={formBody}
                onChange={(e) => setFormBody(e.target.value)}
                rows={4}
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5 rounded-lg border border-border/70 p-2.5">
              <Label className="text-xs font-bold">ارجاع اولیه به کارتابل (اختیاری)</Label>
              <div className="max-h-28 overflow-y-auto space-y-1">
                {staff.map((u) => (
                  <label key={u.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                    <Checkbox
                      checked={formReferUserIds.includes(u.id)}
                      onCheckedChange={() => toggleUser(formReferUserIds, u.id, setFormReferUserIds)}
                    />
                    <span>
                      {u.fullName} ({ROLE_LABELS[u.role] || u.role})
                    </span>
                  </label>
                ))}
              </div>
              {formReferUserIds.length > 0 && (
                <Input
                  value={formInstruction}
                  onChange={(e) => setFormInstruction(e.target.value)}
                  placeholder="متن هامش / دستور ارجاع…"
                  className="text-xs"
                />
              )}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={!formSubject.trim() || !formBody.trim() || createMut.isPending}
              onClick={() => createMut.mutate()}
              className="text-xs font-bold"
            >
              ثبت با شماره دبیرخانه
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* دیالوگ جزئیات، ارجاع، پاسخ و بایگانی */}
      <Dialog open={Boolean(selectedId)} onOpenChange={(o) => !o && setSelectedId(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2 text-base font-bold">
              <span>{detail?.subject || "جزئیات مکاتبه"}</span>
              {detail && (
                <Badge variant="secondary" className="font-mono text-[11px]">
                  {detail.registryNumber}
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>

          {detail && (
            <div className="space-y-4">
              {detail.parent && (
                <div className="text-[11px] text-muted-foreground">
                  پاسخ به نامهٔ {detail.parent.registryNumber}: {detail.parent.subject}
                </div>
              )}

              <div className="rounded-lg border border-border/70 bg-muted/20 p-3.5 text-xs whitespace-pre-wrap leading-relaxed">
                {detail.body}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {detail.status !== "ARCHIVED" && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1 text-xs"
                    onClick={() => {
                      setReplyParent({
                        id: detail.id,
                        registryNumber: detail.registryNumber,
                        subject: detail.subject,
                      });
                      setFormDirection("INTERNAL");
                      setFormConfidentiality(
                        (detail.confidentiality as "NORMAL" | "RESTRICTED" | "CONFIDENTIAL") ||
                          "NORMAL",
                      );
                      setFormSubject(`پاسخ: ${detail.subject}`);
                      setFormBody("");
                      setSelectedId(null);
                      setCreateOpen(true);
                    }}
                  >
                    <Reply className="size-3.5" />
                    ثبت نامهٔ پاسخ
                  </Button>
                )}
                {detail.canArchive && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1 text-xs"
                    disabled={archiveMut.isPending}
                    onClick={() => archiveMut.mutate(detail.id)}
                  >
                    <Archive className="size-3.5" />
                    بایگانی نامه
                  </Button>
                )}
              </div>

              {/* زنجیره ارجاعات و ثبت ارجاع جدید */}
              <div className="space-y-2 border-t border-border/70 pt-3">
                <h4 className="flex items-center gap-1.5 text-xs font-bold">
                  <Forward className="size-3.5 text-primary" />
                  سوابق ارجاع و هامش ({toFa(detail.referrals?.length ?? 0)})
                </h4>
                {(detail.referrals ?? []).map((r) => (
                  <div
                    key={r.id}
                    className="rounded-lg border border-border/70 p-2.5 text-[11px] space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span>
                        <strong>{r.fromUser?.fullName}</strong> ←{" "}
                        <strong>{r.toUser?.fullName}</strong>
                      </span>
                      <Badge variant="outline" className="h-4.5 px-1.5 text-[10px]">
                        {r.status === "DONE"
                          ? "اقدام شده"
                          : r.status === "SEEN"
                            ? "رؤیت شده"
                            : "باز"}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground">هامش: {r.instruction}</p>
                    {r.responseNote && (
                      <p className="text-emerald-700 dark:text-emerald-300">
                        پاسخ: {r.responseNote}
                      </p>
                    )}
                  </div>
                ))}

                {detail.status !== "ARCHIVED" && (
                  <div className="space-y-2 rounded-lg border border-border/70 bg-muted/15 p-3">
                    <Label className="text-xs font-bold">ارجاع جدید به همکاران</Label>
                    <div className="max-h-28 overflow-y-auto space-y-1">
                      {staff.map((u) => (
                        <label
                          key={u.id}
                          className="flex items-center gap-2 text-[11px] cursor-pointer"
                        >
                          <Checkbox
                            checked={referToUserIds.includes(u.id)}
                            onCheckedChange={() =>
                              toggleUser(referToUserIds, u.id, setReferToUserIds)
                            }
                          />
                          <span>{u.fullName}</span>
                        </label>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <Input
                        value={referInstruction}
                        onChange={(e) => setReferInstruction(e.target.value)}
                        placeholder="متن هامش / دستور ارجاع…"
                        className="h-8 text-xs"
                      />
                      <Button
                        size="sm"
                        className="h-8 text-xs font-bold"
                        disabled={
                          referToUserIds.length === 0 ||
                          !referInstruction.trim() ||
                          referMut.isPending
                        }
                        onClick={() => referMut.mutate()}
                      >
                        ارسال ارجاع
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
