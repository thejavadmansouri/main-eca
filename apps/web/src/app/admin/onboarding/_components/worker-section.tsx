"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { HardHat, Plus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { createUser } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import type { EmployeeRow, Role, User } from "@/lib/types";
import { ROLE_LABELS, toFa } from "@/lib/format";

interface WorkerSectionProps {
  users: User[];
  employees: EmployeeRow[];
  isAdmin: boolean;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  isFormOpen: boolean;
  setIsFormOpen: (open: boolean) => void;
}

export function WorkerSection({
  users,
  employees,
  isAdmin,
  isLoading,
  isError,
  onRetry,
  isFormOpen,
  setIsFormOpen,
}: WorkerSectionProps) {
  const qc = useQueryClient();
  const [employeeId, setEmployeeId] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [role, setRole] = React.useState<Role>("STAFF");

  const availableEmployees = employees.filter(
    (e) => !users.some((u) => u.employee?.id === e.id),
  );

  const createMut = useMutation({
    mutationFn: () =>
      createUser({
        username: username.trim(),
        password,
        fullName: fullName.trim(),
        role,
        ...(employeeId ? { employeeId } : {}),
      }),
    onSuccess: (created) => {
      toast.success(`کاربر «${created.fullName}» با نقش ${ROLE_LABELS[created.role]} ساخته شد`);
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["employees"] });
      setEmployeeId("");
      setFullName("");
      setUsername("");
      setPassword("");
      setRole("STAFF");
      setIsFormOpen(false);
    },
    onError: (e: unknown) => {
      toast.error(e instanceof ApiException ? e.message : "ثبت حساب کاربری ناموفق بود");
    },
  });

  const canSubmit =
    fullName.trim() && username.trim() && password.trim().length >= 6;

  return (
    <section
      id="onboarding-step-workers"
      className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-xs space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
            <HardHat className="size-4.5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-foreground">
              ۶. تعریف حساب کارگران و کاربران کارگاه
            </h2>
            <p className="text-xs text-muted-foreground">
              دسترسی ورود برای اپراتورهای خط تولید، انباردارها و فروشنده‌ها
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs font-bold gap-1">
            <ShieldCheck className="size-3.5 text-emerald-600" />
            {toFa(users.length)} کاربر فعال
          </Badge>
          {isAdmin && (
            <Button
              size="sm"
              variant={isFormOpen ? "outline" : "default"}
              onClick={() => setIsFormOpen(!isFormOpen)}
              className="text-xs font-bold gap-1"
            >
              <Plus className="size-3.5" />
              {isFormOpen ? "بستن فرم" : "ساخت کاربر / کارگر"}
            </Button>
          )}
        </div>
      </div>

      {!isAdmin ? (
        <p className="text-xs text-muted-foreground">
          ساخت حساب ورود جدید فقط با دسترسی مدیر کل (ADMIN) انجام می‌شود.
        </p>
      ) : isLoading ? (
        <p className="text-xs text-muted-foreground">در حال بارگذاری کاربران...</p>
      ) : isError ? (
        <Button size="sm" variant="outline" onClick={onRetry}>
          تلاش دوباره
        </Button>
      ) : (
        <>
          {users.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {users.slice(0, 8).map((u) => (
                <Badge key={u.id} variant="secondary" className="text-xs py-1 px-2.5">
                  {u.fullName} • {ROLE_LABELS[u.role] ?? u.role}
                </Badge>
              ))}
            </div>
          )}

          {isFormOpen && (
            <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="onb-user-emp" className="text-xs font-bold">
                    اتصال به پرسنل (اختیاری)
                  </Label>
                  <select
                    id="onb-user-emp"
                    value={employeeId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setEmployeeId(id);
                      const emp = employees.find((x) => x.id === id);
                      if (emp) {
                        setFullName(`${emp.firstName} ${emp.lastName}`);
                        if (!username) setUsername(emp.personnelCode.toLowerCase());
                      }
                    }}
                    className="h-9 w-full rounded-md border border-input bg-card px-2 text-xs font-semibold"
                  >
                    <option value="">بدون اتصال به پرونده پرسنلی</option>
                    {availableEmployees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.firstName} {e.lastName} ({e.personnelCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="onb-user-fullname" className="text-xs font-bold">
                    نام و نام خانوادگی *
                  </Label>
                  <Input
                    id="onb-user-fullname"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="نام کامل کارگر یا همکار"
                    className="h-9 text-xs bg-card"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="onb-user-role" className="text-xs font-bold">
                    نقش *
                  </Label>
                  <select
                    id="onb-user-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as Role)}
                    className="h-9 w-full rounded-md border border-input bg-card px-2 text-xs font-semibold"
                  >
                    <option value="STAFF">کارگر / اپراتور / انباردار</option>
                    <option value="SALES">فروشنده</option>
                    <option value="MANAGER">سرپرست / مدیر کارگاه</option>
                    <option value="ADMIN">مدیر کل</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="onb-user-username" className="text-xs font-bold">
                    نام کاربری *
                  </Label>
                  <Input
                    id="onb-user-username"
                    dir="ltr"
                    autoComplete="off"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="worker1"
                    className="h-9 text-xs font-mono bg-card"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="onb-user-password" className="text-xs font-bold">
                    رمز عبور (حداقل ۶ کاراکتر) *
                  </Label>
                  <Input
                    id="onb-user-password"
                    type="password"
                    dir="ltr"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="******"
                    className="h-9 text-xs font-mono bg-card"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  size="sm"
                  disabled={!canSubmit || createMut.isPending}
                  onClick={() => createMut.mutate()}
                  className="text-xs font-bold"
                >
                  {createMut.isPending ? "در حال ساخت..." : "ثبت کاربر / کارگر"}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
