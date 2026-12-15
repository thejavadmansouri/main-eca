"use client";

// طبق بخش ۶.۱۰ — مدیریت کاربران و تعیین سطح دسترسی (فقط ADMIN)
import * as React from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Users as UsersIcon,
  UserPlus,
  KeyRound,
  ShieldCheck,
  Shield,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Search,
  Filter,
  UserCheck,
  UserX,
  Sparkles,
  ExternalLink,
  Eye,
  EyeOff,
  RefreshCw,
  Copy,
  Check,
  X,
  AlertTriangle,
} from "lucide-react";
import { useAuthStore } from "@/lib/auth-store";
import {
  getUsers,
  createUser,
  updateUserRole,
  updateUserPassword,
  setUserSiteAccess,
  setUserActiveStatus,
  getEmployees,
} from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { ApiException } from "@/lib/api-error-messages";
import { PageHeader } from "@/components/page-header";
import { LoadingState, EmptyState, ErrorState } from "@/components/states";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ROLE_LABELS, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { User, Role, CreateUserDto } from "@/lib/types";
import { UserPermissionsDialog } from "./permissions-dialog";

const ROLE_OPTIONS: Role[] = ["ADMIN", "MANAGER", "STAFF", "SALES"];

const ROLE_BADGE_CLASS: Record<Role, string> = {
  ADMIN: "bg-rose-100 text-rose-700 border-rose-200",
  MANAGER: "bg-amber-100 text-amber-700 border-amber-200",
  STAFF: "bg-emerald-100 text-emerald-700 border-emerald-200",
  SALES: "bg-sky-100 text-sky-700 border-sky-200",
};

const PERSIAN_SCRIPT_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** تولید رمز خوانا و ساده برای تایپ راحت اپراتور روی موبایل/تبلت (۴ حرف + ۴ رقم، بدون کاراکترهای مشابه مثل 0/O و 1/l) */
function generateReadablePassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const rand = (max: number) => {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0]! % max;
    }
    return Math.floor(Math.random() * max);
  };
  let out = "";
  for (let i = 0; i < 4; i++) out += letters[rand(letters.length)];
  for (let i = 0; i < 4; i++) out += digits[rand(digits.length)];
  return out;
}

