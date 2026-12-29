"use client";

// پروفایل اختصاصی کاربر لاگین‌شده و کارتابل وظایف سازمانی، حقوق و دستمزد و تنظیمات حساب
import * as React from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  UserCircle,
  Briefcase,
  FileText,
  Receipt,
  ClipboardList,
  CheckCircle2,
  Clock,
  AlertCircle,
  Shield,
  Building2,
  Calendar,
  CreditCard,
  Phone,
  Mail,
  Award,
  Bell,
  CalendarDays,
  RefreshCw,
  Wallet,
  ExternalLink,
  ChevronLeft,
  Sparkles,
  Info,
  KeyRound,
  Lock,
  Save,
  Camera,
} from "lucide-react";

import { ProfileLeavesTab } from "./profile-leaves-tab";
import { ProfileAdvancesTab } from "./profile-advances-tab";
import { EmployeeSummaryCard } from "../hr/employee-summary-card";

import { getEmployeeSummary, getMyProfile, changeMyPassword, uploadMyAvatar, deleteMyAvatar } from "@/lib/api";
import { ProfileAvatar, ProfileAvatarDialog } from "@/components/profile-avatar";
import { useAuthStore } from "@/lib/auth-store";
import { amount, faDate, money, toFa, ROLE_LABELS } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/page-header";
import { LoadingState, ErrorState } from "@/components/states";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const ROLE_BADGE_CLASS: Record<string, string> = {
  ADMIN: "bg-rose-100 text-rose-700 border-rose-200",
  MANAGER: "bg-amber-100 text-amber-700 border-amber-200",
  STAFF: "bg-emerald-100 text-emerald-700 border-emerald-200",
  SALES: "bg-sky-100 text-sky-700 border-sky-200",
};