/** داخلِ صفحه‌ی میزبان سرتیترِ خودش را نشان نمی‌دهد. */
export function UsersPanel({ embedded }: { embedded?: boolean } = {}) {
  const currentUser = useAuthStore((s) => s.user);
  const { toast } = useToast();
  const qc = useQueryClient();

  // فیلترها و جستجو
  const [searchQuery, setSearchQuery] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState<string>("ALL");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");

  // GET /users
  const usersQ = useQuery({
    queryKey: ["users"],
    queryFn: () => getUsers(),
  });

  // GET /hr/employees
  const employeesQ = useQuery({
    queryKey: ["employees"],
    queryFn: () => getEmployees(),
  });

  // ----- state دیالوگ‌ها -----
  const [createOpen, setCreateOpen] = React.useState(false);
  const [showCreatePwd, setShowCreatePwd] = React.useState(true);
  const [createForm, setCreateForm] = React.useState<CreateUserDto>({
    username: "",
    password: "",
    fullName: "",
    role: "STAFF",
    employeeId: "",
  });

  // دیالوگ تعیین سطح دسترسی‌ها
  const [permissionsTarget, setPermissionsTarget] = React.useState<User | null>(null);

  // دیالوگ تغییر نقش
  const [roleTarget, setRoleTarget] = React.useState<User | null>(null);
  const [roleValue, setRoleValue] = React.useState<Role>("STAFF");

  // دیالوگ تغییر / بازنشانی رمز عبور
  const [pwdTarget, setPwdTarget] = React.useState<User | null>(null);
  const [pwdValue, setPwdValue] = React.useState("");
  const [showResetPwd, setShowResetPwd] = React.useState(true);
  const [pwdSavedResult, setPwdSavedResult] = React.useState<{
    username: string;
    fullName: string;
    password: string;
  } | null>(null);
  const [copiedField, setCopiedField] = React.useState<"username" | "password" | "both" | null>(null);

  // وقتی هر دیالوگی باز است، فیلد جستجوی جدول قفل می‌شود تا Autofill مرورگر نام کاربری ادمین را داخل جستجو نریزد
  const anyDialogOpen = Boolean(pwdTarget || createOpen || roleTarget || permissionsTarget);

  const copyText = React.useCallback(
    async (text: string, field: "username" | "password" | "both", label: string) => {
      try {
        await navigator.clipboard?.writeText(text);
        setCopiedField(field);
        toast({ title: `${label} کپی شد` });
        setTimeout(() => {
          setCopiedField((prev) => (prev === field ? null : prev));
        }, 2000);
      } catch {
        toast({ variant: "destructive", title: "کپی خودکار انجام نشد؛ متن را دستی انتخاب و کپی کنید" });
      }
    },
    [toast],
  );

  const openPasswordDialog = React.useCallback((u: User) => {
    setPwdTarget(u);
    setPwdValue("");
    setShowResetPwd(true);
    setPwdSavedResult(null);
    setCopiedField(null);
  }, []);

  const closePasswordDialog = React.useCallback(() => {
    setPwdTarget(null);
    setPwdValue("");
    setPwdSavedResult(null);
    setCopiedField(null);
  }, []);

  // ----- دسترسی به فروشگاه اینترنتی (مستقل از نقش) -----
  const siteAccessMut = useMutation({
    mutationFn: (u: User) => setUserSiteAccess(u.id, !u.canManageSite),
    onSuccess: () => {
      toast({ title: "دسترسی فروشگاه اینترنتی به‌روزرسانی شد" });
      qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e: unknown) => {
      const msg =
        e instanceof ApiException ? e.message : "خطا در تغییر دسترسی";
      toast({ variant: "destructive", title: "خطا", description: msg });
    },
  });

  // ----- تغییر وضعیت فعال/مسدود بودن حساب کاربر -----
  const toggleActiveMut = useMutation({
    mutationFn: (u: User) => setUserActiveStatus(u.id, u.isActive === false ? true : false),
    onSuccess: () => {
      toast({ title: "وضعیت کاربر به‌روزرسانی شد" });
      qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e: unknown) => {
      const msg =
        e instanceof ApiException ? e.message : "خطا در تغییر وضعیت کاربر";
      toast({ variant: "destructive", title: "خطا", description: msg });
    },
  });

  // ----- mutations -----

  // POST /users
  const createMut = useMutation({
    mutationFn: () =>
      createUser({
        ...createForm,
        username: createForm.username.trim(),
        password: createForm.password.trim(),
      }),
    onSuccess: (createdUser) => {
      toast({ title: "کاربر با موفقیت ساخته و به پرونده پرسنلی متصل شد" });
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["employees"] });
      setCreateOpen(false);
      setCreateForm({ username: "", password: "", fullName: "", role: "STAFF", employeeId: "" });
      // اگر کاربر جدید ادمین نیست، دیالوگ دسترسی‌ها را برای تنظیم اختیارات باز می‌کنیم
      if (createdUser && createdUser.role !== "ADMIN") {
        setPermissionsTarget(createdUser);
      }
    },
    onError: (e: unknown) => {
      const msg = e instanceof ApiException ? e.message : "خطا در ساخت کاربر";
      toast({ variant: "destructive", title: "خطا", description: msg });
    },
  });

  // PATCH /users/:id/role
  const roleMut = useMutation({
    mutationFn: () => updateUserRole(roleTarget!.id, { role: roleValue }),
    onSuccess: () => {
      toast({ title: "نقش کاربر به‌روزرسانی شد" });
      qc.invalidateQueries({ queryKey: ["users"] });
      setRoleTarget(null);
    },
    onError: (e: unknown) => {
      const msg =
        e instanceof ApiException ? e.message : "خطا در تغییر نقش";
      toast({ variant: "destructive", title: "خطا", description: msg });
    },
  });

  // PATCH /users/:id/password
  const pwdMut = useMutation({
    mutationFn: () => {
      if (!pwdTarget) throw new Error("کاربری انتخاب نشده است");
      return updateUserPassword(pwdTarget.id, { password: pwdValue.trim() });
    },
    onSuccess: () => {
      const cleanPassword = pwdValue.trim();
      toast({
        title: `رمز عبور «${pwdTarget?.fullName || pwdTarget?.username}» تغییر کرد`,
      });
      if (pwdTarget) {
        setPwdSavedResult({
          username: pwdTarget.username,
          fullName: pwdTarget.fullName,
          password: cleanPassword,
        });
      }
      setPwdValue("");
    },
    onError: (e: unknown) => {
      const msg =
        e instanceof ApiException ? e.message : "خطا در تغییر رمز عبور";
      toast({ variant: "destructive", title: "خطا", description: msg });
    },
  });

  // محافظت نقش — فقط ADMIN
  if (currentUser && currentUser.role !== "ADMIN") {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Card className="max-w-md border-destructive/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <ShieldCheck className="h-5 w-5" />
              دسترسی غیرمجاز
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              این صفحه فقط برای نقش «مدیر کل» (ADMIN) قابل دسترس است.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const allUsers = usersQ.data || [];
  const employees = employeesQ.data || [];

  // پرسنلی که هنوز حساب کاربری به آن‌ها متصل نشده است
  const availableEmployees = employees.filter(
    (e: any) => !allUsers.some((u) => u.employee?.id === e.id),
  );

  // آمار کلیدی
  const totalCount = allUsers.length;
  const activeCount = allUsers.filter((u) => u.isActive !== false).length;
  const blockedCount = allUsers.filter((u) => u.isActive === false).length;
  const adminCount = allUsers.filter((u) => u.role === "ADMIN").length;
  const customPermCount = allUsers.filter((u) => (u.permissions && u.permissions.length > 0) || u.role === "ADMIN").length;

  // فیلتر نتایج
  const filteredUsers = allUsers.filter((u) => {
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchName = u.fullName?.toLowerCase().includes(q);
      const matchUsername = u.username?.toLowerCase().includes(q);
      if (!matchName && !matchUsername) return false;
    }
    if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
    if (statusFilter === "ACTIVE" && u.isActive === false) return false;
    if (statusFilter === "BLOCKED" && u.isActive !== false) return false;
    return true;
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        compact={embedded}
        title="مدیریت کاربران و سطح دسترسی"
        description="تعریف کاربران، انتساب نقش‌ها و تعیین دقیق اختیارات و مجوزهای هر پرسنل"
        icon={UsersIcon}
        actions={
          <Button onClick={() => setCreateOpen(true)} className="gap-2">
            <UserPlus className="h-4 w-4" />
            کاربر جدید
          </Button>
        }
      />

      {/* کارت‌های خلاصه وضعیت */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Card className="bg-slate-50/50 border-slate-200">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">کل کاربران</p>
              <p className="text-2xl font-bold mt-1 text-slate-800">{toFa(totalCount)}</p>
            </div>
            <div className="h-10 w-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-600">
              <UsersIcon className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-emerald-50/40 border-emerald-200">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-emerald-800 font-medium">کاربران فعال</p>
              <p className="text-2xl font-bold mt-1 text-emerald-700">{toFa(activeCount)}</p>
            </div>
            <div className="h-10 w-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700">
              <UserCheck className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-rose-50/40 border-rose-200">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-rose-800 font-medium">مسدود / غیرفعال</p>
              <p className="text-2xl font-bold mt-1 text-rose-700">{toFa(blockedCount)}</p>
            </div>
            <div className="h-10 w-10 rounded-full bg-rose-100 flex items-center justify-center text-rose-700">
              <UserX className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-indigo-50/40 border-indigo-200">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-indigo-800 font-medium">دارای مجوز اختصاصی</p>
              <p className="text-2xl font-bold mt-1 text-indigo-700">{toFa(customPermCount)}</p>
            </div>
            <div className="h-10 w-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700">
              <Shield className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* نوار جستجو و فیلتر */}
      <Card className="shadow-sm">
        <CardContent className="p-4">
          <div className="flex flex-col md:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                type="search"
                name="kardo-users-filter-query"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                readOnly={anyDialogOpen}
                placeholder="جستجوی نام یا نام کاربری..."
                value={searchQuery}
                onChange={(e) => {
                  if (anyDialogOpen) return;
                  setSearchQuery(e.target.value);
                }}
                className="ps-9 pe-9"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  title="پاک کردن جستجو"
                  aria-label="پاک کردن جستجو"
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 w-full md:w-auto">
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="نقش" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">همه‌ی نقش‌ها</SelectItem>
                  {ROLE_OPTIONS.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="وضعیت" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">همه‌ی وضعیت‌ها</SelectItem>
                  <SelectItem value="ACTIVE">فقط فعال</SelectItem>
                  <SelectItem value="BLOCKED">فقط مسدود</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* جدول کاربران */}
      <Card className="shadow-sm">
        <CardContent className="p-0">
          {usersQ.isLoading ? (
            <LoadingState />
          ) : usersQ.isError ? (
            <ErrorState
              message="بارگذاری کاربران ناموفق بود"
              onRetry={() => usersQ.refetch()}
            />
          ) : !filteredUsers.length ? (
            <EmptyState
              title="کاربری یافت نشد"
              description={searchQuery || roleFilter !== "ALL" || statusFilter !== "ALL"
                ? "با فیلترهای انتخابی کاربری پیدا نشد."
                : "برای شروع، اولین کاربر را بسازید."}
              action={
                searchQuery || roleFilter !== "ALL" || statusFilter !== "ALL" ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearchQuery("");
                      setRoleFilter("ALL");
                      setStatusFilter("ALL");
                    }}
                  >
                    <X className="h-4 w-4" />
                    پاک کردن جستجو و فیلترها
                  </Button>
                ) : (
                  <Button onClick={() => setCreateOpen(true)}>
                    <UserPlus className="h-4 w-4" />
                    کاربر جدید
                  </Button>
                )
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>کاربر</TableHead>
                    <TableHead className="text-center">نقش سازمانی</TableHead>
                    <TableHead className="text-center">سطح دسترسی و اختیارات</TableHead>
                    <TableHead className="text-center">فروشگاه آنلاین</TableHead>
                    <TableHead className="text-center">وضعیت</TableHead>
                    <TableHead className="text-end">عملیات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredUsers.map((u) => {
                    const isSelf = u.id === currentUser?.id;
                    const isActive = u.isActive !== false;
                    const permCount = u.permissions?.length || 0;

                    return (
                      <TableRow key={u.id} className={!isActive ? "opacity-60 bg-muted/20" : ""}>
                        <TableCell className="font-medium">
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-foreground text-xs">{u.fullName}</span>
                              {isSelf && (
                                <Badge variant="outline" className="text-[9px] bg-slate-100 text-slate-700">
                                  شما
                                </Badge>
                              )}
                              {u.employee?.personnelCode && (
                                <Badge variant="secondary" className="text-[9px] font-mono bg-blue-50 text-blue-700 border-blue-200">
                                  {u.employee.personnelCode}
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <span dir="ltr" className="font-mono text-[11px] text-muted-foreground text-left">
                                @{u.username}
                              </span>
                              {u.employee?.jobTitle && (
                                <span className="text-[10px] text-muted-foreground">
                                  • {u.employee.jobTitle} {u.employee.department?.name ? `(${u.employee.department.name})` : ""}
                                </span>
                              )}
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="text-center">
                          <Badge className={cn("border font-normal text-xs", ROLE_BADGE_CLASS[u.role])}>
                            {ROLE_LABELS[u.role] ?? u.role}
                          </Badge>
                        </TableCell>

                        <TableCell className="text-center">
                          {u.role === "ADMIN" ? (
                            <Badge className="bg-purple-100 text-purple-800 border-purple-200 text-xs font-normal">
                              <ShieldCheck className="h-3 w-3 ml-1 text-purple-600 inline" />
                              دسترسی کامل (مدیر ارشد)
                            </Badge>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              className={cn(
                                "h-7 text-xs gap-1.5 font-normal",
                                permCount > 0
                                  ? "border-indigo-300 text-indigo-700 bg-indigo-50/50 hover:bg-indigo-100"
                                  : "text-muted-foreground hover:bg-muted"
                              )}
                              onClick={() => setPermissionsTarget(u)}
                            >
                              <Shield className="h-3.5 w-3.5 text-indigo-600" />
                              {permCount > 0
                                ? `${toFa(permCount)} مجوز فعال`
                                : "پیش‌فرض"}
                            </Button>
                          )}
                        </TableCell>

                        <TableCell className="text-center">
                          <div className="flex items-center justify-center gap-2">
                            <Switch
                              checked={u.canManageSite === true}
                              onCheckedChange={() => siteAccessMut.mutate(u)}
                              disabled={siteAccessMut.isPending}
                              title="دسترسی به بخش فروشگاه اینترنتی"
                            />
                            <span className="text-xs text-muted-foreground">
                              {u.canManageSite ? "فعال" : "غیرفعال"}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell className="text-center">
                          <div className="flex items-center justify-center gap-2">
                            <Switch
                              checked={isActive}
                              onCheckedChange={() => toggleActiveMut.mutate(u)}
                              disabled={toggleActiveMut.isPending || isSelf}
                              title={isSelf ? "نمی‌توانید حساب کاربری خودتان را مسدود کنید" : "فعال / مسدودسازی دسترسی کاربر به سیستم"}
                            />
                            <span
                              className={cn(
                                "text-xs font-medium",
                                isActive ? "text-emerald-700" : "text-rose-600"
                              )}
                            >
                              {isActive ? "فعال" : "مسدود"}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell className="text-end">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setPermissionsTarget(u)}
                              className="h-7 text-[11px] px-2 gap-1 border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                              title="تنظیم دقیق دسترسی‌ها و مجوزهای بخش‌های سیستم"
                            >
                              <Shield className="h-3 w-3" />
                              مجوزها
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-[11px] px-2 gap-1"
                              onClick={() => {
                                setRoleTarget(u);
                                setRoleValue(u.role);
                              }}
                            >
                              <ShieldCheck className="h-3 w-3" />
                              نقش
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-[11px] px-2.5 gap-1 border-amber-200 text-amber-800 bg-amber-50/40 hover:bg-amber-100/70 font-medium"
                              title={`تغییر رمز عبور برای ${u.username}`}
                              onClick={() => openPasswordDialog(u)}
                            >
                              <KeyRound className="h-3 w-3 text-amber-700" />
                              تغییر رمز
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* دیالوگ تعیین سطح دسترسی‌ها */}
      <UserPermissionsDialog
        user={permissionsTarget}
        open={Boolean(permissionsTarget)}
        onOpenChange={(op) => !op && setPermissionsTarget(null)}
      />

      {/* دیالوگ کاربر جدید */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>کاربر جدید</DialogTitle>
            <DialogDescription>
              مشخصات حساب کاربری را وارد کنید. پس از ساخت، می‌توانید مجوزهای بخش‌های سیستم را نیز سفارشی کنید.
            </DialogDescription>
          </DialogHeader>
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              if (
                createMut.isPending ||
                !createForm.employeeId ||
                !createForm.username.trim() ||
                createForm.password.trim().length < 6 ||
                !createForm.fullName.trim()
              ) {
                return;
              }
              createMut.mutate();
            }}
            className="flex flex-col gap-3"
          >
            <div className="flex flex-col gap-2">
              <Label>پرونده پرسنلی مرتبط (منابع انسانی) *</Label>
              <Select
                value={createForm.employeeId || ""}
                onValueChange={(empId) => {
                  const selectedEmp = employees.find((e: any) => e.id === empId);
                  if (selectedEmp) {
                    setCreateForm((f) => ({
                      ...f,
                      employeeId: empId,
                      fullName: `${selectedEmp.firstName} ${selectedEmp.lastName}`,
                      username: f.username || `${selectedEmp.personnelCode}`,
                    }));
                  }
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="انتخاب فرد از فهرست پرسنل..." />
                </SelectTrigger>
                <SelectContent>
                  {availableEmployees.length === 0 ? (
                    <div className="p-3 text-xs text-muted-foreground text-center">
                      همه پرسنل ثبت‌شده دارای حساب کاربری هستند.
                    </div>
                  ) : (
                    availableEmployees.map((e: any) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.firstName} {e.lastName} (کد: {e.personnelCode} - {e.jobTitle || "پرسنل"})
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
              <div className="flex items-center justify-between text-[11px] text-muted-foreground bg-muted/40 p-2 rounded-lg">
                <span>💡 بر اساس قانون سیستم، ساخت کاربر فقط از میان پرسنل مجاز است.</span>
                <Link href="/admin/hr" className="text-primary hover:underline font-bold inline-flex items-center gap-1">
                  ثبت پرسنل جدید
                  <ExternalLink className="size-3" />
                </Link>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="u-fullname">نام کامل پرسنل *</Label>
              <Input
                id="u-fullname"
                value={createForm.fullName}
                readOnly
                className="bg-muted/50 cursor-not-allowed font-bold"
                placeholder="با انتخاب پرسنل از بالا تکمیل می‌شود"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="u-username">نام کاربری سامانه *</Label>
              <Input
                id="u-username"
                name="create-staff-login-id"
                dir="ltr"
                className="font-mono text-left"
                value={createForm.username}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, username: e.target.value }))
                }
                placeholder="ali.1001"
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="u-password">رمز عبور ورود *</Label>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Input
                    id="u-password"
                    name="create-staff-initial-secret"
                    type={showCreatePwd ? "text" : "password"}
                    dir="ltr"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    className="font-mono text-left pe-9"
                    value={createForm.password}
                    onChange={(e) =>
                      setCreateForm((f) => ({ ...f, password: e.target.value }))
                    }
                    placeholder="حداقل ۶ کاراکتر انگلیسی یا عدد"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePwd((s) => !s)}
                    title={showCreatePwd ? "مخفی کردن رمز" : "نمایش رمز"}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showCreatePwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 gap-1.5 text-xs shrink-0"
                  onClick={() => {
                    setCreateForm((f) => ({ ...f, password: generateReadablePassword() }));
                    setShowCreatePwd(true);
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  پیشنهاد رمز
                </Button>
              </div>
              {PERSIAN_SCRIPT_RE.test(createForm.password) && (
                <p className="text-[11px] text-amber-700 flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  کیبورد شما فارسی است؛ بهتر است رمز انگلیسی یا عددی باشد.
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <Label>نقش سازمانی *</Label>
              <Select
                value={createForm.role}
                onValueChange={(v: Role) =>
                  setCreateForm((f) => ({ ...f, role: v }))
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="انتخاب نقش" />
                </SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                disabled={createMut.isPending}
              >
                انصراف
              </Button>
              <Button
                type="submit"
                disabled={
                  createMut.isPending ||
                  !createForm.employeeId ||
                  !createForm.username.trim() ||
                  createForm.password.trim().length < 6 ||
                  !createForm.fullName.trim()
                }
              >
                {createMut.isPending ? "در حال ساخت..." : "ساخت کاربر"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* دیالوگ تغییر نقش */}
      <Dialog
        open={!!roleTarget}
        onOpenChange={(o) => !o && setRoleTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>تغییر نقش کاربر</DialogTitle>
            <DialogDescription>
              نقش جدید را برای «{roleTarget?.fullName}» انتخاب کنید.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label>نقش</Label>
            <Select
              value={roleValue}
              onValueChange={(v: Role) => setRoleValue(v)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLE_OPTIONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRoleTarget(null)}
              disabled={roleMut.isPending}
            >
              انصراف
            </Button>
            <Button
              onClick={() => roleMut.mutate()}
              disabled={roleMut.isPending || roleValue === roleTarget?.role}
            >
              {roleMut.isPending ? "در حال ذخیره..." : "ذخیره"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* دیالوگ تغییر / بازنشانی رمز عبور */}
      <Dialog
        open={!!pwdTarget}
        onOpenChange={(o) => {
          if (!o && !pwdMut.isPending) closePasswordDialog();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-amber-600" />
              {pwdSavedResult ? "رمز عبور با موفقیت تغییر کرد" : "تغییر رمز عبور کاربر"}
            </DialogTitle>
            <DialogDescription>
              {pwdSavedResult
                ? "مشخصات ورود زیر از همین لحظه فعال است؛ آن را کپی کرده و در اختیار کاربر قرار دهید."
                : "رمز عبور جدید را برای حساب انتخاب‌شده تعیین کنید. رمز قبلی بلافاصله جایگزین می‌شود."}
            </DialogDescription>
          </DialogHeader>

          {pwdSavedResult ? (
            <div className="flex flex-col gap-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
                <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>رمز جدید برای «{pwdSavedResult.fullName}» ثبت و فعال شد</span>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200/80 bg-white px-3 py-2">
                    <div className="min-w-0">
                      <div className="text-[10px] text-muted-foreground">نام کاربری ورود</div>
                      <div dir="ltr" className="font-mono text-xs font-bold text-slate-900 text-left truncate">
                        {pwdSavedResult.username}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs gap-1 shrink-0"
                      onClick={() => copyText(pwdSavedResult.username, "username", "نام کاربری")}
                    >
                      {copiedField === "username" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      کپی
                    </Button>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200/80 bg-white px-3 py-2">
                    <div className="min-w-0">
                      <div className="text-[10px] text-muted-foreground">رمز عبور جدید</div>
                      <div dir="ltr" className="font-mono text-sm font-black text-emerald-700 text-left break-all">
                        {pwdSavedResult.password}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs gap-1 shrink-0"
                      onClick={() => copyText(pwdSavedResult.password, "password", "رمز عبور جدید")}
                    >
                      {copiedField === "password" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      کپی
                    </Button>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full gap-1.5 border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100/60 text-xs font-bold"
                  onClick={() =>
                    copyText(
                      `نام کاربری: ${pwdSavedResult.username}\nرمز عبور: ${pwdSavedResult.password}`,
                      "both",
                      "نام کاربری و رمز عبور",
                    )
                  }
                >
                  {copiedField === "both" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  کپی نام کاربری و رمز با هم
                </Button>
              </div>

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setPwdSavedResult(null);
                    setPwdValue("");
                    setShowResetPwd(true);
                  }}
                >
                  تغییر مجدد رمز
                </Button>
                <Button type="button" onClick={closePasswordDialog}>
                  متوجه شدم، بستن
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault();
                if (pwdMut.isPending || pwdValue.trim().length < 6) return;
                pwdMut.mutate();
              }}
              className="flex flex-col gap-4"
            >
              {/* کارت هویت کاربر هدف — کاملاً مشخص می‌کند رمز کدام حساب در حال تغییر است */}
              {pwdTarget && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">{pwdTarget.fullName}</span>
                    <Badge className={cn("border font-normal text-[11px]", ROLE_BADGE_CLASS[pwdTarget.role])}>
                      {ROLE_LABELS[pwdTarget.role] ?? pwdTarget.role}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[11px] text-muted-foreground shrink-0">نام کاربری ورود:</span>
                      <span
                        dir="ltr"
                        data-testid="pwd-target-username"
                        className="font-mono text-xs font-bold text-slate-900 truncate"
                      >
                        {pwdTarget.username}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(pwdTarget.username, "username", "نام کاربری")}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-slate-100 hover:text-foreground shrink-0"
                      title="کپی نام کاربری"
                    >
                      {copiedField === "username" ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      کپی
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="new-pwd" className="font-bold">
                    رمز عبور جدید *
                  </Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs gap-1 text-primary hover:text-primary"
                    onClick={() => {
                      setPwdValue(generateReadablePassword());
                      setShowResetPwd(true);
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    پیشنهاد رمز خودکار
                  </Button>
                </div>

                <div className="relative">
                  <Input
                    id="new-pwd"
                    name="target-user-reset-secret"
                    type={showResetPwd ? "text" : "password"}
                    dir="ltr"
                    autoFocus
                    autoComplete="new-password"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    className="font-mono text-left pe-10"
                    value={pwdValue}
                    onChange={(e) => setPwdValue(e.target.value)}
                    placeholder="مثلاً saw1405 (حداقل ۶ کاراکتر)"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPwd((s) => !s)}
                    title={showResetPwd ? "مخفی کردن رمز" : "نمایش رمز"}
                    aria-label={showResetPwd ? "مخفی کردن رمز" : "نمایش رمز"}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                  >
                    {showResetPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {/* راهنمای زنده اعتبارسنجی و هشدار کیبورد فارسی */}
                {PERSIAN_SCRIPT_RE.test(pwdValue) ? (
                  <div className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
                    <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-600" />
                    <span>
                      کیبورد شما فارسی است! برای اینکه کاربر هنگام ورود روی موبایل یا تبلت دچار مشکل نشود، زبان کیبورد را انگلیسی (EN) کنید.
                    </span>
                  </div>
                ) : pwdValue.trim().length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    حداقل ۶ حرف انگلیسی یا عدد وارد کنید، یا دکمه «پیشنهاد رمز خودکار» را بزنید.
                  </p>
                ) : pwdValue.trim().length < 6 ? (
                  <p className="text-[11px] text-amber-700 font-medium">
                    رمز کوتاه است — حداقل ۶ کاراکتر لازم است ({toFa(6 - pwdValue.trim().length)} کاراکتر دیگر وارد کنید).
                  </p>
                ) : (
                  <p className="text-[11px] text-emerald-700 font-medium flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    رمز معتبر است ({toFa(pwdValue.trim().length)} کاراکتر) — با زدن دکمه زیر بلافاصله اعمال می‌شود.
                  </p>
                )}
              </div>

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={closePasswordDialog}
                  disabled={pwdMut.isPending}
                >
                  انصراف
                </Button>
                <Button
                  type="submit"
                  disabled={pwdMut.isPending || pwdValue.trim().length < 6}
                  className="gap-1.5"
                >
                  <KeyRound className="h-4 w-4" />
                  {pwdMut.isPending ? "در حال ثبت رمز جدید..." : "ثبت و تغییر رمز عبور"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** مسیرِ مستقل — پیوندهای قدیمی نباید بشکنند. */
export default function UsersPage() {
  return <UsersPanel />;
}