export default function UserProfilePage() {
  const currentUser = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const { toast } = useToast();
  const [summaryRange, setSummaryRange] = React.useState(() => {
    const now = new Date();
    const from = new Date(now.getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
    const to = now.toISOString().slice(0, 10);
    return { from, to };
  });
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = React.useState<string>("tasks");
  const [avatarDialogOpen, setAvatarDialogOpen] = React.useState(false);

  // فرم تغییر رمز عبور
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");

  const profileQ = useQuery({
    queryKey: ["my-profile"],
    queryFn: getMyProfile,
  });

  React.useEffect(() => {
    const serverAvatar = profileQ.data?.avatarAssetId ?? null;
    if (!profileQ.data || !currentUser) return;
    if ((currentUser.avatarAssetId ?? null) !== serverAvatar) {
      updateUser?.({ avatarAssetId: serverAvatar });
    }
  }, [profileQ.data, currentUser, updateUser]);

  const syncAvatarCaches = React.useCallback(
    (avatarAssetId: string | null) => {
      updateUser?.({ avatarAssetId });
      qc.invalidateQueries({ queryKey: ["my-profile"] });
      qc.invalidateQueries({ queryKey: ["staff-options"] });
      qc.invalidateQueries({ queryKey: ["employees"] });
      qc.invalidateQueries({ queryKey: ["employee"] });
    },
    [qc, updateUser],
  );

  const uploadAvatarMut = useMutation({
    mutationFn: (file: File) => uploadMyAvatar(file),
    onSuccess: (res) => {
      syncAvatarCaches(res.avatarAssetId);
      toast({ title: "عکس پروفایل شما ثبت شد" });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت عکس پروفایل",
        description: err?.message || "آپلود انجام نشد.",
        variant: "destructive",
      });
    },
  });

  const deleteAvatarMut = useMutation({
    mutationFn: () => deleteMyAvatar(),
    onSuccess: () => {
      syncAvatarCaches(null);
      toast({ title: "عکس پروفایل شما حذف شد" });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در حذف عکس پروفایل",
        description: err?.message || "حذف انجام نشد.",
        variant: "destructive",
      });
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: (payload: { currentPassword: string; newPassword: string }) =>
      changeMyPassword(payload),
    onSuccess: () => {
      toast({ title: "رمز عبور با موفقیت به‌روزرسانی شد" });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    },
    onError: (err: any) => {
      toast({ title: "خطا در تغییر رمز عبور", description: err.message, variant: "destructive" });
    },
  });

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      toast({ variant: "destructive", title: "خطا", description: "وارد کردن رمز عبور فعلی الزامی است." });
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      toast({ variant: "destructive", title: "خطا", description: "رمز عبور جدید باید حداقل ۶ کاراکتر باشد." });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({ variant: "destructive", title: "خطا", description: "تکرار رمز عبور با رمز عبور جدید همخوانی ندارد." });
      return;
    }
    changePasswordMutation.mutate({ currentPassword, newPassword });
  };

  const data = profileQ.data;
  const employee = data?.employee;
  const activeContract = employee?.contracts?.[0];
  const payrollSlips = employee?.payrollSlips || [];
  const assignedTasks = data?.workTasksAssigned || [];
  const notifications = data?.notificationsReceived || [];

  if (profileQ.isLoading) {
    return <LoadingState label="در حال دریافت اطلاعات پرونده و پروفایل شما..." />;
  }

  if (profileQ.isError || !data) {
    return (
      <ErrorState
        message="بارگذاری اطلاعات پروفایل با خطا مواجه شد."
        onRetry={() => profileQ.refetch()}
      />
    );
  }

  // محاسبه ناخالص حکم جاری
  const grossSalary = activeContract
    ? (activeContract.baseDailySalary * 30) +
      (activeContract.housingAllowance || 0) +
      (activeContract.groceryAllowance || 0) +
      (activeContract.maritalAllowance || 0) +
      ((activeContract.childAllowancePerChild || 0) * (employee?.childrenCount || 0)) +
      (activeContract.seniorityAllowance || 0) +
      (activeContract.responsibilityAllowance || 0)
    : 0;

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6 select-none max-w-7xl mx-auto w-full">
      <PageHeader
        title="پروفایل پرسنلی و کارتابل من"
        description="مشاهده پرونده کارگزینی، حکم حقوق و مزایا، فیش‌های حقوقی و تسک‌های محوله سازمانی"
        icon={UserCircle}
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => profileQ.refetch()}
            className="gap-2 text-xs h-8"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            به‌روزرسانی
          </Button>
        }
      />

      {/* کارت سربرگ هویت پرسنلی */}
      <Card className="border-border/80 shadow-xs overflow-hidden bg-gradient-to-r from-card via-card to-primary/5">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setAvatarDialogOpen(true)}
                title="افزودن یا تغییر عکس پروفایل"
                aria-label="تغییر عکس پروفایل"
                className="group relative shrink-0 rounded-2xl cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <ProfileAvatar
                  assetId={data.avatarAssetId ?? currentUser?.avatarAssetId}
                  name={data.fullName || data.username}
                  variant="full"
                  className="size-16 sm:size-20 rounded-2xl bg-primary/10 border-2 border-primary/20 text-primary shadow-inner"
                  fallbackClassName="font-black text-2xl"
                />
                <span className="absolute -bottom-1 -left-1 flex size-6 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground shadow-sm transition-transform group-hover:scale-105">
                  <Camera className="size-3" />
                </span>
              </button>
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-black text-foreground">
                    {data.fullName}
                  </h1>
                  <Badge className={cn("text-xs font-normal", ROLE_BADGE_CLASS[data.role])}>
                    {ROLE_LABELS[data.role] || data.role}
                  </Badge>
                  {data.isActive !== false ? (
                    <Badge variant="outline" className="text-xs bg-emerald-50 text-emerald-700 border-emerald-300">
                      حساب فعال
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs bg-rose-50 text-rose-700 border-rose-300">
                      مسدود شده
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground mt-1">
                  <span className="inline-flex items-center gap-1">
                    <span>نام کاربری:</span>
                    <span dir="ltr" className="font-mono text-left font-bold text-foreground">
                      @{data.username}
                    </span>
                  </span>
                  {employee?.personnelCode && (
                    <span className="font-mono">کد پرسنلی: {employee.personnelCode}</span>
                  )}
                  {employee?.jobTitle && (
                    <span className="font-bold text-foreground">سمت: {employee.jobTitle}</span>
                  )}
                  {employee?.department?.name && (
                    <Badge variant="secondary" className="text-[11px] h-5">
                      {employee.department.name}
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            {/* کارت‌های خلاصه مالی و وظایف سریع */}
            <div className="flex items-center gap-3 w-full md:w-auto">
              <div className="flex-1 md:flex-initial rounded-xl bg-card border border-border p-3 text-center min-w-[120px]">
                <p className="text-[11px] text-muted-foreground font-medium">تسک‌های منتظر اقدام</p>
                <p className="text-xl font-bold mt-1 text-primary">{toFa(assignedTasks.length)}</p>
              </div>

              {activeContract && (
                <div className="flex-1 md:flex-initial rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3 text-center min-w-[140px]">
                  <p className="text-[11px] text-emerald-800 font-medium">ناخالص حکم جاری</p>
                  <p className="text-sm font-black mt-1 text-emerald-700 font-mono">
                    {money(grossSalary)}
                  </p>
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* کارت خلاصهٔ بازه‌دار عملکرد، مرخصی، مساعده و حضور (فاز ۶) */}
      {employee?.id && (
        <ProfileEmployeeSummaryBridge
          employeeId={employee.id}
          from={summaryRange.from}
          to={summaryRange.to}
          onRangeChange={(from, to) => setSummaryRange({ from, to })}
        />
      )}

      {/* تب‌های اصلی محتوا (خلاصه شده در ۴ بخش استاندارد) */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 h-auto p-1.5 bg-muted/60 rounded-2xl gap-1.5 border border-border/60">
          <TabsTrigger value="tasks" className="gap-2 py-2.5 text-xs font-bold rounded-xl data-[state=active]:shadow-xs">
            <ClipboardList className="size-3.5 text-blue-600" />
            وظایف و پیام‌ها
            {(assignedTasks.length > 0 || notifications.length > 0) && (
              <Badge variant="secondary" className="text-[10px] h-4.5 px-1.5 font-mono">
                {toFa(assignedTasks.length + notifications.length)}
              </Badge>
            )}
          </TabsTrigger>

          <TabsTrigger value="payroll" className="gap-2 py-2.5 text-xs font-bold rounded-xl data-[state=active]:shadow-xs">
            <Receipt className="size-3.5 text-emerald-600" />
            حقوق و فیش‌ها
            {payrollSlips.length > 0 && (
              <Badge variant="secondary" className="text-[10px] h-4.5 px-1.5 font-mono">
                {toFa(payrollSlips.length)}
              </Badge>
            )}
          </TabsTrigger>

          <TabsTrigger value="leaves" className="gap-2 py-2.5 text-xs font-bold rounded-xl data-[state=active]:shadow-xs">
            <CalendarDays className="size-3.5 text-amber-600" />
            مرخصی و مساعده
          </TabsTrigger>

          <TabsTrigger value="settings" className="gap-2 py-2.5 text-xs font-bold rounded-xl data-[state=active]:shadow-xs">
            <KeyRound className="size-3.5 text-purple-600" />
            تنظیمات حساب
          </TabsTrigger>
        </TabsList>

        {/* ───────────────── بخش ۱: وظایف و پیام‌ها ───────────────── */}
        <TabsContent value="tasks" className="mt-4 space-y-5">
          {/* کارهای محوله */}
          <Card className="border-border/80 shadow-xs">
            <CardHeader className="p-4 border-b border-border/80 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <ClipboardList className="size-4 text-primary" />
                  وظایف محول شده به من (Work Tasks)
                </CardTitle>
                <CardDescription className="text-xs mt-1">
                  کارهای عملیاتی و تسک‌های ارجاع‌شده توسط مدیران سیستم
                </CardDescription>
              </div>
              <Link href="/admin/inbox">
                <Button variant="ghost" size="sm" className="text-xs gap-1 text-primary">
                  ورود به کارتابل وظایف
                  <ChevronLeft className="size-3.5" />
                </Button>
              </Link>
            </CardHeader>
            <CardContent className="p-4">
              {assignedTasks.length === 0 ? (
                <div className="py-10 text-center text-muted-foreground flex flex-col items-center justify-center gap-2">
                  <CheckCircle2 className="size-9 text-emerald-500/40" />
                  <p className="text-xs font-medium">عالی است! در حال حاضر هیچ وظیفه منتظر اقدامی به شما ارجاع داده نشده است.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {assignedTasks.map((t: any) => (
                    <div
                      key={t.id}
                      className="p-3.5 rounded-xl border border-border/80 bg-card hover:border-primary/40 transition-all flex flex-col justify-between gap-3 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-foreground">
                              {t.kind === "PICK" ? "برداشت کالا از قفسه (PICK)" :
                               t.kind === "PUTAWAY" ? "چیدمان ورودی در انبار (PUTAWAY)" : "وظیفه عملیاتی"}
                            </span>
                            {t.priority === "URGENT" && (
                              <Badge className="bg-rose-100 text-rose-700 text-[10px] font-bold">
                                فوری
                              </Badge>
                            )}
                          </div>
                          {t.note && (
                            <p className="text-xs text-muted-foreground leading-relaxed">
                              {t.note}
                            </p>
                          )}
                        </div>
                        <Badge variant="outline" className="text-[10px]">
                          {t.status === "PENDING" ? "در انتظار" :
                           t.status === "IN_PROGRESS" ? "در حال انجام" : t.status}
                        </Badge>
                      </div>

                      {t.items && t.items.length > 0 && (
                        <div className="text-[11px] text-muted-foreground bg-muted/30 p-2 rounded-lg font-mono">
                          شامل {toFa(t.items.length)} قلم کالای عملیاتی
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-2 border-t border-border/40">
                        <span>ارسال توسط: {t.requestedBy?.fullName || "مدیریت"}</span>
                        <span>{faDate(t.createdAt)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* پیام‌ها و اعلان‌های مدیر */}
          <Card className="border-border/80 shadow-xs">
            <CardHeader className="p-4 border-b border-border/80">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Bell className="size-4 text-primary" />
                پیام‌ها و اعلان‌های دریافتی از مدیر سیستم
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              {notifications.length === 0 ? (
                <div className="py-8 text-center text-muted-foreground flex flex-col items-center justify-center gap-2">
                  <Bell className="size-8 text-muted-foreground/30" />
                  <p className="text-xs">هیچ اعلان یا پیام جدیدی از طرف مدیر برای شما وجود ندارد.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {notifications.map((n: any) => (
                    <div
                      key={n.id}
                      className={cn(
                        "p-3.5 rounded-xl border transition-colors flex items-start justify-between gap-3",
                        n.isRead ? "bg-card border-border" : "bg-primary/5 border-primary/30",
                      )}
                    >
                      <div className="flex flex-col gap-1">
                        <h4 className="text-xs font-bold text-foreground">{n.title}</h4>
                        <p className="text-xs text-muted-foreground leading-relaxed">{n.message}</p>
                        <span className="text-[10px] text-muted-foreground font-mono mt-1">
                          {faDate(n.createdAt)}
                        </span>
                      </div>
                      <Badge variant="outline" className="text-[10px]">
                        {n.type}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ───────────────── بخش ۲: حقوق و فیش‌ها ───────────────── */}
        <TabsContent value="payroll" className="mt-4 space-y-5">
          {/* حکم حقوق و مزایا */}
          {!employee ? (
            <Card className="p-8 text-center border-amber-200 bg-amber-50/30">
              <AlertCircle className="size-8 text-amber-600 mx-auto mb-2" />
              <h3 className="text-sm font-bold text-amber-900">پرونده پرسنلی متصل نیست</h3>
              <p className="text-xs text-amber-700 mt-1">
                حساب کاربری شما هنوز به یک پرونده کارگزینی در بخش منابع انسانی متصل نشده است.
              </p>
            </Card>
          ) : !activeContract ? (
            <Card className="p-8 text-center text-muted-foreground">
              <FileText className="size-8 text-muted-foreground/40 mx-auto mb-2" />
              <h3 className="text-sm font-bold">حکم کارگزینی فعالی ثبت نشده است</h3>
              <p className="text-xs mt-1">
                هنوز حکم کارگزینی سالانه یا قرارداد استخدامی فعالی برای شما صادر نشده است.
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <Card className="md:col-span-1 border-emerald-500/30 bg-emerald-500/5 shadow-xs flex flex-col justify-between">
                <CardHeader className="p-5 pb-2">
                  <Badge variant="outline" className="w-fit bg-emerald-100 text-emerald-800 border-emerald-300 text-xs font-bold">
                    حکم کارگزینی جاری
                  </Badge>
                  <CardTitle className="text-base font-black mt-2">
                    {activeContract.decreeTitle || "حکم برقراری حقوق و مزایای استخدامی"}
                  </CardTitle>
                  <CardDescription className="text-xs font-mono">
                    شماره حکم: {activeContract.contractNumber}
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-5 pt-0">
                  <div className="p-4 rounded-xl bg-card border border-emerald-500/20 mt-3">
                    <span className="text-xs text-muted-foreground font-medium">مجموع ناخالص ماهانه:</span>
                    <div className="text-2xl font-black text-emerald-700 font-mono mt-1">
                      {money(grossSalary)}
                    </div>
                  </div>

                  <div className="mt-4 space-y-2 text-xs text-muted-foreground">
                    <div className="flex justify-between">
                      <span>تاریخ شروع اجرا:</span>
                      <strong className="text-foreground">{faDate(activeContract.startDate)}</strong>
                    </div>
                    {activeContract.endDate && (
                      <div className="flex justify-between">
                        <span>تاریخ پایان اعتبار:</span>
                        <strong className="text-foreground">{faDate(activeContract.endDate)}</strong>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>شماره بیمه:</span>
                      <strong className="text-foreground font-mono">{employee.insuranceNumber || "—"}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>شماره شبا:</span>
                      <strong className="text-foreground font-mono text-[10px]" dir="ltr">{employee.iban || "—"}</strong>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* ریز اقلام و مزایای قانونی */}
              <Card className="md:col-span-2 border-border/80 shadow-xs">
                <CardHeader className="p-4 border-b border-border/80">
                  <CardTitle className="text-sm font-bold flex items-center gap-2">
                    <Sparkles className="size-4 text-amber-500" />
                    ریز اقلام و مزایای قانونی طبق مصوبه شورای عالی کار
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <table className="w-full text-right text-xs">
                    <tbody className="divide-y divide-border/60">
                      <tr className="hover:bg-muted/30">
                        <td className="p-3 font-medium">دستمزد پایه ماهانه (۳۰ روزه)</td>
                        <td className="p-3 text-left font-mono font-bold text-foreground">
                          {money(activeContract.baseDailySalary * 30)}
                        </td>
                      </tr>
                      <tr className="hover:bg-muted/30">
                        <td className="p-3 font-medium">بن خواربار و اقلام مصرفی</td>
                        <td className="p-3 text-left font-mono font-bold text-foreground">
                          {money(activeContract.groceryAllowance || 0)}
                        </td>
                      </tr>
                      <tr className="hover:bg-muted/30">
                        <td className="p-3 font-medium">کمک هزینه مسکن</td>
                        <td className="p-3 text-left font-mono font-bold text-foreground">
                          {money(activeContract.housingAllowance || 0)}
                        </td>
                      </tr>
                      <tr className="hover:bg-muted/30">
                        <td className="p-3 font-medium">کمک هزینه عائله‌مندی (حق تأهل)</td>
                        <td className="p-3 text-left font-mono font-bold text-foreground">
                          {money(activeContract.maritalAllowance || 0)}
                        </td>
                      </tr>
                      <tr className="hover:bg-muted/30">
                        <td className="p-3 font-medium">
                          حق اولاد ({toFa(employee.childrenCount || 0)} فرزند تحت تکفل)
                        </td>
                        <td className="p-3 text-left font-mono font-bold text-foreground">
                          {money((activeContract.childAllowancePerChild || 0) * (employee.childrenCount || 0))}
                        </td>
                      </tr>
                      {activeContract.seniorityAllowance > 0 && (
                        <tr className="hover:bg-muted/30">
                          <td className="p-3 font-medium">پایه سنوات تجمیعی</td>
                          <td className="p-3 text-left font-mono font-bold text-foreground">
                            {money(activeContract.seniorityAllowance)}
                          </td>
                        </tr>
                      )}
                      {activeContract.responsibilityAllowance > 0 && (
                        <tr className="hover:bg-muted/30">
                          <td className="p-3 font-medium">حق مسئولیت / سرپرستی / تخصص</td>
                          <td className="p-3 text-left font-mono font-bold text-foreground">
                            {money(activeContract.responsibilityAllowance)}
                          </td>
                        </tr>
                      )}
                      <tr className="bg-primary/5 font-bold">
                        <td className="p-3 text-primary">مجموع ناخالص ماهانه حکم</td>
                        <td className="p-3 text-left font-mono text-primary text-sm font-black">
                          {money(grossSalary)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </div>
          )}

          {/* فیش‌های حقوقی */}
          <Card className="border-border/80 shadow-xs">
            <CardHeader className="p-4 border-b border-border/80">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Receipt className="size-4 text-primary" />
                سوابق فیش‌های حقوقی ماهانه صادر شده
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {payrollSlips.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground flex flex-col items-center justify-center gap-2">
                  <Receipt className="size-8 text-muted-foreground/40" />
                  <p className="text-xs">هنوز فیش حقوقی برای دوره‌ای برای شما صادر نشده است.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-muted/60 text-muted-foreground font-bold border-b border-border/80">
                      <tr>
                        <th className="py-3 px-4">دوره محاسباتی</th>
                        <th className="py-3 px-3">کارکرد (روز)</th>
                        <th className="py-3 px-3">اضافه کار (ساعت)</th>
                        <th className="py-3 px-3">جمع ناخالص</th>
                        <th className="py-3 px-3">بیمه سهم کارگر (۷٪)</th>
                        <th className="py-3 px-3">مالیات حقوق</th>
                        <th className="py-3 px-3">سایر کسورات</th>
                        <th className="py-3 px-4 text-left">خالص پرداختی نهایی</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60 font-medium">
                      {payrollSlips.map((slip: any) => (
                        <tr key={slip.id} className="hover:bg-muted/30">
                          <td className="py-3 px-4 font-bold text-foreground">
                            <button className="print:hidden underline mx-2" onClick={e=>{
                              const row=e.currentTarget.closest("tr");
                              const win=window.open("","_blank");
                              if(!win||!row)return;
                              win.opener=null;
                              win.document.dir="rtl";
                              win.document.title="فیش حقوقی";
                              const table=win.document.createElement("table");
                              table.cellPadding="10";
                              const head=row.closest("table")?.tHead;
                              if(head)table.append(head.cloneNode(true));
                              table.append(row.cloneNode(true));
                              table.querySelector("button")?.remove();
                              win.document.body.append(table);
                              win.print();
                            }}>چاپ / PDF</button>
                            {slip.period?.title || `${slip.period?.month || "—"} / ${slip.period?.year || "۱۴۰۵"}`}
                          </td>
                          <td className="py-3 px-3 font-mono">{toFa(slip.workingDays)} روز</td>
                          <td className="py-3 px-3 font-mono">{toFa(slip.overtimeHours || 0)} ساعت</td>
                          <td className="py-3 px-3 font-mono text-muted-foreground">{money(slip.totalGrossSalary ?? slip.grossSalary)}</td>
                          <td className="py-3 px-3 font-mono text-rose-600">{money(slip.workerInsurance ?? slip.insuranceDeduction)}</td>
                          <td className="py-3 px-3 font-mono text-rose-600">{money(slip.incomeTax ?? slip.taxDeduction)}</td>
                          <td className="py-3 px-3 font-mono text-rose-600">
                            {money((slip.loanDeductions || 0) + (slip.otherDeductions || 0))}
                          </td>
                          <td className="py-3 px-4 text-left font-mono font-black text-emerald-700 text-sm">
                            {money(slip.netPayable ?? slip.netPay)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ───────────────── بخش ۳: مرخصی و مساعده ───────────────── */}
        <TabsContent value="leaves" className="mt-4 space-y-5">
          <ProfileLeavesTab employee={employee} />
          <ProfileAdvancesTab employee={employee} />
        </TabsContent>

        {/* ───────────────── بخش ۴: تنظیمات حساب کاربری ───────────────── */}
        <TabsContent value="settings" className="mt-4 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* اطلاعات سازمانی و اختیارات */}
            <Card className="border-border/80 shadow-xs">
              <CardHeader className="p-4 border-b border-border/80">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Briefcase className="size-4 text-primary" />
                  اطلاعات شغلی و مجوزهای دسترسی
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl border border-border bg-muted/20">
                    <span className="text-muted-foreground font-medium block">سمت سازمانی:</span>
                    <strong className="text-foreground font-bold text-sm mt-1 block">
                      {employee?.jobTitle || ROLE_LABELS[data.role] || "پرسنل رسمی"}
                    </strong>
                  </div>

                  <div className="p-3 rounded-xl border border-border bg-muted/20">
                    <span className="text-muted-foreground font-medium block">واحد سازمانی:</span>
                    <strong className="text-foreground font-bold text-sm mt-1 block">
                      {employee?.department?.name || "ستاد مرکزی کاردو"}
                    </strong>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-border bg-card">
                  <h4 className="text-xs font-bold text-foreground mb-2 flex items-center gap-1.5">
                    <Shield className="size-3.5 text-primary" />
                    سطح دسترسی شما در کاردو ERP:
                  </h4>
                  {data.role === "ADMIN" ? (
                    <Badge className="bg-purple-100 text-purple-800 border-purple-200 text-xs">
                      دسترسی تام مدیر ارشد (دسترسی به تمامی ماژول‌ها و عملیات مالی)
                    </Badge>
                  ) : data.permissions && data.permissions.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {data.permissions.map((p: string) => (
                        <Badge key={p} variant="outline" className="text-[11px] bg-indigo-50/50 text-indigo-700 border-indigo-200">
                          {p}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      دسترسی‌های استاندارد مبتنی بر نقش سازمانی ({ROLE_LABELS[data.role]}).
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* فرم تغییر رمز عبور */}
            <Card className="border-border/80 shadow-xs">
              <CardHeader className="p-4 border-b border-border/80">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Lock className="size-4 text-primary" />
                  تغییر رمز عبور حساب کاربری
                </CardTitle>
                <CardDescription className="text-xs">
                  رمز عبور جدید باید حداقل دارای ۶ کاراکتر باشد.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4">
                <form autoComplete="off" onSubmit={handlePasswordSubmit} className="flex flex-col gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <Label className="text-xs font-bold text-foreground">رمز عبور فعلی</Label>
                    <Input
                      type="password"
                      dir="ltr"
                      autoComplete="current-password"
                      className="font-mono text-left h-9 text-xs"
                      placeholder="••••••••"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label className="text-xs font-bold text-foreground">رمز عبور جدید</Label>
                    <Input
                      type="password"
                      dir="ltr"
                      autoComplete="new-password"
                      className="font-mono text-left h-9 text-xs"
                      placeholder="••••••••"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label className="text-xs font-bold text-foreground">تکرار رمز عبور جدید</Label>
                    <Input
                      type="password"
                      dir="ltr"
                      autoComplete="new-password"
                      className="font-mono text-left h-9 text-xs"
                      placeholder="••••••••"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={changePasswordMutation.isPending || !currentPassword || !newPassword}
                    className="mt-2 h-9 text-xs gap-1.5 bg-primary text-primary-foreground font-bold"
                  >
                    <Save className="size-3.5" />
                    {changePasswordMutation.isPending ? "در حال ذخیره..." : "به‌روزرسانی رمز عبور"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      <ProfileAvatarDialog
        open={avatarDialogOpen}
        onOpenChange={setAvatarDialogOpen}
        title="عکس پروفایل من"
        subtitle="عکس پروفایل شما در پیام‌رسان و پرونده کارگزینی نمایش داده می‌شود"
        name={data.fullName || data.username}
        assetId={data.avatarAssetId ?? currentUser?.avatarAssetId}
        isPending={uploadAvatarMut.isPending || deleteAvatarMut.isPending}
        onUpload={async (file) => {
          await uploadAvatarMut.mutateAsync(file);
        }}
        onDelete={async () => {
          await deleteAvatarMut.mutateAsync();
        }}
      />
    </div>
  );
}

function ProfileEmployeeSummaryBridge({
  employeeId,
  from,
  to,
  onRangeChange,
}: {
  employeeId: string;
  from: string;
  to: string;
  onRangeChange: (from: string, to: string) => void;
}) {
  const summaryQ = useQuery({
    queryKey: ["employee-summary", employeeId, from, to],
    queryFn: () => getEmployeeSummary(employeeId, { from, to }),
    retry: false,
  });

  return (
    <EmployeeSummaryCard
      summary={summaryQ.data}
      isLoading={summaryQ.isLoading}
      isError={summaryQ.isError}
      errorMessage={(summaryQ.error as any)?.message}
      from={from}
      to={to}
      onRangeChange={onRangeChange}
    />
  );
}
